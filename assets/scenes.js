// What the product does, acted out once per section. Loaded on the first scroll and never under reduced motion.
// The page is complete without it: every scene starts from, and returns to, what the HTML already shows.
// One spring for everything, and only transform and opacity move.
{
  const spring = (() => { // damped spring, sampled once, as a CSS easing
    const pts = [];
    for (let i = 0; i <= 40; i++) { const t = i / 40, z = .5, w = 13, d = w * Math.sqrt(1 - z * z); pts.push((1 - Math.exp(-z * w * t) * (Math.cos(d * t) + z * w / d * Math.sin(d * t))).toFixed(3)); }
    const css = `linear(${pts.join()})`;
    return CSS.supports("transition-timing-function", css) ? css : "cubic-bezier(.3, 1.5, .5, 1)";
  })();
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const move = (el, from, to = {}, o = {}) => el.animate([from, to], { duration: 800, easing: spring, fill: "backwards", ...o });
  const pop = (el, delay = 0, from = "scale(.8) translateY(-6px)") => move(el, { transform: from }, {}, { delay }) && el.animate([{ opacity: 0 }, {}], { duration: 120, delay, fill: "backwards" });
  const press = (el, depth = 4) => el.animate([{}, { transform: `translateY(${depth}px) scale(.96)`, offset: .3 }, {}], { duration: 380, easing: "ease-out" });
  const box = (el) => el.getBoundingClientRect();
  const el = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls, textContent: text ?? "" });

  // Splits text into letters. Words stay whole, so no line breaks move.
  function letters(node, text) {
    const out = [], was = node.textContent;
    node.replaceChildren(...(text ?? was).split(/(\s+)/).map((word) => {
      if (!word.trim()) return word;
      const w = el("span");
      w.style.cssText = "display:inline-block;white-space:nowrap";
      for (const ch of word) { const c = el("span", "", ch); c.style.display = "inline-block"; w.append(c); out.push(c); }
      return w;
    }));
    return out;
  }
  // The headline's move, small: letters drop into place one after another.
  function land(node, text) {
    letters(node, text).forEach((c, i) => {
      move(c, { transform: `translateY(${i % 2 ? .55 : -.55}em) rotate(${i % 2 ? 16 : -16}deg)` }, {}, { delay: i * 16, duration: 620 });
    });
    setTimeout(() => { node.textContent = text ?? node.textContent; }, 1300);
  }
  // Types what is already there. Returns how long it takes.
  function type(node, pace = 42) {
    const parts = [...node.childNodes].filter((n) => n.nodeType === 3 || n.matches?.(".u"));
    let i = 0;
    const undo = [];
    for (const n of parts) {
      let host = n;
      if (n.nodeType === 3) { host = el("span", "", n.data); n.replaceWith(host); }
      const text = host.textContent;
      for (const c of letters(host)) c.animate([{ opacity: 0 }, { opacity: 0 }], { duration: i++ * pace, fill: "none" });
      undo.push(() => { if (n.nodeType === 3) host.replaceWith(text); else host.textContent = text; });
    }
    setTimeout(() => undo.forEach((f) => f()), i * pace + 30);
    return i * pace;
  }

  // A scene runs while it is on screen. rest() is where it can stop: off screen, in a hidden tab or paused.
  const small = matchMedia("(max-width: 640px), (max-height: 480px)").matches;
  let held = false;
  const wakers = new Set(), wake = () => { for (const f of wakers) f(); };
  document.addEventListener("visibilitychange", wake);
  function scene(root, play, { loop = 0, threshold = .55 } = {}) {
    let seen = false, live = false;
    const free = () => seen && !held && !document.hidden;
    const rest = async (ms) => {
      await new Promise((r) => setTimeout(r, ms));
      while (!free()) await new Promise((r) => { const f = () => { if (free()) { wakers.delete(f); r(); } }; wakers.add(f); });
    };
    new IntersectionObserver(async ([e]) => {
      seen = e.isIntersecting;
      wake();
      if (!seen || live) return;
      live = true;
      do { await rest(0); await play(rest); await rest(loop); } while (loop);
      setTimeout(() => { live = false; }, 6000); // plays again on a later visit
    }, small ? { rootMargin: "-30% 0px -30% 0px" } : { threshold }).observe(root); // on a phone: when it is in the middle
  }

  const holds = [];
  function hold(root) { // loops can be stopped by whoever finds them distracting
    const b = el("button", "hold");
    b.type = "button";
    b.onclick = () => { held = !held; label(); wake(); };
    root.append(b);
    holds.push(b);
    label();
  }
  function label() { for (const b of holds) { b.dataset.held = held; b.setAttribute("aria-label", held ? "Play the animations" : "Pause the animations"); b.title = held ? "Play" : "Pause"; } }

  // Headings hang from their first letter for a moment, like the words on the first screen, and swing level.
  const level = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { level.unobserve(e.target); move(e.target, { transform: "rotate(2.4deg)" }, {}, { duration: 1100 }); } });
  for (const h of qa("main h2")) { h.style.transformOrigin = "0 40%"; if (box(h).top > innerHeight) level.observe(h); }

  // Tabs: the selection slides from the old choice to the new one.
  for (const seg of qa(".seg")) {
    const thumb = el("i", "thumb");
    let now = q("input:checked + span", seg);
    now.append(thumb);
    seg.classList.add("slides");
    seg.addEventListener("change", (e) => {
      const a = box(now);
      now = e.target.nextElementSibling;
      const b = box(now);
      now.append(thumb);
      move(thumb, { transform: `translateX(${a.left - b.left}px) scaleX(${a.width / b.width})` }, { transform: "none" }, { duration: 620 });
    });
  }
  q("#swatches")?.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) move(b, { transform: "scale(.7)" }); });

  // Learning. By hand the first time, at once the second, and then the word goes to the other browser.
  {
    const [first, again] = qa(".time"), mini = q(".mini", first), chip = q("b", mini), a = q(".input", first), b = q(".input", again), phrase = q(".phrase", again), kbd = q("kbd", phrase), ghost = q(".ghost", phrase);
    const route = q(".route"), nodes = qa(".node", route);
    const mark = (u) => { u.classList.remove("bare"); u.classList.add("new"); };
    const store = q(".store");
    scene(small ? q(".times") : q("#learning .grid"), async (rest) => {
      const ua = q(".u", a), ub = q(".u", b);
      ua.textContent = "recieve"; ua.className = "u bare"; ub.className = "u bare";
      for (const x of [mini, phrase]) x.style.opacity = 0;
      const time = type(a);
      b.style.opacity = .35;
      await rest(time + 700); // a pause, as when the Worker is asked
      mark(ua); ua.classList.add("s");
      await rest(450);
      mini.style.opacity = ""; pop(mini);
      await rest(1000);
      press(chip, 2);
      await rest(180);
      ua.className = "u bare"; land(ua, "receive");
      await rest(1300);
      b.style.opacity = "";
      const two = type(b);
      await rest(14 * 42); // the moment the word is finished
      mark(ub); ub.classList.add("s");
      press(b, 1);
      await rest(two - 14 * 42 + 500);
      phrase.style.opacity = ""; pop(phrase);
      ghost.animate([{ opacity: 0 }, {}], { duration: 260, delay: 250, fill: "backwards" });
      await rest(900);
      press(kbd, 2);
      ghost.classList.add("taken");
      await rest(900);
      if (small) { /* its own scene, below */ }
      else if (q("#learn-both").checked) await travel(rest);
      else if (q("#learn-local").checked) press(nodes[0], 3);
      await rest(2600);
      ghost.classList.remove("taken");
      ua.className = "u s"; ua.textContent = "recieve"; ub.className = "u s";
    }, { loop: 2500, threshold: .4 });

    if (small) scene(store, async (rest) => { await rest(500); if (q("#learn-both").checked) await travel(rest); else if (q("#learn-local").checked) press(nodes[0], 3); }, { loop: 4200 });
    async function travel(rest) {
      const word = el("b", "parcel", "receive"), r = box(route), at = nodes.map((n) => { const s = box(q("svg", n)); return [s.left + s.width / 2 - r.left, s.top - r.top - 22]; });
      route.append(word);
      const w = word.offsetWidth / 2, h = word.offsetHeight / 2, to = (i, s = 1) => `translate(${at[i][0] - w}px, ${at[i][1] - h}px) scale(${s})`;
      word.style.transform = to(0);
      move(word, { transform: to(0, .3) }, { transform: to(0) }, { duration: 500 });
      press(nodes[0], 3);
      await rest(600);
      for (const i of [1, 2]) {
        word.style.transform = to(i);
        word.animate([{ transform: to(i - 1) }, { transform: to(i) }], { duration: 620, easing: "cubic-bezier(.6, 0, .3, 1)" });
        await rest(600);
        move(nodes[i], { transform: "scale(1.12)" });
        await rest(500);
      }
      await word.animate([{}, { opacity: 0, transform: to(2, .3) }], { duration: 260, easing: "ease-in", fill: "forwards" }).finished;
      word.remove();
    }
    hold(q(".times"));
  }

  // The mascot notices company, and tries on a mood before you choose it.
  if (typeof bigFace !== "undefined" && bigFace) {
    const face = q("#big-face"), moods = qa("#face-ctl [data-mood]");
    const chosen = () => moods.find((b) => b.getAttribute("aria-pressed") === "true")?.dataset.mood ?? "idle";
    scene(q(".look"), async (rest) => {
      const r = box(face), y = r.top + r.height / 2;
      bigFace.look(r.left - 300, y); await rest(550);
      bigFace.look(r.right + 500, y - 160); await rest(700);
      bigFace.poke();
    });
    for (const b of moods) {
      b.addEventListener("pointerenter", (e) => e.pointerType === "mouse" && bigFace.mood(b.dataset.mood));
      b.addEventListener("pointerleave", (e) => e.pointerType === "mouse" && bigFace.mood(chosen()));
    }
  }

  // Desktop, then Android: never both at once.
  {
    const desk = q(".desk"), sel = q(".sel", desk), menu = q(".menu", desk), hot = q(".hot", menu), keys = qa("figcaption kbd", desk);
    const droid = q(".droid"), draft = q(".compose span", droid), bubble = q(".compose b", droid), caps = qa(".keys p span", droid), wrong = [sel.textContent, draft.textContent];
    const both = qa("#platforms .tile");
    const fix = el("i", "mini-fix", "Fix");
    q(".compose", droid).append(fix);
    scene(q("#platforms .grid"), async (rest) => {
      const near = (t) => { const r = box(t); return r.bottom > 80 && r.top < innerHeight - 80; }; // stacked on a phone: act only where someone looks
      if (near(both[0])) {
        menu.animate([{}, { opacity: 0 }], { duration: 160 });
        menu.style.opacity = 0;
        await rest(500);
        keys.forEach((k, i) => setTimeout(press, i * 90, k, 3));
        await rest(330);
        menu.style.opacity = ""; pop(menu);
        await rest(1000);
        press(hot, 2);
        await rest(260);
        menu.animate([{}, { opacity: 0, transform: "scale(.96)" }], { duration: 140, fill: "forwards" }).id = "out";
        sel.classList.add("done");
        land(sel, "Priya and I are meeting the printer at 4");
        await rest(2600);
      }
      if (near(both[1])) {
        const say = "their";
        for (const ch of say) { const c = caps.find((x) => x.textContent === ch); if (c) press(c, 3); await rest(110); }
        await rest(300);
        press(bubble, 2);
        fix.classList.add("in"); pop(fix, 0, "scale(.5) translateY(10px)");
        await rest(900);
        press(fix, 2);
        await rest(240);
        fix.classList.remove("in");
        land(draft, "On my way, be there in 5");
        await rest(2600);
      }
      for (const a of menu.getAnimations()) if (a.id === "out") a.cancel();
      pop(menu);
      sel.classList.remove("done"); sel.textContent = wrong[0]; draft.textContent = wrong[1];
    }, { loop: 3000, threshold: .3 });
    hold(q(".desk-art", desk));
  }

  // Touch: every face looks where the page is going, or where the finger is, and one small face keeps you company between sections.
  {
    const all = typeof faces === "undefined" ? [] : [...faces], coarse = matchMedia("(pointer: coarse)").matches;
    let was = scrollY, idle = 0;
    if (coarse) addEventListener("scroll", () => {
      const d = scrollY - was;
      was = scrollY;
      if (Math.abs(d) < 2) return;
      for (const f of all) f.look(innerWidth * .5, d > 0 ? innerHeight * 1.4 : -innerHeight * .4);
      clearTimeout(idle);
      idle = setTimeout(() => { for (const f of all) f.look(innerWidth * .5, innerHeight * .5); }, 420);
    }, { passive: true });
    if (coarse && small && typeof LazyFace !== "undefined") {
      const b = el("button", "buddy"), home = qa("#hero-face, #demo, .look"), seen = new Set();
      b.type = "button"; b.setAttribute("aria-label", "Say hello to the LazyType face"); b.hidden = true;
      document.body.append(b);
      const f = LazyFace.mount(b, { size: 44 });
      all.push(f);
      b.onclick = () => { f.poke(); f.mood("happy"); setTimeout(() => f.mood("idle"), 1600); };
      const io = new IntersectionObserver((es) => {
        for (const e of es) e.isIntersecting ? seen.add(e.target) : seen.delete(e.target);
        const show = !seen.size;
        if (show === !b.hidden) return;
        if (show) { b.hidden = false; move(b, { transform: "translateY(90px) rotate(-14deg)" }, {}, { duration: 900 }); f.mood("idle"); }
        else b.animate([{}, { transform: "translateY(90px)" }], { duration: 220, easing: "ease-in" }).onfinish = () => { b.hidden = seen.size > 0; };
      });
      for (const x of home) io.observe(x); // he is never on screen twice
    }
  }

  // Privacy: one sentence makes the round trip.
  {
    const path = q(".path"), icons = qa(".p-icon svg", path);
    scene(path, async (rest) => {
      const note = el("b", "parcel wrong", "there are two"), r = box(path);
      note.setAttribute("aria-hidden", "true");
      path.append(note);
      const w = note.offsetWidth, h = note.offsetHeight, tall = icons[1].getBoundingClientRect().left === icons[0].getBoundingClientRect().left;
      note.style.minWidth = `${w}px`; note.textContent = "their is two"; // sized for the longer of the two
      const at = icons.map((s) => { const b = box(s); return tall ? [r.width - w, b.top - r.top - 4] : [b.left - r.left + b.width / 2 - w / 2, b.top - r.top - h - 10]; }), to = (i, s = 1) => `translate(${Math.max(0, at[i][0])}px, ${at[i][1]}px) scale(${s})`;
      note.style.transform = to(0);
      move(note, { transform: to(0, .4) }, { transform: to(0) }, { duration: 600 });
      await rest(800);
      for (const i of [1, 2]) {
        note.style.transform = to(i);
        note.animate([{ transform: to(i - 1) }, { transform: to(i) }], { duration: 800, easing: "cubic-bezier(.6, 0, .3, 1)" });
        await rest(780);
        move(icons[i], { transform: "scale(1.14)" });
        if (i === 1) { await rest(450); note.classList.remove("wrong"); land(note, "there are two"); await rest(900); }
      }
      await rest(900);
      await note.animate([{}, { opacity: 0, transform: to(2, .4) }], { duration: 260, easing: "ease-in", fill: "forwards" }).finished;
      note.remove();
    }, { threshold: .7 });
  }
}
