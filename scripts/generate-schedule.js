const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const oldYearCode = fs.readFileSync(path.join(root, 'year.js'), 'utf8');
const w = {};
new Function('window', oldYearCode)(w);

const oldDays = w.DAYS;
const countries = w.COUNTRIES;

// Verify 195 countries and all flag SVGs exist
const codes = Object.keys(countries);
if (codes.length !== 195) {
  throw new Error(`Expected 195 countries, got ${codes.length}`);
}
for (const code of codes) {
  const flagPath = path.join(root, 'flags', `${code.toLowerCase()}.svg`);
  if (!fs.existsSync(flagPath)) {
    throw new Error(`Missing flag SVG for ${code}`);
  }
}

// Group existing chronological topics by track
const tracks = {
  'History': [],
  'Literature': [],
  'Science': [],
  'Art': [],
  'Music': [],
  'Philosophy & Ideas': []
};
for (const d of oldDays) {
  tracks[d.t].push(d.topic);
}

// Extra Art topic since 2026-12-31 to 2027-12-30 has 53 Thursdays
if (tracks['Art'].length < 53) {
  tracks['Art'].push('Architecture for the 21st Century: Climate, Craft, and Cities');
}

// Seeded PRNG (Mulberry32) for deterministic random country shuffle
function mulberry32(seed) {
  let a = seed >>> 0;
  return function() {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(arr, rng) {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const rng = mulberry32(20261231);
const round1 = shuffle(codes, rng);
let round2 = shuffle(codes, rng);
// Avoid back-to-back repeat across the Day 195 -> Day 196 boundary
if (round2[0] === round1[round1.length - 1]) {
  [round2[0], round2[1]] = [round2[1], round2[0]];
}

const weekdayTrack = [
  'History',            // 0 = Sunday
  'History',            // 1 = Monday
  'Literature',         // 2 = Tuesday
  'Science',            // 3 = Wednesday
  'Art',                // 4 = Thursday
  'Music',              // 5 = Friday
  'Philosophy & Ideas'  // 6 = Saturday
];

const trackIdx = {
  'History': 0,
  'Literature': 0,
  'Science': 0,
  'Art': 0,
  'Music': 0,
  'Philosophy & Ideas': 0
};

const start = new Date('2026-12-31T12:00:00Z');
const schedule = [];

for (let i = 0; i < 365; i++) {
  const dt = new Date(start.getTime() + i * 86400000);
  const iso = dt.toISOString().slice(0, 10);
  const dow = dt.getUTCDay();
  const track = weekdayTrack[dow];
  const idx = trackIdx[track]++;
  const topic = tracks[track][idx];
  if (!topic) {
    throw new Error(`Ran out of topics for ${track} at index ${idx}`);
  }
  const c = i < 195 ? round1[i] : round2[i - 195];
  const v = i < 195 ? 1 : 2;
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][dow];
  schedule.push({ d: iso, n: i + 1, w: weekday, t: track, topic, c, v });
}

// Sanity checks
const first195 = new Set(schedule.slice(0, 195).map(s => s.c));
if (first195.size !== 195) {
  throw new Error(`Expected 195 unique countries in first 195 days, got ${first195.size}`);
}
if (!first195.has('VA') || !first195.has('PS')) {
  throw new Error('Missing VA or PS in first 195 days');
}

fs.writeFileSync(path.join(root, 'data', 'schedule.json'), JSON.stringify(schedule, null, 2));
fs.writeFileSync(path.join(root, 'data', 'countries.json'), JSON.stringify(countries, null, 2));

console.log('Generated schedule.json:', schedule.length, 'days');
console.log('First day:', schedule[0].d, 'Last day:', schedule[364].d);
console.log('Track counts:', trackIdx);
console.log('Unique countries in Days 1-195:', first195.size);
console.log('\n--- First 14 days (Dec 31, 2026 – Jan 13, 2027) ---');
for (const s of schedule.slice(0, 14)) {
  console.log(`Day ${String(s.n).padStart(2, ' ')} | ${s.d} (${s.w}) | ${s.t.padEnd(18)} | ${s.c} (${countries[s.c].name}) | ${s.topic}`);
}
