// 동기부여 — 습관 쪼개기, 현실적인 목표 안내, 습관 보상, 실천 항목 마감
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
  const ymd = d => d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
  const c = {}; for (let i = 1; i <= 28; i++) if (i % 3 === 0) c[day(i)] = true;   // 4주에 9번 ≈ 주 2.25회
  localStorage.setItem('ht_habits_v2', JSON.stringify([
    { id: 'old', name: '달리기', createdAt: day(60), checked: c, category: '건강', timeSlot: '아침', freq: { type: 'daily' } },
  ]));
  localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 0 }));
});
await page.goto(APP);
await page.waitForFunction(() => typeof window.paintFreqHint === 'function');

const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });

// ── 현실적인 목표 안내 ──
await page.evaluate(() => editHabit(0));
const hint = await page.textContent('#m-freq-hint');
yes('매일인데 주 2회쯤 하고 있으면 낮추라고 안내', /최근 주 2\.\d회 · 주 3회부터가 현실적/.test(hint), hint);
await page.selectOption('#m-freq', 'weekly'); await page.fill('#m-freq-times', '3'); await page.dispatchEvent('#m-freq-times', 'input');
yes('주 3회로 바꾸면 해낼 만하다고', /해낼 만한 목표/.test(await page.textContent('#m-freq-hint')), await page.textContent('#m-freq-hint'));
await page.evaluate(() => closeModal('add-modal'));
await page.evaluate(() => openAddModal());
yes('새 습관은 다른 습관 평균', /다른 습관 평균 성공률 \d+%/.test(await page.textContent('#m-freq-hint')), await page.textContent('#m-freq-hint'));

// ── 쪼개기 + 보상으로 새 습관 ──
await page.fill('#m-name', '운동');
await page.fill('#m-steps', '운동복 입기\n\n현관 나가기\n10분 걷기');
await page.fill('#m-reward', '좋아하는 영상 한 편');
await page.evaluate(() => addHabit());
const h = await page.evaluate(() => loadHabits().find(x => x.name === '운동'));
ok('단계 3개 저장 (빈 줄 무시)', h.steps, ['운동복 입기', '현관 나가기', '10분 걷기']);
ok('보상 저장', h.reward, '좋아하는 영상 한 편');
const idx = await page.evaluate(() => loadHabits().findIndex(x => x.name === '운동'));
yes('습관 줄에 단계 0/3', (await page.textContent('#habit-list')).includes('단계 0/3'));
await page.click('.badge.bstep');
ok('누르면 단계 체크가 펼쳐짐', await page.locator('.step-row').count(), 3);
await page.locator('.step-row input').nth(0).check();
await page.locator('.step-row input').nth(1).check();
ok('두 단계 체크해도 아직 완료 아님', await page.evaluate(i => !!loadHabits()[i].checked[todayStr()], idx), false);
yes('배지가 2/3', (await page.textContent('#habit-list')).includes('단계 2/3'));
await page.locator('.step-row input').nth(2).click();   // 완료되면 줄이 다시 그려져서 check() 는 못 기다려요
ok('다 체크하면 습관 완료', await page.evaluate(i => loadHabits()[i].checked[todayStr()], idx), true);
yes('완료하면 XP', await page.evaluate(() => loadUser().xp) > 0);
ok('약속한 보상 팝업', await page.evaluate(() => $('reward-popup').classList.contains('show') && $('reward-text').textContent), '좋아하는 영상 한 편');
ok('팝업 아래 줄은 습관 이름', await page.textContent('#reward-sub'), '운동 완료');

// 고쳐 열면 단계 · 보상이 그대로
await page.evaluate(i => editHabit(i), idx);
ok('수정 창에 단계', await page.inputValue('#m-steps'), '운동복 입기\n현관 나가기\n10분 걷기');
await page.fill('#m-steps', ''); await page.fill('#m-reward', '');
await page.evaluate(() => addHabit());
const h2 = await page.evaluate(i => loadHabits()[i], idx);
ok('비우면 단계 · 보상 지워짐', 'steps' in h2 || 'reward' in h2, false);

// ── 실천 항목 마감 ──
await page.evaluate(() => switchTab('goals'));
await page.fill('#todo-input', '마감 없는 일'); await page.selectOption('#todo-due', ''); await page.click('#tab-goals .add-bar button');
await page.fill('#todo-input', '오늘 할 일');   await page.selectOption('#todo-due', '0'); await page.click('#tab-goals .add-bar button');
await page.fill('#todo-input', '3일 안에');     await page.selectOption('#todo-due', '2'); await page.click('#tab-goals .add-bar button');
const list = await page.evaluate(() => [...$('todo-list').children].map(r => r.textContent.replace(/\s+/g, ' ').trim()));
ok('마감 가까운 순', list.map(x => x.split(' ')[0] + ' ' + x.split(' ')[1]), ['오늘 할', '3일 안에', '마감 없는']);
yes('오늘까지 표시', list[0].includes('오늘까지'), list[0]);
yes('D-2 표시', list[1].includes('D-2'), list[1]);
ok('마감 없는 건 표시 없음', /D-|오늘까지|지남/.test(list[2]), false);
ok('처음 기본값은 오늘 안에', await page.evaluate(() => $('todo-due').querySelector('option[selected]').value), '0');
await page.evaluate(() => { const t = loadTodos(); t.find(x => x.text === '3일 안에').due = addDaysStr(todayStr(), -1); saveTodos(t); renderTodos(); });
yes('지난 건 n일 지남', (await page.textContent('#todo-list')).includes('1일 지남'));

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
