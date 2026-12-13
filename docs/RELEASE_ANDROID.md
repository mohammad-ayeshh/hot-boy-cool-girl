# Releasing the Android app (Google Play)

*Rewritten 2026-12-13 for the free game. The old guide (2026-10-31) sold a `full_game` unlock for $2.99 and turned on
`PAYWALL_LIVE` on launch day: **both are cancelled**. The game is free, every chapter is open, and the only thing for sale
is the optional `all_skins` product (doc 12.6 ON HOLD, 12.7, decision log 2026-12-05 and 2026-12-12).*

**Never do these:** don't create a `full_game` product, don't set `PAYWALL_LIVE = true` in `src/game/unlock.ts`
(it would lock Chapters 3 and up on the website and in the app), don't add ads.

The click-by-click order in Play Console is in [`PLAY_CONSOLE_STEPS.md`](PLAY_CONSOLE_STEPS.md); every form answer
is in [`store/google-play.md`](store/google-play.md). This file is the big picture plus the computer side.

## 0. Before you start
- The app ID is `io.github.mohammadayeshh.hotboycoolgirl`. **It can never change after the first upload.**
- The upload key is `C:\Users\pocke\hbcg-keys\hbcg-upload.jks` (alias `upload`). Only you know its password. Keep the
  file and the password backed up in two places: losing them makes updates very hard.
- Live things the store forms must mention: the anonymous play stats (doc 13.9) and the best-time records, where the
  nickname a player types is shown publicly (doc 13.10). Both are already in the Data safety answers.

## 1. Android Studio (done 2026-10-31)
Installed with `winget install Google.AndroidStudio` (2026.2.2, brings Java 25 in
`C:\Program Files\Android\Android Studio\jbr`), the SDK in `%LOCALAPPDATA%\Android\Sdk` (platform 36, build-tools 36.0.0,
platform-tools). `JAVA_HOME` and `ANDROID_HOME` are set for the user. Gradle 8.14 can't run on Java 25, so the wrapper is
**Gradle 9.1.0** (`android/gradle/wrapper/gradle-wrapper.properties`); if `npx cap` ever regenerates `android/`, set it again.

## 2. Try the app on your phone
```bash
npm run app:sync
```
```bash
npm run app:open
```
- `app:sync` builds the game for the app and copies it into `android/`; run it after every game change.
- `app:open` opens Android Studio: plug the phone in with USB debugging on and press ▶ Run.
- **Easier:** the test APK from GitHub, rebuilt on every push to `main`:
  https://github.com/mohammad-ayeshh/hot-boy-cool-girl/releases/download/apk/hot-boy-cool-girl.apk
  It has the solo test, is signed with the project's **test key** (not the Google Play key), and purchases don't work in
  it. **Uninstall it before installing the app from Google Play** (same app, different key).

## 3. Make the upload file (signed app bundle)
1. Raise `versionCode` (and `versionName`) in `android/app/build.gradle` for **every** upload. Google refuses a
   number it has seen before.
2. Run `D:\work\claude projects\hbcg-release\make-signed-bundle.ps1` (exact command in `PLAY_CONSOLE_STEPS.md` step 1).
   It runs `app:sync` and the release build, then asks for your key password and checks the signature.
   **You type the password; Claude never does.**
3. The signed file is `D:\work\claude projects\hbcg-release\hot-boy-cool-girl-v<versionCode>.aab` (v2 for the first
   upload). That is the file you upload; never the old `-v1.aab`.
- The Play build must **not** be built with `VITE_TEST_BUILD=1` (solo test) or `VITE_SITE_APK=1` (website update button);
  `app:sync` uses neither.

## 4. Google Play Console (the order)
Details and exact answers: [`PLAY_CONSOLE_STEPS.md`](PLAY_CONSOLE_STEPS.md).
1. **Create app:** "Hot Boy & Cool Girl", game, **free**. (Free can never be changed to paid later; that's fine, the
   money comes from the optional skins purchase.)
2. **App content forms:** privacy policy (the website's privacy page), ads = no, app access = no login, content rating,
   target audience, Data safety (stats + record nicknames). Answers in `store/google-play.md`.
3. **Store listing:** text and images from `docs/store/`.
4. **Internal testing:** upload the signed `.aab`, add your own Gmail, install from the link, play a level with a friend.
5. **Merchant account** (Monetize › set up): needed to sell anything. Only you fill it in (bank details).
6. **In-app product `all_skins`:** one-time, **1.000 JOD**, "Every skin", activate it. It only appears after a bundle
   is uploaded. Once it's active, the "Get every skin · 1 JD" button shows in the Play app by itself (no code change).
7. **License testing** (Settings): add your Gmail, so you can buy `all_skins` in tests without being charged. Test the
   purchase, then uninstall, reinstall and open the app: the skins should come back by themselves (the app asks Google
   Play what you own when it starts; the Settings "Restore my purchase" button only shows when the old paywall is on).
8. **Closed test: at least 12 testers, opted in for 14 days in a row** (rule for new personal accounts). Friends and
   family count. Ask them in pairs so they can play together. They join with the opt-in link and install from Google Play.
9. After 14 days: **Apply for production** (Google asks a few questions about the test), then send a release to Production.

## 5. Launch day
1. Raise `versionCode`, build and sign a new bundle, send it to **Production**.
2. Nothing in the game switches on: it stays free, the website keeps every chapter. The skins purchase already works
   from step 4.6.
3. When the store page is live, put the Google Play link on the website (`src/game/links.ts`, the about page) and
   decide with Claude whether the website keeps its "Download for Android" APK button (see below).

## Good to know
- The app and the website play together: friends only need the same *play version* (`src/game/version.ts`).
- Skins bought in the app are saved on the phone and restored from Google Play on a new phone when the app starts. No server checks it;
  that's accepted (doc 13.6, no anti-cheat).
- Skins can't be bought on the website or iPhone: they're earned with gems there (100 💎 each).
- iPhone (App Store, $99/year) needs a Mac or a cloud build service. Later.

## The APK on the website
The website's **Download for Android** button gives
https://github.com/mohammad-ayeshh/hot-boy-cool-girl/releases/latest/download/hot-boy-cool-girl.apk .
`.github/workflows/android-site-apk.yml` rebuilds it **on every push to `main` that changes the game** and picks the next
tag itself (v1.0.0, v1.0.1, …); a tag pushed by hand or the Actions tab also works. It's a normal release build (no solo
test, not debuggable) with `VITE_SITE_APK=1`, so its "Update needed" button downloads the newest APK instead of opening
Google Play. It is signed with the **test key**, not the upload key, so players must uninstall it before installing from
Google Play (the website says so). Once the game is on Google Play, the plan is to replace the button with the store link.
