/* =========================================================================
   MY SURFS: free-text notes after a surf, saved with what was forecast.

   Each note is one JSON file in a private GitHub repository. It is kept on this
   device first, so it can be written with no signal and sent later. This site and
   its code are public, so notes and the GitHub key must never go in this repository.

   Claude reads the notes each evening and writes claude.json next to them, which is
   where the status lines and suggested changes come from. tools/surf-notes/README.md
   has the file formats and the rules for that check.
   ========================================================================= */

const SURF_REPO = '16tomjessop/poobums-surf-notes';
const SURF_API = `https://api.github.com/repos/${SURF_REPO}`;
const SURF_KEY_PAGE = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({
  name: 'Poobums surf notes', description: 'Lets the Poobums app save surf notes', target_name: SURF_REPO.split('/')[0],
  expires_in: '366', contents: 'write' });
const SURF_KEY = 'kznsurf-github-key', SURF_NOTES = 'kznsurf-surfs', SURF_DRAFT = 'kznsurf-surf-draft',
  SURF_CLAUDE = 'kznsurf-claude-notes', SURF_FORECASTS = 'kznsurf-saved-forecasts';
const SURF_AHEAD = 3;        // days ahead that are saved for the starred spots
const SURF_KEEP_DAYS = 7;    // how far back a note can still find its forecast

const SURFS = {
  page: 'list',              // list | form | note | idea | setup
  id: null,                  // the note or suggestion that is open
  draft: askStore.get(SURF_DRAFT),   // a new note, kept until it is saved
  edit: null,                // a saved note being changed
  error: '',
  problem: '',               // why notes aren't reaching GitHub
  sure: false,               // Delete has been tapped once
  checking: false,
  syncing: null,
  again: false,
};
// [{ note, sha, dirty, gone }]: sha is the version on GitHub, dirty still has to be sent, gone still has to be deleted there
const surfItems = () => askStore.get(SURF_NOTES) || [];
const surfItem = id => surfItems().find(x => x.note.id === id);
const surfClaude = () => askStore.get(SURF_CLAUDE) || {};

/* ---------------------------- saved forecasts ---------------------------- */

/* Old swell forecasts can't be looked up later, so each one is kept as it loads.
   Stored as { date: { days ahead: { spot id: { hour: row } } } }. The same-day rows only
   change while their hour is still to come, so they stay what was known beforehand. */
const ROW_KEYS = ['savedAt', 'swellH', 'swellDir', 'swellPer', 'waveH', 'windDir', 'windSpd', 'gust', 'tide', 'tideText', 'score', 'models'];
const surfRow = (h, savedAt) => {
  const r = (v, d) => typeof v === 'number' ? +v.toFixed(d) : null;
  return [savedAt, r(h.swellH, 2), r(h.swellDir, 0), r(h.swellPer, 1), r(h.waveH, 2), r(h.windDir, 0), r(h.windSpd, 1),
    r(h.gust, 0), r(h.tide, 2), h.tideState?.text || null, r(h.score, 2), h.conf?.n || 1];
};
const readRow = (time, row) => ({ time, ...Object.fromEntries(ROW_KEYS.map((k, i) => [k, row[i]])) });
const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 86400000);

function saveForecast() {
  const [today, clock] = askNow().split(' '), savedAt = `${today}T${clock}`;
  const all = askStore.get(SURF_FORECASTS) || {};
  for (const date of Object.keys(all)) if (daysBetween(date, today) > SURF_KEEP_DAYS) delete all[date];
  for (const day of STATE.days) {
    const ahead = daysBetween(today, day.date);
    if (ahead < 0 || ahead > SURF_AHEAD) continue;
    const spots = (all[day.date] ||= {})[ahead] ||= {};
    for (const c of day.breaks) {
      if (ahead && !PREFS.favs.includes(c.break.id)) continue;
      const rows = spots[c.break.id] ||= {};
      for (const h of daylightHours(c, day)) {
        if (ahead || fmtTime(h.time) > clock) rows[fmtTime(h.time).slice(0, 2)] = surfRow(h, savedAt);
      }
    }
  }
  // If storage is full, the oldest day goes first.
  while (!askStore.set(SURF_FORECASTS, all) && Object.keys(all).length > 1) delete all[Object.keys(all).sort()[0]];
}

