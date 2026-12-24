// The game clock runs on the original timers. Only the decision delay is a scenario.
import { GAMES } from '../../../../core/registry.js';
import { PracticeBot } from '../../../../core/practice-bot.js';
import { makeRng } from '../../../../core/rng.js';
import { CONFIG } from '../../../../config.js';

export const START = 1700000000000;
const pace = { novice: 1.55, regular: 1, expert: 0.63 };
const meetings = new Set(['two-thirds', 'trust-pairs', 'lone-number', 'price-market']);

// Keep the original action eligibility, per-game base ranges, memory and input rules.
// The random streams for decisions and responses are separate. Each participant has
// a relatively stable speed, with variation by table, round and individual decision.
class Participant extends PracticeBot {
  // Estimate a bid using only the announced starting budget, round and our own
  // intended spending. The participant never reads actual balances or bid logs.
  tick(now) {
    const s=this.session, v=s.pub.game.view;
    if(s.pub.game.id!=='time-auction'||this.room.legacyBid||v.phase!=='run'||!s.priv.view.holding) return super.tick(now);
    const key='hold-'+v.round;
    if(this.key!==key) {
      const u=this.clock.next;
      const unit=this.room.initialBudget/v.rounds;
      const left=Math.max(1,v.rounds+1-v.round);
      const estimate=Math.max(0,this.room.initialBudget-(this.intended||0));
      const allowance=Math.min(unit*2.1,estimate/left);
      const weight=.12+2.35*Math.pow(u(),1.85);
      const magnitude={novice:.44,regular:.24,expert:.12}[this.room.profile];
      const error=1+magnitude*(2*u()-1);
      const plan=v.playoff?v.playoff.sec*1000*(.80+u()*.22):
        left===1?estimate*1.03:Math.min(estimate,allowance*weight);
      this.intended=(this.intended||0)+plan;
      this.key=key;
      this.at=now+Math.max(200,Math.round(plan*error));
      return false;
    }
    if(now<this.at)return false;
    this.key=null;
    s.sendGame({t:'up',r:v.round});
    return true;
  }

  due(key, now, plan, deadline) {
    if (this.key === key) return now >= this.at;
    this.key = key;
    const { view, id } = this.session.pub.game;
    const { n, seed, profile, slow, full } = this.room;
    const [lo, hi] = plan.range;
    const u = this.clock.next;
    const rnd = makeRng(seed + ':round:' + view.round);
    const longTalk = rnd.next() < .15;
    const shared = .83 + rnd.next() * .34;
    const base = lo + u() * (hi - lo);
    const simultaneous = meetings.has(id) && view.phase === 'pick';
    const card = id === 'heavy13' && view.phase === 'submit';
    let think = base;
    if (simultaneous) {
      // A common negotiation delay. It overlaps for all players. Later rounds
      // cost less to read, although another alliance can reopen discussions.
      const early = view.round <= 2 ? 1.13 : 1;
      const conversation = (longTalk ? 36500 : 11000) + n * 760;
      think = (conversation + base * 1.48) * shared * early;
    } else if (card) {
      think = (base * 2.25 + n * 1100) * shared;
    } else if (id === 'black-white' || id === 'black-white-2') {
      think = base * (view.phase === 'choose' ? 1.3 : 1.7);
    } else if (id === 'doubt-bet' || id === 'bluff-relay') {
      think = base * 1.65;
    } else if (id === 'time-auction') {
      // A bid spends a limited time budget. A novice does not get more time.
      think = view.phase === 'run' ? base * 1.45 : base;
    } else {
      think = base * 1.18;
    }
    let delay = think * this.speed * (id === 'time-auction' ? 1 : pace[profile]);
    if (slow === this.session.uid) delay *= 1.85;
    // On a short tie-break clock most players will try a best estimate
    // before time runs out. Some miss the deadline. The original answer
    // generator still makes mistakes and only the game can award a point.
    if (id === 'square-count' && view.q && delay >= view.q.deadline - now && u() < .80) {
      delay = (view.q.deadline - now) * (.86 + .135 * u());
    }
    if (plan.keepDeadline && deadline && deadline > now) {
      const available = deadline - now;
      if ((simultaneous || card) && slow === this.session.uid) {
        delay = available * (.90 + u() * .095);
      } else if (delay > available * .94) {
        // Occasionally miss a simultaneous submission. The game decides the
        // penalty. Do not treat a missing submission as a zero or force a play.
        delay = available * (simultaneous && u() < .04 ? 1.03 : .90 + u() * .097);
      }
      if (full && (simultaneous || card || (id === 'doubt-bet' && view.phase === 'bet'))) {
        // One active player uses the remainder. Others still submit individually.
        if (this.room.closing !== deadline) {
          this.room.closing = deadline;
          delay = Math.max(1, available - 200);
        }
      }
    }
    this.at = now + (plan.wait || 0) + Math.max(1, Math.round(delay));
    return false;
  }
}

function caption(id, v, previous, timeout) {
  if (v.phase === 'over') return '경기가 끝났습니다. 결과를 확인해 주세요.';
  if (!meetings.has(id)) {
    if (v.phase === 'show' && previous !== 'show') return '결과를 확인해 주세요.';
    if (id === 'heavy13' && v.phase === 'submit' && previous !== 'submit') return '다음 판의 숫자와 칩을 내 주세요.';
    if (id === 'time-auction' && v.phase === 'ready' && previous !== 'ready') return '참여하실 분은 버튼을 누르고 계세요.';
    return '';
  }
  if (v.phase === 'show' && previous !== 'show') {
    return timeout ? '마감되었습니다. 결과를 공개합니다.' : '모두 확정했습니다. 결과를 공개합니다.';
  }
  if (v.phase === 'pick' && previous !== 'pick') return '이번 판의 선택을 확정해 주세요.';
  if (v.phase === 'pick' && Array.isArray(v.players) && v.players.some(x => x.done))
    return v.players.filter(x => x.done).length + '명이 선택을 확정했습니다.';
  return '';
}

