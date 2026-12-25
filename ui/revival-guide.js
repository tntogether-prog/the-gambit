// 부활전의 신청·준비·경기 시각은 엔진이 정한다. 같은 종목은 여러 조가 한 번만 함께 듣는다.
import { REVIVAL_READ_MS, revivalConfig } from '../core/revival.js';
import { CONFIG } from '../config.js';
import { GAMES } from '../core/registry.js';
import { esc, timer } from './dom.js';

const heavy = revivalConfig('heavy13');
const auction = revivalConfig('time-auction');
const budget = auction.budgetMs / 1000;
const notice = CONFIG.games['time-auction'].readyMs / 1000;
const finish = ['부활 조건', ['공동 1위', '네모 세기', '먼저 2승'],
  '각 조 1위가 부활합니다. 공동 1위라면 네모 세기에서 먼저 두 번 이기세요.'];
const lessons = {
  'heavy13': [
    ['게임 목표', [heavy.rounds + '라운드', '최소 벌점', '1위 부활'],
      '무거운 13입니다. ' + heavy.rounds + '라운드 동안 벌점을 가장 적게 받으세요.'],
    ['비공개 선택', ['0부터 6까지', '숫자 한 장', '색 칩 하나'],
      '숫자 한 장과 색 칩 하나를 몰래 내세요. 한 번 쓴 것은 다시 쓸 수 없습니다.'],
    ['바위 놓기', ['무지개 먼저', '큰 수부터', '같은 색에 놓기'],
      '무지개는 먼저 받침대를 고릅니다. 나머지는 큰 수부터 같은 색에 놓습니다.'],
    ['예시 · 내 차례', ['4 + 6', '내 바위 3', '합 13'],
      '받침대에 4와 6이 있습니다. 여기에 3을 놓으면 합은 13입니다.'],
    ['예시 · 벌점', ['기존 바위 2개', '벌점 2점', '3만 남음'],
      '13 이상이면 먼저 있던 바위 수만큼 벌점입니다. 여기서는 두 점입니다.'],
    ['보류와 시간 초과', ['한 번 보류', '뒤로 이동', '시간 초과 시 자동'],
      '한 번 보류하면 뒤로 갑니다. 내거나 놓을 시간을 넘기면 앱이 대신합니다.'],
    ['순위', ['벌점이 같다면', '마지막 벌점을 먼저 받은 사람 우선'],
      '벌점이 같으면 마지막 벌점을 먼저 받은 사람이 앞섭니다.'],
    finish,
  ],
  'time-auction': [
    ['게임 목표', [budget + '초', auction.rounds + '회 경매', '표식 모으기'],
      '시간 경매입니다. 각자 ' + budget + '초를 ' + auction.rounds + '번의 경매에 나눠 쓰세요.'],
    ['입찰 준비', ['예고 ' + notice + '초', '누른 채로 신호 기다리기'],
      '예고 ' + notice + '초가 끝나는 순간 휴대폰의 버튼을 누르고 있어야 참여합니다.'],
    ['공통 시계', ['0.0초', '손을 떼면', '내 차감만 멈춤'],
      '신호와 함께 공통 시계가 갑니다. 손을 뗄 때 쓴 시간을 기억하세요.'],
    ['예시 · 낙찰', ['B 낙찰', '7.5초', '표식 1개'],
      '가장 오래 누른 B 님이 7.5초로 낙찰받아 표식 하나를 얻습니다.'],
    ['공개 범위', ['낙찰자와 시간', '최고 시간 동률', '유찰'],
      '낙찰자와 낙찰 시간만 알립니다. 최고 시간이 같으면 유찰입니다.'],
    ['시간 관리', ['낙찰 실패', '쓴 시간 차감', '잔액 비공개'],
      '입찰에 쓴 시간은 돌려받지 못합니다. 남은 시간도 보이지 않습니다.'],
    ['순위', ['표식이 많으면 우선', '같으면 남은 시간 비교'],
      '표식이 많은 순입니다. 같으면 시간이 더 남은 사람이 앞섭니다.'],
    finish,
  ],
};

// 새로고침이나 이어 하기 때도 원래 설명 종료 시각을 기준으로 현재 장면부터 재개한다.
function current(d, now) {
  const s = d?.step;
  if (s?.kind !== 'revive' || s.stage !== 'brief' || d.issue || !Number.isFinite(s.readUntil) ||
      !Number.isFinite(now) || now >= s.readUntil) return null;
  const ids = [...new Set((s.groups || []).map(g => g.id))];
  const start = s.readUntil - ids.length * REVIVAL_READ_MS;
  if (now < start) return null;
  const gameIndex = Math.floor((now - start) / REVIVAL_READ_MS);
  const id = ids[gameIndex], scenes = lessons[id];
  if (!scenes) return null;
  const from = start + gameIndex * REVIVAL_READ_MS;
  const index = Math.floor((now - from) * scenes.length / REVIVAL_READ_MS);
  const [title, parts, text] = scenes[index];
  const until = from + (index + 1) * REVIVAL_READ_MS / scenes.length;
  return { id, index, count: scenes.length, title, parts, text, until, key: `revival:${d.serial}:${id}:${index}` };
}

export function revivalCue(pub, now) {
  if (pub?.phase !== 'setup' || pub.paused) return null;
  const scene = current(pub.dealer, now);
  return scene ? { key: scene.key, text: scene.text } : null;
}

export function revivalGuideHtml(d, now) {
  const scene = current(d, now);
  if (!scene) return '';
  const { id, index, count, title, parts, text, until, key } = scene;
  const teams = d.step.groups.flatMap((g, i) => g.id === id ? [(i + 1) + '조'] : []).join(' · ');
  const graphic = parts.map((part, i) => `<b style="--part:${i}">${esc(part)}</b>`).join('');
  // startTicker가 장면 경계에 공용 화면과 폰을 다시 그린다. 설명 전체 시계는 따로 유지한다.
  return `<div class="lesson" data-k="${esc(key)}">
    <section class="showcase" aria-label="부활전 설명">
      <div class="lesson-index" style="padding:.5em .8em">
        <strong>${teams} · ${esc(GAMES.get(id).meta.name)}</strong>
        <span>${esc(title)} · ${index + 1} / ${count}</span>
      </div>
      <div class="lesson-picture combined" style="height:auto;min-height:6em">
        <div class="lesson-track">${graphic}</div>
      </div>
      <p class="lesson-caption" style="padding:.6em .8em" aria-live="polite">${esc(text)}</p>
      <span hidden>${timer(until, now)}</span>
    </section>
  </div>`;
}
