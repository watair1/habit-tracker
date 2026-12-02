// 옆으로 쓸어서 탭 넘기기 — 넘어가야 할 때 넘어가고, 막아야 할 때 막히는지
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const ctx = await b.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 412, height: 860 }, hasTouch: true, isMobile: true });
await ctx.route('**/*', r => {
  const u = r.request().url();
  if (u.startsWith('file:')) return r.continue();
  if (/lucide/.test(u)) return r.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.lucide={createIcons(){}};' });
  if (/chart\.js|pretendard|firebase|gstatic/.test(u)) return r.fulfill({ status: 200, contentType: 'application/javascript', body: 'window.Chart=function(){this.destroy=function(){}};' });
  return r.fulfill({ status: 200, body: '' });
});
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', e => errs.push(e.message));
await page.addInitScript(() => {
  localStorage.setItem('ht_habits_v2', JSON.stringify([{ id: 'h0', name: '물', createdAt: '2026-09-01', checked: {}, category: '건강', timeSlot: '아침', freq: null, min: '' }]));
});
await page.goto(APP);
await page.waitForFunction(() => typeof window.gotoTab === 'function');
await page.waitForTimeout(300);

// 손가락 하나로 (x0,y0) → (x1,y1) 쓸기. target 은 손가락이 닿는 요소를 고르는 CSS 선택자
const swipe = (sel, dx, dy = 0, ms = 150, startX = 206, startY = 400) => page.evaluate(async ([sel, dx, dy, ms, startX, startY]) => {
  const t = sel ? document.querySelector(sel) : document.elementFromPoint(startX, startY);
  const r = t.getBoundingClientRect();
  const x0 = sel ? r.left + r.width / 2 : startX, y0 = sel ? r.top + r.height / 2 : startY;
  const mk = (x, y) => new Touch({ identifier: 1, target: t, clientX: x, clientY: y });
  t.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(x0, y0)], changedTouches: [mk(x0, y0)] }));
  // 진짜 손가락은 쓸면서 움직여요. 움직임 없이 오래 대고 있으면 습관 카드의 '길게 누르기'가 돼요.
  t.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, touches: [mk(x0 + dx / 2, y0 + dy / 2)], changedTouches: [mk(x0 + dx / 2, y0 + dy / 2)] }));
  await new Promise(r => setTimeout(r, ms));
  t.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [mk(x0 + dx, y0 + dy)], changedTouches: [mk(x0 + dx, y0 + dy)] }));
  t.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(x0 + dx, y0 + dy)] }));
  await new Promise(r => setTimeout(r, 60));
}, [sel, dx, dy, ms, startX, startY]).then(() => page.waitForTimeout(320));   // 넘어가는 움직임(0.28초)이 끝날 때까지
// 누른 채로 dx 만큼 끌어 두기 (손은 안 뗌) → 그 순간 화면을 봄
const hold = dx => page.evaluate(async dx => {
  const t = document.elementFromPoint(206, 400), mk = x => new Touch({ identifier: 2, target: t, clientX: x, clientY: 400 });
  t.dispatchEvent(new TouchEvent('touchstart', { bubbles: true, touches: [mk(206)], changedTouches: [mk(206)] }));
  for (let k = 1; k <= 4; k++) t.dispatchEvent(new TouchEvent('touchmove', { bubbles: true, cancelable: true, touches: [mk(206 + dx * k / 4)], changedTouches: [mk(206 + dx * k / 4)] }));
  window._holdT = t; window._holdX = 206 + dx;
}, dx);
const release = () => page.evaluate(async () => {
  const t = window._holdT, mk = x => new Touch({ identifier: 2, target: t, clientX: x, clientY: 400 });
  await new Promise(r => setTimeout(r, 300));               // 멈춘 채로 있다가 뗌 (휙 아님)
  t.dispatchEvent(new TouchEvent('touchend', { bubbles: true, touches: [], changedTouches: [mk(window._holdX)] }));
}).then(() => page.waitForTimeout(380));
const tx = sel => page.evaluate(sel => { const m = getComputedStyle(document.querySelector(sel)).transform; return m === 'none' ? 0 : Math.round(new DOMMatrix(m).m41); }, sel);
const tab = () => page.evaluate(() => document.querySelector('.tab.active').id);
const navOn = () => page.evaluate(() => [...document.querySelectorAll('#navbar .nav-btn')].findIndex(b => b.classList.contains('active')));

const R = [];
const ok = (n, got, want) => R.push({ n, pass: got === want, got, want });

