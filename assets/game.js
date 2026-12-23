// Two games behind the mascot, on one engine.
// Angry him: poke the face often enough and he pulls you into his page as the text cursor. Fix typos to calm him, and he lets you out.
// Happy him: once calmed he takes you flying. Later, stroke him for two seconds (or hold Enter) and he offers it again.
// One self-contained file, no network, works under an extension page's CSP. Needs face.js; uses bubble.js when it is there.
// LazyGame.attach(face, { color, button }) wires clicks and Enter on a LazyFace: he gets angrier, says so, cools down, then snaps.
//   color: () => "#rrggbb", his colour now. button: what to click, else the nearest button or the face's parent.
//   rest: () => the mood he goes back to after being stroked, "idle" when left out. Returns { hit() }.
// LazyGame.open({ color, from, done, fly }) starts one straight away. done({ won }) runs when it is closed. LazyGame.now: the running game.
var LazyGame = (() => {
  const FONT = '-apple-system, "Segoe UI Variable Display", Inter, system-ui, "Segoe UI", Roboto, sans-serif';
  const BEST = "lazytype-game-calm", SCORE = "lazytype-game-best"; // the round and seconds, and the score in the air
  const stored = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }; // storage can be blocked
  const store = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* it then lasts for this visit */ } };
  let tamed = false; // he has been calmed once, so he can be asked for a flight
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
      .lg { position: fixed; inset: 0; width: 100%; height: 100%; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; overflow: hidden; background: none; color: #f5f5f7;
        font: 500 17px/1.45 ${FONT}; letter-spacing: normal; text-align: center; -webkit-user-select: none; user-select: none; touch-action: none; overscroll-behavior: contain; -webkit-tap-highlight-color: transparent; }
      .lg::backdrop { background: none; }
      .lg canvas { position: absolute; inset: 0; width: 100%; height: 100%; outline: none; }
      .lg-ui { position: absolute; inset: 0; opacity: 0; transition: opacity .25s; pointer-events: none; }
      .lg.on .lg-ui { opacity: 1; }
      .lg-hud { position: absolute; left: 0; right: 0; top: max(28px, env(safe-area-inset-top)); display: grid; justify-items: center; gap: 9px; font-size: 14px; font-variant-numeric: tabular-nums; color: #a1a1a8; }
      .lg-meter { width: min(200px, 34vw); height: 6px; border-radius: 3px; background: #ffffff26; overflow: hidden; }
      .lg-meter i { display: block; height: 100%; border-radius: 3px; transform-origin: 0 50%; }
      .lg-score { font-size: clamp(44px, 11vmin, 88px); font-weight: 600; line-height: 1; letter-spacing: -.045em; color: #f5f5f7; text-shadow: 0 0 10px #000, 0 0 3px #000; }
      .lg-bar { position: absolute; top: max(16px, env(safe-area-inset-top)); left: max(16px, env(safe-area-inset-left)); right: max(16px, env(safe-area-inset-right)); display: flex; justify-content: space-between; }
      .lg-voice { position: absolute; left: 20px; right: 20px; bottom: max(7%, env(safe-area-inset-bottom)); font-size: clamp(20px, 4.4vmin, 32px); font-weight: 600; line-height: 1.25; letter-spacing: -.03em; text-shadow: 0 0 12px #000, 0 0 4px #000;
        opacity: 0; transition: opacity .2s; }
      .lg-voice.on { opacity: 1; }
      .lg button { all: unset; box-sizing: border-box; pointer-events: auto; cursor: pointer; min-height: 44px; padding: 0 16px; border-radius: 12px; font-size: 15px; font-weight: 600; background: #232327; color: #f5f5f7; display: inline-flex; align-items: center; }
      .lg button:focus-visible { outline: 2px solid #f5f5f7; outline-offset: 3px; }
      .lg button.go { background: var(--fill); color: var(--on); min-height: 52px; padding: 0 26px; font-size: 17px; }
      .lg-mid { position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%); width: max-content; max-width: calc(100% - 32px); box-sizing: border-box; padding: 28px 34px; border-radius: 22px; background: #000000e0; box-shadow: 0 0 0 1px #ffffff24; display: grid; justify-items: center; gap: 6px; }
      .lg-mid b { font-size: clamp(24px, 6vmin, 38px); font-weight: 600; letter-spacing: -.035em; line-height: 1.15; }
      .lg-mid p { margin: 0; color: #a1a1a8; }
      .lg-mid div { display: flex; flex-wrap: wrap; justify-content: center; gap: 10px; margin-top: 18px; }
      .lg-mid div:empty, .lg [hidden] { display: none; }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (c) => c.reduce((s, v, i) => { v /= 255; return s + [.2126, .7152, .0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); }, 0);
  // It is always dark in here, whatever the page looks like.
  const INK = "#f5f5f7", CAP = "#26262b", SIDE = "#121215", EDGE = "#47474e", WRONG = "#ff453a", RED = "#ff3830", ORANGE = "#ff9f40";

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
  const HIT = [(k) => `You hit the ${k} key.`, (k) => `${k}. Of all the keys.`, (k) => `The ${k} key was there the whole time.`];
  const FELL = ["You fell off the page.", "That was the bottom margin."];
  const DECOYS = ["the", "their", "which", "friend", "receive", "because", "weird", "until", "really", "don't", "address", "believe"];
  const WARNINGS = ["Warning: you are the typo.", "Low on ink. And on luck.", "Unsaved changes: you.", "This page cannot find its cursor."];
  const VOICE = {
    in: ["You like clicking. Fine. Now you are the cursor.", "You wanted my attention. You are in it."],
    again: ["Again. I have all day.", "Take your time. I live here.", "That was quick."],
    wind: ["Mind the draft.", "Is it windy in here?"], squeeze: ["Too wide.", "Let me close that."], blink: ["I need to rest my eyes."],
    swap: ["Fixed that one for you.", "I corrected it."], warn: ["Read this. Carefully."], hold: ["Go on, then.", "After you."],
    decoy: ["That one was correct.", "There was nothing wrong with it."], left: ["You missed one."], cool: ["Hm. That is better.", "Less red. I noticed."],
    win: ["Okay. I feel better."], worse: ["Again. But worse."], bye: ["Leaving. Typical.", "Fine. Go."],
  };

  const LAUGH = ["Ha. That was my fault.", "Worth it.", "I meant to do that.", "Ow. Again?"];

  // World units: the caret is 34 tall, he is 54 across. Everything is tuned in these and scaled to the screen.
  // His temper, 1 to 0, makes everything faster and twitchier. Every round is a notch harder.
  const COL = 66, KEY = 54, TALL = 34, SIZE = 54, STEP = 1 / 120, TELL = .55;
  const speedOf = (heat, round) => (188 + 54 * heat) * (1 + Math.min(round - 1, 6) * .045);
  const gravityOf = (heat) => 1420 + 330 * heat, flapOf = (heat) => -418 - 62 * heat;
  const gapOf = (round) => Math.max(150, 184 - (round - 1) * 7), swayOf = (round) => Math.min(34, (round - 1) * 9);
  // The flight is the easy one: no tricks, wide gaps, and it only speeds up as you go.
  const flightGap = (n) => Math.max(170, 228 - n * 1.6), flightSpeed = (n) => Math.min(265, 186 + n * 2.3), flightPitch = (n) => 285 + Math.min(n, 30) * 1.6;
  const PITCH = 318, SHUT = 126; // the narrowest a stack is ever slid to
  const COOL = { typo: 8, gap: 2 }, HEAT = { near: 3, left: 5, decoy: 10 };
  // His tricks, in the order he brings them in. Each starts with a tell in his eyes that lasts TELL seconds.
  const TRICKS = ["wind", "squeeze", "swap", "blink", "warn"];

  function open({ color, from, done, fly = false } = {}) {
    if (api.now) return api.now;
    style();
    const hex = color?.() ?? LazyFace.DEFAULT_COLOR, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fill = /^#4da3ff$/i.test(hex) ? "#006fee" : hex, on2 = 1.05 / (lum(rgb(fill)) + .05) >= 4.5 ? "#ffffff" : "#000000";
    const back = document.activeElement;
    const dlg = make("dialog", "lg"), canvas = make("canvas"), ctx = canvas.getContext("2d");
    const ui = make("div", "lg-ui"), hud = make("div", "lg-hud"), meter = make("div", "lg-meter"), level = make("i"), when = make("span"), bar = make("div", "lg-bar"), mid = make("div", "lg-mid"), title = make("b"), note = make("p"), row = make("div");
    const sound = make("button", "", "Sound off"), shut = make("button", "", "Let me out"), live = make("p"), voice = make("div", "lg-voice"), scoreEl = make("div", "lg-score");
    dlg.setAttribute("aria-label", "The mascot's page: a small game");
    canvas.tabIndex = -1;
    canvas.setAttribute("aria-label", "You are the text cursor. Press Space, Up, click or tap to fly. Fix typos to calm him down. Escape leaves.");
    canvas.setAttribute("role", "img");
    sound.setAttribute("aria-pressed", "false");
    live.setAttribute("role", "status");
    live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
    dlg.style.setProperty("--fill", fill);
    dlg.style.setProperty("--on", on2);
    for (const b of [sound, shut]) b.type = "button";
    meter.append(level);
    hud.append(meter, when, scoreEl);
    bar.append(sound, shut);
    mid.append(title, note, row);
    ui.append(hud, voice, mid, bar);
    dlg.append(canvas, ui, live);
    document.body.append(dlg);

    let k = 1, W = 0, H = 0, dpr = 1, page, sprites = new Map(), eyes = new Map();
    let mode = "enter", t = 0, last = 0, acc = 0, frame = 0, clock = 0, veil = 0, paused = false, told = "", won = false, shake = 0, stop = 0, scroll = 0, plan, cols = [], words = [], glyphs = [];
    let best = stored(BEST), top = +stored(SCORE) || 0, score = 0, passed = 0, run = 0, shield = 0, safe = 0, bits = [], path = null, spoke = 0, shown = "", trick = null, nextTrick = 0, lastTrick = "", tricks = 0, dark = 0, push = 1, strip = null, coolSaid = false;
    const G = { heat: 1, round: 1, time: 0, lock: false }; // lock: tests hold his temper still
    const me = { x: 0, y: 0, v: 0, a: 0, sq: 0, sv: 0, py: 0, trail: [] };
    // His eyes: where they look, how far each is open, how bright. Springs, except where a trick takes over.
    const eye = { x: 0, y: 0, l: 1, r: 1, glow: 0, mood: "meltdown", was: "meltdown", mix: 1, hop: 0, blink: 3 };
    if (!best?.round) best = null;
    const boxed = fly; // he starts in his box and goes back to it, instead of dropping in from above
    let R = 12, HALF = TALL / 2; // hit circle and half height of whoever is flying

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
    function bitmap(w, h, paint, scale = k * dpr) {
      const c = document.createElement("canvas");
      c.width = Math.ceil(w * scale); c.height = Math.ceil(h * scale);
      const g = c.getContext("2d");
      g.scale(scale, scale);
      paint(g);
      return Object.assign(c, { w: c.width / scale, h: c.height / scale });
    }
    const cached = (id, w, h, paint) => sprites.get(id) ?? sprites.set(id, bitmap(w, h, paint)).get(id);
    const keycap = (label, lit) => cached(label + lit, COL, KEY, (g) => { // lit: 1 passed, 2 he is about to move it
      const box = (x, y, w, h, r, c) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = c; g.fill(); };
      const c = lit === 1 ? fill : lit === 2 ? "#8f1712" : CAP;
      box(1, 2, COL - 2, KEY - 3, 11, SIDE);
      const dy = lit === 1 ? 4 : 1;
      box(1, dy, COL - 2, KEY - 9, 11, lit ? c : EDGE);
      box(2.2, dy + 1.2, COL - 4.4, KEY - 11.4, 10, c);
      g.fillStyle = lit === 1 ? on2 : INK;
      g.font = `600 19px ${FONT}`;
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(label, COL / 2, dy + (KEY - 9) / 2 + 1);
    });
    const caret = () => cached("caret", 60, 70, (g) => {
      const l = g.createRadialGradient(30, 35, 0, 30, 35, 30), c = rgb(hex).join();
      l.addColorStop(0, `rgba(${c},.55)`); l.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = l; g.fillRect(0, 0, 60, 70);
      g.fillStyle = hex;
      g.beginPath(); g.roundRect(27, 35 - TALL / 2, 6, TALL, 3); g.fill();
    });
    const him = (mood) => cached("him" + mood, SIZE, SIZE, (g) => LazyFace.drawPose(g, SIZE / 2, SIZE / 2, SIZE, { color: hex, mood }));
    // Only the eyes, cut out of his face. Two sizes of screen pixel are never needed: they are large and soft.
    function look(mood) {
      if (!eyes.has(mood)) eyes.set(mood, bitmap(200, 148, (g) => {
        g.beginPath(); g.rect(0, 0, 200, 148); g.clip();
        LazyFace.drawPose(g, 100, 72, 256, { color: mood === "annoyed" ? ORANGE : hex, mood });
      }, Math.min(5, size() / 256 * k * dpr)));
      return eyes.get(mood);
    }
    const size = () => Math.min(W * 1.2, H * 1.25);
    const moodNow = () => (G.heat > .72 ? "furious" : G.heat > .46 ? "fuming" : G.heat > .22 ? "annoyed" : G.heat > 0 ? "idle" : "happy");
    const colorNow = () => (G.heat > .46 ? RED : G.heat > .22 ? ORANGE : hex);
    function feel(mood) {
      if (mood === eye.mood) return;
      eye.was = eye.mood; eye.mood = mood; eye.mix = 0;
    }

    function resize() {
      const w = innerWidth, h = innerHeight, was = H, wide = W;
      dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      k = Math.min(h / 600, w / 420);
      W = w / k; H = h / k;
      sprites = new Map(); eyes = new Map();
      page = bitmap(1180, H, (g) => {
        g.fillStyle = "#000"; g.fillRect(0, 0, 1181, H + 1);
        g.fillStyle = "#161619"; g.font = `500 25px ${FONT}`; g.textBaseline = "middle";
        for (let y = 34, i = 0; y < H + 20; y += 50, i++) {
          const line = PAGE[i % PAGE.length] + " ", w = g.measureText(line).width;
          g.save(); g.scale(1180 / w, 1); g.fillText(line, 0, y); g.restore(); // one line is exactly one tile, so it repeats without a seam
        }
      });
      if (was && was !== H) {
        const f = H / was;
        me.y *= f; me.py = me.y;
        for (const c of cols) c.y = clamp(c.y * f, c.gap / 2 + 40, H - c.gap / 2 - 40);
        for (const o of words) o.y *= f;
      }
      const x = Math.min(W * (W < 600 ? .2 : .3), 280), dx = x - me.x; // everything keeps its distance to you
      for (const o of [...cols, ...words]) o.x += dx;
      if (plan) plan.x += dx;
      me.x = x;
      if (Math.abs(W - wide) + Math.abs(H - was) > 30) pause(true);
    }

    function clear() {
      cols = []; words = []; bits = []; strip = trick = null;
      score = passed = run = shield = safe = 0;
      R = fly ? 17 : 12; HALF = fly ? SIZE / 2 : TALL / 2;
      meter.hidden = when.hidden = fly; scoreEl.hidden = !fly;
      me.mood = "happy";
      nextTrick = 4.5; tricks = 0; dark = 0; push = 1; coolSaid = false;
      Object.assign(G, { heat: 1, time: 0 });
      Object.assign(me, { y: H * .45, py: H * .45, v: 0, a: 0, trail: [] });
      plan = { x: me.x + 480, y: H / 2, n: 0 };
      if (!fly) feel("furious");
      show();
    }
    function show() {
      if (fly) { if (scoreEl.textContent !== String(score)) scoreEl.textContent = score; return; }
      level.style.transform = `scaleX(${G.heat})`;
      level.style.background = colorNow();
      const s = `Round ${G.round} \u00b7 ${Math.floor(G.time)} s`;
      if (s !== shown) when.textContent = shown = s;
    }
    function speak(kind, ms = 2100) {
      voice.textContent = pick(VOICE[kind]);
      voice.style.color = G.heat > .46 ? "#ff8a83" : INK;
      voice.classList.add("on");
      live.textContent = voice.textContent;
      spoke = clock + ms / 1000;
    }

    // Columns are planned one at a time. The next gap is never further up or down than you can travel in the time between them,
    // counted at his worst temper, so anything he does stays possible.
    function extend() {
      while (plan.x < W + 80) {
        const n = plan.n++, gap = fly ? flightGap(n) : gapOf(G.round), sway = calm || fly ? 0 : swayOf(G.round), pitch = fly ? flightPitch(n) : PITCH;
        const reach = Math.min(120 + n * 6, (pitch - COL - 40) / (fly ? flightSpeed(n) : speedOf(1, G.round)) * 250) - sway;
        const lo = gap / 2 + sway + 46, hi = H - gap / 2 - sway - 46, y = clamp(plan.y + rand(-reach, reach), lo, hi);
        cols.push({ x: plan.x, y, mid: y, gap, sway, phase: rand(0, 6), name: pick(STACKS), lit: 0, in: plan.x < W && !calm ? 0 : 1, near: 99 });
        if (n > 0 && Math.random() < (fly ? .72 : .84)) { // a word between two columns, near the line you would fly anyway
          const lie = !fly && G.round > 1 && Math.random() < Math.min(.34, .12 + G.round * .05), [bad, good] = lie ? [pick(DECOYS)] : pick(TYPOS);
          words.push({ x: plan.x - pitch / 2 + COL / 2, y: clamp((plan.y + y) / 2 + rand(-58, 58), 60, H - 60), bad, good, lie, t: rand(0, 6), w: 0, fixed: 0, flip: 1 });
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

    // ---- what he does to you ----
    const eta = (o) => (o.x - me.x - R) / speedOf(G.heat, G.round); // seconds until something reaches you
    const nextCol = () => cols.find((c) => c.x + COL > me.x - R);
    // Could you still get through c, starting to react in a quarter of a second, if it took this long to arrive?
    const makes = (c, time, gap = c.gap) => Math.abs(me.y - c.y) - gap / 2 + 30 < Math.max(0, time - .25) * 230;
    // Starts a trick if this is a fair moment for it. Each lasts from its tell to its end.
    const FAIR = {
      wind() { const c = nextCol(), dir = Math.random() < .6 ? 1 : -1; return c && makes(c, eta(c) / 1.35) && { dir, len: 1.1 }; },
      squeeze() { const c = cols.find((x) => eta(x) > 1 && eta(x) < 2 && !x.shut); return c && { c, len: .35 }; },
      swap() { const o = words.find((x) => !x.lie && !x.fixed && x.x < W - 10 && eta(x) > 1.05 && eta(x) < 2.6); return o && { o, len: .35 }; },
      blink() { const c = nextCol(); return !calm && c && eta(c) > .15 && makes(c, eta(c)) && Math.abs(me.y - c.y) < c.gap * .9 && { len: .5 }; },
      warn() { return { len: 1.5 }; },
      hold() { const c = cols.find((x) => eta(x) > .9 && !x.shut); return c && { c, len: .4 }; },
    };
    function scheme() {
      const known = TRICKS.slice(0, G.round + (tricks > 1 ? 1 : 0)).sort(() => Math.random() - .5).sort((a, b) => (a === lastTrick) - (b === lastTrick));
      if (G.heat < .36 && Math.random() < .5) known.unshift("hold");
      let it;
      const kind = known.find((x) => (it = FAIR[x]()));
      if (!kind) { nextTrick = .2; return; }
      lastTrick = kind;
      trick = { kind, t: 0, ...it };
      tricks++;
      if (tricks < 4 || Math.random() < .4) speak(kind, 1500);
      beep(kind === "hold" ? 330 : 150, kind === "hold" ? 440 : 120, .3, "sine", .1);
    }
    function mischief(h) {
      if (!trick) {
        if ((nextTrick -= h) <= 0) scheme();
        return;
      }
      const q = trick, tell = q.t < TELL, p = clamp((q.t - TELL) / q.len, 0, 1);
      if (q.t === 0 && q.kind === "swap") q.o.eyed = true;
      q.t += h;
      if (q.kind === "wind") push = tell ? 1 : 1 + q.dir * (q.dir > 0 ? .35 : .4) * Math.sin(p * Math.PI);
      if (q.kind === "squeeze" || q.kind === "hold") {
        q.from ??= q.c.gap;
        q.c.shut = true;
        q.c.gap = q.from + ((q.kind === "hold" ? q.from + 46 : Math.max(SHUT, q.from - 44)) - q.from) * (1 - (1 - p) ** 3);
        q.c.warn = q.kind === "squeeze" && p < 1;
      }
      if (q.kind === "swap" && !tell && !q.o.fixed) { q.o.flip = Math.abs(1 - p * 2); if (p > .5 && !q.o.lie) { q.o.lie = true; q.o.bad = q.o.good; q.o.w = 0; } }
      if (q.kind === "blink") dark = tell ? 0 : Math.min(1, Math.sin(p * Math.PI) * 1.6);
      if (q.kind === "warn" && !tell) strip ??= { text: pick(WARNINGS), t: 0 };
      if (q.t >= TELL + q.len) {
        push = 1; dark = 0;
        if (q.o) { q.o.flip = 1; q.o.eyed = false; }
        trick = null;
        nextTrick = (2.1 + (1 - G.heat) * 3.4) / (1 + (G.round - 1) * .14) * rand(.8, 1.25);
      }
    }
    // Where his eyes go. A tell is always the same, so he can be read.
    function watch(h) {
      let x = clamp((me.x - W / 2) / W * 90, -46, 46), y = clamp((me.y - H / 2) / H * 90, -34, 34), l = 1, r = 1, glow = .5;
      const q = trick;
      if (mode === "play" && q && q.t < TELL) {
        glow = 1;
        if (q.kind === "wind") { x = -q.dir * 95; y = 0; l = r = .7; }
        if (q.kind === "squeeze") { x = clamp((q.c.x - W / 2) / W * 110, -60, 60); l = r = .34; }
        if (q.kind === "swap") { r = .06; x = 20; }
        if (q.kind === "blink") l = r = q.t < .2 ? .45 : q.t < .32 ? .85 : .12;
        if (q.kind === "warn") { y = -62; x = 0; }
        if (q.kind === "hold") { y = 26; l = r = .8; }
      } else if (dark > .1) l = r = .03;
      else if ((eye.blink -= h) < .13) { l = r = .08; if (eye.blink < 0) eye.blink = rand(2.5, 6); }
      if (mode === "fall" || mode === "over") { glow = .8; l = r = Math.max(l, .9); }
      if (mode === "win") { glow = 1; x = y = 0; l = r = 1; }
      const e = 1 - Math.exp(-13 * h), f = 1 - Math.exp(-26 * h);
      eye.x += (x - eye.x) * e; eye.y += (y - eye.y) * e;
      eye.l += (l - eye.l) * f; eye.r += (r - eye.r) * f;
      eye.glow += (glow - eye.glow) * e;
      eye.mix = Math.min(1, eye.mix + h * 4);
    }

    const say = (a, b, buttons = []) => {
      title.textContent = a; note.textContent = b; note.hidden = !b;
      mid.hidden = !a;
      row.replaceChildren(...buttons.map(([text, fn, cls]) => { const x = make("button", cls, text); x.type = "button"; x.onclick = fn; return x; }));
      (row.firstChild ?? canvas).focus({ preventScroll: true });
    };

    function ready() {
      clear();
      mode = "ready"; t = 0;
      say("");
      if (fly) {
        if (calm) say("Want to fly?", "Space, click or tap to flap.", [["Fly", start, "go"]]);
        live.textContent = "You are flying him. Space, click or tap to flap.";
      } else if (calm) say("He is angry. Fix typos to calm him down.", "", [["Play", start, "go"]]);
      else { voice.textContent = "He is angry. Fix typos to calm him down."; voice.style.color = INK; voice.classList.add("on"); spoke = 1e9; }
      if (!fly) live.textContent = "He is angry. Fix typos to calm him down. Space, click or tap to fly.";
    }
    function start() {
      if (mode !== "ready") clear();
      mode = "play"; t = 0;
      spoke = clock;
      say("");
      flap();
      wake();
    }
    const worse = () => { G.round++; start(); speak("worse"); };
    function flap() {
      me.v = fly ? -430 : flapOf(G.heat);
      me.sv += calm ? 0 : 5;
      if (fly && !calm) for (let i = 0; i < 3; i++) bits.push({ x: me.x - 12, y: me.y + 18, vx: rand(-90, -20), vy: rand(60, 170), r: rand(1.5, 3), t: 0, life: .4 });
      beep(260, 420, .09);
    }
    function press() {
      if (paused) return pause(false);
      if (mode === "ready" || mode === "over") start();
      else if (mode === "play") flap();
    }
    function pause(on) {
      if (on && mode !== "play" || on === paused) return;
      paused = on;
      if (on) say("Paused", "Space, click or tap to go on."); else { say(""); me.v = Math.min(me.v, flapOf(G.heat) * .8); }
      wake();
    }

    function temper(by) { // in hundredths: below zero cools him
      if (G.lock || mode !== "play") return;
      G.heat = clamp(G.heat + by / 100, 0, 1);
      if (G.heat < .005) return win();
      feel(moodNow());
      if (!coolSaid && G.heat < .46) { coolSaid = true; speak("cool"); }
    }
    const jolt = (n) => { if (!calm) { shake = n; stop = .05; } };
    function fix(o) {
      o.fixed = 1e-6;
      beep(520, 880, .14, "sine");
      if (!fly) return temper(-COOL.typo);
      score += 2;
      if (shield) return;
      if (++run === 3) { run = 0; shield = 5; beep(440, 1320, .35, "sine"); } // three in a row: faster, and one hit is forgiven
    }
    function smash(c) {
      for (const key of keysOf(c)) if (Math.abs(key.y + KEY / 2 - me.y) < 210)
        bits.push({ key: key.label, x: c.x + COL / 2, y: key.y + KEY / 2, vx: rand(60, 420), vy: rand(-420, 80), a: 0, va: rand(-7, 7), t: 0, life: 1 });
      c.gone = true;
      shield = 0; safe = .7;
      jolt(5);
      beep(180, 60, .22, "square", .08);
    }
    function crash(why) {
      mode = "fall"; t = 0;
      told = fly ? pick(LAUGH) : why;
      trick = strip = null; dark = 0; push = 1;
      feel("meltdown");
      me.v = -260;
      jolt(9);
      beep(220, 55, .4, "sawtooth", .08);
    }
    function over() {
      mode = "over";
      if (fly) {
        const first = score > top;
        if (first) store(SCORE, top = score);
        say(told, first ? `${score}. Our best yet.` : `${score}. Our best is ${top}.`, [["Again", start, "go"], ["Back to work", close]]);
        live.textContent = `${told} ${note.textContent}`;
        return;
      }
      const cold = Math.round((1 - G.heat) * 100);
      feel("fuming");
      say(told, cold ? `You had him ${cold}% calm. Round ${G.round}.` : `Not even a little calm. Round ${G.round}.`, [["Again", start, "go"], ["Let me out", close]]);
      live.textContent = `${told} ${note.textContent}`;
      speak("again", 2600);
    }
    function win() {
      mode = "win"; t = 0; won = true;
      G.heat = 0;
      me.trail = [];
      trick = strip = null; dark = 0; push = 1;
      feel("happy");
      for (const o of words) if (!o.lie && !o.fixed) o.fixed = 1e-6;
      speak("win", 2200);
      beep(440, 1320, .5, "sine");
    }
    function rest() {
      mode = "won";
      tamed = true;
      const secs = Math.round(G.time), first = !best || G.round > best.round || G.round === best.round && secs < best.secs;
      if (first) store(BEST, best = { round: G.round, secs });
      say("Okay. Want to fly?", `Calm in ${secs} seconds. ${first ? `Round ${G.round}, your best yet.` : `Best: round ${best.round} in ${best.secs}.`}`, [["Fly", takeOff, "go"], ["Back to work", close], ["Again, but worse", worse]]);
      live.textContent = `${title.textContent} ${note.textContent}`;
    }

    function takeOff() {
      fly = true;
      me.sv = calm ? 0 : 9; // he pops up where the cursor was
      ready();
    }

    function step(h) {
      clock += h;
      me.py = me.y;
      me.sv += (-260 * me.sq - 17 * me.sv) * h;
      me.sq += me.sv * h;
      watch(h);
      if (clock > spoke) { voice.classList.remove("on"); spoke = 1e9; }
      if (strip && (strip.t += h) > 1.5) strip = null;
      for (const o of words) { o.t += h; if (o.fixed) o.fixed += h; }
      for (const b of bits) { b.t += h; b.vy += (b.key ? 1500 : 300) * h; b.x += b.vx * h; b.y += b.vy * h; if (b.key) b.a += b.va * h; }
      if (mode === "ready") { me.y = H * .45 + (calm ? 0 : Math.sin(clock * 3) * 7); if (!calm) scroll += 60 * h; return; }
      if (mode === "fall") {
        me.v += 1500 * h;
        me.y += me.v * h;
        if (!calm) me.a += 7 * h;
        if ((t += h) > .6) over();
        return;
      }
      if (mode === "win") {
        eye.hop = calm ? 0 : Math.abs(Math.sin(t * 7)) * 30 * Math.max(0, 1 - t / 1.4);
        me.y += (H * .5 - me.y) * Math.min(1, 4 * h);
        me.a *= .97;
        for (const c of cols) c.in = Math.max(0, c.in - h * 1.6);
        if ((t += h) > 1.9) rest();
        return;
      }
      if (mode !== "play") return;
      extend();
      if (!fly) mischief(h);
      G.time += h;
      const speed = fly ? flightSpeed(passed) * (shield ? 1.22 : 1) : speedOf(G.heat, G.round) * push;
      if (!calm) scroll += speed * h;
      me.v = Math.min(620, me.v + (fly ? 1480 : gravityOf(G.heat)) * h);
      me.y += me.v * h;
      me.a += (clamp(me.v / (fly ? 1100 : 1500), -.3, .45) - me.a) * Math.min(1, 12 * h);
      if (shield && !(shield = Math.max(0, shield - h))) safe = .5;
      safe = Math.max(0, safe - h);
      if (me.y < HALF) { me.y = HALF; me.v = Math.max(0, me.v); }
      plan.x -= speed * h;
      for (const c of cols) {
        c.x -= speed * h;
        c.lit = Math.max(0, c.lit - h);
        c.in = Math.min(1, c.in + h * 2.2);
        if (c.sway) c.y = c.mid + Math.sin(clock * 1.5 + c.phase) * c.sway;
        const dx = Math.max(c.x + 3 - me.x, 0, me.x - c.x - COL + 3), dy = Math.max(0, Math.min(me.y - (c.y - c.gap / 2 - 3), c.y + c.gap / 2 + 3 - me.y));
        if (!dx) c.near = Math.min(c.near, dy - R);
        if (!c.gone && !safe && Math.hypot(dx, dy) < R) { // a circle well inside whoever flies, against keys a little smaller than drawn
          if (shield) { smash(c); continue; }
          const key = [...keysOf(c)].filter((q) => q.edge).sort((a, b) => Math.abs(a.y + KEY / 2 - me.y) - Math.abs(b.y + KEY / 2 - me.y))[0];
          c.lit = .6;
          return crash(pick(HIT)(key?.label ?? c.name[0]));
        }
        if (!c.done && c.x + COL < me.x - R) {
          c.done = true; c.lit = .35;
          passed++;
          if (fly) score++;
          temper(c.near < 7 ? HEAT.near : -COOL.gap);
          beep(700, 760, .05, "sine", .07);
        }
      }
      for (const o of words) {
        o.x -= speed * h;
        if (o.fixed || o.hit) continue;
        if (Math.abs(o.x - me.x) < (o.w || 70) / 2 + R && Math.abs(o.y - me.y) < HALF + 15) {
          if (o.lie) { o.hit = true; temper(HEAT.decoy); speak("decoy"); beep(200, 140, .2, "square", .06); }
          else fix(o);
        } else if (!o.missed && o.x + 60 < me.x) { o.missed = true; if (fly) { if (!shield) run = 0; } else if (!o.lie) { temper(HEAT.left); if (Math.random() < .3) speak("left"); } }
      }
      if (mode !== "play") return;
      if (me.y > H + 6) {
        if (shield || safe) { me.y = H; me.v = -600; shield = 0; safe = .6; } else crash(pick(FELL));
      }
      bits = bits.filter((b) => b.t < b.life);
      cols = cols.filter((c) => c.x > -COL - 20);
      words = words.filter((o) => o.x > -140 && o.fixed < 1);
      if (Math.floor(clock * 60) % 3 === 0 && !calm) { me.trail.push([me.x, me.y]); if (me.trail.length > 7) me.trail.shift(); for (const p of me.trail) p[0] -= speed * h * 2; }
      show();
    }

    const back1 = (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; // overshoots, then settles
    const at = (sp, x, y) => ctx.drawImage(sp, x, y, sp.w, sp.h);

    // Each eye is half of the picture, squeezed about its own middle.
    function gaze(cx, cy, alpha) {
      const s = size() / 256, jit = !calm && G.heat > .72 && mode === "play" ? rand(-1.2, 1.2) : 0;
      ctx.globalCompositeOperation = "lighter"; // black adds nothing, so only the light of the eyes lands on the page
      for (const [mood, a] of [[eye.was, 1 - eye.mix], [eye.mood, eye.mix]]) {
        if (a <= 0) continue;
        const img = look(mood), half = img.width / 2;
        ctx.globalAlpha = alpha * a * eye.glow;
        for (const [side, open] of [[0, eye.l], [1, eye.r]]) {
          const h = 148 * s * open;
          ctx.drawImage(img, side * half, 0, half, img.height, cx + (side - 1) * 100 * s + jit, cy - h / 2 - eye.hop, 100 * s, h);
        }
      }
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }

    function draw(f) {
      const s = k * dpr, w = canvas.width, h = canvas.height;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (veil < 1) ctx.clearRect(0, 0, w, h);
      ctx.globalAlpha = veil;
      const sx = shake ? rand(-shake, shake) * s * .6 : 0, sy = shake ? rand(-shake, shake) * s * .6 : 0;
      const off = Math.round(scroll * .4 * s) % page.width;
      for (let x = -off; x < w; x += page.width) ctx.drawImage(page, x, 0);
      ctx.setTransform(s, 0, 0, s, sx, sy);
      if (!fly) gaze(W / 2 + eye.x, H / 2 + eye.y, veil);
      if (path) { hop(s); return; }
      if (mode === "enter" || mode === "leave") return travel(s);

      if (push !== 1) { // the draft
        ctx.fillStyle = INK;
        for (let i = 0; i < 9; i++) { ctx.globalAlpha = Math.abs(push - 1) * .5; ctx.fillRect(((i * 397 - scroll * (1.6 + i % 3 * .5)) % (W + 300) + W + 300) % (W + 300) - 200, H * (.08 + i * .1), 130, 1.6); }
        ctx.globalAlpha = 1;
      }
      for (const c of cols) if (c.x < W && !c.gone) {
        const out = (1 - c.in) ** 3 * H * .6; // slides in from the edges, and out again when he is happy
        for (const key of keysOf(c)) at(keycap(key.label, key.edge ? (c.warn ? 2 : c.lit > 0 ? 1 : 0) : 0), c.x, key.y + (key.y < c.y ? -out : out));
      }

      ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.font = `600 27px ${FONT}`;
      for (const o of words) {
        o.w ||= ctx.measureText(o.bad).width;
        if (o.x - o.w > W) continue;
        ctx.save();
        ctx.translate(o.x, o.y + (calm ? 0 : Math.sin(o.t * 2.4) * 4));
        if (!o.fixed) {
          if (o.lie) { ctx.scale(1, o.flip); if (o.hit) ctx.globalAlpha = .3; } else { ctx.rotate(o.eyed && !calm ? .13 + Math.sin(o.t * 40) * .06 : .13); ctx.scale(1, o.flip); }
          ctx.fillStyle = INK;
          ctx.fillText(o.bad, 0, 0);
          ctx.fillStyle = WRONG;
          if (!o.lie) for (let x = -o.w / 2 + 2; x < o.w / 2; x += 5.5) { ctx.beginPath(); ctx.arc(x, 19, 1.6, 0, 7); ctx.fill(); }
        } else { // the letters land one after another, then the word leaves
          ctx.globalAlpha = clamp((1 - o.fixed) * 3, 0, 1);
          ctx.fillStyle = hex;
          let x = -ctx.measureText(o.good).width / 2;
          [...o.good].forEach((ch, i) => {
            const cw = ctx.measureText(ch).width, p = calm ? 1 : back1(clamp((o.fixed - i * .018) / .26, 0, 1));
            ctx.fillText(ch, x + cw / 2, (1 - p) * (i % 2 ? 26 : -26) - 46 * Math.min(1, o.fixed * 5) - o.fixed * 14);
            x += cw;
          });
        }
        ctx.restore();
      }
      if (strip) { // his own handwriting, over the part of the page that is still far away
        const e = Math.min(1, strip.t * 6, (1.5 - strip.t) * 6), x0 = me.x + speedOf(G.heat, G.round) * .95, tw = ctx.measureText(strip.text).width * .74 + 40;
        ctx.save();
        ctx.translate(Math.max(x0 + tw / 2, W * .68) + (1 - e) * W * .6, H * .5);
        ctx.rotate(-.05);
        ctx.fillStyle = "#ff8a83"; ctx.beginPath(); ctx.roundRect(-tw / 2, -64, tw, 128, 18); ctx.fill();
        ctx.fillStyle = "#200"; ctx.scale(.74, .74); ctx.fillText(strip.text, 0, 0);
        ctx.restore();
      }
      if (dark) { ctx.globalAlpha = dark * .96; ctx.fillStyle = "#000"; ctx.fillRect(-20, -20, W + 40, H + 40); }

      for (const b of bits) {
        ctx.globalAlpha = clamp((b.life - b.t) / b.life * 2, 0, 1);
        if (b.key) { ctx.save(); ctx.translate(b.x, b.y); ctx.rotate(b.a); at(keycap(b.key, 1), -COL / 2, -KEY / 2); ctx.restore(); }
        else { ctx.fillStyle = "#8a8a92"; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.fill(); }
      }
      if (fly && mode !== "ready") { // three dots fill up towards the shield; while it lasts they are its timer
        const y = (scoreEl.getBoundingClientRect().bottom + 14) / k;
        ctx.globalAlpha = 1; ctx.fillStyle = fill;
        if (shield) { ctx.beginPath(); ctx.roundRect(W / 2 - 26 * shield / 5, y - 3, 52 * shield / 5, 6, 3); ctx.fill(); }
        else for (let i = 0; i < 3; i++) { ctx.fillStyle = i < run ? fill : "#2c2c31"; ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * 15, y, 4, 0, 7); ctx.fill(); }
      }

      const y = me.py + (me.y - me.py) * f, sp = fly ? him("happy") : caret();
      ctx.fillStyle = hex;
      if (!fly) me.trail.forEach(([x, ty], i) => { ctx.globalAlpha = i * .035; ctx.fillRect(x - 2, ty - TALL * .4, 4, TALL * .8); });
      ctx.globalAlpha = fly ? (safe && !calm && clock * 14 % 2 < 1 ? .45 : 1) : mode === "ready" && !calm && clock % 1.06 > .53 ? .25 : 1;
      ctx.translate(me.x, y);
      if (shield) { ctx.strokeStyle = fill; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-SIZE / 2 - 7, -SIZE / 2 - 7, SIZE + 14, SIZE + 14, 22); ctx.stroke(); }
      ctx.rotate(me.a);
      ctx.scale(1 - me.sq * .5, 1 + me.sq);
      at(sp, -sp.w / 2, -sp.h / 2);
      ctx.globalAlpha = 1;
      if (mode === "ready" && !calm) { // how to fly, without a second line of text
        ctx.setTransform(s, 0, 0, s, 0, 0);
        const lit = clock % 1.06 < .3 ? 1 : 0;
        at(keycap("\u2191", lit), me.x - COL / 2, H * .45 + 62);
      }
    }

    // Between his box and the sky, for the flight.
    function hop(s) {
      const p = clamp(t / (calm ? .15 : .7), 0, 1), e = 1 - (1 - p) ** 3, m = path.back ? 1 - e : e, r = from?.getBoundingClientRect(), wide = r?.width ? r.width / k / SIZE : 1;
      const x0 = r?.width ? (r.left + r.width / 2) / k : W / 2, y0 = boxed && r?.width ? (r.top + r.height / 2) / k : -SIZE * wide, z = wide + (1 - wide) * m;
      ctx.setTransform(s, 0, 0, s, 0, 0);
      ctx.globalAlpha = 1;
      ctx.translate(x0 + (me.x - x0) * m, y0 + (path.y - y0) * m - (calm ? 0 : Math.sin(p * Math.PI) * 60));
      ctx.rotate(calm || path.back ? 0 : Math.PI * 2 * e);
      ctx.scale(z, z);
      at(him("happy"), -SIZE / 2, -SIZE / 2);
    }
    // Letters of the real page, and a pointer, go into the dark between his eyes. On the way out they fly home.
    function gather() {
      const range = document.createRange(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), spots = [];
      let n, looked = 0;
      while ((n = walk.nextNode()) && looked++ < 3000) {
        const p = n.parentElement;
        if (!n.data.trim() || !p || dlg.contains(p) || /^(SCRIPT|STYLE)$/.test(p.tagName)) continue;
        const r = p.getBoundingClientRect();
        if (r.bottom < 0 || r.top > innerHeight || !r.width) continue;
        spots.push([n, p]);
      }
      glyphs = [];
      for (let i = 0; i < 90 && spots.length; i++) {
        const [node, p] = pick(spots), j = Math.floor(Math.random() * node.data.length), ch = node.data[j];
        if (!ch.trim()) continue;
        range.setStart(node, j); range.setEnd(node, j + 1);
        const r = range.getBoundingClientRect(), css = getComputedStyle(p);
        if (!r.width || r.top < 0 || r.top > innerHeight || r.width > 300) continue;
        glyphs.push({ ch, x: (r.left + r.width / 2) / k, y: (r.top + r.height / 2) / k, font: `${css.fontWeight} ${Math.min(120, parseFloat(css.fontSize)) / k}px ${FONT}`, late: rand(0, .4), turn: rand(-5, 5) });
      }
    }
    function travel() {
      const out = mode === "leave", p = calm ? (out ? 1 : 0) : clamp(t / (out ? .75 : 1.7), 0, 1);
      ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.fillStyle = INK;
      for (const g of glyphs) {
        const q = clamp((p * 1.4 - g.late) / 1, 0, 1), e = out ? (1 - q) ** 3 : q ** 3, cx = W / 2, cy = H / 2, turn = e * 1.7;
        const dx = g.x - cx, dy = g.y - cy, r = 1 - e;
        ctx.save();
        ctx.globalAlpha = calm ? 0 : clamp(out ? (1 - q) * 4 : Math.min(q * 12, r * 5), 0, 1);
        ctx.translate(cx + (dx * Math.cos(turn) - dy * Math.sin(turn)) * r, cy + (dx * Math.sin(turn) + dy * Math.cos(turn)) * r);
        ctx.rotate(g.turn * e);
        ctx.scale(Math.max(.05, r), Math.max(.05, r));
        ctx.font = g.font;
        if (g.arrow) { ctx.fill(ARROW); ctx.strokeStyle = "#000"; ctx.lineWidth = 1.2; ctx.stroke(ARROW); } else ctx.fillText(g.ch, 0, 0);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
    }
    const ARROW = new Path2D("M0 0V22L5.5 17L9 25L13 23L9.5 15.5L17 15Z");

    function loop(now) {
      frame = 0;
      const dt = Math.min((now - last) / 1000, .1);
      last = now;
      if (mode === "enter" || mode === "leave") {
        t += dt;
        const p = clamp(t / (calm ? .15 : path ? .7 : mode === "enter" ? 1.9 : .75), 0, 1);
        veil = mode === "enter" ? clamp(p * 1.6, 0, 1) : clamp((1 - p) * 1.5, 0, 1);
        eye.glow = mode === "enter" ? clamp(p * 2 - .5, 0, 1) : Math.min(eye.glow, veil);
        if (mode === "enter") eye.l = eye.r = clamp(p * 4 - 1.4, .03, 1);
        draw(1);
        if (p === 1) {
          if (mode === "leave") return gone();
          veil = 1;
          path = null;
          dlg.classList.add("on");
          if (calm || fly) ready();
          else { mode = "talk"; t = 0; clear(); eye.mood = eye.was = "meltdown"; mid.hidden = true; speak("in", 2300); }
        }
        return wake();
      }
      if (mode === "talk") { // he says his line; a press skips it
        t += dt;
        if (t > 2.5) ready();
      }
      if (!paused) {
        if (stop > 0) stop -= dt; else acc += dt;
        for (; acc >= STEP; acc -= STEP) step(STEP);
        shake = shake < .3 ? 0 : shake * Math.exp(-9 * dt);
      }
      draw(paused ? 1 : acc / STEP);
      if (!paused && !(calm && mode === "ready")) wake();
    }
    const wake = () => { if (!frame && !document.hidden) { last = performance.now(); frame = requestAnimationFrame((n) => { last = Math.min(last, n); loop(n); }); } };

    function close() {
      if (mode === "leave") return;
      paused = false;
      mode = "leave"; t = 0;
      cols = []; words = []; bits = []; strip = trick = null; dark = shake = eye.hop = 0;
      dlg.classList.remove("on");
      if (fly) path = { back: true, y: Math.min(me.y, H + 40) }; else gather();
      wake();
    }
    function gone() {
      cancelAnimationFrame(frame);
      for (const [el, type, fn] of heard) el.removeEventListener(type, fn);
      audio?.close();
      dlg.close();
      dlg.remove();
      root.style.overflow = overflow;
      if (boxed && from) from.style.visibility = "";
      api.now = null;
      back?.focus?.({ preventScroll: true });
      done?.({ won });
    }

    const root = document.documentElement, overflow = root.style.overflow, heard = [];
    const on = (el, type, fn) => { el.addEventListener(type, fn); heard.push([el, type, fn]); };
    const poke = () => { if (mode === "talk") { if (t > .4) ready(); } else if (!(calm && mode === "ready")) press(); };
    on(dlg, "cancel", (e) => { e.preventDefault(); close(); });
    on(dlg, "keydown", (e) => {
      e.stopPropagation();
      if (e.key === "Escape") { e.preventDefault(); return close(); } // a second Escape would close the dialog without the way back
      const flight = e.code === "Space" || e.key === "ArrowUp" || e.key === "Enter";
      if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key) || e.code === "Space" && e.target.tagName !== "BUTTON") e.preventDefault();
      if (!flight || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target.tagName === "BUTTON" && e.key !== "ArrowUp") return; // the button does its own thing
      e.preventDefault();
      poke();
    });
    on(dlg, "pointerdown", (e) => {
      if (e.target.closest("button") || e.button) return;
      e.preventDefault();
      poke();
    });
    on(document, "visibilitychange", () => { if (document.hidden) { pause(true); audio?.suspend(); } else { audio?.resume(); wake(); } });
    on(window, "resize", () => { resize(); wake(); });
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
    const r = from?.getBoundingClientRect();
    if (fly) { path = { y: H * .45 }; if (from) from.style.visibility = "hidden"; } else gather();
    if (!fly && r?.width) glyphs.push({ arrow: true, x: (r.left + r.width / 2) / k, y: (r.top + r.height / 2) / k, late: .3, turn: 4 });
    mid.hidden = true;
    canvas.focus({ preventScroll: true });
    wake();
    // For the tests: tick(seconds) runs the rules without drawing, set() puts him in a given temper and round.
    return api.now = { close, press, tick(s) { for (let n = Math.round(s / STEP); n-- > 0;) step(STEP); }, set: (o) => Object.assign(G, o),
      get state() { return { mode, paused, fly, score, passed, clock, ...G, me, cols, words, W, H, trick, tricks, dark, strip, speed: speedOf(G.heat, G.round) * push, flap: flapOf(G.heat), gravity: gravityOf(G.heat), best, calm }; } };
  }

  // Rage: quick clicks add up, being left alone wears it off.
  const LEVEL = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5];
  const LINES = [, ["Hey.", "Yes?"], ["Stop that.", "That was my eye."], ["I am trying to work here.", "I am counting these."], ["Last one. I mean it."], ["Right. That is it."]];

  function attach(face, { color, button, rest = () => "idle" } = {}) {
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
    let clicks = 0, level = 0, cool = 0, quiet = 0, busy = false, mellow = 0, stroked = 0, offer = 0, was = null;
    const talk = typeof LazyBubble === "undefined" ? null : LazyBubble.mount(document.body, { face, color: color?.(), theme: () => (lum((getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) ?? [0, 0, 0]).slice(0, 3).map(Number)) > .4 ? "light" : "amoled") });

    function speak(text, tone = "calm") {
      if (talk) { talk.setColor(color?.()); if (talk.say(text, { tone, level: level || 1, ms: 1700, side: "auto" }) !== false) return; }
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
      if (up) speak(pick(LINES[n]), n > 2 ? "angry" : "annoyed");
    }
    function calmDown() {
      if (clicks > 0) clicks = Math.max(0, clicks - 2);
      set(LEVEL[clicks] ?? 0);
      if (clicks > 0) cool = setTimeout(calmDown, 2000);
    }
    // Kindness: a slow stroke, or Enter held down. Two seconds of it and he melts.
    function stroke(secs) {
      if (busy || Date.now() < offer) return;
      stroked += secs;
      if (stroked < 2) return;
      stroked = 0;
      clicks = 0; clearTimeout(cool); set(0);
      face.mood("happy");
      const can = tamed || stored(BEST)?.round;
      offer = Date.now() + 8000;
      speak(can ? "Okay. Want to fly? Click me." : pick(["Mm.", "Fine. That is nice.", "Do not stop."]), "happy");
      if (!can) offer = Date.now() + 2500;
      setTimeout(() => { if (!busy) face.mood(rest()); }, can ? 8000 : 3500);
      flies = can;
    }
    let flies = false;
    btn.style.touchAction = "pan-y"; // sideways strokes are his, scrolling still works
    btn.addEventListener("pointermove", (e) => {
      const now = e.timeStamp, d = was && Math.hypot(e.clientX - was.x, e.clientY - was.y), dt = was ? (now - was.t) / 1000 : 1;
      if (was && dt < .012) return;
      if (dt > .35) stroked = 0; else if (d / dt > 15 && d / dt < 900) stroke(dt);
      was = { x: e.clientX, y: e.clientY, t: now };
    }, { passive: true });
    btn.addEventListener("pointerleave", () => { was = null; stroked = 0; });
    let held = 0;
    btn.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      if (!e.repeat) { held = e.timeStamp; stroked = 0; return; }
      e.preventDefault(); // a held Enter would click again and again
      stroke((e.timeStamp - held) / 1000);
      held = e.timeStamp;
    });

    function hit() {
      if (busy) return;
      stroked = 0;
      if (flies && Date.now() < offer) {
        busy = true; offer = 0;
        hush(); talk?.hide();
        return open({ color, from: btn, fly: true, done: () => { busy = false; face.mood(rest()); } });
      }
      clearTimeout(cool);
      if (!clicks && Date.now() < mellow) clicks = -6; // after a win he can take more
      clicks++;
      if (!(LEVEL[clicks] >= 5)) {
        set(LEVEL[clicks] ?? 0);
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
        talk?.hide();
        open({ color, from: btn, done: ({ won }) => {
          clicks = level = 0;
          busy = false;
          face.rage?.(0);
          if (won) { mellow = Date.now() + 600000; tamed = true; }
          setTimeout(speak, 1700, won ? "Okay. Back to work." : pick(VOICE.bye), won ? "happy" : "annoyed");
        } });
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
