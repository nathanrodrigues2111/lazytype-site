// The live demo and the faces. No network, no tracking. Only the hidden game stores its scores, in this browser.
const $ = (id) => document.getElementById(id);
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Faces: the static picture in the markup stays if the shared component is missing or throws.
function mountFace(box) {
  const img = box.querySelector("svg"), layer = document.createElement("span");
  try {
    box.append(layer);
    const f = LazyFace.mount(layer, { size: box.clientWidth });
    let size = box.clientWidth; // turning a phone changes it
    new ResizeObserver(() => { if (box.clientWidth && box.clientWidth !== size) f.resize(size = box.clientWidth); }).observe(box);
    img.remove();
    return f;
  } catch {
    layer.remove();
    return null;
  }
}
const [lineFace, demoFace, bigFace, fieldFace] = [...document.querySelectorAll("[data-face]")].map(mountFace);
const faces = [lineFace, demoFace, bigFace, fieldFace].filter(Boolean);

// The first screen: a real text box at headline size. Wrong words hang from one corner like a loose sign;
// fixing them sends every letter to its right place on springs. Only transforms change per frame, and the loop
// stops as soon as everything is at rest.
{
  const ta = $("line-text"), line = $("line"), box = $("live"), fix = $("line-fix"), low = $("cap-g");
  const { find, apply } = DemoRules, MESS = ta.value, NAME = low.innerHTML;
  const touch = matchMedia("(pointer: coarse)").matches;
  let words = [], chars = [], falling = [], hits = [], frame = 0, last = 0, clean = false, editing = false, size = 1, pause, spots = null, tilt = 0;

  const clampTo = (v, most) => Math.max(-most, Math.min(most, v));
  const parts = (cls, text) => { const s = document.createElement("span"); s.className = cls; if (text) s.textContent = text; return s; };

  // Rebuilds the line. Each letter is its own box, so it can travel; each wrong word is a pendulum around its letters.
  function build(swing = false) {
    const text = ta.value, old = new Map(words.map((w) => [w.key, w]));
    const out = [];
    words = []; chars = []; spots = null;
    for (const m of text.matchAll(/\s+|\S+/g)) {
      if (/\s/.test(m[0])) { out.push(m[0]); continue; }
      const t = parts("t");
      let w = null;
      [...m[0]].forEach((ch, i) => {
        const at = m.index + i, h = hits.find((x) => at >= x.at && at < x.end);
        if (h && w?.h !== h) {
          const right = words.length % 4 === 1 || words.length % 4 === 2, key = h.orig + words.length;
          w = { h, key, el: parts(`w ${h.spell ? "" : "g"} ${right ? "r" : ""}`), from: at, a: 0, v: 0 };
          w.rest = (right ? -1 : 1) * (m[0].length < 4 ? 11 : 7 + (words.length % 3) * .7);
          w.a = old.get(key)?.a ?? (swing || !still ? 0 : w.rest);
          w.v = old.get(key)?.v ?? 0;
          words.push(w);
          t.append(w.el);
        } else if (!h) w = null;
        if (w) w.to = at + 1;
        const c = { ch, at, w, el: parts("c", ch), x: 0, y: 0, r: 0, s: 1, vx: 0, vy: 0, vr: 0, vs: 0, wait: 0, rest: true };
        chars.push(c);
        (w ? w.el : t).append(c.el);
      });
      out.push(t);
    }
    line.replaceChildren(...out, "\n");
    if (still) for (const w of words) w.a = w.rest;
    paint();
  }

  // Long text gets smaller until it fits the space the headline had.
  function fit() {
    const room = line.parentElement.clientWidth, tall = parseFloat(getComputedStyle(line.parentElement).minHeight) * 1.03;
    for (const k of [1, .84, .7, .58, .48, .4]) {
      if (k !== size) line.parentElement.style.setProperty("--k", size = k); // an unchanged value would still cost a layout
      if (line.scrollWidth <= room + 2 && line.offsetHeight <= tall) break;
    }
  }

  function paint() {
    for (const w of words) w.el.style.transform = `rotate(${w.a.toFixed(3)}deg)`;
    for (const c of chars) if (!c.rest || c.el.style.transform) c.el.style.transform = c.rest ? "" : `translate(${c.x.toFixed(2)}px,${c.y.toFixed(2)}px) rotate(${c.r.toFixed(2)}deg) scale(${c.s.toFixed(3)})`;
  }

  const inWord = (w) => document.activeElement === ta && ta.selectionStart >= w.from && ta.selectionStart <= w.to;

  function tick(now) {
    let dt = Math.min((now - last) / 1000, .05), busy = false;
    last = now;
    for (const w of words) w.goal = inWord(w) ? 0 : w.rest + tilt;
    for (; dt > 0; dt -= .008) {
      const h = Math.min(dt, .008);
      for (const w of words) {
        if (w.hold > 0) { w.hold -= h; continue; }
        const held = w.goal === 0;
        w.v += (-(held ? 320 : 95) * (w.a - w.goal) - (held ? 24 : 3.4) * w.v) * h;
        w.a += w.v * h;
      }
      for (const c of chars) {
        if (c.rest) continue;
        if (c.wait > 0) { c.wait -= h; continue; }
        for (const [p, v] of [["x", "vx"], ["y", "vy"], ["r", "vr"], ["s", "vs"]]) {
          c[v] += (-210 * (c[p] - (p === "s" ? 1 : 0)) - 15.5 * c[v]) * h;
          c[p] += c[v] * h;
        }
      }
      for (const f of falling) { f.vy += 3600 * h; f.y += f.vy * h; f.x += f.vx * h; f.r += f.vr * h; f.t += h; }
    }
    for (const w of words) {
      if (w.hold > 0 || Math.abs(w.v) > .15 || Math.abs(w.a - w.goal) > .04) busy = true; else { w.a = w.goal; w.v = 0; }
    }
    for (const c of chars) {
      if (c.rest) continue;
      if (c.wait <= 0 && Math.abs(c.x) + Math.abs(c.y) + Math.abs(c.r) < .25 && Math.abs(c.vx) + Math.abs(c.vy) + Math.abs(c.vr) < 6) c.rest = true;
      else busy = true;
    }
    falling = falling.filter((f) => {
      f.el.style.transform = `translate(${f.x}px,${f.y}px) rotate(${f.r}deg)`;
      f.el.style.opacity = Math.max(0, 1 - f.t * 1.5);
      if (f.t < .7) return busy = true;
      f.el.remove();
    });
    paint();
    line.classList.toggle("moving", busy);
    frame = busy ? requestAnimationFrame(tick) : 0;
  }
  const wake = () => { if (!still && !frame) { last = performance.now(); frame = requestAnimationFrame(tick); } };

  const mood = () => lineFace?.mood(!ta.value.trim() ? "idle" : !hits.length ? "happy" : hits.length < 5 ? "worried" : "grumpy");
  function label() {
    clean = !hits.length;
    low.innerHTML = clean ? "Mess it up" : NAME;
    if (!clean && touch) low.textContent = "Fix it";
    $("cap-alt").hidden = $("fix-do").hidden = clean;
    fix.setAttribute("aria-label", clean ? "Mess it up" : "Fix every mistake, Alt G");
  }

  // Swaps the text and lets every letter fly from where it was to where it belongs.
  function change(text, list) {
    const base = box.getBoundingClientRect();
    const was = chars.map((c) => {
      const r = c.el.getBoundingClientRect();
      return { ch: c.ch, at: c.at, cx: r.left + r.width / 2, cy: r.top + r.height / 2, r: (c.w?.a ?? 0) + c.r, used: false };
    });
    const size = parseFloat(getComputedStyle(line).fontSize);
    editing = true;
    let done = false;
    if (document.activeElement === ta && !touch) {
      ta.select();
      done = document.execCommand("insertText", false, text);
    }
    if (!done) ta.value = text;
    editing = false;
    // Which stretch of the old text each stretch of the new text came from.
    let shift = 0;
    const spans = list.map((h) => { const s = { from: h.at + shift, to: h.at + shift + h.fix.length, h }; shift += h.fix.length - (h.end - h.at); return s; });
    hits = find(text);
    build(true);
    fit();
    if (!still) {
      const now = chars.map((c) => c.el.getBoundingClientRect());
      chars.forEach((c, i) => {
        const s = spans.find((x) => c.at >= x.from && c.at < x.to);
        let off = 0;
        for (const x of spans) if (x.to <= c.at) off += x.h.fix.length - (x.h.end - x.h.at);
        const from = s ? was.find((o) => !o.used && o.at >= s.h.at && o.at < s.h.end && o.ch.toLowerCase() === c.ch.toLowerCase()) : was.find((o) => o.at === c.at - off);
        c.rest = false;
        c.wait = (now[i].left - base.left) / base.width * .16;
        if (from) {
          from.used = true;
          c.x = from.cx - now[i].left - now[i].width / 2;
          c.y = from.cy - now[i].top - now[i].height / 2;
          c.r = from.r;
          if (s) { c.vy = -size * 5; c.vr = (i % 2 ? 1 : -1) * 160; }
        } else { c.y = -size * .9; c.s = 0; c.r = i % 2 ? 40 : -40; }
      });
      for (const o of was.filter((x) => !x.used && /\S/.test(x.ch))) {
        const el = parts("fall", o.ch);
        el.style.cssText = `font:600 ${size}px/1.12 var(--font);opacity:1`;
        box.append(el);
        falling.push({ el, x: o.cx - base.left - el.offsetWidth / 2, y: o.cy - base.top - el.offsetHeight / 2, r: o.r, vx: 90 - Math.random() * 180, vy: -size * 4, vr: 200 - Math.random() * 400, t: 0 });
      }
      paint();
      wake();
    }
    mood();
    label();
  }

  function fixAll() {
    const list = find(ta.value);
    if (!list.length) return;
    change(apply(ta.value, list), list);
    lineFace?.poke();
    $("line-status").textContent = `${list.length} fixed: ${ta.value}`;
  }
  function mess() {
    const good = apply(MESS, find(MESS));
    // From the known headline the letters can trade places back; from anything else it just resets.
    const back = ta.value === good ? find(MESS).map((h) => ({ at: h.at, end: h.at + h.fix.length, fix: h.orig })) : [];
    let shift = 0;
    for (const [i, h] of find(MESS).entries()) if (back[i]) { back[i].at += shift; back[i].end += shift; shift += h.fix.length - h.orig.length; }
    change(MESS, back);
  }

  function watchCaret() {
    const c = chars.find((x) => x.at === ta.selectionStart - 1) ?? chars[0], r = c?.el.getBoundingClientRect();
    if (r && !still) lineFace?.look(r.right, r.top + r.height / 2);
    wake();
  }

  ta.addEventListener("input", () => {
    if (editing) return;
    clearTimeout(pause);
    const caret = ta.selectionStart;
    hits = find(ta.value).filter((h) => h.end < caret || h.at >= caret);
    build(); fit(); label(); watchCaret();
    lineFace?.mood("sleepy");
    pause = setTimeout(() => { hits = find(ta.value); build(); label(); mood(); wake(); }, 700);
  });
  document.addEventListener("selectionchange", () => { if (document.activeElement === ta && !editing) watchCaret(); });
  ta.addEventListener("blur", wake);

  // Brushing past a loose word makes it swing. A click fixes just that word.
  let px = 0, sy = scrollY;
  if (!still) addEventListener("scroll", () => { // scrolling shakes the page they hang on
    const d = clampTo(scrollY - sy, 60);
    sy = scrollY;
    if (sy > innerHeight || !words.length) return;
    for (const w of words) if (Math.abs(w.v) < 70) w.v += d * (w.rest > 0 ? .55 : -.55);
    wake();
  }, { passive: true });
  const over = (e) => words.find((w) => { const r = w.el.getBoundingClientRect(); return e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom; });
  ta.addEventListener("pointermove", (e) => {
    const w = words.length && over(e), d = clampTo(e.clientX - px, 40);
    px = e.clientX;
    ta.style.cursor = w ? "pointer" : "";
    if (w && Math.abs(w.v) < 55) w.v += d * (w.rest > 0 ? -1.6 : 1.6);
    // Letters make way for the pointer. Their places are read once and kept until the line changes.
    spots ??= chars.map((c) => { const r = c.el.getBoundingClientRect(); return [r.left + r.width / 2 + scrollX - c.x, r.top + r.height / 2 + scrollY - c.y]; });
    const reach = parseFloat(getComputedStyle(line).fontSize) * .55, speed = Math.min(30, Math.hypot(e.movementX, e.movementY));
    chars.forEach((c, i) => {
      const x = spots[i][0] - e.pageX, y = spots[i][1] - e.pageY, far = Math.hypot(x, y);
      if (far > reach || !speed) return;
      const push = (1 - far / reach) * speed * reach * .16;
      c.vx += x / (far || 1) * push; c.vy += y / (far || 1) * push; c.vr += (x > 0 ? 1 : -1) * push * .12;
      c.rest = false;
    });
    wake();
  }, { passive: true });
  // A finger: letters jump away from where it lands, and the words lean with the phone where that needs no permission.
  ta.addEventListener("pointerdown", (e) => {
    if (still || e.pointerType === "mouse") return;
    px = e.clientX;
    const size = parseFloat(getComputedStyle(line).fontSize);
    for (const c of chars) {
      const r = c.el.getBoundingClientRect(), x = r.left + r.width / 2 - e.clientX, y = r.top + r.height / 2 - e.clientY, far = Math.hypot(x, y), near = 1 - far / (size * 1.6);
      if (near <= 0) continue;
      c.vx += x / (far || 1) * near * size * 5; c.vy -= near * size * 7; c.vr += (x > 0 ? 1 : -1) * near * 170;
      c.rest = false; c.wait = 0;
    }
    for (const w of words) if (Math.abs(w.v) < 60) w.v += w.rest > 0 ? 36 : -36;
    wake();
  }, { passive: true });
  if (!still && touch && typeof DeviceOrientationEvent !== "undefined" && !DeviceOrientationEvent.requestPermission) addEventListener("deviceorientation", (e) => {
    const lean = clampTo((screen.orientation?.angle ? e.beta : e.gamma) ?? 0, 30) * .28;
    if (Math.abs(lean - tilt) < .5 || scrollY > innerHeight) return; // only real movement wakes anything
    tilt = lean;
    wake();
  });
  ta.addEventListener("click", (e) => {
    const w = over(e);
    if (!w) return;
    const at = w.h.at + w.h.fix.length;
    change(apply(ta.value, [w.h]), [w.h]);
    if (document.activeElement === ta) ta.setSelectionRange(at, at);
  });

  fix.addEventListener("click", () => (clean ? mess() : fixAll()));
  // The real shortcut works anywhere on the first screen.
  const caps = (e, on) => {
    if (e.key === "Alt") $("cap-alt").classList.toggle("down", on);
    if (e.code === "KeyG" || !on) low.classList.toggle("down", on && e.altKey);
  };
  document.addEventListener("keydown", (e) => {
    if (scrollY > innerHeight * .6 || $("demo").contains(e.target)) return;
    caps(e, true);
    if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === "KeyG" && !e.repeat) { e.preventDefault(); fixAll(); }
  });
  document.addEventListener("keyup", (e) => caps(e, false));
  addEventListener("blur", () => { low.classList.remove("down"); $("cap-alt").classList.remove("down"); });
  if (/Mac|iPhone|iPad/.test(navigator.platform)) $("cap-alt").textContent = "\u2325";

  hits = find(ta.value);
  build();
  fit();
  if (!still) {
    // They are painted level, then lose their grip one after another and swing out.
    words.forEach((w, i) => { w.hold = .35 + i * .22; });
    wake();
  }
  addEventListener("resize", () => { spots = null; fit(); });
  mood();
  label();
}

