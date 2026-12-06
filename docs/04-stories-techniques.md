# Claudios — Stack et stories techniques du MVP

Étape 4 du pipeline. Source : `docs/03-user-stories.md` (périmètre MVP : US1 à US5, US8 à US15, US17 à US19 ; US6, US7, US16 sont après le MVP). Les points non vérifiés sont marqués **[À confirmer]**.

---

## 1. Stack proposée

| Couche | Choix |
|---|---|
| Application de bureau | **Electron** (Windows), packaging avec **electron-builder** (installeur NSIS) |
| Langage | **TypeScript** partout |
| Interface | **Angular**, dans un sous-dossier `ui/`, séparé du processus principal |
| Éditeur visuel | Bibliothèque de graphe pour Angular, **à choisir par un court test (spike) dans ST1** ; repli : canevas SVG maison |
| Fichiers de workflow | **YAML**, lu et écrit avec la bibliothèque `yaml` |
| Lancement de processus | `child_process.spawn` (sans passer par un shell) + `tree-kill` pour arrêter les arbres de processus |
| Tests | **Vitest** (processus principal et code partagé), tests Angular pour l'interface |
| Stockage | Fichiers dans le dossier de données de l'application : workflows en `.yaml`, exécutions en `.json` + logs en `.log` |

**Pourquoi ce choix (5 lignes)**
- C'est la pile de **repolaunch** d'après son `package.json` (Electron 45, TypeScript, Vitest, electron-builder, tree-kill) : même structure, mêmes outils de build, du code et des scripts à réutiliser.
- Tes outils Prim-Spowa sont des programmes Node.js : les lancer depuis un processus Node est direct.
- Angular fait partie de tes compétences ; le README de repolaunch cite Angular pour son interface **[À confirmer]**.
- Tout reste en TypeScript : un seul langage, types partagés entre moteur et interface.
- Installeur Windows et mises à jour déjà maîtrisés avec electron-builder.

**Alternative : Tauri + Angular.** Application plus légère, mais le moteur de processus serait écrit en Rust : nouveau langage, aucun code de repolaunch réutilisable. Je ne la recommande pas pour un projet personnel.

---

## 2. Architecture

```
claudios/
  electron/        processus principal : moteur, runner, catalogue, stockage, IPC
  ui/              interface Angular : éditeur, lancement, logs, rapport, historique
  shared/          types et schéma du workflow, validation, conversion YAML
  scripts/         build et développement
  test/            tests du processus principal et de shared
  docs/            livrables du pipeline
```

