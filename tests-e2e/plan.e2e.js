// 오늘 게임 짜기. 실제 공용 화면에서 터치·회전·저장·다시 열기를 확인한다(G-1214-191727).
// node tests-e2e/plan.e2e.js (설치된 Chrome, 다른 실행 파일은 CHROME으로 지정)
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const relay = await startRelay({ host: '127.0.0.1', port: 0, quiet: true });
const base = `http://127.0.0.1:${relay.port}`;
let browser;
try {
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route((url) => url.origin !== base, (route) => route.abort());
  page.setDefaultTimeout(5000);
  const control = (act) => page.locator(`[data-act="plan-${act}"]`);
  const tap = (act) => control(act).tap();
  const value = (i) => page.locator('.pl-val').nth(i).innerText();
  const turn = (width, height) => page.setViewportSize({ width, height });
  const rotated = () => page.locator('.sc.pl').evaluate((el) => getComputedStyle(el).transform !== 'none');
  const entry = (r, d) => page.locator(`[data-act="plan-entry"][data-r="${r}"][data-d="${d}"]`);
  // 2라운드와 마지막 라운드의 ±를 실제로 누른다. 화면 밖이면 카드 안에서 해당 열까지 스크롤한다.
  async function checkEntry(r) {
    const number = () => entry(r, 1).locator('..').locator('b').innerText().then((s) => parseInt(s, 10));
    const n = await number();
    await entry(r, -1).tap();
    assert.equal(await number(), n - 1);
    await entry(r, 1).tap();
    assert.equal(await number(), n);
  }
  await page.goto(`${base}/host.html?new=1`);
  await tap('open');
  assert.equal(await value(1), '7');
  await page.locator('[data-act="plan-revive"][data-after="4"]').tap();
  assert.equal(await value(1), '8');
  // 직접 바꾼 결과가 추천 수와 같아도 고정된다. 추천 버튼을 눌러 다시 자동으로 전환한다.
  await page.locator('[data-act="plan-rounds"][data-d="-1"]').tap();
  await page.locator('[data-act="plan-rounds"][data-d="1"]').tap();
  assert.equal(await control('auto').getAttribute('aria-pressed'), 'false');
  await tap('auto');
  assert.equal(await control('auto').getAttribute('aria-pressed'), 'true');
  await tap('rotate');
  assert.ok(await rotated());
  await checkEntry(2);
  await turn(844, 390);
  assert.equal(await rotated(), false);
  assert.equal(await control('rotate').isVisible(), false);
  await checkEntry(2);
  await turn(390, 844);
  await tap('close');
  await tap('open');
  assert.equal(await rotated(), false);
  assert.equal(await value(1), '7');

  // 20명 8라운드 + 4라운드 뒤 1명 부활. 가로 561px에서도 머리 칸 안에 양쪽 버튼과 숫자가 모두 들어간다.
  await tap('auto');
  for (let i = 0; i < 3; i++) await page.locator('[data-act="plan-players"][data-d="1"]').tap();
  await page.locator('[data-act="plan-rounds"][data-d="1"]').tap();
  await page.locator('[data-act="plan-revive"][data-after="4"]').tap();
  assert.equal(await value(0), '20');
  assert.equal(await value(1), '8');
  for (const [w, h] of [[561, 700], [560, 320], [360, 550]]) {
    await turn(w, h);
    if (w <= 560 && w < h) await tap('rotate');
    const overflow = await page.locator('.pl-grid > div').evaluateAll((cells) => cells.some((el) =>
      el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1));
    assert.equal(overflow, false, `${w}×${h} 표가 잘림`);
    await checkEntry(2);
    await checkEntry(8);
  }
  await tap('save');
  await tap('open');
  assert.equal(await rotated(), false);
  assert.equal(await value(0), '20');
  assert.equal(await value(1), '8');
  assert.equal(await control('auto').getAttribute('aria-pressed'), 'false');
  assert.equal(await page.locator('[data-act="plan-revive"][aria-pressed="true"]').getAttribute('data-after'), '4');
  assert.deepEqual(errors, []);
  console.log('오늘 게임 짜기 통과 · 추천과 고정, 기기 회전, 좁은 화면의 입장 인원 ±, 저장 후 다시 열기');
} finally {
  await browser?.close();
  await relay.close();
}
