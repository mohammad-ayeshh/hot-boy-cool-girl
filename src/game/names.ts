// Player names and the bad-word filter for best-time records (design doc 13.10). Used by the game (name box, what it
// sends) and by the stats Worker (stats/src/records.js), which is the real guard. Plain code only: Node and the Worker
// run this file directly. A name that isn't allowed is never shown: the record says "Anonymous" instead.

/** Longest name, in characters (the name box has the same limit). */
export const NAME_MAX = 12;

/** What the name box keeps from what was typed: English letters, numbers and single spaces, up to 12. */
export function typedName(raw: string): string {
  return String(raw ?? '')
    .replace(/[^A-Za-z0-9 ]/g, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^ +/, '')
    .slice(0, NAME_MAX);
}

/**
 * The name a record may show, or '' for "Anonymous": empty, other letters (an older name typed before 2026-12-12),
 * too long or a bad word all give ''.
 */
export function recordName(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const name = raw.trim().replace(/ {2,}/g, ' ');
  if (!name || name.length > NAME_MAX || /[^A-Za-z0-9 ]/.test(name)) return '';
  return isBadName(name) ? '' : name;
}

// ---------------------------------------------------------------- the word lists
// STRONG: blocked anywhere in the name, also hidden inside other letters or tricks ("xFuCkx", "f.u.c.k", "fuuuck").
// MILD: blocked only as a whole word, so ordinary names that contain them still pass ("Cassandra", "Scrapper").
// ARABIZI: Arabic swear words written in English letters, with numbers for Arabic sounds (3, 7, 5, 9, 2). Checked
// before the numbers are turned into letters, and again after (so "sharmoota" and "$harm0ota" are both caught).
// Add words here and deploy the Worker (stats/README.md); the phones' copy only gives instant feedback.
// Aim: sexual words, slurs and strong swearing. Very mild words ("noob", "stupid", "damn") are fine for a game name.
const STRONG = [
  'fuck', 'fuk', 'fck', 'phuck', 'shithead', 'bullshit', 'shitty', 'cunt', 'bitch', 'biatch', 'whore', 'slut',
  'nigger', 'nigga', 'faggot', 'fagot', 'retard', 'pussy', 'penis', 'vagina', 'porn', 'rapist', 'hitler', 'kkk',
  'jerkoff', 'boob', 'bastard', 'motherf', 'asshole', 'arsehole', 'dildo', 'horny', 'nude', 'naked', 'twat',
  'bollock', 'spastic', 'tranny', 'kike', 'blowjob', 'handjob', 'orgasm', 'sexy',
];
// Each of these hides inside real names, so only the whole word counts: shit (Ishita), rape (Grape), nazi (Nazih),
// cock (Hancock), dick (Dickens), cum (Cumhur), anal (Canal), sex (Essex), spic (Spicy), paki (Pakistan), wank (Swank).
const MILD = [
  'ass', 'arse', 'fag', 'shit', 'piss', 'hoe', 'kill', 'suck', 'sucks', 'balls', 'butt', 'dick', 'cock', 'cum',
  'anal', 'spic', 'chink', 'paki', 'tits', 'rape', 'prick', 'wank', 'nazi', 'sex', 'killer',
];
const ARABIZI = [
  'sharmoota', 'sharmouta', 'sharmota', 'sharmuta', 'sharmut', 'sharmoot', 'shrmota', 'manyak', 'manyok', 'manyouk',
  'mnayak', 'mnyk', 'metnak', 'mitnak', 'metnaka', 'gahba', 'qahba', 'ghahba', '9a7ba', 'ka7ba', 'kahba', 'kosomak',
  'kosomk', 'kusomak', 'kusummak', 'kossomak', 'koss', 'kuss', 'ayre', 'ayri', 'zib', 'zeb', 'zebi', 'zibi', 'zubb',
  'neek', 'nayek', 'nikni', 'khara', '5ara', 'khawal', '5awal', 'labwa', 'looti', 'louti', '3ars', 'ars', 'mal3oon',
  'tiz', 'teez', '7mar', 'hmar', '7ayawan', 'kalb', 'ibnkalb', 'jahsh', 'zbala',
];
// The Arabizi words that are only bad as a whole word (they hide inside ordinary names: "Zeb", "Karsten",
// "Kharabsheh", "Neeka", "Jahshan").
const ARABIZI_WORD = new Set(['ars', 'zeb', 'zib', 'zebi', 'zibi', 'tiz', 'teez', 'kalb', 'hmar', 'ayre', 'ayri', 'koss', 'kuss', 'khara', 'neek', 'jahsh']);

/** Lower case, look-alike numbers and symbols become letters, everything else goes. */
function deLeet(s: string): string {
  return s.toLowerCase()
    .replace(/0/g, 'o').replace(/[1!|]/g, 'i').replace(/3/g, 'e').replace(/4|@/g, 'a').replace(/[5$]/g, 's')
    .replace(/7/g, 't').replace(/8/g, 'b').replace(/9/g, 'g').replace(/[^a-z ]/g, '');
}
/** "fuuuck" -> "fuck", "kuss" -> "kus": repeated letters count once (used for both the name and the word). */
const squash = (s: string) => s.replace(/(.)\1+/g, '$1');
const joined = (s: string) => s.replace(/[^a-z0-9]/g, '');

export function isBadName(name: string): boolean {
  const lower = String(name ?? '').toLowerCase();
  const leet = deLeet(lower);
  const words = [...new Set([...lower.split(/[^a-z0-9]+/), ...leet.split(/ +/)])].filter(Boolean);
  // the whole name without spaces, as typed and with tricks undone; squashed only for words long enough to stay
  // specific ("kkk" squashed is "k", which would match nearly every name)
  const plain = [joined(lower), joined(leet)];
  const squashed = plain.map(squash);
  const inside = (w: string) => plain.some((f) => f.includes(w)) || (squash(w).length >= 4 && squashed.some((f) => f.includes(squash(w))));
  const isWord = (w: string) => words.some((x) => x === w || (squash(w).length >= 3 && squash(x) === squash(w)));
  if (STRONG.some(inside)) return true;
  if (MILD.some(isWord)) return true;
  return ARABIZI.some((w) => (ARABIZI_WORD.has(w) ? isWord(w) : inside(w)));
}
