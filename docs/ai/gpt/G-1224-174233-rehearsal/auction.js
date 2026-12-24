// 실전용 공개 화면과 딜러 대사를 그대로 사용하고 가상 시각만 주입한다.
import * as auction from '../../../../games/time-auction.view.js';

export function auctionPanel(v, now) {
  const line = auction.announce(v)?.text || (v.phase === 'run'
    ? '공통 시계를 보며 원하는 순간에 손을 떼세요.'
    : v.playoff ? '표식과 남은 시간이 같아 단판을 진행합니다.' : '곧 첫 경매를 시작합니다.');
  return {html:auction.publicHtml(v, {me:null, now}), line};
}

// 마지막 경매는 다음 예고 없이 결과 화면으로 넘어간다.
export function auctionClosing(m) {
  if (m.id !== 'time-auction') return '';
  const v = m.game.frames.at(-1)?.view;
  return v?.phase === 'over' ? auction.announceResult(v)?.text || '' : '';
}
