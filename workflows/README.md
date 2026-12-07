# Workflows d'exemple

À copier dans le dossier des workflows de Claudios (ou à ouvrir via l'onglet YAML). Chemins relatifs au **dossier cible** choisi au lancement (`docs/spec.md`, `reports/junit.xml`…) : adapte-les à ton projet.

| Fichier | Étapes | Rôle |
|---|---|---|
| `chaine-complete.yaml` | 7 | Spec → développement Claude Code → tests instables → risque de PR + AgentGate en parallèle → correction si échec |
| `controle-pr.yaml` | 2 | PRAtlas et AgentGate en parallèle |
| `spec-solide.yaml` | 2 | Lint de la spec ; Claude Code la corrige si bloquant |
| `tests-fiables.yaml` | 2 | FlakeRadar ; analyse par Claude Code (lecture seule) si instables |
| `corriger-jusqu-au-vert.yaml` | boucle | Claude Code corrige, AgentGate vérifie, jusqu'à 3 tours |
| `tests-manquants.yaml` | 2 | TestPilot génère un test, AgentGate vérifie |
| `economie-tokens.yaml` | 2 | TokenScope mesure, Claude Code propose des réductions |

FeuVert (recette client) et VigieScripts (surveillance des scripts tiers) sont des applications web, pas des commandes : ils ne sont pas dans le catalogue de Claudios et interviennent après la livraison.
