# Claudios — Documentation

Étape 6 du pipeline. Deux documents : utilisation, puis maintenance. Les limites connues sont listées à la fin de chacun.

---

# 1. Documentation utilisateur

## Objectif

Claudios crée et lance des **workflows** : des suites d'étapes qui enchaînent tes outils Prim-Spowa et Claude Code, en séquence ou en parallèle, avec des conditions et des boucles. Un workflow est un fichier YAML lisible. Usage personnel, Windows.

## Première utilisation

1. Installe Node 22+, puis dans le dossier de Claudios : `npm install`, `npm start` (ou `npm run dist` pour l'installeur).
2. Onglet **Réglages** : choisis le **dossier des projets** (celui qui contient `SpecReview`, `PRAtlas`, `AgentGate`…). Chaque projet doit être compilé (`npm run build` dans son dossier). L'état de chaque outil s'affiche : prêt, projet introuvable, non compilé…
3. Pour Claude Code : installe-le et connecte-toi une fois en lançant `claude` dans un terminal.

## Créer un workflow (onglet Éditeur)

- Clique ou glisse un outil de la palette sur le canevas : un **bloc** apparaît. Les blocs incomplets (paramètre obligatoire manquant) ont un contour orange et un « ! ».
- **Flèches** : glisse du rond de sortie (droite) d'un bloc vers le rond d'entrée (gauche) d'un autre. Deux blocs sans flèche entre eux tournent en parallèle (3 à la fois par défaut). Un cycle est refusé avec un message.
- **Panneau de droite** : nom du bloc, quand il s'exécute (`si les étapes précédentes réussissent`, `si elles échouent`, `toujours`) et ses paramètres.
- **Boucle** : bouton « Répéter dans une boucle » sur un bloc. Réglages : nombre de tours (1 à 20, 3 par défaut) et condition d'arrêt (jusqu'à la réussite ou l'échec).
- **Annuler / Rétablir**, **Enregistrer** (fichier YAML dans les données de l'application), **Ouvrir**, **Nouveau**.

### Outils disponibles

SpecReview (lint, rapport), TokenScope, TestPilot, FlakeRadar, PRAtlas, Secu-Echo (setup), AgentGate (contrôle des tests), SkillBench (valider, exécuter, régressions), mcp-gen (depuis un besoin, depuis OpenAPI ; clé `ANTHROPIC_API_KEY` requise), Claude Code. FeuVert, VigieScripts et CRAuto sont des applications web : elles n'ont pas de commande et ne sont pas dans le catalogue. La liste est fermée : aucune commande libre.

### Bloc Claude Code

Une **consigne** (obligatoire), des **permissions** (`lecture-seule` par défaut ; `edition` ajoute la modification de fichiers), des outils supplémentaires autorisés, un dossier cible, un délai (15 min par défaut) et un budget (2 USD par défaut). Tout ce qui n'est pas autorisé est refusé sans question.

## Lancer un workflow (onglet Exécution)

Choisis le dossier cible (le projet à analyser : il devient le dossier de travail de toutes les étapes), puis **Lancer**. Avant le départ, Claudios vérifie les prérequis (outil non compilé, Claude Code ou Node introuvable, dossier non réglé) et liste ce qui manque au lieu de démarrer. Pendant l'exécution : état de chaque étape (en attente, en cours, réussie, échouée, ignorée, arrêtée) et sortie en direct par étape. **Arrêter** stoppe les étapes en cours et leurs sous-processus.

Règles de conduite à connaître :
- Une étape ne démarre que si celles dont elle dépend ont le résultat attendu (`when`).
- Un échec que rien ne traite interrompt le workflow ; les étapes `toujours` s'exécutent quand même.
- Un tour de boucle est en échec si une étape du groupe a échoué ; atteindre la limite de tours fait échouer la boucle.

## Suivre et retrouver (onglet Historique)

Chaque exécution laisse un **rapport** (étapes, durées, résultat) et un **log par étape** (par tour pour les boucles). Les logs sont nettoyés des couleurs, plafonnés à 5 Mo, et « Afficher le fichier » ouvre le log complet. Les 50 dernières exécutions sont conservées. Une exécution interrompue par un plantage apparaît comme « interrompue ».

## Gérer, modifier à la main, générer

- **Workflows** : ouvrir, renommer, dupliquer (« nom (copie) »), afficher le fichier, supprimer (avec confirmation).
- **YAML** : le texte du workflow en cours, modifiable. Un texte invalide indique la ligne de l'erreur et n'est pas appliqué. Tu peux aussi modifier le fichier dans un éditeur externe : s'il est invalide à l'ouverture, l'erreur indique la ligne et le fichier n'est pas touché.
- **Générer par description** (onglet Workflows) : décris le workflow en quelques phrases ; Claude Code propose un brouillon qui s'ouvre dans l'éditeur. Il n'est enregistré que si tu cliques sur **Enregistrer**. Un outil qui n'existe pas est signalé, pas inventé.

## Exemple de fichier

```yaml
version: 1
name: Contrôle d'une PR
steps:
  - id: lint
    tool: specreview-lint
    params: { spec: docs/spec.md }
  - id: risque
    tool: pratlas
    needs: [lint]
  - id: gate
    tool: agentgate
    needs: [lint]
  - id: corrige
    tool: claude-code
    prompt: Corrige les erreurs signalées.
    needs: [risque, gate]
    when: failure
```

## FAQ

- **Un outil est grisé ou « à préparer »** : dossier des projets non réglé, projet absent ou non compilé (Réglages).
- **« Claude Code n'est pas connecté »** : lance `claude` dans un terminal et connecte-toi.
- **Mon workflow est refusé au lancement** : la liste indique les blocs concernés (paramètre manquant, cycle, outil indisponible).
- **Un paramètre commençant par « - » est refusé** : protection contre l'injection d'options ; seuls les champs de texte libre (consigne, commandes de test) l'acceptent.

## Limites connues

- Windows uniquement ; une seule exécution à la fois ; pas de lancement planifié ni automatique ; pas d'accès de Claude Code aux workflows.
- Les commandes de test des blocs FlakeRadar et AgentGate sont exécutées par ces outils eux-mêmes (texte libre).
- Non vérifié sur une vraie machine : lancement dans Electron, outils `.cmd` sous Windows (simulé en test), run et génération avec un vrai Claude Code.
- AgentGate nécessite la fusion de sa PR #9 (commande `dist/cli.cjs`) puis `npm run build` dans son dossier.

---

# 2. Documentation technique

## Architecture

```
shared/    types purs, validation, YAML, éditeur (fonctions pures), géométrie, contrat d'API
electron/  processus principal : moteur, runner, adaptateurs, journal, stockage, IPC
ui/        interface Angular 22 (composants autonomes, signals)
test/      Vitest (186 tests) ; specs Angular dans ui/src/app (12 tests)
```

Le renderer n'a aucun accès Node (`contextIsolation`, `sandbox`, canaux IPC en liste blanche). Le pont `window.claudios` (`ClaudiosApi`, `shared/api-types.ts`) est l'unique frontière ; hors Electron, `createMemoryApi()` (`ui/src/app/core/api.ts`) le remplace pour le développement et les tests.

| Composant | Rôle |
|---|---|
| `shared/catalogue.ts` | Catalogue fermé (14 blocs), `buildArgs` : tableaux d'arguments, jamais de shell ; valeur commençant par `-` refusée sauf `freeText` |
| `shared/workflow*.ts` | Modèle, `normalizeWorkflow` (erreurs avec chemin), `validateForRun`, `findCycle`, YAML sûr (schéma core, sans alias, clés uniques) |
| `shared/editor.ts`, `geometry.ts` | Opérations immuables d'édition + `History` (annuler/rétablir), géométrie du canevas SVG |
| `electron/engine/` | `engine.ts` (graphe, `when`, boucles), `limiter.ts` (parallélisme 3), `runner.ts` (processus sans shell, `tree-kill`), `process-executor.ts`, `claude-executor.ts` |
| `electron/run-manager.ts` | Une exécution à la fois, prérequis, arrêt |
| `electron/prerequisites.ts` | Contrôles avant lancement |
| `electron/journal.ts`, `output-batcher.ts` | Rapport et logs sur disque, regroupement des sorties (50 ms) |
| `electron/workflow-store.ts` | Fichiers YAML : écriture atomique, liste, renommage, copie, suppression |
| `electron/generate.ts` | Brouillon par description (US16) |

## Données

- Workflows : `userData/workflows/<id>.yaml`. Format v1 : `version`, `name`, `description?`, `steps[]` (`id`, `name?`, `tool` + `params` ou `prompt`, `needs[]`, `when`, `position`) ; boucle = `loop: { max 1–20, until, steps }`.
- Exécutions : `userData/runs/<runId>/report.json` (réécrit au fil de l'eau) et `logs/<étape>.log` / `<étape>.t<n>.log`. `stderr` préfixé `[err] `.
- Réglages : `userData/settings.json` (`projectsDir`).

## Canaux IPC

Liste dans `shared/app-info.ts` (`IPC_CHANNELS`) : appInfo, catalogue, réglages, workflows (liste, ouvrir, enregistrer, renommer, dupliquer, supprimer, afficher, générer), exécution (démarrer, arrêter, événements), historique (liste, rapport, logs, lecture, afficher).

## Sécurité

- Aucun shell : `spawn` avec tableau d'arguments. Seule exception : les scripts `.cmd` Windows passent par `cmd.exe /d /s /c`, avec refus des caractères `& | < > ^ % " !` et des sauts de ligne.
- Claude Code : `claude -p --output-format stream-json --verbose --permission-mode dontAsk --permission-prompts none --no-session-persistence --max-budget-usd N --allowedTools …`, consigne sur l'entrée standard, jamais `bypassPermissions`. La génération s'exécute dans un dossier temporaire vide, supprimé ensuite.
- Noms de fichiers workflow contrôlés (`^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$`) ; écriture atomique.

## Tests

`npm test` (moteur, 15 fichiers), `npm run test:ui` (Angular, jsdom), `npm run test:all`, `npm run typecheck`, `npm run build`. Les adaptateurs sont testés avec de faux outils et un faux `claude` (stream-json).

## Points de vigilance

- **Windows réel** : `.cmd`, `tree-kill` et chemins ne sont testés que sous Linux/simulation ; première vérification à faire sur la machine cible.
- **Version de Claude Code** : les options ont été validées sur la v2.1.337 ; un changement d'options casse `buildClaudeArgs` (tests dans `test/claude-executor.test.ts`).
- **Catalogue** : ajouter un outil = une entrée dans `catalogue.ts` (+ test) ; son projet doit exposer un point d'entrée compilé (`entry`).
- **Format YAML** : toute évolution incompatible doit incrémenter `version` et garder la lecture de la v1.
- **Logs** : plafond 5 Mo par log, purge à 50 exécutions (constantes dans `journal.ts`).

## Références

`docs/01-besoin.md` → `02-cahier-des-charges.md` → `03-user-stories.md` (US1–US19) → `04-stories-techniques.md` (ST0–ST16, décisions A1–A5) ; suivi dans `PROJET.md`.
