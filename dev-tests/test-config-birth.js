/*
 * La table de configuration ne naît qu'au premier geste (consigne GFS 033, 01/12/2026) — sans navigateur ni vrai Grist :
 *   node dev-tests/test-config-birth.js
 *
 * Le guide des apps de GFS (règle 4) veut qu'une table ne soit créée qu'avec l'accord de la personne, et la mesure de GFS (sa 010) dit « rien n'est écrit tant que la
 * personne n'a pas fait de geste ». `loadConfig`/`loadConfigById` appelaient `ensureConfigTableExists`, qui crée la table : ouvrir un rapport suffisait. Ils ne font plus que LIRE ;
 * seul `saveConfig` (le premier enregistrement, donc le premier geste) crée la table. Ce que cet essai tient, sur le vrai `js/grist-api.js` et un faux `grist.docApi` qui
 * note chaque appel :
 *  - un document sans `BI_Dashboard_Config` : lire un rapport (par table, par numéro), lire le schéma du démarrage, chercher la table de départ ne créent rien, ne lisent pas une
 *    table qui n'existe pas, ne disent rien en console ; le tableau de bord rendu est vierge ;
 *  - le premier enregistrement crée la table UNE fois (AddTable puis AddRecord), les suivants non ;
 *  - la garde contre la course avec `grist.ready()` reste en place pour la LECTURE (une liste de tables vide lue trop tôt ne fait ni rendre un tableau de bord vierge à la place du
 *    rapport enregistré, ni créer une table par-dessus) ; elle est PARTAGÉE avec l'écriture (une lecture et un enregistrement simultanés n'ouvrent qu'un contrôle) ;
 *  - une table née entre la lecture et le premier enregistrement (un autre onglet, une autre personne) n'est pas recréée par-dessus ;
 *  - une personne en lecture seule ne provoque aucune tentative d'écriture à l'ouverture ;
 *  - la table existante : lue comme avant, ses colonnes d'avant la consigne 007 complétées comme avant (une table existante, jamais une naissance) ;
 *  - le câblage lu dans les sources ; des fautes volontaires dans `js/grist-api.js` : chacune doit être vue par au moins un des scénarios ci-dessus.
 */
'use strict';
const assert = require('assert');
const vm = require('vm');
const { read, readMain } = require('./lib/helpers.js');
const data = require('../js/data.js');
const i18n = require('../js/i18n.js');

const CONFIG = 'BI_Dashboard_Config';
const COLS = [{ id: 'TableId', type: 'Text' }, { id: 'ConfigJSON', type: 'Text' }, { id: 'Name', type: 'Text' }, { id: 'ReportType', type: 'Text' }, { id: 'ModifiedAt', type: 'Int' }, { id: 'ModifiedBy', type: 'Text' }];
const SAVED = JSON.stringify({ pages: [{ id: 'p_saved', name: 'Enregistrée', tiles: [] }], currentPageId: 'p_saved', bookmarks: [], blend: null });
const defaults = { Int: 0, Text: '' };

