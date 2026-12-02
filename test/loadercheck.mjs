// 로딩 연출 — 앱 켤 때 · 탭 바꿀 때 일부러 보여주는 로딩, 레벨 해금, 속도
import { chromium } from 'playwright';
import { pathToFileURL } from 'url';

const APP = pathToFileURL(new URL('../index.html', import.meta.url).pathname).href;
const LAUNCH = process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {};
const b = await chromium.launch(LAUNCH);
const R = [];
const ok  = (n, got, want) => R.push({ n, pass: JSON.stringify(got) === JSON.stringify(want), got, want });
const yes = (n, cond, got) => R.push({ n, pass: !!cond, got: got ?? '' });
const errs = [];

async function open(seed, force) {
  const ctx = await b.newContext({ timezoneId: 'Asia/Seoul', viewport: { width: 412, height: 800 } });
  await ctx.route('**/*', r => r.request().url().startsWith('file:') ? r.continue() : r.fulfill({ status: 200, body: '' }));
  const page = await ctx.newPage();
  page.on('pageerror', e => errs.push(e.message));
  if (force) await page.addInitScript(() => { window._ldForce = true; });
  await page.addInitScript(seed);
  await page.goto(APP);
  await page.waitForFunction(() => typeof window.playLoader === 'function');
  return page;
}

// 자동 테스트에선 기본으로 안 뜸 (다른 테스트가 안 흔들리게)
{
  const p = await open(() => localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 0, xpVer: 2 })), false);
  await p.evaluate(() => switchTab('stats'));
  ok('자동 테스트에선 로딩 안 뜸', await p.evaluate(() => !!document.querySelector('.ld-layer')), false);
}

// Lv.1: 빛줄기만 열림, 나머지는 잠김
{
  const p = await open(() => localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 0, xpVer: 2 })), true);
  await p.waitForTimeout(1200);
  ok('Lv.1 기본은 빛줄기', await p.evaluate(() => loaderNow()), 'shimmer');
  ok('기본 속도는 빠르게', await p.evaluate(() => loadSpeedNow()), 'fast');
  await p.evaluate(() => switchTab('growth'));
  await p.waitForTimeout(900);
  ok('로딩 고르기 6개', await p.locator('#ld-picker .ns-opt').count(), 6);
  ok('잠긴 것 5개', await p.locator('#ld-picker .ns-opt[disabled]').count(), 5);
  yes('잠긴 건 레벨 안내', (await p.textContent('#ld-picker')).includes('Lv.7에서 열려요'));
  await p.evaluate(() => setLoader('mosaic'));
  ok('잠긴 건 못 고름', await p.evaluate(() => loaderNow()), 'shimmer');

  // 탭 바꾸면 로딩이 잠깐 떴다가 사라짐 · 그동안에도 화면은 눌림
  await p.evaluate(() => switchTab('today'));
  await p.waitForTimeout(60);
  yes('탭 바꾸면 로딩이 뜸', await p.evaluate(() => !!document.querySelector('.ld-layer .ld-blk')));
  ok('로딩이 손가락을 막지 않음', await p.evaluate(() => getComputedStyle(document.querySelector('.ld-layer')).pointerEvents), 'none');
  await p.waitForTimeout(1300);
  ok('조금 뒤 사라짐', await p.evaluate(() => !!document.querySelector('.ld-layer')), false);

  // 속도
  await p.evaluate(() => { switchTab('growth'); setLoadSpeed('slow'); });
  ok('느리게 저장', await p.evaluate(() => loadUser().loadSpeed), 'slow');
  await p.evaluate(() => switchTab('today'));
  await p.waitForTimeout(500);
  yes('느리게면 0.5초에도 아직 로딩 중', await p.evaluate(() => !!document.querySelector('.ld-layer .ld-blk:not(.gone)')));
  // 사용자 12/2: 탭이 99% 크기에서 커지며 들어올 때 잰 덮개가 작아서 '+ 추가' 초록 버튼 끝이 비침
  const gap = await p.evaluate(() => {
    const kids = [...document.querySelectorAll('#tab-today > *')].filter(e => getComputedStyle(e).display !== 'none' && !e.classList.contains('ld-layer'));
    const blks = [...document.querySelectorAll('.ld-layer .ld-blk')];
    const bar = document.querySelector('#tab-today > .add-bar'), i = kids.filter(e => { const r = e.getBoundingClientRect(); return r.height > 16 && r.bottom > 0 && r.top < innerHeight; }).indexOf(bar);
    const a = bar.getBoundingClientRect(), c = blks[i].getBoundingClientRect();
    return Math.max(Math.abs(a.left - c.left), Math.abs(a.right - c.right), Math.abs(a.top - c.top), Math.abs(a.bottom - c.bottom));
  });
  yes('덮개가 추가 줄을 딱 맞게 덮음 (초록 안 비침)', gap < 0.6, gap);
}

// Lv.7 에 오르면 '흐림 한 번에'가 열리고 바로 바뀜, 레벨업 화면에도 나옴
{
  const p = await open(() => { localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 1500 + 590, achievements: [], totalChecks: 0, xpVer: 2 })); }, true);
  ok('Lv.6', await p.evaluate(() => lvInfo(loadUser().xp).lv), 6);
  await p.evaluate(() => addXP(20));
  await p.waitForTimeout(3600);
  ok('Lv.7', await p.evaluate(() => lvInfo(loadUser().xp).lv), 7);
  ok('흐림 한 번에로 바뀜', await p.evaluate(() => loaderNow()), 'blur1');
  yes('레벨업 화면에 로딩', (await p.textContent('#lvs-list')).includes('흐림 한 번에'));
  ok('다음에 열리는 것 = 흐림 차례로', await p.evaluate(() => nextUnlock(7).name), '흐림 차례로');
}

// 모든 방식이 에러 없이 돌고 끝나면 화면이 원래대로
{
  const p = await open(() => {
    localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 9000, achievements: [], totalChecks: 0, xpVer: 2 }));
    localStorage.setItem('ht_habits_v2', JSON.stringify([{ id: 'h1', name: '책 20쪽', createdAt: '2026-11-01', checked: {}, paid: {}, category: '학습' }]));
  }, true);
  ok('Lv.11 이상', await p.evaluate(() => lvInfo(loadUser().xp).lv >= 11), true);
  for (const id of ['shimmer', 'blur1', 'blur', 'morph', 'type', 'mosaic']) {
    await p.evaluate(id => { const u = loadUser(); u.loader = id; saveUser(u); switchTab('stats'); switchTab('today'); }, id);
    ok(`${id}: 고른 방식으로 돎`, await p.evaluate(() => loaderNow()), id);
    await p.waitForTimeout(2400);
    ok(`${id}: 끝나면 로딩 사라짐`, await p.evaluate(() => !!document.querySelector('.ld-layer')), false);
    ok(`${id}: 카드 흐림 · 투명 원래대로`, await p.evaluate(() => [...document.querySelectorAll('#tab-today > *')].filter(e => e.style.filter || e.style.opacity).length), 0);
  }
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