/* The hours a surf touched. 06:00 to 07:30 is the 06:00 and 07:00 hours. */
function surfHours(start, end) {
  const from = +start.slice(0, 2), to = Math.max(from + 1, Math.ceil(+end.slice(0, 2) + end.slice(3) / 60));
  return Array.from({ length: to - from }, (_, i) => String(from + i).padStart(2, '0'));
}

function surfConditions({ spot, date, start, end }) {
  const saved = (askStore.get(SURF_FORECASTS) || {})[date] || {};
  const hours = surfHours(start, end);
  const from = ahead => hours.map(hr => saved[ahead]?.[spot]?.[hr] && readRow(`${date}T${hr}:00`, saved[ahead][spot][hr])).filter(Boolean);
  // The last forecast from before the surf: that day's if the app was opened in time, else the nearest day before.
  let forecast = null;
  for (let ahead = 0; ahead <= SURF_AHEAD && !forecast; ahead++) {
    const rows = from(ahead).filter(r => r.savedAt <= `${date}T${start}`);
    if (rows.length) forecast = { daysAhead: ahead, hours: rows };
  }
  const earlier = {};
  for (let ahead = 1; ahead <= SURF_AHEAD; ahead++) if (from(ahead).length) earlier[ahead] = from(ahead);
  const c = STATE.days.find(d => d.date === date)?.breaks.find(x => x.break.id === spot);
  const readAt = askNow().replace(' ', 'T');
  const after = c ? c.dayHours.filter(h => hours.includes(h.time.slice(11, 13))).map(h => readRow(h.time, surfRow(h, readAt))) : [];
  return { forecast, earlier, after: after.length ? after : null };
}

/* --------------------------------- GitHub -------------------------------- */

class SurfError extends Error { constructor(status, text) { super(text); this.status = status; } }

async function surfFetch(path, { key = askStore.get(SURF_KEY), raw, ...opts } = {}) {
  let r;
  try {
    r = await fetch(SURF_API + path, { cache: 'no-store', ...opts, headers: {
      Authorization: `Bearer ${key}`, Accept: raw ? 'application/vnd.github.raw+json' : 'application/vnd.github+json' } });
  } catch (e) { throw new SurfError(0, 'No signal.'); }
  if (r.ok) return r.status === 204 ? null : r.json();
  const text = {
    401: 'GitHub didn\'t accept your key. It may have run out. Make a new one and paste it in.',
    403: 'Your GitHub key can\'t save notes. Make one that has read and write access to Contents.',
    404: `Your GitHub key can't open ${SURF_REPO}. Make one that has that repository selected.`,
  }[r.status];
  const limited = r.status === 429 || r.status === 403 && r.headers.get('x-ratelimit-remaining') === '0';
  throw new SurfError(limited ? 429 : r.status, limited ? 'GitHub is busy. Your notes will be sent later.'
    : text || `GitHub had a problem (${r.status}). Your notes will be sent later.`);
}

const surfPath = id => `/contents/surfs/${encodeURIComponent(id)}.json`;
const surfEncode = text => btoa(Array.from(new TextEncoder().encode(text), b => String.fromCharCode(b)).join(''));
const surfMissing = e => { if (e.status === 404) return null; throw e; };

async function surfPut(path, message, text, sha) {
  const put = v => surfFetch(path, { method: 'PUT', body: JSON.stringify({ message, content: surfEncode(text), ...(v && { sha: v }) }) });
  try { return (await put(sha)).content.sha; } catch (e) {
    if (e.status !== 409 && e.status !== 422) throw e;
    // Changed on another device since: this device's edit is the newer one.
    return (await put((await surfFetch(path).catch(surfMissing))?.sha)).content.sha;
  }
}

