# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## 나에 대해 / 작업 규칙

- 한국어로 답변
- 코드 짜기 전에 뭘 할지 먼저 알려주고 시작
- **실행하기 전에 "이렇게 · 저렇게 만들 거다"를 한 번 더 말하고 사용자 확인을 받은 뒤 시작** (사용자 12/2)
- 내가 이해 못 한 것 같으면 다시 설명해주기
- 막힐 때는 검색이나 추측 말고 솔직히 모른다고 말하기
- 작업 하나가 끝나고 검사가 다 통과하면 **작업 브랜치와 main 에 같이 올리기** (사용자 12/2: 원래 늘 그랬음). main 이 항상 최신 문서 · 앱

- 작업 하나가 끝날 때마다 문서 쓰기: 바뀐 동작은 이 CLAUDE.md, 결정 · 논의는 `docs/design-discussion.md`,
  할 일 순서는 `docs/ROADMAP.md`. 코드랑 같은 커밋에 넣기

- 나는 폰에서 문서 파일을 열어 볼 수 없음. 문서에 적은 내용 중 내가 알아야 하거나 해야 할 것은
  "문서 봐"라고 하지 말고 채팅에 직접 보여주기

## ❌ 하지 마

- 큰 리팩토링 한번에
- 내 동의 없이 새 라이브러리 추가
- API 키 같은 거 코드에 직접 박기

## Running the App

No build system or package manager. Open `index.html` directly in a browser. All code lives in a single file.

## Checking before you push

```powershell
node check.mjs
```

Catches the mistakes that break the whole app but only show up in a browser:
duplicate top-level names, `onclick="foo()"` with no `foo` defined,
`toISOString().slice(0,10)` (UTC — shifts the date by a day in KST), and
API keys hardcoded into the file. Run it after editing `index.html`.

## Deployment

Single-file web app (`index.html`). Push to GitHub → GitHub Pages auto-deploy.

```powershell
node check.mjs
git add index.html
git commit -m "message"
git push origin main
```

Live URL: `https://watair1.github.io/habit-tracker/`  
GitHub remote: `https://github.com/watair1/habit-tracker.git`

No build step, no package.json, no bundler.

## Architecture

Single-file PWA (`index.html`) — all CSS, HTML, and JavaScript in one file. Korean-language UI.

**External dependencies (CDN only, no local installs):**
- Firebase 9.23.0 (compat) — Google Auth + Firestore cloud sync; config hardcoded in `FIREBASE_CONFIG`
- Chart.js 4.4.0 — stats/mood/prediction charts
- Lucide icons
- Pretendard font

**CDN scripts are pinned and integrity-checked.** Lucide is `lucide@1.72.0/dist/umd/lucide.min.js` with
`integrity`/`crossorigin`, and Chart.js loads `chart.umd.js` (not `.min.js`, which jsDelivr minifies on the
fly so its hash is not stable) through `loadScript(src, integrity)`. To bump a version, take the file from the
npm tarball (`npm pack`), hash it with `openssl dgst -sha384 -binary | openssl base64 -A`, and change the
URL in `sw.js` PRECACHE too (and the `CACHE` name). The service worker precaches with `mode: 'cors'`: an
opaque no-cors copy can't pass an integrity check and would blank every icon. Firebase (gstatic) has no
hash yet. Tests that serve fake library bodies must strip `integrity` (see `test/loadcheck.mjs`).

**Nothing but the font and Lucide is in `<head>`, and Lucide is `defer`.** Chart.js and the
three Firebase SDKs are fetched at the moment they are needed via `loadScript(src)` (which
caches the promise, so a URL is only fetched once). Chart.js loads when a chart is drawn,
Firebase from `initFirebase()` which `init()` defers with `setTimeout(..., 0)` so it starts
after first paint. This is not an optional nicety: when all six sat in `<head>` as blocking
scripts, the browser painted nothing until 736KB had downloaded and executed — about 844ms on
good LTE — and the first screen uses none of it. Do not move these back into `<head>`.

## Data Layer

All state lives in `localStorage` via `lsGet(key, default)` / `lsSet(key, value)` wrappers (JSON parse/stringify). The constant `K` maps data types to their storage keys:

