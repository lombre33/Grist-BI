/*
 * Page d'ouverture d'une VUE de Grist (demande d'Antoine, 30/11/2026) : sur une vue (un widget posé sur une page de Grist), on choisit la page du tableau
 * de bord sur laquelle le widget s'ouvre pour tous ceux qui y arrivent. Le widget l'ENREGISTRE LUI-MÊME dans les options de sa section
 * (`_grist_Views_section`, `js/widget-sections.js`) : jamais le bouton « Enregistrer » de Grist, que personne n'utilise dans l'interface d'un widget.
 * Lancer : node dev-tests/test-view-default.js
 *
 * Quatre blocs, chacun rejoué sur des versions FAUTIVES du fichier qu'il garde (une faute non vue fait échouer l'essai) :
 *   1. les réglages purs de `js/state.js` (table de départ préférée, lecture d'un réglage, page de départ) ;
 *   2. `js/widget-sections.js` sur un FAUX DOCUMENT qui rejoue ce que Grist fait des options d'une section (écho `onOptions` de SA section seulement) ;
 *   3. le pont `js/grist-api.js` (démarrage, lecture, écriture, file d'attente) branché sur ce même faux document ;
 *   4. le câblage (ordre des scripts, Réglages, onglet marqué, démarrage) lu dans les sources.
 * Ce que le faux document ne prouve pas : le comportement d'un VRAI Grist (l'écho de `onOptions` après une écriture dans `_grist_Views_section`, le droit
 * d'écrire cette table pour une personne qui n'est pas propriétaire) — lu dans les sources de Grist, jamais rejoué : voir HYPOTHESES.md.
 */
'use strict';
const assert = require('assert');
const vm = require('vm');
const state = require('../js/state.js');
const sections = require('../js/widget-sections.js');
const internalPages = require('../js/internal-pages.js');
const data = require('../js/data.js');
const i18n = require('../js/i18n.js');
const { read, readMain } = require('./lib/helpers.js');

let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.deepStrictEqual(a, b, msg); };
// Les objets qui sortent du `vm` (le pont) ont d'autres prototypes : comparés par leur contenu.
const norm = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const eqj = (a, b, msg) => eq(norm(a), norm(b), msg);
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// ---- 1. js/state.js : table de départ préférée, lecture d'un réglage, page de départ ------------------------------------------------------------
function stateChecks(mod) {
  const pick = mod.pickStartTable;
  const tables = ['Alpha', 'Beta', 'Gamma'];
  eq(pick({ available: tables, preferred: 'Gamma', remembered: 'Beta', latest: 'Alpha' }), 'Gamma', 'le réglage de la vue passe avant la mémoire et le rapport récent');
  eq(pick({ available: tables, preferred: 'Zèbre', remembered: 'Beta' }), 'Beta', 'une table du réglage qui n\'existe plus : la mémoire prend le relais');
  eq(pick({ available: tables, preferred: '', remembered: 'Beta' }), 'Beta', 'réglage vide : ignoré');
  eq(pick({ available: tables, preferred: 5, remembered: 'Beta' }), 'Beta', 'réglage qui n\'est pas du texte : ignoré');
  eq(pick({ available: tables, remembered: 'Beta' }), 'Beta', 'sans réglage : comme avant');
  eq(pick({ available: [], preferred: 'Alpha' }), '', 'aucune table : rien');

  const from = mod.viewDefaultFromOptions;
  const good = { defaultView: { table: 'Ventes', page: 'page_2', pageName: 'Analyse' } };
  eq(from(good), { table: 'Ventes', page: 'page_2', pageName: 'Analyse' }, 'un réglage bien formé');
  eq(from({ defaultView: { table: 'Ventes', page: 'page_2' } }), { table: 'Ventes', page: 'page_2', pageName: '' }, 'le nom de la page est facultatif');
  eq(from({ defaultView: { table: 'Ventes', page: 'page_2', pageName: 7 } }), { table: 'Ventes', page: 'page_2', pageName: '' }, 'un nom qui n\'est pas du texte : vide');
  for (const [label, value] of [
    ['absent', {}], ['nul', null], ['texte', 'x'], ['tableau', []], ['nombre', 3], ['défaut nul', { defaultView: null }],
    ['défaut en tableau', { defaultView: [] }], ['défaut en texte', { defaultView: 'Ventes' }], ['sans table', { defaultView: { page: 'p' } }],
    ['sans page', { defaultView: { table: 'T' } }], ['table vide', { defaultView: { table: '', page: 'p' } }], ['page vide', { defaultView: { table: 'T', page: '' } }],
    ['table en nombre', { defaultView: { table: 1, page: 'p' } }], ['page en objet', { defaultView: { table: 'T', page: {} } }],
    ['table trop longue', { defaultView: { table: 'x'.repeat(161), page: 'p' } }], ['page avec un retour à la ligne', { defaultView: { table: 'T', page: 'p\nq' } }]
  ]) eq(from(value), null, 'réglage mal formé ignoré : ' + label);
  eq(from(Object.create({ defaultView: { table: 'T', page: 'p' } })), null, 'une clé héritée n\'est pas un réglage');
  eq(from(JSON.parse('{"__proto__":{"defaultView":{"table":"T","page":"p"}}}')), null, 'une clé __proto__ hostile n\'est pas un réglage');

  const to = mod.viewDefaultOptions;
  const def = { table: 'Ventes', page: 'page_2', pageName: 'Analyse' };
  eq(to(null, def), { defaultView: def }, 'poser sans autre option');
  eq(to({ autre: 1 }, def), { autre: 1, defaultView: def }, 'poser : les autres options restent');
  eq(to({ autre: 1, defaultView: { table: 'Old', page: 'x' } }, def), { autre: 1, defaultView: def }, 'poser remplace l\'ancien réglage');
  eq(to({ autre: 1, defaultView: def }, null), { autre: 1 }, 'retirer : les autres options restent');
  eq(to({ defaultView: def }, null), null, 'retirer le seul réglage : plus aucune option');
  eq(to(null, null), null, 'rien à retirer');
  eq(to({ autre: 1 }, { table: '', page: 'p' }), undefined, 'un réglage mal formé est refusé, jamais écrit');
  eq(to({ autre: 1 }, { table: 'T' }), undefined, 'sans page : refusé');
  const kept = to({ a: 1 }, { table: 'T', page: 'p', pageName: 'N', extra: 'x' });
  eq(Object.keys(kept.defaultView).sort(), ['page', 'pageName', 'table'], 'seules les trois clés connues sont écrites');
  const input = Object.freeze({ autre: 1, defaultView: Object.freeze({ table: 'T', page: 'p' }) });
  to(input, def);
  to(input, null);
  const hostile = to(JSON.parse('{"__proto__":{"polluted":true},"a":1}'), def);
  ok(({}).polluted === undefined && Object.getPrototypeOf(hostile) === Object.prototype, 'une clé __proto__ ne change aucun prototype');
  ok(Object.prototype.hasOwnProperty.call(hostile, '__proto__'), '… elle reste une clé comme une autre');

  const pages = [{ id: 'page_1' }, { id: 'page_2' }, { id: 'page_3' }];
  const sp = mod.startPageFor;
  eq(sp(pages, 'page_1', { table: 'Ventes', page: 'page_3' }, 'Ventes'), 'page_3', 'le réglage de la vue passe avant la dernière page vue');
  eq(sp(pages, 'page_1', { table: 'Autre', page: 'page_3' }, 'Ventes'), 'page_1', 'un réglage d\'une AUTRE table ne vaut pas pour celle-ci');
  eq(sp(pages, 'page_1', { table: 'Ventes', page: 'page_9' }, 'Ventes'), 'page_1', 'une page disparue : la dernière page vue');
  eq(sp(pages, 'page_9', { table: 'Ventes', page: 'page_9' }, 'Ventes'), '', 'ni l\'une ni l\'autre n\'existe : rien');
  eq(sp(pages, 'page_2', null, 'Ventes'), 'page_2', 'sans réglage : la dernière page vue, comme avant');
  eq(sp([], 'page_1', { table: 'Ventes', page: 'page_1' }, 'Ventes'), '', 'aucune page');
  eq(sp(null, '', null, 'Ventes'), '', 'entrées nulles');
  eq(sp([null, 3, { id: 'page_2' }], 'x', { table: 'Ventes', page: 'page_2' }, 'Ventes'), 'page_2', 'des entrées abîmées ne font pas échouer');
}

