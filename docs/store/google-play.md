# Google Play listing: Hot Boy & Cool Girl

*Drafted 2026-10-31, rewritten 2026-12-13 for the free game (doc 12.6 ON HOLD, 12.7 skins, 13.9 play stats, 13.10
best-time records). Everything here is true today; don't add claims we can't prove (no "best", no player numbers, no
other games' names). The click-by-click order is in [`../PLAY_CONSOLE_STEPS.md`](../PLAY_CONSOLE_STEPS.md).*

**The game is free.** Every chapter is open. The only thing for sale is the optional `all_skins` product. Never create a
`full_game` product, and never upload `screenshot-5-only-one-pays.png` (it is from the old paid plan).

## Text

**App name** (30 max, 26 used; Google doesn't allow "free" in the title):
> Hot Boy & Cool Girl: Co-op

**Short description** (80 max, 74 used):
> Two friends, two phones: a co-op puzzle game. All 100 levels free. No ads.

**Full description** (4000 max; Google searches this text, so it says "2 player", "co-op" and "play with friends" plainly):

> Fire and water. Save each other.
>
> Hot Boy & Cool Girl is a co-op puzzle platformer for two players, each on their own phone. He's made of fire and safe in lava. She's made of water and safe in water. Each one is in danger in the other's element, so you only get through the temple by helping each other.
>
> PLAY WITH A FRIEND IN SECONDS
> • Create a room and send the link or the 4-letter code. Your friend joins, and you're playing.
> • One player per phone, online. Play side by side on the sofa or far apart on a call. Both phones need internet.
> • Three controls only: left, right, jump. Easy for anyone to pick up.
>
> FREE, WITH NO ADS
> • Every level is free to play together. No ads. No accounts. No timers.
> • Optional skins: new hairstyles and outfits for both heroes. Earn them with the gems you find, or get every skin at once with one small purchase. Looks only: skins never change the game.
>
> PUZZLES THAT MAKE YOU TALK
> • Hold the button so your friend can pass, then they hold one for you.
> • Different eyes: some stones, buttons and traps are visible on only one phone. Describe what you see and guide each other through.
> • The Sealed Vault: animal carvings are hidden across the chapter. Every pair of friends gets its own secret code, entered on symbol stones by taking turns.
> • The Whispering Vault: each of you sees only half of the secret code. Say your half out loud, or the vault stays shut.
> • The Steam Halls: fire meets water. If you touch, you both burst into steam, so take turns and leap over each other.
>
> 100 LEVELS IN 13 TEMPLE CHAPTERS
> A 65-level story through the temple: lifts, levers, trapdoors, crushing gates, lava, water and poison, built to be readable at a glance and fair to play.
> Then the Trials: 35 extra-hard levels for teams who reached the heart of the temple, with crumbling stones, timed switches and a rising tide.
>
> BEAT THE RECORD
> Every level shows the fastest pair so far. Beat it together and your nicknames go up next to it, or play as Anonymous.
>
> MAKE YOUR OWN LEVELS
> Build a level on your phone, beat it together with a friend to earn its ✅, then share it with a link.
>
> Three stars per level for finishing, collecting every gem and beating the clock, earned as a team.

**Category:** Game › Puzzle. **Tags to pick:** co-op, multiplayer, platformer, puzzle, casual.
**Contact email (required, shown publicly):** `aayeshgamess@gmail.com`, the game's own Gmail (made 2026-12-13, MARKETING_PLAN M6).
Don't use your personal email.
**Website:** https://mohammad-ayeshh.github.io/hot-boy-cool-girl/about.html
**Privacy policy URL:** https://mohammad-ayeshh.github.io/hot-boy-cool-girl/privacy.html

## Images (in this folder; regenerate with `python tools/store_assets.py docs/store/raw docs/store`)
| File | Where it goes | Size |
|---|---|---|
| `../../public/icons/icon-512.png` | App icon | 512×512 |
| `feature-graphic.png` | Feature graphic (top of the store page) | 1024×500 |
| `screenshot-1-fire-and-water.png` … `screenshot-4-hold-the-button.png` | Phone screenshots, in this order (the first 3 matter most) | 1920×1080 |
| ~~`screenshot-5-only-one-pays.png`~~ | **Don't upload** (old paid plan) | |

Still to make: a short **preview video** (YouTube link) that works with the sound off. It is optional; the closed test
doesn't need it.

## The in-app product (Monetize with Play › Products › One-time products)
| Field | Type exactly |
|---|---|
| Product ID | `all_skins` (can never be changed or reused; it must match the game's code) |
| Name | Every skin |
| Description | Unlocks every hairstyle and outfit for Hot Boy and Cool Girl, also the ones added later. Looks only: it never changes the game. |
| Type | One-time product, not consumable (bought once, kept forever) |
| Price | **1.000 JOD**; let Google set the other countries' prices from it |

Then **Activate** it. The "Get every skin" button (on the 👕 Skins screen) appears in the Play app by itself once the product is active.
No other product. **Not** `full_game`.

## Answers for the Play Console forms (Policy › App content)
- **Privacy policy:** https://mohammad-ayeshh.github.io/hot-boy-cool-girl/privacy.html
- **App access:** "All functionality in my app is available without any access restrictions" (no login, no account).
- **Ads:** "No, my app does not contain ads."
- **Content rating** (IARC questionnaire): email = `aayeshgamess@gmail.com`; category **Game**. Answer:
  - Violence: **Yes, but only cartoon/fantasy**: the heroes are cartoon figures who dissolve into steam or sparks when
    they touch the wrong element or a trap. No blood, no fighting, no weapons, no realistic violence. Pick the mildest
    options (unrealistic, not against humans).
  - Fear/horror, sexuality, nudity, bad language, drugs, alcohol, tobacco, crude humour, discrimination: **No.**
  - Gambling, simulated gambling, loot boxes or random paid items: **No.**
  - Users can interact or exchange content: **Yes**: online play with a friend the player invites, and nicknames shown
    publicly next to best-time records. **No chat** (no text or voice messages).
  - Shares the user's location with other users: **No** (a record shows a country flag only, never a location).
  - In-app purchases of digital goods: **Yes** (the optional skins).
  - Unrestricted internet or web browser: **No.**
  - Expected result: Everyone / PEGI 3 or 7, with "Users Interact" and "In-Game Purchases".
- **Target audience and content:** pick **13–15, 16–17 and 18+**. Don't tick any age under 13.
  Why: players can type a nickname that every player sees on the records, the app counts anonymous play stats with a
  random ID, and it sells an in-app item. Apps for children under 13 must follow Google's stricter Families rules, which
  this game doesn't meet. If Google asks whether the store listing could appeal to children, answer **Yes** (cartoon
  heroes); Google may then mark the page "Not designed for children", which is fine.
- **News app:** No. **Government app:** No. **Financial features:** "My app doesn't provide any financial features."
  **Health:** "My app does not have any health features." **COVID-19 tracing:** not that kind of app.
- **Advertising ID:** "No" (the app has no ad ID permission and no ad library).
- **Data safety** (checked 2026-12-13 against `src/net/stats.ts`, `src/net/records.ts`, `stats/` and the privacy page):
  - Does the app collect or share user data? **Yes.** Is all data encrypted in transit? **Yes** (HTTPS).
  - Account creation: **"My app does not allow users to create an account."**
  - Can users ask for their data to be deleted? **Yes**: a record nickname is removed on request (privacy page), the
    stats can be switched off in Settings, and stats are deleted after 12 months.
  - Shared with third parties: **No** for every type below (our own Cloudflare Worker stores it; nothing is sold or
    given to anyone. Showing a nickname to other players is something the player chooses, not "sharing" in Google's sense.)
  - Declare these types, each **Collected, not shared, not processed ephemerally**:

    | Data type | Why it is collected | Required or optional |
    |---|---|---|
    | Personal info › **Name** (the nickname on records) | App functionality (shown next to a best-time record) | **Optional** (blank or the Settings switch = "Anonymous") |
    | Location › **Approximate location** (country only, worked out by Cloudflare from the network; IP not stored) | Analytics; App functionality (the flag on a record) | Required |
    | App activity › **App interactions** (game opened, rooms, levels started and finished, time, deaths, stars) | Analytics | Required |
    | App info and performance › **Crash logs** (short error messages) | Analytics | Required |
    | App info and performance › **Diagnostics** (phone model, system version, screen size, language) | Analytics | Required |
    | Device or other IDs (two random IDs made by the app: one for stats, one for records; not an advertising ID) | Analytics; App functionality (fair-play limits on records) | Required |

    (The stats can be switched off in Settings, but they are on by default, so "Required" is the safe answer.)
  - **Not collected:** real name, email, phone number, precise location, contacts, photos, videos, audio, files,
    messages, calendar, health, web history, financial info. Purchases are handled by Google Play; the game sends
    nothing about them to us (the "bought it" flag stays on the phone). Progress, settings, gems and skins stay on the
    phone. Online play goes phone to phone (WebRTC) through the public PeerJS service, or Cloudflare's relay when a
    network blocks the direct path; these see the IP address while connecting and get no game data from us.
  - If Google asks about user-generated content: nicknames are English letters and numbers only, filtered by a bad-word
    list on the server, and the owner can rename or delete any record on the `/stats` page.
  - Security: **independent security review: No.** **Follows the Families policy: No** (not for children).
- **Price:** Free (Monetize › Pricing is set when the app is made; free can never become paid, which is fine).
- **Countries:** all countries Google offers.
