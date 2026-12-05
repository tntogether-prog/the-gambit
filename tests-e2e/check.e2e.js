// 연결 점검 화면(check.html)이 로컬 시험 서버에서 끝까지 통과하는지 실제 브라우저로 확인한다.
// 실제 Firebase에서의 통과 여부는 올린 주소의 check.html을 직접 열어서 본다(제작 환경에서는 Firebase에 접속할 수 없다).
//   node tests-e2e/check.e2e.js        SHOTS=폴더 CHROME=크롬경로 로 바꿀 수 있다

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const SHOTS = process.env.SHOTS || null;
const relay = await startRelay({ port: 0, quiet: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
try {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/403|ERR_INTERNET_DISCONNECTED|ERR_NETWORK|ERR_FAILED|Failed to fetch|EventSource/.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${relay.port}/check.html`);
  await page.click('button:has-text("점검 시작")');
  await page.waitForFunction(() => window.__check, null, { timeout: 90000 });
  const result = await page.evaluate(() => window.__check);
  for (const s of result.steps) console.log(`${s.state === 'ok' ? '통과' : s.state.padEnd(4)}  ${s.label}${s.note ? `  — ${s.note}` : ''}`);
  if (SHOTS) { await mkdir(SHOTS, { recursive: true }); await page.screenshot({ path: `${SHOTS}/check.png`, fullPage: true }); }
  assert.equal(result.ok, true, '연결 점검의 모든 단계가 통과해야 한다');
  assert.deepEqual(errors, [], '브라우저 오류가 없어야 한다');

  // 한 번 더 눌러도(같은 접속자 재사용) 통과해야 한다.
  await page.evaluate(() => { window.__check = null; });
  await page.click('button:has-text("다시 점검")');
  await page.waitForFunction(() => window.__check, null, { timeout: 90000 });
  assert.equal((await page.evaluate(() => window.__check)).ok, true, '다시 점검도 통과해야 한다');
  assert.equal(Object.keys((relay.hub.root || {}).rooms || {}).length, 0, '점검용 방이 남아 있으면 안 된다');
  console.log('연결 점검 화면: 로컬 시험 서버에서 두 번 모두 통과, 점검용 방 정리 확인');
} finally {
  await browser.close();
  await relay.close();
}