function mutantsOf(file, label, build, mutations) {
  const source = read('js', file);
  let seen = 0;
  for (const [what, from, to] of mutations) {
    assert.ok(source.includes(from), 'mutation introuvable dans ' + file + ' : ' + what);
    let caught = false;
    try { build(source.replace(from, to)); } catch (e) { caught = true; }
    ok(caught, 'FAUTE NON VUE (' + label + ') : ' + what);
    seen += 1;
  }
  return seen;
}

const loadModule = (source, deps) => {
  const mod = {};
  const box = { module: mod, require: (name) => (name === './internal-pages.js' ? internalPages : require(name)), self: {}, console };
  vm.runInNewContext(source, Object.assign(box, deps || {}));
  return mod.exports;
};

stateChecks(state);
console.log('OK js/state.js : table préférée, lecture et écriture d\'un réglage, page de départ (' + checks + ' vérifications)');
{
  const n = mutantsOf('state.js', 'state.js', (src) => stateChecks(loadModule(src)), [
    ['le réglage ne passe pas avant la mémoire', "if (inList(available, o.preferred)) return o.preferred;\n    if (inList(available, o.remembered))", "if (inList(available, o.remembered)) return o.remembered;\n    if (inList(available, o.preferred)) return o.preferred;\n    if (inList(available, o.remembered))"],
    ['une table préférée disparue est ouverte quand même', "if (inList(available, o.preferred)) return o.preferred;", "if (o.preferred) return o.preferred;"],
    ['un réglage sans page est accepté', "|| !isShortText(raw.page, VIEW_DEFAULT_TEXT_MAX)) return null;", ") return null;"],
    ['un réglage en tableau est accepté', "if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;", "if (!raw || typeof raw !== 'object') return null;"],
    ['une clé héritée est lue', "!hasOwn(options, VIEW_DEFAULT_KEY)) return null;", "!(VIEW_DEFAULT_KEY in options)) return null;"],
    ['un texte de 500 signes est accepté', "const VIEW_DEFAULT_TEXT_MAX = 160;", "const VIEW_DEFAULT_TEXT_MAX = 600;"],
    ['retirer le réglage efface aussi les autres options', "if (k !== VIEW_DEFAULT_KEY) Object.defineProperty(out, k,", "if (false) Object.defineProperty(out, k,"],
    ['retirer le seul réglage laisse un objet vide', "return Object.keys(out).length ? out : null;", "return out;"],
    ['un réglage mal formé est écrit', "if (!clean) return undefined;", "if (!clean) return out;"],
    ['les options sont copiées par affectation (prototype)', "Object.defineProperty(out, k, { value: options[k], enumerable: true, writable: true, configurable: true });", "out[k] = options[k];"],
    ['la page de départ ignore la table du réglage', "if (viewDefault && viewDefault.table === tableId && has(viewDefault.page)) return viewDefault.page;", "if (viewDefault && has(viewDefault.page)) return viewDefault.page;"],
    ['une page disparue est rendue', "if (viewDefault && viewDefault.table === tableId && has(viewDefault.page)) return viewDefault.page;", "if (viewDefault && viewDefault.table === tableId) return viewDefault.page;"]
  ]);
  console.log('OK ' + n + ' versions fautives de state.js vues');
}

// ---- 2. js/widget-sections.js sur un faux document --------------------------------------------------------------------------------------------
const SELF_URL = 'https://exemple.test/bi/?access=full&readonly=1&lang=fr';
const WIDGET_URL = 'https://exemple.test/bi/index.html';
const OTHER_URL = 'https://exemple.test/autre-widget/';

function sectionRow(id, url, widgetOptions, extra) {
  const customView = { mode: 'url', url, access: 'full' };
  if (widgetOptions) customView.widgetOptions = widgetOptions;
  return Object.assign({ id, parentId: 10 + id, parentKey: 'custom', options: JSON.stringify({ customView: JSON.stringify(customView), numFrozen: 1 }) }, extra || {});
}

