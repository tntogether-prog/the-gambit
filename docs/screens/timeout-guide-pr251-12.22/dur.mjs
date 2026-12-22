// 게임마다 설명 장면 시간(무음 시간표 기준)의 최댓값과 예외 장면 글을 적는다. node dur.mjs <저장소>
import { pathToFileURL } from 'node:url';
const R = process.argv[2];
const imp = (p) => import(pathToFileURL(R + '/' + p).href);
const { CONFIG } = await imp('config.js');
const { GAME_LIST, GAMES } = await imp('core/registry.js');
const { guideFrames, dwell, voiceLines } = await imp('ui/lesson.js');
const { VIEWS } = await imp('ui/views.js');
const { spoken } = await imp('ui/speech.js');
const out = {};
for (const { meta: m } of GAME_LIST) {
  let max = 0, frames0 = null;
  for (let n = m.minPlayers; n <= m.maxPlayers; n++) for (const role of ['main', 'semi', 'death', 'final']) {
    const cfg = { ...CONFIG.games[m.id], role, gbEnabled: false };
    const html = VIEWS[m.id].rulesHtml(n, cfg);
    const captions = [...html.matchAll(/class="demo-scene" style="([^"]*)"[\s\S]*?class="demo-cap"><b>[^<]*<\/b> (.*?)<\/p>/g)]
      .map(x => [x[2].replaceAll('&quot;', '"'), Number(x[1].match(/--page-sec:([.\d]+)s/)?.[1]) || 0]);
    const frames = guideFrames(m, n, cfg, captions, role === 'main' ? { talkMs: cfg.talkMs, talkAllReady: cfg.talkAllReady } : {});
    const sec = frames.reduce((a, f) => a + dwell(f), 0) / 1000;
    if (sec > max) { max = sec; frames0 = frames; }
  }
  const complex = ['heavy13','russian-roulette','piggy-bank','sniper-holdem','formula-tower','hit-stay'].includes(m.id);
  const limit = m.id === 'two-thirds' ? 100 : complex ? 75 : m.kind === 'duel' ? 45 : 60;
  out[m.id] = { name: m.name, max: +max.toFixed(1), limit, n: frames0.length,
    ex: frames0.filter(f => f.exception).map(f => ({ title: f.title, graphic: f.graphic, text: f.text, say: voiceLines(f).map(spoken).join(' / '), sec: dwell(f) / 1000 })) };
}
console.log(JSON.stringify(out));