// Un faux `grist.docApi` : des tables en mémoire, chaque appel noté. `raceCalls` : les N premières listes de tables rendent [] (la négociation d'accès de `grist.ready()` n'est pas
// finie). `readOnly` : toute écriture est refusée. Un `fetchTable` d'une table absente LÈVE, comme Grist.
function makeDoc({ tables: initial, config, raceCalls, readOnly } = {}) {
  const tables = {};
  const actions = [];
  const fetches = [];
  const listings = { n: 0 };
  let race = raceCalls || 0;
  const addTable = (name, cols, rows) => {
    tables[name] = { id: [] };
    cols.forEach((c) => { tables[name][c.id] = []; });
    (rows || []).forEach((row) => {
      tables[name].id.push(tables[name].id.length + 1);
      cols.forEach((c) => tables[name][c.id].push(row[c.id] !== undefined ? row[c.id] : defaults[c.type]));
    });
  };
  addTable('Ventes', [{ id: 'Region', type: 'Text' }], [{ Region: 'Nord' }]);
  Object.keys(initial || {}).forEach((name) => addTable(name, initial[name].cols, initial[name].rows));
  if (config) addTable(CONFIG, config.cols || COLS, config.rows || []);
  const grist = { docApi: {
    listTables: async () => {
      listings.n++;
      if (race > 0) { race--; return []; }
      return Object.keys(tables);
    },
    fetchTable: async (name) => {
      fetches.push(name);
      if (name === '_grist_Tables') return { id: [], tableId: [] };
      if (name === '_grist_Tables_column') return { id: [], parentId: [], colId: [], type: [], widgetOptions: [] };
      if (/^_grist_/.test(name)) return { id: [] };
      if (!tables[name]) throw new Error(`[Sandbox] KeyError '${name}'`);
      return JSON.parse(JSON.stringify(tables[name]));
    },
    applyUserActions: async (list) => {
      const out = { retValues: [] };
      for (const a of list) {
        actions.push(JSON.parse(JSON.stringify(a)));
        if (readOnly) throw new Error('Blocked by table read access rules (simulation)');
        const [kind, tableId] = a;
        if (kind === 'AddTable') {
          const real = tables[tableId] ? `${tableId}2` : tableId; // comme Grist : un nom pris est suffixé, jamais une erreur
          addTable(real, a[2], []);
          out.retValues.push({ table_id: real, columns: a[2].map((c) => c.id) });
        } else if (kind === 'AddColumn') {
          tables[tableId][a[2]] = tables[tableId].id.map(() => defaults[a[3].type]);
          out.retValues.push({ colId: a[2] });
        } else if (kind === 'AddRecord') {
          const t = tables[tableId];
          const id = t.id.length + 1;
          t.id.push(id);
          Object.keys(t).filter((k) => k !== 'id').forEach((k) => t[k].push(a[3][k] !== undefined ? a[3][k] : ''));
          out.retValues.push(id);
        } else if (kind === 'UpdateRecord') {
          const t = tables[tableId];
          const i = t.id.indexOf(a[2]);
          Object.keys(a[3]).forEach((k) => { t[k][i] = a[3][k]; });
          out.retValues.push(null);
        } else out.retValues.push(null);
      }
      return out;
    }
  } };
  // Une table née « ailleurs » (un autre onglet, une autre personne) : sans passer par le widget.
  const bornElsewhere = (name, cols, rows) => addTable(name, cols, rows);
  return { grist, tables, actions, fetches, listings, bornElsewhere };
}

// Le vrai `js/grist-api.js` (ou une version fautive de son texte) dans un contexte vm branché sur ce faux document.
function loadApi(doc, source) {
  const warnings = [];
  const errors = [];
  const sandbox = { console: { error: (...a) => errors.push(a.join(' ')), log() {}, warn: (...a) => warnings.push(a.join(' ')) }, setTimeout: (fn) => { fn(); return 0; } };
  sandbox.window = sandbox;
  sandbox.GristBI = { data, i18n, state: require('../js/state.js') };
  vm.runInNewContext(read('js', 'config-names.js'), sandbox);
  sandbox.grist = doc.grist;
  vm.runInNewContext(source || read('js', 'grist-api.js'), sandbox);
  return { api: sandbox.GristBI.api, warnings, errors };
}

const pagesOf = (cfg) => Array.from(cfg.pages, (p) => p.id); // `Array.from` : un tableau de CE contexte (celui du vm a un autre prototype, deepStrictEqual le refuserait)
const touchesConfig = (doc) => doc.actions.filter((a) => a[1] === CONFIG);
const addTables = (doc) => doc.actions.filter((a) => a[0] === 'AddTable' && a[1] === CONFIG);
const savePage = (api, table, extra) => api.saveConfig(table, [{ id: 'p1', name: 'Page 1', tiles: [] }], 'p1', [], null, extra, undefined);
const SAVED_ROW = { TableId: 'Ventes', ConfigJSON: SAVED, Name: 'Ventes', ReportType: 'rapport', ModifiedAt: 1 };

