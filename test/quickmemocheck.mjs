// 펜 버튼 메모 · 앱 아이콘 바로가기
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
const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });
const errs = [];

const page = await ctx.newPage();
page.on('pageerror', e => errs.push(e.message));
await page.goto(APP);
await page.waitForFunction(() => typeof window.openQuickMemo === 'function');
const open = () => page.evaluate(() => $('quick-memo-modal').classList.contains('open'));

// 다른 탭에서도 펜 버튼이 보이고 열림
await page.evaluate(() => switchTab('stats'));
yes('통계 탭에서도 펜 버튼이 보임', await page.isVisible('#qm-btn'));
await page.click('#qm-btn');
ok('누르면 메모 창이 열림', await open(), true);
ok('입력칸에 바로 초점', await page.evaluate(() => document.activeElement && document.activeElement.id), 'qm-input');

// 빈 채로 Enter: 저장 안 되고 그대로
await page.keyboard.press('Enter');
ok('빈 채로 Enter 는 저장 안 함', await page.evaluate(() => loadMemos().length), 0);
ok('빈 채로 Enter 면 창 유지', await open(), true);

// Shift+Enter 는 줄바꿈, Enter 는 저장
await page.keyboard.type('첫 줄');
await page.keyboard.press('Shift+Enter');
await page.keyboard.type('둘째 줄 #생각');
await page.keyboard.press('Enter');
const m = await page.evaluate(() => loadMemos()[0]);
ok('Enter 로 저장', m && m.content, '첫 줄\n둘째 줄 #생각');
ok('태그도 뽑힘', m && m.tags, ['생각']);
ok('저장하면 창 닫힘', await open(), false);
ok('입력칸 비워짐', await page.evaluate(() => $('qm-input').value), '');
ok('보던 탭 그대로', await page.evaluate(() => document.querySelector('.tab-content.active, .tab.active, [id^="tab-"].active')?.id || ''), 'tab-stats');

// 오늘 탭 입력칸도 같은 저장을 씀
await page.evaluate(() => switchTab('today'));
await page.fill('#quick-memo-input', '오늘 탭에서');
await page.press('#quick-memo-input', 'Enter');
ok('오늘 탭 입력칸도 그대로 동작', await page.evaluate(() => loadMemos()[0].content), '오늘 탭에서');
yes('목록에 둘 다 보임', await page.evaluate(() => $('memo-list').textContent.includes('첫 줄') && $('memo-list').textContent.includes('오늘 탭에서')));

// 매니페스트 바로가기
const man = await page.evaluate(async () => (await fetch($('pwa-manifest').href)).json());
ok('바로가기 2개', (man.shortcuts || []).map(s => s.short_name), ['메모', '오늘']);
yes('바로가기 주소는 절대 주소', (man.shortcuts || []).every(s => /^(file|https?):/.test(s.url) && s.url.includes('?go=')), man.shortcuts && man.shortcuts[0].url);

// ?go=memo 로 들어오면 메모 창이 열리고 주소에서 지워짐
const p2 = await ctx.newPage();
p2.on('pageerror', e => errs.push(e.message));
await p2.goto(APP + '?go=memo');
await p2.waitForFunction(() => typeof window.openQuickMemo === 'function');
await p2.waitForTimeout(300);
ok('?go=memo 면 메모 창이 열림', await p2.evaluate(() => $('quick-memo-modal').classList.contains('open')), true);
ok('주소에서 ?go 지움', await p2.evaluate(() => location.search), '');

// 지난 탭 기억보다 바로가기가 먼저
const p3 = await ctx.newPage();
p3.on('pageerror', e => errs.push(e.message));
await p3.addInitScript(() => localStorage.setItem('ht_lasttab_v1', JSON.stringify({ tab: 'stats', at: Date.now() })));
await p3.goto(APP + '?go=today');
await p3.waitForFunction(() => typeof window.openQuickMemo === 'function');
await p3.waitForTimeout(300);
ok('?go=today 면 오늘 탭', await p3.evaluate(() => $('tab-today').classList.contains('active')), true);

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
