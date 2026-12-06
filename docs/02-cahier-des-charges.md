# Claudios — Cahier des charges

Étape 2 du pipeline. Source : `docs/01-besoin.md` (validé). Les points absents de la synthèse sont indiqués « à préciser ».

## 1. Contexte et enjeux

Ali (développeur web, Angular / Spring Boot) a 11 projets sur GitHub (compte Prim-Spowa). Plusieurs forment une chaîne d'outils : specreview, tokenscope, testpilot-local, FlakeRadar, PRAtlas, agentgate, Secu-Echo. Aujourd'hui, les enchaîner se fait à la main. Le workflow imaginé (spécification, développement avec Claude Code, tests, puis trois contrôles en parallèle sur la pull request) n'existe qu'en schéma.

Claudios est un logiciel Windows de bureau, à usage personnel, qui permet de créer ces workflows et de les lancer en local, avec Claude Code comme maillon.

## 2. Objectifs du projet

| Réf. | Objectif | Mesure |
|---|---|---|
| O1 | Décrire un workflow sans l'écrire à la main | Le workflow du schéma se crée dans l'éditeur visuel |
| O2 | Garder le workflow lisible et modifiable | L'éditeur enregistre un fichier YAML relisible à la main |
| O3 | Lancer un workflow d'un clic | Un bouton lance toutes les étapes en local |
| O4 | Intégrer Claude Code | Une étape Claude Code s'exécute avec un prompt ; un workflow peut être généré depuis une description |
| O5 | Voir ce qui se passe | Logs en direct par étape, rapport par exécution, historique |

## 3. Périmètre fonctionnel

**Inclus**
- Application Windows de bureau.
- Éditeur visuel (blocs et flèches) qui enregistre en YAML.
- Blocs d'outils : uniquement les projets Prim-Spowa.
- Étape Claude Code avec prompt.
- Génération d'un workflow par Claude Code à partir d'une description.
- Étapes en séquence, en parallèle, avec conditions et boucles.
- Lancement local, au clic.
- Console de logs en direct, rapport final, historique des exécutions.

**Exclu**
- Commandes libres et outils extérieurs aux projets Prim-Spowa.
- Déclenchement automatique ou planifié.
- Exécution sur GitHub Actions.
- Plusieurs utilisateurs, comptes, partage, publication.
- Claude Code qui déclenche les workflows (serveur MCP).
- macOS et Linux.

## 4. Description détaillée des fonctionnalités

**F1 — Éditeur visuel.** L'utilisateur place des blocs sur un canevas et les relie par des flèches. Chaque bloc a un nom, un outil et ses réglages. Un workflow s'ouvre, s'enregistre et se renomme.

**F2 — Fichier YAML.** Chaque workflow est enregistré dans un fichier YAML. L'éditeur lit et écrit ce fichier. Une modification faite à la main dans le fichier s'affiche dans l'éditeur à la réouverture. Format exact : à préciser.

**F3 — Blocs d'outils.** La palette propose les projets Prim-Spowa, dont specreview, tokenscope, testpilot-local, FlakeRadar, PRAtlas, agentgate, Secu-Echo. Liste exacte et réglages de chacun : à préciser.

**F4 — Étape Claude Code.** Un bloc lance Claude Code avec un prompt saisi par l'utilisateur et récupère son résultat. Mode de lancement exact : à préciser.

**F5 — Génération par Claude Code.** L'utilisateur décrit un workflow en langage naturel. Claude Code produit le fichier YAML et l'éditeur l'affiche pour relecture avant enregistrement.

**F6 — Logique d'exécution.**
- Séquence : une étape démarre quand la précédente est terminée.
- Parallèle : plusieurs étapes démarrent ensemble et le workflow continue quand toutes sont terminées.
- Condition : une étape dépend du résultat d'une autre (réussite ou échec).
- Boucle : une étape ou un groupe d'étapes se relance selon une condition. Limite de répétitions : à préciser.

**F7 — Lancement.** Un bouton lance le workflow en local sur un dépôt ou un dossier choisi. Un workflow en cours peut être arrêté. Gestion des erreurs d'une étape : à préciser.

**F8 — Suivi.** Console de logs en direct par étape ; rapport final par exécution (étapes, durée, résultat) ; historique des exécutions consultable.

## 5. Contraintes techniques, réglementaires, de sécurité

- **Plateforme :** Windows, application de bureau.
- **Exécution :** locale uniquement.
- **Prérequis :** Claude Code installé et utilisable depuis la machine ; projets Prim-Spowa disponibles en local.
- **Cohérence avec l'existant :** même esprit que repolaunch. Réutiliser sa pile technique est possible ; choix à faire à l'étape stack.
- **Réglementaire :** aucune contrainte (usage personnel).
- **Sécurité :** à préciser. Point de vigilance : les étapes exécutent des commandes et Claude Code sur la machine de l'utilisateur.
- **Dépôt GitHub :** topics obligatoires à la création, dont un topic de groupe. Groupe proposé : `group-dev-tools`.

## 6. Contraintes de délai et jalons

Aucun délai ni budget exprimé : à préciser. Jalons proposés, qui suivent le pipeline : besoin, cahier des charges, user stories avec MVP, stack et stories techniques, développement du MVP, documentation.

## 7. Parties prenantes et rôles

- **Ali :** seul utilisateur, décideur et valideur à chaque étape.
- **Claude :** rédaction et développement, selon le pipeline.

## 8. Critères de réception et de succès

- Le workflow du schéma se recrée dans l'éditeur, s'enregistre en YAML et se lance d'un clic sur un dépôt de test.
- Les étapes parallèles s'exécutent en même temps, avec leurs logs en direct, étape par étape.
- Une étape Claude Code s'exécute avec son prompt et son résultat apparaît dans les logs.
- Une condition relance une étape après un échec.
- Une description en langage naturel produit un workflow valide, ouvert dans l'éditeur.
- Chaque exécution laisse un rapport consultable dans l'historique.

Ces critères sont des hypothèses de l'étape 1, validées avec la synthèse.

## 9. Risques identifiés

| Réf. | Risque | Piste |
|---|---|---|
| R1 | Lancer Claude Code en automatique peut échouer ou coûter des tokens (authentification, durée, sortie difficile à lire) | À préciser à l'étape stack |
| R2 | Les outils Prim-Spowa ont des façons de se lancer différentes (CLI, GitHub Actions) ; certains sont conçus pour tourner sur GitHub | Lister pour chaque outil comment il se lance en local |
| R3 | Boucles sans fin | Limite de répétitions (F6) |
| R4 | Étapes qui exécutent des commandes sur la machine | Réglages de sécurité à préciser |
| R5 | Éditeur visuel et YAML qui divergent | Un seul format de référence, le YAML |
| R6 | Périmètre large pour un MVP | Découpage Must / Should aux user stories |
