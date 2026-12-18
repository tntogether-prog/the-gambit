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
import * as priceMarket from '../games/price-market.logic.js';
import * as doubtBet from '../games/doubt-bet.logic.js';
import * as bluffRelay from '../games/bluff-relay.logic.js';
import * as splitSteal from '../games/split-steal.logic.js';   // 부활전 미니게임(12월 14일, 새 카테고리 kind 'revive')

export const GAME_LIST = [squareCount, heavy13, blackWhite, gyeolHap, twelveJanggi, hexagon, blackWhite2, formulaSignal, timeAuction, russianRoulette, piggyBank, wallBaduk, gradation, indianPoker, nineMensMorris, hitStay, sniperHoldem, formulaTower, wallBaduk2, laserJanggi, doubleSidedPoker, monorail, pointOmok, cardJanggi, colorLink, twoThirds, loneNumber, trustPairs, priceMarket, doubtBet, bluffRelay, splitSteal];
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