// Ce que Grist fait des options d'une section : une ligne de `_grist_Views_section` ; sa section « à nous » (selfId) reçoit par `onOptions` un nouveau
// message dès que SES options enregistrées changent (comparaison profonde), après `delay` ms ; les autres sections ne reçoivent rien (leurs widgets sont
// d'autres iframes).
function makeDoc(rows, selfId, config) {
  const cfg = Object.assign({ delay: 3, noEcho: false, deny: false, denyAfter: Infinity }, config || {});
  const doc = { rows: rows.map((r) => Object.assign({}, r)), selfId, applies: [], fetches: 0, listeners: [], cfg };
  let lastEcho = null;
  doc.optionsOf = (id) => {
    const row = doc.rows.find((r) => r.id === id);
    return row ? sections.widgetOptionsOf(row) : null;
  };
  doc.table = () => {
    doc.fetches += 1;
    return { id: doc.rows.map((r) => r.id), parentId: doc.rows.map((r) => r.parentId), parentKey: doc.rows.map((r) => r.parentKey), options: doc.rows.map((r) => r.options) };
  };
  doc.send = (options) => doc.listeners.slice().forEach((cb) => cb(options, { accessLevel: 'full' }));
  doc.echo = (initial) => {
    if (cfg.noEcho) return;
    const now = doc.optionsOf(selfId);
    const text = JSON.stringify(now);
    if (!initial && text === lastEcho) return;
    lastEcho = text;
    setTimeout(() => doc.send(now ? JSON.parse(text) : null), initial ? 0 : cfg.delay);
  };
  doc.apply = async (actions) => {
    doc.applies.push(actions);
    if (cfg.deny || doc.applies.length > cfg.denyAfter) throw new Error('Access denied: schema edit required');
    if (cfg.failOn && cfg.failOn.indexOf(doc.applies.length) !== -1) throw new Error('réseau coupé');
    for (const a of actions) {
      if (a[0] !== 'UpdateRecord' || a[1] !== '_grist_Views_section') throw new Error('action inattendue ' + JSON.stringify(a));
      const row = doc.rows.find((r) => r.id === a[2]);
      if (row) Object.keys(a[3]).forEach((k) => { row[k] = a[3][k]; });
    }
    doc.echo(false);
    return { retValues: actions.map(() => null) };
  };
  doc.snapshot = () => JSON.stringify(doc.rows);
  let counter = 0;
  doc.port = (extra) => Object.assign({
    selfUrl: SELF_URL,
    echoTimeoutMs: 80,
    fetchSections: async () => doc.table(),
    apply: (actions) => doc.apply(actions),
    onEcho: (cb) => { doc.listeners.push(cb); return () => { doc.listeners = doc.listeners.filter((l) => l !== cb); }; },
    delay: sleep,
    token: () => 'tok' + (++counter),
    warn: () => {}
  }, extra || {});
  return doc;
}

const writesTo = (doc) => doc.applies.reduce((all, list) => all.concat(list.map((a) => a[2])), []);
const hasProbe = (doc) => doc.rows.some((r) => { const w = sections.widgetOptionsOf(r); return w && Object.prototype.hasOwnProperty.call(w, 'gristBiProbe'); });

function pureSectionChecks(S) {
  // strictObject / widgetOptionsOf / optionsTextWith
  eq(S.strictObject(null), { ok: true, obj: {} }, 'cellule nulle = objet vide');
  eq(S.strictObject(''), { ok: true, obj: {} }, 'cellule vide = objet vide');
  eq(S.strictObject('   '), { ok: true, obj: {} }, 'cellule blanche = objet vide');
  eq(S.strictObject('{"a":1}'), { ok: true, obj: { a: 1 } }, 'un objet en texte');
  for (const bad of ['{oops', '[1]', '3', '"x"', 'null', 7, []]) eq(S.strictObject(bad).ok, false, 'illisible, jamais lu comme vide : ' + JSON.stringify(bad));

  eq(S.widgetOptionsOf(sectionRow(1, WIDGET_URL, { a: 1 })), { a: 1 }, 'les options de widget d\'une ligne');
  eq(S.widgetOptionsOf(sectionRow(1, WIDGET_URL)), null, 'aucune option');
  eq(S.widgetOptionsOf({ options: '{oops' }), null, 'cellule illisible : aucune');
  eq(S.widgetOptionsOf({ options: JSON.stringify({ customView: '{oops' }) }), null, 'customView illisible : aucune');
  eq(S.widgetOptionsOf({ options: JSON.stringify({ customView: JSON.stringify({ widgetOptions: [1] }) }) }), null, 'options en tableau : aucune');
  eq(S.widgetOptionsOf(null), null, 'ligne nulle');

  const row = sectionRow(7, WIDGET_URL, { a: 1 }, { options: JSON.stringify({ customView: JSON.stringify({ mode: 'url', url: WIDGET_URL, access: 'full', widgetOptions: { a: 1 } }), numFrozen: 3, sortSpec: '[1]' }) });
  const text = S.optionsTextWith(row, { b: 2 });
  const parsed = JSON.parse(text);
  eq(Object.keys(parsed), ['customView', 'numFrozen', 'sortSpec'], 'le reste de la ligne est intact, dans le même ordre');
  eq([parsed.numFrozen, parsed.sortSpec], [3, '[1]'], '… avec ses valeurs');
  eq(typeof parsed.customView, 'string', 'customView reste un TEXTE JSON (comme Grist l\'écrit)');
  eq(JSON.parse(parsed.customView), { mode: 'url', url: WIDGET_URL, access: 'full', widgetOptions: { b: 2 } }, 'seul widgetOptions change');
  eq(JSON.parse(JSON.parse(S.optionsTextWith(row, null)).customView), { mode: 'url', url: WIDGET_URL, access: 'full' }, 'null retire la clé widgetOptions');
  eq(JSON.parse(JSON.parse(S.optionsTextWith(row, {})).customView).widgetOptions, undefined, 'un objet vide aussi (jamais `{}` écrit pour rien)');
  eq(S.optionsTextWith({ options: '{oops' }, { b: 2 }), null, 'cellule illisible : jamais écrasée');
  eq(S.optionsTextWith({ options: JSON.stringify({ customView: '{oops' }) }, { b: 2 }), null, 'customView illisible : jamais écrasé');
  eq(S.optionsTextWith({ options: '[]' }, { b: 2 }), null, 'options en tableau : jamais écrasées');
  const fresh = JSON.parse(S.optionsTextWith({ options: '' }, { b: 2 }));
  eq(JSON.parse(fresh.customView), { widgetOptions: { b: 2 } }, 'une cellule vide reçoit juste les options');
  const hostile = S.optionsTextWith({ options: JSON.stringify({ customView: '{"__proto__":{"polluted":true},"url":"u"}' }) }, { b: 2 });
  ok(({}).polluted === undefined && hostile.indexOf('__proto__') !== -1, 'une clé __proto__ reste une clé, aucun prototype ne change');
  eq(S.stripProbe({ a: 1, gristBiProbe: 'x' }), { a: 1 }, 'le jeton est retiré');
  eq(S.stripProbe(null), null, 'rien à retirer');
  const frozenOpts = Object.freeze({ a: 1, gristBiProbe: 'x' });
  S.stripProbe(frozenOpts);

  // candidates
  const table = {
    id: [1, 2, 3, 4, 5, 6, 7],
    parentKey: ['custom', 'custom', 'record', 'custom', 'custom', 'custom', 'custom.calendar'],
    options: [
      sectionRow(1, 'https://EXEMPLE.test/bi/').options,
      sectionRow(2, 'https://exemple.test/bi/index.html?x=1#y').options,
      sectionRow(3, WIDGET_URL).options,
      sectionRow(4, OTHER_URL).options,
      JSON.stringify({ customView: JSON.stringify({ widgetDef: { url: WIDGET_URL } }) }),
      '{oops',
      sectionRow(7, WIDGET_URL).options
    ]
  };
  eq(S.candidates(table, SELF_URL).map((c) => c.id), [1, 2, 5], 'les sections custom de CE widget : adresse comparée sans protocole, requête, index.html ni casse de l\'hôte');
  eq(S.candidates(table, '').length, 0, 'sans adresse : aucune');
  eq(S.candidates(table, 'about:blank').length, 0, 'adresse qui n\'est pas http(s) : aucune');
  eq(S.candidates(null, SELF_URL).length, 0, 'sans table : aucune');
  eq(S.candidates(table, 'https://exemple.test/autre-widget/').map((c) => c.id), [4], 'un autre widget : ses sections');
}

