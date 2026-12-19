// Mode démo : fonctionne sans IA, pour essayer l'application et la tester.
// Les questions viennent d'une banque fixe et le retour repose sur des règles
// simples (longueur, structure STAR, chiffres, mots de remplissage).

const BANK = {
  fr: {
    open: ["Pour commencer, présentez-vous en quelques minutes et dites-moi ce qui vous amène vers ce poste « {role} »."],
    close: ["Pour terminer, pourquoi devrions-nous vous choisir pour ce poste « {role} » plutôt qu'un autre candidat ?"],
    comportemental: [
      "Parlez-moi d'une situation où vous avez dû gérer un désaccord avec un collègue. Comment vous y êtes-vous pris ?",
      "Racontez-moi une fois où vous avez fait une erreur au travail. Qu'avez-vous fait ensuite ?",
      "Décrivez un moment où vous avez dû respecter un délai très serré. Comment vous êtes-vous organisé ?",
      "Donnez-moi un exemple de projet dont vous êtes particulièrement fier. Quel a été votre rôle exact ?",
      "Parlez-moi d'une fois où vous avez dû vous adapter rapidement à un changement important.",
    ],
    technique: [
      "Quelles sont, selon vous, les trois compétences clés pour réussir en tant que « {role} » ? Illustrez avec votre expérience.",
      "Comment aborderiez-vous vos 90 premiers jours dans ce poste « {role} » ?",
      "Décrivez un problème complexe que vous avez résolu dans votre domaine. Quelle a été votre démarche ?",
      "Quels outils ou méthodes utilisez-vous au quotidien, et pourquoi ceux-là ?",
      "Comment vous tenez-vous à jour dans votre métier ?",
    ],
    motivation: [
      "Qu'est-ce qui vous attire dans notre entreprise en particulier ?",
      "Où vous voyez-vous dans trois à cinq ans ?",
      "Qu'est-ce qui vous motive le plus dans votre travail au quotidien ?",
      "Pourquoi quittez-vous, ou avez-vous quitté, votre poste actuel ?",
      "Quel type d'environnement de travail vous permet de donner le meilleur de vous-même ?",
    ],
    reconversion: "Votre parcours vient d'un autre domaine : quelles compétences de votre ancien métier allez-vous réutiliser en tant que « {role} » ?",
    cadre: "Comment décririez-vous votre style de gestion ? Donnez-moi un exemple concret avec votre équipe.",
    junior: "Vous avez encore peu d'expérience professionnelle : quel projet d'études ou de stage montre le mieux ce que vous pouvez apporter ?",
    intent: {
      open: "Vérifier que vous savez résumer votre parcours et le relier au poste.",
      close: "Voir si vous savez conclure avec votre valeur ajoutée en une réponse claire.",
      comportemental: "Évaluer comment vous agissez dans une situation réelle, avec des faits concrets.",
      technique: "Mesurer votre maîtrise du métier et votre façon de raisonner.",
      motivation: "Comprendre si votre motivation est sincère et durable pour ce poste.",
      profil: "Vérifier comment votre parcours particulier devient un atout pour le poste.",
    },
  },
  en: {
    open: ["To start, tell me about yourself and what brings you to this {role} position."],
    close: ["To wrap up, why should we choose you for this {role} role over another candidate?"],
    comportemental: [
      "Tell me about a time you had to handle a disagreement with a colleague. How did you approach it?",
      "Tell me about a mistake you made at work. What did you do next?",
      "Describe a time you had to meet a very tight deadline. How did you organise yourself?",
      "Give me an example of a project you are especially proud of. What exactly was your role?",
      "Tell me about a time you had to adapt quickly to a major change.",
    ],
    technique: [
      "In your view, what are the three key skills to succeed as a {role}? Illustrate with your experience.",
      "How would you approach your first 90 days in this {role} position?",
      "Describe a complex problem you solved in your field. What was your approach?",
      "Which tools or methods do you use day to day, and why those?",
      "How do you keep your skills up to date?",
    ],
    motivation: [
      "What attracts you to our company in particular?",
      "Where do you see yourself in three to five years?",
      "What motivates you most in your day-to-day work?",
      "Why are you leaving, or why did you leave, your current job?",
      "What kind of work environment helps you do your best work?",
    ],
    reconversion: "You come from another field: which skills from your previous career will you reuse as a {role}?",
    cadre: "How would you describe your management style? Give me a concrete example with your team.",
    junior: "You have limited work experience so far: which school or internship project best shows what you can bring?",
    intent: {
      open: "Check that you can sum up your background and link it to the role.",
      close: "See whether you can close with your added value in one clear answer.",
      comportemental: "Assess how you act in a real situation, with concrete facts.",
      technique: "Gauge your command of the job and how you reason.",
      motivation: "Understand whether your motivation for this role is genuine and lasting.",
      profil: "Check how your particular background becomes an asset for the role.",
    },
  },
};

