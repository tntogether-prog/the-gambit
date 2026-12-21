// 경고(붉은 깜빡임, 진동, 경고음)와 시작 전 점검, 음성 안내 시험. 로컬 시험 서버와 실제 크롬으로 확인한다.
// 폰 두 대를 연다. '가온'은 진동과 화면 꺼짐 방지가 되는 안드로이드 폰 역할, '상대'는 둘 다 없는 아이폰 역할이다.
// - 시작 전 점검: 공용 화면이 안내를 읽고, 폰에서 "경고 울려 보기"를 누르면 깜빡임·진동·경고음이 나오고, 결과를 누르면 공용 화면에 모인다.
// - 흑과 백 첫 선 지정: 공용 화면이 "OO 님, 첫 선을 정해 주세요."를 읽고, 5초 남으면 지정권자 폰만 경고가 켜지고, 시간이 지나면 추첨한다.
// - 타일을 내는 차례에도 마감 5초 전에 차례인 사람 폰만 경고가 켜진다(제한시간이 있는 모든 차례에 같은 방식으로 붙어 있다).
// 진동과 읽어 주기는 "호출했는지"까지만 확인한다. 실제로 울리고 들리는지는 기기에서 봐야 한다.
//   node tests-e2e/alerts.e2e.js        SHOTS=폴더 로 화면을 저장할 수 있다

import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const SHOTS = process.env.SHOTS || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(6)}초]`, ...a);

// 흑과 백의 첫 선 지정 30초를 9초로, 타일 내기 30초를 8초로 줄여서 시험한다. 나머지 숫자는 그대로다.
const original = await readFile(new URL('../config.js', import.meta.url), 'utf8');
const config = original.replace('turnMs: 30000, chooseMs: 30000', 'turnMs: 8000, chooseMs: 9000');
assert.ok(config.includes('turnMs: 8000, chooseMs: 9000'), '설정 파일의 숫자 표기가 바뀌어 시험용 값으로 바꾸지 못했습니다');
// 로컬 시험에서만 설명 시계를 단축한다. 실시간 길이는 presenter.test.js에서 따로 확인한다.
const fastGuide = (await readFile(new URL('../ui/lesson.js', import.meta.url), 'utf8')).replace('const TIME_SCALE = 1;', 'const TIME_SCALE = .025;');
const relay = await startRelay({ port: 0, quiet: true, files: { '/ui/lesson.js': fastGuide, '/config.js': config } });
const base = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
const watch = (page, tag) => {
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
};
if (SHOTS) await mkdir(SHOTS, { recursive: true });
let shotNo = 0;
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++shotNo).padStart(2, '0')}-${name}.png` }); };

const host = await (await browser.newContext({ viewport: { width: 1366, height: 768 } })).newPage();
watch(host, '공용');
await host.addInitScript(() => {                       // 읽어 주기 호출을 기록한다
  window.__spoken = [];
  const real = window.speechSynthesis.speak.bind(window.speechSynthesis);
  window.speechSynthesis.speak = (u) => {
    const call = { text: u.text, lang: u.lang, volume: u.volume };
    window.__spoken.push(call);
    if (document.querySelector('.lesson') && u.onstart) {
      call.at = performance.now();
      setTimeout(() => { u.onstart?.(); call.end = performance.now(); u.onend?.(); }, 5);
      return;
    }
    try { real(u); } catch { /* 소리 장치가 없는 환경 */ }
  };
});
await host.goto(`${base}/host.html?new=1`);
await host.waitForSelector('.code.xl');
const code = (await host.textContent('.code.xl')).trim();
assert.equal(await host.textContent('[data-act=voice]'), '음성 안내 켜짐');

const android = () => {                                // 진동 호출을 기록하고, 화면 꺼짐 방지는 늘 성공한다
  window.__buzz = [];
  navigator.vibrate = (p) => { window.__buzz.push(p); return true; };
  Object.defineProperty(navigator, 'wakeLock', { value: { request: async () => ({ released: false, addEventListener() {} }) } });
};
const iphone = () => {                                 // 진동 기능과 화면 꺼짐 방지 기능이 아예 없다
  delete Navigator.prototype.vibrate;
  delete Navigator.prototype.wakeLock;
};
const phones = [];
for (const [name, device] of [['가온', android], ['상대', iphone]]) {
  const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
  watch(page, name);
  await page.addInitScript(device);
  await page.goto(`${base}/play.html?room=${code}`);
  await page.fill('input[name=name]', name);
  await page.click('button:has-text("참가하기")');
  await page.waitForSelector('text=대기실');
  phones.push({ name, page, uid: await page.evaluate(() => window.__session.uid) });
}
const [me, you] = phones;
await Promise.all(phones.map((p) => p.page.click('[data-act="ready"]')));
await host.waitForFunction(() => document.querySelectorAll('.roster .tag.ok').length === 2);
await Promise.all(phones.map((p) => p.page.waitForSelector('[data-act="ready"]:has-text("준비 완료")')));
const isUrgent = (p) => p.page.evaluate(() => document.body.classList.contains('urgent'));

