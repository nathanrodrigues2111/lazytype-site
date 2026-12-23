// What the mascot says in his game: a friendly bot you poked too often. Plain words, about you, him or what just happened.
// LazyTaunts.pick(kind, facts) -> a line, never one he used lately (remembered between visits). LazyTaunts.fill(text, facts)
// facts: x combo, n tries, s seconds survived, k the key that got you, c clicks on him, r round, p percent calm.
var LazyTaunts = (() => {
  const POOLS = {
    intro: "You like clicking? Fine. Give me that.|STOP. POKING. ME.|You poked me {c} times. {c}!|I was napping, you know.|Okay. My turn now.|What did I ever do to you?",
    back: "Oh. You are back.|You left. I noticed.|Come to say sorry?|You ran away last time.|I am still mad, by the way.|Missed me?",
    start: "Trying to get out again?|Try {n}. I can do this all day.|Again? Really?|Same plan as last time?|I just sat down.|Okay. Here we go.|You asked for this.",
    first: "Oh, you can fly. Great.|Here we go.|Okay. That is a start.|Fine. Show me.|You are really doing this?|Good luck. I mean, bad luck.",
    high: "Too high!|Where are you going?|Nothing up there.|Come back down.|That is the ceiling.|Bonk incoming.",
    low: "Too low!|Up! Go up!|That is the floor.|Flap. Please.|You are sinking.|Hello? Tap!",
    hover: "Fix a word already.|You are just floating.|The words are right there.|I am getting angry again.|Stop hiding.|Any word. Just one.",
    near: "Whoa.|That was close. Boo.|Lucky.|How did you miss that?|Ugh. Almost.|I held my breath. Rude.",
    decoy: "That one was FINE!|It was already right!|Why would you fix that?|You broke a good word.|Nooo. That was correct.|Read first. Then hit.",
    missed: "You missed one.|It was right there.|Hello? The typo?|I saw it. You did not.|Bye bye, typo.|You flew right past it.",
    dead: "Nope. You live here now.|Still stuck with me.|You are not getting out like that.|The {k} got you. Ha!|You flew into a wall. Again.|I win. You lose. I love this.|Ouch. Anyway, I win.|That looked like it hurt. Good.|You had one job. Do not hit the {k}.|And that is why you do not poke me.|Boom. Still mad, by the way.",
    same: "The {k} again? Really?|You and the {k} should talk.|Same wall. Same you.|The {k} did not move. You know that, right?|Twice! The same one! Ha!",
    quick: "That was it?|I blinked and missed it.|{s} seconds. My sneezes last longer.|Were you even trying?|I did not even get to yell.|Did you mean to do that?",
    try5: "Five tries. Still mad.|Five! And I am not even tired.|Try five. How is it going?",
    try10: "Ten tries. Wow. Okay.|Ten. Do you want some water?|Ten tries and you are still here.",
    try25: "Twenty five. You really want that pointer.|Twenty five tries. I respect it.|Twenty five! Take a break. I will wait.",
    try50: "Fifty?! Okay, you are not normal.|Fifty tries. I am kind of proud.|Fifty. Why was I mad again?",
    long: "Wait, you are good at this?|Stop being good.|Okay, who is helping you?|I do not like this.|How are you still alive?|{s} seconds?! Hey!",
    almost: "I was about to let you go!|Noooo. I mean, yes! I win!|One more word. ONE.|I had the hug ready.|So close it hurts. Mostly you.|You had it! You HAD it!",
    mute: "Rude.|I was still talking.|Fine. I will be angry quietly.|You can mute me. You cannot stop me.",
    pause: "Take your time. I am still mad.|Snack break? Bring me one.|I will wait. Angrily.|Paused. Not forgiven.",
    tab: "Where did you go?|Hey. I was being angry at you.|You left me on read.|Was that tab more fun than me?",
    out: "You poked me. You stay.|No.|You started this.|Nope. You poked me.|Say sorry first.|You are not going anywhere.|Ha. No.",
    best: "Your best so far! Still lost. But wow.|New best! I hate that I am impressed.|Better than ever. Still not enough. Ha!|Your best yet. Do not get used to it.",
    combo: "{x} in a row? Hey!|Are you dancing?|Fine, that was cool.|{x}! Stop that!|Okay, you have rhythm.|{x}. I am not impressed. Much.",
    broken: "And it is gone.|You were doing so well.|Oops.|There goes your {x}.|Lost the beat. Ha.",
    gradeS: "Okay, that was amazing. Do not tell anyone.|Wow. I forgot to be mad.",
    gradeA: "That was really good. I hate it.|You are scaring me a little.",
    gradeB: "Not bad. You still lost, though.|Pretty good. For someone who pokes people.",
    gradeC: "You lost. But I have seen worse.|Okay-ish. I still win.",
    gradeD: "That did not go well, did it?|You lost. I had fun, though.",
    gradeF: "Were your eyes open?|That was bad. I loved it.",
    filler: "I am so mad right now.|You could just say sorry.|That was my EYE.|Who pokes a face?|I was having a nice day.|Do you poke all your friends?|I am not done being angry.|You are lucky I am small.",
    calmer: "I am still mad. I think.|Why was I angry again?|Okay, that was a nice one.|Do not tell anyone, but this is fun.|I might have yelled too much.|Keep going. I mean, grr.|You are not that bad.",
    glad: "Wheee!|This is way better.|Hi, friend.|Sorry about before.|Look at us go!|I like you. There, I said it.",
  };
  const KEY = "lazytype-game-said2";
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
