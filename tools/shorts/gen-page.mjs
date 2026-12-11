// 검수 페이지 만들기: out/<게임>.json(장면 시간표)과 영상 파일 크기를 읽어 page/index.html을 쓴다.
//   node gen-page.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, statSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const IDS = ['gyeol-hap', 'black-white', 'twelve-janggi'];
const BUILD = '12.11-3';
mkdirSync('page', { recursive: true });
const films = IDS.map((id) => {
  const j = JSON.parse(readFileSync(`out/${id}.json`, 'utf8'));
  copyFileSync(`out/${id}.mp4`, `page/${id}.mp4`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '3.2', '-i', `out/${id}.mp4`, '-frames:v', '1', '-q:v', '5', `page/${id}.jpg`]);
  const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `out/${id}.mp4`]).toString().trim());
  return { ...j, dur: Number(dur.toFixed(1)), kb: Math.round(statSync(`out/${id}.mp4`).size / 1024) };
});
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const tc = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const kind = (step) => (step === '주의' ? 'warn' : step === '승리' ? 'win' : step === '소개' ? 'intro' : 'rule');

const filmHtml = (f, n) => `
<section class="film" id="${f.id}" data-film="${n}">
  <div class="film-head">
    <h2><span class="num">${n + 1}</span>${esc(f.title)}</h2>
    <p class="meta"><b>${f.dur}초</b><span>${f.kb}KB</span><span>1280×720</span><span>소리 없음</span></p>
  </div>
  <div class="film-body">
    <div class="screen"><video controls playsinline preload="metadata" poster="${f.id}.jpg" src="${f.id}.mp4"></video></div>
    <ol class="cues" aria-label="${esc(f.title)} 장면별 대본">
      ${f.scenes.map((s, k) => `<li><button type="button" class="cue" data-k="${k}"><span class="tc">${tc(s.start)}</span><span class="chip ${kind(s.step)}">${esc(s.step)}</span><span class="line">${esc(s.say)}</span></button></li>`).join('\n      ')}
    </ol>
  </div>
</section>`;

const clips = [
  ['1', 'hf_20261211_113745_e9d3b21f-63c9-4e50-bd63-d4381807ef8f'],
  ['4', 'hf_20261211_113745_81929279-46f1-412e-b625-040cacabdb0c'],
  ['5', 'hf_20261211_113745_3f093e90-5a53-49e0-98e6-62ef94e840f9'],
  ['6', 'hf_20261211_113746_0cd276c1-907e-4910-afa8-8b1d9f521423'],
  ['7', 'hf_20261211_113745_bc03c67b-ee15-478a-8ce0-33053f5542c9'],
  ['8', 'hf_20261211_113748_b9a14bf1-da00-44b8-8bc9-57132703968a'],
].map(([n, f]) => `<a href="https://d8j0ntlcm91z4.cloudfront.net/user_3B8zkGOhGjvaj7wKIVliaeGzTjk/${f}.mp3">${n}번 줄</a>`).join(' · ');

const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>게임 설명 쇼츠 시안</title>
<meta name="claude:search" content="보드게임 규칙을 30초 안팎으로 설명하는 영상 시안 세 편(결! 합!, 흑과 백, 십이장기)을 한곳에서 보는 검수 페이지. 영상 옆 장면별 대본 줄을 누르면 그 장면으로 간다. 어두운 편집실 큐시트 모양이고, 만든 방법과 정할 것이 아래에 있다. 설명 영상, 쇼츠, 규칙 안내, 큐시트.">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link href="https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@500&family=IBM+Plex+Sans+KR:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
:root{
  /* 한 가지 세계: 앱의 어두운 화면과 같은 편집실. 왼쪽 영상, 오른쪽 큐시트. 아래는 한 단 읽을거리. */
  --bg:#0b0d12; --panel:#141923; --raise:#1c2330; --line:#2a3344; --ink:#eef2f8; --dim:#97a2b6;
  --amber:#ffc24d; --mint:#45d9a0; --red:#ff6b6f;
  --body:"IBM Plex Sans KR","Apple SD Gothic Neo","Malgun Gothic",sans-serif;
  --mono:"IBM Plex Mono",ui-monospace,Menlo,monospace;
  color-scheme:dark;
}
*{box-sizing:border-box}
html{scroll-behavior:smooth}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--body);font-size:16px;line-height:1.6;word-break:keep-all}
main{max-width:1180px;margin:0 auto;padding:28px 20px 72px;display:flex;flex-direction:column;gap:44px}
h1,h2,h3,p,ol,ul{margin:0;padding:0}
ol,ul{list-style:none}
h1{font-size:clamp(28px,4.4vw,40px);font-weight:700;letter-spacing:-.02em;line-height:1.2;text-wrap:balance}
h2{font-size:24px;font-weight:700;letter-spacing:-.01em;text-wrap:balance}
h3{font-size:17px;font-weight:700}
a{color:var(--amber);text-underline-offset:3px}
button,input{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--amber);outline-offset:2px}

