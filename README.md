<p align="center">
  <img src="assets/logo.svg" alt="Logo Claudios" width="96" height="96">
</p>

# Claudios

Logiciel Windows (usage personnel) pour créer et lancer des workflows qui enchaînent les outils Prim-Spowa et Claude Code. Les workflows sont des fichiers YAML.

## Prérequis
Node 22+ (voir `engines`), npm, Windows pour l'application finale.

## Commandes
- `npm install` : installe aussi l'interface (`ui/`)
- `npm test` : tests du moteur (Vitest) ; `npm run test:ui` : tests de l'interface ; `npm run test:all` : tout
- `npm run typecheck` : vérification TypeScript
- `npm run build` : compile l'interface et le processus principal
- `npm start` : build puis lance Electron
- `npm run dist` : installeur Windows (NSIS)

## Structure
`electron/` processus principal et moteur · `ui/` interface Angular · `shared/` types et schéma · `scripts/` · `test/` · `docs/`

Documentation d'utilisation et de maintenance : `docs/06-documentation.md`.

## Démarrage rapide
1. `npm install` puis `npm start`.
2. Onglet Réglages : choisir le dossier des projets Prim-Spowa (projets compilés).
3. Onglet Éditeur : poser des blocs, les relier, enregistrer ; onglet Exécution : choisir le dossier cible et lancer.

Voir `docs/` pour le besoin, le cahier des charges, les user stories et les stories techniques.
