// PR #227 검수(12.22-3): 가상 서버에서 연습 상대만으로 하루를 끝까지 돌리며,
// 폰에 뜨는 "내 차례 안내" 한 줄(seatLine)이 그 뒤 실제로 일어난 일과 맞는지 사람마다·장면마다 대조한다.
//   node day.mjs <저장소> <인원> <씨앗> <one|bo3> <결과 폴더>
// ChatGPT의 리허설 도구(docs/ai/gpt/G-1222-004402-day-rehearsal/rehearse.mjs)의 진행 방식을 따르되, 판정은 따로 쓴다. 저장소에는 올리지 않는다.
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
const [REPO, count = '17', key = '1', final = 'one', OUT = '.', KIND = ''] = process.argv.slice(2);   // KIND: death|prison 이면 모든 라운드를 그 종류로 고른 틀
const mod = (p) => import(REPO + '/' + p);
const { World } = await mod('tests/helpers/world.js');
const { PracticeBot } = await mod('core/practice-bot.js');
const { makeRng } = await mod('core/rng.js');
const { CONFIG } = await mod('config.js');
const { GAMES } = await mod('core/registry.js');
const { defaultPlan, savedOf } = await mod('core/day-plan.js');
const { resultBanner, closingLines, resultLine, narration } = await mod('ui/dealer-view.js');
const { roundLine, seatLine } = await mod('ui/round-guide.js');
const { guideFrames, dwell } = await mod('ui/lesson.js');
const { VIEWS } = await mod('ui/views.js');
mkdirSync(OUT, { recursive: true });
const n = Number(count), seed = Number(key);
const names = '다온 서우 가람 라온 나래 지안 우주 유나 시온 하늘 이든 도윤 은호 수현 민재 보라 윤슬 해솔 다희 주원'.split(' ');
const R0 = defaultPlan(n, null, null, null, final).R;
const plan = defaultPlan(n, null, null, KIND ? Array(R0).fill(KIND) : null, final);
assert.ok(plan.ok, plan.reason);
const w = new World({ seed, cfg: CONFIG });
await w.openRoom();
for (let i = 0; i < n; i++) await w.addPhone(names[i]);
const name = (uid) => w.phone(uid).name;
const bots = w.phones.map((p, i) => new PracticeBot({ session: p.session, rng: makeRng(seed * 100 + i + 1), name: p.name }));
const tick = async (ms = 250) => { await w.idle(ms); for (const b of bots) b.tick(b.session.conn.serverNow()); assert.notEqual(w.s.phase, 'error', w.s.lastError); };
const run = async (ms) => { for (let t = 0; t < ms; t += 250) await tick(Math.min(250, ms - t)); };
const until = async (done, cap) => { const start = w.sim.now; while (!done()) { if (w.sim.now - start > cap) throw Error('멈춤 ' + [w.s.phase, w.s.setup?.gameId, w.s.game?.st.phase, w.s.dealer?.issue].join(' ')); await tick(); } };
const cmd = (a, o) => { const r = w.cmd(a, o); assert.ok(r.ok, r.error || a); };
await run(5000);
cmd('plan.save', { plan: savedOf(plan) });
assert.ok((await w.readyCommand('dealer.start')).ok);

