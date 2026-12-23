// The soundtrack of the mascot's game, written and played live with Web Audio. No samples, no files.
// One theme of eight bars carries every mood; tempo, harmony, instruments and drums follow his temper, always on the beat.
// The game keeps to its beat: a column passes on every bar, so good flaps fall on the music.
// LazyScore.create(ctx, { clock }) -> {
//   out, enter(), drop(), play(mood, beat), mood(name), rate(x), cue(kind), note(), near(), dark(on), hit(), hold(on), hush(), win(), flight(points),
//   blip(letter, mood), fx(...), stop(), tick(), position() } moods: furious, fuming, annoyed, calm, happy, stand, flight, lift.
//   Call tick() about every 25 ms; it plans a little ahead. position(): beats since the drop, or null when nothing plays.
//   clock: returns the time to work from, ctx.currentTime when left out. The tests use it to render whole runs offline.
var LazyScore = (() => {
  // [degree, beats]. 1 is the root, 8 the root above, 0 the seventh below; null is a rest.
  const THEME = [
    [[1, .75], [5, .75], [3, .5], [5, .75], [8, .75], [5, .5]], [[6, .75], [8, .75], [6, .5], [10, 1], [8, 1]],
    [[8, .75], [6, .75], [4, .5], [6, .75], [5, .75], [4, .5]], [[5, 1.5], [7, .5], [9, 1], [null, 1]],
    [[8, .75], [5, .75], [3, .5], [5, .75], [8, .75], [10, .5]], [[10, .75], [9, .75], [8, .5], [6, 1], [8, 1]],
    [[8, .75], [6, .75], [4, .5], [7, .75], [9, .75], [5, .5]], [[8, 1], [5, .5], [3, .5], [1, 1.5], [null, .5]]];
  const SCALES = { minor: [0, 2, 3, 5, 7, 8, 11], major: [0, 2, 4, 5, 7, 9, 11] };
  // Chords as degrees, one or two to a bar. The theme's long notes are always in them.
  const CHORDS = {
    minor: [[[1, 3, 5]], [[6, 8, 10]], [[4, 6, 8]], [[5, 7, 9]], [[1, 3, 5]], [[6, 8, 10]], [[4, 6, 8], [5, 7, 9]], [[1, 3, 5]]],
    major: [[[1, 3, 5, 9]], [[6, 8, 10, 12]], [[4, 6, 8, 10]], [[5, 7, 9]], [[1, 3, 5, 9]], [[6, 8, 10, 12]], [[4, 6, 8], [5, 7, 9]], [[1, 3, 5]]] };
  const ROOT = 45; // A
  const pitch = (degree, mode) => { const i = degree - 1, o = Math.floor(i / 7); return ROOT + 12 * o + SCALES[mode][i - o * 7]; };
  const hz = (n) => 440 * 2 ** ((n - 69) / 12);

  // bpm, mode, and how loud each part is. Drum lines are sixteenths: 9 loud to 1 soft, 0 nothing.
  const FOUR = "9000900090009000", OFF = "0060006000600060";
  const MOODS = {
    furious: { vol: .8, bpm: 160, mode: "minor", kick: FOUR, snare: "0000900000009000", hat: "2063206320632064", clack: "0302032203020323", bass: "growl", line: "0088008800880068", stab: .55, lead: "super", leadGain: 1, arp: .5, alarm: .5, pad: 0 },
    fuming: { vol: 1.05, bpm: 152, mode: "minor", kick: FOUR, snare: "0000500000005000", hat: OFF, clack: "0202020202020223", bass: "growl", line: "0080008000800080", stab: 0, lead: "super", leadGain: .55, arp: .8, alarm: .35, pad: .2, build: true },
    annoyed: { vol: .76, bpm: 140, mode: "minor", kick: "9000000000600000", snare: "0000000090000000", hat: "4020402040204026", clack: "0000200000002020", bass: "wobble", line: "9000000080000000", stab: 0, lead: "chip", leadGain: .7, arp: 0, alarm: 0, pad: 0 },
    calm: { vol: 1.08, bpm: 128, mode: "major", kick: "5000000000000000", snare: "0", hat: "0020002000200020", clack: "0", bass: "round", line: "7000000050000000", stab: 0, lead: "bell", leadGain: .8, arp: .3, alarm: 0, pad: 1 },
    happy: { vol: 1.42, bpm: 148, mode: "major", kick: "8000800080008000", snare: "0000700000007000", hat: "2050205020502052", clack: "0", bass: "bounce", line: "7050705070507050", stab: 0, lead: "chip", leadGain: 1, arp: .75, alarm: 0, pad: .35 },
    lift: { vol: .7, bpm: 112, mode: "major", kick: "4000000040000000", snare: "0", hat: "2012201220122012", clack: "0002000000020020", bass: "round", line: "6000006060000040", stab: 0, lead: "bell", leadGain: .55, arp: 0, alarm: 0, pad: .35, comp: true },
  };
  MOODS.stand = { ...MOODS.furious, vol: .96, bpm: 164, stand: true, snare: "0000900000009055" }; // a double drop: his and yours at once
  MOODS.flight = { ...MOODS.happy };

  function create(ctx, { clock = () => ctx.currentTime } = {}) {
    const gain = (v = 1) => { const g = ctx.createGain(); g.gain.value = v; return g; };
    const filter = (type, f, q = .7) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
    const shape = (fn) => { const n = ctx.createWaveShaper(), c = new Float32Array(2049); for (let i = 0; i < c.length; i++) c[i] = fn(i / 1024 - 1); n.curve = c; return n; };

    // --- the desk: drums and the rest, the rest ducked by the kick, one tone filter, glue, limiter, and a ceiling nothing gets through
    const out = gain(1), ceiling = shape((x) => Math.tanh(x) * .95), limit = ctx.createDynamicsCompressor(), glue = ctx.createDynamicsCompressor(), tone = filter("lowpass", 18000, .5), low = filter("highpass", 32, .7), shelf = filter("highshelf", 3200), level = gain(.36), trim = gain(.62);
    shelf.gain.value = 5;
    for (const [k, v] of Object.entries({ threshold: -18, knee: 10, ratio: 2.2, attack: .012, release: .16 })) glue[k].value = v;
    for (const [k, v] of Object.entries({ threshold: -5, knee: 0, ratio: 20, attack: .001, release: .08 })) limit[k].value = v;
    const drums = gain(.9), duck = gain(1), bassBus = gain(.8), music = gain(.8), effects = gain(.8), dry = gain(1), heart = gain(.7), mix = gain(1), talk = gain(1), speech = gain(1);
    drums.connect(dry); music.connect(duck); duck.connect(dry); bassBus.connect(duck);
    dry.connect(mix).connect(talk).connect(tone); effects.connect(level); heart.connect(level); tone.connect(level); speech.connect(level);
    level.connect(low).connect(shelf).connect(glue).connect(limit).connect(ceiling).connect(trim).connect(out);
    // a small room, made of three echoes
    const room = gain(.16), wet = gain(.5);
    for (const [d, g] of [[.031, .5], [.047, .4], [.083, .3]]) { const n = ctx.createDelay(.2); n.delayTime.value = d; const v = gain(g), f = filter("lowpass", 3800); room.connect(n).connect(f).connect(v).connect(wet); v.connect(n); }
    music.connect(room); effects.connect(room); wet.connect(dry);
    const growl = shape((x) => Math.tanh(x * 5) * .7), fuzz = shape((x) => Math.tanh(x * 3) * .75), fuzzOut = filter("lowpass", 4200, .5), growlOut = filter("lowpass", 2600, .8);
    growl.connect(growlOut).connect(bassBus); fuzz.connect(fuzzOut).connect(music);
    const bend = ctx.createConstantSource(); // pulls every running note down for the tape stop
    bend.offset.value = 0; bend.start();

    let seed = 7;
    const chance = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same every time, so a render can be checked
    const hiss = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), data = hiss.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = chance() * 2 - 1;

    const pulse = (() => { const n = 24, re = new Float32Array(n), im = new Float32Array(n); for (let i = 1; i < n; i++) re[i] = 2 / (i * Math.PI) * Math.sin(i * Math.PI * .25); return ctx.createPeriodicWave(re, im); })(); // a quarter-width pulse, without the harsh top
    // --- instruments
    const env = (g, t, peak, attack, hold, release) => { // always from and to silence, so nothing clicks
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + attack);
      g.gain.setValueAtTime(peak, t + attack + hold); g.gain.exponentialRampToValueAtTime(Math.max(peak * .001, 1e-5), t + attack + hold + release);
      g.gain.linearRampToValueAtTime(0, t + attack + hold + release + .01);
      return t + attack + hold + release + .02;
    };
    function osc(type, f, t, end, to, cents = 0) {
      const o = ctx.createOscillator();
      o.type = type; o.frequency.setValueAtTime(f, t); o.detune.value = cents;
      bend.connect(o.detune);
      o.connect(to); o.start(t); o.stop(end);
      return o;
    }
    function noise(t, len, type, f, q, peak, to, release = len) {
      const s = ctx.createBufferSource(), n = filter(type, f, q), g = gain(0);
      s.buffer = hiss; s.loop = true;
      const end = env(g, t, peak, .001, Math.max(0, len - release), release);
      s.connect(n).connect(g).connect(to); s.start(t, chance() * .8); s.stop(end);
      return n;
    }
    function kick(t, v) {
      const g = gain(0), end = env(g, t, .8 * v, .002, .05, .17), o = osc("sine", 150, t, end, g);
      o.frequency.exponentialRampToValueAtTime(48, t + .07);
      g.connect(drums);
      noise(t, .014, "bandpass", 3000, .7, .5 * v, drums);
      duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(1, t); duck.gain.linearRampToValueAtTime(1 - .5 * v, t + .012); duck.gain.linearRampToValueAtTime(1, t + .19);
    }
    function snare(t, v) {
      noise(t, .15, "bandpass", 1900, .5, .5 * v, drums);
      noise(t, .11, "highpass", 4200, .5, .26 * v, drums);
      const g = gain(0), o = osc("triangle", 210, t, env(g, t, .34 * v, .001, .01, .09), g);
      o.frequency.exponentialRampToValueAtTime(150, t + .06);
      g.connect(drums);
    }
    const hat = (t, v) => noise(t, .04, "highpass", 6800, .7, .34 * v, drums);
    function clack(t, v) { // a key going down: a click, then a small hollow knock
      noise(t, .009, "bandpass", 2600 + chance() * 1400, 1.6, .5 * v, drums);
      const g = gain(0); osc("triangle", 300 + chance() * 90, t + .004, env(g, t + .004, .16 * v, .001, .003, .035), g); g.connect(drums);
    }
    const BASS = {
      growl(n, t, len, v) { const g = gain(0), end = env(g, t, .5 * v, .004, len * .6, len * .3); osc("sawtooth", hz(n), t, end, g); osc("square", hz(n), t, end, g, -9); g.connect(growl); const s = gain(0); osc("sine", hz(n), t, env(s, t, .4 * v, .004, len * .6, len * .3), s); s.connect(bassBus); },
      sneak(n, t, len, v) { const g = gain(0), f = filter("lowpass", 900, 6), end = env(g, t, .5 * v, .004, len * .5, .16); f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(180, t + .22); osc("sawtooth", hz(n), t, end, f); osc("sine", hz(n), t, end, g); f.connect(g).connect(bassBus); },
      wobble(n, t, len, v) { // the filter opens and shuts in time
        const g = gain(0), f = filter("lowpass", 420, 9), end = env(g, t, .5 * v, .01, len * .8, len * .15), q = beat() / 4;
        for (let i = 0; i * q < len; i++) { const open = [1500, 300, 900, 260, 1900, 500, 240, 1200][i % 8]; f.frequency.setTargetAtTime(open, t + i * q, .022); }
        osc("sawtooth", hz(n), t, end, f); osc("square", hz(n), t, end, f, 11); const s = gain(0); osc("sine", hz(n - 12 < 28 ? n : n - 12), t, env(s, t, .5 * v, .01, len * .8, len * .15), s);
        f.connect(g).connect(fuzz); s.connect(bassBus);
      },
      bounce(n, t, len, v) { const g = gain(0), end = env(g, t, .42 * v, .003, len * .35, .05); osc("triangle", hz(n), t, end, g); osc("square", hz(n), t, env(g, t, .42 * v, .003, len * .35, .05), g).detune.value = 3; g.connect(bassBus); },
      round(n, t, len, v) { const g = gain(0), f = filter("lowpass", 520), end = env(g, t, .62 * v, .012, len * .6, len * .35); osc("triangle", hz(n), t, end, f); osc("sine", hz(n), t, end, f); f.connect(g).connect(bassBus); },
    };
    const LEAD = {
      super(n, t, len, v) { const g = gain(0), f = filter("lowpass", 6500, .9), end = env(g, t, .2 * v, .005, len * .6, len * .3 + .05); for (const c of [-14, 0, 13]) osc("sawtooth", hz(n), t, end, f, c); osc("square", hz(n - 12), t, end, f); f.connect(g).connect(music); },
      chip(n, t, len, v) { // a pulse with a quick little fall at the start
        const g = gain(0), end = env(g, t, .2 * v, .002, len * .45, .07), o = osc("sine", hz(n), t, end, g);
        o.setPeriodicWave(pulse); o.frequency.setValueAtTime(hz(n + 12), t); o.frequency.setValueAtTime(hz(n), t + .018);
        g.connect(music);
      },
      bell(n, t, len, v) { const g = gain(0), end = env(g, t, .36 * v, .006, .04, Math.max(.4, len * .9)); osc("sine", hz(n), t, end, g); const h = gain(0); osc("sine", hz(n) * 3, t, env(h, t, .05 * v, .003, .01, .25), h); g.connect(music); h.connect(music); },
      keys(n, t, len, v) { // an electric piano: one sine ringing inside another
        const g = gain(0), end = env(g, t, .3 * v, .006, len * .3, .5), o = osc("sine", hz(n), t, end, g), m = gain(0);
        m.gain.setValueAtTime(hz(n) * 1.5 * v, t); m.gain.exponentialRampToValueAtTime(hz(n) * .1, t + .35);
        osc("sine", hz(n), t, end, m, 4); m.connect(o.frequency); g.connect(music);
      },
    };
    function pad(notes, t, len, v) {
      const f = filter("lowpass", 1700, .6), g = gain(0), end = env(g, t, .11 * v, Math.min(.25, len * .3), len * .5, len * .4);
      for (const n of notes) for (const c of [-6, 6]) osc("sawtooth", hz(n), t, end, f, c);
      f.connect(g).connect(music);
    }
    function comp(notes, t, len, v) { notes.forEach((n, i) => LEAD.keys(n, t + i * .012, len, v * .42)); } // soft chords, very slightly rolled
    function stab(root, t, v) { const g = gain(0), end = env(g, t, .22 * v, .004, .09, .08); for (const n of [root, root + 7, root + 12]) osc("sawtooth", hz(n), t, end, g); g.connect(fuzz); }
    function thump(t, v = 1) { for (const [d, f, p] of [[0, 62, .9], [.16, 54, .6]]) { const g = gain(0); osc("sine", f, t + d, env(g, t + d, p * v * .7, .008, .03, .15), g); osc("sine", f * 2, t + d, env(g, t + d, p * v * .7, .008, .03, .15), g); g.connect(heart); } }
    function siren(t, v) { for (const [d, n] of [[0, 81], [.11, 80]]) { const g = gain(0), f = filter("lowpass", 2400); osc("square", hz(n), t + d, env(g, t + d, .06 * v, .004, .05, .05), f); f.connect(g).connect(music); } } // his heartbeat line, as an alarm

    function arp(n, t, v) { const g = gain(0), end = env(g, t, .1 * v, .002, .03, .06), o = osc("sine", hz(n), t, end, g); o.setPeriodicWave(pulse); g.connect(music); }

    // --- the band
    let now = MOODS.furious, name = "furious", want = null, running = false, step = 0, at = 0, faster = 1, notes = 0, points = 0, black = false, held = null, last = [];
    const log = []; // what was played, for the tests
    const beat = () => 60 / (now.bpm * faster);
    const digit = (line, i) => (line.length === 1 ? 0 : +line[i % 16] / 9);

    function sixteenth(i, t) { // everything that starts on this sixteenth
      const q = beat() / 4;
      if (i < 0) { // the roll before the drop
        const p = 1 + i / 16;
        if (p < .5 ? i % 2 === 0 : true) snare(t, .25 + .5 * p);
        if (i % 4 === 0) kick(t, .5 + .3 * p);
        if (i > -4 && i % 1 === 0) snare(t + q / 2, .5);
        return;
      }
      const bar = Math.floor(i / 16) % 8, s = i % 16;
      const parts = now.stand ? [now, MOODS.happy] : [now];
      const few = name === "flight"; // the flight starts small and gains a part every few points
      parts.forEach((m, which) => {
        const mode = m.mode, main = which === (now.stand ? (s >= 8 ? 1 : 0) : 0); // in the last stand each has half a bar on top
        if (!which) {
          const k = digit(m.kick, s), sn = m.build ? (bar % 4 === 3 ? .3 + .5 * s / 16 : digit(m.snare, s)) : digit(m.snare, s), h = digit(m.hat, s), c = digit(m.clack, s);
          if (k && !(m.build && bar % 4 === 3 && s >= 12)) kick(t, k); // the build holds its breath before each four bars
          if (sn && (!few || points > 3)) snare(t, sn);
          if (h && (!few || points > 6)) hat(t, h);
          if (c) clack(t, c);
        }
        const chords = CHORDS[mode][bar], chord = chords[Math.min(chords.length - 1, Math.floor(s / 8))], root = pitch(chord[0], mode), up = chord.map((d) => pitch(d, mode)).map((n) => (n < 57 ? n + 12 : n));
        const b = digit(m.line, s);
        if (b && main) { let n = root; while (n > 45) n -= 12; if (n < 33) n += 12; if (m.bass === "growl" && s % 4 === 3) n += 12; BASS[m.bass](n, t, { growl: q * .95, wobble: q * 8, bounce: q * 1.5, round: q * 5, sneak: q * 2 }[m.bass], b); log.push([t, "bass", n, mode]); }
        if (m.stab && main && (s === 0 || s === 3 || s === 6)) stab(root < 45 ? root + 12 : root, t, m.stab);
        if (m.alarm && s % 8 === 4) siren(t, m.alarm);
        if (s % (chords.length > 1 ? 8 : 16) === 0 && m.pad && main) { pad(up, t, beat() * 4 / chords.length, m.pad); for (const n of up) log.push([t, "chord", n, mode]); }
        if (m.comp && (s === 0 || s === 6 || s === 10)) comp(up, t, q * 3, s ? .55 : .8);
        if (m.arp && main && (!few || points > 10)) { const n = up[[0, 1, 2, 1, 0, 2, 1, 2][s % 8]] + (s % 4 === 2 ? 24 : 12); arp(n, t, m.arp * (s % 4 ? .75 : 1)); log.push([t, "arp", n, mode]); }
        let pos = 0; // the theme
        for (const [d, len] of THEME[bar]) {
          if (Math.round(pos * 4) === s && d !== null && main) {
            const n = pitch(d, mode) + (m.lead === "bell" ? 24 : m.lead === "chip" ? 24 : 12);
            LEAD[m.lead](n, t, len * beat(), m.leadGain);
            log.push([t, "theme", n, mode, bar, pos, len]);
            if (few && points > 15) LEAD.bell(n, t + q * 3, len * beat(), .4); // an answer
          }
          pos += len;
        }
      });
      if (black && s % 8 === 0) thump(t, 1);
    }
    function tick(ahead = .12) {
      if (!running) return;
      const t = clock();
      if (at < t - .1) at = t + .03; // after a long pause: carry on from now, do not catch up
      while (at < t + ahead) {
        if (want && step > 0 && step % 16 === 0) { // a new mood comes in on a bar
          const fill = want !== name;
          name = want; now = MOODS[want]; want = null;
          mix.gain.setTargetAtTime(now.vol, at, .03);
          if (fill && step) noise(at, .5, "highpass", 3800, .5, .1, drums, .5);
        }
        if (step === 0 || step > 0 && step % 128 === 0) noise(at, .9, "highpass", 4200, .4, .16, drums, .9); // the crash on the one
        sixteenth(step, at);
        log.push([at, "step", step, name]);
        step++;
        at += beat() / 4;
      }
      if (log.length > 4000) log.splice(0, 2000);
    }
    const next = (grid = 2) => { // the next eighth (or finer), so everything he does lands in the music
      const t = clock() + .01;
      if (!running) return t;
      let u = at, i = step;
      while (u - beat() / 4 >= t) { u -= beat() / 4; i--; }
      while (((i % grid) + grid) % grid) { u += beat() / 4; i++; }
      return Math.max(t, u);
    };
    const straighten = (t) => { for (const p of [bend.offset, tone.frequency, dry.gain, drums.gain, music.gain]) p.cancelScheduledValues(t); bend.offset.setValueAtTime(0, t); effects.gain.setValueAtTime(.8, t); heart.gain.setValueAtTime(.7, t); tone.frequency.setValueAtTime(18000, t); dry.gain.setValueAtTime(1, t); drums.gain.setValueAtTime(.9, t); music.gain.setValueAtTime(.8, t); };

    function begin(mood, from = 0) { // from: the beat to start on. -4 is a bar of drum roll, then the drop
      const t = clock() + .02;
      straighten(t);
      name = mood; now = MOODS[mood]; want = null; black = false; held = null;
      step = Math.ceil(from * 4 - .01); at = t + (step / 4 - from) * beat(); running = true;
      mix.gain.cancelScheduledValues(t); mix.gain.setTargetAtTime(now.vol, t, .015);
      if (from < 0) { const n = noise(t, -from * beat(), "bandpass", 500, 1.4, .3, effects, .02); n.frequency.exponentialRampToValueAtTime(6000, t - from * beat()); }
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
    function sting(d, t, v = 1, len = .14) { const n = pitch(d, now.mode) + 12, g = gain(0), f = filter("lowpass", 2600, 1); osc("square", hz(n), t, env(g, t, .13 * v, .004, len * .4, len), f); f.connect(g).connect(effects); log.push([t, "cue", n, now.mode]); }

    return {
      out, log, get name() { return name; }, get bpm() { return now.bpm * faster; }, get playing() { return running; },
      enter(len = 1.05) { // everything is pulled up, then nothing at all
        const t = clock() + .02;
        straighten(t);
        const n = noise(t, len, "bandpass", 240, 2.2, .5, effects, .03);
        n.frequency.exponentialRampToValueAtTime(5200, t + len);
        const g = gain(0), f = filter("lowpass", 1800), o = osc("sawtooth", 55, t, t + len + .02, f);
        o.frequency.exponentialRampToValueAtTime(440, t + len);
        g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.2, t + len - .03); g.gain.linearRampToValueAtTime(0, t + len);
        f.connect(g).connect(effects);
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
      note() { // each fixed word plays the next note of his theme
        const all = THEME.flat().filter(([d]) => d !== null), [d] = all[notes++ % all.length], t = next(1), n = pitch(d, now.mode) + 24;
        LEAD.bell(n, t, .5, 1.5); LEAD.bell(n + 12, t + .02, .3, .5);
        log.push([t, "note", n, now.mode]);
      },
      near() { const t = clock(); tone.frequency.cancelScheduledValues(t); tone.frequency.setValueAtTime(650, t); tone.frequency.exponentialRampToValueAtTime(18000, t + .55); },
      dark(on) { if (on === black) return; black = on; const t = clock(); for (const [p, v] of [[drums.gain, .9], [music.gain, .8]]) { p.cancelScheduledValues(t); p.setTargetAtTime(on ? 0 : v, t, .03); } },
      hit() { // the tape stops
        const t = clock();
        running = false; want = null; black = false;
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
      win() { // the end of the theme, in major, broad, and then the slow groove
        const t = next(4), q = 60 / 104;
        running = false;
        const v = [[8, 0, 1], [6, 1, 1], [4, 2, 1], [7, 3, 1], [9, 4, 1], [8, 5, 3]];
        for (const [d, w, len] of v) { const n = pitch(d, "major") + 12; LEAD.keys(n + 12, t + w * q * .5, len * q, 1.2); LEAD.super(n, t + w * q * .5, len * q * .5, .8); log.push([t + w * q * .5, "resolve", n, "major"]); }
        for (const [ds, w] of [[[4, 6, 8, 10], 0], [[5, 7, 9], 1.5], [[1, 3, 5, 9], 2.5]]) { comp(ds.map((d) => pitch(d, "major") + 12), t + w * q, q * (w === 2.5 ? 3 : 1), 1.3); BASS.round(pitch(ds[0], "major") - 12, t + w * q, q * 1.6, .9); }
        name = "happy"; now = MOODS.happy; want = null; black = false; step = 0; at = t + q * 5.5; running = true;
        straighten(clock()); mix.gain.setTargetAtTime(now.vol, clock(), .05);
      },
      flight(n) { points = n; if (name !== "flight") want = "flight"; },
      stop() { const t = clock(); running = false; want = null; for (const p of [dry.gain, effects.gain, heart.gain, speech.gain]) { p.cancelScheduledValues(t); p.setTargetAtTime(0, t, .04); } },
      // His voice: one short blip for a letter, in key. Low and rough when he is angry, soft and round when he is not.
      blip(ch, mood = "furious", up = 0) {
        const t = clock() + .005, angry = mood === "furious" || mood === "fuming" || mood === "stand", soft = mood === "happy" || mood === "calm" || mood === "sleepy", c = ch.toLowerCase().charCodeAt(0);
        const n = pitch([1, 3, 5, 6, 8][c % 5], now.mode) + (angry ? 0 : soft ? 24 : 12) + up, len = angry ? .042 : soft ? .07 : .05, g = gain(0), f = filter("lowpass", angry ? 1900 : soft ? 1500 : 2300, 1.2);
        const end = env(g, t, angry ? .34 : soft ? .3 : .24, .003, len * .5, len), o = osc(soft ? "triangle" : "square", hz(n), t, end, f);
        o.frequency.exponentialRampToValueAtTime(hz(n) * (angry ? .9 : 1.04), t + len);
        if (angry) osc("sawtooth", hz(n) * .505, t, end, f); // the growl
        f.connect(g).connect(speech);
        talk.gain.cancelScheduledValues(t); talk.gain.setTargetAtTime(.72, t, .01); talk.gain.setTargetAtTime(1, t + .09, .08); // the band makes room for him
        log.push([t, "blip", n, now.mode]);
      },
      fx(f, to, len, type, v, wait = 0) { const t = clock() + wait, g = gain(0), o = osc(type, f, t, env(g, t, v, .004, len * .2, len), g); o.frequency.exponentialRampToValueAtTime(to, t + len); g.connect(effects); },
      tick,
    };
  }
  return { create, THEME, SCALES, CHORDS, MOODS, pitch };
})();
