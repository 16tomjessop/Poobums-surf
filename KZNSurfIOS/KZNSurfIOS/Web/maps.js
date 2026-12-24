/* =========================================================================
   Animated swell and wind maps.

   Each built-in spot has two files in maps/ (made by tools/spot-maps):
     <id>.webp  a 5.2 km square satellite photo, north up
     <id>.js    the sea depth and land height around it, plus a sea outline

   The forecast gives one swell and one wind for the open sea. This file works
   out what the land does to them:
     swell  each direction of a spread of swell is carried in from the open sea.
            Land blocks it, shallow water slows, bends and lifts it, and it
            leaks into the shadow behind a headland. (The same balance SWAN
            solves, for a single period and with no wave growth.)
     wind   air is steered around and between high ground, then slowed in the
            lee of anything standing upwind of it.
   ========================================================================= */
const SpotMap = (() => {
  const RAD = Math.PI / 180, G = 9.81;
  const PHOTO_M = 5200;                       // width of the photo in metres
  const OUTER = { n: 200, dx: 104 };          // 20.8 km, catches the neighbouring headlands
  const INNER = { n: 130, dx: 40 };           // the photo itself
  const DIRS = 72;

  /* ------------------------------ map data ------------------------------ */
  const loading = {};
  function loadSpot(id) {
    return loading[id] ||= new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = `maps/${id}.js`;
      s.onload = () => {
        const raw = window.SPOT_MAPS?.[id];
        if (!raw) { reject(new Error('empty map')); return; }
        resolve(unpack(raw));
        delete window.SPOT_MAPS[id];
      };
      s.onerror = () => { delete loading[id]; s.remove(); reject(new Error('no map')); };
      document.head.appendChild(s);
    });
  }

  /* The forecast already allows for the coast on the scale of its own grid, roughly
     8 km a cell, so swell is only carried in from the middle half of the outer grid.
     Starting further out would count the same shelter twice. */
  function unpack(raw) {
    const outer = decode(raw.o, OUTER), n = OUTER.n / 2, q = n / 2, depth = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) depth[y * n + x] = outer.depth[(y + q) * OUTER.n + x + q];
    return { pin: raw.pin, mask: raw.m, outer, near: { n, dx: OUTER.dx, depth }, inner: decode(raw.i, INNER) };
  }

  // One byte a cell: 1–127 is sea depth, 128–255 is land height, both square-rooted.
  function decode(b64, { n, dx }) {
    const bin = atob(b64), depth = new Float32Array(n * n), land = new Float32Array(n * n);
    for (let i = 0; i < n * n; i++) {
      const v = bin.charCodeAt(i);
      if (v < 128) depth[i] = 200 * (v / 127) ** 2;
      else land[i] = 1200 * ((v - 128) / 127) ** 2;
    }
    return { n, dx, depth, land };
  }

  /* -------------------------------- swell ------------------------------- */
  const COS = [], SIN = [];
  for (let d = 0; d < DIRS; d++) {
    // direction of travel, x to the east and y down the page (south)
    COS.push(Math.cos((d + 0.5) / DIRS * 2 * Math.PI));
    SIN.push(Math.sin((d + 0.5) / DIRS * 2 * Math.PI));
  }

  // wavenumber for a period and depth, by Newton's method
  function wavenumber(sigma, h) {
    const k0 = sigma * sigma / G;
    let k = k0 / Math.sqrt(Math.tanh(Math.max(k0 * h, 1e-4)));
    for (let i = 0; i < 6; i++) {
      const t = Math.tanh(k * h);
      k -= (G * k * t - sigma * sigma) / (G * t + G * k * h * (1 - t * t));
    }
    return k;
  }

  function openSeaSpread(fromDeg, period) {
    const spread = (period >= 13 ? 18 : period >= 9 ? 22 : 28) * RAD;
    const to = (fromDeg + 90) * RAD;          // "from" compass bearing → travel angle
    const E = new Float32Array(DIRS);
    let sum = 0;
    for (let d = 0; d < DIRS; d++) {
      const a = Math.atan2(Math.sin((d + 0.5) / DIRS * 2 * Math.PI - to), Math.cos((d + 0.5) / DIRS * 2 * Math.PI - to));
      sum += E[d] = Math.exp(-0.5 * (a / spread) ** 2);
    }
    return E.map(e => e / sum);
  }

  // Steady energy balance, swept across the grid from each corner in turn.
  function propagate(grid, period, inflow) {
    const { n, dx, depth } = grid, N = n * n;
    const sigma = 2 * Math.PI / period, dTheta = 2 * Math.PI / DIRS;
    const cg = new Float32Array(N), turn = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      if (!depth[i]) continue;
      const h = Math.max(depth[i], 0.8), k = wavenumber(sigma, h), kh2 = Math.min(2 * k * h, 60);
      cg[i] = sigma / k * 0.5 * (1 + kh2 / Math.sinh(kh2));
      turn[i] = sigma / Math.sinh(kh2);       // how hard a depth change bends the wave
    }
    const gx = new Float32Array(N), gy = new Float32Array(N);
    const at = (j, i) => depth[j * n + i];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x, h = depth[i];
      if (!h) continue;
      const l = x && at(y, x - 1) || h, r = x < n - 1 && at(y, x + 1) || h;
      const u = y && at(y - 1, x) || h, b = y < n - 1 && at(y + 1, x) || h;
      gx[i] = (r - l) / (2 * dx);
      gy[i] = (b - u) / (2 * dx);
    }
    const E = new Float32Array(N * DIRS);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      if (x && y && x < n - 1 && y < n - 1) continue;
      if (depth[y * n + x]) inflow(E, (y * n + x) * DIRS, x, y);
    }
    const bend = new Float32Array(DIRS);
    const quads = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([sx, sy]) => ({ sx, sy,
      dirs: COS.map((_, d) => d).filter(d => Math.sign(COS[d]) === sx && Math.sign(SIN[d]) === sy) }));
    for (let round = 0; round < 3; round++) for (const { sx, sy, dirs } of quads) {
      for (let yy = 1; yy < n - 1; yy++) {
        const y = sy > 0 ? yy : n - 1 - yy;
        for (let xx = 1; xx < n - 1; xx++) {
          const x = sx > 0 ? xx : n - 1 - xx, i = y * n + x;
          if (!depth[i]) continue;
          const ix = i - sx, iy = i - sy * n, c = cg[i] / dx, e = i * DIRS;
          const cap = 1.2 * c * dTheta;       // steep reefs can't spin a wave in one cell
          // turning rate of each direction here, in direction bins a second
          for (let d = 0; d < DIRS; d++) {
            const r = -turn[i] * (gy[i] * COS[d] - gx[i] * SIN[d]);
            bend[d] = Math.max(-cap, Math.min(cap, r)) / dTheta;
          }
          for (const d of dirs) {
            const cs = Math.abs(COS[d]), sn = Math.abs(SIN[d]);
            const lo = d ? d - 1 : DIRS - 1, hi = d < DIRS - 1 ? d + 1 : 0;
            // what a neighbouring direction loses by turning is what this one gains
            const turnedIn = Math.max(0, bend[lo]) * E[e + lo] + Math.max(0, -bend[hi]) * E[e + hi];
            E[e + d] = ((cg[ix] * cs * E[ix * DIRS + d] + cg[iy] * sn * E[iy * DIRS + d]) / dx + turnedIn)
              / (c * (cs + sn) + Math.abs(bend[d]));
          }
        }
      }
    }
    return E;
  }

  /* Swell over the photo for 1 m in the open sea: height, and the way it is heading. */
  function swellField(map, fromDeg, period) {
    const open = openSeaSpread(fromDeg, period);
    const o = map.near, Eo = propagate(o, period, (E, at) => E.set(open, at));
    const n = INNER.n, off = (o.n * o.dx - n * INNER.dx) / 2;
    const Ei = propagate(map.inner, period, (E, at, x, y) => {
      const u = (off + (x + 0.5) * INNER.dx) / o.dx - 0.5, v = (off + (y + 0.5) * INNER.dx) / o.dx - 0.5;
      const x0 = Math.floor(u), y0 = Math.floor(v);
      let total = 0;
      for (const [cx, cy, w] of [[x0, y0, (x0 + 1 - u) * (y0 + 1 - v)], [x0 + 1, y0, (u - x0) * (y0 + 1 - v)],
        [x0, y0 + 1, (x0 + 1 - u) * (v - y0)], [x0 + 1, y0 + 1, (u - x0) * (v - y0)]]) {
        const c = cy * o.n + cx;
        if (!o.depth[c]) continue;            // don't let the coarse grid's land dim the sea
        total += w;
        for (let d = 0; d < DIRS; d++) E[at + d] += w * Eo[c * DIRS + d];
      }
      if (total) for (let d = 0; d < DIRS; d++) E[at + d] /= total;
    });
    const vx = new Float32Array(n * n), vy = new Float32Array(n * n), size = new Float32Array(n * n);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      let s = 0, a = 0, b = 0;
      for (let d = 0, e = i * DIRS; d < DIRS; d++, e++) { s += Ei[e]; a += Ei[e] * COS[d]; b += Ei[e] * SIN[d]; }
      const m = Math.hypot(a, b) || 1;
      size[i] = Math.sqrt(s); vx[i] = a / m; vy[i] = b / m;
    }
    return { n, vx, vy, size };
  }

  /* -------------------------------- wind -------------------------------- */
  /* Wind over the photo for a wind of 1 in the open: speed and heading. */
  function windField(map, fromDeg) {
    const { n: N, land, dx } = map.outer;
    const to = (fromDeg + 90) * RAD, U = Math.cos(to), V = Math.sin(to);
    // Air has to fit between the ground and a lid, so it goes around what it can't go over.
    const LID = 520;
    const room = land.map(z => Math.max(60, LID - z) / LID);
    const phi = new Float32Array(N * N);
    const face = (a, b) => (room[a] + room[b]) / 2;
    for (let it = 0; it < 160; it++) for (let y = 1; y < N - 1; y++) for (let x = 1; x < N - 1; x++) {
      const i = y * N + x;
      const e = face(i, i + 1), w = face(i, i - 1), s = face(i, i + N), t = face(i, i - N);
      const next = (e * phi[i + 1] + w * phi[i - 1] + s * phi[i + N] + t * phi[i - N]
        + dx * (U * (e - w) + V * (s - t))) / (e + w + s + t);
      phi[i] += 1.85 * (next - phi[i]);
    }
    const n = INNER.n, off = (N * dx - n * INNER.dx) / 2;
    const vx = new Float32Array(n * n), vy = new Float32Array(n * n), size = new Float32Array(n * n);
    const outerAt = (f, px, py) => sample(f, N, px / dx - 0.5, py / dx - 0.5);
    const height = (px, py) => {              // metres from the outer grid's corner
      const x = (px - off) / INNER.dx - 0.5, y = (py - off) / INNER.dx - 0.5;
      return x >= 0 && y >= 0 && x <= n - 1 && y <= n - 1
        ? sample(map.inner.land, n, x, y) : outerAt(land, px, py);
    };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const px = off + (x + 0.5) * INNER.dx, py = off + (y + 0.5) * INNER.dx;
      let a = U + (outerAt(phi, px + dx, py) - outerAt(phi, px - dx, py)) / (2 * dx);
      let b = V + (outerAt(phi, px, py + dx) - outerAt(phi, px, py - dx)) / (2 * dx);
      const m = Math.hypot(a, b) || 1;
      a /= m; b /= m;
      // steepest thing standing upwind, within 3 km
      const z = height(px, py) + 5;
      let slope = 0;
      for (let r = 60; r < 3000; r *= 1.28) slope = Math.max(slope, (height(px - a * r, py - b * r) - z) / r);
      const lee = Math.max(0.35, 1 - Math.atan(slope) / RAD / 28);
      vx[i] = a; vy[i] = b;
      size[i] = Math.min(1.5, m) * lee * (map.inner.depth[i] ? 1 : 0.85);
    }
    return { n, vx, vy, size: blur(size, n) };
  }

  function blur(f, n) {
    const out = new Float32Array(f.length);
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0, c = 0;
      for (let j = Math.max(0, y - 2); j <= Math.min(n - 1, y + 2); j++)
        for (let i = Math.max(0, x - 2); i <= Math.min(n - 1, x + 2); i++) { s += f[j * n + i]; c++; }
      out[y * n + x] = s / c;
    }
    return out;
  }

  function sample(f, n, x, y) {
    x = Math.max(0, Math.min(n - 1.001, x)); y = Math.max(0, Math.min(n - 1.001, y));
    const i = x | 0, j = y | 0, u = x - i, v = y - j, k = j * n + i;
    return (f[k] * (1 - u) + f[k + 1] * u) * (1 - v) + (f[k + n] * (1 - u) + f[k + n + 1] * u) * v;
  }

  /* ------------------------------- drawing ------------------------------ */
  const SWELL_RAMP = [[8, 34, 58], [14, 74, 92], [34, 122, 112], [112, 170, 112], [204, 222, 130]];
  const WIND_RAMP = [[38, 48, 92], [66, 88, 150], [120, 120, 160], [206, 146, 104], [246, 190, 92]];
  const rampAt = (ramp, t) => {
    const p = Math.max(0, Math.min(0.9999, t)) * (ramp.length - 1), i = p | 0;
    return ramp[i].map((c, k) => c + (ramp[i + 1][k] - c) * (p - i));
  };
  const rampCss = ramp => `linear-gradient(90deg, ${ramp.map(c => `rgb(${c})`).join(', ')})`;

  // Colour layer at grid size; the browser smooths it when it is stretched.
  function colourLayer(field, ramp, top, sea) {
    const { n, size } = field, c = document.createElement('canvas');
    c.width = c.height = n;
    const g = c.getContext('2d'), im = g.createImageData(n, n);
    let shown = size;
    if (sea) {                                // run the sea's colour under the shoreline
      shown = size.slice();
      const wet = sea.map(d => d ? 1 : 0);
      for (let pass = 0; pass < 4; pass++) {
        const add = [];
        for (let y = 1; y < n - 1; y++) for (let x = 1; x < n - 1; x++) {
          const i = y * n + x;
          if (wet[i]) continue;
          let s = 0, k = 0;
          for (const j of [i - 1, i + 1, i - n, i + n]) if (wet[j]) { s += shown[j]; k++; }
          if (k) add.push([i, s / k]);
        }
        add.forEach(([i, v]) => { shown[i] = v; wet[i] = 1; });
      }
    }
    for (let i = 0; i < n * n; i++) {
      const t = shown[i] / top;
      im.data.set(rampAt(ramp, t), i * 4);
      im.data[i * 4 + 3] = sea ? 255 * (0.66 + 0.12 * Math.min(1, t)) : 118;
    }
    g.putImageData(im, 0, 0);
    return c;
  }

  const clampCell = v => Math.max(0, Math.min(INNER.n - 1, Math.floor(v)));

  const STEADY = window.matchMedia('(prefers-reduced-motion: reduce)');

  /* Runs the animation in one map box until that box leaves the page. */
  class Player {
    constructor(box, map) {
      this.map = map;
      this.canvas = box.querySelector('canvas');
      this.g = this.canvas.getContext('2d');
      this.mask = new Image();
      this.mask.onload = () => { this.paintBase(); this.draw(); };
      this.mask.src = map.mask;
      this.layer = 'swell';
      this.fields = new Map();
      this.playing = !STEADY.matches;
      this.base = document.createElement('canvas');
      this.swell = []; this.wind = [];
      this.visible = true;
      new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.wake(); }).observe(this.canvas);
      this.resize();
      this.onResize = () => { this.resize(); this.draw(); };
      this.onShow = () => this.wake();
      window.addEventListener('resize', this.onResize);
      document.addEventListener('visibilitychange', this.onShow);
    }

    resize() {
      const css = this.canvas.clientWidth || 350, dpr = Math.min(2, window.devicePixelRatio || 1);
      if (css === this.css && this.canvas.width === Math.round(css * dpr)) return;
      this.css = css;
      this.canvas.width = this.canvas.height = this.base.width = this.base.height = Math.round(css * dpr);
      this.scale = this.canvas.width / css;
      const area = (css / 350) ** 2;
      this.swell = Array.from({ length: Math.round(2300 * Math.min(2.4, area)) }, () => this.spawn({}, true));
      this.wind = Array.from({ length: Math.round(190 * Math.min(2.4, area)) }, () => this.spawn({}, false));
      this.paintBase();
    }

    // Swell starts only on water; wind starts anywhere.
    spawn(p, onSea) {
      for (let tries = 0; tries < 30; tries++) {
        // start some beyond the edge so the swell doesn't thin out where it enters
        p.x = Math.random() * 1.3 - 0.15; p.y = Math.random() * 1.3 - 0.15;
        if (!onSea || this.depthAt(p.x, p.y) > 0) break;
      }
      p.life = p.span = 50 + Math.random() * 90;
      p.sea = onSea;
      return p;
    }

    depthAt(x, y) {
      const n = INNER.n;
      return this.map.inner.depth[clampCell(y * n) * n + clampCell(x * n)];
    }

    // swell: { from, period }, wind: { from, speed }
    show(swell, wind) {
      const near = (v, step) => Math.round(v / step) * step;
      const sk = `${near(swell.from, 3)}/${Math.max(4, Math.round(swell.period))}`, wk = near(wind.from, 5);
      const kept = (key, make) => {           // sliding back to an hour is instant
        if (!this.fields.has(key)) this.fields.set(key, make());
        return this.fields.get(key);
      };
      this.swellNow = kept(`swell ${sk}`, () => swellField(this.map, near(swell.from, 3), Math.max(4, Math.round(swell.period))));
      this.windNow = kept(`wind ${wk}`, () => windField(this.map, wk));
      this.pace = Math.min(1.4, 0.45 + wind.speed / 45);
      this.paintBase();
      this.draw();
      this.wake();
    }

    setLayer(layer) { this.layer = layer; this.paintBase(); this.draw(); }

    setPlaying(on) { this.playing = on; this.wake(); }

    // the part that doesn't move: colour over the photo
    paintBase() {
      if (!this.swellNow || !this.mask.complete) return;
      const g = this.base.getContext('2d'), w = this.base.width;
      g.globalCompositeOperation = 'source-over';
      g.clearRect(0, 0, w, w);
      g.imageSmoothingQuality = 'high';
      if (this.layer === 'wind') {
        g.drawImage(colourLayer(this.windNow, WIND_RAMP, 1.15), 0, 0, w, w);
        return;
      }
      g.drawImage(colourLayer(this.swellNow, SWELL_RAMP, 1.1, this.map.inner.depth), 0, 0, w, w);
      g.globalCompositeOperation = 'destination-in';
      g.drawImage(this.mask, 0, 0, w, w);
    }

    // size of the swell just outside the breakers at the pin, as a share of the open sea
    share(pin) {
      const n = INNER.n, { size } = this.swellNow, { depth } = this.map.inner;
      const away = i => Math.hypot((i % n + 0.5) / n - pin[0], (Math.floor(i / n) + 0.5) / n - pin[1]) * PHOTO_M;
      const outside = [...depth.keys()].filter(i => depth[i] >= 4);
      const nearest = Math.min(...outside.map(away));
      const cells = outside.filter(i => away(i) < nearest + 300);
      return cells.length ? cells.reduce((sum, i) => sum + size[i], 0) / cells.length : null;
    }

    step(p, field, speed) {
      const n = field.n, x = p.x * n - 0.5, y = p.y * n - 0.5;
      const s = sample(field.size, n, x, y);
      p.x += sample(field.vx, n, x, y) * speed * (0.25 + s);
      p.y += sample(field.vy, n, x, y) * speed * (0.25 + s);
      p.life--;
      if (p.life <= 0 || p.x < -0.15 || p.y < -0.15 || p.x > 1.15 || p.y > 1.15 || (p.sea && !this.depthAt(p.x, p.y))) this.spawn(p, p.sea);
    }

    draw() {
      const g = this.g, w = this.css;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, this.canvas.width, this.canvas.height);
      if (!this.swellNow) return;
      g.drawImage(this.base, 0, 0);
      g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      g.lineCap = 'round';
      if (this.layer !== 'wind') this.drawSwell(g, w);
      if (this.layer !== 'swell') this.drawWind(g, w);
    }

    // Streaks: longer, brighter and faster where more swell gets through.
    drawSwell(g, w) {
      const f = this.swellNow, n = f.n, tails = [], heads = [];
      for (let k = 0; k < 5; k++) { tails.push(new Path2D()); heads.push(new Path2D()); }
      for (const p of this.swell) {
        const x = p.x * n - 0.5, y = p.y * n - 0.5, s = Math.min(1.2, sample(f.size, n, x, y));
        const fade = Math.min(1, p.life / 14, (p.span - p.life) / 14);
        const bright = (0.18 + 0.82 * s) * fade;
        if (bright < 0.06) continue;
        const k = Math.min(4, bright * 5 | 0), len = 1.5 + 9 * s;
        const dx = sample(f.vx, n, x, y) * len, dy = sample(f.vy, n, x, y) * len, X = p.x * w, Y = p.y * w;
        tails[k].moveTo(X - dx, Y - dy); tails[k].lineTo(X, Y);
        heads[k].moveTo(X - dx * 0.4, Y - dy * 0.4); heads[k].lineTo(X, Y);
      }
      for (let k = 0; k < 5; k++) {
        const a = (k + 1) / 5;
        g.strokeStyle = `rgba(236,255,240,${0.38 * a})`; g.lineWidth = 0.9; g.stroke(tails[k]);
        g.strokeStyle = `rgba(250,255,250,${0.95 * a})`; g.lineWidth = 1.25; g.stroke(heads[k]);
      }
    }

    drawWind(g, w) {
      const f = this.windNow, n = f.n, both = this.layer === 'both';
      const line = [new Path2D(), new Path2D(), new Path2D()], tip = [new Path2D(), new Path2D(), new Path2D()];
      this.wind.forEach((p, i) => {
        if (both && i % 2) return;
        const x = p.x * n - 0.5, y = p.y * n - 0.5, s = sample(f.size, n, x, y);
        const fade = Math.min(1, p.life / 16, (p.span - p.life) / 16);
        if (fade <= 0.05) return;
        const k = Math.min(2, fade * 3 | 0), len = 8 + 18 * s;
        const ux = sample(f.vx, n, x, y), uy = sample(f.vy, n, x, y), X = p.x * w, Y = p.y * w;
        line[k].moveTo(X - ux * len, Y - uy * len); line[k].lineTo(X, Y);
        const h = 3.2 + 2 * s;
        tip[k].moveTo(X + ux * h, Y + uy * h);
        tip[k].lineTo(X - ux * h * 0.6 - uy * h * 0.8, Y - uy * h * 0.6 + ux * h * 0.8);
        tip[k].lineTo(X - ux * h * 0.6 + uy * h * 0.8, Y - uy * h * 0.6 - ux * h * 0.8);
        tip[k].closePath();
      });
      for (let k = 0; k < 3; k++) {
        const a = (k + 1) / 3;
        g.strokeStyle = `rgba(20,22,40,${0.5 * a})`; g.lineWidth = 3.4; g.stroke(line[k]);
        g.strokeStyle = g.fillStyle = both ? `rgba(255,196,92,${a})` : `rgba(255,255,255,${a})`;
        g.lineWidth = 1.7; g.stroke(line[k]); g.fill(tip[k]);
      }
    }

    wake() {
      if (this.frame || !this.playing || !this.visible || document.hidden || !this.swellNow) return;
      let last = 0;
      const tick = now => {
        this.frame = null;
        if (!this.canvas.isConnected) { this.stop(); return; }
        if (!this.playing || !this.visible || document.hidden) return;
        const dt = Math.min(3, last ? (now - last) / 16.7 : 1);
        last = now;
        if (this.layer !== 'wind') for (const p of this.swell) this.step(p, this.swellNow, 0.0017 * dt);
        if (this.layer !== 'swell') for (const p of this.wind) this.step(p, this.windNow, 0.0034 * this.pace * dt);
        this.draw();
        this.frame = requestAnimationFrame(tick);
      };
      this.frame = requestAnimationFrame(tick);
    }

    stop() {
      cancelAnimationFrame(this.frame);
      this.frame = null;
      window.removeEventListener('resize', this.onResize);
      document.removeEventListener('visibilitychange', this.onShow);
    }
  }

  return { loadSpot, Player, swellField, windField, swellKey: rampCss(SWELL_RAMP), windKey: rampCss(WIND_RAMP), PHOTO_M };
})();