**Composants**
- **Catalogue** : liste des outils (nom, commande locale, paramètres, valeurs par défaut) et réglage du dossier où sont les projets.
- **Modèle de workflow** (`shared`) : étapes, liens, conditions, boucles ; lecture, écriture et validation YAML.
- **Moteur** : calcule l'ordre d'exécution (graphe d'étapes), démarre les étapes prêtes, gère conditions, boucles et arrêt.
- **Runner** : lance un processus, diffuse sa sortie, renvoie son code de sortie, l'arrête sur demande.
- **Adaptateur Claude Code** : lance Claude Code en mode non interactif avec le prompt.
- **Journal** : écrit logs, rapport et historique.
- **IPC** : canaux limités entre le processus principal et l'interface (interface sans accès direct à Node).

**Format YAML proposé** (à préciser, voir ambiguïtés)
```yaml
name: pipeline-pr
steps:
  - id: spec
    tool: specreview
  - id: dev
    tool: claude-code
    prompt: "Implémente la story"
    needs: [spec]
  - id: tests
    tool: testpilot-local
    needs: [dev]
  - id: flaky
    tool: flakeradar
    needs: [tests]
    params: { runs: 3 }
  - id: pratlas
    tool: pratlas
    needs: [flaky]
  - id: secu
    tool: secu-echo
    needs: [flaky]
  - id: fix
    tool: claude-code
    prompt: "Corrige les tests qui échouent"
    needs: [flaky]
    when: failure
```

---

## 3. Ambiguïtés à lever (certaines bloquent des stories)

| Réf. | Ambiguïté | Impact | Options |
|---|---|---|---|
| A1 | **agentgate n'a pas de commande en ligne** : d'après son `package.json`, il est construit comme une GitHub Action (fichier `dist/index.cjs`), sans `bin`. Les six autres outils ont une commande (`flakeradar`, `pratlas`, `secu-echo`, `testpilot`, `specreview`, `tokenscope`). | Bloque l'outil agentgate dans ST3 et ST13 | (a) ajouter une commande au projet agentgate ; (b) lancer son fichier en simulant l'environnement d'une Action ; (c) retirer agentgate du MVP de Claudios |
| A2 | Où sont les projets sur ta machine, et Claudios réutilise-t-il le dossier de repolaunch ? | ST3, ST12 | Réglage « dossier des projets » saisi par toi (proposé) ; ou détection automatique |
| A3 | Mode exact de lancement de Claude Code (options, permissions, authentification). Il agit sur ton dossier : quelles actions autorise-t-on sans demander ? | ST13, sécurité | Test (spike) dans ST13 ; je propose de partir sur le mode non interactif de Claude Code avec les permissions les plus strictes qui permettent la tâche |
| A4 | Valeur par défaut de la limite des boucles, et contenu précis du rapport | ST11, ST15 | Limite 3 ; rapport = étapes, résultats, durées, résultat global |
| A5 | Paramètres de chaque outil à exposer dans l'éditeur | ST3, ST4 | Un premier jeu minimal par outil, relevé dans ses README, complété ensuite |

---

## 4. Definition of Done commune

Chaque story technique est terminée quand :
- le code est écrit, typé, sans erreur de compilation ni de lint ;
- les tests unitaires de la story passent ;
- tous les tests existants passent ;
- les critères Gherkin de la user story sont vérifiés (test automatique ou vérification manuelle décrite) ;
- le README et la documentation concernée sont à jour ;
- `PROJET.md` est mis à jour.

La section « DoD spécifique » de chaque story s'ajoute à cette base.

---

## 5. Ordre de développement proposé

Du socle vers la surface : d'abord ce qui ne dépend pas de l'interface, pour pouvoir tester le moteur sans écran.

1. ST0 Socle
2. ST3 Catalogue
3. ST5 Modèle et YAML
4. ST7 Moteur : séquence
5. ST8 Parallèle
6. ST10 Conditions
7. ST11 Boucles
8. ST9 Arrêt
9. ST13 Étape Claude Code
10. ST12 Vérification des prérequis
11. ST14 Logs en direct
12. ST1 Canevas
13. ST2 Flèches
14. ST4 Paramètres
15. ST6 Lancement
16. ST15 Rapport
17. ST16 Historique

---

## 6. Stories techniques

### ST0 — Socle du projet
**User story :** aucune (préalable à toutes)
**Résumé :** créer l'application Electron + Angular en TypeScript, avec la structure du chapitre 2, le build, les tests et l'installeur Windows, en reprenant l'organisation de repolaunch.
**Tâches**
- [ ] Initialiser le dépôt, `package.json`, `tsconfig`, `.gitignore`
- [ ] Processus principal Electron minimal, fenêtre qui affiche l'interface
- [ ] Projet Angular dans `ui/`, build intégré au script `build`
- [ ] Pont IPC sécurisé (isolation du contexte, pas d'accès Node dans l'interface)
- [ ] Dossier `shared/` importable des deux côtés
- [ ] Scripts `dev`, `build`, `test`, `typecheck`, `dist`
- [ ] Vitest configuré, un test de démarrage
- [ ] `README.md` initial

**Choix :** mêmes outils que repolaunch (esbuild, Vitest, electron-builder).
**Impacts :** aucun sur l'existant (nouveau dépôt). Dépôt GitHub créé avec ses topics, dont `group-dev-tools` (règle permanente).
**Attention :** désactiver l'accès Node dans l'interface dès le départ ; limiter les canaux IPC.
**DoD spécifique :** l'application se lance en développement ; `npm run dist` produit un installeur.
**Estimation :** 2 jours

---

### ST1 — Canevas : placer, déplacer, supprimer des blocs (US1)
**Résumé :** composant Angular de canevas où l'on ajoute, déplace, renomme et supprime des blocs ; la suppression retire aussi les flèches liées.
**Tâches**
- [ ] Spike (0,5 jour) : comparer une bibliothèque de graphe pour Angular et un canevas SVG maison, choisir
- [ ] Modèle d'état de l'éditeur (blocs, positions) relié au modèle partagé
- [ ] Ajout depuis la palette, déplacement, renommage
- [ ] Suppression d'un bloc avec ses flèches
- [ ] Annuler / rétablir (si la bibliothèque le permet, sinon reporté)
- [ ] Tests du composant

**Choix :** bibliothèque de graphe pour limiter le code d'interaction ; décision documentée à l'issue du spike.
**Impacts :** dépend de ST0 et ST5 (modèle).
**Attention :** performance avec une vingtaine de blocs ; accessibilité clavier de base.
**DoD spécifique :** scénarios Gherkin d'US1 passés.
**Estimation :** 3 jours

### ST2 — Flèches entre blocs (US2)
**Résumé :** tracer, sélectionner et supprimer des liens ; un bloc peut avoir plusieurs sorties (parallèle).
**Tâches**
- [ ] Création d'un lien par glisser de la sortie vers l'entrée
- [ ] Refus des liens invalides (bloc vers lui-même, cycle non voulu)
- [ ] Suppression d'un lien
- [ ] Traduction des liens en dépendances (`needs`) dans le modèle
- [ ] Tests

**Choix :** les liens sont stockés comme `needs` côté modèle, pas comme dessin.
**Impacts :** dépend de ST1.
**Attention :** distinguer un cycle interdit d'une boucle voulue (ST11).
**DoD spécifique :** scénarios d'US2 passés.
**Estimation :** 2 jours

### ST3 — Catalogue d'outils et palette (US3)
**Résumé :** catalogue des projets Prim-Spowa proposés comme blocs, avec leur commande locale, et réglage du dossier des projets. Aucune commande libre.
**Tâches**
- [ ] Type `ToolDefinition` (id, nom, dossier, commande, paramètres, valeurs par défaut)
- [ ] Entrées pour specreview, tokenscope, testpilot-local, FlakeRadar, PRAtlas, Secu-Echo (commandes issues des `bin`), et agentgate selon la décision A1
- [ ] Réglage « dossier des projets » (A2) avec vérification que chaque projet existe
- [ ] Palette dans l'éditeur alimentée par le catalogue
- [ ] Tests (catalogue valide, outil inconnu refusé)

**Choix :** catalogue fermé, défini dans le code et non modifiable par l'utilisateur au MVP.
**Impacts :** **bloqué en partie par A1** (agentgate).
**Attention :** ne jamais construire une commande par concaténation de texte saisi.
**DoD spécifique :** scénarios d'US3 passés ; aucun champ de commande libre.
**Estimation :** 2 jours

### ST4 — Paramètres d'un bloc (US4)
**Résumé :** panneau de réglages généré à partir de la définition de l'outil, avec validation des valeurs.
**Tâches**
- [ ] Description des paramètres dans `ToolDefinition` (type, obligatoire, plage, défaut)
- [ ] Panneau de réglages dans l'interface, formulaire généré
- [ ] Validation et messages d'erreur ; bloc marqué incomplet
- [ ] Premier jeu minimal de paramètres par outil (A5)
- [ ] Tests

**Choix :** formulaire piloté par les données, pour ne pas coder un écran par outil.
**Impacts :** dépend de ST3.
**Attention :** valeurs passées aux processus comme arguments séparés, jamais interprétées par un shell.
**DoD spécifique :** scénarios d'US4 passés.
**Estimation :** 3 jours

### ST5 — Modèle de workflow et fichier YAML (US5)
**Résumé :** types du workflow, validation, lecture et écriture YAML, sauvegarde et ouverture depuis l'interface.
**Tâches**
- [ ] Types `Workflow`, `Step`, liens, conditions, boucles dans `shared/`
- [ ] Schéma et validation avec messages d'erreur précis (A5 pour le format final)
- [ ] Conversion modèle ↔ YAML, ordre des clés stable et lisible
- [ ] Enregistrement et ouverture dans le dossier de données de l'application
- [ ] Gestion d'un fichier invalide : erreur claire, rien n'est écrasé
- [ ] Test aller-retour (sauvegarde puis réouverture identique)

**Choix :** YAML en lecture sécurisée (pas de types personnalisés) ; un seul format de référence, le YAML (risque R5).
**Impacts :** base de tout ; format proposé au chapitre 2, à valider.
**Attention :** versionner le format (`version: 1`) pour permettre des évolutions.
**DoD spécifique :** scénarios d'US5 passés ; test aller-retour.
**Estimation :** 3 jours

### ST6 — Lancement d'un workflow d'un clic (US8)
**Résumé :** bouton « Lancer », choix du dossier cible, refus si le workflow est incomplet, démarrage du moteur.
**Tâches**
- [ ] Sélecteur de dossier cible
- [ ] Validation du workflow avant lancement (blocs incomplets signalés)
- [ ] Appel du moteur via IPC, retour de l'identifiant d'exécution
- [ ] État de l'interface pendant l'exécution
- [ ] Tests

**Choix :** le processus principal est le seul à exécuter ; l'interface ne fait que demander.
**Impacts :** dépend de ST5, ST7.
**Attention :** le dossier cible est le dossier de travail de toutes les étapes.
**DoD spécifique :** scénarios d'US8 passés.
**Estimation :** 3 jours

### ST7 — Moteur d'exécution : séquence (US9)
**Résumé :** cœur du moteur et du runner : état de chaque étape, démarrage quand les dépendances sont terminées, lancement de processus, code de sortie.
**Tâches**
- [ ] Graphe des étapes depuis `needs`, détection des cycles
- [ ] États : en attente, en cours, réussie, échouée, ignorée, arrêtée
- [ ] Runner : `spawn` sans shell, dossier de travail, variables d'environnement contrôlées
- [ ] Gestion des fichiers `.cmd` de Windows
- [ ] Événements d'état émis vers le reste de l'application
- [ ] Tests avec de faux outils (scripts qui réussissent, échouent, durent)

**Choix :** moteur sans dépendance à l'interface, testable seul.
**Impacts :** socle de ST8 à ST13.
**Attention :** Windows : commandes `.cmd`, codes de sortie, encodage de la console.
**DoD spécifique :** scénario d'US9 passé avec de faux outils.
**Estimation :** 3 jours

### ST8 — Moteur : étapes en parallèle (US10)
**Résumé :** démarrer ensemble toutes les étapes dont les dépendances sont satisfaites et n'attendre le groupe qu'à la jonction.
**Tâches**
- [ ] Démarrage simultané des étapes prêtes
- [ ] Jonction : une étape ne démarre que quand toutes ses dépendances sont terminées
- [ ] Limite de simultanéité réglable (valeur par défaut à définir)
- [ ] Tests (trois étapes parallèles puis une étape de jonction)

**Choix :** limite de simultanéité pour ne pas saturer la machine.
**Impacts :** dépend de ST7.
**Attention :** sorties mélangées : chaque étape garde son propre flux (ST14).
**DoD spécifique :** scénarios d'US10 passés.
**Estimation :** 1,5 jour

### ST9 — Arrêt d'un workflow en cours (US11)
**Résumé :** arrêter toutes les étapes en cours, y compris les processus enfants, et marquer l'exécution « arrêtée ».
**Tâches**
- [ ] Bouton « Arrêter » et commande IPC
- [ ] Arrêt des arbres de processus avec `tree-kill`
- [ ] Étapes en attente marquées « ignorées » ou « arrêtées »
- [ ] Tests avec un faux outil qui lance des enfants

**Choix :** `tree-kill`, déjà utilisé dans repolaunch.
**Impacts :** dépend de ST7.
**Attention :** Claude Code et ses enfants doivent aussi être arrêtés.
**DoD spécifique :** scénario d'US11 passé ; aucun processus orphelin après arrêt.
**Estimation :** 1,5 jour

### ST10 — Conditions réussite / échec (US12)
**Résumé :** chaque étape peut être conditionnée au résultat de ses dépendances ; sans suite prévue, un échec arrête le workflow.
**Tâches**
- [ ] Champ `when` : réussite (défaut), échec, toujours
- [ ] Étapes dont la condition n'est pas remplie marquées « ignorées »
- [ ] Comportement par défaut en cas d'échec sans suite
- [ ] Représentation de la condition dans l'éditeur (type de flèche ou réglage de l'étape)
- [ ] Tests

