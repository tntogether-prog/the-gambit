// 공용 화면 리허설의 가상 폰. 연습 상대의 선택과 입력 경로를 그대로 쓰고
// 판단·준비 시점만 바꾼다. 아래 시간과 편차는 실측 전 가정이다.
import { PracticeBot } from './practice-bot.js';
import { makeRng } from './rng.js';
import { revivalConfig } from './revival.js';
import { CONFIG } from '../config.js';

const pace = { novice: 1.55, regular: 1, expert: .63 };
const meeting = new Set(['two-thirds', 'lone-number', 'trust-pairs', 'price-market']);

export class RehearsalBot extends PracticeBot {
  constructor({ session, rng, name, profile = 'regular', config = CONFIG }) {
    super({ session, rng, name, speed: (.78 + rng.next() * .46) * (pace[profile] ?? 1) });
    this.profile = profile;
    this.budget = config.games?.['time-auction']?.budgetMs ?? CONFIG.games['time-auction'].budgetMs;
  }

  due(key, now, plan, deadline) {
    if (this.key === key) return now >= this.at;
    const { phase, game, rules } = this.session.pub;
    const [lo, hi] = plan.range;
    const u = this.rng.next;
    let ms = (lo + u() * (hi - lo)) * this.speed;
    if (key === 'ready') {
      ms = 1800 + u() ** 1.8 * ({ novice: 86500, expert: 32000 }[this.profile] ?? 71800);
    } else if (phase === 'rules' && key.startsWith('rules')) {
      // 전원 준비를 기다리는 방에서는 엔진이 상의 시작 전 입력을 받지 않는다.
      ms = (u() < .72 ? 800 + u()*4500 : 6000 + u()**2 * 69000) * this.speed;
      deadline = rules.talkUntil;
    } else if (phase === 'play' && game?.players.includes(this.session.uid)) {
      const { id, gid, view: v, players } = game;
      if (meeting.has(id) && v.phase === 'pick') {
        // 한 판의 긴 상의는 모두에게 공통이다. 개별 결정 시간은 서로 다르다.
        const shared = makeRng(gid + ':talk:' + v.round);
        const talk = (shared.next() < .15 ? 36500 : 11000) + players.length * 760;
        ms = (talk * this.speed + ms * 1.48) * (.83 + shared.next() * .34) * (v.round <= 2 ? 1.13 : 1);
      } else if (id === 'heavy13' && v.phase === 'submit') ms = ms * 2.25 + players.length * 1100;
      else if (id === 'black-white' || id === 'black-white-2') ms *= v.phase === 'choose' ? 1.3 : 1.7;
      else if (id === 'doubt-bet' || id === 'bluff-relay') ms *= 1.65;
      else if (id === 'square-count' && v.tieBreak && v.q) {
        const left = v.q.deadline - now;
        if (ms > left && u() < .8) ms = left * (.86 + u() * .097);
      } else if (id !== 'time-auction') ms *= 1.18;
    }
    this.key = key;
    if (deadline && (plan.keepDeadline || phase === 'rules'))
      ms = Math.min(ms, (deadline - now) * (.88 + u() * .09));
    this.at = now + (plan.wait || 0) + Math.max(200, Math.round(ms));
    return false;
  }

  // 실제 잔액은 읽지 않는다. 공지된 예산과 처음부터 내가 쓰려고 한 시간만 기억한다.
  bid(v, now) {
    const u = this.rng.next;
    if (this.bidRound !== v.round) {
      this.bidRound = v.round;
      const budget = v.role === 'revival' ? revivalConfig('time-auction').budgetMs : this.budget;
      const left = Math.max(0, budget - this.planned);
      const count = Math.max(1, v.rounds + 1 - v.round);
      const share = Math.min(2.1 * budget / v.rounds, left / count);
      const plan = v.playoff ? v.playoff.sec * 1000 * (.8 + u() * .22)
        : count === 1 ? left : Math.min(left, share * (.12 + 2.35 * u() ** 1.85));
      const error = { novice: .44, expert: .12 }[this.profile] ?? .24;
      this.holdMs = Math.max(200, Math.round(plan * (1 + (2*u()-1)*error)));
      this.planned += plan;
      this.signal = now;
    }
    // 중단·재개 때 엔진이 옮긴 신호 시각을 다시 적용한다.
    this.at = (v.startAt ?? this.signal) + this.holdMs;
    if (now < this.at) return false;
    this.session.sendGame({ t:'up', r:v.round });
    return this.acted('버튼에서 손을 뗌');
  }

  tick(now) {
    const s = this.session, p = s.pub, me = s.uid;
    if (!s.registered || !s.online || !s.inRoster || s.busy || !p || p.paused || p.pausing) return false;
    const d = p.dealer, step = d?.step, rest = p.revivalRest;
    if (p.phase === 'lobby' && (p.rosterLocked || p.checkingRoster)) return false;
    // 한 경기만 고를 때는 대기실에서 시작을 따로 누르지 않는다.
    if (p.phase === 'setup' && !d && !p.rosterLocked && p.roster.some(r => r.id === me && !r.ready)) {
      if (!this.due('manualReady', now, { range:[400, 2000] })) return false;
      this.key = null;
      s.send('ready', { on:true });
      return this.acted('준비 표시');
    }
    if (rest && now >= rest.at && now < rest.until && rest.players.includes(me) && !rest.ok.includes(me)) {
      if (!this.due('rest:' + rest.at, now, { range: [10000, 80000], keepDeadline: true }, rest.until)) return false;
      this.key = null;
      s.send('revivalRestReady', { at:rest.at, on:true });
      return this.acted('부활전 중 휴식 완료');
    }
    if (p.phase === 'setup' && step?.kind === 'revive') {
      if (d.issue || now < d.at || now >= d.until) return false;
      const join = step.stage === 'enroll' && step.eligible.includes(me) && !step.joined.includes(me);
      const ready = step.stage === 'brief' && now >= step.readUntil && step.joined.includes(me) && !step.ready.includes(me);
      if (!join && !ready) return false;
      const type = join ? 'revivalJoin' : 'revivalReady';
      if (!this.due(type + d.serial, now, { range: join ? [900, 56000] : [2000, 35000], keepDeadline: true }, d.until)) return false;
      this.key = null;
      s.send(type, join ? { serial:d.serial } : { serial:d.serial, on:true });
      return this.acted(join ? '부활전 신청' : '부활전 준비 완료');
    }
    // 이 두 연결 확인 단계는 별도 버튼 없이 엔진이 시작한다.
    if (p.phase === 'rules' && (step?.kind === 'revivalGroup' || step?.kind === 'tiebreak')) return false;
    const g = p.game;
    if (p.phase === 'play' && g && g.players.includes(me)) {
      if (g.gid !== this.lastGame) {
        this.lastGame = g.gid;
        this.memo = {};
        this.planned = 0;
        this.bidRound = null;
        this.key = null;
      }
      if (g.id === 'time-auction' && g.view.phase === 'run' && s.priv?.gid === g.gid &&
          s.priv.view?.holding && s.priv.view.inPlayoff) return this.bid(g.view, now);
    }
    return super.tick(now);
  }
}
