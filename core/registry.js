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

export const GAME_LIST = [squareCount, heavy13, blackWhite, gyeolHap, twelveJanggi, hexagon, blackWhite2, formulaSignal, timeAuction, russianRoulette, piggyBank, wallBaduk, gradation, indianPoker, nineMensMorris, hitStay, sniperHoldem, formulaTower, wallBaduk2, laserJanggi, doubleSidedPoker, monorail, pointOmok, cardJanggi, colorLink, twoThirds, loneNumber, trustPairs];
export const GAMES = new Map(GAME_LIST.map((g) => [g.meta.id, g]));
