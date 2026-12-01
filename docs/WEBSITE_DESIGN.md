# Game website design (draft)

*Drafted 2026-12-01. Status: **APPROVED 2026-12-01**: the owner accepted all five recommendations in section 11 (look A, a normal release APK, the APK warning line, a short feedback form, replace `about.html`). Building starts with step 1 of section 12.*

One colourful, joyful page that introduces anyone who opens it to the game. It has 3D animation, a download link for
the Android APK, a button to play in the browser, and a link to a Google Form that sends us their feedback.

## 1. Who it's for and what it must do

Someone taps a link a friend sent them, a link from a video, or one from Reddit. Usually they're **on a phone**.
Within 5 seconds they should know:

1. **What it is.** A puzzle game for two friends, each on their own phone. He's fire, she's water.
2. **That it looks fun.** Bright, alive and a bit silly, not a serious "product page".
3. **What to do next.** One big button to **download for Android**, one to **play now in the browser**. Further down,
   after they have played, a button to **tell us what you think** (the Google Form).

## 2. Where it lives

- It **replaces `public/about.html`**, so it has the same address:
  `mohammad-ayeshh.github.io/hot-boy-cool-girl/about.html`. The game's own "About the game" link and every link already
  shared keep working. The press kit stays at the bottom of the page.
- It is hosted free on GitHub Pages, like the game.
- **The APK goes on GitHub Releases** (in the same repo). Every push already builds a *test* APK onto a fixed release
  called `apk` (with the solo test inside). The public page needs its own release with a normal APK and a fixed link
  (Q2).
- **As built (2026-12-01):** `about.html` now sits at the project root as a second Vite page (`vite.config.ts`
  `build.rollupOptions.input`; the app build leaves it out), so it can use the game's code. Its code is in `src/site/`
  (`main.ts`, `scene.ts`, `heroes.ts`, `site.css`). `tools/store_assets.py` only makes the press images, which stay in
  `public/press/`.

## 3. The page, top to bottom

