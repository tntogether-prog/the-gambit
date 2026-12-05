// 게임 목록. 규칙 파일만 모은다(화면 파일은 ui/ 쪽에서 따로 불러온다).

import * as squareCount from '../games/square-count.logic.js';
import * as heavy13 from '../games/heavy13.logic.js';
import * as blackWhite from '../games/black-white.logic.js';
import * as gyeolHap from '../games/gyeol-hap.logic.js';
import * as twelveJanggi from '../games/twelve-janggi.logic.js';

export const GAME_LIST = [squareCount, heavy13, blackWhite, gyeolHap, twelveJanggi];
export const GAMES = new Map(GAME_LIST.map((g) => [g.meta.id, g]));
