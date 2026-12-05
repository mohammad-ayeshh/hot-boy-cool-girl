<p align="center">
  <a href="https://mohammad-ayeshh.github.io/hot-boy-cool-girl/about.html">
    <img src="docs/readme/website.png" alt="The Hot Boy & Cool Girl website: the two heroes on floating temple stones, with Download for Android and Play in your browser buttons" width="900" />
  </a>
</p>

<h1 align="center">Hot Boy &amp; Cool Girl</h1>

<p align="center">
  <b>A free co-op puzzle game for two friends, each on their own phone.</b><br />
  Fire and water. Save each other.
</p>

<h3 align="center">
  🌐 <a href="https://mohammad-ayeshh.github.io/hot-boy-cool-girl/about.html">Visit the website</a>
</h3>

<p align="center">
  <a href="https://mohammad-ayeshh.github.io/hot-boy-cool-girl/">▶️ Play in your browser</a>
  &nbsp;·&nbsp;
  <a href="https://github.com/mohammad-ayeshh/hot-boy-cool-girl/releases/latest/download/hot-boy-cool-girl.apk">⬇️ Download for Android</a>
  &nbsp;·&nbsp;
  <a href="https://docs.google.com/forms/d/e/1FAIpQLSegKTf8noY-jTvvSNbqlns_uX484KjxapWwaIjiGpHgtlI-UQ/viewform">💬 Send feedback</a>
</p>

<p align="center">
  <b>Free</b> · 100 levels in 13 chapters · no ads · no purchases · no account
</p>

---

## The game

Hot Boy is made of fire and walks through lava. Cool Girl is made of water and swims through it. Each is in danger in
the other's element, so the only way through the temple is to help each other.

- **Two phones, one temple.** One of you makes a room and sends the link; the other taps it, and you're playing.
- **Three buttons:** left, right, jump. Play side by side on the sofa or far apart on a call.
- **Puzzles that make you talk:** hold the button for each other, things only one of you can see, secret animal codes,
  "don't touch" halls where fire and water burst into steam, and a level designer to build and share your own levels.
- **100 levels:** a 65-level story, then 35 extra-hard Trials.

**On Android:** download the APK, open it, allow your browser to install unknown apps if asked, and tap Install.
Coming soon to Google Play (uninstall the APK first when you switch).
**On iPhone or a computer:** play in the browser.

---

## For developers

Made with TypeScript, Vite, PixiJS v8 (the game), three.js (the website's 3D scene) and PeerJS/WebRTC (peer-to-peer,
no game server). Hosted on GitHub Pages; the Android app is a Capacitor build of the same game.

```bash
npm install
npm run dev
```
On your phone (same Wi-Fi), open `https://<PC-IP>:5173/hot-boy-cool-girl/` and accept the self-signed certificate
warning once. Pushing to `main` deploys the website and the game (`.github/workflows/deploy.yml`) and builds a test APK.
A version tag (`v1.0.1`, …) builds the APK the website gives out (`docs/RELEASE_ANDROID.md`).

**Pages**
- `/hot-boy-cool-girl/about.html`: the website (`about.html`, code in `src/site/`, design in `docs/WEBSITE_DESIGN.md`)
- `/hot-boy-cool-girl/`: the game; `?room=ABCD` joins room ABCD directly (the link the Share button sends)
- `?lab`: the Feel Lab, a test room for game feel; `?lab=<level id>` opens any level there
- `?solo`: play every level alone to test it

**Checks**
- `npm run build`: typecheck and production build
- `npm run check:routes`: a robot plays every official level with its written solution using the real physics
- `npm run check:metrics`, `npm run check:custom`, `npm run check:unique`: movement rules, level designer data, no look-alike levels

**Where things are**
| Folder | Purpose |
|---|---|
| `src/game/` | The game rules, levels and chapters |
| `src/play/` | The stage: a level with both characters, effects and sound |
| `src/online/` | Screens, rooms and the host-as-referee rules |
| `src/render/` | Characters, hair, particles, chapter backgrounds |
| `src/engine/`, `src/net/` | Loop, input, sound, device helpers; rooms over WebRTC |
| `src/site/` | The website: 3D scene, sections, styles |
| `src/lab/`, `src/editor/` | Feel Lab, solo test, level designer |
| `tools/` | Level checks, the route robot, level sheets, store pictures |
| `docs/` | `GAME_DESIGN.md` (the source of truth), website, release and marketing plans |

---

## License

**© 2026 mohammad-ayeshh. All rights reserved.** The game is free to play, and the code is public so you can see how
it's made, but you may not copy, change, publish or sell it, or use its name, characters, art, levels or music, without
written permission. See [LICENSE](LICENSE) for the full terms and the parts that keep their own licenses.