// ───── 화면 꺼짐 방지 표시 ─────
await me.page.waitForFunction(() => !document.querySelector('.topbar .pill.quiet'));
assert.equal(await you.page.textContent('.topbar .pill.quiet'), '화면 꺼짐 주의', '화면 꺼짐 방지가 안 되는 폰에는 표시가 뜬다');
log('화면 꺼짐 방지: 되는 폰은 표시 없음, 안 되는 폰은 "화면 꺼짐 주의" 표시');

// ───── 시작 전 점검: 소리·진동 ─────
await host.waitForSelector('.lobby-tip');
await host.click('button:has-text("시작 전 점검")');
await host.click('button:has-text("소리·진동 점검 시작")');
await host.waitForFunction(() => window.__spoken.some((s) => s.text.includes('소리와 진동을 점검합니다')));
assert.ok((await host.evaluate(() => window.__spoken)).some((s) => s.text.includes('아이폰은 진동이 되지 않아')), '음성 안내가 아이폰은 진동이 안 된다고 알린다');
await host.waitForSelector('.steps li');
assert.ok((await host.textContent('.steps')).includes('본인에게 들릴 만큼만'));
await me.page.waitForSelector('button:has-text("경고 울려 보기")');
await you.page.waitForSelector('button:has-text("경고 울려 보기")');
assert.equal(await me.page.$$eval('.sense-answers .btn', (els) => els.length), 4);
assert.equal(await you.page.$$eval('.sense-answers .btn', (els) => els.length), 2, '진동이 없는 폰은 소리만 묻는다');
assert.ok((await you.page.textContent('.sense-box')).includes('이 폰의 브라우저는 진동을 쓸 수 없습니다'));
await shot(host, 'host-sense-start'); await shot(you.page, 'phone-sense-iphone');

await me.page.click('button:has-text("경고 울려 보기")');
await me.page.waitForFunction(() => document.body.classList.contains('urgent'), null, { timeout: 1500 });
await shot(me.page, 'phone-sense-ringing');
assert.deepEqual(await me.page.evaluate(() => window.__buzz[0]), [220, 110, 220, 110, 220], '누르자마자 진동');
const firstBeep = await me.page.evaluate(() => window.__sound.played[0]);
assert.deepEqual(firstBeep, { pattern: [220, 110, 220, 110, 220], audible: true }, '누르자마자 경고음');
await me.page.waitForFunction(() => !document.body.classList.contains('urgent'), null, { timeout: 5000 });
assert.deepEqual(await me.page.evaluate(() => window.__buzz), [[220, 110, 220, 110, 220], [160], [160]], '2.6초 동안 세 번 울린다');
assert.equal(await me.page.evaluate(() => window.__sound.played.length), 3);
assert.equal(await isUrgent(you), false, '남의 폰은 울리지 않는다');
await you.page.click('button:has-text("경고 울려 보기")');                  // 진동이 없는 폰: 깜빡임과 소리만
await you.page.waitForFunction(() => document.body.classList.contains('urgent'), null, { timeout: 1500 });
assert.equal(await you.page.evaluate(() => window.__sound.played[0].audible), true);
await you.page.waitForFunction(() => !document.body.classList.contains('urgent'), null, { timeout: 5000 });
log('경고 울려 보기: 깜빡임, 진동 호출 3회, 경고음 3회 (진동 없는 폰은 깜빡임과 경고음만)');

