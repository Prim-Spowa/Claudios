# Claudios — User stories

Étape 3 du pipeline. Source : `docs/02-cahier-des-charges.md` (validé). Rôle unique : **utilisateur** (Ali).

## Périmètre MVP proposé

- **Must** : US1, US2, US3, US4, US5, US8, US9, US10, US15, US17.
- **Should inclus dans le MVP** : US11, US12, US13, US14, US18, US19.
- **Après le MVP** : US6 (Should), US16 (Should), US7 (Could).
- **Won't have** : commandes libres, déclenchement automatique ou planifié, exécution sur GitHub Actions, plusieurs utilisateurs, Claude Code qui déclenche les workflows, macOS et Linux.

Remarque : la génération d'un workflow par description (US16) fait partie des critères de succès du cahier des charges, mais je la place après le MVP pour garder un premier lot réalisable. À valider.

---

## Epic 1 — Création des workflows

### US1 — Placer des blocs sur le canevas
**En tant qu'** utilisateur
**Je veux** placer des blocs sur un canevas et les déplacer
**Afin de** dessiner un workflow comme sur un schéma

*Critères d'acceptation*
```gherkin
Scénario : Ajouter un bloc
  Étant donné un workflow ouvert et vide
  Quand j'ajoute un bloc sur le canevas
  Alors le bloc apparaît à l'endroit choisi avec un nom modifiable

Scénario : Supprimer un bloc
  Étant donné un workflow avec trois blocs
  Quand je supprime un bloc
  Alors il disparaît du canevas ainsi que ses flèches
```
**Priorité** : Must have · **Dépendances** : aucune

### US2 — Relier les blocs par des flèches
**En tant qu'** utilisateur
**Je veux** relier des blocs par des flèches
**Afin de** définir l'ordre dans lequel les étapes s'enchaînent

*Critères d'acceptation*
```gherkin
Scénario : Relier deux blocs
  Étant donné deux blocs sur le canevas
  Quand je trace une flèche du premier vers le second
  Alors le second bloc est marqué comme suivant le premier

Scénario : Plusieurs flèches depuis un bloc
  Étant donné un bloc relié à trois autres blocs
  Alors ces trois blocs sont marqués comme pouvant démarrer ensemble après lui
```
**Priorité** : Must have · **Dépendances** : US1

### US3 — Choisir un outil Prim-Spowa pour un bloc
**En tant qu'** utilisateur
**Je veux** choisir, pour chaque bloc, un de mes projets (specreview, tokenscope, testpilot-local, FlakeRadar, PRAtlas, agentgate, Secu-Echo)
**Afin de** composer mon workflow avec mes propres outils

*Critères d'acceptation*
```gherkin
Scénario : Choisir un outil
  Étant donné un bloc sans outil
  Quand je le configure
  Alors je vois la liste de mes projets Prim-Spowa et je peux en choisir un

Scénario : Pas de commande libre
  Quand je configure un bloc
  Alors aucun champ ne permet de saisir une commande quelconque
```
**Priorité** : Must have · **Dépendances** : US1

### US4 — Régler les paramètres d'un bloc
**En tant qu'** utilisateur
**Je veux** renseigner les paramètres de l'outil choisi
**Afin de** adapter chaque étape à mon dépôt

*Critères d'acceptation*
```gherkin
Scénario : Renseigner un paramètre
  Étant donné un bloc avec l'outil FlakeRadar
  Quand je saisis le nombre de répétitions
  Alors la valeur est conservée avec le bloc

Scénario : Paramètre invalide
  Quand je saisis une valeur invalide
  Alors un message m'explique l'erreur et le bloc est marqué incomplet
```
**Priorité** : Must have · **Dépendances** : US3 · À préciser : la liste des paramètres de chaque outil.

### US5 — Enregistrer et rouvrir un workflow dans un fichier lisible
**En tant qu'** utilisateur
**Je veux** enregistrer mon workflow dans un fichier YAML et le rouvrir plus tard
**Afin de** le retrouver tel que je l'ai laissé et pouvoir le relire

*Critères d'acceptation*
```gherkin
Scénario : Enregistrer puis rouvrir
  Étant donné un workflow de cinq blocs reliés
  Quand je l'enregistre puis je le rouvre
  Alors je retrouve les mêmes blocs, flèches et réglages

Scénario : Fichier lisible
  Quand j'ouvre le fichier enregistré dans un éditeur de texte
  Alors je peux lire les étapes et leur ordre
```
**Priorité** : Must have · **Dépendances** : US2, US4

### US6 — Modifier le fichier à la main
**En tant qu'** utilisateur
**Je veux** modifier le fichier YAML dans un éditeur de texte
**Afin de** corriger un workflow sans passer par le canevas