/* Reads the list again before every change, as the person may have edited a note meanwhile. */
function surfUpdate(id, fn) {
  const items = surfItems(), i = items.findIndex(x => x.note.id === id);
  const next = fn(i < 0 ? null : items[i]);
  if (next) { if (i < 0) items.push(next); else items[i] = next; } else if (i >= 0) items.splice(i, 1);
  return askStore.set(SURF_NOTES, items);
}

async function surfSyncOnce() {
  for (const item of surfItems()) {
    const { note, sha } = item;
    if (item.gone) {
      const now = sha && (await surfFetch(surfPath(note.id)).catch(surfMissing))?.sha;
      if (now) await surfFetch(surfPath(note.id), { method: 'DELETE', body: JSON.stringify({ message: 'Delete a surf', sha: now }) }).catch(surfMissing);
      surfUpdate(note.id, () => null);
    } else if (item.dirty) {
      const saved = await surfPut(surfPath(note.id), `${sha ? 'Edit' : 'Add'} a surf at ${note.spot.name}`, JSON.stringify(note, null, 2) + '\n', sha);
      surfUpdate(note.id, x => x && { ...x, sha: saved, dirty: x.note.updatedAt !== note.updatedAt });
    }
  }
  // A new repository has no surfs folder yet.
  const files = (await surfFetch('/contents/surfs').catch(surfMissing) || []).filter(f => f.name.endsWith('.json'));
  const there = new Map(files.map(f => [f.name.slice(0, -5), f.sha]));
  for (const x of surfItems()) if (x.sha && !x.dirty && !x.gone && !there.has(x.note.id)) surfUpdate(x.note.id, () => null);
  for (const [id, sha] of there) {
    const mine = surfItem(id);
    if (mine && (mine.sha === sha || mine.dirty || mine.gone)) continue;
    const note = await surfFetch(surfPath(id), { raw: true });
    if (note?.id === id && note.spot?.name) surfUpdate(id, x => x?.dirty || x?.gone ? x : { note, sha });
  }
  const claude = await surfFetch('/contents/claude.json', { raw: true }).catch(surfMissing);
  if (claude) askStore.set(SURF_CLAUDE, claude);
}

/* One run at a time. A note saved during a run gets another run after it. */
function surfSync() {
  if (!askStore.get(SURF_KEY)) return;
  if (SURFS.syncing) { SURFS.again = true; return; }
  SURFS.syncing = (async () => {
    try {
      do { SURFS.again = false; await surfSyncOnce(); } while (SURFS.again);
      SURFS.problem = '';
    } catch (e) { SURFS.problem = e instanceof SurfError ? (e.status ? e.message : '') : 'Something went wrong while sending your notes. They are safe on this device.'; }
    SURFS.syncing = null;
    if (PREFS.view === 'surfs') paintSurfs();
  })();
}

async function saveSurfKey(value) {
  const key = value.trim();
  const fail = text => { Object.assign(SURFS, { error: text, checking: false }); renderSurfs(); };
  if (!/^github_pat_\w+$/.test(key)) {
    return fail('That doesn\'t look right. The key should start with github_pat_. An older kind, starting ghp_, would open all your repositories, so it isn\'t accepted here.');
  }
  Object.assign(SURFS, { checking: true, error: '' });
  renderSurfs();
  try {
    const repo = await surfFetch('', { key });
    if (!repo.private) return fail(`${SURF_REPO} is public, so anyone could read your notes. Make it private on GitHub first.`);
    // Writing this file is also the proof that the key can save.
    if (!await surfFetch('/contents/README.md', { key }).catch(surfMissing)) {
      await surfFetch('/contents/README.md', { key, method: 'PUT', body: JSON.stringify({ message: 'Describe this repository',
        content: surfEncode('# Surf notes\n\nSaved by the Poobums app. Each file in `surfs` is one surf. Claude writes `claude.json`.\n') }) });
    }
  } catch (e) { return fail(e.status === 0 ? 'Couldn\'t reach GitHub. Check your signal and try again.' : e.message); }
  if (!askStore.set(SURF_KEY, key)) return fail('This browser won\'t let the app save anything, so the key can\'t be kept. Private browsing does this.');
  Object.assign(SURFS, { checking: false, problem: '', page: 'list' });
  surfSync();
  renderSurfs();
}

