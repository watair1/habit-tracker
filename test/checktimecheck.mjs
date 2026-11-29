// 체크한 시각 — 오늘 체크하면 HH:MM 이 남고, 취소하면 지워지고, 지난 날짜엔 안 남는지
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const ctx = await b.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 412, height: 800 } });
await ctx.route('**/*', r => {
  const u = r.request().url();
  if (u.startsWith('file:')) return r.continue();
  if (/chart\.js|lucide|pretendard|firebase|gstatic/.test(u))
    return r.fulfill({ status: 200, contentType: 'application/javascript',
      body: 'window.Chart=function(){this.destroy=function(){}};window.lucide={createIcons(){}};' });
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.addInitScript(() => {
  localStorage.setItem('ht_habits_v2', JSON.stringify([
    { id: 'h0', name: '독서', createdAt: '2026-08-01', checked: {}, category: '건강', timeSlot: '아침', freq: null, min: '한 장' },
    { id: 'h1', name: '운동', createdAt: '2026-08-01', checked: {}, category: '건강', timeSlot: '아침', freq: null, min: '' },
  ]));
  localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 0 }));
});
await page.goto(APP);
await page.waitForFunction(() => typeof window.setCheck === 'function');

const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });
const at = (i, d) => page.evaluate(([i, d]) => (loadHabits()[i].at || {})[d || todayStr()], [i, d]);

// 오늘 탭에서 체크
await page.evaluate(() => toggle(0));
const t0 = await at(0);
yes('오늘 체크하면 시각이 HH:MM 으로 남음', /^\d\d:\d\d$/.test(t0 || ''), t0);
const now = await page.evaluate(() => { const d = new Date(); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); });
yes('지금 시각과 같음(1분 이내)', t0 === now || Math.abs(parseInt(t0.replace(':', '')) - parseInt(now.replace(':', ''))) <= 1, `${t0} / ${now}`);

// 취소하면 지워짐
await page.evaluate(() => toggle(0));
ok('취소하면 시각도 지워짐', await at(0), undefined);

// 최소 → 완료로 올려도 처음 시각 유지
await page.evaluate(() => { toggleMin(0); const hs = loadHabits(); hs[0].at[todayStr()] = '06:05'; saveHabits(hs); });
await page.evaluate(() => toggle(0));
ok('최소 → 완료로 올려도 처음 시각 유지', await at(0), '06:05');

// 타임라인에서 지난 날짜 체크: 시각 안 남김
await page.evaluate(() => toggleHabitDate('h1', '2026-08-02'));
ok('지난 날짜 체크는 체크만', await page.evaluate(() => !!loadHabits()[1].checked['2026-08-02']), true);
ok('지난 날짜 체크엔 시각 없음', await at(1, '2026-08-02'), undefined);

// 타임라인에서 오늘 체크/해제
await page.evaluate(() => toggleHabitDate('h1', todayStr()));
yes('타임라인에서 오늘 체크하면 시각 남음', /^\d\d:\d\d$/.test(await at(1) || ''), await at(1));
await page.evaluate(() => toggleHabitDate('h1', todayStr()));
ok('타임라인에서 해제하면 지워짐', await at(1), undefined);

// 일정 연결 자동 체크
await page.evaluate(() => ensureHabitChecked('h1', todayStr()));
yes('일정 연결 자동 체크도 시각 남음', /^\d\d:\d\d$/.test(await at(1) || ''), await at(1));

if (errs.length) R.push({ n: 'pageerror', pass: false, got: errs.join(' | '), want: '없음' });
let bad = 0;
for (const r of R) {
  if (!r.pass) bad++;
  console.log((r.pass ? '  ✓ ' : '  ✗ ') + r.n +
    (r.pass ? '' : `\n      받음: ${JSON.stringify(r.got)}  기대: ${JSON.stringify(r.want)}`));
}
console.log(bad ? `\n${bad}개 실패` : '\n전부 통과');
await b.close();
process.exit(bad ? 1 : 0);
