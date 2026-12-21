// 실제 5분 설정과 공용 화면 1대·폰 8대의 준비 버튼으로 조기 시작을 확인한다.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';
import { mkdir } from 'node:fs/promises';

const relay = await startRelay({ host: '127.0.0.1', port: 0, quiet: true });
const base = `http://127.0.0.1:${relay.port}`;
const errors = [], shots = process.env.SHOTS;
let browser;
try {
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
  if (shots) await mkdir(shots, { recursive: true });
  const open = async (path, width, height, phone = false, silent = false) => {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
    // 실제 스피커·모터 대신 기기가 받은 요청을 기록한다. 마지막 폰은 진동 미지원이다.
    await page.addInitScript(({ phone, silent }) => {
      window.spoken = [];
      window.buzzes = [];
      if (phone) {
        if (silent) delete Navigator.prototype.vibrate;
        else navigator.vibrate = pattern => { window.buzzes.push(pattern); return true; };
      } else {
        window.speechSynthesis.speak = line => {
          window.spoken.push(line.text);
          setTimeout(() => { line.onstart?.(); line.onend?.(); }, 5);
        };
      }
    }, { phone, silent });
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', r => { if (r.status() >= 400) errors.push(`${r.status()} ${r.url()}`); });
    page.setDefaultTimeout(12000);
    await page.route(url => url.origin !== base, route => route.abort());
    await page.goto(base + path);
    return page;
  };
  const check = async (p, label) => {
    if (shots) await p.screenshot({ path: `${shots}/${label}.png`, fullPage: true });
    const delta = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(delta <= 2, `${label} 가로 넘침 ${delta}px`);
    assert.ok(!(await p.locator('body').textContent()).includes('화면을 맞추는 중'), label);
  };
  const host = await open('/host.html?new=1', 1366, 768);
  const code = (await host.locator('.code.xl').innerText()).trim();
  const button = (p, text) => p.getByRole('button', { name: text, exact: true });
  const click = text => button(host, text).click();
  const names = ['다온', '라온', '하늘', '서우', '고양이집사', '가람', '우주', '가을'];
  const phones = await Promise.all(names.map(async (name, i) => {
    const p = await open('/play.html?room=' + code, i ? 390 : 320, i ? 844 : 568, true, i === 7);
    await p.fill('input[name=name]', name);
    await button(p, '참가하기').tap();
    await p.locator('header .who').waitFor();
    return p;
  }));
  await Promise.all(phones.map(p => p.locator('[data-act="ready"]').tap()));
  await host.waitForFunction(() => window.__engine.pub.roster.filter(r => r.ready).length === 8);
  await click('탈락 기록 시작');
  await host.waitForFunction(() => !!window.__engine.s.gb);
  await click('게임 고르기');
  await host.locator('.game-card:has(h3:text-is("평균의 3분의 2"))').click();
  await click('생존자 전원');
  await click('규칙 안내로');
  const ready = p => p.locator('[data-act="rulesOk"]');
  await ready(phones[0]).waitFor();
  assert.ok(await ready(phones[0]).isDisabled());
  assert.equal(await host.evaluate(() => window.__engine.pub.rules.talkMs), 300000);
  await click('설명 마치기');
  await host.waitForFunction(() => !!window.__engine.pub.rules?.talkUntil);
  const until = await host.evaluate(() => window.__engine.pub.rules.talkUntil);
  assert.ok(await host.evaluate(() => window.__engine.pub.rules.talkUntil - window.__engine.conn.serverNow() > 295000));
  await Promise.all(phones.map(p => p.waitForFunction(() => !!window.__session.pub.rules?.talkUntil)));
  assert.match(await host.locator('.lesson-caption').innerText(), /평균/);
  assert.match(await ready(phones[0]).innerText(), /상의 끝/);
  const more = phones[2].locator('[data-act="more"]');
  await more.tap();
  assert.match(await phones[2].locator('.rule-more').innerText(), /3명만 계획보다 20씩.*기준점은 5/);
  await more.tap();
  await Promise.all(phones.slice(0, 7).map(p => ready(p).tap()));
  await host.waitForFunction(() => window.__engine.pub.rules?.ok.length === 7);
  await host.locator('.ready-count').filter({ hasText: '준비 7 / 8명' }).waitFor();
  assert.match(await host.locator('.ready-count').innerText(), /모두 준비하면 바로 시작해요.*5명 이상 준비하면 시작해요/s);
  for (const p of [phones[0], phones[7]]) {
    const hint = p.locator('.ready-bar .hint');
    await hint.filter({ hasText: '준비 7 / 8명' }).waitFor();
    assert.match(await hint.innerText(), /^준비 7 \/ 8명 · 상의 \d+:\d{2}\n모두 준비하면 바로 시작해요$/);
    assert.ok(await hint.evaluate(el => el.scrollWidth <= el.clientWidth), '준비 안내 가로 넘침');
  }
  await check(host, 'host7');
  await check(phones[0], 'ready');
  await check(phones[7], 'talk');
  assert.ok(await phones[0].evaluate(() =>
    document.querySelector('.lesson-links').getBoundingClientRect().bottom <=
    document.querySelector('.ready-bar').getBoundingClientRect().top + 1), '짧은 화면의 설명 버튼 가림');
  await ready(phones[0]).tap();
  await host.waitForFunction(() => window.__engine.pub.rules?.ok.length === 6);
  await ready(phones[7]).tap();
  await host.waitForFunction(() => window.__engine.pub.rules?.ok.length === 7);
  assert.equal(await host.evaluate(() => window.__engine.pub.rules.talkUntil), until);
  await ready(phones[0]).tap();
  await host.waitForFunction(() => window.__engine.pub.phase === 'play');
  assert.ok(await host.evaluate(deadline => window.__engine.conn.serverNow() < deadline, until));
  assert.equal(await host.evaluate(() => window.__engine.s.game.st.cfg.pickMs), 150000);
  assert.equal(await host.evaluate(() => window.__engine.s.game.st.cfg.rounds), 10);
  await Promise.all(phones.map(p => p.locator('.keypad').waitFor()));
  const submit = async (p, digit) => {
    await button(p, String(digit)).tap();
    await button(p, '이 숫자로 확정').tap();
  };
  const announcements = () => host.evaluate(() => window.spoken.filter(s => s.includes('제출 마감까지')));
  const buzzes = p => p.evaluate(() => window.buzzes.length);
  await submit(phones[1], 0);
  await phones[1].locator('.tt-done').waitFor();
  assert.equal(await phones[1].locator('[data-remind]').count(), 0);
  assert.ok(await host.locator('.tt-reminder').isHidden());
  assert.ok(await phones[0].locator('.tt-reminder').isHidden());
  assert.deepEqual(await announcements(), []);
  // 긴 시험을 켜면 규칙과 시계를 단축하지 않고 30초 경계를 지난다.
  if (process.env.TT_FULL) {
    await host.locator('.tt-reminder').waitFor({ timeout: 130000 });
    await phones[0].locator('.tt-reminder').waitFor();
    await phones[7].locator('.tt-reminder').waitFor();
    await host.waitForFunction(() => window.spoken.some(s => s.includes('제출 마감까지')));
    assert.deepEqual(await announcements(), ['숫자 제출 마감까지 30초 남았습니다.']);
    assert.equal(await buzzes(phones[0]), 1);
    assert.equal(await buzzes(phones[1]), 0);
    assert.equal(await buzzes(phones[7]), 0);
    await check(host, 'host30');
    await check(phones[0], 'phone30');
    await check(phones[7], 'silent30');
    await click('일시정지');
    await host.waitForFunction(() => window.__engine.pub.paused);
    await phones[0].locator('.tt-reminder').waitFor({ state: 'hidden' });
    await click('재개');
    await phones[0].locator('.tt-reminder').waitFor();
    assert.equal((await announcements()).length, 1);
    assert.equal(await buzzes(phones[0]), 1);
    await submit(phones[0], 3);
    await phones[0].locator('.tt-done').waitFor();
    assert.equal(await phones[0].locator('[data-remind], [data-urgent]').count(), 0);
    await Promise.all(phones.slice(2).map((p, i) => submit(p, i)));
    for (let r = 2; r <= 10; r++) {
      await host.waitForFunction(round => {
        const v = window.__engine.pub.game.view;
        return v.phase === 'show' && v.round === round;
      }, r - 1);
      await click('바로 다음 판');
      await Promise.all(phones.map(p => p.locator('.keypad').waitFor()));
      await Promise.all(phones.map((p, i) => submit(p, i)));
    }
    await host.waitForFunction(() => window.__engine.pub.phase === 'result');
    assert.equal(await host.locator('.tt-final thead tr:first-child th').count(), 12);
    assert.equal(await host.locator('.tt-final tbody tr').count(), 8);
    assert.equal((await announcements()).length, 1);
    assert.ok(await host.evaluate(() => window.spoken.some(s => s.includes('열 판을 모두 마쳤습니다.'))));
    await host.waitForFunction(() => window.spoken.some(s => s.includes('대기실에서 다음 게임')));
    const resultVoice = await host.evaluate(() => window.spoken.slice(-3));
    assert.match(resultVoice[0], /마지막 판 평균은.*기준점은.*열 판을 모두/);
    assert.match(resultVoice[1], /1위/);
    assert.match(resultVoice[2], /대기실에서 다음 게임/);
    await check(host, 'host10');
    await check(phones[0], 'phone10');
    console.log('150초 실시간 설정 · 공용 음성 1회, 미제출 폰만 경고, 진동 미지원, 재개, 조기 공개와 열 판 순위 확인');
  }
  assert.deepEqual(errors, []);
  console.log('평균의 3분의 2 · 설명 중 준비 차단, 5분 상의, 준비 취소, 7명 유지와 8명 조기 시작 확인');
} finally {
  await browser?.close();
  await relay.close();
}
