// 씨앗이 있는 난수기. 상태가 숫자 하나라서 게임 상태에 그대로 저장되고, 복구 뒤에도 같은 순서로 이어진다.

export function seedFrom(text) {
  let h = 1779033703 ^ String(text).length;
  for (let i = 0; i < String(text).length; i++) {
    h = Math.imul(h ^ String(text).charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  h = Math.imul(h ^ (h >>> 16), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}

/** holder[key]에 든 숫자를 상태로 쓰는 난수기를 돌려준다. 호출할 때마다 holder[key]가 갱신된다. */
export function rngOf(holder, key = 'rng') {
  const next = () => {
    let t = (holder[key] = (holder[key] + 0x6d2b79f5) >>> 0);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n) => Math.floor(next() * n);
  const shuffle = (list) => {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = int(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };
  const pick = (list) => list[int(list.length)];
  return { next, int, shuffle, pick };
}

/** 상태를 따로 들고 다니는 간단한 난수기(테스트, 방 코드 등). */
export function makeRng(seed) {
  const holder = { rng: (typeof seed === 'number' ? seed : seedFrom(seed)) >>> 0 };
  return Object.assign(rngOf(holder), { holder });
}
