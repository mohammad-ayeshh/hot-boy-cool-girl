// Checks the play-stats Worker's input checker (stats/src/validate.js, docs/PLAY_STATS.md): good batches become
// clean rows, bad ones are refused, and nothing a phone sends can get past the limits.
// Run: npm run check:stats
import { validate, MAX_EVENTS } from '../stats/src/validate.js';
import { validateClaim } from '../stats/src/records.js';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};

const NOW = 1_800_000_000_000;
const good = {
  v: 1,
  pid: 'abcdefghijklmnopqrstuv',
  sid: 'sess1234abcd',
  app: 'web',
  ver: '7-1a2b3c4d',
  from: 'room-link',
  dev: { os: 'Android', osv: '14', model: 'SM-S918B', browser: 'Chrome', w: 412, h: 915, lang: 'ar-JO' },
  ev: [
    { t: 100, e: 'open' },
    { t: 5_000, e: 'level_start', lv: '1-1', s: 'host' },
    { t: 25_000, e: 'level_end', lv: '1-1', s: 'win', a: 19.6, b: 2, c: 3 },
  ],
};
const run = (body: unknown, country: string | null = 'JO') => validate(typeof body === 'string' ? body : JSON.stringify(body), NOW, country);

// a good batch
const r = run(good);
check('a good batch is accepted', r.ok, r.why);
if (r.ok) {
  check('all three events kept', r.events.length === 3);
  check('the newest event is placed at the server clock', r.events[2].t === NOW);
  check('older events keep their spacing', r.events[0].t === NOW - 24_900 && r.events[1].t === NOW - 20_000);
  check('session starts at its first event', r.session.first_t === NOW - 24_900 && r.session.last_t === NOW);
  check('level, outcome and numbers kept', r.events[2].lv === '1-1' && r.events[2].s === 'win' && r.events[2].a === 19.6 && r.events[2].c === 3);
  check('device and country kept', r.session.model === 'SM-S918B' && r.session.country === 'JO' && r.session.lang === 'ar-JO');
  check('where they came from kept', r.session.src === 'room-link');
}

// refused batches
check('not JSON is refused', !run('{nope').ok);
check('empty body is refused', !run('').ok);
check('wrong version is refused', !run({ ...good, v: 2 }).ok);
check('missing player id is refused', !run({ ...good, pid: undefined }).ok);
check('a strange player id is refused', !run({ ...good, pid: '<script>alert(1)</script>' }).ok);
check('a too-short session id is refused', !run({ ...good, sid: 'x' }).ok);
check('no event list is refused', !run({ ...good, ev: 'open' }).ok);
check(`more than ${MAX_EVENTS} events is refused`, !run({ ...good, ev: Array.from({ length: MAX_EVENTS + 1 }, (_, i) => ({ t: i, e: 'open' })) }).ok);
const big = { ...good, dev: { ...good.dev, model: 'x'.repeat(20_000) } };
check('a 20 KB body is refused', !run(big).ok);

// cleaned, not refused
const messy = run({
  ...good,
  app: 'hacker',
  dev: { os: 42, model: 'M'.repeat(200), browser: 'Chrome\u0000\u0007', w: -5, h: 1e9 },
  ev: [
    { t: 1, e: 'open' },
    { t: 2, e: 'drop_tables' },
    { t: 3, e: 'level_start', lv: "1-1'; DROP TABLE events;--" },
    { t: 4, e: 'level_end', lv: 'custom', s: 'q'.repeat(500), a: Infinity, b: -3, c: 1e12 },
    { t: 'soon', e: 'room_fail', s: 'timeout' },
    null,
    'open',
  ],
}, 'not a country');
check('a messy batch is still accepted', messy.ok, messy.why);
if (messy.ok) {
  check('unknown events and junk are dropped', messy.events.length === 4 && messy.events.every((e: { e: string }) => e.e !== 'drop_tables'));
  check('an odd level id becomes empty', messy.events[1].lv === null);
  check('"custom" is a valid level id', messy.events[2].lv === 'custom');
  check('long text is cut to 120 characters', messy.events[2].s.length === 120);
  check('numbers are clamped', messy.events[2].a === null && messy.events[2].b === 0 && messy.events[2].c === 1e6);
  check('an unknown app becomes "web"', messy.session.app === 'web');
  check('a non-text field becomes empty', messy.session.os === null);
  check('a long model is cut to 40', messy.session.model.length === 40);
  check('control characters are removed', messy.session.browser === 'Chrome');
  check('screen size is clamped', messy.session.w === 0 && messy.session.h === 10000);
  check('a bad country becomes empty', messy.session.country === null);
}

// best-time record claims (stats/src/records.js, doc 13.10)
const claim = { v: 1, lv: '8-1', run: 'ABCD:12', id: 'rec1234abcdef', elem: 'fire', time: 14.73, name: 'Ahmad' };
const cl = (b: unknown) => validateClaim(JSON.stringify(b));
const c1 = cl(claim);
check('a good record claim is accepted', c1.ok && c1.claim.lv === '8-1' && c1.claim.time === 14.7 && c1.claim.name === 'Ahmad');
check('a rude name becomes Anonymous', cl({ ...claim, name: 'sharmoota' }).claim?.name === '');
check('an Arabic-letter name becomes Anonymous', cl({ ...claim, name: 'محمد' }).claim?.name === '');
check('no name is Anonymous', cl({ ...claim, name: undefined }).claim?.name === '');
check('a bad level is refused', !cl({ ...claim, lv: 'custom' }).ok && !cl({ ...claim, lv: "1-1'; DROP" }).ok);
check('a bad side is refused', !cl({ ...claim, elem: 'earth' }).ok);
check('a bad time is refused', !cl({ ...claim, time: -1 }).ok && !cl({ ...claim, time: 'fast' }).ok && !cl({ ...claim, time: 99999 }).ok);
check('a bad run or id is refused', !cl({ ...claim, run: 'x' }).ok && !cl({ ...claim, id: 'short' }).ok);
check('broken JSON is refused', !validateClaim('{oops').ok);

console.log(failed ? `\n${failed} check(s) FAILED` : '\nAll play-stats checks passed.');
process.exit(failed ? 1 : 0);