// Chaque scénario lève une assertion s'il trouve un défaut : le même code sert aux fautes volontaires, qui doivent en faire échouer au moins un.
const SCENARIOS = {
  async 'document sans table de configuration : lire un rapport ne crée rien'(source) {
    const doc = makeDoc();
    const { api, warnings, errors } = loadApi(doc, source);
    await api.readDocumentSchema(); // la lecture du démarrage (fenêtre de mise à jour des noms)
    const cfg = await api.loadConfig('Ventes');
    assert.deepStrictEqual(pagesOf(cfg), ['page_default'], 'un tableau de bord vierge, d\'une seule page');
    assert.strictEqual(cfg.pages[0].tiles.length, 0, 'sans tuile');
    assert.strictEqual(await api.loadConfigById(1), null, 'aucun rapport à ouvrir par son numéro');
    assert.strictEqual(await api.loadConfigById('7'), null);
    assert.strictEqual(await api.latestReportTableId(['Ventes']), '', 'aucune table de départ tirée d\'un rapport qui n\'existe pas');
    assert.deepStrictEqual(doc.actions, [], 'aucune écriture du tout');
    assert.strictEqual(doc.tables[CONFIG], undefined, 'la table n\'existe pas');
    assert.ok(!doc.fetches.includes(CONFIG), 'la table absente n\'est pas lue non plus (une lecture qui lève, un avertissement pour rien)');
    assert.deepStrictEqual(warnings.concat(errors), [], 'rien dans la console');
  },

  async 'le premier enregistrement crée la table, une seule fois'(source) {
    const doc = makeDoc();
    const { api } = loadApi(doc, source);
    await api.readDocumentSchema();
    await api.loadConfig('Ventes');
    assert.strictEqual(touchesConfig(doc).length, 0, 'ouvert, regardé : rien');
    const rowId = await savePage(api, 'Ventes');
    assert.strictEqual(addTables(doc).length, 1, 'le premier geste crée la table');
    assert.ok(doc.tables[CONFIG], 'elle existe');
    assert.deepStrictEqual(Object.keys(doc.tables[CONFIG]).filter((k) => k !== 'id').sort(), COLS.map((c) => c.id).sort(), 'ses six colonnes, aux noms anglais');
    assert.strictEqual(doc.tables[CONFIG].id.length, 1, 'une ligne');
    assert.strictEqual(typeof rowId, 'number');
    assert.strictEqual(doc.tables[CONFIG].TableId[0], 'Ventes');
    await savePage(api, 'Ventes');
    await api.saveConfig('Ventes', [{ id: 'p2', name: 'Page 2', tiles: [] }], 'p2', [], null, undefined, undefined);
    assert.strictEqual(addTables(doc).length, 1, 'jamais une deuxième table');
    assert.strictEqual(doc.tables[CONFIG].id.length, 1, 'la même ligne est mise à jour');
    // La table est née : la lecture d'un autre rapport la trouve et ne la recrée pas, la ligne enregistrée se relit.
    const back = await api.loadConfig('Ventes');
    assert.deepStrictEqual(pagesOf(back), ['p2']);
    assert.strictEqual(addTables(doc).length, 1);
  },

  async 'plusieurs lectures puis un enregistrement : une seule naissance'(source) {
    const doc = makeDoc({ tables: { Clients: { cols: [{ id: 'Nom', type: 'Text' }], rows: [{ Nom: 'A' }] } } });
    const { api } = loadApi(doc, source);
    await api.readDocumentSchema();
    await api.loadConfig('Ventes');
    await api.loadConfig('Clients'); // « changer de table » avant tout geste
    await api.loadConfigById(3);
    await api.loadConfig('Ventes');
    assert.strictEqual(touchesConfig(doc).length, 0, 'trois lectures, rien d\'écrit');
    await Promise.all([savePage(api, 'Ventes'), savePage(api, 'Clients')]); // deux enregistrements simultanés
    assert.strictEqual(addTables(doc).length, 1, 'une seule naissance malgré deux enregistrements en même temps');
    assert.strictEqual(doc.tables[CONFIG2()] , undefined, 'aucune table orpheline suffixée');
  },

  async 'une lecture trop tôt (négociation d\'accès pas finie) ne fait ni rendre un tableau vierge ni créer une table'(source) {
    const doc = makeDoc({ config: { rows: [SAVED_ROW] }, raceCalls: 2 });
    const { api } = loadApi(doc, source);
    await api.readDocumentSchema(); // le premier contrôle de la session : c'est lui qui attend, et il trouve la table au 3e essai
    const cfg = await api.loadConfig('Ventes');
    assert.deepStrictEqual(pagesOf(cfg), ['p_saved'], 'le rapport enregistré est rendu, jamais un tableau vierge posé à sa place');
    assert.strictEqual(addTables(doc).length, 0, 'aucune table créée par-dessus la vraie');
  },

  async 'même chose quand c\'est la lecture du rapport qui pose le premier contrôle (sans lecture du schéma avant)'(source) {
    const doc = makeDoc({ config: { rows: [SAVED_ROW] }, raceCalls: 3 });
    const { api } = loadApi(doc, source);
    const cfg = await api.loadConfig('Ventes');
    assert.deepStrictEqual(pagesOf(cfg), ['p_saved'], 'la garde attend, puis trouve la table');
    assert.strictEqual(addTables(doc).length, 0);
    const byId = await api.loadConfigById(1);
    assert.strictEqual(byId && byId.tableId, 'Ventes');
  },

  async 'une lecture et un enregistrement simultanés partagent le même contrôle gardé'(source) {
    const doc = makeDoc({ config: { rows: [SAVED_ROW] }, raceCalls: 2 });
    const { api } = loadApi(doc, source);
    // Le débounce d'un enregistrement peut retomber PENDANT que la lecture attend : sans contrôle partagé, l'enregistrement se croirait le premier de la session... ou l'inverse.
    const [cfg] = await Promise.all([api.loadConfig('Ventes'), api.saveConfig('Ventes', [{ id: 'p9', name: 'Neuf', tiles: [] }], 'p9', [], null, undefined, undefined)]);
    assert.strictEqual(addTables(doc).length, 0, 'aucune table créée par-dessus la vraie, la course ne trompe aucun des deux');
    assert.ok(pagesOf(cfg).length >= 1);
    assert.strictEqual(doc.tables[CONFIG].id.length, 1, 'la ligne existante est mise à jour, pas doublée');
  },

  async 'une table née entre la lecture et le premier enregistrement n\'est pas recréée'(source) {
    const doc = makeDoc();
    const { api } = loadApi(doc, source);
    await api.readDocumentSchema();
    await api.loadConfig('Ventes'); // absente à ce moment-là
    doc.bornElsewhere(CONFIG, COLS, [SAVED_ROW]); // un autre onglet, une autre personne
    await savePage(api, 'Ventes');
    assert.strictEqual(addTables(doc).length, 0, 'jamais un AddTable par-dessus une table née entre-temps (Grist la suffixerait : une table orpheline)');
    assert.ok(!doc.tables[`${CONFIG}2`], 'aucune table suffixée');
    assert.strictEqual(doc.tables[CONFIG].id.length, 1, 'la ligne de l\'autre onglet est mise à jour');
  },

  async 'une table née entre deux lectures est vue par la seconde'(source) {
    const doc = makeDoc();
    const { api } = loadApi(doc, source);
    await api.readDocumentSchema();
    assert.deepStrictEqual(pagesOf(await api.loadConfig('Ventes')), ['page_default']);
    doc.bornElsewhere(CONFIG, COLS, [SAVED_ROW]);
    assert.deepStrictEqual(pagesOf(await api.loadConfig('Ventes')), ['p_saved'], 'la lecture suivante ne répète pas « absente »');
    assert.strictEqual(addTables(doc).length, 0);
  },

  async 'lecture seule : aucune tentative d\'écriture à l\'ouverture'(source) {
    const doc = makeDoc({ readOnly: true });
    const { api, warnings, errors } = loadApi(doc, source);
    await api.readDocumentSchema();
    const cfg = await api.loadConfig('Ventes');
    assert.deepStrictEqual(pagesOf(cfg), ['page_default']);
    assert.strictEqual(await api.loadConfigById(2), null);
    assert.deepStrictEqual(doc.actions, [], 'pas une seule écriture tentée (donc pas un AddTable refusé, pas un avertissement)');
    assert.deepStrictEqual(warnings.concat(errors), []);
  },

  async 'la mise à jour des noms remet le contrôle à zéro'(source) {
    const doc = makeDoc();
    const { api } = loadApi(doc, source);
    await api.readDocumentSchema();
    assert.deepStrictEqual(pagesOf(await api.loadConfig('Ventes')), ['page_default']);
    doc.bornElsewhere(CONFIG, COLS, [SAVED_ROW]);
    api.afterNamesUpdate(); // ce que `runNamesUpdate` fait en sortant de la fenêtre
    assert.deepStrictEqual(pagesOf(await api.loadConfig('Ventes')), ['p_saved']);
    assert.strictEqual(addTables(doc).length, 0);
  },

  async 'table existante : lue comme avant, ses colonnes d\'avant la consigne 007 complétées comme avant'(source) {
    const old = [{ id: 'TableId', type: 'Text' }, { id: 'ConfigJSON', type: 'Text' }];
    const doc = makeDoc({ config: { cols: old, rows: [{ TableId: 'Ventes', ConfigJSON: SAVED }] } });
    const { api } = loadApi(doc, source);
    await api.readDocumentSchema();
    assert.deepStrictEqual(pagesOf(await api.loadConfig('Ventes')), ['p_saved']);
    assert.strictEqual(addTables(doc).length, 0, 'une table qui existe n\'est jamais recréée');
    const added = doc.actions.filter((a) => a[0] === 'AddColumn').map((a) => a[2]).sort();
    assert.deepStrictEqual(added, ['ModifiedAt', 'ModifiedBy', 'Name', 'ReportType'], 'les colonnes qui manquaient sont ajoutées, comme avant la consigne 033 (une table existante, pas une naissance)');
    assert.strictEqual(doc.actions.filter((a) => a[0] === 'UpdateRecord' || a[0] === 'AddRecord').length, 0, 'aucune ligne écrite par une lecture');
  },

  async 'table existante et vide (née d\'une session d\'avant) : lire ne l\'écrit pas'(source) {
    const doc = makeDoc({ config: { rows: [] } });
    const { api } = loadApi(doc, source);
    await api.readDocumentSchema();
    assert.deepStrictEqual(pagesOf(await api.loadConfig('Ventes')), ['page_default']);
    assert.strictEqual(await api.loadConfigById(1), null);
    assert.deepStrictEqual(doc.actions, [], 'aucune écriture');
  }
};
// Un nom de table suffixée que Grist poserait si l'on recréait la table par-dessus une table qui existe déjà.
function CONFIG2() { return `${CONFIG}2`; }

