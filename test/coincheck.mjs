// 코인 (사용자 결정 12/1 · 만듦 12/4) — 하루 몫 · 숙성 · 최소 절반 · 힘든 습관 2배 · 장부 · 상한 · 다 하면 · 연속 · 주간
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const errs = [];

async function open(seed) {
  const ctx = await b.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 412, height: 860 } });
  await ctx.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.fulfill({ status: 200, body: '' }));
  const p = await ctx.newPage();
  p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(seed);
  await p.goto(APP);
  await p.waitForFunction(() => typeof window.awardHabitCoin === 'function');
  return p;
}
// 습관 6개: 5개는 20일 전에 만들고 지난 20일 중 16일 체크(성공률 80%), 1개는 오늘 만듦(숙성 전)
const seed = () => {
  const t = new Date(), ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const ago = n => { const d = new Date(t); d.setDate(d.getDate() - n); return ymd(d); };
  const mk = (id, created, skip) => { const c = {}; for (let n = 1; n <= 20; n++) if (n % 5 !== 0 && !skip) c[ago(n)] = true; return { id, name: id, createdAt: created, checked: c, paid: {}, category: '' }; };
  localStorage.setItem('ht_habits_v2', JSON.stringify([mk('a', ago(20)), mk('b', ago(20)), mk('c', ago(20)), mk('d', ago(20)), mk('hard', ago(20), true), mk('new', ago(0), true)]));
  localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 0, xpVer: 2 }));
};

{
  const p = await open(seed);
  const bal = () => p.evaluate(() => coinBalance());
  ok('처음엔 0', await bal(), 0);
  ok('켤 때는 코인 기록을 안 만듦 (빈 기기가 클라우드를 덮지 않게)', await p.evaluate(() => !!loadUser().coin), false);
  await p.evaluate(() => setCheck(0, true));
  ok('첫 코인을 받은 날이 시작일', await p.evaluate(() => loadUser().coin.since === todayStr()), true);
  ok('습관 하나 = 10 ÷ 습관 6개 = 1.7', await bal(), 1.7);
  await p.evaluate(() => setCheck(0, true));        // 같은 걸 또 누르면 취소
  ok('체크 풀어도 안 깎임', await bal(), 1.7);
  await p.evaluate(() => setCheck(0, true));
  ok('다시 체크해도 두 번 안 줌', await bal(), 1.7);
  await p.evaluate(() => setCheck(1, 'min'));
  ok('최소 버전은 절반 (+0.8)', await bal(), 2.5);
  await p.evaluate(() => setCheck(1, true));
  ok('최소 → 완료는 모자란 만큼만', await bal(), 3.4);
  await p.evaluate(() => setCheck(4, true));
  ok('힘든 습관(성공률 50% 미만)은 2배 (+3.3)', await bal(), 6.7);
  await p.evaluate(() => setCheck(5, true));
  ok('만든 지 3일 안 된 습관은 0', await bal(), 6.7);
  await p.evaluate(() => { setCheck(2, true); setCheck(3, true); });
  ok('다 하면 +5 (습관 몫 2개 + 5)', await bal(), 15.1);
  ok('성장 탭 가진 것 줄에 코인', await p.evaluate(() => { renderGrowth(); return document.querySelector('[data-k="owned-coin"]').textContent; }), '코인 15.1');
  ok('하루 상한 40', await p.evaluate(() => { const u = loadUser(), c = coinState(u); const g = coinGiveDaily(c, todayStr(), 100); return [g, c.day[todayStr()]]; }), [24.9, 40]);
}

// 연속 7일 → +20 (상한 밖)
{
  const p = await open(() => {
    const t = new Date(), ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const ago = n => { const d = new Date(t); d.setDate(d.getDate() - n); return ymd(d); };
    const c = {}; for (let n = 1; n <= 6; n++) c[ago(n)] = true;
    localStorage.setItem('ht_habits_v2', JSON.stringify([{ id: 's', name: '독서', createdAt: ago(10), checked: c, paid: {}, category: '' }]));
    localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 0, xpVer: 2 }));
  });
  await p.evaluate(() => setCheck(0, true));
  ok('7일 연속 +20 · 다 하면 +5 · 몫 2 (습관 1개 → 5로 나눔)', await p.evaluate(() => coinBalance()), 27);
  ok('연속 보너스는 기록에 남음', await p.evaluate(() => loadUser().coin.log[0].why), "'독서' 7일 연속");
}

// 끝난 주: 80% 이상 +15, 30% 미만이면 절반 · 시작 전 주는 안 셈 · 한 번만
{
  const p = await open(seed);
  const res = await p.evaluate(() => {
    const cur = weekStartOf(todayStr()), w1 = addDaysStr(cur, -14), w2 = addDaysStr(cur, -7);
    const habits = loadHabits().slice(0, 1);
    habits[0].createdAt = addDaysStr(w1, -30); habits[0].checked = {};
    for (let i = 0; i < 7; i++) habits[0].checked[addDaysStr(w1, i)] = true;      // 첫 주 100%
    habits[0].checked[addDaysStr(w2, 0)] = true;                                  // 둘째 주 1/7 = 14%
    saveHabits(habits);
    const u = loadUser(); u.coin = { since: w1, bal: 100 }; saveUser(u);
    settleCoinWeeks();
    const a = loadUser().coin;
    settleCoinWeeks();
    const b2 = loadUser().coin;
    const u2 = loadUser(); u2.coin = { since: addDaysStr(w1, 1), bal: 10 }; saveUser(u2);   // 첫 주 중간부터 시작했다면 첫 주는 안 셈
    settleCoinWeeks();
    return { w1: a.week[w1], w2: a.week[w2], bal: a.bal, again: b2.bal, late: loadUser().coin.week[w1] || '안 셈' };
  });
  ok('첫 주 100% → 좋음', res.w1, 'good');
  ok('둘째 주 14% → 절반', res.w2, 'half');
  ok('100 + 15 → 절반 = 57.5', res.bal, 57.5);
  ok('두 번 정산해도 그대로', res.again, 57.5);
  ok('코인 시작 전에 걸친 주는 안 셈', res.late, '안 셈');
}

if (errs.length) R.push({ n: 'pageerror', pass: false, got: errs.join(' | '), want: '없음' });
let bad = 0;
for (const r of R) {
  if (!r.pass) bad++;
  console.log((r.pass ? '  ✓ ' : '  ✗ ') + r.n + (r.pass ? '' : `\n      받음: ${JSON.stringify(r.got)}  기대: ${JSON.stringify(r.want)}`));
}
console.log(bad ? `\n${bad}개 실패` : '\n전부 통과');
await b.close();
process.exit(bad ? 1 : 0);
