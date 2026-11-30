// XP 새 규칙 (11/29) — 비율 · 연속 7/30/100 · 목표 달성 · 실천 항목 · 오늘 할 일 · 일정 평가 한도 · 끝없는 레벨 · 다시 계산
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });
const errs = [];

async function open(seed) {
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
  await page.waitForFunction(() => typeof window.recalcXPv2 === 'function');
  return page;
}
const H = (id, extra) => ({ id, name: id, createdAt: '2026-08-01', checked: {}, category: '', timeSlot: '아침', ...extra });

// ── 비율 · 연속 · 목표 · 할 일 ─────────────────────────
{
  const p = await open(() => {
    localStorage.setItem('ht_habits_v2', JSON.stringify(['a', 'b', 'c', 'd'].map(id => ({ id, name: id, createdAt: '2026-08-01', checked: {}, category: '', timeSlot: '아침' }))));
    localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 0, xpVer: 2 }));
  });
  const xp = () => p.evaluate(() => loadUser().xp);
  await p.evaluate(() => saveUser({ ...loadUser(), achievements: ACHS.map(a => a.id) }));   // 업적 XP 는 빼고 보려고
  await p.evaluate(() => toggle(0));
  ok('습관 4개면 하나에 10', await xp(), 10);
  await p.evaluate(() => toggleMin(1));
  ok('최소 버전은 그 절반 5', await xp(), 15);
  await p.evaluate(() => { toggle(2); toggle(3); });
  ok('다 채우면 +20 (10+5+10+10+20)', await xp(), 55);

  // 연속 7일: 지난 6일 체크해 두고 오늘 체크하면 +30 한 번
  const before = await xp();
  await p.evaluate(() => {
    const hs = loadHabits(); const h = hs[0]; h.checked = {}; h.paid = {};
    for (let i = 1; i <= 6; i++) h.checked[addDaysStr(todayStr(), -i)] = true;
    hs.forEach(x => x.createdAt = addDaysStr(todayStr(), -10));
    saveHabits(hs); toggle(0);
  });
  ok('연속 7일 되면 +30 (체크 10 + 30)', await xp() - before, 40);
  ok('기록됨', await p.evaluate(() => loadUser().streakMs.a), 7);
  const b2 = await xp();
  await p.evaluate(() => { toggle(0); toggle(0); });
  ok('다시 체크해도 연속 보너스는 또 안 줌', await xp() - b2, 0);

  // 목표: 추가 땐 0, 달성 +30, 취소했다 다시 달성해도 한 번
  const b3 = await xp();
  await p.evaluate(() => { saveGoals([{ id: 'g1', title: '목표', type: 'short', targetDate: '2026-12-31', habitIds: [], createdAt: todayStr() }]); renderGoals(); });
  await p.evaluate(() => toggleGoalDone('g1'));
  ok('목표 달성 +30', await xp() - b3, 30);
  await p.evaluate(() => { toggleGoalDone('g1'); toggleGoalDone('g1'); });
  ok('다시 달성해도 또 안 줌', await xp() - b3, 30);
  await p.evaluate(() => { $('gm-title').value = '새 목표'; addGoal(); });
  ok('목표 추가는 XP 없음', await xp() - b3, 30);

  // 실천 항목 +5 한 번
  const b4 = await xp();
  await p.evaluate(() => { saveTodos([{ id: 't1', text: '할 것', done: false, createdAt: todayStr() }]); toggleTodo(0); toggleTodo(0); toggleTodo(0); });
  ok('실천 항목 처음 완료만 +5', await xp() - b4, 5);

  // 오늘 할 일 +3, 하루 5개까지
  const b5 = await xp();
  await p.evaluate(() => {
    dayCursor = todayStr();
    const d = getDay(dayCursor); d.todos = Array.from({ length: 7 }, (_, i) => ({ id: 'd' + i, text: '할 일' + i, status: '' })); setDay(dayCursor, d);
    for (let i = 0; i < 7; i++) toggleDayTodo('d' + i);
  });
  ok('오늘 할 일 +3, 하루 5개까지 (15)', await xp() - b5, 15);

  // 일정 평가 하루 3번까지
  const b6 = await xp();
  await p.evaluate(() => {
    const d = getDay(dayCursor); d.events = Array.from({ length: 5 }, (_, i) => ({ id: 'e' + i, title: '일정' + i, start: '09:00', end: '10:00' })); setDay(dayCursor, d);
    for (let i = 0; i < 5; i++) { _reviewEventId = 'e' + i; _reviewDraft = { done: true, rating: null }; $('rv-note').value = ''; saveReview(); }
  });
  ok('일정 평가 +5, 하루 3번까지 (15)', await xp() - b6, 15);
}

