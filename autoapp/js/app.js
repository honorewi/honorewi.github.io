import { CATEGORIES, testsPourVehicule } from "./tests.js";
import { listerInspections, lireInspection, enregistrerInspection, supprimerInspection, reglages } from "./store.js";
import { analyserPhoto, pointsFaiblesModele, preparerImage } from "./ai.js";

// ---------- Petits utilitaires DOM ----------

// h("div.classe", {attributs}, enfants...) ; le texte est toujours inséré en textContent.
function h(sel, attrs = {}, ...enfants) {
  if (typeof attrs !== "object" || attrs === null || Array.isArray(attrs) || attrs instanceof Node) {
    enfants.unshift(attrs);
    attrs = {};
  }
  const [tag, ...classes] = sel.split(".");
  const el = document.createElement(tag || "div");
  if (classes.length) el.className = classes.join(" ");
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k.startsWith("on")) el.addEventListener(k.slice(2), v);
    else if (k === "value") el.value = v;
    else el.setAttribute(k, v === true ? "" : v);
  }
  for (const e of enfants.flat()) {
    if (e == null || e === false) continue;
    el.append(e instanceof Node ? e : document.createTextNode(String(e)));
  }
  return el;
}

const app = document.getElementById("app");
const titre = document.getElementById("titre");
const retour = document.getElementById("retour");

function afficher(titreTexte, ...contenu) {
  titre.textContent = titreTexte;
  app.replaceChildren(...contenu);
  window.scrollTo(0, 0);
}

function toast(msg) {
  const t = h("div.toast", msg);
  document.body.append(t);
  setTimeout(() => t.remove(), 3000);
}

const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

const ETATS = {
  ok: { label: "OK", classe: "ok" },
  surveiller: { label: "À surveiller", classe: "warn" },
  probleme: { label: "Problème", classe: "bad" },
  na: { label: "Non testé", classe: "na" },
};

const VERDICT_PHOTO = {
  bon: { label: "Bon état", classe: "ok" },
  a_surveiller: { label: "À surveiller", classe: "warn" },
  probleme: { label: "Problème", classe: "bad" },
  indetermine: { label: "Indéterminé", classe: "na" },
};

const MARQUES = ["Alfa Romeo", "Audi", "BMW", "BYD", "Citroën", "Cupra", "Dacia", "DS", "Fiat", "Ford", "Honda",
  "Hyundai", "Jeep", "Kia", "Land Rover", "Lexus", "Mazda", "Mercedes-Benz", "MG", "Mini", "Mitsubishi", "Nissan",
  "Opel", "Peugeot", "Porsche", "Renault", "Seat", "Skoda", "Smart", "Subaru", "Suzuki", "Tesla", "Toyota",
  "Volkswagen", "Volvo"];

const ZONES = ["Avant", "Arrière", "Côté gauche", "Côté droit", "Compartiment moteur", "Pneu / roue", "Frein / disque",
  "Dessous de caisse", "Tableau de bord / voyants", "Intérieur / sièges", "Coffre", "Document", "Autre"];

// ---------- Logique d'inspection ----------

function testsInspection(insp) {
  const base = testsPourVehicule(insp.vehicule);
  return base.concat(insp.extras || []);
}

function categoriesInspection(insp) {
  const cats = [...CATEGORIES];
  if (insp.extras?.length) {
    cats.unshift({ id: "modele", nom: "Points faibles connus du modèle", icone: "🎯",
      intro: insp.remarqueModele || "Défauts fréquents signalés sur ce modèle, proposés par l'IA." });
  }
  return cats;
}

function bilan(insp) {
  const tests = testsInspection(insp);
  const r = insp.resultats || {};
  const compte = { ok: 0, surveiller: 0, probleme: 0, na: 0 };
  let critiques = 0;
  for (const t of tests) {
    const e = r[t.id]?.etat;
    if (e && compte[e] != null) compte[e]++;
    if (e === "probleme" && t.critique) critiques++;
  }
  const faits = compte.ok + compte.surveiller + compte.probleme + compte.na;
  const photosProbleme = (insp.photos || []).filter((p) => p.analyse?.verdict === "probleme").length;
  const photosSurveiller = (insp.photos || []).filter((p) => p.analyse?.verdict === "a_surveiller").length;

  let verdict;
  if (critiques > 0) verdict = { classe: "bad", texte: "Achat déconseillé en l'état",
    detail: `${critiques} défaut(s) important(s) détecté(s). Renoncez, ou faites chiffrer les réparations par un garage et renégociez fortement.` };
  else if (compte.probleme + photosProbleme > 0 || compte.surveiller + photosSurveiller > 2) verdict = { classe: "warn", texte: "À négocier",
    detail: "Des défauts ont été relevés. Faites estimer les réparations et déduisez-les du prix." };
  else if (faits < tests.length * 0.7) verdict = { classe: "na", texte: "Inspection incomplète",
    detail: "Terminez au moins 70 % des tests avant de vous décider." };
  else verdict = { classe: "ok", texte: "Bon état apparent",
    detail: "Aucun défaut majeur relevé. Pour plus de sécurité, faites un passage chez un garage indépendant avant de payer." };

  return { tests, compte, faits, total: tests.length, critiques, verdict, photosProbleme, photosSurveiller };
}

