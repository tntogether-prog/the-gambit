// 잠금 흐름을 실제 브라우저로 확인한다. 로컬 시험 서버를 실제 서버처럼 잠가서(--lock과 같다) 돌린다.
//  - 첫 화면에는 코드 칸 하나뿐이고, 허락받지 않은 기기는 공용 화면 주소를 직접 쳐도 첫 화면으로 돌아온다(방도 생기지 않는다).
//  - 관리자 화면에서 일회용 코드를 만들고, 노트북의 첫 화면에 넣으면 그 노트북이 공용 화면이 된다. 같은 코드는 두 번 못 쓴다.
//  - 참가자는 공용 화면에 뜬 방 코드를 같은 칸에 넣어 들어온다. 틀린 코드는 어느 쪽이든 같은 말만 듣는다.
//  - 관리자가 끊으면 공용 화면이 멈추고(흐리게, 알림 띠) 이미 들어와 있던 폰은 "방이 닫혔습니다"가 되고 새 참가자는 못 들어온다.
//    새 코드를 받으면 같은 방을 이어 열고, 닫혔던 폰은 "다시 들어가기"로 돌아온다.
//  - 공용 화면 사용 기간이 6시간 안으로 남으면 공용 화면 위쪽에 남은 시간이, 대기실에 경고 띠가 보인다.
//  - 연결 점검 화면은 허락받은 기기에서 끝까지 통과하고, 허락받지 않은 기기에서는 이유를 말하고 멈춘다.
//  - 첫 화면 맨 아래 작은 "관리자" 글자를 누르면 관리자 화면(로그인)으로 간다.
//  - 관리자 화면에 코드와 함께 뜨는 QR의 주소를 새 기기에서 열면(카메라로 찍은 것과 같다) 코드를 넣지 않아도 바로 공용 화면이 열린다.
//  - 관리자 화면의 "이 기기를 공용 화면으로"를 누르면 코드를 옮겨 적지 않고 그 기기에서 바로 공용 화면이 열린다.
//  - 관리자 화면 맨 아래 "서버에 있는 방": 공용 화면이 꺼진 뒤 7일이 지난 방은 저절로 지워지고, 켜져 있는 방은 남는다.
//    지우기를 누르면 그 방의 켜짐을 서버에서 다시 보고 경고한다(목록을 읽은 뒤 다시 켜진 방도 경고. 재검수 B2-2).
//    확인 줄을 연 뒤 다른 창이 그 방을 열면 마지막으로 눌러도 지우지 않고 새 경고를 띄운다(재검수 B2-3).
//    손으로 지울 수 있고, 켜져 있는 방을 지우려 하면 확인 줄이 경고한다. 공용 화면은 방에 "아직 쓰는 중"(host/beat)을 적는다(질문 47).
// 실제 서버의 구글 로그인 자리는 시험 서버의 관리자 열쇠가 대신한다. 구글 로그인과 실제 Firebase 규칙은 올린 주소에서 직접 봐야 한다.
//   node tests-e2e/lock.e2e.js        SHOTS=폴더 CHROME=크롬경로 로 바꿀 수 있다

import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const SHOTS = process.env.SHOTS || null;
const SCALE = Number(process.env.SHOT_SCALE) || 1;
const KEY = 'e2e-admin-key';
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(5)}초]`, ...a);
const relay = await startRelay({ port: 0, quiet: true, lock: true, adminKey: KEY });
const base = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
const watch = (page, tag) => {
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/403 \(Forbidden\)|PERMISSION_DENIED/.test(m.text())) errors.push(`${tag} console: ${m.text()}`); });   // 거절(403, 틀린 관리자 열쇠)은 이 시험이 일부러 일으킨다
};
if (SHOTS) await mkdir(SHOTS, { recursive: true });
let shotNo = 0;
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++shotNo).padStart(2, '0')}-${name}.png` }); };
const PHONE = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: SCALE };
const LAPTOP = { viewport: { width: 1366, height: 768 }, deviceScaleFactor: SCALE };
const rooms = () => Object.keys((relay.hub.root || {}).rooms || {});
const enter = async (page, code) => { await page.fill('#enter input', code); await page.click('#enter button'); };