// Des fautes volontaires dans le texte de `js/grist-api.js` : chacune doit faire échouer au moins un scénario.
const FAULTS = [
  ['loadConfig recrée la table à la lecture (le comportement d\'avant la 033)',
    '      if (!(await configTableExistsForRead())) return singlePageConfig([], [], null);\n      const configTable',
    '      await ensureConfigTableExists();\n      const configTable'],
  ['loadConfigById recrée la table à la lecture',
    '    if (!(await configTableExistsForRead())) return null;',
    '    await ensureConfigTableExists();'],
  ['la lecture ne regarde pas si la table existe (elle lit une table absente)',
    '    if (!found) return false;\n    await ensureConfigTableExists();\n    return true;',
    '    await ensureConfigTableExists();\n    return true;'],
  ['la lecture se fie à un seul contrôle sans garde contre la course',
    '    let found = await probeConfigTable();',
    '    _raceGuardArmed = false;\n    let found = tableExistsIn(await listAllTablesCached(), CONFIG_TABLE);'],
  ['la lecture ne refait pas de contrôle frais pour une table née depuis',
    '    if (!found && asked) {\n      // Le contrôle gardé date',
    '    if (false) {\n      // Le contrôle gardé date'],
  ['l\'enregistrement crée la table sans contrôle frais (une table née entre-temps est recréée par-dessus)',
    '      if (!alreadyExists && asked) {',
    '      if (false) {'],
  ['le contrôle n\'est pas partagé : chaque appel refait le sien',
    '    if (!_configProbe) _configProbe = tableExistsConfirmed(CONFIG_TABLE);\n    return _configProbe;',
    '    return tableExistsConfirmed(CONFIG_TABLE);'],
  ['le contrôle du démarrage n\'est pas celui des lectures (le schéma ne passe pas par le contrôle partagé)',
    '  async function readDocumentSchema() {\n    await probeConfigTable();',
    '  async function readDocumentSchema() {\n    await tableExistsConfirmed(CONFIG_TABLE);'],
  ['la mise à jour des noms ne remet pas le contrôle à zéro',
    '    _configProbe = null;\n    _rawTables = null;',
    '    _rawTables = null;'],
  ['la lecture crée la table si elle ne la trouve pas',
    '    if (!found) return false;\n    await ensureConfigTableExists();',
    '    if (!found) { await ensureConfigTableExists(); return true; }\n    await ensureConfigTableExists();'],
  ['saveConfig n\'attend plus la table (l\'écriture part avant sa naissance)',
    '    if (!tableId) return;\n    await ensureConfigTableExists();',
    '    if (!tableId) return;']
];