const nomVehicule = (v) => [v.marque, v.modele, v.annee].filter(Boolean).join(" ") || "Véhicule sans nom";

// ---------- Écran : accueil ----------

async function ecranAccueil() {
  retour.hidden = true;
  const liste = await listerInspections();
  afficher("AutoApp",
    h("section.hero",
      h("h2", "Achetez votre voiture d'occasion en toute confiance"),
      h("p", "Saisissez le véhicule, suivez la check-list de tests adaptée, photographiez ce qui vous inquiète : l'IA vous donne un avis et un rapport final."),
      h("a.btn.primaire", { href: "#/nouveau" }, "＋ Nouvelle inspection")),
    h("h3", "Mes inspections"),
    liste.length
      ? h("ul.liste", liste.map((i) => {
          const b = bilan(i);
          return h("li",
            h("a.carte", { href: `#/i/${i.id}` },
              h("div",
                h("strong", nomVehicule(i.vehicule)),
                h("small", `${b.faits}/${b.total} tests · ${(i.photos || []).length} photo(s) · ${new Date(i.modifie).toLocaleDateString("fr-FR")}`)),
              h(`span.pastille.${b.verdict.classe}`, b.verdict.texte)));
        }))
      : h("p.vide", "Aucune inspection pour l'instant."),
    h("p.petit", h("a", { href: "#/reglages" }, "⚙️ Réglages et clé IA")));
}

// ---------- Écran : saisie du véhicule ----------

function ecranVehicule(insp) {
  retour.hidden = false;
  const v = insp?.vehicule || {};
  const anneeCourante = new Date().getFullYear();
  const annees = Array.from({ length: anneeCourante - 1979 }, (_, i) => anneeCourante - i);

  const champ = (label, el, aide) => h("label.champ", h("span", label), el, aide && h("small", aide));
  const choix = (name, options, val) => h("div.segment", options.map(([valeur, texte]) =>
    h("label", h("input", { type: "radio", name, value: valeur, checked: val === valeur }), h("span", texte))));

  const form = h("form.formulaire",
    champ("Marque *", h("input", { name: "marque", list: "marques", required: true, value: v.marque, autocomplete: "off", placeholder: "Ex. Peugeot" })),
    h("datalist", { id: "marques" }, MARQUES.map((m) => h("option", { value: m }))),
    champ("Modèle *", h("input", { name: "modele", required: true, value: v.modele, placeholder: "Ex. 308" })),
    champ("Année *", h("select", { name: "annee", required: true },
      h("option", { value: "" }, "Choisir…"),
      annees.map((a) => h("option", { value: a, selected: String(a) === String(v.annee) }, a)))),
    champ("Motorisation", h("input", { name: "motorisation", value: v.motorisation, placeholder: "Ex. 1.2 PureTech 130" }),
      "Facultatif, mais améliore les conseils spécifiques au modèle."),
    h("fieldset", h("legend", "Énergie"),
      choix("energie", [["essence", "Essence"], ["diesel", "Diesel"], ["hybride", "Hybride"], ["electrique", "Électrique"], ["gpl", "GPL"]], v.energie)),
    h("fieldset", h("legend", "Boîte de vitesses"),
      choix("boite", [["manuelle", "Manuelle"], ["automatique", "Automatique"]], v.boite)),
    champ("Kilométrage", h("input", { name: "km", type: "number", inputmode: "numeric", min: 0, value: v.km, placeholder: "Ex. 85000" })),
    champ("Prix demandé (€)", h("input", { name: "prix", type: "number", inputmode: "numeric", min: 0, value: v.prix })),
    h("button.btn.primaire", { type: "submit" }, insp ? "Enregistrer" : "Générer la liste des tests"));

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const d = Object.fromEntries(new FormData(form));
    const vehicule = {
      marque: d.marque.trim(), modele: d.modele.trim(), annee: d.annee, motorisation: d.motorisation?.trim(),
      energie: d.energie || "", boite: d.boite || "", km: d.km, prix: d.prix,
    };
    const cible = insp || { id: uid(), cree: Date.now(), resultats: {}, photos: [], extras: [] };
    const modeleChange = insp && (insp.vehicule.marque !== vehicule.marque || insp.vehicule.modele !== vehicule.modele
      || insp.vehicule.annee !== vehicule.annee || insp.vehicule.motorisation !== vehicule.motorisation);
    if (modeleChange) { cible.extras = []; cible.remarqueModele = ""; }
    cible.vehicule = vehicule;
    await enregistrerInspection(cible);
    location.hash = `#/i/${cible.id}`;
  });

  afficher(insp ? "Modifier le véhicule" : "Nouvelle inspection", form);
}

