# honorewi.github.io

Portfolio d'Honoré Semdi, publié avec GitHub Pages.

## Modifier le site

1. Modifier **`src/index.html`** (la source bilingue : chaque texte existe en `lang="fr"` et `lang="en"`).
2. Lancer `node build/build.js` (nécessite Node.js et Playwright).
3. Le script régénère :
   - `index.html` (français, https://honorewi.github.io/)
   - `en/index.html` (anglais, https://honorewi.github.io/en/)
   - `cv/CV-Honore-Semdi-FR.pdf` et `cv/CV-Honore-Semdi-EN.pdf`

Ne pas modifier `index.html` ni `en/index.html` à la main : ils sont écrasés à chaque génération.

Ne jamais supprimer `google715c4faae2f2444f.html` (validation Google Search Console).
