// 리허설에서 각 경매의 결과는 이름 또는 유찰 여부로만 전한다.
// 운영판의 버전에 따라 낙찰 시간까지 포함하던 history와 announce를 대신한다.
import { demoHtml, esc, timer } from '../../../../ui/dom.js';

const result = (players, e) => {
  if (e.kind !== 'win') return e.kind === 'tie' ? '유찰' : '참여자 없음';
  return (players.find(p => p.id === e.winner)?.name || '?') + ' 낙찰';
};

export function auctionPanel(v, now) {
  const name = id => esc(v.players.find(p => p.id === id)?.name || '?');
  const last = v.hist.at(-1);
  const title = v.playoff ? '꼴찌 결정 단판' : v.round + '번째 경매';
  let line, body;
  if (v.phase === 'ready') {
    line = title + '. 참여하려면 버튼을 누르고 계세요.';
    const who = v.playoff ? v.playoff.ids.map(name).join(' · ') + ' 님만' : '참여할 사람은';
    body = `<p class="big">${title} 예고</p><p class="ta-clock">${timer(v.deadline, now, 'xl')}</p>
      <p>${who} 지금 폰의 버튼을 누르고 계세요.</p><p class="hint">예고가 끝나기 전에 떼면 불참입니다.</p>`;
  } else if (v.phase === 'run') {
    line = '원하는 순간에 손을 떼세요. 입찰 시간은 경기 종료 후 공개합니다.';
    body = `<p class="big">경매 진행 중</p><p>원하는 순간에 손을 떼세요.</p>
      <p class="hint">${v.playoff ? '가장 짧게 누른 사람이 꼴찌입니다.' : '가장 오래 누른 한 사람이 표식을 가져갑니다.'}</p>`;
  } else {
    line = v.playoff ? '표식과 남은 시간이 같아 단판을 진행합니다.' :
      !last ? '곧 첫 경매를 시작합니다.' : last.kind === 'win' ?
      result(v.players, last) + '입니다.' : last.kind === 'tie' ? '유찰입니다. 표식을 받는 사람이 없습니다.' : '아무도 참여하지 않아 표식을 버립니다.';
    const heading = v.playoff ? '꼴찌 결정 단판' : last ? result(v.players, last) : '곧 첫 경매를 시작합니다';
    body = (last ? `<p class="hint">${last.round}번째 경매 결과</p>` : '') +
      `<p class="big">${esc(heading)}</p><p class="hint">${title} 예고까지 ${timer(v.until, now)}</p>`;
  }
  const history = v.hist.length ? '<div class="ta-hist"><h4>지난 경매</h4><ol>' + v.hist.map(e =>
    `<li class="${esc(e.kind)}"><span class="quiet">${e.round}</span><span>${esc(result(v.players, e))}</span></li>`).join('') + '</ol></div>' : '';
  const tokens = v.players.map(p => `<li><span class="who">${name(p.id)}</span><span class="ta-dots">${'●'.repeat(p.tokens)}</span><span class="pen">표식 <b>${p.tokens}</b>개</span></li>`).join('');
  const html = `<header class="g-head"><h2>시간 경매</h2><span class="pill">${v.playoff ? title : v.round + ' / ' + v.rounds + '경매'}</span><span class="pill quiet">입찰 시간은 경기 종료 후 공개</span></header>
    <div class="g-cols"><div><div class="panel center ta-stage ${v.phase === 'ready' ? 'hot' : ''}">${body}</div>${history}</div><aside><ul class="ta-players">${tokens}</ul></aside></div>`;
  return {html, line};
}

// 숫자 막대 대신 누르고 떼는 순서로 보여 주는 가상 예시. 경기의 실제 입력은 받지 않는다.
export function auctionDemo(cfg) {
  const ranked = cfg.role === 'main' || cfg.role === 'revival';
  const count = cfg.role === 'revival' ? 12 : ranked ? 19 : cfg.rounds ?? 19;
  // 중간에 유찰이 한 번 있었으므로 예시의 표식 합은 경매 횟수보다 작아야 한다.
  const joint = Math.floor(count / 3);
  const example = (title, rows, outcome='') => `<p class="ta-demo-head">${title}</p><div class="ta-demo-bars">${rows.map(([before,after],i) =>
    `<div class="ta-demo-row"><span class="who">${'ABC'[i]}</span><span class="demo-swap"><span class="ta-demo-chip on ${after?'demo-out':''}">${before}</span>${after?'<span class="ta-demo-chip off demo-late">'+after+'</span>':''}</span></div>`
  ).join('')}</div><p class="ta-demo-result demo-after">${outcome}</p>`;
  return demoHtml([
    {caption:'세 명이 입찰할 때, 예고 5초가 끝나기 전에 뗀 C는 빠져요.',
      html:example('첫 번째 경매 · 예고 5초', [['누르는 중'],['누르는 중'],['누르는 중','예고 중에 뗌 · 불참']])},
    {caption:'가장 오래 누른 B가 표식을 받습니다. A가 이미 쓴 시간은 돌아오지 않습니다.',
      html:example('첫 번째 경매 · 손을 떼는 순서', [['누르는 중','먼저 뗌'],['누르는 중','마지막에 뗌'],['불참']], 'B 낙찰 · 표식 1개')},
    {caption:'매번 낙찰자만 알립니다. 입찰 시간은 경기가 모두 끝난 뒤에 공개합니다.',
      html:'<p class="ta-demo-head">공용 화면</p><div class="panel center ta-demo-screen"><p class="hint">첫 번째 경매 결과</p><p class="big">B 낙찰</p><p class="hint demo-late">입찰 시간은 경기 종료 후 공개</p></div>'},
    {caption:'가장 긴 시간이 같으면 유찰입니다. 표식은 없고 쓴 시간만 줄어듭니다.',
      html:example('두 번째 경매 · 동시에 뗀 경우', [['누르는 중','마지막에 함께 뗌'],['누르는 중','마지막에 함께 뗌'],['누르는 중','먼저 뗌']], '유찰 · 표식 없음')},
    {caption:count+'번 뒤 '+(ranked?'표식과 남은 시간이 같은 A와 B는 공동 1위입니다.':'표식이 가장 적으면 꼴찌, 같으면 시간이 적게 남은 쪽이 꼴찌입니다.'),
      html:example(count+'번 뒤 · 최종 순위', ranked ?
        [['표식 '+joint+' · 같은 잔여 시간','공동 1위'],['표식 '+joint+' · 같은 잔여 시간','공동 1위'],['표식 '+(joint-1),'3위']] :
        [['표식 '+(joint-1)+' · 시간이 더 남음','2위'],['표식 '+(joint-1)+' · 시간이 덜 남음','꼴찌'],['표식 '+joint,'1위']])},
  ], {sec:4, title:'세 사람의 예시'});
}