// ---------- Écran : inspection (onglets) ----------

async function ecranInspection(id, onglet = "tests") {
  retour.hidden = false;
  const insp = await lireInspection(id);
  if (!insp) { location.hash = "#/"; return; }
  const b = bilan(insp);

  const onglets = h("nav.onglets",
    [["tests", "✅ Tests"], ["photos", "📷 Photos"], ["rapport", "📋 Rapport"]].map(([cle, texte]) =>
      h("a", { href: `#/i/${id}/${cle}`, class: cle === onglet ? "actif" : null }, texte)));

  const entete = h("div.entete-vehicule",
    h("div",
      h("strong", nomVehicule(insp.vehicule)),
      h("small", [insp.vehicule.motorisation, insp.vehicule.energie, insp.vehicule.boite, insp.vehicule.km && `${Number(insp.vehicule.km).toLocaleString("fr-FR")} km`].filter(Boolean).join(" · "))),
    h("a.lien", { href: `#/modifier/${id}` }, "Modifier"));

  const progression = h("div.progression", { title: "Progression" },
    h("div", { style: `width:${Math.round((b.faits / b.total) * 100)}%` }));

  let corps;
  if (onglet === "photos") corps = vuePhotos(insp);
  else if (onglet === "rapport") corps = vueRapport(insp);
  else corps = vueTests(insp);

  afficher("Inspection", entete, progression, onglets, corps);
}

function vueTests(insp) {
  const tests = testsInspection(insp);
  const r = (insp.resultats ||= {});
  const conteneur = h("div");

  // Bouton IA pour les points faibles du modèle
  if (!insp.extras?.length) {
    const bouton = h("button.btn.ia", "🎯 Ajouter les points faibles connus de ce modèle (IA)");
    bouton.addEventListener("click", async () => {
      bouton.disabled = true;
      bouton.textContent = "Recherche des défauts connus…";
      try {
        const res = await pointsFaiblesModele(reglages.cle, insp.vehicule);
        insp.extras = res.points.map((p, i) => ({ ...p, id: `mod-${i}`, cat: "modele" }));
        insp.remarqueModele = res.remarque;
        await enregistrerInspection(insp);
        ecranInspection(insp.id, "tests");
      } catch (e) {
        toast(e.message);
        bouton.disabled = false;
        bouton.textContent = "🎯 Ajouter les points faibles connus de ce modèle (IA)";
      }
    });
    conteneur.append(bouton);
  }

  for (const cat of categoriesInspection(insp)) {
    const ts = tests.filter((t) => t.cat === cat.id);
    if (!ts.length) continue;
    const faits = ts.filter((t) => r[t.id]?.etat).length;
    const details = h("details.categorie", { open: faits < ts.length ? true : null },
      h("summary", h("span", `${cat.icone} ${cat.nom}`), h("small", `${faits}/${ts.length}`)),
      h("p.intro", cat.intro),
      ts.map((t) => carteTest(insp, t)));
    conteneur.append(details);
  }
  return conteneur;
}

