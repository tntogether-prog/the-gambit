// 흑과 백 첫 선 지정 단계 시험. 로컬 시험 서버와 실제 크롬으로 확인한다.
// - 공용 화면이 "OO 님, 첫 선을 정해 주세요."를 읽는다(읽기 호출을 가로채서 확인한다. 실제 소리는 확인하지 못한다).
// - 지정권자 폰에 남은 시간이 보이고, 5초 남으면 화면이 붉게 깜빡이며 진동을 건다. 상대 폰은 그대로다.
// - 시간이 지나면 추첨으로 첫 선이 정해진다.
//   node tests-e2e/alerts.e2e.js

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(6)}초]`, ...a);

// 첫 선 지정 30초를 9초로 줄여서 시험한다. 나머지 숫자는 그대로다.
const original = await readFile(new URL('../config.js', import.meta.url), 'utf8');
const config = original.replace('chooseMs: 30000', 'chooseMs: 9000');
assert.ok(config.includes('chooseMs: 9000'), '설정 파일의 숫자 표기가 바뀌어 시험용 값으로 바꾸지 못했습니다');
const relay = await startRelay({ port: 0, quiet: true, files: { '/config.js': config } });
const base = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
const watch = (page, tag) => {
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
};

const host = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
watch(host, '공용');
await host.addInitScript(() => {                       // 읽어 주기 호출을 기록한다
  window.__spoken = [];
  const real = window.speechSynthesis.speak.bind(window.speechSynthesis);
  window.speechSynthesis.speak = (u) => { window.__spoken.push({ text: u.text, lang: u.lang, volume: u.volume }); try { real(u); } catch { /* 소리 장치가 없는 환경 */ } };
});
await host.goto(`${base}/host.html?new=1`);
await host.waitForSelector('.code.xl');
const code = (await host.textContent('.code.xl')).trim();
assert.equal(await host.textContent('[data-act=voice]'), '음성 안내 켜짐');

const phones = [];
for (const name of ['용선', '상대']) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  watch(page, name);
  await page.addInitScript(() => { window.__buzz = []; navigator.vibrate = (p) => { window.__buzz.push(p); return true; }; });   // 진동 호출을 기록한다
  await page.goto(`${base}/play.html?room=${code}`);
  await page.fill('input[name=name]', name);
  await page.click('button:has-text("참가하기")');
  await page.waitForSelector('text=대기실');
  phones.push({ name, page, uid: await page.evaluate(() => window.__session.uid) });
}
await host.click('button:has-text("게임 고르기")');
await host.click('.game-card:has-text("흑과 백")');
await host.click('button:has-text("규칙 안내로")');
await host.click('button:has-text("게임 시작")');
await host.waitForFunction(() => window.__engine.s.phase === 'play');
const chooserUid = await host.evaluate(() => window.__engine.s.game.st.chooser);
const chooser = phones.find((p) => p.uid === chooserUid), other = phones.find((p) => p.uid !== chooserUid);

// 음성 안내
await host.waitForFunction(() => window.__spoken.some((s) => s.text.includes('첫 선을 정해 주세요')));
const spoken = await host.evaluate(() => window.__spoken);
assert.deepEqual(spoken.filter((s) => s.volume !== 0), [{ text: `${chooser.name} 님, 첫 선을 정해 주세요.`, lang: 'ko-KR', volume: 1 }]);
log(`공용 화면 음성 안내 호출: "${chooser.name} 님, 첫 선을 정해 주세요."`);

// 지정권자 폰: 남은 시간 표시, 아직 경고 없음
await chooser.page.waitForSelector('.panel.hot .timer');
assert.equal(await chooser.page.evaluate(() => document.body.classList.contains('urgent')), false);
assert.equal(await other.page.$('.urgent-mark'), null, '상대 폰에는 경고 표시가 없어야 한다');

// 5초 남으면 지정권자 폰만 붉게 깜빡이고 진동을 건다
await chooser.page.waitForFunction(() => document.body.classList.contains('urgent'), null, { timeout: 8000 });
const left = await host.evaluate(() => window.__engine.s.game.st.deadline - window.__engine.conn.serverNow());
assert.ok(left <= 5200 && left > 3000, `경고가 켜졌을 때 남은 시간 ${left}ms`);
await sleep(1300);
const buzz = await chooser.page.evaluate(() => window.__buzz);
assert.deepEqual(buzz[0], [220, 110, 220, 110, 220]);
assert.ok(buzz.length >= 2, '1초마다 다시 진동');
assert.equal(await other.page.evaluate(() => document.body.classList.contains('urgent')), false);
assert.deepEqual(await other.page.evaluate(() => window.__buzz), []);
log(`마감 ${Math.round(left / 100) / 10}초 전: 지정권자 폰만 붉게 깜빡임, 진동 호출 ${buzz.length}회`);

// 시간 초과: 추첨
await host.waitForFunction(() => window.__engine.s.game.st.phase === 'lead', null, { timeout: 8000 });
assert.equal(await host.evaluate(() => window.__engine.s.game.st.firstByLot), true);
await host.waitForSelector('text=첫 선은 추첨으로 정했습니다');
await chooser.page.waitForFunction(() => !document.body.classList.contains('urgent'));
log('시간 초과: 추첨으로 첫 선 결정, 경고 꺼짐');

// 음성 안내 끄기
await host.click('[data-act=voice]');
assert.equal(await host.textContent('[data-act=voice]'), '음성 안내 꺼짐');

assert.deepEqual(errors, [], '브라우저 오류가 없어야 한다');
log('전부 통과');
await browser.close();
await relay.close();
