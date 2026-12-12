// 첫 화면. 코드 칸 하나뿐이다.
//  - 방 코드(공용 화면에 보이는 코드)를 넣으면 참가자로 들어간다.
//  - 관리자가 만든 일회용 코드를 넣으면 이 기기가 공용 화면으로 허락받는다(글자 수가 달라서 구별한다. 맞는지는 서버가 판정한다).
//  - 이미 허락받은 기기에서는 코드 칸 대신 "공용 화면 열기"를 보여 준다. 이 안내는 이 브라우저에 적어 둔 시각만 보고 고른 것이고, 실제 판정은 서버가 한다.
//  - ADMIN을 넣으면 관리자 화면으로 간다. 이 브라우저에서 관리자로 들어간 적이 있으면 "관리자 화면" 버튼도 보인다(다른 기기에는 보이지 않는다).

import { CONFIG } from '../config.js';
import { normalizeCode } from '../core/util.js';
import { GRANT_HINT, ADMIN_HINT, ADMIN_WORD } from '../core/room.js';

const params = new URLSearchParams(location.search);
const form = document.getElementById('enter');

form.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const code = normalizeCode(new FormData(form).get('room'));
  if (!code) return;
  if (code === ADMIN_WORD) { location.href = 'admin.html'; return; }
  location.href = code.length === CONFIG.lock.codeLen ? `host.html?key=${code}` : `play.html?room=${code}`;
});

let admin = false;
try { admin = localStorage.getItem(ADMIN_HINT) === '1'; } catch { /* 저장이 막힌 브라우저 */ }
const adminLink = admin ? '<a class="btn" href="admin.html">관리자 화면</a>' : '';
if (admin) form.insertAdjacentHTML('afterend', `<div class="row">${adminLink}</div>`);

let until = 0;
try { until = Number(localStorage.getItem(GRANT_HINT)) || 0; } catch { /* 저장이 막힌 브라우저 */ }
if (until > Date.now() && !params.has('code')) {
  const far = until > Date.now() + 3650 * 86400000;            // 잠금 없이 도는 시험 서버
  const d = new Date(until);
  const days = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate())) / 86400000);
  const day = days === 0 ? '오늘' : days === 1 ? '내일' : `${d.getMonth() + 1}월 ${d.getDate()}일`;
  const when = `${day} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  document.querySelector('#app main').innerHTML = `
    <h1>바보 중에 젤 똑똑이</h1>
    <p><span class="pill ok">이 기기는 공용 화면으로 허락되었습니다</span></p>
    <p class="hint">${far ? '잠금 없이 도는 시험 서버입니다' : `${when}까지 · 그 전에 관리자가 끊을 수 있습니다`}</p>
    <div class="row"><a class="btn primary" href="host.html">공용 화면 열기</a>${adminLink}</div>
    <p class="hint"><a href="bots.html" style="color:inherit">연습 상대 들여보내기 (혼자 시험할 때)</a> · <a href="check.html" style="color:inherit">연결 점검</a></p>
    <p class="hint"><a href="index.html?code=1" style="color:inherit">코드 넣는 화면으로</a></p>`;
}
