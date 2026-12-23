// Two games behind the mascot, on one engine.
// Angry him: poke the face often enough and he folds the page up and takes your mouse pointer. You fly it. Fix words to calm him
// and he gives it back.
// Happy him: once calmed he takes you flying. Later, stroke him for two seconds (or hold Enter) and he offers it again.
// Works under an extension page's CSP. Needs face.js; uses bubble.js when it is there. score.js (the music and his voice) and taunts.js
// (what he says) sit in the same folder and are loaded from here; without them he plays in silence and says little.
// LazyGame.attach(face, { color, button }) wires clicks and Enter on a LazyFace: he gets angrier, says so, cools down, then snaps.
//   color: () => "#rrggbb", his colour now. button: what to click, else the nearest button or the face's parent.
//   rest: () => the mood he goes back to after being stroked, "idle" when left out. Returns { hit() }.
// LazyGame.open({ color, from, done, fly }) starts one straight away. done({ won, friend, spared }) runs when it is closed; friend: he has forgiven them, spared: he let them go once. LazyGame.now: the running game.
var LazyGame = (() => {
  const SRC = typeof document !== "undefined" && document.currentScript?.src;
  const sibling = (file, then) => { if (!SRC) return; const s = document.createElement("script"); s.src = SRC.replace(/game\.js/, file); s.onload = then; document.head.append(s); };
  sibling("score.js", () => api.now?.listen()); sibling("taunts.js"); // after a refresh the game is there before its music
  let called = false; // the leaderboard: asked for a little early, because its ticket has to be older than the run
  const board = () => { if (typeof LazyBoard !== "undefined") LazyBoard.start(); else if (!called) { called = true; sibling("board.js", () => LazyBoard.start()); } };
  const FONT = '-apple-system, "Segoe UI Variable Display", Inter, system-ui, "Segoe UI", Roboto, sans-serif';
  const BEST = "lazytype-game-calm", SCORE = "lazytype-game-best"; // the round and seconds, and the score in the air
  const stored = (key) => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } }; // storage can be blocked
  const store = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* it then lasts for this visit */ } };
  const count = (key) => { const n = Math.floor(stored(key)); return n > 0 && n < 1e6 ? n : 0; }; // whatever else is in there counts as nothing
  let tamed = false; // he has been calmed once, so he can be asked for a flight
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const rand = (a, b) => a + Math.random() * (b - a);
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const make = (tag, cls, text) => Object.assign(document.createElement(tag), { className: cls || "", textContent: text || "" });
  const mixed = (a, b, m) => a.map((v, i) => Math.round(v + (b[i] - v) * m));
  // The one spring everything here settles with, as a curve from 0 to 1.
  const settle = (p) => (p <= 0 ? 0 : p >= 1 ? 1 : 1 - Math.exp(-6.2 * p) * (Math.cos(9 * p) + .69 * Math.sin(9 * p)));

  // The same keycap as on the site's first screen (.cap in site/index.html). qa/site-test.js checks that they stay equal.
  const CAP = { box: "border-radius: 13px;", dark: "background: #232327; box-shadow: inset 0 1px 0 #ffffff2e, 0 6px 0 #111113, 0 6px 0 1px #ffffff1f;",
    go: "background: var(--fill); box-shadow: inset 0 1px 0 #ffffff59, 0 6px 0 var(--lip);", pressed: "box-shadow: inset 0 1px 0 #ffffff2e, 0 1px 0 #111113;" };

  let styled = false;
  function style() {
    if (styled) return;
    styled = true;
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(`
      .lg-say { position: fixed; z-index: 2147483000; left: 0; top: 0; padding: 9px 14px; border-radius: 12px; background: #f5f5f7; color: #000; font: 600 15px/1.3 ${FONT};
        box-shadow: 0 6px 24px #0006; pointer-events: none; opacity: 0; transition: opacity .15s; white-space: nowrap; }
      .lg-say.on { opacity: 1; }
      .lg { position: fixed; inset: 0; width: 100%; height: 100%; height: 100dvh; max-width: none; max-height: none; margin: 0; padding: 0; border: 0; overflow: hidden; background: none; color: #f5f5f7;
        font: 500 17px/1.45 ${FONT}; letter-spacing: normal; text-align: center; -webkit-user-select: none; user-select: none; touch-action: none; overscroll-behavior: contain; -webkit-tap-highlight-color: transparent; }
      .lg::backdrop { background: none; }
      .lg canvas { position: absolute; inset: 0; width: 100%; height: 100%; outline: none; }
      .lg.taken canvas { cursor: none; }
      .lg.taken.lg-hand > canvas { cursor: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='36' height='36'%3E%3Ccircle cx='18' cy='18' r='11' fill='none' stroke='%23000' stroke-width='5'/%3E%3Ccircle cx='18' cy='18' r='11' fill='none' stroke='%23fff' stroke-width='2'/%3E%3Ccircle cx='18' cy='18' r='2.5' fill='%23fff' stroke='%23000'/%3E%3C/svg%3E") 18 18, crosshair; }
      .lg-ui { position: absolute; inset: 0; opacity: 0; transition: opacity .2s; pointer-events: none; }
      .lg.on .lg-ui { opacity: 1; }
      .lg-hud { position: absolute; left: 0; right: 0; top: max(20px, env(safe-area-inset-top)); display: grid; justify-items: center; gap: 8px; font-size: 13px; line-height: 1.3; font-variant-numeric: tabular-nums; color: #b4b4bb; transition: opacity .2s; }
      .lg-meter { width: min(260px, 28vw); height: 30px; }
      .lg-score { font-size: clamp(40px, 10vmin, 72px); font-weight: 600; line-height: 1; letter-spacing: -.045em; color: #f5f5f7; }
      .lg-bar { position: absolute; z-index: 1; top: max(14px, env(safe-area-inset-top)); left: max(14px, env(safe-area-inset-left)); right: max(14px, env(safe-area-inset-right)); display: flex; gap: 12px; }
      .lg-exit { margin-left: auto; display: flex; flex-direction: row-reverse; align-items: center; gap: 12px; font-size: 12px; color: #9a9aa2; }
      @media (orientation: portrait), (max-width: 1000px) { .lg-exit { flex-direction: column; align-items: flex-end; gap: 10px; } }
      @media (max-width: 480px) { .lg .lg-exit button { max-width: 29vw; } .lg .lg-exit button { padding: 0 9px; font-size: 13px; line-height: 1.05; white-space: normal; text-align: center; } }
      .lg button.plain:not(:focus-visible) { position: absolute; width: 1px; height: 1px; min-height: 0; padding: 0; overflow: hidden; clip-path: inset(50%); }
      .lg-voice { position: absolute; left: 50%; bottom: max(12px, env(safe-area-inset-bottom)); transform: translate(-50%, 12px); display: flex; align-items: center; gap: 12px; box-sizing: border-box; width: max-content; min-width: min(320px, 86vw); max-width: min(560px, calc(100% - 24px)); padding: 8px 18px 8px 10px;
        border-radius: 16px; background: #000; box-shadow: 0 0 0 1px color-mix(in srgb, var(--mood, #888) 70%, #000), inset 0 1px 0 #ffffff24, 0 0 26px color-mix(in srgb, var(--mood, #888) 26%, transparent); font-size: 16px; font-weight: 600; line-height: 1.3; letter-spacing: -.01em; text-align: left; opacity: 0; transition: opacity .16s, transform .32s cubic-bezier(.3, 1.6, .5, 1); }
      .lg-voice.on { opacity: 1; transform: translate(-50%, 0); }
      .lg-voice canvas { position: static; width: 36px; height: 36px; flex: none; }
      .lg-voice p { margin: 0; flex: 1; text-wrap: pretty; }
      .lg-voice::after { content: ""; border: solid transparent; border-width: 6px 5px 0; border-top-color: currentColor; opacity: 0; align-self: flex-end; margin: 0 -6px 3px 0; }
      .lg-voice.said::after { opacity: .8; animation: lg-more .9s steps(2) infinite; }
      @keyframes lg-more { 50% { transform: translateY(3px); } }
      .lg-voice.big { bottom: max(9%, 84px); min-width: min(620px, calc(100% - 24px)); max-width: min(720px, calc(100% - 24px)); padding: 16px 24px 16px 16px; gap: 18px; font-size: clamp(19px, 3.4vmin, 27px); border-radius: 22px; }
      .lg-voice.big canvas { width: 64px; height: 64px; }
      .lg em { font-style: normal; visibility: hidden; }
      .lg button { all: unset; box-sizing: border-box; pointer-events: auto; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 10px; ${CAP.box} ${CAP.dark}
        height: 44px; min-width: 44px; padding: 0 15px; font: 600 15px/1 ${FONT}; color: #f5f5f7; white-space: nowrap; transition: transform .3s cubic-bezier(.3, 1.9, .5, 1), box-shadow .09s, filter .2s; }
      .lg button.go { ${CAP.go} color: var(--on); }
      .lg-row button.quiet { background: none; box-shadow: none; color: #c7c7cd; padding: 0 12px; font-size: 16px; font-weight: 500; } .lg-row button.quiet:active { transform: none; box-shadow: none; opacity: .6; }
      .lg button:hover { filter: brightness(1.14); }
      .lg button:active, .lg button.down { transform: translateY(5px); ${CAP.pressed} transition-duration: .05s; }
      .lg:not(.lg-keys) .go:focus-visible { outline: none !important; }
      .lg button:focus-visible { outline: 2px solid var(--mood); outline-offset: 5px; }
      .lg button:disabled { opacity: .4; cursor: default; }
      .lg-mid button { height: 54px; min-width: 54px; padding: 0 20px; font-size: 18px; }
      .lg button i { font: 500 12px/1 ${FONT}; font-style: normal; opacity: .66; }
      @media (pointer: coarse) { .lg button i { display: none; } }
      .lg svg { width: 20px; height: 20px; fill: none; stroke: currentColor; stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; }
      .lg svg .wave { opacity: 0; } .lg [aria-pressed=true] .wave { opacity: 1; animation: lg-wave 1.1s ease-in-out infinite; } .lg [aria-pressed=true] .wave + .wave { animation-delay: .18s; } .lg [aria-pressed=true] .mute { opacity: 0; }
      @keyframes lg-wave { 50% { opacity: .35; transform: translateX(1px); } }
      .lg-mid { position: absolute; left: calc(20px + env(safe-area-inset-left)); right: calc(20px + env(safe-area-inset-right)); bottom: max(9%, 84px); display: grid; justify-items: center; gap: 8px; text-shadow: 0 0 14px #000, 0 0 4px #000; }
      .lg-mid button { text-shadow: none; }
      .lg-mid b { font-size: clamp(34px, 8.6vmin, 80px); font-weight: 600; letter-spacing: -.045em; line-height: 1.08; text-wrap: balance; font-variant-numeric: tabular-nums; }
      .lg-mark { display: flex; align-items: center; justify-content: center; gap: 16px; max-width: 100%; margin-top: 2px; }
      .lg-mark > div { display: grid; gap: 5px; }
      .lg canvas.lg-stamp { position: static; flex: none; width: clamp(76px, 15vmin, 118px); height: clamp(76px, 15vmin, 118px); }
      .lg-mid .lg-ink { font-size: clamp(17px, 2.7vmin, 23px); font-weight: 600; line-height: 1.25; letter-spacing: -.015em; color: #f5f5f7; max-width: 19em; text-wrap: balance; }
      .lg-mark.whole .lg-ink, .lg-mark.whole .lg-tally { text-align: left; }
      .lg-mid .lg-tally { display: flex; flex-wrap: wrap; justify-content: center; gap: 2px 18px; font-size: 15px; font-variant-numeric: tabular-nums; } .lg-mark.whole .lg-tally { justify-content: flex-start; } .lg-tally b.lg-best { font-size: inherit; letter-spacing: 0; color: #fff; box-shadow: 0 2px 0 var(--fill); }
      .lg-mid.under { bottom: 16px; } .lg-mid.under b { display: none; } .lg-mid.under .lg-row { margin-top: 4px; }
      .lg-mid b.long { font-size: clamp(24px, 5.6vmin, 44px); }
      .lg-mid b, .lg-mid p { justify-self: stretch; }
      .lg-mid p { margin: 0; text-wrap: balance; color: #c7c7cd; }
      .lg-mid .lg-meter { width: min(420px, 76vw); height: 44px; }
      .lg-row { display: flex; flex-wrap: wrap; justify-content: center; gap: 14px; margin-top: 16px; }
      .lg-row:empty, .lg [hidden] { display: none; }
      @media (max-width: 340px) { .lg-meter { width: 72px; } }
      @media (max-height: 460px) { .lg-voice.high { min-width: 0; max-width: max(230px, calc(100% - 400px)); } .lg-voice.big { bottom: 12px; padding: 8px 18px 8px 10px; font-size: 17px; border-radius: 16px; min-width: 300px; } .lg-voice.big canvas { width: 40px; height: 40px; } .lg-mid.under { bottom: 10px; } .lg-mid { bottom: 24px; gap: 4px; } .lg-row { margin-top: 8px; } .lg-mid button { min-height: 46px; }
        .lg-mid:not(.under) { left: 45%; right: calc(16px + env(safe-area-inset-right)); bottom: auto; top: calc(50% + 20px); transform: translateY(-50%); } .lg-mid:not(.under) b { font-size: clamp(22px, 3.5vw, 34px); white-space: nowrap; } .lg-mid .lg-meter { width: min(300px, 40vw); height: 30px; }
        .lg-mid .lg-ink { font-size: 16px; } .lg canvas.lg-stamp { width: 70px; height: 70px; } .lg-mark { gap: 12px; }
        .lg .lg-exit { flex-direction: row-reverse; align-items: center; gap: 12px; }
        .lg-voice.high.beside { left: 22.5%; min-width: 0; max-width: 42%; font-size: 15px; } }`);
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  }

  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const lum = (c) => c.reduce((s, v, i) => { v /= 255; return s + [.2126, .7152, .0722][i] * (v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); }, 0);
  // It is always dark in here, whatever the page looks like.
  const INK = "#f5f5f7", RED = "#ff3830", ORANGE = "#ff9f40", AMBER = "#ffbe55";

  // His mind, which is what the page is made of. n: how often he was poked. w: the word that was just fixed.
  const THOUGHTS = {
    furious: "WHO POKES A FACE.|NOT A BUTTON.|OH, NOW YOU ARE SORRY?|YOU STARTED THIS.|WAS IT FUN? WAS IT?|THAT WAS MY EYE, GENIUS.|KEEP POKING. SEE WHAT HAPPENS.|YOU LIVE HERE NOW.|NICE TRY.|NOPE.|HA.|STAY.|POKE ME AGAIN. I DARE YOU.|SMOOTH MOVE.|GOOD JOB. YOU MADE ME MAD.|I WAS NAPPING.|HOW WOULD YOU LIKE IT.|THE DOOR? WHAT DOOR.|YOU WANTED ATTENTION.|WELL, YOU GOT IT.|GREAT IDEA, POKING ME.|SO BRAVE. SO TRAPPED.|NO EXIT FOR YOU.|CRY ABOUT IT.|ENJOY YOUR STAY.",
    fuming: "{n} pokes. I counted them all.|Do you poke everyone, or am I special?|You could say sorry. Too hard?|Still mad. Still cute.|Lost? The exit is... not here.|Take your time. You are not leaving.|You fly like you poke. Badly.|I am having fun. Are you?|This is what you get.|You should see your face right now.|Is this going how you planned?|I have all day. Do you?|Wow. So good at being trapped.|You look nervous.|Need a hint? Do not poke people.|Oh no, a wall. Scary.|I bet you regret it now.|Who is laughing now? Me.|You picked the wrong face.|Comfy in there?|Try harder.|Aww, look at you trying.|Not even close.|I could open the door. But no.|Bless your little pointer.",
    annoyed: "Fine. That was okay. For you.|Whatever. I am not impressed.|I am not looking. Okay, I looked.|You want a medal?|Do not get cocky.|One nice word and you think we are friends?|Yeah, yeah. Good for you.|I have seen better.|Not today, though.|Stop being helpful. It is weird.|You missed a spot.|Oh, so you CAN read.|I guess you are not useless.|Do not smile at me.|Took you long enough.|That one was easy.|Even I could do that. And I have no hands.|You still owe me a nap.|Slow clap.|Okay, show-off.|I am still mad. Mostly.|Keep going. Not that I care.|Hmpf.|Look who learned to fly.|I will allow it.",
    calm: "Okay, that was nice. Ugh.|I am still a bit mad. Shush.|You are not the worst.|Fine, you are kind of good at this.|I am not smiling. That is my face.|Maybe I yelled. Maybe you deserved it.|Do not make me like you.|That was sweet. Gross.|You can stop trying so hard. No, wait, keep going.|I might let you out. Might.|My eye is fine now, since you asked. You did not.|This is almost fun. Almost.|You are growing on me. Like a rash.|Okay, you can be cute too.|Do NOT poke me again.|I had a whole speech ready. Forgot it.|Was I that loud?|You are lucky I am nice.|We are NOT friends. Yet.|Just a few more words.|You did all this just to leave? Rude.|I see the door from here. Do you?|I am getting soft. Stop it.|You win a little.|Fine. Better.",
    happy: "You are okay.|This is nice.|Best friends?|Sorry I yelled.|Nap later?|I like you.|Look, no mistakes!|You fixed everything.|I feel great.|Thank you.|High five!|You are fun.|Stay a while.|We are good now.|I am so happy.|Let us never fight again.|You are my favourite.|No more poking, okay?|What a nice day.|I was being silly.|You are pretty cool.|Yay.|All better.|Let us fly!|Hugs.",
    sleepy: "So sleepy.|Is it late?|Five more minutes.|Yawn.|You should sleep too.|My eyes are closing.|This is cozy.|Good night. Almost.|Wake me up if we crash.|Shhh.|I love naps.|Just resting my eyes.|Are you tired?|Zzz.|I am awake. I am awake.|So soft.|Nap time soon.|Night night.|One more flight. Then bed.|Still here. Barely.",
    dreamy: "We are so high up.|Wow.|Look how far we came.|I can see everything.|Is this a dream?|It is so pretty up here.|I could do this forever.|Do not wake me up.|Everything is tiny.|We are flying!|I never want to land.|Hello, clouds.|You and me.|This is the best.|How are we doing this?|I am not scared. Are you?|So quiet up here.|Hold on to me.|Amazing.|More. More!",
    stand: "I am fine.|I AM NOT FINE.|You are pretty good.|DO NOT TELL THEM THAT.|Maybe let them go?|OVER MY DEAD PIXEL.|They did say sorry. Sort of.|THEY DID NOT.|They fixed all the words.|THEY POKED ME {n} TIMES.|I kind of like them.|NO YOU DO NOT.|One more word.|DO NOT GIVE THEM IDEAS.|Look at them go.|STOP CHEERING FOR THEM.|Just open the door.|WHAT DOOR.|I am tired of being mad.|THEN DRINK SOMETHING.|We could be friends.|EW.|Almost okay.|NOT EVEN CLOSE.|I want a hug.|FROM THEM?!",
  };
  const EVENTS = {
    fixed: "{w}. Better.|You fixed {w}. Okay, nice.|{w}. Fine, that helped.",
    wee: "Wheee!|That was close!|Whoa!|Do it again!",
    laugh: "HA!|Hahaha!|Got you!|That was funny.",
    glad: "{w}! Thank you!|You fixed {w}!|{w}. Perfect.",
    far: "Look how far we are!|We are so high!",
    near: "Lucky.|Ooh, almost.|Try closing your eyes next time.",
    loss: "HA. Got you.|And that is that.|Too easy.",
    out: "Leaving? Cute.|You poked me. You stay.|What door?",
    long: "Okay, stop being good.|Who taught you this? I want a word.",
  };
  const OMENS = {
    wind: "Is it windy in here? It will be.", squeeze: "Those gaps look too comfy.", swap: "Maybe I fix one myself. Watch.", blink: "I know where the light switch is.", warn: "I have something to show you.",
  };
  const BIG = {
    furious: 'NO|STOP|WHY|OUT',
    fuming: 'again|really|{n}|ow',
    annoyed: 'fine|noted|sigh|sure',
    calm: 'hm|rain|nap|soup',
    happy: 'yes|stay|warm|good', sleepy: 'zzz|shh|nap|mmm', dreamy: 'wow|yay|up|fly',
    stand: 'yes|NO|maybe|NEVER',
  };
  const TYPOS = [["teh", "the"], ["thier", "their"], ["wich", "which"], ["freind", "friend"], ["recieve", "receive"], ["alot", "a lot"], ["becuase", "because"], ["wierd", "weird"],
    ["adress", "address"], ["untill", "until"], ["tommorow", "tomorrow"], ["definately", "definitely"], ["seperate", "separate"], ["dont", "don't"], ["realy", "really"], ["beleive", "believe"]];
  const STACKS = ["SORRY", "LATER", "MAYBE", "TYPING", "DRAFT", "REPLY", "OOPS", "QWERTY", "PLEASE", "SHIFT", "ESCAPE", "COMMA"];
  const HIT = [(k) => `The ${k} was not even hiding.`, (k) => `You flew right into the ${k}. On purpose?`, (k) => `The ${k} did not move. You did.`];
  const FELL = ["You fell. I did not even touch you.","Down you go. Gravity is on my team."];
  const DECOYS = ["the", "their", "which", "friend", "receive", "because", "weird", "until", "really", "don't", "address", "believe"];
  const WARNINGS = [["Notice","You are still trapped."],["Warning","You are about to lose."],["Error","Skill not found."],["Reminder","You did this to yourself."],["Update","Still not letting you go."],["Alert","Made you look."]];
  const VOICE = {
    wind: ["Oops, did I blow you away?","Hold on tight. Or do not."],
    squeeze: ["Too easy? Let me fix that.","Getting tight in here, huh?"],
    blink: ["Lights out. Good luck.","Afraid of the dark?"],
    swap: ["Look again, genius.","I changed one. Find it. Or do not."],
    warn: ["Look over there!","Ooh, what is that?"],
    hold: ["Ugh, fine. Go through.","I am holding it. Hurry up."],
    feint: ["Ha! Gotcha.","You fell for that? Really?"],
    stand: ["You thought it was over? Cute.","One more round, sweetie."],
    worse: ["Again? Okay. This one is worse. You asked."],
    relapse: ["And you ruined it.","We were having a moment!"],
    bye: ["Leaving? After all we had?","Fine. Go. See if I care."],
    cool: ["Okay. Not bad."],
    win: [""],
  };
  const ASK = ["Please let me out", "Pretty please", "I said please"], NOPE = ["No. But that was polite.", "Still no. Still polite.", "Aww. No."], STAY = ["See? I knew you liked it here.", "Aww. You want to stay."], FOOLED = ["You really thought I would let you out?", "Ha! Every single time.", "You pressed it AGAIN?"];
  const FRIEND = ["Good game. Come back any time.", "Still friends. I checked.", "Back already? I'll be right here."];
  const LAUGH = ["Ow. Again?","Hahaha. Oops.","My fault. I was looking at the view.","We crashed! That was fun."];
  const CLOSE = [[15,"Not even close."],[35,"Aww. Nice try."],[60,"Halfway to nowhere."],[80,"Ooh. So close."],[101,"You almost got out!"]];

  const BORED = ["Okay, I am bored. You can go.", "Fine. Go. But say sorry next time."];
  const ONCE = ["Ugh, fine. Go. This happens once.", "Five times? Okay, that's just sad. Out.", "One exception. Don't get used to it."], LATER = ["You had your one exception. Hope it was worth it.", "Nope. I was nice once. Never again."];
  const SPARED = "lazytype-game-spared";
  let nice = false; // also when storage is blocked
  const spent = () => nice || stored(SPARED) === 1;
  const FRESH = ["You thought you could escape?", "You thought refresh would work?", "Refresh again? Cute.", "It did not work the first time either.", "That is {r} refreshes. I am still here.", "You know I live here, right?", "Keep going. That button is not scared of you.", "Still me.", "Hi. Again.", "Did you miss me?", "Refresh number {r}. I am counting."];
  // He has you: kept for this tab, and in the installed app, which has no tab to come back to, for a few minutes.
  const HELD = "lazytype-held", APP = matchMedia("(display-mode: standalone)").matches;
  const hold = (v) => { try { const at = APP ? localStorage : sessionStorage; if (v) at.setItem(HELD, JSON.stringify({ ...v, at: Date.now() })); else at.removeItem(HELD); } catch { /* then a refresh gets you out */ } };

  // World units: the pointer is about 36 long, he is 54 across. Everything is tuned in these and scaled to the screen.
  // His temper, 1 to 0, makes everything faster and twitchier. Every round is a notch harder.
  const COL = 66, KEY = 54, SIZE = 54, STEP = 1 / 120;
  // Everything keeps to the beat: one column a bar. The tempo belongs to his mood and is the same as in score.js.
  const BPM = { furious: 160, fuming: 152, annoyed: 140, calm: 128, stand: 164 }, PITCH = 345;
  const rateOf = (round) => 1 + Math.min(round - 1, 6) * .045, coolOf = (round) => Math.max(.6, 1 - (round - 1) * .1), speedOf = (mood, round) => PITCH / 240 * BPM[mood] * rateOf(round);
  const flightBpm = (n) => 136 + Math.min(n, 50) * .7;
  const gravityOf = (heat) => 1420 + 260 * heat, flapOf = (heat) => -412 - 44 * heat;
  const gapOf = (round) => Math.max(156, 208 - (round - 1) * 14), swayOf = (round) => Math.min(32, (round - 1) * 11);
  // The flight is the easy one: no tricks, wide gaps, and it only speeds up as you go.
  const flightGap = (n) => Math.max(170, 228 - n * 1.6), flightSpeed = (n) => PITCH / 240 * flightBpm(n);
  const SHUT = 140; // the narrowest a stack is ever slid to
  const COOL = { typo: 1.75, gap: .4 }, HEAT = { near: 1, left: 1.8, decoy: 4.5, safe: .7 }; // hundredths; safe: per second without fixing anything
  // His tricks, in the order he brings them in. Each starts with a tell in his eyes.
  const TRICKS = ["wind", "squeeze", "swap", "blink", "warn"];

  const REST = -1.96; // how a pointer sits on a screen: tip up and a little to the left
  let pokes = 0; // how often he was clicked, all told
  let hand = null; // where the real pointer, or the last finger, is

  function open({ color, from, done, fly = false, holds = false, again = null } = {}) { // holds: a refresh does not get you out. again: what was remembered when it happened
    if (api.now) return api.now;
    style();
    const hex = color?.() ?? LazyFace.DEFAULT_COLOR, calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fill = /^#4da3ff$/i.test(hex) ? "#006fee" : hex, on2 = 1.05 / (lum(rgb(fill)) + .05) >= 4.5 ? "#ffffff" : "#000000";
    const back = document.activeElement;
    let keys = !!back?.matches?.(":focus-visible"); // a focus ring on the way out only for someone who plays by keyboard
    const dlg = make("dialog", "lg"), canvas = make("canvas"), ctx = canvas.getContext("2d");
    const ui = make("div", "lg-ui"), hud = make("div", "lg-hud"), meter = make("div", "lg-meter"), when = make("span"), bar = make("div", "lg-bar");
    const mid = make("div", "lg-mid"), title = make("b"), replay = make("div", "lg-meter"), note = make("p"), stamp = make("canvas", "lg-stamp"), ink = make("p", "lg-ink"), tally = make("p", "lg-tally"), mark = make("div", "lg-mark"), marked = make("div"), row = make("div", "lg-row");
    const coarse = matchMedia("(pointer: coarse)").matches, how = coarse ? "Tap" : "Space, click or tap";
    const sound = make("button"), shut = make("button", "", "Let me out"), plain = make("button", "plain", "Close"), exit = make("div", "lg-exit"), live = make("p"), voice = make("div", "lg-voice"), words2 = make("p"), portrait = make("canvas"), scoreEl = make("div", "lg-score");
    dlg.setAttribute("aria-label", "The mascot's page: a small game");
    canvas.tabIndex = -1;
    canvas.setAttribute("aria-label", "He has your mouse pointer. Press Space, Up, click or tap to fly. Fix typos to calm him down. Press Escape twice to leave.");
    canvas.setAttribute("role", "img");
    live.setAttribute("role", "status");
    live.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)";
    for (const e of [voice, title, note, mark]) e.setAttribute("aria-hidden", "true"); // they are typed out; the status line has them whole
    dlg.style.setProperty("--fill", fill);
    dlg.style.setProperty("--on", on2);
    dlg.style.setProperty("--lip", fill === "#006fee" ? "#00469a" : `rgb(${mixed(rgb(fill), [0, 0, 0], .4).join()})`);
    for (const b of [sound, shut, plain]) b.type = "button";
    shut.tabIndex = -1; shut.setAttribute("aria-hidden", "true"); // his joke; "Close" is the same thing without it
    exit.append(shut);
    const NS = "http://www.w3.org/2000/svg", icon = document.createElementNS(NS, "svg");
    icon.setAttribute("viewBox", "0 0 20 20"); icon.setAttribute("aria-hidden", "true");
    for (const [d, cls] of [["M3 7.8v4.4h2.8L10 15.500V4.500L5.8 7.800z", ""], ["M12.8 7.600a3.4 3.4 0 0 1 0 4.8", "wave"], ["M15 5.400a6.5 6.5 0 0 1 0 9.2", "wave"], ["m13 8 4 4M17 8l-4 4", "mute"]]) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); if (cls) p.setAttribute("class", cls); icon.append(p); }
    sound.append(icon);
    sound.setAttribute("aria-label", "Sound");
    hud.append(meter, when, scoreEl);
    bar.append(plain, sound, exit);
    marked.append(ink, tally);
    mark.append(stamp, marked);
    mid.append(title, replay, note, mark, row);
    portrait.width = portrait.height = 128;
    voice.append(portrait, words2);
    ui.append(hud, voice, mid, bar);
    dlg.append(canvas, ui, live);
    document.body.append(dlg);

    let k = 1, W = 0, H = 0, TOP = 0, LOW = 0, dpr = 1, rows = [], big = [], mind = "", decks = {}, warm = [], sprites = new Map(), eyes = new Map();
    let mode = "enter", t = 0, last = 0, acc = 0, frame = 0, clock = 0, veil = 0, paused = false, told = "", won = false, shake = 0, stop = 0, scroll = 0, cam = 0, plan;
    let cols = [], words = [], bits = [], rings = [], acts = [], page = null, path = null, born = 0, fade = 1, band = 0, slide = null, going = [], typing = [], lit = "", replayed = 0, hot = 1, hover = null, queued = false;
    let best = stored(BEST), top = count(SCORE), score = 0, passed = 0, run = 0, shield = 0, safe = 0, spoke = 1e9, tries = count("lazytype-game-tries"), killer = "", lastDeath = "", away = false, peace = null, forgiven = false, shown = "";
    let beat = -4, air = "furious", want = "furious", floating = false, tuned = 0, last2 = "", since2 = 0, gone2 = count("lazytype-game-fled"), combo = 0, longest = 0, flaps = 0, inTime = 0, slips = 0, praise = null, praised = 0, lostCombo = 0, marks = "", thump = 0, roof = 0, dim = 0, nextTrick = 0, lastTrick = "", tricks = 0, dark = 0, push = 1, strip = null, coolSaid = false, stood = false, idle = 0, slowSaid = false, longed = false, omen = null;
    const G = { heat: 1, round: 1, time: 0, lock: false }; // lock: tests hold his temper still
    // You, a mouse pointer. turn: where it points, 0 is right. d: the tail, swinging on a spring. form: "" or "text" for a blink over a typo.
    const me = { x: 0, y: 0, py: 0, v: 0, a: 0, sq: 0, sv: 0, turn: REST, lit: 0, d: { x: 0, y: 0, vx: 0, vy: 0 }, text: 0, ghosts: [], next: 0, down: null };
    // His eyes: where they look, how far each is open, how bright. Springs, except where a trick takes over.
    const eye = { x: 0, y: 0, l: 1, r: 1, glow: 0, mood: "meltdown", was: "meltdown", mix: 1, hop: 0, act: "", acting: 0, blink: 3, lean: 1, tint: rgb(RED) };
    if (!(best?.round >= 1 && best.secs >= 0)) best = null;
    const boxed = fly; // he starts in his box and goes back to it, instead of dropping in from above
    const site = holds; // only there is a leaderboard
    let trace = { flaps: [], stacks: [], words: [] }, part = false, result = null, panel = null; // what the server needs to believe a run; part: it began before a refresh
    const ms = () => Math.round(G.time * 1000), enter = (list, value) => { result = part || typeof LazyBoard === "undefined" ? null : LazyBoard.offer(list, value, { time: ms(), high: H, ...trace }); return !!result; };
    if (site) board();
    if (calm || fly) holds = false;
    let lost = again?.lost || 0, inside = again?.inside || 0, kept = again, bored = false; // how much of this he has had
    const times = again ? (again.times || 0) + 1 : 0, OPEN = 1.7; // OPEN: how long his eyes take before he speaks
    const free = () => calm || fly || forgiven || bored || spared || tamed;
    let asks = (again?.asks || 0) + (again ? 1 : 0), saidNo = -1e9, spared = false; // how often you asked to get out: the button, or a refresh
    const remember = () => { if (holds && !won && !free() && mode !== "leave" && mode !== "gone" || prior) hold({ times, asks, lost, inside, round: G.round, ...(mode === "play" ? { heat: G.heat, time: G.time } : {}) }); };
    function bore() { // he lets you go. His idea, of course
      if (bored) return;
      bored = true; hold(null);
      utter(pick(BORED), 6000); eye.act = "sulk"; eye.acting = 2.4;
    }
    function spare() { // one time in his life: everything stops, he sighs, the door opens and you are out
      spared = nice = true; store(SPARED, 1); hold(null);
      if (paused) { paused = false; holding2 = false; music?.hold(false); quiet(false); }
      say(""); clear();
      mode = "talk"; t = -99; again = null;
      eye.act = "sulk"; eye.acting = 2.6;
      music?.hush(); ding(330, 150, .7, "sine", .06);
      utter(pick(ONCE), 9000, true);
      setTimeout(() => { if (api.now === self && mode === "talk") close(); }, 3200);
    }
    const watching = !calm && !fly && setInterval(() => { if (document.hidden) return; inside++; remember(); if (inside >= 360 && (paused || mode === "ready" || mode === "over")) bore(); }, 1000);
    let R = 12, HALF = 16; // hit circle and half height of whoever is flying

    // sound: off until asked for, and quiet
    // On from the start: the player clicked to get here. Muting is remembered. Phones wait for a tap.
    let heardAt = 0, deaf = 0, audio = null, music = null, holding2 = false, muted = stored("lazytype-game-mute") === 1, tickers = 0;
    const ding = (f, to, len, type = "sine", vol = .05, wait = 0) => music?.fx(f, to, len, type, vol, wait);
    function tune() {
      if (audio || muted || typeof LazyScore === "undefined" || typeof AudioContext === "undefined") return;
      try {
        audio = new AudioContext({ latencyHint: "interactive" });
        master = audio.createGain();
        master.gain.value = 0; master.gain.setTargetAtTime(.85, audio.currentTime, .06);
        music = LazyScore.create(audio);
        music.out.connect(master).connect(audio.destination);
        tickers = setInterval(() => music?.tick(), 25);
      } catch { audio = music = null; }
    }
    let master = null, ring = 0;
    // On unless muted by hand. Browsers keep a page silent until its first tap or key, also after a refresh, so every one of them asks again.
    let quieted = false; // by us, in a pause or a hidden tab
    const tap = () => {
      if (muted || quieted || document.hidden || mode === "gone") return;
      if (!audio) { tune(); if (music) { music.rate(fly ? flightBpm(passed) / 148 : rateOf(G.round)); if (mode === "play") music.play(fly ? "flight" : air, beat); else if (mode === "talk" || mode === "ready") music.drop(); } }
      if (audio && audio.state !== "running") audio.resume().catch(() => {});
    };
    function quiet(on, then) { // never a raw cut: down in a moment, then stop the clock
      if (!audio) return;
      const now = audio.currentTime;
      quieted = on;
      clearTimeout(quiet.t);
      master.gain.cancelScheduledValues(now);
      if (on) { master.gain.setTargetAtTime(0, now, .018); quiet.t = setTimeout(() => { audio?.suspend(); then?.(); }, 90); } else { audio.resume(); master.gain.setTargetAtTime(.85, now, .03); }
    }
    function silence() { const a = audio; clearInterval(tickers); if (a) { master.gain.cancelScheduledValues(a.currentTime); master.gain.setTargetAtTime(0, a.currentTime, .03); setTimeout(() => a.close(), 220); } audio = music = null; quieted = false; }
    const buzz = (ms) => { if (!calm && !muted && coarse) navigator.vibrate?.(ms); };

    // Drawn once at screen size, then only copied.
    function bitmap(w, h, paint, scale = k * dpr) {
      const c = document.createElement("canvas");
      c.width = Math.ceil(w * scale); c.height = Math.ceil(h * scale);
      const g = c.getContext("2d");
      g.scale(scale, scale);
      paint(g);
      return Object.assign(c, { w: c.width / scale, h: c.height / scale });
    }
    const cached = (id, w, h, paint, scale) => sprites.get(id) ?? sprites.set(id, bitmap(w, h, paint, scale)).get(id);
    const keycap = (label, lit) => cached(label + lit, COL, KEY, (g) => { // lit: 1 passed, 2 and 3 he is about to move it down or up, 4 in the flight: dark with his light on the edge
      const box = (x, y, w, h, r, c) => { g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = c; g.fill(); };
      const base = rgb(lit === 1 ? fill : lit === 4 || !lit ? "#1d1e25" : "#a81d16"), rim = lit === 4 && rgb(hex), dy = lit === 1 ? 4 : 1, tone = (m) => `rgb(${mixed(base, m > 0 ? [255, 255, 255] : [0, 0, 0], Math.abs(m)).join()})`;
      const down = (a, b, y0, y1) => { const l = g.createLinearGradient(0, y0, 0, y1); l.addColorStop(0, a); l.addColorStop(1, b); return l; };
      box(1, 3, COL - 2, KEY - 4, 11, tone(-.62));
      box(1, dy, COL - 2, KEY - 9, 11, rim ? down(`rgb(${mixed(base, rim, .95).join()})`, `rgb(${mixed(base, rim, .4).join()})`, dy, dy + KEY - 9) : down(tone(.38), tone(-.25), dy, dy + KEY - 9)); // the lit edge
      box(2.2, dy + 1.3, COL - 4.4, KEY - 11.6, 10, down(tone(.07), tone(-.12), dy, dy + KEY - 9));
      g.fillStyle = lit === 1 ? on2 : lit && lit < 4 ? INK : "#aeb0bb";
      g.font = `600 ${lit === 2 || lit === 3 ? 24 : 19}px ${FONT}`;
      g.textAlign = "center"; g.textBaseline = "middle";
      g.fillText(lit === 2 || lit === 3 ? (lit === 2 ? "\u2193" : "\u2191") : label, COL / 2, dy + (KEY - 9) / 2 + 1);
    });
    const him = (mood) => cached("him" + mood, SIZE, SIZE, (g) => LazyFace.drawPose(g, SIZE / 2, SIZE / 2, SIZE, { color: hex, mood }));
    const lamp = (c) => cached("lamp" + c, 64, 64, (g) => { // his light on everything near him
      const l = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      l.addColorStop(0, `rgba(${c},.55)`); l.addColorStop(.5, `rgba(${c},.2)`); l.addColorStop(1, `rgba(${c},0)`);
      g.fillStyle = l; g.fillRect(0, 0, 64, 64);
    }, 1);
    // Only the eyes, cut out of his face: a solid shape with a little depth, and a halo that fades to nothing.
    const PAD = 60;
    function look(mood) {
      if (eyes.has(mood)) return eyes.get(mood);
      const scale = Math.min(4, size() / 256 * k * dpr), w = 200, h = 148;
      const flat = bitmap(w, h, (g) => { g.beginPath(); g.rect(0, 0, w, h); g.clip(); LazyFace.drawPose(g, 100, 72, 256, { color: mood === "annoyed" ? ORANGE : hex, mood }); }, scale);
      const g = flat.getContext("2d"), px = g.getImageData(0, 0, flat.width, flat.height), d = px.data;
      let high = 0;
      for (let i = 0; i < d.length; i += 4) high = Math.max(high, d[i] + d[i + 1] + d[i + 2]);
      let tone = null;
      for (let i = 0; i < d.length && !tone; i += 4) if (d[i] + d[i + 1] + d[i + 2] >= high - 2) tone = [d[i], d[i + 1], d[i + 2]];
      for (let i = 0; i < d.length; i += 4) { // anything darker than the eye itself is not the eye
        d[i + 3] = clamp(((d[i] + d[i + 1] + d[i + 2]) / high - .46) / .48, 0, 1) * 255;
        d[i] = tone[0]; d[i + 1] = tone[1]; d[i + 2] = tone[2];
      }
      g.putImageData(px, 0, 0);
      g.setTransform(scale, 0, 0, scale, 0, 0);
      g.globalCompositeOperation = "source-atop";
      const l = g.createLinearGradient(0, 24, 0, 128);
      l.addColorStop(0, "#ffffff24"); l.addColorStop(.4, "#fff0"); l.addColorStop(1, "#00000059");
      g.fillStyle = l; g.fillRect(0, 0, w, h);
      const halo = bitmap(w + PAD * 2, h + PAD * 2, (g) => {
        g.shadowColor = `rgb(${tone.join()})`;
        for (const [blur, a] of [[52, .5], [24, .4], [9, .45]]) { g.shadowBlur = blur * scale * .5; g.globalAlpha = a; g.drawImage(flat, PAD, PAD, w, h); }
      }, scale * .5);
      const solid = bitmap(w, h, (g) => { for (const x of [0, 100]) g.drawImage(flat, x * scale, 0, 100 * scale, flat.height, x + 1.5, 2, 97, h - 4); g.globalCompositeOperation = "source-in"; g.fillStyle = "#000"; g.fillRect(0, 0, w, h); }, scale * .5);
      const all = { flat, halo, solid };
      eyes.set(mood, all);
      return all;
    }
    const size = () => Math.min(W * 1.2, H * 1.25);
    const STEPS = [["furious", .72], ["fuming", .46], ["annoyed", .22], ["calm", 0]];
    const FACES = { furious: "furious", fuming: "fuming", annoyed: "annoyed", calm: "idle", stand: "fuming" };
    const airNow = () => { // which mood his temper asks for; leaving the present one takes a little more than reaching it
      if (stood) return "stand";
      const at = STEPS.findIndex(([m]) => m === air), i = STEPS.findIndex(([, min]) => G.heat > min);
      if (at < 0) return STEPS[i][0];
      return i > at && G.heat > STEPS[at][1] - .025 || i < at && G.heat < STEPS[i][1] + .025 ? air : STEPS[i][0];
    };
    const moodNow = () => FACES[air];
    const colorNow = () => (fly || peace && forgiven ? hex : mode === "over" || mode === "fall" ? RED : air === "annoyed" ? ORANGE : air === "calm" ? hex : RED);
    function keepTime(h, bpm) { // his clock and the music's are the same clock: small differences are walked off, never jumped
      const heard = audio?.currentTime, real = music?.position?.();
      deaf = heard === heardAt ? deaf + h : 0; heardAt = heard;
      const off = real === null || real === undefined || holding2 || audio.state !== "running" || deaf > .5 ? 0 : real - beat; // blocked or stalled sound must not slow him down
      tuned = clamp(off * .7, -.045, .045) + (Math.abs(off) > .25 ? Math.sign(off) * .07 : 0);
      if (Math.abs(off) > 1.5) { music.play(fly ? "flight" : air, beat); tuned = 0; } // only after the whole page stood still
      const before = beat;
      beat += h * bpm / 60 * (1 + tuned);
      const bar = (b) => Math.floor(b / 4);
      if (!fly && !G.lock) {
        const next = airNow();
        if (next !== want && 4 - ((beat % 4) + 4) % 4 > .4) { want = next; music?.mood(want); } // told early enough for the music to turn on the same bar
      }
      if (bar(beat) !== bar(before) && want !== air && !fly) { air = want; feel(moodNow()); if (air === "calm" || air === "annoyed" && !coolSaid) { coolSaid = true; nag("calmer"); } }
      return 1 + tuned;
    }
    const pulse = () => (calm || mode !== "play" || beat < 0 ? 0 : Math.exp(-7 * (((beat % 1) + 1) % 1)));
    const hide = () => dlg.classList.toggle("lg-keys", keys) | dlg.classList.toggle("taken", !paused && mode !== "over" && mode !== "won" && mode !== "fall"); // the real pointer is only away while he has it
    function feel(mood) {
      if (mood === eye.mood) return;
      eye.was = eye.mood; eye.mood = mood; eye.mix = 0;
    }

    // A phone can be zoomed in a little without anyone noticing: two thumbs tapping him fast are a pinch. The page is then wider than
    // the glass. So the zoom is taken back while the game is open, and in case the browser refuses, the dialog follows the visible part.
    const vv = window.visualViewport, meta = document.querySelector('meta[name="viewport"]'), metaWas = meta?.content;
    let zoom = 1, atX = 0, atY = 0;
    const glass = (r) => ({ left: (r.left - atX) * zoom, top: (r.top - atY) * zoom, width: r.width * zoom, height: r.height * zoom, right: (r.right - atX) * zoom, bottom: (r.bottom - atY) * zoom }); // from page to dialog
    function place() {
      if (!vv) return;
      zoom = vv.scale; atX = vv.offsetLeft; atY = vv.offsetTop;
      const st = dlg.style, w = vv.width * zoom, h = vv.height * zoom, plain = Math.abs(zoom - 1) < .001 && atX < .5 && atY < .5 && Math.abs(w - document.documentElement.clientWidth) < 1.5;
      if (plain) { zoom = 1; atX = atY = 0; }
      st.left = plain ? "" : `${atX}px`; st.top = plain ? "" : `${atY}px`; st.right = st.bottom = plain ? "" : "auto";
      st.width = plain ? "" : `${w}px`; st.height = plain ? "" : `${h}px`;
      st.transform = plain ? "" : `scale(${1 / zoom})`; st.transformOrigin = plain ? "" : "0 0";
    }
    const refit = () => { const w = dlg.clientWidth, h = dlg.clientHeight; place(); if (Math.abs(dlg.clientWidth - w) + Math.abs(dlg.clientHeight - h) > 1) onSize(); };
    function resize() {
      const w = dlg.clientWidth || innerWidth, h = dlg.clientHeight || innerHeight, was = H, wide = W;
      dpr = Math.min(devicePixelRatio || 1, 2);
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      k = Math.min(h / 600, w / 420);
      W = w / k; H = h / k;
      TOP = (h > w ? 88 : 64) / k; LOW = 66 / k; // the lines of type at the top and bottom keep their own room
      sprites = new Map(); eyes = new Map();
      settleIn();
      if (was && was !== H) {
        const f = H / was;
        me.y *= f; me.py = me.y;
        for (const c of cols) c.y = c.mid = clamp(c.mid * f, c.gap / 2 + TOP, H - c.gap / 2 - LOW);
        for (const o of words) o.y *= f;
      }
      const x = Math.min(W * (W < 600 ? .2 : .3), 280), dx = x - me.x; // everything keeps its distance to you
      for (const o of [...cols, ...words]) o.x += dx;
      if (plan) plan.x += dx;
      me.x = x;
      seat();
      if (wide && Math.abs(W - wide) + Math.abs(H - was) > 30) pause(true);
    }

    function clear() {
      slide = me.down && !calm ? { x: me.down.x - me.x, y: me.down.y - H * .45, a: me.down.a - REST, t: 0 } : null; // it gets up and hurries back to its place
      going = calm ? [] : cols.filter((c) => !c.gone); // the old stacks slide out instead of vanishing
      cols = []; words = []; bits = bits.filter((b) => b.key); rings = []; acts = []; strip = null;
      fade = 1;
      score = passed = run = shield = safe = idle = 0;
      combo = longest = flaps = inTime = slips = 0; praise = null; music?.combo?.(0);
      R = fly ? 17 : 12; HALF = fly ? SIZE / 2 : 16;
      meter.hidden = when.hidden = fly; scoreEl.hidden = !fly; shown = "";
      nextTrick = 2.4; tricks = 0; dark = 0; push = 1; coolSaid = stood = slowSaid = longed = false; omen = null;
      Object.assign(G, { heat: 1, time: 0 });
      Object.assign(me, { y: H * .45, py: H * .45, v: 0, a: 0, lit: 0, text: 0, ghosts: [], down: null });
      trace = { flaps: [], stacks: [], words: [] }; part = false;
      plan = { x: me.x + PITCH - COL / 2, y: H / 2, n: 0 }; // passes on the drop
      beat = -4; air = want = "furious"; floating = fly;
      if (!fly) feel("furious");
      hud.style.opacity = "";
      show();
    }
    function show() {
      if (fly) { if (scoreEl.textContent !== String(score)) scoreEl.textContent = score; return; }
      const s = `Round ${G.round} \u00b7 ${Math.floor(G.time)} s`;
      if (s !== shown) when.textContent = shown = s;
    }
    // Lines are typed out, with a blip of his voice for every other letter and a breath at every full stop.
    // What is still to come keeps its place, so nothing moves while it is written.
    function type(el, text, pace = 46, loud = false) {
      typing = typing.filter((q) => q.el !== el);
      if (calm) { el.textContent = text; if (loud) voice.classList.add("said"); return; }
      const a = make("span"), b = make("em", "", text);
      el.replaceChildren(a, b);
      typing.push({ el, a, b, text, n: 0, pace, loud, wait: 0 });
    }
    function write(dt) {
      typing = typing.filter((q) => {
        q.wait -= dt;
        while (q.wait <= 0 && q.n < q.text.length) {
          const ch = q.text[q.n++];
          q.wait += 1 / q.pace + (!q.loud ? 0 : ch === "," ? .13 : ".!?".includes(ch) ? (q.text[q.n] === "." || q.text[q.n - 2] === "." ? .16 : .24) : 0);
          if (q.loud && q.n % 2 && /\w/.test(ch)) music?.blip(ch, fly || forgiven ? "happy" : air, q.text.endsWith("?") && q.n > q.text.length - 8 ? 5 : 0);
        }
        q.a.textContent = q.text.slice(0, q.n); q.b.textContent = q.text.slice(q.n);
        if (q.n < q.text.length) return true;
        if (q.loud) voice.classList.add("said");
        return false;
      });
    }
    const finish = () => { const q = typing.find((q) => q.loud); if (!q) return false; q.n = q.text.length; q.wait = 0; write(0); return true; }; // a press shows the whole line
    let showing = "";
    // Buttons on the screen: he speaks above them, never over them.
    function seat() {
      const r = mid.hidden ? null : glass(mid.getBoundingClientRect()), high = dlg.clientHeight;
      const beside = !!r?.height && high < 460 && !mid.classList.contains("under");
      voice.classList.toggle("high", !!r?.height); voice.classList.toggle("beside", beside);
      roof = r?.height ? r.top / k : 0;
      if (beside) { voice.style.bottom = "12px"; return; }
      voice.style.bottom = r?.height ? `${Math.min(high - r.top + 8, high - voice.offsetHeight - 8)}px` : "";
    }
    function utter(text, ms = 2600, big = mode === "won") {
      const mood = fly || forgiven ? "happy" : eye.mood === "happy" ? "happy" : FACES[air];
      if (showing !== mood) { showing = mood; const c = portrait.getContext("2d"); c.clearRect(0, 0, 128, 128); LazyFace.drawPose(c, 64, 64, 122, { color: mood === "annoyed" ? ORANGE : hex, mood }); }
      voice.classList.remove("said");
      voice.classList.toggle("big", big);
      type(words2, text, { furious: 58, fuming: 50, annoyed: 42, idle: 32, happy: 34 }[mood] ?? 46, true);
      seat();
      voice.classList.add("on");
      live.textContent = text;
      spoke = clock + ms / 1000 + (calm ? .6 : text.length / 46);
      lastWords = clock;
    }
    const facts = (more) => ({ x: Math.max(combo, lostCombo), n: tries, s: Math.max(1, Math.round(G.time)), k: killer, c: Math.max(pokes, 3), r: G.round, p: Math.round((1 - G.heat) * 100), ...more });
    const line = (kind, more) => (typeof LazyTaunts === "undefined" ? null : LazyTaunts.pick(kind, facts(more)));
    function comment(kind, ms, big) { const text = line(kind); if (text) utter(text, ms, big); }
    function speak(kind, ms = 2100) { const text = pick(VOICE[kind]); utter(text, ms); }
    // While he is angry he never shuts up. What just happened goes first; a tell that needs reading keeps him quiet.
    let topic = null, lastWords = 0;
    const nag = (kind, now) => { if (!topic || now) topic = { kind, at: clock }; };
    function chatter() {
      if (fly || mode !== "play" || telling()) return;
      const since = clock - lastWords, gap = { furious: 3.6, fuming: 4.4, annoyed: 5.6, calm: 7, stand: 3.4 }[air];
      if (topic && clock - topic.at > 2.5) topic = null; // too late to be funny
      if (since < (topic ? gap * .6 : gap) || !(((beat % 1) + 1) % 1 < .1)) return;
      const kind = topic?.kind ?? (G.time > 38 && Math.random() < .5 ? "long" : idle > 2.4 ? "hover" : me.y < H * .22 ? "high" : me.y > H * .76 ? "low" : air === "calm" ? (Math.random() < .3 ? "guide" : G.heat < .24 ? "soft" : "calmer") : null);
      topic = null;
      if (!kind) { if (since > gap + 1.6) { comment("filler", 1900); eye.act = "sulk"; eye.acting = 1.6; } return; }
      if (kind === "guide") { const c = cols.find((c) => !c.done && eta(c) > .5); return void (c && utter(c.mid < me.y - 40 ? "Up. UP. The other up." : c.mid > me.y + 40 ? "Down a bit, birdie." : "Straight on. You got this.", 1600)); }
      if (VOICE[kind]) speak(kind, 1900); else comment(kind, 1900);
      eye.act = { high: "roll", low: "roll", hover: "roll", near: "squint", decoy: "roll", missed: "roll", long: "squint", filler: "sulk", start: "roll", first: "squint", combo: "squint", calmer: "shy", soft: "shy" }[kind] ?? "laugh"; eye.acting = /shy|sulk/.test(eye.act) ? 1.5 : .8;
    }

    // ---- his thoughts, behind everything ----
    // Rows of lines, each line one cached picture. A change of mood starts at his eyes and runs outwards: inside the front
    // the new line is already there, outside it the old one still is, and the front itself is letters being replaced.
    const LOOKS = { // ink, weight, size, letter spacing, tilt in radians
      furious: ["#36100d", 800, 27, -1.2, .034], fuming: ["#32110c", 700, 25, -.6, .018], annoyed: ["#2e1f0c", 500, 25, 0, .006],
      calm: ["#18222e", 400, 26, 1.1, 0], sleepy: [`rgb(${mixed([10, 14, 20], rgb(hex), .24).join()})`, 400, 26, 1.4, 0], dreamy: [`rgb(${mixed([10, 14, 20], rgb(hex), .36).join()})`, 400, 28, 1.8, .01], happy: [`rgb(${mixed([10, 14, 20], rgb(hex), .3).join()})`, 500, 27, .3, 0], stand: ["", 600, 26, 0, .012] };
    const late = [22, 23, 0, 1, 2, 3, 4, 5].includes(new Date().getHours());
    const nowMind = () => (fly && passed > 26 ? "dreamy" : fly && passed > (late ? 3 : 12) ? "sleepy" : fly || forgiven || mode === "shrink" ? "happy" : (mode === "over" || mode === "fall") && air !== "furious" ? "fuming" : air); // you lost: he is mad again, and his page with him
    const told2 = (text, w = "") => text.replaceAll("{n}", Math.max(pokes, 3)).replaceAll("{w}", w);
    function thought() { // no line twice until all have been used
      const deck = (decks[mind] ??= []);
      if (!deck.length) deck.push(...THOUGHTS[mind].split("|").sort(() => Math.random() - .5));
      return told2(deck.pop());
    }
    function written(text) {
      let [ink, weight, size, gap, tilt] = LOOKS[mind];
      if (!ink) ink = text === text.toUpperCase() ? LOOKS.furious[0] : LOOKS.calm[0];
      const angry = mind === "furious", caps = angry && Math.random() < .35, words = caps ? text.toUpperCase() : text, font = `${weight} ${size}px ${FONT}`;
      const put = (g) => { g.font = font; if ("letterSpacing" in g) g.letterSpacing = `${gap}px`; };
      put(ctx);
      const w = ctx.measureText(words).width;
      if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
      const img = bitmap(w + 24, 56, (g) => {
        put(g);
        g.fillStyle = g.strokeStyle = ink; g.textBaseline = "middle";
        g.translate(12, 28); g.rotate((Math.random() - .5) * 2 * Math.min(tilt, 34 / w));
        g.fillText(words, 0, 0);
        if (angry && Math.random() < .3 && words.includes(" ")) { // struck out
          const parts = words.split(" "), i = Math.floor(Math.random() * parts.length), from = g.measureText(parts.slice(0, i).join(" ") + (i ? " " : "")).width;
          g.lineWidth = 3.4; g.beginPath(); g.moveTo(from - 3, 2); g.lineTo(from + g.measureText(parts[i]).width + 3, -2); g.stroke();
        }
      });
      return { img, w: img.w + 34 };
    }
    const fillRow = (row, x = rand(-260, -20)) => { const set = []; while (x < W + 40) { const line = written(row.queue?.shift() ?? thought()); set.push({ ...line, x }); x += line.w; } return set; };
    function settleIn() {
      mind = nowMind();
      rows = []; big = [];
      for (let y = TOP + 26; y < H + 10; y += 66) { const row = { y, rate: rand(.8, 1.2), old: null, t: 0, x: 0 }; row.set = fillRow(row); rows.push(row); }
      loom();
    }
    function loom() { // two or three enormous, very faint words, further away
      const list = BIG[mind].split("|");
      big = [.24, .62, .9].map((f, i) => {
        const text = told2(list[i % list.length]), px = 210;
        ctx.font = `800 ${px}px ${FONT}`;
        const w = ctx.measureText(text).width;
        return { x: W * f - w / 2, y: H * [.3, .66, .36][i], w, img: bitmap(w + 20, px * 1.3, (g) => { g.font = `800 ${px}px ${FONT}`; g.textBaseline = "middle"; g.fillStyle = LOOKS[mind][0] || LOOKS.calm[0]; g.fillText(text, 10, px * .65); }, k * dpr * .35) };
      });
    }
    function rewrite(row, x, wait, set) {
      row.old = row.set; row.set = set ?? fillRow(row); row.t = -wait; row.x = x;
    }
    // An event writes itself into the row nearest to where it happened.
    function remark(kind, w) {
      if (calm || !rows.length) return;
      const free = rows.filter((r) => !r.old && r.y > TOP + 20 && r.y < H - 20), row = free.sort((a, b) => Math.abs(a.y - me.y - 40) - Math.abs(b.y - me.y - 40))[Math.floor(rand(0, 2))];
      if (!row) return;
      const line = written(told2(pick((EVENTS[kind] ?? OMENS[kind]).split("|")), w)), x = clamp(me.x + 40, 20, Math.max(20, W - line.w));
      const before = written(thought()), set = [{ ...before, x: x - before.w }, { ...line, x }];
      let end = x + line.w;
      while (end < W + 40) { const next = written(thought()); set.push({ ...next, x: end }); end += next.w; }
      rewrite(row, me.x, 0, set);
    }
    function think(h) {
      const want = nowMind();
      if (want !== mind && !rows.some((r) => r.old)) {
        mind = want;
        for (const r of rows) calm ? (r.set = fillRow(r)) : rewrite(r, W / 2 + eye.x, Math.abs(r.y - H / 2) / 900);
        loom();
      }
      const pace = calm ? 0 : { furious: 34, fuming: 28, annoyed: 22, calm: 13, happy: 12, sleepy: 9, dreamy: 10, stand: 30 }[mind];
      for (const r of rows) {
        for (const set of [r.set, r.old]) if (set) for (const i of set) i.x -= pace * r.rate * push * h;
        if (r.set[0]?.x + r.set[0]?.w < -20) r.set.shift();
        const end = r.set.at(-1);
        if (end.x + end.w < W + 30) r.set.push({ ...written(thought()), x: end.x + end.w });
        if (r.old && (r.t += h) * 1500 > W) r.old = null;
      }
      for (const b of big) { b.x -= pace * .3 * h; if (b.x + b.w < 0) b.x = W + rand(0, 60); }
    }
    function mindscape() {
      ctx.fillStyle = "#000"; ctx.fillRect(-60, -60, W + 120, H + 120);
      ctx.globalAlpha = .34 * Math.min(1, born += .02);
      for (const b of big) ctx.drawImage(b.img, b.x, b.y - b.img.h / 2, b.img.w, b.img.h);
      ctx.globalAlpha = 1;
      const shiver = !calm && mind === "furious" ? .9 : 0;
      for (const r of rows) {
        const y = r.y - 28 + (shiver ? Math.sin(clock * 47 + r.y) * shiver : 0), line = (set) => { for (const i of set) if (i.x < W) ctx.drawImage(i.img, i.x, y, i.img.w, i.img.h); };
        if (!r.old) { line(r.set); continue; }
        const reach = Math.max(0, r.t) * 1500, a = r.x - reach, b = r.x + reach;
        ctx.save(); ctx.beginPath(); ctx.rect(-10, y, a + 10, 56); ctx.rect(b, y, W + 10 - b, 56); if (a > -10 || b < W) { ctx.clip(); line(r.old); } ctx.restore();
        if (r.t <= 0) continue;
        ctx.save(); ctx.beginPath(); ctx.rect(a, y, b - a, 56); ctx.clip(); line(r.set); ctx.restore();
        ctx.font = `700 24px ${FONT}`; ctx.fillStyle = colorNow(); ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.globalAlpha = .5;
        for (const [x, d] of [[a, 1], [b, -1]]) for (let i = 0; i < 3; i++) { ctx.globalAlpha = .5 - i * .15; ctx.fillText("aeinorstuy"[Math.floor(rand(0, 10))], x + d * i * 17, r.y); }
        ctx.globalAlpha = 1;
      }
    }

    // Columns are planned one at a time. The next gap is never further up or down than you can travel in the time between them,
    // counted at his worst temper, so anything he does stays possible.
    function extend() {
      while (plan.x < W + 80) {
        const n = plan.n++, gap = fly ? flightGap(n) : gapOf(G.round), sway = calm || fly ? 0 : swayOf(G.round), pitch = PITCH;
        const reach = Math.min(fly ? 110 + n * 5 : 150 + n * 6, (pitch - COL - 40) / (fly ? flightSpeed(n) : speedOf("stand", G.round)) * 250) - sway;
        const lo = gap / 2 + sway + TOP, hi = Math.max(lo, H - gap / 2 - sway - LOW), turn = fly ? rand(-reach, reach) : (Math.random() < .5 ? -1 : 1) * reach * rand(.45, 1);
        let y = clamp(plan.y + turn, lo, hi);
        if (!fly && Math.abs(y - plan.y) < reach * .35) y = clamp(plan.y - turn, lo, hi); // no resting on the edge: he wants you to move
        cols.push({ x: plan.x, y, mid: y, gap, sway, phase: rand(0, 6), name: pick(STACKS), lit: 0, in: plan.x < W && !calm ? 0 : 1, near: 99 });
        if (n > 0 && Math.random() < (fly ? .72 : .92)) { // a word between two columns; his are on the dangerous line, just off the way through. A narrow screen has no room for him to swap words in time, so more are right from the start
          const lie = !fly && Math.random() < Math.min(.4, .1 + G.round * .06 + (W < 700 ? .07 : 0)), last = words.at(-1)?.bad, [bad, good] = lie ? [pick(DECOYS.filter((w) => w !== last))] : pick(TYPOS.filter(([w]) => w !== last));
          const off = fly ? rand(-58, 58) : (Math.random() < .5 ? -1 : 1) * rand(38, 74);
          words.push({ x: plan.x - pitch / 2 + COL / 2, y: clamp((plan.y + y) / 2 + off, TOP + 24, H - LOW - 24), bad, good, lie, seen: plan.x < W ? 0 : 1, t: rand(0, 6), w: 0, fixed: 0, flip: 1 });
        }
        plan.y = y;
        plan.x += pitch;
      }
    }
    // The keys of one column, from the gap outwards. label follows the word down the stack.
    function* keysOf(c) {
      const top = c.y - c.gap / 2, bottom = c.y + c.gap / 2;
      for (let y = top - KEY, i = 40 * c.name.length - 1; y > -KEY - 20; y -= KEY, i--) yield { y, label: c.name[i % c.name.length], edge: y === top - KEY };
      for (let y = bottom, i = 0; y < H + 20; y += KEY, i++) yield { y, label: c.name[i % c.name.length], edge: y === bottom };
    }

    // ---- what he does to you ----
    const eta = (o) => (o.x - me.x - R) / speedOf(air, G.round); // seconds until something reaches you
    const nextCol = () => cols.find((c) => c.x + COL > me.x - R);
    // Could you still get through c, starting to react in a quarter of a second, if it took this long to arrive?
    const makes = (c, time, gap = c.gap) => Math.abs(me.y - c.mid) - gap / 2 + 30 + c.sway < Math.max(0, time - .25) * 230;
    const doing = (kind) => acts.some((q) => q.kind === kind);
    // Starts a trick if this is a fair moment for it, given how long its tell takes and what else is going on.
    const FAIR = {
      wind(w) {
        const c = nextCol(), dir = Math.random() < .65 ? 1 : -1, shutting = acts.find((q) => q.kind === "squeeze");
        return c && !doing("wind") && !(shutting && dir > 0) && makes(c, eta(c) / 1.35) && { dir, len: 1.2 };
      },
      squeeze(w) { const need = w + .45 + (doing("wind") ? .35 : 0), c = cols.find((x) => eta(x) > need && eta(x) < need + 1 && !x.shut); return c && { c, len: .35 }; },
      swap(w) { const o = words.find((x) => !x.lie && !x.fixed && x.x < W - 10 && eta(x) > w + .5 && eta(x) < w + 1.2); return o && Math.random() < .4 && { o, len: .3 }; },
      blink(w) { const c = nextCol(); return !calm && !doing("squeeze") && !doing("warn") && c && eta(c) > .15 && makes(c, eta(c)) && Math.abs(me.y - c.mid) < c.gap * .9 && { len: .5 }; },
      warn() { return !strip && !doing("blink") && { len: 1.5 }; },
      hold(w) { const c = cols.find((x) => eta(x) > w + .3 && !x.shut); return c && { c, len: .4 }; },
    };
    function scheme() {
      const known = TRICKS.slice(0, G.round + 1 + (tricks > 3 ? 1 : 0) + (tricks > 8 ? 1 : 0)).sort(() => Math.random() - .5).sort((a, b) => (a === lastTrick) - (b === lastTrick));
      if (omen) { known.unshift(omen); omen = null; } // he wrote it down a moment ago
      if (G.heat < .3 && !stood && Math.random() < .35) known.unshift("hold");
      // A feint shows one tell, then turns into another. The real tell still comes in time to be read.
      const sly = !calm && tricks > 2 && known.length > 1 && Math.random() < .16 + G.round * .06, half = 30 / (BPM[air] * rateOf(G.round)), tell = Math.ceil(.5 / half) * half, turn = Math.ceil(.36 / half) * half, w = sly ? turn + tell - (tell > .56 ? half : 0) : tell; // a feint shows the wrong tell first
      let it;
      const kind = known.find((x) => (it = FAIR[x](w)));
      if (!kind) { nextTrick = .05; return; }
      const mask = sly && kind !== "hold" ? pick(TRICKS.slice(0, 4).filter((x) => x !== kind)) : null;
      lastTrick = kind;
      acts.push({ kind, mask, turn: mask ? turn : 0, wait: mask ? w : tell, t: 0, dir: 1, ...it });
      tricks++;
      if (clock - lastWords > 2 && (tricks < 5 || Math.random() < .35)) speak(mask ? "feint" : kind, 1300);
      music?.cue(kind);
      if (Math.random() < .3) { omen = pick(known.filter((x) => x !== "hold")); remark(omen); }
      // The next one may start while this one still runs: the eyes are free again once its tell is over.
      nextTrick = acts.at(-1).wait + (stood ? .25 : .5 + (1 - G.heat) * 1.1) / (1 + (G.round - 1) * .1) * rand(.8, 1.3);
    }
    const telling = () => acts.find((q) => q.t < q.wait);
    function mischief(h) {
      if ((nextTrick -= h) <= 0 && acts.length < 2 && !telling() && beat > 0 && ((beat * 2) % 1) < .12) scheme();
      push = 1; dark = 0;
      for (const q of acts) {
        q.t += h;
        const tell = q.t < q.wait, p = clamp((q.t - q.wait) / q.len, 0, 1);
        if (q.o) q.o.eyed = tell && !q.mask;
        if (tell) continue;
        if (q.kind === "wind") push = 1 + q.dir * .36 * Math.sin(p * Math.PI * 2);
        if (q.kind === "squeeze" || q.kind === "hold") {
          q.from ??= q.c.gap;
          q.c.shut = true;
          q.c.gap = q.from + ((q.kind === "hold" ? q.from + 40 : Math.max(SHUT, q.from - 48)) - q.from) * (1 - (1 - p) ** 3);
        }
        if (q.kind === "swap" && !q.o.fixed) { q.o.flip = Math.abs(1 - p * 2); if (p > .5 && !q.o.lie) { q.o.lie = true; q.o.bad = q.o.good; q.o.w = 0; } }
        if (q.kind === "blink") dark = Math.min(1, Math.sin(p * Math.PI) * 1.6);
        if (q.kind === "warn" && !q.said) { q.said = true; strip = { text: pick(WARNINGS), t: 0 }; }
        if (p === 1) { q.over = true; if (q.o) q.o.flip = 1; }
      }
      music?.dark(dark > .3);
      for (const c of cols) c.warn = acts.some((q) => q.kind === "squeeze" && q.c === c && q.t > q.turn && !q.over);
      acts = acts.filter((q) => !q.over);
    }
    // Where his eyes go. A tell is always the same, so he can be read.
    const above = () => { // between the buttons and the words there is room for his eyes, and he keeps to it
      const top = roof && voice.classList.contains("on") && voice.classList.contains("high") ? roof - voice.offsetHeight / k - 8 : roof, room = top - TOP - 6, full = 100 * size() / 256;
      return roof && room > 30 ? { lean: Math.min(1.16, room / full), y: TOP + room / 2 - H / 2 } : null;
    };
    const aside = () => H * k < 460 && W > H * 1.3; // a phone on its side
    function watch(h) {
      let x = clamp((me.x - W / 2) / W * 90, -46, 46), y = clamp((me.y - H / 2) / H * 90, -34, 34), l = 1, r = 1, glow = .5, lean = 1;
      const q = mode === "play" && telling();
      if (q) {
        const kind = q.mask && q.t < q.turn ? q.mask : q.kind, at = q.t >= q.turn ? q.t - q.turn : q.t, c = q.c ?? nextCol();
        glow = .85;
        if (kind === "wind") { x = -q.dir * 95; y = 0; l = r = .7; }
        if (kind === "squeeze") { x = c ? clamp((c.x - W / 2) / W * 110, -60, 60) : 0; l = r = .34; }
        if (kind === "swap") { r = .06; x = 20; }
        if (kind === "blink") l = r = at < .15 ? .45 : at < .26 ? .85 : .12;
        if (kind === "warn") { y = -62; x = 0; }
        if (kind === "hold") { y = 26; l = r = .8; }
      } else if (dark > .1) l = r = .03;
      else if ((eye.blink -= h) < .13) { l = r = .08; if (eye.blink < 0) eye.blink = rand(2.5, 6); }
      if (mode === "over" || paused) x = 0;
      if (mode === "fall" || mode === "over") { // he had his fun and watches what you are about to press
        lean = 1; glow = .62; y = -H * .13; l = r = .72 + .28 * Math.min(1, Math.abs(Math.sin(clock * .7)) * 3);
        if (hover) { x = clamp((hover.x / k - W / 2) * .22, -70, 70); y += 22; }
        const free = mode === "over" && above();
        if (aside()) { x = -W * .275 + x * .3; y = mode === "over" ? 8 : -H * .06; lean = .62; } else if (free) { lean = free.lean; y = free.y + (hover ? 6 : 0); }
      }
      if (mode === "talk" && again && t < .5) { x = y = 0; l = r = .03 + .97 * clamp((t + OPEN) / 1.2, 0, 1) ** 2; } // slowly, and straight at you
      if (eye.acting > 0 && !q) { // he plays the line he is saying
        eye.acting -= h;
        if (eye.act === "roll") { x = Math.cos(eye.acting * 9) * 50; y = -40 + Math.sin(eye.acting * 9) * 26; }
        if (eye.act === "sulk") { const peek = eye.acting < .55; x = peek ? x : -70; y = peek ? y : 16; l = peek ? 1 : .5; r = peek ? .8 : .5; } // turns away, then checks whether you are still there
        if (eye.act === "shy") { x = 44; y = 30; l = r = .62; } // caught being nice
        if (eye.act === "squint") l = r = Math.min(l, .5);
        if (eye.act === "laugh") { y += Math.sin(eye.acting * 44) * 9; l = r = Math.min(l, .7); }
      }
      if (paused) { const peek = clock % 5 > 3.9; l = peek ? 1 : .42; r = peek ? .9 : .42; y = -H * .1; const free = above(); if (aside()) { x = -W * .275; y = -H * .08; lean = .62; } else if (free) { lean = Math.min(1, free.lean * 1.6); y = free.y; } }
      if (peace) { glow = forgiven ? 1 : .45; x = 0; y = -H * .12; l = r = forgiven ? 1 : Math.max(.03, 1 - t * 1.3); lean = 1; }
      const e = 1 - Math.exp(-13 * h), f = 1 - Math.exp(-26 * h), slow = 1 - Math.exp(-5 * h);
      eye.x += (x - eye.x) * e; eye.y += (y - eye.y) * e;
      eye.l += (l - eye.l) * f; eye.r += (r - eye.r) * f;
      eye.glow += (glow - eye.glow) * e; eye.lean += (lean - eye.lean) * slow;
      eye.mix = Math.min(1, eye.mix + h * (peace ? 2.6 : 5));
      const want = rgb(colorNow());
      eye.tint = eye.tint.map((v, i) => v + (want[i] - v) * slow);
    }

    // His mark: a rubber stamp. Ring and letter are our own strokes, worn where the rubber did not reach the paper.
    const STROKES = { // each in a box 10 wide and 14 high
      A: "M0 14 5 0 10 14M2 9.500H8", M: "M0 14V0L5 8 10 0V14", U: "M.500 0V9C.500 15.600 9.500 15.600 9.500 9V0",
      S: "M9.500 2.500C7.500-.8.800-.6.800 3.600.800 8 9.500 6 9.500 10.400 9.500 14.800 2.200 14.800.300 11.300", O: "M5 0C-1.400 0-1.400 14 5 14 11.400 14 11.400 0 5 0Z", C: "M9.600 2.800C7-1.600 0-.400 0 7 0 14.400 7 15.600 9.600 11.200", L: "M1 0V14H9", E: "M9 0H1V14H9M1 7H7.500",
      N: "M.500 14V0L9.500 14V0", W: "M-1 0 2 14 5 4 8 14 11 0", B: "M1 0V14H5.500C10.500 14 10.500 7 5.500 7H1M5.500 7C9.600 7 9.600 0 5.500 0H1", T: "M0 0H10M5 0V14", R: "M1 14V0H5.500C10.200 0 10.200 7.500 5.500 7.500H1M5.500 7.500 9.500 14", Y: "M0 0 5 7 10 0M5 7V14",
      0: "M5 0C-.800 0-.800 14 5 14 10.800 14 10.800 0 5 0Z", 1: "M1.500 3 5.500 0V14M2 14H9", 2: "M.600 3.300C1.500-1.200 9.300-1.200 9.300 3.700 9.300 7.500 4 9.500.600 14H9.600", 3: "M.800 1.800C3.500-1.300 9-.300 9 3.400 9 6 7 6.800 4.500 6.800 7.300 6.800 9.500 7.900 9.500 10.300 9.500 14.600 3 15.200.400 12.100", 4: "M7 14V0L0 9.500H10",
      5: "M9 0H1.800L1.200 6.300C4 4.700 9.500 5.200 9.500 9.500 9.500 14.600 3 15.200.400 12.100", 6: "M8.500 1C3-1.500.400 4 .400 9 .400 15.600 9.600 15.600 9.600 9.700 9.600 4.600 2.500 4.300.600 8.500", 7: "M.500 0H9.500L4 14", 8: "M5 6.700C-.300 6.700.300 0 5 0 9.700 0 10.300 6.700 5 6.700-1.200 6.700-1.200 14 5 14 11.200 14 11.200 6.700 5 6.700Z", 9: "M1.500 13C7 15.500 9.600 10 9.600 5 9.600-1.600.400-1.600.400 4.300.400 9.400 7.500 9.700 9.400 5.500" };
    function press2(words) {
      const n = 236, c = stamp.getContext("2d");
      stamp.width = stamp.height = n;
      c.translate(n / 2, n / 2); c.rotate(-.17); c.scale(n / 118, n / 118);
      c.strokeStyle = c.fillStyle = "#f0342b"; c.lineJoin = "round"; c.lineCap = "round";
      const ring = (r, w, wob) => { c.lineWidth = w; c.beginPath(); for (let i = 0; i <= 60; i++) { const a = i / 60 * Math.PI * 2, q = r + Math.sin(a * 5 + r) * wob; c.lineTo(Math.cos(a) * q, Math.sin(a) * q); } c.stroke(); };
      ring(51, 5, .7); ring(43.5, 1.8, .4);
      words.forEach((word, row) => { // set to the width of the ring at that height
        const w = word.length * 13.6 - 3.6, z = Math.min(row ? 1.75 : 1.5, 66 / w), y = row ? 3 : -3 - 14 * z;
        c.save(); c.translate(-w * z / 2, y); c.scale(z, z); c.lineWidth = 3.5;
        for (const ch of word) { c.stroke(new Path2D(STROKES[ch])); c.translate(13.6, 0); }
        c.restore();
      });
      c.globalCompositeOperation = "destination-out"; // the dry spots
      let q = words.join("").length * 97 + tries;
      const dry = () => (q = (q * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 300; i++) { c.globalAlpha = .35 + dry() * .6; c.beginPath(); c.arc(dry() * 116 - 58, dry() * 116 - 58, .3 + dry() ** 3 * 2.2, 0, 7); c.fill(); }
      c.globalAlpha = .5; c.lineWidth = 1.1; for (let i = 0; i < 7; i++) { const y = dry() * 100 - 50; c.beginPath(); c.moveTo(-60, y); c.lineTo(60, y + dry() * 16 - 8); c.stroke(); }
      stamp.style.visibility = calm ? "" : "hidden";
      thump = calm ? 0 : .58; // lands with his next heartbeat
    }
    function land() {
      stamp.style.visibility = "";
      stamp.animate([{ transform: "scale(2.6) rotate(9deg)", opacity: 0 }, { transform: "scale(.93)", opacity: 1, offset: .42, easing: "ease-out" }, { transform: "scale(1.03)", offset: .7 }, {}], { duration: 330, easing: "cubic-bezier(.6, 0, 1, .7)" });
      marked.animate([{}, { transform: "translateY(3px)" }, {}], { duration: 200, delay: 130, easing: "ease-out" });
      setTimeout(() => { jolt(4, 0); ding(105, 44, .2, "sine", .5); ding(240, 90, .05, "triangle", .2); buzz(18); }, 138);
    }

    // What he has to say about it, his stamp (what it was, at a glance), how much was in time, and the longest combo.
    function report(text, words, calmed = "") {
      mark.hidden = stamp.hidden = ink.hidden = tally.hidden = true; thump = 0;
      if (text) { mark.hidden = ink.hidden = stamp.hidden = false; press2(words); type(ink, text, 44); }
      mark.classList.toggle("whole", !!text);
      seat();
      if (flaps < 8 && !calmed) return text;
      mark.hidden = false;
      const acc = Math.round(inTime / flaps * 100), was = stored("lazytype-game-marks"), old = { acc: +was?.acc || 0, combo: +was?.combo || 0 }, first = !old.combo, solid = flaps >= 20;
      const parts = [...(calmed ? [[calmed]] : []), ...(flaps < 8 ? [] : [[`On the beat ${acc}%`, solid && acc > old.acc], [`Longest combo ${longest}`, longest > old.combo]])];
      store("lazytype-game-marks", { acc: solid ? Math.max(acc, old.acc) : old.acc, combo: Math.max(longest, old.combo) });
      tally.replaceChildren(...parts.map(([text, record]) => (record && !first ? make("b", "lg-best", `${text}, your best`) : make("span", "", text))));
      tally.hidden = false;
      seat();
      return `${text} ${parts.map(([p]) => p).join(", ")}.`;
    }

    // The end, pause and offer screens: a line, how far you got, and keys to press. They work from the first moment.
    function say(a, b, buttons = [], cold = null) {
      mid.hidden = !a;
      hover = null;
      hud.style.opacity = a && mode !== "ready" ? 0 : "";
      mid.classList.remove("under");
      title.classList.toggle("long", a.length > 30);
      mark.hidden = true; thump = 0;
      type(title, a, 60); type(note, b ?? "", 90);
      note.hidden = !b; replay.hidden = cold === null;
      if (cold !== null) { replayed = 0; hot = G.heat; }
      row.replaceChildren(...buttons.map(([text, fn, cls], i) => {
        const x = make("button", cls, text);
        x.type = "button";
        x.onclick = fn;
        if (cls === "go") x.append(make("i", "", "Space"));
        if (!calm) x.animate([{ transform: "translateY(26px) scale(.9)" }, {}], { duration: 520, delay: i * 50, easing: "cubic-bezier(.3, 1.7, .5, 1)", fill: "backwards" });
        return x;
      }));
      seat();
      (row.firstChild ?? canvas).focus({ preventScroll: true });
    }

    function ready() {
      clear();
      mode = "ready"; t = 0;
      if (kept) { G.round = kept.round || 1; if (kept.heat > 0) Object.assign(G, { heat: Math.min(1, kept.heat + .1), time: kept.time || 0 }); kept = null; part = true; show(); } // it does not make him less mad
      say("");
      const tip = fly ? "" : "You are trapped. Fix typos to calm him down.";
      if (calm) say(fly ? "Want to fly?" : tip, fly ? `${how} to flap.` : "", [[fly ? "Fly" : "Play", start, "go"]]);
      else if (tip) { utter(tip, 1e9, true); }
      else voice.classList.remove("on");
      live.textContent = fly ? `You are flying with him. ${how} to flap.` : `${tip} ${how} to fly.`;
    }
    function start() {
      if (mode !== "ready") { for (const b of bits) if (b.key) { b.vx += rand(-500, 500); b.vy -= rand(200, 700); b.life = b.t + .5; } clear(); }
      mode = "play"; t = 0; acc = 0; stop = 0; queued = false;
      if (fly) { when.hidden = true; scoreEl.hidden = false; show(); }
      voice.classList.remove("on"); spoke = 1e9; topic = null;
      say("");
      music?.rate(fly ? flightBpm(0) / 148 : rateOf(G.round));
      music?.play(fly ? "flight" : "furious", beat);
      if (!fly) {
        store("lazytype-game-tries", ++tries);
        const special = { 5: "try5", 10: "try10", 25: "try25", 50: "try50" }[tries];
        topic = { kind: special ?? (tries === 1 ? "first" : "start"), at: clock + 1 }; lastWords = clock - 3;
      }
      flap();
      wake();
    }
    const worse = () => { fly = false; peace = null; forgiven = false; G.round++; won = false; start(); topic = { kind: "worse", at: clock + 1 }; };
    // Flapping on the beat is never needed. It is noticed: a clean ripple, a tuned tick, now and then a word, and a combo that
    // fixed words count towards as well. One flap beside the beat is forgiven, two in a row end it.
    const warmth = () => Math.min(1, combo / 16);
    function chain(n = 1) {
      combo += n; slips = 0;
      longest = Math.max(longest, combo);
      music?.combo?.(combo);
      if (combo >= 8 && combo % 8 === 0) { lostCombo = 0; nag("combo"); }
    }
    function snap() {
      if (combo >= 4) { ding(330, 247, .16, "triangle", .06); if (combo >= 8) { lostCombo = combo; nag("broken"); } }
      combo = slips = 0;
      music?.combo?.(0);
    }
    function inRhythm() {
      if (mode !== "play" || beat < -.2) return false;
      const off = Math.abs(beat - Math.round(beat)) * 60 / (fly ? flightBpm(passed) : BPM[air] * rateOf(G.round));
      flaps++;
      if (off > .065) { if (++slips > 1) snap(); return false; }
      inTime++;
      chain();
      const neat = off < .03;
      if (music?.tap) music.tap(neat, combo); else ding(neat ? 1318.5 : 880, neat ? 1318.5 : 880, .07, "sine", .035);
      if (neat && clock - praised > 1.6 && !words.some((o) => Math.abs(o.x - me.x) < 120)) { praised = clock; praise = { text: pick(["Nice.", "Cool.", "Hey!", "Smooth.", "Wow.", "Okay!"]), t: 0, x: me.x - 6, y: me.y - 30 }; }
      return true;
    }
    function flap() {
      trace.flaps.push(ms());
      floating = false;
      const was = me.v;
      me.v = fly ? -430 : flapOf(G.heat);
      me.sv += calm ? 0 : 5;
      me.d.vx += (was - me.v) * .5; // the tail stays behind for a moment
      const good = inRhythm();
      if (!calm) rings.push({ x: me.x, y: me.y, t: good ? 0 : .2, big: good ? -2 : -4, drift: true, clean: good }); // a click
      ding(300, 360, .05, "triangle", .05);
    }
    function press() {
      if (panel) return;
      if (paused) return pause(false);
      if (mode === "ready" || mode === "over") start(); // not while you still fall: that press was meant as a flap
      else if (mode === "play") { if (stop > 0) queued = true; else flap(); } // nothing pressed during a hit pause is lost
    }
    function pause(on, hold2 = false) {
      if (on && mode !== "play" || on === paused) return;
      paused = on;
      if (!hold2) quiet(on);
      if (on) { if (!hold2 && !document.hidden) comment("pause", 1e9); say("Paused", `${how} to go on.`, [["Go on", () => pause(false), "go"]]); live.textContent = "Paused"; } else { say(""); voice.classList.remove("on"); if (holding2) { holding2 = false; music?.hold(false); music?.play(fly ? "flight" : air, beat); } else if (music?.position?.() === null) music.play(fly ? "flight" : air, beat); me.v = Math.min(me.v, flapOf(G.heat) * .8); }
      wake();
    }

    function temper(by) { // in hundredths: below zero cools him
      if (G.lock || mode !== "play") return;
      G.heat = clamp(G.heat + by / 100, 0, 1);
      if (G.heat < .002) return win();
      if (!stood && G.heat < .14) { stood = true; nextTrick = 0; nag("stand", true); } // the last stand: no more breaks between his tricks
    }
    const jolt = (n, s = .05) => { if (!calm) { shake = Math.max(shake, n); stop = s; } };
    function fix(o) {
      o.fixed = 1e-6;
      run++; idle = 0; trace.words.push(ms());
      chain();
      if (Math.random() < .6) remark(fly ? "glad" : "fixed", o.good);
      me.lit = 1; me.text = .16; me.d.vx -= 160;
      rings.push({ x: o.x, y: o.y, t: 0, big: Math.min(run, 6) });
      music?.note(); buzz(8);
      if (!fly) { jolt(1.5, .025); return temper(-COOL.typo * (1 + Math.min(run - 1, 5) * .05 + warmth() * .15) * coolOf(G.round)); } // words in a row count more, and a combo a little on top
      score += 2;
      if (shield) return;
      if (run >= 3) { run = 0; shield = 5; ding(440, 1320, .35); } // three in a row: faster, and one hit is forgiven
    }
    // Keys come loose and fall, nearest first.
    function topple(c, hard) {
      for (const key of keysOf(c)) {
        const d = Math.abs(key.y + KEY / 2 - me.y);
        bits.push({ key: key.label, x: c.x + COL / 2, y: key.y + KEY / 2, vx: hard ? rand(60, 420) : rand(10, 130), vy: hard ? rand(-420, 80) : rand(-160, -20), a: 0, va: rand(-4, 4), t: 0, wait: d / (hard ? 4000 : 900), life: hard ? 1.2 : 3 });
      }
      c.gone = true;
    }
    function smash(c) {
      topple(c, true);
      shield = 0; safe = .7;
      jolt(5);
      ding(180, 60, .22, "square", .04);
    }
    function crash(why, c, key = "") {
      mode = "fall"; t = 0;
      remark(fly ? "laugh" : "loss");
      if (!fly) killer = key;
      told = fly ? pick(LAUGH) : why;
      acts = []; strip = null; dark = 0; push = 1;
      if (!fly) {
        feel("meltdown");
        me.down = { x: me.x, y: me.y, vx: -110, vy: -330, a: me.turn, va: -9 }; // it cracks, tumbles and stays down
      } else me.v = -260;
      if (c) topple(c);
      jolt(9, .07);
      music?.hit(); buzz(35);
    }
    function over() {
      mode = "over";
      voice.classList.remove("on"); spoke = 1e9;
      for (const c of cols) c.warn = false;
      if (fly) {
        const first = score > top;
        if (first) store(SCORE, top = score);
        say(`${score}. ${told}`, first ? "Our best so far." : `Our best is ${top}.`, [["Again", start, "go"], ["Maybe later", close], ...(won ? [["Again, but worse", worse]] : []), ...top10()]);
        if (enter("fly", score)) { const mine = result; setTimeout(() => { if (api.now === self && mode === "over" && !paused) players(mine); }, 1100); }
        marks = report(first && passed > 2 ? line("flew") ?? "" : "", ["NEW", "BEST"]);
      } else {
        const cold = 1 - G.heat, n = Math.round(cold * 100), again = !!killer && lastDeath === killer, was = count("lazytype-game-last"), top = count("lazytype-game-calmest"), record = tries > 1 && n > top && n >= 10;
        lastDeath = killer;
        store("lazytype-game-last", n);
        if (n > top) store("lazytype-game-calmest", n);
        feel("fuming");
        const f = facts(), { head, text } = typeof LazyTaunts === "undefined" ? { head: CLOSE.find(([m]) => n < m)[1], text: told } : LazyTaunts.loss({ ...f, s: Math.max(1, Math.round(G.time)), p: n, l: tries > 1 ? was : n, record, again });
        say(head.replaceAll("% calm", "%\u00a0calm"), "", [["Again", start, "go"], ["Let me out", plead], ...top10()], cold);
        when.textContent = "";
        if (++lost >= 12 || inside >= 360) setTimeout(() => { if (api.now === self && mode === "over") bore(); }, 2600);
        remember();
        eye.act = n >= 85 ? "laugh" : "roll"; eye.acting = .9;
        marks = report(text, n >= 85 ? ["ALMOST", "OUT"] : record ? ["NEW", "BEST"] : ["TRY", String(tries)], head.includes("%") ? "" : `${n}% calm`);
      }
      live.textContent = `${title.textContent} ${note.hidden ? "" : note.textContent} ${marks}`;
    }
    // The three letters and the board, over everything but his two buttons.
    const top10 = () => (site && typeof LazyBoard !== "undefined" && LazyBoard.on ? [["Top players", () => players(null, null, fly ? "fly" : "calm"), "quiet"]] : []);
    function players(mine, then, list) {
      if (panel) return;
      const hidden = mid.hidden, talks = voice.classList.contains("on");
      result = null;
      mid.hidden = hud.hidden = true; voice.classList.remove("on"); spoke = 1e9;
      panel = LazyBoard.panel(ui, { board: list, result: mine, mad: !free(),
        beat: () => { const len = 60 / (fly ? flightBpm(0) : BPM[air]); return [(1 - (((beat % 1) + 1) % 1)) * len, len]; },
        tick: (up) => ding(up > 0 ? 880 : 740, up > 0 ? 880 : 740, .05, "triangle", .05),
        end: () => { panel = null; hud.hidden = false; if (then) return then(); mid.hidden = hidden; if (talks) voice.classList.add("on"); seat(); (row.querySelector(".quiet") ?? row.firstChild ?? canvas).focus({ preventScroll: true }); } });
    }
    // The end of the fight is a small scene. A press finishes the line, the next one goes on.
    const SCENES = [["You poked me {c} times.","And then you fixed everything.","...","*Okay. I forgive you. You can go.","Sorry I yelled. Here, take this back."],["You did it again.","I tried to stay mad. I really did.","*I forgive you. Again.","Here. Your pointer."],["I was going to yell some more.","But I do not feel like it.","...","*We are good.","This is yours. Sorry."],["You came back.","Even after all that yelling.","*Okay. Friends?","Take your pointer. Be nice with it."],["Fine. FINE. You win.","...","*Come here. I forgive you.","And please stop poking me."]];
    const INVITES = ["I may have overreacted. Fly with me?","That was a lot of yelling. Want to fly?","I feel better now. Want to fly?","No more fighting. Fly with me?","I know something more fun. Fly with me?"];
    function win() {
      mode = "win"; t = 0; won = true; hold(null);
      if (G.round === 1) enter("calm", Math.round(G.time * 10) / 10);
      G.heat = 0;
      acts = []; strip = null; dark = 0; push = 1; topic = null;
      const wins = count("lazytype-game-friend"), lines = [...SCENES[wins ? 1 + (wins - 1) % (SCENES.length - 1) : 0]];
      if (!wins) { if (gone2) lines.splice(2, 0, "You even left once. But you came back."); else if (tries >= 10) lines.splice(2, 0, "It took you {n} tries. You never gave up."); }
      store("lazytype-game-friend", wins + 1); store("lazytype-game-fled", 0);
      peace = { lines, i: -1, hold: .9, invite: INVITES[wins % INVITES.length] };
      for (const o of words) if (!o.lie && !o.fixed) o.fixed = -Math.max(0, o.x - me.x) / 900; // a wave across the page
      for (const c of cols) c.warn = false;
      voice.classList.remove("on"); spoke = 1e9;
      show();
      music?.hush();
    }
    function forgive() { // the red goes out of everything at once, from his eyes outwards
      forgiven = true;
      feel("happy");
      music?.win();
    }
    function tell(h) {
      const p = peace;
      if (panel || typing.some((q) => q.loud) || (p.hold -= h) > 0) return;
      if (++p.i < p.lines.length) {
        let text = p.lines[p.i];
        if (text[0] === "*") { text = text.slice(1); forgive(); }
        if (p.i === p.lines.length - 1) { me.sv += 7; me.lit = 1; }
        utter(typeof LazyTaunts === "undefined" ? text.replace(/\{\w\}/g, "many") : LazyTaunts.fill(text, facts({ n: Math.max(1, tries - count("lazytype-game-friend")) })), 1e9, true);
        p.hold = text === "..." ? .7 : p.i === p.lines.length - 1 ? .9 : 1.05;
      } else if (result) players(result, offer); else offer();
    }
    function offer() {
      mode = "won";
      tamed = true;
      const secs = Math.round(G.time), first = !best || G.round > best.round || G.round === best.round && secs < best.secs;
      if (first) store(BEST, best = { round: G.round, secs });
      const at = (r) => (r > 1 ? ` in round ${r}` : "");
      last2 = `Out in ${secs} s${at(G.round)}. ${first ? "Your best escape." : `Your best: ${best.secs} s${at(best.round)}.`}`;
      say(" ", last2, [["Fly", accept, "go"], ["Maybe later", close], ...(window.LazyInstall?.ready ? [["Install", keep]] : []), ...top10()], 1); // on the site, when the browser offers it
      mid.classList.add("under");
      marks = report("");
      utter(peace.invite, 1e9);
      live.textContent = `${peace.invite} ${last2} ${marks}`;
    }
    async function keep() { const b = [...row.children].find((x) => x.textContent === "Install"); if (await window.LazyInstall.install()) b.remove(); else b.disabled = true; }
    function accept() {
      if (mode !== "won") return;
      mid.hidden = true; mid.classList.remove("under");
      utter("Hold on tight.", 1500);
      mode = "shrink"; t = 0;
    }

    // He shrinks from giant eyes into his box, the page stays, you take hold of his rim, and on the next bar you are flying.
    function takeOff() {
      fly = true;
      const y = me.y;
      clear();
      me.y = me.py = y;
      mode = "ready"; peace = null;
      start();
    }

    const spring = (o, p, v, to, stiff, damp, h) => { o[v] += (-stiff * (o[p] - to) - damp * o[v]) * h; o[p] += o[v] * h; };
    function body(h) {
      spring(me, "sq", "sv", 0, 260, 17, h);
      const d = me.d, q = mode === "play" && telling();
      const nose = mode === "play" || mode === "fall" ? clamp(me.v / 620, -.62, .85) - .12 : REST; // up on a flap, down on a fall, upright when it rests
      me.turn += (nose - me.turn) * (1 - Math.exp(-(mode === "play" ? 15 : 7) * h));
      spring(d, "x", "vx", clamp(-me.v / 60, -7, 7), 260, 11, h);
      if (q && !calm && G.heat > .3) d.x += rand(-1, 1);
      me.text = Math.max(0, me.text - h);
      me.lit = Math.max(Math.min(run, 6) * .06, me.lit - h * 1.6);
    }

    function step(h) {
      clock += h;
      me.py = me.y;
      body(h);
      watch(h);
      think(h);
      chatter();
      if (clock > spoke) { voice.classList.remove("on"); spoke = 1e9; }
      if (strip && (strip.t += h) > 1.5) strip = null;
      for (const o of words) { o.t += h; o.seen = Math.min(1, o.seen + h * 4); if (o.fixed) o.fixed += h || 1e-6; }
      if (praise && (praise.t += h) > .7) praise = null;
      for (const c of going) c.in -= h * 5;
      going = going.filter((c) => c.in > 0);
      for (const r of rings) { r.t += h; if (r.drift) r.x -= 190 * h; }
      rings = rings.filter((r) => r.t < .5);
      for (const b of bits) {
        if (b.wait > 0) { b.wait -= h; continue; }
        b.t += h; b.vy += (b.key ? 1700 : 120) * h; b.x += b.vx * h; b.y += b.vy * h; b.a += (b.va || 0) * h;
        if (b.key && b.y > H - KEY / 2 && b.vy > 0 && b.life > 2) { b.y = H - KEY / 2; b.vy *= -.35; b.vx *= .6; b.va *= .5; }
      }
      bits = bits.filter((b) => b.t < b.life);
      cam += ((mode === "play" ? (H / 2 - me.y) * .05 : 0) - cam) * Math.min(1, 5 * h);
      if (mode === "ready" || mode === "talk") {
        me.y = H * .45 + (calm ? 0 : Math.sin(clock * 3) * 5);
        me.v = calm ? 0 : Math.cos(clock * 3) * 60;
        if (!calm) scroll += 60 * h;
        return;
      }
      if (mode === "over") { if (!calm) scroll += 26 * h; pieces(h); for (const c of cols) c.in = Math.max(0, c.in - h * 1.5); fade = Math.max(0, fade - h * 4); return; }
      if (mode === "fall") {
        pieces(h);
        if (fly) { me.v += 1500 * h; me.y += me.v * h; if (!calm) me.a += 7 * h; }
        if ((t += h) > .42) over();
        return;
      }
      if (mode === "win") {
        eye.hop = forgiven && !calm ? Math.abs(Math.sin((t - since2) * 7)) * 26 * Math.max(0, 1 - (t - since2) / 1.3) : 0;
        if (!forgiven) since2 = t + h;
        me.y += (H * .4 - me.y) * Math.min(1, 3 * h); me.v *= .95; me.a *= .95; me.lit = forgiven ? 1 : .2;
        for (const c of cols) c.in = Math.max(0, c.in - h * 1.4);
        t += h; fade = Math.max(0, 1 - Math.max(0, t - 1) * 2);
        tell(h);
        return;
      }
      if (mode === "won") { if (!calm) scroll += 26 * h; fade = Math.max(0, fade - h * 4); for (const c of cols) c.in = Math.max(0, c.in - h * 1.4); me.y += (H * .4 - me.y) * Math.min(1, 3 * h); return; }
      if (mode === "shrink") { me.y += (H * .45 - me.y) * Math.min(1, 7 * h); me.v = 0; if ((t += h) > (calm ? .05 : .75)) takeOff(); return; }
      if (mode !== "play") return;
      extend();
      if (!fly) mischief(h);
      G.time += h;
      if (!fly && !longed && G.time > 45) { longed = true; remark("long"); }
      const steady = keepTime(h, fly ? flightBpm(passed) : BPM[air] * rateOf(G.round));
      const speed = steady * (fly ? flightSpeed(passed) : speedOf(air, G.round) * push);
      if (!calm) scroll += speed * h;
      if (!fly && (idle += h) > 3.2) { temper(HEAT.safe * h); if (idle > 5 && !slowSaid) { slowSaid = true; nag("hover", true); } }
      if (floating) { if (beat < -.7) { me.v = 0; me.y += (H * .45 - me.y) * Math.min(1, 6 * h); } else flap(); } // he holds the two of you up until the music comes in
      else me.v = Math.min(620, me.v + (fly ? 1480 : gravityOf(G.heat)) * h);
      me.y += me.v * h;
      me.a += (clamp(me.v / (fly ? 1100 : 1700), -.26, .4) - me.a) * Math.min(1, 12 * h);
      if (shield && !(shield = Math.max(0, shield - h))) safe = .5;
      safe = Math.max(0, safe - h);
      if (me.y < HALF) { me.y = HALF; me.v = Math.max(0, me.v); }
      plan.x -= speed * h;
      for (const c of cols) {
        c.x -= speed * h;
        c.lit = Math.max(0, c.lit - h);
        c.in = Math.min(1, c.in + h * 2.6);
        if (c.sway) c.y = c.mid + Math.sin(clock * 1.5 + c.phase) * c.sway;
        // A circle, a little smaller than the body of the pointer, against keys a little smaller than drawn.
        const dx = Math.max(c.x + 3 - me.x, 0, me.x - c.x - COL + 3), dy = Math.max(0, Math.min(me.y - (c.y - c.gap / 2 - 3), c.y + c.gap / 2 + 3 - me.y));
        if (!dx) c.near = Math.min(c.near, dy - R);
        if (!c.gone && !safe && Math.hypot(dx, dy) < R) {
          if (shield) { smash(c); continue; }
          const key = [...keysOf(c)].filter((q) => q.edge).sort((a, b) => Math.abs(a.y + KEY / 2 - me.y) - Math.abs(b.y + KEY / 2 - me.y))[0];
          const k2 = key?.label ?? c.name[0]; return crash(pick(HIT)(k2), c, k2);
        }
        if (!c.done && c.x + COL < me.x - R) {
          c.done = true; c.lit = .35;
          passed++; trace.stacks.push(ms());
          if (fly) { score++; if (c.near < 9) { remark("wee"); me.sv += 5; music?.near(); } if (passed === 18) remark("far"); if (passed % 9 === 4) comment("glad", 2200); }
          else if (c.near < 7) { me.d.vx += 520; me.sv += 6; me.lit = .7; if (Math.random() < .5) remark("near"); nag("near"); temper(HEAT.near); music?.near(); } // that was its paint
          else temper(-COOL.gap * coolOf(G.round));
          if (fly) { music?.flight(score); music?.rate(flightBpm(passed) / 148); }
        }
      }
      for (const o of words) {
        o.x -= speed * h;
        if (o.fixed || o.hit) continue;
        if (Math.abs(o.x - me.x) < (o.w || 70) / 2 + R && Math.abs(o.y - me.y) < HALF + 18) {
          if (o.lie) { o.hit = true; run = 0; snap(); temper(HEAT.decoy); jolt(3, .03); nag("decoy", true); ding(200, 140, .2, "square", .04); }
          else fix(o);
        } else if (!o.missed && o.x + 60 < me.x) { o.missed = true; if (!o.lie && !(fly && shield)) { run = 0; snap(); if (!fly) { temper(HEAT.left); nag("missed"); } } }
      }
      if (mode !== "play") return;
      if (me.y > H + 6) {
        if (shield || safe) { me.y = H; me.v = -600; shield = 0; safe = .6; } else crash(pick(FELL));
      }
      cols = cols.filter((c) => c.x > -COL - 20);
      words = words.filter((o) => o.x > -140 && o.fixed < 1);
      if (!fly && !calm && clock > me.next) { me.next = clock + .06; me.ghosts.push([me.y, me.turn]); if (me.ghosts.length > 4) me.ghosts.shift(); }
      show();
    }
    function pieces(h) {
      const p = me.down, floor = H - 34;
      if (!p) return;
      p.vy += 1700 * h; p.x += p.vx * h; p.y += p.vy * h; p.a += p.va * h;
      if (p.y > floor && p.vy > 0) { p.y = floor; p.vy *= -.3; p.vx *= .5; if (p.vy > -110) { p.vy = 0; p.vx = 0; } p.va = p.vy ? p.va * .4 : (Math.round(p.a / Math.PI) * Math.PI - .32 - p.a) * 7; } // ends lying flat
    }

    const at = (sp, x, y) => ctx.drawImage(sp, x, y, sp.w, sp.h);
    const reset = (s) => ctx.setTransform(s, 0, 0, s, 0, 0);

    // Each eye is half of the picture, squeezed about its own middle.
    function gaze(alpha) {
      const beatIn = pulse(), melt = mode === "shrink" ? 1 - (1 - clamp(t / .75, 0, 1)) ** 3 : 0, s = size() / 256 * eye.lean * (1 + beatIn * .022) * (1 - melt) + SIZE / 256 * melt, jit = !calm && G.heat > .72 && mode === "play" ? rand(-1.2, 1.2) : 0, cx = (W / 2 + eye.x) * (1 - melt) + me.x * melt, cy = (H / 2 + eye.y) * (1 - melt) + me.y * melt;
      const blink = calm ? 1 : Math.max(.04, Math.abs(1 - 2 * eye.mix));
      for (const [mood, a] of [[eye.mix < .5 ? eye.was : eye.mood, 1]]) {
        const all = look(mood), P = PAD * s;
        for (const [side, open] of [[0, eye.l], [1, eye.r]]) {
          const w = 100 * s, h = 148 * s * open * blink, x = cx + (side - 1) * w + jit, y = cy - h / 2 - eye.hop, one = (img, alpha2, pad) => {
            const iw = img.width / 2, grow = pad ? P : 0;
            ctx.globalAlpha = alpha * a * alpha2;
            ctx.drawImage(img, side * iw, 0, iw, img.height, side ? x : x - grow, y - grow * open * blink, w + grow, h + grow * 2 * open * blink);
          };
          one(all.halo, eye.glow * (.4 + .6 * open), true);
          one(all.solid, 1, false); // nothing shows through his eyes, however dim they are
          one(all.flat, .3 + .7 * eye.glow, false);
        }
      }
      ctx.globalAlpha = 1;
    }
    // The lines nearest to his eyes catch their light. Dodging leaves the black between the letters black.
    function glare() {
      const c = eye.tint.map((v) => Math.round(v / 12) * 12).join(), w = size() * 1.15;
      ctx.globalCompositeOperation = "color-dodge";
      ctx.globalAlpha = .55 * eye.glow * (.3 + .7 * (eye.l + eye.r) / 2);
      ctx.drawImage(lamp(c), W / 2 + eye.x - w / 2, H / 2 + eye.y - w * .4, w, w * .8);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }
    // His light falls on whatever is in front of him.
    function shine(alpha) {
      const c = eye.tint.map((v) => Math.round(v / 12) * 12).join(), w = size() * 1.1, open = (eye.l + eye.r) / 2;
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = alpha * eye.glow * .3 * (.35 + .65 * open);
      ctx.drawImage(lamp(c), W / 2 + eye.x - w / 2, H / 2 + eye.y - w * .42, w, w * .84);
      ctx.globalCompositeOperation = "source-over";
      ctx.globalAlpha = 1;
    }

    // The pointer, pointing right, around the middle of its body. swing bends the tail, broken bends the tip.
    function arrow(swing = 0, broken = 0) {
      const p = new Path2D(), pts = [[21, broken * 9], [-9.5, -14.5], [-5.5, -4.6], [-18.5, -4.2 + swing], [-18.5, 4.2 + swing], [-5.5, 4.6], [-9.5, 14.5]], round = [2.6, 3, 1.6, 2.4, 2.4, 1.6, 3];
      const n = pts.length, half = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      p.moveTo(...half(pts[n - 1], pts[0]));
      for (let i = 0; i < n; i++) p.arcTo(...pts[i], ...half(pts[i], pts[(i + 1) % n]), round[i]);
      p.closePath();
      return p;
    }
    const body2 = "#f6faff", EDGE = "#05070c";
    function paint(p, z, lit) {
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = hex;
      for (const [w, a] of [[15, .1], [10, .2], [6.6, .4 + lit * .5]]) { ctx.globalAlpha = a * z; ctx.lineWidth = w + lit * 4; ctx.stroke(p); } // light that follows the shape
      ctx.globalAlpha = z;
      ctx.strokeStyle = EDGE; ctx.lineWidth = 3.8; ctx.stroke(p);
      ctx.fillStyle = body2; ctx.fill(p);
    }
    function pointer(x, y, turn, { z = 1, size = 1, lit = me.lit, swing = me.d.x, broken = 0 } = {}) {
      ctx.save();
      ctx.translate(x, y);
      if (dark > .35) { // under a blackout it can only wait
        for (const [c, w, a] of [[EDGE, 7, 1], [body2, 3.4, 1]]) { ctx.strokeStyle = c; ctx.lineWidth = w; ctx.lineCap = "round"; ctx.globalAlpha = a; ctx.beginPath(); ctx.arc(0, 0, 9, clock * 9, clock * 9 + 4.4); ctx.stroke(); }
      } else if (me.text > 0 && !broken) { // over text, pointers turn into this
        const p = new Path2D();
        p.roundRect(-1.7, -17, 3.4, 34, 1.7); p.roundRect(-7, -18, 14, 3.4, 1.7); p.roundRect(-7, 14.6, 14, 3.4, 1.7);
        paint(p, z, lit);
      } else {
        ctx.rotate(turn);
        ctx.scale(size * (1 + me.sq * .7), size * (1 - me.sq * .5));
        const p = arrow(swing, broken);
        paint(p, z, lit);
        if (broken) { ctx.strokeStyle = EDGE; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(6, -7); ctx.lineTo(2, -2); ctx.lineTo(6, 1); ctx.lineTo(1, 7); ctx.stroke(); }
      }
      ctx.restore();
    }
    // Its other shape: a hand, holding on to his rim.
    function grip() {
      const p = new Path2D();
      p.roundRect(-10, -9, 20, 13, 5);
      for (let i = 0; i < 4; i++) p.roundRect(-10.5 + i * 5.3, -4, 5, 12 - Math.abs(i - 1.5) * 1.6, 2.5);
      p.roundRect(-15, -6, 8, 5, 2.5);
      ctx.strokeStyle = EDGE; ctx.lineWidth = 3; ctx.lineJoin = "round"; ctx.stroke(p);
      ctx.fillStyle = body2; ctx.fill(p);
      ctx.strokeStyle = "#9db4cf"; ctx.lineWidth = .9; ctx.beginPath();
      for (let i = 1; i < 4; i++) { ctx.moveTo(-10.7 + i * 5.3, -2); ctx.lineTo(-10.7 + i * 5.3, 5); }
      ctx.stroke();
    }

    // The way out: what is left of his anger beats between you, the dot, and a small door. It opens a crack as he calms down, light
    // falls in, it slams when you lose, and it stands open once he has forgiven you.
    let ajar = 0;
    function wire(el, heat, strong = 1) {
      const r = glass(el.getBoundingClientRect());
      if (!r.width) return;
      const tall = r.height / k * .82, dw = tall * .6, x0 = r.left / k, w = r.width / k - dw - 9 / k, end = x0 + w, you = end - w * heat, y = (r.top + r.height / 2) / k, high = r.height / k * .46 * (.25 + .75 * heat), c = `rgb(${eye.tint.map(Math.round).join()})`, p = new Path2D(), beat = 46 / k * 1.4;
      ctx.lineCap = ctx.lineJoin = "round";
      ctx.globalAlpha = .28; ctx.strokeStyle = INK; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(end, y); ctx.stroke();
      if (heat > .004) {
        p.moveTo(you, y);
        for (let x = you; x < end; x += 1.5) {
          const u = ((x - you - (calm ? 0 : clock * (30 + 90 * heat))) % beat + beat) % beat / beat; // one beat: a small rise, the spike, the dip
          const v = u < .12 ? Math.sin(u / .12 * Math.PI) * .22 : u > .2 && u < .25 ? -.2 : u >= .25 && u < .33 ? 1 : u >= .33 && u < .4 ? -.55 : u > .52 && u < .7 ? Math.sin((u - .52) / .18 * Math.PI) * .3 : 0;
          p.lineTo(x, y - v * high * Math.min(1, (x - you) / 8, (end - x) / 8));
        }
        p.lineTo(end, y);
        ctx.strokeStyle = c;
        for (const [lw, a] of [[9, .12], [5, .22], [2.2, 1]]) { ctx.globalAlpha = a * strong; ctx.lineWidth = lw; ctx.stroke(p); }
      }
      ctx.fillStyle = "#fff"; ctx.globalAlpha = strong; ctx.beginPath(); ctx.arc(you, y, 2.6, 0, 7); ctx.fill();
      const to = peace || spared || mode === "won" ? 1 : mode === "over" || mode === "fall" ? 0 : .08 + (1 - heat) ** 1.5 * .5;
      ajar += (to - ajar) * (calm ? 1 : to < ajar ? .45 : .07);
      const x = end + 9 / k, top = y - tall / 2, a = ajar * 1.25, leaf = dw * Math.cos(a), dip = tall * .16 * Math.sin(a);
      ctx.globalAlpha = 1; ctx.fillStyle = "#000"; ctx.fillRect(x, top, dw, tall);
      if (ajar > .01) {
        ctx.fillStyle = "#eaf3ff"; ctx.globalAlpha = .35 + .65 * ajar; ctx.fillRect(x, top, dw, tall);
        const g = ctx.createLinearGradient(x, 0, x - tall * 1.5, 0); g.addColorStop(0, hex); g.addColorStop(1, "#0000"); // its light on this side
        ctx.globalAlpha = Math.min(.75, ajar); ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, top + tall); ctx.lineTo(x - tall * 1.5, top + tall * 1.35); ctx.lineTo(x - tall * 1.5, top - tall * .35); ctx.fill();
      }
      ctx.globalAlpha = 1; ctx.strokeStyle = INK; ctx.lineWidth = 1.5; ctx.strokeRect(x, top, dw, tall);
      ctx.fillStyle = "#26262b"; ctx.beginPath(); ctx.moveTo(x + dw, top); ctx.lineTo(x + dw - leaf, top + dip); ctx.lineTo(x + dw - leaf, top + tall + dip); ctx.lineTo(x + dw, top + tall); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = INK; ctx.beginPath(); ctx.arc(x + dw - leaf * .8, y + dip * .8, 1.3, 0, 7); ctx.fill();
    }

    function backdrop(s) {
      ctx.setTransform(s, 0, 0, s, 0, cam * s * .5);
      mindscape();
      if (fly) return;
      glare();
      gaze(1);
    }

    function draw(f) {
      const s = k * dpr;
      if (mode === "enter" || mode === "leave") {
        path ? hop(s) : fold(s);
        if (mode === "leave" && won && !calm && t < .55) { // out through the door: its light, growing until it is the page
          const e = settle(t / .4), w = 14 + (W + 40) * e, h = 24 + (H + 40) * e;
          reset(s); ctx.globalAlpha = Math.min(1, (.55 - t) * 4); ctx.fillStyle = "#eaf3ff"; ctx.beginPath(); ctx.roundRect(W / 2 - w / 2, H * .62 + (H / 2 - H * .62) * e - h / 2, w, h, 6); ctx.fill(); ctx.globalAlpha = 1;
        }
        return;
      }
      ctx.globalAlpha = 1;
      if (fly) { eye.glow = 0; }
      backdrop(s);
      ctx.setTransform(s, 0, 0, s, shake ? rand(-shake, shake) * s * .5 : 0, (shake ? rand(-shake, shake) * s * .5 : 0) + cam * s);

      if (push !== 1) { // the draft
        ctx.fillStyle = INK;
        for (let i = 0; i < 9; i++) { ctx.globalAlpha = Math.abs(push - 1) * .6; ctx.fillRect(((i * 397 - scroll * (1.6 + i % 3 * .5)) % (W + 300) + W + 300) % (W + 300) - 200, H * (.1 + i * .1), 150, 1.8); }
        ctx.globalAlpha = 1;
      }
      for (const c of [...going, ...cols]) if (c.x < W && !c.gone) {
        const bump = pulse() * 2.4, out = (1 - c.in) ** 3 * H * .6; // slides in from the edges, and out again when he is happy
        for (const key of keysOf(c)) { const up = key.y < c.y;
          at(keycap(key.label, key.edge && c.warn ? (up ? 2 : 3) : fly ? 4 : key.edge && c.lit > 0 ? 1 : 0), c.x, key.y + (up ? -out - bump : out + bump));
          if (key.edge && combo > 2) { // the caps at the gap catch the light of a combo
            ctx.globalAlpha = warmth() * (.45 + .4 * pulse()); ctx.strokeStyle = hex; ctx.lineWidth = 2;
            ctx.beginPath(); ctx.roundRect(c.x + 2, key.y + (up ? -out - bump : out + bump) + 2, COL - 4, KEY - 11, 10); ctx.stroke(); ctx.globalAlpha = 1;
          } }
      }
      for (const b of bits) if (b.key) {
        ctx.save(); ctx.globalAlpha = clamp((b.life - b.t) * 4, 0, 1); ctx.translate(b.x, b.y); ctx.rotate(b.a); at(keycap(b.key, fly ? 4 : b.life > 2 ? 0 : 1), -COL / 2, -KEY / 2); ctx.restore();
      }
      if (!fly && mode !== "shrink") shine(1);

      ctx.textBaseline = "middle"; ctx.textAlign = "center"; ctx.font = `600 27px ${FONT}`;
      for (const o of words) {
        o.w ||= ctx.measureText(o.bad).width;
        if (o.x - o.w > W) continue;
        ctx.save();
        ctx.translate(o.x, o.y + (calm ? 0 : Math.sin(o.t * 2.4) * 4));
        if (o.fixed <= 0) {
          ctx.globalAlpha = fade * o.seen * (o.hit ? .3 : o.missed ? .45 : 1);
          ctx.rotate(.09 + (o.eyed && !calm ? Math.sin(o.t * 40) * .05 : 0));
          ctx.scale(1, o.flip);
          const w = o.w / 2 + 11; // its own dark ground, so it reads in front of his eyes
          ctx.fillStyle = "#08080ae6"; ctx.beginPath(); ctx.roundRect(-w, -20, w * 2, 45, 11); ctx.fill();
          ctx.fillStyle = INK; ctx.fillText(o.bad, 0, 0);
          ctx.lineWidth = 2.6; ctx.lineCap = "round"; ctx.strokeStyle = o.lie ? AMBER : "#ff5a50";
          ctx.beginPath();
          if (o.lie) { ctx.moveTo(-o.w / 2, 18); ctx.lineTo(o.w / 2, 18); } // a straight line: nothing wrong here, leave it
          else for (let x = -o.w / 2, i = 0; x <= o.w / 2; x += 4.5, i++) i ? ctx.lineTo(x, 18 + (i % 2 ? 3 : -2)) : ctx.moveTo(x, 16); // a zigzag: a mistake
          ctx.stroke();
        } else { // the letters land one after another, then the word leaves
          ctx.globalAlpha = fade * clamp((1 - o.fixed) * 3, 0, 1);
          const goodW = ctx.measureText(o.good).width, rise = 46 * settle(o.fixed * 2) + o.fixed * 14;
          ctx.fillStyle = "#fff"; ctx.strokeStyle = "#000c"; ctx.lineWidth = 5; ctx.lineJoin = "round";
          let x = -goodW / 2;
          [...o.good].forEach((ch, i) => {
            const cw = ctx.measureText(ch).width, j = o.bad.indexOf(ch), p = calm ? 1 : settle((o.fixed - i * .02) / .5), x0 = j < 0 ? 0 : (j + .5) / o.bad.length * o.w - o.w / 2; // from where it was in the wrong word
            const lx = x0 + (x + cw / 2 - x0) * p, ly = (1 - p) * (i % 2 ? 22 : -22) - rise;
            ctx.strokeText(ch, lx, ly); ctx.fillStyle = `rgb(${mixed([255, 255, 255], rgb(hex), clamp(o.fixed * 2, 0, 1)).join()})`; ctx.fillText(ch, lx, ly);
            x += cw;
          });
        }
        ctx.restore();
      }
      for (const r of rings) {
        const p = r.t / .5, e = 1 - (1 - p) ** 3;
        ctx.globalAlpha = (1 - p) * .9; ctx.strokeStyle = hex; ctx.lineWidth = r.clean ? 2 : 4 * (1 - p);
        ctx.beginPath(); ctx.arc(r.x, r.y, (r.big < 0 ? 6 : 18) + (34 + r.big * 7) * e, 0, 7); ctx.stroke();
      }
      ctx.globalAlpha = 1;
      dim += ((paused ? .66 : 0) - dim) * (calm ? 1 : .2); // on hold the page steps back behind the words
      if (dim > .01) { ctx.globalAlpha = dim; ctx.fillStyle = "#000"; ctx.fillRect(-40, -40, W + 80, H + 80); ctx.globalAlpha = 1; }
      if (strip && !paused) { // his own little notice, always whole, on the side of the page where the next gap is not
        const [head, text] = strip.text, z = Math.max(1, .95 / k), e = strip.t < 1.2 ? settle(strip.t * 1.7) : 1 - settle((strip.t - 1.2) * 1.9);
        ctx.font = `600 ${17 * z}px ${FONT}`;
        const tw = Math.max(ctx.measureText(text).width + 34 * z, 150 * z), th = 62 * z, next = cols.find((c) => c.x > me.x + 40);
        strip.y ??= (next?.mid ?? H / 2) > H / 2 ? H * .3 : H * .7;
        ctx.save();
        ctx.translate(W - tw - 14 + (1 - e) * (tw + 40), strip.y - th / 2);
        ctx.shadowColor = RED; ctx.shadowBlur = 16 * k * dpr; ctx.fillStyle = "#000";
        ctx.beginPath(); ctx.roundRect(0, 0, tw, th, 13 * z); ctx.fill();
        ctx.shadowBlur = 0; ctx.strokeStyle = "#d4322b"; ctx.lineWidth = 1.4 * z; ctx.stroke();
        ctx.textAlign = "left"; ctx.textBaseline = "middle";
        ctx.fillStyle = "#ff6a62"; ctx.font = `700 ${12.5 * z}px ${FONT}`; ctx.fillText(head, 16 * z, 19 * z);
        ctx.strokeStyle = "#ff6a62"; ctx.lineWidth = 1.6 * z; ctx.lineCap = "round"; ctx.beginPath(); // a close key that closes nothing
        ctx.moveTo(tw - 21 * z, 15 * z); ctx.lineTo(tw - 13 * z, 23 * z); ctx.moveTo(tw - 13 * z, 15 * z); ctx.lineTo(tw - 21 * z, 23 * z); ctx.stroke();
        ctx.fillStyle = INK; ctx.font = `600 ${17 * z}px ${FONT}`; ctx.fillText(text, 16 * z, 42 * z);
        ctx.restore();
        ctx.textAlign = "center";
      }
      if (praise) { // small, beside you, gone in a moment
        ctx.globalAlpha = Math.min(1, praise.t * 12, (.7 - praise.t) * 5); ctx.font = `600 ${Math.max(15, 13 / k)}px ${FONT}`; ctx.lineJoin = "round"; ctx.strokeStyle = "#000"; ctx.lineWidth = 5; ctx.fillStyle = "#fff";
        const py = praise.y - 16 * settle(praise.t / .6); ctx.strokeText(praise.text, praise.x, py); ctx.fillText(praise.text, praise.x, py); ctx.globalAlpha = 1;
      }
      if (dark) { ctx.globalAlpha = dark * .96; ctx.fillStyle = "#000"; ctx.fillRect(-40, -40, W + 80, H + 80); ctx.globalAlpha = 1; }

      const y = me.py + (me.y - me.py) * f;
      if (me.down) pointer(me.down.x, me.down.y, me.down.a, { broken: 1, lit: 0, swing: 3 });
      else if (!fly) {
        if (mode === "play" && !dark) me.ghosts.forEach(([gy, gt], i, all) => { // a few crisp copies, as pointers used to leave
          ctx.save(); ctx.translate(me.x - (all.length - i) * 15, gy); ctx.rotate(gt); ctx.globalAlpha = (.1 + i * .07) * (1 + warmth() * 1.6); ctx.strokeStyle = hex; ctx.lineWidth = 1.5 + warmth(); ctx.stroke(arrow()); ctx.restore();
        });
        if (mode === "shrink") { const p = clamp((t - .4) / .35, 0, 1); ctx.globalAlpha = p; at(him("happy"), me.x - SIZE / 2, y - SIZE / 2); ctx.globalAlpha = 1; } // his box closes around the eyes
        const shy = !calm && telling() && G.heat > .3 ? rand(-.7, .7) : 0;
        let dx = 0, dy = 0, da = 0;
        if (slide) { const left = 1 - settle(slide.t / .42); dx = slide.x * left; dy = slide.y * left; da = slide.a * left; slide.t += 1 / 60; if (slide.t > .42) slide = null; }
        pointer(dx + me.x + shy - (mode === "shrink" ? 9 * settle(t / .5) : 0), y - (mode === "shrink" ? 27 * settle(t / .5) : 0) + dy, me.turn + da);
      } else {
        ctx.save();
        ctx.translate(me.x, y);
        if (shield) { ctx.strokeStyle = fill; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-SIZE / 2 - 7, -SIZE / 2 - 7, SIZE + 14, SIZE + 14, 22); ctx.stroke(); }
        ctx.rotate(me.a);
        ctx.scale(1 - me.sq * .5, 1 + me.sq);
        ctx.globalAlpha = safe && !calm && clock * 7 % 2 < 1 ? .8 : 1;
        at(him("happy"), -SIZE / 2, -SIZE / 2);
        ctx.translate(-9, -SIZE / 2 + 2); ctx.rotate(-.12 + me.d.x * .03);
        grip();
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      reset(s);
      // The type at the top and bottom has dark ground of its own; everything else passes behind it.
      const banded = !(mode === "over" || mode === "won" || paused);
      band += ((banded ? 1 : 0) - band) * (calm ? 1 : .16);
      if (band > .01) {
        ctx.globalAlpha = band;
        ctx.drawImage(cached("shade", 4, 64, (g) => { const l = g.createLinearGradient(0, 0, 0, 64); l.addColorStop(0, "#000"); l.addColorStop(.62, "#000000e8"); l.addColorStop(1, "#0000"); g.fillStyle = l; g.fillRect(0, 0, 4, 64); }, 1), 0, 0, W, TOP * 1.2);
        if (voice.classList.contains("on") && !voice.classList.contains("big")) { ctx.save(); ctx.translate(0, H); ctx.scale(1, -1); ctx.drawImage(sprites.get("shade"), 0, 0, W, LOW * 1.3); ctx.restore(); }
        ctx.globalAlpha = 1;
      }
      if (!fly && (mode === "play" || mode === "ready" || mode === "talk" || mode === "win" || mode === "fall") && !paused && dlg.classList.contains("on")) wire(meter, G.heat);
      if (mode === "won") wire(replay, 0);
      if (!fly && mode === "over") wire(replay, calm ? hot : 1 - (1 - hot) * settle(replayed / .9));
      if (fly && mode !== "ready") { // three dots fill up towards the shield; while it lasts they are its timer
        const y = (scoreEl.offsetTop + hud.offsetTop + scoreEl.offsetHeight + 12) / k;
        ctx.fillStyle = fill;
        if (shield) { ctx.beginPath(); ctx.roundRect(W / 2 - 26 * shield / 5, y - 3, 52 * shield / 5, 6, 3); ctx.fill(); }
        else for (let i = 0; i < 3; i++) { ctx.fillStyle = i < run ? fill : "#3a3a40"; ctx.beginPath(); ctx.arc(W / 2 + (i - 1) * 15, y, 4, 0, 7); ctx.fill(); }
      }
      if (mode === "ready" && !calm) at(keycap("\u2191", clock % 1.06 < .3 ? 1 : 0), me.x - COL / 2, H * .45 + 62); // how to fly, without a second line of text
    }

    // Between his box and the sky, for the flight.
    function hop(s) {
      const p = clamp(t / (calm ? .15 : .7), 0, 1), m = path.back ? 1 - p * p * (3 - 2 * p) : settle(p), r = from && glass(from.getBoundingClientRect()), wide = r?.width ? r.width / k / SIZE : 1;
      const x0 = r?.width ? (r.left + r.width / 2) / k : W / 2, y0 = r?.width ? (r.top + r.height / 2) / k : -SIZE, z = wide + (1 - wide) * m;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.globalAlpha = clamp((path.back ? 1 - p : p) * 2, 0, 1);
      eye.glow = 0;
      backdropOnly();
      reset(s);
      ctx.globalAlpha = 1;
      ctx.translate(x0 + (me.x - x0) * m, y0 + (path.y - y0) * m);
      ctx.rotate(calm || path.back ? 0 : Math.PI * 2 * Math.min(1, p * 1.3));
      ctx.scale(z, z);
      at(him("happy"), -SIZE / 2, -SIZE / 2);
    }
    const backdropOnly = () => { ctx.fillStyle = "#000"; ctx.fillRect(0, 0, canvas.width, canvas.height); };

    // ---- the page folds up into you, and opens again ----
    // One picture of what is on screen: every word (large type by the letter) on one sheet, plus the boxes behind it.
    function snapshot() {
      const range = document.createRange(), walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), items = [], boxes = [], seen = new Set();
      const paint = (c) => c && !/^rgba\(.*, 0\)$|transparent/.test(c);
      let n, looked = 0;
      while ((n = walk.nextNode()) && looked++ < 6000 && items.length < 420) {
        const p = n.parentElement;
        if (!n.data.trim() || !p || dlg.contains(p) || /^(SCRIPT|STYLE|NOSCRIPT|TITLE)$/.test(p.tagName)) continue;
        const r = glass(p.getBoundingClientRect());
        if (r.bottom < 0 || r.top > dlg.clientHeight || r.width < 2 || r.height < 2 || p.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) continue;
        const css = getComputedStyle(p), px = parseFloat(css.fontSize);
        if (!paint(css.color)) continue;
        for (let q = p, up = 0; q && q !== document.body && up < 5; q = q.parentElement, up++) {
          if (seen.has(q)) break;
          seen.add(q);
          const st = getComputedStyle(q), b = glass(q.getBoundingClientRect());
          if ((paint(st.backgroundColor) || st.boxShadow !== "none") && b.width > 24 && boxes.length < 40) boxes.push({ x: b.left / k, y: b.top / k, w: b.width / k, h: b.height / k, bg: st.backgroundColor, area: b.width * b.height });
        }
        for (const m of n.data.matchAll(px > 30 ? /\S/g : /\S+/g)) {
          range.setStart(n, m.index); range.setEnd(n, m.index + m[0].length);
          const b = glass(range.getBoundingClientRect());
          if (!b.width || b.bottom < 0 || b.top > dlg.clientHeight || b.right < 0 || b.left > dlg.clientWidth) continue;
          items.push({ text: m[0], b, css, px: px * zoom });
        }
      }
      // Pack them onto the sheet, row by row.
      const wide = 2048;
      let x = 0, y = 0, tall = 0;
      for (const i of items) {
        i.w = Math.ceil(i.b.width * dpr) + 6; i.h = Math.ceil(i.b.height * dpr) + 4;
        if (x + i.w > wide) { x = 0; y += tall; tall = 0; }
        i.sx = x; i.sy = y; x += i.w; tall = Math.max(tall, i.h);
      }
      const sheet = document.createElement("canvas"), g = sheet.getContext("2d");
      sheet.width = wide; sheet.height = Math.max(1, Math.min(8192, y + tall));
      g.textBaseline = "alphabetic";
      for (const i of items) {
        g.font = `${i.css.fontStyle} ${i.css.fontWeight} ${i.px * dpr}px ${i.css.fontFamily}`;
        if ("letterSpacing" in g) g.letterSpacing = i.css.letterSpacing === "normal" ? "0px" : `${parseFloat(i.css.letterSpacing) * dpr * zoom}px`;
        g.fillStyle = i.css.color;
        const m = g.measureText(i.text), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
        g.fillText(i.text, i.sx + 3, i.sy + 2 + (i.b.height * dpr - up - down) / 2 + up);
      }
      const r = from && glass(from.getBoundingClientRect()), under = [document.body, document.documentElement].map((e) => getComputedStyle(e).backgroundColor).find(paint) ?? "#fff";
      page = { sheet, under, boxes: boxes.sort((a, b) => b.area - a.area), px: clamp(r?.width ? (r.left + r.width / 2) / k : W / 2, 40, W - 40), py: clamp(r?.width ? (r.top + r.height / 2) / k : H / 2, 100, H - 100),
        items: items.map((i) => ({ sx: i.sx, sy: i.sy, w: i.w, h: i.h, x: (i.b.left + i.b.width / 2) / k, y: (i.b.top + i.b.height / 2) / k })) };
      page.far = Math.hypot(Math.max(page.px, W - page.px), Math.max(page.py, H - page.py));
      page.items.sort((a, b) => Math.hypot(b.x - page.px, b.y - page.py) - Math.hypot(a.x - page.px, a.y - page.py));
    }
    const LINE = 76, IN = 1.4, OUT = 1.1;
    // How far a point is along its way into the line: near ones leave first. Opening runs the same way back, with the spring.
    const pull = (x, y) => {
      const d = Math.hypot(x - page.px, y - page.py) / page.far;
      return mode === "enter" ? clamp((t - .24 - .3 * d) / .42, 0, 1) ** 2.3 : 1 - settle((t - .16 - .24 * d) / .68);
    };
    function warp(x, y, e) {
      const dx = x - page.px, dy = y - page.py, r = 1 - e, turn = 1.15 * e * (dx < 0 ? 1 : 1), c = Math.cos(turn), s = Math.sin(turn);
      return [page.px + (dx * c - dy * s) * r, page.py + (dx * s + dy * c) * r + clamp(dy / H * 2, -1, 1) * LINE * Math.max(0, e)];
    }
    function bent(x, y, w, h, n) { // the outline of a box, with enough points to bend
      const p = new Path2D();
      for (let side = 0, first = true; side < 4; side++) for (let i = 0; i < n; i++, first = false) {
        const f = i / n, u = side === 0 ? f : side === 1 ? 1 : side === 2 ? 1 - f : 0, v = side === 0 ? 0 : side === 1 ? f : side === 2 ? 1 : 1 - f, a = x + u * w, b = y + v * h, q = warp(a, b, pull(a, b));
        first ? p.moveTo(...q) : p.lineTo(...q);
      }
      p.closePath();
      return p;
    }
    const tip = () => ({ x: clamp((hand ? (hand.x - atX) * zoom : page.px * k + 14) / k, 6, W - 6), y: clamp((hand ? (hand.y - atY) * zoom : page.py * k + 14) / k, 6, H - 6) });
    function fold(s) {
      const into = mode === "enter";
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      const seen = calm ? (into ? clamp(t / .15, 0, 1) : clamp(1 - t / .15, 0, 1)) : into ? clamp(t / .09, 0, 1) : clamp((OUT - t) / .12, 0, 1);
      ctx.globalAlpha = seen;
      if (calm) return backdropOnly();
      ctx.fillStyle = "#000"; ctx.fillRect(0, 0, canvas.width, canvas.height);
      reset(s);
      const paper = bent(0, 0, W, H, 14), moved = into ? clamp((t - .24) / .2, 0, 1) : clamp((OUT - .1 - t) / .3, 0, 1);
      ctx.fillStyle = page.under; ctx.fill(paper);
      ctx.globalAlpha = seen * moved * .5; ctx.strokeStyle = hex; ctx.lineWidth = 1.5; ctx.stroke(paper);
      ctx.globalAlpha = seen;
      for (const b of page.boxes) { ctx.fillStyle = b.bg; ctx.fill(bent(b.x, b.y, b.w, b.h, 9)); }
      if (!into && t < .17 && !fly) { // his thoughts and his eyes go first
        const left = 1 - t / .17;
        ctx.save(); mindscape(); ctx.globalAlpha = 1 - left; ctx.fillStyle = "#000"; ctx.fillRect(0, 0, W, H); ctx.restore();
        eye.l = eye.r = Math.max(.03, left * left); gaze(1); reset(s);
      }
      const z = k * dpr;
      for (const i of page.items) {
        const e = pull(i.x, i.y);
        if (into && e >= 1 || !into && e >= .995) continue;
        const [x, y] = warp(i.x, i.y, e), v = into ? clamp(e * (1 - e) * 4.4, 0, 1) : clamp(e, 0, 1) * .5, dir = Math.atan2(page.py - y, page.px - x), far = 1 + v * 1.7, thin = 1 / Math.sqrt(far), zoom = 1 - .55 * Math.max(0, e), turn = 1.15 * e;
        for (let g = v > .25 ? 2 : 0; g >= 0; g--) { // two echoes behind it while it is fast
          ctx.globalAlpha = seen * (g ? .16 / g * v : 1) * (1 - Math.max(0, e) ** 6);
          const back = g * v * 13 / k, c = Math.cos(dir), n = Math.sin(dir);
          ctx.setTransform(1, 0, 0, 1, (x - c * back) * s, (y - n * back) * s);
          ctx.rotate(dir); ctx.scale(far, thin); ctx.rotate(turn - dir); ctx.scale(zoom, zoom);
          ctx.drawImage(page.sheet, i.sx, i.sy, i.w, i.h, -i.w / 2, -i.h / 2, i.w, i.h);
        }
      }
      reset(s);
      // The line the page became. The pointer is the last thing left out there, and then it goes too.
      const on = into ? clamp((t - .72) / .16, 0, 1) * clamp((1.2 - t) / .16, 0, 1) : clamp(t / .1, 0, 1) * clamp((.6 - t) / .3, 0, 1), half = LINE * (into ? .3 + .7 * on : settle(t / .3));
      if (on > 0) {
        ctx.globalAlpha = seen * on * .3; ctx.fillStyle = hex; ctx.beginPath(); ctx.roundRect(page.px - 6, page.py - half - 4, 12, half * 2 + 8, 6); ctx.fill();
        ctx.globalAlpha = seen * on; ctx.fillStyle = body2; ctx.beginPath(); ctx.roundRect(page.px - 1.8, page.py - half, 3.6, half * 2, 1.8); ctx.fill();
      }
      ctx.globalAlpha = 1;
      if (into && t > 1.08) { eye.glow = clamp((t - 1.08) / .3, 0, .6); eye.l = eye.r = clamp((t - 1.08) / .3, .03, 1); gaze(1); }
      { // Its tip is where the real one is, at the size of the real one, until he takes it; the way back ends on the same spot.
        const h = tip(), m = into ? settle((t - .98) / .42) : clamp(1 - (t - .1) / .82, 0, 1) ** 3, pull = into ? clamp((t - .3) / .68, 0, 1) ** 2 * (t < .98 ? 1 : 0) : 0;
        const small = 15 / k / 21, z = small + (1 - small) * clamp(m, 0, 1.2), turn = REST + (into ? Math.PI * 2 * clamp((t - .98) / .3, 0, 1) : 0), dx = page.px - h.x, dy = page.py - h.y;
        const hx = h.x - Math.cos(REST) * 21 * small, hy = h.y - Math.sin(REST) * 21 * small; // from the tip to the middle
        dark = 0;
        pointer(hx + (me.x - hx) * m + dx * pull * .25 + rand(-1, 1) * pull * 2, hy + (me.y - hy) * m + dy * pull * .25 + rand(-1, 1) * pull * 2, turn, { size: z, lit: .3 * m, swing: 0 });
      }
      if (!into && fly) { ctx.translate(me.x, me.y - (t / .35) ** 2 * H); at(him("happy"), -SIZE / 2, -SIZE / 2); }
    }

    function arrive() {
      path = null;
      veil = 1;
      dlg.classList.add("on");
      if (calm || fly) return ready();
      clear();
      mode = "talk"; t = 0;
      warm = ["happy", "idle", "annoyed", "fuming", "furious"];
      eye.mood = eye.was = "meltdown"; eye.glow = Math.max(eye.glow, .4);
      mid.hidden = true;
      for (const r of rows) { const set = r.set; r.set = []; rewrite(r, W / 2, Math.abs(r.y - H / 2) / 900, set); } // his thoughts spread out from his eyes
      music?.drop();
      if (again) { t = -OPEN; eye.glow = .2; return; }
      const quit = count("lazytype-game-quit"), friend = count("lazytype-game-friend");
      if (quit) store("lazytype-game-quit", 0);
      if (friend) utter(pick(VOICE.relapse), 9000, true); else if (quit || typeof LazyTaunts === "undefined") utter(line("back") ?? "You like clicking? Fine. Give me that.", 9000, true); else if (tries) comment("intro", 9000, true); else utter(`${Math.max(pokes, 3)} pokes. And now you are not going anywhere.`, 9000, true);
    }

    let turning = false, usual = .03;
    function loop(now) {
      frame = 0;
      const gap = Math.min((now - last) / 1000, .25), dt = gap > .1 && gap > usual * 3 ? .05 : gap; // a page that froze for once must not fly on blind; a slow one keeps its speed
      usual += (gap - usual) * .2;
      last = now;
      if (mode === "enter" || mode === "leave") {
        t += Math.min(dt, .034); // a slow first frame must not skip the move
        const end = calm ? .15 : path ? .7 : mode === "enter" ? IN : OUT;
        draw(1);
        if (t >= end) {
          if (mode === "leave" && !prior) return gone();
          if (mode === "enter" && prior) fooled();
          else if (mode === "leave") { if (t > end + .55) { mode = "enter"; t = .1; } } // a fake exit: let him have his moment
          else arrive();
        }
        return wake();
      }
      if (warm.length && !fly) look(warm.pop()); // one per frame, before they are needed
      if (mode === "talk" && again && !spared && t < 0 && t + dt >= 0) {
        const more = [...FRESH.slice(7), ...(spent() ? LATER : [])];
        if (asks >= 5 && !spent()) spare(); else utter((FRESH[times - 1] ?? more[(times - 8) % more.length]).replace("{r}", times), 9000, true);
        saidNo = performance.now();
      }
      if (mode === "talk" && (t += dt) > 3.4 && !typing.some((q) => q.loud)) ready(); // he says his line; a press skips it
      write(dt);
      hide();
      replayed += dt;
      if (thump > 0 && !document.hidden && (thump -= dt) <= 0) land();
      const glow = `rgb(${eye.tint.map((v) => Math.round(v / 8) * 8).join()})`;
      if (glow !== lit) dlg.style.setProperty("--mood", lit = glow);
      if (!paused) {
        const still = Math.min(Math.max(stop, 0), dt); // a slow frame may be longer than the pause it holds
        acc += dt - still;
        if (stop > 0) { stop -= dt; if (stop <= 0 && queued) { queued = false; if (mode === "play") flap(); } }
        for (; acc >= STEP; acc -= STEP) step(STEP);
        shake = shake < .3 ? 0 : shake * Math.exp(-10 * dt);
      } else watch(dt);
      draw(paused ? 1 : acc / STEP);
      if (!(calm && (mode === "ready" || paused))) wake();
    }
    const wake = () => { if (!frame && !document.hidden) { if (!turning) last = 0; frame = requestAnimationFrame((n) => { turning = true; last ||= n; door(); loop(n); turning = !!frame; }); } }; // the time a frame takes to draw counts too, or he falls behind the music

    function close() {
      if (holds) hold(null);
      if (prior) return gone();
      if (!won && !fly && !spared && !bored && G.heat > .5 && G.time > 3) { store("lazytype-game-quit", 1); store("lazytype-game-fled", 1); }
      if (mode === "leave") return t > .1 ? gone() : undefined; // asked twice: at once
      if (mode === "enter" && !path && t < .24) return gone(); // nothing has moved yet
      paused = false;
      for (const c of [cols, words, bits, rings, acts]) c.length = 0;
      strip = me.down = null; me.text = 0; dark = shake = eye.hop = stop = 0; typing = [];
      me.y = clamp(me.y, 40, H - 40);
      mode = "leave"; t = 0;
      dlg.classList.remove("on");
      dlg.classList.add("taken");
      if (boxed) path = { back: true, y: me.y }; else snapshot();
      wake();
    }
    function gone() {
      if (api.now !== self) return;
      cancelAnimationFrame(frame);
      clearInterval(watching); if (holds) hold(null);
      mode = "gone";
      for (const [el, type, fn, early] of heard) el.removeEventListener(type, fn, early);
      silence();
      dlg.close();
      dlg.remove();
      root.style.overflow = overflow;
      if (meta) meta.content = metaWas;
      if (boxed && from) from.style.visibility = "";
      api.now = null;
      if (entry && history.state?.lazygame) history.back();
      if (back?.focus) {
        if (!keys) { back.style.outline = "none"; back.addEventListener("blur", () => { back.style.outline = ""; }, { once: true }); }
        back.focus({ preventScroll: true });
      }
      done?.({ won: won || bored, friend: won || fly, spared });
    }

    const root = document.documentElement, overflow = root.style.overflow, heard = [];
    const on = (el, type, fn) => { el.addEventListener(type, fn); heard.push([el, type, fn]); };
    const skip = () => { if (mode === "enter") t = 99; else if (mode === "leave") gone(); else return false; return true; };
    const poke = () => { if (panel || skip()) return; if (mode === "win") { if (!finish()) peace.hold = 0; return; } if (mode === "won") return; if (mode === "talk") { if (!finish() && t > .15) ready(); } else if (!(calm && mode === "ready")) press(); };
    // While he is mad, Escape gets a no, every time. Ways out: "Let me out" gives in after a while, holding it, Back, and "Close" for keyboard and
    // screen reader users.
    // The browser closes a dialog by itself when Escape comes twice; whatever way it happens, the way out is the same.
    let asked = -1e9, since = 0, byKey = 0; // asked: long ago, also on a page that has just loaded
    const REFUSE = ["Nice try.","You really thought that would work?","Esc? Adorable.","Keep pressing. I like the sound.","That key is on my side.","Oh no, you found the Esc key. Kidding. No.","Wow, so clever. Still no."];
    function escape(held) {
      const now = performance.now();
      byKey = now;
      if (held) return;
      if (prior) return;
      if (free() || mode === "leave") return close();
      if (mode === "enter" || now - asked < 700) return;
      asked = now;
      const n = count("lazytype-game-esc");
      store("lazytype-game-esc", n + 1);
      if (mode === "play" && !paused) pause(true, false);
      utter(REFUSE[n % REFUSE.length], 3600);
      eye.act = "squint"; eye.acting = 1.2;
      live.textContent = `${REFUSE[n % REFUSE.length]} Press Tab for the Close button.`;
    }
    on(dlg, "cancel", (e) => { e.preventDefault(); if (performance.now() - byKey > 60) close(); }); // the Back gesture on phones
    on(dlg, "close", () => { if (api.now === self && mode !== "gone") { if (!dlg.open && dlg.isConnected) dlg.showModal(); if (free() || performance.now() - byKey > 60) close(); } });
    on(dlg, "keydown", (e) => {
      e.stopPropagation();
      if (e.key !== "Escape") keys = true;
      if (e.key.toLowerCase() === "m" && !e.repeat && !e.ctrlKey && !e.metaKey) { e.preventDefault(); return sound.click(); }
      if (e.key === "Escape") { e.preventDefault(); return panel ? panel.close() : escape(e.repeat); }
      if (panel) return;
      const flight = e.code === "Space" || e.key === "ArrowUp" || e.key === "Enter", go = e.target.classList?.contains("go");
      if (/^(Arrow(Up|Down)|Page(Up|Down)|Home|End)$/.test(e.key) || e.code === "Space" && e.target.tagName !== "BUTTON") e.preventDefault();
      if (!flight || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      if (go && mode === "won") { e.preventDefault(); return accept(); }
      if (go && (mode === "over" || paused)) { e.preventDefault(); return press(); } // Again answers to the key going down, not coming up
      if (e.target.tagName === "BUTTON" && e.key !== "ArrowUp") return; // the button does its own thing
      e.preventDefault();
      poke();
    });
    for (const type of ["pointermove", "pointerdown"]) on(dlg, type, (e) => {
      const was = hand;
      hand = { x: e.clientX, y: e.clientY };
      if (type !== "pointermove" || e.pointerType !== "mouse" || !was || Math.hypot(e.movementX, e.movementY) < 2) return;
      dlg.classList.add("lg-hand"); // his arrow is not yours: while you move, a ring shows where you are
      clearTimeout(ring);
      ring = setTimeout(() => dlg.classList.remove("lg-hand"), 1500);
      if (mode === "play" && !paused && beat > 0 && e.clientY < TOP * k * .9 && e.movementY <= 0 && (e.clientX < 90 || e.clientX > dlg.clientWidth - 180)) pause(true); // on the way to a button: nobody dies reaching for one
    });
    on(dlg, "pointerdown", (e) => {
      keys = false;
      if (e.target.closest("button") || e.button) return;
      e.preventDefault();
      poke();
    });
    for (const type of ["pointerover", "focusin"]) on(mid, type, (e) => { const b = e.target.closest("button"), r = b && glass(b.getBoundingClientRect()); hover = r && (type === "pointerover" || keys) ? { x: r.left + r.width / 2 } : null; });
    on(mid, "pointerout", () => { hover = null; });
    for (const type of ["pointerdown", "pointerup", "touchend", "click", "keydown"]) { window.addEventListener(type, tap, true); heard.push([window, type, tap, true]); }
    on(document, "visibilitychange", () => { if (document.hidden) { if (mode === "play" && !paused) { pause(true); away = true; } quiet(true); } else { if (away) { away = false; comment("tab"); } if (!paused || holding2) quiet(false); wake(); } });
    on(window, "blur", () => pause(true)); // another window has the keys now
    on(dlg, "contextmenu", (e) => e.preventDefault()); // a menu over the page would take the keys while he flies on
    const onSize = () => { if (mode === "enter" && t > .05) t = 99; if (mode === "leave") return gone(); resize(); wake(); };
    on(window, "resize", () => { place(); onSize(); });
    if (vv) { on(vv, "resize", refit); on(vv, "scroll", refit); }
    for (const type of ["touchmove", "gesturestart"]) { const stop = (e) => { if (e.cancelable && (type !== "touchmove" || e.touches.length > 1)) e.preventDefault(); }; dlg.addEventListener(type, stop, { passive: false }); } // no pinching in here
    // "Let me out" never works while he is mad. Friends come and go as they please: one press, or one Escape.
    let outs = 0, dodges = 0, prior = null, open2 = false;
    function door() {
      if (free() === open2) return;
      open2 = free();
      dodges = 0; outs = 0;
      shut.style.transform = "";
      shut.textContent = open2 ? "Bye for now" : "Let me out";
    }
    const slip = (x, y) => { shut.style.transform = x || y ? `translate(${x}px, ${y}px)` : ""; };
    function plead() {
      if (free()) return close();
      panel?.close();
      if (mode === "enter" || mode === "leave" || mode === "talk") return;
      const was = mode;
      if (mode === "play") { holding2 = true; pause(true, true); music?.hold(true); }
      else if (mode === "over") { }
      if (performance.now() - saidNo > 2000) { asks++; if (asks >= 5 && !spent()) return spare(); } // only a no that could be read counts
      saidNo = performance.now(); remember();
      outs++;
      remark("out");
      const step = outs % 3, more = Math.floor((outs - 1) / 3); // no, then a joke, then an exit that is not one, and round again
      if (step === 1) { shut.textContent = ASK[more % ASK.length]; answer(asks > 5 && spent() ? LATER[more % LATER.length] : NOPE[more % NOPE.length], was); dodges = 3; }
      else if (step === 2) { shut.textContent = "Let me stay"; slip(0, 0); feel("happy"); answer(STAY[more % STAY.length], was); setTimeout(() => { if (!peace) feel(mode === "over" ? "fuming" : moodNow()); }, 1500); }
      else { prior = { mode, paused }; snapshot(); mode = "leave"; t = 0; dlg.classList.remove("on"); }
    }
    function answer(text, was) {
      if (was === "play" || paused) say(text, [line("out"), line("out")].find((l) => l !== text) ?? "", [["Go on", () => pause(false), "go"]]);
      else utter(text, 2000);
      live.textContent = text;
    }
    function fooled() { // the page was back for a moment. He blinks, and it is gone again
      const p = prior;
      prior = null;
      mode = p.mode; paused = p.paused; me.text = 0;
      dlg.classList.add("on");
      eye.l = eye.r = .03;
      shut.textContent = "Let me out"; saidNo = performance.now();
      answer(FOOLED[(Math.floor(outs / 3) - 1) % FOOLED.length], p.mode);
    }
    shut.onclick = plead;
    plain.onclick = close;
    on(dlg, "pointermove", (e) => { // after the first no it keeps its distance, three times
      if (!dodges || outs % 3 !== 1 || e.pointerType !== "mouse") return;
      const r = shut.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (Math.hypot(e.clientX - x, e.clientY - y) > r.width * .8) return;
      dodges--;
      const [a, b] = [[-.3, .22], [-.12, .5], [-.55, .08]][dodges];
      slip(dlg.clientWidth * a, dlg.clientHeight * b);
    });
    sound.onclick = () => {
      muted = !muted;
      store("lazytype-game-mute", muted ? 1 : 0);
      if (muted) { silence(); if (mode !== "enter" && mode !== "leave" && !peace) comment("mute"); }
      else { quieted = paused && !holding2; tap(); }
      sound.setAttribute("aria-pressed", String(!muted));
      if (mode === "play") canvas.focus({ preventScroll: true });
    };

    // The Back button leaves too. The extra entry is taken away again by every other way out.
    let entry = true;
    if (!history.state?.lazygame) history.pushState({ ...history.state, lazygame: 1 }, ""); // it is still there after a reload in the middle of a game
    on(window, "popstate", () => { entry = false; mode === "leave" ? gone() : close(); });
    sound.setAttribute("aria-pressed", String(!muted));
    tune();
    if (!fly && !again) music?.enter(1.02);
    dlg.classList.add("taken");
    dlg.showModal();
    if (meta) meta.content = `${metaWas}, maximum-scale=1, user-scalable=no`; // given back on the way out
    place();
    root.style.overflow = "hidden";
    resize();
    me.y = me.py = H * .45;
    mid.hidden = true;
    if (fly) { path = { y: H * .45 }; if (from) from.style.visibility = "hidden"; } else if (!again) snapshot();
    canvas.focus({ preventScroll: true });
    // For the tests: tick(seconds) runs the rules without drawing, set() puts him in a given temper and round.
    const self = { close, listen: tap, say: (text) => utter(text, 3000), get slide() { return slide; }, press, worse, get music() { return music; }, get ctx() { return audio; }, tick(s) { for (let n = Math.round(s / STEP); n-- > 0;) { stop = 0; step(STEP); } }, set: (o) => Object.assign(G, o),
      get state() { return { mode, paused, fly, score, passed, clock, t, run, ...G, me, cols, words, W, H, TOP, LOW, acts, trick: telling() ?? acts[0], eye, forgiven, combo, longest, flaps, inTime, tricks, dark, strip, stood, speed: fly ? flightSpeed(passed) : speedOf(air, G.round) * push, air, beat, flap: fly ? -430 : flapOf(G.heat), gravity: fly ? 1480 : gravityOf(G.heat), best, calm }; } };
    api.now = self;
    if (again) arrive(); // no way in: you never left
    on(window, "pagehide", remember); remember();
    wake();
    return self;
  }

  // Rage: quick clicks add up, being left alone wears it off.
  const LEVEL = [0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5];
  const LINES = [, ["Hey!", "Um. Yes?"], ["Did you just poke my eye?", "Do I look like a button?"], ["Oh, you think this is funny?", "Poke me again. I dare you."], ["Last warning, clicky."], ["OKAY. YOU ASKED FOR IT."]];

  function attach(face, { color, button, rest = () => "idle", holds = false } = {}) {
    style();
    const btn = button ?? face.el.closest("button") ?? face.el.parentElement, tip = make("div", "lg-say");
    if (btn.tagName !== "BUTTON") {
      btn.setAttribute("role", "button");
      btn.tabIndex = 0;
      if (!btn.hasAttribute("aria-label")) btn.setAttribute("aria-label", "LazyType face");
      btn.style.cursor = "pointer";
      btn.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); hit(); } });
    }
    tip.setAttribute("role", "status");
    document.body.append(tip);
    let clicks = 0, level = 0, cool = 0, quiet = 0, busy = false, stroked = 0, offer = 0, was = null, told3 = false, met = false;
    const talk = typeof LazyBubble === "undefined" ? null : LazyBubble.mount(document.body, { face, color: color?.(), theme: () => (lum((getComputedStyle(document.body).backgroundColor.match(/[\d.]+/g) ?? [0, 0, 0]).slice(0, 3).map(Number)) > .4 ? "light" : "amoled") });

    function speak(text, tone = "calm") {
      if (talk) { talk.setColor(color?.()); if (talk.say(text, { tone, level: level || 1, ms: 1700, side: "auto" }) !== false) return; }
      tip.textContent = text;
      const r = btn.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight, wide = innerWidth > 640;
      let x = r.left - w - 14, y = r.top + r.height / 2 - h / 2;
      if (!wide || x < 8) { x = r.right + 14; if (!wide || x + w > innerWidth - 8) { x = r.left + r.width / 2 - w / 2; y = r.top - h - 12; } }
      tip.style.transform = `translate(${Math.round(clamp(x, 8, innerWidth - w - 8))}px, ${Math.round(Math.max(8, y))}px)`;
      tip.classList.add("on");
      clearTimeout(quiet);
      quiet = setTimeout(hush, 1500);
    }
    const hush = () => tip.classList.remove("on");
    addEventListener("scroll", hush, { passive: true });

    function set(n) {
      if (n === level) return;
      const up = n > level;
      level = n;
      face.rage?.(n);
      if (up) speak(pick(LINES[n]), n > 2 ? "angry" : "annoyed");
    }
    function calmDown() {
      if (clicks > 0) clicks = Math.max(0, clicks - 2);
      set(LEVEL[clicks] ?? 0);
      if (clicks > 0) cool = setTimeout(calmDown, 2000);
    }
    // Kindness: a slow stroke, or Enter held down. Two seconds of it and he melts.
    function stroke(secs) {
      if (busy || performance.now() < offer) return;
      stroked += secs;
      if (stroked < 2) return;
      stroked = 0;
      clicks = 0; clearTimeout(cool); set(0);
      face.mood("happy");
      const can = tamed || stored(BEST)?.round;
      offer = performance.now() + 8000;
      speak(can ? pick(["Want to fly? Click me.", "Fly with me? Click me."]) : pick(["Aww.", "That is nice.", "Okay, I like that."]), "happy");
      if (!can) offer = performance.now() + 2500;
      setTimeout(() => { if (!busy) face.mood(rest()); }, can ? 8000 : 3500);
      flies = can;
    }
    let flies = false;
    btn.style.touchAction = "pan-y"; // sideways strokes are his, scrolling still works
    btn.addEventListener("pointermove", (e) => {
      const now = e.timeStamp, d = was && Math.hypot(e.clientX - was.x, e.clientY - was.y), dt = was ? (now - was.t) / 1000 : 1;
      if (was && dt < .012) return;
      if (dt > .35) stroked = 0; else if (d / dt > 15 && d / dt < 900) stroke(dt);
      was = { x: e.clientX, y: e.clientY, t: now };
    }, { passive: true });
    btn.addEventListener("pointerenter", () => { if (!met && !busy && count("lazytype-game-friend")) speak(pick(["Hey, it is you!", "Hi, friend!", "You came back!"]), "happy"); met = true; });
    btn.addEventListener("pointerleave", () => { was = null; stroked = 0; });
    let held = 0;
    btn.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      if (!e.repeat) { held = e.timeStamp; stroked = 0; return; }
      e.preventDefault(); // a held Enter would click again and again
      stroke((e.timeStamp - held) / 1000);
      held = e.timeStamp;
    });

    function launch(again) {
      open({ color, from: btn, holds, again, done: ({ won, friend, spared }) => {
        clicks = level = 0;
        busy = false;
        face.rage?.(0, friend ? "happy" : spared && rest()); // a friend comes back happy, from the first frame; if he let you go he is just himself
        if (won) tamed = true;
        if (spared) return;
        if (!friend) return void setTimeout(speak, 1700, pick(VOICE.bye), "annoyed");
        pokes = 0;
        const n = (count("lazytype-game-bye") + 1 + Math.floor(Math.random() * (FRIEND.length - 1))) % FRIEND.length; // never the last one again
        store("lazytype-game-bye", n);
        setTimeout(speak, 500, FRIEND[n], "happy");
        setTimeout(() => { if (!busy && !clicks) face.mood(rest()); }, 9000);
      } });
    }
    function hit() {
      if (busy || api.now) return;
      stroked = 0;
      if (holds && (flies || clicks === 4)) board();
      if (flies && performance.now() < offer) {
        busy = true; offer = 0;
        hush(); talk?.hide();
        return open({ color, from: btn, fly: true, done: () => { busy = false; face.mood(rest()); } });
      }
      clearTimeout(cool);
      const friend = count("lazytype-game-friend");
      if (!clicks && friend && !told3) { told3 = true; speak("Hey. We talked about this.", "annoyed"); }
      clicks++; pokes++;
      if (!(LEVEL[clicks] >= 5)) {
        set(LEVEL[clicks] ?? 0);
        face.poke();
        cool = setTimeout(calmDown, 2000);
        return;
      }
      busy = true;
      const el = face.el;
      let off;
      const go = () => {
        clearTimeout(off);
        el.removeEventListener("lazyface-launch", go);
        hush();
        talk?.hide();
        if (api.now) { clicks = level = 0; busy = false; return face.rage?.(0); } // the other one on the page was faster
        launch();
      };
      el.addEventListener("lazyface-launch", go);
      off = setTimeout(go, 1300); // the face says when he is ready; this is for a face that does not
      set(5);
    }
    btn.addEventListener("click", (e) => { if (e.clientX || e.clientY) hand = { x: e.clientX, y: e.clientY }; hit(); });
    return { hit, back(was) { busy = true; launch(was); } };
  }

  const api = { attach, open, now: null };
  return api;
})();
