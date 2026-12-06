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

## Prochaines actions

1. ST7 à ST11 (moteur), ST13/ST12, ST14 à ST16, puis l'interface (ST1, ST2, ST4, ST6).
3. ✋ STOP démo MVP, puis documentation (étape 6) et livraison (étape 7).
