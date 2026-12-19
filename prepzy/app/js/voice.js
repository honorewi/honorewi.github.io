// Voix : le recruteur parle (synthèse vocale du navigateur) et le candidat
// répond au micro (reconnaissance vocale du navigateur). Aucun coût serveur.
// Si le navigateur ne sait pas faire, l'application reste en mode texte.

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

/**
 * Dictée continue. onText(texteFinal, texteProvisoire) est appelé à chaque
 * résultat ; onEnd(erreur) quand l'écoute s'arrête.
 */
export function createListener(lang, { onText, onEnd }) {
  if (!canListen) return null;
  const rec = new Recognition();
  rec.lang = LOCALES[lang][0];
  rec.continuous = true;
  rec.interimResults = true;
  let finalText = "";
  let active = false;
  let wanted = false;
  let lastError = null;

  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i];
      if (r.isFinal) finalText += (finalText ? " " : "") + r[0].transcript.trim();
      else interim += r[0].transcript;
    }
    onText(finalText, interim.trim());
  };
  rec.onerror = (e) => {
    if (e.error === "no-speech" || e.error === "aborted") return;
    lastError = e.error;
    wanted = false;
  };
  rec.onend = () => {
    active = false;
    // Chrome coupe l'écoute après un silence : on relance tant que la personne n'a pas arrêté.
    if (wanted) {
      try { rec.start(); active = true; return; } catch { /* on s'arrête */ }
    }
    onEnd(lastError);
  };

  return {
    start(initial = "") {
      finalText = initial;
      lastError = null;
      wanted = true;
      if (!active) {
        rec.start();
        active = true;
      }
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
