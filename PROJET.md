# Claudios

Logiciel Windows de bureau pour créer des workflows qui enchaînent les projets Prim-Spowa et Claude Code, et les lancer en local.

## Étape en cours

**Livré** (étape 7). Étapes 1 à 6 faites : besoin, cahier des charges, user stories, stories techniques, développement (MVP + stories après MVP), documentation (`docs/06-documentation.md`).

## Décisions validées

- Nom : Claudios ; usage personnel uniquement.
- Application Windows de bureau (comme repolaunch).
- Éditeur visuel qui enregistre en fichier YAML.
- Outils : seulement les projets Prim-Spowa.
- Claude Code : étape d'un workflow (avec prompt) et génération d'un workflow à partir d'une description.
- Lancement local, au clic.
- Logique : séquence, parallèle, conditions et boucles.
- Suivi : logs en direct, rapport par exécution, historique.
- Dépôt GitHub : topics obligatoires à la création, groupe proposé `group-dev-tools`.
- Stack : Electron + Angular + TypeScript, YAML, Vitest (comme repolaunch).
- A1 : fait — commande `dist/cli.cjs` ajoutée à agentgate (PR Prim-Spowa/agentgate#9, branche `feat/cli-claudios`, 54 tests). À fusionner, puis `npm run build` dans AgentGate pour que le bloc soit « prêt ».
- A2 : le dossier des projets est un réglage saisi par l'utilisateur.
- A3 : Claude Code lancé en mode non interactif avec les permissions les plus strictes qui permettent la tâche ; vérifié par un petit test.

## Hypothèses à valider

- Windows uniquement.
- Claude Code installé sur la machine.
- Pile technique réutilisable depuis repolaunch (à confirmer à l'étape stack).
- Critères de succès listés dans `docs/01-besoin.md`.

## Avancement des stories
- ST0 socle : fait (Electron + Angular 22 + Vitest, build et tests verts ; Electron non lancé ici, pas d'écran).

- ST3 catalogue : fait côté logique (catalogue fermé, construction d'arguments sans shell, réglage dossier des projets, vérification, IPC). Palette faite ; agentgate disponible via sa nouvelle commande (A1).

- ST5 modèle + YAML : fait (types, validation avec chemins précis, lecture sûre, écriture lisible, aller-retour testé, stockage atomique, IPC). Format v1 implémenté tel que proposé (A5 : `loop.max` 1 à 20, défaut 3). Reste : ouverture/enregistrement dans l'interface (avec ST1).

- ST7 à ST11 moteur : fait (séquence, parallèle avec limite 3 par défaut, arrêt avec `tree-kill` sans orphelin testé, conditions `when`, boucles bornées, runner sans shell, gestion `.cmd` Windows testée par simulation, gestionnaire d'exécution + IPC). Non testé sur Windows réel (sandbox Linux).
- Règles du moteur décidées (à relire dans la documentation) : échec non géré = aucune étape suivante en `when: failure` → workflow interrompu, étapes `always` exécutées quand même, statut « échoué » ; un tour de boucle est en échec si une étape du groupe a échoué (même corrigée par une étape `failure`) ; limite de boucle atteinte = boucle en échec.
- Point ouvert : dossier de travail des outils (ex. PRAtlas s'exécute « depuis la racine du dépôt analysé »). Aujourd'hui : dossier du projet outil, sauf paramètres `--repo`. Proposition : champ `workdir` optionnel dans le YAML ou choisi au lancement (ST6).

- ST13 Claude Code : fait avec un faux `claude` (permissions `dontAsk` + liste d'outils explicite, lecture seule par défaut, consigne sur l'entrée standard, délai et budget par bloc, erreurs claires). **Spike réel : les options et la sortie `stream-json` sont validées (v2.1.337), mais le conteneur n'est pas connecté à un compte Claude : un vrai lancement complet reste à faire sur ton poste.**
- ST12 prérequis : fait (projet absent / non compilé / dossier non réglé / Node / Claude Code / agentgate), lancement refusé avec la liste.

- ST14 à ST16 côté disque et IPC : fait (journal `runs/<id>/` avec logs par étape et par tour de boucle, nettoyage des couleurs, limite 5 Mo par log, rapport progressif puis final, statut « interrompu » après plantage, historique, purge au-delà de 50 exécutions, regroupement des sorties vers l'interface). Reste : les vues Angular.

## Interface (ST1/ST2/ST4/ST6 + logs, rapport, historique, réglages)

- Faite : éditeur visuel (palette, blocs, flèches par glisser, boucles, panneau de paramètres, annuler/rétablir), vue Exécution (états, sortie en direct, arrêt), rapport, Historique, Réglages. Build Angular OK, parcours navigateur vérifié.

## Après le MVP (fait)

- US7 gérer les workflows : onglet « Workflows » (ouvrir, renommer, dupliquer « nom (copie) », afficher le fichier, supprimer avec confirmation). Tests : `test/workflow-manage.test.ts`.
- US6 modifier à la main : onglet « YAML » (texte du workflow, erreurs avec numéro de ligne, rien appliqué si invalide, annulable) ; un fichier modifié hors de l'application est relu à l'ouverture, une erreur indique la ligne et le fichier n'est pas touché.
- US16 générer par description : Claude Code non interactif (mêmes permissions strictes, dossier temporaire vide, 0,5 USD, 2 min), réponse YAML validée comme un fichier ; outil inexistant signalé (jamais inventé) ; brouillon ouvert non enregistré. Tests avec un faux `claude` : `test/generate.test.ts`.
- Tests Angular : 12 (workspace, vue YAML, onglet Workflows).

## Non vérifié

- Lancement réel dans Electron (pas d'écran), chemin Windows `.cmd` (simulé), run Claude Code réel et génération réelle (conteneur non connecté à Claude).

## Prochaines actions

1. Sur ta machine Windows : `npm install`, `npm start`, premier lancement réel (Electron, `.cmd`, Claude Code).
2. Fusionner la PR agentgate #9 puis compiler AgentGate.
3. Créer le dépôt GitHub de Claudios avec les topics (dont `group-dev-tools`).
