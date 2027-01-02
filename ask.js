/* =========================================================================
   ASK CLAUDE — questions about the forecast, answered by Claude.
   The user's own Claude API key is pasted into the app and kept in this
   browser's storage. It is only ever sent to api.anthropic.com. This site is
   public, so a key must never be written into the code.

   Claude isn't sent the whole forecast. It gets a short guide to the app and
   three lookups (ASK_TOOLS) that run here, on the forecast already loaded.

   vendor/anthropic-sdk.js is the official SDK, bundled once so the app still
   has no build step. To update it, in a folder with @anthropic-ai/sdk and esbuild:
     echo 'import Anthropic from "@anthropic-ai/sdk"; window.Anthropic = Anthropic;' > e.js
     npx esbuild e.js --bundle --minify --format=iife --target=safari15 --outfile=anthropic-sdk.js
   ========================================================================= */

/* Off: the page is finished but hidden. To show it, set this to true and take
   `hidden` off its tab in index.html. */
const ASK_LIVE = false;
const ASK_MODEL = 'claude-opus-5-6';
/* US dollars per million tokens, from platform.claude.com/docs/en/about-claude/pricing
   (January 2027). Only used for the cost shown under each answer. */
const ASK_PRICE = { input: 4, cacheWrite: 5, cacheRead: 0.2, output: 20 };
const ASK_KEY = 'kznsurf-claude-key', ASK_CHAT = 'kznsurf-claude-chat', ASK_SPEND = 'kznsurf-claude-spend';
const ASK_CHAT_HOURS = 6;    // an older chat is dropped: its forecast is out of date
const ASK_MAX_ROUNDS = 8;    // lookups Claude may do for one question
const ASK_IDEAS = [
  'Where should I surf tomorrow morning?',
  'What are the best surfs of the week at my spots?',
  'What could spoil the weekend?',
];

const askStore = {
  get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  drop(k) { try { localStorage.removeItem(k); } catch (e) {} },
};

const ASK = {
  chat: loadAskChat(),   // { at, system, messages: sent to Claude, log: [{ q, a, cost }] shown on screen }
  draft: '',
  pending: null,         // the question being answered: { q, text, status }
  stream: null,
  stopped: false,
  error: '',
  settings: false,
  checking: false,
};

function loadAskChat() {
  const c = askStore.get(ASK_CHAT);
  return c?.messages && Date.now() - c.at < ASK_CHAT_HOURS * 3600000 ? c : null;
}

/* ------------------------- what Claude is told --------------------------- */