/* --------------------------------- saving -------------------------------- */

/* A guess at the surf just finished: 90 minutes, out of the water half an hour ago. */
function newSurfDraft(spot) {
  const [today, clock] = askNow().split(' ');
  const end = Math.floor((+clock.slice(0, 2) * 60 + +clock.slice(3) - 30) / 15) * 15, early = end < 390;
  const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const last = surfItems().filter(x => !x.gone).map(x => x.note).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
  return {
    id: null, words: '', score: null,
    spot: spot || last?.spot.id || PREFS.order.find(id => PREFS.favs.includes(id)) || BREAKS[0].id,
    date: early ? new Date(Date.parse(today) - 86400000).toISOString().slice(0, 10) : today,
    start: early ? '06:00' : hm(Math.min(end, 1110) - 90), end: early ? '07:30' : hm(Math.min(end, 1110)),
  };
}

const surfDraft = () => SURFS.edit || (SURFS.draft ||= newSurfDraft());
const surfBlank = d => !d || !d.words.trim() && !d.score;
function keepSurfDraft() { if (!SURFS.edit && !surfBlank(SURFS.draft)) askStore.set(SURF_DRAFT, SURFS.draft); }

function openSurfForm({ spot, note } = {}) {
  if (!note && surfBlank(SURFS.draft)) SURFS.draft = newSurfDraft(spot);   // unfinished words are never thrown away
  goSurfs('form', null, note && { id: note.id, words: note.words, score: note.score, spot: note.spot.id, date: note.date, start: note.start, end: note.end });
  $('#surfWords')?.focus();
}

function goSurfs(page, id = null, edit = null) {
  Object.assign(SURFS, { page, id, edit, error: '', sure: false });
  PREFS.view = 'surfs';
  STATE.expanded = null;
  savePrefs();
  render();
  window.scrollTo(0, 0);
}

function saveSurf() {
  const d = surfDraft(), now = askNow();
  const b = BREAKS.find(x => x.id === d.spot);
  const wrong = !d.words.trim() && !d.score ? 'Write a few words, or pick a score.'
    : !b || !/^\d{4}-\d\d-\d\d$/.test(d.date) || !/^\d\d:\d\d$/.test(d.start) || !/^\d\d:\d\d$/.test(d.end) ? 'Fill in the day and both times.'
    : d.end <= d.start ? 'The end time has to be after the start.'
    : `${d.date} ${d.end}` > now ? 'That surf isn\'t finished yet. Check the day and times.' : '';
  if (wrong) { SURFS.error = wrong; paintSurfError(); return; }
  const old = d.id && surfItem(d.id)?.note;
  const same = old && old.spot.id === d.spot && old.date === d.date && old.start === d.start && old.end === d.end;
  const at = new Date().toISOString();
  const note = {
    v: 1,
    id: old?.id || `${d.date}-${d.start.replace(':', '')}-${d.spot}-${Math.random().toString(36).slice(2, 6)}`,
    createdAt: old?.createdAt || at, updatedAt: at,
    spot: { id: b.id, name: b.name }, date: d.date, start: d.start, end: d.end,
    words: d.words.trim(), score: d.score,
    // The spot's settings at the time, so a later change to them can be told apart.
    settings: same ? old.settings : { minH: b.minH, idealH: b.idealH, maxH: b.maxH, facing: b.facing, offshore: offshoreOf(b), bestSwell: bestSwellOf(b) },
    ...(same ? { forecast: old.forecast, earlier: old.earlier, after: old.after } : surfConditions(d)),
  };
  if (!surfUpdate(note.id, x => ({ ...x, note, dirty: true }))) {
    SURFS.error = 'This browser won\'t let the app save anything. Copy your words somewhere safe. Private browsing does this.';
    paintSurfError();
    return;
  }
  if (!SURFS.edit) { SURFS.draft = null; askStore.drop(SURF_DRAFT); }
  goSurfs('note', note.id);
  surfSync();
}