.top{display:flex;flex-direction:column;gap:14px;padding-bottom:22px;border-bottom:1px solid var(--line)}
.eyebrow{font-family:var(--mono);font-size:13px;color:var(--dim);letter-spacing:.04em}
.lede{max-width:62ch;color:var(--dim)}
.lede b{color:var(--ink);font-weight:600}
.bar{display:flex;flex-wrap:wrap;gap:10px;align-items:center}
.jump{display:inline-flex;gap:8px;align-items:baseline;padding:7px 14px;border:1px solid var(--line);border-radius:999px;background:var(--panel);color:var(--ink);text-decoration:none;font-weight:600}
.jump small{font-family:var(--mono);font-size:12px;color:var(--dim)}
.jump:hover{border-color:var(--amber)}
.act{padding:8px 16px;border-radius:999px;border:1px solid var(--amber);background:var(--amber);color:#1c1300;font-weight:700;cursor:pointer}
.act:hover{filter:brightness(1.08)}
.speak{display:inline-flex;gap:8px;align-items:center;padding:7px 14px;border:1px dashed var(--line);border-radius:999px;color:var(--dim);cursor:pointer}
.speak input{accent-color:var(--amber);width:16px;height:16px}
.note{font-size:14px;color:var(--dim)}
.note.bad{color:var(--red)}

.film{display:flex;flex-direction:column;gap:14px;scroll-margin-top:16px}
.film-head{display:flex;flex-wrap:wrap;gap:8px 18px;align-items:baseline}
.film-head h2{display:flex;gap:12px;align-items:baseline}
.num{font-family:var(--mono);font-size:15px;color:#1c1300;background:var(--amber);border-radius:6px;padding:1px 8px;position:relative;top:-3px}
.meta{display:flex;flex-wrap:wrap;gap:6px 14px;font-family:var(--mono);font-size:13px;color:var(--dim);font-variant-numeric:tabular-nums}
.meta b{color:var(--ink);font-weight:500}
.film-body{display:grid;grid-template-columns:minmax(0,1.6fr) minmax(280px,1fr);gap:18px;align-items:start}
.screen{background:#000;border:1px solid var(--line);border-radius:12px;overflow:hidden}
video{display:block;width:100%;height:auto;aspect-ratio:16/9;background:#000}
.cues{display:flex;flex-direction:column;gap:4px;min-width:0}
.cue{width:100%;display:grid;grid-template-columns:auto auto minmax(0,1fr);gap:4px 10px;align-items:baseline;text-align:left;padding:9px 12px;border:1px solid transparent;border-left:3px solid var(--line);border-radius:6px;background:var(--panel);cursor:pointer}
.cue:hover{background:var(--raise)}
.cue.on{border-left-color:var(--amber);background:var(--raise)}
.tc{font-family:var(--mono);font-size:13px;color:var(--dim);font-variant-numeric:tabular-nums}
.chip{font-size:12px;font-weight:700;padding:1px 8px;border-radius:999px;border:1px solid var(--line);color:var(--dim);white-space:nowrap}
.chip.rule{color:var(--amber);border-color:#6b5520}
.chip.warn{color:var(--red);border-color:#6d2f33}
.chip.win{color:var(--mint);border-color:#1f6149}
.line{grid-column:1/-1;font-size:15px;line-height:1.5}

.read{display:flex;flex-direction:column;gap:14px;max-width:72ch}
.read p,.read li{color:#d5dbe6}
.read ul{display:flex;flex-direction:column;gap:8px}
.read li{padding-left:16px;position:relative}
.read li::before{content:"";position:absolute;left:2px;top:.72em;width:6px;height:6px;border-radius:50%;background:var(--line)}
.flow{display:flex;flex-wrap:wrap;gap:6px;align-items:center;font-weight:600}
.flow span{padding:4px 12px;border-radius:999px;background:var(--panel);border:1px solid var(--line)}
.flow i{color:var(--dim);font-style:normal}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px;max-width:none}
.box{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:18px 20px;display:flex;flex-direction:column;gap:10px}
.box.ok{border-top:3px solid var(--mint)}
.box.no{border-top:3px solid var(--red)}
.ask{display:flex;flex-direction:column;gap:14px;max-width:none}
.q{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:18px 20px;display:flex;flex-direction:column;gap:8px}
.q p{max-width:72ch}
.q ol{display:flex;flex-direction:column;gap:6px;counter-reset:o}
.q ol li{counter-increment:o;padding-left:30px;position:relative;max-width:72ch}
.q ol li::before{content:counter(o);position:absolute;left:0;top:.2em;width:20px;height:20px;border-radius:50%;background:var(--raise);border:1px solid var(--line);font-family:var(--mono);font-size:12px;line-height:18px;text-align:center;color:var(--dim)}
.q ol li.pick::before{background:var(--amber);border-color:var(--amber);color:#1c1300}
.rec{font-size:12px;font-weight:700;color:#1c1300;background:var(--amber);border-radius:999px;padding:1px 8px;margin-left:6px;white-space:nowrap}
blockquote{margin:0;padding:14px 18px;border-left:3px solid var(--amber);background:var(--panel);border-radius:0 10px 10px 0;max-width:72ch}
code{font-family:var(--mono);font-size:.88em;background:var(--raise);padding:1px 6px;border-radius:5px;overflow-wrap:anywhere}
@media (max-width:860px){.film-body{grid-template-columns:minmax(0,1fr)}.two{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style>
</head>
<body>
<main>
<header class="top">
  <p class="eyebrow">THE GAMBIT · ${BUILD} 화면 기준 · 2026-12-11</p>
  <h1>게임 설명 쇼츠 시안</h1>
  <p class="lede">대본을 먼저 쓰고, 문장마다 <b>실제 게임 화면</b>을 맞춰 붙인 영상 세 편입니다. 지금은 <b>소리 없는 판</b>이고, 화면 아래 큰 자막이 대본 그대로입니다. 오른쪽 대본 줄을 누르면 그 장면으로 갑니다.</p>
  <nav class="bar" aria-label="영상 바로 가기">
    ${films.map((f) => `<a class="jump" href="#${f.id}">${esc(f.title)} <small>${f.dur}초</small></a>`).join('\n    ')}
    <button type="button" class="act" id="chain">세 편 이어 보기</button>
    <label class="speak" for="speak"><input type="checkbox" id="speak"> 이 기기 음성으로 대본 읽기 (임시)</label>
  </nav>
  <p class="note" id="speak-note">읽기를 켜면 이 기기의 음성이 장면마다 대본을 읽고, 다 읽을 때까지 영상이 그 장면 끝에서 기다립니다. 영상에 넣을 목소리가 아니라 맞물림을 보기 위한 임시 기능입니다.</p>
</header>

${films.map(filmHtml).join('\n')}

<section class="read" id="format">
  <h2>대본의 틀</h2>
  <p class="flow"><span>한 줄 소개</span><i>→</i><span>규칙 하나</span><span>둘</span><span>셋</span><i>→</i><span>주의 (안 되는 것)</span><i>→</i><span>승리 조건</span></p>
  <p>세 편 모두 같은 순서입니다. 무슨 게임인지 한 문장으로 먼저 말하고, 규칙을 셋으로 줄이고, 예외는 "단,"으로 따로 뗐습니다. 문장은 앱의 규칙 안내 글에서 줄였고, 방송 대사를 옮긴 것이 아닙니다.</p>
  <ul>
    <li>방송 진행자의 대사 전문은 찾지 못했습니다. 공개된 것은 규칙을 정리한 글이었고, 영상은 여기서 볼 수 없어 받아 적지 못했습니다.</li>
    <li>틀을 잡을 때 본 것: 나무위키 <a href="https://namu.wiki/w/결!%20합!">결! 합!</a>(규칙 목록, 시즌 1·2에서 '결합게임'으로 불렀다는 설명), <a href="https://namu.wiki/w/더%20지니어스:룰%20브레이커/3화">룰 브레이커 3화</a>와 <a href="https://namu.wiki/w/더%20지니어스:게임의%20법칙/8화">게임의 법칙 8화</a>(한 줄 소개, 번호 붙은 룰, 추가 정보 순서). 요약 도구를 거쳐 읽어서 문장 그대로는 아닙니다.</li>
    <li>tvN 공식 규칙 페이지는 이 작업 환경에서 열리지 않았습니다.</li>
  </ul>
</section>

<section class="read" id="how">
  <h2>만든 방법</h2>
  <p>앱을 시험 서버로 띄우고 공용 화면 한 대와 폰 두 대에서 진짜 버튼을 눌러 게임을 진행하면서 화면을 찍었습니다. 강조 테두리, 누르는 표시, 자막, 옆의 설명 칸은 그 위에 얹은 것입니다. 영상을 만드는 데 힉스필드 크레딧은 쓰지 않았습니다.</p>
  <ul>
    <li>결! 합!은 매뉴얼 문제판 16개의 답이 드러나지 않게, 영상용 연습 판 하나를 넣어 찍었습니다.</li>
    <li>세 게임을 고른 근거: 문서 어디에도 "완성"이라고 정해진 게임은 없습니다. 그래서 지금 그 게임 화면을 고치는 스레드가 열려 있지 않은 게임에서 골랐습니다. 결! 합!과 흑과 백은 주신 의견이 반영된 뒤이고, 십이장기는 12월 5일 이후 게임 화면이 바뀌지 않았습니다. 무거운 13, 나인 멘스 모리스, 시간 경매, 네모 세기는 고치는 중이라 뺐습니다.</li>
    <li>게임 화면이 바뀌면 캡처부터 다시 돌려 같은 대본으로 새로 만들 수 있습니다.</li>
  </ul>
  <h3>마기(MAGI-2)로 만들지 않은 까닭</h3>
  <p>힉스필드에 MAGI-2가 있습니다. 4~30초, 1080p로만 나오고 소리를 함께 만들 수 있습니다. 견적은 소리 포함 30초 한 편에 75크레딧, 소리 없는 5초에 12.5크레딧이었습니다(잔액 421.5).</p>
  <ul>
    <li>그림을 새로 그려 내는 모델이라 우리 화면의 한글과 규칙에 맞는 수를 그대로 옮기지 못할 것으로 봤습니다. 직접 돌려 본 것은 아니고 제 판단입니다.</li>
    <li>세 편이면 225크레딧으로 잔액의 절반이 넘습니다.</li>
    <li>실사처럼 움직이는 영상은 30초를 1MB 안에 넣기 어렵습니다. 지금 영상은 평평한 화면이라 ${Math.min(...films.map((f) => f.kb))}~${Math.max(...films.map((f) => f.kb))}KB입니다.</li>
  </ul>
  <h3>내레이션</h3>
  <p>힉스필드 음성(ElevenLabs 엔진, 'Hana' 목소리)으로 결! 합! 여섯 줄을 만들었습니다. 0.9크레딧을 썼습니다(422.4 → 421.5). 그런데 이 작업 환경의 네트워크 설정이 힉스필드 결과 주소 <code>d8j0ntlcm91z4.cloudfront.net</code>을 막고 있어 파일을 받아 영상에 넣지 못했습니다. 카드에서 '영상에 목소리 넣기'를 고르신 뒤 나머지 열다섯 줄도 만들어 두었습니다(2.55크레딧). 세 편 스물한 줄에 모두 3.45크레딧을 썼고 잔액은 418.95입니다. 영상에 넣는 일은 힉스필드 주소가 열리는 환경에서 새로 시작한 스레드가 합니다.</p>
  <p>목소리는 여기서 들어 보실 수 있습니다(저는 듣지 못했습니다): ${clips}</p>
</section>

<section class="read two" id="checks">
  <div class="box ok">
    <h3>확인한 것</h3>
    <ul>
      <li>세 편의 진행은 실제 앱에서 나온 것이고, 진행 중 화면 오류는 0건이었습니다.</li>
      <li>앱 상태로 본 결과: 결! 합! 5:0에 합 셋, 흑과 백 아홉 번 뒤 3:5, 십이장기 일곱 수 만에 왕을 잡고 끝.</li>
      <li>십이장기 일곱 수는 규칙 파일로 둘 수 있는 수인지 미리 확인했습니다.</li>
      <li>파일 크기와 길이는 만든 파일을 재서 적었습니다.</li>
      <li>장면 그림을 게임마다 서너 장씩 직접 열어 보았습니다.</li>
    </ul>
  </div>
  <div class="box no">
    <h3>확인하지 못한 것</h3>
    <ul>
      <li>소리. 발음과 빠르기를 들어 보지 못했습니다.</li>
      <li>실제 폰과 공용 화면에서 재생되는 모습.</li>
      <li>'이 기기 음성으로 대본 읽기'가 YS 기기에서 되는지.</li>
      <li>처음 보는 사람이 이것만 보고 이해하는지.</li>
      <li>저장소 코드는 건드리지 않아 시험은 돌리지 않았습니다.</li>
    </ul>
  </div>
</section>

<section class="read ask" id="decide">
  <h2>정해 주실 것</h2>
  <div class="q">
    <h3>1. 이 틀로 갈까요</h3>
    <p>소개, 규칙 셋, 주의, 승리 순서에 실제 화면과 강조를 붙이는 방식입니다.</p>
    <ol><li class="pick">이대로 나머지 게임도 만든다<span class="rec">추천</span></li><li>고칠 점을 먼저 듣는다</li></ol>
  </div>
  <div class="q">
    <h3>2. 목소리를 어떻게 넣을까요 <span class="rec">정해짐: 영상에 넣기</span></h3>
    <p>지금 앱은 규칙 글을 기기 음성으로 읽습니다. 영상에 목소리를 넣으면 기기마다 목소리가 달라지지 않고 장면과 정확히 맞습니다.</p>
    <ol>
      <li class="pick">영상에 목소리를 넣는다<span class="rec">추천</span>. 편당 약 1크레딧, 파일은 약 200KB 늘어 700KB 안팎. 프로젝트 설정에서 힉스필드 결과 주소를 허용해 주셔야 합니다.</li>
      <li>영상은 소리 없이 두고, 앱이 지금처럼 기기 음성으로 대본을 읽되 장면에 맞춘다. 크레딧 0, 파일이 더 작음. 목소리와 빠르기는 기기마다 다릅니다.</li>
      <li>소리 없이 자막만 둔다.</li>
    </ol>
  </div>
  <div class="q">
    <h3>3. 마기를 한 번 돌려 볼까요</h3>
    <ol><li class="pick">돌리지 않는다<span class="rec">추천</span></li><li>5초짜리를 한 번 돌려 본다(12.5크레딧). 결과는 힉스필드 주소로만 보실 수 있습니다.</li></ol>
  </div>
  <div class="q">
    <h3>4. 화면 방향</h3>
    <p>지금은 공용 화면에 맞춘 가로 1280×720입니다. 폰에서 틀면 글자가 작습니다.</p>
    <ol><li class="pick">가로 하나만<span class="rec">추천</span>. 공용 화면에서 다 같이 봅니다.</li><li>폰용 세로판도 따로 만든다. 게임마다 파일이 둘이 됩니다.</li></ol>
  </div>
  <div class="q">
    <h3>5. 길이</h3>
    <p>지금 ${films.map((f) => f.dur + '초').join(', ')}입니다. 목소리를 넣으면 실제 말 길이에 맞춰 조금 달라집니다.</p>
    <ol><li class="pick">이대로<span class="rec">추천</span></li><li>30초 안으로 줄인다. 문장을 더 빼야 합니다.</li></ol>
  </div>
</section>

<section class="read" id="rule">
  <h2>영상을 새로 만드는 규칙</h2>
  <p>말씀하신 대로 적어 둘 문구입니다. 확인해 주시면 저장소의 인수인계 문서와 프로젝트 지침에 넣겠습니다. 프로젝트 메모에는 이미 적혀 있습니다.</p>
  <blockquote>게임 설명 영상은 그 게임의 화면을 찍어 만든 것이다. 화면이 크게 바뀌면 영상도 새로 만든다. 자잘한 수정 때는 만들지 않는다. 큰 수정이 끝났을 때 YS에게 "완성입니까? 영상 만들어도 되겠습니까?"라고 묻고, YS가 "영상 만들어줘"라고 하면 그때 새로 만든다.</blockquote>
</section>

<section class="read" id="side">
  <h2>찍다가 본 것</h2>
  <p>결! 합! 공용 화면에서 그림판 셋째 줄(7·8·9번)이 16:9 화면에서는 아래로 밀려 스크롤해야 보입니다. 1280×720과 1366×768에서 확인했습니다. 1024×768에서는 다 보여서 영상 재료는 그 크기로 찍었습니다. 이 스레드에서는 고치지 않았습니다.</p>
</section>
</main>
<script>
const FILMS = ${JSON.stringify(films.map((f) => ({ id: f.id, scenes: f.scenes.map((s) => ({ start: s.start, end: s.end, say: s.say })) })))};
const films = FILMS.map((f) => {
  const el = document.getElementById(f.id);
  return { ...f, el, video: el.querySelector('video'), cues: [...el.querySelectorAll('.cue')], cur: -1 };
});
const synth = 'speechSynthesis' in window ? window.speechSynthesis : null;
const speakBox = document.getElementById('speak'), note = document.getElementById('speak-note');
let chain = false, holding = null, talking = null, voice = null;

function say(text, done) {
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'ko-KR'; if (voice) u.voice = voice; u.rate = 1.1;
  let started = false, over = false;
  const end = () => { if (over) return; over = true; if (talking === u) talking = null; done(); };
  u.onstart = () => { started = true; };
  u.onend = end; u.onerror = end;
  talking = u;
  synth.cancel(); synth.speak(u);
  setTimeout(() => { if (!started && !over) { speakOff('이 기기에서는 음성이 나오지 않아 읽기를 껐습니다.'); end(); } }, 2500);
  setTimeout(end, 4000 + text.length * 300);
}
function speakOff(msg) {
  speakBox.checked = false; if (synth) synth.cancel(); talking = null;
  if (msg) { note.textContent = msg; note.classList.add('bad'); }
  release();
}
function release() { if (holding) { const f = holding; holding = null; f.video.play().catch(() => {}); } }

function tick(f) {
  const t = f.video.currentTime;
  const k = f.scenes.findIndex((s) => t >= s.start && t < s.end);
  if (k !== f.cur) {
    if (speakBox.checked && talking && f.cur >= 0 && k > f.cur && !f.video.paused) {
      // 앞 장면 대본을 아직 읽는 중이면 장면 끝에서 기다린다
      holding = f; f.video.pause(); f.video.currentTime = Math.max(0, f.scenes[f.cur].end - 0.05);
      return;
    }
    f.cur = k;
    f.cues.forEach((c, i) => c.classList.toggle('on', i === k));
    if (speakBox.checked && synth && k >= 0 && !f.video.paused) say(f.scenes[k].say, release);
  }
}
for (const f of films) {
  const loop = () => { tick(f); if (!f.video.paused && !f.video.ended) requestAnimationFrame(loop); };
  f.video.addEventListener('play', () => { for (const o of films) if (o !== f) o.video.pause(); requestAnimationFrame(loop); });
  f.video.addEventListener('pause', () => { if (holding === f) return; if (synth) synth.cancel(); talking = null; });
  f.video.addEventListener('seeking', () => { if (holding === f) return; if (synth) synth.cancel(); talking = null; f.cur = -1; });
  f.video.addEventListener('seeked', () => tick(f));
  f.video.addEventListener('ended', () => {
    f.cur = -1; f.cues.forEach((c) => c.classList.remove('on'));
    const next = films[films.indexOf(f) + 1];
    if (chain && next) { next.el.scrollIntoView({ block: 'start' }); next.video.currentTime = 0; next.video.play().catch(() => {}); } else chain = false;
  });
  f.cues.forEach((c, i) => c.addEventListener('click', () => { holding = null; f.video.currentTime = f.scenes[i].start + 0.02; f.video.play().catch(() => {}); }));
}
document.getElementById('chain').addEventListener('click', () => {
  chain = true; const f = films[0];
  f.el.scrollIntoView({ block: 'start' }); f.video.currentTime = 0; f.video.play().catch(() => {});
});
speakBox.addEventListener('change', () => {
  if (!speakBox.checked) { speakOff(''); return; }
  if (!synth) { speakOff('이 브라우저에는 음성 읽기 기능이 없습니다.'); return; }
  const pick = () => { voice = synth.getVoices().find((v) => /^ko/i.test(v.lang)) || null; };
  pick(); synth.addEventListener('voiceschanged', pick);
  note.classList.remove('bad');
  note.textContent = '읽기를 켰습니다. 영상을 재생하면 장면마다 대본을 읽습니다.';
  for (const f of films) f.cur = -1;
});
</script>
</body>
</html>
`;
writeFileSync('page/index.html', html);
console.log('page/index.html', html.length, films.map((f) => `${f.title} ${f.dur}초 ${f.kb}KB`).join(' / '));
