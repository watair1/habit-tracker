// 백업 복원 — 남이 만든 파일이어도 안전하게, 그리고 복원한 게 클라우드로 올라가게
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const ctx = await b.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 412, height: 800 } });
const remote = [];
await ctx.route('**/*', r => {
  const u = r.request().url();
  if (u.startsWith('file:') || u.startsWith('data:')) return r.continue();
  if (/evil/.test(u)) remote.push(u);
  if (/chart\.js|lucide|pretendard|firebase|gstatic/.test(u))
    return r.fulfill({ status: 200, contentType: 'application/javascript',
      body: 'window.Chart=function(){this.destroy=function(){}};window.lucide={createIcons(){}};' });
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.goto(APP);
await page.waitForFunction(() => typeof window.restoreBackupData === 'function');

const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });

const bad = "x');alert(1);//";
const res = await page.evaluate(async bad => {
  localStorage.setItem('ht_apikey_v1', JSON.stringify('내 키'));
  const data = {
    ht_habits_v2: JSON.stringify([
      { id: 'good1', name: '독서', createdAt: '2026-08-01', checked: { '2026-11-01': true, ["2026-11-02');alert(1);//"]: true }, category: '학습', timeSlot: '아침' },
      { id: bad, name: '나쁜 습관', createdAt: '2026-08-01', checked: {}, category: '', timeSlot: '아침' },
    ]),
    ht_day_v1: JSON.stringify({ '2026-11-01': { events: [{ id: 'e1', title: '수업', start: '09:00', end: '10:00' }, { id: bad, title: 'x', start: '10:00', end: '11:00' }], todos: [] } }),
    ht_apikey_v1: JSON.stringify('남의 키'),
    some_other_key: JSON.stringify({ a: 1 }),
    ht_forecast_v1: JSON.stringify({ bets: [] }),
  };
  const n = restoreBackupData(data);
  const imgs = await unpackImages([
    { id: 'p1', data: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', w: 1, h: 1 },
    { id: 'p2', data: 'https://evil.example/x.png' },
    { id: bad, data: 'data:image/png;base64,AAAA' },
  ]);
  const hs = loadHabits();
  return {
    n, imgs,
    ids: hs.map(h => h.id),
    dates: Object.keys(hs[0].checked),
    events: loadDayData()['2026-11-01'].events.map(e => e.id),
    key: localStorage.getItem('ht_apikey_v1'),
    other: localStorage.getItem('some_other_key'),
    dirty: ['ht_habits_v2', 'ht_day_v1', 'ht_forecast_v1'].map(k => !!(loadSyncMeta()[k] && loadSyncMeta()[k].local)),
    backupKeys: BACKUP_KEYS.map(k => K[k]).includes('ht_forecast_v1') && BACKUP_KEYS.map(k => K[k]).includes('ht_review_v1'),
  };
}, bad);

ok('우리 저장소 3개만 복원', res.n, 3);
ok('위험한 id 를 가진 습관은 빠짐', res.ids, ['good1']);
ok('따옴표 섞인 날짜 키는 빠짐', res.dates, ['2026-11-01']);
ok('위험한 id 를 가진 일정도 빠짐', res.events, ['e1']);
ok('API 키 칸은 안 건드림', res.key, JSON.stringify('내 키'));
ok('모르는 키는 안 넣음', res.other, null);
ok('복원한 저장소는 클라우드로 올라가게 표시', res.dirty, [true, true, true]);
ok('사진은 data:image 이고 id 가 안전한 것만', res.imgs, 1);
ok('밖으로 요청 안 나감', remote, []);
ok('백업에 예측 · 돌아보기도 들어감', res.backupKeys, true);

if (errs.length) R.push({ n: 'pageerror', pass: false, got: errs.join(' | '), want: '없음' });
let badN = 0;
for (const r of R) {
  if (!r.pass) badN++;
  console.log((r.pass ? '  ✓ ' : '  ✗ ') + r.n +
    (r.pass ? '' : `\n      받음: ${JSON.stringify(r.got)}  기대: ${JSON.stringify(r.want)}`));
}
console.log(badN ? `\n${badN}개 실패` : '\n전부 통과');
await b.close();
process.exit(badN ? 1 : 0);