/* --------------------------------- the page ------------------------------ */

const SURF_STATUS = { suggested: 'Change suggested', used: 'Used in a change', matched: 'Matched the forecast', watching: 'Noted, no pattern yet' };
const surfDay = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

function surfStatus(item) {
  const said = surfClaude().surfs?.[item.note.id];
  if (!askStore.get(SURF_KEY)) return 'On this device only';
  if (item.dirty) return 'Waiting to send';
  // An edit after Claude's last look will be read again.
  if (!said || said.updatedAt !== item.note.updatedAt) return 'Claude reads it this evening';
  return SURF_STATUS[said.status] || 'Read by Claude';
}

/* The card on Home. */
const surfPrompt = () => `<section class="surf-prompt"><b>Been for a surf?</b><button class="cam-btn primary" type="button" data-surf-add>Add notes</button></section>`;
function wireSurfPrompt(root) {
  root.querySelectorAll('[data-surf-add]').forEach(btn => btn.onclick = () => openSurfForm({ spot: btn.dataset.surfAdd || undefined }));
}

function surfForm() {
  const d = surfDraft();
  const option = b => `<option value="${esc(b.id)}" ${b.id === d.spot ? 'selected' : ''}>${esc(b.name)}</option>`;
  const byName = (a, b) => a.name.localeCompare(b.name);
  const stars = BREAKS.filter(b => PREFS.favs.includes(b.id)).sort(byName), rest = BREAKS.filter(b => !PREFS.favs.includes(b.id)).sort(byName);
  return `
    <form id="surfForm" class="surf-form">
      <h2>How was it?</h2>
      <textarea id="surfWords" rows="7" maxlength="6000" aria-label="Your surf notes" placeholder="Size, wind, shape, crowd, what the forecast got wrong. Anything goes.">${esc(d.words)}</textarea>
      <label class="surf-field"><span>Spot</span><select id="surfSpot">
        ${stars.length ? `<optgroup label="Your spots">${stars.map(option).join('')}</optgroup><optgroup label="All spots">${rest.map(option).join('')}</optgroup>` : rest.map(option).join('')}
      </select></label>
      <div class="surf-when">
        <label class="surf-field"><span>Day</span><input id="surfDate" type="date" value="${esc(d.date)}" max="${askNow().slice(0, 10)}"></label>
        <label class="surf-field"><span>In</span><input id="surfStart" type="time" value="${esc(d.start)}"></label>
        <label class="surf-field"><span>Out</span><input id="surfEnd" type="time" value="${esc(d.end)}"></label>
      </div>
      <fieldset class="surf-score"><legend>Waves out of 5 <span>(optional)</span></legend>
        <div>${[1, 2, 3, 4, 5].map(n => `<button type="button" data-score="${n}" aria-pressed="${n === d.score}">${n}</button>`).join('')}</div>
      </fieldset>
      <p class="ask-error" id="surfError" role="alert" ${SURFS.error ? '' : 'hidden'}>${esc(SURFS.error)}</p>
      <button class="cam-btn primary">Save</button>
      ${d.id ? '<button class="cam-btn" type="button" id="surfCancel">Cancel</button>' : ''}
    </form>`;
}

function paintSurfError() {
  const el = $('#surfError');
  if (el) { el.textContent = SURFS.error; el.hidden = !SURFS.error; }
}

