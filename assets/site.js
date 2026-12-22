// Scroll reveal and the hero demo. No tracking, no network.
document.documentElement.classList.add("js");
const still = matchMedia("(prefers-reduced-motion: reduce)").matches;

const io = new IntersectionObserver((es) => es.forEach((e) => {
  if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
}), { rootMargin: "0px 0px -8% 0px" });
document.querySelectorAll(".reveal").forEach((el, i) => {
  el.style.transitionDelay = `${(i % 6) * 60}ms`;
  io.observe(el);
});

const demo = document.getElementById("demo");
const words = [...demo.querySelectorAll(".w")];
words.forEach((w) => (w.dataset.orig = w.textContent));
const count = document.getElementById("count");
const pill = document.getElementById("pill");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

function fixAll() {
  words.forEach((w) => { w.textContent = w.dataset.fix; w.classList.add("fixed", "settle"); });
  count.textContent = "0"; count.classList.add("done");
  demo.classList.add("marked", "next");
}

async function loop() {
  for (;;) {
    words.forEach((w) => { w.textContent = w.dataset.orig; w.classList.remove("fixed", "settle"); });
    count.textContent = words.length; count.classList.remove("done");
    demo.classList.remove("marked", "menu", "next");
    await wait(900);
    demo.classList.add("marked");
    await wait(1500);
    demo.classList.add("menu");
    await wait(900);
    pill.classList.add("press");
    await wait(180);
    pill.classList.remove("press");
    demo.classList.remove("menu");
    for (const [i, w] of words.entries()) {
      w.textContent = w.dataset.fix; w.classList.add("fixed");
      count.textContent = words.length - i - 1;
      await wait(140);
    }
    count.classList.add("done");
    await wait(500);
    words.forEach((w) => w.classList.add("settle"));
    demo.classList.add("next");
    await wait(3200);
  }
}
still ? fixAll() : loop();

// The hero face walks through its moods.
{
  const EYES = {
    idle: '<rect x="66" y="96" width="38" height="64" rx="19"/><rect x="152" y="96" width="38" height="64" rx="19"/>',
    sleepy: '<rect x="62" y="124" width="48" height="10" rx="5"/><rect x="146" y="124" width="48" height="10" rx="5"/>',
    thinking: '<rect x="78" y="88" width="34" height="56" rx="17"/><rect x="152" y="88" width="34" height="56" rx="17"/>',
    worried: '<path d="M66 104l40 12v36a14 14 0 0 1-14 14h-12a14 14 0 0 1-14-14z"/><path d="M190 104l-40 12v36a14 14 0 0 0 14 14h12a14 14 0 0 0 14-14z"/>',
    happy: '<path d="M62 140q24-38 48 0M146 140q24-38 48 0" fill="none" stroke="#C6FF3D" stroke-width="16" stroke-linecap="round"/>',
  };
  const label = { idle: "Idle", sleepy: "You are typing", thinking: "Checking", worried: "3 mistakes", happy: "All good" };
  const box = document.getElementById("hero-face"), g = document.getElementById("hf-eyes"), m = document.getElementById("hf-mood");
  const order = ["idle", "sleepy", "thinking", "worried", "thinking", "happy"];
  let i = 0;
  const show = (k) => { box.dataset.mood = k; g.innerHTML = EYES[k]; m.textContent = label[k]; };
  show("idle");
  if (!still) setInterval(() => show(order[++i % order.length]), 1700);
}
