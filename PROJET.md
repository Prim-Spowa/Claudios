# Claudios

Logiciel Windows de bureau pour créer des workflows qui enchaînent les projets Prim-Spowa et Claude Code, et les lancer en local.

## Étape en cours

Étapes 1 à 4 validées (`docs/01-besoin.md` à `04-stories-techniques.md`). Étape 5 en cours : développement des stories techniques dans l'ordre de `docs/04-stories-techniques.md` §5.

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
- A1 : ajouter une commande en ligne au projet agentgate (modification du dépôt agentgate, à faire sur une branche).
- A2 : le dossier des projets est un réglage saisi par l'utilisateur.
- A3 : Claude Code lancé en mode non interactif avec les permissions les plus strictes qui permettent la tâche ; vérifié par un petit test.

## Hypothèses à valider

- Windows uniquement.
- Claude Code installé sur la machine.
- Pile technique réutilisable depuis repolaunch (à confirmer à l'étape stack).
- Critères de succès listés dans `docs/01-besoin.md`.

## Avancement des stories
- ST0 socle : fait (Electron + Angular 22 + Vitest, build et tests verts ; Electron non lancé ici, pas d'écran).

- ST3 catalogue : fait côté logique (catalogue fermé, construction d'arguments sans shell, réglage dossier des projets, vérification, IPC). Reste : palette dans l'éditeur (avec ST1) et commande CLI d'agentgate (A1, branche sur Prim-Spowa/agentgate, à faire ; agentgate est « indisponible » en attendant).

- ST5 modèle + YAML : fait (types, validation avec chemins précis, lecture sûre, écriture lisible, aller-retour testé, stockage atomique, IPC). Format v1 implémenté tel que proposé (A5 : `loop.max` 1 à 20, défaut 3). Reste : ouverture/enregistrement dans l'interface (avec ST1).

- ST7 à ST11 moteur : fait (séquence, parallèle avec limite 3 par défaut, arrêt avec `tree-kill` sans orphelin testé, conditions `when`, boucles bornées, runner sans shell, gestion `.cmd` Windows testée par simulation, gestionnaire d'exécution + IPC). Non testé sur Windows réel (sandbox Linux).
- Règles du moteur décidées (à relire dans la documentation) : échec non géré = aucune étape suivante en `when: failure` → workflow interrompu, étapes `always` exécutées quand même, statut « échoué » ; un tour de boucle est en échec si une étape du groupe a échoué (même corrigée par une étape `failure`) ; limite de boucle atteinte = boucle en échec.
- Point ouvert : dossier de travail des outils (ex. PRAtlas s'exécute « depuis la racine du dépôt analysé »). Aujourd'hui : dossier du projet outil, sauf paramètres `--repo`. Proposition : champ `workdir` optionnel dans le YAML ou choisi au lancement (ST6).

- ST13 Claude Code : fait avec un faux `claude` (permissions `dontAsk` + liste d'outils explicite, lecture seule par défaut, consigne sur l'entrée standard, délai et budget par bloc, erreurs claires). **Spike réel : les options et la sortie `stream-json` sont validées (v2.1.337), mais le conteneur n'est pas connecté à un compte Claude : un vrai lancement complet reste à faire sur ton poste.**
- ST12 prérequis : fait (projet absent / non compilé / dossier non réglé / Node / Claude Code / agentgate), lancement refusé avec la liste.

- ST14 à ST16 côté disque et IPC : fait (journal `runs/<id>/` avec logs par étape et par tour de boucle, nettoyage des couleurs, limite 5 Mo par log, rapport progressif puis final, statut « interrompu » après plantage, historique, purge au-delà de 50 exécutions, regroupement des sorties vers l'interface). Reste : les vues Angular.

## Interface (ST1/ST2/ST4/ST6 + logs, rapport, historique, réglages)

- Faite : éditeur visuel (palette, blocs, flèches par glisser, boucles, panneau de paramètres, annuler/rétablir), vue Exécution (états, sortie en direct, arrêt), rapport, Historique, Réglages. Build Angular OK, parcours navigateur vérifié (3 blocs, 2 flèches, 0 erreur console).
- Non vérifié ici : lancement réel dans Electron (pas d'écran), chemin Windows `.cmd` (simulé), run Claude Code réel (conteneur non connecté). Tests Angular à ajouter. A1 (CLI agentgate) toujours en attente.

## Prochaines actions

1. ✋ STOP démo MVP.
2. Documentation (étape 6) puis livraison (étape 7).
