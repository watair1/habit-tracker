// 레벨업 뒤 풀리는 연출 (A+B, 사용자 12/2) — 레벨업 화면의 내 기록 칸 · 확인 → 성장 탭 그 자리 · Skip
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });
const errs = [];

// Lv.5 끝자락(1490 XP). 최근 10일 중 7일 체크. lvAt 는 있을 수도 없을 수도
async function open(withLvAt) {
  const ctx = await b.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 412, height: 860 } });
  await ctx.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.fulfill({ status: 200, body: '' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  await page.addInitScript(withLvAt => {
    const t = new Date(), ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const ago = n => { const d = new Date(t); d.setDate(d.getDate() - n); return ymd(d); };
    const checked = {}; [1, 2, 3, 5, 6, 8, 9].forEach(n => checked[ago(n)] = true);
    localStorage.setItem('ht_habits_v2', JSON.stringify([{ id: 'h1', name: '책 20쪽', createdAt: ago(40), checked, paid: {}, category: '' }]));
    const u = { xp: 1490, achievements: [], totalChecks: 7, xpVer: 2, restPass: 2 };
    if (withLvAt) u.lvAt = { 5: ago(12) };
    localStorage.setItem('ht_user_v2', JSON.stringify(u));
  }, withLvAt);
  await page.goto(APP);
  await page.waitForFunction(() => typeof window.lvsConfirm === 'function');
  return page;
}
const levelUp = async p => { await p.evaluate(() => addXP(20)); await p.waitForSelector('#lvscreen.open', { timeout: 6000 }); await p.waitForTimeout(300); };

// 1) 끝까지 보기
{
  const p = await open(true);
  await levelUp(p);
  ok('Lv.6 이 됨', await p.evaluate(() => lvInfo(loadUser().xp).lv), 6);
  ok('레벨에 오른 날 저장', await p.evaluate(() => loadUser().lvAt[6] === todayStr()), true);
  ok('이번 레벨 기록 칸 = Lv.5 오른 날부터 오늘까지', await p.locator('#lvs-rec .lvs-grid i').count(), 13);
  ok('체크한 날 칸', await p.locator('#lvs-rec i[data-done="1"]').count(), 7);
  yes('문구: 이번 레벨 동안 · 체크한 날 7일', (await p.textContent('#lvs-rec small')).includes('이번 레벨 동안 · 체크한 날 7일'));
  await p.click('#lvs-ok');
  await p.waitForTimeout(250);
  ok('확인 → 성장 탭', await p.evaluate(() => document.querySelector('.tab.active').id), 'tab-growth');
  yes('연출 층이 뜸', await p.evaluate(() => !!document.querySelector('.unl-fx .ufx-ball')));
  ok('기록 칸 7개가 날아갈 준비', await p.locator('.unl-fx .ufx-cell').count(), 7);
  ok('아래쪽 Skip 글씨', await p.textContent('.unl-skip'), 'Skip');
  ok('일부러 보여주는 로딩은 안 나옴', await p.evaluate(() => !!document.querySelector('.ld-layer')), false);
  await p.waitForTimeout(3600);
  ok('끝나면 연출 층 사라짐', await p.evaluate(() => !!document.querySelector('.unl-fx, .unl-skip')), false);
  yes('새 탭바 칸에 새로 열림', await p.evaluate(() => document.querySelector('[data-k="nav-bulge"]').classList.contains('lv-new')));
  yes('같이 열린 AI 아이콘에도 표시', await p.evaluate(() => document.querySelector('[data-k="ai-orbit"]').classList.contains('lv-new')));
  yes('쉬는 날 패스 자리에도 표시', await p.evaluate(() => document.querySelector('[data-k="owned-rest"]').classList.contains('lv-new')));
  ok('가진 것 줄에 패스 수', await p.textContent('[data-k="owned-rest"]'), '쉬는 날 패스 3개');
  ok('새 칸이 보임', await p.evaluate(() => getComputedStyle(document.querySelector('[data-k="nav-bulge"]')).visibility), 'visible');
}

// 2) Skip 누르면 바로 끝 · 레벨 오른 날 기록이 없으면 최근 4주
{
  const p = await open(false);
  await levelUp(p);
  ok('기록 없으면 최근 4주 칸', await p.locator('#lvs-rec .lvs-grid i').count(), 28);
  yes('문구: 최근 4주', (await p.textContent('#lvs-rec small')).startsWith('최근 4주'));
  await p.click('#lvs-ok');
  await p.waitForTimeout(300);
  await p.click('.unl-skip');
  await p.waitForTimeout(100);
  ok('Skip → 연출 바로 끝', await p.evaluate(() => !!document.querySelector('.unl-fx, .unl-skip')), false);
  yes('Skip 해도 새로 열림 표시', await p.evaluate(() => document.querySelector('[data-k="nav-bulge"]').classList.contains('lv-new')));
  ok('Skip 해도 칸이 보임', await p.evaluate(() => getComputedStyle(document.querySelector('[data-k="nav-bulge"]')).visibility), 'visible');
  ok('성장 탭에 그대로', await p.evaluate(() => document.querySelector('.tab.active').id), 'tab-growth');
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
