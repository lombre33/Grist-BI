/*
 * Les lectures du démarrage (js/grist-api.js, js/main-session.js:switchTable) — sans navigateur ni Grist :
 *
 *   node dev-tests/test-boot-reads.js
 *
 * Fil « Accélérer le premier affichage » (30/11/2026) : avant la première tuile, le widget faisait une quinzaine d'allers-retours EN FILE vers Grist
 * (types de colonnes lus en deux temps, puis formats en trois, puis schéma des liens en deux, puis la configuration), alors que ces lectures sont
 * indépendantes. Cet essai compte les allers-retours EN FILE (des « tours » : tout ce qui est demandé avant que Grist réponde compte pour un seul) :
 * un faux `grist.docApi` garde chaque lecture en attente, l'essai répond à toutes celles qui attendent (un tour), laisse le code redemander, et recommence.
 * Rien n'est mesuré à l'horloge : le résultat ne dépend ni de la machine ni de sa charge.
 *
 * Ce que ça garde :
 *  - `loadTable`, `readColumnFormats`, `readLinkSchema`, `refColumnsForTable`, `readDocumentSchema` : UN tour chacun (avant : 3, 3, 2, 2, 1) ;
 *  - des fonctions demandées dans le même instant PARTAGENT les lectures de `_grist_Tables` et `_grist_Tables_column` (une demande, pas trois) ;
 *  - jamais un schéma périmé : une lecture demandée APRÈS (même une micro-tâche plus tard) repart chez Grist et voit ce qui a changé ;
 *  - les mêmes résultats qu'avant (types, formats, réglages du document, tables liées, dates converties) ;
 *  - les pannes restent rattrapées comme avant : réglages du document illisibles -> options de colonne gardées ; colonnes illisibles -> repli vide ;
 *    aucune promesse rejetée sans écouteur ;
 *  - le câblage de `switchTable` : formats, schéma des liens et configuration partent ensemble et sont TOUS attendus avant de poser le tableau de bord ;
 *  - des fautes volontaires (lectures en file, partage retiré, partage éternel, panne non rattrapée…) que l'essai doit voir.
 */
'use strict';
const assert = require('assert');
const vm = require('vm');
const { read, readMain } = require('./lib/helpers.js');

let checks = 0;
function ok(cond, message) { checks++; assert.ok(cond, message); }
// Les objets rendus par le code essayé viennent d'un autre contexte `vm` (autre `Object.prototype`) : on compare leur forme JSON.
const plain = (value) => (value === undefined ? undefined : JSON.parse(JSON.stringify(value)));
function eq(actual, expected, message) { checks++; assert.deepStrictEqual(plain(actual), plain(expected), message); }

// Aucune promesse rejetée sans écouteur : une lecture partagée qu'un seul appelant rattrape ne doit jamais devenir une erreur de plus.
const unhandled = [];
process.on('unhandledRejection', (reason) => { unhandled.push(reason); });

const CONFIG = 'BI_Dashboard_Config';
const BASE_META = () => ({
  tables: { id: [1, 2, 3], tableId: ['Ventes', 'Clients', CONFIG] },
  columns: {
    id: [1, 2, 3, 4, 5, 6, 7],
    parentId: [1, 1, 1, 1, 2, 2, 3],
    colId: ['Date', 'Montant', 'Client', 'gristHelper_Display', 'Nom', 'Ville', 'ConfigJSON'],
    type: ['Date', 'Numeric', 'Ref:Clients', 'Any', 'Text', 'Text', 'Text'],
    widgetOptions: ['', '{"numMode":"currency","currency":"EUR","decimals":2}', '', '', '', '', '']
  },
  docInfo: { id: [1], documentSettings: ['{"locale":"fr-FR","currency":"EUR"}'] },
  ventes: { id: [1, 2], Date: [1700000000, 1700086400], Montant: [10, 20], Client: [1, 2] }
});

