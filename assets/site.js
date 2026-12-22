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
