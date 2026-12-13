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

/**
 * 방 이어받기(관리자 화면의 "이 기기에서 다시 열기", 질문 47-아). 이 접속자를 그 방의 호스트로 바꾼다.
 * 서버 규칙(rules/database.rules.json의 rooms/$code/meta/hostUid/.write)은 관리자가 이 방과 이 방의 세대(만든 시각)를 적어 만든 코드로
 * 사용 기간을 받은 기기에게, 호스트 칸 하나만, 한 번만 바꾸게 한다(ChatGPT 검수 G-1213-205027-2의 R1).
 * "한 번"은 같은 쓰기에서 그 코드에 took(이어받은 때)을 처음 적는 것으로 센다. 그래서 두 곳을 한꺼번에 쓴다(둘 다 되거나 둘 다 안 된다).
 * 이미 이 접속자가 호스트인 방이면 아무것도 쓰지 않는다(새로고침 등으로 다시 불려도 이미 쓴 took 때문에 거절되지 않게).
 * 돌려주는 것: 'mine'(이미 내 방) | 'took'(이어받음). 규칙이 거절하면 PERMISSION_DENIED 오류가 그대로 올라간다.
 */
export async function takeRoom(conn, code) {
  let host = null;
  try { host = await conn.get(`${P.meta(code)}/hostUid`); } catch (err) { if (!isDenied(err)) throw err; }   // 남의 방은 그 기기의 사용 기간이 끝났으면 못 읽는다. 그때는 그냥 이어받기를 해 본다
  if (host === conn.uid) return 'mine';
  const grant = await conn.get(L.host(conn.uid));
  const gcode = grant && typeof grant.code === 'string' ? grant.code : null;
  if (!gcode) throw Object.assign(new Error('이어받을 코드가 없습니다'), { code: 'PERMISSION_DENIED' });
  await conn.update({ [`${P.meta(code)}/hostUid`]: conn.uid, [`${L.code(gcode)}/took`]: SERVER_TS });
  return 'took';
}

// ----- 관리자 화면의 방 목록과 오래된 방 정리 (2026-12-12, 질문 47) -----
// 서버에는 공용 화면이 연 방이 쌓인다(새로 열 때마다 방이 하나씩 생긴다). Firebase 무료 요금제에는 서버가 혼자 도는 기능이 없어서,
// 관리자 화면을 열 때(그리고 열어 둔 동안 몇 분마다) 오래된 방을 지운다. "오래됐다"는 방을 만든 때가 아니라
// 공용 화면이 마지막으로 켜져 있던 때(host/beat)부터 잰다. 그래서 게임이 몇 시간 걸려도 공용 화면이 켜져 있는 한 지워지지 않는다.

/**
 * 방 하나의 서버 기록(rooms/{코드} 통째)에서 관리자 화면에 보일 것만 뽑는다.
 *   beatAt: 공용 화면이 마지막으로 "아직 쓰는 중"을 적은 때(없으면 null)
 *   last:   공용 화면이 마지막으로 켜져 있던 때. beat가 없는 예전 방은 공용 화면이 그 방을 마지막으로 연 때(host/lock), 그것도 없으면 만든 때
 * 켜져 있는지(roomLive)는 지금 시각과 허락 기록에 따라 바뀌므로 여기서 정하지 않고 볼 때마다 구한다.
 */
export function roomInfo(code, room) {
  const r = room && typeof room === 'object' ? room : {};
  const meta = r.meta && typeof r.meta === 'object' ? r.meta : {};
  const host = r.host && typeof r.host === 'object' ? r.host : {};
  const beat = host.beat && typeof host.beat === 'object' ? host.beat : null;
  const beatAt = beat && typeof beat.at === 'number' ? beat.at : null;
  const lockAt = host.lock && typeof host.lock.at === 'number' ? host.lock.at : null;
  const createdAt = typeof meta.createdAt === 'number' ? meta.createdAt : null;
  const times = [beatAt, lockAt, createdAt].filter((t) => typeof t === 'number');
  const pub = unpack(r.public);
  return {
    code,
    hostUid: typeof meta.hostUid === 'string' ? meta.hostUid : null,
    createdAt,
    beatAt,
    last: times.length ? Math.max(...times) : null,
    phase: beat && typeof beat.phase === 'string' ? beat.phase : (pub && typeof pub.phase === 'string' ? pub.phase : null),
    game: beat && typeof beat.game === 'string' ? beat.game : '',
    players: r.players && typeof r.players === 'object' ? Object.keys(r.players).length : 0,
    games: pub && pub.eve && typeof pub.eve.n === 'number' ? pub.eve.n : 0,   // 탈락 기록에 남은 게임 수. 방을 지우면 이 기록도 함께 사라진다
  };
}

/** 허락 기록(hosts)에 적힌 그 기기의 상태: 지금 켜져 있고 이 방을 열어 두었다고 적혀 있는지, 기기 이름. */
export function hostState(code, hostUid, hosts = {}) {
  const g = hostUid && hosts && hosts[hostUid] && typeof hosts[hostUid] === 'object' ? hosts[hostUid] : null;
  return { on: !!(g && g.on === true && g.room === code), label: g && typeof g.label === 'string' ? g.label : '' };
}