const askNow = () => new Date().toLocaleString('en-CA', { timeZone: TZ, hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(',', '');
const askDay = date => new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB',
  { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

/* Written once when a chat starts and then left alone: changing it mid-chat would
   break the saved conversation and the cheaper cached price. The time goes with each question. */
function askSystem() {
  const areas = new Map();
  for (const b of BREAKS) {
    const k = [b.region, b.zone].filter(Boolean).join(', ');
    areas.set(k, [...(areas.get(k) || []), b.name]);
  }
  const stars = PREFS.order.filter(id => PREFS.favs.includes(id)).map(id => BREAKS.find(b => b.id === id)?.name).filter(Boolean);
  const pct = k => `${Math.round(WEIGHTS[k] * 100)}%`;
  return `You are the surf adviser inside Poobums Surf, a South African surf forecast app. You are talking to the surfer who uses it, on their phone or iPad.

Look up the forecast with your tools before you say anything about conditions, and only state numbers the tools returned. The tools cover the ${STATE.days.length} days the app has loaded, in South African time. If a question doesn't name a spot, start with their starred spots, and mention another spot only when it is clearly better. If it doesn't name a day, take it as the next daylight hours.

Starred spots: ${stars.join(', ') || 'none yet'}.

All spots, by area:
${[...areas].map(([k, names]) => `${k}: ${names.join(', ')}`).join('\n')}

How the app rates an hour, from 0 to 10:
- Wind ${pct('wind')}, swell size ${pct('size')}, period ${pct('period')}, swell direction ${pct('dir')}. Each part is scored 0 to 10 for that spot.
- The total can't go above 3.5 + 0.65 × the wind score, so onshore or strong wind caps it however good the swell is. Swell under the spot's minimum size cuts it further.
- Under 2 is Flat, under 4 Poor, under 5.5 Fair, under 7 Fair–Good, under 8.5 Good, and 8.5 or more Epic.
- Tide is not part of the rating. Bring it up yourself where the spot's note says it matters.

What the numbers can't tell you:
- Swell heights are open-sea heights from wave models, not wave faces at the beach. They don't allow for headlands or piers sheltering a spot.
- Each spot's size limits and best directions are estimates. If the surfer's own experience disagrees, believe them.
- Forecasts past about 7 days are a rough guide. Low model agreement means the models differ.
- You can't see the webcams, sandbanks, crowds, rips, shark nets or water quality, and you don't know how well they surf or how far they will drive. If a spot is heavy or for experienced surfers, say so.

How to answer: lead with the pick or the answer, then the one or two reasons that decide it, including what could go wrong. Use plain words and short sentences, usually under 120 words. Give times as 06:00 to 09:00, name the day, and say "onshore" or "offshore" rather than only a compass direction. Use bold for the pick and "- " bullets when comparing. No headings, tables or links.`;
}

const askDateField = { type: 'string', description: 'Day as YYYY-MM-DD' };
const askHourFields = {
  from_hour: { type: 'integer', description: 'First hour, 0 to 23. Leave out for first light, or now if the day is today.' },
  to_hour: { type: 'integer', description: 'The surfer must be out of the water by this hour, 1 to 24. Leave out for sunset.' },
};
const ASK_TOOLS = [
  {
    name: 'compare_spots',
    description: 'Rank spots for one day, best first, with the conditions at each spot\'s best hour. Use it to choose where to surf.',
    input_schema: {
      type: 'object',
      properties: {
        date: askDateField, ...askHourFields,
        spots: { type: 'array', items: { type: 'string' }, description: 'Spot names. Leave out to use the area, or the starred spots if there is no area either.' },
        area: { type: 'string', description: 'A region or area name from the list, or "all" for every spot. Returns the best 12.' },
      },
      required: ['date'],
    },
  },
  {
    name: 'spot_hours',
    description: 'One spot, one day, hour by hour: rating and its four parts, each swell, wind, gusts and tide, plus the spot\'s profile and local notes. Use it to time a surf or explain a rating.',
    input_schema: {
      type: 'object',
      properties: { spot: { type: 'string', description: 'Spot name' }, date: askDateField, ...askHourFields },
      required: ['spot', 'date'],
    },
  },
  {
    name: 'days_ahead',
    description: 'The best daylight hour of every loaded day at up to 6 spots. Use it for questions about the week or the best day.',
    input_schema: {
      type: 'object',
      properties: { spots: { type: 'array', items: { type: 'string' }, description: 'Spot names, up to 6. Leave out for the starred spots.' } },
    },
  },
];

/* ------------------------------ the lookups ------------------------------ */

function askSpot(name) {
  const plain = s => String(s ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const q = plain(name);
  const b = q && (BREAKS.find(x => plain(x.name) === q || plain(x.id) === q)
    || BREAKS.find(x => plain(x.name).includes(q)) || BREAKS.find(x => q.includes(plain(x.name))));
  if (!b) throw new Error(`No spot called "${name}". Use a name from the list.`);
  return b;
}

function askDayData(date) {
  const day = STATE.days.find(d => d.date === date);
  if (!day) throw new Error(`No forecast for ${date}. Loaded days run from ${STATE.days[0]?.date} to ${STATE.days[STATE.days.length - 1]?.date}.`);
  return day;
}

/* Hours that fit the surfer's window. Each row covers the hour it starts. */
function askHours(c, day, { from_hour, to_hour }) {
  const light = daylightHours(c, day).map(h => +h.time.slice(11, 13));
  const [today, now] = askNow().split(' ');
  const from = Number.isInteger(from_hour) ? from_hour : Math.max(light[0] ?? 5, day.date === today ? +now.slice(0, 2) : 0);
  const to = Number.isInteger(to_hour) ? to_hour : light[light.length - 1] ?? 18;   // the hour the sun sets in
  return c.dayHours.filter(h => { const hr = +h.time.slice(11, 13); return hr >= from && hr < to; });
}

const askBest = hours => hours.reduce((best, h) => !best || h.score > best.score ? h : best, null);
const askRating = h => `${h.score.toFixed(1)}/10 ${band(h.score).label}`;
const askSwell = w => `${w.h.toFixed(1)} m at ${Math.round(w.per)} s from ${compass(w.dir)}`;
const askWind = (b, h) => `${Math.round(h.windSpd)} km/h ${compass(h.windDir)} (${windSimple(h, b)})`;
const askWindow = hours => {
  const w = goWindow(hours);
  return w.kind === 'none' ? 'no stretch reaches 5.5' : `${w.kind === 'good' ? '7 or better' : '5.5 or better'} ${w.start} to ${w.end}`;
};
const askConditions = (b, h) => `swell ${askSwell({ h: h.swellH, per: h.swellPer, dir: h.swellDir })}, roughly ${sizeLabel(h.swellH, h.swellPer).text.toLowerCase()}`
  + `; wind ${askWind(b, h)}; ${h.tideState?.spoken || 'no tide data'}; model agreement ${confText(h)}`;

const ASK_LOOKUPS = {
  compare_spots(input) {
    const day = askDayData(input.date);
    const area = String(input.area || '').trim().toLowerCase();
    let ids = PREFS.favs;
    if (input.spots?.length) ids = input.spots.map(n => askSpot(n).id);
    else if (area === 'all') ids = BREAKS.map(b => b.id);
    else if (area) ids = BREAKS.filter(b => `${b.region}, ${b.zone}`.toLowerCase().includes(area)).map(b => b.id);
    if (!ids.length) throw new Error(area ? `No area called "${input.area}".` : 'There are no starred spots. Give spots or an area.');
    const rows = day.breaks.filter(c => ids.includes(c.break.id))
      .map(c => { const hours = askHours(c, day, input); return { b: c.break, hours, best: askBest(hours) }; })
      .filter(r => r.best).sort((x, y) => y.best.score - x.best.score);
    if (!rows.length) return `No hours left in that window on ${input.date}.`;
    const { hours } = rows[0];
    return [`${askDay(day.date)}, hours starting ${fmtTime(hours[0].time)} to ${fmtTime(hours[hours.length - 1].time)}. ${rows.length} spots${rows.length > 12 ? ', best 12 shown' : ''}.`,
      ...rows.slice(0, 12).map(({ b, hours: hs, best }) =>
        `${b.name} (${b.zone || b.region}${PREFS.favs.includes(b.id) ? ', starred' : ''}): best ${fmtTime(best.time)}, ${askRating(best)}; ${askWindow(hs)}; ${askConditions(b, best)}`)].join('\n');
  },

  spot_hours(input) {
    const day = askDayData(input.date), b = askSpot(input.spot);
    const c = day.breaks.find(x => x.break.id === b.id);
    const hours = askHours(c, day, input);
    if (!hours.length) return `No hours left in that window on ${input.date}.`;
    const part = v => v.toFixed(1);
    return [
      `${b.name}, ${askDay(day.date)}. Sunrise ${day.sunrise ? fmtTime(day.sunrise) : 'unknown'}, sunset ${day.sunset ? fmtTime(day.sunset) : 'unknown'}. Tides: ${c.tides.map(t => `${turnText(t)} (${tideHeight(t.v)})`).join(', ') || 'not available'}.`,
      `Faces ${compass(b.facing)}. Best swell from ${compass(bestSwellOf(b))}. Offshore wind from ${compass(offshoreOf(b))}. Swell size: minimum ${b.minH} m, ideal ${b.idealH} m, maximum ${b.maxH} m. Break: ${b.breakType}.`,
      `Note: ${b.note || 'none'}`,
      ...hours.map(h => `${fmtTime(h.time)} ${askRating(h)} (wind ${part(h.parts.wind)}, size ${part(h.parts.size)}, period ${part(h.parts.period)}, direction ${part(h.parts.dir)})`
        + ` | combined swell ${h.swellH.toFixed(1)} m: ${(h.swells || [{ h: h.swellH, per: h.swellPer, dir: h.swellDir }]).slice(0, 3).map(askSwell).join(' + ')}`
        + ` | wind ${askWind(b, h)}, gusts ${Math.round(h.gust)} | ${h.tideState?.spoken || 'no tide data'} | agreement ${confText(h)}`),
    ].join('\n');
  },

  days_ahead(input) {
    const spots = (input.spots?.length ? input.spots.map(askSpot) : BREAKS.filter(b => PREFS.favs.includes(b.id))).slice(0, 6);
    if (!spots.length) throw new Error('There are no starred spots. Give spot names.');
    return spots.map(b => [`${b.name}:`, ...STATE.days.map(day => {
      const hours = askHours(day.breaks.find(x => x.break.id === b.id), day, {});
      const best = askBest(hours);
      return best ? `${day.date} ${askDay(day.date).split(/[ ,]/)[0]}: best ${fmtTime(best.time)}, ${askRating(best)}; ${askWindow(hours)}; ${askSwell({ h: best.swellH, per: best.swellPer, dir: best.swellDir })}; wind ${askWind(b, best)}${best.conf.cls === 'conf-high' ? '' : `; model agreement ${confText(best)}`}` : `${day.date}: no daylight left`;
    })].join('\n')).join('\n\n');
  },
};

function runAskLookup({ id, name, input }) {
  try {
    if (!Object.hasOwn(ASK_LOOKUPS, name)) throw new Error(`No tool called ${name}.`);
    return { type: 'tool_result', tool_use_id: id, content: ASK_LOOKUPS[name](input || {}) };
  } catch (e) {
    return { type: 'tool_result', tool_use_id: id, content: e.message, is_error: true };
  }
}

/* --------------------------- talking to Claude --------------------------- */

let askSdk = null;
function loadAskSdk() {
  askSdk ||= new Promise((done, fail) => {
    const s = document.createElement('script');
    s.src = 'vendor/anthropic-sdk.js';
    s.onload = () => done(window.Anthropic);
    s.onerror = () => { askSdk = null; s.remove(); fail(new Error('Couldn\'t load the Claude part of the app. Check your signal and try again.')); };
    document.head.append(s);
  });
  return askSdk;
}

async function askClient(apiKey) {
  const Anthropic = await loadAskSdk();
  // The key belongs to the person holding this device, which is the case this option is for.
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true });
}

function askProblem(e) {
  const A = window.Anthropic;
  if (!A || !(e instanceof A.APIError)) return e.message || 'Something went wrong. Try again.';
  if (e instanceof A.APIConnectionError) return 'Couldn\'t reach Claude. Check your signal and try again.';
  if (e instanceof A.AuthenticationError) return 'Claude didn\'t accept your key. Open Claude settings below and paste it again, or make a new one.';
  if (e instanceof A.RateLimitError) return 'Claude is getting too many questions on your key, or you\'ve reached your spending limit. Wait a minute and try again.';
  if (e.status >= 500) return 'Claude is busy right now. Try again in a minute.';
  return `Claude couldn't answer: ${e.error?.error?.message || e.message}`;   // such as a credit balance that has run out
}

function askCost(u) {
  return ((u.input_tokens || 0) * ASK_PRICE.input + (u.cache_creation_input_tokens || 0) * ASK_PRICE.cacheWrite
    + (u.cache_read_input_tokens || 0) * ASK_PRICE.cacheRead + (u.output_tokens || 0) * ASK_PRICE.output) / 1e6;
}
function askSpend(add = 0) {
  const month = askNow().slice(0, 7), s = askStore.get(ASK_SPEND);
  const usd = (s?.month === month ? s.usd : 0) + add;
  if (add) askStore.set(ASK_SPEND, { month, usd });
  return usd;
}
const askCents = usd => usd < 0.01 ? 'under 1 US cent' : usd < 1 ? `about ${Math.round(usd * 100)} US cent${Math.round(usd * 100) === 1 ? '' : 's'}` : `about US$${usd.toFixed(2)}`;

function askStatus(calls) {
  const c = calls[0], input = c.input || {};
  if (c.name === 'spot_hours') return `Checking ${input.spot || 'the spot'} hour by hour…`;
  if (c.name === 'days_ahead') return 'Looking through the days ahead…';
  return 'Comparing spots…';
}

async function sendAsk(q) {
  q = q.trim();
  if (!q || ASK.pending) return;
  if (!STATE.days.length) { ASK.error = 'The forecast hasn\'t loaded yet. Refresh it, then ask again.'; renderAsk(); return; }
  const chat = ASK.chat || { system: askSystem(), messages: [], log: [] };
  const messages = [...chat.messages, { role: 'user', content: `[Sent ${askDay(askNow().slice(0, 10))}, ${askNow()} South African time]\n${q}` }];
  Object.assign(ASK, { draft: '', error: '', stopped: false, settings: false, pending: { q, text: '', status: 'Thinking…' } });
  renderAsk();
  document.querySelector('.ask-turn:last-of-type')?.scrollIntoView({ block: 'start', behavior: 'smooth' });

  let cost = 0;
  try {
    const client = await askClient(askStore.get(ASK_KEY));
    for (let round = 0; ; round++) {
      if (ASK.stopped) return;
      if (round === ASK_MAX_ROUNDS) throw new Error('That took too many lookups. Try asking about fewer spots or days.');
      ASK.stream = client.messages.stream({
        model: ASK_MODEL,
        max_tokens: 16000,
        output_config: { effort: 'medium' },
        cache_control: { type: 'ephemeral' },
        system: chat.system,
        tools: ASK_TOOLS,
        messages,
      });
      ASK.pending.text = '';
      ASK.stream.on('text', t => { ASK.pending.text += t; paintAskPending(); });
      const reply = await ASK.stream.finalMessage();
      const spent = askCost(reply.usage);
      cost += spent;
      askSpend(spent);
      if (reply.stop_reason === 'refusal') throw new Error('Claude wouldn\'t answer that one. Try asking it another way.');
      messages.push({ role: 'assistant', content: reply.content });
      if (reply.stop_reason === 'tool_use') {
        const calls = reply.content.filter(x => x.type === 'tool_use');
        ASK.pending.status = askStatus(calls);
        ASK.pending.text = '';
        paintAskPending();
        messages.push({ role: 'user', content: calls.map(runAskLookup) });
        continue;
      }
      const text = reply.content.filter(x => x.type === 'text').map(x => x.text).join('').trim();
      if (!text || reply.content.some(x => x.type === 'tool_use')) throw new Error('Claude\'s answer was cut off. Try again.');
      const a = reply.stop_reason === 'max_tokens' ? `${text}…` : text;
      // Saved only once the question is fully answered, so a failed one leaves the chat as it was.
      ASK.chat = { at: Date.now(), system: chat.system, messages, log: [...chat.log, { q, a, cost }] };
      askStore.set(ASK_CHAT, ASK.chat);
      return;
    }
  } catch (e) {
    if (!ASK.stopped) ASK.error = askProblem(e);
    ASK.draft ||= q;   // hand the question back
  } finally {
    if (ASK.stopped) ASK.draft ||= q;
    ASK.pending = ASK.stream = null;
    if (PREFS.view === 'ask') renderAsk();
  }
}

async function saveAskKey(value) {
  const key = value.trim();
  if (!/^sk-ant-/.test(key) || /^sk-ant-admin/.test(key) || /\s/.test(key)) {
    ASK.error = 'That doesn\'t look like a Claude API key. It should start with sk-ant- and not be an admin key.';
    renderAsk();
    return;
  }
  Object.assign(ASK, { checking: true, error: '' });
  renderAsk();
  try {
    await (await askClient(key)).models.retrieve(ASK_MODEL);   // free, and proves the key works
    if (!askStore.set(ASK_KEY, key)) throw new Error('This browser won\'t let the app save anything, so the key can\'t be kept. Private browsing does this.');
    ASK.settings = false;
  } catch (e) {
    ASK.error = window.Anthropic && e instanceof window.Anthropic.AuthenticationError
      ? 'Claude didn\'t accept that key. Copy it again, all of it, or make a new one.' : askProblem(e);
  }
  ASK.checking = false;
  if (PREFS.view === 'ask') renderAsk();
}

/* Opens the page with a question ready to send. Nothing is spent until they send it. */
function openAsk(question) {
  ASK.draft = question;
  ASK.error = '';
  PREFS.view = 'ask';
  STATE.expanded = null;
  savePrefs();
  render();
  window.scrollTo(0, 0);
  const box = $('#askInput');
  if (box) { box.focus(); box.setSelectionRange(question.length, question.length); }
}

/* -------------------------------- the page ------------------------------- */

/* Claude's text is escaped first, then only bold, bullets and paragraphs are turned into HTML. */
function askHtml(text) {
  const inline = s => esc(s).replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\*\*/g, '');
  const out = [];
  let list = false;
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    const item = line.match(/^(?:[-*•]|\d+[.)])\s+(.*)/);
    if (!!item !== list && (item || line)) { out.push(item ? '<ul>' : '</ul>'); list = !!item; }
    if (item) out.push(`<li>${inline(item[1])}</li>`);
    else if (line) out.push(`<p>${inline(line.replace(/^#+\s*/, ''))}</p>`);
  }
  return out.join('') + (list ? '</ul>' : '');
}

