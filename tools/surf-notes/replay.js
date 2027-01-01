#!/usr/bin/env node
/* Shows how the app would have rated past surfs, now and with a change to a spot's settings.

     node tools/surf-notes/replay.js <notes folder> [--spot ansteys] [--set ansteys.minH=1.1]...

   <notes folder> is a clone of the private notes repository. --set takes any number
   setting of a spot in app.js, or a rating weight such as weights.wind=0.35.
   Prints a table: what was forecast, the score the surfer gave, and the app's rating.
   It changes nothing. */
const fs = require('fs'), path = require('path'), vm = require('vm');

const args = process.argv.slice(2), sets = [];
let spot = '', dir = '';
while (args.length) {
  const a = args.shift();
  if (a === '--set') sets.push(args.shift() || ''); else if (a === '--spot') spot = args.shift(); else dir = a;
}
if (!dir) { console.error('Give the folder of the notes repository.'); process.exit(1); }

// Only the spot list and the rating part of the app, which need no page.
const app = fs.readFileSync(path.join(__dirname, '../../app.js'), 'utf8');
const end = app.indexOf('const API_MARINE');
if (end < 0) throw new Error('app.js has changed: the rating part no longer ends before API_MARINE.');
function engine(changes) {
  const box = { localStorage: { getItem: () => null, setItem() {} }, inferBreakType: () => '', console };   // the break type isn't rated
  vm.runInNewContext(`${app.slice(0, end)}\n;globalThis.out = { BREAKS, WEIGHTS, rate, band, sizeLabel };`, box);
  for (const c of changes) {
    const m = c.match(/^(\w+)\.(\w+)=(-?[\d.]+)$/);
    const on = m && (m[1] === 'weights' ? box.out.WEIGHTS : box.out.BREAKS.find(b => b.id === m[1]));
    if (!on || !(m[2] in on)) throw new Error(`Can't set "${c}". Use <spot id>.<setting>=<number>.`);
    on[m[2]] = +m[3];
  }
  return box.out;
}
const now = engine([]), then = sets.length ? engine(sets) : null;

const folder = path.join(dir, 'surfs');
const notes = (fs.existsSync(folder) ? fs.readdirSync(folder) : []).filter(f => f.endsWith('.json')).sort()
  .map(f => JSON.parse(fs.readFileSync(path.join(folder, f), 'utf8'))).filter(n => !spot || n.spot.id === spot);
if (!notes.length) { console.log('No surfs to replay.'); process.exit(0); }

const score = (e, note, rows) => {
  const b = e.BREAKS.find(x => x.id === note.spot.id);
  return b ? rows.reduce((s, r) => s + e.rate(b, r).score, 0) / rows.length : null;
};
const say = v => v == null ? '?' : v.toFixed(1);
console.log(['date', 'start', 'spot', 'swell', 'size', 'wind km/h', 'surfer /5', 'app /10', ...(then ? ['after change'] : []), 'source', 'id'].join('\t'));
for (const n of notes) {
  const rows = n.forecast?.hours || n.after;
  if (!rows) { console.log([n.date, n.start, n.spot.id, 'no conditions saved', '', '', n.score ?? '', '', ...(then ? [''] : []), '', n.id].join('\t')); continue; }
  const r = rows[0];
  console.log([n.date, n.start, n.spot.id, `${r.swellH} m ${r.swellPer} s ${r.swellDir}°`, now.sizeLabel(r.swellH, r.swellPer).text,
    `${r.windSpd} from ${r.windDir}°`, n.score ?? '', say(score(now, n, rows)), ...(then ? [say(score(then, n, rows))] : []),
    n.forecast ? `forecast ${n.forecast.daysAhead} days ahead` : 'read afterwards', n.id].join('\t'));
}