async function sectionFlowChecks(S, options) {
  const opts = options || {};
  const make = (rows, self, cfg) => makeDoc(rows, self, cfg);
  const run = (doc, extra) => S.locate(doc.port(extra));

  // Une seule section : c'est la nôtre.
  {
    const doc = make([sectionRow(5, WIDGET_URL)], 5);
    const before = doc.snapshot();
    const res = await run(doc);
    eq(res, { ok: true, id: 5 }, 'une seule section de ce widget : retrouvée');
    eq(doc.snapshot(), before, 'rien ne reste dans le document après la poignée de main (texte identique)');
  }
  // Plusieurs vues du même widget : la nôtre est repérée par SON jeton, les autres ne sont jamais écrites durablement.
  {
    const other = { defaultView: { table: 'Autre', page: 'p9', pageName: 'Neuf' }, reglage: 1 };
    const doc = make([
      sectionRow(3, WIDGET_URL, other), sectionRow(4, OTHER_URL, { x: 1 }), sectionRow(5, WIDGET_URL, { defaultView: { table: 'T', page: 'p1' } }), sectionRow(6, WIDGET_URL)
    ], 5);
    const before = doc.snapshot();
    const res = await run(doc);
    eq(res, { ok: true, id: 5 }, 'trois vues du widget : la bonne');
    eq(doc.snapshot(), before, 'après la poignée de main, le document est octet pour octet comme avant');
    ok(!writesTo(doc).includes(4), 'la section d\'un AUTRE widget n\'est jamais écrite');
    eq(doc.optionsOf(3), other, 'les réglages de l\'autre vue sont intacts');
    ok(!hasProbe(doc), 'aucun jeton ne reste');
    eq(doc.applies.length, 2, 'deux écritures seulement : les jetons, puis leur retrait (jamais une par section)');
  }
  // Un jeton étranger ne désigne pas notre section.
  {
    const doc = make([sectionRow(3, WIDGET_URL), sectionRow(5, WIDGET_URL)], 5, { delay: 20 });
    const port = doc.port();
    const stray = setTimeout(() => doc.send({ gristBiProbe: 'jeton-d-un-autre-widget' }), 2);
    const res = await S.locate(port);
    clearTimeout(stray);
    eq(res, { ok: true, id: 5 }, 'un message avec un jeton inconnu est ignoré');
  }
  // Aucune section de ce widget (hors de Grist, ou adresse que Grist ne connaît pas).
  {
    const doc = make([sectionRow(4, OTHER_URL)], 4);
    eq(await run(doc), { ok: false, why: 'no-section' }, 'aucune section de ce widget');
    eq(doc.applies.length, 0, 'et rien n\'est écrit');
  }
  // Grist n'envoie pas l'écho : pas de réponse, les jetons sont retirés.
  {
    const doc = make([sectionRow(3, WIDGET_URL), sectionRow(5, WIDGET_URL, { a: 1 })], 5, { noEcho: true });
    const before = doc.snapshot();
    const t0 = Date.now();
    eq(await run(doc), { ok: false, why: 'no-match' }, 'pas d\'écho : on le dit, on ne devine pas');
    ok(Date.now() - t0 < 1500, 'le délai d\'attente est celui du port');
    eq(doc.snapshot(), before, 'les jetons sont retirés même sans réponse');
  }
  // Écriture refusée.
  {
    const doc = make([sectionRow(5, WIDGET_URL)], 5, { deny: true });
    const before = doc.snapshot();
    const res = await run(doc);
    eq([res.ok, res.why], [false, 'denied'], 'droits insuffisants : « denied »');
    ok(/schema edit/.test(res.detail), 'avec le message de Grist');
    eq(doc.snapshot(), before, 'rien n\'a changé');
  }
  // Trop de sections pour être sûr.
  {
    const rows = [];
    for (let i = 1; i <= 25; i += 1) rows.push(sectionRow(i, WIDGET_URL));
    const doc = make(rows, 25);
    eq(await run(doc), { ok: false, why: 'too-many' }, 'plus de 24 vues : refusé');
    eq(doc.applies.length, 0, 'et rien n\'est écrit');
  }
  // Une cellule illisible n'est jamais écrasée, même pour y chercher notre section.
  {
    const rows = [sectionRow(3, WIDGET_URL, null, { options: JSON.stringify({ customView: '{oops' + WIDGET_URL, url: WIDGET_URL }) }), sectionRow(5, WIDGET_URL)];
    rows[0].options = '{"customView":"{\\"url\\":\\"' + WIDGET_URL + '\\"","x":'; // illisible, mais l'adresse n'est pas lisible non plus : pas candidate
    const doc = make(rows, 5);
    eq(await run(doc), { ok: true, id: 5 }, 'une cellule illisible d\'une autre section ne gêne pas');
    eq(doc.rows[0].options, rows[0].options, 'et reste telle quelle');
  }
  // Le retrait des jetons échoue : on ne lève rien, on le dit.
  {
    const warnings = [];
    const doc = make([sectionRow(5, WIDGET_URL)], 5, { denyAfter: 1 });
    const res = await run(doc, { warn: (m) => warnings.push(m) });
    eq(res, { ok: true, id: 5 }, 'la section est retrouvée même si le nettoyage échoue');
    ok(warnings.length === 1 && /jetons/.test(warnings[0]), 'le nettoyage raté est dit une fois');
  }

  // ---- update ---------------------------------------------------------------------------------------------------------------------------------
  const setDefault = (def) => (old) => state.viewDefaultOptions(S.stripProbe(old), def);
  const DEF = { table: 'Ventes', page: 'page_2', pageName: 'Analyse' };
  {
    const doc = make([sectionRow(3, WIDGET_URL, { defaultView: { table: 'Autre', page: 'p9' } }), sectionRow(5, WIDGET_URL, { reglage: 1 })], 5);
    const res = await S.update(doc.port(), 0, setDefault(DEF));
    eq([res.ok, res.id], [true, 5], 'poser le réglage : la bonne section');
    eq(doc.optionsOf(5), { reglage: 1, defaultView: DEF }, 'le réglage est écrit, les autres options restent');
    eq(doc.optionsOf(3), { defaultView: { table: 'Autre', page: 'p9' } }, 'l\'autre vue n\'a pas bougé');
    ok(!hasProbe(doc), 'aucun jeton ne reste');
    const lastWrite = doc.applies[doc.applies.length - 1];
    eq(lastWrite.length, 1, 'la dernière écriture ne touche qu\'UNE section');
    eq(lastWrite[0][2], 5, 'celle de ce widget');
    // Deuxième écriture : la section est connue, plus de poignée de main.
    const writes = doc.applies.length;
    const res2 = await S.update(doc.port(), res.id, setDefault(null));
    eq(res2.ok, true, 'retirer le réglage');
    eq(doc.applies.length, writes + 1, 'une seule écriture : la section connue n\'est pas cherchée de nouveau');
    eq(doc.optionsOf(5), { reglage: 1 }, 'les autres options restent après le retrait');
    // Retirer le dernier réglage : plus de clé widgetOptions du tout.
    await S.update(doc.port(), 5, () => null);
    eq(doc.optionsOf(5), null, 'plus aucune option : la clé est retirée');
    eq(JSON.parse(JSON.parse(doc.rows.find((r) => r.id === 5).options).customView).widgetOptions, undefined, '… elle n\'est pas laissée vide');
    // L'identifiant gardé n'est plus une section de ce widget : on cherche de nouveau.
    const writes2 = doc.applies.length;
    const res3 = await S.update(doc.port(), 999, setDefault(DEF));
    eq([res3.ok, res3.id], [true, 5], 'identifiant gardé devenu faux : la poignée de main est refaite');
    ok(doc.applies.length > writes2 + 1, '… donc plus d\'une écriture');
  }
  {
    const doc = make([sectionRow(5, WIDGET_URL)], 5);
    const before = doc.snapshot();
    eq(await S.update(doc.port(), 5, () => undefined), { ok: false, why: 'invalid' }, 'un réglage refusé par l\'appelant : « invalid »');
    eq(doc.snapshot(), before, 'rien n\'est écrit');
  }
  {
    const doc = make([sectionRow(5, WIDGET_URL, null, { options: '{oops' })], 5);
    const res = await S.update(doc.port(), 5, setDefault(DEF));
    eq(res.ok, false, 'cellule de la section illisible : on n\'écrit pas par-dessus');
    eq(doc.rows[0].options, '{oops', '… elle reste telle quelle');
  }
  {
    const doc = make([sectionRow(5, WIDGET_URL)], 5, { denyAfter: 0 });
    const res = await S.update(doc.port(), 5, setDefault(DEF));
    eq([res.ok, res.why], [false, 'denied'], 'écriture finale refusée : « denied »');
  }
  {
    const doc = make([sectionRow(5, WIDGET_URL), sectionRow(6, WIDGET_URL)], 6, { noEcho: true });
    const res = await S.update(doc.port(), 0, setDefault(DEF));
    eq([res.ok, res.why], [false, 'no-match'], 'section non retrouvée : rien n\'est écrit à sa place');
    ok(!doc.applies.some((list) => list.some((a) => JSON.stringify(a[3]).includes('defaultView'))), 'jamais de réglage posé sur une section au hasard');
  }
  if (opts.quick) return;
  // Les entrées gelées ne sont pas modifiées.
  {
    const row = Object.freeze(sectionRow(5, WIDGET_URL, { a: 1 }));
    S.optionsTextWith(row, { b: 1 });
    S.widgetOptionsOf(row);
  }
}