// ── 끝없는 레벨 ───────────────────────────────────────
{
  const p = await open();
  const lv = x => p.evaluate(x => lvInfo(x).lv, x);
  ok('Lv.1~6 기준 그대로', [await lv(0), await lv(99), await lv(100), await lv(250), await lv(500), await lv(900), await lv(1500)], [1, 1, 2, 3, 4, 5, 6]);
  ok('Lv.7 = 1500 + 600', [await lv(2099), await lv(2100)], [6, 7]);
  ok('Lv.8 = +640', [await lv(2739), await lv(2740)], [7, 8]);
  yes('끝이 없음', await lv(100000) > 40, await lv(100000));
  ok('이름 없는 레벨은 숫자만', await p.evaluate(() => lvLabel(lvInfo(2100))), 'Lv.7');
  ok('이름 있는 레벨', await p.evaluate(() => lvLabel(lvInfo(300))), 'Lv.3 습관인');
  const pct = await p.evaluate(() => lvInfo(1800).pct);
  ok('Lv.6 진행률도 나옴 (예전엔 100 고정)', pct, 50);
}

// ── 다시 계산 ─────────────────────────────────────────
{
  const p = await open(() => {
    if (localStorage.getItem('seeded')) return;
    localStorage.setItem('seeded', '1');
    const day = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
    const c = {}; for (let i = 1; i <= 8; i++) c[day(i)] = true;          // 8일 연속
    localStorage.setItem('ht_habits_v2', JSON.stringify([
      { id: 'a', name: 'a', createdAt: day(20), checked: c, paid: {}, category: '', timeSlot: '아침' },
      { id: 'b', name: 'b', createdAt: day(20), checked: { [day(1)]: 'min' }, paid: {}, category: '', timeSlot: '아침' },
    ]));
    localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 999, achievements: ['first'], totalChecks: 0 }));
  });
  // a: 8번 × 20 = 160 · b: 최소 1번 10 · 다 채운 날(어제) +20 · a 연속 7 +30 · 업적 1개 +30 · 첫 습관 +20 = 270
  ok('예전 XP 를 새 규칙으로 다시 계산', await p.evaluate(() => loadUser().xp), 270);
  ok('한 번만 (표시)', await p.evaluate(() => loadUser().xpVer), 2);
  ok('그날 준 XP 기록도 새 몫으로', await p.evaluate(() => loadHabits()[0].paid[addDaysStr(todayStr(), -1)]), 20);
  ok('켤 때는 동기화 표시 안 함 (클라우드를 안 덮게)', await p.evaluate(() => !!(loadSyncMeta()[K.h] || loadSyncMeta()[K.u])), false);
  await p.reload(); await p.waitForFunction(() => typeof window.recalcXPv2 === 'function');
  ok('다시 켜도 또 계산 안 함', await p.evaluate(() => recalcXPv2()), false);
  // 클라우드에서 예전 규칙 XP 를 받아온 경우: 정식으로 저장해서 올라가게
  await p.evaluate(() => { const u = loadUser(); delete u.xpVer; localStorage.setItem(K.u, JSON.stringify(u)); recalcXPv2(); });
  yes('클라우드 받은 뒤 계산은 동기화 표시', await p.evaluate(() => !!(loadSyncMeta()[K.u] && loadSyncMeta()[K.u].local)));
}

