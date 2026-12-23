// Poke the face often enough and he has had it. One self-contained file, no network, works under an extension page's CSP.
// LazyGame.attach(face, { color, button }) wires clicks and Enter on a LazyFace: he gets angrier, says so, cools down, then takes off.
//   color: () => "#rrggbb", his colour now. button: what to click, else the nearest button or the face's parent. Returns { hit() }.
// LazyGame.open({ color, from, done }) starts the game straight away. from: the element he left. LazyGame.now: the running game.
var LazyGame = (() => {
  const FONT = '-apple-system, "Segoe UI Variable Display", Inter, system-ui, "Segoe UI", Roboto, sans-serif';
  const BEST = "lazytype-game-best";
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const make = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });

  let styled = false;
  function style() {
    if (styled) return;
    styled = true;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      .lg-say { position: fixed; z-index: 2147483000; left: 0; top: 0; padding: 9px 14px; border-radius: 12px; background: #f5f5f7; color: #000; font: 600 15px/1.3 ${FONT};
        box-shadow: 0 6px 24px #0006; pointer-events: none; opacity: 0; transition: opacity .15s; white-space: nowrap; }
      .lg-say.on { opacity: 1; }
      .lg { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; overflow: hidden; background: none; color: var(--ink);
        font: 500 17px/1.45 ${FONT}; letter-spacing: normal; text-align: center; -webkit-user-select: none; user-select: none; touch-action: none; overscroll-behavior: contain; -webkit-tap-highlight-color: transparent; }
      .lg::backdrop { background: none; }
      .lg canvas { position: absolute; inset: 0; width: 100%; height: 100%; outline: none; }
      .lg-ui { position: absolute; inset: 0; opacity: 0; transition: opacity .25s; pointer-events: none; }
      .lg.on .lg-ui { opacity: 1; }
      .lg-score { position: absolute; left: 0; right: 0; top: max(18px, env(safe-area-inset-top)); font-size: clamp(44px, 11vmin, 88px); font-weight: 600; line-height: 1.1; letter-spacing: -.045em; text-shadow: 0 0 10px var(--bg), 0 0 3px var(--bg); font-variant-numeric: tabular-nums; }
      .lg-bar { position: absolute; top: max(16px, env(safe-area-inset-top)); left: max(16px, env(safe-area-inset-left)); right: max(16px, env(safe-area-inset-right)); display: flex; justify-content: space-between; }
      .lg button { all: unset; box-sizing: border-box; pointer-events: auto; cursor: pointer; min-height: 44px; padding: 0 16px; border-radius: 12px; font-size: 15px; font-weight: 600; background: var(--soft); color: var(--ink); display: inline-flex; align-items: center; }
      .lg button:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
      .lg button.go { background: var(--fill); color: var(--on); min-height: 52px; padding: 0 26px; font-size: 17px; }
      .lg-mid { position: absolute; left: 24px; right: 24px; top: 50%; transform: translateY(-50%); display: grid; justify-items: center; gap: 6px; }
      .lg-mid.panel { left: 50%; right: auto; width: max-content; max-width: calc(100% - 32px); box-sizing: border-box; transform: translate(-50%, -50%); padding: 30px 36px; border-radius: 22px; background: var(--bg); box-shadow: 0 0 0 1px var(--soft), 0 20px 60px #0006; }
      .lg-mid.low { top: auto; bottom: 12%; transform: none; }
      .lg-mid b { font-size: clamp(26px, 7vmin, 44px); font-weight: 600; letter-spacing: -.035em; line-height: 1.15; }
      .lg-mid p { margin: 0; color: var(--dim); }
      .lg-mid div { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 18px; }
      .lg-mid div:empty { display: none; }
      .lg [hidden] { display: none; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (c) => c.reduce((s, v, i) => { v /= 255; return s + [.2126, .7152, .0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); }, 0);
  const contrast = (a, b) => (Math.max(lum(a), lum(b)) + .05) / (Math.min(lum(a), lum(b)) + .05);

  // The page decides the theme: whatever it is painted on.
  function palette(color) {
    const seen = [document.body, document.documentElement].map((el) => getComputedStyle(el).backgroundColor.match(/[\d.]+/g)?.map(Number)).find((c) => c && c[3] !== 0) ?? [255, 255, 255];
    const dark = lum(seen) < .4;
    const p = dark ? { bg: "#000000", text: "#151518", ink: "#f5f5f7", dim: "#a1a1a8", soft: "#232327", cap: "#2b2b30", side: "#141417", edge: "#47474e", wrong: "#ff453a" }
      : { bg: "#f7f7f8", text: "#e6e6ea", ink: "#11181c", dim: "#5b5b63", soft: "#e4e4e8", cap: "#ffffff", side: "#c4c4cc", edge: "#d5d5dc", wrong: "#d70015" };
    p.fill = /^#4da3ff$/i.test(color) ? "#006fee" : color;
    if (contrast(rgb(p.fill), rgb(p.bg)) < 2.2) p.fill = p.ink;
    p.on = contrast(rgb(p.fill), [255, 255, 255]) >= 4.5 ? "#ffffff" : "#000000";
    return p;
  }

  const PAGE = ["Thank you for the notes on the second draft. I have read them twice and I agree with most of them,",
    "although I still think the opening should stay short. Nobody reads a long opening. They look at the first",
    "line, decide what kind of day it will be, and then skip to the part with the numbers. So let us give them",
    "the numbers early, in plain words, and keep the rest for people who like to read. There are more of them",
    "than you would expect. My sister, for example, reads the back of every box in the kitchen, and she has",
    "opinions about commas. If you have time on Thursday, bring the printed copy and a pencil, not a pen.",
    "Pens make people brave. We can sit by the window and take out one word from each line until it starts",
    "to sound like somebody talking. That is usually when it is finished, or at least when it is time for lunch."];
  const TYPOS = [["teh", "the"], ["thier", "their"], ["wich", "which"], ["freind", "friend"], ["recieve", "receive"], ["alot", "a lot"], ["becuase", "because"], ["wierd", "weird"],
    ["adress", "address"], ["untill", "until"], ["tommorow", "tomorrow"], ["definately", "definitely"], ["seperate", "separate"], ["dont", "don't"], ["realy", "really"], ["beleive", "believe"]];
  const STACKS = ["SORRY", "LATER", "MAYBE", "TYPING", "DRAFT", "REPLY", "OOPS", "QWERTY", "PLEASE", "SHIFT", "ESCAPE", "COMMA"];
  const FELL = ["Fell off the page.", "That was the bottom margin.", "Off the end of the document."];
  const HIT = [(k) => `Hit the ${k} key.`, (k) => `${k}. With his face.`, (k) => `The ${k} key was there the whole time.`];

  // World units: he is 54 across. Everything is tuned in these and scaled to the screen.
  const COL = 66, KEY = 54, SIZE = 54, HITBOX = 17, STEP = 1 / 120, GRAVITY = 1480, FLAP = -430, FALL = 620;
  const gapAt = (n) => Math.max(170, 228 - n * 1.6);
  const speedAt = (n) => Math.min(265, 186 + n * 2.3);
  const pitchAt = (n) => 285 + Math.min(n, 30) * 1.6;

  function open({ color, from, done } = {}) {
    if (api.now) return api.now;
    style();
    const hex = color?.() ?? LazyFace.DEFAULT_COLOR, C = palette(hex), calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const back = document.activeElement;
    const dlg = make("dialog", "lg"), canvas = make("canvas"), ctx = canvas.getContext("2d", { alpha: true });
    const ui = make("div", "lg-ui"), scoreEl = make("div", "lg-score"), bar = make("div", "lg-bar"), mid = make("div", "lg-mid"), title = make("b"), note = make("p"), row = make("div");
    const sound = make("button", "", "Sound off"), shut = make("button", "", "Close"), live = make("p");
    dlg.setAttribute("aria-label", "A small flying game");
    canvas.tabIndex = -1;
    canvas.setAttribute("aria-label", "Press Space, Up, click or tap to fly. Escape closes.");
    canvas.setAttribute("role", "img");
    sound.setAttribute("aria-pressed", "false");
    live.setAttribute("role", "status");
    live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
    for (const [k, v] of Object.entries({ bg: C.bg, ink: C.ink, dim: C.dim, soft: C.soft, fill: C.fill, on: C.on })) dlg.style.setProperty("--" + k, v);
    for (const b of [sound, shut]) b.type = "button";
    bar.append(sound, shut);
    mid.append(title, note, row);
    ui.append(scoreEl, mid, bar);
    dlg.append(canvas, ui, live);
    document.body.append(dlg);

    let k = 1, W = 0, H = 0, dpr = 1, page, sprites = new Map(), poses = new Map();
    let mode = "launch", t = 0, last = 0, acc = 0, frame = 0, clock = 0, veil = 0, paused = false;
    let score, best = 0, passed, cols, words, bits, run, shield, safe, flash = 0, shake = 0, stop = 0, told = 0, scroll = 0, plan;
    const him = { x: 0, y: 0, v: 0, a: 0, sq: 0, sv: 0, s: 1, mood: "grumpy", px: 0, py: 0 };
    try { best = +localStorage.getItem(BEST) || 0; } catch { /* storage can be blocked; the best score then lasts for this visit */ }

    // sound: off until asked for
    let audio = null;
    const beep = (f, to, len, type = "triangle", vol = .12) => {
      if (!audio) return;
      const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime;
      o.type = type;
      o.frequency.setValueAtTime(f, at);
      o.frequency.exponentialRampToValueAtTime(to, at + len);
      g.gain.setValueAtTime(vol, at);
      g.gain.exponentialRampToValueAtTime(.001, at + len);
      o.connect(g).connect(audio.destination);
      o.start(at);
      o.stop(at + len);
    };

    // Drawn once at screen size, then only copied.
    function bitmap(w, h, paint) {
      const c = document.createElement("canvas");
      c.width = Math.ceil(w * k * dpr); c.height = Math.ceil(h * k * dpr);
      const g = c.getContext("2d");
      g.scale(k * dpr, k * dpr);
      paint(g);
      return Object.assign(c, { w: c.width / k / dpr, h: c.height / k / dpr });
    }
    const keycap = (label, lit) => {
      const id = label + lit;
      if (!sprites.has(id)) sprites.set(id, bitmap(COL, KEY, (g) => {
        const box = (x, y, w, h, r, fill) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill(); };
        box(1, 2, COL - 2, KEY - 3, 11, C.side);
        const dy = lit ? 4 : 1;
        box(1, dy, COL - 2, KEY - 9, 11, lit ? C.fill : C.edge);
        box(2.2, dy + 1.2, COL - 4.4, KEY - 11.4, 10, lit ? C.fill : C.cap);
        g.fillStyle = lit ? C.on : C.ink;
        g.font = `600 19px ${FONT}`;
        g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(label, COL / 2, dy + (KEY - 9) / 2 + 1);
      }));
      return sprites.get(id);
    };
    function pose(mood) {
      if (!poses.has(mood)) poses.set(mood, bitmap(SIZE, SIZE, (g) => {
        LazyFace.drawPose(g, SIZE / 2, SIZE / 2, SIZE, { color: hex, mood });
      }));
      return poses.get(mood);
    }

    function resize() {
      const w = innerWidth, h = innerHeight, was = H, wide = W;
      dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      k = Math.min(h / 600, w / 340);
      W = w / k; H = h / k;
      sprites = new Map(); poses = new Map();
      page = bitmap(1180, H, (g) => {
        g.fillStyle = C.bg; g.fillRect(0, 0, 1181, H + 1);
        g.fillStyle = C.text; g.font = `500 25px ${FONT}`; g.textBaseline = "middle";
        for (let y = 34, i = 0; y < H + 20; y += 50, i++) {
          const line = PAGE[i % PAGE.length] + " ", w = g.measureText(line).width;
          g.save(); g.scale(1180 / w, 1); g.fillText(line, 0, y); g.restore(); // one line is exactly one tile, so it repeats without a seam
        }
      });
      if (was && was !== H) {
        const f = H / was;
        him.y *= f; him.py = him.y;
        for (const c of cols ?? []) c.y = clamp(c.y * f, c.gap / 2 + 40, H - c.gap / 2 - 40);
        for (const o of words ?? []) o.y *= f;
      }
      const x = Math.min(W * .3, 280), dx = x - him.x; // everything keeps its distance to him
      for (const o of [...cols ?? [], ...words ?? []]) o.x += dx;
      if (plan) plan.x += dx;
      him.x = him.px = x;
      if (Math.abs(W - wide) + Math.abs(H - was) > 30) pause(true);
    }

    function clear() {
      score = passed = run = shield = safe = flash = shake = stop = 0;
      cols = []; words = []; bits = [];
      plan = { x: Math.min(W * .3, 280) + 460, y: H / 2, n: 0 };
      Object.assign(him, { x: Math.min(W * .3, 280), y: H * .45, v: 0, a: 0, mood: "idle" });
      him.px = him.x; him.py = him.y;
      scoreEl.textContent = "0";
    }

    // Columns are planned one at a time. The next gap is never further up or down than he can travel in the time between them.
    function extend() {
      while (plan.x < W + 80) {
        const n = plan.n++, gap = gapAt(n), pitch = pitchAt(n), speed = speedAt(n);
        const reach = Math.min(110 + n * 5, (pitch - COL - 40) / speed * 270);
        const lo = gap / 2 + 46, hi = H - gap / 2 - 46;
        const y = clamp(plan.y + rand(-reach, reach), lo, hi);
        cols.push({ x: plan.x, y, gap, name: pick(STACKS), lit: 0, in: plan.x < W && !calm ? 0 : 1 });
        if (n > 0 && Math.random() < .72) { // a typo between two columns, near the line he would fly anyway
          const [bad, good] = pick(TYPOS);
          words.push({ x: plan.x - pitch / 2 + COL / 2, y: clamp((plan.y + y) / 2 + rand(-46, 46), 50, H - 50), bad, good, t: rand(0, 6), w: 0, fixed: 0 });
        }
        plan.y = y;
        plan.x += pitch;
      }
    }
    // The keys of one column, from the gap outwards. label follows the word down the stack.
    function* keysOf(c) {
      const top = c.y - c.gap / 2, bottom = c.y + c.gap / 2;
      for (let y = top - KEY, i = 40 * c.name.length - 1; y > -KEY; y -= KEY, i--) yield { y, label: c.name[i % c.name.length], edge: y === top - KEY };
      for (let y = bottom, i = 0; y < H; y += KEY, i++) yield { y, label: c.name[i % c.name.length], edge: y === bottom };
    }

    const say = (a, b, buttons = [], place = "panel") => {
      title.textContent = a; note.textContent = b; note.hidden = !b;
      mid.className = "lg-mid " + place;
      mid.hidden = !a;
      row.replaceChildren(...buttons.map(([text, fn, cls]) => { const x = make("button", cls, text); x.type = "button"; x.onclick = fn; return x; }));
      (row.firstChild ?? canvas).focus({ preventScroll: true });
    };

    function ready() {
      clear();
      mode = "ready"; t = 0;
      scoreEl.hidden = true;
      if (calm) say("He would like some air.", "Space, click or tap to fly. Fix the typos, miss the keys.", [["Play", start, "go"]], "low");
      else say("Space, click or tap to fly", "Fix the typos. Miss the keys.", [], "low");
    }
    function start() {
      if (mode === "over") clear();
      mode = "play"; t = 0;
      scoreEl.hidden = false;
      say("");
      flap();
      wake();
    }
    function flap() {
      him.v = FLAP;
      him.sv += calm ? 0 : 5;
      if (!calm) for (let i = 0; i < 3; i++) bits.push({ x: him.x - 12, y: him.y + 18, vx: rand(-90, -20), vy: rand(60, 170), r: rand(1.5, 3), t: 0, life: .4 });
      beep(260, 420, .09);
    }
    function press() {
      if (paused) return pause(false);
      if (mode === "ready") start();
      else if (mode === "play") flap();
      else if (mode === "over") start();
    }
    function pause(on) {
      if (on && mode !== "play" || on === paused) return;
      paused = on;
      if (on) say("Paused", "Space, click or tap to go on."); else { say(""); him.v = Math.min(him.v, FLAP * .8); }
      wake();
    }

    const award = (n) => {
      score += n;
      scoreEl.textContent = score;
    };
    function fix(o) {
      o.fixed = 1e-6;
      run++;
      award(2);
      beep(520, 880, .14, "sine");
      him.mood = run > 1 || shield ? "happy" : "idle";
      if (run >= 3 && !shield) { run = 0; shield = 5; him.mood = "happy"; beep(440, 1320, .35, "sine"); }
      else if (shield) run = 0;
    }
    function smash(c) {
      for (const key of keysOf(c)) if (Math.abs(key.y + KEY / 2 - him.y) < 210)
        bits.push({ key: key.label, x: c.x + COL / 2, y: key.y + KEY / 2, vx: rand(60, 420), vy: rand(-420, 80), a: 0, va: rand(-7, 7), t: 0, life: 1 });
      c.gone = true;
      shield = 0; safe = .7;
      jolt(5);
      beep(180, 60, .22, "square", .08);
    }
    const jolt = (n) => { if (!calm) { shake = n; stop = .05; } };
    function crash(why) {
      mode = "fall"; t = 0;
      him.mood = "grumpy";
      him.v = -300;
      him.sv -= calm ? 0 : 9;
      jolt(9);
      beep(220, 55, .4, "sawtooth", .08);
      told = why;
    }
    function over() {
      mode = "over";
      const top = score > best;
      if (top) { best = score; try { localStorage.setItem(BEST, best); } catch { /* see above */ } }
      say(told, top ? `${score}. A new best.` : best ? `${score}. Best so far: ${best}.` : "No points. It happens.", [["Again", start, "go"], ["Back to work", close]]);
      live.textContent = `${told} Score ${score}. Best ${best}.`;
    }

    function step(h) {
      clock += h;
      him.px = him.x; him.py = him.y;
      him.sv += (-260 * him.sq - 17 * him.sv) * h;
      him.sq += him.sv * h;
      for (const b of bits) { b.t += h; b.vy += (b.key ? 1500 : 300) * h; b.x += b.vx * h; b.y += b.vy * h; if (b.key) b.a += b.va * h; }
      if (mode === "ready") { him.y = H * .45 + (calm ? 0 : Math.sin(clock * 3) * 7); if (!calm) scroll += 60 * h; return; }
      if (mode === "fall") {
        him.v += GRAVITY * h;
        him.y += him.v * h;
        if (!calm) him.a += 4 * h;
        if ((t += h) > .6) over();
        return;
      }
      if (mode !== "play") return;
      extend();
      const speed = speedAt(passed) * (shield ? 1.22 : 1);
      if (!calm) scroll += speed * h;
      him.v = Math.min(FALL, him.v + GRAVITY * h);
      him.y += him.v * h;
      him.a += (clamp(him.v / 1100, -.32, .5) - him.a) * Math.min(1, 12 * h);
      if (him.y < SIZE / 2) { him.y = SIZE / 2; him.v = Math.max(0, him.v); }
      if (shield) { shield = Math.max(0, shield - h); if (!shield) { safe = .5; him.mood = "idle"; } }
      safe = Math.max(0, safe - h);
      plan.x -= speed * h;
      for (const c of cols) {
        c.x -= speed * h;
        c.lit = Math.max(0, c.lit - h);
        c.in = Math.min(1, c.in + h * 2.2);
        if (!c.done && c.x + COL < him.x - HITBOX) { c.done = true; c.lit = .35; passed++; award(1); beep(700, 760, .05, "sine", .07); }
        if (c.gone || safe) continue;
        const dx = Math.max(c.x + 3 - him.x, 0, him.x - c.x - COL + 3);
        const dy = Math.max(0, Math.min(him.y - (c.y - c.gap / 2 - 3), c.y + c.gap / 2 + 3 - him.y));
        if (Math.hypot(dx, dy) < HITBOX) { // a circle well inside his outline, against keys a little smaller than drawn
          if (shield) smash(c);
          else {
            const near = [...keysOf(c)].filter((q) => q.edge).sort((a, b) => Math.abs(a.y + KEY / 2 - him.y) - Math.abs(b.y + KEY / 2 - him.y))[0];
            c.lit = .6;
            return crash(pick(HIT)(near?.label ?? c.name[0]));
          }
        }
      }
      for (const o of words) {
        o.x -= speed * h;
        o.t += h;
        if (o.fixed) o.fixed += h;
        else if (Math.abs(o.x - him.x) < o.w / 2 + 20 && Math.abs(o.y - him.y) < 36) fix(o);
        else if (!o.missed && o.x + o.w / 2 < him.x - 24) { o.missed = true; if (!shield) { run = 0; him.mood = "idle"; } }
      }
      if (him.y > H + 6) {
        if (shield || safe) { him.y = H; him.v = -600; shield = 0; safe = .6; } else crash(pick(FELL));
      }
      cols = cols.filter((c) => c.x > -COL - 20);
      words = words.filter((o) => o.x > -140 && o.fixed < 1);
      bits = bits.filter((b) => b.t < b.life);
    }

    const back1 = (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; // overshoots, then settles

    function draw(f) {
      const s = k * dpr, w = canvas.width, h = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (veil < 1) ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = veil;
      const sx = shake ? rand(-shake, shake) * s * .6 : 0, sy = shake ? rand(-shake, shake) * s * .6 : 0;
      const off = Math.round(scroll * .4 * s) % page.width;
      for (let x = -off; x < w; x += page.width) ctx.drawImage(page, x, 0);
      ctx.setTransform(s, 0, 0, s, sx, sy);
      const at = (sp, x, y) => ctx.drawImage(sp, x, y, sp.w, sp.h);
      for (const c of cols) if (!c.gone && c.x < W) {
        const out = (1 - c.in) ** 3 * H * .6; // the first few slide in from the edges
        for (const key of keysOf(c)) at(keycap(key.label, key.edge && c.lit > 0), c.x, key.y + (key.y < c.y ? -out : out));
      }

      ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.font = `600 27px ${FONT}`;
      for (const o of words) {
        o.w ||= ctx.measureText(o.bad).width;
        if (o.x - o.w > W) continue;
        ctx.save();
        ctx.translate(o.x, o.y + (calm ? 0 : Math.sin(o.t * 2.4) * 5));
        if (!o.fixed) {
          ctx.rotate(.13);
          ctx.fillStyle = C.ink;
          ctx.fillText(o.bad, 0, 0);
          ctx.fillStyle = C.wrong;
          for (let x = -o.w / 2 + 2; x < o.w / 2; x += 5.5) { ctx.beginPath(); ctx.arc(x, 19, 1.6, 0, 7); ctx.fill(); }
        } else { // the letters land one after another, then the word leaves
          ctx.globalAlpha = veil * clamp((1 - o.fixed) * 3, 0, 1);
          ctx.fillStyle = C.fill;
          let x = -ctx.measureText(o.good).width / 2;
          [...o.good].forEach((ch, i) => {
            const cw = ctx.measureText(ch).width, p = calm ? 1 : back1(clamp((o.fixed - i * .018) / .26, 0, 1));
            ctx.fillText(ch, x + cw / 2, (1 - p) * (i % 2 ? 26 : -26) - 46 * Math.min(1, o.fixed * 5) - o.fixed * 14);
            x += cw;
          });
        }
        ctx.restore();
      }
      for (const b of bits) {
        ctx.globalAlpha = veil * clamp((b.life - b.t) / b.life * 2, 0, 1);
        if (b.key) { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); at(keycap(b.key, true), -COL / 2, -KEY / 2); ctx.restore(); }
        else { ctx.fillStyle = C.dim; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill(); }
      }

      // three dots fill up towards the shield; while it lasts they are its timer
      if (mode === "play" || mode === "fall") {
        const y = (scoreEl.offsetTop + scoreH) / k + 12;
        ctx.globalAlpha = veil;
        if (shield) { ctx.fillStyle = C.fill; ctx.beginPath(); ctx.roundRect(W / 2 - 26 * shield / 5, y - 3, 52 * shield / 5, 6, 3); ctx.fill(); }
        else for (let i = 0; i < 3; i++) { ctx.fillStyle = i < run ? C.fill : C.soft; ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * 15, y, 4, 0, 7); ctx.fill(); }
      }

      const x = him.px + (him.x - him.px) * f, y = him.py + (him.y - him.py) * f;
      ctx.globalAlpha = safe && !calm && Math.floor(clock * 14) % 2 ? .45 : 1;
      ctx.translate(x, y);
      if (shield) {
        ctx.strokeStyle = C.fill; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect(-SIZE / 2 - 7, -SIZE / 2 - 7, SIZE + 14, SIZE + 14, 19); ctx.stroke();
      }
      ctx.rotate(him.a);
      ctx.scale(him.s * (1 - him.sq * .7), him.s * (1 + him.sq));
      ctx.drawImage(pose(him.mood), -SIZE / 2, -SIZE / 2, SIZE, SIZE);
      ctx.globalAlpha = 1;
    }

    // The face leaves its box through the top of the screen and later falls back in, so here he comes from there and goes back there.
    const home = () => {
      const r = from?.getBoundingClientRect(), size = r?.width ? r.width / k / SIZE : 1;
      return { x: r?.width ? (r.left + r.width / 2) / k : W / 2, y: -SIZE * size, s: size };
    };
    let path = null, scoreH = 80;
    function travel(p) {
      const e = 1 - (1 - p) ** 3, a = path.a, b = path.b;
      him.x = him.px = a.x + (b.x - a.x) * e;
      him.y = him.py = a.y + (b.y - a.y) * e - Math.sin(p * Math.PI) * path.lift;
      him.s = a.s + (b.s - a.s) * e;
      him.a = path.spin * e;
    }

    function loop(now) {
      frame = 0;
      const dt = Math.min((now - last) / 1000, .1);
      last = now;
      if (mode === "launch" || mode === "leave") {
        t += dt;
        const p = clamp(t / (calm ? .01 : mode === "launch" ? .75 : .45), 0, 1);
        veil = mode === "launch" ? clamp(p * 2, 0, 1) : clamp((1 - p) * 2, 0, 1);
        travel(p);
        draw(1);
        if (p === 1) {
          if (mode === "leave") return gone();
          him.s = 1; him.a = 0; veil = 1;
          dlg.classList.add("on");
          ready();
        }
        return wake();
      }
      if (!paused) {
        if (stop > 0) stop -= dt; else acc += dt;
        for (; acc >= STEP; acc -= STEP) step(STEP);
        shake = shake < .3 ? 0 : shake * Math.exp(-9 * dt);
      }
      draw(paused ? 1 : acc / STEP);
      if (!paused && !(mode === "over" && !bits.length) && !(calm && mode === "ready")) wake();
    }
    const wake = () => { if (!frame && !document.hidden) { last = performance.now(); frame = requestAnimationFrame((n) => { last = Math.min(last, n); loop(n); }); } };

    function close() {
      if (mode === "leave") return;
      paused = false;
      const a = { x: him.x, y: Math.min(him.y, H + 40), s: 1 };
      mode = "leave"; t = 0;
      him.mood = "idle";
      cols = []; words = []; bits = []; shield = safe = shake = 0;
      path = { a, b: home(), lift: calm ? 0 : -40, spin: 0 };
      dlg.classList.remove("on");
      wake();
    }
    function gone() {
      cancelAnimationFrame(frame);
      for (const [el, type, fn] of heard) el.removeEventListener(type, fn);
      audio?.close();
      dlg.close();
      dlg.remove();
      root.style.overflow = overflow;
      api.now = null;
      back?.focus?.({ preventScroll: true });
      done?.();
    }

    const root = document.documentElement, overflow = root.style.overflow, heard = [];
    const on = (el, type, fn) => { el.addEventListener(type, fn); heard.push([el, type, fn]); };
    on(dlg, "cancel", (e) => { e.preventDefault(); close(); });
    on(dlg, "keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); return close(); } // a second Escape would close the dialog without the way back
      const flight = e.code === "Space" || e.key === "ArrowUp" || e.key === "Enter";
      if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key) || e.code === "Space" && e.target.tagName !== "BUTTON") e.preventDefault();
      if (!flight || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.tagName === "BUTTON" && e.key !== "ArrowUp") return; // the button does its own thing
      e.preventDefault();
      if (!(calm && mode === "ready")) press();
    });
    on(dlg, "pointerdown", (e) => {
      if (e.target.closest("button") || e.button) return;
      e.preventDefault();
      if (!(calm && mode === "ready")) press();
    });
    on(document, "visibilitychange", () => { if (document.hidden) { pause(true); audio?.suspend(); } else { audio?.resume(); wake(); } });
    on(window, "resize", () => { resize(); scoreH = scoreEl.offsetHeight || scoreH; wake(); });
    shut.onclick = close;
    sound.onclick = () => {
      if (audio) { audio.close(); audio = null; } else { audio = new AudioContext(); beep(520, 780, .12, "sine"); }
      sound.textContent = audio ? "Sound on" : "Sound off";
      sound.setAttribute("aria-pressed", String(!!audio));
      if (mode === "play") canvas.focus({ preventScroll: true });
    };

    dlg.showModal();
    root.style.overflow = "hidden";
    resize();
    clear();
    scoreH = scoreEl.offsetHeight;
    him.mood = "grumpy";
    mid.hidden = scoreEl.hidden = true;
    path = { a: home(), b: { x: him.x, y: him.y, s: 1 }, lift: 0, spin: calm ? 0 : -Math.PI * 2 };
    travel(0);
    canvas.focus({ preventScroll: true });
    wake();
    return api.now = { close, press, get state() { return { mode, paused, score, passed, best, him: { ...him }, cols, words, W, H, shield, run, speed: speedAt(passed), calm }; } };
  }

  // Rage: quick clicks add up, being left alone wears it off.
  const LEVEL = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5];
  const LINES = [, ["Hey.", "Yes?"], ["Stop that.", "That was my eye."], ["I am trying to work here.", "I am counting these."], ["Last one. I mean it."], ["Right. That is it."]];

  function attach(face, { color, button } = {}) {
    style();
    const btn = button ?? face.el.closest("button") ?? face.el.parentElement, tip = make("div", "lg-say");
    if (btn.tagName !== "BUTTON") {
      btn.setAttribute("role", "button");
      btn.tabIndex = 0;
      if (!btn.hasAttribute("aria-label")) btn.setAttribute("aria-label", "LazyType face");
      btn.style.cursor = "pointer";
      btn.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); hit(); } });
    }
    tip.setAttribute("role", "status");
    document.body.append(tip);
    let clicks = 0, level = 0, cool = 0, quiet = 0, busy = false;

    function speak(text) {
      tip.textContent = text;
      const r = btn.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, wide = innerWidth > 640;
      let x = r.left - w - 14, y = r.top + r.height / 2 - h / 2;
      if (!wide || x < 8) { x = r.right + 14; if (!wide || x + w > innerWidth - 8) { x = r.left + r.width / 2 - w / 2; y = r.top - h - 12; } }
      tip.style.transform = `translate(${Math.round(clamp(x, 8, innerWidth - w - 8))}px, ${Math.round(Math.max(8, y))}px)`;
      tip.classList.add("on");
      clearTimeout(quiet);
      quiet = setTimeout(hush, 1500);
    }
    const hush = () => tip.classList.remove("on");
    addEventListener("scroll", hush, { passive: true });

    function set(n) {
      if (n === level) return;
      const up = n > level;
      level = n;
      face.rage?.(n);
      if (up) speak(pick(LINES[n]));
    }
    function calmDown() {
      clicks = Math.max(0, clicks - 2);
      set(LEVEL[clicks]);
      if (clicks) cool = setTimeout(calmDown, 2000);
    }
    function hit() {
      if (busy) return;
      clearTimeout(cool);
      clicks++;
      if (LEVEL[clicks] < 5) {
        set(LEVEL[clicks]);
        face.poke();
        cool = setTimeout(calmDown, 2000);
        return;
      }
      busy = true;
      const el = face.el;
      let off;
      const go = () => {
        clearTimeout(off);
        el.removeEventListener("lazyface-launch", go);
        hush();
        open({ color, from: el, done: () => { clicks = 0; busy = false; level = 0; face.rage?.(0); } });
      };
      el.addEventListener("lazyface-launch", go);
      off = setTimeout(go, 1300); // the face says when he is ready; this is for a face that does not
      set(5);
    }
    btn.addEventListener("click", hit);
    return { hit };
  }

  const api = { attach, open, now: null };
  return api;
})();