/**
 * 이 방의 공용 화면이 지금 켜져 있다고 볼지.
 *   ① 공용 화면이 liveMs(5분 간격의 두 배 + 여유) 안에 이 방에 "아직 쓰는 중"을 적었으면 켜져 있다. 방마다 따로 적으므로,
 *      같은 브라우저(같은 접속자)로 창을 여러 개 열어 방이 여럿이어도, 다른 창을 닫아도 서로 지우지 않는다(ChatGPT 검수 B2).
 *   ② 허락 기록에 켜짐과 이 방이 적혀 있으면 켜져 있다(표시가 생기기 전의 방, 방금 연 방).
 * 창을 닫으면 ①은 길어야 liveMs 뒤에 꺼진 것으로 바뀐다. 잠깐 끊겨도 바로 꺼진 것이 되지 않는다.
 */
export function roomLive(info, hosts, now, liveMs) {
  if (typeof info.beatAt === 'number' && now - info.beatAt < liveMs) return true;
  return hostState(info.code, info.hostUid, hosts).on;
}

/**
 * 저절로 지울 방인지. 공용 화면이 마지막으로 켜져 있던 때부터 keepMs가 지났고 지금 켜져 있지 않을 때만 지운다.
 * 언제 켜져 있었는지 알 수 없는 방(기록이 깨진 방)은 지운다. 그런 방은 어차피 열 수 없다. keepMs가 0이면 저절로 지우지 않는다.
 */
export function roomStale(info, hosts, now, keepMs, liveMs) {
  if (!(keepMs > 0)) return false;
  if (roomLive(info, hosts, now, liveMs)) return false;
  return typeof info.last !== 'number' || now - info.last >= keepMs;
}

/** 목록에서 저절로 지울 방을 고른다(판단만 한다. 지우는 것은 sweepRooms가 서버의 지금 값으로 다시 보고 한다). */
export function staleRooms(infos, hosts, now, keepMs, liveMs) {
  return infos.filter((i) => roomStale(i, hosts, now, keepMs, liveMs)).map((i) => i.code);
}

/**
 * 오래된 방 지우기. 고른 방마다 트랜잭션으로 서버의 지금 값을 다시 읽어 stillStale(roomInfo)로 다시 판단하고, 여전히 오래됐을 때만 지운다.
 * 목록을 읽은 뒤 지우기 전에 공용 화면이 그 방을 다시 열어 표시를 새로 적으면, 서버가 "값이 바뀌었다"로 쓰기를 거절하고
 * 새 값으로 다시 판단하므로 지우지 않는다(ChatGPT 검수 B1: 판단과 삭제 사이의 경쟁). 하나가 실패해도 나머지는 계속한다.
 * 돌려주는 것: 실제로 지운 방 코드 목록(이미 없던 방은 넣지 않는다).
 */
export async function sweepRooms(conn, codes, stillStale) {
  const done = await Promise.allSettled(codes.map(async (code) => {
    let saw = false;                                   // 마지막으로 판단할 때 방이 있었는지(이미 지워진 방을 지웠다고 세지 않으려고)
    const r = await conn.transaction(P.room(code), (cur) => {
      saw = cur !== null;
      if (cur === null) return null;                   // 받아 둔 값이 없거나 이미 없다: null을 쓰면 서버가 진짜 값과 비교한다
      return stillStale(roomInfo(code, cur)) ? null : undefined;
    });
    return r.committed && saw ? code : null;
  }));
  return done.filter((d) => d.status === 'fulfilled' && d.value).map((d) => d.value);
}

/**
 * 손으로 지우기의 비교 기준(ChatGPT 재검수 G-1213-205027의 B2-3). 확인 줄을 띄울 때 본 방과 "지우기"를 누를 때의 방이 같은지 가른다.
 *   createdAt·hostUid: 방의 세대와 주인. 지워졌다가 같은 코드로 새로 생겼거나 다른 기기가 이어받았으면 바뀐다
 *   sid·lockAt: 공용 화면 창이 그 방을 연 표식(host/lock). 다른 창이 그 방을 새로 열면 바뀐다
 *   live: 그때 켜져 있다고 보았는지(roomLive). 꺼진 방으로 보고 경고 없이 연 확인 줄인데 그사이 켜졌으면 다르다고 본다
 *   players·games: 확인 줄에 적은 참가자 수와 탈락 기록의 게임 수(roomInfo와 같은 값. 재검수 G-1214-034007의 B2-6)
 * "아직 쓰는 중" 시각(beat.at)은 켜져 있는 방에서 5분마다 바뀌므로 그대로 비교하지 않는다. 켜져 있던 방을 경고를 보고 지우는 결정은 그대로 둔다.
 */
