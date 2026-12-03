(() => {
  'use strict';
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- nav: light on light sections, mobile menu ---------- */
  const nav = document.getElementById('nav');
  const navTheme = () => {
    const under = document.elementsFromPoint(innerWidth / 2, 40).find(el => el.matches('.hero, .sec, .foot'));
    nav.classList.toggle('on-light', !!under && under.matches('.paper, .sand'));
  };
  addEventListener('scroll', navTheme, { passive: true });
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

  /* ---------- map ---------- */
  const HUB = [3.2, 32.4]; // central-northern Algeria (illustrative)
  const DEST = [
    ['Marseille', 5.37, 43.3], ['Milan', 9.19, 45.46], ['Frankfurt', 8.68, 50.11], ['Paris', 2.35, 48.86],
    ['London', -0.12, 51.5], ['Madrid', -3.7, 40.42], ['Amsterdam', 4.9, 52.37], ['Athens', 23.7, 37.98],
    ['Cairo', 31.24, 30.04], ['Dubai', 55.27, 25.2], ['Riyadh', 46.7, 24.7], ['Lagos', 3.38, 6.52],
    ['Dakar', -17.45, 14.7], ['Nairobi', 36.82, -1.29]
  ];

  function makeMap(canvas, opts) {
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0, dpr = 1, dots = null, visible = true, t0 = performance.now();
    let mx = 0, my = 0, smx = 0, smy = 0;
    const K = Math.cos(34 * Math.PI / 180);

    function resize() {
      dpr = Math.min(devicePixelRatio || 1, 2);
      W = canvas.clientWidth; H = canvas.clientHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    function cam() {
      const mobile = W < 700;
      const S = opts.scale(W, H);
      const pitch = (opts.pitch + smy * 2.5) * Math.PI / 180;
      const yaw = (opts.yaw + smx * 3 + (reduce ? 0 : Math.sin((performance.now() - t0) / 9000) * 1.6)) * Math.PI / 180;
      return { S, sp: Math.sin(pitch), cp: Math.cos(pitch), sy: Math.sin(yaw), cy: Math.cos(yaw),
        D: opts.dist * S, f: opts.focal * S, cx: W * opts.cx(mobile), cyS: H * opts.cy(mobile) };
    }
    function proj(c, lon, lat, z) {
      const X = (lon - opts.lon0) * K * c.S, Y = (lat - opts.lat0) * c.S, Z = z * c.S;
      const x = X * c.cy - Y * c.sy, y = X * c.sy + Y * c.cy;
      const up = y * c.sp + Z * c.cp, fw = y * c.cp - Z * c.sp + c.D;
      if (fw <= 1) return null;
      const s = c.f / fw;
      return [c.cx + x * s, c.cyS - up * s, s];
    }

    function frame(now) {
      if (!dots) return;
      const t = (now - t0) / 1000;
      smx += (mx - smx) * .04; smy += (my - smy) * .04;
      const c = cam();
      ctx.clearRect(0, 0, W, H);

      // land dots
      const { lon0, lat1, step, rows } = dots;
      const intro = reduce ? 99 : t;
      const wave = (t * 9) % 70; // energy wave radius in degrees
      for (let r = 0; r < rows.length; r++) {
        const row = rows[r], lat = lat1 - r * step;
        for (let i = 0; i < row.length; i++) {
          const ch = row.charCodeAt(i);
          if (ch === 48) continue;
          const lon = lon0 + i * step;
          const p = proj(c, lon, lat, 0);
          if (!p || p[0] < -10 || p[0] > W + 10 || p[1] < -10 || p[1] > H + 10) continue;
          const dl = lon - HUB[0], dt = lat - HUB[1];
          const dist = Math.sqrt(dl * dl + dt * dt);
          const on = Math.min(1, Math.max(0, (intro * 26 - dist) / 8));
          if (on <= 0) continue;
          const edge = Math.min(1, Math.min(i, row.length - 1 - i, r, rows.length - 1 - r) / 14);
          const depth = Math.min(1, p[2] * opts.fog) * edge;
          const sz = Math.max(.7, 1.9 * p[2] * opts.dot);
          if (ch === 50) {
            const tw = .7 + .3 * Math.sin(t * 2 + lon * 3.1 + lat * 2.3);
            ctx.fillStyle = `rgba(255,138,61,${(.55 + .4 * tw) * on})`;
            ctx.fillRect(p[0] - sz * .6, p[1] - sz * .6, sz * 1.2, sz * 1.2);
          } else {
            const wv = reduce ? 0 : Math.max(0, 1 - Math.abs(dist - wave) / 3.5);
            const a = (.14 + .5 * depth + .45 * wv) * on;
            const ae = a * (.25 + .75 * edge) * edge;
            ctx.fillStyle = wv > .05 ? `rgba(255,${190 - 50 * wv | 0},${140 - 60 * wv | 0},${ae})` : `rgba(233,226,213,${ae})`;
            ctx.fillRect(p[0] - sz / 2, p[1] - sz / 2, sz, sz);
          }
        }
      }

      // routes
      const hub = proj(c, HUB[0], HUB[1], 0);
      const routesOn = reduce ? 1 : Math.min(1, Math.max(0, (t - 1.1) / 1.2));
      if (hub && routesOn > 0) {
        ctx.lineCap = 'round';
        DEST.forEach((d, k) => {
          const dl = d[1] - HUB[0], dt = d[2] - HUB[1];
          const len = Math.sqrt(dl * dl + dt * dt);
          const hgt = len * .22;
          const N = 48, pts = [];
          for (let j = 0; j <= N; j++) {
            const u = j / N;
            const p = proj(c, HUB[0] + dl * u, HUB[1] + dt * u, Math.sin(Math.PI * u) * hgt);
            if (p) pts.push(p);
          }
          if (pts.length < 2) return;
          const grow = Math.min(1, Math.max(0, routesOn * 1.6 - k * .04));
          const last = Math.max(1, Math.floor((pts.length - 1) * grow));
          ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
          for (let j = 1; j <= last; j++) ctx.lineTo(pts[j][0], pts[j][1]);
          ctx.strokeStyle = 'rgba(255,138,61,.28)'; ctx.lineWidth = 1.1; ctx.stroke();

          // destination node
          if (grow >= 1) {
            const e = pts[pts.length - 1];
            ctx.fillStyle = 'rgba(255,200,160,.9)';
            ctx.beginPath(); ctx.arc(e[0], e[1], Math.max(1.6, 3 * e[2] * opts.dot), 0, 7); ctx.fill();
            if (opts.labels && W > 900 && ['Marseille', 'Frankfurt', 'London', 'Madrid', 'Cairo', 'Dubai', 'Lagos', 'Milan'].includes(d[0])) {
              ctx.font = '500 11px "Geist Mono", monospace';
              ctx.fillStyle = 'rgba(243,239,231,.55)';
              ctx.fillText(d[0], e[0] + 8, e[1] + 4);
            }
          }
          // pulses
          if (!reduce && grow >= 1) {
            for (let q = 0; q < 2; q++) {
              const ph = ((t * (.32 + (k % 4) * .05) + k * .37 + q * .5) % 1);
              const fi = ph * (pts.length - 1), j0 = Math.floor(fi);
              const tail = 9;
              for (let s = 0; s < tail; s++) {
                const jj = j0 - s; if (jj < 0) break;
                const p = pts[jj];
                const a = (1 - s / tail) * .9 * Math.sin(Math.PI * ph);
                ctx.fillStyle = `rgba(255,${170 + s * 6},${110 + s * 10},${a})`;
                const rr = (2.4 - s * .2) * Math.max(.6, p[2] * opts.dot);
                ctx.beginPath(); ctx.arc(p[0], p[1], rr, 0, 7); ctx.fill();
              }
            }
          }
        });

        // hub beacon
        const pulse = reduce ? .5 : (t * .6) % 1;
        const R = 46 * hub[2] * opts.dot;
        const g = ctx.createRadialGradient(hub[0], hub[1], 0, hub[0], hub[1], R * 2.2);
        g.addColorStop(0, 'rgba(255,160,90,.55)'); g.addColorStop(1, 'rgba(255,138,61,0)');
        ctx.fillStyle = g; ctx.beginPath(); ctx.arc(hub[0], hub[1], R * 2.2, 0, 7); ctx.fill();
        ctx.strokeStyle = `rgba(255,138,61,${.7 * (1 - pulse)})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.ellipse(hub[0], hub[1], R * pulse * 1.6, R * pulse * 1.6 * c.sp, 0, 0, 7); ctx.stroke();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hub[0], hub[1], 3.2, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,138,61,1)'; ctx.beginPath(); ctx.arc(hub[0], hub[1], 6, 0, 7); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(255,138,61,.9)'; ctx.stroke();
        if (opts.labels && W > 700) {
          ctx.font = '500 12px "Geist Mono", monospace';
          ctx.fillStyle = 'rgba(255,178,122,.95)';
          ctx.fillText('HOGGAR · ALGERIA', hub[0] + 14, hub[1] - 10);
        }
      }
    }

    function loop(now) {
      if (visible) frame(now);
      if (!reduce) requestAnimationFrame(loop);
    }

    new IntersectionObserver(es => { visible = es[0].isIntersecting; }).observe(canvas);
    addEventListener('resize', () => { resize(); if (reduce) frame(performance.now()); });
    if (opts.mouse && matchMedia('(pointer:fine)').matches) {
      addEventListener('pointermove', e => { mx = e.clientX / innerWidth - .5; my = e.clientY / innerHeight - .5; }, { passive: true });
    }
    resize();
    return {
      start(d) { dots = d; t0 = performance.now(); if (reduce) frame(t0 + 1e6); else requestAnimationFrame(loop); }
    };
  }

  const heroMap = makeMap(document.getElementById('map'), {
    lon0: 10, lat0: 36, pitch: 50, yaw: -6, dist: 70, focal: 62, fog: 1.6, dot: 1.25, labels: true, mouse: true,
    scale: (w, h) => Math.max(w * .9, h * 1.25) / 66,
    cx: m => m ? .5 : .66, cy: m => m ? .24 : .5
  });
  const footMap = makeMap(document.getElementById('footMap'), {
    lon0: 14, lat0: 30, pitch: 38, yaw: 6, dist: 70, focal: 60, fog: 1.4, dot: .9, labels: false, mouse: false,
    scale: (w, h) => Math.max(w, h * 1.3) / 88,
    cx: () => .55, cy: () => .62
  });

  fetch('dots.json').then(r => r.json()).then(d => { heroMap.start(d); footMap.start(d); }).catch(() => {});
})();
