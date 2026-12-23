/*
 * Aides communes aux essais Node de `dev-tests/` (test-layouts.js, test-styles.js) : ce que les deux fichiers
 * recopiaient jusqu'ici à l'identique — lecture d'un fichier du dépôt, lecteur de règles CSS, et le vrai
 * `js/grist-api.js` branché sur un faux `grist` qui tient la table `BI_Dashboard_Config` en mémoire.
 * Aucune dépendance, Node seulement ; jamais chargé par `index.html`.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..', '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');

// `js/charts.js` est le point d'entrée d'une famille de fichiers (le rendu des tuiles est coupé par responsabilité, voir son
// en-tête) : un essai qui lit « le code du rendu » lit les cinq, dans l'ordre de chargement de `index.html`.
const CHARTS_FILES = ['charts-core.js', 'charts-cards.js', 'charts-cloud.js', 'charts-extra.js', 'charts-targets.js', 'charts.js'];
const readCharts = () => CHARTS_FILES.map((f) => read('js', f)).join('\n');

// Idem pour `js/main.js` : le bootstrap de l'interface est coupé par responsabilité (voir son en-tête), les dix fichiers se lisent
// bout à bout, dans l'ordre de chargement de `index.html`.
const MAIN_FILES = ['main-core.js', 'main-fields.js', 'main-form.js', 'main-panel.js', 'main-suggest.js', 'main-filters.js', 'main-dialogs.js', 'main-tile-menu.js', 'main-render.js', 'main-tables.js', 'main-session.js', 'main.js'];
const readMain = () => MAIN_FILES.map((f) => read('js', f)).join('\n');

// Le panneau « Ajouter une visualisation » : js/main-panel.js (choix du type, réglages, aperçu) et js/main-suggest.js (ses suggestions) se lisent ensemble.
const readPanel = () => ['main-panel.js', 'main-suggest.js'].map((f) => read('js', f)).join('\n');

// Idem pour `js/grist-api.js` : le pont vers Grist est coupé en trois fichiers (le cœur, les commentaires, ce que le widget demande à l'hôte, voir son
// en-tête), chargés l'un après l'autre ; un essai qui charge « le pont » dans un contexte vm, ou qui lit « son code », les prend tous les trois.
const API_FILES = ['grist-api.js', 'grist-api-comments.js', 'grist-api-host.js'];
const readApi = () => API_FILES.map((f) => read('js', f)).join('\n');

// Idem pour `js/i18n.js` : le dictionnaire est coupé en trois fichiers de chaînes (voir son en-tête), chargés avant le moteur ;
// un essai qui cherche une clé dans « le dictionnaire » les lit tous.
const I18N_FILES = ['i18n-strings-app.js', 'i18n-strings-panels.js', 'i18n-strings-advice.js', 'i18n.js'];
const readI18n = () => I18N_FILES.map((f) => read('js', f)).join('\n');

// Les objets d'un contexte vm n'ont pas le prototype d'ici : une copie JSON les rend comparables à `deepStrictEqual`.
const plain = (x) => JSON.parse(JSON.stringify(x));

/**
 * Lit une feuille de style en une liste de règles `{ ctx, media, selector, decls }`.
 * `ctx` = les têtes des blocs `@container`/`@media` qui l'enveloppent, du plus extérieur au plus intérieur ;
 * `media` = la tête du bloc `@media` qui l'enveloppe, ou `null`.
 */
function parseCssRules(css) {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [];
  (function walk(src, ctx) {
    let i = 0;
    while (i < src.length) {
      const open = src.indexOf('{', i);
      if (open === -1) break;
      const head = src.slice(i, open).trim();
      let depth = 1;
      let j = open + 1;
      while (j < src.length && depth > 0) { if (src[j] === '{') depth++; else if (src[j] === '}') depth--; j++; }
      const inner = src.slice(open + 1, j - 1);
      if (head.startsWith('@container') || head.startsWith('@media')) walk(inner, ctx.concat(head.replace(/\s+/g, ' ')));
      else if (!head.startsWith('@')) {
        const decls = {};
        inner.split(';').forEach((d) => { const k = d.indexOf(':'); if (k > 0) decls[d.slice(0, k).trim()] = d.slice(k + 1).trim(); });
        const media = ctx.filter((c) => c.startsWith('@media')).pop() || null;
        rules.push({ ctx, media, selector: head.replace(/\s+/g, ' '), decls });
      }
      i = j;
    }
  })(text, []);
  return rules;
}

