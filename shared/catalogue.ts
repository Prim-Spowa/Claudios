/**
 * Catalogue fermé des outils proposés comme blocs (ST3).
 *
 * Règles de sécurité :
 *  - le catalogue est défini ici, l'utilisateur ne peut pas y ajouter de commande ;
 *  - les arguments sont construits sous forme de TABLEAU (jamais de chaîne passée à un shell) ;
 *  - une valeur saisie ne peut pas être prise pour une option (refus des valeurs commençant par « - »),
 *    sauf pour les champs de texte libre explicitement marqués `freeText`.
 */

export type ParamType = 'string' | 'path' | 'number' | 'boolean' | 'enum' | 'list';

export interface ParamDef {
  /** Clé utilisée dans le YAML (`params: { runs: 3 }`). */
  key: string;
  label: string;
  type: ParamType;
  /** Option de ligne de commande (ex. `--runs`). Absente pour un argument positionnel. */
  flag?: string;
  /** Argument positionnel (ajouté dans l'ordre de déclaration, après les options). */
  positional?: boolean;
  required?: boolean;
  default?: string | number | boolean | string[];
  /** Valeurs permises pour `enum`. */
  options?: readonly string[];
  min?: number;
  max?: number;
  /** Texte libre transmis tel quel à l'outil (peut commencer par « - »). */
  freeText?: boolean;
}

export type ToolKind = 'cli' | 'claude-code';

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  kind: ToolKind;
  /** Dossier du projet dans le « dossier des projets » (réglage). Absent pour Claude Code. */
  folder?: string;
  /** Fichier JavaScript à lancer avec Node, relatif au dossier du projet. */
  entry?: string;
  /** Arguments fixes placés avant les paramètres (ex. `['setup']`). */
  fixedArgs?: readonly string[];
  params: readonly ParamDef[];
  /** Faux tant que l'outil ne peut pas être lancé (ex. outil dont la commande n'existe pas encore). */
  available: boolean;
  unavailableReason?: string;
}

const path = (key: string, label: string, extra: Partial<ParamDef> = {}): ParamDef => ({
  key, label, type: 'path', ...extra,
});

