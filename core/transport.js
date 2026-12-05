// 전송 계층 고르기. 게임 코드와 쉘은 여기서 받은 연결 객체만 쓴다.

// name을 주면 같은 브라우저 안에서 별도의 접속자로 붙는다(연결 점검 화면의 "참가자 역할", 연습 상대 화면의 연습 상대들).
let sharedMux = null;               // 로컬 시험 서버에서 이름 붙은 접속자들이 함께 쓰는 이벤트 통로
export async function connect(config, { name } = {}) {
  const fb = config.firebase || {};
  const useFirebase = config.transport === 'firebase' || (config.transport !== 'relay' && !!fb.apiKey);
  if (useFirebase) {
    const { FirebaseConn } = await import('./transport-firebase.js');
    return new FirebaseConn(fb, name);
  }
  const { RelayConn, RelayMux } = await import('./transport-relay.js');
  if (!name) return new RelayConn();
  if (!sharedMux) sharedMux = new RelayMux();
  return new RelayConn({ storageKey: `gambit.uid.${name}`, mux: sharedMux });
}

export const transportName = (config) => (config.transport === 'firebase' || (config.transport !== 'relay' && !!(config.firebase || {}).apiKey) ? 'Firebase' : '로컬 시험 서버');