| Key | Storage key | Content |
|-----|------------|---------|
| `K.h` | `ht_habits_v2` | habits array |
| `K.u` | `ht_user_v2` | XP, achievements, totalChecks |
| `K.g` | `ht_goals_v1` | goals |
| `K.f` | `ht_final_goal_v1` | life goal |
| `K.t` | `ht_todos_v1` | todos |
| `K.m` | `ht_memos_v1` | memos |
| `K.md` | `ht_mood_v1` | mood records (`{date: moodString}`) |
| `K.n` | `ht_notif_v1` | notification settings |
| `K.d` | `ht_day_v1` | per-day data (`{date: {highlight, todos, events, memo, sleep, chat, focus}}`) |
| `K.tpl` | `ht_templates_v1` | day templates |
| `K.wk` | `ht_weekplan_v1` | weekly plan (`{cats, weeks}`) — 분야 is global, targets are per-week |
| `K.fc` | `ht_forecast_v1` | AI predictions and their scores (`{bets: [...]}`) |
| `K.ak` | `ht_apikey_v1` | old Anthropic API key — the feature is gone (12/2); `dropOldApiKey()` deletes it at startup |

Three localStorage keys sit outside `K` because they are per-device UI state, not data:
`ht_lasttab_v1` (`{tab, at}` — the tab you were last on, restored on load if less than
4 hours old), `ht_syncmeta_v1`, and `ht_focusrun_v1` (the focus session in progress). None is synced or backed up.

**Photos live in IndexedDB, not localStorage** — db `ht_images_v1`, store `imgs`,
records `{id, blob, w, h, size, at}`. localStorage caps out around 5MB, which a few
phone photos would blow through, taking habit saves down with it. Memos and day
records store only photo *ids* (`memo.images[]`, `day.photos[]`); `imgUrl(id)` turns an
id into a displayable object URL (cached in `_imgUrls`). Incoming files are shrunk to
1600px / JPEG 0.82 by `shrinkImage()` before storage. IndexedDB is per-device, so
photos do not sync between phone and PC — but `exportData()` packs them into the
backup file as data URLs and `importData()` unpacks them.

Each data type has a `load*()` / `save*()` pair. `save*()` calls `scheduleSync()` which debounces Firestore writes by 1.5s.

`exportData()` is async because it has to read photos out of IndexedDB. Restore goes through
`restoreBackupData()`: only the app's own store keys (`BACKUP_KEYS`, never the API key), and any object
key with quotes/brackets or any `id`/`…Id` value that isn't `[A-Za-z0-9_-]` is dropped, because ids and
dates end up inside `onclick="fn('…')"`. Restored stores go through `lsSet`, so they are marked dirty and
reach the cloud (they used to be overwritten by the next cloud load). Photos restore only from
`data:image/…` URLs. Test: `test/restorecheck.mjs`. When putting arbitrary text into an onclick, use
`${esc(JSON.stringify(text))}`. Backup
payloads are `version: 2` (`{app, version, exportedAt, data, images}`); version 1
files have no `images` key and still restore fine.

**Cloud sync** — the store list lives in `SYNC_STORES`; Firestore path is `users/{uid}/data/{storeName}`. `lsSet` stamps each store's last-edit time into `ht_syncmeta_v1`, so uploads only carry stores that actually changed and `loadFromCloud()` keeps whichever side is newer per store (it does not blanket-overwrite). API key (`K.ak`) is intentionally excluded from sync.