// Le câblage lu dans les sources.
function wiring(api = read('js', 'grist-api.js')) {
  const body = (name) => {
    const start = api.indexOf(`async function ${name}(`);
    assert.ok(start > 0, `${name} existe`);
    const end = api.indexOf('\n  }\n', start);
    return api.slice(start, end);
  };
  assert.ok(!/ensureConfigTableExists\(/.test(body('loadConfig')), 'loadConfig ne crée pas');
  assert.ok(!/ensureConfigTableExists\(/.test(body('loadConfigById')), 'loadConfigById ne crée pas');
  assert.ok(!/ensureConfigTableExists\(/.test(body('latestReportTableId')), 'la recherche de la table de départ ne crée pas');
  assert.ok(/ensureConfigTableExists\(\)/.test(body('saveConfig')), 'saveConfig crée la table (au premier enregistrement)');
  assert.strictEqual((api.match(/AddTable', CONFIG_TABLE/g) || []).length, 1, 'une seule création de la table de configuration dans tout le fichier');
  assert.ok(/function ensureConfigTableExists[\s\S]{0,2400}AddTable', CONFIG_TABLE/.test(api), '… et c\'est celle de ensureConfigTableExists');
  const code = api.split('\n').filter((line) => !/^\s*\/\//.test(line)).join('\n'); // sans les lignes de commentaire
  assert.strictEqual((code.match(/tableExistsConfirmed\(CONFIG_TABLE\)/g) || []).length, 1, 'le contrôle gardé de la table de configuration n\'est écrit qu\'une fois (probeConfigTable)');
  assert.ok(/function probeConfigTable[\s\S]{0,200}tableExistsConfirmed\(CONFIG_TABLE\)/.test(api), '… dans probeConfigTable');
  assert.ok(/async function readDocumentSchema\(\) \{\s*await probeConfigTable\(\);/.test(api), 'la lecture du schéma du démarrage passe par le contrôle partagé');
  assert.ok(/function afterNamesUpdate\(\) \{[^}]*_configProbe = null;/.test(api), 'la mise à jour des noms remet le contrôle à zéro');
  // Qui appelle quoi : seuls les chemins d'enregistrement écrivent BI_Dashboard_Config.
  const main = readMain();
  const blank = main.slice(main.indexOf('async function openBlankReport'), main.indexOf('async function openModelById'));
  assert.ok(blank.length > 100 && !/saveConfig|loadConfig|ensureConfigTable/.test(blank), '« Nouveau » (openBlankReport) n\'écrit ni ne crée rien par lui-même');
  const callers = (main.match(/GristBI\.api\.saveConfig\(/g) || []).length;
  assert.strictEqual(callers, 1, 'une seule voie d\'enregistrement dans l\'interface (runPendingSave/saveNow de js/main-session.js)');
  assert.ok(/GristBI\.api\.saveConfig\(p\.tableId/.test(read('js', 'main-session.js')), '… celle de la sauvegarde différée, déclenchée par un geste');
}

(async () => {
  const real = read('js', 'grist-api.js');
  let n = 0;
  for (const [name, fn] of Object.entries(SCENARIOS)) {
    await fn(real);
    n++;
    console.log(`OK ${name}`);
  }
  wiring();
  console.log('OK câblage : lecture sans création, une seule naissance dans le fichier, un seul contrôle gardé, « Nouveau » n\'écrit rien');

  for (const [label, from, to] of FAULTS) {
    assert.ok(real.includes(from), `la faute « ${label} » ne s'applique à rien : le texte à remplacer a changé`);
    const mutated = real.replace(from, to);
    assert.notStrictEqual(mutated, real);
    let seen = null;
    for (const [name, fn] of Object.entries(SCENARIOS)) {
      try { await fn(mutated); } catch (e) { seen = name; break; }
    }
    if (!seen) { try { wiring(mutated); } catch (e) { seen = 'câblage'; } } // certaines fautes ne changent que le chemin d'appel, pas le résultat : le câblage lu dans le texte les voit
    assert.ok(seen, `faute volontaire NON vue : ${label}`);
  }
  console.log(`OK ${FAULTS.length} fautes volontaires de grist-api.js, toutes vues`);
  console.log(`\nTOUT PASSE (${n} scénarios) : la table de configuration ne naît qu'au premier geste`);
})().catch((e) => { console.error(e); process.exit(1); });