// ---- 3. Le pont js/grist-api.js ----------------------------------------------------------------------------------------------------------------
function loadApi(doc, sandboxExtra, source) {
  const sandbox = Object.assign({
    console: { error() {}, log() {}, warn() {} },
    // Les attentes de 1,5 s (options) et 4 s (écho) sont raccourcies : l'essai ne dort pas des secondes, et l'écho du faux document (3 ms) reste plus rapide.
    setTimeout: (fn, ms) => setTimeout(fn, ms >= 1000 ? 80 : ms),
    clearTimeout,
    location: { href: SELF_URL }
  }, sandboxExtra || {});
  sandbox.window = sandbox;
  sandbox.GristBI = { data, i18n, state, internalPages, widgetSections: sections };
  vm.runInNewContext(read('js', 'config-names.js'), sandbox);
  const order = [];
  if (doc) {
    sandbox.grist = {
      ready: (settings) => { order.push('ready'); doc.readySettings = settings; doc.echo(true); },
      onOptions: (cb) => { order.push('onOptions'); doc.listeners.push(cb); },
      getOptions: async () => doc.optionsOf(doc.selfId),
      docApi: {
        fetchTable: async (name) => { if (name !== '_grist_Views_section') return { id: [] }; return doc.table(); },
        applyUserActions: (actions) => doc.apply(actions)
      }
    };
  }
  vm.runInNewContext(source || read('js', 'grist-api.js'), sandbox);
  return { api: sandbox.GristBI.api, sandbox, order };
}