**Choix :** condition portée par l'étape suivante, pas par la flèche, pour garder le YAML simple.
**Impacts :** dépend de ST7 ; ajoute un champ au format (ST5).
**Attention :** cas de jonction avec des dépendances de résultats différents : règle à documenter.
**DoD spécifique :** scénarios d'US12 passés.
**Estimation :** 2 jours

### ST11 — Boucles avec limite (US13)
**Résumé :** répéter un groupe d'étapes jusqu'à une condition, avec un nombre maximal de répétitions.
**Tâches**
- [ ] Bloc `loop` : étapes contenues, condition d'arrêt, limite `max` (défaut 3, A4)
- [ ] Moteur : relancer le groupe tant que la condition n'est pas remplie et que la limite n'est pas atteinte
- [ ] Échec signalé quand la limite est atteinte
- [ ] Logs séparés par tour
- [ ] Représentation dans l'éditeur (bloc conteneur)
- [ ] Tests (réussite au 2e tour ; limite atteinte)

**Choix :** boucle représentée par un bloc conteneur plutôt que par un cycle dans les flèches, pour garder un graphe sans cycle.
**Impacts :** dépend de ST10 ; nouveau type dans le format YAML.
**Attention :** limite obligatoire, jamais de boucle sans fin.
**DoD spécifique :** scénarios d'US13 passés.
**Estimation :** 2,5 jours

