const $ = id => document.getElementById(id);
const BASE = (window.JARVIS?.API_BASE_URL || "").replace(/\/+$/, "");
const DEMO = !BASE;
const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const installed = navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
// Apple's recognition is unreliable in home-screen apps, so record there instead.
let useNative = !!SR && !(ios && installed);
let rec = null, recorder = null, busy = false;

const store = {
  get(k, d = "") { try { return localStorage.getItem("jarvis-" + k) ?? d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem("jarvis-" + k, v); } catch {} }
};
const status = s => $("status").textContent = s;
const live = on => { $("talk").classList.toggle("live", on); $("talk").textContent = on ? "LISTENING" : "J.A.R.V.I.S."; };
function add(text, cls) {
  const p = document.createElement("p"); p.textContent = text; p.className = cls || "";
  $("log").append(p); p.scrollIntoView({ block: "nearest" });
}
function banner(t) { $("banner").textContent = t; $("banner").hidden = !t; }

async function api(path, { method = "GET", json, body, type } = {}) {
  if (!BASE.startsWith("https://")) throw Error("API_BASE_URL must start with https://");
  const headers = { Authorization: "Bearer " + $("pw").value };
  if (json) { body = JSON.stringify(json); type = "application/json"; }
  if (type) headers["Content-Type"] = type;
  const r = await fetch(BASE + path, { method, headers, body, signal: AbortSignal.timeout(75000) });
  if (r.status === 401) throw Error("Wrong or missing password. Check Settings.");
  if (!r.ok) throw Error("Jarvis server error " + r.status);
  return r.json();
}
const fail = e => { banner("Can't reach Jarvis: " + e.message); status("Ready"); };

function speak(text) {
  if (!$("voice").checked || !window.speechSynthesis) return status("Ready");
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  const voices = speechSynthesis.getVoices();
  u.voice = voices.find(v => /en[-_]GB/i.test(v.lang) && /daniel|male|arthur|george/i.test(v.name))
    || voices.find(v => /en[-_]GB/i.test(v.lang)) || null;
  u.rate = 0.96; u.pitch = 0.82;
  u.onstart = () => status("Speaking");
  u.onend = u.onerror = () => status("Ready");
  speechSynthesis.speak(u);
}

async function send(text) {
  if (busy || !text.trim()) return;
  busy = true; add("You: " + text, "me"); status("Thinking");
  try {
    const reply = DEMO
      ? "Demo mode. I heard: “" + text + "”. My server isn't connected yet."
      : (await api("/api/chat", { method: "POST", json: { text } })).reply;
    add("Jarvis: " + reply); speak(reply);
    if (!DEMO) load();
  } catch (e) { fail(e); }
  busy = false;
}

function listen() {
  let heard = "", dog;
  rec = new SR(); rec.lang = "en-US"; rec.interimResults = true;
  rec.onresult = e => { clearTimeout(dog); heard = [...e.results].map(r => r[0].transcript).join(""); $("live").textContent = heard; };
  rec.onerror = e => {
    if (e.error === "service-not-allowed") { useNative = false; banner("Built-in recognition is unavailable. Tap again to record instead."); }
    else if (e.error !== "aborted") banner("Microphone: " + e.error);
  };
  rec.onend = () => { clearTimeout(dog); rec = null; live(false); $("live").textContent = ""; status("Ready"); send(heard); };
  try { rec.start(); } catch { useNative = false; rec = null; return banner("Tap again to record instead."); }
  live(true); status("Listening");
  dog = setTimeout(() => { useNative = false; banner("No speech received. Tap again to record instead."); rec?.abort(); }, 8000);
}

async function record() {
  if (DEMO) return banner("Voice recording needs the server. Use the microphone key on your keyboard, or type.");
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
      const type = recorder.mimeType || "audio/mp4"; recorder = null; live(false); status("Transcribing");
      try {
        const { text } = await api("/api/transcribe", { method: "POST", body: new Blob(chunks, { type }), type });
        busy = false; status("Ready"); await send(text);
      } catch (e) { busy = false; fail(e); }
    };
    recorder.start(); live(true); status("Listening");
  } catch { busy = false; banner("Microphone blocked. Allow it in iPhone settings, or type."); }
}

$("talk").onclick = () => {
  if (recorder) return recorder.stop();
  if (rec) return rec.stop();
  if (busy) return;
  banner(DEMO ? "Demo mode: backend not connected yet." : "");
  if (window.speechSynthesis) { speechSynthesis.cancel(); speechSynthesis.speak(new SpeechSynthesisUtterance("")); }
  useNative ? listen() : record();
};
$("quietBtn").onclick = () => { window.speechSynthesis?.cancel(); status("Ready"); };
$("ask").onsubmit = e => { e.preventDefault(); const t = $("text").value; $("text").value = ""; send(t); };

function render(d) {
  $("brief").textContent = d.brief || "No brief yet. It arrives at 7:30 AM.";
  $("calendar").textContent = d.calendar;
  $("reminders").replaceChildren(...d.reminders.map(r => {
    const li = document.createElement("li"), b = document.createElement("button");
    li.textContent = `${new Date(r.due).toLocaleString()}: ${r.text} `;
    b.textContent = "Done";
    b.onclick = () => DEMO ? li.remove() : api(`/api/reminders/${r.id}/done`, { method: "POST" }).then(() => li.remove(), fail);
    li.append(b); return li;
  }));
  if (d.quiet_start) { $("qs").value = d.quiet_start; $("qe").value = d.quiet_end; }
}
function load() {
  if (DEMO) return render({ brief: "Sample: sunny, two meetings, one reminder due.", calendar: "Sample: 10:00 team goal meeting.",
    reminders: [{ id: 1, due: new Date(Date.now() + 3600000).toISOString(), text: "Sample: return a client call" }] });
  if ($("pw").value) api("/api/dashboard").then(d => { render(d); banner(""); }, fail);
}

$("call").onclick = async () => {
  if (DEMO) return banner("Demo mode: no call is placed.");
  if (!confirm("Have Jarvis call your phone?")) return;
  try { add("Jarvis: " + (await api("/api/call-me", { method: "POST" })).result); } catch (e) { fail(e); }
};
$("save").onclick = async () => {
  store.set("voice", $("voice").checked ? "1" : "0"); store.set("pw", $("pw").value);
  if (DEMO) return banner("Saved on this phone. Quiet hours apply once the server is connected.");
  try {
    await api("/api/settings", { method: "POST", json: { quiet_start: $("qs").value, quiet_end: $("qe").value } });
    banner("Saved."); load();
  } catch (e) { fail(e); }
};
$("refresh").onclick = load;
$("kill").onclick = () => DEMO ? banner("Demo mode: no calls to turn off.")
  : api("/api/kill/1", { method: "POST" }).then(() => banner("All calls are off."), fail);

$("voice").checked = store.get("voice", "1") === "1";
$("pw").value = store.get("pw");
if (DEMO) banner("Demo mode: backend not connected yet.");
else if (!$("pw").value) { banner("Enter your Jarvis password in Settings."); $("settings").open = true; }
load();
if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js");

const tickClock = () => { const el = $("clock"); if (el) el.textContent =
  new Date().toLocaleString("en-US", { weekday: "short", hour: "numeric", minute: "2-digit" }); };
tickClock(); setInterval(tickClock, 30000);
if (window.speechSynthesis) speechSynthesis.getVoices();
