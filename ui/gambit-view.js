import { attr, esc } from './dom.js';

// 내 폰과 공용 화면의 자료를 섞지 않는다. 공개 방송은 방장의 저장 자료에서만 만든다.
const statuses = { alive: '생존', prison: '감옥동', out: '탈락', gone: '탈주' };
const peers = (pub, me) => pub.roster.filter((r) => r.id !== me && !r.out);
const enabled = (s) => s.online && !s.busy && !s.pub.paused && !s.pub.pausing && s.inRoster && !s.closed;
const member = (s, id) => peers(s.pub, s.uid).find((p) => p.id === id);
const actionButton = (text, action, disabled = false, cls = '') =>
  `<button class="btn ${cls}" data-wallet='${attr(action)}' ${disabled ? 'disabled' : ''}>${text}</button>`;

export function walletButton(gb) {
  if (!gb) return '';
  const cnt = Object.keys(gb.incoming || {}).length;
  return actionButton(`내 정보${cnt ? ` <span class="gb-count" aria-label="받을 갬빗 ${cnt}건">${cnt}</span>` : ''}`, { op: 'open' }, false, 'small gb-open');
}

// 발송 전 확인한 상대·잔액·창이 달라지면 선택을 버린다. 받은 우편은 같은 버전에 한해 처리한다.
export function syncWallet(ui, s) {
  const gb = s?.priv?.gb;
  if (!ui.wallet) return;
  if (!gb || !s.pub?.eve || !s.inRoster || s.closed || s.pub.phase !== ui.wallet.phase ||
      s.pub.game?.gid !== ui.wallet.gid || ui.wallet.window !== gb.window) {
    ui.wallet = null;
    return;
  }
  const w = ui.wallet;
  if (w.to && (!member(s, w.to) || w.bal !== gb.bal)) ui.wallet = { ...w, to: null, confirm: false };
}

export function walletAction(ui, s, a, now = performance.now()) {
  syncWallet(ui, s);
  if (a.op === 'close') { ui.wallet = null; return; }
  const gb = s?.priv?.gb;
  if (!gb || !s.pub?.eve || !s.inRoster || s.closed) return;
  const home = () => ({ phase: s.pub.phase, gid: s.pub.game?.gid, window: gb.window });
  if (a.op === 'open') {
    ui.sheet = false;
    ui.wallet = home();
    return;
  }
  const w = ui.wallet;
  if (!w || !enabled(s) || !gb.window || gb.window !== a.window || gb.status !== 'alive') return;
  if (a.op === 'choose' && member(s, a.to) && gb.bal >= 1) {
    ui.wallet = { ...home(), to: a.to, bal: gb.bal, n: 1, confirm: false };
    return;
  }
  if (a.op === 'take' || a.op === 'back') {
    const take = a.op === 'take', row = (take ? gb.incoming : gb.outgoing)?.[a.id];
    if (!row || row.v !== a.v || row.n !== a.n) return;
    const payload = { window: gb.window, v: row.v, tx: nonce(), [take ? 'from' : 'to']: a.id };
    ui.wallet = home();
    s.send('gb.' + a.op, payload);
    return;
  }
  if (!w.to || !member(s, w.to) || w.to !== a.to || w.n !== a.n || w.bal !== gb.bal) return;
  if (a.op === 'adjust' && !w.confirm) w.n = Math.min(gb.bal, Math.max(1, w.n + a.delta));
  if (a.op === 'confirm' && !w.confirm) {
    w.confirm = true;
    w.sendAt = now + 500;
  }
  if (a.op === 'send' && w.confirm && now >= w.sendAt && w.n >= 1 && w.n <= gb.bal) {
    ui.wallet = home();
    s.send('gb.send', { window: gb.window, tx: nonce(), to: w.to, n: w.n });
  }
}