### ST12 — Vérification des prérequis avant lancement (US14)
**Résumé :** avant de démarrer, vérifier que Claude Code et chaque projet utilisé sont disponibles et construits.
**Tâches**
- [ ] Vérification du dossier et de la commande de chaque outil utilisé
- [ ] Vérification de la présence de Claude Code
- [ ] Liste des éléments manquants affichée, lancement refusé
- [ ] Tests (outil absent, Claude Code absent, tout présent)

**Choix :** vérification sans exécuter les outils (présence seulement), pour rester rapide.
**Impacts :** dépend de ST3, ST6 ; **A1 et A2**.
**Attention :** distinguer « absent » et « présent mais non construit » (dossier `dist` absent).
**DoD spécifique :** scénarios d'US14 passés.
**Estimation :** 2 jours

### ST13 — Étape Claude Code (US15)
**Résumé :** adaptateur qui lance Claude Code en mode non interactif avec un prompt, dans le dossier cible, et récupère sortie et code de résultat.
**Tâches**
- [ ] Spike (0,5 jour) : options de lancement, sortie lisible, authentification, permissions (A3)
- [ ] Bloc « Claude Code » avec champ prompt dans l'éditeur
- [ ] Adaptateur : lancement via le runner, dossier de travail, sortie diffusée dans les logs
- [ ] Erreurs : Claude Code absent, non connecté, délai dépassé, avec messages clairs
- [ ] Délai maximal réglable par étape
- [ ] Tests avec un faux « claude »

