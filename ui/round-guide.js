// 대진과 준비 안내에 쓰는 값은 공용 상태에서만 가져온다. 준비를 세는 대상은 엔진과 같다.
import { majorityOf } from '../core/util.js';
import { prisonOut } from '../core/dealer.js';
import { PREPARATION_SECONDS } from '../core/day-plan.js';
import { esc, timer } from './dom.js';

const rank = (a, b) => (a === b ? a : a + '~' + b) + '위';
const cutName = kind => kind === 'death' ? '데스매치' : '감옥동';

// 추첨 때에는 종목을 먼저 알려 주지 않는다. 실제 인원과 설명 속 예시 인원을 구분한다.
export function roundLine(step, gameId) {
  if (!step) return '';
  const { kind, round: r, players, left } = step;
  if (kind === 'revive') return '부활전 · 참가 신청';
  if (kind === 'tiebreak') return '동점 판정 · 네모 세기 3판 2선승 · ' + players.length + '명 중 ' + step.groups[step.group].slots + '자리';
  if (kind === 'revivalGroup') return '부활전 · ' + (step.group + 1) + '조 ' + players.length + '명 · 1위가 다시 들어와요';
  if (kind === 'final') return step.goal === 1 ? '결승 · 단판 승부' : '결승 · 2선승 · 현재 ' + step.wins.join(' 대 ');
  const n = players.length;
  const prefix = r.no + '라운드 · ';
  if (kind === 'death') return prefix + '데스매치 · 이번 대결에서 1명 탈락 · 남은 대결 ' + left + '번';
  if (kind === 'prison') {
    const out = gameId ? prisonOut(gameId, n) : left;
    const extra = out < left ? ' · 생존자는 다시 대결' : '';
    return prefix + '감옥동 · ' + n + '명 중 ' + (gameId ? '이번 경기 ' : '총 ') + out + '명 탈락' + extra;
  }
  const end = n - r.d, pass = end - r.m;
  const safe = r.semi ? '준결승 · 1위 결승 직행' : rank(1, pass) + ' 통과';
  return prefix + safe + ' · ' + rank(pass + 1, end) + ' ' + cutName(r.kind) +
    (r.d ? ' · ' + rank(end + 1, n) + ' 바로 탈락' : '');
}

// 관전 중에도 '언제 내가 돌아오는가'를 알 수 있게 한다. 미확정 대진은 예고하지 않는다.
export function seatLine(pub, me) {
  const d = pub.dealer;
  if (!d || d.issue || !me) return '';
  if (d.champion) return me === d.champion ? '오늘의 우승자예요!' : '경기가 모두 끝났어요';
  const result = !!pub.result;
  const step = result ? d.next : d.step;
  if (!step?.players) return '';
  if (step.players.includes(me)) {
    const name = { tiebreak: '동점 판정', revivalGroup: '부활전', prison: '감옥동', death: '데스매치', main: '메인 매치', semi: '준결승', final: '결승' }[step.kind];
    return result ? '다음 게임에 참가해요 · ' + name : name + ' 참가';
  }
  if (step.kind === 'revive') return '부활전 안내를 확인해 주세요';
  if (step.kind === 'tiebreak') return '동점 판정 관전';
  if (step.kind === 'revivalGroup') {
    const group = step.groups.findIndex(g => g.players.includes(me));
    return group > step.group ? '부활전 ' + (group+1) + '조 · 대기 중' : '부활전 관전';
  }
  const queued = step.queue?.indexOf(me) ?? -1;
  if (queued >= 0) {
    const before = 1 + Math.floor(queued / 2);
    return '데스매치 대기 · ' + (before === 1 ? '이번 경기' : before + '경기') + ' 뒤에 참가해요';
  }
  if (pub.result?.res?.eliminated?.includes(me)) return '이번 경기에서 탈락했어요. 남은 경기는 관전할 수 있어요.';
  const person = pub.roster?.find(p => p.id === me);
  if (person?.out || pub.eve?.out?.[me]) return '탈락 · 남은 경기는 관전해요';
  if ((person || d.step.players.includes(me)) && ['death', 'prison'].includes(step.kind)) {
    // 종목이 공개된 뒤에만 이번 감옥동에서 한 번 더 겨루는지 알 수 있다.
    // 직전 경기의 game.id나 아직 떨어지는 중인 추첨 카드를 근거로 삼지 않는다.
    const id = pub.phase === 'play' ? pub.game?.id : pub.phase === 'rules' ? pub.setup?.gameId : null;
    let remaining = step.kind === 'death' ? step.left : null;
    if (step.kind === 'prison' && id) {
      const rest = step.left - prisonOut(id, step.players.length);
      if (rest === 0 || rest === 1) remaining = 1 + rest;
    }
    const after = remaining ? cutName(step.kind) + ' ' + remaining + '경기 뒤'
      : step.kind === 'death' ? '데스매치가 끝나면' : '감옥동이 끝나면';
    return step.round.semi ? '결승 진출 · ' + after + ' 다시 참가해요'
      : '이번 라운드 통과 · ' + after + ' 다음 라운드에 복귀해요';
  }
  return '이번 경기 관전';
}