**Habit shape** — `{id, name, createdAt, checked, paid, category, timeSlot, freq, min}`. `category` is the
name of a 분야 (or `''` for 분야 없음). 분야 is one list shared by habits and the weekly plan
(`loadWeekPlan().cats`, `{id, name, color}`); the old fixed six (건강·학습·마음·생활·관계·재정) are now just
the default 분야 a new user starts with. `seedFieldsQuiet()` fills them in (and any name a habit uses)
with a raw `localStorage.setItem` on purpose — going through `lsSet` would stamp the week plan as freshly
edited and let an empty new device overwrite the cloud copy. `fieldNames()` is the list; `ensureField(name)`
creates one when the user picks "＋ 새 분야". Deleting a 분야 (`delWeekCat`) leaves its habits in place with
`category: ''`. The 목표 tab has a 분야 card (`renderFields()`): rename (`renameField` also renames the
habits' `category`), tap the dot to cycle color, add, and delete with a two-tap confirm. The app sends `fields` to `/api/day-agent` and `/api/goal-to-habits`, and the server
(`fieldList` / `pickField` in `server/routes/ai.js`) only accepts those names. Test: `test/fieldcheck.mjs`. `checked[date]` is `true` (완료) or `'min'` (최소 버전만). Both count as done everywhere, so never compare with `=== true`; use truthiness. `min` is the optional "바쁜 날엔 이거라도" text.

Motivation fields (Expectancy-Value): `steps` (optional, ≤8 short strings) with `stepsDone[today]` (indices;
only today's entry is kept) — checking the last step calls `setCheck(i, true)`, so XP/bonus/reward behave like
a normal check. `reward` (optional) pops `showRewardPopup(reward, '<name> 완료')` when the habit is completed
from the 오늘 tab. In the habit modal `paintFreqHint()` shows the real success rate and last-4-weeks
weekly average, and suggests a lower frequency when the pick is more than one above it (habits younger
than 14 days get the other habits' average instead). Goal-tab 실천 항목 (`K.t`) take an optional `due`
(`YYYY-MM-DD`; default pick is 오늘 안에) and are listed undone-first by due date. Test: `test/motivationcheck.mjs`.

`at[date]` is the time of day the habit was checked, `'HH:MM'` in local time. `stampCheck(h, date)`
writes it only when `date` is today (a past date checked later has no real time), keeps the first
time when 최소 is upgraded to 완료, and `unstampCheck(h, date)` clears it on uncheck. Every check and
uncheck path calls these. It feeds 하루 리플레이 / 계획 vs 실제 later. Test: `test/checktimecheck.mjs`.

`paid[date]` is the XP ledger — how much that date has already paid out. Unchecking
does **not** clear it, so check→uncheck→check pays nothing the second time. All four
check paths (today tab, day tab, event-linked auto-check, AI coach) go through
`awardHabitXP(h, date, want)`; never award habit XP anywhere else. The all-done
+20 is gated separately by `user.dayBonus[date]`. `user.totalChecks` is no longer
incremented by hand — `checkAchs()` recomputes it from `habitCheckTotal(habits)`
on every call, so an inflated value from the old bug heals itself.

**Habit math** — `habitPeriodsDetailed(h)` is the single source of truth: it returns `[{key, done}]` per judged period (day for daily/days, week start for weekly) and drops the still-in-progress trailing period. `habitPeriods`, `streakCount`, `maxStreak`, `successRate`, `habitRecovery`, and `scoreBet` all derive from it.

## Tab Structure

Five tabs rendered on demand via `switchTab(name)`:

| Tab | Render function | Key content |
|-----|----------------|-------------|
| `today` | `render()` | habit list, mood slider, memos (+ photos, export) |
| `day` | `renderDay()` | calendar, todos, events, day memo, day photos |
| `stats` | `renderStats()` | heatmap, pie/line/mood charts |
| `growth` | `renderGrowth()` | level/XP bar, achievements grid |
| `goals` | `renderGoals()` + `renderFinalGoal()` + `renderTodos()` | life goal, todos, goal cards, growth prediction |
| `analysis` | `renderAnalysis()` | Claude AI feedback, day/time/fail analysis, notifications |

## Bottom Tab Bar

Pickers (탭바 · AI 아이콘 · 로딩) show only the name, "쓰는 중" or the unlock level — no gray text describing the motion
(user, 12/2: don't put in words what you can see), and the level-up bar has no gray note under it.

Six animated styles in `NAV_STYLES` (expand → pill → fill → notch → bubble → bulge), each
unlocked at the matching level (Lv.1–6). `user.navStyle` holds the pick (synced with `K.u`);
`navStyleNow()` falls back to the highest unlocked style if the pick is locked. The picker
lives in the 성장 tab (`renderNavPicker()`); on level-up `navOnLevelUp()` switches to the
newly opened style and the toast says so. `switchTab()` drives the animation through
`navSelect(i)` — don't move the `.active` class on nav buttons by hand. Test: `test/navcheck.mjs`.

## AI Icon (레벨로 열리는 AI 아이콘)

Every AI spot (the AI button, the 비서 sheet title and avatar, "AI 분석 받기" and the like) uses
`<i class="ai-ico">`, not a Lucide icon. `.ai-ico` paints `currentColor` through a CSS mask set to
the `--ai-ico` custom property, so dynamic templates pick up the current icon with no extra call.
`AI_ICONS` holds four hand-drawn 24-grid icons unlocked by level (cursor Lv.1 — the default, talk Lv.2,
net Lv.4, orbit Lv.6). `user.aiIcon` holds the pick (synced with `K.u`); `aiIconNow()` falls back to the
newest unlocked one; `aiIconApply()` sets `--ai-ico` (called from `init()` and after login). The
picker lives in the 성장 tab (`renderAiIconPicker()`), and `aiIconOnLevelUp()` switches to a newly
opened icon and the level-up toast names it. The 핵심 (importance 3) marker on memos is not an AI
spot and stays a Lucide sparkle. Test: `test/aiiconcheck.mjs`.

## Quick Memo (펜 버튼) and App Shortcuts

The pen button in the header (`#qm-btn`) opens `#quick-memo-modal` from any tab and focuses the
textarea inside the same tap, so the phone keyboard comes up. Enter saves (Shift+Enter is a line
break, and Enter during Korean composition is ignored), and the memo lands at the top of the 오늘 탭
아이디어 list. Both this and the 오늘 탭 one-line input go through `throwMemo(text)`. The 아이디어
section itself stays as it is — the pen is an extra way in, not a replacement.

The runtime manifest carries two `shortcuts` (long-press the installed app icon): `?go=memo` opens the
quick memo, `?go=today` opens 오늘. Their URLs are absolute because the manifest is a `blob:` URL.
`openShortcut()` runs before `restoreLastTab()` and strips `?go` from the address. Home-screen
widgets are not possible for a PWA on Android; a real widget would need a native wrapper (later, maybe).
Test: `test/quickmemocheck.mjs`.

## Everyday-App Conveniences

Copied from what ordinary apps do (user: "보통 앱들에 있는 걸 베껴"):
- **Closing sheets**: phone back button, tapping the dark backdrop, Esc, and dragging the sheet down from
  the top (>110px or a fast flick) all close the top sheet. `openModal` pushes a history entry and records
  the id in `_ovStack`; `popstate` closes the top one via `closeOverlay(id)` (which knows `agent-modal` →
  `closeAgent`, `photo-view` → `closePhotoView`). `closeModal` from code calls `history.back()` and swallows
  the resulting popstate (`_ovSkipPop`). Always open/close sheets through these, never by toggling `.open`.
  With no sheet open, back shows "한 번 더 누르면 종료" and a second back within 2s leaves the app
  (`armExitGuard()` pushes a guard entry at startup and after each first press).
- **Undo after delete**: deleting a habit, memo, goal, 실천 항목, day todo, event or template shows `#undo-bar`
  for 5s. Habits and memos still ask "삭제할까요?" first (user wants both). `withUndo(label, storeKeys, fn, onCommit)` snapshots the stores
  first; `onCommit` runs only when undo is no longer possible (memo photos are dropped there).
- **Habit long-press menu** (0.5s touch, or right-click): 수정 · 최소 버전 · 단계 펼치기 · 삭제. The habit row
  keeps its pencil and trash buttons; delete is also at the bottom of the edit sheet (`#m-del`).
- While a sheet is open and the phone keyboard is up, the open overlay is fitted to `visualViewport`
  so the sheet (and the AI input, which grows to ~6 lines) sits above the keyboard instead of under it.
- Stats: today is still in progress, so until it is 100% it is left out of the 7-day average, shown as
  "진행 중" in 주간 요약, and not plotted on the 2-week and mood lines (it used to show as a 0% drop).
  분야별 비중 (count mode) groups by habit 분야 name with the 분야 colors (`''` → "분야 없음").
- Short vibration on habit check, tapping the active tab scrolls to top, and a capture-phase keydown
  listener drops Enter while Korean IME is composing (`isComposing`/229) so no input saves half a syllable.
Test: `test/conveniencecheck.mjs`.

## Loading Effect (일부러 보여주는 로딩)

The app loads instantly, but on app start and on every tab switch `playLoader(name)` plays a short loading
effect on purpose (user, 11/30: "하이테크놀로지로 로딩 없이 되는 것처럼"). It covers the visible direct children
of the tab with skeletons: `ldBars()` turns each card's text lines, inputs, buttons, images and dots into gray
bars, and `ldBg()` blends see-through card backgrounds down to a solid color so real text doesn't show through.
The layer is appended **inside the tab** (`.tab.ld-on` is `position: relative`), because the tab is mid-slide
when it appears and viewport coordinates would land ~20px off. The tab also starts at `scale(0.99)` (`tabIn`), so every
measured rect is divided by the tab's current scale (`TR.width / tab.offsetWidth`); without it the cover came out
~4px short and the lime `+ 추가` button showed at its edge (user, 12/2). `pointer-events: none`, so taps still work.
`LOADERS` (`user.loader`): 빛줄기 Lv.1 (default) · 흐림 한 번에 Lv.7 (cards 0.0801s apart, user's exact pick) ·
흐림 차례로 Lv.8 · 막대 밑줄 Lv.9 · 타자 Lv.10 · 모자이크 Lv.11. The mosaic redraws the card onto a hidden canvas
(`ldRaster`: backgrounds, borders, real text), then shrinks and enlarges it without smoothing (`ldPixelate`) so
each cell is the average color of its area; 22 → 14 → 9px, then 6px cells drop away one by one. There is no
off switch, only speed (`user.loadSpeed`: 빠르게 hold 180ms · 느리게 650ms). Picker and speed live in the 성장 tab
(`renderLoaderPicker`); `loaderOnLevelUp` switches to a newly opened one and it shows on the level-up screen.
Flip Tiles and Comet Outline are left out for now (user: fix them separately later). Skipped under
`prefers-reduced-motion`, while the AI agent is playing, and when `navigator.webdriver` is true (so other tests
aren't affected) unless `window._ldForce` is set. Demo: `docs/demos/skeleton-today.html`. Test: `test/loadercheck.mjs`.

## Swipe Between Tabs

The tab follows the finger (user, 12/2: "like ordinary apps", not a canned animation). Once a touch has moved
10px and is mostly sideways (`|dx| > 1.2|dy|`), `touchmove` (non-passive) locks it horizontal, calls
`preventDefault` so the page doesn't scroll, and moves `.tab.active` (`.sw-drag`) with the finger. The
neighbor tab is rendered with `renderTabContent(name)` and shown beside it as `.sw-peek` (`position: fixed`,
same left/width, `D = (innerWidth + tabWidth) / 2` away so it starts just off screen on tablets too). Past the
first/last tab it moves only 0.3x (rubber band). On release it goes over if dragged more than a third of `D`,
or flicked faster than 0.35px/ms over the last 120ms (and >50px); otherwise it springs back. Going over clicks the
real nav button with `_swCommit` set, so `switchTab()` and the tab-bar animation run as usual but the new tab gets
`.sw-in` (no `tabIn`) and **no loading effect** (`playLoader` is skipped — the tab is already visible); the old tab
stays as a fixed `.sw-ghost` while it slides out, and the page scrolls to the top. Both finish with a 280ms
ease-out; `_swBusy` ignores new touches until then. The tab bar itself doesn't follow the finger (six animated
styles); it moves when the swipe lands. Ignored: swipes that start within 24px of the screen edge (the phone's back
gesture), on inputs, inside anything that scrolls sideways, on the week-plan grid or timeline events, on the tab
bar, while a modal is open, or while the AI agent is playing. Test: `test/swipecheck.mjs`.

## Focus Mode (집중 모드 · 포모도로)

Ported from the user's pomodoro-rpg app (12/3, all nine picked). Entry: the 하루 tab card `#focus-entry-*`
(shows "오늘 N분 / 목표분" and a bar) → `openFocusPicker()` (today's highlight · undone todos · free text,
plus a fold-out settings area and today's records). If a session is already running it just reopens the screen.
- **Time is wall-clock, not a 1-second countdown.** The running session `F` lives in `ht_focusrun_v1`
  (per device, outside `K`, not synced): `acc` ms focused in earlier segments + `seg` start of the current one
  (`focusedMs()`), `restEnd`/`restLeft` for the break. A phone sleeping or the app being closed doesn't lose or
  slow time; `restoreFocusRun()` in `init()` reopens the screen. `focusTick()` runs every second and on
  `visibilitychange`.
- **Overtime**: reaching the planned length alerts once (`F.notified`) and keeps counting up ("+mm:ss", amber).
  "끝내고 휴식" (`finishFocus`) records the block and starts the break; closing (X, `exitFocus`) also records it.
  "버리기" (paused only) drops it. Break end returns to a ready state; the user taps 시작.
- **Records**: `day.focus[]` in `K.d` (synced and backed up) — `{id, at:'HH:MM' end time, task, min, plan, rate?, note?}`.
  `min` is capped at `FOCUS_CAP_MIN` 300. After finishing, a card asks 성장했어요/괜찮았어요/성장 못했어요
  (`rate`: great/ok/low) and a one-line note.
- **XP**: +5 once per block that reached `FOCUS_XP_MIN` 25 minutes, whatever the length or overtime — so short
  blocks or leaving the timer running can't farm XP.
- **Settings** in `user.focus` (synced): `work` 15/25/50/90, `rest` 5/10/15, `goal` 0–240 (daily minutes),
  `ping` 0/5/10/15 (soft tone every N focused minutes), `sound` + `vol` (background), `cheer` normal/rare/off,
  `cheers` (the user's own lines, ≤20, mixed in at double weight).
- **Sound** is synthesized with Web Audio, no files: `focusChime` (end) · `focusPing` · background
  rain/fire/white/waves/stream/birds/cafe (`ambStart`, ported from pomodoro-rpg `ambient.ts`). Background plays
  only while focus is running (`focusAmbientSync`). `focusAudio()` must be called inside a tap to unlock audio.
  Alerts also vibrate and use the service worker's `showNotification` when there is one (Android blocks `new Notification`).
- **Cheer lines** (`FOCUS_CHEERS`) appear under the buttons ~1 min in and then every ~3 min (가끔: 2.5 / 6 min)
  while focus runs. The user removed "조급함은 문 밖에 두고 오세요" and "우물을 파도 한 우물을 파라" (12/3) — don't add them back.
- 통계 tab: "집중 시간 (최근 7일)" bars (`renderFocusWeek`), green on days that met the goal, with rating counts.
- The focus screen sits above sheets (z 400 > 200), so its sound panel and rating card are inline, not sheets.
  Swipes on it are ignored (`swipeBlocked`).
- Timers still can't fire while the browser has frozen the page in the background, so the end sound/notification
  may arrive only when the app is opened again (the time itself is right).
Test: `test/focuscheck.mjs`.

## XP & Level System

Levels never end (user, 11/29). Lv.1–6 keep their thresholds and names: 새싹(0) → 도전자(100) → 습관인(250) →
마스터(500) → 레전드(900) → 신화(1500). Above that each level needs 600 more, growing by 40 per level
(`lvMin(lv)`), and has no name until the user names them (`lvLabel(info)` → "Lv.7"). `lvInfo(xp)` returns
`{lv, name, pct, prevMin, nextMin}`.

`addXP(amt)` increments XP and shows a level-up toast if threshold crossed. It also calls `flyXP(amt, onArrive)`:
a "+N" chip flies (Web Animations) from the last tap point (`_lastTap`, recorded on pointerdown within 1.5s,
else screen center) to the 오늘 tab level bar (`#today-lv`, `renderTodayLevel()`) or, if that isn't on
screen, the header badge; flights are queued so several awards play one after another. On arrival the bar
fills (CSS width transition) and, if the level went up, `playLevelUp(before, after, note)` shows a centered
card whose bar fills to 100% ("지잉"), then pops the new level and refills to the new percent; it closes
itself after ~2.3s or on tap and hands over to `openLevelScreen(info, unlocked)` — a full-screen sheet
(`#lvscreen`, an `.overlay` opened with `openModal`, so the back button closes it): a symbol slot (a glowing
placeholder ball until the app symbol is chosen at design time), the level, real totals (days · checks),
"새로 열린 것" cards (everything unlocked across all levels gained in that award; `addXP` collects them), or
"다음에 열리는 것" (`nextUnlock(lv)`) when nothing opened, XP to next level, and a full-width 확인. It never
closes itself. `prefers-reduced-motion` skips the animations and opens the screen directly. Level rewards
(쉬는 날 패스, 노력, later 새 기능) are pushed into `unlocked` by `grantLevelRewards`. Tapping the 오늘 level bar opens the 성장 tab.

The level screen also shows **this level's real check record** (`levelRecord(lv)`): one cell per day from the day the
previous level was reached (`user.lvAt[lv]`, stamped by `addXP` from 12/2 on; at most 8 weeks) to today, shaded like the
stats heatmap (`hm-0..3`). Levels reached before `lvAt` existed fall back to the last 4 weeks and say "최근 4주". Its 확인
runs `lvsConfirm()` (user, 12/2 — "A+B"): the glowing ball and the record cells with a check are cloned into a fixed
`.unl-fx` layer before the sheet closes, the 성장 tab slides in (`_swCommit`, so no loading effect), the first unlocked
item's spot is scrolled to (`data-k` on picker buttons: `nav-<id>`, `ai-<id>`, `ld-<id>`; 쉬는 날 패스 / 노력 go to the
"가진 것" line `#g-owned` under the level card, `owned-rest` / `owned-effort`), the ball arcs there and drops like a seed
(ring), the record cells fly in after it, line up in the spot's shape ("체크한 N일로 짓는 중"), merge, and the real item
appears. Every unlocked item then gets a transient "새로 열림" badge (`.lv-new`). A small underlined gray **Skip** near
the bottom (`.unl-skip`) ends it at once. `prefers-reduced-motion` just switches tab, scrolls and badges. Unlocked
entries carry `key` for this. Demo of the candidates: `docs/demos/unlock-reveal.html`. Test: `test/unlockcheck.mjs`.

XP rules (user, 11/29 — counted, not per-item, so making more habits/goals/todos is not a farm):
- Habits: a day is worth `DAY_HABIT_XP` 40 split across the habits that existed that day (`habitShareXP`);
  최소 버전 is half. Everything goes through `awardHabitXP` and the `paid[date]` ledger. All done +20 (`dayBonus`).
- Streaks: once per habit at 7 / 30 / 100 days → +30 / +100 / +300 (`awardStreakMilestones`, `user.streakMs`).
  There is no per-check streak bonus any more.
- Goals: no XP for adding; the goal card's 달성 button gives +30 the first time (`toggleGoalDone`, `g.awarded`).
- 실천 항목 +5 the first time it is done (`t.awarded`) · 오늘 할 일 ✓ +3, at most 5 per day ·
  일정 평가 +5, at most 3 per day (`review.paid`) · 하이라이트 +15 · 주간 돌아보기 +15 · 업적 +30 · 첫 습관 +20 · 집중 +5 per block of 25+ min.
- `recalcXPv2(quiet)` rebuilds old XP under these rules once (`user.xpVer = 2`), including `paid` and `dayBonus`.
  At startup it runs quiet (raw `setItem`, no dirty mark) so a stale device can't overwrite newer cloud data;
  after `loadFromCloud()` it runs again normally if the cloud brought back an old-rules user. 집중 XP from before
  12/3 can't be recounted (it wasn't stored; `day.focus` exists since then). Tests that seed `ht_user_v2` should include `xpVer: 2`. Test: `test/xp2check.mjs`.

Level rewards (XP 이득, user 11/29–30), granted per level gained by `grantLevelRewards(lv, u)` and shown on the
level-up screen: a **쉬는 날 패스** (+1 per level, max `REST_MAX` 5, `user.restPass`) and **노력** unlocks
(`EFFORT_LV`: 보통 Lv.3, 깊게 Lv.5 — `agentEffort()` falls back if the pick is locked, the menu shows locked ones).
A pass is spent by the user, never automatically: `useRestPass(i)` turns the latest missed due day in the last 3
days (`restableDay(h)`, not for 주 N회 habits) into `h.rest[date]`. In `habitPeriodsDetailed` a rest day counts as
done (so the streak isn't broken) but carries `rest: true`: `successRate` leaves it out, and `streakCount` /
`maxStreak` skip it (it doesn't add to the number). No XP for rest days. Buttons: the recovery card and the habit
long-press menu. `recalcXPv2` gives existing users `min(5, lv-1)` passes. Test: `test/rewardcheck.mjs`.
**AI use is never limited by level** (user, 11/30): everyone gets the server's 150/person/day. A level-based cap
was tried and removed — tying AI to XP pushes people to farm easy habits (the same reason coins were dropped).
Old `user.aiUse` fields left in saved data are unused.

**Coins (코인, user 12/1 · built 12/4)** — a separate in-app currency (not real money) kept in `user.coin`
(`{since, bal, day:{date:earned}, allDone:{date}, streak:{habitId:lvl}, week:{weekStart:'good'|'ok'|'half'|'none'}, log}`,
synced with `K.u`). Numbers live in `COIN`. Per habit per day `habitShareCoin`: 10 ÷ max(5, habits that day), half for
최소 버전, ×2 if the habit's success rate is under 50%, nothing until the habit is 3 days old. `awardHabitCoin` keeps a
per-date ledger on the habit (`h.coinPaid`) like `paid`, so uncheck/recheck pays nothing twice; it's called from
`awardHabitXP`, so every check path pays coins. All done +5 (`awardAllDoneCoin`). Daily earnings (share + all done) are
capped at 40 (`coinGiveDaily`); streak +20/+80/+300 at 7/30/100 (`awardStreakCoin`, called **before**
`awardStreakMilestones` loads the user — loading first and saving after overwrote the coin record) and weekly results are
outside the cap. `settleCoinWeeks()` (in `init()`) settles each finished week once (Sunday-start weeks, rest days left
out): ≥80% → +15, <30% → half the balance. Coins start on the first coin earned (`since`); earlier weeks and records are
never paid or charged, and a device that never earned a coin writes nothing at startup (an empty device must not
overwrite the cloud). Balance shows in the 성장 tab "가진 것" line (`owned-coin`). Spending (스킵권 · 내가 만든 보상 · 배당)
comes next. Test: `test/coincheck.mjs`.

Achievements defined in `ACHS` array; each has an `ok(habits, user)` predicate checked after every state change via `checkAchs()`.

## Analysis Tab (no own API key any more)

The analysis tab used to call the Anthropic API straight from the browser with the user's own key. It overlapped
the app's server AI, so it was removed (user, 12/2): no key card, no "AI 분석 받기", and `dropOldApiKey()` in
`init()` deletes a key left on the device. The tab keeps the 시간대 · 자주 놓치는 습관 analysis and the server AI cards.

## Growth Prediction: calc vs AI

The 목표 tab's 성장 예측 shows the simple calc (`predCalc`: total checks + average success rate × habits × days)
labelled "· 계산". "AI로 자세히 읽어보기" (`requestGrowthForecast`) now sends `calc: {now, m3, y1}` to
`/api/growth-forecast`, and the server asks the model for its own `numbers: {m3, y1, why}` — the same cumulative
count, read from the record's trend. `sanitizeNumbers()` drops anything below the current total or beyond
habits × days. The app saves them in the forecast store (`fc.nums`, `{madeAt, now, m3, y1, cm3, cy1, why}`, last 8),
shows them beside the calc numbers and as a dashed line on the chart, and hides them once 3 months have passed.
After 3 months / 1 year it shows "계산 · AI · 실제" with which side was closer (`checksUpTo(date)`). The server must be
redeployed (Render) before the AI numbers appear. Test: `test/predaicheck.mjs`.

## AI Server Provider

`server/llm.js` picks the model: `AI_PROVIDER=claude` → `server/claude.js` (Sonnet 5.5 by default,
`AI_CLAUDE_MODEL` / `AI_CLAUDE_EFFORT`), otherwise Gemini. Claude is refused when `ALLOWED_EMAILS`
is empty (it costs money). The AI 비서 has an effort chip left of its input, labelled in Korean
("노력 빠르게 / 보통 / 깊게" for `low/medium/high`) and shown only when the server's `GET /` says
`provider: 'claude'` (`_aiProvider`, read by `wakeAiServer()`; with Gemini the chip would do nothing);
the pick lives in `user.aiEffort` (synced) and goes out as `effort` on `/api/day-agent`. The
server accepts only those three values. Env var names avoid `CLAUDE_*` because tooling sets those.

## Visible AI Agent (보이는 AI 비서)

The AI 비서 lists its actions in chat with an "이대로 적용" button — that is the user's
confirmation step. Pressing it runs `applyAgentActions(idx)`, which plays each action on screen:
`agReveal(a)` goes to the action's tab (the cursor presses the tab bar, then `gotoTab`), scrolls the
target into view, then the cursor flies there, presses, and `runAgentActions([a])` applies just that
one action. `agTarget(a)` maps all 20 action types to a tab + element (falling back to the section
container). During play the screen edge glows (`.ag-glow`, opacity-only animation — animating
box-shadow overheats devices), a comet trail follows the cursor (canvas), and tapping anywhere pauses.
The done card offers 되돌리기, which restores a localStorage snapshot of `AG_STORES()` taken before
the run. `prefers-reduced-motion` applies everything at once. All colors come from `--agent`
(temporary until the theme is chosen). `runAgentActions(actions)` is the pure apply step — tests that
only check logic should call it directly. Test: `test/agentplaycheck.mjs`.

## Modals

`openModal(id)` / `closeModal(id)` toggle `.open` class on `.overlay` elements.
`.sheet` carries `max-height: 88vh; overflow-y: auto`, so long modals scroll instead
of running off the bottom of the screen — do not remove it. The add-habit modal doubles as edit-habit modal: `editingHabitIdx` tracks whether `addHabit()` should insert or update.

## Key Patterns

- `$('id')` — shorthand for `document.getElementById('id')`
- `todayStr()` — returns `YYYY-MM-DD`
- `uid()` — generates random 8-char alphanumeric IDs
- `esc(s)` — HTML-escapes strings; must be used for any user-supplied strings in `innerHTML`
- CSS variables in `:root` — accent `--primary: #b3f000` (lime green), background `--bg: #0a0a0a`
- Charts go through `drawChart(key, canvasId, config)`, which loads Chart.js if needed, bails
  if the canvas left the DOM while loading, and destroys the previous instance before creating
  a new one (canvas reuse throws otherwise). Instances live in the `CHARTS` registry; clear one
  with `killChart(key)`. Never call `new Chart()` directly.
- If Chart.js can't be fetched (offline), `drawChart` gives up quietly — the rest of the tab
  still renders. Keep it that way: the numbers and heatmap matter more than the graph.
- PWA manifest and icon generated dynamically at runtime via canvas — no static manifest file.
  `drawGrass()` draws the stats-tab heatmap grid by hand (emoji render differently per device);
  `generateIcon()` is the rounded-square version and `generateMaskableIcon()` the full-bleed one
  Android crops. `GRASS` runs greener than the on-screen `.hm-*` colors on purpose — the exact
  screen values go muddy at 44px.
- The app is started by an IIFE at the **bottom** of the script. It has to run after the
  consts above it are initialized — when it sat mid-file it crashed reading `ICON_BG`.
- Small gray explanatory text (`section-sub`, `fg-hint`, `notif-row-desc`, picker `desc`, and the like)
  ends in a noun: "날짜별 저장 · 누르면 그날로 이동", not "~해요" and not "~함/~음". Sentences stay where
  the app or the AI 비서 is talking to the user (agent replies, the weekly review lines) and in warnings.
- Download filenames must be ASCII. Browsers drop a non-ASCII `download` attribute
  entirely and save the file as extensionless `download`.
