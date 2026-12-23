// Offline copy, the Install key and the Play shortcut. Loaded when the page is idle. The page is complete without it.
{
  const ver = document.currentScript.src.split("?")[1];
  const make = (tag, css, text) => { const n = document.createElement(tag); n.style.cssText = css; if (text) n.textContent = text; return n; };
  const load = (file) => new Promise((ok, no) => { const s = document.createElement("script"); s.onload = ok; s.onerror = () => { s.remove(); no(); }; s.src = `assets/${file}.js?${ver}`; document.head.append(s); });
  const CAP = "appearance:none;border:0;cursor:pointer;height:54px;padding:0 22px;border-radius:13px;font:600 1.125rem/1 var(--font);color:#fff;";

  // Blocked, full or missing: the page then simply needs the network, as before.
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js", { updateViaCache: "none" }).catch(() => {});

  // Install: one key in the footer (and on the game's win screen), only while the browser really offers it.
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  const place = document.querySelector(".foot .wrap"), box = make("div", "display:flex;flex-wrap:wrap;align-items:center;gap:12px 18px;flex-basis:100%;padding-top:8px");
  const about = "Puts this page and the game on your device, offline too. It is the demo, not the LazyType extension.";
  const key = make("button", `${CAP}background:#232327;box-shadow:inset 0 1px 0 #ffffff2e,0 6px 0 #111113,0 6px 0 1px #ffffff1f`, "Install");
  key.type = "button"; key.id = "install"; key.className = "cap";
  const show = () => {
    if (standalone || !window.lazyOffer || !place) return;
    box.replaceChildren(key, make("span", "max-width:min(52ch,100% - 64px)", about));
    place.append(box);
  };
  async function install() {
    const offer = window.lazyOffer;
    if (!offer) return false;
    window.lazyOffer = null; // an offer can be used once
    box.remove();
    offer.prompt();
    return (await offer.userChoice).outcome === "accepted";
  }
  key.onclick = install;
  addEventListener("lazyoffer", show);
  show();
  window.LazyInstall = { get ready() { return !standalone && !!window.lazyOffer; }, install };

  // He notices, once.
  addEventListener("appinstalled", async () => {
    window.lazyOffer = null; box.remove();
    try { if (localStorage.getItem("lazytype-installed")) return; localStorage.setItem("lazytype-installed", "1"); } catch { /* then he may say it again some day */ }
    if (window.LazyGame?.now) return window.LazyGame.now.say?.("I live here now.");
    const spot = make("div", "position:fixed;z-index:20;left:50%;margin-left:-32px;bottom:calc(24px + env(safe-area-inset-bottom));width:64px;height:64px");
    const other = document.querySelector(".buddy"); // he is never on screen twice
    if (other) other.style.visibility = "hidden";
    document.body.append(spot);
    try {
      if (!window.LazyBubble) await load("bubble");
      const face = LazyFace.mount(spot, { size: 64 }), bubble = LazyBubble.mount(document.body, { face });
      face.mood("happy");
      bubble.say("I live here now.", { tone: "happy", ms: 4200, side: "top" });
      setTimeout(() => { bubble.destroy(); face.destroy(); spot.remove(); if (other) other.style.visibility = ""; }, 5200);
    } catch { spot.remove(); if (other) other.style.visibility = ""; }
  });

  // iPhone and iPad have no such offer, so a short hint how to do it.
  const apple = /iPhone|iPad|iPod/.test(navigator.userAgent) || navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  if (apple && !standalone && place) { box.replaceChildren(make("span", "max-width:min(60ch,100% - 64px)", `Keep it: tap Share, then Add to Home Screen. ${about}`)); place.append(box); }

  // The Play shortcut: sound needs a tap, so there is exactly one.
  if (/[?&]play\b/.test(location.search)) {
    history.replaceState(history.state, "", location.pathname);
    const cover = make("dialog", "position:fixed;inset:0;width:100%;height:100%;height:100dvh;max-width:none;max-height:none;border:0;margin:0;padding:24px;background:#000;color:#f5f5f7;font:500 1rem/1.5 var(--font)"), mid = make("div", "min-height:100%;display:grid;place-content:center;justify-items:center;gap:28px");
    const face = make("div", "width:140px;height:140px"), go = make("button", `${CAP}background:#006fee;box-shadow:inset 0 1px 0 #ffffff59,0 6px 0 #00469a`, "Play"), not = make("button", "appearance:none;border:0;background:none;color:#a1a1a8;font:inherit;min-height:44px;padding:0 16px;cursor:pointer", "Show the page");
    cover.setAttribute("aria-label", "Play the game");
    go.type = not.type = "button"; go.autofocus = true;
    mid.append(face, go, not); cover.append(mid); document.body.append(cover);
    cover.showModal();
    let him = null;
    try { him = LazyFace.mount(face, { size: 140 }); him.mood("grumpy"); } catch { /* the keys work without him */ }
    const away = () => { cover.close(); him?.destroy(); cover.remove(); };
    not.onclick = away;
    cover.addEventListener("cancel", (e) => { e.preventDefault(); away(); });
    const ready = (window.LazyBubble ? Promise.resolve() : load("bubble").catch(() => {})).then(() => window.LazyGame || load("game"));
    go.onclick = async () => {
      go.disabled = true;
      try { await ready; LazyGame.open({ color: () => LazyFace.DEFAULT_COLOR, from: face }); } catch { away(); }
      away();
    };
  }
}
