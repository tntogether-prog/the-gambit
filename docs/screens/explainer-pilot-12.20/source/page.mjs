// 검수 페이지 만들기: node page.mjs <scenes.mjs가 만든 출력 폴더> <페이지 폴더> [고치기 전 출력 폴더]
// 고치기 전 폴더를 주면, 읽는 말이나 화면 설명이 달라진 장면에 "고치기 전" 그림과 말을 나란히 붙인다.
// 페이지 폴더에 index.html, video/<id>.mp4, posters/<장면 이름>.jpg를 둔다. 장면 카드는 HTML에 그대로 적는다(스크립트 없이도 읽힌다).
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import path from 'node:path';
const [outArg, pageArg, prevArg] = process.argv.slice(2);
const OUT = path.resolve(outArg), PAGE = path.resolve(pageArg);
const d = JSON.parse(await readFile(path.join(OUT, 'scenes.json'), 'utf8'));
await mkdir(path.join(PAGE, 'video'), { recursive: true }); await mkdir(path.join(PAGE, 'posters'), { recursive: true });
await copyFile(path.join(OUT, `${d.id}.mp4`), path.join(PAGE, 'video', `${d.id}.mp4`));
for (const s of d.scenes) await copyFile(path.join(OUT, s.poster), path.join(PAGE, s.poster));
// 고치기 전 판: 장면 이름(key)으로 짝을 짓는다. 달라진 장면만 옛 그림을 posters/prev/에 둔다.
const PREV = prevArg ? path.resolve(prevArg) : null;
const pv = PREV ? Object.fromEntries(JSON.parse(await readFile(path.join(PREV, 'scenes.json'), 'utf8')).scenes.map((s) => [s.key, s])) : {};
const pvTotal = PREV ? JSON.parse(await readFile(path.join(PREV, 'scenes.json'), 'utf8')).total : null;
const changed = (s) => pv[s.key] && (pv[s.key].say !== s.say || pv[s.key].shows !== s.shows);
if (PREV) { await mkdir(path.join(PAGE, 'posters', 'prev'), { recursive: true }); for (const s of d.scenes) if (changed(s)) await copyFile(path.join(PREV, pv[s.key].poster), path.join(PAGE, 'posters', 'prev', `${s.key}.jpg`)); }
const nChanged = d.scenes.filter(changed).length;
// 플레이어 첫 화면은 제목 프레임(장면 1의 가운데쯤)
const { execFileSync } = await import('node:child_process');
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-ss', String((d.scenes[0].end * 0.6).toFixed(2)), '-i', path.join(OUT, `${d.id}.mp4`), '-frames:v', '1', '-q:v', '4', path.join(PAGE, 'posters', 'cover.jpg')]);

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const sec = (x) => `${x.toFixed(1)}초`;
const mmss = (x) => `${Math.floor(x / 60)}:${String(Math.floor(x % 60)).padStart(2, '0')}`;
const PAD = d.pad ?? 1.1, LEAD = d.lead ?? 0.18;   // 3판부터 scenes.json에 적힌 값을 쓴다
// 판 번호: 고치기 전 폴더가 없으면 시안, 있으면 VER(기본 3)판
const VER = Number(process.env.VER || 3);
// 목소리 빠르기에 따른 전체 길이 어림: 장면 = 앞 0.18 + max(목소리, 어림) + 뒤 머묾 + 더 머묾, 앞뒤 0.9초씩
const lenAt = (r) => Math.round(d.scenes.reduce((n, x) => n + LEAD + Math.max(x.syll / r, x.est) + PAD + x.hold, 0) + 1.8);
const lenLine = (s) => {
  const extra = s.dur - (LEAD + s.est + PAD);   // 대본에서 준 "더 머묾"과 프레임 맞춤
  const parts = [`말 약 ${sec(s.est)}`, `말 끝난 뒤 ${sec(PAD)}`];
  if (extra > 0.08) parts.push(`더 머묾 ${sec(extra)}`);
  return `${sec(s.dur)} <span class="dim">(${parts.join(' + ')})</span>`;
};

