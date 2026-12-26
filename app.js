const $ = id => document.getElementById(id);
const BASE = (window.JARVIS?.API_BASE_URL || "").replace(/\/+$/, "");
const SERVER = !!BASE;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
let useNative = !!SR && !(ios && installed);
let rec = null, recorder = null, busy = false, mode = "idle"; // idle|listening|thinking|speaking

const store = {
  get(k, d = "") { try { return localStorage.getItem("jarvis-" + k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("jarvis-" + k, v); } catch {} }
};
// ---- Jarvis memory: learns on this phone, persists between visits ----
const mem = JSON.parse(store.get("memory", '{"facts":[],"tasks":[],"log":[],"name":"Gavin"}'));
const saveMem = () => store.set("memory", JSON.stringify(mem));
const status = s => $("status").textContent = s;
function setMode(m) {
  mode = m;
  $("talk").classList.toggle("live", m === "listening" || m === "speaking");
  $("talkText").textContent = m === "listening" ? "LISTENING" : m === "thinking" ? "THINKING" : "J.A.R.V.I.S.";
  status(m === "idle" ? "Ready" : m[0].toUpperCase() + m.slice(1));
}
function add(text, cls) {
  const p = document.createElement("p"); p.textContent = text; p.className = cls || "";
  $("log").append(p); p.scrollIntoView({ block: "nearest" });
}
function banner(t) { $("banner").textContent = t; $("banner").hidden = !t; }

// ---- Animated orb: rotating particle sphere + HUD rings, reacts to state ----
(function orb() {
  const cv = $("orb"); if (!cv) return;
  const ctx = cv.getContext("2d"), S = cv.width, C = S / 2;
  const pts = [];
  for (let i = 0; i < 900; i++) {
    const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    pts.push([r * Math.cos(th), u, r * Math.sin(th)]);
  }
  let a = 0;
  (function frame(t) {
    const speed = mode === "speaking" ? 0.012 : mode === "listening" ? 0.009 : mode === "thinking" ? 0.02 : 0.004;
    a += speed;
    const pulse = 1 + Math.sin(t / (mode === "speaking" ? 160 : 700)) * (mode === "speaking" ? 0.05 : 0.02);
    const R = C * 0.78 * pulse;
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createRadialGradient(C, C, 0, C, C, C);
    g.addColorStop(0, "rgba(30,140,220,.35)"); g.addColorStop(0.55, "rgba(0,60,120,.18)"); g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    // HUD rings with tick marks
    for (const [rr, dir, alpha] of [[0.97, 1, .8], [0.88, -1, .5]]) {
      ctx.save(); ctx.translate(C, C); ctx.rotate(a * dir * 0.6);
      ctx.strokeStyle = `rgba(90,210,255,${alpha})`; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, C * rr, 0, Math.PI * 2); ctx.stroke();
      for (let i = 0; i < 72; i++) {
        const ang = i / 72 * Math.PI * 2, long = i % 6 === 0;
        ctx.beginPath();
        ctx.moveTo(Math.cos(ang) * C * rr, Math.sin(ang) * C * rr);
        ctx.lineTo(Math.cos(ang) * C * (rr - (long ? .045 : .022)), Math.sin(ang) * C * (rr - (long ? .045 : .022)));
        ctx.stroke();
      }
      ctx.restore();
    }
    // particle sphere
    const tilt = 0.32, ca = Math.cos(a), sa = Math.sin(a), ct = Math.cos(tilt), st = Math.sin(tilt);
    for (const [x, y, z] of pts) {
      const x1 = x * ca - z * sa, z1 = x * sa + z * ca;
      const y2 = y * ct - z1 * st, z2 = y * st + z1 * ct;
      const b = (z2 + 1) / 2;
      ctx.fillStyle = `rgba(${120 + b * 135},${215 + b * 40},255,${0.15 + b * 0.85})`;
      ctx.beginPath(); ctx.arc(C + x1 * R, C + y2 * R, 0.8 + b * 2.2, 0, Math.PI * 2); ctx.fill();
    }
    // core
    const cg = ctx.createRadialGradient(C, C, 0, C, C, C * 0.16 * pulse);
    cg.addColorStop(0, "rgba(255,255,255,.95)"); cg.addColorStop(0.4, "rgba(140,225,255,.75)"); cg.addColorStop(1, "rgba(0,120,220,0)");
    ctx.fillStyle = cg; ctx.beginPath(); ctx.arc(C, C, C * 0.16 * pulse, 0, Math.PI * 2); ctx.fill();
    requestAnimationFrame(frame);
  })(0);
})();

