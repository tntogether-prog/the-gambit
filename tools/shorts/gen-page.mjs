// 검수 페이지 만들기: out/<게임>.json(장면 시간표)과 영상 파일 크기를 읽어 page/index.html을 쓴다.
//   node gen-page.mjs
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, statSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

// 앞 둘이 방송식 시안(build-mg.mjs로 만든 것), 뒤 셋이 실제 화면판 시안(build.mjs)
// 방송식 영상에 목소리가 들어갔는지는 out/<id>.json의 scenes[].voiced로 알아내 문구를 바꾼다.
const IDS = ['gyeol-hap-mg', 'black-white-mg', 'gyeol-hap', 'black-white', 'twelve-janggi'];
// 음성 주소는 저장소(공개)에 두지 않는다. 프로젝트 파일 설명-영상-시안/내레이션-작업번호-방송식.json을 narration-mg.json으로 복사해 둔다. 없으면 듣기 링크 없이 만든다.
const NARR = existsSync('narration-mg.json') ? JSON.parse(readFileSync('narration-mg.json', 'utf8')) : { lines: [], old: [] };
const BUILD = '12.11-3';
mkdirSync('page', { recursive: true });
const films = IDS.map((id) => {
  const j = JSON.parse(readFileSync(`out/${id}.json`, 'utf8'));
  copyFileSync(`out/${id}.mp4`, `page/${id}.mp4`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', '3.2', '-i', `out/${id}.mp4`, '-frames:v', '1', '-q:v', '5', `page/${id}.jpg`]);
  const dur = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', `out/${id}.mp4`]).toString().trim());
  return { ...j, dur: Number(dur.toFixed(1)), kb: Math.round(statSync(`out/${id}.mp4`).size / 1024), voiced: j.scenes.every((sc) => sc.voiced) };
});
const MG = films.filter((f) => f.style === 'broadcast'), OLD = films.filter((f) => f.style !== 'broadcast');
const VOICED = MG.every((f) => f.voiced);   // 방송식 두 편에 목소리가 다 들어갔는가
// 목소리를 넣은 판에서 잰 값: 줄마다 말 빠르기(음절/초), 머무는 시간을 바꾸면 길이가 얼마가 되는지
const vRates = MG.flatMap((f) => f.scenes.filter((sc) => sc.voice).map((sc) => sc.syll / sc.voice));
const V = VOICED && vRates.length ? {
  lo: Math.min(...vRates).toFixed(1), hi: Math.max(...vRates).toFixed(1),
  ratio: (MG[0].dur / 37.1).toFixed(2),
  withPad: (f, pad) => (f.dur + f.scenes.length * (pad - 1.1)).toFixed(0),
  withTempo: (f, pad, tempo) => (f.dur + f.scenes.length * (pad - 1.1) - f.scenes.reduce((n, sc) => n + sc.voice, 0) * (1 - 1 / tempo)).toFixed(0),
} : null;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
const tc = (t) => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const kind = (step) => (step === '주의' || step === '점수와 벌칙' ? 'warn' : step === '승리' ? 'win' : step === '소개' || step === '정의' ? 'intro' : 'rule');
const mg = (f) => f.style === 'broadcast';

const filmHtml = (f, n) => `
<section class="film" id="${f.id}" data-film="${n}">
  <div class="film-head">
    <h2><span class="num">${mg(f) ? '새' : n}</span>${esc(f.title)}${mg(f) ? ' <small class="kindtag">방송식</small>' : ' <small class="kindtag old">실제 화면판</small>'}</h2>
    <p class="meta"><b>${f.dur}초</b><span>${f.kb}KB</span><span>1280×720</span><span>${f.voiced ? '목소리 포함' : '소리 없음'}</span></p>
  </div>
  <div class="film-body">
    <div class="screen"><video controls playsinline preload="metadata" poster="${f.id}.jpg" src="${f.id}.mp4"></video></div>
    <ol class="cues" aria-label="${esc(f.title)} 장면별 대본">
      ${f.scenes.map((s, k) => `<li><button type="button" class="cue" data-k="${k}"><span class="tc">${tc(s.start)}</span><span class="chip ${kind(s.step)}">${esc(s.step)}</span><span class="line">${esc(mg(f) ? `${s.cap}.` : s.say)}</span>${s.shows ? `<span class="shows">${esc(s.shows)}</span>` : ''}</button></li>`).join('\n      ')}
    </ol>
  </div>${f.id === 'gyeol-hap-mg' ? MGNOTE : ''}
</section>`;

const MGNOTE = `
  <div class="cmp">
    <div class="box"><h3>12월 12일 의견으로 고친 것</h3>
      <ul>
        <li><b>제목 프레임.</b> 처음 약 ${MG[0].scenes[1].start.toFixed(0)}초 동안 뒤 그림을 흐리고 어둡게 한 채 게임 이름과 "어떻게 하는 게임이다" 한 줄, 인원 딱지를 크게 띄웁니다. 첫 문장은 이 화면 위에서 읽고, 끝나면 이름이 위로 올라가 작은 제목이 됩니다.</li>
        <li><b>빠르기.</b> ${V ? `같은 아홉 문장이 처음 37.1초에서, 소리 없이 늦춘 판 50.8초(약 1.37배)를 거쳐, 목소리를 넣은 지금은 ${MG[0].dur}초입니다(약 ${V.ratio}배). 어림은 초당 5.6음절이었는데 실제 목소리는 줄에 따라 초당 ${V.lo}~${V.hi}음절로 더 천천히 읽어서, 장면이 말 길이만큼 늘었습니다. 문장이 끝난 뒤에는 1.1초를 머뭅니다. 말씀하신 30%보다 많이 늘었으니 아래 1-다에서 들어 보고 정해 주세요.` : `같은 아홉 문장이 37.1초에서 ${MG[0].dur}초가 됐습니다(약 ${(MG[0].dur / 37.1).toFixed(2)}배). 말은 초당 6.8음절에서 5.6음절로 늦췄고, 문장이 끝난 뒤 머무는 시간은 0.4초에서 1.1초로 늘렸습니다. "모양, 도형 색, 배경 색이 있습니다" 뒤에도 그만큼 머뭅니다.`}</li>
        <li><b>흑과 백.</b> 같은 틀로 한 편을 더 만들었습니다. 타일 아홉 장, 짝수는 검정 홀수는 흰색, 숫자를 가리고 내는 것, 색만 보고 따라 내는 것을 그림으로 보여 줍니다.</li>
        <li><b>목소리.</b> ${VOICED ? '두 편 열여덟 줄을 영상에 넣었습니다(힉스필드 음성, 2.7크레딧). 장면 길이는 줄마다 실제 말 길이에 맞췄습니다. 발음과 빠르기는 들어 보셔야 합니다. 만든 쪽은 소리를 듣지 못합니다.' : '두 편 열여덟 줄을 만들어 두었습니다(2.7크레딧). 아직 영상에 넣지 못했습니다. 이 페이지를 만든 작업 환경에서는 음성 파일이 내려받아지지 않아, 환경을 바꿔 새로 연 스레드 "설명 영상에 목소리 넣기"가 넣습니다. 아래 "내레이션"에서 줄마다 들어 보실 수 있습니다.'}</li>
      </ul>
    </div>
    <div class="box"><h3>방송식의 틀 (그대로인 것)</h3>
      <ul>
        <li><b>말하는 순서.</b> "하나, 둘, 셋, 단,"이 없고 일어나는 순서대로 말합니다. 정의, 준비, 진행, 점수와 벌칙, 승리 순서이고 벌칙은 그 행동 바로 뒤에 붙습니다.</li>
        <li><b>화면.</b> 실제 앱 캡처 대신 설명용 그림입니다. 그림과 타일은 앱과 같은 색과 모양이고, 플레이어는 얼굴 없는 체스 폰 모양입니다. 스톱워치, 말 깃발, 점수 딱지, 금색 "승리" 딱지로 상태를 보여 줍니다.</li>
        <li><b>틀.</b> 제목은 위 가운데, 자막은 아래 가운데에 끝까지 고정이고, 자막 한 구절에 그림 변화 하나를 맞췄습니다.</li>
        <li>방송의 그림, 색, 사람 도형은 베끼지 않았습니다. 방식만 가져와 더 갬빗 화면의 색으로 새로 그렸습니다.</li>
        <li>빠르기는 한 문장 약 ${(MG[0].dur / MG[0].scenes.length).toFixed(1)}초입니다. 방송은 한 문장 6~7초입니다.</li>
      </ul>
    </div>
  </div>`;

const mgClips = MG.map((f) => `<b>${esc(f.title)}</b> ` + (NARR.lines.filter((l) => l.id === f.id).map((l) => `<a href="${l.url}">${l.n}번 줄</a>`).join(' · ') || '(주소 파일이 없어 링크를 넣지 못했습니다)')).join('<br>');
const clips = (NARR.old || []).map((c) => `<a href="${c.url}">${c.line}번 줄</a>`).join(' · ') || '(주소 파일이 없어 링크를 넣지 못했습니다)';

const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>게임 설명 쇼츠 시안</title>
<meta name="claude:search" content="보드게임 규칙을 짧게 설명하는 영상 시안 다섯 편(방송식 결! 합!과 흑과 백, 실제 화면판 결! 합!, 흑과 백, 십이장기)을 한곳에서 보는 검수 페이지. 영상 옆 장면별 대본 줄을 누르면 그 장면으로 간다. 어두운 편집실 큐시트 모양이고, 만든 방법과 정할 것이 아래에 있다. 설명 영상, 쇼츠, 규칙 안내, 큐시트.">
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
.shows{grid-column:1/-1;font-size:13px;line-height:1.5;color:var(--dim)}
.kindtag{font-size:13px;font-weight:700;color:#1c1300;background:var(--amber);border-radius:999px;padding:2px 10px;position:relative;top:-3px;white-space:nowrap}
.kindtag.old{background:none;color:var(--dim);border:1px solid var(--line)}
.cmp{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:18px}
.cmp li{color:#d5dbe6;padding-left:16px;position:relative}
.cmp ul{display:flex;flex-direction:column;gap:8px}
.cmp li::before{content:"";position:absolute;left:2px;top:.72em;width:6px;height:6px;border-radius:50%;background:var(--line)}
.cmp b{color:var(--ink)}
.divider{display:flex;flex-direction:column;gap:6px;padding-top:26px;border-top:1px solid var(--line)}
.divider p{color:var(--dim);max-width:72ch}
.done{font-size:12px;font-weight:700;color:var(--mint);border:1px solid #1f6149;border-radius:999px;padding:1px 8px;margin-left:6px;white-space:nowrap}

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
@media (max-width:860px){.film-body{grid-template-columns:minmax(0,1fr)}.two,.cmp{grid-template-columns:minmax(0,1fr)}}
@media (prefers-reduced-motion:reduce){html{scroll-behavior:auto}}
</style>
</head>
<body>
<main>
<header class="top">
  <p class="eyebrow">THE GAMBIT · 2026-12-12 고침 · 제목 프레임, 느린 빠르기, 흑과 백 방송식${VOICED ? ', 목소리' : ''}</p>
  <h1>게임 설명 쇼츠 시안</h1>
  <p class="lede">위 두 편이 <b>방송식 시안</b>입니다. 12월 12일에 주신 의견대로 처음에 <b>제목 프레임</b>을 넣고 빠르기를 <b>느리게</b> 고쳤으며, 흑과 백을 같은 틀로 새로 만들었습니다. ${VOICED ? `두 편 모두 <b>목소리가 들어 있습니다</b>. 목소리가 어림보다 천천히 읽어 길이가 ${MG.map((f) => `${esc(f.title)} ${f.dur}초`).join(', ')}로 늘었습니다(소리 없는 판은 50.8초, 46.8초). 소리를 켜고 봐 주세요.` : '두 편 모두 아직 <b>소리 없는 판</b>이고 자막이 대본 그대로입니다. 목소리는 만들어 두었고 영상에 넣는 중입니다.'} 그 아래 세 편은 앞서 만든 <b>실제 화면판</b>(소리 없음)입니다. 오른쪽 대본 줄을 누르면 그 장면으로 갑니다.</p>
  <nav class="bar" aria-label="영상 바로 가기">
    ${films.map((f) => `<a class="jump" href="#${f.id}">${esc(f.title)}${mg(f) ? ' 방송식' : ''} <small>${f.dur}초</small></a>`).join('\n    ')}
    <button type="button" class="act" id="chain">다섯 편 이어 보기</button>
    <label class="speak" for="speak"><input type="checkbox" id="speak"> 이 기기 음성으로 대본 읽기 (임시)</label>
  </nav>
  <p class="note" id="speak-note">읽기를 켜면 이 기기의 음성이 장면마다 대본을 읽고, 다 읽을 때까지 영상이 그 장면 끝에서 기다립니다. 영상에 넣을 목소리가 아니라 맞물림을 보기 위한 임시 기능입니다.</p>
</header>

${MG.map((f) => filmHtml(f, 0)).join('\n')}

<div class="divider" id="old">
  <h2>앞서 만든 실제 화면판 세 편</h2>
  <p>12월 11일에 만든 것입니다. 실제 앱 화면(${BUILD}) 캡처 위에 강조를 얹고 "하나, 둘, 셋, 단,"으로 말합니다. 방송식으로 가기로 하셨으므로 견줘 보시라고 남겨 둔 것입니다. 십이장기 방송식은 위 두 편을 보신 뒤에 만듭니다.</p>
</div>

${OLD.map((f, k) => filmHtml(f, k + 1)).join('\n')}

<section class="read" id="format">
  <h2>대본의 틀</h2>
  <h3>방송식 (새 시안)</h3>
  <p class="flow"><span>정의 한 문장</span><i>→</i><span>준비</span><i>→</i><span>진행을 일어나는 순서대로</span><i>→</i><span>벌칙은 그 행동 바로 뒤</span><i>→</i><span>끝나는 조건과 승리</span></p>
  <p>12월 12일에 보내 주신 방송 설명 장면(66초 영상, 그림 두 개, 받아 적으신 대본)에서 본 순서입니다. 진행자는 "X는 ~해야 하는 게임입니다"로 정의하고, "게임이 시작되면", "만약 ~일 경우"처럼 조건을 문장 앞에 두며, 한 문장에 사실 하나와 숫자 하나만 말합니다. 번호는 붙이지 않고, 안 되는 것도 따로 모으지 않습니다.</p>
  <ul>
    <li>저는 영상을 틀어 보거나 소리를 듣지 못해, 영상에서 뽑은 정지 그림 약 130장과 받아 적으신 대본으로 정리했습니다.</li>
    <li>결! 합!과 흑과 백 문장의 내용은 방송이 아니라 앱의 설명 글(12.12-2의 읽는 문구와 자세한 규칙)에서 가져왔습니다.</li>
    <li>흑과 백은 12.12-2의 읽는 문구에 없는 "차례마다 30초"를 영상에서도 말하지 않습니다.</li>
  </ul>
  <h3>실제 화면판 (앞서 만든 세 편)</h3>
  <p class="flow"><span>한 줄 소개</span><i>→</i><span>규칙 하나</span><span>둘</span><span>셋</span><i>→</i><span>주의 (안 되는 것)</span><i>→</i><span>승리 조건</span></p>
  <p>무슨 게임인지 한 문장으로 먼저 말하고, 규칙을 셋으로 줄이고, 예외는 "단,"으로 따로 뗐습니다. 틀을 잡을 때는 나무위키 <a href="https://namu.wiki/w/결!%20합!">결! 합!</a>, <a href="https://namu.wiki/w/더%20지니어스:룰%20브레이커/3화">룰 브레이커 3화</a>, <a href="https://namu.wiki/w/더%20지니어스:게임의%20법칙/8화">게임의 법칙 8화</a>의 규칙 정리 글을 봤습니다(요약 도구를 거쳐 읽어 문장 그대로는 아닙니다).</p>
</section>

<section class="read" id="how">
  <h2>만든 방법</h2>
  <p><b>방송식 두 편</b>은 화면을 찍지 않고 그림을 코드로 그렸습니다. 결! 합!의 그림 아홉 장과 흑과 백의 타일은 앱이 그리는 것과 같은 모양과 색이고, 어느 세 장이 합인지, 어느 숫자가 검정인지는 앱의 규칙 파일로 계산해 맞췄습니다. 그림을 만드는 데 크레딧은 쓰지 않았습니다.</p>
  <p><b>실제 화면판 세 편</b>은 앱을 시험 서버로 띄우고 공용 화면 한 대와 폰 두 대에서 진짜 버튼을 눌러 게임을 진행하면서 화면을 찍었습니다. 강조 테두리, 누르는 표시, 자막, 옆의 설명 칸은 그 위에 얹은 것입니다. 영상을 만드는 데 힉스필드 크레딧은 쓰지 않았습니다.</p>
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
  <p><b>방송식 두 편.</b> 12월 12일에 같은 목소리로 열여덟 줄을 새로 만들었습니다(줄당 0.15크레딧, 합 2.7크레딧). 대본이 바뀌어 앞서 만든 줄은 쓰지 못했습니다. ${VOICED ? '모두 영상에 넣었습니다.' : '영상에 넣는 일은 스레드 "설명 영상에 목소리 넣기"가 하고 있습니다.'} 줄마다 따로 들어 보실 수 있습니다(이 페이지를 만든 저는 듣지 못했습니다).</p>
  <p>${mgClips}</p>
  <p>이 음성 모델에는 말 빠르기를 조절하는 설정이 없습니다. 그래서 말 자체를 늦추지는 못했고, 문장과 문장 사이에 머무는 시간으로 빠르기를 맞췄습니다.${V ? ` 받은 음성을 재 보니 말 빠르기는 줄에 따라 초당 ${V.lo}~${V.hi}음절입니다.` : ''}</p>
  <p>앞서 만든 실제 화면판 여섯 줄: ${clips}</p>
</section>

<section class="read two" id="checks">
  <div class="box ok">
    <h3>확인한 것</h3>
    <ul>
      <li>방송식 결! 합!: 그림판의 합이 1·4·7, 1·5·9, 3·6·8 셋뿐이라는 것, 3·6·8은 합이고 3·6·7은 도형 색 두 장만 같아 합이 아니라는 것을 앱의 규칙 파일로 계산해 맞췄습니다. 어긋나면 영상이 만들어지지 않게 해 두었습니다.</li>
      <li>방송식 결! 합!: 아홉 문장의 숫자(10초, +1, −1, +3, 열 판)는 12.12-2의 설명 글과 같습니다.</li>
      <li>방송식 흑과 백: 짝수가 검정이고 홀수가 흰색이라는 것, 예로 든 6(검정)과 7(흰색)의 색과 승패를 앱의 규칙 파일로 맞췄습니다. 숫자(타일 아홉 장, 0부터 8, 1점, 아홉 번)는 12.12-2의 설명 글과 같습니다.</li>
      <li>방송식: 제목 프레임 구간과 두 편의 장면 그림을 직접 열어 보았습니다(결! 합! 고치기 전 서른 장과 고친 뒤 제목 구간, 흑과 백 스물네 장).</li>
${VOICED ? `      <li>방송식 목소리: 완성된 두 영상의 소리에서 조용한 구간을 재어, 열여덟 줄이 모두 제 장면이 시작하고 0.18초 뒤에 나오고 줄 사이가 1.2초 넘게 비는 것을 확인했습니다. 소리 크기는 두 편 모두 약 −17 LUFS이고 가장 큰 순간이 −2.2 dBFS입니다.</li>
      <li>방송식 목소리: 쉼표가 있는 네 줄 다섯 곳에서 목소리가 실제로 쉬는 구간과 글자 위치로 어림한 때를 견주었습니다. 어림한 때가 모두 쉬는 구간 안이거나 0.1초 안쪽으로 붙어 있었습니다. 쉼표가 없는 곳의 낱말 시점은 재지 못했습니다.</li>
` : ''}      <li>실제 화면판 세 편의 진행은 실제 앱에서 나온 것이고, 진행 중 화면 오류는 0건이었습니다.</li>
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
      <li>보내 주신 방송 영상은 정지 그림으로만 봤습니다. 움직임의 빠르기와 소리는 알지 못합니다.</li>
      <li>${VOICED ? '방송식 영상에서 낱말과 그림이 맞는 때는 문장 안의 글자 위치로 어림한 것입니다. 실제 말과 어긋나는 곳이 있는지는 들어 보셔야 압니다.' : '방송식 영상에서 말과 그림이 맞는 때는 글자 수로 어림한 것입니다. 목소리를 넣으면 실제 말 길이에 다시 맞춥니다.'}</li>
      <li>${V ? `고친 빠르기가 처음 보는 사람이 따라 듣기에 맞는지. 목소리를 넣어 처음의 약 ${V.ratio}배가 됐고, 사람이 듣고 정한 값이 아닙니다. 늘어진다고 느끼실 수도 있습니다.` : '고친 빠르기가 처음 보는 사람이 따라 읽기에 맞는지. 숫자로 1.37배 늘렸을 뿐 사람이 보고 정한 값이 아닙니다.'}</li>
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
    <h3>1. 틀 <span class="done">정해짐: 대본과 화면 모두 방송식 (12-12)</span></h3>
    <p>카드에서 고르신 대로 방송식으로 갑니다.</p>
  </div>
  <div class="q">
    <h3>1-가. 나머지도 방송식으로 <span class="done">정해짐: 이대로 나머지 두 편도 (12-12)</span></h3>
    <p>흑과 백은 위에 올렸습니다. 십이장기는 아래 1-다를 정하신 뒤 같은 빠르기로 만듭니다.</p>
  </div>
  <div class="q">
    <h3>1-다. 제목 프레임과 빠르기, 이 정도면 됩니까</h3>
    ${V ? `<p>"30% 정도 더 시간을 써 보자"고 하신 것에 맞춰 소리 없는 판을 37.1초에서 50.8초로 늘렸는데, 목소리를 넣으니 결! 합!이 ${MG[0].dur}초가 됐습니다(처음의 약 ${V.ratio}배). 목소리가 어림(초당 5.6음절)보다 천천히(초당 ${V.lo}~${V.hi}음절) 읽기 때문입니다. 흑과 백은 ${MG[1].dur}초입니다. 처음 약 ${MG[0].scenes[1].start.toFixed(0)}초는 제목 프레임입니다. 소리를 켜고 들어 보신 뒤 정해 주세요. 볼 곳은 "모양, 도형 색, 배경 색이 있습니다" 뒤에 따라갈 틈이 있는지와, 전체가 늘어지지 않는지입니다.</p>
    <ol><li class="pick">이 빠르기로 간다<span class="rec">추천: 먼저 이대로 들어 보시기</span>. 십이장기도 같은 값으로 만듭니다.</li><li>조금 빠르게. 문장 뒤 머무는 시간을 1.1초에서 0.6초로 줄입니다(결! 합! 약 ${V.withPad(MG[0], 0.6)}초, 흑과 백 약 ${V.withPad(MG[1], 0.6)}초). 크레딧은 들지 않습니다.</li><li>목소리도 빠르게. 머무는 시간을 0.6초로 줄이고 목소리를 1.15배 빠르게 돌립니다(결! 합! 약 ${V.withTempo(MG[0], 0.6, 1.15)}초, 흑과 백 약 ${V.withTempo(MG[1], 0.6, 1.15)}초). 음높이는 그대로 두지만 소리가 자연스러운지는 들어 보셔야 합니다. 크레딧은 들지 않습니다.</li><li>더 느리게. 머무는 시간을 1.6초로 늘립니다(결! 합! 약 ${V.withPad(MG[0], 1.6)}초).</li></ol>` : `<p>"30% 정도 더 시간을 써 보자"고 하신 대로 결! 합!이 37.1초에서 ${MG[0].dur}초가 됐습니다. 처음 약 ${MG[0].scenes[1].start.toFixed(0)}초는 제목 프레임입니다. 볼 곳은 "모양, 도형 색, 배경 색이 있습니다" 뒤에 따라갈 틈이 있는지입니다.</p>
    <ol><li class="pick">이 빠르기로 간다<span class="rec">추천</span>. 십이장기도 같은 값으로 만듭니다.</li><li>더 느리게. 문장 뒤 머무는 시간을 1.1초에서 1.6초로 늘립니다(한 편 약 55초).</li><li>조금 빠르게. 머무는 시간을 0.8초로 줄입니다(한 편 약 48초).</li></ol>`}
  </div>
  <div class="q">
    <h3>1-나. 실제 앱 화면을 한 장면 넣을까요</h3>
    <p>방송식에는 실제 앱 화면이 없습니다. 그래서 앱 화면이 바뀌어도 영상을 다시 만들 일은 줄고, 규칙이나 그림 모양이 바뀔 때만 다시 만들면 됩니다. 대신 "내 폰에서 어디를 누르는지"는 영상에 나오지 않습니다.</p>
    <ol><li class="pick">넣지 않는다<span class="rec">추천</span>. 이미 ${V ? `${Math.min(...MG.map((f) => f.dur)).toFixed(0)}~${Math.max(...MG.map((f) => f.dur)).toFixed(0)}초` : '50초 안팎'}이고, 방송도 설명 그림만으로 끝냅니다.</li><li>끝에 "폰에서는 이렇게 누릅니다" 한 장면을 넣는다. 4초쯤 길어지고, 그 화면이 크게 바뀌면 영상을 다시 만들어야 합니다.</li></ol>
  </div>
  <div class="q">
    <h3>2. 목소리를 어떻게 넣을까요 <span class="rec">정해짐: 영상에 넣기</span></h3>
    <p>지금 앱은 규칙 글을 기기 음성으로 읽습니다. 영상에 목소리를 넣으면 기기마다 목소리가 달라지지 않고 장면과 정확히 맞습니다.</p>
    <ol>
      <li class="pick">영상에 목소리를 넣는다<span class="rec">추천</span>. 방송식은 한 편에 1.35크레딧(아홉 줄)이 들었습니다.</li>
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
    <p>처음 목표는 30초 안팎에 1MB 안팎이었습니다. 느리게 고친 방송식은 ${MG.map((f) => `${esc(f.title)} ${f.dur}초 ${f.kb}KB`).join(', ')}입니다${VOICED ? `(목소리 포함${MG.some((f) => f.kb > 1024) ? `. ${MG.filter((f) => f.kb > 1024).map((f) => esc(f.title)).join(', ')}은 1MB를 넘었습니다` : ''})` : '(소리 없음. 목소리를 넣으면 한 편에 150~200KB쯤 늘어 1MB에 가까워질 것으로 봅니다. 어림입니다)'}. 실제 화면판은 ${OLD.map((f) => f.dur + '초').join(', ')}입니다. 천천히 말하는 것과 30초는 함께 지킬 수 없어, 느리게 하신 의견을 따랐습니다.</p>
    <ol><li class="pick">길어져도 이대로<span class="rec">추천</span>. 따라 읽을 수 있는 것이 먼저입니다.</li>${V ? `<li>내용을 줄인다. 말하는 시간만 결! 합! ${MG[0].scenes.reduce((n, sc) => n + sc.voice, 0).toFixed(0)}초, 흑과 백 ${MG[1].scenes.reduce((n, sc) => n + sc.voice, 0).toFixed(0)}초라서 문장을 합치는 것으로는 거의 줄지 않습니다. 40초 안으로 가려면 문장을 빼야 하고(어느 것을 뺄지는 정해 주셔야 합니다), 뺀 줄만큼 설명이 빠집니다.</li>` : '<li>문장 수를 줄여 40초 안으로. 아홉 문장을 일곱으로 합쳐야 하고(예: 2번을 3번에, 7번을 8번에), 한 문장에 사실이 둘씩 들어갑니다.</li>'}</ol>
  </div>
</section>

<section class="read" id="rule">
  <h2>영상을 새로 만드는 규칙</h2>
  <p>말씀하신 대로 적어 둘 문구입니다. 확인해 주시면 저장소의 인수인계 문서와 프로젝트 지침에 넣겠습니다. 프로젝트 메모에는 이미 적혀 있습니다.</p>
  <blockquote>게임 설명 영상은 그 게임의 화면을 찍어 만든 것이다. 화면이 크게 바뀌면 영상도 새로 만든다. 자잘한 수정 때는 만들지 않는다. 큰 수정이 끝났을 때 YS에게 "완성입니까? 영상 만들어도 되겠습니까?"라고 묻고, YS가 "영상 만들어줘"라고 하면 그때 새로 만든다.</blockquote>
  <p>방송식 영상은 실제 화면을 찍어 쓰지 않습니다. 방송식으로 가면 이 문구의 "화면"은 "규칙이나 그림의 모양"으로 바꿔 읽어야 맞습니다. 문구를 어떻게 고칠지는 1-나를 정하신 뒤 다시 보여 드리겠습니다.</p>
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
