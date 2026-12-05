// 가상 시계. 테스트에서 실제로 기다리지 않고 몇 시간 분량의 모임을 순식간에 돌리는 데 쓴다.

export class Sim {
  constructor(start = 1_700_000_000_000) {
    this.now = start;
    this.heap = [];
    this.seq = 0;
    this.count = 0;
  }

  at(time, fn) {
    const item = { t: Math.max(time, this.now), s: this.seq++, fn, dead: false };
    const h = this.heap;
    h.push(item);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (less(h[i], h[p])) { [h[i], h[p]] = [h[p], h[i]]; i = p; } else break;
    }
    return () => { item.dead = true; };
  }

  after(ms, fn) { return this.at(this.now + Math.max(0, ms), fn); }

  pop() {
    const h = this.heap;
    const top = h[0];
    const last = h.pop();
    if (h.length) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1, r = l + 1;
        let m = i;
        if (l < h.length && less(h[l], h[m])) m = l;
        if (r < h.length && less(h[r], h[m])) m = r;
        if (m === i) break;
        [h[i], h[m]] = [h[m], h[i]];
        i = m;
      }
    }
    return top;
  }

  /** until 시각까지의 일을 순서대로 실행한다. 각 일 뒤에 약속(Promise) 후속 처리가 돌 틈을 준다. */
  async run(until) {
    while (this.heap.length && this.heap[0].t <= until) {
      const item = this.pop();
      if (item.dead) continue;
      this.now = item.t;
      this.count++;
      item.fn();
      await settle();
    }
    if (until > this.now) this.now = until;
    await settle();
  }

  async advance(ms) { return this.run(this.now + ms); }
}

function less(a, b) { return a.t < b.t || (a.t === b.t && a.s < b.s); }

export async function settle(ticks = 12) {
  for (let i = 0; i < ticks; i++) await null;
}