// Le faux Grist : chaque `fetchTable` reste en attente jusqu'à ce que l'essai réponde (un « tour »).
function fakeGrist(meta, options) {
  const opts = options || {};
  const state = { pending: [], log: [] };
  const answer = (name) => {
    if (name === '_grist_Tables') return meta.tables;
    if (name === '_grist_Tables_column') return meta.columns;
    if (name === '_grist_DocInfo') return meta.docInfo;
    if (name === 'Ventes') return meta.ventes;
    throw new Error(`table inattendue : ${name}`);
  };
  const docApi = {
    listTables: async () => ['Ventes', 'Clients', CONFIG],
    fetchTable(name) {
      state.log.push(name);
      if (opts.throwSync && opts.throwSync[name]) throw new Error(`échec immédiat ${name}`);
      return new Promise((resolve, reject) => {
        state.pending.push(() => {
          if (opts.reject && opts.reject[name]) reject(new Error(`échec ${name}`));
          else resolve(JSON.parse(JSON.stringify(answer(name))));
        });
      });
    },
    applyUserActions: async () => ({ retValues: [] })
  };
  return { docApi, state };
}

function loadApi(meta, options, transform) {
  const sandbox = { console: { error() {}, log() {}, warn() {} }, setTimeout };
  sandbox.window = sandbox;
  sandbox.GristBI = {
    data: require('../js/data.js'),
    format: require('../js/format.js'),
    state: require('../js/state.js'),
    i18n: { t: (k) => k, getLang: () => 'fr' }
  };
  vm.runInNewContext(read('js', 'config-names.js'), sandbox);
  const fake = fakeGrist(meta, options);
  sandbox.grist = { docApi: fake.docApi, ready() {} };
  const source = transform ? transform(read('js', 'grist-api.js')) : read('js', 'grist-api.js');
  vm.runInNewContext(source, sandbox);
  return { api: sandbox.GristBI.api, fake };
}

// Lance `run`, répond à toutes les lectures en attente à chaque tour, et rend { result, error, rounds, log }.
async function measure(fake, run) {
  const logStart = fake.state.log.length;
  let rounds = 0;
  let done = false;
  let result;
  let error = null;
  Promise.resolve().then(run).then((r) => { result = r; done = true; }, (e) => { error = e; done = true; });
  let idle = 0;
  while (!done) {
    await new Promise((resolve) => setImmediate(resolve)); // les micro-tâches du code essayé posent leurs demandes avant ce point
    if (!done && fake.state.pending.length) {
      idle = 0;
      rounds++;
      fake.state.pending.splice(0).forEach((answerIt) => answerIt());
    } else if (!done && ++idle > 200) {
      throw new Error('le code essayé n\'avance plus : aucune lecture en attente, aucun résultat');
    }
  }
  return { result, error, rounds, log: fake.state.log.slice(logStart) };
}

const count = (log, name) => log.filter((n) => n === name).length;

