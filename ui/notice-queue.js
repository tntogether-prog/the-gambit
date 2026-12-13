// 공용 화면 위쪽 띠에 잠깐 띄우는 알림의 차례.
//
// 알림은 두 가지다.
//  - note: 공용 화면 버튼이 0.3초 뒤 실제로 적용될 때 안 된 까닭(엔진의 notices, ChatGPT G-1213-235249 H1). 5초. 여러 건이면 한 건씩 차례로.
//  - toast: 방금 누른 버튼이 바로 안 됐을 때의 안내("실행하지 못했습니다" 등). 3.5초. 누른 사람이 바로 봐야 하므로 곧장 띄운다.
//
// 왜 따로 만들었나(ChatGPT G-1214-022516 3a): 예전에는 두 가지가 화면의 한 칸(ui.toast)을 그냥 덮어썼다. note가 떠 있을 때
// toast가 오면 note가 0.1초 만에 사라지고 다시 나오지 않았고, 같은 문구의 toast를 3.49초 뒤에 또 띄우면 첫 타이머가 둘째를
// 0.01초 만에 지웠다. 이제
//  - toast가 note를 가리면 그 note를 차례 맨 앞에 다시 넣어, toast가 끝난 뒤 처음부터 다시 보여 준다(까닭을 놓치지 않게).
//  - 타이머는 문구가 아니라 띄운 항목 자체로 확인해서, 같은 문구라도 앞 타이머가 뒤의 것을 지우지 않는다.
// 화면 그리기와 시계는 밖에서 넣는다(after, onChange). 그래서 브라우저 없이 시험할 수 있다(tests/notice-queue.test.js).

export function noticeQueue({ after, onChange, noteMs = 5000, toastMs = 3500 }) {
  const waiting = [];
  let shown = null;
  const show = (item) => {
    shown = item;
    after(item.ms, () => { if (shown === item) { shown = null; next(); onChange(); } });
  };
  const next = () => { if (!shown && waiting.length) show(waiting.shift()); };
  return {
    /** 엔진이 알려 준 까닭들을 차례에 넣는다. 지금 띄운 것이 없으면 첫 건을 바로 띄운다. */
    notes(texts) { for (const text of texts) waiting.push({ text, ms: noteMs, kind: 'note' }); next(); },
    /** 방금 누른 버튼의 안내를 곧장 띄운다. 가려지는 note는 차례 맨 앞으로 돌려보낸다. */
    toast(text) {
      if (shown && shown.kind === 'note') waiting.unshift({ ...shown });
      shown = null;
      show({ text, ms: toastMs, kind: 'toast' });
    },
    /** 지금 띄울 문구(없으면 null). */
    get text() { return shown ? shown.text : null; },
    /** 아직 띄우지 않은 개수(시험용). */
    get waiting() { return waiting.length; },
  };
}
