// The soundtrack of the mascot's game, written and played live with Web Audio. No samples, no files.
// One tune carries every mood, in a minor and a major dress; tempo, harmony, instruments and drums follow his temper, always on the beat.
// The game keeps to its beat: a column passes on every bar, so good flaps fall on the music.
// Every sound is drawn once into a small buffer, off the main thread, one after the other; playing a note only starts a buffer.
// LazyScore.create(ctx, { clock, theme, kit }) -> {
//   out, ready, enter(), drop(), play(mood, beat), mood(name), rate(x), cue(kind), note(), near(), tap(neat, combo), combo(n), dark(on), hit(), hold(on),
//   hush(), win(), flight(points), blip(letter, mood), fx(...), stop(), tick(), position() } moods: furious, fuming, annoyed, calm, happy, stand, flight, lift.
//   Call tick() about every 25 ms; it plans a little ahead. position(): beats since the drop, or null when nothing plays.
//   clock: returns the time to work from, ctx.currentTime when left out. The tests use it to render whole runs offline.
//   ready: a promise, all sounds are drawn. Before that, a sound that is not there yet is left out.
//   theme, kit: names from THEMES and KITS. To try another tune or other drums, add an entry and change the default in create().
var LazyScore = (() => {
  // A bar is a list of note@sixteenth:length, in semitones above the root. Eight bars of tune with their chords, then four bars of another room.
  const THEMES = {
    bounce: {
      major: {
        a: "0@0:2 4@3:2 7@6:2 8@8:2 7@10:1 4@11:3|8@0:3 11@3:3 8@6:4|0@0:2 4@3:2 9@6:2 11@8:2 9@10:1 4@11:3|5@0:3 9@3:3 12@6:5|0@0:2 4@3:2 7@6:2 8@8:2 7@10:1 4@11:3|8@0:3 11@3:3 14@6:5|12@0:2 11@3:2 9@6:2 11@8:2 9@10:1 5@11:3|7@0:2 9@3:2 11@6:6",
        chords: "0M 4M 9m 5M 0M 4M 5M 7M",
        b: "12@0:2 12@2:2 9@4:2 12@6:4 14@10:2 12@12:4|11@0:2 11@2:2 7@4:2 11@6:4 12@10:2 14@12:4|16@0:4 14@4:2 11@6:4 7@10:2 11@12:4|12@0:4 9@4:4 7@8:2 9@10:2 11@12:4",
        rooms: "5M 7M 4m 9m/7M" },
      minor: {
        a: "0@0:2 3@3:2 7@6:2 8@8:2 7@10:1 3@11:3|8@0:3 11@3:3 8@6:4|0@0:2 3@3:2 8@6:2 10@8:2 8@10:1 3@11:3|5@0:3 8@3:3 12@6:5|0@0:2 3@3:2 7@6:2 8@8:2 7@10:1 3@11:3|8@0:3 11@3:3 14@6:5|12@0:2 10@3:2 8@6:2 10@8:2 8@10:1 5@11:3|7@0:2 9@3:2 11@6:6",
        chords: "0m 7M 8M 5m 0m 7M 5m 7M",
        b: "12@0:2 12@2:2 8@4:2 12@6:4 14@10:2 12@12:4|10@0:2 10@2:2 5@4:2 10@6:4 12@10:2 14@12:4|15@0:4 14@4:2 10@6:4 7@10:2 10@12:4|12@0:4 8@4:4 7@8:2 9@10:2 11@12:4",
        rooms: "8M 10M 3M 8M/7M" } } };
  const KITS = { stomp: { kick: "stomp", clap: 1, snare: .45, shout: 1 }, crisp: { kick: "kick", clap: .5, snare: .9, shout: 0 } };
  const SCALES = { minor: [0, 2, 3, 5, 7, 8, 11], major: [0, 2, 4, 5, 7, 9, 11] }, ROOT = 48; // C
  const pitch = (degree, mode) => { const i = degree - 1, o = Math.floor(i / 7); return ROOT + 12 * o + SCALES[mode][i - o * 7]; }; // 1 is the root, 8 the root above
  const hz = (n) => 440 * 2 ** ((n - 69) / 12), into = (n, low) => low + (((n - low) % 12) + 12) % 12; // the same note within the octave above low
  const read = ({ a, chords, b, rooms }) => {
    const bars = (s) => s.split("|").map((bar) => bar.split(" ").map((x) => { const [n, at, len] = x.split(/[@:]/).map(Number); return { n, at, len }; }));
    const harmony = (s) => s.split(" ").map((bar) => bar.split("/").map((c) => { const r = parseInt(c); return [r, r + (c.endsWith("m") ? 3 : 4), r + 7]; }));
    return { a: bars(a), chords: harmony(chords), b: bars(b), rooms: harmony(rooms) };
  };

  // bpm, mode, kit and who plays. Drum lines are sixteenths: 9 loud to 1 soft, 0 nothing.
  const FOUR = "9000900090009000", TWO = "0000900000009000", OFF = "0060006000600060";
  const MOODS = {
    furious: { vol: .9, bpm: 160, mode: "minor", kick: FOUR, snare: TWO, hat: "4204420442044204", open: OFF, bass: "bop", lead: "fury", stab: .7, arp: .7 },
    fuming: { vol: .8, bpm: 152, mode: "minor", kick: FOUR, snare: "0000500000005000", hat: "3030303030303030", open: "0", bass: "pulse", lead: "sneak", stab: 0, arp: .45, pad: .35, build: true, kit: "crisp" },
    annoyed: { vol: .9, bpm: 140, mode: "minor", kick: "9000000000900000", snare: "0000000090000000", hat: "5030503450305046", open: "0", bass: "wobble", lead: "cool", stab: 0, arp: 0, swing: .3 },
    calm: { vol: .5, bpm: 128, mode: "major", kick: "5000000000000000", snare: "0", hat: "0", open: "0", snap: "0000000040000000", bass: "round", lead: "keys", stab: 0, arp: .5, pad: .5, kit: "crisp" },
    happy: { vol: .84, bpm: 148, mode: "major", kick: FOUR, snare: TWO, hat: "4203420342034203", open: OFF, bass: "bop", lead: "chip", stab: .7, arp: .8, kit: "crisp" },
    lift: { vol: .5, bpm: 112, mode: "major", kick: "2000001020000010", snare: "0", hat: "3020302030203020", open: "0", snap: "0000500000005000", bass: "round", lead: "mall", stab: 0, arp: 0, comp: true, kit: "crisp" } };
  MOODS.stand = { ...MOODS.furious, vol: .92, bpm: 164, stand: true }; // a double drop: his and yours at once
  MOODS.flight = { ...MOODS.happy };

  // --- the workshop: each sound is played once by an offline context
  const curve = (fn) => Float32Array.from({ length: 2049 }, (_, i) => fn(i / 1024 - 1)), soft = (k, v) => curve((x) => Math.tanh(x * k) * v);
  let seed = 7;
  const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same every time, so a render can be checked
  const grains = (d, x) => { for (let i = 0; i < d.length; i++) { x ^= x << 13; x ^= x >> 17; x ^= x << 5; d[i] = x / 2147483648; } }; // noise, in whole numbers: quick
  const fade = (d, n, early) => { for (let i = 0, y = 0; i < d.length; i++) { const u = i / d.length; y += (n[(i * 7) % n.length] - y) * (1 - .8 * u); d[i] = y * (1 - u) ** 3 * Math.min(1, i / 300) * (i < early ? 1.6 : 1); } };
  const VOWELS = { a: [800, 1250, 2700], o: [450, 850, 2600], e: [560, 1850, 2550], i: [380, 2250, 2900] };
  function bench(c, hiss) {
    const b = {
      gain(v = 1) { const n = c.createGain(); n.gain.value = v; return n; },
      filter(type, f, q = .7, gain = 0) { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; n.gain.value = gain; return n; },
      shape(cv, over = "2x") { const n = c.createWaveShaper(); n.curve = cv; n.oversample = over; return n; },
      pan(v) { if (c.createStereoPanner) { const n = c.createStereoPanner(); n.pan.value = v; return n; } return b.gain(); },
      osc(type, f, to, cents = 0, t = 0) { const o = c.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = cents; o.connect(to); o.start(t); return o; },
      hiss(to, len = 9) { const s = c.createBufferSource(); s.buffer = hiss; s.loop = true; s.connect(to); s.start(0, chance()); s.stop(len); },
      line(p, ...pts) { p.setValueAtTime(pts[1], pts[0]); for (let i = 2; i < pts.length; i += 2) pts[i + 1] > 0 && pts[i - 1] > 0 ? p.exponentialRampToValueAtTime(pts[i + 1], pts[i]) : p.linearRampToValueAtTime(pts[i + 1], pts[i]); }, // time, value, ...
      env(...pts) { const g = b.gain(0); b.line(g.gain, ...pts); return g; },
      row(...n) { n.reduce((x, y) => (x.connect(y), y)); return n[0]; }, out: c.destination };
    return b;
  }
  const thud = (drive, pts, env) => (b) => { const g = b.env(...env); b.line(b.osc("sine", 60, g).frequency, ...pts); b.row(g, b.shape(soft(drive, .9)), b.out); b.hiss(b.row(b.filter("bandpass", 3600, .5), b.env(0, .8, .016, .001), b.out), .03); };
  const metal = (b, low, v, env) => { const h = b.filter("highpass", low, 1), m = b.gain(v); b.hiss(h); for (const f of [3170, 4410, 5230, 6870, 7910]) b.osc("square", f, m); m.connect(h); b.row(h, b.env(...env), b.out); };
  function talk(b, n, { ratio, bend, fold, say, over }) { // one voice bends another, the result is folded, then spoken
    const f = hz(n), pre = b.gain(0), folder = b.shape(curve((y) => Math.sin(y * Math.PI * 2.5)), "4x"), m = b.gain(0), sum = b.gain(), end = b.env(0, 0, .003, 1, .55, .8, .62, 0);
    for (const o of [b.osc("sine", f, pre), b.osc("sawtooth", f, b.row(b.gain(.25), pre), 5)]) m.connect(o.frequency);
    b.osc("sine", f * ratio, m); b.line(m.gain, ...bend.map((y, i) => (i % 2 ? y * f : y))); b.line(pre.gain, ...fold.map((y, i) => (i % 2 ? y * .1 : y)));
    b.row(pre, folder, b.filter("lowpass", 1400), b.gain(.4), sum);
    for (let i = 0; i < 3; i++) for (const side of [-1, 1]) { const q = b.filter("bandpass", 500, 4.5); b.line(q.frequency, ...[...say].flatMap((ch, k) => [k * over / (say.length - 1), VOWELS[ch][i] * (1 + side * .035 * i)])); b.row(folder, q, b.gain([1.3, 1.2, .9][i]), b.pan(side * (.15 + .3 * i)), sum); }
    b.row(sum, b.shape(soft(2.4, .75)), b.filter("highpass", 110), end, b.out);
  }
  // name: [seconds, channels, level, the notes it is drawn at, how]. In the order they are needed.
  const SOUNDS = {
    stomp: [.42, 1, 1.1, [0], thud(2.2, [0, 1900, .005, 520, .022, 210, .06, 92, .12, 58, .22, 46, .4, 41], [0, 0, .0006, 1, .06, .92, .13, .62, .22, .34, .32, .1, .4, 0])],
    kick: [.35, 1, 1.13, [0], thud(1.7, [0, 1300, .006, 420, .028, 150, .07, 62, .13, 50, .34, 46], [0, 0, .0008, 1, .05, .8, .1, .5, .18, .2, .28, .03, .34, 0])],
    clap: [.3, 2, 1.27, [0], (b) => { const g = b.gain(0), p = g.gain; for (const t of [0, .011, .021]) { p.setValueAtTime(.9, t); p.exponentialRampToValueAtTime(.12, t + .009); } p.setValueAtTime(.95, .033); p.exponentialRampToValueAtTime(.001, .29); b.hiss(b.row(b.filter("highpass", 850), b.filter("bandpass", 1700, .55), g, b.shape(soft(3.2, .8)), b.out)); }],
    snare: [.32, 2, 0.99, [0], (b) => { const bus = b.shape(soft(2.2, .8)), a = b.env(0, 0, .001, .9, .05, .5, .14, .001); b.osc("triangle", 420, a).frequency.exponentialRampToValueAtTime(188, .025); b.osc("sine", 330, a).frequency.exponentialRampToValueAtTime(230, .03); a.connect(bus); b.hiss(b.row(b.filter("highpass", 1400), b.filter("peaking", 4500, .8, 7), b.env(0, 0, .001, .8, .03, .35, .17, .001), bus)); b.hiss(b.row(b.filter("bandpass", 2600, .4), b.env(0, 0, .02, .2, .16, .12, .3, .001), bus)); bus.connect(b.out); }],
    chip: [.8, 2, 1.01, [62, 69, 76, 83], (b, n) => { // a pulse whose width moves: two saws, one upside down, drifting apart
      const f = hz(n), g = b.env(0, 0, .002, 1, .05, .7, .72, .5, .79, 0);
      for (const [side, d] of [[-.55, .1], [.55, .16]]) { const v = b.gain(.4), late = b.delay(.05), o = b.osc("sawtooth", f, v, side * 7); o.connect(late); b.row(late, b.gain(-1), v); late.delayTime.setValueAtTime(d / f, 0); late.delayTime.linearRampToValueAtTime(.5 / f, .5); b.row(v, b.pan(side), g); o.frequency.setValueAtTime(f * 2, 0); o.frequency.setValueAtTime(f, .014); }
      b.row(g, b.filter("highpass", 200), b.filter("lowpass", 12000), b.out); }],
    bop: [.36, 1, 0.59, [33, 38, 43], (b, n) => { const f = hz(n), lp = b.filter("lowpass", 900, 6); b.line(lp.frequency, 0, 4200, .05, 1300, .2, 420); b.osc("sawtooth", f, b.row(b.gain(.5), lp), 5); b.osc("square", f, b.row(b.gain(.4), lp), -4); b.osc("square", f * 2, b.row(b.gain(.16), lp)); b.row(lp, b.env(0, 0, .002, 1, .12, .7, .34, .001), b.shape(soft(1.8, .8)), b.filter("highpass", 85), b.out); }],
    hat: [.07, 1, 1.25, [0], (b) => metal(b, 7600, .16, [0, .8, .012, .3, .06, .001])],
    open: [.16, 1, 1.23, [0], (b) => metal(b, 6400, .14, [0, .6, .05, .42, .15, .001])],
    mari: [.45, 2, 1.18, [72, 79, 86], (b, n) => { for (const [m, v, d, p] of [[1, .8, .43, -.2], [3.93, .3, .12, .3], [9.6, .12, .04, 0]]) b.osc("sine", hz(n) * m, b.row(b.env(0, 0, .001, v, d, .001), b.pan(p), b.out)); }],
    pluck: [.45, 2, 1.52, [57, 64, 71, 78], (b, n) => { const lp = b.filter("lowpass", 9000, 3); b.line(lp.frequency, 0, 9500, .06, 2600, .3, 700); for (const [d, p] of [[-14, -.8], [-5, -.3], [5, .3], [14, .8]]) b.osc("sawtooth", hz(n), b.row(b.gain(.24), b.pan(p), lp), d); b.row(lp, b.env(0, 0, .002, .9, .07, .4, .44, .001), b.out); }],
    tick: [.15, 1, 0.77, [79, 86], (b, n) => { const f = hz(n), g = b.env(0, 0, .0006, .8, .03, .3, .14, .001); b.osc("triangle", f, g).frequency.exponentialRampToValueAtTime(f * .985, .1); b.osc("sine", f * 2.76, b.row(b.env(0, .3, .03, .001), g)); b.hiss(b.row(b.filter("highpass", 4500), b.gain(.7), b.out), .008); g.connect(b.out); }],
    word: [.8, 2, 0.85, [77, 84], (b, n) => { [[0, 1, .6, -.3], [.045, 1.5, .5, .3], [.09, 2, .6, 0]].forEach(([t, m, v, p]) => { const g = b.gain(0); b.line(g.gain, t, .0001, t + .002, v, t + .1, v * .4, .79, .001); b.osc("sine", hz(n) * m, g, 0, t); b.osc("sine", hz(n) * m * 3.01, b.row(b.gain(.12), g), 0, t); b.row(g, b.pan(p), b.out); }); b.hiss(b.row(b.filter("highpass", 5000), b.gain(.5), b.out), .01); }],
    saw: [1.1, 2, 1.38, [58, 66, 74, 82], (b, n) => { // seven saws, spread wide, and a square an octave down in the middle
      const f = hz(n), g = b.env(0, 0, .003, 1, .09, .72, 1, .62, 1.09, 0), sway = b.env(0, 0, .25, 0, .5, 13);
      b.osc("sine", 5.6, sway);
      [-21, -13.5, -6, 0, 6.5, 14, 22].forEach((d, i) => { const o = b.osc("sawtooth", f, b.row(b.gain(.2), b.pan(i === 3 ? 0 : (i % 2 ? 1 : -1) * (.45 + .07 * i)), g), d); sway.connect(o.detune); b.line(o.frequency, 0, f * 1.03, .02, f); });
      b.osc("square", f / 2, b.row(b.gain(.1), g)); b.row(g, b.filter("highpass", 180), b.filter("peaking", 2600, .7, 3), b.shape(soft(1.5, .8)), b.out); }],
    hey: [.42, 2, 1.12, [60], (b, n) => { // five people at once: a breath, then the vowel, every throat a little off
      const all = b.gain();
      [[-12, -.6, 0], [0, .1, .008], [.25, .6, .016], [-.3, -.35, .01], [7, .35, .02]].forEach(([d, p, t], k) => { const f = hz(n + d), src = b.gain(.4), g = b.env(t, .001, t + .025, 1, t + .2, .75, t + .38, .001), o = b.osc("sawtooth", f, src, 0, t); b.line(o.frequency, t, f * .88, t + .05, f * 1.04, t + .25, f, t + .38, f * .9); b.hiss(b.row(b.env(t, .5, t + .035, .35, t + .12, .03), src), .2); VOWELS.e.forEach((from, i) => { const off = 1 + .03 * (k - 2), q = b.filter("bandpass", from, 7); b.line(q.frequency, 0, from * off, .3, VOWELS.i[i] * off); b.row(src, q, b.gain([1.2, 1.1, .7][i]), g); }); b.row(g, b.pan(p), all); });
      b.row(all, b.shape(soft(2.6, .8)), b.filter("highpass", 220), b.out); }],
    tom: [.32, 1, 1.27, [48], (b, n) => { const f = hz(n), g = b.env(0, 0, .001, 1, .1, .6, .31, .001); b.line(b.osc("sine", f, g).frequency, 0, f * 3, .02, f * 1.5, .15, f); b.row(g, b.shape(soft(2.4, .8)), b.out); }],
    crash: [1.5, 2, 0.65, [0], (b) => metal(b, 3400, .05, [0, .9, .06, .5, 1.48, .001])],
    wub: [.65, 2, 0.87, [36, 41], (b, n) => talk(b, n, { ratio: 1, bend: [0, 6, .1, 1.5, .19, 6, .28, 1, .38, 5, .6, .6], fold: [0, 5, .5, 2], say: "aoao", over: .4 })],
    yoi: [.65, 2, 0.71, [36, 41], (b, n) => talk(b, n, { ratio: .5, bend: [0, 1, .12, 5, .35, 2, .6, .5], fold: [0, 2, .15, 6, .5, 2], say: "oieo", over: .5 })],
    keys: [1, 2, 0.97, [62, 70, 78, 86], (b, n) => { const f = hz(n), lp = b.filter("lowpass", 8000), m = b.env(0, f * 1.6, .05, f * .1); b.line(lp.frequency, 0, 9000, .3, 3000, .98, 1200); for (const [k, v, d] of [[1, .5, -3], [1, .5, 3], [2.001, .28, 0], [3.004, .16, 0], [4.01, .1, 0]]) b.osc("sine", f * k, b.row(b.gain(v), b.pan(d / 5), lp), d); m.connect(b.osc("sine", f, b.row(b.gain(.4), lp)).frequency); b.osc("sine", f * 5, m); b.row(lp, b.env(0, 0, .002, .9, .15, .5, .98, .001), b.out); }],
    snap: [.1, 1, 1.7, [0], (b) => { b.hiss(b.row(b.filter("bandpass", 2300, 3), b.gain(3), b.env(0, .4, .008, .1, .009, 1, .08, .001), b.out)); }] };

  function create(ctx, { clock = () => ctx.currentTime, theme = "bounce", kit = "stomp" } = {}) {
    const rate = ctx.sampleRate, hiss = ctx.createBuffer(2, rate, rate), bank = {}, tunes = { minor: read(THEMES[theme].minor), major: read(THEMES[theme].major) };
    for (const ch of [0, 1]) grains(hiss.getChannelData(ch), 9 + ch);
    const { gain, filter, shape, pan, row } = bench(ctx, hiss);
    const ready = (async () => { // one buffer at a time: the page stays free in between
      for (const [name, [secs, channels, level, bases, draw]] of Object.entries(SOUNDS)) for (const n of bases) {
        const c = new OfflineAudioContext(channels, Math.ceil(secs * rate), rate), b = bench(c, hiss);
        b.delay = (max) => c.createDelay(max);
        draw(b, n);
        const buffer = await c.startRendering();
        (bank[name] ||= []).push({ n, level, buffer });
      }
      const tail = ctx.createBuffer(2, rate * 1.4, rate); // the hall: noise that dies away and grows dark
      for (const ch of [0, 1]) { await new Promise((done) => setTimeout(done)); const d = tail.getChannelData(ch); fade(d, hiss.getChannelData(1 - ch), rate * .06); }
      room.buffer = tail;
    })();

    // --- the desk: drums, a bass and a band that make room for the kick, one tone filter, a hall and an echo, then the master
    const out = gain(1), sum = gain(1), dry = gain(1), mix = gain(1), aside = gain(1), tone = filter("lowpass", 18000, .5), drums = gain(1), music = gain(1), effects = gain(.8), heart = gain(.7), speech = gain(1.5), hits = gain(.5);
    const duckBass = gain(1), duckBand = gain(1), duckLead = gain(1), hall = gain(1), echo = gain(1), late = ctx.createDelay(1), later = ctx.createDelay(1), again = gain(.4);
    const bus = {};
    for (const [name, v, to, wet, ping] of [["kick", .74, drums, 0, 0], ["snare", .42, drums, .06, 0], ["hats", .5, drums, 0, 0], ["sub", .33, duckBass, 0, 0], ["bass", .52, duckBass, 0, 0], ["lead", .82, duckLead, .16, .16], ["chord", .46, duckBand, .2, 0], ["pluck", .33, duckLead, .16, .22], ["vox", .36, music, .2, .2], ["fx", .4, drums, .15, 0]]) {
      row(bus[name] = gain(v), to);
      if (wet) row(bus[name], gain(wet), hall); if (ping) row(bus[name], gain(ping), echo);
    }
    row(duckBass, dry); row(duckBand, music); row(duckLead, music); row(drums, dry); row(music, dry);
    const room = ctx.createConvolver();
    row(hall, filter("highpass", 300), room, gain(.8), music); row(effects, gain(.14), hall); row(hits, gain(.12), hall);
    row(echo, filter("highpass", 500), filter("lowpass", 5200), late, pan(-.75), music); row(late, later, again, late); row(later, pan(.75), music);
    row(dry, mix, aside, tone, sum); for (const n of [effects, heart, speech, hits]) n.connect(sum);
    const press = (o) => { const n = ctx.createDynamicsCompressor(); for (const k in o) n[k].value = o[k]; return n; }, post = gain(.56);
    row(sum, gain(.5), press({ threshold: -14, knee: 8, ratio: 2, attack: .02, release: .12 }), gain(.6), post);
    row(sum, gain(.5), press({ threshold: -34, knee: 6, ratio: 8, attack: .004, release: .1 }), filter("highpass", 160), gain(.05), post); // a crushed copy underneath
    row(post, filter("highpass", 28), filter("lowpass", 15500, .6), filter("lowshelf", 90, .7, -1.5), filter("peaking", 300, .8, -1), filter("peaking", 3200, .7, 2.5), filter("highshelf", 8000, .7, 2), shape(curve((x) => Math.tanh(x * 1.4) / Math.tanh(1.4)), "4x"), press({ threshold: -5, knee: 0, ratio: 20, attack: .001, release: .06 }), gain(1.24),
      shape(curve((x) => { const a = Math.abs(x); return Math.sign(x) * (a < .72 ? a : .72 + .17 * Math.tanh((a - .72) / .17)); }), "4x"), gain(.96), out);
    const bend = ctx.createConstantSource(); // pulls every running note down for the tape stop
    bend.offset.value = 0; bend.start();

    // --- playing
    let foot = null;
    function hear(name, n, t, len, v, to, o = {}) { // one stored sound, at a note, for a while (0: to its end)
      const all = bank[name];
      if (!all || v <= 0) return;
      const near = all.reduce((a, b) => (Math.abs(b.n - n) < Math.abs(a.n - n) ? b : a)), s = ctx.createBufferSource(), g = gain(v * near.level);
      s.buffer = near.buffer; s.playbackRate.value = (n ? 2 ** ((n - near.n) / 12) : 1) * (o.rate || 1);
      if (s.detune) bend.connect(s.detune);
      s.start(t);
      if (len) { g.gain.setValueAtTime(v * near.level, t + len); g.gain.linearRampToValueAtTime(0, t + len + .025); s.stop(t + len + .03); }
      row(s, ...(o.cut ? [filter("lowpass", o.cut, 1.2)] : []), g, ...(o.pan ? [pan(o.pan)] : []), typeof to === "string" ? bus[to] : to);
      s.onended = () => { g.disconnect(); if (s.detune) bend.disconnect(s.detune); };
      return g;
    }
    function kick(t, v, deep = .9) {
      const g = hear(drum.kick, 0, t, 0, v, "kick");
      if (foot && g) { foot.gain.setTargetAtTime(0, t, .002); } // one foot: a new kick ends the last
      foot = g;
      for (const [p, d] of [[duckBass.gain, deep], [duckBand.gain, deep], [duckLead.gain, deep * .5]]) { p.cancelScheduledValues(t); p.setTargetAtTime(1 - d * Math.min(1, v), t, .003); p.setTargetAtTime(1, t + .045, .05); }
    }
    const snare = (t, v, speed = 1) => { hear("clap", 0, t, 0, v * drum.clap, "snare", { rate: speed }); hear("snare", 0, t, 0, v * drum.snare, "snare", { rate: speed }); };
    const roll = (t, v, speed) => hear("snare", 0, t, .07, v, "snare", { rate: speed });
    const hey = (t, v = 1, side = 0) => drum.shout && hear("hey", 60, t, 0, v, "vox", { pan: side });
    // the few sounds that are still made on the spot
    const env = (g, t, peak, attack, hold, release) => { // always from and to silence, so nothing clicks
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.setValueAtTime(peak, t + attack + hold); g.gain.exponentialRampToValueAtTime(Math.max(peak * .001, 1e-5), t + attack + hold + release);
      g.gain.linearRampToValueAtTime(0, t + attack + hold + release + .01);
      return t + attack + hold + release + .02;
    };
    function osc(type, f, t, end, to, cents = 0) {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = cents; bend.connect(o.detune);
      o.connect(to); o.start(t); o.stop(end); o.onended = () => bend.disconnect(o.detune);
      return o;
    }
    function noise(t, len, type, f, q, peak, to, release = len) {
      const s = ctx.createBufferSource(), n = filter(type, f, q), g = gain(0), end = env(g, t, peak, .001, Math.max(0, len - release), release);
      s.buffer = hiss; s.loop = true; row(s, n, g, to); s.start(t, chance() * .8); s.stop(end);
      return n;
    }
    function sub(n, t, len, v) { const g = gain(0), end = env(g, t, v, .006, Math.max(0, len - .03), .03); osc("sine", hz(n), t, end, g); g.connect(bus.sub); }
    function swell(t, len, v = .3) { const n = noise(t, len, "bandpass", 420, 1.2, v, effects, .02); n.frequency.exponentialRampToValueAtTime(8000, t + len); }
    function clack(t, v) { noise(t, .009, "bandpass", 2600 + chance() * 1400, 1.6, .5 * v, drums); const g = gain(0); osc("triangle", 300 + chance() * 90, t + .004, env(g, t + .004, .16 * v, .001, .003, .035), g); g.connect(drums); } // a key going down
    function thump(t, v = 1) { for (const [d, f, p] of [[0, 62, .9], [.16, 54, .6]]) { const g = gain(0); osc("sine", f, t + d, env(g, t + d, p * v * .7, .008, .03, .15), g); osc("sine", f * 2, t + d, env(g, t + d, p * v * .7, .008, .03, .15), g); g.connect(heart); } }

    // --- the band
    let now = MOODS.furious, name = "furious", want = null, running = false, step = 0, at = 0, faster = 1, notes = 0, points = 0, black = false, held = null, turn = -1, streak = 0, key = 0, drum = KITS[kit];
    const log = []; // what was played, for the tests
    const beat = () => 60 / (now.bpm * faster), digit = (line, i) => (!line || line.length === 1 ? 0 : +line[i] / 9), up = (n) => ROOT + key + n;
    const LEAD = { // who sings, at note n
      fury(n, t, len, v, big) { hear("chip", n + 24, t, len, .8 * v, "lead"); hear("chip", n + 12, t, len, .6 * v, "lead"); hear("saw", n + 12, t, len, (big ? .7 : .5) * v, "lead"); hear("pluck", n + 24, t, len, .5 * v, "lead"); },
      chip(n, t, len, v, big) { hear("chip", n + 24, t, len, .8 * v, "lead"); hear("chip", n + 12, t, len, .7 * v, "lead"); hear("mari", n + 24, t, 0, .8 * v, "pluck"); if (big) hear("pluck", n + 12, t, len, .6 * v, "lead"); },
      sneak(n, t, len, v, big, bar) { const cut = 1400 * 2 ** (bar % 8 / 3); hear("chip", n + 12, t, len, .8 * v, "lead", { cut }); hear("pluck", n + 24, t, len, .8 * v, "lead", { cut: cut * 1.5 }); }, // he holds it in, less and less
      cool(n, t, len, v, big) { hear("chip", n + 12, t, len * .8, .95 * v, "lead"); hear("pluck", n + 12, t, len * .8, .7 * v, "lead"); if (big) hear("mari", n + 24, t, 0, .8 * v, "pluck"); },
      keys(n, t, len, v, big) { hear("keys", n + 12, t, len * 1.3, .75 * v, "lead"); hear("keys", n + 24, t, len * 1.5, .7 * v, "lead"); if (big) hear("mari", n + 24, t, 0, .5 * v, "pluck"); },
      mall(n, t, len, v) { hear("mari", n + 24, t, 0, 1 * v, "lead"); hear("keys", n + 12, t, len, .4 * v, "lead"); },
    };
    // The bass: root, chord, and what the tune does right now
    function bass(kind, s, t, q, chord, sung, bar, v = 1) {
      const root = into(up(chord[0]), 33), five = into(up(chord[2]), 33), play = (n, len, vol, sound = "bop") => { hear(sound, n, t, len, vol * v, "bass"); sub(into(n, 33), t, len, .8 * vol * v); log.push([t, "bass", n, now.mode]); };
      if (kind === "same") { if (sung) play(into(up(sung.n), 36), Math.min(.33, sung.len * q * .85), 1.1); } // says the tune, down there
      else if (kind === "bop") { if (s % 4 > 1) play(s % 8 === 7 ? five + 12 : s % 4 === 3 ? root + 12 : root, q * .85, s % 4 === 2 ? 1 : .75); }
      else if (kind === "gallop") { if (s % 4) play(s > 12 && bar % 2 ? root + [0, 0, 7, 12][s - 12] : s % 4 === 1 ? root + 12 : root, q * .8, s % 4 === 2 ? 1 : .7); }
      else if (kind === "pulse") { if (s % 2 === 0 && s % 4) play(root, q * 1.5, .9); }
      else if (kind === "round") { if (s === 0 || s === 8 || s === 14) { hear("bop", s === 14 ? five : root, t, q * 5, .5 * v, "bass", { cut: 700 }); sub(s === 14 ? five : root, t, q * (s === 14 ? 1.6 : 5.6), .8 * v); log.push([t, "bass", root, now.mode]); } }
      else { const w = [[["wub", 0, 5.6], ["yoi", 6, 3.4], ["wub", 11, 4.4]], [["yoi", 0, 3], ["wub", 3, 4.6], ["yoi", 10, 2.6], ["bop", 13, .9], ["bop", 14, 1.6]]][bar % 2].find((x) => x[1] === s); if (w) play(root, Math.min(.6, w[2] * q * .92), 1, w[0]); } // it wobbles and talks back
    }
    function sixteenth(i, t) { // everything that starts on this sixteenth
      const q = beat() / 4;
      if (i < 0) return climb(16 + i, t, q);
      if (now.swing && i % 2) t += q * now.swing;
      const bar = (i >> 4) % 16, s = i % 16, second = bar >= 8 && bar < 12, k = second ? bar - 8 : bar % 8, big = bar >= 12, end = k === 7, hole = end && s >= 12; // the tune, another room, the tune again and bigger
      const yours = now.stand && (k % 4 === 3 || k > 5 ? s >= 8 : k % 2 === 1), mode = yours ? "major" : now.mode, tune = tunes[mode]; // in the last stand the two versions fight for every bar, then for every half
      const chords = (second ? tune.rooms : tune.chords)[k], chord = chords[Math.min(chords.length - 1, s >> 3)], line = (second ? tune.b : tune.a)[k], sung = line.find((x) => x.at === s);
      const few = name === "flight", part = (n) => !few || points >= n, way = name === "furious" ? (turn + (i >> 8)) % 3 : now.stand ? 2 : 0, bare = way === 1 && bar < 4; // three ways to play the drop, in turn; the second starts with nothing but the stomp
      const layer = streak >= 16 ? 3 : streak >= 8 ? 2 : streak >= 4 ? 1 : 0, last = Math.max(...line.map((x) => x.at + Math.min(3, x.len)));
      // drums
      const soon = want && s > 11 && !end; // he is about to change: a fill leads over
      let kicks = digit(now.kick, s), hats = digit(now.hat, s);
      if (now.stand && k % 4 === 3 && s >= 8 && s % 2 === 0 && !end) kicks = .8;
      if (way === 2 && bar % 4 === 1 && s === 14) kicks = .8;
      if (hole || now.build && bar % 4 === 3 && s > 11) kicks = 0; // it holds its breath
      if (kicks) kick(t, kicks, now.bass === "round" ? .4 : .9);
      const hits2 = now.build && bar % 4 === 3 ? (s < 14 ? .25 + .035 * s : 0) : hole ? 0 : digit(now.snare, s);
      if (hits2 && part(4)) now.build && bar % 4 === 3 ? roll(t, hits2, 1 + s * .02) : snare(t, hits2);
      if (soon || bar % 4 === 1 && s > 13 && now.snare === TWO) roll(t, .35 + .1 * (s - 12), 1.15);
      if (hats && part(7) && !bare && !hole) hear("hat", 0, t + (s % 2 ? .006 : 0), 0, hats, "hats", { pan: s % 2 ? -.35 : .3 });
      if (digit(now.open, s) && part(7) && !bare && !hole) hear("open", 0, t, .1, digit(now.open, s), "hats", { pan: .15 });
      if (digit(now.snap, s)) hear("snap", 0, t, 0, digit(now.snap, s) * 1.6, "hats", { pan: -.3 });
      if (layer > 1 && s % 4 === 2 && !hole) hear("clap", 0, t, .06, .22, "snare", { pan: s % 8 < 4 ? -.6 : .6, rate: 1.4 });
      // people clap and shout in the gap of the tune
      if (now.snare === TWO && k % 2 && !end && !second) { if ([11, 12, 14].includes(s) && s !== 12) hear("clap", 0, t, 0, .55, "snare", { pan: .2 }); if (s === (way === 2 ? 10 : 12) || way === 2 && s === 13) hey(t, k === 3 ? 1 : .8, s === 13 ? .4 : 0); }
      if (end && s === 12 && now.snare === TWO) hey(t, 1);
      if (way === 2 && sung && s % 4 && !second) hear("tom", into(up(sung.n), 43), t, 0, .4, "snare", { pan: (s % 5 - 2) * .2 }); // the drums say the tune too
      // bass, chords, arpeggio
      if (!hole && (!few || points >= 1)) bass(yours ? "bop" : way === 1 && bar < 8 ? "same" : way === 2 ? "gallop" : now.bass, s, t, q, chord, sung, bar);
      if (now.stab && !hole && !bare && part(2) && s % 4 === 2) for (const n of chord) hear("pluck", into(up(n), 55), t, q * 1.3, now.stab, "chord");
      if ((now.pad || big && now.stab) && s % 8 === 0 && !hole) for (const n of chord) { hear("saw", into(up(n), 55), t, Math.min(1, q * 7.8), now.pad || .35, "chord", { cut: now.build ? 700 + 260 * (bar % 8) : name === "calm" ? 1300 : 2400 }); log.push([t, "chord", up(n), mode]); }
      if (now.comp && [0, 6, 10].includes(s)) chord.forEach((n, j) => hear("keys", into(up(n), 55), t + j * .012, q * 3, s ? .35 : .5, "chord"));
      const shine = Math.max(now.arp && part(11) ? now.arp : 0, layer ? .35 + .2 * layer : 0); // a combo brings its own glitter
      if (shine && !bare && !hole && !sung && (name !== "calm" || s % 2 === 0)) { const n = into(up(chord[[0, 1, 2, 1, 2, 0, 2, 1][s % 8]]), 72) + (s % 4 > 1 ? 12 : 0); hear(name === "calm" ? "keys" : now.mode === "major" || layer ? "mari" : "chip", n, t, q * (name === "calm" ? 3 : .8), shine * (s >= last ? 1 : .5) * (now.mode === "major" ? 1 : .7), "pluck", { pan: s % 2 ? .6 : -.6 }); log.push([t, "arp", n, mode]); }
      if (sung) {
        const n = up(sung.n), len = sung.len * q * .9;
        LEAD[yours ? "chip" : now.lead](n, t, len, 1, big || layer > 1 || few && points > 15, bar);
        if (few && points > 5) hear("saw", n + 12, t, len, .5, "lead");
        if (layer > 2) { const h = chord.map((c) => into(up(c), n - 9)).find((c) => c < n - 2) ?? n - 12; hear("saw", h + 12, t, len, .45, "lead", { pan: .3 }); } // a second voice joins
        log.push([t, "theme", n, mode, bar, s / 4, sung.len / 4]);
      }
      if (now.build && bar % 8 === 6 && s === 0) swell(t, q * 28, .22);
      if (black && s % 8 === 0) thump(t, 1);
    }
    function climb(s, t, q) { // the bar before the drop: a scrap of the tune, again and higher, a shout, and a hole
      if (s % 4 === 0 || s === 10) kick(t, .6 + .02 * s, .5);
      if (s < 14) roll(t, .3 + .035 * s, 1 + s * .02);
      const tune = tunes[now.mode], x = tune.a[0].find((y) => y.at === s % 8 && y.at < 7);
      if (x) LEAD[now.lead](up(x.n + (s > 7 ? 2 : 0)), t, x.len * q * .8, .8, false, 7);
      if (s === 14) hey(t, 1);
    }
    function tick(ahead = .12) {
      if (log.length > 400) log.splice(0, 200);
      if (!running) return;
      const t = clock();
      if (at < t - .1) at = t + .03; // after a long pause: carry on from now, do not catch up
      while (at < t + ahead) {
        if (want && step > 0 && step % 16 === 0) { // a new mood comes in on a bar
          name = want; dress(MOODS[want], at); want = null;
          mix.gain.cancelScheduledValues(at); mix.gain.setTargetAtTime(now.vol, at, .02);
          hear("crash", 0, at, 0, now.bass === "round" ? .22 : .4, "fx");
        }
        if (name === "flight" && step % 256 === 0) key = points >= 30 ? 2 : 0; // far out, the anthem goes up a step
        if (step >= 0 && step % 128 === 0 && now.snare === TWO) { hear("crash", 0, at, 0, .5, "fx"); if (name !== "happy") noise(at, .5, "lowpass", 300, .5, .5, effects, .5); }
        sixteenth(step, at);
        log.push([at, "step", step, name]);
        step++;
        at += beat() / 4;
      }
    }
    function dress(m, t) { now = m; drum = KITS[kit === "stomp" && m.kit || kit]; if (name !== "flight") key = 0; for (const d of [late, later]) d.delayTime.setTargetAtTime(beat() * .75, t, .01); }
    const next = (grid = 2) => { // the next eighth (or finer), so everything he does lands in the music
      const t = clock() + .01;
      if (!running) return t;
      let u = at, i = step;
      while (u - beat() / 4 >= t) { u -= beat() / 4; i--; }
      while (((i % grid) + grid) % grid) { u += beat() / 4; i++; }
      return Math.max(t, u);
    };
    const chordNow = () => { const i = Math.max(0, step - 1), bar = (i >> 4) % 16, c = bar >= 8 && bar < 12 ? tunes[now.mode].rooms[bar - 8] : tunes[now.mode].chords[bar % 8]; return c[Math.min(c.length - 1, i % 16 >> 3)]; };
    const straighten = (t) => { for (const [p, v] of [[bend.offset, 0], [tone.frequency, 18000], [dry.gain, 1], [drums.gain, 1], [music.gain, 1], [effects.gain, .8], [heart.gain, .7], [speech.gain, 1.5], [hits.gain, .5]]) { p.cancelScheduledValues(t); p.setValueAtTime(v, t); } };

    function begin(mood, from = 0) { // from: the beat to start on. -4 is a bar of drum roll, then the drop
      const t = clock() + .02;
      straighten(t);
      name = mood; dress(MOODS[mood], t); want = null; black = false; held = null;
      if (from < 0) turn++;
      step = Math.ceil(from * 4 - .01); at = t + (step / 4 - from) * beat(); running = true;
      mix.gain.cancelScheduledValues(t); mix.gain.setTargetAtTime(now.vol, t, .015);
      if (from < 0) swell(t, -from * beat() - beat() / 4);
      tick();
    }
    const CUES = { // one small figure for each trick, always the same, on the beat
      wind(t, q) { const n = noise(t, q * 6, "bandpass", 500, 1.2, .32, effects, q * 3); n.frequency.exponentialRampToValueAtTime(3200, t + q * 5); for (const [i, d] of [[0, 5], [1, 8]]) sting(d, t + i * q * 2); },
      squeeze(t, q) { for (const [i, d] of [[0, 5], [1, 3], [2, 1]]) sting(d - 7, t + i * q, 1.4); },
      swap(t, q) { for (let i = 0; i < 4; i++) sting(i % 2 ? 9 : 8, t + i * q * .75, .7); },
      blink(t, q) { sting(8, t, .8, .4); sting(5, t + q * 2, .7, .6); },
      warn(t, q) { for (let i = 0; i < 3; i++) sting(12, t + i * q * 1.333, .7); },
      hold(t, q) { for (const [i, d] of [[0, 1], [1, 3], [2, 5]]) sting(d + 7, t + i * q, .8, .5); },
    };
    function sting(d, t, v = 1, len = .14) { const n = pitch(d, now.mode) + 12 + key, g = gain(0), f = filter("lowpass", 2600, 1); osc("square", hz(n), t, env(g, t, .24 * v, .004, len * .4, len), f); row(f, g, effects); log.push([t, "cue", n, now.mode]); }

    return {
      out, log, ready, get name() { return name; }, get bpm() { return now.bpm * faster; }, get playing() { return running; },
      enter(len = 1.05) { // everything is pulled up, then nothing at all
        const t = clock() + .02;
        straighten(t);
        const n = noise(t, len, "bandpass", 240, 2.2, .5, effects, .03);
        n.frequency.exponentialRampToValueAtTime(5200, t + len);
        const g = gain(0), f = filter("lowpass", 1800), o = osc("sawtooth", 55, t, t + len + .02, f);
        o.frequency.exponentialRampToValueAtTime(440, t + len);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2, t + len - .03); g.gain.linearRampToValueAtTime(0, t + len);
        row(f, g, effects);
        for (let i = 0, u = t; u < t + len; i++) { clack(u, .3 + .5 * (u - t) / len); u += Math.max(.028, .16 * (1 - (u - t) / len)); } // letters going in, faster and faster
      },
      drop() { // his eyes are open
        const t = clock() + .02, g = gain(0), o = osc("sine", 110, t, env(g, t, .95, .004, .12, 1.1), g);
        o.frequency.exponentialRampToValueAtTime(36, t + .5);
        g.connect(effects);
        noise(t, .7, "lowpass", 900, .5, .5, effects, .7);
        for (let i = 0; i < 3; i++) thump(t + .9 + i * .8, .9);
      },
      play: begin,
      rate(x) { faster = x; },
      position() { return running ? (step - (at - clock()) / (beat() / 4)) / 4 : null; },
      mood(m) { if (running && m !== name) want = m; else if (m === name) want = null; },
      cue(kind) { CUES[kind]?.(next(2), beat() / 4); },
      note() { // each fixed word rings with the next note of his theme, moved to the chord of the moment
        const all = tunes[now.mode].a.flat(), { n: sung } = all[notes++ % all.length], t = next(1), n = chordNow().map((c) => into(up(c), up(sung) + 18)).sort((a, b) => Math.abs(a - up(sung) - 24) - Math.abs(b - up(sung) - 24))[0];
        hear("word", n, t, 0, 1, hits);
        log.push([t, "note", n, now.mode]);
      },
      tap(neat, combo = 0) { // a flap in time: a tuned tick that climbs the chord; right on the beat it sparkles
        const t = clock() + .003, c = chordNow(), n = into(up(c[combo % 3]), 79);
        hear("tick", n, t, 0, neat ? 1 : .6, hits);
        if (neat) { hear("clap", 0, t, .05, .3, hits, { rate: 1.5 }); hear("mari", n + 12, t + .03, 0, .5, hits); }
        log.push([t, "tap", n, now.mode]);
      },
      combo(n) { streak = n; }, // from 4, 8 and 16 on, the band gains a layer
      near() { const t = clock(); tone.frequency.cancelScheduledValues(t); tone.frequency.setTargetAtTime(650, t, .004); tone.frequency.setTargetAtTime(18000, t + .03, .16); },
      dark(on) { if (on === black) return; black = on; const t = clock(); for (const p of [drums.gain, music.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(on ? 0 : 1, t, .03); } },
      hit() { // the tape stops
        const t = clock();
        running = false; want = null; black = false; streak = 0;
        bend.offset.cancelScheduledValues(t); bend.offset.setValueAtTime(0, t); bend.offset.linearRampToValueAtTime(-3600, t + .42);
        tone.frequency.cancelScheduledValues(t); tone.frequency.setValueAtTime(9000, t); tone.frequency.exponentialRampToValueAtTime(90, t + .42);
        dry.gain.cancelScheduledValues(t); dry.gain.setValueAtTime(1, t); dry.gain.setValueAtTime(1, t + .25); dry.gain.linearRampToValueAtTime(0, t + .45);
        const g = gain(0), o = osc("sine", 120, t, env(g, t, .8, .002, .04, .3), g);
        o.frequency.exponentialRampToValueAtTime(40, t + .2); g.connect(effects);
        for (let i = 0; i < 6; i++) thump(t + 1 + i * 1.05, .6); // only his pulse is left
      },
      hold(on) { // on hold, as in any lift
        if (on === !!held) return;
        const t = clock();
        if (on) { begin("lift", 0); held = true; } else { held = null; running = false; dry.gain.cancelScheduledValues(t); dry.gain.setTargetAtTime(0, t, .04); }
      },
      hush() { // everything falls away to one soft note
        const t = clock();
        running = false; want = null; black = false;
        dry.gain.cancelScheduledValues(t); dry.gain.setTargetAtTime(0, t, .35);
        const g = gain(0), n = pitch(1, "major") + 24, end = t + 9;
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + 1.2); g.gain.setTargetAtTime(0, t + 4, 1.4);
        osc("sine", hz(n), t, end, g); osc("sine", hz(n + 7), t, end, g).detune.value = 3;
        g.connect(effects);
        log.push([t, "hush", n, "major"]);
      },
      win() { // the end of the theme, in major, broad, and then the happy groove
        const t = next(4), q = 60 / 104;
        running = false; key = 0; straighten(clock()); mix.gain.cancelScheduledValues(clock()); mix.gain.setTargetAtTime(.75, clock(), .05);
        for (const [n, w, len] of [[12, 0, 1], [9, 1, 1], [5, 2, 1], [7, 3, 1], [11, 4, 1], [12, 5, 4]]) { const u = t + w * q * .5; LEAD.keys(up(n), u, len * q * .5, 1.1); hear("saw", up(n) + 12, u, Math.min(1, len * q * .45), .6, "lead"); hear("mari", up(n) + 24, u, 0, .8, "pluck"); log.push([u, "resolve", up(n), "major"]); }
        for (const [c, w, len] of [[[5, 9, 12], 0, 1.5], [[7, 11, 14], 1.5, 1], [[0, 4, 7, 14], 2.5, 1.7]]) { const u = t + w * q; for (const n of c) hear("saw", up(n) + 12, u, Math.min(1.05, len * q), .5, "chord", { cut: 3000 }); hear("kick", 0, u, 0, .9, "kick"); sub(into(up(c[0]), 33), u, len * q * .95, .9); }
        hear("crash", 0, t + 2.5 * q, 0, .45, "fx"); for (let i = 0; i < 4; i++) roll(t + (4.5 + i / 4) * q, .3 + .12 * i, 1 + i * .05);
        name = "happy"; dress(MOODS.happy, t); want = null; black = false; step = 0; at = t + q * 5.5; running = true;
        mix.gain.setTargetAtTime(now.vol, at - .01, .01);
      },
      flight(n) { points = n; if (name !== "flight") want = "flight"; },
      stop() { const t = clock(); running = false; want = null; for (const p of [dry.gain, effects.gain, heart.gain, speech.gain, hits.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(0, t, .04); } },
      // His voice: one short blip for a letter, in key. Low and rough when he is angry, soft and round when he is not.
      blip(ch, mood = "furious", higher = 0) {
        const t = clock() + .005, angry = mood === "furious" || mood === "fuming" || mood === "stand", mild = mood === "happy" || mood === "calm" || mood === "sleepy", c = ch.toLowerCase().charCodeAt(0);
        const n = pitch([1, 3, 5, 6, 8][c % 5], now.mode) + key + (angry ? 0 : mild ? 24 : 12) + higher, len = angry ? .042 : mild ? .07 : .05, g = gain(0), f = filter("lowpass", angry ? 1900 : mild ? 1500 : 2300, 1.2);
        const end = env(g, t, angry ? .34 : mild ? .3 : .24, .003, len * .5, len), o = osc(mild ? "triangle" : "square", hz(n), t, end, f);
        o.frequency.exponentialRampToValueAtTime(hz(n) * (angry ? .9 : 1.04), t + len);
        if (angry) osc("sawtooth", hz(n) * .505, t, end, f); // the growl
        row(f, g, speech);
        aside.gain.cancelScheduledValues(t); aside.gain.setTargetAtTime(.62, t, .01); aside.gain.setTargetAtTime(1, t + .09, .08); // the band makes room for him
        log.push([t, "blip", n, now.mode]);
      },
      fx(f, to, len, type, v, wait = 0) { const t = clock() + wait, g = gain(0), o = osc(type, f, t, env(g, t, v, .004, len * .2, len), g); o.frequency.exponentialRampToValueAtTime(to, t + len); g.connect(effects); },
      tick,
    };
  }
  return { create, THEMES, KITS, SCALES, MOODS, SOUNDS, pitch };
})();
