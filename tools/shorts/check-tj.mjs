// 십이장기 영상용 진행이 규칙 파일로 둘 수 있는 수인지 미리 확인한다.
const { createState, applyAction, legalMoves } = await import('../../games/twelve-janggi.logic.js');
export const at = (name) => (Number(name[1]) - 1) * 3 + 'ABC'.indexOf(name[0]);
export const SEQ = [
  [0, { t: 'move', from: at('B2'), to: at('B3') }],
  [1, { t: 'move', from: at('C4'), to: at('B3') }],
  [0, { t: 'drop', piece: 'P', to: at('C3') }],
  [1, { t: 'move', from: at('A4'), to: at('A3') }],
  [0, { t: 'move', from: at('C3'), to: at('C4') }],
  [1, { t: 'move', from: at('B3'), to: at('A2') }],
  [0, { t: 'move', from: at('C4'), to: at('B4') }],
];
if (process.argv[1].endsWith('check-tj.mjs')) {
  let seed = 1, st;
  do { st = createState({ players: [{ id: 'a', name: '가' }, { id: 'b', name: '나' }], seed: seed++, now: 0 }); } while (st.first !== 0);
  for (const [side, a] of SEQ) {
    const r = applyAction(st, st.pids[side], { ...a, g: st.game, m: st.moves }, { now: 1 });
    console.log(side, JSON.stringify(a), JSON.stringify(r), 'hands', JSON.stringify(st.hands), 'phase', st.phase, st.winner, st.why);
    if (!r.ok) process.exit(1);
  }
  console.log(st.cells.map((p) => (p ? p.t + p.o : '--')).join(' '));
}