const strip = d.scenes.map((s) => `<button type="button" class="chip" data-n="${s.n}" aria-pressed="false"><b>${s.n}</b>${esc(s.name)}</button>`).join('\n      ');
const cards = d.scenes.map((s) => `
    <article class="card" id="scene-${s.key}">
      <button type="button" class="thumb" data-n="${s.n}" aria-label="장면 ${s.n} ${esc(s.name)} 재생"><img src="${s.poster}" alt="장면 ${s.n} 끝 화면" loading="lazy" width="1280" height="720"><span class="play">이 장면 재생</span></button>
      <div class="body">
        <header><span class="num">${s.n}</span><h3>${esc(s.name)}</h3>${changed(s) ? `<span class="tag">${VER}판에서 바뀜</span>` : ''}<span class="meta">${esc(s.step)} · ${mmss(s.start)}~${mmss(s.end)}</span></header>
        <dl>
          <dt>읽는 말</dt><dd>${esc(s.say)}</dd>
          <dt>자막</dt><dd>${esc(s.cap)}</dd>
          <dt>화면</dt><dd>${esc(s.shows)}</dd>
          <dt>길이</dt><dd class="nums">${lenLine(s)}</dd>
          <dt>목소리</dt><dd>${s.voiced ? `있음 (${sec(s.voice)})` : '아직 없음'} <code title="이 장면의 고정 이름. 순서가 바뀌어도 그대로입니다">${s.key}</code></dd>
        </dl>${changed(s) ? `
        <details class="before"><summary>고치기 전 보기</summary>
          <div class="beforein"><img src="posters/prev/${s.key}.jpg" alt="장면 ${s.n} 고치기 전 끝 화면" loading="lazy" width="1280" height="720">
          <p><b>읽는 말</b> ${esc(pv[s.key].say)}${pv[s.key].say === s.say ? ' <span class="dim">(말은 그대로, 화면만 바뀜)</span>' : ''}<br><b>길이</b> <span class="nums">${sec(pv[s.key].dur)}</span></p></div>
        </details>` : ''}
      </div>
    </article>`).join('\n');