function carteTest(insp, t) {
  const res = insp.resultats[t.id] || {};
  const carte = h("article.test", { "data-etat": res.etat || "" },
    h("header", h("h4", t.titre), t.critique && h("span.badge-critique", { title: "Point important" }, "Important")),
    h("details.aide",
      h("summary", "Comment faire ?"),
      h("p", t.comment),
      h("p.alerte", h("strong", "⚠️ Signes d'alerte : "), t.alerte)));

  const boutons = h("div.etats", Object.entries(ETATS).map(([cle, e]) => {
    const btn = h(`button.etat.${e.classe}`, { type: "button", "aria-pressed": res.etat === cle ? "true" : "false" }, e.label);
    btn.addEventListener("click", async () => {
      const actuel = insp.resultats[t.id] || {};
      insp.resultats[t.id] = { ...actuel, etat: actuel.etat === cle ? undefined : cle };
      await enregistrerInspection(insp);
      carte.dataset.etat = insp.resultats[t.id].etat || "";
      boutons.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", "false"));
      if (insp.resultats[t.id].etat) btn.setAttribute("aria-pressed", "true");
      majProgression(insp);
    });
    return btn;
  }));

  const note = h("textarea", { rows: 1, placeholder: "Note (facultatif)", value: res.note || "" });
  note.addEventListener("change", async () => {
    insp.resultats[t.id] = { ...(insp.resultats[t.id] || {}), note: note.value };
    await enregistrerInspection(insp);
  });

  carte.append(boutons, note);
  return carte;
}

function majProgression(insp) {
  const b = bilan(insp);
  const barre = document.querySelector(".progression > div");
  if (barre) barre.style.width = `${Math.round((b.faits / b.total) * 100)}%`;
}

// ---------- Photos ----------

let derniereZone = ZONES[0];

function vuePhotos(insp) {
  const photos = (insp.photos ||= []);
  const zone = h("select", ZONES.map((z) => h("option", { value: z, selected: z === derniereZone }, z)));
  zone.addEventListener("change", () => { derniereZone = zone.value; });
  const fichier = h("input", { type: "file", accept: "image/*", capture: "environment", multiple: true, hidden: true });
  const galerie = h("input", { type: "file", accept: "image/*", multiple: true, hidden: true });

  async function ajouter(fichiers) {
    for (const f of fichiers) {
      try {
        const dataUrl = await preparerImage(f);
        photos.push({ id: uid(), zone: zone.value, dataUrl, note: "" });
      } catch (e) { toast(e.message); }
    }
    await enregistrerInspection(insp);
    ecranInspection(insp.id, "photos");
  }
  fichier.addEventListener("change", () => ajouter([...fichier.files]));
  galerie.addEventListener("change", () => ajouter([...galerie.files]));

  const prendre = h("button.btn.primaire", { type: "button" }, "📷 Prendre une photo");
  prendre.addEventListener("click", () => fichier.click());
  const importer = h("button.btn", { type: "button" }, "🖼️ Depuis la galerie");
  importer.addEventListener("click", () => galerie.click());

  const sansAnalyse = photos.filter((p) => !p.analyse);
  const toutAnalyser = sansAnalyse.length < 2 ? null : h("button.btn.ia", { type: "button" }, `🤖 Analyser les ${sansAnalyse.length} photos`);
  toutAnalyser?.addEventListener("click", async () => {
    toutAnalyser.disabled = true;
    for (const p of sansAnalyse) {
      toutAnalyser.textContent = `Analyse ${sansAnalyse.indexOf(p) + 1}/${sansAnalyse.length}…`;
      const ok = await lancerAnalyse(insp, p);
      if (!ok) break;
    }
    ecranInspection(insp.id, "photos");
  });

  return h("div",
    h("div.ajout-photo",
      h("label.champ", h("span", "Zone photographiée"), zone),
      h("div.boutons", prendre, importer), fichier, galerie,
      h("p.petit", "Conseil : photographiez en plein jour, de près, avec un objet à côté pour l'échelle. Une photo de biais révèle mieux les bosses et différences de teinte.")),
    toutAnalyser,
    photos.length ? h("div.photos", photos.map((p) => cartePhoto(insp, p))) : h("p.vide", "Aucune photo pour l'instant."));
}

async function lancerAnalyse(insp, p) {
  try {
    p.analyse = await analyserPhoto(reglages.cle, insp.vehicule, p);
    p.erreur = "";
    await enregistrerInspection(insp);
    return true;
  } catch (e) {
    p.erreur = e.message;
    toast(e.message);
    return false;
  }
}

