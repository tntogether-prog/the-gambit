// 전송 계층 고르기. 게임 코드와 쉘은 여기서 받은 연결 객체만 쓴다.

// name을 주면 같은 브라우저 안에서 별도의 접속자로 붙는다(연결 점검 화면이 "참가자 역할"을 따로 만들 때만 쓴다).
export async function connect(config, { name } = {}) {
  const fb = config.firebase || {};
  const useFirebase = config.transport === 'firebase' || (config.transport !== 'relay' && !!fb.apiKey);
  if (useFirebase) {
    const { FirebaseConn } = await import('./transport-firebase.js');
    return new FirebaseConn(fb, name);
  }
  const { RelayConn } = await import('./transport-relay.js');
  return new RelayConn(name ? { storageKey: `gambit.uid.${name}` } : {});
}

export const transportName = (config) => (config.transport === 'firebase' || (config.transport !== 'relay' && !!(config.firebase || {}).apiKey) ? 'Firebase' : '로컬 시험 서버');