(async () => {
  // --- 1. Un seul tour par fonction, et les mêmes résultats qu'avant ---------------------------------------------------------------
  {
    const { api, fake } = loadApi(BASE_META());
    const load = await measure(fake, () => api.loadTable('Ventes'));
    eq(load.rounds, 1, 'loadTable : la table et le type de ses colonnes partent ensemble (un tour au lieu de trois)');
    ok(load.error === null, 'loadTable ne lève pas');
    eq(load.result.rows.map((r) => r.Date), ['2023-11-14', '2023-11-15'], 'loadTable : la colonne Date est reconnue et convertie en AAAA-MM-JJ');
    eq(load.result.rows.map((r) => r.Montant), [10, 20], 'loadTable : les autres colonnes sont intactes');
    eq(count(load.log, 'Ventes'), 1, 'loadTable lit la table une fois');

    const formats = await measure(fake, () => api.readColumnFormats('Ventes'));
    eq(formats.rounds, 1, 'readColumnFormats : colonnes et réglages du document partent ensemble (un tour au lieu de trois)');
    eq(Object.keys(formats.result.columns), ['Date', 'Montant', 'Client'], 'readColumnFormats : seules les colonnes de la table, jamais les colonnes d\'aide');
    eq(formats.result.columns.Montant, { type: 'Numeric', widgetOptions: '{"numMode":"currency","currency":"EUR","decimals":2}' }, 'readColumnFormats : type et options de la colonne');
    eq(formats.result.columns.Client.type, 'Ref:Clients', 'readColumnFormats : type de la Référence');
    ok(formats.result.docSettings && formats.result.docSettings.locale === 'fr-FR', 'readColumnFormats : réglages du document lus');

    const schema = await measure(fake, () => api.readLinkSchema());
    eq(schema.rounds, 1, 'readLinkSchema : un tour au lieu de deux');
    eq(schema.result.tables.map((t) => t.id), ['Ventes', 'Clients'], 'readLinkSchema : les tables de la personne, pas la table interne du widget');
    eq(schema.result.tables[0].columns.map((c) => c.id), ['Date', 'Montant', 'Client'], 'readLinkSchema : ni colonne d\'aide ni colonne d\'une autre table');

    const refs = await measure(fake, () => api.refColumnsForTable('Ventes'));
    eq(refs.rounds, 1, 'refColumnsForTable : un tour au lieu de deux');
    eq(refs.result, [{ colId: 'Client', targetTableId: 'Clients' }], 'refColumnsForTable : la Référence et sa table');

    const doc = await measure(fake, () => api.readDocumentSchema());
    eq(doc.rounds, 1, 'readDocumentSchema : un tour');
    eq(doc.result.tables.Clients, ['Nom', 'Ville'], 'readDocumentSchema : les colonnes de chaque table');
  }

  // --- 2. Des fonctions demandées ensemble partagent les lectures -----------------------------------------------------------------
  {
    const { api, fake } = loadApi(BASE_META());
    const wave = await measure(fake, () => Promise.all([api.readColumnFormats('Ventes'), api.readLinkSchema(), api.loadTable('Ventes')]));
    eq(wave.rounds, 1, 'la vague du démarrage (formats, schéma des liens, table) : un seul tour');
    eq(count(wave.log, '_grist_Tables'), 1, 'une seule lecture de _grist_Tables pour trois fonctions demandées ensemble');
    eq(count(wave.log, '_grist_Tables_column'), 1, 'une seule lecture de _grist_Tables_column');
    eq(count(wave.log, '_grist_DocInfo'), 1, 'une seule lecture des réglages du document');
    eq(count(wave.log, 'Ventes'), 1, 'une seule lecture de la table');
    eq(wave.result[0].columns.Date.type, 'Date', 'les trois résultats sont complets : formats');
    eq(wave.result[1].tables.length, 2, 'les trois résultats sont complets : schéma des liens');
    eq(wave.result[2].rows[0].Date, '2023-11-14', 'les trois résultats sont complets : dates');
  }

  // --- 3. Jamais un schéma périmé --------------------------------------------------------------------------------------------------
  {
    const meta = BASE_META();
    const { api, fake } = loadApi(meta);
    const first = await measure(fake, () => api.readLinkSchema());
    eq(first.result.tables.length, 2, 'avant le changement : deux tables');
    // Quelqu'un ajoute une table (AddTable) : la lecture suivante, demandée APRÈS, doit la voir.
    meta.tables.id.push(4); meta.tables.tableId.push('Equipes');
    const second = await measure(fake, () => api.readLinkSchema());
    eq(second.result.tables.map((t) => t.id), ['Ventes', 'Clients', 'Equipes'], 'une lecture demandée après un changement le voit (rien n\'est gardé d\'un appel à l\'autre)');
    eq(count(second.log, '_grist_Tables'), 1, '… parce qu\'elle repart bien chez Grist');
    // Même une micro-tâche plus tard : la demande en vol n'est plus partagée.
    const { api: api2, fake: fake2 } = loadApi(BASE_META());
    const late = await measure(fake2, async () => {
      const a = api2.readLinkSchema();
      await null;
      const b = api2.readLinkSchema();
      return Promise.all([a, b]);
    });
    eq(count(late.log, '_grist_Tables'), 2, 'une demande faite un instant plus tard n\'est pas rattachée à la précédente (seul le même instant partage)');
  }

  // --- 4. Les pannes restent rattrapées comme avant ---------------------------------------------------------------------------------
  {
    const a = loadApi(BASE_META(), { reject: { _grist_DocInfo: true } });
    const f1 = await measure(a.fake, () => a.api.readColumnFormats('Ventes'));
    ok(f1.error === null && Object.keys(f1.result.columns).length === 3, 'réglages du document illisibles : les options de colonne sont gardées');
    eq(f1.result.docSettings, null, '… et les réglages valent null');

    const b = loadApi(BASE_META(), { throwSync: { _grist_DocInfo: true } });
    const f2 = await measure(b.fake, () => b.api.readColumnFormats('Ventes'));
    ok(f2.error === null && Object.keys(f2.result.columns).length === 3 && f2.result.docSettings === null, 'réglages du document qui lèvent tout de suite : même repli');

    const c = loadApi(BASE_META(), { reject: { _grist_Tables_column: true } });
    const f3 = await measure(c.fake, () => c.api.readColumnFormats('Ventes'));
    eq(f3.result, { columns: {}, docSettings: null }, 'colonnes illisibles : repli vide (format des nombres Automatique)');
    const f4 = await measure(c.fake, () => c.api.readLinkSchema());
    eq(f4.result, { tables: [] }, 'colonnes illisibles : aucun schéma des liens');
    const f5 = await measure(c.fake, () => c.api.refColumnsForTable('Ventes'));
    eq(f5.result, [], 'colonnes illisibles : aucune clé de jointure suggérée');
    const f6 = await measure(c.fake, () => c.api.loadTable('Ventes'));
    ok(f6.error === null, 'colonnes illisibles : la table se charge quand même');
    eq(f6.result.rows.map((r) => r.Date), [1700000000, 1700086400], 'colonnes illisibles : les dates restent des nombres (comme avant), rien d\'inventé');

    const d = loadApi(BASE_META());
    const f7 = await measure(d.fake, () => d.api.readColumnFormats('Inconnue'));
    eq(f7.result, { columns: {}, docSettings: null }, 'table absente des métadonnées : repli vide');
  }
  await new Promise((resolve) => setImmediate(resolve));
  eq(unhandled.length, 0, 'aucune promesse rejetée sans écouteur');

  // --- 5. Le câblage de switchTable --------------------------------------------------------------------------------------------------
  {
    const main = readMain();
    const body = main.slice(main.indexOf('async function switchTable'), main.indexOf('async function openReportById'));
    ok(/const formatsRead = refreshColumnFormats\(tableId, isNewTable\);/.test(body), 'switchTable lance la lecture des formats sans l\'attendre tout de suite');
    ok(/const linkRead = isNewTable \? refreshLinkSchema\(tableId\) : null;/.test(body), 'switchTable lance la lecture du schéma des liens avec elle');
    ok(/const configRead = report \? report\.config : GristBI\.api\.loadConfig\(tableId\);/.test(body), 'switchTable lance la lecture de la configuration avec elles');
    ok(/const \[saved\] = await Promise\.all\(\[configRead, formatsRead, linkRead\]\);/.test(body), 'les trois sont attendues ensemble avant de poser le tableau de bord');
    ok(body.indexOf('Promise.all([configRead, formatsRead, linkRead])') < body.indexOf('store.setPages(saved.pages'), '… et AVANT store.setPages : les formats sont prêts au premier dessin');
    ok(/\} else \{\s*await formatsRead;\s*\}\s*await applyBlend\(currentBlend\);/.test(body), 'sans changement de table, les formats sont quand même attendus avant applyBlend');
    ok(body.indexOf('store.clearFilter()') < body.indexOf('GristBI.api.loadConfig(tableId)'), 'la remise à zéro de l\'affichage précède la lecture de la configuration, comme avant');
    const api = read('js', 'grist-api.js');
    ok(!/await grist\.docApi\.fetchTable\('_grist_Tables(_column)?'\)/.test(api), 'grist-api.js ne lit plus les tables système une à une');
    ok(/Promise\.all\(\[grist\.docApi\.fetchTable\(tableId\), realDateColumnIds\(tableId\)\]\)/.test(api), 'loadTable lit la table et les types de colonnes ensemble');
  }

  unhandled.length = 0; // les fautes volontaires ci-dessous peuvent, elles, laisser une promesse rejetée sans écouteur : c'est ce qu'elles prouvent
  // --- 6. Fautes volontaires : l'essai doit les voir --------------------------------------------------------------------------------
  {
    const mutate = (from, to) => (source) => {
      assert.ok(source.includes(from), `faute impossible à poser, motif absent : ${from.slice(0, 60)}`);
      return source.replace(from, to);
    };
    const mutateAll = (pairs) => (source) => pairs.reduce((acc, [from, to]) => mutate(from, to)(acc), source);
    const wave = (api) => Promise.all([api.readColumnFormats('Ventes'), api.readLinkSchema(), api.loadTable('Ventes')]);
    const faults = [
      ['lectures système en file (une après l\'autre)',
        mutate("return Promise.all([readSystemTable('_grist_Tables'), readSystemTable('_grist_Tables_column')]);",
          "return (async () => { const t = await readSystemTable('_grist_Tables'); const c = await readSystemTable('_grist_Tables_column'); return [t, c]; })();"),
        async (api, fake) => (await measure(fake, () => api.readLinkSchema())).rounds === 1],
      ['table lue avant les types de colonnes',
        mutate('const [table, dateColumnIds] = await Promise.all([grist.docApi.fetchTable(tableId), realDateColumnIds(tableId)]);',
          'const table = await grist.docApi.fetchTable(tableId); const dateColumnIds = await realDateColumnIds(tableId);'),
        async (api, fake) => (await measure(fake, () => api.loadTable('Ventes'))).rounds === 1],
      ['réglages du document lus après les colonnes',
        mutateAll([["const docSettingsRead = new Promise((resolve) => resolve(readSystemTable('_grist_DocInfo'))).then(", "const docSettingsRead = () => new Promise((resolve) => resolve(readSystemTable('_grist_DocInfo'))).then("],
          ['const docSettings = await docSettingsRead;', 'const docSettings = await docSettingsRead();']]),
        async (api, fake) => (await measure(fake, () => api.readColumnFormats('Ventes'))).rounds === 1],
      ['aucune lecture partagée',
        mutate('let read = _systemReads.get(name);', 'let read;'),
        async (api, fake) => count((await measure(fake, () => wave(api))).log, '_grist_Tables') === 1],
      ['lecture partagée pour toujours (schéma périmé)',
        mutate('Promise.resolve().then(() => { if (_systemReads.get(name) === read) _systemReads.delete(name); });', ''),
        async (api, fake) => {
          await measure(fake, () => api.readLinkSchema());
          const again = await measure(fake, () => api.readLinkSchema());
          return count(again.log, '_grist_Tables') === 1;
        }],
      ['réglages du document illisibles non rattrapés',
        mutate(".catch(() => null); // réglages du document illisibles : les options de colonne restent utilisables", '; // faute'),
        async (api, fake, options) => {
          const r = await measure(fake, () => api.readColumnFormats('Ventes'));
          return Object.keys((r.result && r.result.columns) || {}).length === 3;
        }, { reject: { _grist_DocInfo: true } }],
      ['colonnes illisibles non rattrapées par readLinkSchema',
        mutate("console.warn('[GristBI] schéma du document (_grist_Tables_column) illisible : aucune colonne des tables liées ne sera proposée', e);\n      return empty;", "throw e;"),
        async (api, fake) => { const r = await measure(fake, () => api.readLinkSchema()); return r.error === null; }, { reject: { _grist_Tables_column: true } }]
    ];
    for (const [name, transform, passes, options] of faults) {
      let source;
      try { source = transform(read('js', 'grist-api.js')); } catch (e) { assert.fail(`faute « ${name} » : ${e.message}`); }
      const { api, fake } = loadApi(BASE_META(), options, () => source);
      let verdict;
      try { verdict = await passes(api, fake, options); } catch (e) { verdict = false; }
      checks++;
      assert.ok(verdict === false, `la faute « ${name} » n'est pas vue par l'essai`);
    }
    // Le même contrôle sur le vrai code doit, lui, passer.
    for (const [name, , passes, options] of faults) {
      const { api, fake } = loadApi(BASE_META(), options);
      checks++;
      assert.ok(await passes(api, fake, options), `le vrai code échoue à la vérification « ${name} »`);
    }
  }
  console.log(`\nTOUT PASSE (${checks} vérifications) : lectures du démarrage`);
})().catch((e) => { console.error(e); process.exit(1); });
