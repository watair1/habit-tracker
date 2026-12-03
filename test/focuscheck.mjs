// 집중 모드 (포모도로 RPG 에서 가져온 9가지)
// 시간은 실제로 기다리지 않고, 시작 시각(F.seg)을 과거로 옮겨서 "그만큼 흘렀다"고 만들어요.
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
await page.addInitScript(() => {
  if (!localStorage.getItem('ht_user_v2'))
    localStorage.setItem('ht_user_v2', JSON.stringify({ xp: 0, achievements: [], totalChecks: 0, xpVer: 2 }));
});
await page.goto(APP);
await page.waitForFunction(() => typeof window.openFocusPicker === 'function');
const ago = min => page.evaluate(m => { F.seg -= m * 60000; saveFocusRun(); focusTick(); }, min);
const txt = id => page.evaluate(i => $(i).textContent, id);
const recs = () => page.evaluate(() => getDay(todayStr()).focus || []);
const xp = () => page.evaluate(() => loadUser().xp);

// 고르는 창: 할 일이 없어도 직접 적어서 시작
await page.evaluate(() => { switchTab('day'); openFocusPicker(); });
yes('고르는 창 열림', await page.evaluate(() => $('focus-pick-modal').classList.contains('open')));
yes('설정 칸이 그려짐 (집중 25분 선택됨)', await page.evaluate(() => $('focus-set').querySelector('.fc-chip.on')?.textContent === '25분'));
await page.fill('#focus-free', '수학 문제집');
await page.press('#focus-free', 'Enter');
yes('집중 화면 켜짐', await page.evaluate(() => $('focus-screen').classList.contains('on')));
ok('할 일 이름', await txt('focus-task'), '수학 문제집');
ok('바로 시작 (집중)', await txt('focus-phase'), '집중');
yes('진행 상태가 기기에 저장됨', await page.evaluate(() => !!localStorage.getItem('ht_focusrun_v1')));

// 10분 흐름 → 남은 시간은 시각 차이로 계산
await ago(10);
ok('10분 뒤 남은 시간 15:00', await txt('focus-time'), '15:00');

// 멈춘 동안은 안 셈
await page.evaluate(() => toggleFocusTimer());
ok('멈춤 표시', await txt('focus-phase'), '멈춤');
await page.evaluate(() => { F.acc = F.acc; saveFocusRun(); });
await page.waitForTimeout(1200);
ok('멈춘 동안 시간 그대로', await txt('focus-time'), '15:00');
await page.evaluate(() => toggleFocusTimer());

// 계획 시간을 넘기면 멈추지 않고 초과 집중
const xp0 = await xp();
await ago(16);
ok('초과 집중으로 넘어감', await txt('focus-phase'), '초과 집중');
ok('위로 셈 +01:00', await txt('focus-time'), '+01:00');
yes('초과 색', await page.evaluate(() => $('focus-screen').classList.contains('over')));
ok('끝 알림은 한 번만 표시', await page.evaluate(() => F.notified), true);

// 새로고침해도 이어짐
await page.reload();
await page.waitForFunction(() => typeof window.openFocusPicker === 'function');
await page.waitForTimeout(300);
yes('새로고침 후에도 집중 화면', await page.evaluate(() => $('focus-screen').classList.contains('on')));
ok('새로고침 후 시간 유지', await txt('focus-time'), '+01:00');

// 끝내고 휴식 → 기록 · XP · 평가 카드
await page.evaluate(() => finishFocus());
let r = await recs();
ok('기록 하나 저장', r.length, 1);
ok('26분으로 기록', r[0] && r[0].min, 26);
ok('할 일 이름도 기록', r[0] && r[0].task, '수학 문제집');
ok('25분 넘겨서 +5 XP', (await xp()) - xp0, 5);
ok('휴식 시작', await txt('focus-phase'), '휴식');
yes('평가 카드 보임', await page.evaluate(() => $('fs-rate').style.display !== 'none'));
await page.evaluate(() => rateFocus('great'));
await page.fill('#fs-rate-note', '3단원 끝');
await page.press('#fs-rate-note', 'Enter');
r = await recs();
ok('평가 저장', r[0].rate, 'great');
ok('메모 저장', r[0].note, '3단원 끝');

