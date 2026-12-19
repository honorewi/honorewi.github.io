// Voix : le recruteur parle (synthèse vocale du navigateur) et le candidat
// répond au micro (reconnaissance vocale du navigateur). Aucun coût serveur.
// Si le navigateur ne sait pas faire, l'application reste en mode texte.

import { mergeSegment, removeRepeats } from "./text.js";

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const synth = window.speechSynthesis;

export const canSpeak = Boolean(synth && window.SpeechSynthesisUtterance);
export const canListen = Boolean(Recognition);

const LOCALES = { fr: ["fr-CA", "fr-FR", "fr"], en: ["en-CA", "en-US", "en-GB", "en"] };

function pickVoice(lang) {
  const voices = synth.getVoices();
  for (const loc of LOCALES[lang]) {
    const matches = voices.filter((v) => v.lang.replace("_", "-").toLowerCase().startsWith(loc.toLowerCase()));
    // Préfère les voix « naturelles » / en ligne, souvent bien meilleures.
    const best = matches.find((v) => /natural|neural|google|premium|enhanced/i.test(v.name)) || matches[0];
    if (best) return best;
  }
  return null;
}

// Certaines voix se chargent après coup (Chrome).
if (canSpeak) synth.getVoices();

export function speak(text, lang) {
  return new Promise((resolve) => {
    if (!canSpeak || !text) return resolve();
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voice = pickVoice(lang);
    if (voice) u.voice = voice;
    u.lang = voice?.lang || LOCALES[lang][0];
    u.rate = 1;
    u.onend = u.onerror = () => resolve();
    synth.speak(u);
  });
}

export function stopSpeaking() {
  if (canSpeak) synth.cancel();
}

export function isSpeaking() {
  return canSpeak && synth.speaking;
}

// Langue de dictée : celle du navigateur si elle correspond (fr-FR en France,
// fr-CA au Québec…), sinon la variante par défaut.
export function dictationLocale(lang) {
  const prefs = navigator.languages?.length ? navigator.languages : [navigator.language || ""];
  const match = prefs.find((l) => l && l.toLowerCase().startsWith(`${lang}-`));
  return match || LOCALES[lang][0];
}

function bestAlternative(result) {
  let best = result[0];
  for (let i = 1; i < result.length; i++) if ((result[i].confidence || 0) > (best.confidence || 0)) best = result[i];
  return best.transcript.trim();
}

/**
 * Dictée continue, sans doublons. onText(texte, provisoire) est appelé à chaque
 * résultat ; onEnd(erreur) quand l'écoute s'arrête. phrases : mots du poste
 * (entreprise, outils…) à mieux reconnaître, quand le navigateur le permet.
 */
export function createListener(lang, { onText, onEnd, phrases = [] }) {
  if (!canListen) return null;
  let rec = null;
  let usePhrases = phrases.length > 0 && typeof window.SpeechRecognitionPhrase === "function";
  let base = ""; // texte avant la session de reconnaissance en cours
  let text = ""; // texte final, sans doublons
  let active = false;
  let wanted = false;
  let lastError = null;

  function build() {
    const r = new Recognition();
    r.lang = dictationLocale(lang);
    r.continuous = true;
    r.interimResults = true;
    r.maxAlternatives = 3;
    if (usePhrases) {
      try {
        r.phrases = phrases.slice(0, 50).map((p) => new window.SpeechRecognitionPhrase(p, 5));
      } catch {
        usePhrases = false;
      }
    }

    r.onresult = (e) => {
      // On reconstruit toute la session à chaque fois : les navigateurs qui
      // renvoient des résultats cumulés ou en double ne créent plus de répétitions.
      let session = "";
      let interim = "";
      for (let i = 0; i < e.results.length; i++) {
        const res = e.results[i];
        const said = bestAlternative(res);
        if (res.isFinal) session = mergeSegment(session, said);
        else interim = mergeSegment(interim, said);
      }
      text = removeRepeats(mergeSegment(base, session));
      const shown = interim ? removeRepeats(mergeSegment(text, interim)) : text;
      onText(text, shown);
    };
    r.onerror = (e) => {
      if (e.error === "no-speech" || e.error === "aborted") return;
      if (e.error === "phrases-not-supported" && usePhrases) {
        usePhrases = false; // relance sans vocabulaire
        rec = build();
        return;
      }
      lastError = e.error;
      wanted = false;
    };
    r.onend = () => {
      if (r !== rec) {
        // Ancienne instance remplacée (vocabulaire refusé) : on démarre la nouvelle.
        active = false;
        if (wanted) start();
        return;
      }
      active = false;
      // Chrome coupe l'écoute après un silence : on relance tant que la personne n'a pas arrêté.
      if (wanted) {
        base = text;
        try { r.start(); active = true; return; } catch { /* on s'arrête */ }
      }
      onEnd(lastError);
    };
    return r;
  }

  function start() {
    if (!rec) rec = build();
    if (!active) {
      rec.start();
      active = true;
    }
  }

  return {
    start(initial = "") {
      base = text = initial.trim();
      lastError = null;
      wanted = true;
      start();
    },
    stop() {
      wanted = false;
      if (active) rec.stop();
    },
    get listening() {
      return wanted;
    },
  };
}