function surfList() {
  const items = surfItems().filter(x => !x.gone).sort((a, b) => `${b.note.date}${b.note.start}`.localeCompare(`${a.note.date}${a.note.start}`));
  const open = (surfClaude().suggestions || []).filter(s => s.status === 'open');
  const key = askStore.get(SURF_KEY);
  return `
    <div class="surf-head"><h2>My surfs</h2><button class="cam-btn primary" type="button" data-surf-add>Add notes</button></div>
    ${SURFS.problem ? `<p class="ask-error" role="alert">${esc(SURFS.problem)}</p>` : ''}
    ${!key ? `<section class="surf-prompt"><span>Connect GitHub so Claude can read your notes.</span><button class="cam-btn" type="button" data-surf-setup>Connect</button></section>` : ''}
    ${open.map(s => `<button class="surf-row surf-idea" type="button" data-idea="${esc(s.id)}"><span class="surf-text"><b>${esc(s.title)}</b><span class="surf-state new">Change suggested</span></span></button>`).join('')}
    ${items.map(x => `<button class="surf-row" type="button" data-surf="${esc(x.note.id)}">
      ${x.note.score ? `<span class="surf-mark" aria-label="${x.note.score} out of 5">${x.note.score}</span>` : ''}
      <span class="surf-text"><b>${esc(x.note.spot.name)}</b><span class="surf-day">${surfDay(x.note.date)}, ${esc(x.note.start)}</span>
      ${x.note.words ? `<span class="surf-words">${esc(x.note.words)}</span>` : ''}<span class="surf-state">${surfStatus(x)}</span></span></button>`).join('')
      || '<p>Your surfs will be listed here, newest first.</p>'}
    ${key ? '<button class="surf-link" type="button" data-surf-setup>GitHub settings</button>' : ''}`;
}

const surfWind = (r, off) => `${Math.round(r.windSpd)} km/h ${compass(r.windDir)}, ${angleDiff(r.windDir, off) <= 50 ? 'offshore' : angleDiff(r.windDir, off) <= 105 ? 'cross-shore' : 'onshore'}`;
function surfTable(rows, settings) {
  const a = rows[0], z = rows[rows.length - 1], score = mean(rows.map(r => r.score));
  return `<dl class="surf-facts">${[
    ['Swell', `${a.swellH.toFixed(1)} m at ${Math.round(a.swellPer)} s, ${compass(a.swellDir)}`],
    ['Size', sizeLabel(a.swellH, a.swellPer).text],
    [`Wind at ${fmtTime(a.time)}`, surfWind(a, settings.offshore)],
    ...(z !== a ? [[`Wind at ${fmtTime(z.time)}`, surfWind(z, settings.offshore)]] : []),
    ['Tide', a.tideText || 'No tide data'],
    ['App rating', `${score.toFixed(1)}, ${band(score).label.toLowerCase().replace('–', ' to ')}`],
  ].map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`;
}

