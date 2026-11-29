// 분야 — 습관 카테고리를 주간 계획 분야 목록으로 합친 것
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });
const errs = [];

async function fresh(seed) {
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
  page.on('pageerror', e => errs.push(e.message));
  if (seed) await page.addInitScript(seed);
  await page.goto(APP);
  await page.waitForFunction(() => typeof window.fieldNames === 'function');
  return page;
}
const opts = p => p.evaluate(() => [...$('m-cat').options].map(o => o.value));

// ── 처음 쓰는 사람: 기본 6개 ─────────────────────────
{
  const p = await fresh();
  await p.evaluate(() => openAddModal());
  ok('기본 분야 6개 + 분야 없음 + 새 분야', await opts(p), ['건강', '학습', '마음', '생활', '관계', '재정', '', '__new']);
  ok('주간 계획 분야에도 같은 6개', await p.evaluate(() => allCats().map(c => c.name)), ['건강', '학습', '마음', '생활', '관계', '재정']);
  ok('조용히 채운 건 동기화 표시 안 함', await p.evaluate(() => !!(loadSyncMeta()[K.wk])), false);

  // 새 분야 만들기
  await p.fill('#m-name', '영단어 30개');
  await p.selectOption('#m-cat', '__new');
  yes('새 분야 고르면 이름칸이 나옴', await p.isVisible('#m-cat-new'));
  await p.evaluate(() => addHabit());
  ok('이름 안 적으면 저장 안 됨', await p.evaluate(() => loadHabits().length), 0);
  await p.fill('#m-cat-new', '영어');
  await p.evaluate(() => addHabit());
  ok('새 분야로 습관 저장', await p.evaluate(() => loadHabits()[0].category), '영어');
  yes('분야 목록에 영어 추가', await p.evaluate(() => allCats().some(c => c.name === '영어')));
  yes('사용자가 만든 분야는 동기화 표시', await p.evaluate(() => !!(loadSyncMeta()[K.wk])));

  // 고쳐 열면 그 분야가 골라져 있음
  await p.evaluate(() => editHabit(0));
  ok('수정 창에 원래 분야', await p.evaluate(() => $('m-cat').value), '영어');
  await p.evaluate(() => closeModal('add-modal'));

  // 분야 없음
  await p.evaluate(() => openAddModal());
  await p.fill('#m-name', '그냥 습관');
  await p.selectOption('#m-cat', '');
  await p.evaluate(() => addHabit());
  ok('분야 없음으로 저장', await p.evaluate(() => loadHabits()[1].category), '');

  // 분야 지우기 → 습관은 남고 분야 없음
  await p.evaluate(() => delWeekCat(allCats().find(c => c.name === '영어').id));
  ok('분야 지우면 습관은 남음', await p.evaluate(() => loadHabits().length), 2);
  ok('그 습관은 분야 없음', await p.evaluate(() => loadHabits()[0].category), '');
  yes('지운 분야는 다시 안 생김', await p.evaluate(() => !fieldNames().includes('영어')));

  // 기본 분야를 다 지워도 다시 안 채움
  await p.evaluate(() => allCats().slice().forEach(c => delWeekCat(c.id)));
  ok('다 지우면 빈 목록 유지', await p.evaluate(() => fieldNames()), []);
}

// ── 이미 쓰던 사람: 자기 분야 + 습관이 쓰던 카테고리 ─────────
{
  const p = await fresh(() => {
    localStorage.setItem('ht_weekplan_v1', JSON.stringify({ cats: [{ id: 'c1', name: '수학', color: '#3b82f6' }], weeks: { '2026-11-23': { c1: { targetNum: 5, unit: '시간', doneNum: 2 } } } }));
    localStorage.setItem('ht_habits_v2', JSON.stringify([
      { id: 'h0', name: '물', createdAt: '2026-08-01', checked: {}, category: '건강', timeSlot: '아침' },
      { id: 'h1', name: '책', createdAt: '2026-08-01', checked: {}, category: '학습', timeSlot: '저녁' },
    ]));
  });
  ok('내 분야 + 습관이 쓰던 것만 (기본 6개 안 채움)', await p.evaluate(() => fieldNames()), ['수학', '건강', '학습']);
  ok('주간 목표량은 그대로', await p.evaluate(() => loadWeekPlan().weeks['2026-11-23'].c1.targetNum), 5);
  await p.evaluate(() => editHabit(1));
  ok('기존 습관 분야가 그대로 골라짐', await p.evaluate(() => $('m-cat').value), '학습');
}

// ── 목표 탭 분야 칸 ───────────────────────────────────
{
  const p = await fresh(() => {
    localStorage.setItem('ht_habits_v2', JSON.stringify([
      { id: 'h0', name: '물', createdAt: '2026-08-01', checked: {}, category: '건강', timeSlot: '아침' },
      { id: 'h1', name: '스쿼트', createdAt: '2026-08-01', checked: {}, category: '건강', timeSlot: '저녁' },
    ]));
  });
  await p.evaluate(() => switchTab('goals'));
  const rows = () => p.evaluate(() => [...document.querySelectorAll('#fields-list .fld-row')].map(r => r.querySelector('.fld-name').value + '|' + r.querySelector('.fld-meta').textContent));
  const first = await rows();
  ok('목표 탭에 분야 6개', first.length, 6);
  ok('습관 수가 보임', first[0], '건강|습관 2개');

  // 이름 바꾸기 → 습관도 같이
  await p.fill('#fields-list .fld-row:nth-child(1) .fld-name', '운동');
  await p.press('#fields-list .fld-row:nth-child(1) .fld-name', 'Enter');
  ok('이름 바꾸면 습관도 같이', await p.evaluate(() => loadHabits().map(h => h.category)), ['운동', '운동']);
  ok('목록에 새 이름', (await rows())[0], '운동|습관 2개');

  // 같은 이름으로는 못 바꿈
  await p.fill('#fields-list .fld-row:nth-child(2) .fld-name', '운동');
  await p.press('#fields-list .fld-row:nth-child(2) .fld-name', 'Enter');
  ok('겹치는 이름은 거절', (await rows())[1].split('|')[0], '학습');

  // 색 바꾸기
  const c0 = await p.evaluate(() => allCats()[0].color);
  await p.click('#fields-list .fld-row:nth-child(1) .fld-dot');
  yes('점 누르면 색 바뀜', await p.evaluate(c0 => allCats()[0].color !== c0, c0));

  // 추가
  await p.fill('#field-new', '영어');
  await p.press('#field-new', 'Enter');
  ok('추가하면 맨 아래', (await rows()).slice(-1)[0], '영어|습관 0개');

  // 지우기는 두 번
  await p.click('#fields-list .fld-row:nth-child(1) .fld-del');
  ok('한 번 누르면 아직 안 지움', (await rows()).length, 7);
  await p.click('#fields-list .fld-row:nth-child(1) .fld-del');
  ok('두 번 누르면 지움', (await rows()).length, 6);
  ok('지운 분야 습관은 분야 없음', await p.evaluate(() => loadHabits().map(h => h.category)), ['', '']);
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