**Choix :** réutiliser le runner de ST7 ; Claude Code traité comme un outil spécial du catalogue.
**Impacts :** dépend de ST7 ; **A3 doit être tranchée avant le développement**.
**Attention :** sécurité : Claude Code peut modifier des fichiers et lancer des commandes dans le dossier cible ; permissions les plus strictes possibles, jamais de contournement des demandes d'autorisation sans décision explicite. Coût en tokens à garder en tête.
**DoD spécifique :** scénarios d'US15 passés ; test d'un lancement réel documenté.
**Estimation :** 3 jours

### ST14 — Logs en direct par étape (US17)
**Résumé :** diffuser la sortie de chaque étape vers l'interface en temps réel et afficher l'état de chaque étape.
**Tâches**
- [ ] Flux de sortie par étape (sortie standard et erreur)
- [ ] Écriture sur disque au fil de l'eau (un fichier de log par étape)
- [ ] Canal IPC de diffusion, avec regroupement pour ne pas saturer l'interface
- [ ] Vue Angular : une zone de log par étape, état coloré
- [ ] Limite de taille affichée, avec lien vers le fichier complet
- [ ] Tests

**Choix :** le disque est la source de vérité ; l'interface n'affiche qu'une fenêtre.
**Impacts :** dépend de ST7 ; alimente ST15 et ST16.
**Attention :** sorties volumineuses ; codes de couleur de console à nettoyer ; encodage.
**DoD spécifique :** scénarios d'US17 passés, y compris avec trois étapes parallèles.
**Estimation :** 3 jours

