// 오늘 게임 짜기의 "저장했습니다 / 저장하지 못했습니다 / 확인하지 못했습니다" 판단(공용 화면 ui/host-app.js의 planSaveCheck가 씀).
//
// 공용 화면은 저장 명령을 부르기 전에 그 저장이 들어갈 첫 기록 번호(need = engine.nextCommitNo())를 적어 두고, 화면을 그릴 때마다
// 이 함수로 지금 어느 상태인지 묻는다. 브라우저 없이 엔진만으로 시험할 수 있게 따로 뺐다(tests/plan-save.test.js).
//
// 상태
//  - 'saved'  : 서버가 받아 준 마지막 번호(savedN)가 need 이상. 그 기록에 이 저장이 들어 있다(GPT 검수 G-1214-140429 A).
//  - 'wait'   : 아직 답이 없지만 공용 화면은 돌고 있다. 보내는 중이거나, 끊겨서 다시 보낼 때를 기다리는 중(엔진이 1·2·4…15초 뒤 다시 보냄).
//  - 'unsure' : 공용 화면이 멈췄는데(사용 기간 끝·다른 창·끔) 이 저장이 든 기록은 이미 서버로 가는 중이었다. 서버가 받았는지 아직 모른다.
//               늦게 성공 답이 오면 'saved', 실패 답이 오면 'failed'로 바뀐다(GPT 검수 G-1214-144730 2: 서버에는 남았는데 공용 화면이
//               멈춘 순간 "저장하지 못했습니다"를 띄우고, 늦은 성공 답이 와도 그대로 두던 것).
//  - 'failed' : 공용 화면이 멈췄고 이 저장이 든 기록은 보내지도 못했다(또는 보낸 기록이 실패했다). 멈춘 공용 화면은 더 보내지 않으므로
//               서버에 남지 않는다.
//
// w: { need } (저장을 기다리지 않으면 null), e: 공용 화면 엔진(HostEngine: savedN, halted, yielded, stopped, sendingCommitNo()).

export function planSaveState(w, e) {
  if (!w || !e) return null;
  if (e.savedN >= w.need) return 'saved';
  if (!(e.halted || e.yielded || e.stopped)) return 'wait';
  return e.sendingCommitNo() >= w.need ? 'unsure' : 'failed';
}

/** 화면에 띄우는 문구(한곳에 모아 공용 화면과 시험이 같은 글을 본다). */
export const PLAN_SAVE_TEXT = {
  saved: '오늘 게임 틀을 저장했습니다',
  savedLate: '확인해 보니 오늘 게임 틀은 서버에 저장되어 있습니다',
  unsure: '공용 화면이 멈춰 오늘 게임 틀이 저장됐는지 아직 확인하지 못했습니다. 서버의 답이 오면 여기에 알려 드립니다. 끝내 알림이 없으면 다시 연 뒤 "오늘 게임 짜기"를 열어 확인해 주세요.',
  failed: '오늘 게임 틀을 서버에 저장하지 못했습니다(공용 화면이 멈춤). 다시 연 뒤 저장해 주세요.',
};