function surfNote() {
  const item = surfItem(SURFS.id);
  if (!item || item.gone) return surfList();
  const { note } = item, said = surfClaude().surfs?.[note.id], f = note.forecast;
  const idea = (surfClaude().suggestions || []).find(s => s.status === 'open' && s.surfs?.some(x => x.id === note.id));
  const status = surfStatus(item);
  const saved = f && (f.daysAhead ? `Saved ${f.daysAhead === 1 ? 'the day' : `${f.daysAhead} days`} before.` : `Saved at ${fmtTime(f.hours[0].savedAt)} that day, before you went in.`);
  return `
    <button class="surf-link" type="button" data-surf-list>‹ My surfs</button>
    <h2>${esc(note.spot.name)}</h2>
    <p class="surf-day">${askDay(note.date)}, ${esc(note.start)} to ${esc(note.end)}${note.score ? `. Waves ${note.score} out of 5.` : ''}</p>
    ${note.words ? `<p class="surf-full">${esc(note.words)}</p>` : ''}
    ${f ? `<h3>What was forecast</h3>${surfTable(f.hours, note.settings)}<p class="ask-small">${saved}</p>`
      : `<h3>No forecast was saved for this surf</h3><p>Poobums keeps a forecast when you open it before you go in.${note.after ? ' This is what the app showed afterwards.' : ''}</p>${note.after ? surfTable(note.after, note.settings) : ''}`}
    ${said?.reply && said.updatedAt === note.updatedAt ? `<h3>What Claude made of it</h3><p>${esc(said.reply)}</p>` : ''}
    ${SURFS.problem ? `<p class="ask-error" role="alert">${esc(SURFS.problem)}</p>` : ''}
    <p class="surf-state">${status}${status === 'Waiting to send' ? '. It goes when you have signal and Poobums is open.' : ''}</p>
    ${idea ? `<button class="cam-btn primary" type="button" data-idea="${esc(idea.id)}">See the suggested change</button>` : ''}
    ${!askStore.get(SURF_KEY) ? '<button class="cam-btn primary" type="button" data-surf-setup>Connect GitHub so Claude can read it</button>' : ''}
    <div class="surf-actions"><button class="cam-btn" type="button" id="surfEdit">Edit</button>
      <button class="cam-btn" type="button" id="surfDelete">${SURFS.sure ? 'Tap again to delete it' : 'Delete'}</button></div>`;
}

function surfIdea() {
  const s = (surfClaude().suggestions || []).find(x => x.id === SURFS.id);
  if (!s) return surfList();
  // Only ever a page of this project, whatever the file says.
  const link = /^https:\/\/(github\.com\/16tomjessop\/|claude\.ai\/)/.test(s.link || '') ? s.link : '';
  return `
    <button class="surf-link" type="button" data-surf-list>‹ My surfs</button>
    <h2>${esc(s.title)}</h2>
    ${(s.changes || []).map(c => `<section class="surf-change"><span>${esc(c.label)}</span><p><s>${esc(c.from)}</s> <b>${esc(c.to)}</b></p>${c.effect ? `<span class="surf-effect">${esc(c.effect)}</span>` : ''}</section>`).join('')}
    ${s.why ? `<p>${esc(s.why)}</p>` : ''}
    ${s.surfs?.length ? `<h3>The surfs behind it</h3><dl class="surf-facts">${s.surfs.map(x => `<div><dt>${esc(x.when)}</dt><dd>${esc(x.said)}</dd></div>`).join('')}</dl>` : ''}
    ${link && s.status === 'open' ? `<a class="cam-btn primary" href="${esc(link)}" target="_blank" rel="noopener">Review the change</a>
      <p class="ask-small">You say yes, no or ask for something different there. The app stays as it is until you say yes.</p>` : ''}`;
}

function surfSetup() {
  const key = askStore.get(SURF_KEY), off = SURFS.checking ? 'disabled' : '';
  return `
    <button class="surf-link" type="button" data-surf-list>‹ My surfs</button>
    <h2>${key ? 'GitHub settings' : 'Keep your notes private'}</h2>
    ${key ? `<p>This device is connected with the key ending in <b>${esc(key.slice(-4))}</b>.</p>` : `
    <p>Poobums is public, so your notes go in a private GitHub repository that only you and Claude can open.</p>
    <ol>
      <li><a href="${esc(SURF_KEY_PAGE)}" target="_blank" rel="noopener">Open GitHub's key page</a>. The name and permission are filled in.</li>
      <li>Under Repository access, choose "Only select repositories", then <b>${SURF_REPO.split('/')[1]}</b>.</li>
      <li>Tap "Generate token", copy the key and paste it here. Do this on each device.</li>
    </ol>`}
    <form id="surfKeyForm">
      <label class="search-field"><span>${key ? 'Replace the key' : 'GitHub key'}</span>
        <input id="surfKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="github_pat_…" ${off}></label>
      <button class="cam-btn primary" ${off}>${SURFS.checking ? 'Checking the key…' : key ? 'Save key' : 'Connect'}</button>
      ${key ? '<button class="cam-btn" type="button" id="surfForget">Disconnect this device</button>' : ''}
    </form>
    ${SURFS.error ? `<p class="ask-error" role="alert">${esc(SURFS.error)}</p>` : ''}
    <p class="ask-small">The key stays on this device and is only sent to GitHub. It lasts a year, then you make a new one. You can write notes without it, and they wait here until you connect.</p>`;
}