// Includes play (initial in-game countdown, submissions, shows, timer expiry),
// excluding the dealer's separate pre-game explanation, ready and strategy phases.
export function playGame({id, players, config = {}, seed = '1', profile = 'regular',
                          slow = '', full = false, record = true}) {
  const game = GAMES.get(id);
  if (!game || !Object.hasOwn(pace, profile)) throw Error('종목 또는 숙련도 설정을 확인해 주세요. ' + id);
  const setup = {...CONFIG.games[id], ...config};
  const roster = players.map(id => ({id, name: id}));
  const room = { n: players.length, seed, profile, slow, full, closing: null };
  const table = .84 + .32 * makeRng(seed + ':table').next();
  let now = START, actions = 0, transitions = 0, lastWarning = null;
  let state = game.createState({players: roster, config: setup, seed: makeRng(seed).int(2 ** 32), now});
  room.initialBudget = state.cfg?.budget * 100;
  room.legacyBid = !!config.legacyBid;
  const frames = [], phases = {};
  const actors = makeRng(seed + ':order').shuffle(players).map(uid => {
    const session = { uid, registered: true, online: true, inRoster: true,
      sendGame: a => { session.action = a; } };
    const clock = makeRng(seed + ':delay:' + uid);
    const speed = table * (.78 + clock.next() * .46);
    const bot = new Participant({ session, rng: makeRng(seed + ':bot:' + uid), speed, name: uid });
    Object.assign(bot, { clock, room });
    return bot;
  });
  const save = (view, note = '', warning = false) => {
    if (!record) return;
    if (id === 'time-auction' && view.phase !== 'over') {
      // 입찰 중 누르고 떼는 동작은 공용 장면 전환이 아니다. '다음 장면'으로도
      // 개인별 손을 뗀 순서가 드러나지 않도록 단계가 바뀔 때만 저장한다.
      const prior = frames.at(-1)?.view;
      if (prior?.round === view.round && prior.phase === view.phase) return;
      view = {...view, hist:view.hist.map(({round, kind, winner}) => ({round, kind, winner}))};
    }
    frames.push({at: now - START, view: structuredClone(view), note, warning});
  };
  const advance = time => {
    if (!Number.isFinite(time) || time < now) throw Error(id + ' 시계 확인 필요 · ' + state.phase);
    phases[state.phase] = (phases[state.phase] || 0) + time - now;
    now = time;
  };
  let view = game.publicView(state);
  save(view);
  while (!game.isOver(state)) {
    if (++transitions > 25000) throw Error(id + '의 진행을 확인해 주세요. ' + state.phase);
    const timer = (game.timers(state) || []).slice().sort((a,b) => a.at - b.at)[0];
    const alarm = timer ? Math.max(now, timer.at) : Infinity;
    const prev = view.phase;
    let next = alarm, input = null;
    // All players think concurrently. The earliest eligible action wins, except
    // that the real game timer has priority when the two timestamps are equal.
    if (alarm > now) {
      const pub = {phase: 'play', game: {gid: 'lab', id, players, view}};
      const together = meetings.has(id) && prev === 'pick';
      for (const bot of actors) {
        const s = bot.session;
        // No private information changes while another person is choosing
        // secretly. Avoid rebuilding their entire history for each submission.
        if (together && s.pub?.game.view.phase === 'pick' && s.pub.game.view.round === view.round) {
          if (bot.finished === view.round) continue;
          if (bot.key !== null && bot.at > now) {
            next = Math.min(next, bot.at);
            continue;
          }
        }
        s.pub = pub;
        s.priv = {gid: 'lab', view: game.playerView(state, s.uid)};
        s.action = null;
        bot.tick(now);
        if (s.action) { input = {uid: s.uid, action: s.action, bot}; break; }
        if (bot.key === null && bot.at === now) {
          // The bot hesitated instead of making a choice. Reconsider only if
          // this was a pending task. Otherwise wait for the next public change.
          bot.at = 0;
          bot.tick(now);
        }
        if (bot.key !== null && bot.at > now) next = Math.min(next, bot.at);
      }
    }
    if (input) {
      // These four games accept at most one submission per person in a
      // pick phase and validate it completely before changing state.
      const once = meetings.has(id) && prev === 'pick';
      const draft = once ? state : structuredClone(state);
      const answer = game.applyAction(draft, input.uid, input.action, {now});
      if (!answer?.ok) continue;
      if (once) input.bot.finished = view.round;
      state = draft;
      actions++;
    } else {
      const warn = view.deadline - 30000;
      if (meetings.has(id) && prev === 'pick' && lastWarning !== warn && now < warn && warn <= next) {
        lastWarning = warn;
        advance(warn);
        save(view, '마감까지 30초 남았습니다. 아직 제출하지 않은 분은 확정해 주세요.', true);
        continue;
      }
      advance(next);
      if (now < alarm) continue;
      game.onTimer(state, timer.id, {now});
    }
    view = game.publicView(state);
    save(view, caption(id, view, prev, !input));
  }
  return {res: game.getResult(state), ms: now - START, state, frames, phases, actions};
}
