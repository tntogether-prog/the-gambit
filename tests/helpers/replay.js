import assert from 'node:assert/strict';
import { GAMES } from '../../core/registry.js';
import { clone } from '../../core/util.js';

/** 기록된 처리 내역을 새 규칙 인스턴스에 처음부터 다시 적용한다. 엔진의 최종 상태와 같아야 한다. */
export function replay(journal) {
  const from = journal.map((e) => e.k).lastIndexOf('start');
  const start = journal[from];
  const logic = GAMES.get(start.id);
  let st = logic.createState({ players: start.players, config: start.config, seed: start.seed, now: start.now });
  for (const e of journal.slice(from + 1)) {
    if (e.k === 'a') {
      const draft = clone(st);
      const r = logic.applyAction(draft, e.uid, e.a, { now: e.now, gb: e.gb });
      assert.equal(!!(r && r.ok), e.ok, '다시 적용했을 때 접수 여부가 달라졌습니다');
      if (e.ok) st = draft;
    } else if (e.k === 't') { const draft = clone(st); logic.onTimer(draft, e.id, { now: e.now }); st = draft; }
    else if (e.k === 'shift') logic.shiftTime(st, e.ms);
  }
  return st;
}
