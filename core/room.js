// 방의 데이터 경로와 방 만들기.

import { SERVER_TS, randomCode } from './util.js';

export const P = {
  room: (code) => `rooms/${code}`,
  meta: (code) => `rooms/${code}/meta`,
  pub: (code) => `rooms/${code}/public`,
  priv: (code, uid) => `rooms/${code}/private/${uid}`,
  inbox: (code) => `rooms/${code}/inbox`,
  players: (code) => `rooms/${code}/players`,
  presence: (code) => `rooms/${code}/presence`,
  hostSnap: (code) => `rooms/${code}/host/snap`,
  hostLock: (code) => `rooms/${code}/host/lock`,
};

// 잠금에 쓰는 경로. 관리자(admins), 일회용 코드(hostCodes), 공용 화면 허락 기록(hosts).
export const L = {
  admin: (uid) => `admins/${uid}`,
  codes: 'hostCodes',
  code: (c) => `hostCodes/${c}`,
  hosts: 'hosts',
  host: (uid) => `hosts/${uid}`,
};
export const GRANT_HINT = 'gambit.host.until';      // 이 브라우저가 허락받은 때까지의 시각을 적어 두는 자리(첫 화면이 서버에 묻지 않고 안내를 고르는 데만 쓴다)
export const ADMIN_HINT = 'gambit.admin';           // 이 브라우저에서 관리자로 들어간 적이 있다는 표시. 첫 화면이 "관리자 화면" 버튼을 보일지 고르는 데만 쓴다(판정은 서버가 한다)
export const ADMIN_WORD = 'ADM1N';                  // 첫 화면 코드 칸에 ADMIN을 넣으면 관리자 화면으로 간다(normalizeCode가 I를 1로 바꾼다. 방 코드와 일회용 코드에는 1이 없어서 겹치지 않는다)
export const isDenied = (err) => !!err && (err.code === 'PERMISSION_DENIED' || /permission[_ ]denied/i.test(String(err.message || err)));

/**
 * 이 접속자가 공용 화면으로 허락되어 있는지 서버에서 읽는다.
 *   { state: 'ok', until }  허락되어 있다
 *   { state: 'none' }       허락이 없거나 끝났다
 *   { state: 'legacy' }     서버에 아직 옛 규칙(잠금 없음)이 게시되어 있다. 새 규칙에서는 자기 기록을 읽는 것이 거절되지 않는다
 */
export async function readGrant(conn) {
  let g;
  try { g = await conn.get(L.host(conn.uid)); } catch (err) { if (isDenied(err)) return { state: 'legacy' }; throw err; }
  return g && typeof g.until === 'number' && g.until > conn.serverNow() ? { state: 'ok', until: g.until } : { state: 'none' };
}

/**
 * 일회용 코드로 이 접속자를 공용 화면으로 허락받는다. 되면 { until }, 안 되면 null.
 * 두 번에 나눠 쓴다: ① 코드에 내 식별값을 적어 차지한다 ② 허락 기록을 쓴다(규칙이 그 코드를 내가 차지했는지 확인한다).
 * ①만 되고 끊겼다가 다시 와도 ②부터 이어지도록, ①이 거절돼도 일단 코드 기록을 읽어 본다(차지한 사람만 읽을 수 있다).
 */
export async function claimHost(conn, code, { grantMs, label = '' }) {
  const uid = conn.uid;
  try { await conn.set(`${L.code(code)}/used`, { by: uid, at: SERVER_TS }); } catch (err) { if (!isDenied(err)) throw err; }
  let rec;
  try { rec = await conn.get(L.code(code)); } catch (err) { if (isDenied(err)) return null; throw err; }
  if (!rec || !rec.used || rec.used.by !== uid || typeof rec.exp !== 'number') return null;
  const until = rec.exp + grantMs;
  try { await conn.set(L.host(uid), { code, until, at: SERVER_TS, label: String(label).slice(0, 40) }); } catch (err) { if (isDenied(err)) return null; throw err; }
  return { until };
}

/** 문서는 {v, j} 모양으로 저장한다. j는 JSON 글자라서 DB가 배열이나 빈 값을 바꿔 버리는 일을 피한다. */
export const pack = (value, v) => ({ v, j: JSON.stringify(value) });
export function unpack(node) {
  if (!node || typeof node.j !== 'string') return null;
  try { return JSON.parse(node.j); } catch { return null; }
}

/** 빈 방 코드를 찾아 방을 만든다. 이미 있는 코드는 규칙이 거절하므로 다른 코드로 다시 시도한다. */
export async function createRoom(conn, { len = 5, rnd = Math.random, tries = 20 } = {}) {
  const uid = await conn.signIn();
  for (let i = 0; i < tries; i++) {
    const code = randomCode(len, rnd);
    try {
      await conn.set(P.meta(code), { hostUid: uid, createdAt: SERVER_TS });
      return code;
    } catch (err) {
      if (err && err.code === 'PERMISSION_DENIED') continue;
      throw err;
    }
  }
  throw new Error('방 코드를 만들지 못했습니다. 잠시 뒤 다시 시도해 주세요.');
}