// https와 로컬 시험 서버 모두에서 지원하는 난수로 거래마다 식별자를 붙인다.
function nonce() {
  return Array.from(crypto.getRandomValues(new Uint32Array(4)), n => n.toString(16).padStart(8, '0')).join('');
}

export function walletHtml(ui, s, name, now = performance.now()) {
  const w = ui.wallet;
  if (!w) return '';
  const gb = s.priv.gb, off = !enabled(s) || !gb.window || gb.status !== 'alive';
  const b = (label, op, data = {}, disable = false, cls = '') =>
    actionButton(label, { op, window: gb.window, ...data }, disable || off, cls);
  const head = `<div class="sheet-head"><b>내 정보</b>${actionButton('닫기', { op: 'close' }, false, 'small')}</div>
    <section class="gb-balance"><div><small>${esc(statuses[gb.status] || '상태 확인 중')}</small><h2>${esc(name(s.uid))}</h2></div><div><small>보유 갬빗</small><strong>${gb.bal}</strong></div></section>`;
  const guide = gb.status !== 'alive' ? '생존자끼리만 주고받을 수 있습니다.' :
    !s.online ? '다시 연결되면 주고받을 수 있습니다.' : s.pub.paused ? '일시정지 중입니다.' :
    s.busy ? '처리 결과를 기다리는 중입니다.' : gb.window ? '지금은 갬빗을 주고받을 수 있습니다.' : '메인 매치 시작 전 규칙 안내와 판 사이에 주고받을 수 있습니다.';
  const mail = (box, incoming) => {
    const rows = Object.entries(box || {});
    if (!rows.length) return '';
    return `<section class="gb-mail"><h3>${incoming ? '받을 갬빗' : '보낸 갬빗 (상대가 받기 전)'}</h3>${rows.map(([id, { v, n }]) =>
      `<div class="gb-row"><strong>${esc(name(id))}</strong><span>${n}개</span>${b(incoming ? '받기' : '거두기', incoming ? 'take' : 'back', { id, v, n }, false, incoming ? 'small primary' : 'small')}</div>`).join('')}</section>`;
  };
  let body;
  if (w.to) {
    const data = { to: w.to, n: w.n };
    const person = `${esc(name(w.to))} 님`;
    body = `<section class="panel stack gb-transfer">
      ${w.confirm ? `<h2>${person}에게 갬빗 ${w.n}개를 보낼까요?</h2><p>보낸 뒤 잔액은 ${gb.bal - w.n}개입니다. 상대가 받기 전까지는 거둘 수 있습니다.</p>
      ${b('확인하고 보내기', 'send', data, now < w.sendAt, 'primary wide')}` :
      `<h2>${person}에게 보내기</h2><div class="gb-step">${b('−', 'adjust', { ...data, delta: -1 }, w.n <= 1)}<strong>${w.n}개</strong>${b('+', 'adjust', { ...data, delta: 1 }, w.n >= gb.bal)}</div>
      ${b('보낼 내용 확인', 'confirm', data, false, 'primary wide')}`}
      ${actionButton('취소', { op: 'open' }, false, 'wide ghost')}</section>`;
  } else {
    const list = peers(s.pub, s.uid);
    body = mail(gb.incoming, true) + mail(gb.outgoing, false);
    if (gb.status === 'alive' && gb.window) {
      body += `<section class="gb-mail"><h3>보내기</h3>${!gb.bal ? '<p class="hint">보낼 갬빗이 없습니다.</p>' :
        !list.length ? '<p class="hint">보낼 상대가 없습니다.</p>' :
        `<div class="gb-people">${list.map((p) => b(esc(p.name), 'choose', { to: p.id })).join('')}</div>`}</section>`;
    }
  }
  return `<div class="sheet gb-sheet" role="dialog" aria-modal="true" aria-label="내 정보">${head}<p class="hint" role="status">${guide}</p>${body}</div>`;
}

