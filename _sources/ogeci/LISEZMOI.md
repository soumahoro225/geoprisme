# OGECI Géofoncier – version hébergée sur geoprisme.com/ogeci/

Portage statique (Vite + React) de l'application `soumahoro225/OGECI-FONCIER` (Next.js, anciennement sur Vercel).

- Les anciennes routes serveur `/api/parcelles`, `/api/imports`, `/api/health` sont exécutées dans le navigateur (`src/apiRouter.ts`) : elles n'utilisent que Supabase avec le jeton de l'utilisateur ; les droits restent appliqués par RLS dans le projet Supabase OGECI (etgpfrleojjfswdyhuaz).
- `next/image` et `next/dynamic` sont remplacés par de petits équivalents (`src/shims`).

Mettre à jour : `npm install && npm run build`, puis copier `dist/` vers `/ogeci/` à la racine du site.
Ce dossier commence par « _ » : GitHub Pages ne le publie pas.
