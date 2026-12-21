// PR #227 검수(12.22-3): 가상 하루(day.mjs)에서 떠 둔 공개 상태를 실제 폰 화면(크롬, 320·360·390px)에 넣어
// "내 차례" 한 줄이 들어가는 자리(결과 띠, 추첨 화면, 설명 머리글, 구경 중 표시)가 화면 밖으로 나가지 않는지 재고 캡처한다.
//   node inject.mjs <저장소> <결과 폴더> <snaps-….json> [...]
// 폰은 빈 방 대기실에 들어와 있고, 점검용 window.__session의 공개 상태만 바꿔 다시 그리게 한다(서버에는 아무것도 쓰지 않는다).
import { readFile, writeFile } from 'node:fs/promises';
import { setup, mkRoom, sleep, flat, overX, boxOf } from './lib.mjs';
const [REPO, OUT, ...FILES] = process.argv.slice(2);
const { seatLine } = await import(REPO + '/ui/round-guide.js');
const S = await setup(REPO, OUT);
const T = 'I', { say, expect } = S;
const R = await mkRoom(S, T, 3), P = R.phones;
const seen = new Set();
let cases = 0, shots = 0;
const SEL = { result: '.deal-result > div > b', setup: '.deal-draw .deal-seat', rules: '.phone-lesson .lesson-seat', play: '.tag.watching' };
for (const f of FILES) {
  const { names, snaps } = JSON.parse(await readFile(f, 'utf8'));
  for (const snap of snaps) {
    for (const uid of Object.keys(names)) {
      const line = seatLine(snap.pub, uid);
      if (!line) continue;
      if (snap.ph === 'play' && snap.pub.game.players.includes(uid)) continue;        // 뛰는 사람의 게임 화면은 개인 내용이 있어야 그려진다(여기서는 안 봄)
      const key = snap.ph + '|' + snap.kind + '|' + line.replace(/\d+/g, 'N');
      if (seen.has(key)) continue;
      seen.add(key); cases++;
      const sel = SEL[snap.ph];
      for (const p of P) {
        await p.evaluate(([pub, uid]) => { const s = window.__session; s.pub = pub; s.uid = uid; s.priv = { gid: null, view: null, acks: [], gb: null, gbAvailable: null, secret: null }; s.onChange(); }, [snap.pub, uid]);
        await sleep(120);
        const b = await boxOf(p, sel), ox = await overX(p), vw = p.viewportSize().width;
        const whole = snap.ph === 'result' ? await boxOf(p, '.deal-result') : null;
        const ok = b && b.text.includes(line) && b.right <= 0 && ox <= 0;
        if (!ok || vw === 320) expect(T, ok, `${vw}px ${snap.ph}/${snap.kind} "${line}"`, b ? `${b.lines}줄 · 오른쪽 ${b.right}px · 넘침 ${ox}px${whole ? ' · 띠 전체 높이 ' + whole.h + 'px' : ''}${b.text !== line ? ' · 화면 글자 "' + b.text + '"' : ''}` : `자리(${sel})가 없음 · 화면: ${flat(await p.locator('#app').innerText()).slice(0, 120)}`);
      }
      if (shots < 14 && /대기|통과|탈락했어요|결승 진출/.test(line)) { shots++; await P[0].screenshot({ path: `${OUT}/I-${String(shots).padStart(2, '0')}-${snap.ph}-${snap.kind}-${names[uid]}.png` }); }
    }
  }
}
say(T, `본 경우 ${cases}가지 × 폰 세 크기 · 실패 ${S.fails} · 브라우저 오류 ${S.errors.length}${S.errors.length ? ' ' + JSON.stringify(S.errors.slice(0, 5)) : ''}`);
await writeFile(`${OUT}/I.txt`, S.lines.join('\n') + '\n');
await S.close();
console.log(`DONE 실패 ${S.fails} 오류 ${S.errors.length}`);
