(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- nav: light on light sections, mobile menu ---------- */
  const nav = document.getElementById('nav');
  const navTheme = () => {
    const under = document.elementsFromPoint(innerWidth / 2, 40).find(el => el.matches('.hero, .sec, .foot'));
    nav.classList.toggle('on-light', !!under && under.matches('.paper, .sand'));
  };
  let navQueued = false;
  addEventListener('scroll', () => {
    if (navQueued) return; navQueued = true;
    requestAnimationFrame(() => { navQueued = false; navTheme(); });
  }, { passive: true });
  navTheme();

  const btn = document.getElementById('menuBtn');
  const menu = document.getElementById('menu');
  const setMenu = open => { btn.setAttribute('aria-expanded', String(open)); menu.hidden = !open; };
  btn.addEventListener('click', () => setMenu(menu.hidden));
  menu.addEventListener('click', e => { if (e.target.tagName === 'A') setMenu(false); });

  /* ---------- counters ---------- */
  const fmt = (v, d) => d ? v.toFixed(d) : Math.round(v).toString();
  const count = el => {
    if (el.dataset.done) return; el.dataset.done = 1;
    const to = parseFloat(el.dataset.count), d = +(el.dataset.dec || 0);
    if (reduce) { el.textContent = fmt(to, d); return; }
    const t0 = performance.now(), dur = 1400;
    const step = t => {
      const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 4);
      el.textContent = fmt(to * e, d);
      if (p < 1) requestAnimationFrame(step);
    };
    el.textContent = fmt(0, d);
    requestAnimationFrame(step);
  };

  /* ---------- reveal ---------- */
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('in');
    e.target.querySelectorAll('[data-count]').forEach(count);
    io.unobserve(e.target);
  }), { threshold: .18, rootMargin: '0px 0px -6% 0px' });
  document.querySelectorAll('.reveal').forEach(el => io.observe(el));
  // hero counters start with the intro
  setTimeout(() => document.querySelectorAll('.hero [data-count]').forEach(count), 650);

  /* ---------- map ----------
     Static camera: every dot and route is projected once per resize.
     The base layer (land, routes, cities) is drawn during the intro and then frozen;
     each frame only a light top layer is redrawn (energy wave, Algeria shimmer,
     pulses, beacon). Mouse parallax moves both layers with a GPU transform. */
  const HUB = [3.2, 32.4]; // central-northern Algeria (illustrative)
  const DEST = [
    ['Marseille', 5.37, 43.3], ['Milan', 9.19, 45.46], ['Frankfurt', 8.68, 50.11], ['Paris', 2.35, 48.86],
    ['London', -0.12, 51.5], ['Madrid', -3.7, 40.42], ['Amsterdam', 4.9, 52.37], ['Athens', 23.7, 37.98],
    ['Cairo', 31.24, 30.04], ['Dubai', 55.27, 25.2], ['Riyadh', 46.7, 24.7], ['Lagos', 3.38, 6.52],
    ['Dakar', -17.45, 14.7], ['Nairobi', 36.82, -1.29]
  ];
  const LABELED = new Set(['Marseille', 'Frankfurt', 'London', 'Madrid', 'Cairo', 'Dubai', 'Lagos', 'Milan']);
  const INTRO = 3.2;          // seconds until the base layer freezes
  const SEG = 160;            // samples per route
  const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

  function makeMap(wrap, opts) {
    const base = wrap.querySelector('.map-base'), top = wrap.querySelector('.map-top');
    const bctx = base.getContext('2d'), tctx = top.getContext('2d');
    const K = Math.cos(34 * Math.PI / 180);
    let W = 0, H = 0, dpr = 1, data = null, visible = true, running = false;
    let t0 = 0, frozen = false;
    let n = 0, PX, PY, PS, PA, PD, PT, routes = [], hub = null, pitchSin = 1;
    let mx = 0, my = 0, px = 0, py = 0, lastNow = 0;

    function size() {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = wrap.clientWidth; H = wrap.clientHeight;
      for (const c of [base, top]) { c.width = Math.round(W * dpr); c.height = Math.round(H * dpr); }
      bctx.setTransform(dpr, 0, 0, dpr, 0, 0); tctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function project() {
      const mobile = W < 700;
      const S = opts.scale(W, H);
      const pitch = opts.pitch * Math.PI / 180, yaw = opts.yaw * Math.PI / 180;
      const sp = Math.sin(pitch), cp = Math.cos(pitch), sy = Math.sin(yaw), cy = Math.cos(yaw);
      const D = opts.dist * S, f = opts.focal * S, cx = W * opts.cx(mobile), cyS = H * opts.cy(mobile);
      pitchSin = sp;
      const proj = (lon, lat, z) => {
        const X = (lon - opts.lon0) * K * S, Y = (lat - opts.lat0) * S, Z = z * S;
        const x = X * cy - Y * sy, y = X * sy + Y * cy;
        const up = y * sp + Z * cp, fw = y * cp - Z * sp + D;
        if (fw <= 1) return null;
        const s = f / fw;
        return [cx + x * s, cyS - up * s, s];
      };

      // land dots
      const { lon0, lat1, step, rows } = data;
      let cap = 0; for (const r of rows) for (let i = 0; i < r.length; i++) if (r.charCodeAt(i) !== 48) cap++;
      PX = new Float32Array(cap); PY = new Float32Array(cap); PS = new Float32Array(cap);
      PA = new Float32Array(cap); PD = new Float32Array(cap); PT = new Uint8Array(cap);
      n = 0;
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r], lat = lat1 - r * step;
        for (let i = 0; i < row.length; i++) {
          const ch = row.charCodeAt(i);
          if (ch === 48) continue;
          const lon = lon0 + i * step, p = proj(lon, lat, 0);
          if (!p || p[0] < -10 || p[0] > W + 10 || p[1] < -10 || p[1] > H + 10) continue;
          const edge = Math.min(1, Math.min(i, row.length - 1 - i, r, rows.length - 1 - r) / 14);
          const depth = Math.min(1, p[2] * opts.fog) * edge;
          const dl = lon - HUB[0], dt = lat - HUB[1];
          PX[n] = p[0]; PY[n] = p[1];
          PS[n] = Math.max(.8, 1.9 * p[2] * opts.dot);
          PA[n] = (.14 + .5 * depth) * (.25 + .75 * edge) * edge;
          PD[n] = Math.sqrt(dl * dl + dt * dt);
          PT[n] = ch === 50 ? 2 : 1;
          n++;
        }
      }

      // routes, densely sampled so pulses glide instead of stepping
      hub = proj(HUB[0], HUB[1], 0);
      routes = DEST.map(d => {
        const dl = d[1] - HUB[0], dt = d[2] - HUB[1];
        const hgt = Math.sqrt(dl * dl + dt * dt) * .22;
        const xs = new Float32Array(SEG + 1), ys = new Float32Array(SEG + 1), ss = new Float32Array(SEG + 1);
        for (let j = 0; j <= SEG; j++) {
          const u = j / SEG, p = proj(HUB[0] + dl * u, HUB[1] + dt * u, Math.sin(Math.PI * u) * hgt) || [hub[0], hub[1], 1];
          xs[j] = p[0]; ys[j] = p[1]; ss[j] = p[2];
        }
        return { name: d[0], xs, ys, ss };
      });
    }

    // draw many small squares with few style changes: bucket by alpha
    const BUCKETS = 24;
    const bucketLists = Array.from({ length: BUCKETS }, () => []);
    function flushBuckets(ctx, rgb, maxA) {
      for (let b = 0; b < BUCKETS; b++) {
        const list = bucketLists[b];
        if (!list.length) continue;
        ctx.fillStyle = `rgba(${rgb},${((b + .5) / BUCKETS * maxA).toFixed(3)})`;
        ctx.beginPath();
        for (let k = 0; k < list.length; k++) {
          const i = list[k], s = PS[i];
          ctx.rect(PX[i] - s / 2, PY[i] - s / 2, s, s);
        }
        ctx.fill();
        list.length = 0;
      }
    }
    const put = (i, a, maxA) => { if (a > .004) bucketLists[Math.min(BUCKETS - 1, (a / maxA * BUCKETS) | 0)].push(i); };

    function drawBase(t) {
      bctx.clearRect(0, 0, W, H);
      const reveal = t * 26;
      // land
      for (let i = 0; i < n; i++) {
        if (PT[i] !== 1) continue;
        put(i, PA[i] * clamp01((reveal - PD[i]) / 8), .7);
      }
      flushBuckets(bctx, '233,226,213', .7);
      // Algeria, steady glow (shimmer is added on the top layer)
      for (let i = 0; i < n; i++) if (PT[i] === 2) put(i, .55 * clamp01((reveal - PD[i]) / 8), .6);
      flushBuckets(bctx, '255,138,61', .6);

      // routes
      const routesOn = clamp01((t - 1.1) / 1.2);
      if (!routesOn) return;
      bctx.lineCap = 'round'; bctx.lineJoin = 'round';
      bctx.strokeStyle = 'rgba(255,138,61,.28)'; bctx.lineWidth = 1.1;
      routes.forEach((r, k) => {
        const grow = clamp01(routesOn * 1.6 - k * .04);
        const last = Math.max(1, Math.round(SEG * grow));
        bctx.beginPath(); bctx.moveTo(r.xs[0], r.ys[0]);
        for (let j = 1; j <= last; j++) bctx.lineTo(r.xs[j], r.ys[j]);
        bctx.stroke();
      });
      routes.forEach((r, k) => {
        if (clamp01(routesOn * 1.6 - k * .04) < 1) return;
        const ex = r.xs[SEG], ey = r.ys[SEG], es = r.ss[SEG];
        bctx.fillStyle = 'rgba(255,200,160,.9)';
        bctx.beginPath(); bctx.arc(ex, ey, Math.max(1.6, 3 * es * opts.dot), 0, 7); bctx.fill();
        if (opts.labels && W > 900 && LABELED.has(r.name)) {
          bctx.font = '500 11px "Geist Mono", monospace';
          bctx.fillStyle = 'rgba(243,239,231,.55)';
          bctx.fillText(r.name, ex + 8, ey + 4);
        }
      });
      if (opts.labels && W > 700 && hub) {
        bctx.font = '500 12px "Geist Mono", monospace';
        bctx.fillStyle = 'rgba(255,178,122,.95)';
        bctx.fillText('HOGGAR · ALGERIA', hub[0] + 14, hub[1] - 10);
      }
    }

    // smooth point along a route at fractional position u (0..1)
    function at(r, u) {
      const f = u * SEG, j = Math.min(SEG - 1, f | 0), k = f - j;
      return [r.xs[j] + (r.xs[j + 1] - r.xs[j]) * k, r.ys[j] + (r.ys[j + 1] - r.ys[j]) * k, r.ss[j] + (r.ss[j + 1] - r.ss[j]) * k];
    }

    function drawTop(t) {
      tctx.clearRect(0, 0, W, H);
      const reveal = t * 26;

      // energy wave rolling out from the campus
      const wave = (t * 9) % 70;
      for (let i = 0; i < n; i++) {
        if (PT[i] !== 1) continue;
        const d = Math.abs(PD[i] - wave);
        if (d >= 3.5) continue;
        put(i, .5 * (1 - d / 3.5) * clamp01((reveal - PD[i]) / 8), .5);
      }
      flushBuckets(tctx, '255,160,96', .5);

      // Algeria shimmer
      for (let i = 0; i < n; i++) {
        if (PT[i] !== 2) continue;
        const tw = .5 + .5 * Math.sin(t * 2 + PX[i] * .05 + PY[i] * .07);
        put(i, .4 * tw * clamp01((reveal - PD[i]) / 8), .4);
      }
      flushBuckets(tctx, '255,150,80', .4);

      // pulses
      const routesOn = clamp01((t - 1.1) / 1.2);
      if (routesOn > 0) {
        routes.forEach((r, k) => {
          if (clamp01(routesOn * 1.6 - k * .04) < 1) return;
          for (let q = 0; q < 2; q++) {
            const ph = (t * (.16 + (k % 4) * .025) + k * .37 + q * .5) % 1;
            const fade = Math.sin(Math.PI * ph);
            for (let s = 0; s < 12; s++) {
              const u = ph - s * .006;
              if (u < 0) break;
              const p = at(r, u);
              const a = (1 - s / 12) * .9 * fade;
              tctx.fillStyle = `rgba(255,${170 + s * 5},${110 + s * 8},${a.toFixed(3)})`;
              tctx.beginPath(); tctx.arc(p[0], p[1], (2.4 - s * .15) * Math.max(.6, p[2] * opts.dot), 0, 7); tctx.fill();
            }
          }
        });
      }

      // campus beacon
      if (hub && routesOn > 0) {
        const pulse = (t * .5) % 1;
        const R = 46 * hub[2] * opts.dot;
        const g = tctx.createRadialGradient(hub[0], hub[1], 0, hub[0], hub[1], R * 2.2);
        g.addColorStop(0, `rgba(255,160,90,${(.55 * routesOn).toFixed(3)})`); g.addColorStop(1, 'rgba(255,138,61,0)');
        tctx.fillStyle = g; tctx.beginPath(); tctx.arc(hub[0], hub[1], R * 2.2, 0, 7); tctx.fill();
        tctx.strokeStyle = `rgba(255,138,61,${(.7 * (1 - pulse)).toFixed(3)})`; tctx.lineWidth = 1.5;
        tctx.beginPath(); tctx.ellipse(hub[0], hub[1], R * pulse * 1.6, R * pulse * 1.6 * pitchSin, 0, 0, 7); tctx.stroke();
        tctx.strokeStyle = 'rgba(255,138,61,.9)'; tctx.lineWidth = 2;
        tctx.beginPath(); tctx.arc(hub[0], hub[1], 6, 0, 7); tctx.stroke();
        tctx.fillStyle = '#fff'; tctx.beginPath(); tctx.arc(hub[0], hub[1], 3.2, 0, 7); tctx.fill();
      }
    }

    function frame(now) {
      const t = (now - t0) / 1000;
      if (!frozen) { drawBase(Math.min(t, INTRO)); if (t >= INTRO) frozen = true; }
      drawTop(t);
      // time-based easing so parallax feels the same at 60 and 120 Hz
      const dt = Math.min(64, now - (lastNow || now)); lastNow = now;
      const e = 1 - Math.exp(-dt / 220);
      px += (mx - px) * e; py += (my - py) * e;
      if (opts.mouse) wrap.style.transform = `translate3d(${(-px * 22).toFixed(2)}px,${(-py * 14).toFixed(2)}px,0)`;
    }

    function loop(now) {
      if (!visible) { running = false; lastNow = 0; return; }
      frame(now);
      requestAnimationFrame(loop);
    }
    const kick = () => { if (!running && data && !reduce) { running = true; requestAnimationFrame(loop); } };

    new IntersectionObserver(es => { visible = es[0].isIntersecting; if (visible) kick(); }).observe(wrap);

    let rt = 0;
    addEventListener('resize', () => {
      clearTimeout(rt);
      rt = setTimeout(() => {
        if (W === wrap.clientWidth && H === wrap.clientHeight) return;
        size(); if (!data) return;
        project(); frozen = false;
        if (reduce) { drawBase(INTRO); drawTop(INTRO + 2); }
        else if (performance.now() - t0 > INTRO * 1000) { drawBase(INTRO); frozen = true; }
      }, 120);
    });
    if (opts.mouse && matchMedia('(pointer:fine)').matches) {
      addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
    }
    size();
    return {
      start(d) {
        data = d; project(); t0 = performance.now();
        if (reduce) { drawBase(INTRO); drawTop(INTRO + 2); frozen = true; }
        else kick();
      }
    };
  }

  const heroMap = makeMap(document.getElementById('mapWrap'), {
    lon0: 10, lat0: 36, pitch: 50, yaw: -6, dist: 70, focal: 62, fog: 1.6, dot: 1.25, labels: true, mouse: true,
    scale: (w, h) => Math.max(w * .9, h * 1.25) / 66,
    cx: m => m ? .5 : .66, cy: m => m ? .24 : .5
  });
  const footMap = makeMap(document.getElementById('footWrap'), {
    lon0: 14, lat0: 30, pitch: 38, yaw: 6, dist: 70, focal: 60, fog: 1.4, dot: .9, labels: false, mouse: false,
    scale: (w, h) => Math.max(w, h * 1.3) / 88,
    cx: () => .55, cy: () => .62
  });

  fetch('dots.json').then(r => r.json()).then(d => { heroMap.start(d); footMap.start(d); }).catch(() => {});
})();
