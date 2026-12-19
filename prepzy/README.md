# Prepzy

Plateforme d'entraînement aux entretiens d'embauche avec un recruteur IA.

## Architecture de la V1

```
Navigateur (GitHub Pages)                Cloudflare Worker              API Claude
prepzy/app/  ── POST /api/question ──▶   prepzy/api/   ── clé secrète ──▶  claude-opus-5-5
 HTML + CSS + JS, sans build             valide, limite les origines,     sorties JSON
 historique dans localStorage            appelle Claude                   structurées
 mode démo si l'API est absente
```

- **`app/`** : application web statique (aucune étape de build). Écrans :
  préparation (poste, entreprise, profil, type d'entretien, offre, CV),
  simulation question par question avec retour après chaque réponse, bilan de
  séance, historique. Français et anglais.
- **`api/`** : Worker Cloudflare en TypeScript avec le SDK officiel
  `@anthropic-ai/sdk`. Voir `api/README.md` pour la mise en ligne.
- **Mode vocal** (par défaut) : le recruteur lit chaque question à voix haute
  et le candidat répond au micro, avec transcription en direct qu'il peut
  corriger avant l'envoi (`app/js/voice.js`). Cela utilise la synthèse et la
  reconnaissance vocales du navigateur : aucun coût serveur. La dictée marche
  dans Chrome, Edge et Safari ; ailleurs, l'application repasse à l'écrit.
- **Mode démo** : tant que `app/config.js` n'a pas d'`apiUrl`, ou si l'API
  tombe en panne pendant une séance, l'application utilise une banque de
  questions et un correcteur à règles (`app/js/demo.js`). On peut donc tester
  tout le parcours sans clé ni frais.

## Essayer en local

```bash
python3 -m http.server 8000 --directory prepzy
# puis ouvrir http://localhost:8000/app/
```

## Pistes pour la suite

1. Comptes utilisateurs et quota côté serveur (ex. Supabase, offre gratuite).
2. Paiement de l'abonnement (Stripe).
3. Voix plus naturelle et analyse du débit (ex. API de synthèse vocale payante).
