// 부활전의 신청·준비·경기 시각은 엔진이 정한다. 같은 종목은 여러 조가 한 번만 함께 듣는다.
import { REVIVAL_READ_MS, revivalConfig } from '../core/revival.js';
import { CONFIG } from '../config.js';
import { GAMES } from '../core/registry.js';
import { esc, timer } from './dom.js';

const heavy = revivalConfig('heavy13');
const auction = revivalConfig('time-auction');
const budget = auction.budgetMs / 1000;
const notice = CONFIG.games['time-auction'].readyMs / 1000;
const finish = ['부활 조건', ['각 조 1위 부활', '공동 1위', '네모 세기 먼저 2승'],
  '조 1위는 부활, 공동 1위는 네모 세기 2승으로 정해요.'];
const lessons = {
  'heavy13': [
    ['게임 목표', [heavy.rounds + '라운드', '최소 벌점', '1위 부활'],
      '무거운 13, ' + heavy.rounds + '라운드 동안 벌점을 적게 받아요.'],
    ['비공개 선택', ['0부터 6까지', '숫자 한 장', '색 칩 하나'],
      '숫자와 색 칩 하나씩 몰래 내요. 쓴 것은 못 써요.'],
    ['바위 놓기', ['무지개 먼저 받침대 선택', '나머진 큰 수부터', '같은 색에 놓기'],
      '무지개는 받침대를 골라요. 큰 수부터 같은 색에 놓아요.'],
    ['예시 · 내 차례', ['4 + 6', '내 바위 3', '합 13'],
      '4와 6에 3을 놓으면 합이 13이에요.'],
    ['예시 · 벌점', ['기존 바위 2개', '벌점 2점', '3만 남음'],
      '합이 13 이상이면 기존 바위 수만큼 벌점이에요.'],
    ['보류와 시간 초과', ['한 번 보류', '뒤로 이동', '시간 초과 시 자동'],
      '한 번 보류해 뒤로 가요. 시간 초과는 앱이 대신해요.'],
    ['순위', ['벌점이 같다면', '마지막 벌점을 먼저 받은 사람 우선', '0점끼리는 공동 순위'],
      '벌점이 같으면 마지막 벌점이 빠른 순이에요.'],
    ['부활 조건', ['각 조 1위 부활', '0점 공동 1위', '네모 세기 먼저 2승'],
      '조 1위는 부활, 0점 동률은 네모 세기 2승으로 정해요.'],
  ],
  'time-auction': [
    ['게임 목표', [budget + '초', auction.rounds + '회 경매', '표식 모으기'],
      '시간 경매, 각자 ' + budget + '초를 ' + auction.rounds + '번에 나눠 써요.'],
    ['입찰 준비', ['예고 ' + notice + '초', '누른 채로 신호 기다리기'],
      '예고가 끝날 때 버튼을 누르고 있어야 해요.'],
    ['공통 시계', ['0.0초', '손을 떼면', '내 차감만 멈춤'],
      '공통 시계가 가요. 손을 떼면 내 차감만 멈춰요.'],
    ['예시 · 낙찰', ['B 낙찰', '7.5초', '표식 1개'],
      '가장 오래 누른 B가 7.5초로 표식 하나를 얻어요.'],
    ['공개 범위', ['낙찰자와 낙찰 시간', '최고 시간 동률', '유찰'],
      '낙찰자와 낙찰 시간만 공개, 최고 시간이 같으면 유찰돼요.'],
    ['시간 관리', ['낙찰 실패', '쓴 시간 차감', '잔액 비공개'],
      '실패해도 쓴 시간은 차감돼요. 남은 시간은 안 보여요.'],
    ['순위', ['표식이 많으면 우선', '같으면 남은 시간 비교', '둘 다 같으면 공동 순위'],
      '표식이 많은 순, 같으면 시간이 많이 남은 순이에요.'],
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
  return `<div class="lesson revival-guide" data-k="${esc(key)}">
    <section class="showcase" aria-label="부활전 설명">
      <div class="lesson-index">
        <strong>${teams} · ${esc(GAMES.get(id).meta.name)}</strong>
        <span>${esc(title)} · ${index + 1} / ${count}</span>
      </div>
      <div class="lesson-picture combined">
        <div class="lesson-track">${graphic}</div>
      </div>
      <p class="lesson-caption" aria-live="polite">${esc(text)}</p>
      <span hidden>${timer(until, now)}</span>
    </section>
  </div>`;
}