const html = `<!DOCTYPE html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>평균의 3분의 2 설명 영상 시범</title>
<meta name="claude:search" content="두뇌 게임 ‘평균의 3분의 2’를 설명하는 ${Math.round(d.total)}초 영상 시안을 장면 ${d.scenes.length}개로 나눠 보여 주는 검수 페이지입니다. 전체를 재생하거나 장면 하나만 되풀이해 보고, 장면마다 읽는 말·자막·화면·길이를 확인합니다. 위에 영상 플레이어와 장면 단추, 아래에 장면 카드와 고치는 법 표가 있습니다. 영상 피드백실, 장면별 검수표라고도 부를 수 있습니다.">
<link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/pretendard@1.3.9/dist/web/static/pretendard.css">
<style>
/* 짜임: 한 단 문서. 위에서부터 요약 → 플레이어와 장면 단추 → 봐 주실 것 → 장면 카드(왼쪽 그림, 오른쪽 글) → 고치는 법 표 */
:root{
  --bg:#f4f5f8; --panel:#ffffff; --line:#d9dde6; --ink:#161a23; --dim:#5d6677;
  --accent:#b77400; --accent-fill:#ffc24d; --accent-ink:#1c1300; --stage:#0b0d12;
  --ok:#0f7a55; --warn:#b3261e;
  --font:"Pretendard",-apple-system,"Apple SD Gothic Neo","Malgun Gothic",sans-serif;
  --mono:ui-monospace,"SF Mono",Menlo,Consolas,monospace;
}
@media (prefers-color-scheme:dark){:root:not([data-theme="light"]){
  --bg:#0f1218; --panel:#171c26; --line:#2c3545; --ink:#eef1f6; --dim:#9aa5b8;
  --accent:#ffc24d; --accent-fill:#ffc24d; --accent-ink:#1c1300; --stage:#06070a;
  --ok:#45d9a0; --warn:#ff7a7d; color-scheme:dark;
}}
:root[data-theme="dark"]{
  --bg:#0f1218; --panel:#171c26; --line:#2c3545; --ink:#eef1f6; --dim:#9aa5b8;
  --accent:#ffc24d; --accent-fill:#ffc24d; --accent-ink:#1c1300; --stage:#06070a;
  --ok:#45d9a0; --warn:#ff7a7d; color-scheme:dark;
}
*{box-sizing:border-box}
html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--font);font-size:16px;line-height:1.6;word-break:keep-all;overflow-wrap:anywhere}
main{max-width:1040px;margin:0 auto;padding:28px 20px 64px;display:flex;flex-direction:column;gap:36px}
h1,h2,h3,p,dl,dd,ol,ul{margin:0}
h1{font-size:34px;font-weight:900;letter-spacing:-.02em;line-height:1.2;text-wrap:balance}
h2{font-size:21px;font-weight:800;letter-spacing:-.01em;text-wrap:balance}
.eyebrow{font-size:13px;font-weight:800;letter-spacing:.08em;color:var(--accent)}
.lede{max-width:44em;color:var(--dim)}
.lede b{color:var(--ink)}
.top{display:flex;flex-direction:column;gap:8px}
section{display:flex;flex-direction:column;gap:14px}
.dim{color:var(--dim)}
.nums{font-variant-numeric:tabular-nums}
code{font-family:var(--mono);font-size:12px;color:var(--dim);border:1px solid var(--line);border-radius:6px;padding:1px 6px;margin-left:6px}

/* 플레이어 */
.player{background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:14px;display:flex;flex-direction:column;gap:12px}
video{display:block;width:100%;aspect-ratio:16/9;background:var(--stage);border-radius:10px}
.now{display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;justify-content:space-between}
.now p{font-weight:700}
.now p span{color:var(--dim);font-weight:500;font-variant-numeric:tabular-nums}
.toggle{font:inherit;font-weight:700;font-size:14px;padding:7px 14px;border-radius:99px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer}
.toggle[aria-pressed="true"]{background:var(--accent-fill);border-color:var(--accent-fill);color:var(--accent-ink)}
.strip{display:flex;flex-wrap:wrap;gap:6px}
.chip{font:inherit;font-size:13px;font-weight:600;display:inline-flex;align-items:center;gap:6px;padding:5px 11px 5px 5px;border-radius:99px;border:1px solid var(--line);background:transparent;color:var(--ink);cursor:pointer}
.chip b{display:inline-flex;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:var(--line);font-size:12px;font-weight:800;font-variant-numeric:tabular-nums}
.chip[aria-pressed="true"]{border-color:var(--accent-fill);background:var(--accent-fill);color:var(--accent-ink)}
.chip[aria-pressed="true"] b{background:var(--accent-ink);color:var(--accent-fill)}
button:focus-visible{outline:3px solid var(--accent);outline-offset:2px}

/* 봐 주실 것 */
.ask{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px;counter-reset:ask}
.ask li{counter-increment:ask;background:var(--panel);border:1px solid var(--line);border-left:4px solid var(--accent-fill);border-radius:12px;padding:14px 16px;display:flex;flex-direction:column;gap:4px}
.ask li strong{font-weight:800}
.ask li strong::before{content:counter(ask) ". "}
.ask li span{color:var(--dim);font-size:15px}
.how{color:var(--dim);max-width:46em}
.how b{color:var(--ink)}

/* 장면 카드 */
.cards{display:flex;flex-direction:column;gap:12px}
.card{display:grid;grid-template-columns:minmax(0,300px) minmax(0,1fr);gap:16px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px;scroll-margin-top:12px}
.card.on{border-color:var(--accent-fill)}
.thumb{position:relative;padding:0;border:0;background:var(--stage);border-radius:9px;overflow:hidden;cursor:pointer;align-self:start}
.thumb img{display:block;width:100%;height:auto;max-width:100%}
.thumb .play{position:absolute;left:8px;bottom:8px;font:inherit;font-size:12px;font-weight:800;padding:3px 10px;border-radius:99px;background:#000b;color:#fff}
.body{display:flex;flex-direction:column;gap:10px;min-width:0}
.body header{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px}
.num{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:50%;background:var(--accent-fill);color:var(--accent-ink);font-weight:900;font-variant-numeric:tabular-nums}
h3{font-size:18px;font-weight:800}
.meta{color:var(--dim);font-size:13px;font-variant-numeric:tabular-nums}
.tag{font-size:12px;font-weight:800;padding:2px 9px;border-radius:99px;border:1px solid var(--accent);color:var(--accent)}
.before{border-top:1px dashed var(--line);padding-top:8px;font-size:14px}
.before summary{cursor:pointer;font-weight:700;color:var(--dim)}
.beforein{display:grid;grid-template-columns:minmax(0,180px) minmax(0,1fr);gap:12px;margin-top:8px;align-items:start}
.beforein img{display:block;width:100%;height:auto;border-radius:6px}
.beforein p{color:var(--dim)}.beforein b{color:var(--ink);font-weight:700;margin-right:4px}
.changes{padding-left:1.2em;display:flex;flex-direction:column;gap:6px;max-width:48em}
.changes b{font-weight:800}
.older{margin-top:14px;max-width:48em;color:var(--dim)}
.older summary{cursor:pointer;font-weight:700;color:var(--ink)}
.older .how,.older .changes{margin-top:10px}
dl{display:grid;grid-template-columns:4.6em minmax(0,1fr);gap:6px 12px;font-size:15px}
dt{color:var(--dim);font-weight:700;font-size:13px;padding-top:2px}
@media (max-width:640px){.card{grid-template-columns:1fr}h1{font-size:28px}}

/* 표 */
.tablewrap{overflow-x:auto;background:var(--panel);border:1px solid var(--line);border-radius:14px}
table{border-collapse:collapse;width:100%;min-width:620px;font-size:15px}
th,td{text-align:left;vertical-align:top;padding:11px 14px;border-bottom:1px solid var(--line)}
tr:last-child td{border-bottom:0}
th{font-size:13px;color:var(--dim);font-weight:700}
td:first-child{font-weight:700;white-space:nowrap}
.free{color:var(--ok);font-weight:800}.paid{color:var(--warn);font-weight:800}
.two{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}
.box{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px 16px;display:flex;flex-direction:column;gap:6px}
.box h3{font-size:15px}
.box ul{padding-left:1.1em;display:flex;flex-direction:column;gap:4px;font-size:15px}
@media (prefers-reduced-motion:reduce){*{scroll-behavior:auto!important}}
</style>
</head>
<body>
<main>
  <div class="top">
    <p class="eyebrow">설명 영상 시범 1편 · 12월 21일 ${PREV ? VER + '판' : '시안'}</p>
    <h1>평균의 3분의 2</h1>
    <p class="lede"><b>소리 없는 판</b>입니다. 장면 ${d.scenes.length}개, ${Math.round(d.total)}초. 숫자는 앱의 규칙 안내에 나오는 예시(여덟 명, 평균 60, 기준점 40, 나는 45)와 같습니다. 목소리는 아직 넣지 않았습니다.</p>
  </div>

  <section aria-label="영상">
    <div class="player">
      <video id="v" controls playsinline preload="metadata" poster="posters/cover.jpg" src="video/${d.id}.mp4"></video>
      <div class="now">
        <p id="now">장면 1 · ${esc(d.scenes[0].name)} <span>${mmss(d.scenes[0].start)}~${mmss(d.scenes[0].end)}</span></p>
        <button type="button" class="toggle" id="loop" aria-pressed="false">이 장면만 되풀이</button>
      </div>
      <div class="strip" id="strip">
      ${strip}
      </div>
    </div>
  </section>

  <section>
    <h2>봐 주실 것</h2>
    <ol class="ask">
      <li><strong>장면 3이 이제 바로 읽히나요</strong><span>“안 내면 평균 계산에서 빠지고, 그 판 벌점으로 101점을 받는다”로 순서를 바꾸고, 폰 화면에 “낸 숫자 없음”을 적었습니다. 101을 낸 것으로 친다는 뜻으로 읽히지 않으면 됩니다.</span></li>
      <li><strong>이 빠르기가 맞나요</strong><span>${Math.round(pvTotal)}초에서 ${Math.round(d.total)}초로 ${Math.round((1 - d.total / pvTotal) * 100)}% 줄였습니다. 읽는 빠르기와 문장 사이 쉬는 시간을 함께 줄였고, 계산 장면 5~8의 여유는 그대로입니다.</span></li>
      <li><strong>목소리를 넣어 볼까요</strong><span>넣어 봐야 실제 길이를 알 수 있습니다. 아래 “목소리를 넣으면 길이가 맞을까요”에 따져 두었습니다. 유료라서 말씀해 주시면 만듭니다.</span></li>
    </ol>
    <p class="how">의견은 <b>“장면 5: 숫자를 더 크게”</b>처럼 장면 번호를 붙여 스레드에 적어 주시거나, 이 페이지에 댓글로 남겨 주세요. 장면 번호를 누르면 그 장면부터 재생됩니다.</p>
  </section>

${PREV ? `  <section>
    <h2>${VER}판에서 달라진 것</h2>
    <p class="how">주신 의견 두 가지를 반영했습니다. 장면 3의 카드에서 <b>고치기 전 보기</b>를 누르면 전의 그림과 말이 나옵니다.</p>
    <ul class="changes">
      <li><b>장면 3.</b> “벌점 101점을 받고, 평균 계산에서는 빠집니다”가 101을 낸 것으로 친다는 말처럼 읽혔습니다. “평균 계산에서 빠지고, 그 판 벌점으로 101점을 받습니다”로 순서를 바꿨고, 폰 화면에 “시간 끝 · 낸 숫자 없음”, 옆에 “낸 숫자가 없어 평균 계산에서 빠집니다”를 적었습니다.</li>
      <li><b>전체 빠르기.</b> ${Math.round(pvTotal)}초에서 ${Math.round(d.total)}초로 ${Math.round((1 - d.total / pvTotal) * 100)}% 줄였습니다. 읽는 빠르기 어림을 1초에 5.6자에서 ${d.rate}자로, 문장이 끝난 뒤 쉬는 시간을 1.1초에서 ${PAD}초로 바꿨습니다.</li>
      <li><b>장면 11(상의 2분)</b>은 그대로 두었습니다. 상의 시간을 3~5분으로 늘리는 것이 정해져 앱에 들어가면 이 장면만 바꿉니다.</li>
    </ul>
    <details class="older"><summary>2판에서 달라진 것 (12월 20일)</summary>
    <p class="how">ChatGPT가 대본을 규칙 코드와 맞춰 보고 준 의견을 반영했습니다. 장면 열한 개 가운데 여덟 개가 바뀌었습니다.</p>
    <ul class="changes">
      <li><b>장면 8.</b> “35를 냈어도 5점”은 틀린 말이 될 수 있어 “같은 판에 35를 낸 사람도 5점”으로 바꿨습니다. 내가 숫자를 바꾸면 평균과 기준점도 같이 움직여서, 나만 45에서 35로 바꾸면 벌점은 5점이 아니라 4.17점쯤입니다.</li>
      <li><b>장면 3.</b> 방금 45를 낸 내가 101점을 받은 것처럼 보이지 않게, 내 폰은 옆으로 물리고 “만약 안 냈다면”이라는 다른 사람의 폰으로 보여 줍니다. 안 낸 사람은 평균 계산에서 빠진다는 말을 더했습니다.</li>
      <li><b>장면 2, 4.</b> “한 번 내면 바꿀 수 없다”, “모두 내면 바로 공개된다”, 이름이 안 붙는 것은 “게임 중에는”이라는 말을 더했습니다.</li>
      <li><b>장면 1, 7, 9, 10.</b> 제목 화면의 딱지를 흐름 세 단계로, 7은 “기준점보다 5만큼 높아서”로, 9는 “5점을 더해”로, 10은 “순위가 공개되고”와 “예시: 세 사람의 최종 합계”로 다듬었습니다.</li>
    </ul>
    <p class="how">따르지 않은 것도 있습니다. ChatGPT는 “~해요” 말투와 “다들 어떤 숫자를 낼까요?”로 여는 첫 장면을 권했지만, 12월 12일에 고르신 방송식(첫 문장에서 어떤 게임인지 말하고 “~합니다”로 읽기)을 그대로 두었습니다.</p>
    </details>
  </section>

  <section>
    <h2>목소리를 넣으면 길이가 맞을까요</h2>
    <p class="how">그림과 말은 어긋나지 않습니다. 장면마다 목소리 길이를 재서 그림을 거기에 맞추기 때문입니다. 다만 <b>전체 길이는 목소리가 얼마나 빨리 읽느냐</b>에 따라 달라집니다.</p>
    <ul class="changes">
      <li>지금 ${Math.round(d.total)}초는 1초에 ${d.rate}자를 읽는다고 어림한 길이입니다. 목소리가 이보다 빠르면 길이는 그대로이고, 느리면 그만큼 늘어납니다.</li>
      <li>12월 12일 두 편에 넣은 목소리는 1초에 3.3~5.3자로 읽어서 영상이 15~23% 길어졌습니다(흑과 백 47초에서 54초, 결! 합! 51초에서 62초). 같은 목소리를 그대로 넣으면 이 영상은 ${lenAt(5.3)}초에서 ${lenAt(4.3)}초쯤, 가장 느린 경우 ${lenAt(3.3)}초까지 갈 수 있습니다.</li>
      <li>그 목소리에는 빠르기 설정이 없습니다. ${Math.round(d.total)}초에 맞추려면 받은 목소리 파일을 1.1~1.4배로 빠르게 돌려서 넣으면 됩니다(음높이는 그대로, 추가 비용 없음). 빨리 돌린 목소리가 자연스러운지는 들어 보셔야 압니다.</li>
    </ul>
  </section>