function cartePhoto(insp, p) {
  const a = p.analyse;
  const analyser = h("button.btn.ia", { type: "button" }, a ? "🔄 Relancer l'analyse" : "🤖 Analyser avec l'IA");
  analyser.addEventListener("click", async () => {
    analyser.disabled = true;
    analyser.textContent = "Analyse en cours…";
    await lancerAnalyse(insp, p);
    ecranInspection(insp.id, "photos");
  });
  const suppr = h("button.btn.discret", { type: "button" }, "Supprimer");
  suppr.addEventListener("click", async () => {
    insp.photos = insp.photos.filter((x) => x.id !== p.id);
    await enregistrerInspection(insp);
    ecranInspection(insp.id, "photos");
  });
  const note = h("input", { placeholder: "Ce qui vous inquiète (aide l'IA)", value: p.note || "" });
  note.addEventListener("change", async () => { p.note = note.value; await enregistrerInspection(insp); });

  return h("article.photo",
    h("img", { src: p.dataUrl, alt: p.zone, loading: "lazy" }),
    h("div.photo-corps",
      h("div.photo-entete", h("strong", p.zone), a && h(`span.pastille.${VERDICT_PHOTO[a.verdict]?.classe || "na"}`, VERDICT_PHOTO[a.verdict]?.label || a.verdict)),
      note,
      a && blocAnalyse(a),
      p.erreur && h("p.erreur", p.erreur),
      h("div.boutons", analyser, suppr)));
}

function blocAnalyse(a) {
  return h("div.analyse",
    h("p", h("em", a.element), " — ", a.resume),
    a.defauts?.length ? h("ul", a.defauts.map((d) =>
      h("li", h(`span.gravite.${d.gravite}`, d.gravite), " ", d.description, d.cout_estime && h("small", ` (≈ ${d.cout_estime})`)))) : null,
    a.conseils?.length ? h("div", h("strong", "À vérifier sur place :"), h("ul", a.conseils.map((c) => h("li", c)))) : null,
    a.qualite_photo === "insuffisante" && h("p.petit", "📸 Photo de qualité insuffisante : reprenez-la plus nette ou mieux éclairée."));
}

// ---------- Rapport ----------

function vueRapport(insp) {
  const b = bilan(insp);
  const r = insp.resultats || {};
  const parEtat = (etat) => b.tests.filter((t) => r[t.id]?.etat === etat);
  const ligne = (t) => h("li", h("strong", t.titre), t.critique && h("span.badge-critique", "Important"), r[t.id]?.note && h("div.petit", r[t.id].note));

  const problemes = parEtat("probleme");
  const surveiller = parEtat("surveiller");
  const nonFaits = b.tests.filter((t) => !r[t.id]?.etat);
  const photosAlertes = (insp.photos || []).filter((p) => ["probleme", "a_surveiller"].includes(p.analyse?.verdict));

  const partager = h("button.btn", { type: "button" }, "📤 Partager le rapport");
  partager.addEventListener("click", async () => {
    const texte = rapportTexte(insp, b, problemes, surveiller, photosAlertes);
    if (navigator.share) {
      try { await navigator.share({ title: `Inspection ${nomVehicule(insp.vehicule)}`, text: texte }); } catch { /* annulé */ }
    } else {
      await navigator.clipboard.writeText(texte);
      toast("Rapport copié dans le presse-papiers.");
    }
  });
  const imprimer = h("button.btn", { type: "button" }, "🖨️ Imprimer / PDF");
  imprimer.addEventListener("click", () => window.print());
  const suppr = h("button.btn.discret", { type: "button" }, "Supprimer cette inspection");
  suppr.addEventListener("click", async () => {
    if (suppr.dataset.confirme) {
      await supprimerInspection(insp.id);
      location.hash = "#/";
    } else {
      suppr.dataset.confirme = "1";
      suppr.textContent = "Appuyez encore pour confirmer la suppression";
    }
  });

  return h("div.rapport",
    h(`div.verdict.${b.verdict.classe}`, h("h2", b.verdict.texte), h("p", b.verdict.detail)),
    h("div.stats",
      stat(b.compte.ok, "OK", "ok"), stat(b.compte.surveiller, "À surveiller", "warn"),
      stat(b.compte.probleme, "Problèmes", "bad"), stat(b.total - b.faits, "Non faits", "na")),
    problemes.length ? h("section", h("h3", "❌ Problèmes relevés"), h("ul.points", problemes.map(ligne))) : null,
    surveiller.length ? h("section", h("h3", "⚠️ À surveiller"), h("ul.points", surveiller.map(ligne))) : null,
    photosAlertes.length ? h("section", h("h3", "📷 Ce que l'IA a vu sur les photos"),
      h("ul.points", photosAlertes.map((p) => h("li", h("strong", `${p.zone} : `), p.analyse.resume)))) : null,
    nonFaits.length ? h("section", h("h3", `⏳ Tests restants (${nonFaits.length})`),
      h("details", h("summary", "Voir la liste"), h("ul.points", nonFaits.map((t) => h("li", t.titre))))) : null,
    h("section.conseils",
      h("h3", "Avant de payer"),
      h("ul",
        h("li", "Faites chiffrer chaque problème par un garage et déduisez-le du prix."),
        h("li", "En cas de doute, demandez une inspection par un garage indépendant ou un expert (100 à 250 €)."),
        h("li", "Ne payez jamais en liquide une grosse somme ; préférez un virement instantané ou un chèque de banque vérifié."),
        h("li", "Exigez le certificat de cession signé, la carte grise barrée et le certificat de non-gage."))),
    h("div.boutons.no-print", partager, imprimer),
    h("div.boutons.no-print", suppr));
}

