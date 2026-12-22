// The LazyType face: a dark tile with two glowing eyes. The eye shape shows the mood, springs move everything.
// LazyFace.mount(container, { size, color }) -> { el, mood(name), look(clientX, clientY), poke(), resize(px), setColor(hex), destroy() }
// LazyFace.draw(ctx, size, color) paints the resting face on a canvas; that part also works in a service worker.
// Styles are set through the CSSOM only, so strict page CSP and page CSS cannot touch it. No ids, no innerHTML, no filters.
var LazyFace = (() => {
  // Geometry is in 256ths of the tile. slant > 0: the inner corner of the eye is high (worry).
  // cut and brow: a straight lid over the top of the eye, how deep and how steep towards the middle (anger).
  // bend is the angle, in radians, that a flat eye curls through: > 0 smiles, < 0 sleeps. lean tips both eyes together, in degrees.
  // k, z: how that mood moves.
  const MOODS = {
    idle:     { w: 42, h: 76, gap: 45, y: 0,   slant: 0,    bend: 0,    top: 1,   bot: 1,   lean: 0, glow: 1,    k: 300, z: .68, gaze: 1 },
    sleepy:   { w: 58, h: 19, gap: 46, y: 18,  slant: 0,    bend: -1.7, top: 1,   bot: 1,   lean: 0, glow: .5,   k: 130, z: 1,   gaze: .25 },
    thinking: { w: 40, h: 60, gap: 44, y: -12, slant: 0,    bend: 0,    top: 1,   bot: 1,   lean: 0, glow: 1,    k: 340, z: .7,  gaze: 0 },
    happy:    { w: 76, h: 19, gap: 47, y: -4,  slant: 0,    bend: 3.1,  top: 1,   bot: 1,   lean: 0, glow: 1.1,  k: 480, z: .55, gaze: .5 },
    worried:  { w: 43, h: 70, gap: 45, y: -5,  slant: .3,   bend: 0,    top: 1,   bot: 1,    lean: 15, glow: .9,   k: 520, z: .5,  gaze: .8 },
    grumpy:   { w: 62, h: 70, gap: 42, y: 13,  slant: 0,    bend: 0,    top: 1,   bot: 1,   lean: 0, cut: .19, brow: .38, glow: .7, k: 420, z: .7, gaze: .8 },
  };
  const SHAPE = ["w", "h", "gap", "y", "slant", "bend", "top", "bot", "lean", "glow", "cut", "brow"];
  // Smallest visible change for each spring; below it the spring is at rest.
  const EPS = { w: .1, h: .1, gap: .1, y: .1, gx: .1, gy: .1, ex: .1, ey: .1, x: .1, slant: .004, bend: .01, top: .01, bot: .01, lean: .1, cut: .004, brow: .004, puff: .001, glow: .01,
    open: .005, peek: .005, squash: .001, tilt: .05, tint: .004, lung: .04 };
  const GRAVITY = 12; // tiles per second squared: a hop of a fifth of a tile takes about a third of a second
  const COLORS = [{ name: "Blue", value: "#4DA3FF" }, { name: "Lime", value: "#C6FF3D" }, { name: "Purple", value: "#B18CFF" },
    { name: "Pink", value: "#FF7AB8" }, { name: "Orange", value: "#FF9F45" }, { name: "White", value: "#FFFFFF" }];
  const DEFAULT_COLOR = COLORS[0].value;
  const ANGER = [255, 88, 84], ANGER_GLOW = [229, 32, 42]; // grumpy is red whatever the accent is
  let calm = null; // reduced motion query, made on the first mount: a service worker has no matchMedia
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // Everything comes from one colour, except anger. Too dark for the tile: mixed with white until it reads (about 5 to 1).
  function parse(hex) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) hex = DEFAULT_COLOR;
    let c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const lum = (v) => v.reduce((sum, n, i) => sum + [.2126, .7152, .0722][i] * (n / 255) ** 2.2, 0);
    while (lum(c) < .3) c = c.map((n) => n + (255 - n) * .06);
    return c;
  }
  const rgb = (c, a = 1) => `rgba(${c.map(Math.round).join()},${a})`;
  const dim = (c, n) => c.map((v) => v * n);
  // The same hue at full strength, for the light around the eyes and the rim: pale blue eyes, deep blue glow.
  function deep(c) {
    const hi = Math.max(...c), lo = Math.min(...c);
    const cut = lo * Math.min(1, (hi - lo) / hi * 1.5);
    return c.map((v) => (v - cut) * hi / (hi - cut) * .93);
  }
  const GLOW = [[0, .62], [.45, .26], [.75, .07], [1, 0]];
  const rimOf = (S, dpr) => Math.max(1, Math.round(S * .016 * dpr)) / dpr;

  // Eye size and place on whole device pixels, so a resting eye has hard edges at any size. u: pixels per design unit.
  function fit(m, S, dpr, extra = 0) {
    const u = S / 256;
    const px = (v) => Math.ceil(v * u * dpr - .5) / dpr / u; // a tie goes up: eyes sit high rather than low
    const w = px(m.w), h = Math.max(px(m.h + extra), (S < 24 ? 1.5 : 2) / u / dpr);
    return { w, h, gap: px(128 + m.gap - w / 2) - 128 + w / 2, y: px(128 + m.y - h / 2) - 128 + h / 2 };
  }

  // One loop for every face on the page. It stops when nothing moves.
  const all = new Set();
  const moving = new Set();
  let raf = 0;
  let last = 0;
  function frame(now) {
    const dt = clamp((now - last) / 1000, 0, .05); // a long gap (busy page, sleeping laptop) is one short step, not an explosion
    last = now;
    for (const f of moving) if (!f.step(dt)) moving.delete(f);
    raf = moving.size ? requestAnimationFrame(frame) : 0;
  }
  function wake(f) {
    moving.add(f);
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); }
  }
  function refresh() {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; moving.clear(); }
    for (const f of all) f.refresh();
  }
  let io = null;
  function join(f) {
    if (!all.size) {
      calm = matchMedia("(prefers-reduced-motion: reduce)");
      io = new IntersectionObserver((es) => { for (const e of es) for (const f of all) if (f.el === e.target) f.seen(e.isIntersecting); });
      document.addEventListener("visibilitychange", refresh);
      calm.addEventListener("change", refresh);
    }
    all.add(f);
    io.observe(f.el);
  }
  function leave(f) {
    all.delete(f);
    moving.delete(f);
    if (!moving.size) { cancelAnimationFrame(raf); raf = 0; }
    io?.unobserve(f.el);
    if (all.size || !io) return;
    io.disconnect();
    io = null;
    document.removeEventListener("visibilitychange", refresh);
    calm.removeEventListener("change", refresh);
  }

  // One eye as a closed outline: a box with a slanted lid and round corners, then curled around a circle when it bends.
  function eye(cx, cy, w, h, inner, slant, bend, top, bot, lean = 0, cut = 0, brow = 0) {
    const a = w / 2;
    const b = h / 2;
    const drop = Math.min(Math.abs(slant) * w, h * .7);
    const low = slant > 0 ? -inner : inner; // which side of the lid comes down: -1 left, 1 right
    const tl = -b + (low < 0 ? drop : 0);
    const tr = -b + (low > 0 ? drop : 0);
    const rt = Math.min(a, b) * clamp(top, 0, 1);
    const rb = Math.min(a, b) * clamp(bot, 0, 1);
    const c = [[-a, tl, Math.min(rt, (b - tl) / 2)], [a, tr, Math.min(rt, (b - tr) / 2)], [a, b, Math.min(rb, (b - tr) / 2)], [-a, b, Math.min(rb, (b - tl) / 2)]];
    const spine = Math.max(0, a - b); // half the middle line; it curls, the round ends stay round. An open eye has none, so it cannot curl.
    const curl = spine < .01 || Math.abs(bend) < .01 ? 0 : clamp(bend / w, -1.4 / h, 1.4 / h);
    const sag = curl ? (1 - Math.cos(curl * spine)) / curl / 2 : 0;
    const tip = inner * lean * Math.PI / 180, cos = Math.cos(tip), sin = Math.sin(tip);
    let d = "";
    const put = (x, y) => {
      if (cut > .001) { // a heavy straight lid over the round eye; the soft maximum leaves no points where they meet
        const over = y - (-b + h * cut + inner * brow * x);
        y += (Math.sqrt(over * over + (h * cut * .8) ** 2) - over) / 2;
      }
      if (curl) {
        const on = clamp(x, -spine, spine), t = on * curl, past = x - on;
        x = Math.sin(t) / curl + past * Math.cos(t) - y * Math.sin(t);
        y = (1 - Math.cos(t)) / curl + past * Math.sin(t) + y * Math.cos(t) - sag;
      }
      if (tip) [x, y] = [x * cos - y * sin, x * sin + y * cos];
      d += `${d ? "L" : "M"}${(cx + x).toFixed(2)} ${(cy + y).toFixed(2)}`;
    };
    for (let i = 0; i < 4; i++) {
      const [x, y, r] = c[i];
      const [px, py] = c[(i + 3) % 4];
      const [nx, ny, nr] = c[(i + 1) % 4];
      const lp = Math.hypot(px - x, py - y) || 1;
      const ln = Math.hypot(nx - x, ny - y) || 1;
      const ax = x + (px - x) / lp * r, ay = y + (py - y) / lp * r;
      const bx = x + (nx - x) / ln * r, by = y + (ny - y) / ln * r;
      const K = .448; // 1 - .552, the circle constant
      const n = r < 4 ? 5 : 10; // points per corner, r in pixels
      for (let j = 0; j <= n; j++) {
        const t = j / n, u = 1 - t;
        const p = u * u * u, q = 3 * u * u * t, s = 3 * u * t * t, e = t * t * t;
        put(p * ax + q * (x + (ax - x) * K) + s * (x + (bx - x) * K) + e * bx, p * ay + q * (y + (ay - y) * K) + s * (y + (by - y) * K) + e * by);
      }
      if (curl) for (let j = 1; j < 8; j++) { // straight sides need points too, or they stay straight when curled
        const ex = nx + (x - nx) / ln * nr, ey = ny + (y - ny) / ln * nr;
        put(bx + (ex - bx) * j / 8, by + (ey - by) * j / 8);
      }
    }
    return d + "Z";
  }

  function draw(ctx, S, color) {
    const c = parse(color), g = deep(c), u = S / 256, m = MOODS.idle, e = fit(m, S, 1), rim = rimOf(S, 1);
    const down = (from, to) => { const l = ctx.createLinearGradient(0, 0, 0, S); l.addColorStop(0, from); l.addColorStop(1, to); return l; };
    const box = (i, fill) => { ctx.beginPath(); ctx.roundRect(i, i, S - 2 * i, S - 2 * i, S * .265 - i); ctx.fillStyle = fill; ctx.fill(); };
    const light = (x, y, r, stops) => {
      const l = ctx.createRadialGradient(x, y, 0, x, y, r);
      for (const [at, fill] of stops) l.addColorStop(at, fill);
      return l;
    };
    ctx.clearRect(0, 0, S, S);
    box(0, down(rgb(dim(g, .75)), rgb(dim(g, .34))));
    box(rim, down("#212429", "#0a0b0d"));
    box(rim, light(S / 2, 0, S * .75, [[0, "rgba(255,255,255,.09)"], [1, "rgba(255,255,255,0)"]]));
    for (const side of [-1, 1]) {
      const x = (128 + side * e.gap) * u, y = (128 + e.y) * u;
      box(rim, light(x, y, 62 * u, GLOW.map(([at, a]) => [at, rgb(g, a * (S < 48 ? .7 : 1))])));
    }
    ctx.fillStyle = rgb(c);
    for (const side of [-1, 1]) ctx.fill(new Path2D(eye((128 + side * e.gap) * u, (128 + e.y) * u, e.w * u, e.h * u, -side, 0, 0, 1, 1)));
  }

  function mount(container, { size = 28, color } = {}) {
    const add = (tag, css, parent) => {
      const n = tag === "svg" || tag === "path" ? document.createElementNS("http://www.w3.org/2000/svg", tag) : document.createElement(tag);
      n.style.cssText = tag === "path" ? css : `all:initial;${css}`; // "all" would also reset the path's d
      parent.appendChild(n);
      return n;
    };
    const FILL = "position:absolute;left:0;top:0;width:100%;height:100%;";
    const el = add("div", "display:block;position:relative;pointer-events:none", container);
    el.setAttribute("aria-hidden", "true");
    const shade = add("div", "position:absolute;left:-8%;bottom:-13%;width:116%;height:28%;background:radial-gradient(closest-side,rgba(0,0,0,.5),rgba(0,0,0,.16) 60%,transparent)", el); // stays on the ground in a hop
    const tile = add("div", `${FILL}box-sizing:border-box;transform-origin:50% 100%`, el);
    const glows = [0, 1].map(() => add("div", "position:absolute;left:0;top:0", tile));
    const svg = add("svg", "position:absolute;display:block;overflow:visible", tile);
    const eyes = add("path", "stroke:none;opacity:1;transform:none;transition:none", svg);

    let accent = parse(color), from = accent, ink = accent, want = accent; // colour: where a change started, now, where it goes
    let heatFrom = 0, heat = 0; // how red the tile is
    let S = size, u = S / 256, dpr = 1; // u: pixels per design unit
    let name = "idle", pose = MOODS.idle;
    let gone = false, shown = true, moodAt = 0, blinkAt = 0, hopAt = -1e9, calmFor = 0;
    let gaze = [0, 0], glance = [0, 0], breath = 0, squint = 0, crouch = 0;
    let box = null, boxAt = 0;
    let jump = 0, jumpV = 0, air = false; // height above the ground in tiles
    const timers = new Set();
    const s = {};
    for (const n in EPS) s[n] = { x: 0, v: 0, t: 0, k: 300, c: 24 };
    s.open.x = s.open.t = 1;

    const go = (n, t, k, z) => { const p = s[n]; p.t = t; if (k) { p.k = k; p.c = 2 * z * Math.sqrt(k); } };
    const later = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };
    const live = () => !gone && shown && !document.hidden && !calm.matches;
    const px = (v) => Math.round(v * u * dpr) / dpr / u;

    // Point every spring at the current pose.
    function aim() {
      dpr = devicePixelRatio || 1;
      const m = pose;
      for (const n of SHAPE) go(n, m[n] || 0, m.k, m.z);
      const e = fit(m, S, dpr, -squint * 14);
      for (const n in e) s[n].t = e[n];
      s.glow.t = m.glow;
      go("gx", px(gaze[0] * m.gaze + glance[0]), 260, .78);
      go("gy", px(gaze[1] * m.gaze + glance[1]), 260, .78);
      go("squash", -crouch, 420, .4);
      go("lung", breath, name === "sleepy" ? 7 : 120, 1);
      if (live()) wake(self); else settle();
    }

    function settle() {
      for (const n in s) { s[n].x = s[n].t; s[n].v = 0; }
      jump = jumpV = 0;
      air = false;
      moving.delete(self);
      render();
    }

    function step(dt) {
      const n = Math.max(1, Math.ceil(dt / .004));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        if (air) {
          jumpV -= GRAVITY * h;
          jump += jumpV * h;
          if (jump <= 0) { // landing: the fall becomes squash, and what is left bounces
            const hit = -jumpV;
            jump = 0;
            s.squash.v -= hit * 2.3;
            s.ey.v += hit * 150;
            jumpV = hit > .9 ? hit * .3 : 0;
            air = jumpV > 0;
          }
        }
        for (const key in s) {
          const p = s[key];
          if (p.x === p.t && !p.v && !air) continue;
          const to = key === "squash" && air ? Math.min(.14, Math.abs(jumpV) * .065) : p.t;
          p.v += (p.k * (to - p.x) - p.c * p.v) * h;
          p.x += p.v * h;
        }
      }
      let busy = air;
      for (const key in s) {
        const p = s[key];
        if (Math.abs(p.x - p.t) > EPS[key] || Math.abs(p.v) > EPS[key] * 12) busy = true;
        else if (!air) { p.x = p.t; p.v = 0; }
      }
      render();
      return busy;
    }

    function paint() {
      const p = clamp(s.tint.x, 0, 1);
      ink = from.map((v, i) => v + (want[i] - v) * p);
      heat = heatFrom + ((want === ANGER ? 1 : 0) - heatFrom) * p;
      const g = deep(ink).map((v, i) => v + (ANGER_GLOW[i] - v) * heat);
      const warm = (cool, hot) => rgb(cool.map((v, i) => v + (hot[i] - v) * heat));
      eyes.style.fill = rgb(ink);
      for (const n of glows) n.style.background = `radial-gradient(closest-side,${GLOW.map(([at, a]) => `${rgb(g, a)} ${at * 100}%`).join()})`;
      tile.style.background = "radial-gradient(75% 75% at 50% 0,rgba(255,255,255,.09),transparent) padding-box,"
        + `linear-gradient(${warm([33, 36, 41], [46, 29, 33])},${warm([10, 11, 13], [19, 9, 11])}) padding-box,linear-gradient(${rgb(dim(g, .75))},${rgb(dim(g, .34))}) border-box`;
    }

    function render() {
      if (s.tint.x !== s.tint.t || ink !== want) { paint(); if (s.tint.x === s.tint.t) ink = want; }
      const shut = clamp(1 - s.open.x, -.3, 1);
      const thin = 11;
      const big = S >= 64;
      let d = "";
      for (const side of [-1, 1]) {
        const peek = side < 0 ? clamp(s.peek.x, -.1, 1.2) : 0;
        const full = s.h.x + s.lung.x * 5 + peek * 40;
        const h = Math.max(full + (Math.min(thin, full) - full) * shut, 1 / u / dpr);
        const turn = big ? 1 + side * s.gx.x * .004 : 1; // the eye on the far side of a turned head looks narrower
        const w = Math.max((s.w.x + (38 - s.w.x) * peek * .6) * turn * (1 + shut * .14), 4);
        const x = 128 + side * s.gap.x + s.gx.x + s.ex.x;
        const y = 128 + s.y.x + s.gy.x + s.ey.x + shut * full * .1 - peek * 8;
        d += eye(x * u, y * u, w * u, h * u, -side, s.slant.x * (1 - shut), s.bend.x * (1 - peek), s.top.x, s.bot.x, s.lean.x * (1 - shut),
          s.cut.x * (1 - shut), s.brow.x * (1 - shut));
        const g = glows[side < 0 ? 0 : 1].style;
        g.transform = `translate(${(x * u - S / 2).toFixed(2)}px,${(y * u - S / 2).toFixed(2)}px) scale(${((w + 70) / 256).toFixed(3)},${((h + 70) / 256).toFixed(3)})`;
        g.opacity = clamp(s.glow.x * (1 + s.lung.x * .5) * (1 - shut * .4) * (S < 48 ? .7 : 1), 0, 1).toFixed(3);
      }
      eyes.setAttribute("d", d);
      const q = clamp(s.squash.x + s.lung.x * .03, -.35, .35);
      const puff = s.puff.x;
      const still = !q && !puff && !jump && !s.x.x && !s.tilt.x;
      tile.style.transform = still ? "" :
        `translate(${(s.x.x * u).toFixed(2)}px,${(-jump * S).toFixed(2)}px) rotate(${s.tilt.x.toFixed(2)}deg) scale(${(1 - q * .75 + puff).toFixed(4)},${(1 + q + puff).toFixed(4)})`;
      shade.style.transform = still ? "" : `translate(${(s.x.x * u).toFixed(2)}px,0) scale(${(1 - q * .75 + puff - jump * .5).toFixed(4)},1)`;
      shade.style.opacity = still ? "" : clamp(1 - jump * 2.2, .2, 1).toFixed(3);
    }

    function retint() {
      const to = name === "grumpy" ? ANGER : accent;
      if (to.join() === want.join()) return;
      from = ink.slice();
      heatFrom = heat;
      want = to;
      ink = from.slice(); // not `want` yet: paint until it arrives
      go("tint", 1, to === ANGER ? 110 : 60, 1); // heat rises in about 400 ms
      s.tint.x = s.tint.v = 0;
    }

    // ---- acting ----
    function blink(twice) {
      blinkAt = performance.now();
      go("open", 0, 3000, 1);
      wake(self);
      later(85, () => {
        go("open", 1, 620, .8);
        wake(self);
        if (twice) later(150, () => blink(false));
      });
    }
    function hop(power) {
      if (air) return;
      crouch = .15 * power;
      go("squash", -crouch, 520, .85);
      go("ey", 7 * power, 420, .8);
      wake(self);
      later(120, () => {
        crouch = 0;
        go("squash", 0, 420, .4);
        go("ey", 0, 300, .45);
        air = true;
        jumpV = 2.2 * Math.sqrt(power);
        s.squash.v += 3 * power;
        s.tilt.v += rand(35, 60) * power * (Math.random() < .5 ? -1 : 1);
        wake(self);
      });
    }
    function flinch(power) {
      s.squash.v -= 2.6 * power;
      s.x.v += 420 * power * (Math.random() < .5 ? -1 : 1);
      s.h.v += 900 * power;
      s.ey.v -= 260 * power;
      wake(self);
    }
    function steam() { // one huff: puff up while the heat rises, let it out, settle
      go("puff", .08, 190, .9);
      wake(self);
      later(260, () => { go("puff", 0, 320, .42); s.ey.v += 60; wake(self); });
    }
    function huff(power) { // a short, cross shake of the head
      s.tilt.v += 170 * power * (Math.random() < .5 ? -1 : 1);
      s.squash.v -= 1.6 * power;
      s.ey.v += 160 * power;
      wake(self);
    }

    // What the face does when nothing happens. Always timers, so the page is at rest in between.
    function life() {
      if (!live()) return;
      if (name === "sleepy") return later(breath ? 2100 : 2900, () => { breath = breath ? 0 : 1; aim(); life(); });
      if (name === "thinking") return scan(0);
      if (name === "happy") return;
      const slow = 1 + Math.min(calmFor++, 12) / 12; // calmer the longer nothing changes
      later(rand(1800, 5200) * slow, () => {
        const r = Math.random();
        if (r < .62) blink(r < .12);
        else if (name === "grumpy") { squint = 1; aim(); later(900, () => { squint = 0; aim(); }); }
        else {
          const far = name === "worried" ? 14 : 9;
          glance = [rand(-far, far) + Math.sign(Math.random() - .5) * 5, rand(-4, 4)];
          aim();
          later(rand(500, 1100), () => { glance = [0, 0]; aim(); });
        }
        life();
      });
    }
    // Reading: short jumps along a line, a quick sweep back, then the next line.
    function scan(i) {
      const at = i % 5;
      glance = [[-17, -8, 1, 9, 17][at], (Math.floor(i / 5) % 2) * 9 - 3];
      aim();
      go("gx", s.gx.t, at ? 420 : 200, .85);
      if (i && !at && i % 15 === 0) blink(false);
      later(at === 4 ? 340 : rand(170, 260), () => scan(i + 1));
    }
    function stop() {
      for (const id of timers) clearTimeout(id);
      timers.clear();
      glance = [0, 0];
      breath = squint = crouch = 0;
      go("open", 1, 620, .8);
      go("peek", 0, 260, .8);
      go("puff", 0, 320, .42);
      go("ey", 0, 300, .45);
    }
    function enter() {
      if (name === "happy") {
        const now = performance.now();
        hop(now - hopAt > 15000 ? 1 : .4); // the hop is a treat: small when it comes often
        hopAt = now;
      } else if (name === "worried") flinch(1);
      else if (name === "grumpy") steam();
    }

    const self = {
      el, step,
      seen(on) {
        if (on === shown) return;
        shown = on;
        self.refresh();
        if (on && live() && performance.now() - moodAt < 500) enter(); // the mood arrived together with the face
      },
      refresh() { stop(); if (!live()) gaze = [0, 0]; aim(); if (!live()) settle(); life(); },
    };

    function resize(to) {
      S = to;
      u = S / 256;
      box = null;
      el.style.width = el.style.height = `${S}px`;
      const rim = rimOf(S, devicePixelRatio || 1);
      tile.style.border = `${rim}px solid transparent`;
      tile.style.borderRadius = `${S * .265}px`;
      tile.style.boxShadow = `0 ${S * .015}px ${S * .05}px rgba(0,0,0,.3)`;
      svg.style.left = svg.style.top = `${-rim}px`;
      svg.style.width = svg.style.height = `${S}px`;
      for (const g of glows) { g.style.width = g.style.height = `${S}px`; g.style.margin = `${-rim}px`; }
      svg.setAttribute("viewBox", `0 0 ${S} ${S}`);
      aim();
      for (const n in s) { s[n].x = s[n].t; s[n].v = 0; }
      render();
    }

    for (const [n, k, z] of [["x", 1500, .16], ["tilt", 260, .3], ["ex", 300, .5], ["ey", 300, .45], ["peek", 260, .8]]) go(n, 0, k, z);
    go("tint", 0, 60, 1);
    paint();
    join(self);
    resize(size);
    life();

    return {
      el,
      mood(to) {
        if (gone || to === name || !MOODS[to]) return;
        name = to;
        pose = MOODS[to];
        moodAt = performance.now();
        calmFor = 0;
        stop();
        retint();
        aim();
        if (live()) enter();
        life();
      },
      look(x, y) {
        if (!live()) return;
        const now = performance.now();
        if (!box || now - boxAt > 250) { box = el.getBoundingClientRect(); boxAt = now; }
        const dx = x - box.left - S / 2, dy = y - box.top - S / 2;
        const far = Math.hypot(dx, dy);
        const pull = 1 / (far + S * 1.5);
        const to = [dx * pull * 30, dy * pull * 20];
        const leap = Math.hypot(to[0] - gaze[0], to[1] - gaze[1]);
        if (leap < 1) return;
        gaze = to;
        if (!pose.gaze) return;
        const t = [s.gx.t, s.gy.t];
        aim();
        if (leap > 18 && name === "idle" && now - blinkAt > 2500) blink(false); // eyes blink on a big jump
        if (t[0] !== s.gx.t) s.tilt.v += clamp((s.gx.t - t[0]) * .9, -14, 14); // the head follows a little
      },
      poke() {
        if (!live()) return;
        if (name === "happy") return hop(.5);
        if (name === "worried") return flinch(.7);
        if (name === "grumpy") return huff(.9);
        s.squash.v -= 2.4;
        if (name === "sleepy") { // one eye opens to check on you
          go("peek", 1, 300, .6);
          later(950, () => { go("peek", 0, 90, 1); wake(self); });
          wake(self);
        } else { s.ey.v -= 120; blink(true); }
      },
      resize,
      setColor(hex) {
        accent = parse(hex);
        retint(); // while grumpy it stays red; the new accent shows when the mood changes
        if (live()) wake(self); else settle();
      },
      destroy() { gone = true; stop(); leave(self); el.remove(); },
    };
  }
  return { mount, draw, COLORS, DEFAULT_COLOR };
})();
