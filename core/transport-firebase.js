// Firebase 실시간 DB용 전송 계층. 실제 모임에서 쓰는 연결이다.
// 함수 이름과 인자는 firebase 13.4.0 패키지의 선언 파일(public.d.ts)에서 확인했다.
// 제작 환경에서는 Firebase에 접속할 수 없다. 실제 서버 확인은 올린 주소의 연결 점검 화면(check.html)으로 한다(2026-12-05 통과, docs/REPORT.md 참조).

import { initializeApp } from '../vendor/firebase/firebase-app.js';
import { getAuth, signInAnonymously } from '../vendor/firebase/firebase-auth.js';
import { getDatabase, ref, get, set, update, push, onValue, onChildAdded, onDisconnect, serverTimestamp, goOffline, goOnline } from '../vendor/firebase/firebase-database.js';
import { isServerTs } from './util.js';

/** 우리 쪽 "서버 시각" 표시를 Firebase의 serverTimestamp()로 바꾼다. */
function fill(value) {
  if (isServerTs(value)) return serverTimestamp();
  if (value === null || typeof value !== 'object') return value;
  const out = Array.isArray(value) ? [] : {};
  for (const [k, v] of Object.entries(value)) out[k] = fill(v);
  return out;
}

export class FirebaseConn {
  constructor(config, name) {
    this.app = name ? initializeApp(config, name) : initializeApp(config);   // 이름을 주면 로그인 상태가 따로 저장되는 별도 접속자가 된다
    this.auth = getAuth(this.app);
    this.db = getDatabase(this.app);
    this.offset = 0;
    this.uid = null;
    onValue(ref(this.db, '.info/serverTimeOffset'), (snap) => { this.offset = snap.val() || 0; });
  }

  /** 익명 로그인. 로그인 상태는 브라우저에 남으므로 새로고침해도 같은 uid가 돌아온다. */
  async signIn() {
    await this.auth.authStateReady();
    const user = this.auth.currentUser || (await signInAnonymously(this.auth)).user;
    this.uid = user.uid;
    return this.uid;
  }

  serverNow() { return Date.now() + this.offset; }

  onConnection(cb) { return onValue(ref(this.db, '.info/connected'), (snap) => cb(snap.val() === true)); }

  async get(path) {
    const snap = await get(ref(this.db, path));
    return snap.exists() ? snap.val() : null;
  }

  set(path, value) { return set(ref(this.db, path), fill(value)); }

  /** 여러 경로를 한 번에 쓴다. 전부 성공하거나 전부 실패한다. 값이 null인 경로는 지운다. */
  update(map) {
    const values = {};
    for (const [path, value] of Object.entries(map)) values[path] = fill(value);
    return update(ref(this.db), values);
  }

  push(path, value) {
    const child = push(ref(this.db, path));
    return { key: child.key, done: set(child, fill(value)) };
  }

  onValue(path, cb, onError) {
    return onValue(ref(this.db, path), (snap) => cb(snap.exists() ? snap.val() : null), (err) => { if (onError) onError(err); });
  }

  onChildAdded(path, cb, onError) {
    return onChildAdded(ref(this.db, path), (snap) => cb(snap.key, snap.val()), (err) => { if (onError) onError(err); });
  }

  onDisconnectSet(path, value) {
    const handle = onDisconnect(ref(this.db, path));
    return value === null ? handle.remove() : handle.set(fill(value));
  }

  /** 시험용: 연결을 일부러 끊거나 다시 붙인다. */
  setOffline(flag) { if (flag) goOffline(this.db); else goOnline(this.db); }

  close() { goOffline(this.db); }
}