async function apiChecks(src) {
  const DEF = { table: 'Ventes', page: 'page_2', pageName: 'Analyse' };
  const build = (rows, self, cfg, extra) => {
    const doc = makeDoc(rows, self, cfg);
    return Object.assign({ doc }, loadApi(doc, extra, src));
  };
  // Démarrage : les options sont écoutées AVANT `ready`, le bouton « Ouvrir la configuration » est déclaré.
  {
    const { api, doc, order } = build([sectionRow(5, WIDGET_URL, { defaultView: DEF })], 5);
    let edited = 0;
    await api.init({ onEditOptions: () => { edited += 1; } });
    eqj(order, ['onOptions', 'ready'], 'onOptions est branché avant ready (Grist envoie les options dès que le widget se déclare)');
    eqj(doc.readySettings.requiredAccess, 'full', 'l\'accès demandé est inchangé');
    doc.readySettings.onEditOptions();
    eqj(edited, 1, 'le widget déclare onEditOptions');
    eqj(await api.readViewDefault(), DEF, 'la page d\'ouverture est lue des options de SA section');
    eqj(api.currentViewDefault(), DEF, 'et reste connue');
  }
  {
    const { api, doc } = build([sectionRow(3, WIDGET_URL, { defaultView: { table: 'Autre', page: 'x' } }), sectionRow(5, WIDGET_URL)], 5);
    await api.init();
    eqj(await api.readViewDefault(), null, 'la page d\'ouverture d\'une AUTRE vue ne vaut pas pour celle-ci');
    ok(doc.readySettings.onEditOptions === undefined, 'sans rappel donné, onEditOptions n\'est pas déclaré');
  }
  {
    // Grist n'envoie pas les options : le démarrage n'attend pas plus que le délai prévu.
    const { api } = build([sectionRow(5, WIDGET_URL, { defaultView: DEF })], 5, { noEcho: true });
    await api.init();
    const t0 = Date.now();
    eqj(await api.readViewDefault(), null, 'pas d\'options reçues : aucun réglage');
    ok(Date.now() - t0 < 1000, 'sans attendre indéfiniment');
  }
  {
    // Hors de Grist : rien ne casse.
    const { api } = loadApi(null, {}, src);
    await api.init({ onEditOptions() {} });
    eqj(await api.writeViewDefault(DEF), { ok: false, why: 'unsupported' }, 'hors de Grist : « unsupported »');
    eqj(await api.readViewDefault(), null, 'hors de Grist : aucun réglage');
  }
  // Écrire : la bonne section, pour tout le monde, sans jeton ; l'écho remet le réglage à jour.
  {
    const { api, doc } = build([sectionRow(3, WIDGET_URL, { defaultView: { table: 'Autre', page: 'x' } }), sectionRow(5, WIDGET_URL, { reglage: 1 })], 5);
    await api.init();
    await api.readViewDefault();
    const seen = [];
    const off = api.onViewDefaultChange((def) => seen.push(def));
    const res = await api.writeViewDefault(DEF);
    eqj(res, { ok: true, defaultView: DEF }, 'écrire : réussi');
    eqj(doc.optionsOf(5), { reglage: 1, defaultView: DEF }, 'enregistré dans les options de SA section, avec les autres');
    eqj(doc.optionsOf(3), { defaultView: { table: 'Autre', page: 'x' } }, 'l\'autre vue n\'a pas bougé');
    ok(!hasProbe(doc), 'aucun jeton ne reste');
    eqj(api.currentViewDefault(), DEF, 'le réglage courant est à jour');
    ok(seen.filter((d) => d && d.page === 'page_2').length >= 1, 'les écouteurs sont prévenus');
    off();
    // Deuxième écriture : plus de recherche de la section.
    const writes = doc.applies.length;
    const fetches = doc.fetches;
    const heard = seen.length;
    const res2 = await api.writeViewDefault({ table: 'Ventes', page: 'page_3', pageName: 'Équipe' });
    eqj(res2.ok, true, 'changer la page');
    eqj(seen.length, heard, 'après la désinscription, l\'écouteur n\'est plus appelé');
    eqj(doc.applies.length, writes + 1, 'une seule écriture : la section est gardée pour la session');
    ok(doc.fetches - fetches <= 2, 'et peu de lectures');
    eqj(doc.optionsOf(5).defaultView.page, 'page_3', 'la nouvelle page est enregistrée');
    const res3 = await api.writeViewDefault(null);
    eqj([res3.ok, res3.defaultView], [true, null], 'retirer');
    eqj(doc.optionsOf(5), { reglage: 1 }, 'le réglage est retiré, les autres options restent');
    eqj(api.currentViewDefault(), null, 'plus de réglage');
  }
  // Une autre personne change le réglage : ce widget le sait par l'écho.
  {
    const { api, doc } = build([sectionRow(5, WIDGET_URL)], 5);
    await api.init();
    await api.readViewDefault();
    const seen = [];
    api.onViewDefaultChange((def) => seen.push(def));
    doc.rows[0].options = sectionRow(5, WIDGET_URL, { defaultView: DEF }).options; // l'autre personne a enregistré depuis le menu de Grist
    doc.echo(false);
    await sleep(40);
    eqj(seen.pop(), DEF, 'un changement venu d\'ailleurs est reçu');
    eqj(api.currentViewDefault(), DEF, 'et devient le réglage courant');
  }
  // Droits insuffisants : dit, et le réglage ne change pas.
  {
    const { api } = build([sectionRow(5, WIDGET_URL, { defaultView: DEF })], 5, { deny: true });
    await api.init();
    await api.readViewDefault();
    const res = await api.writeViewDefault(null);
    eqj([res.ok, res.why], [false, 'denied'], 'écriture refusée par Grist');
    eqj(api.currentViewDefault(), DEF, 'le réglage reste celui du document');
  }
  // Le retrait des jetons échoue (réseau coupé juste à ce moment) : le jeton resté dans les options ne finit jamais dans le réglage écrit ensuite.
  {
    const { api, doc } = build([sectionRow(5, WIDGET_URL, { reglage: 1 })], 5, { failOn: [2] });
    await api.init();
    await api.readViewDefault();
    const res = await api.writeViewDefault(DEF);
    eqj(res.ok, true, 'jetons non retirés : l\'écriture réussit quand même');
    eqj(doc.optionsOf(5), { reglage: 1, defaultView: DEF }, '… et le jeton ne reste pas dans le réglage');
  }
  // Une lecture qui échoue ne fait jamais lever l'appelant.
  {
    const { api, sandbox } = build([sectionRow(5, WIDGET_URL)], 5);
    await api.init();
    sandbox.grist.docApi.fetchTable = async () => { throw new Error('réseau coupé'); };
    const res = await api.writeViewDefault(DEF);
    eqj([res.ok, res.why], [false, 'denied'], 'lecture des sections en échec : réponse « denied », pas d\'exception');
  }
  // Deux écritures en même temps : mises en file, la dernière gagne, aucun jeton ne reste.
  {
    const { api, doc } = build([sectionRow(3, WIDGET_URL), sectionRow(5, WIDGET_URL)], 5);
    await api.init();
    await api.readViewDefault();
    const a = api.writeViewDefault(DEF);
    const b = api.writeViewDefault({ table: 'Ventes', page: 'page_3', pageName: 'Équipe' });
    const [ra, rb] = await Promise.all([a, b]);
    eqj([ra.ok, rb.ok], [true, true], 'deux écritures simultanées : toutes deux réussies');
    eqj(doc.applies.length, 4, 'la 2e écriture attend la 1re : une seule poignée de main (jetons, retrait, écriture), puis une écriture seule');
    eqj(doc.optionsOf(5).defaultView.page, 'page_3', 'la dernière demandée gagne');
    ok(!hasProbe(doc), 'aucun jeton ne reste');
  }
  // Un réglage mal formé n'est jamais écrit.
  {
    const { api, doc } = build([sectionRow(5, WIDGET_URL)], 5);
    await api.init();
    const before = doc.snapshot();
    const res = await api.writeViewDefault({ table: '', page: 'p' });
    eqj([res.ok, res.why], [false, 'invalid'], 'réglage mal formé : « invalid »');
    ok(!/defaultView/.test(doc.snapshot().replace(before, '')), 'rien n\'est écrit');
  }
}

