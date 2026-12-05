// 혼자 풀어 보는 화면(try.html)을 실제 브라우저로 확인한다: 유형과 단계를 모두 돌며 문제를 띄우고, 오답·정답·풀이 보기·기록을 눌러 본다.
//   node tests-e2e/try.e2e.js        SHOTS=폴더 CHROME=크롬경로 로 바꿀 수 있다

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';
import { KINDS, LEVELS } from '../games/square-count.gen.js';

const SHOTS = process.env.SHOTS || null;
const relay = await startRelay({ port: 0, quiet: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
let shots = 0;
try {
  if (SHOTS) await mkdir(SHOTS, { recursive: true });
  for (const [tag, viewport] of [['큰 폰', { width: 390, height: 844 }], ['작은 폰', { width: 360, height: 640 }]]) {
    const page = await (await browser.newContext({ viewport, isMobile: true, hasTouch: true })).newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`http://127.0.0.1:${relay.port}/try.html`);
    await page.waitForSelector('.sq-grid');
    const state = () => page.evaluate(() => ({ type: window.__try.type, level: window.__try.level, answer: window.__try.answer, kind: window.__try.q.kind, rows: window.__try.q.grid.length, cols: window.__try.q.grid[0].length, how: (window.__try.q.how || []).map((p) => p.n), done: window.__try.done, log: window.__try.log.length }));
    const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++shots).padStart(2, '0')}-${tag}-${name}.png`, fullPage: true }); };
    assert.equal((await state()).type, 'ones', '처음에는 1 가득 판 1단계가 떠 있다');

    const types = [['warm3', 1], ['warm4', 1], ...KINDS.map((k) => [k, LEVELS[k].length])];
    let solved = 0;
    for (const [type, levels] of types) {
      for (let level = 0; level < levels; level++) {
        await page.selectOption('select[data-pick=type]', type);
        if (levels > 1) await page.selectOption('select[data-pick=level]', String(level));
        const s = await state();
        assert.deepEqual([s.type, s.level, s.done], [type, level, null]);
        if (type === 'warm3') assert.deepEqual([s.rows, s.cols], [3, 3]);
        if (type === 'warm4') assert.deepEqual([s.rows, s.cols], [4, 4]);
        if (KINDS.includes(type)) assert.equal(s.kind, type);
        assert.equal(await page.locator('.sq-grid .sq-c').count() > 0, true, '판이 그려진다');
        // 판과 입력 칸이 한 화면에 들어오는지(스크롤 없이 답을 낼 수 있어야 한다)
        const fits = await page.evaluate(() => document.querySelector('.try-entry').getBoundingClientRect().bottom <= window.innerHeight);
        assert.equal(fits, true, `${tag} ${type} ${level + 1}단계: 판과 입력 칸이 한 화면에 들어와야 한다`);
        if (level === levels - 1) await shot(`${type}-${level + 1}-문제`);
        // 틀린 답 → 오답 안내, 문제는 그대로 열려 있다
        await page.fill('input[name=n]', String(s.answer + 1));
        await page.click('button:has-text("확인")');
        assert.match(await page.textContent('.try-result'), /오답/);
        assert.equal((await state()).done, null);
        if (solved % 2 === 0) {
          // 맞는 답 → 정답 표시와 풀이
          await page.fill('input[name=n]', String(s.answer));
          await page.click('button:has-text("확인")');
          assert.match(await page.textContent('.try-result'), new RegExp(`정답! ${s.answer}개`));
        } else {
          await page.click('button:has-text("풀이 보기")');
          assert.match(await page.textContent('.try-result'), new RegExp(`정답은 ${s.answer}개`));
        }
        solved++;
        await page.waitForSelector('.sq-last');
        if (s.how.length) {
          assert.equal(await page.locator('.sq-how li').count(), s.how.length, '풀이가 줄마다 나온다');
          assert.equal(s.how.reduce((a, b) => a + b, 0), s.answer, '풀이의 합이 정답과 같다');
        }
        assert.equal((await state()).log, solved, '기록이 한 줄씩 늘어난다');
        assert.equal(await page.isDisabled('input[name=n]'), true, '끝난 문제에는 더 낼 수 없다');
        if (level === levels - 1) await shot(`${type}-${level + 1}-풀이`);
      }
    }
    // 같은 유형에서 "새 문제"를 누르면 새 판이 뜨고 시계가 다시 간다
    await page.click('button:has-text("새 문제")');
    assert.equal((await state()).done, null);
    assert.equal(await page.isDisabled('input[name=n]'), false);
    // 기록 복사: 복사가 되면 버튼 글자가 바뀌고, 막혀 있으면 글 상자가 나온다
    await page.click('button:has-text("기록 복사")');
    await page.waitForFunction(() => /복사했습니다/.test(document.body.textContent) || document.querySelector('.try-copy'));
    const lines = await page.evaluate(() => window.__try.log);
    assert.equal(lines.length, solved);
    assert.ok(lines.every((line) => /목표 \d+ · 정답 \d+개 · \d+:\d\d · /.test(line)), '기록 줄의 모양');
    await shot('기록');
    console.log(`${tag}(${viewport.width}×${viewport.height}): 유형·단계 ${solved}가지를 모두 풀어 봄, 기록 ${lines.length}줄`);
    await page.context().close();
  }
  assert.deepEqual(errors, [], '브라우저 오류가 없어야 한다');
  console.log('혼자 풀어 보는 화면: 전부 통과');
} finally {
  await browser.close();
  await relay.close();
}