ok('처음은 오늘 탭', await tab(), 'tab-today');
await swipe(null, -120);
ok('왼쪽으로 쓸면 다음 탭(하루)', await tab(), 'tab-day');
ok('탭바도 같이 옮겨감', await navOn(), 1);
ok('넘긴 뒤 탭이 제자리', await tx('#tab-day'), 0);
ok('넘긴 뒤 남은 흔적 없음', await page.evaluate(() => document.querySelectorAll('.sw-peek, .sw-ghost, .sw-drag').length), 0);
await swipe(null, 120);
ok('오른쪽으로 쓸면 이전 탭(오늘)', await tab(), 'tab-today');
await swipe(null, 120);
ok('맨 앞에서 오른쪽으로 쓸어도 그대로', await tab(), 'tab-today');
await swipe(null, -40);
ok('조금만 쓸면 안 넘어감', await tab(), 'tab-today');
await swipe(null, -90, 80);
ok('비스듬히(세로 스크롤 쪽) 쓸면 안 넘어감', await tab(), 'tab-today');
await swipe(null, -120, 0, 1200);
ok('천천히 조금만 끌면 안 넘어감', await tab(), 'tab-today');

// 손가락 따라 움직임 (사용자 12/2)
await hold(-100);
ok('미는 동안 지금 탭이 손가락 따라감', await tx('#tab-today'), -90);
ok('옆 탭(하루)이 옆에서 같이 들어옴', await page.evaluate(() => document.querySelector('#tab-day').classList.contains('sw-peek')), true);
ok('옆 탭은 바로 붙어 있음', Math.abs(await tx('#tab-day') - (412 - 90)) <= 2, true);
await release();
ok('1/3 안 되게 밀고 멈췄다 떼면 제자리', await tab(), 'tab-today');
ok('제자리로 돌아옴', await tx('#tab-today'), 0);
await hold(-200);
await release();
ok('1/3 넘게 밀면 천천히 떼도 넘어감', await tab(), 'tab-day');
await swipe(null, 120);
await hold(120);
ok('첫 탭에서 더 밀면 고무줄처럼 조금만', await tx('#tab-today'), Math.round(110 * 0.3));
await release();
ok('고무줄 놓으면 제자리', await tx('#tab-today'), 0);
ok('로딩 연출은 손가락 넘기기에선 안 나옴', await page.evaluate(() => { window._ldForce = true; return 1; }), 1);
await swipe(null, -120);
ok('손가락으로 넘기면 로딩 없음', await page.evaluate(() => !!document.querySelector('.ld-layer')), false);
await page.evaluate(() => { window._ldForce = false; });
await swipe(null, 120);
await swipe(null, -120, 0, 150, 10);
ok('화면 가장자리에서 시작하면 안 넘어감(뒤로 가기 제스처)', await tab(), 'tab-today');
await swipe('#new-habit', -120);
ok('입력칸 위에서는 안 넘어감', await tab(), 'tab-today');
await page.evaluate(() => openModal('add-modal'));
await swipe(null, -120);
ok('창이 열려 있으면 안 넘어감', await tab(), 'tab-today');
await page.evaluate(() => closeModal('add-modal'));
// 가로로 밀리는 칸 안에서는 안 넘어감
await page.evaluate(() => {
  const d = document.createElement('div'); d.id = 'hscroll';
  d.style.cssText = 'overflow-x:auto;width:200px;height:40px;white-space:nowrap';
  d.innerHTML = '<span style="display:inline-block;width:800px">긴 줄</span>';
  document.querySelector('#tab-today').prepend(d);
});
await swipe('#hscroll', -120);
ok('가로 스크롤 칸 안에서는 안 넘어감', await tab(), 'tab-today');
for (let i = 0; i < 8; i++) await swipe(null, -120, 0, 150, 206, 170);
ok('계속 쓸면 마지막 탭(분석)에서 멈춤', await tab(), 'tab-analysis');
ok('에러 없음', errs.join(' | '), '');

await b.close();
let bad = 0;
for (const r of R) { console.log(`${r.pass ? '✓' : '✗'} ${r.n}${r.pass ? '' : `  (받음 ${JSON.stringify(r.got)}, 원함 ${JSON.stringify(r.want)})`}`); if (!r.pass) bad++; }
console.log(bad ? `\n${bad}개 실패` : `\n전부 통과 (${R.length}개)`);
process.exit(bad ? 1 : 0);
