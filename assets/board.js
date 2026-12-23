// The leaderboard of the hidden game: three arcade letters, then who got out fastest and who flew longest. Only on the website; game.js
// loads it. The server is ~/lazytype/scores (its README has the API). While it has not answered, or AT is empty, there is no board anywhere.
// Offline, slow or down: nothing waits for it, nothing complains, a result is kept and sent the next time.
var LazyBoard = (() => {
  const AT = "https://lazytype-scores.lazyneilmedia.workers.dev";
  const KEYS = { id: "lazytype-game-id", name: "lazytype-game-letters", sent: "lazytype-game-sent", later: "lazytype-game-later" };
  const get = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } };
  const put = (k, v) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch { /* then it is forgotten */ } };
  const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  const make = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text ?? "" });
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const id = () => { let v = get(KEYS.id); if (!/^[\w-]{16,64}$/.test(v || "")) put(KEYS.id, v = btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(17)))).slice(0, 22).replace(/\+/g, "-").replace(/\//g, "_")); return v; };
  const week = () => { const d = new Date(); return Math.floor((d.getTime() / 864e5 + 3) / 7); }; // weeks start on Monday, 0:00 UTC
  const better = (board, a, b) => (board === "calm" ? a < b : a > b);

  let up = false; // it has answered on this visit
  async function call(path, body) {
    const r = await fetch(AT + path, { ...(body ? { method: "POST", body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(7000) }), v = await r.json();
    if (!r.ok) throw Object.assign(new Error(v.error), { code: v.code });
    up = true;
    return v;
  }
  // One ticket for all runs until a result is sent with it. It has to be older than that run.
  let pass = null, asking = null;
  const ticket = () => asking ??= call("/start", {}).then((v) => { pass = { ...v, at: Date.now() }; }, () => {}).finally(() => { asking = null; });
  async function start() {
    if (!AT) return;
    if (!pass || pass.until - Date.now() < 12e5) ticket();
    const old = get(KEYS.later);
    if (old) send(old).catch(() => {});
  }
  // Is this worth three letters? Only a best on this device, of the week or of all time. Takes the ticket with it.
  function offer(board, value, trace) {
    const was = get(KEYS.sent)?.[board];
    if (!AT || !pass || pass.until < Date.now() || Date.now() - pass.at < trace.time || value < (board === "fly" ? 3 : 1)) return null;
    if (was && !better(board, value, was.all) && was.at === week() && !better(board, value, was.week)) return null;
    const run = pass.run;
    pass = null; ticket();
    return { run, board, value, trace };
  }
  async function send(r) {
    try {
      const v = await call("/score", { ...r, id: id() }), all = get(KEYS.sent) || {}, was = all[r.board], now = week();
      all[r.board] = { all: was && !better(r.board, r.value, was.all) ? was.all : r.value, week: was?.at === now && !better(r.board, r.value, was.week) ? was.week : r.value, at: now };
      put(KEYS.sent, all); put(KEYS.later, null);
      return v;
    } catch (e) {
      if (e.code === "letters") throw e;
      put(KEYS.later, e.code && !["busy", "wait", "full"].includes(e.code) ? null : r); // a ticket that is no longer good cannot be saved
      throw Object.assign(e, { kept: !!get(KEYS.later) });
    }
  }

  let styled = false;
  function style() {
    if (styled) return;
    styled = true;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      .lgb { position: absolute; inset: calc(78px + env(safe-area-inset-top)) calc(16px + env(safe-area-inset-right)) calc(16px + env(safe-area-inset-bottom)) calc(16px + env(safe-area-inset-left)); display: grid; place-content: center; justify-items: center; gap: 14px; pointer-events: auto; isolation: isolate; container: lgb / size; }
      .lgb::before { content: ""; position: fixed; inset: 0; z-index: -1; background: #000000e0; }
      .lgb h2 { margin: 0; font: inherit; font-size: clamp(25px, 5.4vmin, 44px); font-weight: 600; letter-spacing: -.04em; line-height: 1.1; text-wrap: balance; }
      .lgb p { margin: 0; color: #c7c7cd; font-size: 16px; line-height: 1.35; min-height: 1.35em; text-wrap: balance; }
      .lgb-caps { display: flex; gap: 14px; margin: 6px 0; }
      .lgb-cap { display: grid; justify-items: center; gap: 4px; touch-action: none; }
      .lgb-cap > div { width: 84px; height: 88px; display: grid; place-items: center; overflow: hidden; border-radius: 18px; background: #232327; box-shadow: inset 0 1px 0 #ffffff2e, 0 7px 0 #111113, 0 7px 0 1px #ffffff1f; font-size: 50px; font-weight: 600; line-height: 1; cursor: ns-resize; outline: none; margin-bottom: 9px; }
      .lgb-cap > div:focus { background: var(--fill); color: var(--on); box-shadow: inset 0 1px 0 #ffffff59, 0 7px 0 var(--lip); }
      .lg .lgb-cap button, .lg .lgb-tabs button, .lg .lgb button.quiet { background: none; box-shadow: none; min-width: 44px; height: 44px; padding: 0 14px; font-size: 15px; font-weight: 500; color: #a1a1a8; transform: none; border-radius: 10px; }
      .lg .lgb-tabs button[aria-pressed=true] { color: #fff; background: #26262b; }
      .lg .lgb button:hover { filter: none; color: #fff; }
      .lgb-tabs { display: flex; flex-wrap: wrap; justify-content: center; gap: 6px 14px; } .lgb-tabs > div { display: flex; gap: 2px; }
      .lgb ol { list-style: none; margin: 0; padding: 0; width: min(420px, 100cqw); display: grid; font-size: 17px; font-variant-numeric: tabular-nums; }
      .lgb li { display: grid; grid-template-columns: 3em 1fr auto; align-items: center; height: clamp(24px, 3.9vh, 34px); padding: 0 12px; border-radius: 8px; text-align: left; color: #a1a1a8; }
      .lgb li b { font-weight: 600; letter-spacing: .16em; color: #f5f5f7; } .lgb li span:last-child { color: #f5f5f7; }
      .lgb li.me { background: var(--fill); } .lgb li.me, .lgb li.me * { color: var(--on); } .lgb li.gap { margin-top: 6px; }
      .lgb-row { display: flex; justify-content: center; align-items: center; gap: 12px; margin: 4px 0 6px; }
      .lgb.land li b { animation: lgb-land .3s cubic-bezier(.3, 1.6, .5, 1) backwards; animation-delay: var(--at); }
      @keyframes lgb-land { from { transform: translateY(-22px) scale(1.5); opacity: 0; } }
      @media (prefers-reduced-motion: reduce) { .lgb.land li b { animation: none; } }
      @media (max-height: 640px) { .lgb { gap: 8px; } }
      @media (max-height: 540px) and (orientation: landscape) { /* a phone on its side: between his two buttons */
        .lgb { inset: calc(12px + env(safe-area-inset-top)) calc(108px + env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) calc(84px + env(safe-area-inset-left)); gap: 5px; }
        .lgb p { font-size: 14px; } .lgb-caps { margin: 0; } .lgb-cap { gap: 0; } .lgb-row { margin: 0 0 6px; }
      }
      @container lgb (max-height: 575px) { .lgb li:nth-child(n + 6):not(.me) { display: none; } } /* the top five, and you */
      @container lgb (max-height: 430px) { .lgb h2.top { display: none; } .lgb .lgb-cap > div { height: 66px; font-size: 40px; } }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }

  // panel(host, { board, result, mad, beat, tick, end }): fills host. mad: he still has you. beat() -> [seconds to the next beat, seconds a beat].
  // tick(up): a sound for a letter. end(): closed.
  function panel(host, { board = "calm", result, mad, beat = () => [0, .4], tick = () => {}, end }) {
    style();
    const el = make("div", "lgb"), over = () => { el.remove(); end(); };
    let shown = 0;
    host.append(el);
    el.addEventListener("keydown", (e) => {
      if (e.key === "Tab" || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); over(); }
      else if (e.key !== "m" || e.target.closest(".lgb-cap")) e.stopPropagation();
    });
    const button = (cls, text, fn) => { const b = make("button", cls, text); b.type = "button"; b.onclick = fn; return b; };

    function letters(note) {
      let name = String(get(KEYS.name) || "AAA").padEnd(3, "A").slice(0, 3).split(""), busy = false;
      const caps = make("div", "lgb-caps"), line = make("p", "", note ?? "Pick three letters. Everyone will see them."), ok = button("go", "Put me on the board", async () => {
        if (busy) return;
        busy = true; ok.disabled = true;
        put(KEYS.name, name.join(""));
        let got = null, why = null;
        try { got = await send({ ...result, letters: name.join("") }); } catch (e) { why = e; }
        if (!el.isConnected) return;
        if (why?.code === "letters") { busy = false; ok.disabled = false; line.textContent = "Ha. No. Other letters."; return cells[0].focus(); }
        table(got, why);
      });
      const cells = name.map((_, i) => {
        const box = make("div", "lgb-cap"), cell = make("div"), put2 = (ch) => { name[i] = ch; cell.textContent = ch; cell.setAttribute("aria-valuetext", ch); cell.setAttribute("aria-valuenow", ABC.indexOf(ch)); };
        const turn = (by) => {
          put2(ABC[(ABC.indexOf(name[i]) + by + ABC.length) % ABC.length]); tick(by);
          if (!matchMedia("(prefers-reduced-motion: reduce)").matches) cell.firstChild && cell.animate([{ textIndent: 0, transform: `translateY(${by * -5}px)` }, {}], { duration: 140, easing: "ease-out" });
        };
        cell.tabIndex = 0;
        for (const [k, v] of [["role", "spinbutton"], ["aria-label", `Letter ${i + 1} of 3`], ["aria-valuemin", 0], ["aria-valuemax", ABC.length - 1]]) cell.setAttribute(k, v);
        put2(ABC.includes(name[i]) ? name[i] : "A");
        cell.addEventListener("keydown", (e) => {
          const k = e.key.toUpperCase();
          if (k === "ARROWUP" || k === "ARROWDOWN") turn(k === "ARROWUP" ? 1 : -1);
          else if (k === "ARROWLEFT" || k === "ARROWRIGHT") cells[Math.min(2, Math.max(0, i + (k === "ARROWRIGHT" ? 1 : -1)))].focus();
          else if (k.length === 1 && ABC.includes(k)) { put2(k); tick(1); (cells[i + 1] ?? ok).focus(); }
          else if (k === "ENTER") ok.click(); else return;
          e.preventDefault();
        });
        let from = null;
        cell.addEventListener("pointerdown", (e) => { from = e.clientY; cell.setPointerCapture(e.pointerId); cell.focus(); });
        cell.addEventListener("pointermove", (e) => { if (from === null) return; const by = Math.trunc((from - e.clientY) / 22); if (by) { from -= by * 22; turn(by); } });
        for (const t of ["pointerup", "pointercancel"]) cell.addEventListener(t, () => { from = null; });
        cell.addEventListener("wheel", (e) => { e.preventDefault(); turn(e.deltaY < 0 ? 1 : -1); }, { passive: false });
        const arrow = (by, d) => { const b = button("", "", () => { turn(by); cell.focus(); }); b.tabIndex = -1; b.setAttribute("aria-hidden", "true"); b.innerHTML = `<svg viewBox="0 0 20 20"><path d="${d}"/></svg>`; return b; };
        box.append(arrow(1, "M5 12.500 10 7.500 15 12.500"), cell, arrow(-1, "M5 7.500 10 12.500 15 7.500"));
        caps.append(box);
        return cell;
      });
      const row = make("div", "lgb-row"), no = button("", "Not now", over);
      row.append(ok, no);
      el.replaceChildren(make("h2", "", result.board === "calm" ? `You got out in ${result.value} seconds` : `You flew to ${result.value}`), line, caps, row);
      line.setAttribute("role", "status");
      cells[0].focus({ preventScroll: true });
    }

    function table(mine, failed) {
      if (result) board = result.board;
      let span = "week";
      const head = make("h2", "top", "Top players"), line = make("p"), tabs = make("div", "lgb-tabs"), list = make("ol"), row = make("div", "lgb-row"), back = button("go", "Go back", over);
      const group = (name, all, now, set) => { const g = make("div"); g.setAttribute("role", "group"); g.setAttribute("aria-label", name); const bs = all.map(([v, text]) => { const b = button("", text, () => { set(v); bs.forEach((x) => x.setAttribute("aria-pressed", x === b)); load(); }); b.setAttribute("aria-pressed", v === now); return b; }); g.append(...bs); return g; };
      tabs.append(group("List", [["calm", "Fastest escapes"], ["fly", "Longest flights"]], board, (v) => { board = v; }), group("Time", [["week", "This week"], ["all", "All time"]], span, (v) => { span = v; }));
      line.setAttribute("role", "status");
      const say = (n) => mine && result.board === board ? (n === 1 ? "Number one! Out of EVERYONE!" : n && n <= 3 ? `Number ${n}! Show-off. I love it.` : n && n <= 10 ? `Number ${n}! Top ten! Look at us.` : n ? `Number ${n}. We can beat that.` : "Not in the top 500. Yet.")
        : mad ? (board === "calm" ? pick(["All of them got out. And then there's you.", "Look. People who escaped. Awkward."]) : "They flew with me. You're still stuck down here.") : board === "calm" ? "They all won me over. So did you." : "I flew with every one of them.";
      const cells = (r, i, at, len) => { const li = make("li", r?.me ? "me" : ""), name = make("b", "", r ? r.letters : ""); name.style.setProperty("--at", `${(at + i * len / 2).toFixed(3)}s`); li.append(make("span", "", r ? r.rank : i + 1), name, make("span", "", r ? (board === "calm" ? `${r.value.toFixed(1)} s` : r.value) : "")); return li; };
      async function load() {
        const turn = ++shown;
        el.classList.remove("land", "mine");
        list.replaceChildren(...Array.from({ length: 10 }, (_, i) => cells(null, i, 0, 0)));
        let v = null;
        try { v = await call(`/top?board=${board}&span=${span}${get(KEYS.id) ? `&id=${get(KEYS.id)}` : ""}`); } catch { /* said below */ }
        if (turn !== shown || !el.isConnected) return;
        list.style.visibility = v ? "" : "hidden"; // no empty board
        if (!v) { line.textContent = failed?.kept ? "Can't reach the board. I'll send yours later." : "The board isn't loading. Try again later."; return; }
        const [at, len] = beat(), rows = v.rows, me = v.me && !rows.some((r) => r.me) ? { ...v.me, me: true } : null;
        list.replaceChildren(...Array.from({ length: 10 }, (_, i) => cells(rows[i], i, at, len)), ...(me ? [Object.assign(cells(me, 10, at, len), { className: "me gap" })] : []));
        el.classList.add("land"); el.classList.toggle("mine", !!me);
        line.textContent = failed?.kept ? "Yours didn't send. I'll try again later." : rows.length ? say(v.me?.rank) : mad ? "Nobody here yet. Even you could be first." : "Nobody here yet. You could be first.";
      }
      row.append(back);
      if (get(KEYS.sent)) row.append(button("quiet", "Remove my score", async (e) => { const b = e.currentTarget; b.disabled = true; try { await call("/forget", { id: id() }); for (const k of [KEYS.sent, KEYS.later, KEYS.id]) put(k, null); mine = null; b.remove(); load(); back.focus(); } catch { b.disabled = false; } }));
      el.replaceChildren(head, line, tabs, list, row);
      back.focus({ preventScroll: true });
      load();
    }
    result ? letters() : table();
    return { close: over };
  }
  return { get on() { return up; }, start, offer, panel };
})();