*Critères d'acceptation*
```gherkin
Scénario : Modification à la main
  Étant donné un workflow enregistré
  Quand je change le nom d'une étape dans le fichier puis je rouvre le workflow
  Alors l'éditeur affiche le nouveau nom

Scénario : Fichier invalide
  Quand le fichier contient une erreur
  Alors l'éditeur m'indique la ligne concernée et n'efface rien
```
**Priorité** : Should have (après le MVP) · **Dépendances** : US5

### US7 — Gérer mes workflows
**En tant qu'** utilisateur
**Je veux** renommer, dupliquer et supprimer mes workflows
**Afin de** garder ma liste en ordre

*Critères d'acceptation*
```gherkin
Scénario : Dupliquer
  Étant donné un workflow enregistré
  Quand je le duplique
  Alors une copie portant un nouveau nom apparaît dans ma liste

Scénario : Supprimer avec confirmation
  Quand je supprime un workflow
  Alors une confirmation est demandée avant la suppression
```
**Priorité** : Could have (après le MVP) · **Dépendances** : US5

---

## Epic 2 — Exécution

### US8 — Lancer un workflow d'un clic
**En tant qu'** utilisateur
**Je veux** lancer un workflow sur un dossier ou un dépôt que je choisis
**Afin de** exécuter mes outils sans rien taper

*Critères d'acceptation*
```gherkin
Scénario : Lancement
  Étant donné un workflow valide et un dossier choisi
  Quand je clique sur « Lancer »
  Alors la première étape démarre sur ce dossier

Scénario : Workflow incomplet
  Étant donné un bloc incomplet
  Quand je clique sur « Lancer »
  Alors le lancement est refusé et le bloc concerné est signalé
```
**Priorité** : Must have · **Dépendances** : US5

### US9 — Enchaîner des étapes en séquence
**En tant qu'** utilisateur
**Je veux** qu'une étape démarre quand la précédente est terminée
**Afin de** respecter l'ordre de mon workflow

*Critères d'acceptation*
```gherkin
Scénario : Ordre respecté
  Étant donné deux étapes reliées A puis B
  Quand je lance le workflow
  Alors B ne démarre qu'après la fin de A
```
**Priorité** : Must have · **Dépendances** : US8

### US10 — Lancer des étapes en parallèle
**En tant qu'** utilisateur
**Je veux** que plusieurs étapes démarrent ensemble
**Afin de** lancer PRAtlas, agentgate et Secu-Echo en même temps

*Critères d'acceptation*
```gherkin
Scénario : Démarrage simultané
  Étant donné trois étapes reliées à la même étape précédente
  Quand l'étape précédente se termine
  Alors les trois étapes démarrent ensemble

Scénario : Reprise après le groupe
  Étant donné une étape placée après ces trois étapes
  Alors elle ne démarre que quand les trois sont terminées
```
**Priorité** : Must have · **Dépendances** : US9

### US11 — Arrêter un workflow en cours
**En tant qu'** utilisateur
**Je veux** arrêter un workflow en cours
**Afin de** reprendre la main en cas de problème ou de boucle trop longue

*Critères d'acceptation*
```gherkin
Scénario : Arrêt
  Étant donné un workflow en cours d'exécution
  Quand je clique sur « Arrêter »
  Alors toutes les étapes en cours s'arrêtent et l'exécution est marquée « arrêtée »
```
**Priorité** : Should have (MVP) · **Dépendances** : US8

### US12 — Choisir la suite selon le résultat d'une étape
**En tant qu'** utilisateur
**Je veux** définir une suite différente selon la réussite ou l'échec d'une étape
**Afin de** réagir quand quelque chose échoue

*Critères d'acceptation*
```gherkin
Scénario : Suite en cas d'échec
  Étant donné une étape de tests reliée à une étape « En cas d'échec »
  Quand les tests échouent
  Alors l'étape « En cas d'échec » démarre et l'étape « En cas de réussite » est ignorée

Scénario : Échec sans suite prévue
  Quand une étape échoue et qu'aucune suite n'est prévue
  Alors le workflow s'arrête et l'échec est signalé
```
**Priorité** : Should have (MVP) · **Dépendances** : US9

### US13 — Répéter une étape avec une limite
**En tant qu'** utilisateur
**Je veux** relancer une étape ou un groupe d'étapes selon une condition, avec un nombre maximal de répétitions
**Afin de** relancer Claude Code tant que les tests échouent, sans boucle infinie