export const CATALOGUE: readonly ToolDefinition[] = [
  {
    id: 'specreview-lint',
    name: 'SpecReview — lint',
    description: 'Contrôle une spécification (code de sortie 1 s\'il y a un constat bloquant).',
    kind: 'cli', folder: 'SpecReview', entry: 'dist/src/cli.js', fixedArgs: ['lint'], available: true,
    params: [
      path('spec', 'Fichier de spécification', { positional: true, required: true }),
      { key: 'json', label: 'Sortie JSON', type: 'boolean', flag: '--json' },
    ],
  },
  {
    id: 'specreview-report',
    name: 'SpecReview — rapport',
    description: 'Fusionne le lint et les relectures en un rapport.',
    kind: 'cli', folder: 'SpecReview', entry: 'dist/src/cli.js', fixedArgs: ['report'], available: true,
    params: [
      path('spec', 'Fichier de spécification', { positional: true, required: true }),
      { key: 'reviews', label: 'Relectures (fichiers ou dossiers JSON)', type: 'list', flag: '--reviews' },
      path('out', 'Fichier de rapport', { flag: '--out' }),
      { key: 'noLint', label: 'Ignorer le lint', type: 'boolean', flag: '--no-lint' },
      { key: 'noFail', label: 'Ne pas échouer sur un bloquant', type: 'boolean', flag: '--no-fail' },
    ],
  },
  {
    id: 'tokenscope-measure',
    name: 'TokenScope — mesurer',
    description: 'Mesure le gain de tokens sur une sortie déjà enregistrée.',
    kind: 'cli', folder: 'TokenScope', entry: 'dist/src/cli.js', fixedArgs: ['measure'], available: true,
    params: [
      path('file', 'Fichier de sortie', { positional: true, required: true }),
      { key: 'as', label: 'Commande d\'origine', type: 'string', flag: '--as', freeText: false },
      { key: 'charsPerToken', label: 'Caractères par token', type: 'number', flag: '--chars-per-token', min: 1, max: 20 },
    ],
  },
  {
    id: 'testpilot-local',
    name: 'TestPilot — pilot',
    description: 'Génère un test puis le répare jusqu\'au vert (modèle local Ollama).',
    kind: 'cli', folder: 'TestPilot-Local', entry: 'dist/cli.js', fixedArgs: ['pilot'], available: true,
    params: [
      path('source', 'Fichier source', { positional: true, required: true }),
      { key: 'target', label: 'Framework de test', type: 'enum', flag: '--target', options: ['jasmine', 'cypress', 'junit'] },
      { key: 'attempts', label: 'Réparations maximum', type: 'number', flag: '--attempts', min: 1, max: 20, default: 3 },
      { key: 'model', label: 'Modèle Ollama', type: 'string', flag: '--model' },
      { key: 'context', label: 'Fichiers de contexte', type: 'list', flag: '--context' },
      { key: 'force', label: 'Écraser un test existant', type: 'boolean', flag: '--force' },
      { key: 'dryRun', label: 'Simulation', type: 'boolean', flag: '--dry-run' },
    ],
  },
  {
    id: 'flakeradar',
    name: 'FlakeRadar — run',
    description: 'Relance la suite de tests plusieurs fois et repère les tests instables.',
    kind: 'cli', folder: 'FlakeRadar', entry: 'dist/cli.js', fixedArgs: ['run'], available: true,
    params: [
      // La commande est exécutée par FlakeRadar lui-même, pas par Claudios.
      { key: 'cmd', label: 'Commande de test', type: 'string', flag: '--cmd', required: true, freeText: true },
      { key: 'reports', label: 'Rapports JUnit XML', type: 'list', flag: '--reports', required: true },
      { key: 'runs', label: 'Nombre d\'exécutions', type: 'number', flag: '--runs', min: 2, max: 50, default: 3 },
      path('output', 'Rapport JSON', { flag: '--output' }),
      path('markdown', 'Rapport Markdown', { flag: '--markdown' }),
      { key: 'failOnFlaky', label: 'Échouer si instable', type: 'boolean', flag: '--fail-on-flaky' },
    ],
  },
  {
    id: 'pratlas',
    name: 'PRAtlas',
    description: 'Analyse le risque d\'une pull request à partir du diff.',
    kind: 'cli', folder: 'PRAtlas', entry: 'dist/cli.js', fixedArgs: [], available: true,
    params: [
      { key: 'base', label: 'Branche de comparaison', type: 'string', flag: '--base', default: 'origin/main' },
      path('diff', 'Fichier de diff', { flag: '--diff' }),
      path('repo', 'Racine du dépôt', { flag: '--repo' }),
      { key: 'format', label: 'Format', type: 'enum', flag: '--format', options: ['text', 'markdown', 'json'] },
      path('output', 'Fichier de sortie', { flag: '--output' }),
      { key: 'failOnHigh', label: 'Échouer si risque élevé', type: 'boolean', flag: '--fail-on-high' },
    ],
  },
  {
    id: 'secu-echo',
    name: 'Secu-Echo — setup',
    description: 'Ouvre une pull request qui ajoute le workflow Secu-Echo aux dépôts.',
    kind: 'cli', folder: 'Secu-Echo', entry: 'dist/cli.js', fixedArgs: ['setup'], available: true,
    params: [
      { key: 'dryRun', label: 'Simulation', type: 'boolean', flag: '--dry-run', default: true },
      { key: 'repo', label: 'Un seul dépôt', type: 'string', flag: '--repo' },
      { key: 'owner', label: 'Compte à parcourir', type: 'string', flag: '--owner' },
      { key: 'version', label: 'Version (branche ou tag)', type: 'string', flag: '--version' },
    ],
  },
  {
    id: 'agentgate',
    name: 'AgentGate',
    description: 'Contrôle de garde : les tests prouvent-ils le changement ? (porte fermée = code de sortie 1).',
    kind: 'cli', folder: 'AgentGate', entry: 'dist/cli.cjs', fixedArgs: [], available: true,
    params: [
      path('dir', 'Dossier du projet (sinon dossier cible)', { flag: '--dir' }),
      // Les commandes sont exécutées par AgentGate lui-même, pas par Claudios (comme FlakeRadar).
      { key: 'jasmineCommand', label: 'Commande Jasmine/Karma', type: 'string', flag: '--jasmine-command', freeText: true },
      { key: 'cypressCommand', label: 'Commande Cypress', type: 'string', flag: '--cypress-command', freeText: true },
      { key: 'junitCommand', label: 'Commande JUnit', type: 'string', flag: '--junit-command', freeText: true },
      { key: 'minDiffCoverage', label: 'Couverture minimale des lignes ajoutées (%)', type: 'number', flag: '--min-diff-coverage', min: 0, max: 100 },
      { key: 'minCoverage', label: 'Couverture globale minimale (%)', type: 'number', flag: '--min-coverage', min: 0, max: 100 },
      { key: 'mode', label: 'Mode', type: 'enum', flag: '--mode', options: ['enforce', 'report'] },
      { key: 'noRequireTests', label: 'Ne pas exiger de tests pour le code modifié', type: 'boolean', flag: '--no-require-tests' },
      { key: 'failOnFlaky', label: 'Échouer si instable', type: 'boolean', flag: '--fail-on-flaky' },
    ],
  },
  {
    id: 'skillbench-validate',
    name: 'SkillBench — valider',
    description: 'Vérifie une suite de tests de skill sans appeler Claude.',
    kind: 'cli', folder: 'SkillBench', entry: 'dist/src/cli.js', fixedArgs: ['validate'], available: true,
    params: [path('suite', 'Fichier de suite (YAML)', { positional: true, required: true })],
  },
  {
    id: 'skillbench-run',
    name: 'SkillBench — exécuter',
    description: 'Rejoue la suite avec Claude Code et enregistre le résultat (coûte des appels Claude).',
    kind: 'cli', folder: 'SkillBench', entry: 'dist/src/cli.js', fixedArgs: ['run'], available: true,
    params: [
      path('suite', 'Fichier de suite (YAML)', { positional: true, required: true }),
      { key: 'label', label: 'Étiquette du résultat', type: 'string', flag: '--label' },
    ],
  },
  {
    id: 'skillbench-diff',
    name: 'SkillBench — régressions',
    description: 'Compare la version Git du skill à la copie de travail (échoue en cas de régression).',
    kind: 'cli', folder: 'SkillBench', entry: 'dist/src/cli.js', fixedArgs: ['diff'], available: true,
    params: [
      path('suite', 'Fichier de suite (YAML)', { positional: true, required: true }),
      { key: 'base', label: 'Version Git de référence', type: 'string', flag: '--base', default: 'HEAD' },
      path('report', 'Rapport Markdown', { flag: '--report' }),
    ],
  },
  {
    id: 'mcp-gen-new',
    name: 'mcp-gen — depuis un besoin',
    description: 'Génère un serveur MCP TypeScript depuis un texte libre (clé ANTHROPIC_API_KEY requise).',
    kind: 'cli', folder: 'mcp-gen', entry: 'dist/cli.js', fixedArgs: ['new', '--yes'], available: true,
    params: [
      { key: 'need', label: 'Besoin', type: 'string', positional: true, required: true, freeText: true },
      { key: 'name', label: 'Nom du projet (kebab-case)', type: 'string', flag: '--name' },
      path('out', 'Dossier du projet', { flag: '--out' }),
      { key: 'transport', label: 'Transport', type: 'enum', flag: '--transport', options: ['stdio', 'http'] },
      { key: 'model', label: 'Modèle Claude', type: 'string', flag: '--model' },
    ],
  },
  {
    id: 'mcp-gen-openapi',
    name: 'mcp-gen — depuis OpenAPI',
    description: 'Génère un serveur MCP depuis une spec OpenAPI 3 (clé ANTHROPIC_API_KEY requise).',
    kind: 'cli', folder: 'mcp-gen', entry: 'dist/cli.js', fixedArgs: ['from-openapi', '--yes'], available: true,
    params: [
      { key: 'spec', label: 'Spec OpenAPI (fichier ou URL)', type: 'string', positional: true, required: true },
      { key: 'instruction', label: 'Consigne de filtrage', type: 'string', flag: '--instruction', freeText: true },
      { key: 'name', label: 'Nom du projet (kebab-case)', type: 'string', flag: '--name' },
      path('out', 'Dossier du projet', { flag: '--out' }),
      { key: 'transport', label: 'Transport', type: 'enum', flag: '--transport', options: ['stdio', 'http'] },
      { key: 'model', label: 'Modèle Claude', type: 'string', flag: '--model' },
    ],
  },
  {
    id: 'claude-code',
    name: 'Claude Code',
    description: 'Lance Claude Code en mode non interactif avec une consigne.',
    kind: 'claude-code',
    available: true,
    params: [
      { key: 'prompt', label: 'Consigne', type: 'string', required: true, freeText: true },
      // Permissions les plus strictes par défaut (A3) : lecture seule. « edition » autorise Edit et Write.
      { key: 'mode', label: 'Permissions', type: 'enum', options: ['lecture-seule', 'edition'], default: 'lecture-seule' },
      // Outils supplémentaires autorisés, ex. « Bash(npm test:*) ». Tout le reste est refusé sans question.
      { key: 'allowedTools', label: 'Outils autorisés en plus', type: 'list', freeText: true },
      path('dir', 'Dossier cible'),
      { key: 'timeoutMinutes', label: 'Délai maximal (minutes)', type: 'number', min: 1, max: 240, default: 15 },
      { key: 'maxBudgetUsd', label: 'Budget maximal (USD)', type: 'number', min: 0.1, max: 100, default: 2 },
    ],
  },
];