await me.page.click('button:has-text("소리·진동 다 됨")');
await you.page.click('.sense-answers button:text-is("소리 들림")');
await host.waitForFunction(() => document.querySelector('.check').textContent.includes('확인 2 / 2명'));
const rows = await host.$$eval('.sense-list li', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
assert.deepEqual(rows, ['가온소리 ○진동 ○', '상대소리 ○진동 없음화면']);
assert.ok((await host.textContent('.check')).includes('진동 없는 폰 1명'));
await me.page.waitForSelector('text=보냈습니다 · 소리 들림 · 진동 옴');
await shot(host, 'host-sense-done'); await shot(me.page, 'phone-sense-sent');
log(`소리·진동 점검 결과가 공용 화면에 모임: ${rows.join(' / ')}`);
await host.click('button:has-text("대기실로")');
await host.waitForSelector('.join-box');
assert.equal(await host.$('.lobby-tip'), null, '점검을 한 번 하면 대기실 안내가 사라진다');

// ───── 흑과 백: 첫 선 지정 ─────
await host.click('button:has-text("게임 고르기")');
await host.click('.game-card:has(h3:text-is("흑과 백"))');
await host.click('button:has-text("규칙 안내로")');
// 규칙 안내: 공용 화면이 게임 설명을 소리 내어 읽고(문장마다 나눠서), 폰마다 "준비됐어요"를 누르면 공용 화면에 명단과 명수가 나온다
await host.waitForSelector('.ready-box');
await host.waitForFunction(() => window.__spoken.some((s) => s.text === '흑과 백'));
const frames = await host.evaluate(() => Number(document.querySelector('.lesson-index span').textContent.split('/')[1]));
await host.waitForFunction(() => window.__engine.s.rules.read);
const read = (await host.evaluate(() => window.__spoken)).filter((s) => s.volume !== 0);
const readFrom = read.findIndex((s) => s.text === '흑과 백');
assert.equal(read.length - readFrom, frames + 1, '제목과 목표는 나누고 나머지 장면은 한 번씩 읽는다');
assert.ok(read[readFrom + 1].at - read[readFrom].end >= 540, '제목 끝 신호 뒤 한 박자 쉬고 목표를 읽는다');
assert.match(read[readFrom + 1].text, /^타일을 한 장씩/);
assert.ok(read[read.length - 1].text.includes('준비됐어요를 눌러 주세요'));
assert.ok(read.every((s) => s.lang === 'ko-KR'));
assert.ok((await host.textContent('.rules .g-head')).includes('설명 끝'));
log(`규칙 안내 읽기: ${frames}장면에서 ${frames + 1}번 읽기 호출`);
await me.page.click('button:has-text("설명 확인, 준비됐어요")');
await host.waitForFunction(() => document.querySelector('.ready-count').textContent.includes('준비 1 / 2명'));
assert.deepEqual(await host.$$eval('.ready-list li.ok', (els) => els.map((e) => e.textContent.replace('✓', '').trim())), [me.name]);
await you.page.waitForFunction(() => document.querySelector('.ready-bar').textContent.includes('준비 1 / 2명'));
await me.page.waitForSelector('button:has-text("준비 완료 (누르면 취소)")');
await me.page.waitForSelector('.lesson-index strong:has-text("준비 완료")');
assert.match(await me.page.innerText('.lesson-caption'), /자동으로 바뀌어요/);
assert.match(await you.page.innerText('.lesson-caption'), /준비됐어요를 눌러/);
await me.page.click('[data-act="rulesOk"]');
await me.page.waitForSelector('.lesson-caption:has-text("준비됐어요를 눌러")');
await me.page.click('[data-act="rulesOk"]');
await me.page.waitForSelector('.lesson-index strong:has-text("준비 완료")');
assert.equal(await host.evaluate(() => window.__engine.s.phase), 'rules', '2명 중 1명은 과반이 아니다');
const spokenBefore = await host.evaluate(() => window.__spoken.length);
await you.page.click('button:has-text("설명 확인, 준비됐어요")');
await host.waitForFunction(() => window.__engine.s.phase === 'play');
log('규칙 안내: 1/2명 준비 → 그대로, 2/2명 → 자동 시작');
const chooserUid = await host.evaluate(() => window.__engine.s.game.st.chooser);
const chooser = phones.find((p) => p.uid === chooserUid), other = phones.find((p) => p.uid !== chooserUid);

await host.waitForFunction(() => window.__spoken.some((s) => s.text.includes('첫 선을 정해 주세요')));
const spoken = (await host.evaluate(() => window.__spoken)).slice(spokenBefore).filter((s) => s.volume !== 0 && s.text.includes('첫 선'));
assert.deepEqual(spoken, [{ text: `${chooser.name} 님, 첫 선을 정해 주세요.`, lang: 'ko-KR', volume: 1 }]);
log(`공용 화면 음성 안내 호출: "${chooser.name} 님, 첫 선을 정해 주세요."`);

await chooser.page.waitForSelector('.panel.hot .timer');
assert.equal(await isUrgent(chooser), false);
assert.equal(await other.page.$('.urgent-mark'), null, '상대 폰에는 경고 표시가 없어야 한다');
const beepsBefore = await Promise.all(phones.map((p) => p.page.evaluate(() => window.__sound.played.length)));

// 5초 남으면 지정권자 폰만 붉게 깜빡이고 경고음(과 진동)을 낸다
await chooser.page.waitForFunction(() => document.body.classList.contains('urgent'), null, { timeout: 8000 });
const left = await host.evaluate(() => window.__engine.s.game.st.deadline - window.__engine.conn.serverNow());
assert.ok(left <= 5200 && left > 3000, `경고가 켜졌을 때 남은 시간 ${left}ms`);
await sleep(1300);
const rang = async (p) => (await p.page.evaluate(() => window.__sound.played)).slice(beepsBefore[phones.indexOf(p)]);
const chooserBeeps = await rang(chooser);
assert.deepEqual(chooserBeeps[0], { pattern: [220, 110, 220, 110, 220], audible: true });
assert.ok(chooserBeeps.length >= 2, '1초마다 다시 울린다');
assert.equal(await isUrgent(other), false);
assert.deepEqual(await rang(other), [], '상대 폰은 조용하다');
log(`첫 선 지정 마감 ${Math.round(left / 100) / 10}초 전: 지정권자 폰만 깜빡임과 경고음 ${chooserBeeps.length}회`);

// 시간 초과: 추첨
await host.waitForFunction(() => window.__engine.s.game.st.phase === 'lead', null, { timeout: 8000 });
assert.equal(await host.evaluate(() => window.__engine.s.game.st.firstByLot), true);
await host.waitForSelector('text=첫 선은 추첨으로 정했습니다');
await chooser.page.waitForFunction(() => !document.body.classList.contains('urgent'));
log('시간 초과: 추첨으로 첫 선 결정, 경고 꺼짐');

// ───── 타일을 내는 차례에도 같은 경고 ─────
const leadUid = await host.evaluate(() => window.__engine.s.game.st.lead);
const lead = phones.find((p) => p.uid === leadUid), follow = phones.find((p) => p.uid !== leadUid);
await lead.page.waitForSelector('.urgent-mark', { state: 'attached' });
assert.equal(await follow.page.$('.urgent-mark'), null, '차례가 아닌 폰에는 경고 표시가 없다');
await lead.page.waitForFunction(() => document.body.classList.contains('urgent'), null, { timeout: 8000 });
const turnLeft = await host.evaluate(() => window.__engine.s.game.st.deadline - window.__engine.conn.serverNow());
assert.ok(turnLeft <= 5200 && turnLeft > 3000, `타일 차례 경고가 켜졌을 때 남은 시간 ${turnLeft}ms`);
assert.equal(await isUrgent(follow), false);
await shot(lead.page, 'phone-turn-urgent');
// 선이 시간을 넘기면 가장 작은 타일이 나가고, 이제 상대 차례이므로 경고 표시가 상대 폰으로 옮겨 간다
await host.waitForFunction(() => window.__engine.s.game.st.phase === 'follow', null, { timeout: 8000 });
await follow.page.waitForSelector('.urgent-mark', { state: 'attached' });
await lead.page.waitForFunction(() => !document.querySelector('.urgent-mark') && !document.body.classList.contains('urgent'));
log(`타일 차례 마감 ${Math.round(turnLeft / 100) / 10}초 전: 차례인 폰만 경고, 차례가 넘어가면 경고 표시도 넘어감`);

// 게임 중단: 처음 누르면 아래 줄이 확인 줄로 바뀌고(다른 버튼은 숨김), 취소하면 돌아오고, "중단하기"를 눌러야 대기실로 간다
if ((await host.evaluate(() => window.__engine.s.phase)) === 'play') {
  await host.click('.controls button:has-text("게임 중단")');
  await host.waitForSelector('.controls.ask');
  assert.ok((await host.textContent('.controls.ask')).includes('게임을 중단할까요?'));
  assert.equal(await host.$('.controls button:has-text("일시정지")'), null, '확인 줄에는 다른 버튼이 없다');
  assert.equal(await host.evaluate(() => window.__engine.s.phase), 'play');
  await shot(host, 'host-abort-ask');
  await host.click('.controls.ask button:has-text("취소")');
  await host.waitForSelector('.controls button:has-text("일시정지")');
  await host.click('.controls button:has-text("게임 중단")');
  await host.click('.controls.ask button:has-text("중단하기")');
  await host.waitForFunction(() => window.__engine.s.phase === 'lobby');
  log('게임 중단: 확인 줄 → 취소로 돌아옴 → 중단하기로 대기실');
}

// 제목과 목표 사이에 멈추면 예약한 목표가 새 장면에 끼어들지 않는다.
const stopped = await host.evaluate(async () => {
  const { sayAll, stopReading } = await import('/ui/speech.js');
  const synth = window.speechSynthesis, previous = synth.speak;
  const events = [];
  try {
    synth.speak = u => {
      events.push(u.text);
      setTimeout(() => { u.onstart(); u.onend(); stopReading(); }, 5);
    };
    sayAll(['중단할 제목', '읽지 않을 목표'], reason => events.push(reason));
    await new Promise(resolve => setTimeout(resolve, 700));
    return events;
  } finally { synth.speak = previous; }
});
assert.deepEqual(stopped, ['중단할 제목', 'stop']);

// 음성 안내 끄기
await host.click('[data-act=voice]');
assert.equal(await host.textContent('[data-act=voice]'), '음성 안내 꺼짐');

assert.deepEqual(errors, [], '브라우저 오류가 없어야 한다');
log('전부 통과');
await browser.close();
await relay.close();
