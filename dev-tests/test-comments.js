/*
 * Chaque commentaire dit son rapport (consigne GFS 031, point 2, 01/12/2026) — sans navigateur ni vrai Grist :
 *   node dev-tests/test-comments.js
 *
 *  - le vrai `js/grist-api.js` sur un faux document qui REFUSE comme Grist une colonne qui n'existe pas (un seul champ inconnu fait échouer tout l'AddRecord) :
 *    un document d'avant reçoit la colonne entière `ReportId` (AddColumn, jamais une table recréée) sans qu'une seule ligne de commentaire soit réécrite ; un
 *    document neuf naît avec elle ; `addComment` y écrit le numéro de ligne du rapport, et SEULEMENT si c'est un entier positif et que la colonne existe ;
 *    une personne qui n'a pas le droit de modifier la structure ne perd pas ses commentaires ;
 *  - `reportRowId` : la ligne de BI_Dashboard_Config que le widget lit et écrit pour une table quand aucun rapport précis n'est ouvert ;
 *  - `commentReportId` (js/main-session.js) : une sauvegarde en attente est écrite d'abord, un rapport vierge n'a pas de numéro avant elle, les trois origines
 *    possibles du numéro (rapport ouvert, rapport vierge enregistré, comportement historique) ;
 *  - le câblage lu dans les sources (le formulaire attend le numéro avant d'écrire, la phrase dite à la personne, les textes fr/en) ;
 *  - des fautes volontaires dans `js/grist-api.js` : chacune doit être vue par au moins un des scénarios ci-dessus.
 */
'use strict';
const assert = require('assert');
const vm = require('vm');
const { read, readApi, readMain } = require('./lib/helpers.js');
const data = require('../js/data.js');
const i18n = require('../js/i18n.js');

const NOW = '2026-12-01T09:00:00.000Z';
const defaults = { Int: 0, Text: '' };

// Un faux `grist.docApi` : des tables en mémoire, qui refusent une colonne inconnue (AddRecord/UpdateRecord) et dont AddColumn remplit les lignes qui existent avec la valeur
// par défaut du type (0 pour un entier, comme Grist). `refuseAddColumn` : l'AddColumn est refusé (pas le droit de modifier la structure du document).
function makeDoc({ comments, config, refuseAddColumn } = {}) {
  const tables = {};
  const types = {};
  const actions = [];
  const addTable = (name, cols, rows) => {
    tables[name] = { id: [] };
    types[name] = {};
    cols.forEach((c) => { tables[name][c.id] = []; types[name][c.id] = c.type; });
    (rows || []).forEach((row) => {
      tables[name].id.push(tables[name].id.length + 1);
      cols.forEach((c) => tables[name][c.id].push(row[c.id] !== undefined ? row[c.id] : defaults[c.type]));
    });
  };
  if (comments) addTable('BI_Dashboard_Comments', comments.cols, comments.rows);
  if (config) addTable('BI_Dashboard_Config', [{ id: 'TableId', type: 'Text' }, { id: 'ConfigJSON', type: 'Text' }, { id: 'Name', type: 'Text' }, { id: 'ReportType', type: 'Text' }, { id: 'ModifiedAt', type: 'Int' }, { id: 'ModifiedBy', type: 'Text' }], config.rows);
  const grist = { docApi: {
    listTables: async () => Object.keys(tables),
    fetchTable: async (name) => {
      if (/^_grist_/.test(name)) throw new Error('table système illisible dans ce faux document');
      if (!tables[name]) throw new Error(`[Sandbox] KeyError '${name}'`);
      return JSON.parse(JSON.stringify(tables[name]));
    },
    applyUserActions: async (list) => {
      const out = { retValues: [] };
      for (const a of list) {
        actions.push(JSON.parse(JSON.stringify(a)));
        const [kind, tableId] = a;
        if (kind === 'AddTable') {
          addTable(tableId, a[2], []);
          out.retValues.push({ table_id: tableId, columns: a[2].map((c) => c.id) });
        } else if (kind === 'AddColumn') {
          if (refuseAddColumn) throw new Error('[Sandbox] access denied: schema edit');
          tables[tableId][a[2]] = tables[tableId].id.map(() => defaults[a[3].type]);
          types[tableId][a[2]] = a[3].type;
          out.retValues.push({ colId: a[2] });
        } else if (kind === 'AddRecord' || kind === 'UpdateRecord') {
          const t = tables[tableId];
          const unknown = Object.keys(a[3] || {}).find((k) => !(k in t));
          if (unknown) throw new Error(`[Sandbox] KeyError '${unknown}'`); // comme Grist : une colonne absente annule tout l'enregistrement
          if (kind === 'AddRecord') {
            const id = t.id.length + 1;
            t.id.push(id);
            Object.keys(t).filter((k) => k !== 'id').forEach((k) => t[k].push(a[3][k] !== undefined ? a[3][k] : defaults[types[tableId][k]]));
            out.retValues.push(id);
          } else {
            const i = t.id.indexOf(a[2]);
            Object.keys(a[3]).forEach((k) => { t[k][i] = a[3][k]; });
            out.retValues.push(null);
          }
        } else out.retValues.push(null);
      }
      return out;
    }
  } };
  return { grist, tables, actions, types };
}