{
  const ta = $("demo-text"), mirror = $("mirror"), stage = $("stage"), card = $("card"), menu = $("menu"), btn = $("lt-btn");
  const count = $("count"), toast = $("toast"), undo = $("undo");
  const touch = matchMedia("(pointer: coarse)").matches;
  const { find, apply, next, isSample, SAMPLE, TONES } = DemoRules;
  const key = (h) => h.orig + ">" + h.fix;
  let hits = [], active = null, ghost = "", flash = [], tone = "standard", before = null;
  let drawn = new Set(), ignored = new Set(), seen = new Set(), timers = [], playing = 0, editing = false, busy = false, pinned = false;

  const later = (fn, ms) => timers.push(setTimeout(fn, ms));
  const calm = () => { timers.forEach(clearTimeout); timers = []; };
  const mood = (m) => demoFace?.mood(m);

  // A fix lands the way the headline's does: letters for a word, whole words for a rewrite.
  function land(s) {
    const long = s.textContent.length > 24;
    let i = 0;
    s.replaceChildren(...s.textContent.split(/(\s+)/).map((word) => {
      if (!word.trim()) return word;
      const w = document.createElement("span");
      w.style.cssText = "display:inline-block;white-space:nowrap";
      for (const bit of long ? [word] : word) {
        const c = document.createElement("span");
        c.style.display = "inline-block";
        c.textContent = bit;
        const side = i % 2 ? 1 : -1;
        c.animate([{ transform: `translateY(${side * .6}em) rotate(${side * (long ? 4 : 18)}deg)` }, { transform: `translateY(${side * -.07}em)`, offset: .55 }, {}], { duration: 460, delay: i++ * (long ? 12 : 18), easing: "ease-out", fill: "backwards" });
        w.append(c);
      }
      return w;
    }));
  }

  function draw() {
    const text = ta.value, parts = [], fresh = [], keep = new Set();
    let at = 0;
    const marks = [...hits.map((h) => ({ from: h.at, to: h.end, cls: `u ${h.spell ? "s" : "g"}${h === active ? " on" : ""}`, h })), ...flash]
      .sort((a, b) => a.from - b.from);
    for (const m of marks) {
      if (m.from < at) continue;
      parts.push(text.slice(at, m.from));
      const s = document.createElement("span");
      s.className = m.cls;
      s.textContent = text.slice(m.from, m.to);
      if (m.h) { const id = key(m.h) + m.from; keep.add(id); if (!still && !drawn.has(id)) fresh.push(s); }
      else if (m.lands) land(s);
      if (m.h) m.h.el = s;
      parts.push(s);
      at = m.to;
    }
    parts.push(text.slice(at));
    if (ghost) {
      const g = document.createElement("span");
      g.className = "ghost";
      g.textContent = ghost;
      parts.push(g);
    }
    mirror.replaceChildren(...parts, "\n"); // the newline keeps the height right when the text ends in one
    drawn = keep;
    for (const s of fresh) if (s.getClientRects().length === 1) s.classList.add("new");
    if (+count.textContent !== hits.length && hits.length && !still) count.animate([{ transform: "scale(1.5)" }, { transform: "scale(.92)", offset: .5 }, {}], { duration: 320, easing: "ease-out" });
    count.textContent = hits.length;
    count.hidden = !hits.length;
    btn.setAttribute("aria-label", hits.length ? `LazyType menu, ${hits.length} ${hits.length === 1 ? "issue" : "issues"}` : "LazyType menu");
  }

  const live = () => find(ta.value).filter((h) => !ignored.has(key(h)));
  const closeCard = () => { pinned = false; if (!card.hidden || active) { card.hidden = true; active = null; draw(); } };
  const closeMenu = () => { menu.hidden = true; btn.setAttribute("aria-expanded", "false"); };

  function settle() {
    hits = live();
    seen = new Set(hits.map(key));
    const end = ta.selectionStart === ta.value.length && ta.selectionEnd === ta.value.length;
    ghost = end && !hits.some((h) => h.end >= ta.value.length - 1) ? next(ta.value) : "";
    mood(!ta.value.trim() ? "idle" : !hits.length ? "happy" : hits.length < 5 ? "worried" : "grumpy");
    draw();
  }

  // While typing: known typos show as soon as the word is finished, grammar waits for a pause. Same order as the product.
  function typed() {
    calm();
    closeMenu();
    pinned = false; card.hidden = true; active = null; ghost = ""; flash = [];
    const caret = ta.selectionStart;
    hits = live().filter((h) => h.end < caret ? h.spell || seen.has(key(h)) : h.at >= caret && seen.has(key(h)));
    mood("sleepy");
    draw();
    later(() => mood("thinking"), 650);
    later(settle, 1000);
  }

  // Edits go through the browser's own typing path where possible, so Ctrl+Z works.
  function edit(from, to, text, marks = []) {
    before = ta.value;
    editing = true;
    let done = false;
    if (!touch && (stage.contains(document.activeElement) && document.activeElement !== undo)) {
      ta.focus({ preventScroll: true });
      ta.setSelectionRange(from, to);
      done = document.execCommand("insertText", false, text);
    }
    if (!done) ta.setRangeText(text, from, to, "end");
    editing = false;
    calm();
    pinned = false; card.hidden = true; active = null; ghost = "";
    flash = marks.map((m) => ({ ...m, cls: "fixed", lands: !still }));
    settle();
    for (const m of flash) m.lands = false;
    later(() => { flash = []; draw(); }, 1400);
  }

  function say(text, canUndo) {
    $("toast-text").textContent = text;
    undo.hidden = !canUndo;
    toast.classList.add("in");
    clearTimeout(say.t);
    say.t = setTimeout(() => toast.classList.remove("in"), 4500);
  }

  function applyOne(h) {
    edit(h.at, h.end, h.fix, [{ from: h.at, to: h.at + h.fix.length }]);
  }

  function fixAll() {
    const list = live();
    if (!list.length) return say("Nothing to fix");
    let shift = 0;
    const marks = list.map((h) => {
      const from = h.at + shift;
      shift += h.fix.length - (h.end - h.at);
      return { from, to: from + h.fix.length };
    });
    edit(0, ta.value.length, apply(ta.value, list), marks);
    say(`${list.length} fixed`, true);
  }

  async function rewrite(t = tone) {
    if (busy) return;
    setTone(t);
    closeCard();
    if (!isSample(ta.value)) return say("This demo can only rewrite its sample message. Press Start over to get it back.");
    busy = true;
    calm();
    mood("thinking");
    const was = ta.value;
    await wait(still ? 0 : 700);
    busy = false;
    if (ta.value !== was) return;
    const out = TONES[t];
    edit(0, was.length, out, [{ from: 0, to: out.length }]);
    say(`Rewritten: ${t}`, true);
  }

  function setTone(t) {
    tone = t;
    for (const b of menu.querySelectorAll("[data-tone]")) b.setAttribute("aria-checked", b.dataset.tone === t);
  }

  function openCard(h, kb) {
    closeMenu();
    active = h;
    draw();
    const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text });
    const chip = el("button", "chip", h.fix), swap = el("div", "swap", ""), end = el("div", "end", ""), ign = el("button", "", "Ignore");
    chip.type = ign.type = "button";
    chip.setAttribute("aria-label", `Replace ${h.orig} with ${h.fix}`);
    swap.append(el("s", "", h.orig), "\u2192", chip);
    end.append(ign);
    card.replaceChildren(el("div", `cat ${h.spell ? "s" : ""}`, h.spell ? "Spelling" : "Grammar"), swap, el("div", "why", h.message), end);
    chip.onclick = () => applyOne(h);
    ign.onclick = () => { ignored.add(key(h)); pinned = false; card.hidden = true; active = null; if (!touch) ta.focus({ preventScroll: true }); settle(); };
    card.hidden = false;
    const s = stage.getBoundingClientRect(), r = h.el.getClientRects()[0];
    card.style.left = `${Math.max(12, Math.min(r.left - s.left - 14, s.width - card.offsetWidth - 12))}px`;
    const below = r.bottom - s.top + 8, above = r.top - s.top - card.offsetHeight - 8;
    card.style.top = `${below + card.offsetHeight > s.height - 66 && above > 0 ? above : below}px`; // never over the LazyType button
    pinned = kb;
    if (kb) chip.focus({ preventScroll: true });
  }

  function step(dir) {
    const list = hits.length ? hits : (settle(), hits);
    if (!list.length) return say("Nothing to fix");
    const at = active ? list.indexOf(active) : dir > 0 ? list.findIndex((h) => h.end > ta.selectionStart) - 1 : list.length;
    openCard(list[(at + dir + list.length) % list.length], true);
  }

  function openMenu() {
    closeCard();
    menu.hidden = false;
    btn.setAttribute("aria-expanded", "true");
    menu.querySelector("button").focus({ preventScroll: true });
  }

  function reset() {
    ignored = new Set();
    edit(0, ta.value.length, SAMPLE);
    toast.classList.remove("in");
    if (!touch) ta.setSelectionRange(0, 0);
    settle();
  }

  // The opening: types the sample once, opens one card and stops. Any touch of the demo ends it.
  function finish() {
    if (!playing) return;
    playing = 0;
    ta.value = SAMPLE;
    settle();
  }
  async function play() {
    const run = playing = 1;
    ta.value = "";
    draw();
    mood("sleepy");
    for (let i = 1; i <= SAMPLE.length; i += 2) {
      if (playing !== run) return;
      ta.value = SAMPLE.slice(0, i);
      hits = live().filter((h) => h.end < i - 1 && (h.spell || h.end < i - 14));
      draw();
      await wait(34);
    }
    if (playing !== run) return;
    ta.value = SAMPLE;
    mood("thinking");
    draw();
    await wait(450);
    if (playing !== run) return;
    playing = 0;
    settle();
    openCard(hits.find((h) => h.orig === "dont"), false);
    pinned = true;
  }

  const act = { fix: fixAll, next: () => step(1), prev: () => step(-1), rewrite: () => rewrite(), reset };

  for (const type of ["pointerdown", "keydown", "focusin"]) $("demo").addEventListener(type, finish, true);
  ta.addEventListener("input", () => { if (!editing) typed(); });
  ta.addEventListener("blur", () => { if (ghost) { ghost = ""; draw(); } });
  document.addEventListener("selectionchange", () => {
    if (ghost && document.activeElement === ta && ta.selectionStart !== ta.value.length) { ghost = ""; draw(); }
  });

  // The text box is on top of the marks, so find the mark under the pointer by position, as the product does.
  const under = (e) => hits.find((h) => [...(h.el?.getClientRects() ?? [])].some((r) => e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom));
  let hover;
  ta.addEventListener("pointermove", (e) => {
    if (e.pointerType !== "mouse" || playing || !menu.hidden || e.buttons) return;
    const h = under(e);
    ta.style.cursor = h ? "pointer" : "";
    if (h === active && h) return clearTimeout(hover);
    clearTimeout(hover);
    if (h) hover = setTimeout(() => hits.includes(h) && openCard(h, false), 110);
    else if (active && !pinned) hover = setTimeout(closeCard, 260);
  });
  ta.addEventListener("pointerleave", () => { clearTimeout(hover); if (!pinned) hover = setTimeout(closeCard, 260); });
  card.addEventListener("pointerenter", () => clearTimeout(hover));
  card.addEventListener("pointerleave", () => { if (!pinned) hover = setTimeout(closeCard, 260); });
  ta.addEventListener("click", (e) => {
    const g = ghost && mirror.querySelector(".ghost"), end = ta.value.length;
    if (g && [...g.getClientRects()].some((r) => e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom)) return edit(end, end, ghost);
    const h = under(e); h ? openCard(h, false) : closeCard();
  });
  document.addEventListener("pointerdown", (e) => { if (!stage.contains(e.target)) { closeCard(); closeMenu(); } });

  stage.addEventListener("keydown", (e) => {
    if (e.altKey && !e.ctrlKey && !e.metaKey) {
      const run = { KeyG: fixAll, KeyR: () => rewrite(), KeyN: () => step(1), KeyP: () => step(-1), KeyM: openMenu }[e.code];
      if (run) { e.preventDefault(); closeMenu(); run(); }
      return;
    }
    if (e.key === "Escape") {
      const open = !card.hidden || !menu.hidden, inside = card.contains(e.target) || menu.contains(e.target);
      closeCard(); closeMenu();
      if (ghost) { ghost = ""; draw(); }
      if (open && inside) ta.focus({ preventScroll: true });
    } else if (e.key === "Tab" && !e.shiftKey && e.target === ta && ghost) {
      e.preventDefault();
      const end = ta.value.length;
      edit(end, end, ghost);
    } else if (menu.contains(e.target) && /^(Arrow(Up|Down)|Home|End)$/.test(e.key)) {
      e.preventDefault();
      const all = [...menu.querySelectorAll("button")], i = all.indexOf(e.target);
      all[{ ArrowDown: (i + 1) % all.length, ArrowUp: (i - 1 + all.length) % all.length, Home: 0, End: all.length - 1 }[e.key]].focus();
    }
  });
  stage.addEventListener("focusout", (e) => { if (e.relatedTarget && !stage.contains(e.relatedTarget)) { closeCard(); closeMenu(); } });
  btn.addEventListener("click", () => (menu.hidden ? openMenu() : closeMenu()));
  $("demo").addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (b.dataset.tone) setTone(b.dataset.tone);
    if (b.dataset.do) { closeMenu(); act[b.dataset.do](); }
    if (b.dataset.rewrite) rewrite(b.dataset.rewrite);
  });
  undo.addEventListener("click", () => { toast.classList.remove("in"); edit(0, ta.value.length, before); });
  ta.value = SAMPLE;
  settle();
  if (!still) new IntersectionObserver(([e], io) => { if (e.isIntersecting) { io.disconnect(); if (ta.value === SAMPLE && document.activeElement !== ta) play(); } }, { threshold: .6 }).observe(stage);
}

