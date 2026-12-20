// Outils de texte partagés : nettoyage des doublons de dictée.

// Mots qui peuvent légitimement se suivre deux fois (« nous nous sommes vus »).
const KEEP_DOUBLE = new Set(["nous", "vous", "très", "that", "had", "bye", "so"]);

const norm = (w) => w.toLowerCase().normalize("NFC").replace(/[^\p{L}\p{N}']/gu, "");
const words = (s) => s.trim().split(/\s+/).filter(Boolean);

/**
 * Retire les mots et groupes de mots répétés à la suite, tels qu'ils sortent
 * d'une dictée ou d'une hésitation (« je je suis », « j'ai fait j'ai fait le »).
 * Garde la dernière prononciation, qui est en général la bonne, avec sa
 * ponctuation.
 */
export function removeRepeats(text) {
  let list = words(text);
  for (let n = 6; n >= 1; n--) {
    const out = [];
    for (const w of list) {
      out.push(w);
      if (out.length >= 2 * n) {
        const a = out.slice(-2 * n, -n).map(norm).join(" ");
        const b = out.slice(-n).map(norm).join(" ");
        if (a && a === b && !(n === 1 && KEEP_DOUBLE.has(a))) {
          const kept = out.splice(-n, n);
          out.splice(-n, n, ...kept);
        }
      }
    }
    list = out;
  }
  return list.join(" ");
}

/**
 * Ajoute un nouveau segment dicté à la transcription sans doublon. Certains
 * navigateurs (Chrome sur Android) renvoient chaque phrase en entier à chaque
 * résultat, ou répètent la fin du segment précédent : on ne garde que la
 * partie vraiment nouvelle.
 */
export function mergeSegment(prev, seg) {
  const p = words(prev);
  const s = words(seg);
  if (!s.length) return prev;
  if (!p.length) return s.join(" ");
  const pn = p.map(norm);
  const sn = s.map(norm);
  // Le segment reprend tout ce qui précède (résultat cumulatif) : on remplace.
  const pj = pn.join(" ");
  const sj = sn.join(" ");
  if (sj.startsWith(pj)) return s.join(" ");
  // Le segment est déjà contenu à la fin : rien à ajouter.
  if (pj.endsWith(sj)) return prev;
  // Chevauchement fin/début : on n'ajoute que la suite.
  for (let k = Math.min(pn.length, sn.length); k >= 2; k--) {
    if (pn.slice(-k).join(" ") === sn.slice(0, k).join(" ")) return [...p, ...s.slice(k)].join(" ");
  }
  return [...p, ...s].join(" ");
}