/**
 * Charge le VRAI `js/grist-api.js` dans un contexte vm avec un faux `grist` dont la table de configuration vit en mémoire
 * (`cfg`, colonnes de `BI_Dashboard_Config`). `actions`, s'il est donné, reçoit chaque action envoyée à `applyUserActions`.
 * Rend `{ api, cfg }`.
 */
// `names` : le jeu de noms des colonnes de BI_Dashboard_Config que le faux document porte au départ (consigne GFS 030) — `'en'` (défaut : Name,
// ReportType, ModifiedAt, ModifiedBy), `'fr'` (Nom, TypeRapport, DateModif, ModifiePar : un document d'avant la consigne), `'both'` (les deux jeux) ou
// un objet de colonnes {id: [], …} donné tel quel. `cfg` rend les colonnes comme `fetchTable` ; `renameColumn(ancien, nouveau)` joue le renommage d'un autre onglet.
const CONFIG_SETS = {
  en: ['Name', 'ReportType', 'ModifiedAt', 'ModifiedBy'],
  fr: ['Nom', 'TypeRapport', 'DateModif', 'ModifiePar']
};
function configColumnsFor(names) {
  if (names && typeof names === 'object') return names;
  const ids = names === 'both' ? CONFIG_SETS.en.concat(CONFIG_SETS.fr) : CONFIG_SETS[names || 'en'];
  const cfg = { id: [], TableId: [], ConfigJSON: [] };
  ids.forEach((id) => { cfg[id] = []; });
  return cfg;
}

function loadApiWithFakeConfigTable(data, i18n, actions, names) {
  const sandbox = { console: { error() {}, log() {}, warn() {} }, setTimeout: (fn) => { fn(); return 0; } };
  sandbox.window = sandbox;
  sandbox.GristBI = { data, i18n, state: require('../../js/state.js') }; // le vrai module : le pont lit `latestReportTable` (table de départ)
  vm.runInNewContext(read('js', 'config-names.js'), sandbox);
  const cfg = configColumnsFor(names);
  sandbox.grist = { docApi: {
    listTables: async () => ['BI_Dashboard_Config'],
    fetchTable: async () => plain(cfg),
    applyUserActions: async (list) => {
      const out = { retValues: [] };
      list.forEach((a) => {
        if (actions) actions.push(a);
        // Comme Grist, une colonne qui n'existe pas fait échouer l'écriture (« introuvable ») : c'est ce que voit une page restée ouverte sur les anciens noms.
        const unknown = (a[0] === 'AddRecord' || a[0] === 'UpdateRecord') && Object.keys(a[3] || {}).find((k) => !(k in cfg));
        if (unknown) throw new Error(`[Sandbox] KeyError '${unknown}'`);
        if (a[0] === 'AddRecord') {
          const id = cfg.id.length + 1;
          cfg.id.push(id);
          Object.keys(cfg).filter((k) => k !== 'id').forEach((k) => cfg[k].push(a[3][k] !== undefined ? a[3][k] : ''));
          out.retValues.push(id);
        } else if (a[0] === 'UpdateRecord') {
          const i = cfg.id.indexOf(a[2]);
          Object.keys(a[3]).forEach((k) => { cfg[k][i] = a[3][k]; });
          out.retValues.push(null);
        } else if (a[0] === 'AddColumn') {
          cfg[a[2]] = cfg.id.map(() => null);
          out.retValues.push({ colId: a[2] });
        } else if (a[0] === 'BulkUpdateRecord') {
          a[2].forEach((rowId, k) => { const i = cfg.id.indexOf(rowId); Object.keys(a[3]).forEach((col) => { cfg[col][i] = a[3][col][k]; }); });
          out.retValues.push(null);
        } else out.retValues.push(null);
      });
      return out;
    }
  } };
  vm.runInNewContext(readApi(), sandbox);
  // L'autre onglet qui renomme une colonne (le fichier qui sert la page ouverte garde les noms qu'il a lu avant).
  const renameColumn = (from, to) => { cfg[to] = cfg[from]; delete cfg[from]; };
  return { api: sandbox.GristBI.api, cfg, renameColumn, sandbox };
}

module.exports = { ROOT, read, readCharts, CHARTS_FILES, readMain, MAIN_FILES, readPanel, readApi, API_FILES, readI18n, I18N_FILES, plain, parseCssRules, loadApiWithFakeConfigTable };
