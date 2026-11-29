// 보통 앱에 있는 편의 기능 — 뒤로가기 · 바깥 · Esc · 끌어서 닫기, 되돌리기, 길게 눌러 메뉴, 탭 다시 눌러 맨 위로, 한글 Enter
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const ctx = await b.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 412, height: 800 }, hasTouch: true });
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
const asked = [];
page.on('dialog', d => { asked.push(d.message()); d.accept(); });     // "삭제할까요?" 는 확인
await page.addInitScript(() => {
  if (!location.href.startsWith('file:')) return;     // about:blank 에선 저장소를 못 써요
  localStorage.setItem('ht_habits_v2', JSON.stringify([
    { id: 'h0', name: '독서', createdAt: '2026-08-01', checked: {}, category: '학습', timeSlot: '아침', min: '한 쪽' },
    { id: 'h1', name: '운동', createdAt: '2026-08-01', checked: {}, category: '건강', timeSlot: '저녁' },
  ]));
  localStorage.setItem('ht_memos_v1', JSON.stringify([{ id: 'm1', title: '메모', content: '메모', tags: [], createdAt: '2026-11-01', updatedAt: '2026-11-01', importance: 1, appendix: [] }]));
});
await page.goto('about:blank');
await page.goto(APP);
await page.waitForFunction(() => typeof window.withUndo === 'function');

const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });
const isOpen = id => page.evaluate(id => $(id).classList.contains('open'), id);
const wait = ms => page.waitForTimeout(ms);

// ── 뒤로가기로 창 닫기 ──
await page.click('#qm-btn');
ok('창 열림', await isOpen('quick-memo-modal'), true);
await page.goBack().catch(() => {}); await wait(250);
ok('뒤로가기 누르면 창만 닫힘', await isOpen('quick-memo-modal'), false);
yes('앱은 그대로', await page.evaluate(() => typeof window.withUndo === 'function'));
// 창 두 개 겹쳐 열기 → 뒤로가기 한 번에 위 창만
await page.evaluate(() => { openModal('search-modal'); openModal('quick-memo-modal'); });
await page.goBack().catch(() => {}); await wait(250);
ok('위 창만 닫힘', [await isOpen('quick-memo-modal'), await isOpen('search-modal')], [false, true]);
await page.goBack().catch(() => {}); await wait(250);
ok('한 번 더 누르면 아래 창도', await isOpen('search-modal'), false);
// 코드로 닫은 뒤엔 뒤로가기가 엉뚱한 창을 안 닫음
await page.click('#qm-btn'); await page.evaluate(() => closeModal('quick-memo-modal')); await wait(250);
ok('코드로 닫으면 쌓인 기록도 정리', await page.evaluate(() => _ovStack.length), 0);

// ── 바깥 · Esc ──
await page.click('#qm-btn');
await page.mouse.click(200, 60); await wait(100);
ok('바깥 누르면 닫힘', await isOpen('quick-memo-modal'), false);
await page.click('#qm-btn');
await page.keyboard.press('Escape'); await wait(100);
ok('Esc 로 닫힘', await isOpen('quick-memo-modal'), false);

// ── 아래로 끌어서 닫기 ──
await page.click('#qm-btn'); await wait(350);
const drag = async (dist) => page.evaluate(dist => {
  const s = $('quick-memo-modal').querySelector('.sheet'), r = s.getBoundingClientRect();
  const t = (y) => new Touch({ identifier: 1, target: s.querySelector('.sheet-title'), clientX: r.left + 50, clientY: y });
  const fire = (type, y) => s.querySelector('.sheet-title').dispatchEvent(new TouchEvent(type, { bubbles: true, touches: type === 'touchend' ? [] : [t(y)], changedTouches: [t(y)] }));
  fire('touchstart', r.top + 20);
  for (let k = 1; k <= 6; k++) fire('touchmove', r.top + 20 + dist * k / 6);
  return new Promise(res => setTimeout(() => { fire('touchend', r.top + 20 + dist); res(); }, 400));
}, dist);
await drag(40); await wait(300);
ok('조금 끌면 그대로', await isOpen('quick-memo-modal'), true);
await drag(180); await wait(400);
ok('많이 끌면 닫힘', await isOpen('quick-memo-modal'), false);

