# KZN Surf — South Coast & Durban surf forecast

### 🏄 **[Open the live app → 16tomjessop.github.io/Poobums-surf](https://16tomjessop.github.io/Poobums-surf/)**

Works in any browser, on phone or desktop. On iPhone, tap **Share → Add to Home Screen** to use it like an app.

A no-backend, mobile-first web app (PWA) that forecasts surf for Durban and the
KwaZulu-Natal south coast. It pulls free [Open-Meteo](https://open-meteo.com)
marine + wind data and scores each break with a **transparent, orientation-based
rating engine** you can tune by hand — so you can see *why* a spot is rated the
way it is, unlike Surfline's black box.

## Run it

It's just static files. Any of these work:

```bash
# Option A — Python (built in on macOS)
cd "Surf Forecast App"
python3 -m http.server 8000
# then open http://localhost:8000
```

Or simply double-click `index.html` (forecast still loads; the install/offline
PWA features need to be served over http/https).

## Install to your phone

Open the served URL on your phone → **Share → Add to Home Screen**. It launches
full-screen, and opens without signal so you can still write surf notes (`sw.js`).

## Ask Claude

Hidden for now (`ASK_LIVE` in `ask.js`). The **Ask Claude** page answers questions such as "where should I surf tomorrow
morning?" from the forecast already loaded in the app (`ask.js`). It needs your own
[Claude API key](https://platform.claude.com/keys/api-keys), pasted once on each device
and billed by Anthropic. The key is kept in that browser only. This repository is
public, so never put a key in the code. The rest of the app works without one.

## My surfs

**My surfs** keeps free-text notes after a surf, with the swell, wind, tide and forecast for
those hours (`surfs.js`). Notes go to a private GitHub repository, using a GitHub key pasted
once on each device. Claude reads them each evening and may suggest a change to how a spot is
rated. See [tools/surf-notes](tools/surf-notes/README.md). Never put a note or a key in this
repository, which is public.

## Free hosting (optional)

Drop the folder onto [Netlify Drop](https://app.netlify.com/drop) or push to a
GitHub repo and enable GitHub Pages. No build step.

## How the readout works

Instead of one mystery rating, each break is broken into the axes a surfer
actually reads. The little coloured label (Fair/Good/etc.) is kept only to sort
the list and pick the best window — the **breakdown is the real read**:

- **Size** — in body heights, not metres: Flat → Knee → Waist → Shoulder → Head
  → Overhead (1.5×) → Double overhead. (`sizeLabel` in `app.js`.)
- **Wind direction** — Offshore / Cross-off / Cross-shore / Cross-on / Onshore,
  relative to that beach's facing. (`windDirComp`.)
- **Wind speed** — Light / Moderate / Strong / Howling. (`windSpeedComp`.)
- **Swell** — *will it peel or close out?* Peeling lines / Mostly peeling /
  Shifty peaks / Closing out / Walling-weak, from swell angle + period. (`peelComp`.)
- **Surface** — Glassy / Clean / Some texture / Choppy & messy, from wind plus how
  much wind-chop is riding on the swell. (`cleanComp`.)
- **Spacing** — Long even lines / Decent spacing / Short & shifty / Close & choppy,
  from period. (`spacingComp`.)
- **Tide** — High / Low at the turn, otherwise high, mid or low and rising or
  dropping, by thirds of the range between turns. (`tideStateAt`.) Shown for
  information only; it doesn't change the rating.

Tap any square in the **Factor by factor** grid to see the numbers behind it.
The **Hour by hour** table below it switches between **Words** and **Numbers**, and
remembers your choice. Both share the grid's row order (`FACTOR_GROUPS`): swell, then
wind and surface, then tide.

Each break has a profile in `app.js` → `BREAKS`:

| field | meaning |
|-------|---------|
| `facing` | compass bearing the beach looks out to sea. Offshore wind = `facing + 180`. |
| `bestSwell` | *(optional)* bearing the best swell comes from, when it isn't straight onto the beach. Drives the swell-direction score; defaults to `facing`. |
| `offshore` | *(optional)* bearing the cleanest wind comes from, when it isn't exactly `facing + 180` (e.g. the Cape southeaster). |
| `minH / idealH / maxH` | swell-height (m) thresholds used by the sort score. |
| `note` | free-text local knowledge shown when you expand the card. |

The sort score (0–10) is wind-weighted (40% wind / 25% size / 20% period / 15%
direction) because the NE wind is the great spoiler on this coast.

### Tuning it (this is the point)

When the app disagrees with what you see in the water, edit the numbers:

- App says *Good* but it's onshore mush → lower that break's tolerance by nudging
  `facing`, or raise the wind weight in `WEIGHTS`.
- It rates 1m as Flat but it's actually fun → drop `minH` / `idealH`.
- A spot needs more south in the swell to work → that's the `facing` bearing.

All logic lives in the rating functions at the top of `app.js`
(`windQuality`, `sizeQuality`, `dirQuality`, `periodQuality`, `rate`).

## Swell and wind maps

Open a spot to see its satellite map, with moving wave lines for swell. Drag the slider
through the daylight hours. Pinch, double tap or use the + and − buttons to zoom up to 5
times, and drag to move around. The badge in the bottom left points the way the forecast
wind is blowing. The spot's name sits on the land side of its pin. The forecast gives one
swell for the open sea; `maps.js` works out what the land does to it:

- **Swell** is carried in from about 5 km out. Land blocks it, shallow water bends,
  slows and lifts it, and it spreads into the shadow behind a headland.
- **Swell period** sets the pattern. Crests are spaced in proportion to the real
  wavelength (drawn 1.6 times wider, and moving 8 times faster than life). From 13 s up
  they run in clean lines; towards 5 s they break up and scatter. That reads the period
  only, not wind chop or a second swell.

The bending was checked against swell lines measured in Sentinel-2 photos of 51 spots.
Headings match to about 9° on average. How much swell reaches a spot hasn't been checked.
At J-Bay, St Francis Bay, Hout Bay and Melkbos the forecast doesn't turn the swell around
the cape, so `CAPE_LIMIT` in `app.js` limits the direction to what the photos show.
The Durban piers are drawn from a satellite composite and don't block swell.

It is an estimate for reading a spot's shape, and doesn't change the ratings. Close to
shore the seabed is a fitted beach slope, so reefs and sandbanks aren't in it.

The files in `maps/` come from `tools/spot-maps/build.py`. After adding a spot to
`BREAKS` or moving one, run it with that spot's id and copy `maps/` to the iOS app's
`Web/` folder. Spots without a map file show a message instead.

Photos contain modified Copernicus Sentinel data 2024–2026. Land heights are from the
Copernicus DEM (© DLR e.V. 2010–2014 and © Airbus Defence and Space GmbH 2014–2018,
provided under COPERNICUS by the European Union and ESA; all rights reserved). Sea
depths are from Terrain Tiles on AWS (ETOPO1, NOAA).

## Breaks included

The app includes the Ocean Eye spot catalogue across KwaZulu-Natal, Eastern Cape,
Garden Route, Western Cape, and international spots. Use **All Spots** to browse
or search the catalogue, then star spots to make them appear on **Home**.

## Data & limitations

- Source: Open-Meteo Marine (swell, period, direction, tide via sea-level height)
  + Forecast (wind) APIs. Free, no API key, 7-day range.
- The marine model grid is coarse (~0.1°+), so nearby breaks may share the same
  raw swell — differentiation comes from each break's orientation/wind profile.
- Tide is derived from modelled sea-level height (good for timing highs/lows),
  not a tide-table gauge.
- Ratings are **estimates** to be calibrated against what you actually see.

## Facebook photo capture helper

For a permitted, local browser-assisted workflow that saves visible surf-photo
references into `data/facebook-capture/`, see `tools/facebook-capture/README.md`.
