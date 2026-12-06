# Claudios — Synthèse du besoin

Étape 1 du pipeline (recueil du besoin). Les points marqués **[Hypothèse]** sont à valider.

## Synthèse du besoin

- **Contexte :** Ali (développeur web, Angular / Spring Boot) a 11 projets sur GitHub (compte Prim-Spowa) qui forment une chaîne d'outils : specreview, tokenscope, testpilot-local, FlakeRadar, PRAtlas, agentgate, Secu-Echo, repolaunch, etc. Aujourd'hui, les enchaîner se fait à la main. Le workflow imaginé en conversation (spec → développement avec Claude Code → tests → pull request avec trois contrôles en parallèle) n'existe qu'en schéma.
- **Objectif métier :** créer et lancer des workflows qui enchaînent ces outils, avec Claude Code comme maillon, sans tout piloter à la main.
- **Utilisateurs cibles :** Ali seul, usage personnel uniquement, sur sa machine Windows **[Hypothèse : Windows, comme repolaunch]**.
- **Nom du projet :** Claudios.
- **Forme :** application Windows de bureau, comme repolaunch.

### Fonctionnalités attendues

1. **Éditeur visuel de workflow** : blocs reliés par des flèches, comme le schéma de la conversation.
2. **Fichier de workflow en YAML** : l'éditeur visuel enregistre dans ce fichier, qui reste lisible et modifiable à la main.
3. **Blocs d'outils** : seuls les projets Prim-Spowa sont proposés comme outils (pas de commande libre).
4. **Étape Claude Code** : Claude Code est lancé comme une étape du workflow, avec un prompt.
5. **Génération par Claude Code** : à partir d'une description en langage naturel, Claude Code génère un workflow que l'éditeur affiche.
6. **Logique du workflow** : étapes en séquence, étapes parallèles (comme PRAtlas + agentgate + Secu-Echo), conditions et boucles (par exemple « si les tests échouent, relancer Claude Code »).
7. **Lancement en local, au clic** : bouton de lancement dans l'application.
8. **Suivi d'exécution** : console de logs en direct par étape, rapport final par exécution, historique des exécutions.

### Contraintes

- **Techniques :** application Windows ; exécution en local ; Claude Code doit être installé et utilisable depuis la machine **[Hypothèse]**.
- **Cohérence avec l'existant :** même esprit que repolaunch (application de bureau). Réutiliser sa pile technique est possible, à confirmer à l'étape stack **[Hypothèse]**.
- **Délais et budget :** aucun exprimé.
- **Légales :** aucune (usage personnel).
- **Dépôt GitHub :** à la création, topics obligatoires, dont un topic de groupe. Groupe proposé : `group-dev-tools`.

### Périmètre exclu

- Commandes libres ou outils extérieurs aux projets Prim-Spowa.
- Déclenchement automatique ou planifié (sur push, PR, horaire).
- Exécution sur GitHub Actions.
- Plusieurs utilisateurs, comptes, partage ou publication.
- Claude Code qui déclenche les workflows (serveur MCP) : non retenu pour l'instant.
- macOS et Linux **[Hypothèse]**.

### Critères de succès

**[Hypothèse]**, à valider :

- Ali recrée le workflow du schéma dans l'éditeur, l'enregistre en YAML et le lance d'un clic sur un dépôt de test.
- Les étapes parallèles s'exécutent en même temps et leurs logs s'affichent en direct, étape par étape.
- Une étape Claude Code s'exécute avec son prompt et son résultat apparaît dans les logs.
- Une condition relance bien une étape après un échec.
- Une description en langage naturel produit un workflow valide ouvert dans l'éditeur.
- Chaque exécution laisse un rapport consultable dans l'historique.

## Questions encore ouvertes

Aucune question bloquante. À trancher plus tard : pile technique (étape 4), format exact du YAML (étape 2), gestion des erreurs d'une étape Claude Code (étape 2).