// 휴식이 끝나면 다음 집중 준비
await page.evaluate(() => { F.restEnd = Date.now() - 1; focusTick(); });
ok('휴식 끝나면 준비', await txt('focus-phase'), '준비');
ok('시작 버튼만', await page.evaluate(() => $('focus-btns').innerText.trim()), '시작');

// 짧게 하고 닫기 → 기록은 남고 XP 는 없음
await page.evaluate(() => toggleFocusTimer());
await ago(10);
const xp1 = await xp();
await page.evaluate(() => exitFocus());
r = await recs();
ok('닫아도 기록 남음', r.length, 2);
ok('10분 기록', r[1].min, 10);
ok('25분 안 되면 XP 없음', (await xp()) - xp1, 0);
yes('닫으면 진행 상태 지워짐', await page.evaluate(() => !localStorage.getItem('ht_focusrun_v1')));

// 하루 탭 입구: 오늘 합계 / 목표
ok('입구에 오늘 합계 / 목표', await txt('focus-entry-sub'), '오늘 36분 / 120분');

// 설정: 집중 50분
await page.evaluate(() => { openFocusPicker(); setFocusOpt('work', 50); });
ok('설정 저장 (동기화되는 user 에)', await page.evaluate(() => loadUser().focus.work), 50);
ok('입구 글자도 바뀜', await txt('focus-entry-lbl'), '집중 모드 · 50분');
await page.evaluate(() => startFocus('영어'));
ok('50분으로 시작', await txt('focus-time'), '50:00');

// 켜 두고 잊어도 300분까지만
await ago(400);
await page.evaluate(() => finishFocus());
r = await recs();
ok('한 번에 최대 300분', r[2].min, 300);
await page.evaluate(() => exitFocus());

// 응원 한마디: 집중 중에만, 내 문장도 섞임
await page.evaluate(() => { setFocusCfg({ cheers: ['내 문장'] }); startFocus('응원'); _focusCheerAt = Date.now() - 1; focusTick(); });
yes('응원 문장이 뜸', await page.evaluate(() => $('focus-cheer').classList.contains('on') && $('focus-cheer').textContent.length > 0));
await page.evaluate(() => { toggleFocusTimer(); });
yes('멈추면 응원 숨김', await page.evaluate(() => !$('focus-cheer').classList.contains('on')));
await page.evaluate(() => toggleFocusTimer());
yes('지운 문장은 없음', await page.evaluate(() => !FOCUS_CHEERS.some(s => /조급함|한 우물/.test(s))));

// 배경 소리: 집중 중에만 켜짐
await page.evaluate(() => setFocusSound('rain'));
ok('비 소리 켜짐', await page.evaluate(() => AMB.type), 'rain');
await page.evaluate(() => toggleFocusTimer());
ok('멈추면 소리 꺼짐', await page.evaluate(() => AMB.type), null);
await page.evaluate(() => toggleFocusTimer());
ok('다시 하면 소리 켜짐', await page.evaluate(() => AMB.type), 'rain');

// 중간 알림: N분마다 한 번씩 셈
await page.evaluate(() => { F.ping = 5; F.pinged = 0; });
await ago(11);
ok('11분이면 핑 2번째까지', await page.evaluate(() => F.pinged), 2);

// 집중 화면에선 옆으로 밀어도 탭이 안 넘어감
yes('집중 화면에선 스와이프 막힘', await page.evaluate(() => swipeBlocked($('focus-time'))));
await page.evaluate(() => exitFocus());
ok('닫으면 소리도 꺼짐', await page.evaluate(() => AMB.type), null);

// 통계 탭: 최근 7일
await page.evaluate(() => switchTab('stats'));
yes('통계에 7일 막대', await page.evaluate(() => $('focus-week').querySelectorAll('.fwk-col').length === 7));
yes('목표 넘긴 오늘은 초록', await page.evaluate(() => !!$('focus-week').querySelector('.fwk-col:last-child .fwk-bar.met')));
yes('평가 개수 표시', (await txt('focus-week-sub')).includes('성장했어요 1'), await txt('focus-week-sub'));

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