// Le vrai `js/grist-api.js` (ou une version fautive de son texte) dans un contexte vm branché sur ce faux document.
function loadApi(doc, source) {
  const sandbox = { console: { error() {}, log() {}, warn() {} }, setTimeout: (fn) => { fn(); return 0; } };
  sandbox.window = sandbox;
  sandbox.GristBI = { data, i18n, state: require('../js/state.js') };
  vm.runInNewContext(read('js', 'config-names.js'), sandbox);
  sandbox.grist = doc.grist;
  vm.runInNewContext(source || readApi(), sandbox);
  return sandbox.GristBI.api;
}

const COMMENT_COLS_BEFORE = [
  { id: 'TableId', type: 'Text' }, { id: 'TileId', type: 'Text' }, { id: 'Author', type: 'Text' }, { id: 'Text', type: 'Text' }, { id: 'CreatedAt', type: 'Text' }
];
const COMMENT_COLS_NOW = COMMENT_COLS_BEFORE.concat([{ id: 'ReportId', type: 'Int' }]);
const OLD_COMMENTS = [
  { TableId: 'Ventes', TileId: 't1', Author: 'ancien@exemple.test', Text: 'Premier', CreatedAt: NOW },
  { TableId: 'Ventes', TileId: 't2', Author: 'ancien@exemple.test', Text: 'Second', CreatedAt: NOW }
];
const clone = (x) => JSON.parse(JSON.stringify(x));
const lastAddRecord = (doc) => doc.actions.filter((a) => a[0] === 'AddRecord' && a[1] === 'BI_Dashboard_Comments').pop();