### ST15 — Rapport d'exécution (US18)
**Résumé :** rapport généré à la fin de chaque exécution : étapes, résultats, durées, résultat global.
**Tâches**
- [ ] Structure du rapport (A4) et écriture en fin d'exécution (y compris arrêtée ou échouée)
- [ ] Vue Angular du rapport
- [ ] Tests

**Choix :** rapport en fichier JSON lisible par l'interface ; export en Markdown envisageable plus tard.
**Impacts :** dépend de ST14.
**Attention :** rapport écrit même en cas de plantage de l'application (écriture progressive).
**DoD spécifique :** scénario d'US18 passé.
**Estimation :** 1,5 jour

### ST16 — Historique des exécutions (US19)
**Résumé :** liste des exécutions passées et ouverture de leur rapport et de leurs logs.
**Tâches**
- [ ] Index des exécutions dans le dossier de données
- [ ] Vue liste (workflow, date, résultat global)
- [ ] Ouverture d'une exécution : rapport et logs
- [ ] Nettoyage des anciennes exécutions (règle à définir)
- [ ] Tests

**Choix :** un dossier par exécution ; pas de base de données au MVP.
**Impacts :** dépend de ST15.
**Attention :** croissance du volume de logs.
**DoD spécifique :** scénarios d'US19 passés.
**Estimation :** 2 jours

---

## 7. Récapitulatif des estimations

| Story | Jours | Story | Jours |
|---|---|---|---|
| ST0 | 2 | ST9 | 1,5 |
| ST1 | 3 | ST10 | 2 |
| ST2 | 2 | ST11 | 2,5 |
| ST3 | 2 | ST12 | 2 |
| ST4 | 3 | ST13 | 3 |
| ST5 | 3 | ST14 | 3 |
| ST6 | 3 | ST15 | 1,5 |
| ST7 | 3 | ST16 | 2 |
| ST8 | 1,5 | **Total** | **40** |

Estimation indicative pour une personne, à affiner en réunion d'affinage. Les points A1, A3 et le spike de l'éditeur sont les principales sources d'écart.
