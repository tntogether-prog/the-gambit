// 로컬 시험 서버. Firebase 없이 같은 와이파이 안에서 앱을 돌려 볼 때 쓴다.
//   node server/relay.js        → http://이컴퓨터주소:8080 을 공용 화면과 폰에서 연다 (잠금 없음: 누구나 host.html로 공용 화면을 연다)
//   node server/relay.js --lock → 실제 서버처럼 잠근다. 켤 때 나오는 관리자 주소(admin.html?key=…)에서 일회용 코드를 만들어 쓴다
// 페이지 파일을 내주고, Firebase 실시간 DB와 같은 방식으로 동작하는 메모리 서버(core/hub-memory.js)를 연결해 준다.
// 주의: 로그인 확인이 없다(접속자가 자기 식별값을 직접 정한다). 시험과 비상용이며, 서버를 끄면 방도 사라진다.

import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { MemoryHub } from '../core/hub-memory.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.md': 'text/plain; charset=utf-8' };

// files: 특정 경로를 다른 내용으로 내준다(테스트용). lock: 실제 서버처럼 허락받은 기기만 방을 만든다. adminKey: 잠갔을 때 관리자 화면을 여는 열쇠
export function startRelay({ port = 8080, host = '0.0.0.0', quiet = false, files = {}, lock = false, adminKey = null } = {}) {
  const hub = new MemoryHub({ autoGrant: !lock });
  const streams = new Map();          // 접속 번호 → 열려 있는 이벤트 통로
  const waiting = new Map();          // 통로가 열리기 전에 생긴 이벤트
  const orphanTimers = new Map();
  // 한 페이지가 접속자를 여러 개 만들 때(연습 상대 화면)는 이벤트 통로 하나를 함께 쓴다. 브라우저가 같은 서버로 여는 통로 수를 6개쯤으로 제한하기 때문이다.
  const muxes = new Map();            // 함께 쓰는 통로 번호 → { res, cids }
  const cidMux = new Map();           // 접속 번호 → 함께 쓰는 통로 번호

  const json = (res, code, body) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(body)); };
  const readBody = (req) => new Promise((resolve, reject) => {
    let text = '';
    req.on('data', (c) => { text += c; if (text.length > 2e6) reject(new Error('TOO_LARGE')); });
    req.on('end', () => { try { resolve(text ? JSON.parse(text) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
  const push = (cid, event) => {
    if (cidMux.has(cid)) { const m = muxes.get(cidMux.get(cid)); if (m && m.res) m.res.write(`data: ${JSON.stringify({ cid, ...event })}\n\n`); return; }
    const line = `data: ${JSON.stringify(event)}\n\n`;
    const res = streams.get(cid);
    if (res) res.write(line); else if (waiting.has(cid)) waiting.get(cid).push(line);
  };
  const drop = (cid) => {
    streams.delete(cid); waiting.delete(cid); clearTimeout(orphanTimers.get(cid)); orphanTimers.delete(cid);
    if (cidMux.has(cid)) { const m = muxes.get(cidMux.get(cid)); if (m) m.cids.delete(cid); cidMux.delete(cid); }
    hub.disconnect(cid);
  };

  function handleOp(m) {
    const cid = String(m.cid);
    switch (m.op) {
      case 'get': return { value: hub.get(cid, m.path) };
      case 'write': hub.write(cid, m.ops); return {};
      case 'cas': return hub.cas(cid, m.path, m.expect, m.value);   // 비교 후 쓰기(트랜잭션). 관리자 화면의 오래된 방 정리가 쓴다
      case 'sub': hub.subscribe(cid, m.id, m.path, m.kind, (ev) => push(cid, { sub: m.id, ...ev })); return {};
      case 'unsub': hub.unsubscribe(cid, m.id); return {};
      case 'ondisc': hub.onDisconnect(cid, m.path, m.value); return {};
      default: throw new Error('UNKNOWN_OP');
    }
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');
    try {
      if (url.pathname === '/api/connect' && req.method === 'POST') {
        const { uid, mux } = await readBody(req);
        if (typeof uid !== 'string' || !/^[A-Za-z0-9_-]{6,40}$/.test(uid)) return json(res, 400, { error: 'BAD_UID' });
        if (mux !== undefined) {                                             // 이미 열린 공용 통로에 붙는다
          const m = typeof mux === 'string' ? muxes.get(mux) : null;
          if (!m) return json(res, 409, { error: 'NO_MUX' });
          const cid = hub.connect(uid);
          m.cids.add(cid); cidMux.set(cid, mux);
          return json(res, 200, { cid, now: Date.now() });
        }
        const cid = hub.connect(uid);
        waiting.set(cid, []);
        orphanTimers.set(cid, setTimeout(() => { if (!streams.has(cid)) drop(cid); }, 15000));   // 통로를 열지 않으면 정리
        return json(res, 200, { cid, now: Date.now() });
      }
      if (url.pathname === '/api/disconnect' && req.method === 'POST') {       // 공용 통로를 쓰는 접속자 하나가 나간다
        const { cid } = await readBody(req);
        if (typeof cid === 'string' && hub.clients.has(cid)) drop(cid);
        return json(res, 200, { ok: true });
      }
      if (url.pathname === '/api/stream' && req.method === 'GET' && url.searchParams.has('mux')) {
        const id = url.searchParams.get('mux');
        if (!/^[A-Za-z0-9_-]{6,40}$/.test(id) || muxes.has(id)) return json(res, 400, { error: 'BAD_MUX' });
        const m = { res, cids: new Set() };
        muxes.set(id, m);
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
        res.write('retry: 60000\n\n');
        req.on('close', () => { muxes.delete(id); for (const cid of [...m.cids]) drop(cid); });   // 통로가 닫히면 거기 붙은 접속자 모두 끊긴 것으로 본다
        return undefined;
      }
      if (url.pathname === '/api/stream' && req.method === 'GET') {
        const cid = url.searchParams.get('cid');
        if (!hub.clients.has(cid)) return json(res, 409, { error: 'NOT_CONNECTED' });
        res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
        res.write('retry: 60000\n\n');
        for (const line of waiting.get(cid) || []) res.write(line);
        waiting.delete(cid);
        streams.set(cid, res);
        req.on('close', () => drop(cid));                                   // 통로가 닫히면 끊긴 것으로 본다
        return undefined;
      }
      if (url.pathname === '/api/admin' && req.method === 'POST') {            // 실제 서버의 구글 로그인 대신: 열쇠가 맞으면 이 접속자를 관리자로 적는다
        const { cid, key } = await readBody(req);
        const client = hub.clients.get(String(cid));
        if (!client) return json(res, 409, { error: 'NOT_CONNECTED' });
        if (!lock || !adminKey || key !== adminKey) return json(res, 403, { error: 'PERMISSION_DENIED' });
        hub.seed(`admins/${client.uid}`, true);
        return json(res, 200, { ok: true, uid: client.uid });
      }
      if (url.pathname === '/api/op' && req.method === 'POST') {
        const m = await readBody(req);
        try { return json(res, 200, { ok: true, ...handleOp(m) }); } catch (err) {
          if (err.code === 'PERMISSION_DENIED') return json(res, 403, { error: 'PERMISSION_DENIED' });
          if (err.message === 'NOT_CONNECTED') return json(res, 409, { error: 'NOT_CONNECTED' });
          return json(res, 400, { error: String(err.message || err) });
        }
      }
      if (req.method !== 'GET') return json(res, 405, { error: 'METHOD' });
      const rel = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
      // 이 서버로 연 페이지는 Firebase 설정값이 채워져 있어도 시험 서버에 붙어야 하므로, 설정 파일을 내줄 때 연결 방식을 고정한다.
      const forceRelay = (text) => String(text).replace(/transport:\s*'auto'/, "transport: 'relay'");
      if (rel in files) { res.writeHead(200, { 'content-type': TYPES[path.extname(rel)] || 'text/plain', 'cache-control': 'no-store' }); return res.end(rel === '/config.js' ? forceRelay(files[rel]) : files[rel]); }
      const file = path.resolve(ROOT, '.' + rel);
      if (!file.startsWith(ROOT + path.sep) || rel.includes('node_modules')) return json(res, 404, { error: 'NOT_FOUND' });
      const data = await readFile(file);
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-store' });
      return res.end(rel === '/config.js' ? forceRelay(data.toString('utf8')) : data);
    } catch (err) {
      if (err && err.code === 'ENOENT') return json(res, 404, { error: 'NOT_FOUND' });
      if (err && err.code === 'EISDIR') return json(res, 404, { error: 'NOT_FOUND' });
      return json(res, 500, { error: String(err && err.message ? err.message : err) });
    }
  });

  const beat = setInterval(() => { for (const res of streams.values()) res.write(': 살아 있음\n\n'); for (const m of muxes.values()) m.res.write(': 살아 있음\n\n'); }, 20000);
  return new Promise((resolve) => {
    server.listen(port, host, () => {
      const actual = server.address().port;
      if (!quiet) {
        const addrs = Object.values(os.networkInterfaces()).flat().filter((n) => n && n.family === 'IPv4' && !n.internal).map((n) => `http://${n.address}:${actual}`);
        console.log(`로컬 시험 서버가 켜졌습니다.\n  이 컴퓨터: http://localhost:${actual}\n  같은 와이파이의 다른 기기: ${addrs.join(', ') || '(주소를 찾지 못했습니다)'}`);
        if (lock) console.log(`  잠금 켜짐. 관리자 화면: http://localhost:${actual}/admin.html?key=${adminKey}`);
        else console.log(`  잠금 없음. 공용 화면: http://localhost:${actual}/host.html (실제 서버처럼 잠그려면 --lock)`);
      }
      resolve({ port: actual, hub, close: () => new Promise((done) => { clearInterval(beat); for (const res of streams.values()) res.end(); for (const m of muxes.values()) m.res.end(); server.close(() => done()); server.closeAllConnections?.(); }) });
    });
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const lock = process.argv.includes('--lock');
  startRelay({ port: Number(process.env.PORT) || 8080, lock, adminKey: lock ? (process.env.ADMIN_KEY || Math.random().toString(36).slice(2, 10)) : null });
}
