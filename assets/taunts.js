// What the mascot says in his game: a friendly bot you poked too often. Plain words, about you, him or what just happened.
// LazyTaunts.pick(kind, facts) -> a line, never one he used lately (remembered between visits). LazyTaunts.fill(text, facts)
// facts: x combo, n tries, s seconds survived, k the key that got you, c clicks on him, r round, p percent calm.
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
    dead: "And you lose. Shocking.|Nope. You live here now.|The {k} did not even move. You hit it anyway.|You had ONE job.|Aww. Did that hurt? Good.|That was painful to watch. Do it again.|Still stuck with me. Lucky you.|I did not even try that time.",
    same: "The {k} again? Are you two dating?|Same wall. Same face. Same result.|Twice! I am crying. From laughing.|The {k} sends its regards.|You love that {k}, huh?",
    quick: "That was it? THAT was it?|I blinked. Did I miss anything? No.|{s} seconds. My sneezes last longer.|Were you even trying?|I have seen toast last longer.|Wow. A new low.",
    try5: "Five tries. And you are getting... no, you are not.|Five! I am having a great day.|Try five. Still mad. Still winning.",
    try10: "Ten tries. Should I get you a pillow?|Ten! You must really like it here.|Ten losses. I am running out of insults.",
    try25: "Twenty five. At this point you are my roommate.|Twenty five tries. Have you met sleep?|Twenty five. I would let you go, but this is fun.",
    try50: "Fifty?! I should charge you rent.|Fifty tries. I almost feel bad. Almost.|Fifty. You are officially furniture.",
    long: "Okay, who is playing for you?|Stop that. You are ruining my fun.|You are good at this? Since when?|{s} seconds? Ugh. Show-off.|Enjoy it. It will not last.|How are you still alive? Rude.",
    almost: "So close! And yet, so here.|I was about to let you go! Oh well.|You almost got out. ALMOST. Ha!|One more word. ONE. And you hit a wall.|I had already waved goodbye. Awkward.|You could see the door, right? Pretty, isn't it?",
    mute: "Rude. But you can still read, right?|You can mute me. You cannot leave me.|Fine. I will be sassy in silence.|Too loud for you? Poor thing.",
    pause: "Tired already?|Take a break. You need it. Trust me.|Hiding will not help.|Sure, pause. I am still here. So are you.",
    tab: "Oh, you came back. I won that one too.|Another tab? Did it let you out?|You can switch tabs. You cannot switch me.|Miss me?",
    out: "You poked me. You stay.|Out? Ha. Good one.|Say please. Kidding. Still no.|You should have thought of that before.|No. But nice manners.|Did you try not poking me?",
    best: "Your best yet! Still not out. Ha!|New record! At losing.|You got better. I got better at laughing.|Personal best. Personal worst: still stuck.",
    combo: "{x} in a row? Who are you?|{x}! Okay, calm down.|Fine. That was a little cool.|Are you dancing? Stop dancing.|{x}. I am not clapping. You are clapping.|Ugh, you have rhythm.",
    broken: "And there it goes. Beautiful.|{x}, and then... that.|You were so close to being cool.|Oops. Was that important?|Back to zero. Classic.",
    filler: "Still here? Of course you are.|You could just say sorry. Too easy?|So. Come here often?|I could do this all day. Can you?|Remember when you poked me? Good times.|Nobody told you to poke me.|You have a lot of tabs you could be in right now.|Do you poke everyone, or am I special?",
    calmer: "I am still mad. Do not smile.|Okay, that was good. Do not get cocky.|Fine. You are not terrible.|I am NOT having fun. You are.|Keep going. I mean, whatever.|That almost made me smile. Gross.|Look at you, being useful.",
    glad: "Wheee!|This is way better.|Hi, friend.|Sorry about before.|Look at us go!|I like you. There, I said it.",
  };
  const KEY = "lazytype-game-said3";
  let used = null;
  const load = () => { if (!used) try { used = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { used = {}; } return used; };
  const fill = (text, facts = {}) => text.replace(/\{(\w)\}/g, (_, k) => facts[k] ?? "").replace(/^1 seconds/, "1 second");
  function pick(kind, facts = {}) {
    const all = POOLS[kind].split("|"), told = load(), seen = Array.isArray(told[kind]) ? told[kind] : (told[kind] = []);
    let left = all.map((_, i) => i).filter((i) => !seen.includes(i) && (facts.k || !all[i].includes("{k}")));
    if (!left.length) { seen.splice(0, seen.length - 1); left = all.map((_, i) => i).filter((i) => !seen.includes(i) && (facts.k || !all[i].includes("{k}"))); } // all told: start over, but not with the last one
    const i = left[Math.floor(Math.random() * left.length)];
    seen.push(i);
    try { localStorage.setItem(KEY, JSON.stringify(used)); } catch { /* he may then repeat himself on the next visit */ }
    return fill(all[i], facts);
  }
  return { POOLS, pick, fill };
})();
if (typeof module !== "undefined") module.exports = LazyTaunts;
