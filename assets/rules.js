// The small built-in rule list behind the demo. The real LazyType asks your Worker; this page never sends text anywhere.
var DemoRules = (() => {
  const TYPOS = Object.fromEntries(`teh the|wriet write|lazzy lazy|sned send|rihgt right|recieve receive|recieved received|recieving receiving|definately definitely|definatly definitely
seperate separate|seperately separately|tommorow tomorrow|tommorrow tomorrow|tomorow tomorrow|thru through|untill until|wich which|wierd weird
beleive believe|beleived believed|freind friend|freinds friends|adress address|occured occurred|occurence occurrence|neccessary necessary
necesary necessary|accross across|acheive achieve|agian again|alot a lot|arguement argument|becuase because|becasue because
beggining beginning|begining beginning|buisness business|calender calendar|collegue colleague|comming coming|completly completely|concious conscious
dissapoint disappoint|dissapointed disappointed|embarass embarrass|enviroment environment|existance existence|experiance experience|finaly finally
foriegn foreign|goverment government|grammer grammar|gratefull grateful|happend happened|hte the|immediatly immediately|independant independent
intresting interesting|knowlege knowledge|libary library|maintainance maintenance|mispell misspell|noticable noticeable|occassion occasion
peice piece|posession possession|prefered preferred|probaly probably|probly probably|publically publicly|realy really|recomend recommend
refered referred|relevent relevant|responsability responsibility|shedule schedule|similiar similar|sincerly sincerely|succesful successful
suprise surprise|suprised surprised|thier their|truely truly|usualy usually|wether whether|writting writing|adn and|taht that|waht what|yuo you
yuor your|jsut just|liek like|nto not|ot to|si is|thanx thanks|plz please|pls please|langauge language|mesage message|reccomend recommend
im I'm|ive I've|dont don't|doesnt doesn't|didnt didn't|cant can't|couldnt couldn't|shouldnt shouldn't|wouldnt wouldn't|wont won't|isnt isn't
arent aren't|wasnt wasn't|werent weren't|havent haven't|hasnt hasn't|thats that's|whats what's|youre you're|theyre they're`
    .split(/[|\n]/).map((p) => { const i = p.indexOf(" "); return [p.slice(0, i), p.slice(i + 1)]; }));

  // [pattern, replacement, reason]. Order matters: the first rule to claim a stretch of text keeps it.
  const GRAMMAR = [
    [/\bi (?:has|have|had) went\b/gi, "I went", "Use the simple past here."],
    [/\b(?:their|they're|there) (?:is|was) (?=(?:two|three|four|five|six|many|several|some|lots)\b)/gi, (m) => (/was/i.test(m) ? "there were " : "there are "), "More than one thing takes a plural verb."],
    [/\b(?:their|they're) (?=(?:is|are|was|were)\b)/gi, "there ", "\"Their\" shows ownership. \"There\" points at something."],
    [/\b(could|should|would|must|might) of\b/gi, "$1 have", "\"Of\" is a sound-alike for \"have\"."],
    [/\b(he|she|it) (?:have)\b/gi, "$1 has", "The verb should match its subject."],
    [/\b(he|she|it) don't\b/gi, "$1 doesn't", "The verb should match its subject."],
    [/\b(we|they|you) was\b/gi, "$1 were", "The verb should match its subject."],
    [/\bits (?=(?:a|an|the|not|right|wrong|going|been|ok|okay|fine|too|so|really|very|time|done|ready|good|bad|great)\b)/gi, "it's ", "\"It's\" is short for \"it is\"."],
    [/\byour (?=(?:welcome|right|wrong|going|not|the|a)\b)/gi, "you're ", "\"You're\" is short for \"you are\"."],
    [/\bmore (better|worse|easier|faster|bigger|smaller)\b/gi, "$1", "One comparison is enough."],
    [/\b(?!(?:that|had)\b)([a-z]+) \1\b/gi, "$1", "This word is there twice."],
    [/\bi(?='(?:m|ll|ve|d)\b|\b(?!'))/g, "I", "\"I\" is always a capital letter."],
  ];

  const upper = (s) => s[0].toUpperCase() + s.slice(1);

  function find(text) {
    const hits = [];
    const starts = new Set();
    for (const m of text.matchAll(/(?:^|[.!?]\s+|\n\s*)(?=[a-z])/g)) starts.add(m.index + m[0].length);
    const add = (at, orig, fix, spell, message) => {
      const lead = orig.trimEnd(), to = fix.trimEnd(); // look-ahead rules carry a trailing space
      const out = starts.has(at) || /^[A-Z]/.test(lead) ? upper(to) : to;
      const end = at + lead.length;
      if (out !== lead && !hits.some((h) => at < h.end && end > h.at)) hits.push({ at, end, orig: lead, fix: out, spell, message });
    };
    for (const [re, to, why] of GRAMMAR)
      for (const m of text.matchAll(re)) add(m.index, m[0], typeof to === "function" ? to(m[0]) : to.replace("$1", m[1] ?? ""), false, why);
    for (const m of text.matchAll(/[A-Za-z]+(?:'[a-z]+)?/g)) {
      const fix = Object.hasOwn(TYPOS, m[0].toLowerCase()) && TYPOS[m[0].toLowerCase()];
      if (fix) add(m.index, m[0], fix, true, "This word looks misspelled.");
      else if (starts.has(m.index)) add(m.index, m[0], upper(m[0]), false, "Sentences start with a capital letter.");
    }
    return hits.sort((a, b) => a.at - b.at);
  }

  const apply = (text, hits) => [...hits].sort((a, b) => b.at - a.at).reduce((t, h) => t.slice(0, h.at) + h.fix + t.slice(h.end), text);

  const NEXT = [
    [/\bthanks for $/i, "your help."], [/\bthank you for $/i, "your time."], [/\blet me $/i, "know what you think."],
    [/\blooking forward $/i, "to hearing from you."], [/\bsee you $/i, "tomorrow."], [/\bcan you $/i, "take a look?"],
    [/\bi hope $/i, "you are doing well."], [/\bhow are $/i, "you?"], [/\bplease $/i, "let me know."], [/\bi will $/i, "get back to you soon."],
    [/before tomorrow\? ?$/i, "Thanks for your help."],
  ];
  function next(text) {
    const hit = NEXT.find(([re]) => re.test(text.endsWith(" ") ? text : text + " "));
    return hit ? (text.endsWith(" ") ? "" : " ") + hit[1] : "";
  }

  const SAMPLE = "Hey Sam, i has went through the report and their is two numbers that dont match. Can you check the file I recieved and tell me if its right before tommorow?";
  const TONES = {
    standard: "Hey Sam, I went through the report and two of the numbers don't match. Can you check the file I received and tell me if it's right before tomorrow?",
    professional: "Hi Sam, I have reviewed the report and found two figures that do not match. Could you please check the file I received and confirm whether it is correct before tomorrow?",
    friendly: "Hey Sam! I went through the report and spotted two numbers that don't match. Could you take a look at the file I got and let me know if it's right before tomorrow?",
    casual: "Hey Sam, went through the report and two numbers don't match. Mind checking the file I got and telling me if it's right before tomorrow?",
    shorter: "Sam, two numbers in the report don't match. Can you check my file before tomorrow?",
  };
  // Rewrites are canned, so only the sample (as written, half fixed or already rewritten) can be rewritten.
  const isSample = (text) => {
    const t = text.replace(/ ?Thanks for your help\.$/, "").trim();
    return Object.values(TONES).includes(t) || apply(t, find(t)) === apply(SAMPLE, find(SAMPLE));
  };

  return { find, apply, next, isSample, SAMPLE, TONES };
})();
if (typeof module !== "undefined") module.exports = DemoRules;