` : ''}  <section>
    <h2>장면 ${d.scenes.length}개</h2>
    <div class="cards">${cards}
    </div>
  </section>

  <section>
    <h2>한 군데만 고칠 때</h2>
    <div class="tablewrap">
      <table>
        <thead><tr><th>고칠 일</th><th>하는 일</th><th>드는 것</th></tr></thead>
        <tbody>
          <tr><td>그림이나 게임 화면이 바뀜</td><td>그 장면의 그림만 고칩니다. 영상은 달라진 장면만 다시 뽑고 나머지는 그대로 이어 붙입니다.</td><td><span class="free">무료</span> · 30초 안쪽</td></tr>
          <tr><td>설명이 어려움</td><td>그 장면의 읽는 말과 자막만 고칩니다. 길이는 글자 수에 맞춰 저절로 바뀝니다.</td><td><span class="free">무료</span> · 목소리를 넣은 뒤라면 <span class="paid">그 한 줄만 유료</span></td></tr>
          <tr><td>진행이 너무 빠름</td><td>그 장면의 머무는 시간만 늘립니다. 뒤 장면은 시작 시각만 밀리고 다시 뽑지 않습니다.</td><td><span class="free">무료</span></td></tr>
          <tr><td>게임 규칙이 바뀜</td><td>예시 숫자를 실제 채점 코드로 다시 셈해서, 영상과 규칙이 어긋나면 만들다가 멈춥니다. 관련 장면만 고칩니다.</td><td><span class="free">무료</span> · 대사가 바뀐 줄만 유료</td></tr>
          <tr><td>전체 구성이 문제</td><td>장면 순서를 바꾸거나 새로 짭니다. 장면마다 고정 이름이 있어 순서가 바뀌어도 목소리 파일은 그대로 씁니다.</td><td><span class="free">무료</span> · 새 대사만 유료</td></tr>
        </tbody>
      </table>
    </div>
    <p class="how">목소리는 12월 12일 두 편에 쓴 것과 같은 방식이면 힉스필드 크레딧으로 한 줄에 0.15쯤, 이 영상 열한 줄에 1.7쯤입니다. 아직 만들지 않았습니다. 한 장면 끝에서 사라지는 그림을 고치면 다음 장면 첫 0.25초에 걸쳐서 다음 장면도 함께 다시 뽑힙니다.</p>
  </section>

  <section>
    <h2>확인한 것과 못 한 것</h2>
    <div class="two">
      <div class="box"><h3>확인했습니다</h3><ul>
        <li>예시 숫자(합 480, 평균 60, 기준점 40, 45와 35의 벌점 5, 안 내면 101)를 앱의 채점 코드로 다시 셈했습니다. ChatGPT도 같은 코드로 따로 확인했습니다.</li>
        <li>1분 40초, 여덟 판, 상의 2분이 지금 앱 설정과 같습니다.</li>
        <li>장면 3의 도장 글자만 고쳤더니 열한 장면 가운데 장면 3과 바로 뒤 장면 4만 다시 뽑혔습니다. 전체 빠르기를 바꾸면 모든 장면을 다시 뽑고 3분쯤 걸립니다.</li>
      </ul></div>
      <div class="box"><h3>확인하지 못했습니다</h3><ul>
        <li>처음 보는 사람이 실제로 따라오는지.</li>
        <li>목소리를 넣었을 때의 실제 길이와 듣기에 자연스러운지. 위의 길이는 어림입니다.</li>
        <li>폰으로 봤을 때 글자 크기. 영상은 가로 화면 기준입니다.</li>
      </ul></div>
    </div>
  </section>
</main>
<script>
// 장면 단추·카드 그림을 누르면 그 장면부터 재생한다. "이 장면만 되풀이"를 켜면 장면 끝에서 처음으로 돌아간다.
const SC = ${JSON.stringify(d.scenes.map((s) => ({ n: s.n, key: s.key, name: s.name, start: s.start, end: s.end })))};
const v = document.getElementById('v'), now = document.getElementById('now'), loop = document.getElementById('loop');
const chips = [...document.querySelectorAll('.chip')];
const mmss = (x) => Math.floor(x / 60) + ':' + String(Math.floor(x % 60)).padStart(2, '0');
let cur = 0;
function mark(i) {
  cur = i; const s = SC[i];
  chips.forEach((c, k) => c.setAttribute('aria-pressed', k === i ? 'true' : 'false'));
  document.querySelectorAll('.card').forEach((c, k) => c.classList.toggle('on', k === i));
  now.innerHTML = '장면 ' + s.n + ' · ' + s.name + ' <span>' + mmss(s.start) + '~' + mmss(s.end) + '</span>';
}
function go(i, scroll) {
  mark(i); v.currentTime = SC[i].start + 0.02;
  const p = v.play(); if (p && p.catch) p.catch(() => {});
  if (scroll) v.scrollIntoView({ block: 'nearest', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}
v.addEventListener('timeupdate', () => {
  const t = v.currentTime;
  if (loop.getAttribute('aria-pressed') === 'true' && (t >= SC[cur].end - 0.06 || t < SC[cur].start - 0.2)) { v.currentTime = SC[cur].start + 0.02; return; }
  const i = SC.findIndex((s) => t >= s.start && t < s.end);
  if (i >= 0 && i !== cur) mark(i);
});
v.addEventListener('ended', () => { if (loop.getAttribute('aria-pressed') === 'true') go(cur); });
loop.addEventListener('click', () => loop.setAttribute('aria-pressed', loop.getAttribute('aria-pressed') === 'true' ? 'false' : 'true'));
chips.forEach((c, i) => c.addEventListener('click', () => go(i)));
document.querySelectorAll('.thumb').forEach((b, i) => b.addEventListener('click', () => go(i, true)));
mark(0);
</script>
</body>
</html>
`;
await writeFile(path.join(PAGE, 'index.html'), html);
console.log(`→ ${PAGE}/index.html, 영상 ${(d.size / 1024).toFixed(0)}KB, 장면 ${d.scenes.length}개`);
