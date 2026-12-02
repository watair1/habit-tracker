# Render · 콘솔에서 할 일 모음

앱(GitHub Pages)은 main 에 올리면 바로 바뀌지만, 서버(Render)와 Firebase 는 사용자가 직접 설정해야 하는 것들이 있어요.
한 번에 처리하려고 여기에 모아 둡니다. 끝나면 체크.

## main 올릴 때 같이 확인 (11/29 서버 변경과 관련)
- [x] **Render → Environment → `ALLOWED_EMAILS`** 에 쓸 구글 이메일이 들어 있는지 (쉼표로 구분) — 사용자 확인 12/1
  - 11/29 서버 코드부터 이게 **비어 있으면 AI 를 아무도 못 써요** (예전엔 누구나 썼음)
- [ ] **`FIREBASE_WEB_API_KEY`** 가 들어 있는지 (index.html 의 `FIREBASE_CONFIG.apiKey` 와 같은 값)
- [ ] **`ALLOWED_ORIGINS`** = `https://watair1.github.io` (다른 사이트에서 서버를 못 부르게)
- [ ] Render 가 main 의 새 서버 코드로 다시 배포됐는지 (Events 에 새 배포, 로그에 `✅ AI 서버 실행 중`)
- [ ] 확인: 로그인한 상태로 AI 비서에 "안녕" → 답이 오면 성공
- [ ] 직접 만든 분야로 AI 가 습관을 만들 수 있는지 (새 서버 코드가 앱의 분야 목록을 받음)

## 12/2 서버 코드 바뀜
- [ ] Render 가 main 의 새 서버 코드로 다시 배포됐는지 (성장 예측 'AI로 자세히 읽어보기'에 AI 3개월 · 1년 숫자가 나오면 성공)

## 새로 생긴 설정 (선택)
- `USER_DAILY_MAX` — 한 사람이 하루에 AI 를 부를 수 있는 횟수. 안 넣으면 150
- `AI_OPEN=1` — **Render 에는 넣지 말 것.** 내 컴퓨터에서 개발할 때만 명단 없이 열기

## Firebase 콘솔
- [ ] Firestore → 규칙 탭이 아래처럼 "내 데이터는 나만" 인지
  ```
  match /users/{uid}/{document=**} {
    allow read, write: if request.auth != null && request.auth.uid == uid;
  }
  ```
  아니면 로그인한 다른 사람이 내 기록을 읽을 수 있어요.

## 2~3주 뒤 (Sonnet)
- [ ] Anthropic 콘솔: 크레딧 충전 → **월 사용 한도** → API 키
- [ ] Render: `AI_PROVIDER=claude`, `ANTHROPIC_API_KEY`
