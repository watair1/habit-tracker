// 레벨로 열리는 것 — 쉬는 날 패스 · AI 하루 횟수 · 노력 잠금 · 레벨업 화면에 표시
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });
const errs = [];
let aiHits = 0;

async function open(seed) {
  const ctx = await b.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 412, height: 800 } });
  await ctx.route('**/*', r => {
    const u = r.request().url();
    if (u.startsWith('file:')) return r.continue();
    if (/onrender\.com|localhost:3000/.test(u)) {
      if (r.request().method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"hasKey":true,"provider":"claude"}' });
      aiHits++;
      return r.fulfill({ status: 200, contentType: 'application/json', body: '{"reply":"네","actions":[]}' });
    }
    if (/chart\.js|lucide|pretendard|firebase|gstatic/.test(u))
      return r.fulfill({ status: 200, contentType: 'application/javascript',
        body: 'window.Chart=function(){this.destroy=function(){}};window.lucide={createIcons(){}};' });
    return r.fulfill({ status: 200, body: '' });
  });
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript(seed);
  await page.goto(APP);
  await page.waitForFunction(() => typeof window.useRestPass === 'function');
  return page;
}

// ── 쉬는 날 패스 ──────────────────────────────────────
{
  const p = await open(() => {
    const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
    const c = {}; for (let i = 2; i <= 6; i++) c[day(i)] = true;        // 2~6일 전 연속, 어제 놓침
    localStorage.setItem('ht_habits_v2', JSON.stringify([
      { id: 'a', name: '독서', createdAt: day(10), checked: c, category: '', timeSlot: '아침', freq: { type: 'daily' } },
      { id: 'w', name: '운동', createdAt: day(30), checked: {}, category: '', timeSlot: '아침', freq: { type: 'weekly', times: 3 } },
    ]));
    localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 260, achievements: [], totalChecks: 0, xpVer: 2, restPass: 2 }));
  });
  ok('어제 놓쳐서 연속 0', await p.evaluate(() => streakCount(loadHabits()[0])), 0);
  const rate0 = await p.evaluate(() => successRate(loadHabits()[0]));
  yes('회복 카드에 쉬는 날 패스 버튼', (await p.textContent('#recovery-box')).includes('쉬는 날 패스 (2)'));
  yes('오늘 탭 레벨 바에 패스 개수', (await p.textContent('#tlv-left')).includes('쉬는 날 패스 2'));
  await p.evaluate(() => useRestPass(0));
  ok('어제가 쉬는 날이 됨', await p.evaluate(() => Object.keys(loadHabits()[0].rest)), [await p.evaluate(() => addDaysStr(todayStr(), -1))]);
  ok('연속 기록이 이어짐 (쉬는 날은 안 셈: 5일)', await p.evaluate(() => streakCount(loadHabits()[0])), 5);
  ok('패스 하나 씀', await p.evaluate(() => loadUser().restPass), 1);
  yes('쉬는 날은 성공률에서 빠짐 (올라감)', await p.evaluate(() => successRate(loadHabits()[0])) > rate0, rate0);
  ok('체크한 걸로 세지 않음', await p.evaluate(() => !!loadHabits()[0].checked[addDaysStr(todayStr(), -1)]), false);
  ok('주 N회 습관엔 못 씀', await p.evaluate(() => restableDay(loadHabits()[1])), null);
  await p.evaluate(() => { const u = loadUser(); u.restPass = 0; saveUser(u); useRestPass(0); });
  yes('패스 없으면 안내', (await p.textContent('#toast')).includes('패스가 없어요'));

  // 레벨업하면 패스 +1, AI 횟수 늘어남, 레벨업 화면에 같이 나옴
  await p.evaluate(() => { const u = loadUser(); u.xp = 495; saveUser(u); addXP(10); });   // Lv.3 → Lv.4
  ok('레벨업하면 패스 +1', await p.evaluate(() => loadUser().restPass), 1);
  await p.waitForTimeout(3500);
  const list = await p.textContent('#lvs-list');
  yes('레벨업 화면에 쉬는 날 패스', list.includes('쉬는 날 패스') && list.includes('+1'), list);
  yes('레벨업 화면에 AI 횟수', list.includes('하루 20번 → 25번'), list);
  await p.evaluate(() => { const u = loadUser(); u.restPass = 5; u.xp = 895; saveUser(u); addXP(10); });
  ok('최대 5개', await p.evaluate(() => loadUser().restPass), 5);
}

// ── AI 하루 횟수 · 노력 잠금 ─────────────────────────────
{
  const p = await open(() => {
    localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 0, xpVer: 2, aiEffort: 'high' }));
  });
  ok('Lv.1 은 하루 10번', await p.evaluate(() => aiDailyLimit(lvInfo(loadUser().xp).lv)), 10);
  ok('Lv.1 에선 깊게가 안 열려 빠르게로', await p.evaluate(() => agentEffort()), 'low');
  await p.evaluate(() => { setAgentEffort('high'); });
  yes('잠긴 건 못 고름', (await p.textContent('#toast')).includes('Lv.5에서 열려요'));
  const before = aiHits;
  const res = await p.evaluate(async () => { const out = []; for (let i = 0; i < 12; i++) { try { await aiCall('/api/day-agent', { message: 'x' }); out.push('ok'); } catch (e) { out.push(e.message); } } return out; });
  ok('10번까지 됨', res.filter(x => x === 'ok').length, 10);
  yes('11번째부터 막힘', /오늘 AI 10번 다 씀/.test(res[10]), res[10]);
  ok('막힌 건 서버에 안 감', aiHits - before, 10);
  ok('오늘 쓴 횟수', await p.evaluate(() => aiUsedToday()), 10);
  await p.evaluate(() => { const u = loadUser(); u.xp = 900; saveUser(u); });   // Lv.5
  ok('Lv.5 는 깊게 열림', await p.evaluate(() => { setAgentEffort('high'); return agentEffort(); }), 'high');
}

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
