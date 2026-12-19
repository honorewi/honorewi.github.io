# AutoApp – assistant d'inspection de voiture d'occasion

Application mobile web (PWA) installable depuis le navigateur du téléphone, servie par GitHub Pages à l'adresse `https://honorewi.github.io/autoapp/`.

## Fonctions

1. **Saisie du véhicule** : marque, modèle, année, motorisation, énergie, boîte, kilométrage, prix.
2. **Check-list adaptée** : environ 50 tests répartis en 9 catégories (documents, carrosserie, pneus et freins, moteur, habitacle, électronique, essai routier, dessous de caisse, batterie électrique/hybride). Les tests sont filtrés selon le profil (diesel → FAP, boîte auto, plus de 80 000 km → distribution, électrique → état de la batterie…). Chaque test explique comment le faire et les signes d'alerte, et se note OK / À surveiller / Problème / Non testé avec une note libre.
3. **Points faibles du modèle (IA)** : Claude ajoute les défauts connus de la marque, du modèle et de la motorisation.
4. **Analyse de photos (IA)** : prise de vue ou galerie, zone photographiée, avis structuré (verdict, défauts avec gravité et coût indicatif, vérifications à faire).
5. **Rapport** : verdict global, compteurs, problèmes, analyses photo, partage et impression PDF.

Les inspections sont enregistrées sur le téléphone (IndexedDB) et l'application fonctionne hors connexion, sauf l'IA.

## IA

L'IA utilise l'API Claude (`claude-opus-5-5`) appelée directement depuis le navigateur avec la clé API de l'utilisateur, saisie dans Réglages et stockée uniquement sur l'appareil. Le SDK officiel `@anthropic-ai/sdk` est embarqué dans `js/vendor/anthropic-sdk.js` (bundle esbuild) et chargé seulement au premier appel.

Pour une diffusion publique, il faudra remplacer la clé personnelle par un petit serveur intermédiaire (ex. Cloudflare Worker) qui garde la clé côté serveur.

## Fichiers

- `index.html`, `css/styles.css` : interface
- `js/tests.js` : catalogue des tests et règles de filtrage
- `js/app.js` : écrans et logique
- `js/ai.js` : appels à Claude (photos, points faibles du modèle)
- `js/store.js` : stockage local
- `sw.js`, `manifest.webmanifest`, `icons/` : PWA