try {
  // ----- 1. 허락받지 않은 노트북 -----
  const laptop = await (await browser.newContext(LAPTOP)).newPage();
  watch(laptop, '노트북');
  await laptop.goto(`${base}/index.html`);
  await laptop.waitForSelector('#enter input');
  assert.equal(await laptop.locator('button').count(), 1, '첫 화면의 버튼은 "들어가기" 하나뿐이다(공용 화면 열기가 없다)');
  assert.deepEqual(await laptop.locator('a').evaluateAll((as) => as.map((a) => [a.textContent.trim(), a.getAttribute('href')])), [['관리자', 'admin.html']], '링크는 맨 아래 "관리자" 하나뿐이다');
  assert.equal(await laptop.locator('#enter input').count(), 1, '코드 칸은 하나다');
  await shot(laptop, '노트북-첫-화면');

  for (const path of ['host.html', 'host.html?new=1', 'host.html?room=ABCDE']) {
    await laptop.goto(`${base}/${path}`);
    await laptop.waitForURL(/index\.html$/);
    await laptop.waitForSelector('#enter input');
  }
  assert.deepEqual(rooms(), [], '허락받지 않은 기기가 공용 화면 주소를 직접 쳐도 방이 생기지 않는다');
  log('허락받지 않은 노트북: 공용 화면 주소를 직접 쳐도 첫 화면으로 돌아옴');

  await enter(laptop, 'zzzzzz');                                   // 없는 일회용 코드(여섯 글자)
  await laptop.waitForSelector('h1:has-text("들어갈 수 없습니다")');
  const deniedText = (await laptop.textContent('main')).replace(/\s+/g, ' ').trim();
  await shot(laptop, '노트북-틀린-코드');
  await laptop.click('a:has-text("코드 다시 넣기")');
  await laptop.waitForSelector('#enter input');
  await enter(laptop, 'zzzzz');                                    // 없는 방 코드(다섯 글자)
  await laptop.waitForSelector('h1:has-text("들어갈 수 없습니다")');
  assert.equal((await laptop.textContent('main')).replace(/\s+/g, ' ').trim(), deniedText, '틀린 코드는 어느 쪽이든 같은 말만 보여 준다');
  assert.deepEqual(rooms(), []);
  await laptop.goto(`${base}/index.html`);
  await laptop.click('a:has-text("관리자")');                      // 맨 아래 "관리자"는 누구에게나 보이지만, 열리는 것은 로그인 화면뿐이다
  await laptop.waitForURL(/admin\.html$/);
  await laptop.waitForSelector('button:has-text("Google 계정으로 로그인")');
  assert.equal(await laptop.locator('[data-act=make]').count(), 0);

  // ----- 2. 관리자 화면에서 코드 만들기 -----
  const admin = await (await browser.newContext(PHONE)).newPage();
  watch(admin, '관리자');
  await admin.goto(`${base}/admin.html`);
  await admin.waitForSelector('button:has-text("Google 계정으로 로그인")');
  await shot(admin, '관리자-로그인');
  await admin.goto(`${base}/admin.html?key=wrong-key`);
  await admin.waitForSelector('button:has-text("Google 계정으로 로그인")');
  assert.equal(await admin.locator('[data-act=make]').count(), 0, '열쇠가 틀리면 관리자 화면이 열리지 않는다');
  await admin.goto(`${base}/admin.html?key=${KEY}`);
  await admin.waitForSelector('button:has-text("일회용 코드 만들기")');
  assert.match(await admin.textContent('main'), /지금 공용 화면으로 쓰는 기기가 없습니다/);
  await admin.waitForSelector('.admin-rooms:has-text("서버에 남은 방이 없습니다")');
  await shot(admin, '관리자-처음');
  await admin.click('button:has-text("일회용 코드 만들기")');
  await admin.waitForSelector('[data-code]');
  const code1 = (await admin.textContent('[data-code]')).trim();
  assert.match(code1, /^[A-Z2-9]{6}$/, '일회용 코드는 여섯 글자다');
  assert.match(await admin.textContent('main'), /(9분 \d+초|10분 0초) 안에 한 번만 쓸 수 있습니다/);
  assert.equal(await admin.getAttribute('[data-qr]', 'data-qr'), `${base}/host.html?key=${code1}&go=1`, 'QR에는 사이트 주소와 코드가 함께 들어 있다');
  assert.equal(await admin.locator('[data-qr] svg.qr path').count(), 1, 'QR 그림이 있다');
  assert.equal((await admin.textContent('[data-site]')).trim(), `127.0.0.1:${relay.port}`, '불러 줄 사이트 주소가 코드와 함께 보인다');
  await shot(admin, '관리자-코드');
  log(`관리자 화면: 일회용 코드 ${code1}`);

  // ----- 3. 노트북에 코드를 넣어 공용 화면으로 -----
  await laptop.goto(`${base}/index.html`);
  await laptop.waitForSelector('#enter input');
  await laptop.fill('#enter input', code1.toLowerCase());          // 소문자로 넣어도 된다
  await shot(laptop, '노트북-코드-넣기');
  await laptop.click('#enter button');
  await laptop.waitForSelector('.pill.ok:has-text("이 기기를 공용 화면으로 쓸 수 있습니다")');
  assert.match(await laptop.textContent('main'), /내일 \d\d:\d\d까지 · 그 전에 관리자가 끊을 수 있습니다/);
  await shot(laptop, '노트북-허락됨');
  await admin.waitForSelector('.admin-dev');
  assert.match(await admin.textContent('.toast'), /코드가 쓰였습니다/);
  assert.equal(await admin.locator('[data-code]').count(), 0, '쓰인 코드는 관리자 화면에서 사라진다');
  await shot(admin, '관리자-코드-쓰임');

  // 같은 코드를 다른 기기가 넣으면 안 된다.
  const other = await (await browser.newContext(LAPTOP)).newPage();
  watch(other, '다른 기기');
  await other.goto(`${base}/index.html`);
  await enter(other, code1);
  await other.waitForSelector('h1:has-text("들어갈 수 없습니다")');
  await other.goto(`${base}/host.html`);
  await other.waitForURL(/index\.html$/);
  assert.equal(await admin.locator('.admin-dev').count(), 1, '허락된 기기는 여전히 하나다');
  log('같은 코드를 다른 기기가 넣으면 거절됨');

  await laptop.click('a:has-text("공용 화면 열기")');
  await laptop.waitForSelector('.code.xl');
  const room = (await laptop.textContent('.code.xl')).trim();
  assert.deepEqual(rooms(), [room]);
  // 화면 꺼짐 방지를 지원하지 않는 브라우저의 별도 경고도 같은 색이다.
  assert.equal(await laptop.locator('.pill.hot:has-text("사용 기간")').count(), 0, '허락이 넉넉히 남았을 때는 남은 시간을 띄우지 않는다');
  await shot(laptop, '공용-화면-대기실');
  await admin.waitForSelector('.admin-dev .pill.ok:has-text("공용 화면 켜짐")');
  const devText = (await admin.textContent('.admin-dev')).replace(/\s+/g, ' ');
  assert.match(devText, /크롬 · 리눅스/);
  assert.match(devText, new RegExp(`오늘 \\d\\d:\\d\\d에 코드 넣음 · 방 ${room} · (23시간 \\d+분|24시간 \\d+분) 남음`));
  await shot(admin, '관리자-허락한-기기');
  log(`공용 화면이 열림: 방 ${room}`);

  // ----- 3-1. 서버에 있는 방: 오래된 방은 저절로 지워지고, 켜져 있는 방은 남는다(질문 47) -----
  const beat = () => (((relay.hub.root.rooms || {})[room] || {}).host || {}).beat;
  for (let i = 0; i < 50 && !beat(); i++) await laptop.waitForTimeout(100);
  assert.equal(beat().phase, 'lobby', '공용 화면이 방에 진행 단계를 적는다');
  assert.ok(Math.abs(beat().at - Date.now()) < 60000, '공용 화면이 방에 지금 시각을 적는다');
  const hourMs = 3600e3;
  const doc = (pub) => ({ v: 1, j: JSON.stringify(pub) });
  relay.hub.seed('rooms/OLDRM', { meta: { hostUid: 'OLDHOST', createdAt: Date.now() - 200 * hourMs }, host: { lock: { sid: 'x', at: Date.now() - 193 * hourMs } }, public: doc({ phase: 'lobby', eve: null }) });
  relay.hub.seed('rooms/WEEK6', { meta: { hostUid: 'U8', createdAt: Date.now() - 150 * hourMs }, host: { beat: { at: Date.now() - 145 * hourMs, phase: 'lobby', game: '' } }, public: doc({ phase: 'lobby', eve: null }) });
  relay.hub.seed('rooms/RECNT', { meta: { hostUid: 'U9', createdAt: Date.now() - 3 * hourMs }, host: { beat: { at: Date.now() - 2 * hourMs, phase: 'result', game: '네모 세기' } },
    players: { a: { name: '가' }, b: { name: '나' } }, public: doc({ phase: 'result', eve: { n: 3, out: {} } }) });
  await admin.click('.admin-rooms button:has-text("새로 고침")');
  await admin.waitForSelector('.toast:has-text("오래된 방 1개를 지웠습니다")');
  assert.deepEqual(rooms().sort(), [room, 'RECNT', 'WEEK6'].sort(), '공용 화면이 꺼진 뒤 7일이 지난 방(8일 전)만 지워지고 6일 된 방은 남는다');
  assert.match(await admin.textContent('.admin-rooms'), /공용 화면이 꺼진 뒤 7일이 지난 방은/);
  assert.deepEqual(await admin.locator('.admin-room').evaluateAll((els) => els.map((e) => e.getAttribute('data-room'))), [room, 'RECNT', 'WEEK6'], '켜져 있는 방이 맨 위');
  const liveText = (await admin.textContent(`.admin-room[data-room="${room}"]`)).replace(/\s+/g, ' ');
  assert.match(liveText, /공용 화면 켜짐 · 크롬 · 리눅스/);
  assert.match(liveText, /대기실 · 참가자 0명/);
  assert.match(liveText, /공용 화면이 켜져 있어 지우지 않음/);
  const offText = (await admin.textContent('.admin-room[data-room="RECNT"]')).replace(/\s+/g, ' ');
  assert.match(offText, /꺼져 있음/);
  assert.match(offText, /결과 화면 · 네모 세기 · 참가자 2명 · 탈락 기록 게임 3개/);
  assert.match(offText, /마지막으로 켜져 있던 때 (오늘|어제) \d\d:\d\d · \d+월 \d+일 \d\d:\d\d에 저절로 지워짐/);
  await shot(admin, '관리자-방-목록');
  await admin.click(`.admin-room[data-room="${room}"] button:has-text("지우기")`);
  await admin.waitForSelector(`.admin-room[data-room="${room}"] .admin-ask.hot:has-text("지금 공용 화면이 켜져 있는 방입니다")`);
  await shot(admin, '관리자-켜진-방-지우기-확인');
  await admin.click(`.admin-room[data-room="${room}"] button:has-text("취소")`);
  assert.equal(await admin.locator('.admin-ask').count(), 0);
  // 재검수 B2-2: 목록을 읽은 뒤 RECNT의 공용 화면이 다시 켜져 표시를 새로 적었다. 목록에는 아직 "꺼져 있음"이지만, 지우기를 누르면 서버에서 다시 보고 경고한다
  const oldBeat = relay.hub.root.rooms.RECNT.host.beat;
  relay.hub.seed('rooms/RECNT/host/beat', { at: Date.now(), phase: 'play', game: '흑과 백' });
  assert.match((await admin.textContent('.admin-room[data-room="RECNT"]')).replace(/\s+/g, ' '), /꺼져 있음/, '목록은 아직 예전 것');
  await admin.click('.admin-room[data-room="RECNT"] button:has-text("지우기")');
  await admin.waitForSelector('.admin-room[data-room="RECNT"] .admin-ask.hot:has-text("지금 공용 화면이 켜져 있는 방입니다")');
  assert.match((await admin.textContent('.admin-room[data-room="RECNT"]')).replace(/\s+/g, ' '), /공용 화면 켜짐/, '다시 읽은 표시로 그 줄도 바뀐다');
  await admin.click('.admin-room[data-room="RECNT"] button:has-text("취소")');
  relay.hub.seed('rooms/RECNT/host/beat', oldBeat);   // 다시 꺼진 것으로 되돌린다(2시간 전)
  await admin.click('.admin-room[data-room="RECNT"] button:has-text("지우기")');
  await admin.waitForSelector('.admin-room[data-room="RECNT"] .admin-ask button.danger');
  assert.match((await admin.textContent('.admin-room[data-room="RECNT"] .admin-ask')).replace(/\s+/g, ' '), /RECNT 방을 지울까요\? 참가자 명단\(2명\)과 탈락 기록\(게임 3개\)도 함께 사라집니다\. 되돌릴 수 없습니다\./);
  await shot(admin, '관리자-방-지우기-확인');
  // 재검수 B2-3: 꺼진 방이라 경고 없이 확인 줄이 뜬 뒤, 누르기 전에 다른 창이 그 방을 열었다(새 표식과 "아직 쓰는 중").
  // 마지막으로 누를 때 서버의 방을 다시 비교하므로 지우지 않고, 지금 모습으로 새 경고를 띄운다
  relay.hub.seed('rooms/RECNT/host/beat', { at: Date.now(), phase: 'lobby', game: '' });
  relay.hub.seed('rooms/RECNT/host/lock', { sid: 'other-window', at: Date.now() });
  await admin.click('.admin-room[data-room="RECNT"] .admin-ask button.danger');
  await admin.waitForSelector('.admin-room[data-room="RECNT"] .admin-ask.hot:has-text("방금 이 방의 상태가 바뀌어 지우지 않았습니다")');
  assert.ok(relay.hub.root.rooms.RECNT, '확인 줄을 연 뒤 바뀐 방은 지우지 않는다');
  assert.match((await admin.textContent('.admin-room[data-room="RECNT"]')).replace(/\s+/g, ' '), /공용 화면 켜짐.*지금 공용 화면이 켜져 있는 방입니다/, '그 줄과 확인 줄이 지금 모습으로 바뀐다');
  await shot(admin, '관리자-누르기-직전에-바뀐-방');
  await admin.click('.admin-room[data-room="RECNT"] button:has-text("취소")');
  relay.hub.seed('rooms/RECNT/host/beat', oldBeat);   // 다시 꺼진 것으로 되돌린다
  relay.hub.seed('rooms/RECNT/host/lock', null);
  await admin.click('.admin-room[data-room="RECNT"] button:has-text("지우기")');
  await admin.waitForSelector('.admin-room[data-room="RECNT"] .admin-ask button.danger');
  assert.equal(await admin.locator('.admin-room[data-room="RECNT"] .admin-ask.hot').count(), 0, '꺼진 방은 다시 경고 없이 묻는다');
  await admin.click('.admin-room[data-room="RECNT"] .admin-ask button.danger');
  await admin.waitForSelector('.toast:has-text("RECNT 방을 지웠습니다")');
  assert.deepEqual(rooms().sort(), [room, 'WEEK6'].sort(), '손으로 지운 방이 서버에서 사라진다');
  assert.equal(await admin.locator('.admin-room').count(), 2);
  // 재검수 G-1214-024738의 B2-4: 목록을 읽은 뒤 다른 기기(U7)가 WEEK6을 이어받았다. "아직 쓰는 중" 표시는 아직 없고, U7의 허락 기록에만 "이 방을 켜 둠"이 적혀 있다.
  // 목록은 옛 주인(U8)으로 계산해 "꺼져 있음"이다. 지우기를 누르면 다시 읽은 주인으로 그 줄을 고쳐 켜짐 경고를 띄워야 한다(고치기 전에는 경고 없이 지웠다)
  relay.hub.seed('hosts/U7', { code: 'TAKE77', until: Date.now() + hourMs, at: Date.now(), label: '태블릿', on: true, room: 'WEEK6' });
  relay.hub.seed('rooms/WEEK6/meta/hostUid', 'U7');
  assert.match((await admin.textContent('.admin-room[data-room="WEEK6"]')).replace(/\s+/g, ' '), /꺼져 있음/, '목록은 아직 옛 주인으로 본다');
  await admin.click('.admin-room[data-room="WEEK6"] button:has-text("지우기")');
  await admin.waitForSelector('.admin-room[data-room="WEEK6"] .admin-ask.hot:has-text("지금 공용 화면이 켜져 있는 방입니다")');
  assert.match((await admin.textContent('.admin-room[data-room="WEEK6"]')).replace(/\s+/g, ' '), /공용 화면 켜짐 · 태블릿/, '다시 읽은 주인으로 그 줄도 바뀐다');
  await admin.waitForSelector('.toast', { state: 'detached', timeout: 6000 }).catch(() => {});   // 앞 단계의 알림("RECNT 방을 지웠습니다")이 확인 줄을 가리지 않게
  await shot(admin, '관리자-방금-이어받은-방-지우기-확인');
  await admin.click('.admin-room[data-room="WEEK6"] button:has-text("취소")');
  relay.hub.seed('hosts/U7', null);
  // B2-5: 목록에는 있지만 서버에서는 이미 지워진 방. 확인 줄을 띄우지 않고 이미 없다고 알린다(예전에는 기준 없이 확인 줄이 떠서, 누르기 전에 같은 코드로 생긴 새 방을 지울 수 있었다)
  relay.hub.seed('rooms/WEEK6', null);
  await admin.click('.admin-room[data-room="WEEK6"] button:has-text("지우기")');
  await admin.waitForSelector('.toast:has-text("WEEK6 방은 이미 지워져 있었습니다")');
  assert.equal(await admin.locator('.admin-room[data-room="WEEK6"]').count(), 0, '그 줄을 뺀다');
  assert.equal(await admin.locator('.admin-ask').count(), 0, '확인 줄을 띄우지 않는다');
  // 같은 코드로 새 방이 생겼으면(만든 시각이 다르면) 참가자 수도 새 방의 것으로 다시 읽어 묻는다
  relay.hub.seed('rooms/GEN01', { meta: { hostUid: 'U5', createdAt: Date.now() - 150 * hourMs }, host: { beat: { at: Date.now() - 145 * hourMs, phase: 'lobby', game: '' } },
    players: { a: { name: '가' }, b: { name: '나' }, c: { name: '다' } }, public: doc({ phase: 'lobby', eve: null }) });
  await admin.click('.admin-rooms button:has-text("새로 고침")');
  await admin.waitForSelector('.admin-room[data-room="GEN01"]');
  assert.match((await admin.textContent('.admin-room[data-room="GEN01"]')).replace(/\s+/g, ' '), /참가자 3명/);
  relay.hub.seed('rooms/GEN01', { meta: { hostUid: 'U6', createdAt: Date.now() - hourMs }, host: { beat: { at: Date.now() - 50 * 60e3, phase: 'lobby', game: '' } },
    players: { a: { name: '가' }, b: { name: '나' }, c: { name: '다' }, d: { name: '라' }, e: { name: '마' } }, public: doc({ phase: 'lobby', eve: null }) });
  await admin.click('.admin-room[data-room="GEN01"] button:has-text("지우기")');
  await admin.waitForSelector('.admin-room[data-room="GEN01"] .admin-ask button.danger');
  assert.match((await admin.textContent('.admin-room[data-room="GEN01"] .admin-ask')).replace(/\s+/g, ' '), /참가자 명단\(5명\)/, '새 방의 참가자 수로 묻는다');
  await admin.click('.admin-room[data-room="GEN01"] .admin-ask button.danger');
  await admin.waitForSelector('.toast:has-text("GEN01 방을 지웠습니다")');
  assert.deepEqual(rooms().sort(), [room].sort());
  log('방 목록: 방금 이어받은 켜진 방은 경고, 이미 지워진 방은 확인 줄 없이 알림, 새로 생긴 같은 코드의 방은 새로 읽어 물음');
  // 재검수 G-1214-034007의 B2-6: 같은 방(같은 주인·세대)에 목록을 읽은 뒤 사람이 들어오고 게임이 끝났다. 확인 줄은 지금 수로 묻고,
  // 확인 줄을 띄운 뒤 또 늘면 누르는 순간 멈추고 다시 묻는다
  relay.hub.seed('rooms/GROW1', { meta: { hostUid: 'U4', createdAt: Date.now() - 5 * hourMs }, host: { beat: { at: Date.now() - 4 * hourMs, phase: 'lobby', game: '' } },
    public: doc({ phase: 'lobby', eve: null }) });
  await admin.click('.admin-rooms button:has-text("새로 고침")');
  await admin.waitForSelector('.admin-room[data-room="GROW1"]');
  assert.match((await admin.textContent('.admin-room[data-room="GROW1"]')).replace(/\s+/g, ' '), /참가자 0명/);
  relay.hub.seed('rooms/GROW1/players', { a: { name: '가' }, b: { name: '나' }, c: { name: '다' }, d: { name: '라' }, e: { name: '마' } });
  relay.hub.seed('rooms/GROW1/public', doc({ phase: 'lobby', eve: { n: 2, out: {} } }));
  await admin.click('.admin-room[data-room="GROW1"] button:has-text("지우기")');
  await admin.waitForSelector('.admin-room[data-room="GROW1"] .admin-ask button.danger');
  assert.match((await admin.textContent('.admin-room[data-room="GROW1"] .admin-ask')).replace(/\s+/g, ' '), /참가자 명단\(5명\)과 탈락 기록\(게임 2개\)도 함께 사라집니다/, '목록을 읽은 뒤 늘어난 수로 묻는다');
  relay.hub.seed('rooms/GROW1/players/f', { name: '바' });
  await admin.click('.admin-room[data-room="GROW1"] .admin-ask button.danger');
  await admin.waitForSelector('.admin-room[data-room="GROW1"] .admin-ask.hot:has-text("참가자나 게임 기록이 늘었을 수 있습니다")');
  assert.ok(relay.hub.root.rooms.GROW1, '확인 줄을 띄운 뒤 사람이 늘면 지우지 않는다');
  assert.match((await admin.textContent('.admin-room[data-room="GROW1"] .admin-ask')).replace(/\s+/g, ' '), /참가자 명단\(6명\)/);
  // 재검수 G-1214-034007: 서버를 읽지 못하면 "다시 확인"만 보인다(지우기·열기 버튼 없음). 관리자 화면의 서버 연결에 한 번만 읽기 실패를 끼워 넣는다
  const failOnce = (path) => admin.evaluate((p) => {
    const c = window.__adminConn(); const get = c.get.bind(c);
    c.get = (q) => { if (q === p) { c.get = get; return Promise.reject(new Error('시험: 읽기 실패')); } return get(q); };
  }, path);
  await admin.click('.admin-room[data-room="GROW1"] button:has-text("취소")');
  await failOnce('rooms/GROW1');
  await admin.click('.admin-room[data-room="GROW1"] button:has-text("지우기")');
  await admin.waitForSelector('.admin-room[data-room="GROW1"] .admin-ask.hot:has-text("이 방을 서버에서 다시 읽지 못했습니다")');
  assert.equal(await admin.locator('.admin-room[data-room="GROW1"] .admin-ask button.danger').count(), 0, '읽지 못하면 지우기 버튼이 없다');
  await admin.click('.admin-room[data-room="GROW1"] .admin-ask button:has-text("다시 확인")');
  await admin.waitForSelector('.admin-room[data-room="GROW1"] .admin-ask button.danger');
  await admin.click('.admin-room[data-room="GROW1"] button:has-text("취소")');
  // B2-7: 다시 열기도 읽지 못하면 열지 않고 "다시 확인"만. 켜진 방으로 만들어 두면 다시 확인 뒤에도 바로 넘어가지 않고 한 번 더 묻는다
  relay.hub.seed('rooms/GROW1/host/beat', { at: Date.now(), phase: 'lobby', game: '' });
  await failOnce('rooms/GROW1');
  await admin.click('.admin-room[data-room="GROW1"] button:has-text("이 기기에서 다시 열기")');
  await admin.waitForSelector('.admin-room[data-room="GROW1"] .admin-ask.hot:has-text("이 방을 서버에서 다시 읽지 못했습니다")');
  assert.equal(await admin.locator('.admin-room[data-room="GROW1"] button:has-text("이 기기에서 열기")').count(), 0, '읽지 못하면 열기 버튼이 없다');
  await admin.waitForSelector('.toast', { state: 'detached', timeout: 6000 }).catch(() => {});   // 앞 단계의 알림이 확인 줄을 가리지 않게
  await shot(admin, '관리자-다시-열기-읽기-실패');
  await admin.click('.admin-room[data-room="GROW1"] .admin-ask button:has-text("다시 확인")');
  await admin.waitForSelector('.admin-room[data-room="GROW1"] button:has-text("이 기기에서 열기")');
  await admin.click('.admin-room[data-room="GROW1"] button:has-text("취소")');
  // B2-7: 목록에 보이던 방이 첫 클릭 전에 지워지고 같은 코드로 꺼진 새 방이 생겼다. 바로 열지 않고 그 줄만 바꾼 뒤 다시 고르게 한다
  const codesBefore = Object.keys(relay.hub.root.hostCodes || {}).length;
  relay.hub.seed('rooms/GROW1', { meta: { hostUid: 'U3', createdAt: Date.now() - hourMs }, host: { beat: { at: Date.now() - 50 * 60e3, phase: 'lobby', game: '' } }, public: doc({ phase: 'lobby', eve: null }) });
  await admin.click('.admin-room[data-room="GROW1"] button:has-text("이 기기에서 다시 열기")');
  await admin.waitForSelector('.toast:has-text("GROW1 방이 방금 새로 만들어진 방으로 바뀌었습니다")');
  assert.match(admin.url(), /admin\.html/, '공용 화면으로 넘어가지 않는다');
  assert.equal(Object.values(relay.hub.root.hostCodes || {}).filter((c) => c && c.room === 'GROW1').length, 0, '그 방을 이어받을 코드를 만들지 않는다');
  assert.ok(Object.keys(relay.hub.root.hostCodes || {}).length <= codesBefore);
  assert.match((await admin.textContent('.admin-room[data-room="GROW1"]')).replace(/\s+/g, ' '), /참가자 0명/, '그 줄은 새 방의 모습');
  relay.hub.seed('rooms/GROW1', null);
  await admin.click('.admin-rooms button:has-text("새로 고침")');
  await admin.waitForFunction(() => !document.querySelector('.admin-room[data-room="GROW1"]'));
  log('방 목록: 늘어난 참가자·게임 수로 다시 묻기, 읽지 못하면 다시 확인만, 첫 클릭 전에 새 방으로 바뀌면 열지 않음');
  log('방 목록: 오래된 방은 저절로, 꺼진 방은 손으로 지움. 켜져 있는 방은 남음');

  // ----- 4. 참가자는 같은 칸에 방 코드를 넣는다 -----
  const phone = await (await browser.newContext(PHONE)).newPage();
  watch(phone, '폰');
  await phone.goto(`${base}/`);
  await phone.waitForSelector('#enter input');
  await shot(phone, '폰-첫-화면');
  await enter(phone, room);
  await phone.waitForSelector('form[data-form=name] input');
  await phone.fill('form[data-form=name] input', '가온');
  await phone.click('form[data-form=name] button');
  await laptop.waitForSelector('text=가온');
  await phone.goto(`${base}/play.html`);                           // 코드 없이 참가 화면 주소를 치면 첫 화면으로 간다
  await phone.waitForURL(/index\.html\?code=1$/);
  await phone.goto(`${base}/host.html`);                           // 폰에서 공용 화면 주소를 쳐도 마찬가지
  await phone.waitForURL(/index\.html$/);
  log('참가자: 첫 화면의 코드 칸에 방 코드를 넣어 입장');

  // ----- 5. 연결 점검 -----
  const check = await laptop.context().newPage();                  // 허락받은 노트북과 같은 브라우저
  watch(check, '점검');
  await check.goto(`${base}/check.html`);
  await check.click('button:has-text("점검 시작")');
  await check.waitForFunction(() => window.__check, null, { timeout: 90000 });
  const result = await check.evaluate(() => window.__check);
  for (const s of result.steps) console.log(`        ${s.state === 'ok' ? '통과' : s.state.padEnd(4)}  ${s.label}${s.note ? `  — ${s.note}` : ''}`);
  assert.equal(result.ok, true, '허락받은 기기에서는 연결 점검이 끝까지 통과한다');
  assert.match(result.steps.find((s) => s.label.includes('공용 화면으로 쓸 수 있는지')).note, /사용 기간 2[34]시간 \d+분 남음/);
  assert.equal(result.steps.find((s) => s.label === '코드를 넣지 않은 기기는 방을 만들 수 없음').note, '', '잠근 서버에서는 실제로 거절되는지 확인한다');
  if (SHOTS) await check.screenshot({ path: `${SHOTS}/${String(++shotNo).padStart(2, '0')}-연결-점검-허락받은-기기.png`, fullPage: true });
  await check.close();
  assert.deepEqual(rooms(), [room], '점검용 방은 지워지고 공용 화면의 방만 남는다');
  assert.equal(relay.hub.root.hosts[Object.keys(relay.hub.root.hosts)[0]].room, room, '점검이 끝나면 허락 기록의 방 표시가 원래대로 돌아온다');

  await other.goto(`${base}/check.html`);
  await other.click('button:has-text("점검 시작")');
  await other.waitForFunction(() => window.__check, null, { timeout: 90000 });
  const refused = await other.evaluate(() => window.__check);
  assert.equal(refused.ok, false);
  assert.match(refused.steps.find((s) => s.state === 'fail').note, /이 기기는 공용 화면으로 쓸 수 없습니다/);
  assert.ok(refused.steps.slice(-1)[0].state === 'skip', '허락이 없으면 뒤 단계는 건너뛴다');
  if (SHOTS) await other.screenshot({ path: `${SHOTS}/${String(++shotNo).padStart(2, '0')}-연결-점검-허락-없는-기기.png`, fullPage: true });
  assert.deepEqual(rooms(), [room]);
  log('연결 점검: 허락받은 기기는 통과, 허락 없는 기기는 이유를 말하고 멈춤');

  // ----- 6. 공용 화면 사용 기간이 6시간 안으로 남으면 위쪽 띠에 남은 시간, 대기실에 경고 띠가 보인다(12월 14일 YS) -----
  const hostUid = relay.hub.root.rooms[room].meta.hostUid;
  const full = relay.hub.root.hosts[hostUid].until;
  relay.hub.seed(`hosts/${hostUid}/until`, Date.now() + 7 * 3600000);              // 7시간: 아직 아무것도 안 뜬다
  await laptop.waitForTimeout(800);
  assert.equal(await laptop.locator('.pill.hot:has-text("사용 기간")').count(), 0);
  assert.equal(await laptop.locator('.banner.hot:has-text("사용 기간이")').count(), 0);
  relay.hub.seed(`hosts/${hostUid}/until`, Date.now() + 5.5 * 3600000);            // 5시간 30분: 둘 다 뜬다
  await laptop.waitForSelector('.pill.hot:has-text("사용 기간 5시간")');
  assert.match(await laptop.textContent('.pill.hot:has-text("사용 기간")'), /사용 기간 5시간 (29|30)분 남음/);
  const warn = await laptop.textContent('.banner.hot:has-text("사용 기간이")');
  assert.match(warn, /이 기기의 공용 화면 사용 기간이 5시간 (29|30)분 남았습니다/);
  assert.match(warn, /시작 전에 관리자에게 새 코드를 받아/);
  await shot(laptop, '공용-화면-사용-기간-6시간-안-대기실-경고');
  // 경고 띠의 "첫 화면"에서 새 코드를 넣고 "공용 화면 열기", "이어서 열기"를 누르면 다시 하루가 되고 같은 방이 그대로 열린다(띠에 적은 그대로)
  await laptop.click('.banner.hot a:has-text("첫 화면")');
  await laptop.waitForSelector('#enter input');                    // 사용 기간이 남아 있어도 이 링크는 코드 칸을 보여 준다(index.html?code=1)
  await admin.click('button:has-text("일회용 코드 만들기")');
  await admin.waitForSelector('[data-code]');
  const renew = (await admin.textContent('[data-code]')).trim();
  await enter(laptop, renew);
  await laptop.waitForSelector('a:has-text("공용 화면 열기")');
  await laptop.click('a:has-text("공용 화면 열기")');
  await laptop.waitForSelector('a:has-text("이어서 열기")');
  await laptop.click('a:has-text("이어서 열기")');
  await laptop.waitForSelector('.code.xl');
  assert.equal((await laptop.textContent('.code.xl')).trim(), room, '새 코드로 같은 방을 이어서 연다');
  assert.ok(relay.hub.root.hosts[hostUid].until > Date.now() + 23 * 3600000, '새 코드를 넣으면 그때부터 다시 하루');
  await laptop.waitForSelector('text=가온');
  assert.equal(await laptop.locator('.pill.hot:has-text("사용 기간")').count(), 0);
  assert.equal(await laptop.locator('.banner.hot:has-text("사용 기간이")').count(), 0);
  await admin.waitForSelector('button:has-text("일회용 코드 만들기")');   // 쓴 코드는 관리자 화면에서 내려간다(뒤 단계가 새 코드를 만든다)
  const renewed = relay.hub.root.hosts[hostUid].until;
  relay.hub.seed(`hosts/${hostUid}/until`, Date.now() + 25 * 60000);
  await laptop.waitForSelector('.pill.hot:has-text("사용 기간 2")');
  assert.match(await laptop.textContent('.pill.hot:has-text("사용 기간")'), /사용 기간 2[45]분 \d+초 남음/);
  await shot(laptop, '공용-화면-허락-곧-끝남');
  relay.hub.seed(`hosts/${hostUid}/until`, renewed);
  await laptop.waitForSelector('.pill.hot:has-text("사용 기간")', { state: 'detached' });
  await laptop.waitForSelector('.banner.hot:has-text("사용 기간이")', { state: 'detached' });
  log('사용 기간 경고: 7시간 남으면 없음, 6시간 안이면 위쪽 띠와 대기실 경고, 경고 띠에서 새 코드를 넣으면 다시 하루·같은 방');

  // ----- 7. 관리자가 끊는다 -----
  await phone.goto(`${base}/play.html?room=${room}`);              // 가온의 폰을 다시 방에 둔다(4에서 다른 주소로 옮겨 갔다)
  await phone.waitForSelector('.topbar .who:has-text("가온")');
  await admin.click('button:has-text("지금 끊기")');
  await admin.waitForSelector('text=이 기기를 끊을까요?');
  await shot(admin, '관리자-끊기-확인');
  await admin.click('button:has-text("취소")');
  assert.equal(await admin.locator('.admin-dev').count(), 1);
  await admin.click('button:has-text("지금 끊기")');
  await admin.click('.admin-dev button.danger:has-text("끊기"):not(:has-text("지금"))');
  await admin.waitForSelector('text=지금 공용 화면으로 쓰는 기기가 없습니다');
  await laptop.waitForSelector('.banner.bad:has-text("공용 화면 사용 기간이 끝나 진행을 멈췄습니다")');
  await laptop.waitForSelector('main.stage.halted');               // 멈춘 화면은 흐리게 남고 버튼이 눌리지 않는다(GPT 검수 A1)
  assert.ok(await laptop.evaluate(() => window.__engine.halted && window.__engine.halted.reason === 'grant'), '엔진이 멈췄다');
  const haltNote = await laptop.evaluate((r) => JSON.parse(localStorage.getItem(`gambit.host.run.${r}`)), room);
  assert.equal(haltNote && haltNote.halt, 'grant', '이 방의 멈춘 때와 까닭을 브라우저에 적어 둔다(다시 열 때 이어 가려고, 방마다 따로)');
  await shot(laptop, '공용-화면-끊김');
  assert.equal(relay.hub.root.hostCodes, undefined, '끊으면 그 기기가 쓴 코드도 지워진다');
  await phone.waitForSelector('h1:has-text("방이 닫혔습니다")');    // 이미 들어와 있던 폰도 닫힌다(GPT 검수 A2)
  assert.equal(await phone.locator('a:has-text("다시 들어가기")').count(), 1);
  await shot(phone, '폰-방이-닫힘');

  const late = await (await browser.newContext(PHONE)).newPage();
  watch(late, '늦은 폰');
  await late.goto(`${base}/`);
  await enter(late, room);
  await late.waitForSelector('h1:has-text("들어갈 수 없습니다")');
  await shot(late, '폰-끊긴-방');
  await other.goto(`${base}/index.html`);
  await enter(other, code1);                                       // 끊긴 뒤에는 예전 코드가 어디서도 안 통한다
  await other.waitForSelector('h1:has-text("들어갈 수 없습니다")');
  log('관리자가 끊음: 공용 화면에 알림, 새 참가자와 예전 코드는 거절');

  // ----- 8. 새 코드를 받아 같은 방을 이어 연다 -----
  await laptop.click('.banner.bad a');
  await laptop.waitForSelector('#enter input');                    // 허락이 끊긴 기기의 첫 화면은 다시 코드 칸이다
  await admin.click('button:has-text("일회용 코드 만들기")');
  await admin.waitForSelector('[data-code]');
  const code2 = (await admin.textContent('[data-code]')).trim();
  assert.notEqual(code2, code1);
  await enter(laptop, code2);
  await laptop.waitForSelector('a:has-text("공용 화면 열기")');
  await laptop.click('a:has-text("공용 화면 열기")');
  await laptop.waitForSelector('a:has-text("이어서 열기")');
  await laptop.click('a:has-text("이어서 열기")');
  await laptop.waitForSelector('.code.xl');
  assert.equal((await laptop.textContent('.code.xl')).trim(), room, '같은 방을 이어서 연다');
  await laptop.waitForSelector('text=가온');
  assert.equal(await laptop.locator('.banner.bad').count(), 0);
  assert.equal(await laptop.locator('main.stage.halted').count(), 0, '새 허락으로 다시 열면 멈춤이 풀린다');
  await laptop.waitForFunction((r) => JSON.parse(localStorage.getItem(`gambit.host.run.${r}`)).halt === null, room, { timeout: 5000 });   // 다시 열어 엔진이 시작한 뒤에는 1초 안에 "돌고 있다"는 기록으로 덮인다
  await phone.click('a:has-text("다시 들어가기")');                // 닫혔던 폰은 같은 방으로 그대로 돌아온다(이름은 남아 있다)
  await phone.waitForSelector('.topbar .who:has-text("가온")');
  await late.goto(`${base}/`);
  await enter(late, room);
  await late.waitForSelector('form[data-form=name] input');
  assert.deepEqual(rooms(), [room]);
  log('새 코드를 받아 같은 방을 이어서 엶');

  // ----- 8-2. 게임 도중 허락이 끝나면: 15초 전에 스스로 멈춰 저장, 끝나면 엔진이 멈추고 폰이 닫힘, 다시 열면 남은 시간 그대로(GPT 검수 A1·A2) -----
  await late.fill('form[data-form=name] input', '나래');
  await late.click('form[data-form=name] button');
  await laptop.waitForSelector('text=나래');
  await Promise.all([phone, late].map((page) => page.click('[data-act="ready"]')));
  await laptop.waitForFunction(() => document.querySelectorAll('.roster .tag.ok').length === 2);
  const eng = (fn, arg) => laptop.evaluate(fn, arg);
  await eng(() => {                                                // 게임 고르기는 다른 시험이 화면으로 눌러 본다. 여기서는 엔진에 바로 시킨다
    const e = window.__engine, ids = e.activeIds();
    for (const [t, p] of [['setup.open'], ['setup.game', { id: 'black-white' }], ['setup.none']]) e.command(t, p);
    for (const uid of ids) e.command('setup.toggle', { uid });
    e.command('setup.rules');
  });
  await laptop.waitForFunction(() => window.__engine.s.phase === 'rules');
  await eng(() => window.__engine.command('rules.start'));
  await phone.waitForSelector('.gamebar');
  await late.waitForSelector('.gamebar');
  const hostUid2 = relay.hub.root.rooms[room].meta.hostUid;
  const fullUntil = relay.hub.root.hosts[hostUid2].until;
  relay.hub.seed(`hosts/${hostUid2}/until`, Date.now() + 18000);   // 허락이 18초 뒤에 끝나게 당긴다
  await laptop.waitForSelector('.banner.hot:has-text("사용 기간이 끝나기 직전이라 게임을 멈춰 두었습니다")', { timeout: 10000 });
  await phone.waitForSelector('.banner.hot:has-text("일시정지 중입니다")');
  const atPause = await eng(() => { const e = window.__engine; return { left: e.logic().timers(e.s.game.st).reduce((m, t) => Math.min(m, t.at), Infinity) - e.s.paused.at, by: e.s.paused.by }; });
  assert.equal(atPause.by, 'grant');
  assert.equal(relay.hub.root.rooms[room].public && JSON.parse(relay.hub.root.rooms[room].public.j).pausedBy, 'grant', '멈춘 상태가 서버에 저장됐다');
  await shot(laptop, '공용-화면-허락-끝나기-직전-멈춤');
  await laptop.waitForSelector('main.stage.halted', { timeout: 25000 });   // 허락 시각이 지나면 엔진이 멈춘다
  await phone.waitForSelector('h1:has-text("방이 닫혔습니다")', { timeout: 10000 });   // 폰은 공개 내용에 적힌 허락 끝 시각에 닫힌다
  await late.waitForSelector('h1:has-text("방이 닫혔습니다")', { timeout: 10000 });
  relay.hub.seed(`hosts/${hostUid2}/until`, fullUntil);            // 새 허락을 받은 셈(코드를 넣는 길은 위 8에서 눌러 봤다)
  await laptop.goto(`${base}/host.html?room=${room}`);
  await laptop.waitForSelector('.banner.hot:has-text("사용 기간이 끝나기 직전이라 게임을 멈춰 두었습니다")');
  assert.equal(await laptop.locator('main.stage.halted').count(), 0);
  await phone.click('a:has-text("다시 들어가기")');
  await late.click('a:has-text("다시 들어가기")');
  await phone.waitForSelector('.gamebar');
  await late.waitForSelector('.gamebar');
  await shot(laptop, '공용-화면-다시-열어-이어짐');
  await laptop.click('footer.controls button:has-text("재개")');
  await laptop.waitForFunction(() => window.__engine.pub && !window.__engine.pub.paused);
  const leftNow = await eng(() => { const e = window.__engine; return e.nextTimer().at - e.conn.serverNow(); });
  assert.ok(Math.abs(leftNow - atPause.left) < 2500, `재개하면 멈출 때 남았던 시간(${atPause.left}ms)부터 흐른다: ${leftNow}ms`);
  log(`게임 도중 허락이 끝남: 15초 전 스스로 멈춤, 끝나면 공용 화면 멈춤·폰 닫힘, 다시 열어 재개하면 남은 시간 ${Math.round(atPause.left / 1000)}초부터`);

  // ----- 8-3. 공용 화면이 15초 전 일시정지 없이 꺼졌는데 그사이 사용 기간이 끝나면(GPT 재검수 R2) -----
  // 공용 화면은 방마다 마지막으로 살아 있던 때를 브라우저에 적어 둔다. 다시 열 때 그 사이 사용 기간이 끝났으면 그때에 일시정지로 연다.
  relay.hub.seed(`hosts/${hostUid2}/until`, Date.now() + 25000);
  await laptop.waitForFunction(() => window.__engine.grantUntil && window.__engine.grantUntil - Date.now() < 26000);
  await laptop.waitForTimeout(1500);                               // 1초마다 적는 기록에 새 끝 시각이 들어가게
  const beforeClose = await eng(() => { const e = window.__engine; return { left: e.nextTimer().at - e.conn.serverNow(), paused: !!e.s.paused }; });
  assert.equal(beforeClose.paused, false, '아직 15초 전이 아니라 멈추지 않았다');
  await laptop.goto('about:blank');                                // 공용 화면을 닫음(멈춘 기록 없이)
  await phone.waitForSelector('h1:has-text("방이 닫혔습니다")', { timeout: 40000 });   // 끝 시각이 지나 폰이 확인하고 닫힌다
  relay.hub.seed(`hosts/${hostUid2}/until`, fullUntil);            // 새 코드를 받은 셈
  await laptop.goto(`${base}/host.html?room=${room}`);
  await laptop.waitForSelector('.banner.hot:has-text("꺼진 채로 사용 기간이 끝났던 게임")');
  const lost = await eng(() => { const e = window.__engine; return { by: e.s.paused && e.s.paused.by, left: e.logic().timers(e.s.game.st).reduce((m, t) => Math.min(m, t.at), Infinity) - e.s.paused.at }; });
  assert.equal(lost.by, 'lost');
  assert.ok(Math.abs(lost.left - beforeClose.left) < 2500, `닫을 때 남았던 시간(${beforeClose.left}ms)이 그대로다: ${lost.left}ms`);
  await shot(laptop, '공용-화면-꺼진-채-끝나-이어짐');
  await laptop.click('footer.controls button:has-text("재개")');
  await laptop.waitForFunction(() => window.__engine.pub && !window.__engine.pub.paused);
  await eng(() => window.__engine.command('game.abort'));
  await laptop.waitForSelector('.code.xl');
  log(`멈춘 기록 없이 꺼진 채 사용 기간이 끝남: 다시 열면 닫을 때(남은 ${Math.round(lost.left / 1000)}초)에서 일시정지`);

  // ----- 9. 코드 없애기, 관리자 화면 나가기 -----
  await admin.click('button:has-text("일회용 코드 만들기")');
  await admin.waitForSelector('[data-code]');
  const code3 = (await admin.textContent('[data-code]')).trim();
  await admin.click('button:has-text("이 코드 없애기")');
  await admin.waitForSelector('button:has-text("일회용 코드 만들기")');
  await other.goto(`${base}/index.html`);
  await enter(other, code3);
  await other.waitForSelector('h1:has-text("들어갈 수 없습니다")');
  log('코드 없애기');

  // ----- 9-2. QR로 새 기기(태블릿)를 공용 화면으로 -----
  await admin.click('button:has-text("일회용 코드 만들기")');
  await admin.waitForSelector('[data-qr]');
  const code4 = (await admin.textContent('[data-code]')).trim();
  const qrUrl = await admin.getAttribute('[data-qr]', 'data-qr');
  await shot(admin, '관리자-코드와-QR');
  const tablet = await (await browser.newContext({ viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true, deviceScaleFactor: SCALE })).newPage();
  watch(tablet, '태블릿');
  await tablet.goto(qrUrl);                                        // 카메라로 QR을 찍으면 이 주소가 열린다
  await tablet.waitForURL(/host\.html\?room=/);                   // 첫 화면을 거치지 않고 바로 공용 화면(새 방)
  await tablet.waitForSelector('.code.xl');
  const room3 = (await tablet.textContent('.code.xl')).trim();
  assert.ok(!tablet.url().includes(code4), '주소창에 코드가 남지 않는다');
  assert.ok(rooms().includes(room3) && room3 !== room);
  await shot(tablet, '태블릿-QR로-연-공용-화면');
  await admin.waitForSelector('.toast:has-text("코드가 쓰였습니다")');
  assert.equal(await admin.locator('[data-qr]').count(), 0, '쓰인 코드의 QR은 사라진다');
  await admin.waitForFunction(() => document.querySelectorAll('.admin-dev').length === 2);
  const again = await (await browser.newContext(LAPTOP)).newPage(); // 같은 QR을 다른 기기가 다시 찍으면 안 된다
  watch(again, '같은 QR');
  await again.goto(qrUrl);
  await again.waitForSelector('h1:has-text("들어갈 수 없습니다")');
  await again.context().close();
  await tablet.context().close();
  log(`QR 주소로 태블릿이 바로 공용 화면이 됨: 방 ${room3}, 같은 QR은 두 번 못 씀`);

  // ----- 10. 관리자 기기를 바로 공용 화면으로 -----
  await admin.click('button:has-text("이 기기를 공용 화면으로")');
  await admin.waitForURL(/host\.html\?room=/);
  await admin.waitForSelector('.code.xl');
  const room2 = (await admin.textContent('.code.xl')).trim();
  assert.notEqual(room2, room);
  assert.equal(rooms().length, 3, '관리자 기기가 새 방을 연다');
  await shot(admin, '관리자-기기를-바로-공용-화면으로');
  await admin.goto(`${base}/admin.html`);
  await admin.waitForSelector('.admin-dev');
  await admin.waitForFunction(() => document.querySelectorAll('.admin-dev').length === 3);
  assert.equal(relay.hub.root.hostCodes && Object.values(relay.hub.root.hostCodes).filter((c) => !c.used).length, 0, '쓰고 남은 코드가 없다');
  assert.ok(rooms().includes(room2) && room2 !== room3);
  log('관리자 기기를 버튼 하나로 공용 화면으로 엶');

  // ----- 11. 지난 방: 결과 보기와 이 기기에서 다시 열기(질문 47-아) -----
  // 이틀 전에 남의 노트북(OLDHOST, 사용 기간 끝남)이 연 방. 탈락 기록에 게임 둘(무거운 13 셋이서 → 흑과 백 결승)이 남아 있다.
  const dayMs = 24 * hourMs;
  const T0 = Date.now() - 2 * dayMs;
  const pastState = {
    n: 9, phase: 'lobby',
    roster: { pa: { name: '서연', seat: 0 }, pb: { name: '도윤', seat: 1 }, pc: { name: '지훈', seat: 2 } },
    eve: { at: T0, games: 2, out: { pc: { n: 1, at: T0 + 20 * 60e3, by: 'game' }, pb: { n: 2, at: T0 + 40 * 60e3, by: 'game' } }, log: [
      { k: 'game', n: 1, id: 'heavy-13', name: '무거운 13', at: T0 + 20 * 60e3, players: ['pa', 'pb', 'pc'], ranks: [{ r: 1, ids: ['pa'] }, { r: 2, ids: ['pb'] }, { r: 3, ids: ['pc'] }], out: ['pc'], alive: 3 },
      { k: 'game', n: 2, id: 'black-white', name: '흑과 백', at: T0 + 40 * 60e3, players: ['pa', 'pb'], ranks: [{ r: 1, ids: ['pa'] }, { r: 2, ids: ['pb'] }], out: ['pb'], alive: 2 },
    ] },
  };
  relay.hub.seed('rooms/PASTX', { meta: { hostUid: 'OLDHOST', createdAt: T0 - 60e3 }, host: { beat: { at: T0 + 45 * 60e3, phase: 'lobby', game: '' }, snap: { v: 9, j: JSON.stringify(pastState) } },
    players: { pa: { name: '서연' }, pb: { name: '도윤' }, pc: { name: '지훈' } }, public: doc({ phase: 'lobby', eve: { n: 2, out: {} } }) });
  await admin.click('.admin-rooms button:has-text("새로 고침")');
  await admin.waitForSelector('.admin-room[data-room="PASTX"]');
  assert.ok(rooms().includes('PASTX'), '이틀 된 방은 지워지지 않는다(7일)');
  await admin.click('.admin-room[data-room="PASTX"] button:has-text("결과 보기")');
  await admin.waitForSelector('.sc');
  const scText = (await admin.textContent('.sc')).replace(/\s+/g, ' ');
  assert.match(scText, /서연/);
  assert.match(scText, /흑과 백/);
  await shot(admin, '관리자-지난-방-결과-보기-1');
  await admin.click('.sc [data-act="sc-page"][data-p="1"]');
  await admin.waitForSelector('.sc [data-act="sc-page"][data-p="1"][aria-pressed="true"]');
  await shot(admin, '관리자-지난-방-결과-보기-2');
  await admin.click('.sc button:has-text("관리자 화면으로")');
  await admin.waitForSelector('.admin-room[data-room="PASTX"]');
  assert.deepEqual(Object.keys(relay.hub.root.rooms.PASTX).sort(), ['host', 'meta', 'players', 'public'], '결과 보기는 방에 아무것도 쓰지 않는다');
  // 노트북이 지금 쓰고 있는 방(room)을 관리자 기기로 이어받는다. 켜져 있는 방이라 한 번 더 묻는다
  await admin.click(`.admin-room[data-room="${room}"] button:has-text("이 기기에서 다시 열기")`);
  await admin.waitForSelector(`.admin-room[data-room="${room}"] .admin-ask.hot:has-text("지금 공용 화면이 켜져 있는 방입니다")`);
  await shot(admin, '관리자-켜진-방-이어받기-확인');
  const laptopHost = relay.hub.root.rooms[room].meta.hostUid;
  await admin.click(`.admin-room[data-room="${room}"] button:has-text("이 기기에서 열기")`);
  await admin.waitForURL(new RegExp(`host\\.html\\?room=${room}`));
  await admin.waitForFunction((c) => document.querySelector('.code.xl') && document.querySelector('.code.xl').textContent.trim() === c, room);
  const takenBy = relay.hub.root.rooms[room].meta.hostUid;
  assert.notEqual(takenBy, laptopHost, '방의 호스트가 관리자 기기로 바뀐다');
  const takeCode = relay.hub.root.hostCodes[relay.hub.root.hosts[takenBy].code];
  assert.equal(takeCode.room, room, '이어받을 방을 적은 코드로 사용 기간을 받았다');
  assert.equal(takeCode.roomAt, relay.hub.root.rooms[room].meta.createdAt, '코드에 그 방의 세대(만든 시각)를 적었다(검수 R1)');
  assert.equal(typeof takeCode.took, 'number', '이어받은 때를 코드에 적었다: 같은 코드로 다시 이어받을 수 없다(검수 R1)');
  await laptop.waitForFunction(() => window.__engine && (window.__engine.yielded || window.__engine.halted), null, { timeout: 15000 });
  // 노트북이 멈춘 까닭은 새 창이 방을 연 표식(yielded)이 먼저일 수도, 쓰기 거절(halted: denied)이 먼저일 수도 있다. 어느 쪽이든 서버가 막는지 직접 본다
  const laptopWrite = await laptop.evaluate((c) => window.__engine.conn.set(`rooms/${c}/public`, { v: 0, j: '{}' }).then(() => 'ok', (e) => e.code || String(e)), room);
  assert.equal(laptopWrite, 'PERMISSION_DENIED', '방을 넘겨준 노트북은 그 방에 더 쓸 수 없다');
  await shot(laptop, '노트북-방을-넘겨줌');
  await shot(admin, '관리자-기기가-이어받은-방');
  await admin.goto(`${base}/admin.html`);
  await admin.waitForSelector('.admin-dev');
  log(`지난 방: 관리자 화면에서 결과 보기(방에 쓰지 않음), 노트북이 쓰던 방 ${room}을 확인 뒤 관리자 기기로 이어받음(노트북은 멈춤)`);

  await admin.click('button:has-text("로그아웃")');
  await admin.waitForSelector('button:has-text("Google 계정으로 로그인")');
  await admin.goto(`${base}/index.html`);
  await admin.waitForSelector('a:has-text("공용 화면 열기")');      // 이 기기는 공용 화면 허락이 남아 있다
  assert.equal(await admin.locator('a.foot-link[href="admin.html"]').count(), 1, '허락받은 기기의 첫 화면에도 맨 아래 "관리자"가 있다');
  log('로그아웃');

  assert.deepEqual(errors, [], '브라우저 오류가 없어야 한다');
  console.log('잠금 흐름: 코드 없이는 첫 화면뿐, 일회용 코드로 허락, 방 코드로 참가, 끊기와 다시 허락, 연결 점검까지 확인');
} finally {
  await browser.close();
  await relay.close();
}
