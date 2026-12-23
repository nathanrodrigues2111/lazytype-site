// His speech bubble: one shape with its tail, grown out of him by springs. No styles or HTML are injected, so strict CSP is fine.
// LazyBubble.mount(container, { face, color, theme, avoid }) -> { el, shown, say(text, options), typing(), hide(), free(rect), setColor(hex), destroy() }
//   theme: "amoled" | "dark" | "light", or a function that returns one. avoid: optional function that returns DOMRects to stay off.
// say(text, { tone: "calm" | "happy" | "annoyed" | "angry" | "sleepy", level: 1 to 5 for angry, ms, side, actions }) -> false when no side has room.
//   ms: how long it stays (0: until hide()). side "auto" never covers text or controls; a named side is taken as asked.
//   actions: up to two [{ label, onclick }], buttons under the line. They do not close the bubble: call hide() or say() in onclick.
var LazyBubble = (() => {
  const NS = "http://www.w3.org/2000/svg", PAD = 13, TAIL = 9, GAP = 4;
  const OUT = { top: [0, -1], right: [1, 0], left: [-1, 0], bottom: [0, 1] };
  const CONTROLS = "a,button,input,textarea,select,summary,label,img,video,canvas,[contenteditable],[role=button],[role=textbox]";
  const clamp = (v, a, b) => Math.min(Math.max(a, v), Math.max(a, b));
  const rgb = (c, k) => `rgb(${c.map((v) => Math.round(v * k)).join()})`;
  const FONT = 'Inter,-apple-system,BlinkMacSystemFont,"Segoe UI",system-ui,sans-serif';
  let count = 0;

  // The outline. x, y, w, h: body. side: where the tail is, at c along that edge, with its tip at (tx, ty).
  function outline(x, y, w, h, side, c, tx, ty, g) {
    const upright = side === "left" || side === "right", len = upright ? h : w;
    const b = Math.min((upright ? 7.5 : 9) * g, len * .3), r = Math.max(1, Math.min(15, w / 2, h / 2, len / 2 - b));
    c = clamp(c, r + b, len - r - b);
    let d = "";
    const edges = [["bottom", x, y, 1, 0, w], ["left", x + w, y, 0, 1, h], ["top", x + w, y + h, -1, 0, w], ["right", x, y + h, 0, -1, h]]; // a bubble on his left has its tail on its own right edge
    for (const [s, ex, ey, dx, dy, n] of edges) {
      const at = (a, o) => `${(ex + dx * a + dy * o).toFixed(2)} ${(ey + dy * a - dx * o).toFixed(2)}`;
      d += `${d ? "L" : "M"}${at(r, 0)}`;
      if (s === side) {
        const m = dx + dy > 0 ? c : n - c, ta = (tx - ex) * dx + (ty - ey) * dy, to = (tx - ex) * dy - (ty - ey) * dx, q = Math.min(1.6, b / 3);
        d += `L${at(m - b, 0)}C${at(m - b * .45, 0)} ${at(ta - q * 1.6, to * .55)} ${at(ta - q, to - q)}Q${at(ta, to + q * .4)} ${at(ta + q, to - q)}C${at(ta + q * 1.6, to * .55)} ${at(m + b * .45, 0)} ${at(m + b, 0)}`;
      }
      d += `L${at(n - r, 0)}C${at(n - r * .36, 0)} ${at(n, -r * .36)} ${at(n, -r)}`;
    }
    return d + "Z";
  }

  function mount(container, { face, color, theme = "amoled", avoid } = {}) {
    const add = (parent, tag, css, svg) => {
      const n = svg ? document.createElementNS(NS, tag) : document.createElement(tag);
      n.style.cssText = css;
      return parent.appendChild(n);
    };
    const el = add(container, "div", "all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647");
    const live = add(el, "div", "all:initial;position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:pre-wrap");
    live.setAttribute("role", "status");
    live.setAttribute("aria-live", "polite");
    const view = add(el, "div", "all:initial;position:absolute;left:0;top:0;display:none;cursor:pointer;-webkit-tap-highlight-color:transparent");
    const svg = add(view, "svg", "all:initial;position:absolute;left:0;top:0;width:1px;height:1px;overflow:visible;cursor:pointer", true);
    const grad = add(add(svg, "defs", "", true), "linearGradient", "", true), id = `lazybubble-${++count}-${Math.random().toString(36).slice(2, 8)}`;
    grad.id = id;
    grad.setAttribute("gradientUnits", "userSpaceOnUse");
    const stops = [0, .5, 1].map((o) => { const s = add(grad, "stop", "", true); s.setAttribute("offset", o); return s; });
    const shape = add(svg, "path", `stroke:url(#${id});stroke-width:1px;pointer-events:auto`, true);
    const dots = [0, 1, 2].map(() => add(svg, "ellipse", "pointer-events:none;opacity:0", true));
    const words = add(view, "div", "all:initial;position:absolute;left:0;top:0;width:max-content;pointer-events:none;white-space:pre-wrap;overflow-wrap:anywhere;"
      + "text-wrap:pretty;unicode-bidi:plaintext;text-align:start;-webkit-font-smoothing:antialiased");
    words.dir = "auto";
    for (const n of [svg, words]) n.setAttribute("aria-hidden", "true"); // the words are in the status line, whole and at once
    const bar = add(view, "div", "all:initial;position:absolute;left:0;top:0;display:none;flex-wrap:wrap;gap:6px;cursor:default");
    bar.setAttribute("role", "group");

    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const s = {};
    for (const n of ["x", "y", "w", "h", "at", "grow", "wag", "dx", "dy", "melt", "bar"]) s[n] = { x: 0, v: 0, t: 0, k: 300, c: 24 };
    s.w.x = s.w.t = s.h.x = s.h.t = 1; // never divided by zero before the first words
    const go = (n, t, k, z) => { const p = s[n]; p.t = t; if (k) { p.k = k; p.c = 2 * z * Math.sqrt(k); } };
    let raf = 0, last = 0, clock = 0, open = false, gone = false, side = "top", want = "auto", part = .5, tone = "calm", spans = [], keys = [], cameFrom = null, since = 0, span = 250;
    let barTop = 0, room = 0, shake = 0, busy = false, stay = 0, hover = false, closing = 0, swap = 0, bounce = 0, watch = 0, box = null;
    const reads = () => (typeof theme === "function" ? theme() : theme) === "light";

    function paint() {
      const m = /^#[0-9a-f]{6}$/i.test(color) ? color : "#4DA3FF", light = reads();
      let c = tone === "angry" ? [255, 72, 68] : [1, 3, 5].map((i) => parseInt(m.slice(i, i + 2), 16));
      if (light && Math.min(...c) > 150) c = c.map((v) => v * .6); // a pale line would be lost on white
      if (!light && Math.max(...c) < 140) c = c.map((v) => v + (255 - v) * .45);
      stops.forEach((n, i) => { n.style.stopColor = rgb(c, light ? 1 : [1, .62, .34][i]); n.style.stopOpacity = light ? [.9, .6, .45][i] : 1; });
      shape.style.fill = light ? "#fff" : "#000";
      svg.style.filter = light ? "drop-shadow(0 3px 8px rgba(0,0,0,.16))" : "none";
      words.style.color = light ? "#111" : "#fff";
      for (const n of dots) n.style.fill = rgb(c, 1);
      let a = [1, 3, 5].map((i) => parseInt(m.slice(i, i + 2), 16)), ink = a[0] * .3 + a[1] * .59 + a[2] * .11 > 110 ? "#000" : "#fff";
      a = rgb(a, 1);
      if (typeof accentOf === "function") ({ fill: a, on: ink } = accentOf(m, !light)); // the shade the rest of the UI uses
      keys.forEach((n, i) => {
        n.style.background = i ? "transparent" : a;
        n.style.color = i ? light ? "#111" : "#fff" : ink;
        n.style.boxShadow = i ? `inset 0 0 0 1px ${light ? "rgba(0,0,0,.22)" : "rgba(255,255,255,.28)"}` : "none";
        n.style.outlineColor = light ? "#111" : "#fff";
      });
    }

    // ---- where ----
    const him = () => face.el.getBoundingClientRect();
    function put(r, sd, f, w, h) { // the body for a side, and where its tail sits
      const [ox, oy] = OUT[sd], x = ox ? (ox > 0 ? r.right + GAP : r.left - GAP) : (r.left + r.right) / 2, y = oy ? (oy > 0 ? r.bottom + GAP : r.top - GAP) : (r.top + r.bottom) / 2;
      const left = ox ? (ox > 0 ? x + TAIL : x - TAIL - w) : clamp(x - w * f, 8, innerWidth - w - 8), top = oy ? (oy > 0 ? y + TAIL : y - TAIL - h) : clamp(y - h * f, 8, innerHeight - h - 8);
      return { x: Math.round(x), y: Math.round(y), left, top, right: left + w, bottom: top + h, at: Math.round(ox ? y - top : x - left) };
    }
    const meet = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    function free(p) {
      if (p.left < 7 || p.top < 7 || p.right > innerWidth - 7 || p.bottom > innerHeight - 7 || avoid?.().some((r) => meet(p, r))) return false;
      const tree = container.getRootNode(), seen = new Set(), range = document.createRange();
      for (let i = 0; i <= 8; i++) for (let j = 0; j <= 4; j++) {
        const x = p.left + (p.right - p.left) * i / 8, y = p.top + (p.bottom - p.top) * j / 4;
        for (const e of [...document.elementsFromPoint(x, y), ...tree.elementsFromPoint?.(x, y) || []]) {
          if (seen.has(e) || el.contains(e)) continue;
          seen.add(e);
          if (e.matches(CONTROLS)) return false;
          for (const t of e.childNodes) if (t.nodeType === 3 && t.data.trim()) {
            range.selectNodeContents(t);
            for (const r of range.getClientRects()) if (meet(p, r)) return false;
          }
        }
      }
      return true;
    }
    // Lays the words out at the widest measure that has a free place. Returns the place, or null.
    function place(r) {
      const sides = want === "auto" ? ["top", "right", "left", "bottom"] : [want];
      for (const max of busy ? [99] : [260, 190, 130]) {
        let w = 34, h = 16;
        if (!busy) {
          words.style.width = "max-content";
          words.style.maxWidth = `${Math.min(max, innerWidth - 16 - PAD * 2)}px`;
          const range = document.createRange();
          range.selectNodeContents(words);
          const rs = [...range.getClientRects()];
          w = Math.ceil(Math.max(...rs.map((q) => q.right)) - Math.min(...rs.map((q) => q.left))) + 1;
          if (keys.length) {
            bar.style.width = "max-content";
            bar.style.maxWidth = words.style.maxWidth;
            for (const k of keys) if (!k.style.minWidth) k.style.minWidth = `${Math.ceil(k.getBoundingClientRect().width)}px`; // whole pixels
            const ks = keys.map((k) => k.getBoundingClientRect());
            w = Math.max(w, Math.ceil(Math.max(...ks.map((q) => q.right)) - Math.min(...ks.map((q) => q.left))));
            bar.style.width = `${w}px`;
          }
          words.style.width = `${w}px`; // a wrapped line leaves no empty column
          h = words.offsetHeight;
          barTop = h + 9;
          if (keys.length) h = barTop + bar.offsetHeight + 3;
        }
        w += PAD * 2;
        h += 18;
        for (const sd of sides) for (const f of [.5, .22, .78]) {
          const p = put(r, sd, f, w, h);
          if (want !== "auto" || free(p)) return { ...p, sd, f, w, h };
        }
      }
      return null;
    }
    function aim(p, jump) {
      if (open && p.sd !== side) s.grow.x = Math.min(s.grow.x, .25); // a new side: he takes it in and says it again there
      side = p.sd;
      part = p.f;
      const slow = tone === "sleepy";
      for (const [n, v] of [["x", p.x], ["y", p.y], ["w", p.w], ["h", p.h], ["at", p.at]]) {
        go(n, v, slow ? 90 : 320, slow ? 1 : .66);
        if (jump) { s[n].x = v; s[n].v = 0; }
      }
    }
    function follow() { // he may move: looked at a few times a second, a frame is only asked for when he did
      clearTimeout(watch);
      if (!open || gone) return;
      watch = setTimeout(follow, 200);
      const r = him();
      if (!r.width || r.bottom < 0 || r.top > innerHeight || r.right < 0 || r.left > innerWidth) return hide();
      if (box && Math.abs(r.left - box.left) + Math.abs(r.top - box.top) < .5) return;
      box = r;
      let p = { ...put(r, side, part, s.w.t, s.h.t), sd: side, f: part, w: s.w.t, h: s.h.t };
      if (p.left < 7 || p.top < 7 || p.right > innerWidth - 7 || p.bottom > innerHeight - 7) p = place(r) || p;
      aim(p);
      wake();
    }

    // ---- motion ----
    function wake() { if (!raf && !gone) { last = 0; raf = requestAnimationFrame(frame); } }
    function frame(now) {
      const dt = last ? clamp((now - last) / 1000, 0, .05) : 1 / 60, n = Math.ceil(dt / .004);
      last = now;
      clock += dt;
      let moving = busy || clock < since + span / 1000 + .3;
      if (keys.length && open && !swap && (calm.matches || clock > since + span / 1000 + .05)) go("bar", 1, 300, .55); // after the words
      if (calm.matches) for (const p of Object.values(s)) { p.x = p.t; p.v = 0; }
      for (const [key, p] of Object.entries(s)) {
        if (p.x === p.t && !p.v) continue;
        for (let i = 0; i < n; i++) { p.v += (p.k * (p.t - p.x) - p.c * p.v) * dt / n; p.x += p.v * dt / n; }
        const e = key === "grow" || key === "melt" || key === "bar" ? .002 : .04;
        if (Math.abs(p.x - p.t) > e || Math.abs(p.v) > e * 12) moving = true; else { p.x = p.t; p.v = 0; }
      }
      shake *= Math.exp(-dt * 5);
      if (shake > .05) moving = true; else shake = 0;
      if (!open && s.grow.x < .04) { view.style.display = "none"; for (const p of Object.values(s)) p.v = 0; moving = false; }
      if (calm.matches) moving = false;
      draw();
      raf = moving ? requestAnimationFrame(frame) : 0;
    }
    function draw() {
      const g = Math.max(0, s.grow.x), [ox, oy] = OUT[side], upright = ox ? 1 : 0;
      // It starts as a drop, not as a slab: short sides first, then it stretches.
      const w = Math.max(3, s.w.x * g ** 1.25), h = Math.max(3, s.h.x * (g < 1 ? g ** .7 : g)), at = s.at.x * (upright ? h / s.h.x : w / s.w.x);
      const x = s.x.x + s.dx.x + shake * Math.sin(clock * 70), y = s.y.x + s.dy.x;
      const left = ox ? (ox > 0 ? TAIL * g : -TAIL * g - w) : -at, top = oy ? (oy > 0 ? TAIL * g : -TAIL * g - h) : -at;
      view.style.transform = `translate(${x.toFixed(2)}px,${y.toFixed(2)}px)`;
      // Half a pixel in: the one pixel line then fills whole pixels.
      shape.setAttribute("d", outline(left + .5, top + .5, w - 1, h - 1, side, at + s.wag.x * g - .5, -s.dx.x * .7, -s.dy.x * .7, Math.min(1, g)));
      grad.setAttribute("y1", top);
      grad.setAttribute("y2", top + h);
      grad.setAttribute("x2", 0);
      room = Math.max(room, clamp((Math.min(w / s.w.t, h / s.h.t) - .88) / .1, 0, 1)); // once there is room, a wobble does not dim the words
      const t = (clock - since) * 1000;
      const tx = Math.round(left + (w - s.w.t) / 2 + PAD), ty = Math.round(top + (h - s.h.t) / 2 + 9), come = s.bar.x;
      words.style.transform = `translate(${tx}px,${ty}px)`;
      words.style.opacity = !open || swap ? Math.max(0, 1 - (clock - closing) / .05) * (spans.length ? 1 : 0) : room;
      bar.style.transform = `translate(${tx}px,${(ty + barTop + (1 - come) * 8).toFixed(2)}px)`;
      bar.style.opacity = clamp(come, 0, 1) * words.style.opacity;
      bar.style.visibility = open && come > .05 ? "visible" : "hidden"; // no Tab stop before it is there, or after
      spans.forEach((n, i) => { n.style.opacity = calm.matches ? 1 : clamp((t - i * span / spans.length) / 110, 0, 1); });
      const m = clamp(s.melt.x, 0, 1);
      dots.forEach((n, i) => { // each one is thrown up, falls, and flattens where it lands
        const q = calm.matches ? 1 : (((clock - i * .13) / .95) % 1 + 1) % 1, up = q < .5 ? 8 * q * (1 - q * 2) : 0;
        const flat = q < .5 ? -.22 * Math.abs(1 - q * 4) : .34 * Math.exp(-(q - .5) * 16) * Math.cos((q - .5) * 34);
        n.setAttribute("cx", left + w / 2 + (i - 1) * 11 * (1 + m * 1.5));
        n.setAttribute("cy", top + h / 2 + 4 - up * 8 * (1 - m) + flat * 3 - m * 4);
        n.setAttribute("rx", Math.max(0, 3.1 * (1 + flat + m * 2.2)));
        n.setAttribute("ry", Math.max(0, 3.1 * (1 - flat) * (1 - m * .75)));
        n.style.opacity = (busy || m < 1 && s.melt.t) && open ? (1 - m) * (busy ? room : 1) : 0;
      });
    }

    // ---- acting ----
    const inside = () => keys.includes(el.getRootNode().activeElement);
    function buttons(actions, text) {
      s.bar.x = s.bar.v = s.bar.t = 0;
      keys = actions.slice(0, 2).map(({ label, onclick }) => {
        const n = document.createElement("button");
        n.type = "button";
        n.textContent = label;
        n.style.cssText = "all:unset;box-sizing:border-box;display:flex;align-items:center;justify-content:center;max-width:100%;padding:5px 12px;border-radius:10px;cursor:pointer;"
          + `min-height:${matchMedia("(any-pointer: coarse)").matches ? 44 : 30}px;font:600 13px/18px ${FONT};text-align:center;overflow-wrap:anywhere;outline-offset:2px;-webkit-tap-highlight-color:transparent`;
        n.onclick = (e) => { e.stopPropagation(); onclick?.(e); }; // not the click that dismisses
        n.onfocus = (e) => {
          if (!keys.includes(e.relatedTarget)) cameFrom = e.relatedTarget;
          if (n.matches(":focus-visible")) n.style.outlineStyle = "solid";
          n.style.outlineWidth = "2px";
        };
        n.onblur = () => { n.style.outlineStyle = "none"; };
        return n;
      });
      bar.replaceChildren(...keys);
      bar.style.display = keys.length ? "flex" : "none";
      bar.setAttribute("aria-label", text);
      bar.dir = getComputedStyle(words).direction;
    }
    function leave() { if (inside()) cameFrom?.focus?.({ preventScroll: true }); cameFrom = null; } // give the focus back before the buttons go
    function linger() {
      clearTimeout(stay);
      if (open && ms) stay = setTimeout(() => (hover || inside() ? linger() : hide()), hover || inside() ? 1200 : ms);
    }
    let ms = 0;
    function show() {
      swap = 0;
      view.style.display = "block"; // before the words are measured
      const r = him(), first = !open, p = r.width ? place(r) : null;
      if (!p) { open = true; hide(); return false; }
      box = r;
      paint();
      aim(p, first && s.grow.x < .1);
      open = true;
      room = 0;
      since = clock + (first ? .1 : .04);
      const slow = tone === "sleepy";
      go("grow", 1, slow ? 70 : 380, slow ? .9 : .58);
      go("wag", 0, 260, .3);
      go("dx", 0, 420, .3);
      go("dy", 0, slow ? 5 : 300, slow ? 1 : .34);
      if (first) s.wag.v += 150;
      face.look?.((p.left + p.right) / 2, (p.top + p.bottom) / 2);
      clearTimeout(bounce);
      if (tone === "angry") shake = .7 + .45 * level;
      else if (slow) s.dy.x = first ? 5 : 2;
      else if (tone === "annoyed") bounce = setTimeout(() => { s.dx.v += 190; s.wag.v -= 120; wake(); }, 170);
      else if (tone === "happy") bounce = setTimeout(() => { s.dy.v -= 130; wake(); }, 190);
      if (calm.matches) view.animate?.([{ opacity: 0 }, { opacity: 1 }], 150);
      follow();
      wake();
      return true;
    }
    let level = 3;
    function say(text, o = {}) {
      if (gone) return false;
      text = String(text ?? "").trim();
      if (!text) { hide(); return false; }
      const old = open && spans.length, actions = (o.actions || []).filter((a) => a?.label);
      const fill = () => {
        tone = o.tone || "calm";
        level = clamp(o.level || 3, 1, 5);
        want = OUT[o.side] ? o.side : "auto";
        ms = o.ms ?? 2500 + text.length * 65;
        span = tone === "sleepy" ? 800 : 250;
        s.melt.t = busy ? 1 : s.melt.t;
        if (busy) go("melt", 1, 420, 1);
        busy = false;
        words.style.font = `${tone === "angry" ? 750 : 500} 14px/20px ${FONT}`;
        const parts = Intl.Segmenter ? [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(text)].map((p) => p.segment) : text.match(/\s*\S+/g);
        spans = parts.map((p) => { const n = document.createElement("span"); n.textContent = p; n.style.opacity = 0; return n; });
        words.replaceChildren(...spans);
        leave();
        buttons(actions, text);
        const done = show();
        linger();
        return done;
      };
      live.textContent = actions.length ? `${text} (${actions.slice(0, 2).map((a) => a.label).join(", ")})` : text; // the choices are part of what he says
      clearTimeout(swap);
      if (!old || calm.matches) return fill();
      closing = clock; // the old words go first, the shape stays
      swap = setTimeout(fill, 70);
      wake();
      return true;
    }
    function typing() {
      if (gone || busy) return;
      clearTimeout(swap);
      clearTimeout(stay);
      ms = 0;
      busy = true;
      tone = "calm";
      want = "auto";
      spans = [];
      words.replaceChildren();
      leave();
      buttons([], "");
      s.melt.x = s.melt.t = s.melt.v = 0;
      show() || (busy = false);
    }
    function hide() {
      if (!open) return;
      leave();
      open = busy = hover = false;
      for (const t of [swap, stay, bounce, watch]) clearTimeout(t);
      swap = 0;
      live.textContent = "";
      closing = clock;
      go("grow", 0, 620, 1);
      if (calm.matches && view.animate) {
        s.grow.x = 1;
        view.animate([{ opacity: 1 }, { opacity: 0 }], 150).onfinish = () => { if (!open) view.style.display = "none"; };
      } else wake();
    }

    const stop = new AbortController(), on = (t, e, f, o) => t.addEventListener(e, f, { signal: stop.signal, ...o });
    on(view, "pointerenter", () => { hover = true; });
    on(view, "pointerleave", () => { hover = false; if (ms) { ms = 1200; linger(); } });
    on(view, "click", (e) => { e.stopPropagation(); hide(); });
    on(view, "mousedown", (e) => e.preventDefault()); // a click leaves the caret in the text box
    for (const k of ["keydown", "keypress", "keyup"]) on(bar, k, (e) => e.stopPropagation()); // not a shortcut of the page
    on(window, "keydown", (e) => { if (e.key === "Escape" && open && keys.length) hide(); }, { capture: true });
    on(window, "scroll", follow, { capture: true, passive: true });
    on(window, "resize", () => { box = null; follow(); });
    paint();

    return {
      el, say, typing, hide, free,
      get shown() { return open; },
      setColor(hex) { color = hex; paint(); },
      destroy() {
        hide();
        gone = true;
        cancelAnimationFrame(raf);
        stop.abort();
        el.remove();
      },
    };
  }
  return { mount };
})();
