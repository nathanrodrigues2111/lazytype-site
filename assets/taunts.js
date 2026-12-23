// What the mascot says in his game. He is a small friendly bot you poked too often: annoyed with a friend, never a villain.
// Plain words, one joke a line, about you, him or what just happened.
// LazyTaunts.pick(kind, facts) -> a line, never one he used lately (remembered between visits). LazyTaunts.fill(text, facts)
// facts: x combo, n tries, s seconds survived, k the key that got you, c clicks on him, r round, p percent calm, l percent last time.
// Voice: understood in one second, sounds spoken, at most 8 words in play and 14 on the result. No lore, no old-fashioned words,
// no school, no font or punctuation jokes, nothing creepy, nothing about what a person is worth.
var LazyTaunts = (() => {
  const POOLS = {
    intro: "You like clicking? Fine. Give me that.|Poke, poke, poke. Look where that got you.|{c} pokes. Was it worth it?|Oh, NOW you stop poking.|You wanted my attention. Congratulations.|Aww, did you think I was just a picture?",
    back: "Look who came crawling back.|You ran away. Very brave.|Back already? Could not live without me?|Oh, it is the poker.|You left. Nobody cried.|Ready to lose again?",
    start: "Trying to get out again? Cute.|Try {n}. This should be quick.|Same plan as last time? It worked so well.|Go on. Impress me. You will not.|I will count to three. You will not make it.|Oh, you are serious.",
    first: "Look at you, tapping.|Wow. One tap. So talented.|It flies! Barely.|Okay, that was one. Now do it again.|Is that your best?|I am shaking. Not really.",
    high: "Where are you going? The door is not up there.|Sky is that way. Exit is not.|Running away? Upwards?|Too high, genius.|That is a ceiling. Hello.|Nice view? Now come back.",
    low: "That is the floor. Say hi.|Going down? Good idea. For me.|Tap. It is the only button.|You know you can go up, right?|Lower. Lower. Perfect. Bye.|Did you fall asleep?",
    hover: "The words are not going to fix themselves.|Just floating? Bold plan.|You do know what a typo is, right?|Take your time. You live here now.|Are you scared of a word?|I am getting mad again. Thanks to you.",
    near: "Ooh. So close to losing.|That was luck. We both know it.|Did you close your eyes there?|You meant to do that. Sure.|Ugh. Next time.|I already had my laugh ready.",
    decoy: "That word was FINE. Can you read?|You broke a good word. Well done.|It was right. You were wrong.|Oops. That one was correct, smarty.|Fixing things that are not broken. Classic.|Read first. Hit second. Easy.",
    missed: "You missed it. It was HUGE.|The typo says bye.|Was that one invisible?|You flew right past it. Impressive.|Need glasses?|That word is still wrong. So are you.",
    try5: "Five tries. And you are getting... no, you are not.|Five! I am having a great day.|Try five. Still mad. Still winning.",
    try10: "Ten tries. Should I get you a pillow?|Ten! You must really like it here.|Ten losses. I am running out of insults.",
    try25: "Twenty five. At this point you are my roommate.|Twenty five tries. Have you met sleep?|Twenty five. I would let you go, but this is fun.",
    try50: "Fifty?! I should charge you rent.|Fifty tries. I almost feel bad. Almost.|Fifty. You are officially furniture.",
    long: "Okay, who is playing for you?|Stop that. You are ruining my fun.|You are good at this? Since when?|{s} seconds? Ugh. Show-off.|Enjoy it. It will not last.|How are you still alive? Rude.",
    mute: "Rude. But you can still read, right?|You can mute me. You cannot leave me.|Fine. I will be sassy in silence.|Too loud for you? Poor thing.",
    pause: "Tired already?|Take a break. You need it. Trust me.|Hiding will not help.|Sure, pause. I am still here. So are you.",
    tab: "Oh, you came back. I won that one too.|Another tab? Did it let you out?|You can switch tabs. You cannot switch me.|Miss me?",
    out: "You poked me. You stay.|Out? Ha. Good one.|Say please. Kidding. Still no.|You should have thought of that before.|No. But nice manners.|Did you try not poking me?",
    combo: "{x} in a row? Who are you?|{x}! Okay, calm down.|Fine. That was a little cool.|Are you dancing? Stop dancing.|{x}. I am not clapping. You are clapping.|Ugh, you have rhythm.",
    broken: "And there it goes. Beautiful.|{x}, and then... that.|You were so close to being cool.|Oops. Was that important?|Back to zero. Classic.",
    filler: "Still here? Of course you are.|You could just say sorry. Too easy?|So. Come here often?|I could do this all day. Can you?|Remember when you poked me? Good times.|Nobody told you to poke me.|You have a lot of tabs you could be in right now.|Do you poke everyone, or am I special?",
    calmer: "I am still mad. Do not smile.|Okay, that was good. Do not get cocky.|Fine. You are not terrible.|I am NOT having fun. You are.|Keep going. I mean, whatever.|That almost made me smile. Gross.|Look at you, being useful.",
    glad: "Wheee!|This is way better.|Hi, friend.|Sorry about before.|Look at us go!|I like you. There, I said it.",
    soft: "Careful, small gap. Not that I care.|One more. You can do it. I mean. Grr.|Almost out. Do not get excited.|I am not smiling. Stop looking.|Do not mess it up now. Or do.",
    flew: "That was so fun!|Again? Please?|We are so good at this.|Best flight ever.|I was not scared at all.",
  };
  // After a loss, written as pairs: the headline and the line below it. # needs a key that got you, ~ needs a fall.
  const LOSS = {
    close: "{p}% calm. ARE YOU KIDDING ME.>I was about to let you out!|{p}%. So close it hurts.>Mostly you. It hurts mostly you.|One more word. ONE.>You could see the door, right? Pretty, isn't it?|You almost got out!>ALMOST. My new favourite word.|So close! And yet, so here.>I had already waved goodbye. Awkward.",
    half: "#{p}% calm.>I was starting to like you. Then: wall.|Not bad.>Do not let it go to your head. You are still stuck.|Halfway out.>And now all the way back in. Ha!|You were doing so well.>Anyway. Welcome back to the start.|Did you see the door?>It saw you too. It closed.",
    low: "{p}% calm.>You made it worse. That takes talent.|Still stuck.>Lucky you. More time with me.|Nope.>You live here now.|And you lose.>I am pretending to be surprised.|#The {k} got you.>It was not even hiding.|#Nice gap, right?>You missed it. Completely.|~You fell.>I did not even touch you.|~Down you go.>The exit is not down there. I checked.",
    quick: "That was it? THAT was it?>I blinked and missed the whole thing.|{s} seconds.>I have had longer sneezes.|Already?>I just locked the door. Let me enjoy it.|Wait.>Was that your big escape?",
    same: "The {k} again? Really?>Are you two dating?|Same wall. Same result.>Try the gap next time. It is the empty part.|Twice! The {k}! Ha!>It is starting to expect you.",
    best: "Your best yet!>And still not out. Ha!|New best: {p}%.>I am not impressed. Okay, a little. Ugh.|New record!>At losing. But still.",
    worse: "{p}% calm.>Last time you had {l}%. Did you play with your elbow?|You were better before.>Did you close your eyes this time?",
    better: "Closer than last time!>The door is still shut, though. I checked. Twice.|{p}% calm.>Up from {l}%. Stop that.",
    tries: "Try {n}.>You really want to get out, huh? Cute.|{n} tries.>At this point I should charge you rent.|Still here?>Of course you are. I locked the door.",
    slow: "{s} seconds.>And I am still mad. The typos, genius. Fix the typos.|You fly so well.>Past every single typo. Impressive.",
  };
  const KEY = "lazytype-game-said3";
  let used = null;
  const load = () => { if (!used) try { used = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { used = {}; } return used; };
  const fill = (text, facts = {}) => text.replace(/\{(\w)\}/g, (_, k) => facts[k] ?? "").replace(/\b1 seconds/, "1 second");
  const fits = (l, facts) => (l[0] === "~" ? !facts.k : facts.k || !/^#|\{k\}/.test(l));
  // The loss screen. The most telling thing about this run decides.
  function loss(f) {
    const kind = f.p >= 90 ? "close" : f.s <= 3 ? "quick" : f.record ? "best" : f.again ? "same" : f.p >= 50 ? "half" : f.l - f.p >= 25 ? "worse" : f.s >= 40 ? "slow" : f.n >= 8 && Math.random() < .4 ? "tries" : f.p - f.l >= 12 && f.n > 1 && Math.random() < .6 ? "better" : "low";
    const [head, text] = pick(kind, f).replace(/^[~#]/, "").split(">");
    return { kind, head, text };
  }
  function pick(kind, facts = {}) {
    const all = (LOSS[kind] ?? POOLS[kind]).split("|"), told = load(), seen = Array.isArray(told[kind]) ? told[kind] : (told[kind] = []);
    let left = all.map((_, i) => i).filter((i) => !seen.includes(i) && fits(all[i], facts));
    if (!left.length) { seen.splice(0, seen.length - 1); left = all.map((_, i) => i).filter((i) => !seen.includes(i) && fits(all[i], facts)); } // all told: start over, but not with the last one
    if (!left.length) left = all.map((_, i) => i).filter((i) => fits(all[i], facts)); // only one of them fits
    const i = left[Math.floor(Math.random() * left.length)];
    seen.push(i);
    try { localStorage.setItem(KEY, JSON.stringify(used)); } catch { /* he may then repeat himself on the next visit */ }
    return fill(all[i], facts);
  }
  return { POOLS, LOSS, pick, loss, fill };
})();
if (typeof module !== "undefined") module.exports = LazyTaunts;
