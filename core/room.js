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