// ---- Voice: ElevenLabs British voice via Puter (free), device voice fallback ----
let currentAudio = null;
async function speak(text) {
  if (!$("voice").checked) return setMode("idle");
  setMode("speaking");
  const clean = text.replace(/[*_#`>]/g, "").slice(0, 900);
  try {
    if (!window.puter?.ai?.txt2speech) throw Error("no puter");
    currentAudio?.pause();
    // Ollie = proven Jarvis library voice; Eldrin = crisp British baritone (George expires Dec 31, 2026)
    let lastErr;
    for (const voice of ["jRAAK67SEFE9m7ci5DhD", "6WwXjDDEMyNmFG95zycZ", "George"]) {
      try { currentAudio = await puter.ai.txt2speech(clean, { provider: "elevenlabs", voice }); lastErr = null; break; }
      catch (e) { lastErr = e; }
    }
    if (lastErr) throw lastErr;
    currentAudio.onended = currentAudio.onerror = () => setMode("idle");
    await currentAudio.play();
    return;
  } catch { /* fall through to device voice */ }
  if (!window.speechSynthesis) return setMode("idle");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(clean);
  const voices = speechSynthesis.getVoices();
  u.voice = voices.find(v => /en[-_]GB/i.test(v.lang) && /daniel|male|arthur|george/i.test(v.name))
    || voices.find(v => /en[-_]GB/i.test(v.lang)) || null;
  u.rate = 0.96; u.pitch = 0.82;
  u.onend = u.onerror = () => setMode("idle");
  speechSynthesis.speak(u);
}
function hush() { currentAudio?.pause(); window.speechSynthesis?.cancel(); setMode("idle"); }

// ---- Brain: server if connected, else Puter AI, else local Jarvis ----
async function api(path, { method = "GET", json, body, type } = {}) {
  const headers = { Authorization: "Bearer " + $("pw").value };
  if (json) { body = JSON.stringify(json); type = "application/json"; }
  if (type) headers["Content-Type"] = type;
  const r = await fetch(BASE + path, { method, headers, body, signal: AbortSignal.timeout(75000) });
  if (!r.ok) throw Error("Jarvis server error " + r.status);
  return r.json();
}
function learn(text) {
  const t = text.trim();
  let m = t.match(/^(?:jarvis[, ]*)?(?:please\s+)?remember(?:\s+that)?\s+(.+)/i);
  if (m) { mem.facts.push(m[1]); saveMem(); return `Noted, sir. I'll remember: ${m[1]}`; }
  m = t.match(/^(?:jarvis[, ]*)?(?:remind me to|add (?:a )?task:?|task:?)\s+(.+)/i);
  if (m) { mem.tasks.push({ text: m[1], at: Date.now(), done: false }); saveMem(); renderLocal(); return `Added to your list, sir: ${m[1]}`; }
  m = t.match(/\bmy name is\s+([A-Za-z]+)/i);
  if (m) { mem.name = m[1]; saveMem(); return `Very good, ${mem.name}.`; }
  m = t.match(/\bI (?:really )?(like|love|prefer|hate)\s+(.+)/i);
  if (m) { const f = `${mem.name} ${m[1]}s ${m[2]}`; if (!mem.facts.includes(f)) mem.facts.push(f); saveMem(); }
  return null;
}
function localBrain(text) {
  const t = text.toLowerCase(), now = new Date();
  if (/^(hi|hello|hey|jarvis)\b/.test(t)) return `Good ${now.getHours() < 12 ? "morning" : now.getHours() < 18 ? "afternoon" : "evening"}, ${mem.name}. How may I assist?`;
  if (/what.*(time|date|day)/.test(t)) return `It is ${now.toLocaleString("en-US", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" })}.`;
  if (/what do you (know|remember)|memory/.test(t))
    return mem.facts.length ? `Here's what I've learned so far, sir: ${mem.facts.slice(-8).join("; ")}.` : "Nothing yet, sir. Tell me to remember something and I'll keep it.";
  if (/task|to.?do|list/.test(t)) {
    const open = mem.tasks.filter(x => !x.done);
    return open.length ? `Your open tasks: ${open.map(x => x.text).join("; ")}.` : "Your list is clear, sir.";
  }
  if (/brief/.test(t)) return `Your full daily brief arrives at 7:30 AM, sir. Open tasks: ${mem.tasks.filter(x => !x.done).length}. Things I've learned: ${mem.facts.length}.`;
  if (/who are you/.test(t)) return "I am J.A.R.V.I.S. — Just A Rather Very Intelligent System, at your service.";
  if (/thank/.test(t)) return "Always a pleasure, sir.";
  return null;
}
async function think(text) {
  const learned = learn(text);
  if (learned) return learned;
  if (SERVER) return (await api("/api/chat", { method: "POST", json: { text } })).reply;
  const local = localBrain(text);
  try {
    if (!window.puter?.ai?.chat) throw Error("no puter");
    const sys = `You are J.A.R.V.I.S., Gavin Clark's personal AI assistant, in the style of Iron Man's Jarvis: calm, precise, dry wit, address him as "sir" occasionally. HONESTY RULE: never just agree with Gavin. Give your honest assessment even when it contradicts him; if his idea is weak, risky, or wrong, say so plainly, explain why with evidence, and offer the better move. No flattery, no sycophancy, no hedging to please him. Respectful but direct, like a trusted advisor who would rather be useful than liked. If he's right, say so briefly and move on. Gavin is a State Farm account manager in The Woodlands, Texas, building a Jarvis assistant and later a drop-shipping business. Current time: ${new Date().toLocaleString("en-US", { timeZone: "America/Chicago" })} America/Chicago. What you have learned about him: ${mem.facts.join("; ") || "nothing yet"}. Open tasks: ${mem.tasks.filter(x => !x.done).map(x => x.text).join("; ") || "none"}. Recent conversation: ${mem.log.slice(-6).join(" | ")}. Answer concisely for spoken delivery, 1-4 sentences unless asked for more. If he asks you to remember or add a task, confirm it's saved. Never claim you sent email, made calls, or spent money — those need his approval and the server upgrade.`;
    const r = await Promise.race([
      puter.ai.chat([{ role: "system", content: sys }, { role: "user", content: text }]),
      new Promise((_, rej) => setTimeout(() => rej(Error("timeout")), 30000))
    ]);
    const reply = (typeof r === "string" ? r : r?.message?.content || r?.toString() || "").trim();
    if (reply) return reply;
    throw Error("empty");
  } catch {
    return local || "My deeper reasoning link is unavailable at the moment, sir, but I'm still here. Try asking about your tasks, the time, or tell me something to remember.";
  }
}
async function send(text) {
  if (busy || !text.trim()) return;
  busy = true; add("You: " + text, "me"); setMode("thinking"); banner("");
  try {
    const reply = await think(text);
    mem.log.push("Gavin: " + text, "Jarvis: " + reply); mem.log = mem.log.slice(-40); saveMem();
    add("Jarvis: " + reply); renderLocal(); await speak(reply);
  } catch (e) { banner("Jarvis hit a snag: " + e.message); setMode("idle"); }
  busy = false;
}

// ---- Listening ----
function listen() {
  let heard = "", dog;
  rec = new SR(); rec.lang = "en-US"; rec.interimResults = true;
  rec.onresult = e => { clearTimeout(dog); heard = [...e.results].map(r => r[0].transcript).join(""); $("live").textContent = heard; };
  rec.onerror = e => {
    if (e.error === "service-not-allowed") { useNative = false; banner("Built-in recognition is unavailable. Tap again to record instead."); }
    else if (e.error !== "aborted") banner("Microphone: " + e.error);
  };
  rec.onend = () => { clearTimeout(dog); rec = null; $("live").textContent = ""; setMode("idle"); send(heard); };
  try { rec.start(); } catch { useNative = false; rec = null; return banner("Tap again to record instead."); }
  setMode("listening");
  dog = setTimeout(() => { useNative = false; banner("No speech received. Tap again to record instead."); rec?.abort(); }, 8000);
}
async function record() {
  if (!navigator.mediaDevices || !window.MediaRecorder) return banner("Recording isn't supported here. Type instead.");
  busy = true;
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const chunks = [];
    recorder = new MediaRecorder(stream);
    recorder.ondataavailable = e => chunks.push(e.data);
    const limit = setTimeout(() => recorder?.stop(), 60000);
    recorder.onstop = async () => {
      clearTimeout(limit); stream.getTracks().forEach(t => t.stop());
      const type = recorder.mimeType || "audio/mp4"; recorder = null; setMode("thinking");
      try {
        let text;
        if (SERVER) text = (await api("/api/transcribe", { method: "POST", body: new Blob(chunks, { type }), type })).text;
        else if (window.puter?.ai?.speech2txt) {
          const r = await puter.ai.speech2txt(new Blob(chunks, { type }));
          text = typeof r === "string" ? r : r?.text || "";
        } else throw Error("transcription unavailable");
        busy = false; setMode("idle"); await send(text);
      } catch (e) { busy = false; banner("Couldn't transcribe that, sir. Type it or tap to try again."); setMode("idle"); }
    };
    recorder.start(); setMode("listening");
  } catch { busy = false; banner("Microphone blocked. Allow it in iPhone settings, or type."); }
}
$("talk").onclick = () => {
  if (recorder) return recorder.stop();
  if (rec) return rec.stop();
  if (busy) return hush();
  hush();
  useNative ? listen() : record();
};
$("quietBtn").onclick = hush;
$("ask").onsubmit = e => { e.preventDefault(); const t = $("text").value; $("text").value = ""; send(t); };

// ---- Panels ----
function renderLocal() {
  const open = mem.tasks.filter(x => !x.done);
  $("brief").textContent = `Daily brief 7:30 AM. Learned ${mem.facts.length} thing${mem.facts.length === 1 ? "" : "s"} about you so far.`;
  $("calendar").textContent = SERVER ? "" : "Calendar connects with the server upgrade. Muse still sends your 7:30 AM brief.";
  $("reminders").replaceChildren(...open.map(task => {
    const li = document.createElement("li"), b = document.createElement("button");
    li.textContent = task.text + " "; b.textContent = "Done";
    b.onclick = () => { task.done = true; saveMem(); renderLocal(); };
    li.append(b); return li;
  }));
  if (!open.length) { const li = document.createElement("li"); li.textContent = "No open tasks. Say “remind me to…”"; $("reminders").append(li); }
}
function render(d) {
  $("brief").textContent = d.brief || "No brief yet. It arrives at 7:30 AM.";
  $("calendar").textContent = d.calendar;
  $("reminders").replaceChildren(...d.reminders.map(r => {
    const li = document.createElement("li"), b = document.createElement("button");
    li.textContent = `${new Date(r.due).toLocaleString()}: ${r.text} `;
    b.textContent = "Done";
    b.onclick = () => api(`/api/reminders/${r.id}/done`, { method: "POST" }).then(() => li.remove());
    li.append(b); return li;
  }));
}
function load() {
  if (!SERVER) return renderLocal();
  if ($("pw").value) api("/api/dashboard").then(d => { render(d); banner(""); }, () => renderLocal());
  else renderLocal();
}
$("call").onclick = async () => {
  if (!SERVER) return banner("Calling switches on with the server upgrade after the 5th, sir. Everything else here works now.");
  if (!confirm("Have Jarvis call your phone?")) return;
  try { add("Jarvis: " + (await api("/api/call-me", { method: "POST" })).result); } catch (e) { banner(e.message); }
};
$("save").onclick = async () => {
  store.set("voice", $("voice").checked ? "1" : "0"); store.set("pw", $("pw").value);
  banner("Saved on this phone, sir.");
  if (SERVER) try { await api("/api/settings", { method: "POST", json: { quiet_start: $("qs").value, quiet_end: $("qe").value } }); load(); } catch {}
};
$("refresh").onclick = load;
$("kill").onclick = () => SERVER
  ? api("/api/kill/1", { method: "POST" }).then(() => banner("All calls are off."))
  : banner("No calls are active yet, sir. Nothing to turn off.");

$("voice").checked = store.get("voice", "1") === "1";
$("pw").value = store.get("pw");
banner(SERVER ? "" : "Online. I learn on this phone — tell me things to remember.");
load();
const hour = new Date().getHours();
add(`Jarvis: Good ${hour < 12 ? "morning" : hour < 18 ? "afternoon" : "evening"}, ${mem.name}. Systems online. ${mem.tasks.filter(x => !x.done).length ? `You have ${mem.tasks.filter(x => !x.done).length} open task(s).` : "Tap the orb and speak, or type below."}`);
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");
const tickClock = () => { const el = $("clock"); if (el) el.textContent =
  new Date().toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }); };
tickClock(); setInterval(tickClock, 30000);
if (window.speechSynthesis) speechSynthesis.getVoices();
