// ────────────────────────────────────────────────────────────
//  서비스워커 — 오프라인 지원
//
//  예전엔 이 코드를 index.html 안에서 blob: 주소로 등록하려 했는데,
//  브라우저가 blob: 로는 서비스워커 등록을 거부해서 한 번도 동작한 적이 없어요.
//  그래서 진짜 파일로 분리했습니다.
//
//  전략이 두 가지예요:
//   - 앱 화면(HTML): 네트워크 우선. 그래야 새로 배포한 버전이 바로 보여요.
//                    인터넷이 없으면 캐시에 둔 마지막 버전을 보여줍니다.
//   - 라이브러리/폰트(CDN): 캐시 우선. 잘 안 바뀌는 것들이라 빠르게 띄우는 게 이득.
//
//  API 호출(AI 서버, Firebase)은 캐시하지 않아요. 오래된 답을 돌려주면
//  안 되고, POST 요청은 Cache API 가 아예 저장하지 못합니다.
// ────────────────────────────────────────────────────────────
const CACHE = 'ht-v4';   // v4: 라이브러리 버전 고정 + 지문 검사. 예전 캐시(불투명 응답)를 비우려고 올림

// 설치할 때 미리 받아둘 것들. 하나라도 실패해도 설치는 계속돼요.
//
// Chart.js 는 여기서 뺐어요. 이제 통계 탭에 들어가야 불러오는데, 통계를
// 안 보는 사람에게 210KB 를 미리 받게 할 이유가 없습니다. 한 번 쓰고 나면
// 아래 fetch 처리가 알아서 캐시에 넣어둬요.
//
// 폰트도 주소가 틀려 있었어요. 페이지는 pretendard.min.css 를 부르는데
// 여기선 pretendard-dynamic-subset.css 를 받아뒀습니다. 그래서 미리 받아둔
// 게 한 번도 안 쓰였어요.
const PRECACHE = [
  './',
  './index.html',
  'https://unpkg.com/lucide@1.72.0/dist/umd/lucide.min.js',
  'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/static/pretendard.min.css',
];

// 캐시하면 안 되는 곳 (실시간 데이터라 오래된 답이 해로움)
const NEVER_CACHE = [
  'firestore.googleapis.com',
  'identitytoolkit.googleapis.com',
  'securetoken.googleapis.com',
  'googleapis.com/identitytoolkit',
  '/api/',                      // AI 중계 서버
];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      // addAll 은 하나만 실패해도 전부 실패해서, 각각 따로 담아요
      .then(c => Promise.all(PRECACHE.map(u =>
        // 'cors' 로 받아야 해요. 앱이 라이브러리를 지문 검사(integrity)와 함께 부르는데,
        // no-cors 로 받아 둔 불투명 응답은 그 검사를 통과할 수 없어서 아이콘이 통째로 안 떠요.
        c.add(new Request(u, { mode: u.startsWith('http') ? 'cors' : 'same-origin' })).catch(() => {})
      )))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;

  // GET 이 아닌 요청(POST 등)은 손대지 않아요. Cache API 가 저장하지 못해서
  // 예전 코드는 여기서 조용히 에러를 냈습니다.
  if (req.method !== 'GET') return;

  const url = req.url;
  if (NEVER_CACHE.some(bad => url.includes(bad))) return;

  // 앱 화면은 네트워크 우선 — 새 배포를 놓치지 않기 위해
  const isPage = req.mode === 'navigate' ||
                 (req.destination === 'document') ||
                 url.endsWith('/index.html');
  if (isPage) {
    e.respondWith(
      fetch(req)
        .then(res => {
          const clone = res.clone();
          caches.open(CACHE).then(c => c.put(req, clone)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then(r => r || caches.match('./index.html')))
    );
    return;
  }

  // 나머지(라이브러리·폰트·이미지)는 캐시 우선
  e.respondWith(
    caches.match(req).then(found => {
      // cors 요청에 불투명 응답을 돌려주면 브라우저가 에러로 처리해요. 그럴 땐 새로 받아요.
      const hit = found && !(req.mode === 'cors' && found.type === 'opaque') ? found : null;
      return hit || fetch(req).then(res => {
      const clone = res.clone();
      caches.open(CACHE).then(c => c.put(req, clone)).catch(() => {});
      return res;
    }).catch(() => hit);
    })
  );
});