*Critères d'acceptation*
```gherkin
Scénario : Répétition jusqu'à réussite
  Étant donné une boucle limitée à 3 répétitions
  Quand les tests réussissent à la deuxième tentative
  Alors la boucle s'arrête et le workflow continue

Scénario : Limite atteinte
  Quand les tests échouent à chaque tentative
  Alors la boucle s'arrête après 3 répétitions et l'échec est signalé
```
**Priorité** : Should have (MVP) · **Dépendances** : US12 · À préciser : valeur par défaut de la limite.

### US14 — Être prévenu qu'un outil ou Claude Code est introuvable
**En tant qu'** utilisateur
**Je veux** être prévenu avant le lancement si un outil ou Claude Code n'est pas disponible sur ma machine
**Afin de** ne pas découvrir le problème au milieu de l'exécution

*Critères d'acceptation*
```gherkin
Scénario : Outil manquant
  Étant donné un workflow qui utilise un projet absent de ma machine
  Quand je clique sur « Lancer »
  Alors la liste des éléments manquants s'affiche et rien ne démarre

Scénario : Tout est présent
  Quand tous les éléments sont disponibles
  Alors le workflow démarre normalement
```
**Priorité** : Should have (MVP) · **Dépendances** : US8

---

## Epic 3 — Claude Code

### US15 — Ajouter une étape Claude Code avec un prompt
**En tant qu'** utilisateur
**Je veux** ajouter une étape qui lance Claude Code avec un prompt que j'écris
**Afin de** faire travailler Claude Code au milieu de mon workflow

*Critères d'acceptation*
```gherkin
Scénario : Lancer Claude Code
  Étant donné un bloc Claude Code avec le prompt « Corrige les tests qui échouent »
  Quand l'étape s'exécute
  Alors Claude Code reçoit ce prompt sur le dossier choisi

Scénario : Résultat visible
  Quand Claude Code a terminé
  Alors son résultat apparaît dans les logs de l'étape et l'étape est marquée réussie ou échouée

Scénario : Claude Code indisponible
  Quand Claude Code ne peut pas démarrer
  Alors l'étape échoue avec un message qui explique pourquoi
```
**Priorité** : Must have · **Dépendances** : US4, US8 · À préciser : mode de lancement et gestion des erreurs.

### US16 — Générer un workflow à partir d'une description
**En tant qu'** utilisateur
**Je veux** décrire un workflow en quelques phrases et obtenir un brouillon
**Afin de** gagner du temps sur la création

*Critères d'acceptation*
```gherkin
Scénario : Génération
  Étant donné la description « specreview puis tests puis les trois contrôles de PR en parallèle »
  Quand je demande la génération
  Alors un workflow valide s'ouvre dans l'éditeur

Scénario : Relecture avant enregistrement
  Quand le brouillon est généré
  Alors il n'est enregistré que si je le valide

Scénario : Description impossible
  Quand la description cite un outil qui n'existe pas
  Alors le brouillon le signale au lieu de l'inventer
```
**Priorité** : Should have (après le MVP) · **Dépendances** : US5, US15

---

## Epic 4 — Suivi

### US17 — Voir les logs en direct, étape par étape
**En tant qu'** utilisateur
**Je veux** voir en direct ce que chaque étape affiche
**Afin de** suivre l'avancement et comprendre un problème

*Critères d'acceptation*
```gherkin
Scénario : Logs séparés par étape
  Étant donné un workflow en cours avec trois étapes parallèles
  Alors je vois les logs de chaque étape séparément, mis à jour en direct

Scénario : État des étapes
  Alors chaque étape affiche son état : en attente, en cours, réussie, échouée ou ignorée
```
**Priorité** : Must have · **Dépendances** : US8

### US18 — Consulter un rapport après chaque exécution
**En tant qu'** utilisateur
**Je veux** un rapport à la fin de chaque exécution
**Afin de** voir d'un coup d'œil ce qui a réussi, échoué et combien de temps cela a pris

*Critères d'acceptation*
```gherkin
Scénario : Rapport final
  Étant donné une exécution terminée
  Alors un rapport liste chaque étape avec son résultat et sa durée, et indique le résultat global
```
**Priorité** : Should have (MVP) · **Dépendances** : US17

### US19 — Retrouver l'historique des exécutions
**En tant qu'** utilisateur
**Je veux** retrouver mes exécutions passées
**Afin de** comparer et relire d'anciens résultats

*Critères d'acceptation*
```gherkin
Scénario : Historique
  Étant donné plusieurs exécutions passées
  Alors je vois la liste avec le workflow, la date et le résultat global

Scénario : Ouvrir un ancien rapport
  Quand je sélectionne une exécution
  Alors je vois son rapport et ses logs
```
**Priorité** : Should have (MVP) · **Dépendances** : US18
