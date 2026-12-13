# Play Console, click by click

*Written 2026-12-13. From "Create app" to "closed test running", then production. The long answers (texts, forms)
are in [`store/google-play.md`](store/google-play.md); the big picture is in [`RELEASE_ANDROID.md`](RELEASE_ANDROID.md).*

**🔒 = only you can do this step** (passwords, bank details, accepting terms, publishing). Claude never does these.
Google moves buttons around sometimes: if a name is a little different, pick the closest one.
The game is free. The only product is `all_skins`. **Never create `full_game`.**

## A. On your computer (once per upload)
1. 🔒 **Make the signed app file.** Open PowerShell and run:
   `powershell -ExecutionPolicy Bypass -File "D:\work\claude projects\hbcg-release\make-signed-bundle.ps1"`
   It builds the game, then asks for your upload key password. Type it (nothing shows while you type).
   Result: `D:\work\claude projects\hbcg-release\hot-boy-cool-girl-v2.aab`. Upload that file, never the old `-v1.aab`.
2. 🔒 **Make a Gmail just for the game** (for example a "hotboycoolgirl" address). Google shows it publicly on the store page.

## B. Create the app
3. Open https://play.google.com/console › **All apps** › **Create app**.
   - App name: `Hot Boy & Cool Girl: Co-op`
   - Default language: **English (United States)**
   - App or game: **Game**. Free or paid: **Free**.
4. 🔒 Tick the two declarations (Developer Program Policies, US export laws) and press **Create app**.

## C. "Set up your app" (Dashboard › Policy › App content)
Each item is a small form. All answers: `store/google-play.md`, section "Answers for the Play Console forms".
5. **Privacy policy:** `https://mohammad-ayeshh.github.io/hot-boy-cool-girl/privacy.html`
6. **App access:** all functions are available without special access.
7. **Ads:** No ads.
8. **Content rating:** start the questionnaire, use the game's Gmail, category Game, answers as in the doc. 🔒 Submit.
9. **Target audience:** 13–15, 16–17, 18+. Nothing under 13.
10. **Data safety:** fill in the table from the doc exactly (6 data types, nothing shared). 🔒 Submit.
11. **News app:** No. **Government app:** No. **Financial features:** none. **Health:** none. **Advertising ID:** No.
12. **Store settings** (Grow › Store presence › Store settings): category **Game › Puzzle**, tags co-op, multiplayer,
    platformer, puzzle, casual; email = the game's Gmail; website = the about page from the doc.
13. **Main store listing** (Grow › Store presence › Main store listing):
    - App name, short description, full description: copy from the doc.
    - App icon: `public/icons/icon-512.png`. Feature graphic: `docs/store/feature-graphic.png`.
    - Phone screenshots: `docs/store/screenshot-1` to `screenshot-4`, in that order. **Not** screenshot 5.
    - Press **Save**.

## D. Internal test (just you, to check the file works)
14. **Test and release › Testing › Internal testing › Testers** tab: **Create email list**, name it "Me", add your own
    Gmail (the one on your phone). Save, and tick the list.
15. **Releases** tab › **Create new release**.
    - 🔒 If it asks about app signing, choose **Use Google-generated key** (recommended) and accept.
    - Upload `hot-boy-cool-girl-v2.aab`. Release notes: `First test version.`
    - **Next** › 🔒 **Save and publish** (or "Start rollout to Internal testing").
16. On the Testers tab, copy the **Join on the web** link. On your phone:
    **uninstall the APK from GitHub or the website first** (same app, different key, it would block the install),
    open the link, **Accept invite**, then install from Google Play. Play one level with a friend.

## E. Selling the skins (needs the upload from step 15)
17. 🔒 **Monetize with Play › Monetization setup › Payments profile**: create the merchant account. Your legal name,
    address, bank account and tax info. Only you fill this in. If your country isn't in Google's list, stop and tell Claude.
18. **Monetize with Play › Products › One-time products › Create one-time product.** Copy the fields from the doc:
    ID `all_skins`, name `Every skin`, the description, not consumable, price **1.000 JOD** (let Google fill other
    countries). If it asks for a purchase option: ID `buy`, type **Buy**. Save. 🔒 **Activate.**
19. **Settings › License testing:** add your own Gmail (and later every tester's). License response:
    **RESPOND_NORMALLY**. Save. License testers can buy without being charged.
20. Check on your phone: open the app › 👕 **Skins** › **Get every skin · 1 JD** shows. Buy it (Google shows a test
    card). Then uninstall, reinstall and open the app: the skins come back by themselves.
    The button can take a few hours to appear after you activate the product.

## F. Closed test (12+ testers, 14 days)
21. Ask **16–20 people** (not just 12, in case some drop out), **in pairs** so they can play together. Get the Gmail
    address each one uses for the Play Store on their phone. Plan: `MARKETING_PLAN.md` 2.6.
22. **Testing › Closed testing** › the track ("Closed testing - Alpha") › **Manage track**.
    - **Testers** tab: **Create email list** "Closed testers", paste all the Gmail addresses, Save, tick the list.
      Feedback: your feedback Google Form link or the game's Gmail.
    - **Countries / regions** tab: add all countries.
23. **Releases** › **Create new release** › **Add from library** › pick the `v2` bundle you already uploaded (no new
    file needed). Release notes: `Closed test. Please play with your partner and tell us what was confusing.`
    **Next** › 🔒 **Save and publish**.
24. 🔒 **Publishing overview** (left menu): **Send changes for review**. Google checks the app first (a few days). You get an email.
25. After it's approved: copy the **Join on the web** link from the Testers tab and send it to the testers with this:
    *"1. Uninstall any older Hot Boy & Cool Girl app. 2. Open this link with the same Google account as your phone's
    Play Store. 3. Tap Become a tester. 4. Tap the Google Play link and install. Please stay a tester for 14 days."*
    Also add their Gmails in **Settings › License testing** (step 19), so they can try the skins purchase free.
26. **The 14-day rule:** the clock counts days with **at least 12 testers opted in**, 14 days in a row. Don't remove
    anyone, and ask testers not to leave the test. Ask them to play a few times during the two weeks: Google asks how
    they used it.
27. Fixes during the test are fine: ask Claude for the fix and a higher versionCode, run step 1 again, then in the closed
    track **Create new release** › upload the new file › 🔒 **Save and publish** › 🔒 send for review.
28. Keep short notes: who tested, what they found, what you fixed. You need them for step 29.

## G. Production
29. After 14 days the Dashboard shows **Apply for production**. 🔒 Answer the questions: how you found testers, what
    they told you, what you changed, why the app is ready. Google answers in about a week.
30. After approval: ask Claude for a release build (higher versionCode), run step 1, then **Production** ›
    **Create new release** › upload › countries › 🔒 **Start rollout to Production**.
31. Tell Claude the store link, so it goes on the website and in `src/game/links.ts`.

## Only you (summary)
- Typing the upload key password (step 1, every upload).
- Making the game's Gmail (step 2).
- Accepting Google's declarations and terms (steps 4, 15 app signing).
- Submitting the content rating and Data safety forms (steps 8, 10).
- Every **Save and publish**, **Send changes for review**, **Start rollout** (steps 15, 23, 24, 27, 30).
- The merchant account: bank, address, tax (step 17).
- Activating the `all_skins` product (step 18).
- Choosing testers, sending them the link (steps 21, 25), and the production application (step 29).