function paintAskPending() {
  const el = $('#askPending');
  if (!el || !ASK.pending) return;
  const { text, status } = ASK.pending;
  el.innerHTML = text ? askHtml(text) : `<p class="ask-status">${esc(status)}</p>`;
}

function askSetup(saved) {
  return `
    <section class="ask-setup">
      <h2>${saved ? 'Claude settings' : 'Ask Claude about the surf'}</h2>
      ${saved ? `<p>Key ending in <b>${esc(saved.slice(-4))}</b> is saved on this device. Questions asked on it this month have cost ${askCents(askSpend())}.</p>` : `
      <p>Ask where to go, when to go, or why a spot is rated the way it is. Claude reads this app's forecast and answers.</p>
      <ol>
        <li><a href="https://platform.claude.com/keys/api-keys" target="_blank" rel="noopener">Make a Claude key</a>, then copy it.</li>
        <li><a href="https://platform.claude.com/spending/spend-limits" target="_blank" rel="noopener">Set a monthly spending limit</a>, so it can't surprise you.</li>
        <li>Paste the key here. Do this once on each device.</li>
      </ol>`}
      <form id="askKeyForm">
        <label class="search-field"><span>${saved ? 'Replace the key' : 'Claude key'}</span>
          <input id="askKey" type="password" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="sk-ant-…" ${ASK.checking ? 'disabled' : ''}></label>
        <button class="cam-btn primary" ${ASK.checking ? 'disabled' : ''}>${ASK.checking ? 'Checking the key…' : 'Save key'}</button>
        ${saved ? `<button class="cam-btn" type="button" id="askForget">Remove key</button>
        <button class="cam-btn" type="button" id="askBack">Back to chat</button>` : ''}
      </form>
      ${ASK.error ? `<p class="ask-error" role="alert">${esc(ASK.error)}</p>` : ''}
      <p class="ask-small">The key stays on this device and is only sent to Anthropic, who make Claude. So are your questions, your starred spots and the forecast they need. You pay Anthropic for each question, unless your Claude plan comes with <a href="https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-ultra-and-team-plans" target="_blank" rel="noopener">monthly API credits</a>.</p>
    </section>`;
}

