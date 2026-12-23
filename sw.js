// Offline copy of this page and its game. Small on purpose.
// One cache per version, filled in one go: a page and the scripts it names always come from the same version.
//   Page: network first; after 2.5 s without an answer, or offline, the stored page. The answer is never stored on its own.
//   Style and script without ?v=: like the page.
//   Scripts with ?v= and icons: from the cache, else the network. Anything that is not in FILES is left to the browser.
// V and OFF are set by qa/site-version.sh. Kill switch: `qa/site-version.sh kill`, publish, and every visitor's worker deletes its
// caches and removes itself on their next visit. `qa/site-version.sh` turns it back on.
const V = "2612240119", OFF = false;
const NAME = `lazytype-${V}`, PAGE = new URL("./", self.location).href, LOST = new URL("404.html", self.location).href;
const FILES = [PAGE, LOST, "manifest.webmanifest", "setup.html", "shortcuts.html", "privacy.html", "assets/sub.css", "assets/account.js", "assets/mark.svg", ...["face", "rules", "account", "pages", "site", "scenes", "app", "bubble", "game", "score", "taunts", "board"].map((f) => `assets/${f}.js?v=${V}`),
  "assets/favicon-32.png"].map((f) => new URL(f, self.location).href);
const ours = async () => (await caches.keys()).filter((k) => k.startsWith("lazytype-")); // other sites live on this address too

self.addEventListener("install", (e) => {
  self.skipWaiting();
  if (OFF) return;
  e.waitUntil((async () => {
    try {
      const got = await Promise.all(FILES.map(async (url) => {
        const r = await fetch(url, { cache: "reload" });
        if (!r.ok || r.redirected) throw new Error(`${r.status} ${url}`);
        if (url === PAGE && !(await r.clone().text()).includes(`site.js?v=${V}`)) throw new Error("page and worker are from different versions"); // half way through a release: try again next time
        return [url, r];
      }));
      const cache = await caches.open(NAME);
      await Promise.all(got.map(([url, r]) => cache.put(url, r)));
    } catch (err) {
      await caches.delete(NAME).catch(() => {}); // no half filled cache, also when the disk is full; the old worker stays
      throw err;
    }
  })());
});

self.addEventListener("activate", (e) => e.waitUntil((async () => {
  if (OFF) { for (const k of await ours()) await caches.delete(k); await self.registration.unregister(); return; }
  const open = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  await self.clients.claim();
  if (!open.length) await tidy(); // an open page keeps its version until it is loaded again
})().catch(() => {})));

// Old versions go as soon as no other open page can still ask for their scripts.
async function tidy() {
  if ((await self.clients.matchAll({ type: "window" })).length > 1) return;
  for (const k of await ours()) if (k !== NAME) await caches.delete(k);
}

const stored = async (url) => { try { return (await (await caches.open(NAME)).match(url)) ?? (await caches.match(url)); } catch { return undefined; } };

async function page(e, url) {
  const net = fetch(e.request), late = new Promise((r) => setTimeout(r, 2500));
  net.catch(() => {});
  const first = await Promise.race([net.catch(() => null), late]);
  if (first) return first;
  const home = url === PAGE || url === `${PAGE}index.html`;
  return (await stored(home ? PAGE : FILES.includes(url) ? url : LOST)) ?? net;
}
async function file(e, url) {
  const had = await stored(url);
  if (had) return had;
  const r = await fetch(e.request);
  if (r.ok && FILES.includes(url)) { const copy = r.clone(); e.waitUntil(caches.open(NAME).then((c) => c.put(url, copy)).catch(() => {})); } // something was lost from the cache: put it back
  return r;
}
self.addEventListener("fetch", (e) => {
  const u = new URL(e.request.url);
  if (OFF || e.request.method !== "GET" || !u.href.startsWith(PAGE)) return;
  if (e.request.mode === "navigate") { e.respondWith(page(e, u.origin + u.pathname)); e.waitUntil(tidy().catch(() => {})); }
  else if (FILES.includes(u.href) && /\.(css|js)$/.test(u.href)) e.respondWith(page(e, u.href)); // no ?v=: like a page, or a new page would get the old style once
  else if (FILES.includes(u.href) || u.pathname.endsWith(".js") && u.searchParams.has("v")) e.respondWith(file(e, u.href));
});
