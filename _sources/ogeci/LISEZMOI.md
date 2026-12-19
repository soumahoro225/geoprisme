# OGECI Géofoncier – version hébergée sur geoprisme.com/ogeci/

Portage statique (Vite + React) de l'application `soumahoro225/OGECI-FONCIER` (Next.js, anciennement sur Vercel).

- Les anciennes routes serveur `/api/parcelles`, `/api/imports`, `/api/health` sont exécutées dans le navigateur (`src/apiRouter.ts`) : elles n'utilisent que Supabase avec le jeton de l'utilisateur ; les droits restent appliqués par RLS.
- `next/image` et `next/dynamic` sont remplacés par de petits équivalents (`src/shims`).

Mettre à jour : `npm install && npm run build`, puis copier `dist/` vers `/ogeci/` à la racine du site.
Ce dossier commence par « _ » : GitHub Pages ne le publie pas.

## Base de données (19/12/2026)

L'appli utilise la base Supabase de GéoPrisme (qcnrrzhopwiizhqpjrwu) : mêmes comptes que l'espace interne.
Tables ajoutées : profiles (rôles OGECI), parcelles, ilots, spatial_imports, approved_geometres ; fonctions parcelles_geojson,
search_parcelles, import_parcelles_geojson, import_ilots_geojson, private.is_admin ; stockage « spatial-imports ».
Synchronisation : trigger private.ogeci_sync_profil sur public.profils (admin GéoPrisme → administrateur OGECI, sinon technicien ;
le rôle reste modifiable dans OGECI › Utilisateurs). Données copiées depuis l'ancien projet OGECI Foncier (etgpfrleojjfswdyhuaz),
conservé comme sauvegarde ; les 5 fichiers sources des imports sont restés dans son stockage.
