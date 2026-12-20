import { t, setLang, getLang } from "./i18n.js";
import { demo } from "./demo.js";
import { canSpeak, canListen, speak, stopSpeaking, createListener } from "./voice.js";
import { canRecord, createRecorder } from "./recorder.js";

const CONFIG = window.PREPZY_CONFIG || {};
const API = (CONFIG.apiUrl || "").replace(/\/$/, "");
const STORE = { sessions: "prepzy.sessions", lang: "prepzy.lang", usage: "prepzy.usage", draft: "prepzy.setup" };

const $ = (sel) => document.querySelector(sel);

// ---------- Petit utilitaire DOM (aucun HTML injecté depuis du texte) ----------
function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "class") el.className = v;
    else if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "style") el.setAttribute("style", v);
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children.flat()) if (c != null && c !== false) el.append(c instanceof Node ? c : String(c));
  return el;
}

function scoreRing(value, cls = "") {
  const c = value >= 75 ? "var(--lime)" : value >= 55 ? "var(--amber)" : "#ff7a6e";
  return h("div", { class: `score ${cls}`, style: `--v:${value};--c:${c}`, role: "img", "aria-label": `${value}/100` }, h("b", {}, value));
}

function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => (el.hidden = true), 4500);
}

// ---------- Stockage local ----------
const load = (k, d) => {
  try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; }
};
const save = (k, v) => {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* stockage plein ou désactivé */ }
};
const monthKey = () => new Date().toISOString().slice(0, 7);
function freeLeft() {
  const u = load(STORE.usage, {});
  return Math.max(0, (CONFIG.freeSessionsPerMonth ?? 2) - (u[monthKey()] || 0));
}
function useFreeSession() {
  const u = load(STORE.usage, {});
  u[monthKey()] = (u[monthKey()] || 0) + 1;
  save(STORE.usage, u);
}

// ---------- Moteur : API IA ou mode démo ----------
class ApiError extends Error {
  constructor(code) { super(code); this.code = code; }
}