const games = [];          // games[i] = { kind, id, players, round, left, queue }
const obs = [];            // { i, ph, uid, line }
const snaps = [];          // { i, ph, kind, id, pub }
const lines = [];
const say = (s) => { lines.push(s); console.log(s); };
const clone = (o) => JSON.parse(JSON.stringify(o));
function observe(i, ph) {
  for (const p of w.phones) obs.push({ i, ph, uid: p.uid, line: seatLine(w.pub, p.uid) });   // 공용 화면이 내보낸 공개 상태 기준(폰은 0.몇 초 늦게 같은 것을 받는다)
  snaps.push({ i, ph, kind: games[i].kind, id: games[i].id, now: w.sim.now, pub: clone(w.pub) });
}
let champ = null, stopped = null;
for (let i = 0; i < 80; i++) {
  assert.equal(w.s.phase, 'setup');
  const { step } = w.s.dealer, { gameId: id, picked } = w.s.setup;
  games[i] = { kind: step.kind, id, players: picked.slice(), no: step.round?.no ?? 0, left: step.left ?? null, queue: (step.queue || []).slice(), n: picked.length };
  say(`\n경기 ${i + 1} · ${step.kind} · ${GAMES.get(id).meta.name} · ${picked.length}명${step.queue?.length ? ' (대기 ' + step.queue.map(name).join(' ') + ')' : ''}`);
  say(`  추첨 화면 줄: ${roundLine(step)}`);
  say(`  설명 화면 줄: ${roundLine(step, id)}`);
  await tick(250);
  observe(i, 'setup');
  await until(() => w.s.phase === 'rules', 12000);
  observe(i, 'rules');
  const r = w.s.rules, cfg = { ...CONFIG.games[id], role: w.s.setup.role, gbEnabled: w.s.setup.gbEnabled };
  const html = VIEWS[id].rulesHtml(picked.length, cfg);
  const caps = [...html.matchAll(/class="demo-scene" style="([^"]*)"[\s\S]*?class="demo-cap"><b>[^<]*<\/b> (.*?)<\/p>/g)].map((m) => [m[2].replace(/<[^>]*>/g, ''), parseFloat(m[1].split('--page-sec:')[1]) || 0]);
  const frames = guideFrames(GAMES.get(id).meta, picked.length, cfg, caps, r);
  for (let j = 0; j < frames.length; j++) { cmd('rules.scene', { n: r.n, scene: j, held: false }); await run(dwell(frames[j])); }
  cmd('rules.read', { n: r.n });
  await until(() => w.s.phase === 'play', 400000);
  await tick(250);
  observe(i, 'play');
  await until(() => w.s.phase !== 'play', 6 * 3600000);
  assert.equal(w.s.phase, 'result');
  await tick(250);
  const d = w.s.dealer, pub = w.pub;
  games[i].out = (pub.result.res.eliminated || []).slice();
  games[i].issue = d.issue || null;
  observe(i, 'result');
  const a = VIEWS[id].announceResult?.(pub.game.view);
  const msg = a ? narration(id, pub.game.view, a.text, w.sim.now) : '';
  const cl = closingLines(pub, name, msg);
  const rl = resultLine(pub, name);
  say(`  결과 · 탈락 ${games[i].out.map(name).join(' ') || '없음'}`);
  say(`  공용 화면 띠: ${rl.win} ${rl.next}`);
  say(`  공용 화면이 읽는 말 ${cl.length}줄 · 글자 ${cl.join('').length}자(띄어쓰기 포함): ${cl.map((s) => '「' + s + '」').join(' ')}`);
  games[i].voice = cl.join('').length;
  if (d.issue) { stopped = d.issue; say('  자동 진행 멈춤: ' + d.issue); break; }
  if (d.champion) { champ = d.champion; break; }
  await until(() => w.s.phase !== 'result', 23000);
}
// ───── 대조: 그때 본 줄 ↔ 그 뒤 실제로 일어난 일
const G = games.length;
const nextPlay = (uid, from) => { for (let j = from; j < G; j++) if (games[j].players.includes(uid)) return j; return -1; };
const outAt = (uid) => games.findIndex((g) => g.out?.includes(uid));
const kindName = { prison: '감옥동', death: '데스매치', main: '메인 매치', semi: '준결승', final: '결승' };
let bad = 0;
const tally = new Map();
const note = (o, okay, why) => {
  const pat = o.line.replace(/\d+경기/g, 'N경기');
  const k = `${o.ph.padEnd(6)} | ${games[o.i].kind.padEnd(6)} | ${pat}`;
  const t = tally.get(k) || { n: 0, bad: 0, ex: [] };
  t.n++; if (!okay) { t.bad++; bad++; if (t.ex.length < 4) t.ex.push(`경기 ${o.i + 1} ${name(o.uid)}: "${o.line}" → ${why}`); }
  tally.set(k, t);
};
for (const o of obs) {
  const { i, ph, uid, line } = o, g = games[i];
  const cur = ph === 'result' ? i + 1 : i;            // 그 줄이 말하는 "이번 경기"
  const np = nextPlay(uid, cur), dead = outAt(uid), alive = dead < 0 || dead > i || (dead === i && ph !== 'result');
  const isOutNow = dead >= 0 && (dead < i || (dead === i && ph === 'result'));
  let m;
  if (champ && ph === 'result' && i === G - 1) { note(o, line === (uid === champ ? '오늘의 우승자예요!' : '경기가 모두 끝났어요'), '우승 뒤 문구'); continue; }
  if (g.issue && ph === 'result') { note(o, line === '', '판정 보류 때는 빈 줄이어야 함'); continue; }
  if (cur < G && games[cur].players.includes(uid)) {
    const want = ph === 'result' ? '다음 게임에 참가해요 · ' + kindName[games[cur].kind] : kindName[games[cur].kind] + ' 참가';
    note(o, line === want, `참가자인데 기대 "${want}"`); continue;
  }
  if ((m = line.match(/^데스매치 대기 · (이번 경기|(\d+)경기) 뒤에 참가해요$/))) {
    const k = m[2] ? Number(m[2]) : 1;
    note(o, np === cur + k, `실제로는 ${np < 0 ? '다시 안 나감' : (np - cur) + '경기 뒤'}(${ph === 'result' ? '결과 화면 기준 다음 경기부터 셈' : '지금 경기부터 셈'})`); continue;
  }
  if (line === '이번 경기에서 탈락했어요. 남은 경기는 관전할 수 있어요.') { note(o, ph === 'result' && dead === i, '방금 탈락한 사람이 아님'); continue; }
  if (line === '탈락 · 남은 경기는 관전해요') { note(o, isOutNow && np < 0, '탈락한 사람이 아니거나 다시 나감'); continue; }
  if ((m = line.match(/^(이번 라운드 통과|결승 진출) · (감옥동|데스매치) (\d+)경기 뒤 (다음 라운드에 복귀해요|다시 참가해요)$/))) {
    const k = Number(m[3]);
    note(o, !isOutNow && np === cur + k && games[cur].kind === (m[2] === '감옥동' ? 'prison' : 'death'), `실제로는 ${np < 0 ? '다시 안 나감' : (np - cur) + '경기 뒤'}`); continue;
  }
  if ((m = line.match(/^(이번 라운드 통과|결승 진출) · (감옥동|데스매치)(이|가) 끝나면 (다음 라운드에 복귀해요|다시 참가해요)$/))) {
    const between = games.slice(cur, np < 0 ? G : np);
    note(o, !isOutNow && np > cur && between.every((x) => x.kind === (m[2] === '감옥동' ? 'prison' : 'death')), `실제로는 ${np < 0 ? '다시 안 나감' : '사이 경기 ' + between.map((x) => x.kind).join(',')}`); continue;
  }
  note(o, false, `분류 못 한 줄(살아 있음 ${alive}, 다음 출전 ${np < 0 ? '없음' : np + 1})`);
}
say('\n───── 폰의 "내 차례" 한 줄: 화면 | 그때 경기 종류 | 문구 = 본 횟수 (어긋남)');
for (const [k, t] of [...tally].sort()) { say(`${t.bad ? '★' : ' '} ${k} = ${t.n}${t.bad ? ' (어긋남 ' + t.bad + ')' : ''}`); for (const e of t.ex) say('      ' + e); }
say(`틀: ${plan.rounds.map((r) => `${r.x}명(${r.kind}${r.semi ? '·준결승' : ''} 바로${r.d} 매치${r.m} 탈락${r.e})`).join(' → ')}`);
say(`\n${n}명 · 씨앗 ${seed} · 결승 ${final} · 경기 ${G}개 · ${champ ? '우승 ' + name(champ) : '멈춤: ' + stopped} · 본 줄 ${obs.length}개 · 어긋남 ${bad}개`);
say(`결과 때 읽는 말 길이(글자): ${games.map((g) => g.voice).join(', ')}`);
writeFileSync(`${OUT}/day-${n}-${seed}-${final}${KIND && '-' + KIND}.txt`, lines.join('\n') + '\n');
writeFileSync(`${OUT}/snaps-${n}-${seed}-${final}${KIND && '-' + KIND}.json`, JSON.stringify({ names: Object.fromEntries(w.phones.map((p) => [p.uid, p.name])), games, snaps }));
