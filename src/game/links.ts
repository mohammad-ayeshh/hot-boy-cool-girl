// Addresses the game sends players to (docs/MARKETING_PLAN.md M2, M6, M12).
import { APP_ID } from './unlock.ts';

/**
 * The website. Every shared link (room, homemade level) points here, also from the store app, whose own address
 * (https://localhost/) only works on that phone. The website and the app play together (same play version, 13.6).
 */
export const WEB_URL = 'https://mohammad-ayeshh.github.io/hot-boy-cool-girl/';

/** The game on Google Play. */
export const STORE_URL = `https://play.google.com/store/apps/details?id=${APP_ID}`;

/**
 * The store link tagged with where the player came from. Google Play Console counts installs per `utm_source` in its
 * acquisition reports, so we can see which places bring players (our own anonymous play stats, doc 13.9, can't see installs).
 */
/**
 * Where an installed app gets its update. Copies from the website (built with VITE_SITE_APK=1 by
 * android-site-apk.yml) and the owner's test APK (VITE_TEST_BUILD=1) are not from a store: they download the newest
 * APK again (same signing key, so it installs over the old one and keeps progress). The Google Play build sets
 * neither and goes to the store.
 */
const REPO = 'https://github.com/mohammad-ayeshh/hot-boy-cool-girl/releases';
export const appUpdateLink = (): string =>
  import.meta.env.VITE_TEST_BUILD === '1' ? `${REPO}/download/apk/hot-boy-cool-girl.apk` :
  import.meta.env.VITE_SITE_APK === '1' ? `${REPO}/latest/download/hot-boy-cool-girl.apk` :
  STORE_URL;

/** True in an app that came from the website or GitHub rather than a store. */
export const isSideloadedBuild = (): boolean =>
  import.meta.env.VITE_TEST_BUILD === '1' || import.meta.env.VITE_SITE_APK === '1';

export const storeLink = (source: string): string =>
  `${STORE_URL}&referrer=${encodeURIComponent(`utm_source=${source}&utm_medium=game`)}`;

/** Where players write to us (Google Play shows it publicly). Empty = no feedback link yet. */
export const SUPPORT_EMAIL = 'aayeshgamess@gmail.com'; // the game's own Gmail, made 2026-12-13

export const feedbackLink = (): string =>
  `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent('Hot Boy & Cool Girl feedback')}`;
