# Play stats: work plan and progress

Design rules: `docs/GAME_DESIGN.md` 13.9. This file is the to-do list that sessions hand to each other.

**How to continue in a new session:** read this file, do the next unchecked step (steps 1, 2 and 3 are
independent and may run at the same time), tick it, add a one-line note below it (commit, what's left).
**Never push to `main` or deploy a Worker without the owner's yes.**

## Status
- [x] **Step 0:** design record (doc 13.9 + decision log), this file, `CLAUDE.md` pointer.
- [x] **Step 1:** the stats Worker + stats page (`stats/`).
  2026-12-09: built and tested locally (`wrangler dev`): good batches stored, unknown events dropped, wrong origin
  403, 20 KB 413, bad JSON 400, wrong password 401, summary numbers right, clean-up deletes only old rows, page
  fits a phone. `npm run check:stats` 29/29. NOT deployed: the live D1, `database_id` in `wrangler.toml`,
  `STATS_KEY` and `wrangler deploy` are step 4 (owner). Level table shows average win time and stars (no star
  targets in the Worker).
- [x] **Step 2:** the tracker in the game and the website (`src/net/stats.ts` + hooks).
  2026-12-09: built; Settings has the "📊 Share anonymous play stats" switch (stored as `hbcg.stats.off`; shown
  off and disabled when the browser sends GPC/DNT). Tested in the browser against the local Worker: two tabs
  made and joined a room → open, room_create/room_join, paired (host/guest), 1-1 start + win (time, deaths,
  stars) on both, 1-2 start + quit, a faked "page hidden" sent `level_end hidden` at once; website visit + Play
  click arrived (`app: site`) and the game opened from it says `from: website`; switch off → 0 requests;
  Worker stopped → game fine, no console errors. Not tested here: real phones (model from Chrome's hints,
  sendBeacon on a phone closing the app), the Android app's `https://localhost` origin.
- [x] **Step 3:** website button, privacy text, Cloudflare Web Analytics.
  2026-12-09: "Play in your browser" is the main button for everyone
  (hero + "Get the game"), the APK is "Android app (optional)"; privacy page rewritten (what is counted, never
  collected, 12 months, Settings switch, GPC/DNT, Web Analytics); `links.ts` comment and the Data safety
  answers in `docs/store/google-play.md` updated. 2026-12-10: site `mohammad-ayeshh.github.io` added in
  Cloudflare Web Analytics (owner's account); its public token is in the script in `about.html` and
  `public/privacy.html` (not in `index.html`, so the app never loads it).
- [x] **Step 4:** test everything together, then deploy and push (owner).
  2026-12-12: the owner checked `/stats` and Web Analytics: it works. Real phone in the browser game seen
  (Dec 11, a Galaxy A55 in Germany, Chapters 8-12). **Not working yet: the Android app.** The website's "Download
  APK" button gives the v1.0.0 release (2026-12-01), which is older than the tracker, so app players send nothing
  (the owner's S23 played 1-3 in it on 2026-12-12 and only its website visit and APK tap arrived). Fix: a new
  site APK release (tag `v1.0.1`, `android-site-apk.yml`), with the owner's yes; then check `app: app` rows arrive.
  Local tests all done 2026-12-09 (see the Step 4 list below). 2026-12-10 live: D1 `hbcg-stats` made (region
  EEUR, id in `stats/wrangler.toml`), `schema.sql` applied with `--remote`, Worker deployed to
  `https://hbcg-stats.mohammad-ayeshh.workers.dev` (cron 04:00 UTC), the owner set `STATS_KEY` in the
  dashboard (Workers → hbcg-stats → Settings). Checked from outside: `/stats` 200, game-origin preflight 204,
  other origin 403, `/api/summary` 401 without the right password; the relay still answers. Pushed 2026-12-10
  (30a1f49; Pages and test APK builds green). The live website loads the Web Analytics beacon (`/cdn-cgi/rum`
  204) and sends its batch to `/e` (204) after 15 s; those test visits are in the live numbers. **Left:** the
  owner plays one level on a real phone and sees it on `/stats`, and looks at Cloudflare → Web Analytics.
  Later: the Play Console Data safety form.

## Why
After the owner posted the game, many people played, but there was no way to see how many, when, on what
phone, or where they stopped. Chosen: **Cloudflare Web Analytics for the website + our own anonymous tracker
for the game**. Neither uses cookies or Google, so players have nothing to be scared of. The same work makes
**"Play in your browser" the main website button for everyone** (people were scared to install the APK) and
rewrites the privacy page honestly (it said "no tracking").

## API contract (steps 1 and 2 both follow it)
`POST https://hbcg-stats.mohammad-ayeshh.workers.dev/e`, body sent as `text/plain` (so `sendBeacon` needs no
CORS preflight), JSON:
```
{ v: 1, pid: "<22-char random>", sid: "<random per page load>", app: "web" | "app" | "test" | "site",
  ver: <PROTOCOL / play version>, from: "room-link" | "website" | "utm:<source>" | "direct" | "<referrer host>",
  dev: { os, osv, model, browser, w, h, lang },   // model from navigator.userAgentData high-entropy hints when available
  ev: [ { t: <ms since session start>, e: "<event>", lv?: "3-2" | "custom", a?: number, b?: number, c?: number, s?: string } ] }
```

| e | when | fields |
|---|---|---|
| `open` | game or site page loaded | — |
| `room_create` / `room_join` | room made / join pressed | — |
| `room_fail` | create/join failed | `s`: `timeout` \| `net` |
| `paired` | both phones in the room | `s`: `host` \| `guest` |
| `level_start` | `doStart()` | `lv`, `s`: role |
| `level_end` | won / quit / app hidden / friend dropped | `lv`, `s`: `win` \| `quit` \| `hidden` \| `drop`, `a`: seconds, `b`: deaths, `c`: stars |
| `designer` | level designer opened | — |
| `site_play` / `site_apk` / `site_feedback` | website button clicks | — |
| `js_error` | `window.onerror` (max 3 per page load) | `s`: first 120 chars of the message |

Unknown events are dropped. Worker limits: body ≤ 8 KB, ≤ 50 events per batch, strings trimmed, numbers
clamped, same origin allow-list as `relay/src/index.js` (includes `https://localhost` for the Android app).
Answer: `204`. Both phones send their own events; level numbers on the stats page count the host's rows (`s`
of `level_start` = role) so a pair is not counted twice.

## Step 1: the stats Worker + stats page (`stats/`)
- `stats/wrangler.toml` (name `hbcg-stats`, D1 binding `DB`, daily cron), `stats/schema.sql`,
  `stats/src/index.js`, `stats/src/validate.js` (pure, testable from Node), `stats/src/page.js` (the page),
  `stats/README.md`.
- D1: `sessions` (sid, pid, first_t, last_t, app, ver, src, country, os, osv, model, browser, w, h, lang) and
  `events` (sid, pid, t, e, lv, a, b, c, s).
- `POST /e`: validate → upsert session (country from `request.cf.country`, IP never stored) → insert events.
- `GET /stats`: one page, no libraries, asks for the stats password once, calls `GET /api/summary?days=N` with
  `Authorization: Bearer <key>` checked against the `STATS_KEY` secret. Shows players today / 7 / 30 days, new
  vs returning, players per day, hour of day, web / app / test APK, OS, phone models, browsers, countries,
  where they came from, rooms made / paired / failed, the **level funnel** (people started, won, never won, quit,
  average win time, deaths and stars; red rows where fewer than half ever won), the last 50 sessions (the
  "who"), top errors.
- Cron: delete rows older than 365 days.
- `npm run check:stats` (`tools/stats_check.ts`): good and bad batches through `validate()`.
- Owner: `npx.cmd wrangler@4 d1 create hbcg-stats` (the id goes into `wrangler.toml`), apply the schema,
  `npx.cmd wrangler@4 secret put STATS_KEY` (the owner picks and types the password), deploy. In PowerShell use
  `npx.cmd`; Git Bash and PowerShell keep separate wrangler logins.

## Step 2: the tracker (`src/`)
- `src/net/stats.ts`: `track(e, fields?)`; `STATS_URL` is the live Worker, but `http://localhost:8787/` on the
  dev server. Player id `hbcg.pid` (localStorage), session id per page load, device info (`device.isNativeApp()`
  → `app`, `VITE_TEST_BUILD === '1'` → `test`), `from`. Queue; send every 15 s or at 10 events with
  `fetch(..., { keepalive: true })`, `navigator.sendBeacon` when the page is hidden. Off when the Settings switch
  is off or GPC/DNT is set. Never throws.
- Hooks in `src/online/game.ts`: `create()` / `join()`, partner arrives, `doStart()`, `doFinish()`, `leaveToMap()`,
  partner lost, page hidden during play, designer opened. Nothing in `?lab`, `?solo`, the Feel Lab.
- `src/game/prefs.ts`: `stats` pref (on by default) + Settings switch: "Anonymous: counts plays, levels and phone
  type. No names." with a link to the privacy page.
- `src/site/main.ts`: `open` + Play / APK / feedback clicks (`app: "site"`). Game boot: `open` + `js_error`.
- `PROTOCOL` doesn't change (no new messages between phones).

## Step 3: website, privacy, Web Analytics
- `about.html`: "Play in your browser" first and primary for everyone (today only iPhones, `src/site/site.css`
  `.ios .play`); the APK becomes "Android app (optional)"; a line "Nothing to install: it runs in your browser.
  Your friend can join from a link."
- Cloudflare Web Analytics: the owner adds the site in the dashboard (Web Analytics → Add a site →
  `mohammad-ayeshh.github.io` → JS snippet) and gives the token (public). The snippet goes in `about.html` and
  `public/privacy.html` only (never `index.html`: the app build uses it).
- `public/privacy.html`: exactly what is counted and never collected, Web Analytics without cookies, 12 months,
  the Settings switch, GPC/DNT. Also the comment in `src/game/links.ts` and the Data safety note in
  `docs/store/google-play.md` (App activity, App info and performance, Device or other IDs; not shared, not sold).

## Step 4: test together, go live (owner)
1. `npm run build`, `npm run check:stats`, `check:routes`, `check:custom` green.
2. In `stats/`: `npx wrangler@4 d1 execute hbcg-stats --local --file=schema.sql`, a local `STATS_KEY` in
   `stats/.dev.vars` (gitignored), `npx wrangler@4 dev` (port 8787).
3. `npm run dev:http`, two tabs: open the website, create a room, join from the other tab, win 1-1, start 1-2 and
   leave to the map, hide a tab. The local D1 must show 2 sessions, `paired` on both, `level_start` and
   `level_end win` for 1-1 with time and stars, `level_end quit` for 1-2, `hidden`.
4. Settings switch off → no requests. Worker stopped → the game still plays, no console errors.
5. Bad input: wrong origin → 403, a 20 KB body refused, unknown events dropped.
6. `localhost:8787/stats`: wrong password refused, right one shows the numbers from 3.
7. With the owner's yes: create the live D1, set `STATS_KEY`, deploy the Worker, push to `main`. The owner plays
   one level on the phone and sees it on the live `/stats` within a minute, and the website visit in Web Analytics.
