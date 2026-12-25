// 리허설에서만 새 안내를 사용한다. 실제 로컬 릴레이 외부로는 연결하지 않는다.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const relay = await startRelay({ port: 0, quiet: true });
const base = 'http://127.0.0.1:' + relay.port;
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const errors = [];
try {
  async function open(path) {
    const page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
    page.on('pageerror', e => errors.push(e.message));
    await page.route(url => url.origin !== base, r => r.abort());
    await page.goto(base + path);
    return page;
  }
  const normal = await open('/host.html?new=1');
  await normal.getByRole('button', { name: '탈락 기록 시작', exact: true }).waitFor();
  assert.equal(await normal.getByRole('button', { name: '첫 게임부터 탈락한 사람 기록', exact: true }).count(), 0);
  const rehearsal = await open('/host.html?rehearsal=1&n=2&speed=real');
  const record = rehearsal.getByRole('button', { name: '첫 게임부터 탈락한 사람 기록', exact: true });
  await record.waitFor();
  assert.equal(await rehearsal.getByRole('button', { name: '탈락 기록 시작', exact: true }).count(), 0);
  // 아직 가상 참가자가 준비하지 않았을 때 기다리는 안내와 취소.
  await record.click();
  const waiting = rehearsal.getByText('전원이 준비되면 첫 게임부터 탈락한 사람을 기록해요.', { exact: true });
  await waiting.waitFor();
  await rehearsal.getByRole('button', { name: '시작 취소', exact: true }).click();
  await record.waitFor();
  await record.click();
  // 실제 eve.start 경로로 돌아가고 운영 방의 기록은 시작하지 않는다.
  await rehearsal.getByRole('button', { name: '탈락 기록 끝내기', exact: true }).waitFor({ timeout: 60000 });
  assert.equal(await normal.getByRole('button', { name: '탈락 기록 시작', exact: true }).count(), 1);
  assert.deepEqual(errors, []);
  console.log('리허설 대기실 · 운영 문구 보존, 기다림/취소/재시작 및 기록 시작 통과');
} finally {
  await browser.close();
  await relay.close();
}
