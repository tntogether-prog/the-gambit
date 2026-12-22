// #262: 실제 로컬 Chromium 공용 1대/폰 8대, 실제 5분·1분 설정.
// 앱의 준비 버튼·연결 이탈·복귀를 사용한다. 마감까지 기다리는 경우는 dealer.test.js의 가상 시계로 시험한다.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { readFile } from 'node:fs/promises';
import { startRelay } from '../server/relay.js';

const fastGuide = (await readFile(new URL('../ui/lesson.js', import.meta.url), 'utf8')).replace('const TIME_SCALE = 1;', 'const TIME_SCALE = .025;');
const relay = await startRelay({ port: 0, quiet: true, files: { '/ui/lesson.js': fastGuide } });
const base = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
try {
  async function open(path, phone = false, small = false) {
    const page = await browser.newPage({ viewport: phone ? (small ? { width: 320, height: 568 } : { width: 390, height: 844 }) : { width: 1366, height: 768 }, isMobile: phone, hasTouch: phone });
    page.setDefaultTimeout(25000);
    page.on('pageerror', e => errors.push(e.message));
    await page.route(url => url.origin !== base, route => route.abort());
    await page.goto(base + path);
    return page;
  }
  const host = await open('/host.html?new=1');
  await host.locator('.code.xl').waitFor();
  const code = (await host.locator('.code.xl').innerText()).trim();
  const join = '/play.html?room=' + code;
  const phones = [];
  for (let i = 0; i < 8; i++) {
    const p = await open(join, true, i === 0);
    await p.fill('input[name=name]', '연습' + (i + 1));
    await p.getByRole('button', { name: '참가하기', exact: true }).tap();
    await p.locator('[data-act="ready"]').tap();
    phones.push(p);
  }
  await host.waitForFunction(() => window.__engine.pub.roster.filter(r => r.ready).length === 8);
  await host.locator('[data-act="plan-open"]').click();
  await host.locator('[data-act="plan-save"]').click();
  await host.getByRole('button', { name: '계획대로 자동 추첨', exact: true }).click();
  await host.waitForFunction(() => window.__engine.pub.rules?.strategy);
  // 실제 자동 추첨 종목의 설명이 끝나야 준비할 수 있다. 설명 재생만 시험에서 단축했다.
  const finish = host.getByRole('button', { name: '설명 마치기', exact: true });
  if (await finish.isVisible()) await finish.click();
  await host.waitForFunction(() => !!window.__engine.pub.rules?.talkUntil);
  const state = () => host.evaluate(() => ({ phase: window.__engine.s.phase, rules: window.__engine.s.rules, pub: window.__engine.pub, now: window.__engine.conn.serverNow() }));
  const start = await state();
  assert.ok(start.rules.talkUntil - start.now > 285000);
  const picked = start.pub.setup.picked;
  assert.equal(picked.length, 8);
  const missing = phones.at(-1);
  const uid = await missing.evaluate(() => window.__session.uid);
  await missing.goto('about:blank');
  await host.waitForFunction(uid => !window.__engine.online[uid], uid);
  const ready = p => p.locator('[data-act="rulesOk"]');
  await Promise.all(phones.slice(0, 6).map(p => ready(p).tap()));
  await host.waitForFunction(() => window.__engine.pub.rules?.ok.length === 6);
  assert.equal((await state()).rules.talkUntil, start.rules.talkUntil);
  assert.match(await host.locator('.ready-count').innerText(), /끊김 1명.*준비 시간은 계속/);
  await ready(phones[6]).tap();
  await host.waitForFunction(() => window.__engine.pub.wait?.earlyStrategy === true);
  const waiting = await state();
  assert.equal(waiting.rules.talkUntil, undefined);
  assert.equal(waiting.rules.wait.until - waiting.rules.wait.at, 60000);
  assert.ok(waiting.rules.wait.until < start.rules.talkUntil);
  assert.match(await host.locator('.ready-count').innerText(), /연결이 끊긴 1명을 최대 1분만 기다린 뒤 시작/);
  for (const p of phones.slice(0, 7)) {
    await p.waitForFunction(() => window.__session.pub.wait?.earlyStrategy === true);
    assert.ok(await ready(p).isDisabled());
    assert.match(await ready(p).innerText(), /작전 준비가 끝났어요/);
    assert.match(await p.locator('.ready-bar .hint').innerText(), /연결이 끊긴 1명을 최대 1분만 기다린 뒤 시작/);
    assert.ok(await p.locator('.ready-bar .hint').evaluate(el => el.scrollWidth <= el.clientWidth));
    assert.ok(await p.locator('[data-wait-until]').isVisible());
  }
  await new Promise(resolve => setTimeout(resolve, 3200));
  await missing.goto(base + join);
  await host.waitForFunction(() => window.__engine.pub.phase === 'play', null, { timeout: 20000 });
  assert.deepEqual(await host.evaluate(() => window.__engine.s.game.players), picked);
  assert.equal(await host.evaluate(() => window.__engine.s.game.absentAtStart), undefined);
  assert.equal(await host.evaluate(() => window.__engine.s.paused), null);
  assert.ok(await host.evaluate(until => window.__engine.conn.serverNow() < until, waiting.rules.wait.until));
  await missing.waitForFunction(() => window.__session.pub.phase === 'play');
  assert.equal(await missing.evaluate(() => window.__session.uid), uid);
  assert.deepEqual(errors, []);
  console.log('#262 Chromium: 6/7 이전 준비 유지, 7/7 조기 60초, 공용/7폰 안내·준비 잠금, 미준비 1폰 복귀 즉시 플레이');
} finally {
  await browser.close();
  await relay.close();
}