// Chaque scénario rend la liste de ses défauts (vide = il passe) : le même code sert aux fautes volontaires, qui doivent en faire apparaître au moins un.
const SCENARIOS = {
  // Un document d'avant : la colonne s'ajoute, aucun commentaire n'est réécrit, le prochain porte le numéro du rapport.
  async 'document d\'avant : ReportId ajoutée sans toucher aux commentaires existants'(source) {
    const doc = makeDoc({ comments: { cols: COMMENT_COLS_BEFORE, rows: OLD_COMMENTS } });
    const api = loadApi(doc, source);
    const { rows } = await api.loadOrCreateComments();
    assert.ok('ReportId' in doc.tables.BI_Dashboard_Comments, 'la colonne ReportId existe maintenant');
    assert.strictEqual(doc.types.BI_Dashboard_Comments.ReportId, 'Int', 'ReportId est une colonne ENTIÈRE');
    const adds = doc.actions.filter((a) => a[0] === 'AddColumn');
    assert.deepStrictEqual(adds.map((a) => [a[1], a[2], a[3].type]), [['BI_Dashboard_Comments', 'ReportId', 'Int']], 'une seule colonne ajoutée, la bonne');
    assert.strictEqual(doc.actions.filter((a) => a[0] === 'UpdateRecord').length, 0, 'aucun commentaire d\'avant n\'est réécrit (consigne : « tu n\'y touches pas »)');
    assert.strictEqual(doc.actions.filter((a) => a[0] === 'AddTable').length, 0, 'jamais une table recréée');
    assert.deepStrictEqual(doc.tables.BI_Dashboard_Comments.ReportId, [0, 0], 'les anciens commentaires gardent la valeur par défaut de Grist (0 = sans rapport)');
    assert.strictEqual(rows.length, 2, 'les deux commentaires d\'avant sont toujours lus');
    assert.strictEqual(api.commentsCarryReportId(), true);
    const added = await api.addComment('Ventes', 't1', 'moi@exemple.test', 'Nouveau', 12);
    assert.strictEqual(lastAddRecord(doc)[3].ReportId, 12, 'le nouveau commentaire porte le numéro de ligne du rapport');
    assert.strictEqual(added.ReportId, 12, 'le commentaire rendu (ajout optimiste) le porte aussi');
    assert.strictEqual(doc.tables.BI_Dashboard_Comments.ReportId[2], 12);
  },
  // Un document neuf : la table naît avec la colonne.
  async 'document neuf : la table naît avec ReportId'(source) {
    const doc = makeDoc();
    const api = loadApi(doc, source);
    await api.loadOrCreateComments();
    const addTable = doc.actions.find((a) => a[0] === 'AddTable' && a[1] === 'BI_Dashboard_Comments');
    assert.ok(addTable, 'la table est créée');
    assert.deepStrictEqual(addTable[2].find((c) => c.id === 'ReportId'), { id: 'ReportId', type: 'Int' });
    assert.strictEqual(doc.actions.filter((a) => a[0] === 'AddColumn').length, 0, 'aucun AddColumn : elle y était déjà');
    await api.addComment('Ventes', 't1', 'moi@exemple.test', 'Bonjour', 3);
    assert.strictEqual(lastAddRecord(doc)[3].ReportId, 3);
  },
  // Idempotent : une 2e ouverture n'ajoute plus rien.
  async 'document à jour : rien n\'est ajouté ni réécrit'(source) {
    const doc = makeDoc({ comments: { cols: COMMENT_COLS_NOW, rows: OLD_COMMENTS.map((r) => Object.assign({ ReportId: 5 }, r)) } });
    const api = loadApi(doc, source);
    await api.loadOrCreateComments();
    assert.deepStrictEqual(doc.actions.filter((a) => a[0] !== 'AddRecord'), [], 'aucune action : le document est déjà à jour');
    assert.strictEqual(api.commentsCarryReportId(), true);
  },
  // Ce qui n'est pas un numéro de ligne n'est jamais écrit.
  async 'un numéro qui n\'en est pas un n\'est jamais écrit'(source) {
    const doc = makeDoc({ comments: { cols: COMMENT_COLS_NOW, rows: [] } });
    const api = loadApi(doc, source);
    await api.loadOrCreateComments();
    for (const bad of [null, undefined, 0, -3, 1.5, NaN, '7', Infinity, {}, [4]]) {
      await api.addComment('Ventes', 't1', 'moi@exemple.test', `x ${String(bad)}`, bad);
      assert.ok(!('ReportId' in lastAddRecord(doc)[3]), `${JSON.stringify(bad)} : ReportId n'est pas écrite`);
    }
    await api.addComment('Ventes', 't1', 'moi@exemple.test', 'sans numéro');
    assert.ok(!('ReportId' in lastAddRecord(doc)[3]), 'sans cinquième argument (appel d\'avant cette consigne) : comportement inchangé');
    assert.strictEqual(doc.tables.BI_Dashboard_Comments.id.length, 11, 'chaque commentaire est quand même écrit');
  },
  // Une personne qui ne peut pas modifier la structure : les commentaires continuent, sans ReportId.
  async 'AddColumn refusé : les commentaires restent possibles, sans ReportId'(source) {
    const doc = makeDoc({ comments: { cols: COMMENT_COLS_BEFORE, rows: OLD_COMMENTS }, refuseAddColumn: true });
    const api = loadApi(doc, source);
    const { rows } = await api.loadOrCreateComments(); // ne lève pas
    assert.strictEqual(rows.length, 2, 'les commentaires existants sont lus');
    assert.strictEqual(api.commentsCarryReportId(), false, 'la colonne n\'existe pas : le widget le sait');
    const added = await api.addComment('Ventes', 't1', 'moi@exemple.test', 'Malgré tout', 12);
    assert.ok(!('ReportId' in lastAddRecord(doc)[3]), 'ReportId n\'est pas envoyée (Grist refuserait tout l\'enregistrement)');
    assert.ok(!('ReportId' in added));
    assert.strictEqual(doc.tables.BI_Dashboard_Comments.id.length, 3, 'le commentaire est écrit');
  },
  // La ligne de rapport « historique ».
  async 'reportRowId : la ligne que le widget utilise pour une table'(source) {
    const doc = makeDoc({ config: { rows: [{ TableId: 'Autre', ConfigJSON: '[]' }, { TableId: 'Ventes', ConfigJSON: '[]' }] }, comments: { cols: COMMENT_COLS_NOW, rows: [] } });
    const api = loadApi(doc, source);
    assert.strictEqual(api.reportRowId('Ventes'), null, 'rien de lu : aucun numéro');
    await api.loadConfig('Ventes');
    assert.strictEqual(api.reportRowId('Ventes'), 2, 'la ligne qui porte ce TableId');
    assert.strictEqual(api.reportRowId('Inconnue'), null, 'une table sans rapport enregistré : null');
    assert.strictEqual(api.reportRowId(''), null);
  }
};