const FILLERS = {
  fr: ["euh", "genre", "en fait", "du coup", "voilà", "bref", "tsé", "fait que"],
  en: ["um", "uh", "like", "you know", "basically", "kind of", "sort of", "i guess"],
};
const STAR = {
  fr: { s: /\b(quand|lorsque|dans mon (ancien )?(poste|emploi|stage)|chez|à l'époque|un jour)\b/i, a: /\b(j'ai|je suis|j'ai décidé|j'ai mis en place|j'ai proposé|j'ai organisé)\b/i, r: /\b(résultat|au final|finalement|ce qui a permis|grâce à|nous avons (obtenu|réduit|augmenté)|j'ai (obtenu|réduit|augmenté))\b/i },
  en: { s: /\b(when|at my (previous|last) (job|role)|while working|once|at the time)\b/i, a: /\b(i (did|decided|set up|proposed|organi[sz]ed|led|built|created))\b/i, r: /\b(result|as a result|in the end|which led to|this (reduced|increased|helped)|we (achieved|reduced|increased))\b/i },
};

const pick = (arr, seed) => arr[seed % arr.length];
const fill = (s, setup) => s.replaceAll("{role}", setup.role);

function hash(str) {
  let h = 0;
  for (const c of str) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h;
}

// Mots courants ignorés pour repérer les répétitions.
const STOP = {
  fr: new Set("le la les un une des de du d l à au aux et ou mais donc car que qui quoi dont où en dans sur sous par pour avec sans ce cet cette ces se sa son ses mon ma mes ton ta tes notre nos votre vos leur leurs je j tu il elle on nous vous ils elles me m te t lui y ne n pas plus très bien est était être été ai a as avons avez ont avais avait c qu s comme aussi alors puis si tout tous toute toutes fait faire".split(" ")),
  en: new Set("the a an of to in on at for with and or but so that which who what is was were be been am are i me my we our you your he she it they them their this these those as by from not no very also then if all have has had do did just".split(" ")),
};

function repeatedWords(text, lang) {
  const counts = new Map();
  for (const w of text.toLowerCase().split(/[^\p{L}\p{N}]+/u)) {
    if (w.length < 4 || STOP[lang].has(w)) continue;
    counts.set(w, (counts.get(w) || 0) + 1);
  }
  return [...counts.entries()].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 3);
}

// Retire les mots de remplissage, les mots et groupes de mots répétés à la
// suite (« je je », « j'ai fait j'ai fait »), puis les phrases en double.
export function cleanAnswer(text, lang) {
  let s = ` ${text.replace(/\s+/g, " ")} `;
  for (const f of [...FILLERS[lang]].sort((a, b) => b.length - a.length)) {
    const esc = f.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    s = s.replace(new RegExp(`([\\s,])${esc}(?=[\\s,.!?])[,]?`, "giu"), "$1");
  }
  let words = s.trim().split(" ").filter(Boolean);
  const norm = (w) => w.toLowerCase().replace(/[^\p{L}\p{N}']/gu, "");
  for (let n = 6; n >= 1; n--) {
    const out = [];
    for (let i = 0; i < words.length; i++) {
      out.push(words[i]);
      if (out.length >= 2 * n) {
        const a = out.slice(-2 * n, -n).map(norm).join(" ");
        const b = out.slice(-n).map(norm).join(" ");
        if (a && a === b) {
          // Garde la ponctuation de la copie supprimée (« le patient, le patient et » → « le patient et »).
          const removed = out.splice(-n, n);
          const tail = removed.at(-1).match(/[,.!?;:]*$/)[0];
          out[out.length - 1] = out.at(-1).replace(/[,.!?;:]*$/, "") + tail;
        }
      }
    }
    words = out;
  }
  const seen = new Set();
  const sentences = words.join(" ").split(/(?<=[.!?])\s+/).map((x) => x.trim().replace(/^[,;]\s*/, "")).filter((x) => {
    const k = x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return sentences
    .map((x) => x.replace(/\s+([,.!?])/g, "$1").replace(/,+/g, ","))
    .map((x) => x.charAt(0).toUpperCase() + x.slice(1))
    .map((x) => (/[.!?]$/.test(x) ? x : `${x}.`))
    .join(" ");
}

export const demo = {
  async question({ setup, history, index, total }) {
    const b = BANK[setup.lang];
    const asked = new Set(history.map((t) => t.q));
    let q, intent;
    if (index === 1) {
      q = b.open[0]; intent = b.intent.open;
    } else if (index === total) {
      q = b.close[0]; intent = b.intent.close;
    } else if (index === 2 && setup.profile !== "experimente") {
      q = b[setup.profile]; intent = b.intent.profil;
    } else {
      const kinds = setup.kind === "mixte" ? ["comportemental", "technique", "motivation"] : [setup.kind];
      const kind = kinds[index % kinds.length];
      const pool = b[kind].map((x) => fill(x, setup)).filter((x) => !asked.has(x));
      q = pick(pool.length ? pool : b[kind], hash(setup.role) + index);
      intent = b.intent[kind];
    }
    await wait(500);
    return { question: fill(q, setup), intent };
  },

  async feedback({ setup, question, answer }) {
    const fr = setup.lang === "fr";
    const text = answer.trim();
    const lower = ` ${text.toLowerCase()} `;
    const words = text.split(/\s+/).filter(Boolean).length;
    const numbers = (text.match(/\d+([.,]\d+)?\s?(%|\$|€|k|ans|years|mois|months|personnes|people)?/gi) || []).length;
    const fillers = FILLERS[setup.lang].filter((f) => lower.includes(` ${f} `) || lower.includes(` ${f},`));
    const star = STAR[setup.lang];
    const hasS = star.s.test(text), hasA = star.a.test(text), hasR = star.r.test(text);
    const roleWords = setup.role.toLowerCase().split(/\W+/).filter((w) => w.length > 3);
    const linksRole = roleWords.some((w) => lower.includes(w)) || (setup.company && lower.includes(setup.company.toLowerCase()));

    let score = 40;
    const strengths = [], improvements = [];
    if (words >= 60 && words <= 260) { score += 15; strengths.push(fr ? "Longueur adaptée : assez développée sans être interminable." : "Good length: developed without dragging on."); }
    else if (words < 60) improvements.push(fr ? `Réponse courte (${words} mots) : développez avec un exemple précis, visez 1 à 2 minutes à l'oral.` : `Short answer (${words} words): add a specific example, aim for 1 to 2 minutes spoken.`);
    else improvements.push(fr ? `Réponse longue (${words} mots) : allez à l'essentiel et gardez un seul exemple fort.` : `Long answer (${words} words): get to the point and keep one strong example.`);
    if (hasS && hasA && hasR) { score += 18; strengths.push(fr ? "Structure claire : contexte, actions et résultat sont présents." : "Clear structure: context, actions and result are all there."); }
    else {
      score += (hasS + hasA + hasR) * 5;
      const miss = [!hasS && (fr ? "le contexte" : "the context"), !hasA && (fr ? "vos actions personnelles (« j'ai… »)" : "your own actions (\"I…\")"), !hasR && (fr ? "le résultat obtenu" : "the outcome")].filter(Boolean);
      improvements.push(fr ? `Méthode STAR : il manque ${miss.join(", ")}.` : `STAR method: missing ${miss.join(", ")}.`);
    }
    if (numbers > 0) { score += 12; strengths.push(fr ? "Vous appuyez vos propos avec des chiffres concrets." : "You back up your points with concrete numbers."); }
    else improvements.push(fr ? "Ajoutez un chiffre (délai, volume, %, budget) pour rendre l'impact mesurable." : "Add a number (time, volume, %, budget) to make the impact measurable.");
    if (linksRole) { score += 8; strengths.push(fr ? "Vous faites le lien avec le poste visé." : "You connect your answer to the target role."); }
    else improvements.push(fr ? `Terminez en reliant votre exemple au poste « ${setup.role} ».` : `End by linking your example to the ${setup.role} role.`);
    const reps = repeatedWords(text, setup.lang);
    if (reps.length) { score -= 6; improvements.unshift(fr ? `Évitez les répétitions : ${reps.map(([w, n]) => `« ${w} » (${n} fois)`).join(", ")}. Variez ou supprimez.` : `Avoid repetition: ${reps.map(([w, n]) => `"${w}" (${n} times)`).join(", ")}. Vary or cut.`); }
    if (fillers.length) { score -= 6; improvements.push(fr ? `Évitez les mots de remplissage : ${fillers.map((f) => `« ${f} »`).join(", ")}.` : `Avoid filler words: ${fillers.map((f) => `"${f}"`).join(", ")}.`); }
    score = Math.max(15, Math.min(92, score));
    if (!strengths.length) strengths.push(fr ? "Vous avez répondu sans esquiver la question." : "You answered without dodging the question.");

    const verdict = score >= 75 ? (fr ? "Bonne réponse, quelques détails à peaufiner." : "Good answer, a few details to polish.")
      : score >= 55 ? (fr ? "Réponse correcte, elle peut gagner en impact." : "Decent answer that can gain impact.")
      : (fr ? "Réponse à retravailler : structurez-la et ajoutez du concret." : "Answer needs work: structure it and add specifics.");

    // Version améliorée : la réponse du candidat, nettoyée de ses répétitions et
    // mots de remplissage, complétée seulement par ce qui manque.
    const cleaned = cleanAnswer(text, setup.lang);
    const add = [];
    if (!hasS) add.push(fr ? "[Ajoutez le contexte : où, quand, quel était l'enjeu ?]" : "[Add the context: where, when, what was at stake?]");
    if (!hasR) add.push(fr ? "Résultat : [un chiffre concret, ex. délai réduit de 20 %]." : "As a result, [a concrete number, e.g. 20% faster turnaround].");
    if (!linksRole) add.push(fr ? `C'est ce que je souhaite apporter en tant que « ${setup.role} ».` : `That's what I want to bring as a ${setup.role}.`);
    const improved_answer = [cleaned, ...add].filter(Boolean).join(" ");

    await wait(700);
    return { score, verdict, strengths: strengths.slice(0, 3), improvements: improvements.slice(0, 3), improved_answer };
  },

  async bilan({ setup, history, feedbacks }) {
    const fr = setup.lang === "fr";
    const overall = Math.round(history.reduce((s, t) => s + t.score, 0) / history.length);
    const count = (list) => {
      const m = new Map();
      for (const x of list) m.set(x, (m.get(x) || 0) + 1);
      return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([x]) => x);
    };
    const top_strengths = count((feedbacks || []).flatMap((f) => f.strengths)).slice(0, 3);
    const priorities = count((feedbacks || []).flatMap((f) => f.improvements.map((i) => i.replace(/\s*\(\d+ (mots|words)\)/, "")))).slice(0, 3);
    await wait(500);
    return {
      overall,
      summary: fr
        ? `Vous avez répondu à ${history.length} question(s) pour le poste « ${setup.role} », avec un score moyen de ${overall}/100. ${overall >= 70 ? "Votre base est solide : peaufinez les détails." : "Concentrez-vous sur la structure de vos réponses et des exemples chiffrés."}`
        : `You answered ${history.length} question(s) for the ${setup.role} role, with an average score of ${overall}/100. ${overall >= 70 ? "You have a solid base: polish the details." : "Focus on structuring your answers and adding quantified examples."}`,
      top_strengths: top_strengths.length ? top_strengths : [fr ? "Vous êtes allé au bout de la séance." : "You completed the session."],
      priorities,
      next_step: fr
        ? "Préparez 3 histoires STAR chiffrées (une réussite, un conflit, un échec) et refaites une séance pour les tester."
        : "Prepare 3 quantified STAR stories (a success, a conflict, a failure) and run another session to test them.",
    };
  },
};

function wait(ms) {
  return new Promise((r) => setTimeout(r, ms));
}