// Un essai qui attend une réponse qui ne vient jamais ne doit ni finir « en silence » (Node quitte quand plus rien ne tourne : le délai d'attente du
// pont est `unref`) ni rester bloqué : une montre le dit.
const keepAlive = setInterval(() => {}, 1000);
const watchdog = setTimeout(() => { console.error('ÉCHEC : l\'essai ne se termine pas (une attente sans réponse ?)'); process.exit(1); }, 90000);

(async () => {
  pureSectionChecks(sections);
  await sectionFlowChecks(sections);
  console.log('OK js/widget-sections.js : lecture, écriture, poignée de main sur un faux document (' + checks + ' vérifications au total)');
  {
    const wsBuild = (src) => loadModule(src);
    const n = await (async () => {
      const source = read('js', 'widget-sections.js');
      const mutations = [
        ['les jetons ne sont pas retirés', "      off();\n      await cleanProbes(port, touched);", "      off();"],
        ['les jetons sont retirés mais l\'erreur remonte', "    } catch (e) {\n      if (port.warn) port.warn('jetons de la poignée de main non retirés : ' + messageOf(e));\n    }", "    } catch (e) {\n      throw e;\n    }"],
        ['n\'importe quel jeton désigne notre section', "if (typeof token === 'string' && byToken.has(token)) resolveMatch(byToken.get(token));", "if (typeof token === 'string') resolveMatch([...byToken.values()][0]);"],
        ['la section est prise au hasard (la première)', "id = await Promise.race([matched, port.delay(port.echoTimeoutMs || ECHO_TIMEOUT_MS).then(() => null)]);", "id = await Promise.race([matched, port.delay(port.echoTimeoutMs || ECHO_TIMEOUT_MS).then(() => cands[0].id)]);"],
        ['toute section custom est candidate (adresse ignorée)', "indexOf(self) !== -1)", "indexOf(self) !== -1 || true)"],
        ['une section d\'un autre type est candidate', "row.parentKey === 'custom' && ", ""],
        ['plus de 24 sections acceptées', "if (cands.length > MAX_CANDIDATES) return { ok: false, why: 'too-many' };", ""],
        ['le reste de la ligne est perdu', "const nextOptions = copyOwn(options.obj);", "const nextOptions = {};"],
        ['une cellule illisible est lue comme vide', "      return isPlainObject(parsed) ? { ok: true, obj: parsed } : { ok: false, obj: {} };\n    } catch (e) {\n      return { ok: false, obj: {} };", "      return isPlainObject(parsed) ? { ok: true, obj: parsed } : { ok: true, obj: {} };\n    } catch (e) {\n      return { ok: true, obj: {} };"],
        ['des options vides sont écrites au lieu d\'être retirées', "    else delete nextView.widgetOptions;", "    else nextView.widgetOptions = {};"],
        ['les clés sont copiées par affectation', "Object.defineProperty(out, k, { value: source[k], enumerable: true, writable: true, configurable: true });", "out[k] = source[k];"],
        ['le jeton n\'est pas retiré des options', "    delete out[PROBE_KEY];", ""],
        ['la section connue est toujours cherchée de nouveau', "let id = knownId && cands.some((c) => c.id === knownId) ? knownId : 0;", "let id = 0;"],
        ['la section connue n\'est pas revérifiée', "let id = knownId && cands.some((c) => c.id === knownId) ? knownId : 0;", "let id = knownId || 0;"],
        ['la poignée de main écrit sans attendre l\'écho', "      id = await Promise.race([matched,", "      id = cands[cands.length - 1].id; await Promise.race([matched,"],
        ['un droit refusé n\'est pas dit', "        return { ok: false, why: 'denied', detail: messageOf(e) };\n      }\n      id = await", "        return { ok: false, why: 'no-match' };\n      }\n      id = await"],
        ['un réglage refusé est écrit quand même', "    if (next === undefined) return { ok: false, why: 'invalid' };", ""],
        ['l\'écriture finale va à toutes les candidates', "await port.apply([['UpdateRecord', SECTIONS_TABLE, id, { options: text }]]);", "await port.apply(cands.map((c) => ['UpdateRecord', SECTIONS_TABLE, c.id, { options: text }]));"],
        ['une section illisible est sondée quand même', "if (text === null) return; // cellule illisible", "if (text === null) { byToken.set(token, c.id); return; } // cellule illisible"]
      ];
      let seen = 0;
      for (const [what, from, to] of mutations) {
        assert.ok(source.includes(from), 'mutation introuvable dans widget-sections.js : ' + what);
        let caught = false;
        try {
          const mutated = wsBuild(source.replace(from, to));
          pureSectionChecks(mutated);
          await sectionFlowChecks(mutated, { quick: true });
        } catch (e) { caught = true; }
        ok(caught, 'FAUTE NON VUE (widget-sections.js) : ' + what);
        seen += 1;
      }
      return seen;
    })();
    console.log('OK ' + n + ' versions fautives de widget-sections.js vues');
  }

  await apiChecks();
  console.log('OK js/grist-api.js : démarrage, lecture, écriture, file d\'attente, refus de Grist');
  {
    const source = read('js', 'grist-api.js');
    const mutations = [
      ['onOptions branché après ready', "    startViewOptionsWatch();\n    try {\n      const settings", "    try {\n      const settings"],
      ['la page d\'ouverture est lue sans attendre', "    await _viewOptionsReady;\n    return viewDefaultOf(_viewOptions);", "    return viewDefaultOf(_viewOptions);"],
      ['le bouton de configuration n\'est pas déclaré', "if (hooks && typeof hooks.onEditOptions === 'function') settings.onEditOptions = hooks.onEditOptions;", ""],
      ['la section retrouvée n\'est pas gardée', "        _viewSectionId = result.id;\n", ""],
      ['les écritures ne sont pas mises en file', "const run = _viewWriteChain.then(async () => {", "const run = Promise.resolve().then(async () => {"],
      ['une erreur de lecture remonte à l\'appelant', "      } catch (e) {\n        console.warn('[GristBI] page d\\'ouverture de la vue : écriture impossible'", "      } catch (e) {\n        throw e;\n        console.warn('[GristBI] page d\\'ouverture de la vue : écriture impossible'"],
      ['le réglage courant n\'est pas mis à jour après l\'écriture', "        _viewOptions = result.options;\n", ""],
      ['le jeton n\'est pas retiré avant d\'écrire', "(old) => GristBI.state.viewDefaultOptions(ws.stripProbe(old), def)", "(old) => GristBI.state.viewDefaultOptions(old, def)"],
      ['la désinscription d\'un écouteur est sans effet', "return () => { _viewOptionsListeners.delete(listener); };\n  }\n\n  function viewPort", "return () => {};\n  }\n\n  function viewPort"],
      ['une page d\'une autre vue est lue', "const viewDefaultOf = (options) => (GristBI.state ? GristBI.state.viewDefaultFromOptions(options) : null);", "const viewDefaultOf = (options) => (GristBI.state ? GristBI.state.viewDefaultFromOptions(options || { defaultView: { table: 'X', page: 'y' } }) : null);"]
    ];
    let seen = 0;
    for (const [what, from, to] of mutations) {
      assert.ok(source.includes(from), 'mutation introuvable dans grist-api.js : ' + what);
      let caught = false;
      try { await apiChecks(source.replace(from, to)); } catch (e) { caught = true; }
      ok(caught, 'FAUTE NON VUE (grist-api.js) : ' + what);
      seen += 1;
    }
    console.log('OK ' + seen + ' versions fautives de grist-api.js vues');
  }

  // ---- 4. Câblage ------------------------------------------------------------------------------------------------------------------------------
  {
    const codeOnly = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
    const index = read('index.html');
    const harness = read('dev-tests', 'harness.html');
    for (const [file, html, prefix] of [['index.html', index, ''], ['harness.html', harness, '../']]) {
      const a = html.indexOf(`<script src="${prefix}js/internal-pages.js">`);
      const b = html.indexOf(`<script src="${prefix}js/widget-sections.js">`);
      const c = html.indexOf(`<script src="${prefix}js/grist-api.js">`);
      ok(a > 0 && b > a && c > b, `${file} : widget-sections.js se charge après internal-pages.js et avant grist-api.js`);
      ok(/id="settings-opening-section"[^>]*\bhidden\b/.test(html), `${file} : la section des Réglages est masquée au départ`);
      for (const id of ['opening-status', 'opening-set', 'opening-clear', 'opening-note']) ok(html.includes(`id="${id}"`), `${file} : #${id}`);
      ok(!/edit-only/.test((html.match(/id="settings-opening-section"[^>]*>/) || [''])[0]), `${file} : la section est proposée en Lecture comme en Édition`);
    }
    const ws = read('js', 'widget-sections.js');
    ok(!/\b(window|document|grist|console|localStorage)\b/.test(codeOnly(ws)), 'widget-sections.js reste pur (ni page, ni Grist, ni console)');
    ok(!/setOption/.test(codeOnly(ws) + codeOnly(read('js', 'grist-api.js'))), 'jamais grist.setOption/setOptions : le widget écrit lui-même, sans « Enregistrer » de Grist');
    ok(!/RemoveRecord|RemoveTable|RemoveView|AddRecord|AddTable|BulkUpdateRecord/.test(codeOnly(ws)), 'le module ne fait que des UpdateRecord sur une ligne existante');
    const api = codeOnly(read('js', 'grist-api.js'));
    ok(/startViewOptionsWatch\(\);\s*try \{\s*const settings/.test(api), 'les options sont écoutées avant grist.ready');

    const main = codeOnly(readMain());
    ok(/chooseStartTable\(tables, viewDefault && viewDefault\.table\)/.test(main), 'le démarrage passe la table du réglage à chooseStartTable');
    ok(/S\.openDefault = viewDefault;[\s\S]{0,400}try \{\s*await switchTable\(tableId, rows\);\s*\} finally \{\s*S\.openDefault = null;/.test(main), 'le réglage ne vaut que pour l\'ouverture (levé dans un finally)');
    ok(/GristBI\.state\.startPageFor\(saved\.pages, saved\.currentPageId, S\.openDefault, tableId\)/.test(main), 'switchTable choisit la page par startPageFor');
    ok(/store\.setPages\(saved\.pages, startPage \|\| saved\.currentPageId\)/.test(main), '… et retombe sur la dernière page vue');
    ok(/GristBI\.api\.init\(\{ onEditOptions: openSettingsAtOpening \}\)/.test(main), 'le bouton « Ouvrir la configuration » de Grist ouvre les Réglages');
    ok(/GristBI\.api\.writeViewDefault\(def\)/.test(main) && /GristBI\.api\.onViewDefaultChange\(/.test(main), 'les Réglages écrivent par le pont et suivent ses changements');
    ok(/refreshOpeningOptions\(state\);/.test(main) && /data-opening="true"/.test(main), 'render() rafraîchit la section et l\'onglet d\'ouverture est marqué');
    ok(/S\.viewDefault\.table === S\.currentTableId/.test(main), 'le repère n\'est posé que sur la table du réglage');
    ok(/!\(S\.gfsLink && S\.gfsLink\.hosted\)/.test(main), 'la section est masquée dans GFS');
    ok(/typeof global\.grist !== 'undefined'/.test(main), 'la section est masquée hors de Grist');
    ok(/openingBusy = true;[\s\S]{0,600}finally \{\s*openingBusy = false;/.test(main), 'les boutons sont bloqués pendant la recherche de la vue, et rendus quoi qu\'il arrive');

    const strings = read('js', 'i18n.js');
    const keys = new Set();
    for (const src of [index, read('js', 'main.js'), read('js', 'main-render.js')]) {
      for (const m of src.matchAll(/['"`=](opening\.[a-zA-Z.]+)['"`]/g)) keys.add(m[1]);
    }
    for (const k of ['opening.title', 'opening.hint', 'opening.status.none', 'opening.status.set', 'opening.status.stale', 'opening.set', 'opening.setGeneric', 'opening.clear', 'opening.working', 'opening.done.set', 'opening.done.clear',
      'opening.error.unsupported', 'opening.error.noSection', 'opening.error.tooMany', 'opening.error.noMatch', 'opening.error.denied', 'opening.error.invalid', 'opening.marker', 'opening.marker.aria']) keys.add(k);
    for (const k of keys) {
      const m = strings.match(new RegExp("'" + k.replace(/\./g, '\\.') + "': \\{[\\s\\S]*?\\n?\\s*\\},?\\n"));
      ok(m && /fr:/.test(m[0]) && /en:/.test(m[0]), `la clé ${k} existe en français et en anglais`);
    }
    for (const why of ['unsupported', 'no-section', 'too-many', 'no-match', 'denied', 'invalid']) ok(read('js', 'main.js').includes(`'${why}'`) || read('js', 'main.js').includes(`${why}:`), `le motif « ${why} » a son message`);
    // Les jetons de l'interface passent par le dictionnaire, jamais une phrase en dur dans le balisage ajouté.
    ok(/data-i18n="opening\.title"/.test(index) && /data-i18n="opening\.hint"/.test(index) && /data-i18n="opening\.clear"/.test(index), 'la section est traduite par data-i18n');
    console.log('OK câblage : scripts, Réglages, démarrage, onglet marqué, textes fr/en');
  }
  console.log('Tout est OK (' + checks + ' vérifications)');
  clearInterval(keepAlive);
  clearTimeout(watchdog);
})().catch((e) => { console.error(e); process.exit(1); });
