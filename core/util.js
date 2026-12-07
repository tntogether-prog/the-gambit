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