const stat = (n, label, classe) => h(`div.stat.${classe}`, h("strong", n), h("span", label));

function rapportTexte(insp, b, problemes, surveiller, photos) {
  const r = insp.resultats;
  const l = [`Inspection : ${nomVehicule(insp.vehicule)}`, `Verdict : ${b.verdict.texte}`, b.verdict.detail, "",
    `Tests : ${b.compte.ok} OK, ${b.compte.surveiller} à surveiller, ${b.compte.probleme} problème(s), ${b.total - b.faits} non faits.`];
  if (problemes.length) l.push("", "Problèmes :", ...problemes.map((t) => `- ${t.titre}${r[t.id]?.note ? ` (${r[t.id].note})` : ""}`));
  if (surveiller.length) l.push("", "À surveiller :", ...surveiller.map((t) => `- ${t.titre}${r[t.id]?.note ? ` (${r[t.id].note})` : ""}`));
  if (photos.length) l.push("", "Analyse des photos :", ...photos.map((p) => `- ${p.zone} : ${p.analyse.resume}`));
  return l.join("\n");
}

// ---------- Réglages ----------

function ecranReglages() {
  retour.hidden = false;
  const cle = h("input", { type: "password", value: reglages.cle, placeholder: "sk-ant-…", autocomplete: "off" });
  const enregistrer = h("button.btn.primaire", { type: "button" }, "Enregistrer");
  enregistrer.addEventListener("click", () => { reglages.cle = cle.value; toast("Clé enregistrée sur cet appareil."); });
  const effacer = h("button.btn.discret", { type: "button" }, "Effacer la clé");
  effacer.addEventListener("click", () => { reglages.cle = ""; cle.value = ""; toast("Clé effacée."); });

  afficher("Réglages",
    h("section.formulaire",
      h("h3", "Analyse par intelligence artificielle"),
      h("p", "L'analyse des photos et la recherche des défauts connus d'un modèle utilisent Claude, l'IA d'Anthropic. Elles nécessitent une clé API personnelle (facturée à l'usage par Anthropic, quelques centimes par photo)."),
      h("label.champ", h("span", "Clé API Claude"), cle,
        h("small", "La clé reste uniquement sur ce téléphone et n'est envoyée qu'à l'API d'Anthropic.")),
      h("div.boutons", enregistrer, effacer),
      h("p.petit", "Obtenir une clé : ", h("a", { href: "https://platform.claude.com/settings/keys", target: "_blank", rel: "noopener" }, "console Anthropic")),
      h("p.petit", "Sans clé, toutes les check-lists et le rapport restent disponibles hors connexion.")),
    h("section.formulaire",
      h("h3", "À propos"),
      h("p", "AutoApp est une aide à la décision. Elle ne remplace pas l'avis d'un mécanicien qui examine le véhicule.")));
}

// ---------- Routeur ----------

async function router() {
  const [, route, id, onglet] = location.hash.split("/");
  try {
    if (route === "nouveau") ecranVehicule(null);
    else if (route === "modifier") ecranVehicule(await lireInspection(id));
    else if (route === "i") await ecranInspection(id, onglet);
    else if (route === "reglages") ecranReglages();
    else await ecranAccueil();
  } catch (e) {
    console.error(e);
    afficher("Erreur", h("p.erreur", e.message || String(e)));
  }
}

retour.addEventListener("click", () => {
  const [, route, id, onglet] = location.hash.split("/");
  if (route === "i" && onglet && onglet !== "tests") location.hash = `#/i/${id}`;
  else if (route === "modifier") location.hash = `#/i/${id}`;
  else location.hash = "#/";
});
window.addEventListener("hashchange", router);
router();

if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js").catch(() => {});