function renderAsk() {
  const list = $('#breakList');
  const key = askStore.get(ASK_KEY);
  const typing = document.activeElement?.id === 'askInput';
  if (!key || ASK.settings) {
    list.innerHTML = askSetup(key);
    $('#askKeyForm').onsubmit = e => { e.preventDefault(); saveAskKey($('#askKey').value); };
    if (key) {
      $('#askForget').onclick = () => { askStore.drop(ASK_KEY); Object.assign(ASK, { settings: false, error: '' }); renderAsk(); };
      $('#askBack').onclick = () => { Object.assign(ASK, { settings: false, error: '' }); renderAsk(); };
    }
    return;
  }

  const log = ASK.chat?.log || [], p = ASK.pending;
  const turn = (q, a, foot = '') => `<article class="ask-turn"><p class="ask-q">${esc(q)}</p>${a}${foot}</article>`;
  list.innerHTML = `
    <section class="ask">
      ${!log.length && !p ? `<h2>What do you want to know?</h2>
        <div class="ask-ideas">${ASK_IDEAS.map(q => `<button type="button" data-ask-idea>${esc(q)}</button>`).join('')}</div>` : ''}
      ${log.map(t => turn(t.q, `<div class="ask-a">${askHtml(t.a)}</div>`, `<p class="ask-small">Cost ${askCents(t.cost)}</p>`)).join('')}
      ${p ? turn(p.q, '<div class="ask-a" id="askPending" aria-live="polite"></div>') : ''}
      ${ASK.error ? `<p class="ask-error" role="alert">${esc(ASK.error)}</p>` : ''}
      <form class="ask-box" id="askForm">
        <textarea id="askInput" rows="2" aria-label="Your question" placeholder="Ask about a spot, a day or a rating">${esc(ASK.draft)}</textarea>
        <button class="cam-btn primary">${p ? 'Stop' : 'Ask'}</button>
      </form>
      <div class="ask-foot">
        ${log.length && !p ? '<button type="button" id="askNew">New chat</button>' : ''}
        ${p ? '' : '<button type="button" id="askSettings">Claude settings</button>'}
      </div>
      <p class="ask-small">Claude can get things wrong. Check the forecast and look at the water before you paddle out.</p>
    </section>`;
  paintAskPending();

  const box = $('#askInput');
  box.oninput = () => { ASK.draft = box.value; };
  box.onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && !p) { e.preventDefault(); sendAsk(box.value); }
  };
  if (typing && !p) box.focus({ preventScroll: true });
  $('#askForm').onsubmit = e => {
    e.preventDefault();
    if (p) { ASK.stopped = true; ASK.stream?.abort(); } else sendAsk(box.value);
  };
  list.querySelectorAll('[data-ask-idea]').forEach(btn => btn.onclick = () => sendAsk(btn.textContent));
  const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };
  on('#askNew', () => { askStore.drop(ASK_CHAT); Object.assign(ASK, { chat: null, error: '' }); renderAsk(); });
  on('#askSettings', () => { Object.assign(ASK, { settings: true, error: '' }); renderAsk(); });
}
