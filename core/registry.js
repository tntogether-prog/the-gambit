// 게임 목록. 규칙 파일만 모은다(화면 파일은 ui/ 쪽에서 따로 불러온다).

import * as squareCount from '../games/square-count.logic.js';
import * as heavy13 from '../games/heavy13.logic.js';
import * as blackWhite from '../games/black-white.logic.js';
import * as gyeolHap from '../games/gyeol-hap.logic.js';
import * as twelveJanggi from '../games/twelve-janggi.logic.js';
import * as hexagon from '../games/hexagon.logic.js';
import * as blackWhite2 from '../games/black-white-2.logic.js';
import * as formulaSignal from '../games/formula-signal.logic.js';
import * as timeAuction from '../games/time-auction.logic.js';
import * as russianRoulette from '../games/russian-roulette.logic.js';
import * as piggyBank from '../games/piggy-bank.logic.js';
import * as wallBaduk from '../games/wall-baduk.logic.js';
import * as gradation from '../games/gradation.logic.js';
import * as indianPoker from '../games/indian-poker.logic.js';
import * as nineMensMorris from '../games/nine-mens-morris.logic.js';
import * as hitStay from '../games/hit-stay.logic.js';
import * as sniperHoldem from '../games/sniper-holdem.logic.js';
import * as formulaTower from '../games/formula-tower.logic.js';
import * as wallBaduk2 from '../games/wall-baduk-2.logic.js';
import * as laserJanggi from '../games/laser-janggi.logic.js';
import * as doubleSidedPoker from '../games/double-sided-poker.logic.js';
import * as monorail from '../games/monorail.logic.js';
import * as pointOmok from '../games/point-omok.logic.js';
import * as cardJanggi from '../games/card-janggi.logic.js';
import * as colorLink from '../games/color-link.logic.js';
import * as twoThirds from '../games/two-thirds.logic.js';   // 8명 이상이 함께 하는 새 게임(12월 13일)
import * as loneNumber from '../games/lone-number.logic.js';   // 8명 이상이 함께 하는 새 게임 둘째(12월 13일)
import * as trustPairs from '../games/trust-pairs.logic.js';   // 8명 이상이 함께 하는 새 게임 셋째(12월 13일)
import * as splitSteal from '../games/split-steal.logic.js';   // 부활전 미니게임(12월 14일, 새 카테고리 kind 'revive')

export const GAME_LIST = [squareCount, heavy13, blackWhite, gyeolHap, twelveJanggi, hexagon, blackWhite2, formulaSignal, timeAuction, russianRoulette, piggyBank, wallBaduk, gradation, indianPoker, nineMensMorris, hitStay, sniperHoldem, formulaTower, wallBaduk2, laserJanggi, doubleSidedPoker, monorail, pointOmok, cardJanggi, colorLink, twoThirds, loneNumber, trustPairs, splitSteal];
export const GAMES = new Map(GAME_LIST.map((g) => [g.meta.id, g]));

/**
 * 읽는 규칙 문구(공용 화면이 소리 내어 읽고, 규칙 안내와 폰의 게임 설명에 보이는 줄들).
 * 보통은 meta.rules 그대로다. 인원이나 설정에 따라 문구가 달라지는 게임(meta.rulesFor, 예: 나눌까 가질까는 2명판·3명판 규칙이 다르다)은
 * 이번 참가 인원 n과 그 게임의 설정 cfg(config.js games)로 만든다. n을 모르면(0 등) 그 게임이 인원 없이 만드는 문구(설정은 따름).
 */
export function rulesOf(meta, n, cfg) {
  // 인원을 모를 때(0 등)도 설정은 따른다: 그 게임이 인원 없이 만드는 문구를 쓴다(나눌까 가질까는 3명판 문구를 설정대로.
  // 움직이는 예시도 인원을 모르면 3명판이라 서로 맞는다). 전에는 meta.rules(기본 설정)로 돌아가 예시와 숫자가 어긋날 수 있었다(ChatGPT G-1214-151626 2).
  return meta.rulesFor ? meta.rulesFor(n || 0, cfg || {}) : meta.rules;
}

/**
 * 자세한 규칙(폰의 "자세한 규칙 보기"). 보통은 meta.detail 그대로다. 인원·설정에 따라 달라지는 게임(meta.detailFor)은 rulesOf와 같이
 * 이번 참가 인원 n과 설정 cfg로 만든다. 읽는 문구와 자세한 규칙이 서로 다른 보상을 말하지 않게 하려는 것(ChatGPT G-1214-142945 A).
 */
export function detailOf(meta, n, cfg) {
  // 인원을 모르면 그 게임이 정한 꼴로(나눌까 가질까는 2명판·3명판 줄을 둘 다, 숫자는 설정대로)
  return meta.detailFor ? meta.detailFor(n || 0, cfg || {}) : meta.detail;
}

/**
 * 하루 안에서의 쓰임(role: 'main' 메인 매치, 'elim' 탈락 매치, 'semi' 준결승, 'final' 결승, 'revive' 부활전. core/gambit.js roleOf)과
 * 갬빗을 반영한 읽는 문구. 공용 화면의 규칙 안내(읽기·화면)와 폰의 게임 설명이 같이 쓴다.
 *  - 쓰임에 따라 규칙이 다른 게임(시간 경매를 메인 매치로 하면 꼴찌 대신 순위)은 설정에 role을 넣어 rulesOf로 만든다.
 *  - 갬빗을 쓰는 날(gb: gbConfig 결과, 꺼져 있으면 null)이고 메인 매치면 그 게임에서 갬빗을 쓰는 곳 한 줄(meta.gbText)을 붙인다.
 *  - 준결승이고 칩을 받는 게임(meta.gbChips)이면 갬빗이 칩으로 바뀐다는 한 줄을 붙인다.
 */
export function rulesForDay(meta, n, cfg, { role = null, gb = null } = {}) {
  const list = [...rulesOf(meta, n, role ? { ...(cfg || {}), role } : cfg)];
  const item = gb && gb.items && gb.items[meta.id];
  if (gb && role === 'main' && meta.gbText && item && item.price > 0) list.push(meta.gbText.replace('{n}', String(item.price)));
  if (gb && role === 'semi' && meta.gbChips) list.push(`가진 갬빗은 1개당 칩 ${gb.semiRate}개로 바뀌어 시작 칩에 더해집니다. 갬빗은 모두 0개가 됩니다.`);
  return list;
}

/** 자세한 규칙의 쓰임 반영판(rulesForDay와 같은 까닭). 갬빗 줄은 읽는 문구에만 붙인다(같은 말을 두 번 하지 않게). */
export function detailForDay(meta, n, cfg, { role = null } = {}) {
  return detailOf(meta, n, role ? { ...(cfg || {}), role } : cfg);
}

/** 쓰임의 이름(화면 표시용). */
export const ROLE_NAME = { main: '메인 매치', elim: '탈락 매치', semi: '준결승', final: '결승', revive: '부활전' };
