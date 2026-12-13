// 공용 화면이 방마다 이 브라우저에 적어 두는 "마지막으로 살아 있던 때" 기록의 규칙. ui/host-app.js가 읽고 쓴다.
// 화면 없이 시험하려고(tests/host-run.test.js) 따로 둔다. 브라우저 저장소에 직접 손대지 않고, 무엇을 적을지만 정한다.
//
// 'gambit.host.run.방코드' = { sid, at, n, until, halt }
//  - sid: 이 기록을 적은 공용 화면 창의 표식(엔진의 sid). pushId라 문자열 순서가 그 창을 연 순서다.
//  - 돌고 있는 동안(서버에 붙어 있을 때만) 1초마다: at = 지금 서버 시각, n = 서버가 받아 준 마지막 기록 번호, until = 사용 기간 끝, halt = null
//  - 엔진이 멈추면: at = 멈춘 때, halt = 까닭('grant' | 'denied'). 방이 지워졌으면('gone') host-app이 지운다.
// 같은 방을 다시 열 때 이것을 보고 엔진에 멈춘 때를 넘긴다(resumeFrom). GPT 재검수 R2, 3차 ⑤.

export const RUN_PREFIX = 'gambit.host.run.';

/** 저장된 글을 기록으로 읽는다(없거나 깨졌으면 null). */
export function parseRun(text) {
  let rec = null;
  try { rec = JSON.parse(text || 'null'); } catch { rec = null; }
  return rec && typeof rec === 'object' && typeof rec.at === 'number' ? rec : null;
}

/**
 * 다시 열 때 엔진에 넘길 멈춘 때. 멈춘 기록이 있으면 그때('halt'). 멈춘 기록은 없지만 그 뒤로 사용 기간이 끝났으면
 * (공용 화면이 꺼진 채로 끝남) 마지막으로 살아 있던 때와 사용 기간 끝 가운데 이른 쪽('lost'). 둘 다 아니면 null(새로고침처럼 바로 이어 감).
 */
export function resumeFrom(rec, now) {
  if (!rec) return null;
  if (rec.halt) return { at: rec.at, n: rec.n, by: 'halt' };
  if (typeof rec.until === 'number' && rec.until <= now) return { at: Math.min(rec.at, rec.until), n: rec.n, by: 'lost' };
  return null;
}

/** a 창이 b 창보다 나중에 열렸는가(표식이 없는 옛 기록은 가장 먼저 열린 것으로 본다). */
const newer = (a, b) => typeof a === 'string' && (typeof b !== 'string' || a > b);

/**
 * 이 창이 지금 적을 기록. 적지 않을 때는 null을 준다.
 *   prev: 저장소에 지금 있는 기록(parseRun), me: { sid, halted, connected, now, savedN, until }
 *  - 같은 방을 이 창보다 나중에 연 창이 적은 기록은 덮지 않는다. 같은 브라우저의 옛 탭이 멈춘 뒤 새 탭이 그 방을 이어 열었을 때,
 *    옛 탭의 1초 처리가 새 탭의 기록을 멈춘 기록으로 되돌려 다음 새로고침이 괜히 멈춘 채로 열리던 것(재검수 3차 ⑤)을 막는다.
 *  - 멈춘 창은 멈춘 기록을 한 번 적고, 그 뒤로는 서버가 받아 준 번호가 늘었을 때(멈추기 전에 보낸 기록이 늦게 성공)만 다시 적는다.
 *  - 돌고 있어도 서버에 붙어 있지 않으면 적지 않는다(끊긴 동안 처리한 것이 없으므로 끊긴 때가 마지막으로 살아 있던 때다).
 */
export function nextRun(prev, me) {
  if (prev && newer(prev.sid, me.sid)) return null;
  const h = me.halted;
  if (h) {
    const rec = { sid: me.sid, at: h.at, n: Math.max(h.n || 0, me.savedN || 0), until: me.until ?? null, halt: h.reason };
    if (prev && prev.sid === me.sid && prev.halt === rec.halt && prev.at === rec.at && (prev.n || 0) >= rec.n) return null;
    return rec;
  }
  if (!me.connected) return null;
  return { sid: me.sid, at: me.now, n: me.savedN || 0, until: me.until ?? null, halt: null };
}

/** 방이 지워져 멈춘 창('gone')이 이 방의 기록을 지워도 되는가. 나중에 연 창(같은 코드로 새로 만든 방 등)의 기록은 두고 간다. */
export function mayForget(prev, sid) {
  return !prev || !newer(prev.sid, sid);
}