// ── 한글 조합 중 Enter 는 저장 안 함 ──
await page.click('#qm-btn');
await page.fill('#qm-input', '가나다');
await page.evaluate(() => $('qm-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true })));
ok('조합 중 Enter 는 무시', await page.evaluate(() => loadMemos().length), 1);
await page.evaluate(() => $('qm-input').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })));
ok('조합 끝난 Enter 는 저장', await page.evaluate(() => loadMemos().length), 2);

// ── 지우면 되돌리기 ──
await page.evaluate(() => delHabit(loadHabits().findIndex(h => h.name === '운동')));
yes('"삭제할까요?" 물어봄', asked.some(m => m.includes('운동') && m.includes('삭제할까요')), asked);
ok('확인하면 지움', await page.evaluate(() => loadHabits().map(h => h.name)), ['독서']);
yes('되돌리기 막대가 뜸', await page.evaluate(() => $('undo-bar').classList.contains('show') && $('undo-label').textContent.includes('운동')));
await page.click('#undo-bar button');
ok('되돌리면 다시 생김', await page.evaluate(() => loadHabits().map(h => h.name).sort()), ['독서', '운동']);
yes('되돌리면 목록에도', (await page.textContent('#habit-list')).includes('운동'));
await page.evaluate(() => { currentMemoId = 'm1'; openModal('memo-modal'); deleteMemoModal(); });
ok('메모 지움', await page.evaluate(() => loadMemos().some(m => m.id === 'm1')), false);
await page.evaluate(() => undoLast());
ok('메모 되돌림', await page.evaluate(() => loadMemos().some(m => m.id === 'm1')), true);
await page.evaluate(() => delHabit(0));
await page.evaluate(() => _undo.commit());
ok('시간 지나면 막대 사라짐', await page.evaluate(() => $('undo-bar').classList.contains('show')), false);

// ── 길게 눌러 메뉴 ──
await page.evaluate(() => { const hs = loadHabits(); hs.push({ id: 'h9', name: '물', createdAt: '2026-08-01', checked: {}, category: '', timeSlot: '아침', min: '한 컵' }); saveHabits(hs); render(); });
await page.click('#habit-list .habit-card:has-text("물") .habit-name', { button: 'right' });
ok('오른쪽 클릭(길게 누르기)으로 메뉴', await isOpen('habit-menu-modal'), true);
yes('메뉴에 최소 버전', await page.isVisible('#hm-min'));
await page.click('#hm-min');
yes('메뉴에서 최소 버전 체크', await page.evaluate(() => loadHabits().some(h => h.checked[todayStr()] === 'min')));
yes('습관 줄 삭제 버튼은 그대로', await page.locator('#habit-list .icon-btn.del').count() > 0);
await page.evaluate(() => editHabit(0));
yes('수정 창에 삭제 버튼', await page.isVisible('#m-del'));
await page.evaluate(() => closeModal('add-modal'));
await page.evaluate(() => openAddModal());
ok('새 습관 창엔 삭제 버튼 없음', await page.isVisible('#m-del'), false);
await page.evaluate(() => closeModal('add-modal'));

// ── 지금 탭 다시 누르면 맨 위로 ──
await page.evaluate(() => window.scrollTo(0, 600)); await wait(100);
await page.click('.nav-btn.active'); await wait(700);
ok('맨 위로', await page.evaluate(() => Math.round(scrollY)), 0);
yes('탭은 그대로', await page.evaluate(() => $('tab-today').classList.contains('active')));

// ── 창이 없을 때 뒤로가기: 두 번 눌러야 종료 ──
await page.evaluate(() => { while (_ovStack.length) closeOverlay(_ovStack[_ovStack.length - 1]); });
await wait(300);
await page.evaluate(() => history.back()); await wait(300);
yes('한 번 누르면 "한 번 더 누르면 종료"', page.url().startsWith('file:') && (await page.textContent('#toast')).includes('한 번 더 누르면 종료'));
await page.evaluate(() => history.back()); await wait(500);
ok('2초 안에 또 누르면 앱을 나감', page.url(), 'about:blank');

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
