// Checks the record names and the bad-word filter (src/game/names.ts, design doc 13.10).
// Run: npm run check:names
import { isBadName, recordName, typedName } from '../src/game/names.ts';

let failed = 0;
const check = (name: string, ok: boolean, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  (${detail})` : ''}`);
  if (!ok) failed++;
};

// the name box keeps English letters, numbers and single spaces, up to 12
check('typed: other letters removed', typedName('محمد Mo!') === 'Mo', JSON.stringify(typedName('محمد Mo!')));
check('typed: emoji and symbols removed', typedName('Sara🔥_x') === 'Sarax');
check('typed: double spaces become one', typedName('Ali   Hasan') === 'Ali Hasan');
check('typed: cut at 12', typedName('ABCDEFGHIJKLMNOP') === 'ABCDEFGHIJKL');
check('typed: trailing space kept while typing', typedName('Ali ') === 'Ali ');

// what a record shows
check('record: a normal name', recordName('Ahmad') === 'Ahmad');
check('record: trimmed', recordName('  Sara  ') === 'Sara');
check('record: empty is Anonymous', recordName('') === '');
check('record: not a string is Anonymous', recordName(42) === '' && recordName(null) === '');
check('record: other letters are Anonymous', recordName('محمد') === '' && recordName('Zoë') === '');
check('record: too long is Anonymous', recordName('ABCDEFGHIJKLM') === '');

// blocked: strong words anywhere, with tricks
const bad = ['fuck', 'FuCk', 'xfuckx', 'f u c k', 'fuuuck', 'phuck', 'b1tch', 'B!tch', '$lut', 'wh0re', 'Bullsh1t',
  'shit', 'Big Dick', 'ass', 'A55', 'sex', 'sharmoota', 'sharm0ota', 'manyak', '9a7ba', 'kosomak', 'Ya kalb',
  'kuss', 'kuuss', '5ara', 'nigga', 'N1gger', 'Hitler', 'kkk', 'pussy cat', 'arsehole'];
for (const n of bad) check(`blocked: "${n}"`, isBadName(n));

// allowed: real names and game names that contain a bad word by accident
const good = ['Ahmad', 'Sara', 'Mohammad', 'Cassandra', 'Ishita', 'Grape', 'Nazih', 'Hancock', 'Dickens', 'Cumhur',
  'Essex', 'Spicy', 'Canal', 'Pakistan', 'Swank', 'Scrapper', 'Kharabsheh', 'Zebra', 'Karsten', 'Noob Master',
  'Hot Boy', 'Cool Girl', 'Jason', 'Bassam', 'Hassan', 'Kalbani', 'Tizian', 'Neeka', 'Ars3nal', 'Peacock',
  'Kim', 'Kevin', 'Sexton', 'Rashid', 'Basem', 'Lana', 'Laith', 'Mike 2', 'Player1'];
for (const n of good) check(`allowed: "${n}"`, !isBadName(n) && recordName(n) === n.trim());

if (failed) {
  console.log(`\n✗ ${failed} check(s) failed`);
  process.exit(1);
}
console.log('\n✓ all name checks passed');