export function roomMark(code, room, hosts, now, liveMs) {
  if (!room || typeof room !== 'object') return null;
  const info = roomInfo(code, room);
  const lock = room.host && typeof room.host === 'object' && room.host.lock && typeof room.host.lock === 'object' ? room.host.lock : {};
  return { createdAt: info.createdAt, hostUid: info.hostUid, sid: typeof lock.sid === 'string' ? lock.sid : null,
    lockAt: typeof lock.at === 'number' ? lock.at : null, live: roomLive(info, hosts, now, liveMs),
    players: info.players, games: info.games };   // 확인 줄이 "함께 사라집니다"로 알린 참가자 수·게임 기록 수(재검수 G-1214-034007의 B2-6)
}

/**
 * 확인 줄을 띄울 때 본 것(seen)과 지금(cur)이 같은 방, 같은 상태인지. seen.live가 true였으면(경고를 보았으면) 켜짐은 비교하지 않는다.
 * 참가자 수와 탈락 기록의 게임 수도 비교한다(B2-6): 같은 방이어도 그사이 사람이 들어오거나 게임이 끝나면 지울 때 사라지는 것이
 * 확인 줄에 적힌 것보다 많아지므로, 그때는 지우지 않고 지금 수로 다시 묻는다.
 */
export function sameMark(seen, cur) {
  if (!seen || !cur) return false;
  if (seen.createdAt !== cur.createdAt || seen.hostUid !== cur.hostUid || seen.sid !== cur.sid || seen.lockAt !== cur.lockAt) return false;
  if (seen.players !== cur.players || seen.games !== cur.games) return false;
  return seen.live || !cur.live;
}

/**
 * 손으로 지우기(B2-3). 트랜잭션으로 서버의 지금 방을 다시 읽어, 확인 줄을 띄울 때 본 것(seen)과 같을 때만 지운다.
 * 다르면 지우지 않고 지금 모습(mark)을 돌려준다. 관리자 화면은 그걸로 그 줄과 확인 줄을 다시 그린다(새 경고).
 * seen이 null이면(확인 줄을 띄울 때 서버를 읽지 못했으면) 비교할 기준이 없다. 그때 서버에 방이 있으면 지우지 않고 지금 모습을 돌려준다.
 *   예전(12.14-8)에는 비교 없이 지웠는데, 확인 줄을 띄운 뒤 같은 코드로 새 방이 생기면 본 적 없는 그 새 방을 지울 수 있었다
 *   (ChatGPT 재검수 G-1214-024738의 B2-5). 이제는 돌려받은 모습을 보여 주고, 한 번 더 누르면 그 모습과 비교해 지운다.
 *   방이 이미 없으면 그대로 끝낸다(gone: true).
 * markOf(room): 지금 방의 비교 기준. 허락 기록과 시각은 관리자 화면이 그 순간의 것을 넣는다.
 * 돌려주는 것: { done: true }(지웠거나 이미 없었음, gone: 이미 없었으면 true) | { done: false, mark, info }(바뀌어서 멈춤. info는 그 방의 지금 roomInfo)
 */
export async function dropRoomIfSame(conn, code, seen, markOf) {
  let changed = null;                                  // 마지막으로 판단한 때 바뀌었다고 본 지금 모습(트랜잭션은 다시 불릴 수 있어 매번 새로 적는다)
  let saw = false;
  const r = await conn.transaction(P.room(code), (cur) => {
    changed = null;
    saw = cur !== null;
    if (cur === null) return null;                     // 받아 둔 값이 없거나 이미 없다: null을 쓰면 서버가 진짜 값과 비교하고, 다르면 진짜 값으로 다시 부른다
    const mark = markOf(cur);
    if (seen !== null && sameMark(seen, mark)) return null;   // 기준(seen)이 없으면 방이 있는 한 지우지 않는다(B2-5)
    changed = { mark, info: roomInfo(code, cur) };
    return undefined;                                  // 그만둔다(쓰지 않는다)
  });
  if (r.committed) return { done: true, gone: !saw };
  return { done: false, mark: changed ? changed.mark : null, info: changed ? changed.info : null };
}

/**
 * 끝난 허락 기록 지우기(관리자 화면의 정리). 서버의 지금 값이 여전히 끝난 것일 때만 지운다.
 * 정리를 판단한 뒤 같은 기기가 새 코드로 다시 허락받아 기록을 새로 쓰면 그 새 기록은 남는다(ChatGPT 검수 B4).
 */
export function dropEndedGrant(conn, uid, nowFn) {
  return conn.transaction(L.host(uid), (cur) => {
    if (cur === null) return null;
    return typeof cur.until === 'number' && cur.until > nowFn() ? undefined : null;
  });
}

/**
 * 지난 일회용 코드 지우기(관리자 화면의 정리). 코드가 끝난 지 graceMs가 지났고 살아 있는 허락이 쓰지 않을 때만 지운다.
 * 끝나기 직전에 코드를 차지한 기기는 곧이어 허락 기록을 쓰는데, 그 기록의 검사에 코드가 필요하다. graceMs는 그 사이를 기다려 주는 시간이다(검수 B4).
 */
export function dropOldCode(conn, code, nowFn, inUse, graceMs) {
  return conn.transaction(L.code(code), (cur) => {
    if (cur === null) return null;
    if (inUse(code)) return undefined;
    return typeof cur.exp === 'number' && cur.exp > nowFn() - graceMs ? undefined : null;
  });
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
