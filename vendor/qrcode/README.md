# QR 코드 만들기 (qrcode-generator)

- 출처: npm `qrcode-generator` 패키지 2.0.4 의 `dist/qrcode.mjs` (Kazuhiko Arase, https://github.com/kazuhikoarase/qrcode-generator)
- 라이선스: MIT (파일 맨 위에 저작권 표시가 들어 있음)
- 바꾼 곳: 파일 이름만 `qrcode.mjs`에서 `qrcode.js`로 바꿨다(다른 파일들과 같은 확장자로 올리려는 것). 내용은 그대로다.
- 쓰는 곳: `ui/qr.js`가 공용 화면 대기실의 참가 주소를 QR 코드로 그릴 때. 페이지 안에서 만들고 주소를 다른 사이트로 보내지 않는다.
- 새 버전으로 바꾸려면: `npm pack qrcode-generator` 뒤 `dist/qrcode.mjs`를 이 폴더의 `qrcode.js`로 복사한다.
