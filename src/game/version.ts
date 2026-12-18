// Which phones can play together (design doc 13.6). Two friends must agree on the levels, the movement physics
// and the network messages; anything else (menus, art, sounds) may differ. That matters once there is an app:
// a website update must not lock app players out until the store delivers their update.
import { CHAPTERS } from './levels.ts';
import { defaults } from './settings.ts';

/** Bump by hand whenever the messages between the two phones change (src/online/game.ts, src/net/). */
export const PROTOCOL = 8; // 2: Don't touch (16.7) adds the 'touch' message; 3: levers flip on each step-on (both phones must agree); 4: crumbling stones (16.7) add the 'crumble' message and `cr` in the world state; 5: timed switches (16.7) add `tm` to the world state; 6: the rising tide (16.7) adds `td`; 7: the 'show' hero event (double-tap yourself, 14.4); 8: push boxes (16.7, B6) add the 'bx' and 'bxown' messages, `bx` in the world state and `b` in the snapshot

let cached = '';
/** "<protocol>-<fingerprint of every official level and the default physics>": the same on both phones = can play. */
export function playVersion(): string {
  if (cached) return cached;
  // Star times (targetTime) are left out: each phone gives its own stars, so tuning them must not split friends.
  const text = JSON.stringify(CHAPTERS, (k, v) => (k === 'targetTime' ? undefined : v)) + JSON.stringify(defaults());
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  cached = `${PROTOCOL}-${h.toString(16).padStart(8, '0')}`;
  return cached;
}