// The large face: follows the pointer, reacts to a click, wears any mood and accent.
if (bigFace) {
  $("face-ctl").hidden = false;
  let frame;
  if (!still) addEventListener("pointermove", (e) => {
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => faces.forEach((f) => f.look(e.clientX, e.clientY)));
  }, { passive: true });

  // Poking and stroking him: game.js has the temper and the games, bubble.js his voice. They load when someone first
  // reaches for him, so the page does not pay for them.
  let ink = LazyFace.DEFAULT_COLOR, extras;
  const load = (src) => new Promise((ok, no) => {
    const s = document.createElement("script");
    s.onload = ok;
    s.onerror = () => { s.remove(); no(); };
    s.src = src;
    document.head.append(s);
  });
  for (const [id, face] of [["hero-face", lineFace], ["big-face", bigFace]]) {
    const btn = $(id);
    let ready = false;
    const reach = () => (extras ??= load("assets/bubble.js?v=2612231351").catch(() => {}).then(() => load("assets/game.js?v=2612231351"))).then(() => {
      if (ready) return;
      ready = true;
      face.handle = LazyGame.attach(face, { color: () => ink, button: btn, rest: () => (face === bigFace ? $("face-ctl").querySelector("[aria-pressed=true][data-mood]")?.dataset.mood : null) ?? "idle", holds: true });
    }).catch(() => { extras = null; });
    for (const type of ["pointerenter", "focus"]) btn.addEventListener(type, reach);
    btn.addEventListener("click", () => { if (!ready) reach().then(() => (ready ? face.handle.hit() : face.poke())); });
    // A refresh in the middle of the game: he is still there. If he cannot load, the page simply shows.
    if (face === bigFace && window.lazyHeld) reach().then(() => (ready ? face.handle.back(window.lazyHeld) : sessionStorage.removeItem("lazytype-held"))).catch(() => {}).then(() => document.documentElement.classList.remove("held"));
  }

  const press = (group, on) => group.forEach((b) => b.setAttribute("aria-pressed", b === on));
  const moods = [...$("face-ctl").querySelectorAll("[data-mood]")];
  for (const b of moods) b.addEventListener("click", () => {
    const off = b.getAttribute("aria-pressed") === "true";
    press(moods, off ? null : b);
    bigFace.mood(off ? "idle" : b.dataset.mood);
  });

  // Text on the accent is black or white, whichever reads better.
  const lum = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [.2126, .7152, .0722][i], 0);
  const swatches = (LazyFace.COLORS ?? []).map(({ name, value }) => {
    const b = document.createElement("button");
    b.type = "button";
    b.title = name;
    b.setAttribute("aria-label", name);
    b.style.setProperty("--c", value);
    b.addEventListener("click", () => {
      press(swatches, b);
      ink = value;
      faces.forEach((f) => f.setColor(value));
      const ui = name === "Blue" ? "#006fee" : value, root = document.documentElement.style;
      root.setProperty("--lt", ui);
      root.setProperty("--lt-on", name === "Blue" || 1.05 / (lum(ui) + .05) >= 4.5 ? "#fff" : "#000");
    });
    return b;
  });
  press(swatches, swatches[0]);
  $("swatches").append(...swatches);
}

// The rest of the page comes alive once someone scrolls to it, so the first screen does not pay for it.
if (!still) addEventListener("scroll", () => {
  const s = document.createElement("script");
  s.src = "assets/scenes.js?v=2612231351";
  document.head.append(s);
}, { once: true, passive: true });

// Offline use, the Install key and the Play shortcut: only once the page has nothing better to do.
{
  const later = () => {
    const s = document.createElement("script");
    s.src = "assets/app.js?v=2612231351";
    document.head.append(s);
  };
  addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); window.lazyOffer = e; dispatchEvent(new Event("lazyoffer")); }); // the browser may ask before app.js is here
  if (/[?&]play\b/.test(location.search)) later();
  else addEventListener("load", () => (window.requestIdleCallback ? requestIdleCallback(later, { timeout: 5000 }) : setTimeout(later, 2500)));
}
