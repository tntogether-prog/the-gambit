// 실제 앱의 공용 화면과 5개의 독립된 모바일 세션을 로컬 릴레이에 연결한다.
// node tests-e2e/main-five.e2e.js  (다른 Chrome 실행 파일은 CHROME으로 지정)
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';
import { mkdir, readFile } from 'node:fs/promises';

const config = (await readFile(new URL('../config.js', import.meta.url), 'utf8'))
  .replace("'black-white': { turnMs: 30000, chooseMs: 30000 }", "'black-white': { turnMs: 300, chooseMs: 300, rounds: 1, extSets: 0 }")
  .replace("'price-market': { pickMs: 100000, showMs: 20000, countMs: 3000 }", "'price-market': { pickMs: 50000, showMs: 1200, countMs: 300 }");
assert.match(config, /'price-market': \{ pickMs: 50000/);
const relay = await startRelay({ host: '127.0.0.1', port: 0, quiet: true, files: { '/config.js': config } });
const base = `http://127.0.0.1:${relay.port}`;
const errors = [], shots = process.env.SHOTS;
let browser;
try {
  browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' });
  if (shots) await mkdir(shots, { recursive: true });
  const open = async (path, width, height, phone = false) => {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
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
  const names = ['다온', '라온', '하늘', '서우', '고양이집사'];
  const phones = await Promise.all(names.map(async (name, i) => {
    const p = await open('/play.html?room=' + code, i ? 390 : 360, i ? 844 : 740, true);
    await p.fill('input[name=name]', name);
    await button(p, '참가하기').tap();
    await p.locator('header .who').waitFor();
    return p;
  }));
  const ids = await Promise.all(phones.map(p => p.evaluate(() => window.__session.uid)));
  const view = () => host.evaluate(() => window.__engine.pub.game.view);
  const actor = async key => {
    const v = await view();
    return phones[ids.indexOf(v.players[v[key]].id)];
  };
  const phase = name => host.waitForFunction(p => window.__engine.pub.game?.view.phase === p, name);
  const rules = async title => {
    await click('게임 고르기');
    await host.locator(`.game-card:has(h3:text-is("${title}"))`).click();
    await click('생존자 전원');
    await click('규칙 안내로');
    await host.locator('.rule-list').waitFor();
    await host.locator('.demo').waitFor();
    await Promise.all(phones.map(p => p.waitForFunction(() => window.__session.pub.phase === 'rules' && window.__session.priv.gb?.window)));
  };
  const abort = async () => {
    await click('게임 중단');
    await click('중단하기');
    await host.locator('.code.xl').waitFor();
  };
  const ui = (p, key) => p.locator(`button[data-ui*='"${key}"']:enabled`).first().tap();
  const confirm = p => p.locator('button.primary[data-send]:enabled').first().tap();
  await host.waitForFunction(() => window.__engine.pub.roster.length === 5);
  await click('탈락 기록 시작');
  await rules('의심 베팅');
  const [a, b] = phones;
  const info = p => p.locator('.gb-open').tap();
  const balance = (p, n) => p.waitForFunction(want => window.__session?.priv?.gb?.bal === want && !window.__session.busy, n);
  const sendOne = async (sender, receiver) => {
    await button(sender, receiver).tap();
    await button(sender, '보낼 내용 확인').tap();
    await button(sender, '확인하고 보내기').tap();
  };
  await info(a);
  await sendOne(a, names[1]);
  await balance(a, 0);
  await button(a, '거두기').tap();
  await balance(a, 1);
  await sendOne(a, names[1]);
  await balance(a, 0);
  await info(b);
  await check(b, 'mail');
  await button(b, '받기').tap();
  await balance(b, 2);
  await b.reload();
  await balance(b, 2);
  assert.ok(await b.evaluate(() => !window.__session.pub.gb && !Object.keys(window.__session.priv.gb.incoming).length));
  console.log('내 정보에서 거두기, 다시 보내기, 받기, 새로고침 후 잔액 유지 확인');
  await click('지금 시작');
  await phase('declare');
  const caller = await actor('caller');
  await ui(caller, 'claim');
  await check(caller, 'doubt-phone');
  await confirm(caller);
  await phase('bet');
  await check(host, 'doubt-host');
  await Promise.all(phones.filter(p => p !== caller).map(async p => {
    await ui(p, 'yes'); await ui(p, 'stake'); await confirm(p);
  }));
  await phase('show');
  await check(host, 'doubt-reveal');
  await abort();
  console.log('의심 베팅 선언, 네 폰 동시 베팅 및 공개 확인');
  await rules('거짓말 전달');
  await click('지금 시작');
  await phase('send');
  const lead = await actor('actor');
  await ui(lead, 'slot'); await ui(lead, 'to'); await ui(lead, 'claim');
  await check(lead, 'relay-phone');
  await confirm(lead);
  await phase('judge');
  const next = await actor('actor');
  await next.locator(`button[data-send*='"peek"']`).tap();
  await phase('relay');
  await check(host, 'relay-host');
  await ui(next, 'to'); await ui(next, 'claim');
  await confirm(next);
  await phase('final');
  const last = await actor('actor');
  await last.locator('button.bfr-judge').first().tap();
  await phase('show');
  await check(host, 'relay-reveal');
  await abort();
  console.log('거짓말 전달의 발신, 몰래 보기, 재전달 및 판정 확인');
  await rules('최저가 시장');
  await check(host, 'price-rules');
  await click('지금 시작');
  for (let r = 1; r <= 10; r++) {
    await host.waitForFunction(r => {
      const v = window.__engine.pub.game?.view;
      return v?.phase === 'pick' && v.round === r;
    }, r);
    await Promise.all(phones.map(async (p, i) => {
      await p.waitForFunction(r => {
        const s = window.__session;
        return s.pub.game?.view.phase === 'pick' && s.priv.view?.round === r && !s.busy;
      }, r);
      await p.locator('button.pm-ticket:enabled').nth(i).tap();
      if (r === 1 && i === 0) await check(p, 'price-phone');
      await confirm(p);
    }));
    if (r === 1) { await phase('show'); await check(host, 'price-host'); }
  }
  await host.locator('.result').waitFor();
  assert.equal(await host.evaluate(() => window.__engine.s.result.res.rankings.flatMap(r => r.ids).length), 5);
  await click('대기실로');
  assert.ok(await host.evaluate(() => window.__engine.s.gb.pending && !window.__engine.s.gb.canSettle));
  console.log('최저가 시장 5명 × 10판 터치, 전원 순위 및 탈락전 전 지급 보류 확인');
  // 판을 짧게 설정한 탈락 매치로 정산부터 준결승 시작·취소까지 확인한다.
  await click('게임 고르기');
  await host.locator('.game-card:has(h3:text-is("흑과 백"))').click();
  for (const name of names.slice(-2)) await host.locator(`.roster .pick:has(.who:text-is("${name}"))`).click();
  await click('규칙 안내로');
  await host.locator('.rule-list').waitFor();
  await click('지금 시작');
  await host.locator('.result').waitFor();
  await click('대기실로');
  await click('갬빗 변동 발표');                                   // 지급 전이면 지급과 발표를 한 번에(Claude 검수 12-18 H1, 따로 누르는 "정산"은 없앰)
  const board = host.locator('.gb-board');
  await board.waitFor();
  assert.equal(await board.locator('li').count(), 4);
  const before = await board.locator('li b').allTextContents();
  const order = await board.locator('li span').allTextContents();
  await board.locator('.gb-changed').waitFor();
  assert.deepEqual(await board.locator('li span').allTextContents(), order);
  assert.notDeepEqual(await board.locator('li b').allTextContents(), before);
  await check(host, 'settlement');
  await click('대기실로');
  const book = await host.evaluate(() => window.__engine.s.gb.bal);
  await click('게임 고르기');
  await host.locator('.game-card:has(h3:text-is("힛스테이"))').click();
  await click('준결승');
  await click('규칙 안내로');
  await host.locator('.rule-list').waitFor();
  await click('지금 시작');
  await phase('open');
  const chips = await host.evaluate(() => window.__engine.s.game.st.start);
  assert.equal(Object.keys(chips).length, 4);
  for (const [uid, n] of Object.entries(chips)) assert.equal(n, 30 + book[uid]);
  await check(host, 'semifinal');
  await abort();
  assert.deepEqual(await host.evaluate(() => window.__engine.s.gb.bal), book);
  console.log('탈락전 후 "갬빗 변동 발표" 한 번으로 지급과 발표, 준결승 칩 전환 및 중단 복원 확인');
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await relay.close();
}
