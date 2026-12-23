// The LazyType face: a pure black tile (OLED pixels off) with two glowing eyes. The eye shape shows the mood, springs move everything.
// LazyFace.mount(container, { size, color }) -> { el, mood(name), look(clientX, clientY), poke(), rage(level), resize(px), setColor(hex), destroy() }
// rage(0 to 5) overrides the mood until rage(0). rage(0, "happy"): he was calmed: that mood at once, nothing red on the way. Level 5 ends with him out of view and a bubbling "lazyface-launch" event on el.
// LazyFace.draw(ctx, size, color) paints the resting face on a canvas. LazyFace.drawPose(ctx, x, y, size, { color, mood, tilt, squash })
// paints any mood centred on x, y (tilt in degrees, squash < 0 flat, > 0 tall). Both also work in a service worker.
// Styles are set through the CSSOM only, so strict page CSP and page CSS cannot touch it. No ids, no innerHTML.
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
  // The faces of rage, by level; "clenched" is what the last two squeeze into.
  const RAGE = {
    surprised: { w: 54, h: 92, gap: 48, y: -10, slant: 0, bend: 0, top: 1, bot: 1, lean: 0,  glow: 1.2, k: 700, z: .42, gaze: .5 },
    annoyed:   { w: 56, h: 66, gap: 45, y: 4,   slant: 0, bend: 0, top: 1, bot: 1, lean: 0,  cut: .4, brow: .1, glow: .8, k: 160, z: .9, gaze: .6 },
    fuming:    { ...MOODS.grumpy, glow: 1 },
    furious:   { w: 66, h: 88, gap: 45, y: 6,   slant: 0, bend: 0, top: 1, bot: 1, lean: 0,  cut: .15, brow: .42, glow: 1.2, k: 600, z: .5, gaze: .3 },
    meltdown:  { w: 72, h: 98, gap: 47, y: 2,   slant: 0, bend: 0, top: 1, bot: 1, lean: 0,  cut: .1, brow: .3, glow: 1.4, k: 600, z: .45, gaze: 0 },
    clenched:  { w: 66, h: 21, gap: 43, y: 8,   slant: 0, bend: 0, top: 1, bot: 1, lean: 24, glow: 1.3, k: 700, z: .55, gaze: 0 },
  };
  const LEVELS = ["", "surprised", "annoyed", "fuming", "furious", "meltdown"];
  const POSES = { ...MOODS, ...RAGE };
  const SHAPE = ["w", "h", "gap", "y", "slant", "bend", "top", "bot", "lean", "glow", "cut", "brow"];
  // Smallest visible change for each spring; below it the spring is at rest.
  const EPS = { w: .1, h: .1, gap: .1, y: .1, gx: .1, gy: .1, ex: .1, ey: .1, x: .1, slant: .004, bend: .01, top: .01, bot: .01, lean: .1, cut: .004, brow: .004, puff: .001, glow: .01,
    open: .005, peek: .005, squash: .001, tilt: .05, tint: .004, lung: .04, twitch: .01, shake: .01 };
  const GRAVITY = 12; // tiles per second squared: a hop of a fifth of a tile takes about a third of a second
  const COLORS = [{ name: "Blue", value: "#4DA3FF" }, { name: "Lime", value: "#C6FF3D" }, { name: "Purple", value: "#B18CFF" },
    { name: "Pink", value: "#FF7AB8" }, { name: "Orange", value: "#FF9F45" }, { name: "White", value: "#FFFFFF" }];
  const DEFAULT_COLOR = COLORS[0].value;
  const ANGER = [255, 88, 84], ANGER_GLOW = [229, 32, 42]; // grumpy is red whatever the accent is
  const FURY = [255, 56, 48], EMBER = [255, 159, 64]; // rage from level 4, and the orange he cools through
  const PUFF = .7; // seconds that a puff of steam lives
  let vivid = null; // whether the screen shows Display P3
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
  // wide: the same numbers in Display P3, which is more vivid on screens that can show it.
  const rgb = (c, a = 1, wide = false) => wide ? `color(display-p3 ${c.map((v) => (v / 255).toFixed(4)).join(" ")} / ${a})` : `rgba(${c.map(Math.round).join()},${a})`;
  const dim = (c, n) => c.map((v) => v * n);
  // The same hue at full strength, for the light around the eyes and the rim: pale blue eyes, deep blue glow.
  function deep(c) {
    const hi = Math.max(...c), lo = Math.min(...c);
    const cut = lo * Math.min(1, (hi - lo) / hi * 1.5);
    return c.map((v) => (v - cut) * hi / (hi - cut) * .93);
  }
  // All colours of a face. heat: 0 calm, 1 angry, 2 furious. The eyes are the only light; the rim catches it.
  function skin(c, heat, wide) {
    const g = deep(c).map((v, i) => v + (ANGER_GLOW[i] - v) * Math.min(1, heat));
    return { eye: rgb(c, 1, wide), glow: rgb(g, 1, wide),
      rim: [rgb(g.map((v, i) => v + (c[i] - v) * .45), 1, wide), rgb(dim(g, .62), 1, wide), rgb(dim(g, .26), 1, wide)] };
  }
  const HALO = 3.4; // blur of the light around an eye, in design units: tight, so the black between the eyes stays black
  const lit = (S, dpr) => S * dpr >= 40; // below that a halo is one grey pixel around the eye, and only costs sharpness
  const line = (S, dpr, part) => Math.max(1, Math.round(S * part * dpr)) / dpr;
  const rimOf = (S, dpr) => line(S, dpr, .0085);

  // The tile's outline: straight sides that grow into superellipse corners, so the curvature has no step. Inset by i, parallel.
  const CORNER = (() => { // one unit corner, from (1, 0) on one side to (0, 1) on the next: points and headings
    const n = 3.33, out = [];
    for (let j = 0; j <= 8; j++) {
      const a = Math.PI / 2 * j / 8, sx = Math.sin(a) ** (2 / n), cx = Math.cos(a) ** (2 / n);
      out.push([1 - sx, 1 - cx, Math.atan2(sx ** (n - 1), -(cx ** (n - 1)))]);
    }
    return out;
  })();
  function squircle(S, i) {
    const n = S - 2 * i, k = S * .42 - i * 1.56;
    const turn = [(x, y) => [x, y], (x, y) => [y, n - x], (x, y) => [n - x, n - y], (x, y) => [n - y, x]]; // corners, against the clock
    let d = "";
    for (const t of turn) {
      const p = (x, y) => t(x * k, y * k).map((v) => (v + i).toFixed(3)).join(" ");
      CORNER.forEach(([x, y, h], j) => {
        if (!j) { d += (d ? "L" : "M") + p(x, y); return; }
        const [x0, y0, h0] = CORNER[j - 1];
        const g = Math.hypot(x - x0, y - y0) / 3 / Math.cos((h - h0) / 4) ** 2;
        d += `C${p(x0 + g * Math.cos(h0), y0 + g * Math.sin(h0))} ${p(x - g * Math.cos(h), y - g * Math.sin(h))} ${p(x, y)}`;
      });
    }
    return d + "Z";
  }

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
  let beat = 1 / 60; // the screen's own frame time, learned while running: the first frame has nothing to measure from
  function frame(now) {
    const dt = last ? clamp((now - last) / 1000, 0, .05) : beat; // a long gap (busy page, sleeping laptop) is one short step, not an explosion
    if (last && dt > .003 && dt < .03) beat = dt;
    last = now;
    for (const f of moving) if (!f.step(dt)) moving.delete(f);
    raf = moving.size ? requestAnimationFrame(frame) : 0;
  }
  function wake(f) {
    moving.add(f);
    if (!raf) { last = 0; raf = requestAnimationFrame(frame); }
  }
  function refresh() {
    if (document.hidden) { cancelAnimationFrame(raf); raf = 0; moving.clear(); }
    for (const f of all) f.refresh();
  }
  let io = null;
  function join(f) {
    if (!all.size) {
      vivid = matchMedia("(color-gamut: p3)");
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
    const arc = bend * clamp(spine / a / .55, 0, 1); // eases in as the eye flattens: a tight curl on a short middle is a dent
    const curl = spine < .01 || Math.abs(arc) < .01 ? 0 : clamp(arc / w, -1.4 / h, 1.4 / h);
    const sag = curl ? (1 - Math.cos(curl * spine)) / curl / 2 : 0;
    const tip = inner * lean * Math.PI / 180, cos = Math.cos(tip), sin = Math.sin(tip);
    const lid = brow * clamp(cut / .1, 0, 1); // a lid that is not down has no slope either
    const soft = h * cut * .8;
    const dp = h > 20 ? 3 : 2;
    // Carries a point and its direction (dx, dy) through lid, curl and lean, so the cubics below fit the true curve.
    const bent = (x, y, dx, dy, side) => {
      if (cut > 0) { // a heavy straight lid over the round eye; the soft maximum leaves no points where they meet
        const over = y - (-b + h * cut + inner * lid * x), slope = dy - inner * lid * dx;
        const far = Math.hypot(over, soft) || 1;
        y += (far - over) / 2;
        dy += (over / far - 1) * slope / 2;
      }
      if (curl) {
        const on = clamp(x, -spine, spine), t = on * curl, past = x - on, cs = Math.cos(t), sn = Math.sin(t);
        const mid = side && Math.abs(x) < spine + 1e-6, dt = mid ? dx * curl : 0, go = mid ? 0 : dx;
        const ox = Math.sin(t) / curl + past * cs - y * sn, oy = (1 - cs) / curl + past * sn + y * cs - sag;
        [dx, dy] = [cs * dt / curl + go * cs - past * sn * dt - dy * sn - y * cs * dt, sn * dt / curl + go * sn + past * cs * dt + dy * cs - y * sn * dt];
        x = ox;
        y = oy;
      }
      return tip ? [cx + x * cos - y * sin, cy + x * sin + y * cos, dx * cos - dy * sin, dx * sin + dy * cos] : [cx + x, cy + y, dx, dy];
    };
    let d = "";
    // n cubics along at(t) = [x, y, dx, dy], t from 0 to 1. Always the same number of them, so a morph never switches construction.
    const trace = (n, side, at) => {
      let p = bent(...at(0), side);
      if (!d) d = `M${p[0].toFixed(dp)} ${p[1].toFixed(dp)}`;
      for (let j = 1; j <= n; j++) {
        const q = bent(...at(j / n), side), k = 1 / (3 * n);
        d += `C${(p[0] + p[2] * k).toFixed(dp)} ${(p[1] + p[3] * k).toFixed(dp)} ${(q[0] - q[2] * k).toFixed(dp)} ${(q[1] - q[3] * k).toFixed(dp)} ${q[0].toFixed(dp)} ${q[1].toFixed(dp)}`;
        p = q;
      }
    };
    for (let i = 0; i < 4; i++) {
      const [x, y, r] = c[i];
      const [px, py] = c[(i + 3) % 4];
      const [nx, ny, nr] = c[(i + 1) % 4];
      const lp = Math.hypot(px - x, py - y) || 1;
      const ln = Math.hypot(nx - x, ny - y) || 1;
      const ax = (px - x) / lp * r, ay = (py - y) / lp * r;
      const bx = (nx - x) / ln * r, by = (ny - y) / ln * r;
      const K = .44772; // 1 - .55228, the circle constant
      trace(3, false, (t) => {
        const v = 1 - t, p = v * v * v + 3 * v * v * t * K, q = 3 * v * t * t * K + t * t * t;
        const dp = -3 * v * v + 3 * K * (v * v - 2 * v * t), dq = 3 * t * t + 3 * K * (2 * v * t - t * t);
        return [x + ax * p + bx * q, y + ay * p + by * q, ax * dp + bx * dq, ay * dp + by * dq];
      });
      const sx = x + bx, sy = y + by, ex = nx + (x - nx) / ln * nr - sx, ey = ny + (y - ny) / ln * nr - sy;
      trace(i % 2 ? 2 : 3, true, (t) => [sx + ex * t, sy + ey * t, ex, ey]);
    }
    return d + "Z";
  }

  function drawPose(ctx, x, y, S, { color, mood = "idle", tilt = 0, squash = 0 } = {}) {
    const m = POSES[mood] || MOODS.idle;
    const heat = m === MOODS.grumpy || m === RAGE.fuming ? 1 : m === RAGE.furious || m === RAGE.meltdown || m === RAGE.clenched ? 2 : 0;
    const wide = ctx.getContextAttributes?.().colorSpace === "display-p3";
    const k = skin(heat > 1 ? FURY : heat ? ANGER : parse(color), heat, wide);
    ctx.save();
    const t = ctx.getTransform();
    const dpr = Math.hypot(t.a, t.b) || 1; // a scaled canvas has finer pixels to sit on
    const u = S / 256, e = fit(m, S, dpr), rim = rimOf(S, dpr);
    ctx.translate(x, y);
    ctx.rotate(tilt * Math.PI / 180);
    ctx.scale(1 - squash * .75, 1 + squash);
    ctx.translate(-S / 2, -S / 2);
    const plate = (inset, fill) => { ctx.fillStyle = fill; ctx.fill(new Path2D(squircle(S, inset))); };
    const down = ctx.createLinearGradient(0, 0, 0, S);
    [0, .5, 1].forEach((at, i) => down.addColorStop(at, k.rim[i]));
    plate(0, down);
    plate(rim, "#000");
    const d = [-1, 1].map((side) => eye((128 + side * e.gap) * u, (128 + e.y) * u, e.w * u, e.h * u, -side, m.slant, m.bend, m.top, m.bot, m.lean, m.cut, m.brow)).join("");
    const eyes = new Path2D(d);
    if (lit(S, dpr)) {
      ctx.save(); // the halo is the shadow of eyes drawn far outside the canvas
      const away = ctx.getTransform();
      away.e -= 1e4;
      ctx.setTransform(away);
      ctx.shadowOffsetX = 1e4;
      ctx.shadowBlur = 2 * HALO * u * dpr;
      ctx.shadowColor = k.glow;
      ctx.globalAlpha = Math.min(1, m.glow) * (S < 48 ? .6 : 1);
      ctx.lineWidth = 4 * u;
      ctx.fill(eyes);
      ctx.stroke(eyes);
      ctx.restore();
    }
    ctx.fillStyle = k.eye;
    ctx.fill(eyes);
    ctx.restore();
  }
  function draw(ctx, S, color) {
    ctx.clearRect(0, 0, S, S);
    drawPose(ctx, S / 2, S / 2, S, { color });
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
    const shade = add("div", "position:absolute;left:-3%;bottom:-11%;width:106%;height:24%;background:radial-gradient(closest-side,rgba(0,0,0,.55),rgba(0,0,0,.3) 35%,rgba(0,0,0,.1) 65%,rgba(0,0,0,.02) 88%,transparent)", el); // stays on the ground in a hop
    const tile = add("div", `${FILL}box-sizing:border-box;transform-origin:50% 100%`, el);
    const cast = add("div", "position:absolute;left:4%;top:4%;width:92%;height:92%", tile); // only carries the soft edge shadow
    const plate = add("div", FILL, tile); // the rim; the black body on top leaves one thin line of it
    const core = add("div", `${FILL}background:#000`, tile);
    const layer = `${FILL}display:block;overflow:visible`;
    const haloBox = add("svg", layer, tile);
    const svg = add("svg", layer, tile);
    const PATH = "opacity:1;transform:none;transition:none;";
    const halo = add("path", `${PATH}stroke-linejoin:round`, haloBox);
    const eyes = add("path", `${PATH}stroke:none`, svg);

    let accent = parse(color), from = accent, ink = accent, want = accent; // colour: where a change started, now, where it goes
    let heatFrom = 0, heat = 0, heatTo = 0, via = null; // how red the tile is; via: a colour to pass on the way
    let S = size, u = S / 256, dpr = 1; // u: pixels per design unit
    let name = "idle", pose = MOODS.idle; // the face he wears now
    let base = "idle", level = 0; // the mood to return to, and the rage over it
    let away = false, back = false, loose = false, restAt = 0; // launched out of view; dropped in again but still cross
    let gone = false, shown = true, moodAt = 0, blinkAt = 0, hopAt = -1e9, calmFor = 0;
    let gaze = [0, 0], glance = [0, 0], breath = 0, squint = 0, crouch = 0;
    let box = null, boxAt = 0;
    let jump = 0, jumpV = 0, air = false, pull = -GRAVITY, roof = 0; // height above the ground in tiles; roof: where a launch leaves the screen
    let clock = 0; // drives the tremble
    const mist = [];
    const timers = new Set();
    const s = {};
    for (const n in EPS) s[n] = { x: 0, v: 0, t: 0, k: 300, c: 24 };
    s.open.x = s.open.t = 1;

    const go = (n, t, k, z) => { const p = s[n]; p.t = t; if (k) { p.k = k; p.c = 2 * z * Math.sqrt(k); } };
    // The gaze aims at a point that glides, so a host that calls look() a few times a second still gets a smooth eye.
    const head = (n, t, k, z) => { const old = s[n].t; go(n, t, k, z); s[n].goal = t; if (live()) s[n].t = old; };
    const later = (ms, fn) => { const id = setTimeout(() => { timers.delete(id); fn(); }, ms); timers.add(id); };
    const live = () => !gone && shown && !document.hidden && !calm.matches;
    const px = (v) => Math.round(v * u * dpr) / dpr / u;
    s.gx.goal = s.gy.goal = 0;

    // Point every spring at the current pose.
    function aim() {
      dpr = devicePixelRatio || 1;
      const m = pose;
      for (const n of SHAPE) go(n, m[n] || 0, m.k, m.z);
      const e = fit(m, S, dpr, -squint * 14);
      for (const n in e) s[n].t = e[n];
      s.glow.t = m.glow;
      const at = loose ? (v) => v : px; // follow freely, land on a whole pixel
      head("gx", at(gaze[0] * m.gaze + glance[0]), name === "annoyed" ? 28 : 260, name === "annoyed" ? 1 : .78);
      head("gy", at(gaze[1] * m.gaze + glance[1]), 260, .78);
      go("squash", -crouch, 420, .4);
      go("lung", breath, name === "sleepy" ? 7 : 120, 1);
      if (live()) wake(self); else settle();
    }

    function settle() {
      for (const n in s) { s[n].x = s[n].t = s[n].goal ?? s[n].t; s[n].v = 0; }
      jump = jumpV = 0;
      air = false;
      pull = -GRAVITY;
      for (const m of mist) m.age = PUFF;
      moving.delete(self);
      render();
    }

    function step(dt) {
      const n = Math.max(1, Math.ceil(dt / .004));
      const h = dt / n;
      let out = false;
      clock += dt;
      for (let i = 0; i < n; i++) {
        if (air) {
          jumpV += pull * h;
          jump += jumpV * h;
          if (pull > 0 && jump > roof) { out = true; break; }
          if (jump <= 0) { // landing: the fall becomes squash, and what is left bounces
            const hit = Math.min(-jumpV, 3.4);
            jump = 0;
            pull = -GRAVITY;
            s.squash.v -= hit * 2.3;
            s.ey.v += hit * 150;
            jumpV = hit > .9 ? hit * (back ? .45 : .3) : 0;
            air = jumpV > 0;
          }
        }
        for (const key in s) {
          const p = s[key];
          if (p.goal !== undefined && p.t !== p.goal) {
            p.t += (p.goal - p.t) * (1 - Math.exp(-h / .03));
            if (Math.abs(p.goal - p.t) < .02) p.t = p.goal;
          }
          if (p.x === p.t && !p.v && !air) continue;
          const to = key === "squash" && air ? Math.min(pull > 0 ? .3 : .14, Math.abs(jumpV) * .065) : p.t;
          p.v += (p.k * (to - p.x) - p.c * p.v) * h;
          p.x += p.v * h;
        }
      }
      const fine = Math.min(1, 40 / S); // big faces settle more exactly, or the last step shows
      let busy = air || s.shake.x > .01;
      for (const key in s) {
        const p = s[key];
        const eps = EPS[key] * fine;
        if (Math.abs(p.x - p.t) > eps || Math.abs(p.v) > eps * 12 || p.goal !== undefined && p.goal !== p.t) busy = true;
        else if (!air) { p.x = p.t; p.v = 0; }
      }
      for (const m of mist) if (m.age < PUFF) {
        busy = true;
        m.age += dt;
        const drag = Math.exp(-3 * dt);
        m.vx *= drag;
        m.vy = m.vy * drag - .5 * dt;
        if (m.age > 0) { m.x += m.vx * dt; m.y += m.vy * dt; }
      }
      render();
      if (out) { vanish(); return true; } // a listener may have called anything: let the next frame decide
      return busy;
    }

    function paint() {
      const p = clamp(s.tint.x, 0, 1);
      ink = from.map((v, i) => v + (want[i] - v) * p);
      heat = heatFrom + (heatTo - heatFrom) * p;
      if (via) { // two legs: to the ember, then home
        const [a, b, q] = p < .5 ? [from, via, p * 2] : [via, want, p * 2 - 1];
        ink = a.map((v, i) => v + (b[i] - v) * q);
      }
      const k = skin(ink, heat, vivid.matches);
      eyes.style.fill = k.eye;
      halo.style.fill = halo.style.stroke = k.glow;
      plate.style.background = `linear-gradient(${k.rim})`;
    }

    function render() {
      if (s.tint.x !== s.tint.t || ink !== want) { paint(); if (s.tint.x === s.tint.t) ink = want; }
      const shut = clamp(1 - s.open.x, -.3, 1);
      const thin = 11;
      const big = S >= 64;
      let d = "", dark = 1;
      for (const side of [-1, 1]) {
        const peek = side < 0 ? clamp(s.peek.x, -.1, 1.2) : 0;
        const full = s.h.x + s.lung.x * 5 + peek * 40;
        const tic = side > 0 ? clamp(s.twitch.x, 0, 1) * full * .65 : 0; // only one eye twitches
        const h = Math.max(full + (Math.min(thin, full) - full) * shut - tic, 1 / u / dpr);
        const turn = big ? 1 + side * s.gx.x * .004 : 1; // the eye on the far side of a turned head looks narrower
        const w = Math.max((s.w.x + (38 - s.w.x) * peek * .6) * turn * (1 + shut * .14), 4);
        const x = 128 + side * s.gap.x + s.gx.x + s.ex.x;
        const y = 128 + s.y.x + s.gy.x + s.ey.x + shut * full * .1 - peek * 8 + tic * .3;
        d += eye(x * u, y * u, w * u, h * u, -side, s.slant.x * (1 - shut), s.bend.x * (1 - peek), s.top.x, s.bot.x, s.lean.x * (1 - shut),
          s.cut.x * (1 - shut), s.brow.x * (1 - shut));
        dark = Math.min(dark, 1 - shut * .4);
      }
      eyes.setAttribute("d", d);
      halo.setAttribute("d", d);
      haloBox.style.opacity = clamp(s.glow.x * (1 + s.lung.x * .5) * dark * (S < 48 ? .6 : 1), 0, 1).toFixed(3);
      const q = clamp(s.squash.x + s.lung.x * .03, -.35, .35);
      const puff = s.puff.x;
      const shake = Math.max(0, s.shake.x);
      const x = s.x.x + shake * 6 * Math.sin(clock * 73), tilt = s.tilt.x + shake * 2.4 * Math.sin(clock * 57 + 1);
      const still = !q && !puff && !jump && !x && !tilt;
      tile.style.transform = still ? "" :
        `translate(${(x * u).toFixed(2)}px,${(-jump * S).toFixed(2)}px) rotate(${tilt.toFixed(2)}deg) scale(${(1 - q * .75 + puff).toFixed(4)},${(1 + q + puff).toFixed(4)})`;
      shade.style.transform = still ? "" : `translate(${(x * u).toFixed(2)}px,0) scale(${Math.max(0, 1 - q * .75 + puff - jump * .5).toFixed(4)},1)`;
      shade.style.opacity = still ? "" : clamp(1 - jump * 2.2, jump > 1 ? 0 : .2, 1).toFixed(3);
      tile.style.opacity = away ? "0" : "1";
      if (away) shade.style.opacity = "0";
      for (const m of mist) {
        const p = m.age / PUFF;
        m.el.style.opacity = p > 0 && p < 1 ? ((1 - p) * Math.min(1, p * 8)).toFixed(3) : "0";
        if (p > 0) m.el.style.transform = `translate(${(m.x * S).toFixed(2)}px,${(m.y * S).toFixed(2)}px) scale(${((.09 + .2 * Math.sqrt(p)) * S / 20).toFixed(3)})`;
      }
    }

    function retint(cool) {
      const hot = back || level > 3 ? 2 : level === 3 || name === "grumpy" ? 1 : 0;
      const to = [accent, ANGER, FURY][hot];
      if (to.join() === want.join() && hot === heatTo) return;
      from = ink.slice();
      heatFrom = heat;
      heatTo = hot;
      want = to;
      via = cool && !hot && heat > .5 ? EMBER : null;
      ink = from.slice(); // not `want` yet: paint until it arrives
      go("tint", 1, hot ? 110 : via ? 12 : 60, 1); // heat rises in about 400 ms, rage takes its time to cool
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

    // ---- rage ----
    function vent() { // steam from both top corners
      for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
        let m = mist.find((p) => p.age >= PUFF);
        if (!m) {
          if (mist.length >= 18) return;
          m = { el: add("div", "position:absolute;left:50%;top:0;width:20px;height:20px;margin:-10px;opacity:0;"
            + "background:radial-gradient(closest-side,rgba(226,229,235,.95),rgba(196,200,209,.7) 45%,rgba(186,190,200,.25) 75%,transparent)", el) };
          mist.push(m);
        }
        Object.assign(m, { age: -i * .07, x: side * .4 * (1 + s.puff.x), y: .05 - s.puff.x - jump, vx: side * rand(.7, 1.3), vy: -rand(.7, 1.4) });
      }
      wake(self);
    }
    const wear = (face) => { pose = RAGE[face]; aim(); };
    const push = (n, t, k, z) => { go(n, t, k, z); wake(self); };
    // What each level does. Timers again; stop() ends any of it.
    function act() {
      if (!shown || document.hidden || away) return; // refresh() starts it again
      if (calm.matches) { if (level === 5) later(600, vanish); return; }
      const side = gaze[0] < 0 ? -1 : 1;
      if (level === 1) { // a double take: glances off, snaps back, jumps
        glance = [side * -20, 3];
        aim();
        later(190, () => {
          glance = [0, 0];
          aim();
          s.h.v += 1300;
          s.squash.v += 3;
          if (!air) { air = true; jumpV = 1.35; }
          later(430, () => blink(true));
        });
      } else if (level === 2) { // the slow look sideways, and the twitch
        glance = [side * 24, 3];
        aim();
        const tic = () => {
          for (let i = 0; i < 3; i++) later(i * 95, () => { s.twitch.v += 34; wake(self); });
          later(rand(1000, 1900), tic);
        };
        later(650, tic);
      } else if (level === 3) fume(0);
      else if (level === 4) tremble(0);
      else melt();
    }
    function fume(i) { // each huff leaves him a little bigger
      const size = .022 * Math.min(i + 1, 5);
      push("puff", size + .07, 190, .9);
      later(260, () => { s.ey.v += 70; s.squash.v -= .9; push("puff", size, 320, .42); });
      later(i < 5 ? 900 : 2600, () => fume(i + 1));
    }
    function tremble(i) {
      if (i > 12) return push("shake", 0, 20, 1); // nobody answers: he runs out of steam, and the loop can stop
      const hard = Math.min(.45 + i * .22, 1.2);
      go("puff", .1, 120, .5);
      push("shake", hard * .6, 30, 1);
      wear("furious");
      later(520, () => { push("shake", hard, 60, 1); wear("clenched"); vent(); });
      later(1150, () => tremble(i + 1));
    }
    function melt() { // swell, squeeze, squash, gone: about a second
      push("shake", 1.7, 45, 1);
      push("puff", .26, 45, .8);
      later(180, vent);
      later(420, () => { wear("clenched"); vent(); });
      later(640, () => {
        crouch = .34;
        push("shake", .4, 200, 1);
        push("puff", 0, 300, .8);
        push("squash", -crouch, 380, .8);
      });
      later(830, () => {
        crouch = 0;
        wear("meltdown");
        vent();
        roof = ceiling();
        air = true;
        jumpV = roof / .5; // out of sight in a quarter of a second, however far that is
        pull = 2 * (roof - jumpV * .25) / .0625;
        wake(self);
      });
    }
    const ceiling = () => clamp((el.getBoundingClientRect().bottom + S * .5) / S, 1.7, 80); // in tiles, read once per launch
    function vanish() {
      stop();
      away = true;
      air = false;
      jump = jumpV = 0;
      pull = -GRAVITY;
      render();
      el.dispatchEvent(new CustomEvent("lazyface-launch", { bubbles: true }));
    }
    function home() { // calm again: the mood that was recorded meanwhile
      back = false;
      name = base;
      pose = MOODS[base];
      calmFor = 0;
      retint(true);
      aim();
      life();
    }
    function rage(to, then) {
      to = clamp(Math.round(to) || 0, 0, 5);
      if (then && !to && !gone) {
        stop();
        level = squint = crouch = 0;
        away = back = false;
        pull = -GRAVITY;
        name = base = MOODS[then] ? then : "idle";
        pose = MOODS[base];
        retint();
        ink = want.slice(); heat = heatTo; via = null;
        aim();
        settle();
        return life();
      }
      if (gone || to === level || level === 5 && to) return; // a meltdown only ends with rage(0)
      const flew = away || pull > 0;
      stop();
      level = to;
      back = false;
      if (to) {
        name = LEVELS[to];
        pose = RAGE[name];
        retint(true);
        aim();
        return act();
      }
      if (!flew || !live()) { away = false; pull = -GRAVITY; return home(); }
      if (away) jump = ceiling();
      away = false;
      back = air = true; // falls in, bounces, glares, then cools
      jumpV = 0;
      pull = -2 * jump / .16;
      name = "fuming";
      pose = RAGE.fuming;
      retint();
      aim();
      later(900, () => huff(.8));
      later(1500, home);
    }

    // What the face does when nothing happens. Always timers, so the page is at rest in between.
    function life() {
      if (level) return act();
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
      head("gx", s.gx.goal, at ? 420 : 200, .85);
      if (i && !at && i % 15 === 0) blink(false);
      later(at === 4 ? 340 : rand(170, 260), () => scan(i + 1));
    }
    function stop() {
      for (const id of timers) clearTimeout(id);
      timers.clear();
      glance = [0, 0];
      breath = squint = crouch = 0;
      loose = false;
      go("open", 1, 620, .8);
      go("peek", 0, 260, .8);
      go("puff", 0, 320, .42);
      go("ey", 0, 300, .45);
      go("shake", 0, 90, 1);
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
        if (on && !level && live() && performance.now() - moodAt < 500) enter(); // the mood arrived together with the face
      },
      refresh() { stop(); if (back) { back = false; name = base; pose = MOODS[base]; retint(); } if (!live()) gaze = [0, 0]; aim(); if (!live()) settle(); life(); },
    };

    function resize(to) {
      S = to;
      u = S / 256;
      box = null;
      el.style.width = el.style.height = `${S}px`;
      const dots = devicePixelRatio || 1, rim = rimOf(S, dots);
      plate.style.clipPath = `path("${squircle(S, 0)}")`;
      core.style.clipPath = `path("${squircle(S, rim)}")`;
      cast.style.borderRadius = `${S * .25}px`;
      cast.style.boxShadow = `0 ${S * .02}px ${S * .07}px ${S * .02}px rgba(0,0,0,.34)`;
      haloBox.style.display = lit(S, dots) ? "block" : "none";
      haloBox.style.filter = `blur(${(HALO * u).toFixed(2)}px)`;
      halo.style.strokeWidth = `${4 * u}px`;
      for (const n of [svg, haloBox]) n.setAttribute("viewBox", `0 0 ${S} ${S}`);
      aim();
      for (const n in s) { s[n].x = s[n].t = s[n].goal ?? s[n].t; s[n].v = 0; }
      render();
    }

    for (const [n, k, z] of [["x", 1500, .16], ["tilt", 260, .3], ["ex", 300, .5], ["ey", 300, .45], ["peek", 260, .8], ["twitch", 1900, .3], ["shake", 90, 1]]) go(n, 0, k, z);
    go("tint", 0, 60, 1);
    join(self);
    paint();
    resize(size);
    life();

    return {
      el,
      mood(to) {
        if (gone || to === base || !MOODS[to]) return;
        base = to;
        if (level || back) return; // shown when the rage is over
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
        if (!live() || away) return;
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
        const was = s.gx.goal;
        loose = true;
        clearTimeout(restAt);
        timers.delete(restAt);
        restAt = setTimeout(() => { timers.delete(restAt); loose = false; aim(); }, 220);
        timers.add(restAt);
        aim();
        if (leap > 18 && name === "idle" && now - blinkAt > 2500) blink(false); // eyes blink on a big jump
        s.tilt.v += clamp((s.gx.goal - was) * .9, -14, 14); // the head follows a little
      },
      poke() {
        if (!live() || away) return;
        if (level || back) return huff(.5);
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
      rage,
      resize,
      setColor(hex) {
        accent = parse(hex);
        retint(); // while grumpy it stays red; the new accent shows when the mood changes
        if (live()) wake(self); else settle();
      },
      destroy() { gone = true; stop(); leave(self); el.remove(); },
    };
  }
  return { mount, draw, drawPose, COLORS, DEFAULT_COLOR };
})();