async function runAll(source) {
  const failures = [];
  for (const [name, fn] of Object.entries(SCENARIOS)) {
    try { await fn(source); } catch (e) { failures.push(`${name} : ${e.message.split('\n')[0]}`); }
  }
  return failures;
}

// `commentReportId` de js/main-session.js, tel qu'il est écrit, branché sur un faux état de session.
function loadCommentReportId(source, state) {
  const src = source || read('js', 'main-session.js');
  const match = src.match(/async function commentReportId\(\) \{[\s\S]*?\n  \}\n/);
  assert.ok(match, 'commentReportId existe dans js/main-session.js');
  const log = state.log;
  const sandbox = {
    GristBI: { api: { reportRowId: (table) => { log.push(`reportRowId(${table})`); return state.historicalRow; } } },
    S: { currentTableId: 'Ventes' },
    flushPendingSave: async () => { log.push('flush'); if (state.afterFlush) state.afterFlush(); },
    state
  };
  vm.runInNewContext(`let currentReportId = state.currentReportId;\n${match[0]}\nglobalThis.__fn = commentReportId; globalThis.__set = (v) => { currentReportId = v; };`, sandbox);
  state.setReport = sandbox.__set;
  return sandbox.__fn;
}

(async () => {
  // --- 1. le vrai js/grist-api.js sur le faux document --------------------------------------------------------------------------------------------------
  {
    const failures = await runAll();
    assert.deepStrictEqual(failures, [], `scénarios de js/grist-api.js :\n${failures.join('\n')}`);
    console.log(`OK commentaires — ReportId : ${Object.keys(SCENARIOS).length} scénarios sur le vrai js/grist-api.js (colonne ajoutée sans réécrire, table neuve, document à jour, numéros invalides, structure refusée, reportRowId)`);
  }

  // --- 2. commentReportId (js/main-session.js) ---------------------------------------------------------------------------------------------------------
  {
    // Un rapport ouvert : son numéro, après avoir écrit ce qui attendait.
    let state = { currentReportId: 42, historicalRow: 7, log: [] };
    assert.strictEqual(await loadCommentReportId(null, state)(), 42);
    assert.deepStrictEqual(state.log, ['flush'], 'la sauvegarde en attente est écrite d\'abord, la ligne historique n\'est pas consultée');

    // Un rapport vierge (« Nouveau » dans GFS) : la sauvegarde en attente lui donne sa ligne, que le widget adopte.
    state = { currentReportId: 'new', historicalRow: 7, log: [] };
    let fn = loadCommentReportId(null, state);
    state.afterFlush = () => state.setReport(55);
    assert.strictEqual(await fn(), 55, 'le numéro est relu APRÈS l\'écriture : la ligne vient d\'être créée');

    // Un rapport vierge toujours sans ligne : pas de numéro, et jamais celui d'un autre rapport de la même table.
    state = { currentReportId: 'new', historicalRow: 7, log: [] };
    assert.strictEqual(await loadCommentReportId(null, state)(), null, 'rapport vierge jamais enregistré : null');
    assert.ok(!state.log.some((l) => l.startsWith('reportRowId')), 'le rapport vierge ne prend pas la ligne d\'un autre rapport de cette table');

    // Le comportement historique (aucun rapport précis) : la ligne que saveConfig utilise.
    state = { currentReportId: null, historicalRow: 7, log: [] };
    assert.strictEqual(await loadCommentReportId(null, state)(), 7);
    assert.deepStrictEqual(state.log, ['flush', 'reportRowId(Ventes)']);
    state = { currentReportId: null, historicalRow: null, log: [] };
    assert.strictEqual(await loadCommentReportId(null, state)(), null, 'jamais enregistré : null');
    console.log('OK commentaires — commentReportId : rapport ouvert, vierge enregistré à l\'instant, vierge jamais enregistré, comportement historique');
  }

  // --- 3. le câblage, lu dans les sources ---------------------------------------------------------------------------------------------------------------
  {
    const main = readMain();
    const dialogs = read('js', 'main-dialogs.js');
    const session = read('js', 'main-session.js');
    const api = readApi();
    assert.ok(/const reportId = await commentReportId\(\);\s*const comment = await GristBI\.api\.addComment\([^)]*reportId\)/.test(dialogs), 'le formulaire attend le numéro du rapport AVANT d\'écrire le commentaire, et le passe');
    assert.ok(/if \(!reportId && GristBI\.api\.commentsCarryReportId\(\)\) showNotice\(t\('comments\.noReport'\)\)/.test(dialogs), 'un rapport sans ligne est dit à la personne (seulement si la colonne existe : sinon il n\'y a rien à dire)');
    assert.ok(/async function commentReportId\(\) \{\s*await flushPendingSave\(\);/.test(session), 'commentReportId écrit la sauvegarde en attente avant de lire le numéro');
    assert.ok(/commentReportId, switchTable/.test(session) && /parts\.commentReportId/.test(dialogs), 'commentReportId est partagée par parts, résolue à l\'appel');
    assert.ok(/GristBI\.api = \{[^}]*\breportRowId\b/.test(api) && /Object\.assign\(GristBI\.api, \{[^}]*\bcommentsCarryReportId\b/.test(api), 'reportRowId (cœur) et commentsCarryReportId (commentaires) sont exposées');
    // ReportId n'est écrite qu'à un seul endroit, gardée par l'existence de la colonne.
    const writes = api.replace(/\/\/[^\n]*/g, '').match(/ReportId/g) || [];
    assert.ok(/if \(_commentsHaveReportId && Number\.isInteger\(reportId\) && reportId > 0\) fields\.ReportId = reportId;/.test(api), 'l\'écriture de ReportId est gardée par l\'existence de la colonne et par un numéro valide');
    assert.ok(writes.length >= 3, 'ReportId nommée : la colonne, sa détection, son écriture');
    assert.ok(!/RemoveTable|RenameTable/.test(api.replace(/\/\/[^\n]*/g, '').replace(/'[^'\n]*'/g, '')), 'jamais une table supprimée ni renommée');
    // Textes.
    for (const lang of ['fr', 'en']) {
      i18n.setLang(lang);
      const text = i18n.t('comments.noReport');
      assert.ok(text && text !== 'comments.noReport' && !/[{}]/.test(text), `comments.noReport existe en ${lang}`);
    }
    assert.ok(main.length > 0);
    console.log('OK commentaires — câblage : le numéro attendu avant l\'écriture, la phrase dite, les textes fr/en');
  }

  // --- 4. fautes volontaires ----------------------------------------------------------------------------------------------------------------------------
  {
    const source = readApi();
    const mutate = (from, to) => { assert.ok(source.includes(from), `à remplacer : ${from}`); return source.split(from).join(to); };
    const faults = {
      'ReportId absente des colonnes': mutate("{ id: 'ReportId', type: 'Int' }", "{ id: 'Unused', type: 'Int' }"),
      'ReportId en texte': mutate("{ id: 'ReportId', type: 'Int' }", "{ id: 'ReportId', type: 'Text' }"),
      'ReportId écrite même sans colonne': mutate('if (_commentsHaveReportId && Number.isInteger(reportId) && reportId > 0)', 'if (Number.isInteger(reportId) && reportId > 0)'),
      'n\'importe quoi écrit dans ReportId': mutate('if (_commentsHaveReportId && Number.isInteger(reportId) && reportId > 0)', 'if (_commentsHaveReportId)'),
      'zéro écrit dans ReportId': mutate('Number.isInteger(reportId) && reportId > 0) fields', 'Number.isInteger(reportId) && reportId >= 0) fields'),
      'colonne jamais détectée': mutate("_commentsHaveReportId = result.columns.indexOf('ReportId') !== -1;", ''),
      'les commentaires d\'avant réécrits': mutate('if (Object.keys(fields).length) actions.push', 'if (true) actions.push'),
      'structure refusée = tout échoue': mutate('if (!(opts && opts.tolerateSchemaFailure)) throw e;', 'throw e;'),
      'reportRowId rend toujours null': mutate('return Number.isInteger(id) && id > 0 ? id : null;', 'return null;'),
      'reportRowId rend n\'importe quelle ligne': mutate('return Number.isInteger(id) && id > 0 ? id : null;', 'return id === undefined ? 1 : id;')
    };
    for (const [name, text] of Object.entries(faults)) {
      const failures = await runAll(text);
      if (process.env.SHOW_FAULTS) console.log(name, '=>', JSON.stringify(failures.map((f) => f.slice(0, 120))));
      assert.ok(failures.length > 0, `faute NON vue : ${name}`);
    }
    // Et la même chose pour commentReportId.
    const session = read('js', 'main-session.js');
    const sessionFaults = {
      'sauvegarde en attente non écrite d\'abord': session.replace('await flushPendingSave();\n    if (Number.isInteger(currentReportId))', 'if (Number.isInteger(currentReportId))'),
      'rapport vierge : la ligne d\'un autre rapport': session.replace("if (currentReportId === 'new') return null;", ''),
      'ligne historique oubliée': session.replace('return GristBI.api.reportRowId(S.currentTableId);', 'return null;')
    };
    for (const [name, text] of Object.entries(sessionFaults)) {
      assert.notStrictEqual(text, session, `à remplacer : ${name}`);
      let seen = false;
      try {
        let state = { currentReportId: 42, historicalRow: 7, log: [] };
        assert.strictEqual(await loadCommentReportId(text, state)(), 42);
        assert.deepStrictEqual(state.log, ['flush']);
        state = { currentReportId: 'new', historicalRow: 7, log: [] };
        let fn = loadCommentReportId(text, state);
        state.afterFlush = () => state.setReport(55);
        assert.strictEqual(await fn(), 55);
        state = { currentReportId: 'new', historicalRow: 7, log: [] };
        assert.strictEqual(await loadCommentReportId(text, state)(), null);
        state = { currentReportId: null, historicalRow: 7, log: [] };
        assert.strictEqual(await loadCommentReportId(text, state)(), 7);
      } catch (e) { seen = true; }
      assert.ok(seen, `faute NON vue : ${name}`);
    }
    console.log(`OK commentaires — ${Object.keys(faults).length + Object.keys(sessionFaults).length} fautes volontaires, toutes vues`);
  }
})().catch((e) => { console.error(e); process.exit(1); });
