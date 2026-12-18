// 게임 화면 안의 "갬빗 쓰기" 버튼(폰). 시간 경매·협력과 배신이 같이 쓴다(네모 세기는 답 칸 안에 예비 답으로 따로 그린다).
// 한 번 눌러서 바로 쓰지 않고 "갬빗 N개를 씁니다 · 쓰기 / 취소"를 한 번 더 묻는다(잘못 눌러 잃지 않게).
// 묻는 중인지는 그 폰의 화면 상태(ui.local.gbAsk)에만 있다. 게임 화면이 바뀌면(localKey가 바뀜) 저절로 접힌다.
// "쓰기"를 눌러도 고르던 것(협력과 배신의 선택 등)은 지우지 않는다. 받아들여지면 게임 화면이 버튼 대신 본 답을 보여 준다.
// item: 엔진이 내 폰에 보낸 priv.gb.item({ price, can, why }, core/gambit.js gbItemCtx). 없으면 이 게임에서는 쓸 곳이 없다.

import { esc, attr } from './dom.js';

export function gbAskHtml({ item, label, action, local, busy }) {
  if (!item) return '';
  if (!item.can) return `<p class="gb-use off">${esc(label)} · ${esc(item.why)}</p>`;
  if (!local || !local.gbAsk) return `<button class="btn gb-use" data-ui='${attr({ gbAsk: 1 })}'>${esc(label)}</button>`;
  return `<div class="gb-ask"><p>갬빗 <b>${item.price}개</b>를 씁니다. 쓴 갬빗은 돌아오지 않습니다.</p>
    <div class="row"><button class="btn primary" ${busy ? 'disabled' : ''} data-send='${attr(action)}'>쓰기</button><button class="btn" data-ui='${attr({ gbAsk: 0 })}'>취소</button></div></div>`;
}

/** 위 버튼이 보내는 화면 동작(data-ui)을 처리한다. 갬빗 버튼의 것이 아니면 null(그 게임의 reduceLocal이 처리). */
export function gbReduce(local, d) {
  if (!d || !('gbAsk' in d)) return null;
  return { ...(local || {}), gbAsk: !!d.gbAsk };
}
