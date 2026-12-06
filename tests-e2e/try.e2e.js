// 혼자 풀어 보는 화면(try.html)을 실제 브라우저로 확인한다: "시작"을 누르고 묶음 다섯 개(0단계, 1단계, 2단계, 섞인 묶음 둘)를 연속으로 풀면서
// 유형과 단계가 게임 순서대로 나오는지, 오답·정답·풀이 보기·다음 문제·기록 복사, 새로고침 뒤 이어서 풀기를 눌러 본다.
//   node tests-e2e/try.e2e.js        SHOTS=폴더 CHROME=크롬경로 로 바꿀 수 있다

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';
import { KINDS, LEVEL_RISE, levelIndex } from '../games/square-count.gen.js';

const SHOTS = process.env.SHOTS || null;
const SET = KINDS.length;
const SETS = LEVEL_RISE + 2;                                               // 한 단계씩 오르는 묶음 셋과, 단계가 섞이는 묶음 둘(3단계가 여기에서 처음 나온다)
const levelOf = (no) => levelIndex(KINDS[no % SET], no);
/** 묶음에 나오는 단계를 버튼에 적는 말: 다섯 문제가 같은 단계면 "1단계", 아니면 "여러 단계 섞임". */
const setLevels = (set) => { const levels = [...new Set(KINDS.map((_, k) => levelOf(set * SET + k)))]; return levels.length === 1 ? `${levels[0]}단계` : '여러 단계 섞임'; };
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
    const state = () => page.evaluate(() => ({ stage: window.__try.stage, no: window.__try.no, answer: window.__try.answer, kind: window.__try.q && window.__try.q.kind, rows: window.__try.q && window.__try.q.grid.length, how: ((window.__try.q && window.__try.q.how) || []).map((p) => p.n), done: window.__try.done, log: window.__try.log.length }));
    const shot = async (name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++shots).padStart(2, '0')}-${tag}-${name}.png`, fullPage: true }); };

    // 첫 화면: 유형을 고르는 칸이 없고 "시작"만 있다. 누르기 전에는 문제도 시계도 없다.
    await page.waitForSelector('button:has-text("시작")');
    assert.equal(await page.locator('select').count(), 0, '유형·단계를 고르는 칸이 없다');
    assert.equal(await page.locator('.sq-grid').count(), 0, '시작을 누르기 전에는 문제가 뜨지 않는다');
    assert.equal((await state()).stage, 'start');
    await shot('첫 화면');
    await page.click('button:has-text("시작")');

    let solved = 0;
    const seen = new Set();                                                 // 지나온 단계
    for (let no = 0; no < SET * SETS; no++) {
      await page.waitForSelector('.sq-grid');
      const s = await state();
      const kind = KINDS[no % SET];
      const level = levelOf(no);
      const first = no < SET;                                               // 첫 묶음(0단계). 캡처는 이 묶음과 3단계 문제만 찍는다
      const snap = first || level === 3;
      seen.add(level);
      assert.deepEqual([s.stage, s.no, s.kind, s.done], ['q', no, kind, null], `${no + 1}번 문제는 ${kind}`);
      assert.match(await page.textContent('.try-bar'), new RegExp(`문제 ${(no % SET) + 1} / ${SET}.* ${level}단계.*전체 ${no + 1}번째`), '몇 번째 문제이고 몇 단계인지 보인다');
      assert.equal(await page.locator('.sq-grid .sq-c').count() > 0, true, '판이 그려진다');
      // 판과 입력 칸이 한 화면에 들어오는지(스크롤 없이 답을 낼 수 있어야 한다)
      const fits = await page.evaluate(() => document.querySelector('.try-entry').getBoundingClientRect().bottom <= window.innerHeight);
      assert.equal(fits, true, `${tag} ${kind} ${level}단계: 판과 입력 칸이 한 화면에 들어와야 한다`);
      if (snap) await shot(`${kind}-${level}단계-문제`);
      // 틀린 답 → 오답 안내, 문제는 그대로 열려 있고 다음 문제 버튼은 없다
      await page.fill('input[name=n]', String(s.answer + 1));
      await page.click('button:has-text("확인")');
      assert.match(await page.textContent('.try-result'), /오답/);
      assert.equal((await state()).done, null);
      assert.equal(await page.locator('[data-act=next]').count(), 0, '끝내기 전에는 다음 문제로 넘어갈 수 없다');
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
      // 풀이를 읽는 동안에는 시계가 멈춰 있다(첫 묶음에서만 기다려 본다)
      if (first) {
        const shown = await page.textContent('[data-up]');
        await page.waitForTimeout(1200);
        assert.equal(await page.textContent('[data-up]'), shown, '끝난 문제의 시계는 멈춘다');
      }
      if (snap) await shot(`${kind}-${level}단계-풀이`);
      const lastOfSet = no % SET === SET - 1;
      if (lastOfSet) {
        // 묶음의 끝: 마쳤다는 안내와 다음 묶음 버튼. 버튼에 다음 묶음의 단계가 적힌다("1단계", "2단계", 그 뒤로는 "여러 단계 섞임")
        assert.match(await page.textContent('.try-setend'), /다섯 문제를 마쳤습니다/);
        assert.equal((await page.textContent('[data-act=next]')).trim(), `다음 5문제 (${setLevels((no + 1) / SET)})`);
        if (no === SET - 1) await shot('묶음 끝');
      } else {
        assert.match(await page.textContent('[data-act=next]'), /^다음 문제$/);
      }
      if (no < SET * SETS - 1) await page.click('[data-act=next]');
    }

    // 기록 복사: 지금까지 푼 문제 전체가 한 번에 복사된다. 복사가 되면 버튼 글자가 바뀌고, 막혀 있으면 글 상자가 나온다
    await page.click('button:has-text("기록 복사")');
    await page.waitForFunction(() => /복사했습니다/.test(document.body.textContent) || document.querySelector('.try-copy'));
    const lines = await page.evaluate(() => window.__try.log);
    assert.equal(lines.length, solved);
    assert.ok(lines.every((line, i) => new RegExp(`^${i + 1}번 · [^·]+ 판 ${levelOf(i)}단계 · \\d+×\\d+ · 목표 \\d+ · 정답 \\d+개 · \\d+:\\d\\d · `).test(line)), '기록 줄의 모양(유형과 단계)');
    assert.deepEqual([...seen].sort(), [0, 1, 2, 3], '0단계부터 3단계까지 모두 나왔다');
    assert.equal(await page.evaluate(() => window.__try.copyText.split('\n').length), solved, '복사되는 글은 전체 기록이다');
    await shot('기록');

    // 새로고침해도 기록이 남고, 다음 문제부터 이어서 풀 수 있다
    await page.reload();
    await page.waitForSelector('button:has-text("이어서 풀기")');
    assert.deepEqual([(await state()).stage, (await state()).log], ['start', solved], '새로고침 뒤에도 기록이 남는다');
    assert.match(await page.textContent('[data-act=resume]'), new RegExp(`${solved + 1}번 문제부터`));
    await shot('이어서 풀기');
    await page.click('[data-act=resume]');
    await page.waitForSelector('.sq-grid');
    assert.deepEqual([(await state()).no, (await state()).done], [solved, null]);
    // 문제를 푸는 도중에 새로고침하면 그 문제는 기록에 남지 않고 같은 번호부터 다시 푼다
    await page.reload();
    await page.waitForSelector('button:has-text("이어서 풀기")');
    assert.equal((await state()).log, solved);
    // 기록 지우고 처음부터
    await page.click('button:has-text("기록 지우고 처음부터")');
    await page.waitForSelector('button:has-text("시작")');
    assert.deepEqual([(await state()).no, (await state()).log], [0, 0]);
    await page.reload();
    await page.waitForSelector('button:has-text("시작")');
    assert.equal((await state()).log, 0, '지운 기록은 새로고침해도 돌아오지 않는다');

    console.log(`${tag}(${viewport.width}×${viewport.height}): ${solved}문제를 연속으로 풀어 봄(묶음 ${SETS}개), 기록 ${lines.length}줄, 새로고침 뒤 이어서 풀기`);
    await page.context().close();
  }
  assert.deepEqual(errors, [], '브라우저 오류가 없어야 한다');
  console.log('혼자 풀어 보는 화면: 전부 통과');
} finally {
  await browser.close();
  await relay.close();
}
