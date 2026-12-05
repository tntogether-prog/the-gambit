# Firebase JavaScript SDK (묶음 파일)

- 출처: npm `firebase` 패키지 13.4.0 에 들어 있는 브라우저용 묶음 파일 `firebase-app.js`, `firebase-auth.js`, `firebase-database.js`
- 라이선스: Apache-2.0 (Google LLC)
- 바꾼 곳: `firebase-auth.js`와 `firebase-database.js` 안에서 `https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js`를 불러오는 주소 한 곳을 같은 폴더의 `./firebase-app.js`로 바꿨다. 페이지가 다른 사이트에 기대지 않고 열리게 하려는 것이다. 그 밖의 내용은 그대로다.
- 새 버전으로 바꾸려면: `npm install firebase` 뒤 `node_modules/firebase/`의 세 파일을 복사하고 위 주소를 같은 방식으로 바꾼다.
