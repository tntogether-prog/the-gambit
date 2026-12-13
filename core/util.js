// 공통 도구. 브라우저와 Node 양쪽에서 그대로 쓴다.

export const clone = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));

/** 서버가 받는 순간의 시각으로 바뀌는 자리 표시. Firebase의 serverTimestamp()와 같은 모양이다. */
export const SERVER_TS = Object.freeze({ '.sv': 'timestamp' });
export const isServerTs = (v) => !!v && typeof v === 'object' && v['.sv'] === 'timestamp';

/** 헷갈리는 글자(0·O, 1·I·L)를 뺀 방 코드 문자. */
export const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export function randomCode(len = 5, rnd = Math.random) {
  let s = '';
  for (let i = 0; i < len; i++) s += CODE_CHARS[Math.floor(rnd() * CODE_CHARS.length)];
  return s;
}

export function normalizeCode(text) {
  return String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
}

const ID_CHARS = '-0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ_abcdefghijklmnopqrstuvwxyz';
let lastIdTime = 0;
let lastIdRand = [];
/** 시간순으로 정렬되는 20자 키. Firebase push 키와 같은 방식이다. */
export function pushId(now = Date.now(), rnd = Math.random) {
  let t = Math.max(0, Math.floor(now));
  const dup = t === lastIdTime;
  lastIdTime = t;
  let head = '';
  for (let i = 0; i < 8; i++) { head = ID_CHARS[t % 64] + head; t = Math.floor(t / 64); }
  if (!dup) lastIdRand = Array.from({ length: 12 }, () => Math.floor(rnd() * 64));
  else { let i = 11; while (i >= 0 && lastIdRand[i] === 63) lastIdRand[i--] = 0; if (i >= 0) lastIdRand[i]++; }
  return head + lastIdRand.map((n) => ID_CHARS[n]).join('');
}

export const splitPath = (path) => String(path).split('/').filter(Boolean);

export function getIn(root, parts) {
  let cur = root;
  for (const p of parts) {
    if (cur === null || typeof cur !== 'object') return null;
    cur = cur[p];
    if (cur === undefined) return null;
  }
  return cur === undefined ? null : cur;
}

/** 원본을 고치지 않고, 바뀐 줄기만 새로 만든 나무를 돌려준다. null을 넣으면 지우고 빈 가지도 정리한다. */
export function setIn(root, parts, value) {
  if (parts.length === 0) return prune(value);
  const base = root && typeof root === 'object' ? root : {};
  const [head, ...rest] = parts;
  const child = setIn(base[head], rest, value);
  if (child === null) {
    if (!(head in base)) return Object.keys(base).length ? base : null;
    const { [head]: _gone, ...others } = base;
    return Object.keys(others).length ? others : null;
  }
  return { ...base, [head]: child };
}

function prune(value) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'object') return value;
  const out = {};
  for (const [k, v] of Object.entries(value)) {
    const pv = prune(v);
    if (pv !== null) out[k] = pv;
  }
  return Object.keys(out).length ? out : null;
}

export const ceilHalf = (n) => Math.ceil(n / 2);

/** HTML에 넣을 글자 처리. */
export function esc(text) {
  return String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** 과반(절반 초과)이 되는 사람 수. 규칙 안내에서 이만큼 준비하면 자동으로 시작한다. */
export const majorityOf = (n) => Math.floor(n / 2) + 1;

/**
 * 비교 후 쓰기로 하는 트랜잭션(로컬 시험 서버와 메모리 서버용. Firebase는 자체 runTransaction을 쓴다).
 * ① 지금 값을 읽고 ② fn(지금 값)으로 새 값을 정한 뒤 ③ 서버의 값이 그사이 바뀌지 않았을 때만 쓴다. 바뀌었으면 ①부터 다시 한다.
 * fn이 undefined를 돌려주면 쓰지 않고 끝낸다(committed: false). null을 돌려주면 지운다.
 * 관리자 화면이 "오래된 방"이라고 판단한 뒤 지우기 전에 그 방이 다시 쓰이면, 지우지 않고 새 값으로 다시 판단하게 하려는 것이다(ChatGPT 검수 B1).
 *   io: { get(path) → 값, cas(path, expect, value) → { ok } }   expect는 ①에서 읽은 값을 JSON 글자로 바꾼 것
 */
export async function casTransaction(io, path, fn, tries = 10) {
  for (let i = 0; i < tries; i++) {
    const cur = (await io.get(path)) ?? null;
    const next = fn(clone(cur));
    if (next === undefined) return { committed: false, value: cur };
    const r = await io.cas(path, JSON.stringify(cur), clone(next));
    if (r && r.ok) return { committed: true, value: next };
  }
  throw new Error('TRANSACTION_RETRIES');
}
