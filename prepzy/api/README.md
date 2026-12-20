# API Prepzy (Cloudflare Worker)

Petit serveur qui relie l'application web à l'API Claude. Il garde la clé Claude
secrète : le navigateur ne la voit jamais.

| Route | Rôle |
|---|---|
| `POST /api/question` | prochaine question du recruteur virtuel |
| `POST /api/feedback` | retour structuré sur une réponse (score, forces, axes, réponse améliorée) |
| `POST /api/bilan` | bilan de fin de séance |
| `POST /api/stt` | transcrit la réponse orale avec Whisper (Cloudflare Workers AI) |
| `POST /api/transcript` | corrige la dictée vocale : mots mal compris (selon le poste et la question), doublons, ponctuation |
| `GET /api/health` | vérification que le Worker répond |

Les entrées sont validées (zod) avant tout appel payant, seules les origines de
`ALLOWED_ORIGINS` sont acceptées, et les réponses de Claude sont des sorties
structurées (JSON garanti).

## Mise en ligne (gratuite)

1. Créez un compte Cloudflare (offre gratuite : 100 000 requêtes par jour).
2. Créez une clé API Claude sur https://platform.claude.com, puis :

```bash
cd prepzy/api
npm install
npx wrangler login
npx wrangler secret put ANTHROPIC_API_KEY   # collez la clé
npx wrangler deploy
```

3. Wrangler affiche l'adresse du Worker, par exemple
   `https://prepzy-api.<votre-sous-domaine>.workers.dev`. Mettez-la dans
   `prepzy/app/config.js` (`apiUrl`) et publiez le site.

## Développement local

```bash
echo 'ANTHROPIC_API_KEY=sk-ant-...' > .dev.vars   # fichier ignoré par git
npm run dev            # Worker sur http://localhost:8787
npm run typecheck
```

Puis servez l'application (`python3 -m http.server 8000 --directory prepzy`) et
mettez `apiUrl: "http://localhost:8787"` dans `prepzy/app/config.js`.

## Transcription de la voix

La dictée du navigateur sert seulement d'aperçu en direct. Quand le candidat
appuie sur « J'ai terminé », l'audio (WAV 16 kHz) est envoyé à `/api/stt`, qui
le fait transcrire par `@cf/openai/whisper-large-v3-turbo` sur Workers AI.
Coût : 0,0005 $ par minute d'audio, avec 10 000 neurones gratuits par jour,
soit environ 200 minutes gratuites par jour. Rien à configurer : la liaison
`AI` est déclarée dans `wrangler.toml`.

## Coût et modèle

Le modèle se règle avec la variable `MODEL` de `wrangler.toml` (par défaut
`claude-opus-5-5`, avec un effort `low` pour limiter les jetons). Une séance de
5 questions fait environ 11 appels. Pour réduire la facture, vous pouvez passer
à `claude-sonnet-5-5` ou `claude-haiku-5-5`. Les refus éventuels du modèle sont
relancés automatiquement sur un modèle de repli (`fallbacks: "default"`).

## Limites connues de la V1

- Le quota gratuit (2 séances par mois) est compté dans le navigateur : il est
  facile à contourner. Il faudra des comptes utilisateurs pour l'appliquer côté
  serveur (étape suivante : authentification + base de données).
- Pas encore de limitation de débit par adresse IP : à ajouter avant un
  lancement public (règle de rate limiting Cloudflare, gratuite).