/* The form sits beside the list on an iPad. On a phone the CSS shows one of them. */
function renderSurfs() {
  const list = $('#breakList'), { page } = SURFS;
  const two = page === 'list' || page === 'form';
  if (page === 'list' && surfBlank(SURFS.draft)) SURFS.draft = null;   // a fresh guess at the day and time
  list.innerHTML = `<section class="surfs ${two ? 'two' : ''}" data-page="${page}">
    ${two ? surfForm() : ''}<div class="surf-pane ${page === 'setup' ? 'ask-setup' : ''}" id="surfPane"></div></section>`;
  paintSurfs();
  if (two) wireSurfForm();
}

/* Everything but the form, so that a sync never disturbs someone who is typing. */
function paintSurfs() {
  const pane = $('#surfPane');
  if (!pane) return;
  const { page } = SURFS;
  if (page === 'setup' && pane.innerHTML && !SURFS.checking && $('#surfKey')?.value) return;   // a pasted key is waiting
  pane.innerHTML = page === 'note' ? surfNote() : page === 'idea' ? surfIdea() : page === 'setup' ? surfSetup() : surfList();
  const on = (sel, fn) => pane.querySelectorAll(sel).forEach(el => el.onclick = () => fn(el.dataset));
  wireSurfPrompt(pane);
  on('[data-surf]', d => goSurfs('note', d.surf));
  on('[data-idea]', d => goSurfs('idea', d.idea));
  on('[data-surf-list]', () => goSurfs('list'));
  on('[data-surf-setup]', () => goSurfs('setup'));
  on('#surfEdit', () => openSurfForm({ note: surfItem(SURFS.id).note }));
  on('#surfDelete', () => {
    if (!SURFS.sure) { SURFS.sure = true; paintSurfs(); return; }
    surfUpdate(SURFS.id, x => x.sha || SURFS.syncing ? { ...x, gone: true, dirty: false } : null);
    goSurfs('list');
    surfSync();
  });
  on('#surfForget', () => { askStore.drop(SURF_KEY); goSurfs('setup'); });
  const keyForm = $('#surfKeyForm');
  if (keyForm) keyForm.onsubmit = e => { e.preventDefault(); saveSurfKey($('#surfKey').value); };
}

function wireSurfForm() {
  const d = surfDraft();
  for (const [id, k] of [['#surfWords', 'words'], ['#surfSpot', 'spot'], ['#surfDate', 'date'], ['#surfStart', 'start'], ['#surfEnd', 'end']]) {
    $(id).oninput = e => { d[k] = e.target.value; keepSurfDraft(); SURFS.error = ''; paintSurfError(); };
  }
  const marks = document.querySelectorAll('[data-score]');
  marks.forEach(btn => btn.onclick = () => {
    d.score = d.score === +btn.dataset.score ? null : +btn.dataset.score;   // tap again to clear
    marks.forEach(x => x.setAttribute('aria-pressed', String(+x.dataset.score === d.score)));
    keepSurfDraft();
  });
  $('#surfForm').onsubmit = e => { e.preventDefault(); saveSurf(); };
  const cancel = $('#surfCancel');
  if (cancel) cancel.onclick = () => goSurfs('note', d.id);
}

window.addEventListener('online', surfSync);
document.addEventListener('visibilitychange', () => { if (!document.hidden) surfSync(); });