| # | Section | What's in it |
|---|---|---|
| 1 | **Hero (3D)** | A full-screen 3D scene: Hot Boy and Cool Girl standing on two floating temple stones, fire sparks on his side, water drops on hers, gold rune dust between them. Big title "Hot Boy & Cool Girl", the line *"Fire and water. Save each other."*, and two buttons: **Download for Android** and **Play in your browser**. |
| 2 | **"Two phones. One temple."** | Three short cards that pop in one after another: *Each on your own phone* · *Only 3 buttons: left, right, jump* · *Sofa or far apart on a call*. |
| 3 | **"He's fire. She's water."** | The rule of the game in one picture: lava safe for him and deadly for her, water the other way round. The 3D characters slide in from the sides as you scroll. |
| 4 | **Puzzles that make you talk** | The five big ideas as playful tiles with an icon: Hold the button · Different eyes · Secret codes · Don't touch · Make your own levels. |
| 5 | **Screenshots** | The 5 store pictures in a swipeable row that tilts a little in 3D as you swipe. |
| 6 | **100 levels · 13 chapters** | Big counting numbers (0 → 100, 0 → 13) and a strip of the chapter backgrounds. |
| 7 | **Get the game** | The download button again, plus 3 tiny install steps (section 8), and "or play free in your browser". |
| 8 | **Tell us what you think** | A friendly card: *"Played it? We read every answer."* and a big **Send feedback** button that opens the Google Form. |
| 9 | **Footer** | Press kit (kept from today's page), privacy policy, contact (GitHub issues), "Made by a solo developer". |

## 4. The look

**The idea:** the game's dark temple, **lit up like a party**. The game's own colours do the work: fire orange,
water blue and rune gold, glowing against the deep temple green-black. That keeps the page on-brand and is what makes
the bright colours *pop*. Two variants are shown as drawings (section 11, Q1):

- **A. Glowing night temple** (my pick): dark background (`#0A1211` → `#16211F`), everything bright glows. Closest to
  the game.
- **B. Sunny temple**: a warm sunrise gradient (peach → gold → sky blue) with the same characters. More "daytime
  cartoon", less like the game.

**Colours** (from GAME_DESIGN 4.3, so the meanings don't change):

| Use | Colours |
|---|---|
| Hot Boy, fire | `#FFF0C2` `#FFB02E` `#FF6A1A` `#B8320C` |
| Cool Girl, water | `#E4FAFF` `#7ADFFF` `#1FA3FF` `#0B57C9` |
| Gold (buttons, headings, shared) | `#F1E6C8` `#E3B04B` `#D9A441` |
| Background | `#0A1211` `#16211F` `#2E3D39` |
| Violet | **not used** on the page, because in the game violet means danger. |

**Fonts:** *Fredoka* (the game's rounded font) for titles and buttons, big and chunky. A plain system font for body text
so it loads instantly.

**Shapes:** soft rounded cards (20 px corners), thick gold outlines, buttons that look like chunky temple stones and
**squish** when pressed. Headings tilt slightly, like stickers. A fire/water split runs through the whole page: warm
glow on the left, cool glow on the right.

## 5. The 3D

- **Tool: Three.js**, the free standard library for 3D in web pages.
- **Characters (changed 2026-12-01):** the owner rejected the first try, 3D toy figures, because they must look
  **identical to the game**. So the heroes are drawn by the **game's own code** (`src/site/heroes.ts` reuses
  CharacterView, the hair chains and the main screen's portrait light), each on a flat card standing on its 3D stone
  and always turned toward you. The 3D is the world around them (stones, rune, sparks, light, camera moves). Tapping
  works as on the main screen. Built into the page's hero (`src/site/scene.ts`).
- *(First try, rejected:)* Hot Boy and Cool Girl as **chunky little 3D toy figures** made from simple rounded shapes, matching the
  game exactly: his flame-spike crown and dark red headband with two flying tails, her flowing hair and sunglasses. They
  blink, idle and bob, and do the game's tap effects: **tap him and he ignites, tap her and she flips her hair**.
  (The owner is picky about the characters, rightly, so I'll show pictures of the 3D figures before building the rest.)
- **Around them:** two floating temple stones, rising embers and sparks on his side, drifting droplets and bubbles on
  hers, slow gold rune dust, soft coloured light from each character.
- **Moving the phone or finger** turns the scene a little (parallax). **Scrolling** zooms the camera out and the
  characters jump down into section 3.
- **No 3D on the rest of the page** except the screenshot row's tilt, so the page stays light.

## 6. Motion and joy

- **GSAP** (free animation library) for scroll animations: cards pop in with a little bounce, one after another, numbers
  count up, sections slide in.
- Bouncy but quick (0.3–0.6 s). Nothing waits for an animation before you can tap it.
- Little surprises: the buttons squish, a tiny burst of sparks or droplets where you tap, the title letters wobble once
  on load.
- **"Reduce motion" setting on the phone** → no bouncing and no camera moves. The 3D stands still, and everything
  still works.

## 7. Phones and speed (must hold)

- The text and buttons show **at once**. The 3D loads after, in the background, and fades in. Until then (and on
  phones without WebGL) a soft warm/cool glow fills the background instead of a still picture.
- As built: the 3D part is about 130 KB (three.js) plus the game's drawing code, about 330 KB in all, loaded only
  after the page is up. The Fredoka font is bundled with the page (no Google requests).
- 3D budget: under ~1 MB to download in total, smooth on a mid-range Android phone; it drops to fewer particles
  automatically if the phone is slow. If WebGL doesn't work, only the still picture shows.
- The 3D pauses when it's scrolled out of view or the tab is hidden (saves battery).
- Looks right from small phones (360 px wide) up to computers.

## 8. The download

- The button links to `.../releases/latest` (GitHub Releases), with the APK size shown, e.g. "Download for Android
  (12 MB)".
- Three tiny steps under it, because Android warns about apps from outside the store:
  1. Tap **Download**. 2. Open the file and allow "Install unknown apps" for your browser. 3. Tap **Install**.
- One honest line: *"Coming soon to Google Play."* On iPhone, the download button is replaced by **Play in your browser**.

## 9. The feedback form

- The owner makes a free **Google Form** in their own Google account (I can't create it). The questions are already
  written in [`docs/PLAYTEST_FORM.md`](PLAYTEST_FORM.md): paste them in, or a shorter version for strangers (section 11, Q4).
- The page links to the form's share link and opens it in a new tab. Answers arrive in the owner's Google account.

## 10. Text rules

Same as today's page and the marketing plan (L4, M14): **only true claims**. No player numbers, no "best", never the
name of the other fire/water game. Short, friendly sentences.

## 11. Questions for the owner (all decided 2026-12-01: the recommendation was taken)

| Q | Question | Decision (owner accepted the recommendation) |
|---|---|---|
| Q1 | Look **A** (glowing night temple) or **B** (sunny temple)? | **A**: it's the game's real look, and the glow is what makes the colours pop. |
| Q2 | Which APK goes on the site? Today's test APK has the solo test in Settings. Buying doesn't work outside Google Play (the paywall is off anyway). | A **normal release APK** (no solo test), with everything free while the paywall is off. |
| Q3 | A phone that installs the website APK can't update to the Google Play version later without uninstalling first (different signing), and saved progress is lost. OK? | OK for now. Say so in one small line, and remove the APK once the game is on Google Play. |
| Q4 | Feedback form: the full playtest form (14 questions) or a short one for strangers (4–5 questions)? | **Short**: strangers rarely finish long forms. |
| Q5 | Replace `about.html` (same address), or make a new page and keep the old one? | **Replace**: one page to send everyone to. |

## 12. Build order (after the owner says yes)

Progress (2026-12-01): step 1 done (the game's own heroes, approved); steps 2 and 3 built and checked in phone-sized
and desktop browser windows, not yet on a real phone. As built, differences from the plan above: scroll animations use
plain CSS plus IntersectionObserver instead of GSAP (no extra library); section 3 shows the game's live heroes with a
lava and a water strip and a line about violet poison (violet there means danger, as in the game); section 6 lists the
13 chapter names instead of a strip of backgrounds; the feedback button stays hidden until the form link is pasted into
FEEDBACK_FORM_URL in src/site/links.ts (until then only the GitHub link shows). Step 4 workflow written 2026-12-01: `.github/workflows/android-site-apk.yml` (a version tag makes the release; see
docs/RELEASE_ANDROID.md); the release builds and the signing steps worked on the owner's PC. Still owed: the first tag, and step 4 (APK release named
hot-boy-cool-girl.apk on a normal GitHub release, so releases/latest/download/hot-boy-cool-girl.apk works; the owner's
Google Form link) and step 5 (real phones, then push with the owner's yes).


1. Draw the 3D Hot Boy and Cool Girl → owner approves.
2. Hero section with the 3D scene and buttons, checked on a real phone.
3. Sections 2–9, the motion, reduce-motion, the still-picture fallback.
4. Put the APK on GitHub Releases; the owner makes the Google Form and gives me the link.
5. Test on phones (speed, small screens), then push **only with the owner's yes**.