// 게임별 역할을 명시적으로 선택한다. 선택하지 않은 감옥동 경기는 기존 규칙을 따른다.
export function roleOptions(setup, gb, btn) {
  const { gameId: id, role } = setup;
  if (!id) return '';
  const roles = id === 'time-auction' || id === 'heavy13'
    ? [['elim', '감옥동'], ['main', '메인 매치']]
    : id === 'hit-stay' && gb ? [['classic', '기본판'], ['semi', '준결승']] : [];
  const roleBtns = roles.map(([key, label]) =>
    btn(label, 'setup.game', { id, role: key }, 'small' + (key === role ? ' primary' : ''), role === key)).join('');
  const noticeBtn = setup.gbEnabled
    ? btn(`갬빗 사용 알림 ${setup.notice ? '켜짐' : '꺼짐'}`, 'setup.game', { id, role, notice: !setup.notice }, 'small') : '';
  const tip = role === 'semi' ? '아직 받지 않은 갬빗은 보낸 사람에게 돌아가고, 각자 가진 갬빗 1개를 칩 1개로 바꿉니다.' :
    role === 'classic' ? '기본판은 5명일 때 꼴찌가 바로 탈락합니다. 갬빗은 쓰거나 지급하지 않습니다.' :
    role === 'main' && roles.length && id !== 'hit-stay' ? '탈락 없이 순위만 정합니다.' : '';
  return roleBtns || noticeBtn ? `<div class="row gb-options">${roleBtns}${noticeBtn}${tip ? `<small>${tip}</small>` : ''}</div>` : '';
}

// 전체 장부나 수령 내역은 공용 데이터에 싣지 않고 공용 화면 안에서만 그린다.
export function useNotice(gb, name, now) {
  const rows = gb?.notices?.filter(row => now >= row.at && now < row.at + 5000);
  if (!rows?.length) return '';
  const names = rows.map(row => name(row.uid));
  // 두 명을 초과하면 다섯 초 안에 모든 이름을 순환한다. 한 무리만 대표로 남지 않는다.
  const start = Math.min(...rows.map(row => row.at));
  const pages = Math.ceil(names.length / 2);
  const page = Math.min(pages - 1, Math.floor((now - start) * pages / 5000));
  const at = Math.ceil(start + 5000 * (page + 1) / pages);
  const group = names.slice(2 * page, 2 * page + 2);
  const label = group.join('·') + (group.length === 1 ? ' 님이' : ' 두 분이') + ' 갬빗을 썼습니다';
  return `<span class="bar-note" title="${esc(names.join(', '))}">${esc(label)}<span hidden data-until="${at}"></span></span>`;
}

export function settlementControl(gb, btn) {
  if (!gb) return '';
  // 버튼은 하나. 라운드(메인 매치와 탈락 매치)가 끝나면 누른다. 지난 메인 매치 보상이 지급 전이면 지금 생존자에게 주고 바로 발표한다.
  // 누르지 않아도 다음 메인 매치의 규칙 안내를 열 때 지급된다(engine setup.rules, Claude 검수 12-18 H1).
  if (gb.pending || gb.canShow) return btn('갬빗 변동 발표', 'gb.show', { round: gb.round }, 'small gb-open');
  return '';
}

export function announcement(gb, name, now, btn) {
  const show = gb?.show;
  if (!show) return '';
  const at = show.at + 2000, after = now >= at, values = after ? show.after : show.before;
  const rows = show.order.map((id) => `<li><span>${esc(name(id))}</span><b>${values[id] ?? 0}</b></li>`).join('');
  return `<section class="gb-board${show.order.length > 12 ? ' gb-dense' : ''}" aria-label="갬빗 변동 발표">
    <header><h1>갬빗 변동 발표</h1>${btn('대기실로', 'gb.hide', {}, 'small')}</header>
    ${after ? '' : `<span hidden data-until="${at}"></span>`}
    <ul class="${after ? 'gb-changed' : ''}" style="--gb-rows:${Math.max(1, Math.ceil(show.order.length / 2))}">${rows}</ul>
  </section>`;
}