// ── 2단계: 오늘 탭 레벨 바 · 날아가기 · 레벨업 애니메이션 ──
{
  const p = await open(() => {
    localStorage.setItem('ht_habits_v2', JSON.stringify([{ id: 'a', name: 'a', createdAt: '2026-08-01', checked: {}, category: '', timeSlot: '아침' }]));
    localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 220, achievements: ['first','s3','s7','perfect','h5','rate80','lv3','c50','s30'], totalChecks: 0, xpVer: 2 }));
  });
  ok('오늘 탭 레벨 바', await p.evaluate(() => [$('tlv-lv').textContent, $('tlv-left').textContent]), ['Lv.2 도전자', '다음 레벨까지 30 XP']);
  ok('바 길이', await p.evaluate(() => $('tlv-fill').style.width), '80%');
  await p.click('#habit-list .check-btn');
  yes('누른 자리에서 +XP 가 날아감', await p.evaluate(() => !!document.querySelector('.xp-fly')));
  // 40 + 다 채움 20 = 60 → 280 (Lv.3). 둘이 차례로 날아가요
  await p.waitForTimeout(1800);
  yes('레벨업 애니메이션이 뜸', await p.evaluate(() => $('lvup') && $('lvup').classList.contains('on')), '');
  await p.waitForTimeout(1500);
  ok('바뀐 레벨', await p.evaluate(() => $('lvup-lv').textContent), 'Lv.3 습관인');
  ok('오늘 탭 바도 새 레벨', await p.evaluate(() => $('tlv-lv').textContent), 'Lv.3 습관인');
  await p.waitForTimeout(1500);
  ok('잠시 뒤 닫힘', await p.evaluate(() => $('lvup').classList.contains('on')), false);
  yes('날아간 것도 다 사라짐', await p.evaluate(() => !document.querySelector('.xp-fly')));
  // 3단계: 이어서 레벨업 화면
  ok('레벨업 화면이 열림', await p.evaluate(() => $('lvscreen') && $('lvscreen').classList.contains('open')), true);
  ok('제목', await p.textContent('#lvs-title'), 'Lv.3 습관인');
  yes('실제 기록', /지금까지 \d+일 · 습관 체크 \d+번/.test(await p.textContent('#lvs-sub')), await p.textContent('#lvs-sub'));
  yes('새로 열린 것 (Lv.3 탭바)', (await p.textContent('#lvs-list')).includes('새로 열린 것') && (await p.textContent('#lvs-list')).includes('채워지는 아이콘'), await p.textContent('#lvs-list'));
  await p.waitForTimeout(2000);
  ok('저절로 안 닫힘', await p.evaluate(() => $('lvscreen').classList.contains('open')), true);
  await p.click('.lvs-ok');
  ok('확인 누르면 닫힘', await p.evaluate(() => $('lvscreen').classList.contains('open')), false);
  // 열린 게 없는 레벨이면 다음에 열리는 걸 미리 보여줌
  await p.evaluate(() => openLevelScreen(lvInfo(600), []));
  yes('다음에 열리는 것', /다음에 열리는 것.*Lv\.5/.test(await p.textContent('#lvs-list')), await p.textContent('#lvs-list'));
  await p.evaluate(() => history.back()); await p.waitForTimeout(300);
  ok('뒤로가기로도 닫힘', await p.evaluate(() => $('lvscreen').classList.contains('open')), false);
}

// 새 기기(기록 없음): 계산 안 하고 아무것도 안 씀
{
  const p = await open();
  ok('빈 기기는 계산 안 함', await p.evaluate(() => [recalcXPv2(true), localStorage.getItem(K.u)]), [false, null]);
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
