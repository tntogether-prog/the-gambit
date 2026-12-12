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
  hostBeat: (code) => `rooms/${code}/host/beat`,   // 공용 화면이 켜져 있는 동안 몇 분마다 적는 "아직 쓰는 중" 표시(관리자 화면의 방 목록과 오래된 방 정리가 쓴다)
  rooms: 'rooms',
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

// ----- 관리자 화면의 방 목록과 오래된 방 정리 (2026-12-12, 질문 47) -----
// 서버에는 공용 화면이 연 방이 쌓인다(새로 열 때마다 방이 하나씩 생긴다). Firebase 무료 요금제에는 서버가 혼자 도는 기능이 없어서,
// 관리자 화면을 열 때(그리고 열어 둔 동안 몇 분마다) 오래된 방을 지운다. "오래됐다"는 방을 만든 때가 아니라
// 공용 화면이 마지막으로 켜져 있던 때(host/beat)부터 잰다. 그래서 게임이 몇 시간 걸려도 공용 화면이 켜져 있는 한 지워지지 않는다.

/**
 * 방 하나의 서버 기록(rooms/{코드} 통째)과 허락 기록 목록(hosts)에서 관리자 화면에 보일 것만 뽑는다.
 *   last: 공용 화면이 마지막으로 켜져 있던 때. beat가 없는 예전 방은 공용 화면이 그 방을 마지막으로 연 때(host/lock), 그것도 없으면 만든 때
 *   on:   그 방의 공용 화면이 지금 켜져 있는지(허락 기록의 on과 room이 이 방을 가리킬 때만. 같은 기기가 새 방을 열면 옛 방은 꺼진 것으로 본다)
 */
export function roomInfo(code, room, hosts = {}) {
  const r = room && typeof room === 'object' ? room : {};
  const meta = r.meta && typeof r.meta === 'object' ? r.meta : {};
  const host = r.host && typeof r.host === 'object' ? r.host : {};
  const beat = host.beat && typeof host.beat === 'object' ? host.beat : null;
  const lockAt = host.lock && typeof host.lock.at === 'number' ? host.lock.at : null;
  const createdAt = typeof meta.createdAt === 'number' ? meta.createdAt : null;
  const hostUid = typeof meta.hostUid === 'string' ? meta.hostUid : null;
  const times = [beat && typeof beat.at === 'number' ? beat.at : null, lockAt, createdAt].filter((t) => typeof t === 'number');
  const pub = unpack(r.public);
  return {
    code,
    hostUid,
    createdAt,
    last: times.length ? Math.max(...times) : null,
    ...hostState(code, hostUid, hosts),
    phase: beat && typeof beat.phase === 'string' ? beat.phase : (pub && typeof pub.phase === 'string' ? pub.phase : null),
    game: beat && typeof beat.game === 'string' ? beat.game : '',
    players: r.players && typeof r.players === 'object' ? Object.keys(r.players).length : 0,
    games: pub && pub.eve && typeof pub.eve.n === 'number' ? pub.eve.n : 0,   // 탈락 기록에 남은 게임 수. 방을 지우면 이 기록도 함께 사라진다
  };
}

/** 그 방의 공용 화면이 지금 켜져 있는지와 기기 이름. 허락 기록(hosts)은 관리자 화면이 실시간으로 받으므로 목록을 다시 읽지 않고도 이것만 새로 구한다. */
export function hostState(code, hostUid, hosts = {}) {
  const g = hostUid && hosts && hosts[hostUid] && typeof hosts[hostUid] === 'object' ? hosts[hostUid] : null;
  return { on: !!(g && g.on === true && g.room === code), label: g && typeof g.label === 'string' ? g.label : '' };
}

/**
 * 저절로 지울 방을 고른다. 공용 화면이 마지막으로 켜져 있던 때부터 keepMs가 지난 방만 고르고,
 * 지금 공용 화면이 켜져 있는 방은 시간과 상관없이 고르지 않는다(진행 중인 게임을 지우지 않으려는 것).
 * 언제 켜져 있었는지 알 수 없는 방(기록이 깨진 방)은 고른다. 그런 방은 어차피 열 수 없다.
 */
export function staleRooms(infos, now, keepMs) {
  if (!(keepMs > 0)) return [];                      // 0이나 빈 값이면 저절로 지우지 않는다(목록에서 손으로만)
  return infos.filter((i) => !i.on && (typeof i.last !== 'number' || now - i.last >= keepMs)).map((i) => i.code);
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