async function call(path, body) {
  const res = await fetch(`${API}/api/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(data.error || `http_${res.status}`);
  return data;
}

const ai = {
  question: (b) => call("question", b),
  feedback: (b) => call("feedback", b),
  bilan: ({ setup, history }) => call("bilan", { setup, history }),
};

// Tente l'IA, puis bascule en mode démo si elle reste indisponible.
async function run(step, body) {
  if (state.engine === "ai") {
    try {
      return await ai[step](body);
    } catch (err) {
      if (err.code === "busy") {
        await new Promise((r) => setTimeout(r, 2500));
        try { return await ai[step](body); } catch { /* bascule ci-dessous */ }
      }
      console.warn("Prepzy API:", err);
      state.engine = "demo";
      toast(t("error.fallback"));
      renderMode();
    }
  }
  return demo[step](body);
}

// ---------- État ----------
const state = {
  screen: "setup",
  engine: API ? "ai" : "demo",
  session: null, // { id, date, setup, total, turns: [{q,intent,a,fb}], report, engine }
  busy: false,
  timer: null,
  startedAt: 0,
  listener: null,
};

// ---------- Navigation ----------
function show(screen) {
  if (screen !== "session") stopVoice();
  state.screen = screen;
  for (const s of document.querySelectorAll(".screen")) s.hidden = s.id !== `screen-${screen}`;
  for (const b of document.querySelectorAll("[data-go]")) {
    if (b.dataset.go === screen || (screen === "setup" && b.dataset.go === "setup")) b.setAttribute("aria-current", "page");
    else b.removeAttribute("aria-current");
  }
  if (screen === "history") renderHistory();
  if (screen === "setup") renderSetup();
  window.scrollTo({ top: 0 });
  $("#main").focus({ preventScroll: true });
}

// ---------- Écran préparation ----------
const PROFILES = ["junior", "reconversion", "experimente", "cadre"];
const KINDS = ["mixte", "comportemental", "technique", "motivation"];
const COUNTS = [3, 5, 8];

function chips(container, name, values, label, desc, current) {
  container.replaceChildren(
    ...values.map((v) =>
      h("label", { class: "chip" },
        h("input", { type: "radio", name, value: String(v), checked: String(v) === String(current) }),
        h("span", {}, label(v), desc ? h("small", {}, desc(v)) : null),
      ),
    ),
  );
}

function renderMode() {
  const pill = $("#mode-pill");
  pill.textContent = state.engine === "ai" ? t("mode.ai") : t("mode.demo");
  pill.classList.toggle("demo", state.engine !== "ai");
  const q = $("#quota");
  if (!API) q.textContent = t("quota.demo");
  else q.textContent = freeLeft() > 0 ? t("quota.left", { n: freeLeft() }) : t("quota.none");
}

function renderSetup() {
  const d = load(STORE.draft, {});
  const form = $("#setup-form");
  form.role.value = d.role || "";
  form.company.value = d.company || "";
  form.offer.value = d.offer || "";
  form.cv.value = d.cv || "";
  if (d.offer || d.cv) form.querySelector("details").open = true;
  chips($("#profile-chips"), "profile", PROFILES, (v) => t(`profile.${v}`), (v) => t(`profile.${v}.d`), d.profile || "junior");
  chips($("#kind-chips"), "kind", KINDS, (v) => t(`kind.${v}`), null, d.kind || "mixte");
  const mode = canSpeak ? d.mode || "voice" : "text";
  chips($("#mode-chips"), "mode", ["voice", "text"], (v) => t(`mode.${v}`), (v) => t(`mode.${v}.d`), mode);
  const voiceInput = $("#mode-chips").querySelector('input[value="voice"]');
  voiceInput.disabled = !canSpeak;
  const note = $("#mode-note");
  note.hidden = canSpeak && canListen;
  note.textContent = !canSpeak ? t("voice.noVoice") : t("voice.noListen");
  chips($("#count-chips"), "count", COUNTS, (v) => t("count.n", { n: v }), (v) => t(`count.d${v}`), d.count || 5);
  if (API) state.engine = freeLeft() > 0 ? "ai" : "demo";
  renderMode();
}

function readSetup() {
  const f = $("#setup-form");
  return {
    lang: getLang(),
    role: f.role.value.trim(),
    company: f.company.value.trim(),
    profile: f.profile.value,
    kind: f.kind.value,
    count: Number(f.count.value),
    mode: f.mode.value || "text",
    offer: f.offer.value.trim(),
    cv: f.cv.value.trim(),
  };
}

$("#setup-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const s = readSetup();
  save(STORE.draft, s);
  const role = $("#role");
  if (s.role.length < 2) {
    role.setAttribute("aria-invalid", "true");
    role.setAttribute("aria-describedby", "role-err");
    $("#role-err").hidden = false;
    role.focus();
    return;
  }
  role.removeAttribute("aria-invalid");
  $("#role-err").hidden = true;
  startSession(s);
});
$("#role").addEventListener("input", () => {
  $("#role").removeAttribute("aria-invalid");
  $("#role-err").hidden = true;
});

// ---------- Écran simulation ----------
function apiSetup(s) {
  const { count, mode, ...rest } = s;
  return rest;
}

async function startSession(s) {
  if (state.engine === "ai") useFreeSession();
  state.session = {
    id: Date.now().toString(36),
    date: new Date().toISOString(),
    setup: s,
    total: s.count,
    turns: [],
    report: null,
    engine: state.engine,
  };
  stopVoice();
  state.listener = null;
  $("#chat").replaceChildren();
  show("session");
  await nextQuestion();
}

function history() {
  return state.session.turns.filter((x) => x.a != null || x.skipped).map((x) => ({ q: x.q, a: x.a ?? "(skipped)" }));
}

function updateProgress() {
  const ss = state.session;
  const i = ss.turns.length;
  $("#session-meta").textContent = t("session.meta", { role: ss.setup.role, i, n: ss.total });
  $("#progress-bar").style.width = `${(ss.turns.filter((x) => x.fb || x.skipped).length / ss.total) * 100}%`;
  $("#progress-text").textContent = t("session.meta", { role: ss.setup.role, i, n: ss.total });
}

function typing() {
  return h("div", { class: "msg q", id: "typing" }, h("div", { class: "who", "aria-hidden": "true" }, "R"), h("div", { class: "bubble" }, h("span", { class: "typing", "aria-label": "…" }, h("i"), h("i"), h("i"))));
}

async function nextQuestion() {
  const ss = state.session;
  const index = ss.turns.length + 1;
  $("#next-wrap").hidden = true;
  $("#answer-form").hidden = true;
  $("#chat").append(typing());
  setBusy(true);
  const r = await run("question", { setup: apiSetup(ss.setup), history: history(), index, total: ss.total });
  setBusy(false);
  $("#typing")?.remove();
  ss.turns.push({ q: r.question, intent: r.intent, a: null, fb: null });
  updateProgress();
  $("#chat").append(
    h("div", { class: "msg q" },
      h("div", { class: "who", "aria-hidden": "true" }, "R"),
      h("div", { class: "bubble" }, h("span", { class: "tag" }, `${t("session.recruiter")} · ${index}/${ss.total}`), r.question, r.intent ? h("span", { class: "intent" }, r.intent) : null),
    ),
  );
  const form = $("#answer-form");
  form.hidden = false;
  $("#answer").value = "";
  updateCount();
  form.scrollIntoView({ behavior: "smooth", block: "end" });
  if (voiceMode()) {
    $("#voice-bar").hidden = false;
    renderMic();
    await askAloud(r.question);
    startTimer();
    if (canListen && state.screen === "session" && !$("#answer").value.trim()) startListening();
  } else {
    $("#voice-bar").hidden = true;
    startTimer();
    $("#answer").focus({ preventScroll: true });
  }
}

// ---------- Mode vocal ----------
const voiceMode = () => state.session?.setup.mode === "voice" && canSpeak;

async function askAloud(text) {
  $("#mic-status").textContent = t("voice.speaking");
  await speak(text, state.session.setup.lang);
  if (!state.listener?.listening) $("#mic-status").textContent = canListen ? t("voice.ready") : "";
}

function renderMic() {
  const on = Boolean(state.listener?.listening);
  const btn = $("#mic-btn");
  btn.hidden = !canListen;
  btn.setAttribute("aria-pressed", String(on));
  $("#mic-label").textContent = on ? t("voice.stop") : t("voice.start");
}

function startListening() {
  stopSpeaking();
  const box = $("#answer");
  if (!state.listener) {
    state.listener = createListener(state.session.setup.lang, {
      phrases: jobPhrases(state.session.setup),
      onText(_final, shown) {
        box.value = shown;
        updateCount();
      },
      onEnd(error) {
        renderMic();
        $("#mic-status").textContent = error === "not-allowed" || error === "service-not-allowed" ? t("voice.denied") : error ? t("voice.error") : t("voice.ready");
        if (!error && state.polishOnEnd) finalizeTranscript();
        else cancelRecording();
        state.polishOnEnd = false;
      },
    });
  }
  try {
    state.listener.start(box.value.trim());
    $("#mic-status").textContent = t("voice.listening");
  } catch {
    $("#mic-status").textContent = t("voice.error");
  }
  renderMic();
  startRecording(box.value.trim());
}

// ---------- Transcription précise (Whisper, côté serveur) ----------
// Pendant que le navigateur affiche une dictée provisoire, on enregistre
// l'audio. Quand la personne a fini, Whisper retranscrit tout l'enregistrement.
async function startRecording(prefix) {
  if (!API || !canRecord) return;
  cancelRecording();
  const rec = createRecorder();
  state.recorder = rec;
  state.recordPrefix = prefix;
  try {
    await rec.start();
  } catch {
    if (state.recorder === rec) state.recorder = null; // micro refusé : on garde la dictée du navigateur
  }
}

function cancelRecording() {
  state.recorder?.cancel();
  state.recorder = null;
}

async function finalizeTranscript() {
  const rec = state.recorder;
  state.recorder = null;
  if (!rec?.recording) return polishTranscript();
  const box = $("#answer");
  const turn = state.session?.turns.at(-1);
  const shown = box.value;
  $("#mic-status").textContent = t("voice.transcribing");
  box.readOnly = true;
  $("#send-btn").disabled = true;
  try {
    const audio = await rec.stop();
    if (!audio) throw new Error("no_audio");
    const { text } = await call("stt", { setup: apiSetup(state.session.setup), question: turn?.q || "", audio });
    if (!text) throw new Error("empty");
    // On ne remplace que si la personne n'a pas modifié le texte entre-temps.
    if (box.value === shown) {
      box.value = [state.recordPrefix, text].filter(Boolean).join(" ");
      box.dataset.polished = box.value.trim();
      updateCount();
    }
    $("#mic-status").textContent = t("voice.polished");
  } catch (err) {
    console.warn("Transcription serveur indisponible :", err);
    box.readOnly = false;
    $("#send-btn").disabled = false;
    return polishTranscript();
  } finally {
    box.readOnly = false;
    $("#send-btn").disabled = state.busy;
  }
}

// Vocabulaire du poste (entreprise, outils, sigles) pour aider la dictée.
function jobPhrases(s) {
  const set = new Set([s.role, s.company].filter(Boolean));
  const source = `${s.offer} ${s.cv}`;
  for (const m of source.matchAll(/\b(?:[A-Z][\p{L}0-9+#.-]{2,}|[A-Z0-9]{2,})\b/gu)) set.add(m[0].replace(/[.-]$/, ""));
  return [...set].filter((p) => p.length >= 2 && p.length <= 40).slice(0, 50);
}

// Avec le recruteur IA : corrige les mots mal compris par la dictée grâce au
// contexte (poste, question), sans changer ce que la personne a dit.
async function polishTranscript() {
  const box = $("#answer");
  const raw = box.value.trim();
  if (state.engine !== "ai" || raw.split(/\s+/).length < 4 || box.dataset.polished === raw) return;
  const turn = state.session?.turns.at(-1);
  if (!turn) return;
  $("#mic-status").textContent = t("voice.polishing");
  box.readOnly = true;
  try {
    const { text } = await call("transcript", { setup: apiSetup(state.session.setup), question: turn.q, transcript: raw });
    // On ne remplace que si la personne n'a pas modifié le texte entre-temps.
    if (box.value.trim() === raw && text) {
      box.value = text;
      box.dataset.polished = text;
      updateCount();
    }
    $("#mic-status").textContent = t("voice.polished");
  } catch {
    $("#mic-status").textContent = t("voice.ready");
  } finally {
    box.readOnly = false;
  }
}

function stopListening() {
  state.listener?.stop();
  renderMic();
}

function stopVoice() {
  stopSpeaking();
  stopListening();
  cancelRecording();
}

$("#mic-btn").addEventListener("click", () => {
  if (state.listener?.listening) {
    state.polishOnEnd = true; // la personne a fini de parler : on peut corriger
    stopListening();
  }
  else startListening();
});
$("#replay-btn").addEventListener("click", () => {
  const turn = state.session?.turns.at(-1);
  if (!turn) return;
  stopListening();
  askAloud(turn.q);
});

function startTimer() {
  clearInterval(state.timer);
  state.startedAt = Date.now();
  const el = $("#timer");
  el.setAttribute("aria-label", t("timer.label"));
  const tick = () => {
    const s = Math.floor((Date.now() - state.startedAt) / 1000);
    el.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  };
  tick();
  state.timer = setInterval(tick, 1000);
}

function updateCount() {
  const n = $("#answer").value.trim().split(/\s+/).filter(Boolean).length;
  $("#word-count").textContent = t("session.words", { n });
}
$("#answer").addEventListener("input", updateCount);
$("#answer").addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) $("#answer-form").requestSubmit();
});

function setBusy(b) {
  state.busy = b;
  for (const id of ["#send-btn", "#skip-btn", "#next-btn", "#stop-btn"]) $(id).disabled = b;
}

$("#answer-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (state.busy) return;
  const answer = $("#answer").value.trim();
  if (!answer) {
    toast(t("session.empty"));
    $("#answer").focus();
    return;
  }
  stopVoice();
  clearInterval(state.timer);
  const ss = state.session;
  const turn = ss.turns.at(-1);
  turn.a = answer;
  turn.seconds = Math.round((Date.now() - state.startedAt) / 1000);
  $("#answer-form").hidden = true;
  $("#chat").append(h("div", { class: "msg a" }, h("div", { class: "who", "aria-hidden": "true" }, "✓"), h("div", { class: "bubble" }, h("span", { class: "tag" }, t("session.you")), answer)));
  const wait = h("div", { class: "fb", id: "fb-wait" }, h("span", { class: "typing" }, h("i"), h("i"), h("i")));
  $("#chat").append(wait);
  setBusy(true);
  const fb = await run("feedback", { setup: apiSetup(ss.setup), question: turn.q, answer });
  setBusy(false);
  wait.remove();
  turn.fb = fb;
  $("#chat").append(renderFeedback(fb));
  updateProgress();
  showNext();
  if (voiceMode()) speak(`${fb.verdict} ${t("voice.score", { n: fb.score })}`, ss.setup.lang);
});

$("#skip-btn").addEventListener("click", () => {
  if (state.busy) return;
  stopVoice();
  clearInterval(state.timer);
  const turn = state.session.turns.at(-1);
  turn.skipped = true;
  $("#answer-form").hidden = true;
  $("#chat").append(h("div", { class: "msg a" }, h("div", { class: "who", "aria-hidden": "true" }, "–"), h("div", { class: "bubble" }, t("session.skipped"))));
  updateProgress();
  showNext();
});

function showNext() {
  const ss = state.session;
  const last = ss.turns.length >= ss.total;
  $("#next-btn").textContent = last ? t("session.finish") : t("session.next");
  $("#stop-btn").hidden = last || !ss.turns.some((x) => x.fb);
  $("#next-wrap").hidden = false;
  $("#next-btn").focus({ preventScroll: true });
  $("#next-wrap").scrollIntoView({ behavior: "smooth", block: "end" });
}

$("#next-btn").addEventListener("click", () => {
  if (state.busy) return;
  const ss = state.session;
  if (ss.turns.length >= ss.total) finish();
  else nextQuestion();
});
$("#stop-btn").addEventListener("click", () => !state.busy && finish());

function renderFeedback(fb) {
  return h("div", { class: "fb" },
    h("div", { class: "fb-head" }, scoreRing(fb.score), h("p", {}, h("small", {}, t("fb.title")), fb.verdict)),
    fb.strengths?.length ? h("div", {}, h("h3", {}, t("fb.strengths")), h("ul", {}, fb.strengths.map((s) => h("li", {}, h("i", { class: "ok", "aria-hidden": "true" }, "✓"), s)))) : null,
    fb.improvements?.length ? h("div", {}, h("h3", {}, t("fb.improve")), h("ul", {}, fb.improvements.map((s) => h("li", {}, h("i", { class: "up", "aria-hidden": "true" }, "↑"), s)))) : null,
    fb.improved_answer ? h("details", {}, h("summary", {}, t("fb.better")), h("div", { class: "better" }, fb.improved_answer)) : null,
  );
}

// ---------- Bilan ----------
async function finish() {
  const ss = state.session;
  const answered = ss.turns.filter((x) => x.fb);
  if (!answered.length) {
    show("setup");
    return;
  }
  show("report");
  $("#report").replaceChildren(h("p", { class: "lead" }, t("report.loading")));
  setBusy(true);
  const body = {
    setup: apiSetup(ss.setup),
    history: answered.map((x) => ({ q: x.q, a: x.a, score: x.fb.score })),
    feedbacks: answered.map((x) => x.fb),
  };
  ss.report = await run("bilan", body);
  setBusy(false);
  ss.engine = state.engine === "ai" && ss.engine === "ai" ? "ai" : "demo";
  const all = load(STORE.sessions, []);
  all.unshift(ss);
  save(STORE.sessions, all.slice(0, 30));
  renderReport(ss);
}

function renderReport(ss) {
  const r = ss.report;
  $("#report").replaceChildren(
    h("div", { class: "report-hero" },
      scoreRing(r.overall),
      h("div", {},
        h("p", { class: "kicker" }, `${t("report.kicker")} · ${ss.setup.role}`),
        h("h1", { id: "report-title" }, ss.setup.company ? `${ss.setup.role} · ${ss.setup.company}` : ss.setup.role),
        h("p", {}, r.summary),
      ),
    ),
    h("div", { class: "grid2" },
      h("div", { class: "card" }, h("h2", {}, t("report.strengths")), h("ul", {}, r.top_strengths.map((s) => h("li", {}, s)))),
      h("div", { class: "card" }, h("h2", {}, t("report.priorities")), h("ul", {}, r.priorities.map((s) => h("li", {}, s)))),
    ),
    h("div", { class: "step" }, h("b", {}, t("report.next")), r.next_step),
    h("div", { class: "transcript card" },
      h("h2", {}, t("report.transcript")),
      ss.turns.filter((x) => x.fb).map((x) =>
        h("details", {},
          h("summary", {}, h("span", {}, x.q), h("span", {}, `${x.fb.score}/100`)),
          h("p", {}, x.a),
          renderFeedback(x.fb),
        ),
      ),
    ),
    h("div", { class: "report-actions" },
      h("button", { class: "btn btn-main", type: "button", onclick: () => show("setup") }, t("report.again")),
      h("button", { class: "btn btn-ghost", type: "button", onclick: () => show("history") }, t("report.history")),
    ),
  );
}

// ---------- Historique ----------
function renderHistory() {
  const all = load(STORE.sessions, []);
  const list = $("#history-list");
  if (!all.length) {
    list.replaceChildren(h("p", { class: "empty" }, t("history.empty")));
    return;
  }
  const fmt = new Intl.DateTimeFormat(getLang() === "fr" ? "fr-CA" : "en-CA", { dateStyle: "medium", timeStyle: "short" });
  list.replaceChildren(
    ...all.map((ss) =>
      h("button", { class: "h-item", type: "button", onclick: () => { show("report"); renderReport(ss); } },
        scoreRing(ss.report?.overall ?? 0),
        h("span", {}, h("b", {}, ss.setup.company ? `${ss.setup.role} · ${ss.setup.company}` : ss.setup.role), h("small", {}, t("history.item", { n: ss.turns.filter((x) => x.fb).length, date: fmt.format(new Date(ss.date)) }))),
      ),
    ),
    h("button", {
      class: "btn btn-ghost btn-sm", type: "button", style: "justify-self:start;margin-top:8px",
      onclick: () => { if (confirm(t("history.confirm"))) { save(STORE.sessions, []); renderHistory(); } },
    }, t("history.clear")),
  );
}

// ---------- Démarrage ----------
for (const b of document.querySelectorAll("[data-go]")) {
  b.addEventListener("click", () => {
    if (state.busy) return;
    show(b.dataset.go);
  });
}
for (const b of document.querySelectorAll("[data-lang]")) {
  b.addEventListener("click", () => {
    setLang(b.dataset.lang);
    save(STORE.lang, b.dataset.lang);
    if (state.screen === "setup") {
      save(STORE.draft, readSetup());
      renderSetup();
    } else if (state.screen === "history") renderHistory();
  });
}

const initialLang = load(STORE.lang, null) || (navigator.language?.startsWith("fr") ? "fr" : navigator.language?.startsWith("en") ? "en" : "fr");
setLang(initialLang);
show("setup");
