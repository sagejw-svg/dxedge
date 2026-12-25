#!/usr/bin/env node
/* Catalog airdate labels: missing, partial, and dates already in the title.
 * Reads the real catalog. Does not invent a day for a year.
 * Run: node scripts/test_otr_airdate.mjs
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
await import(pathToFileURL(join(root, '../frontend/public/otr/core/airdate.js')).href);
await import(pathToFileURL(join(root, '../frontend/public/otr/core/bedtime-lamp.js')).href);
const air = globalThis.OTRAirDate;
const bed = globalThis.OTRBedtime;
const catalog = JSON.parse(readFileSync(join(root, '../frontend/public/otr/catalog.json'), 'utf8'));

const F = [];
function ck(name, cond, detail) {
  console.log((cond ? 'PASS' : 'FAIL'), name, cond ? '' : '-> ' + detail);
  if (!cond) F.push(name);
}

function ep(showId, title, date) {
  const show = catalog.shows.find((s) => s.id === showId);
  const row = show && show.eps.find((e) => e[0] === title && e[1] === date);
  return row || null;
}

const samples = [
  ['dimension-x', 'Outer Limit', '08 Apr 1950'],
  ['dimension-x', 'With Folded Hands', '15 Apr 1950'],
  ['x-minus-one', 'No Contact', '24 Apr 1955'],
  ['x-minus-one', 'The Roads Must Roll', '04 Jan 1956'],
  ['x-minus-one', 'Bad Medicine', '10 Jul 1956'],
  ['x-minus-one', 'Tunnel Under The World', '04 Sep 1956'],
  ['x-minus-one', 'Surface Tension', '28 Aug 1956'],
  ['gunsmoke', 'Post Martin', '13 Dec 1952'],
  ['gunsmoke', 'The Brothers', '06 Sep 1952'],
  ['gunsmoke', 'The Brothers', '30 Sep 1956']
];
for (const [show, title, date] of samples) {
  const row = ep(show, title, date);
  ck(show + ' catalog keeps ' + title, !!row && row[1] === date, row && row[1]);
  ck(title + ' label', air.withAirDate(title, row && row[1]) === title + ' · ' + date, air.withAirDate(title, row && row[1]));
}

// Broadcast numbers 10-71. Matched by catalog title and air date.
// Cold Equations, Childs Play, To The Future, Marionettes Inc, Time And Time Again,
// Perigis Wonderful Dolls, Project Mastadon, and Stars Are The Styx keep the catalog spelling.
// Repeats take the later catalog date. The 1955 originals of The Parade and
// Perigis Wonderful Dolls stay without an id. Hello Tomorrow 03 Nov 1955 keeps
// its own 1955 video; the 29 Feb 1956 repeat gets the 1956 video.
const YT = [
  ['Nightmare', '21 Jul 1955', 'DBwxJavF8MA'],
  ['The Embassy', '28 Jul 1955', '_tdJVxxMSQY'],
  ['The Veldt', '04 Aug 1955', 'ytWyBQ3HplU'],
  ['Almost Human', '11 Aug 1955', 'wlE1PszwZfM'],
  ['Courtesy', '18 Aug 1955', 'MOkkk_rmGoY'],
  ['Cold Equations', '25 Aug 1955', 'kyLeTnXU9lA'],
  ['Shanghaied', '01 Sep 1955', 'WeJlYfA41Ts'],
  ['The Martian Death March', '08 Sep 1955', '7HwsneMv5yc'],
  ['The Castaways', '15 Sep 1955', 'ZfGVi44l2rU'],
  ['And The Moon Be Still As Bright', '22 Sep 1955', 'nBvpmv1JiSc'],
  ['First Contact', '06 Oct 1955', 'aBhv5lX9ei4'],
  ['Childs Play', '20 Oct 1955', '9tdbuHA-Gs0'],
  ['Requiem', '27 Oct 1955', 'E1hHJSBmrZg'],
  ['Hello Tomorrow', '03 Nov 1955', 'lo7kJHvYkKg'],
  ['Dwellers In Silence', '10 Nov 1955', 'tNwOkbH1bnI'],
  ['The Outer Limit', '16 Nov 1955', 'spv2aA8a98w'],
  ['Zero Hour', '23 Nov 1955', 'giI6lZ9jXUg'],
  ['The Vital Factor', '30 Nov 1955', 'GotLsKsHL0g'],
  ['Nightfall', '07 Dec 1955', 'TJzQNgFnugQ'],
  ['To The Future', '14 Dec 1955', '7tQnGNYWTRc'],
  ['Marionettes Inc', '21 Dec 1955', 'qfs4BN2EgZg'],
  ['A Logic Named Joe', '28 Dec 1955', 'Ht_RTkBW7cw'],
  ['The Roads Must Roll', '04 Jan 1956', 'xxZZQwzF1Rg'],
  ['Time And Time Again', '11 Jan 1956', 'JOMHpFA21tg'],
  ['Perigis Wonderful Dolls', '18 Jan 1956', 'E7W84DXItAY'],
  ['The Parade', '25 Jan 1956', '__aH22rP-pQ'],
  ['The Cave Of Night', '01 Feb 1956', 'wtrPs87-RQg'],
  ['C-Chute', '08 Feb 1956', '3pIVeVoRU4M'],
  ['Skulking Permit', '15 Feb 1956', 'r4ZCU_Wums8'],
  ['Junkyard', '22 Feb 1956', '3AX4JIX0j2s'],
  ['Hello Tomorrow', '29 Feb 1956', 'fEqbgLsqYvo'],
  ['A Gun For Dinosaur', '07 Mar 1956', 'crfTkrHtaTQ'],
  ['Tunnel Under The World', '14 Mar 1956', 'weLvBpJYDn4'],
  ['A Thousand Dollars A Plate', '21 Mar 1956', 'v38RKSLDfXI'],
  ['A Pail Of Air', '28 Mar 1956', 'ZL_A2lovs48'],
  ['How-2', '03 Apr 1956', '1fVuhsZWQ-w'],
  ['Star Bright', '10 Apr 1956', '2kd3EZZDEMU'],
  ['Jaywalker', '17 Apr 1956', 'JEN734LethM'],
  ['The Sense Of Wonder', '24 Apr 1956', 'XcbLki3qQdA'],
  ['Sea Legs', '01 May 1956', 'YyQZOudrUIw'],
  ['The Seventh Order', '08 May 1956', 'F-jXrV8PjQU'],
  ['Hallucination Orbit', '15 May 1956', '9_1CusshkZ8'],
  ['The Defenders', '22 May 1956', 'UNpP6Jy_ESU'],
  ['Lulungomeena', '29 May 1956', 'Yalso_wADkI'],
  ['Project Mastadon', '05 Jun 1956', 'yvRr2aWim8A'],
  ['If You Was A Moklin', '12 Jun 1956', 'GstjRhQDyFM'],
  ['Project Trojan', '19 Jun 1956', '9pDFTa4ef-U'],
  ['Wherever You May Be', '26 Jun 1956', 'Drjufm65iB8'],
  ['Mr Costello Hero', '03 Jul 1956', 'Q1oPWnumfN8'],
  ['Bad Medicine', '10 Jul 1956', 'WBCr9jTZj60'],
  ['The Old Die Rich', '17 Jul 1956', 'eOdHTg8TLDU'],
  ['Stars Are The Styx', '24 Jul 1956', 'v6Js21vy0Lo'],
  ['Student Body', '31 Jul 1956', 'XgUMCmFggQU'],
  ['The Last Martian', '07 Aug 1956', 'BfHGPR5Lh4U'],
  ['The Snowball Effect', '14 Aug 1956', 'feaQ8x1tS7k'],
  ['Surface Tension', '28 Aug 1956', '74IEOuK54ec'],
  ['Tunnel Under The World', '04 Sep 1956', '_bJQ08-_3M0'],
  ['The Lifeboat Mutiny', '11 Sep 1956', 'jYVH6AyhVtg'],
  ['The Map Makers', '26 Sep 1956', 'vp-2mJzluOk'],
  ['Protective Mimicry', '03 Oct 1956', 'hvaGi9g8DZQ'],
  ['Colony', '10 Oct 1956', 'geeo-V9-ZDQ'],
  ['Soldier Boy', '17 Oct 1956', 'bJ945n9sz8E']
];
const ytIds = new Set(YT.map((row) => row[2]));
for (const [title, date, id] of YT) {
  const row = ep('x-minus-one', title, date);
  ck(title + ' ' + date + ' youtube id', !!row && row[5] === id, row && row[5]);
}
const dolls1955 = ep('x-minus-one', 'Perigis Wonderful Dolls', '05 Jun 1955');
ck('1955 Perigis Wonderful Dolls has no youtube id', !!dolls1955 && dolls1955.length === 5, dolls1955 && dolls1955.length);
const parade1955 = ep('x-minus-one', 'The Parade', '01 May 1955');
ck('1955 The Parade has no youtube id', !!parade1955 && parade1955.length === 5, parade1955 && parade1955.length);
const hello1955 = ep('x-minus-one', 'Hello Tomorrow', '03 Nov 1955');
ck('1955 Hello Tomorrow keeps its own youtube id', !!hello1955 && hello1955[5] === 'lo7kJHvYkKg', hello1955 && hello1955[5]);
const skulking1957 = ep('x-minus-one', 'Skulking Permit', '04 Jul 1957');
ck('1957 Skulking Permit repeat has no youtube id', !!skulking1957 && skulking1957.length === 5, skulking1957 && skulking1957.length);
const zeroDouble = ep('x-minus-one', 'There Will Come Soft Rains- Zero Hour', '05 Dec 1956');
ck('1956 Zero Hour double bill has no youtube id', !!zeroDouble && zeroDouble.length === 5, zeroDouble && zeroDouble.length);
let strayYt = 0;
for (const show of catalog.shows) {
  for (const row of show.eps) {
    if (row[5] != null && (!ytIds.has(row[5]) || !/^[A-Za-z0-9_-]{11}$/.test(row[5]))) strayYt++;
  }
}
ck('youtube ids are only these sixty-two X Minus One videos', strayYt === 0 && ytIds.size === 62, strayYt);

const sky = catalog.shows.find((s) => s.id === 'gunsmoke').eps.find((e) => e[0] === 'Sky rehearsal');
ck('Sky rehearsal date stays blank', !!sky && sky[1] === '', sky && sky[1]);
ck('blank gunsmoke date stays off the label', air.withAirDate('Sky rehearsal', sky && sky[1]) === 'Sky rehearsal');

ck('ISO date matches the catalog spelling', air.formatAirDate('1950-04-08').text === '08 Apr 1950');
ck('ISO date has no time-zone shift in the text', air.formatAirDate('1950-04-08').text === air.formatAirDate('08 Apr 1950').text);
ck('a timestamp is not read as an airdate', air.formatAirDate('1950-04-08T00:00:00Z') === null);

ck('empty omits', air.withAirDate('Quiet Night', '') === 'Quiet Night');
ck('null omits', air.withAirDate('Quiet Night', null) === 'Quiet Night');
ck('unknown omits', air.withAirDate('Quiet Night', 'unknown') === 'Quiet Night');
ck('blank title and blank date omit', air.withAirDate('', '  ') === '');

const year = air.formatAirDate('1947');
ck('year only stays a year', year && year.precision === 'year' && year.text === '1947' && year.d === 0, year);
ck('year only is not 1 January', air.withAirDate('A Letter To Walter', '1939') === 'A Letter To Walter · 1939');
ck('year already in the title is not repeated', air.withAirDate('Two Episodes From 1937', '1937') === 'Two Episodes From 1937');
ck('a year glued inside an id is not treated as the airdate', air.withAirDate('Unknown Title (Ez1933156)', '1933') === 'Unknown Title (Ez1933156) · 1933');

const month = air.formatAirDate('1950-04');
ck('year-month keeps the month', month && month.precision === 'month' && month.text === 'Apr 1950' && month.d === 0, month);
ck('day 00 keeps the month', air.formatAirDate('00 Apr 1950').text === 'Apr 1950' && air.formatAirDate('00 Apr 1950').d === 0);
ck('ISO month with a zero day keeps the month', air.formatAirDate('1950-04-00').text === 'Apr 1950');
ck('impossible day is omitted', air.formatAirDate('31 Feb 1947') === null);
ck('leap day that existed is kept', air.formatAirDate('29 Feb 1948').text === '29 Feb 1948');
ck('circa year stays a year', air.formatAirDate('c. 1947').text === '1947' && air.formatAirDate('c. 1947').precision === 'year');

ck('yymmdd already in the title is not repeated',
  air.withAirDate('461105 - 01SH - Return to Huxley', '05 Nov 1946') === '461105 - 01SH - Return to Huxley');
ck('a full date still follows a title that only names the year',
  air.withAirDate('Christmas 1943', '25 Dec 1943') === 'Christmas 1943 · 25 Dec 1943');
ck('April 8, 1950 already in the title is not repeated',
  air.withAirDate('Outer Limit, April 8, 1950', '08 Apr 1950') === 'Outer Limit, April 8, 1950');

let empty = 0, years = 0, full = 0, unreadable = 0, emptyKept = 0;
for (const show of catalog.shows) {
  for (const row of show.eps) {
    const raw = String(row[1] || '').trim();
    const info = air.formatAirDate(row[1]);
    if (!raw) {
      empty++;
      const name = String(row[0] || '').replace(/\s+/g, ' ').trim();
      if (air.withAirDate(row[0], row[1]) === name) emptyKept++;
      continue;
    }
    if (!info) unreadable++;
    else if (info.precision === 'year') {
      years++;
      if (info.text !== raw || /Jan/.test(info.text)) F.push('year rewritten ' + raw + ' -> ' + info.text);
    } else if (info.precision === 'day') full++;
  }
}
ck('empty catalog airdates stay off the label', empty > 1000 && emptyKept === empty, empty + '/' + emptyKept);
ck('catalog year-only dates were not turned into 1 January', years > 50 && !F.some((x) => x.startsWith('year rewritten')), years);
ck('catalog full dates still format', full > 5000, full);
ck('every non-empty catalog date can be read', unreadable === 0, unreadable);

const a = bed.blobs(0, true);
const b = bed.blobs(bed.PERIOD, true);
const mid = bed.blobs(bed.PERIOD / 2, true);
ck('bedtime uses 3 to 5 blobs', bed.COUNT >= 3 && bed.COUNT <= 5 && a.length === bed.COUNT, a.length);
ck('bedtime cycle is 60 to 120 seconds', bed.PERIOD >= 60 && bed.PERIOD <= 120, bed.PERIOD);
ck('one cycle returns to the same places', a.every((p, i) => Math.abs(p.y - b[i].y) < 1e-6 && Math.abs(p.x - b[i].x) < 1e-6));
ck('half a cycle has moved', mid.some((p, i) => Math.abs(p.y - a[i].y) > 20));
ck('motion is deterministic', JSON.stringify(bed.blobs(37.5, true)) === JSON.stringify(bed.blobs(37.5, true)));
ck('switched off, the wax rests at the bottom', bed.blobs(40, false).every((p) => p.y > 110));
ck('palette is the dim amber set',
  bed.PALETTE.bg === '#080504' && bed.PALETTE.liq.join() === '49,16,14' &&
  bed.PALETTE.wax.join() === '142,48,32' && bed.PALETTE.amber.join() === '181,102,39');
ck('help text asks for a lower screen and does not promise sleep',
  /lower your screen brightness/i.test(bed.note) && !/perfect|insomnia|treatment|proven/i.test(bed.note), bed.note);

console.log('empty airdates', empty, 'year-only', years, 'full dates', full, 'unreadable', unreadable);
console.log('FAILS', F);
process.exit(F.length ? 1 : 0);