/** Retourne l'outil du catalogue ou `undefined` si l'identifiant est inconnu. */
export function getTool(id: string): ToolDefinition | undefined {
  return CATALOGUE.find((t) => t.id === id);
}

export type BuildArgsResult = { ok: true; args: string[] } | { ok: false; errors: string[] };

/**
 * Vérifie les paramètres d'un bloc et construit le tableau d'arguments de l'outil.
 * Ne produit jamais de chaîne de commande : le résultat est destiné à `spawn` sans shell.
 */
export function buildArgs(tool: ToolDefinition, values: Readonly<Record<string, unknown>> = {}): BuildArgsResult {
  const errors: string[] = [];
  const known = new Set(tool.params.map((p) => p.key));
  for (const key of Object.keys(values)) {
    if (!known.has(key)) errors.push(`Paramètre inconnu « ${key} » pour ${tool.id}.`);
  }

  const options: string[] = [];
  const positionals: string[] = [];

  for (const p of tool.params) {
    let v: unknown = values[p.key];
    if (v === undefined || v === null || v === '') v = p.default;
    const missing = v === undefined || (Array.isArray(v) && v.length === 0);
    if (missing) {
      if (p.required) errors.push(`Le paramètre « ${p.key} » est obligatoire.`);
      continue;
    }

    const emit = (value: string): void => {
      if (p.positional) positionals.push(value);
      else if (p.flag) options.push(p.flag, value);
    };
    const checkText = (s: string): boolean => {
      if (s.includes('\0')) { errors.push(`« ${p.key} » contient un caractère interdit.`); return false; }
      if (!p.freeText && s.startsWith('-')) { errors.push(`« ${p.key} » ne peut pas commencer par « - ».`); return false; }
      return true;
    };

    switch (p.type) {
      case 'boolean':
        if (typeof v !== 'boolean') errors.push(`« ${p.key} » doit être vrai ou faux.`);
        else if (v && p.flag) options.push(p.flag);
        break;
      case 'number':
        if (typeof v !== 'number' || !Number.isFinite(v)) errors.push(`« ${p.key} » doit être un nombre.`);
        else if ((p.min !== undefined && v < p.min) || (p.max !== undefined && v > p.max)) {
          errors.push(`« ${p.key} » doit être entre ${p.min ?? '-∞'} et ${p.max ?? '+∞'}.`);
        } else emit(String(v));
        break;
      case 'enum':
        if (typeof v !== 'string' || !p.options?.includes(v)) {
          errors.push(`« ${p.key} » doit valoir l'une des valeurs : ${p.options?.join(', ')}.`);
        } else emit(v);
        break;
      case 'list':
        if (!Array.isArray(v) || v.some((x) => typeof x !== 'string' || x === '')) {
          errors.push(`« ${p.key} » doit être une liste de textes.`);
        } else if (v.every((x) => checkText(x as string))) {
          // Option répétée : `--reports a --reports b`.
          for (const item of v as string[]) emit(item);
        }
        break;
      case 'string':
      case 'path':
        if (typeof v !== 'string') errors.push(`« ${p.key} » doit être un texte.`);
        else if (checkText(v)) emit(v);
        break;
    }
  }

  if (errors.length > 0) return { ok: false, errors };
  return { ok: true, args: [...(tool.fixedArgs ?? []), ...options, ...positionals] };
}

/**
 * Chemin (relatif à l'application) du logo d'un outil, ou `null` s'il n'en a pas.
 * Le logo est celui du projet Prim-Spowa de l'outil (`ui/public/logos/<dossier en minuscules>.svg`) ;
 * Claude Code n'a pas de dossier de projet, donc pas de logo.
 */
export function toolLogoPath(tool: Pick<ToolDefinition, 'folder'>): string | null {
  return tool.folder ? `logos/${tool.folder.toLowerCase()}.svg` : null;
}
