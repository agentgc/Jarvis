/* Jarvis learner — a small model that trains and runs on this device.
 *
 * What it does: works out which built-in command you mean when you do not use
 * the exact words, and notices what you usually ask for at a given time.
 * What it is not: a chat model. Open questions still go to the AI brain.
 *
 * Method: softmax regression over hashed words, word pairs and letter groups.
 * It trains from the starter examples below plus your corrections, which count
 * extra. Only the corrections and a short usage log are stored (localStorage).
 */
(() => {
'use strict';
const KEY = 'jarvis10.learn', DIM = 4096, MAX_TAUGHT = 300, MAX_USES = 400;
const INTENTS = {
  time: 'Tell the time', date: "Tell today's date", weather: 'Check the weather', tasks: 'Show my tasks', timer: 'Set a timer',
  stoptimer: 'Cancel timers', brief: 'Give me my brief', systems: 'Run a systems check', help: 'List what you can do',
};
const RUN = { time: 'what time is it', date: 'date', weather: 'weather', tasks: 'what are my tasks', stoptimer: 'cancel timers', brief: 'brief', systems: 'diagnostics', help: 'what can you do' };
const STARTER = {
  time: 'what time is it|got the time|what is the time now|tell me the time|do you know what time it is|time check|how late is it|current time please|what does the clock say|is it late',
  date: 'what is the date|what day is it|todays date|what day of the week is it|which day is today|what is today|is it friday today|what month is it|tell me the date',
  weather: 'what is the weather|is it going to rain|do i need a jacket|how hot is it outside|weather today|will it be cold tonight|do i need an umbrella|what is the temperature outside|is it nice out|forecast for today|how is it looking outside',
  tasks: 'what are my tasks|show my list|what do i have to do|what is on my plate|anything left to do|read my to do list|what am i supposed to do today|what did i need to do|pull up my tasks|what is left on my list|open tasks|what should i work on',
  timer: 'set a timer for # minutes|timer # minutes|count down # minutes|start a # minute countdown|wake me in # minutes|let me know in # minutes|give me # minutes|buzz me in # minutes|ping me after # minutes|time # minutes for the pizza|alert me in # seconds|remind me in # hours',
  stoptimer: 'cancel the timer|stop the timer|kill the countdown|turn off the timer|never mind the timer|clear my timers|stop counting|forget the timer',
  brief: 'give me my brief|catch me up|what did i miss|start my day|morning update|give me the rundown|run me through today|daily summary|fill me in|how does my day look|what is the plan today',
  systems: 'run a systems check|are you working|is everything online|check yourself|status report|are all systems up|are you ok jarvis|is anything broken|run diagnostics|is your voice working|are you connected',
  help: 'what can you do|help me use this|show me the commands|what are you able to do|how do i use you|list your features|what should i ask you|what are your abilities',
  none: 'explain gravity|write me an email to a client|who won the game last night|tell me a joke|what is the capital of france|how do i cook rice|translate this to spanish|what do you think about ai|help me write a text to my boss|why is the sky blue|give me ideas for a video|how much is a new truck|i feel tired|you are funny|that is great|thank you|i love this|what is love|how old is the president|summarize this article|compare iphone and android|who are you|make a plan for my business|how do i fix a leaky sink|what is the best phone|sing me a song|good job|no|yes|okay|stop talking|can you draw a cat|what movie should i watch|tell me about texas|how far is the moon|write some code|what does this word mean|call my dad|send a message to john|play some music|i had a long day|what happened in the news|how do timers work in javascript|why do people check the weather|write a poem about time|what is a task manager|book a flight|order food|is bitcoin going up|who invented the clock|tell me about daylight saving time|how do i sell more insurance',
};
const NUM = { a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, 'forty five': 45, sixty: 60, ninety: 90 };

const clean = (s) => ' ' + String(s).toLowerCase().replace(/^(hey |ok |okay )?jarvis[, ]+/, '').replace(/what's|whats/g, 'what is').replace(/how's/g, 'how is').replace(/i'm/g, 'i am').replace(/[^a-z0-9 ]/g, ' ').replace(/\d+/g, '#').replace(/\s+/g, ' ').trim() + ' ';
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % DIM; };
const STOP = new Set('the a an is it to of my me i you do for in on what'.split(' '));
function features(text) {
  const t = clean(text), w = t.trim().split(' ').map((x) => (NUM[x] && !/^an?$/.test(x) ? '#' : x)), f = new Map();
  const add = (k, v) => { const h = hash(k); f.set(h, (f.get(h) || 0) + v); };
  w.forEach((x, i) => { add('w:' + x, STOP.has(x) ? 0.35 : 1.2); if (i) add('b:' + w[i - 1] + ' ' + x, 0.7); if (!STOP.has(x) && x.length > 3) for (let j = 0; j + 4 <= x.length + 2; j++) add('c:' + (' ' + x + ' ').slice(j, j + 4), 0.25); });
  let n = 0; for (const v of f.values()) n += v * v; n = Math.sqrt(n) || 1;
  return [...f].map(([k, v]) => [k, v / n]);
}
function duration(text) { // "in twenty minutes", "for half an hour", "90 seconds"
  const t = String(text).toLowerCase();
  if (/half an? hour/.test(t)) return '30 minutes';
  const m = /(\d+(?:\.\d+)?|[a-z]+(?: five)?)[\s-]*(second|sec|minute|min|hour|hr)s?\b/.exec(t);
  if (!m) return '';
  const n = /\d/.test(m[1]) ? parseFloat(m[1]) : NUM[m[1]] || NUM[m[1].split(' ').pop()];
  return n ? `${n} ${m[2][0] === 's' ? 'seconds' : m[2][0] === 'm' ? 'minutes' : 'hours'}` : '';
}

const L = {
  labels: [...Object.keys(INTENTS), 'none'], INTENTS, taught: [], uses: [], W: null, on: true,
  init() {
    try { const d = JSON.parse(localStorage.getItem(KEY)) || {}; this.taught = (d.taught || []).filter((x) => x && typeof x.t === 'string' && this.labels.includes(x.i)); this.uses = (d.uses || []).filter((x) => x && INTENTS[x.i]); this.on = d.on !== false; } catch { /* start fresh */ }
    this.train();
  },
  save() { try { localStorage.setItem(KEY, JSON.stringify({ taught: this.taught, uses: this.uses, on: this.on })); return true; } catch { return false; } },
  train() {
    const K = this.labels.length, W = new Float32Array(K * DIM), B = new Float32Array(K), data = [];
    for (const [i, s] of Object.entries(STARTER)) for (const t of s.split('|')) data.push([features(t), this.labels.indexOf(i), 1]);
    for (const x of this.taught) data.push([features(x.t), this.labels.indexOf(x.i), 3]); // your words count three times
    let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let e = 0; e < 40; e++) {
      for (let i = data.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [data[i], data[j]] = [data[j], data[i]]; }
      const lr = 1.6 / (1 + e * 0.06);
      for (const [f, y, w] of data) {
        const p = this.score(f, W, B);
        for (let k = 0; k < K; k++) { const g = lr * Math.min(w, 2.5) * ((k === y ? 1 : 0) - p[k]); B[k] += g * 0.05; for (const [h, v] of f) W[k * DIM + h] += g * v - 0.0004 * W[k * DIM + h]; }
      }
    }
    this.W = W; this.B = B;
  },
  score(f, W = this.W, B = this.B) {
    const K = this.labels.length, z = new Array(K); let mx = -1e9;
    for (let k = 0; k < K; k++) { let s = B[k]; for (const [h, v] of f) s += W[k * DIM + h] * v; z[k] = s; if (s > mx) mx = s; }
    let t = 0; for (let k = 0; k < K; k++) { z[k] = Math.exp(z[k] - mx); t += z[k]; }
    return z.map((x) => x / t);
  },
  /* { intent, p, sure, options } — intent is '' when it should stay out of the way */
  guess(text) {
    if (!this.on || !this.W || clean(text).split(' ').length > 18) return { intent: '', p: 0, sure: false, options: [] };
    const exact = this.taught.filter((x) => clean(x.t) === clean(text)).pop();
    const r = this.score(features(text)).map((p, k) => ({ i: this.labels[k], p })).sort((a, b) => b.p - a.p);
    if (exact) r.sort((a, b) => (b.i === exact.i) - (a.i === exact.i));
    let top = r[0]; const p = exact ? 1 : top.p;
    if (top.i === 'timer' && !duration(text)) top = { i: 'none', p };
    const options = r.filter((x) => x.i !== 'none' && (x.i !== 'timer' || duration(text)) && x.p > 0.12).slice(0, 3).map((x) => x.i);
    return { intent: top.i === 'none' ? '' : top.i, p, sure: top.i !== 'none' && p >= 0.75, options: top.i === 'none' && p > 0.5 ? [] : options };
  },
  command(intent, text) { return intent === 'timer' ? 'timer ' + duration(text) : RUN[intent]; },
  teach(text, intent) {
    this.taught = this.taught.filter((x) => clean(x.t) !== clean(text)); this.taught.push({ t: String(text).trim().slice(0, 140), i: intent, d: Date.now() });
    this.taught = this.taught.slice(-MAX_TAUGHT); this.train(); return this.save();
  },
  used(intent, now = new Date()) { if (!this.on || !INTENTS[intent]) return; this.uses.push({ i: intent, d: now.toDateString(), h: now.getHours() }); this.uses = this.uses.slice(-MAX_USES); this.save(); },
  /* Something you asked for around this hour on three or more recent days, but not yet today */
  habit(now = new Date()) {
    if (!this.on) return '';
    const h = now.getHours(), near = (x) => Math.min(Math.abs(x.h - h), 24 - Math.abs(x.h - h)) <= 1, days = {};
    for (const x of this.uses) if (near(x) && now - new Date(x.d) < 21 * 864e5) (days[x.i] = days[x.i] || new Set()).add(x.d);
    return Object.keys(days).filter((i) => i !== 'timer' && i !== 'stoptimer' && days[i].size >= 3 && !days[i].has(now.toDateString())).sort((a, b) => days[b].size - days[a].size)[0] || '';
  },
  forget(i) { if (i == null) { this.taught = []; this.uses = []; } else this.taught.splice(i, 1); this.train(); return this.save(); },
};
window.JarvisLearn = L;
})();