export function readyInfo(pub, now, host = false) {
  const r = pub.rules, all = pub.setup.picked.length;
  const total = r.waitExpired ? all - (r.offlineCount || 0) : all;
  const ok = r.waitExpired ? r.onlineReady : r.ok.length;
  const need = majorityOf(total);
  const count = pub.wait?.earlyStrategy ? '작전 준비 종료'
    : r.waitExpired && ok == null ? '연결 확인 중'
    : (r.waitExpired ? '현재 연결된 분 중 ' : '') + '준비 ' + ok + ' / ' + total + '명';
  const clock = r.talkUntil ? (r.strategy ? '작전 준비 ' : '상의 ') + timer(r.talkUntil, now) : '';
  let note;
  if (pub.wait?.earlyStrategy) note = '연결이 끊긴 ' + pub.wait.count + '명을 최대 1분만 기다린 뒤 시작해요';
  else if (pub.wait) note = r.strategy
    ? (pub.wait.count ? '연결을 기다린 뒤 바로 시작해요' : '다시 시작할 준비 중이에요')
    : (pub.wait.count ? '기다린 뒤에는 연결된 분만 세어요' : '다시 시작할 준비 중이에요');
  else if (r.strategy && !r.read) {
    const seconds = (r.talkMs ?? PREPARATION_SECONDS * 1000) / 1000;
    const duration = seconds % 60 === 0 ? seconds / 60 + '분' : seconds + '초';
    note = r.talkUntil ? '다시 들어도 남은 시간은 그대로예요' : r.talkMs ? '설명 뒤 작전 준비 최대 ' + duration : '설명을 마치면 진행해요';
  }
  else if (r.strategy && r.talkUntil) note = r.offlineCount
    ? '연결 끊김 ' + r.offlineCount + '명 · 준비 시간은 계속돼요'
    : '모두 준비하거나 시간이 끝나면 바로 시작해요';
  else if (r.strategy) note = '곧 시작합니다';
  else if (!r.read) note = r.talkUntil ? '다시 듣는 동안에도 상의 시간은 흘러요'
    : r.talkMs ? '설명 뒤 자유 상의' : '설명 후 ' + need + '명 준비 시 시작';
  else if (r.talkUntil && r.offlineCount) {
    const back = r.talkAllReady && ok === all ? '돌아오면 바로 시작해요' : '상의는 계속해요';
    note = '연결 끊김 ' + r.offlineCount + '명 · ' + back;
  } else if (r.talkUntil && r.talkAllReady) {
    note = '모두 준비하면 바로 시작해요' + (host ? ' · 시간이 끝난 뒤에는 ' + need + '명 이상 준비하면 시작해요' : '');
  } else if (r.talkUntil) note = '상의가 끝나고 ' + need + '명 이상 준비하면 시작해요';
  else if (!total || ok == null) note = '연결을 기다려요';
  else note = ok >= need ? '곧 시작합니다' : (need - ok) + '명 더 준비되면 시작합니다';
  return { count: esc(count), clock, note: esc(note) };
}
