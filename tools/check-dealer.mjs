// npm run check:dealer — 플레이·저장 없이 기본 틀의 후보 공백만 검사한다.
import { MIN_PLAYERS, MAX_PLAYERS, defaultPlan } from '../core/day-plan.js';
import { inspectPlan } from '../core/dealer-options.js';

let all = 0, noMain = 0, missing = 0, rankOnly = 0;
for (let n = MIN_PLAYERS; n <= MAX_PLAYERS; n++) {
  const p = inspectPlan(defaultPlan(n));
  if (p.reason) throw new Error(p.reason);
  const holes = [];
  for (const r of p.rounds) {
    all++;
    if (!r.main.length) { noMain++; holes.push(r.no + 'R 메인 후보 없음'); }
    if (!r.native.length) {
      missing++;
      if (r.rank.length) rankOnly++;
      holes.push(r.no + 'R ' + r.m + '명 중 ' + r.e + '명 탈락 ' + (r.rank.length ? '순위 분리 필요' : '후보 없음'));
    }
  }
  console.log(n + '명 · ' + p.rounds.length + '라운드 · ' + (holes.join(', ') || '각 자리 후보 있음'));
}
console.log('총 ' + all + '라운드, 메인 후보 없음 ' + noMain + ', 자체 탈락 수 불일치 ' + missing + ' (순위 분리 후보 있음 ' + rankOnly + ')');
console.log('이전 게임을 제외하기 전의 후보 수 기준. 중복 배정·짝 순서·복귀·결승·동점·중도 이탈을 포함한 하루 진행 시험은 별도입니다.');
