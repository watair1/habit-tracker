// 성장 예측: 계산 vs AI (사용자 12/2 '(가)') — AI 숫자 저장 · 표시 · 기한 지나면 실제와 맞춰 보기
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });
const errs = [];
let sent = null;

const ctx = await b.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 412, height: 860 } });
await ctx.route('**/*', r => {
  const u = r.request().url();
  if (u.startsWith('file:')) return r.continue();
  if (/onrender\.com|localhost:3000/.test(u)) {
    if (r.request().method() === 'GET') return r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true,"hasKey":true}' });
    sent = JSON.parse(r.request().postData() || '{}');
    return r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({
      outlook: '이대로면 괜찮아요.', risks: [], keep: [], focus: '', cheer: '', bet: null,
      numbers: { m3: 70, y1: 150, why: '주말마다 빠지는 흐름이 있어서 계산보다 낮게 봤어요.' } }) });
  }
  if (/chart\.js|lucide|pretendard|firebase|gstatic/.test(u))
    return r.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.Chart=function(){this.destroy=function(){}};window.lucide={createIcons(){}};' });
  return r.fulfill({ status: 200, body: '' });
});
const p = await ctx.newPage();
p.on('pageerror', e => errs.push(e.message));
await p.addInitScript(() => {
  const t = new Date(), ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const ago = n => { const d = new Date(t); d.setDate(d.getDate() - n); return ymd(d); };
  const c = {}; for (let n = 1; n <= 30; n++) if (n % 3) c[ago(n)] = true;   // 30일 중 20일
  localStorage.setItem('ht_habits_v2', JSON.stringify([{ id: 'h1', name: '책', createdAt: ago(30), checked: c, paid: {}, category: '' }]));
  localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 20, xpVer: 2 }));
  // 100일 전에 걸어 둔 AI 예측 (3개월 기한이 지남) — 채점이 보이는지
  localStorage.setItem('ht_forecast_v1', JSON.stringify({ bets: [], nums: [{ madeAt: ago(100), now: 0, m3: 15, y1: 60, cm3: 40, cy1: 120, why: '' }] }));
  localStorage.setItem('ht_apikey_v1', JSON.stringify('sk-ant-옛날키'));
});
await p.goto(APP);
await p.waitForFunction(() => typeof window.requestGrowthForecast === 'function');

ok('남아 있던 내 API 키는 지워짐', await p.evaluate(() => localStorage.getItem('ht_apikey_v1')), null);
ok('분석 탭에 키 입력칸 없음', await p.evaluate(() => !!document.getElementById('ai-key-input')), false);

await p.evaluate(() => gotoTab('goals'));
await p.waitForTimeout(200);
const text = () => p.textContent('#pred-content');
yes('계산 숫자에 "계산" 표시', (await text()).includes('3개월 예상 완료 · 계산'));
yes('기한 지난 예측은 실제와 나란히', (await text()).includes('계산 40 · AI 15 · 실제 14'), await text());
yes('어느 쪽이 더 가까운지', (await text()).includes('AI 쪽이 더 가까움'));
ok('3개월 지난 옛 예측은 지금 예측처럼 안 보임', (await text()).includes('3개월 · AI'), false);

await p.evaluate(() => requestGrowthForecast());
await p.waitForTimeout(600);
ok('서버에 계산 숫자를 같이 보냄', sent && sent.calc && Object.keys(sent.calc).sort(), ['m3', 'now', 'y1']);
ok('지금 누적은 실제 체크 수', sent && sent.calc.now, 20);
yes('AI 3개월 숫자가 보임', (await text()).includes('70') && (await text()).includes('3개월 · AI'), await text());
yes('AI 가 다르게 본 이유', (await text()).includes('주말마다 빠지는 흐름'));
ok('예측이 날짜와 함께 저장', await p.evaluate(() => { const n = loadForecast().nums; const x = n[n.length - 1]; return [x.madeAt === todayStr(), x.m3, x.y1, x.now]; }), [true, 70, 150, 20]);

if (errs.length) R.push({ n: 'pageerror', pass: false, got: errs.join(' | '), want: '없음' });
let bad = 0;
for (const r of R) {
  if (!r.pass) bad++;
  console.log((r.pass ? '  ✓ ' : '  ✗ ') + r.n + (r.pass ? '' : `\n      받음: ${JSON.stringify(r.got)}  기대: ${JSON.stringify(r.want)}`));
}
console.log(bad ? `\n${bad}개 실패` : '\n전부 통과');
await b.close();
process.exit(bad ? 1 : 0);
