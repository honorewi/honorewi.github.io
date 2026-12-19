// Analyse par IA (Claude) : photos du véhicule et points faibles connus du modèle.
// La clé API de l'utilisateur reste sur son téléphone (localStorage) et les appels
// partent directement du navigateur vers l'API Anthropic.

const MODELE = "claude-opus-5-5";
let clientPromise = null;
let clientCle = null;

async function client(cle) {
  if (!cle) throw new Error("Ajoutez votre clé API Claude dans les Réglages pour utiliser l'analyse IA.");
  if (!clientPromise || clientCle !== cle) {
    clientCle = cle;
    // Le SDK (≈ 450 ko) n'est chargé qu'au premier usage de l'IA.
    clientPromise = import("./vendor/anthropic-sdk.js").then(
      ({ default: Anthropic }) => new Anthropic({ apiKey: cle, dangerouslyAllowBrowser: true })
    );
  }
  return clientPromise;
}

function decrireVehicule(v) {
  return [
    `${v.marque || "?"} ${v.modele || "?"} ${v.annee || ""}`.trim(),
    v.motorisation && `motorisation : ${v.motorisation}`,
    v.energie && `énergie : ${v.energie}`,
    v.boite && `boîte : ${v.boite}`,
    v.km && `kilométrage affiché : ${v.km} km`,
  ].filter(Boolean).join(", ");
}

async function demanderJSON(cle, { system, content, schema }) {
  const anthropic = await client(cle);
  let reponse;
  try {
    reponse = await anthropic.beta.messages.create({
      model: MODELE,
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema } },
      system,
      messages: [{ role: "user", content }],
    });
  } catch (e) {
    throw new Error(messageErreur(e));
  }
  if (reponse.stop_reason === "refusal") {
    throw new Error("L'IA a refusé d'analyser cette demande. Essayez une autre photo.");
  }
  const texte = reponse.content.filter((b) => b.type === "text").map((b) => b.text).join("");
  try {
    return JSON.parse(texte);
  } catch {
    throw new Error("Réponse de l'IA illisible, réessayez.");
  }
}

function messageErreur(e) {
  const statut = e?.status;
  if (statut === 401) return "Clé API invalide. Vérifiez-la dans les Réglages.";
  if (statut === 429) return "Trop de demandes en même temps. Patientez une minute puis réessayez.";
  if (statut === 413) return "Photo trop lourde.";
  if (statut >= 500) return "Le service IA est momentanément indisponible. Réessayez plus tard.";
  if (e?.name === "APIConnectionError" || e instanceof TypeError) return "Pas de connexion Internet.";
  return e?.message || "Erreur inconnue.";
}

// ---------- Analyse d'une photo ----------

const SCHEMA_PHOTO = {
  type: "object",
  additionalProperties: false,
  required: ["element", "verdict", "resume", "defauts", "conseils", "qualite_photo"],
  properties: {
    element: { type: "string", description: "Ce que montre la photo (ex. aile avant gauche, compartiment moteur, pneu arrière droit)." },
    verdict: { type: "string", enum: ["bon", "a_surveiller", "probleme", "indetermine"] },
    resume: { type: "string", description: "Avis en 1 à 3 phrases simples pour un non-spécialiste." },
    defauts: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["description", "gravite", "cout_estime"],
        properties: {
          description: { type: "string" },
          gravite: { type: "string", enum: ["mineure", "moyenne", "grave"] },
          cout_estime: { type: "string", description: "Fourchette de coût de réparation indicative en euros, ou chaîne vide si inconnue." },
        },
      },
    },
    conseils: { type: "array", items: { type: "string" }, description: "Vérifications à faire sur place ou questions à poser au vendeur." },
    qualite_photo: { type: "string", enum: ["bonne", "moyenne", "insuffisante"] },
  },
};

const SYSTEM_PHOTO = `Tu es un expert automobile indépendant qui aide un acheteur non spécialiste à inspecter une voiture d'occasion.
On te montre une photo prise pendant l'inspection. Décris uniquement ce qui est réellement visible : défauts de carrosserie, différences de teinte, rouille, fuites, usure des pneus, état des freins, voyants allumés, usure intérieure, etc.
Ne conclus jamais au-delà de ce que la photo permet de voir : si un doute subsiste, dis-le et indique quel test physique permettrait de lever le doute.
Si la photo est floue, trop sombre ou ne montre pas de voiture, mets le verdict "indetermine" et explique comment reprendre la photo.
Écris en français simple, sans jargon, ou en expliquant le jargon.`;

export async function analyserPhoto(cle, vehicule, photo) {
  const [entete, donnees] = photo.dataUrl.split(",");
  const media = entete.match(/data:(.*?);/)[1];
  return demanderJSON(cle, {
    system: SYSTEM_PHOTO,
    schema: SCHEMA_PHOTO,
    content: [
      { type: "image", source: { type: "base64", media_type: media, data: donnees } },
      {
        type: "text",
        text: `Véhicule inspecté : ${decrireVehicule(vehicule)}.\nZone photographiée selon l'acheteur : ${photo.zone || "non précisée"}.${photo.note ? `\nRemarque de l'acheteur : ${photo.note}` : ""}\nDonne ton avis sur ce que montre cette photo.`,
      },
    ],
  });
}

// ---------- Points faibles connus du modèle ----------

const SCHEMA_MODELE = {
  type: "object",
  additionalProperties: false,
  required: ["points", "remarque"],
  properties: {
    points: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["titre", "comment", "alerte", "critique"],
        properties: {
          titre: { type: "string" },
          comment: { type: "string", description: "Comment le vérifier lors de la visite." },
          alerte: { type: "string", description: "Signes qui doivent inquiéter et coût éventuel." },
          critique: { type: "boolean" },
        },
      },
    },
    remarque: { type: "string", description: "Conseil général sur ce modèle, ou limites de ta connaissance." },
  },
};

export async function pointsFaiblesModele(cle, vehicule) {
  return demanderJSON(cle, {
    system: `Tu es un expert automobile. Tu listes les défauts et points faibles connus d'un modèle précis pour qu'un acheteur non spécialiste les vérifie lors de la visite d'une voiture d'occasion.
Ne liste que des problèmes réellement documentés pour ce modèle, cette génération et cette motorisation. Si tu n'es pas sûr du modèle, dis-le dans "remarque" et reste général. Entre 4 et 10 points, du plus important au moins important. Écris en français simple.`,
    schema: SCHEMA_MODELE,
    content: `Véhicule : ${decrireVehicule(vehicule)}. Quels sont les points faibles connus à vérifier ?`,
  });
}

// ---------- Préparation des images ----------

// Réduit la photo (bord long ≤ 1568 px, JPEG) pour accélérer l'envoi et limiter le coût.
export function preparerImage(fichier, max = 1568) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(fichier);
    const img = new Image();
    img.onload = () => {
      const echelle = Math.min(1, max / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * echelle);
      canvas.height = Math.round(img.height * echelle);
      canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("Image illisible.")); };
    img.src = url;
  });
}
