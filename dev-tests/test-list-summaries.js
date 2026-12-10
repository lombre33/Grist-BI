/*
 * Résumer les lignes qu'une LISTE de références désigne (chantier « colonnes de toutes les tables », lot 4b, 10/12/2026) : `Commandes.Produits` est de type
 * `RefList:Produits`, une cellule vaut `['L', 3, 5]` (ou `null` quand elle est vide). Comme pour les lignes qui visent la table (lot 4a), on ne JOINT jamais
 * la table de la liste (une ligne par produit multiplierait chaque commande et ses montants) : on RÉSUME les produits de la liste de chaque commande AVANT
 * la jointure (`COUNT(*)`, `SUM(Prix)`…), une ligne par commande. Ce qui est essayé ici : `js/table-graph.js` (routes de liste, résumés possibles, alias,
 * ce qu'un choix change aux jointures, nettoyage d'une configuration hostile), `js/data-joins.js:aggregateListed` et `applyJoins` (le calcul, recompté par un
 * oracle indépendant, puis comparé au résumé des lignes qui visent la table sur la MÊME relation), le câblage lu dans les sources et les textes fr/en.
 * Chaque bloc est rejoué sur des versions FAUTIVES du fichier qu'il garde.
 * Lancer : node dev-tests/test-list-summaries.js
 * Ce qui ne se joue QUE dans un navigateur (un vrai choix de résumé de liste, la liste « Tables liées », le cadre isolé) : `dev-tests/test-browser.js`, pas 14.
 */
'use strict';
const assert = require('assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const i18n = require('../js/i18n.js');
const { read, plain, loadApiWithFakeConfigTable } = require('./lib/helpers.js');
const stateModule = require('../js/state.js');

let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.deepStrictEqual(plain(a), plain(b), msg); };

// Charge un module du dépôt (UMD) avec un texte éventuellement modifié : `require` y reste relatif au fichier (data.js lit data-tiles.js).
function loadModule(file, transform) {
  const full = path.join(__dirname, '..', 'js', file);
  const source = transform ? transform(fs.readFileSync(full, 'utf8')) : fs.readFileSync(full, 'utf8');
  const m = new Module(full, null);
  m.filename = full;
  m.paths = Module._nodeModulePaths(path.dirname(full));
  m._compile(source, full);
  return m.exports;
}
function loadGraph(source) {
  const sandbox = { module: { exports: {} }, console };
  vm.runInNewContext(source, sandbox);
  return sandbox.module.exports;
}

// Un document : Commandes (la table de travail) porte deux listes vers Produits (`Produits`, `Options`), une vers Tags, une vers une table qui n'existe pas
// (`Equipe`), une Référence simple (`Client`) ; Retours la vise (les lignes qui visent, lot 4a) ; Employes se désigne elle-même (`Collegues`) ; Produits a une
// colonne `Options` NUMÉRIQUE (elle porte le même nom que la liste de Commandes : la liste ne doit pas la cacher) et une liste vers Tags.
const LIST_SCHEMA = {
  tables: [
    { id: 'Commandes', columns: [
      { id: 'id', type: 'Int' }, { id: 'Client', type: 'Ref:Clients' }, { id: 'Produits', type: 'RefList:Produits' }, { id: 'Options', type: 'RefList:Produits' },
      { id: 'Tags', type: 'RefList:Tags' }, { id: 'Equipe', type: 'RefList:Fantome' }, { id: 'Montant', type: 'Numeric' }, { id: 'gristHelper_Display', type: 'Any' }
    ] },
    { id: 'Produits', columns: [
      { id: 'id', type: 'Int' }, { id: 'manualSort', type: 'ManualSortPos' }, { id: 'Libelle', type: 'Text' }, { id: 'Prix', type: 'Numeric' }, { id: 'Stock', type: 'Int' },
      { id: 'Lancement', type: 'Date' }, { id: 'Options', type: 'Numeric' }, { id: 'Fournisseur', type: 'Ref:Fournisseurs' }, { id: 'Labels', type: 'RefList:Tags' },
      { id: 'Photos', type: 'Attachments' }, { id: 'gristHelper_Display2', type: 'Any' }
    ] },
    { id: 'Tags', columns: [{ id: 'id', type: 'Int' }, { id: 'Nom', type: 'Text' }] },
    { id: 'Clients', columns: [{ id: 'id', type: 'Int' }, { id: 'Nom', type: 'Text' }] },
    { id: 'Fournisseurs', columns: [{ id: 'id', type: 'Int' }, { id: 'Nom', type: 'Text' }] },
    { id: 'Retours', columns: [{ id: 'id', type: 'Int' }, { id: 'Commande', type: 'Ref:Commandes' }, { id: 'Montant', type: 'Numeric' }] },
    { id: 'Employes', columns: [{ id: 'id', type: 'Int' }, { id: 'Nom', type: 'Text' }, { id: 'Collegues', type: 'RefList:Employes' }, { id: 'Salaire', type: 'Numeric' }] }
  ]
};
const fnCols = (list) => list.map((m) => `${m.fn}(${m.column})`);

// ---- 1. Le module : les vérifications, rejouées ensuite sur des versions FAUTIVES --------------------------------------------------------------
function graphChecks(g) {
  const idx = g.indexSchema(LIST_SCHEMA);

  // Reconnaître une liste : seulement `RefList:`, jamais une Référence simple ni un autre type.
  eq(['RefList:Produits', 'RefList:Mes tags', 'Ref:Produits', 'RefList:', 'Text', '', null, undefined, 12, 'xRefList:T'].map((t) => g.refListTarget(t)), ['Produits', 'Mes tags', '', '', '', '', '', '', '', ''],
    'seule une liste de références donne une table ; une Référence simple n\'est pas une liste');

  // Les listes d'une table de travail, dans l'ordre des colonnes, vers une table qu'on connaît.
  eq(g.listRoutesFrom(idx, 'Commandes'), [{ table: 'Produits', column: 'Produits' }, { table: 'Produits', column: 'Options' }, { table: 'Tags', column: 'Tags' }],
    'trois listes, dans l\'ordre des colonnes ; celle vers une table inconnue (`Equipe`) et la Référence simple (`Client`) n\'en sont pas');
  eq(g.listRoutesFrom(idx, 'Employes'), [{ table: 'Employes', column: 'Collegues' }], 'une table peut se désigner elle-même (les collègues d\'un employé)');
  eq(g.listRoutesFrom(idx, 'Produits'), [{ table: 'Tags', column: 'Labels' }], 'les listes de la table de travail seulement, jamais celles d\'une autre table');
  eq(g.listRoutesFrom(idx, 'Tags'), [], 'une table sans liste');
  eq(g.listRoutesFrom(idx, 'Fantome'), [], 'une table qui n\'existe pas ne mène nulle part');
  eq(g.listRoutesFrom(null, 'Commandes'), [], 'schéma absent');
  eq(g.listRoutesFrom(LIST_SCHEMA, 'Commandes'), g.listRoutesFrom(idx, 'Commandes'), 'un schéma brut ou déjà indexé : même réponse');
  const wide = { tables: [{ id: 'W', columns: Array.from({ length: 60 }, (_, i) => ({ id: `L${i}`, type: 'RefList:Tags' })) }, { id: 'Tags', columns: [{ id: 'id', type: 'Int' }] }] };
  eq(g.listRoutesFrom(wide, 'W').length, g.MAX_ROUTES, 'une table très reliée : quarante listes au plus');
  eq(g.childRoutesFrom(idx, 'Produits').length + g.childRoutesFrom(idx, 'Tags').length, 0, 'les lignes qui visent la table ne comptent toujours pas une liste');

  // Les colonnes proposées pour la table de travail : lignes qui visent (Retours) puis listes, avec leur alias.
  const cols = g.childColumns(idx, 'Commandes', [], []);
  eq(Array.from(new Set(cols.map((c) => c.alias))), ['Retours', 'Produits (Produits)', 'Produits (Options)', 'Tags'],
    'les lignes qui visent d\'abord, puis les listes ; deux listes vers la même table : l\'alias dit laquelle, une seule : le nom nu');
  const products = cols.filter((c) => c.alias === 'Produits (Produits)');
  eq(fnCols(products.map((c) => ({ fn: c.aggregate.fn, column: c.aggregate.column }))),
    ['COUNT(*)', 'SUM(Prix)', 'AVERAGE(Prix)', 'MIN(Prix)', 'MAX(Prix)', 'SUM(Stock)', 'AVERAGE(Stock)', 'MIN(Stock)', 'MAX(Stock)', 'MIN(Lancement)', 'MAX(Lancement)', 'SUM(Options)', 'AVERAGE(Options)', 'MIN(Options)', 'MAX(Options)'],
    'les résumés des PRODUITS de la liste : ni texte, ni Référence, ni liste, ni pièces jointes, ni numéro de ligne, ni colonne d\'aide ; la colonne `Options` de Produits est une colonne comme une autre même si la liste de Commandes porte ce nom');
  ok(cols.filter((c) => c.alias === 'Produits (Options)').some((c) => c.id === 'Produits (Options).SUM(Options)'),
    'la liste `Options` de Commandes ne cache pas la colonne `Options` de Produits : c\'est la colonne d\'une AUTRE table');
  eq(products[0], {
    id: 'Produits (Produits).COUNT(*)', column: '*', table: 'Produits', alias: 'Produits (Produits)', type: 'Int', route: 'list:Produits.Produits', joined: false, steps: [],
    aggregate: { fn: 'COUNT', column: '*', via: 'Produits', list: true }
  }, 'une entrée : mêmes champs qu\'un résumé des lignes qui visent, avec `list: true` et la colonne liste en `via`');
  ok(cols.filter((c) => c.alias === 'Retours').every((c) => c.aggregate.list === false), 'les résumés des lignes qui visent disent `list: false`');
  ok(cols.every((c) => c.steps.length === 0 && c.joined === false && c.aggregate), 'aucune étape : un résumé n\'est pas une route vers l\'avant');
  eq(cols.filter((c) => c.alias === 'Tags').map((c) => c.id), ['Tags.COUNT(*)'], 'Tags : seulement le nombre de lignes (une table sans nombre ni date)');
  eq(Array.from(new Set(g.childColumns(idx, 'Produits', [], []).map((c) => c.alias))), ['Tags'], 'la liste d\'une autre table de travail : ses propres listes seulement');
  eq(g.childColumns(idx, 'Commandes', [], ['Tags.COUNT(*)']).filter((c) => c.alias === 'Tags').length, 0, 'un résumé déjà dans les lignes n\'est pas reproposé');
  eq(g.childColumns(idx, 'Employes', [], []).map((c) => c.id), [
    'Employes (Collegues).COUNT(*)', 'Employes (Collegues).SUM(Salaire)', 'Employes (Collegues).AVERAGE(Salaire)', 'Employes (Collegues).MIN(Salaire)', 'Employes (Collegues).MAX(Salaire)'
  ], 'une liste qui désigne la table elle-même : l\'alias n\'est jamais le nom de la table de travail');

  // Une jointure posée garde son alias ; une autre liste vers la même table ne la reprend pas.
  const posed = [{ alias: 'Prod', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }] }];
  eq(Array.from(new Set(g.childColumns(idx, 'Commandes', posed, ['Prod.COUNT(*)']).map((c) => c.alias))), ['Retours', 'Prod', 'Produits (Options)', 'Tags'],
    'un alias enregistré ne change jamais, et l\'autre liste vers la même table garde le sien');
  eq(g.childColumns(idx, 'Commandes', posed, ['Prod.COUNT(*)']).filter((c) => c.alias === 'Prod').map((c) => c.id).indexOf('Prod.COUNT(*)'), -1, 'sous son alias enregistré un résumé présent n\'est pas reproposé');
  eq(g.childColumns(idx, 'Commandes', [{ alias: 'Tags', table: 'Tags', primaryColumn: 'Etiquette', secondaryColumn: 'id' }], []).filter((c) => c.table === 'Tags')[0].alias, 'Tags (Tags)',
    'un alias déjà pris par une jointure vers l\'avant : la liste en prend un autre');
  // Une jointure `children` de même table et de même colonne que la liste ne la remplace pas.
  const kids = [{ alias: 'Retours', table: 'Retours', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Commande', measures: [{ fn: 'COUNT', column: '*' }] }];
  eq(Array.from(new Set(g.childColumns(idx, 'Commandes', kids, ['Retours.COUNT(*)']).map((c) => c.alias))), ['Retours', 'Produits (Produits)', 'Produits (Options)', 'Tags'], 'les deux sortes cohabitent');
  ok(g.virtualColumns(idx, 'Commandes', [], ['id']).every((v) => !v.aggregate), 'virtualColumns ne propose aucun résumé');

  // Ce que choisir une colonne change aux jointures.
  const count = products[0];
  const sum = products.find((c) => c.id === 'Produits (Produits).SUM(Prix)');
  const first = g.planChoice([], count, 0);
  eq(first, {
    joins: [{ alias: 'Produits (Produits)', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }] }],
    changed: true, created: ['Produits (Produits)'], measure: { alias: 'Produits (Produits)', fn: 'COUNT', column: '*' }, full: ''
  }, 'un premier résumé de liste pose une jointure `list` : la colonne liste -> `id` de la table désignée');
  const joined = first.joins;
  const snapshot = JSON.stringify(joined);
  const second = g.planChoice(joined, sum, joined.length);
  eq(second.joins[0].measures, [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Prix' }], 'un second résumé de la même liste s\'ajoute à la même jointure');
  eq([second.changed, second.created], [true, []], 'aucune jointure neuve, un résumé de plus');
  ok(JSON.stringify(joined) === snapshot && second.joins !== joined, 'la liste d\'entrée n\'est jamais modifiée : une liste neuve');
  const again = g.planChoice(second.joins, sum, 1);
  ok(again.changed === false && again.joins === second.joins && again.full === '', 'le même résumé deux fois : rien ne change');
  eq(g.planChoice([], count, 12).full, 'joins', 'au-delà de douze jointures : refusé');
  const other = g.childColumns(idx, 'Commandes', joined, []).find((c) => c.alias === 'Produits (Options)' && c.aggregate.fn === 'COUNT');
  const both = g.planChoice(joined, other, 1);
  eq(both.joins.map((j) => [j.alias, j.primaryColumn, j.kind]), [['Produits (Produits)', 'Produits', 'list'], ['Produits (Options)', 'Options', 'list']],
    'une autre liste vers la même table est une AUTRE jointure, avec sa propre colonne de départ');
  eq(g.undoChoice(joined, first), [], 'la jointure neuve est retirée au retour en arrière');
  eq(g.undoChoice(second.joins, second), joined, 'un résumé ajouté à une jointure déjà là est retiré seul');
  eq(g.removeMeasure(second.joins, 'Produits (Produits)', 'SUM', 'Prix')[0].measures, [{ fn: 'COUNT', column: '*' }], 'un résumé de liste retiré, l\'autre reste');
  eq(g.removeMeasure(joined, 'Produits (Produits)', 'COUNT', '*'), [], 'le dernier résumé retiré emporte la jointure');
  eq(Array.from(g.measureIndex(second.joins).keys()), ['Produits (Produits).COUNT(*)', 'Produits (Produits).SUM(Prix)'], 'l\'index des résumés posés compte aussi les listes');

  // Rangement : la liste marque un résumé, l'appelant le nomme.
  const grouped = g.groupColumns(['id', 'Client'], products.slice(0, 2), [], 'Commandes');
  eq(grouped.map((o) => [o.value, o.group, !!o.pending, !!o.aggregate]), [['id', 'Commandes', false, false], ['Client', 'Commandes', false, false],
    ['Produits (Produits).COUNT(*)', 'Produits (Produits)', true, true], ['Produits (Produits).SUM(Prix)', 'Produits (Produits)', true, true]], 'rangés sous leur alias, à relier, marqués');

  // Configuration : une ligne que quelqu'un d'autre a pu écrire.
  const good = { alias: 'Produits', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Prix' }] };
  const clean = g.sanitizeJoins([good]);
  eq(clean, [good], 'une jointure `list` bien formée est gardée, avec son genre');
  ok(clean[0] !== good && clean[0].measures !== good.measures && clean[0].measures[0] !== good.measures[0], 'des objets NEUFS : jamais ceux de la configuration');
  eq(g.sanitizeJoins([Object.assign({}, good, { secondaryColumn: 'Libelle' })]), [], 'une liste se lit toujours par `id` : une autre colonne n\'est pas gardée');
  eq(g.sanitizeJoins([Object.assign({}, good, { primaryColumn: 'x'.repeat(200) })]), [], 'une colonne de départ trop longue');
  eq(g.sanitizeJoins([Object.assign({}, good, { measures: [{ fn: 'MEDIAN', column: 'Prix' }] })]), [], 'sans aucun résumé valide : pas gardée');
  eq(g.sanitizeJoins([Object.assign({}, good, { measures: [{ fn: 'MEDIAN', column: 'Prix' }, { fn: 'MAX', column: 'Prix' }] })])[0].measures, [{ fn: 'MAX', column: 'Prix' }], 'les résumés valides restent');
  eq(g.sanitizeJoins([Object.assign({}, good, { kind: 'autre' })]), [{ alias: 'Produits', table: 'Produits', primaryColumn: 'Produits', secondaryColumn: 'id' }], 'un genre inconnu : une jointure ordinaire, jamais un résumé');
  eq(Object.keys(g.sanitizeJoins([Object.assign({}, good, { evil: 1 })])[0]).sort(), ['alias', 'kind', 'measures', 'primaryColumn', 'secondaryColumn', 'table'], 'les champs en trop disparaissent');
  const hostile = JSON.parse('{"alias":"H","table":"Produits","kind":"list","primaryColumn":"Produits","secondaryColumn":"id","measures":[{"fn":"SUM","column":"x","__proto__":{"fn":"COUNT"}}],"__proto__":{"alias":"P"}}');
  eq(g.sanitizeJoins([hostile]), [{ alias: 'H', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: [{ fn: 'SUM', column: 'x' }] }], '__proto__ n\'entre pas');
  eq(g.sanitizeJoins([good], ['Produits']), [], 'un alias réservé (le réglage manuel) : refusé');
  eq(g.sanitizeJoins([good, Object.assign({}, good, { table: 'Tags' })]).length, 1, 'deux jointures de même alias : la première');
  eq(g.sanitizeJoins(Array.from({ length: 20 }, (_, i) => Object.assign({}, good, { alias: `A${i}` }))).length, g.MAX_JOINS, 'douze jointures au plus, listes comprises');
  const mixed = [{ alias: 'R', table: 'Retours', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Commande', measures: [{ fn: 'COUNT', column: '*' }] }, good,
    { alias: 'Clients', table: 'Clients', primaryColumn: 'Client', secondaryColumn: 'id' }];
  eq(g.sanitizeJoins(mixed), mixed, 'les trois sortes de jointure se côtoient dans une configuration');

  // Comparer deux listes : le genre compte (mêmes champs, autre genre = autre jointure).
  const asChildren = { alias: 'X', table: 'T', kind: 'children', primaryColumn: 'id', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }] };
  const asList = Object.assign({}, asChildren, { kind: 'list' });
  ok(!g.sameJoins([asChildren], [asList]), 'un résumé de lignes qui visent et un résumé de liste ne sont pas la même jointure');
  ok(g.sameJoins([good], [Object.assign({}, good, { measures: good.measures.slice() })]) && !g.sameJoins([good], [Object.assign({}, good, { measures: [good.measures[0]] })]), 'les résumés comptent');
  ok(!g.sameJoins([{ alias: 'Produits', table: 'Produits', primaryColumn: 'Produits', secondaryColumn: 'id' }], [good]), 'un résumé n\'est pas une jointure ordinaire');
  ok(g.isSummaryJoin(good) && g.isSummaryJoin(asChildren) && !g.isSummaryJoin(Object.assign({}, good, { measures: null })) && !g.isSummaryJoin({ kind: 'list' }) && !g.isSummaryJoin(Object.assign({}, good, { kind: 'x' })),
    'ce qui est un résumé : un genre connu ET une liste de résumés');
  // Les jointures vers l'avant ne reprennent jamais la colonne d'une liste ; ajouter n'écrase pas un résumé de liste.
  ok(g.findJoin([good], { target: 'Produits', column: 'Produits' }, '') === null, 'un résumé de liste n\'est jamais l\'étape d\'une route vers l\'avant');
  const added = g.addJoin([good], null, 'Clients', 'Client');
  ok(added.added && added.joins.length === 2 && added.joins[0] === good, 'ajouter une jointure garde le résumé de liste tel quel');
  eq(g.addJoin([good], null, 'Produits', 'Produits').joins.length, 2, 'une liste n\'est pas une jointure ordinaire de la même colonne : la jointure ordinaire s\'ajoute');
  eq(g.usageOf({ pages: [{ tiles: [{ id: 't', measure: 'Produits.SUM(Prix)' }] }], activeFilters: [{ column: 'Produits.COUNT(*)' }] }, ['Produits'], (t) => [t.measure]),
    { tiles: 1, filters: 1, bookmarks: 0 }, 'une tuile qui somme les prix lit la jointure');
  eq(g.removeJoin([good, { alias: 'Clients', table: 'Clients', primaryColumn: 'Client', secondaryColumn: 'id' }], 'Clients').joins, [good], 'retirer une jointure ordinaire laisse le résumé de liste');
  eq(g.removeJoin([good], 'Produits').joins, [], 'retirer le résumé retire la jointure entière');
}
const graphSource = read('js', 'table-graph.js');
graphChecks(require('../js/table-graph.js'));
console.log(`OK listes — routes, résumés possibles, alias stables, choix et retour en arrière, nettoyage de la configuration (${checks} vérifications)`);

// ---- 2. Versions FAUTIVES de js/table-graph.js (celles qui touchent aux listes) ---------------------------------------------------------------
const GRAPH_MUTANTS = [
  ['une Référence simple prise pour une liste', '/^RefList:(.+)$/.exec(', '/^Ref(?:List)?:(.+)$/.exec('],
  ['une liste vers une table inconnue suivie', 'if (target && tables.has(target) && routes.length < MAX_ROUTES)', 'if (target && routes.length < MAX_ROUTES)'],
  ['plus de plafond de listes', 'if (target && tables.has(target) && routes.length < MAX_ROUTES)', 'if (target && tables.has(target))'],
  ['la table de travail exclue de ses propres listes', 'if (target && tables.has(target) && routes.length < MAX_ROUTES)', 'if (target && target !== workingTable && tables.has(target) && routes.length < MAX_ROUTES)'],
  ['les listes jamais proposées', '.concat(listRoutesFrom(tables, workingTable)', '.concat([]'],
  ['les listes proposées avant les lignes qui visent', 'const routes = childRoutesFrom(tables, workingTable).map((r) => ({ table: r.table, column: r.column, list: false }))\n      .concat(listRoutesFrom(tables, workingTable).map((r) => ({ table: r.table, column: r.column, list: true })));',
    'const routes = listRoutesFrom(tables, workingTable).map((r) => ({ table: r.table, column: r.column, list: true }))\n      .concat(childRoutesFrom(tables, workingTable).map((r) => ({ table: r.table, column: r.column, list: false })));'],
  ['un résumé de liste qui ne dit pas qu\'il en est un', 'aggregate: { fn: m.fn, column: m.column, via: route.column, list: route.list } });', 'aggregate: { fn: m.fn, column: m.column, via: route.column, list: false } });'],
  ['la route d\'une liste nommée comme des lignes qui visent', "route: `${route.list ? 'list' : 'children'}:${route.table}.${route.column}`", "route: `children:${route.table}.${route.column}`"],
  ['une colonne de la table désignée cachée par la liste du même nom', "measuresOfColumns(tables.get(route.table), route.list ? '' : route.column)", 'measuresOfColumns(tables.get(route.table), route.column)'],
  ['le nom de la table de travail pris pour alias', 'taken.add(workingTable);', ''],
  ['un alias nu même à deux listes vers la même table', 'freshAlias(route.table, route.column, taken, perTable.get(route.table) <= 1)', 'freshAlias(route.table, route.column, taken, true)'],
  ['l\'alias d\'une jointure posée oublié', 'if (existing) alias = existing.alias;', 'if (false) alias = existing.alias;'],
  ['une autre liste vers la même table qui reprend l\'alias d\'une jointure posée', "? j.kind === 'list' && j.primaryColumn === route.column", "? j.kind === 'list'"],
  ['une jointure de liste posée comme des lignes qui visent', "kind: 'list', primaryColumn: a.via, secondaryColumn: 'id', measures }", "kind: 'children', primaryColumn: a.via, secondaryColumn: 'id', measures }"],
  ['une jointure de liste posée à l\'envers', "kind: 'list', primaryColumn: a.via, secondaryColumn: 'id', measures }", "kind: 'list', primaryColumn: 'id', secondaryColumn: a.via, measures }"],
  ['une liste lue par une autre colonne que `id`', "(j.kind === 'list' && j.secondaryColumn !== 'id')", 'false'],
  ['le genre perdu à la lecture', 'out.push({ alias: j.alias, table: j.table, kind: j.kind, primaryColumn', 'out.push({ alias: j.alias, table: j.table, kind: \'children\', primaryColumn'],
  ['un genre de résumé inconnu gardé', "const SUMMARY_KINDS = ['children', 'list'];", "const SUMMARY_KINDS = ['children', 'list', 'autre'];"],
  ['les listes pas des résumés', "const SUMMARY_KINDS = ['children', 'list'];", "const SUMMARY_KINDS = ['children'];"],
  ['le genre ignoré en comparant deux listes', '(j.kind === b[i].kind && sameMeasures(j.measures, b[i].measures))', 'sameMeasures(j.measures, b[i].measures)'],
  ['un résumé de liste pris pour une étape vers l\'avant', 'return (joins || []).find((j) => !isSummaryJoin(j) && j.table === step.target', 'return (joins || []).find((j) => j.table === step.target'],
  ['un résumé de liste pris pour une jointure déjà posée', 'const existing = all.find((j) => !isSummaryJoin(j) && j.table === table', 'const existing = all.find((j) => j.table === table'],
  ['l\'index des résumés qui oublie les listes', "if (!isSummaryJoin(j)) return;\n      j.measures.forEach", "if (j.kind !== 'children') return;\n      j.measures.forEach"]
];
let graphSeen = 0;
GRAPH_MUTANTS.forEach(([label, from, to]) => {
  assert.ok(graphSource.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/table-graph.js`);
  let caught = false;
  try { graphChecks(loadGraph(graphSource.replace(from, to))); } catch (e) { caught = true; }
  assert.ok(caught, `version fautive non vue : ${label}`);
  graphSeen += 1;
});
console.log(`OK listes — ${graphSeen} versions fautives de js/table-graph.js vues par les vérifications`);

// ---- 3. Le calcul : js/data-joins.js ---------------------------------------------------------------------------------------------------------------
// Les produits : de quoi tester chaque cas qui trompe un résumé (prix en texte, NaN, booléen, date illisible, infini).
const PRODUITS = [
  { id: 1, Prix: 10, Stock: 2, Lancement: '2024-01-01' },
  { id: 2, Prix: 5.5, Stock: 0, Lancement: '2023-05-05' },
  { id: 3, Prix: NaN, Stock: 3, Lancement: null },
  { id: 4, Prix: '7', Stock: true, Lancement: 'pas une date' },
  { id: 5, Prix: -4, Stock: 3, Lancement: '2025-06-30' },
  { id: 6, Prix: Infinity, Stock: undefined, Lancement: undefined }
];
// Les commandes : chaque forme de cellule liste que Grist ou un document abîmé peut rendre.
const COMMANDES = [
  { id: 1, Produits: ['L', 1, 2] },          // le cas courant
  { id: 2, Produits: ['L', 1, 1, 2] },       // un numéro répété : compté une fois
  { id: 3, Produits: ['L', 99] },            // un produit qui n'existe plus
  { id: 4, Produits: null },                 // une liste vide (Grist rend null)
  { id: 5, Produits: ['L'] },                // une liste de zéro élément
  { id: 6, Produits: [3, 4] },               // une liste sans marque `L`
  { id: 7, Produits: ['L', '1', 2] },        // un numéro en texte : ne désigne rien
  { id: 8, Produits: 'abc' },                // pas une liste
  { id: 9, Produits: ['L', 5, 5, 4] },
  { id: 10, Produits: ['L', NaN, Infinity, 1] },
  { id: 11 },                                // la colonne manque sur cette ligne
  { id: 12, Produits: 0 },
  { id: 13, Produits: ['L', 2, 5, 1] },      // l'ordre de la liste n'a pas d'importance
  { id: 14, Produits: ['L', 6] },
  { id: 15, Produits: { 0: 1 } },            // un objet n'est pas une liste
  { id: 16, Produits: ['L', 3] }
];
const ALL_MEASURES = [
  { fn: 'COUNT', column: '*' },
  { fn: 'SUM', column: 'Prix' }, { fn: 'AVERAGE', column: 'Prix' }, { fn: 'MIN', column: 'Prix' }, { fn: 'MAX', column: 'Prix' },
  { fn: 'SUM', column: 'Stock' }, { fn: 'AVERAGE', column: 'Stock' }, { fn: 'MIN', column: 'Stock' }, { fn: 'MAX', column: 'Stock' },
  { fn: 'MIN', column: 'Lancement' }, { fn: 'MAX', column: 'Lancement' }
];
const JOIN = { alias: 'Produits', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: ALL_MEASURES };
const colId = (m) => `Produits.${m.fn}(${m.column})`;

// Le même calcul, écrit autrement (filtres et réductions, ensemble de numéros) : l'oracle de chaque case.
function oracle(parent, listed, fn, column) {
  const cell = parent.Produits;
  const raw = Array.isArray(cell) ? (cell[0] === 'L' ? cell.slice(1) : cell) : [];
  const wanted = new Set(raw.filter((v) => typeof v === 'number' && Number.isFinite(v)));
  const mine = listed.filter((r) => wanted.has(r.id));
  if (fn === 'COUNT') return mine.length;
  const numbers = mine.map((c) => c[column]).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const dates = mine.map((c) => c[column]).filter((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)).sort();
  if (fn === 'SUM') return numbers.reduce((s, v) => s + v, 0);
  if (fn === 'AVERAGE') return numbers.length ? numbers.reduce((s, v) => s + v, 0) / numbers.length : null;
  if (fn === 'MIN') return numbers.length ? Math.min(...numbers) : (dates.length ? dates[0] : null);
  if (fn === 'MAX') return numbers.length ? Math.max(...numbers) : (dates.length ? dates[dates.length - 1] : null);
  return undefined;
}

function dataChecks(d) {
  // Les numéros d'une cellule liste.
  eq([['L', 3, 5], [3, 5], ['L'], [], null, undefined, 'abc', 7, {}, ['L', 3, 3, 5, 3], ['L', '3', 5], ['L', NaN, Infinity, -Infinity, 2], ['L', null, true, [1], 4]].map((c) => d.listedRowIds(c)),
    [[3, 5], [3, 5], [], [], [], [], [], [], [], [3, 5], [5], [2], [4]], 'une liste lue : des nombres finis, chacun une fois ; tout le reste ne désigne rien');
  const snap = ['L', 1, 1];
  d.listedRowIds(snap);
  eq(snap, ['L', 1, 1], 'la cellule n\'est pas modifiée');

  const parents = COMMANDES.map((c) => Object.assign({}, c));
  const listed = PRODUITS.map((p) => Object.assign({}, p));
  const before = JSON.stringify([parents, listed.map((k) => Object.assign({}, k, { Prix: String(k.Prix), Stock: String(k.Stock) }))]);
  const out = d.aggregateListed(parents, listed, JOIN);

  // Une ligne par commande, jamais multipliée, jamais perdue.
  eq(out.map((r) => r.id), COMMANDES.map((c) => c.id), 'autant de lignes qu\'avant, dans le même ordre (un produit dans plusieurs listes ne multiplie rien)');
  ok(out.every((r) => ALL_MEASURES.every((m) => Object.prototype.hasOwnProperty.call(r, colId(m)))), 'chaque ligne a TOUTES les colonnes de résumé (un vide n\'est pas une colonne absente)');
  const row = (id) => out.find((r) => r.id === id);
  // Les valeurs écrites à la main.
  eq([row(1)['Produits.COUNT(*)'], row(1)['Produits.SUM(Prix)'], row(1)['Produits.AVERAGE(Prix)'], row(1)['Produits.MIN(Prix)'], row(1)['Produits.MAX(Prix)']], [2, 15.5, 7.75, 5.5, 10], 'deux produits : 10 et 5,5');
  eq([row(1)['Produits.SUM(Stock)'], row(1)['Produits.MIN(Lancement)'], row(1)['Produits.MAX(Lancement)']], [2, '2023-05-05', '2024-01-01'], 'un stock et des dates');
  eq(Array.from(ALL_MEASURES).map((m) => row(2)[colId(m)]), ALL_MEASURES.map((m) => row(1)[colId(m)]), 'un numéro répété : exactement le résumé de la liste sans répétition');
  const sorted = d.aggregateListed([{ id: 0, Produits: ['L', 1, 2, 5] }], listed, JOIN)[0];
  eq(ALL_MEASURES.map((m) => row(13)[colId(m)]), ALL_MEASURES.map((m) => sorted[colId(m)]), 'l\'ordre de la liste ne change rien (2, 5, 1 ou 1, 2, 5)');
  eq([row(3)['Produits.COUNT(*)'], row(3)['Produits.SUM(Prix)'], row(3)['Produits.AVERAGE(Prix)'], row(3)['Produits.MIN(Prix)'], row(3)['Produits.MAX(Lancement)']], [0, 0, null, null, null],
    'un produit qui n\'existe plus : 0 produit, 0 de somme (comme Grist), pas de moyenne ni de minimum inventés');
  [4, 5, 7, 8, 11, 12, 15].forEach((id) => {
    const expected = id === 7 ? [1, 5.5] : [0, 0];
    eq([row(id)['Produits.COUNT(*)'], row(id)['Produits.SUM(Prix)']], expected, `commande ${id} : ${id === 7 ? 'le numéro en texte ne désigne rien, le 2 oui' : 'aucune ligne désignée'}`);
  });
  eq([row(6)['Produits.COUNT(*)'], row(6)['Produits.SUM(Prix)'], row(6)['Produits.AVERAGE(Prix)'], row(6)['Produits.SUM(Stock)']], [2, 0, null, 3], 'liste sans `L` : un NaN et un prix en texte ne comptent pas comme nombres, la ligne compte');
  eq([row(14)['Produits.COUNT(*)'], row(14)['Produits.SUM(Prix)'], row(14)['Produits.AVERAGE(Stock)']], [1, 0, null], 'un infini et une cellule vide ne sont pas des nombres');
  eq([row(10)['Produits.COUNT(*)'], row(10)['Produits.SUM(Prix)']], [1, 10], 'NaN et Infinity dans la liste ne désignent rien');
  eq([row(9)['Produits.COUNT(*)'], row(9)['Produits.MIN(Prix)'], row(9)['Produits.MAX(Prix)']], [2, -4, -4], 'un négatif compte (le 4 est un prix en texte, ignoré)');
  // Chaque case contre l'oracle.
  COMMANDES.forEach((p) => ALL_MEASURES.forEach((m) => {
    const got = row(p.id)[colId(m)];
    const want = oracle(p, PRODUITS, m.fn, m.column);
    assert.ok(Object.is(got, want) || got === want, `commande ${p.id} ${colId(m)} : ${got} au lieu de ${want}`);
    checks += 1;
  }));
  ok(JSON.stringify([parents, listed.map((k) => Object.assign({}, k, { Prix: String(k.Prix), Stock: String(k.Stock) }))]) === before && out[0] !== parents[0] && !('Produits.COUNT(*)' in parents[0]),
    'les lignes d\'origine ne sont pas modifiées : des lignes neuves');
  // Le même produit dans plusieurs listes compte pour chacune d'elles : c'est ce que dit une liste.
  eq([row(1)['Produits.COUNT(*)'], row(13)['Produits.COUNT(*)']], [2, 3], 'un produit présent dans deux listes compte dans les deux');

  // Des cas de bord.
  const only = { alias: 'T', primaryColumn: 'Tags', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }] };
  eq(d.aggregateListed([{ Tags: ['L', 1, 2] }], [{ id: 1 }, { id: 2 }, { id: 2 }], only)[0]['T.COUNT(*)'], 2, 'deux lignes de même id dans la table désignée : on lit la dernière, jamais deux fois');
  eq(d.aggregateListed([{ Tags: ['L', 1] }], [{ id: '1' }, { id: null }, null, undefined, 3], only)[0]['T.COUNT(*)'], 0, 'des lignes sans numéro valide ne sont jamais désignées');
  eq(d.aggregateListed([{ Tags: ['L', 1] }], [], only)[0]['T.COUNT(*)'], 0, 'une table sans ligne : 0');
  eq(d.aggregateListed([], [{ id: 1 }], only), [], 'aucune ligne de départ');
  eq([d.aggregateListed(null, null, null), d.aggregateListed(undefined, undefined, undefined)], [[], []], 'entrées absentes');
  eq(d.aggregateListed([{ Tags: ['L', 1] }], [{ id: 1 }], { alias: 'T', primaryColumn: 'Tags', secondaryColumn: 'id', measures: [] }), [{ Tags: ['L', 1] }], 'aucun résumé : les mêmes lignes');
  eq(d.aggregateListed([{ Tags: ['L', 1] }], [{ id: 1, Prix: 3 }], { alias: 'T', primaryColumn: 'Tags', secondaryColumn: 'id', measures: [{ fn: 'MEDIAN', column: 'Prix' }] })[0]['T.MEDIAN(Prix)'], null,
    'un résumé inconnu rend un vide, jamais une exception');
  eq(d.aggregateListed([{ Tags: ['L', 1, 2] }], [{ id: 1, Prix: 4 }, { id: 2, Prix: 6 }], { alias: 'T', primaryColumn: 'Tags', secondaryColumn: 'id',
    measures: ['COUNT', 'SUM', 'AVERAGE', 'MIN', 'MAX'].map((fn) => ({ fn, column: fn === 'COUNT' ? '*' : 'Prix' })) }).map((r) => ['COUNT(*)', 'SUM(Prix)', 'AVERAGE(Prix)', 'MIN(Prix)', 'MAX(Prix)'].map((k) => r[`T.${k}`]))[0],
    [2, 10, 5, 4, 6], 'quatre et six : deux lignes, dix, cinq, quatre, six');

  // La MÊME relation écrite de deux façons donne les mêmes résumés : des clients et leurs commandes, d'un côté la Référence `Client` sur chaque commande
  // (lot 4a), de l'autre la liste `Commandes` sur chaque client (lot 4b). Données tirées d'un générateur fixe.
  let seed = 12345;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  const clients = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, Commandes: ['L'] }));
  const orders = Array.from({ length: 200 }, (_, i) => {
    const client = rnd(32) + 1; // 31 et 32 : aucun client
    const montant = rnd(7) === 0 ? null : (rnd(5000) / 100);
    const order = { id: i + 1, Client: client, Montant: montant, Quantite: rnd(9), Date: rnd(6) === 0 ? null : `2025-0${1 + rnd(9)}-1${rnd(10)}` };
    if (client <= 30) clients[client - 1].Commandes.push(order.id);
    return order;
  });
  clients.forEach((c) => { if (c.Commandes.length === 1) c.Commandes = null; }); // une liste vide est `null` dans Grist
  const measures = [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Montant' }, { fn: 'AVERAGE', column: 'Montant' }, { fn: 'MIN', column: 'Montant' }, { fn: 'MAX', column: 'Montant' },
    { fn: 'SUM', column: 'Quantite' }, { fn: 'MIN', column: 'Date' }, { fn: 'MAX', column: 'Date' }];
  const viaChildren = d.aggregateChildren(clients, orders, { alias: 'C', primaryColumn: 'id', secondaryColumn: 'Client', measures });
  const viaList = d.aggregateListed(clients, orders, { alias: 'C', primaryColumn: 'Commandes', secondaryColumn: 'id', measures });
  eq(viaList, viaChildren, 'la même relation, par les lignes qui visent ou par la liste : mêmes résumés, mêmes valeurs, même ordre de colonnes');
  ok(viaList.some((r) => r['C.COUNT(*)'] === 0) && viaList.some((r) => r['C.COUNT(*)'] > 8) && viaList.some((r) => r['C.AVERAGE(Montant)'] === null || r['C.MIN(Date)'] === null), 'le jeu tiré couvre les cas vides et les gros');

  // applyJoins : la jointure `list` se joue comme les autres, après ou avant une jointure vers l'avant ou un résumé des lignes qui visent.
  const lignes = [{ id: 1, Client: 1, Produits: ['L', 1, 2] }, { id: 2, Client: 2, Produits: ['L', 2] }, { id: 3, Client: 0, Produits: null }];
  const clientsRows = [{ id: 1, Nom: 'Ada' }, { id: 2, Nom: 'Bob' }];
  const produits = [{ id: 1, Prix: 10 }, { id: 2, Prix: 20 }];
  const retours = [{ id: 1, Commande: 1, Montant: 3 }, { id: 2, Commande: 1, Montant: 4 }, { id: 3, Commande: 3, Montant: 9 }];
  const forward = { alias: 'Clients', table: 'Clients', primaryColumn: 'Client', secondaryColumn: 'id' };
  const list = { alias: 'Produits', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Prix' }] };
  const kids = { alias: 'Retours', table: 'Retours', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Commande', measures: [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Montant' }] };
  const tables = { Clients: clientsRows, Produits: produits, Retours: retours };
  [[forward, list, kids], [list, kids, forward], [kids, forward, list]].forEach((joins, i) => {
    const res = d.applyJoins(lignes, joins, tables);
    eq(res.failed, [], `rien n'échoue (ordre ${i})`);
    eq(res.rows.length, 3, `autant de lignes qu'avant (ordre ${i})`);
    eq(res.rows.map((r) => [r['Clients.Nom'], r['Produits.COUNT(*)'], r['Produits.SUM(Prix)'], r['Retours.COUNT(*)'], r['Retours.SUM(Montant)']]),
      [['Ada', 2, 30, 2, 7], ['Bob', 1, 20, 0, 0], [null, 0, 0, 1, 9]], `les trois sortes de jointure se cumulent (ordre ${i})`);
  });
  // Une table illisible ou une colonne disparue : sautée et dite, jamais « 0 produit » pour tout le monde.
  const unreadable = d.applyJoins(lignes, [list, forward], { Clients: clientsRows, Produits: null });
  eq(unreadable.failed, ['Produits'], 'table illisible : sautée et dite');
  eq(unreadable.rows.map((r) => [r['Clients.Nom'], 'Produits.COUNT(*)' in r]), [['Ada', false], ['Bob', false], [null, false]], 'les autres jointures s\'appliquent, aucune colonne de résumé à moitié');
  eq(d.applyJoins(lignes, [Object.assign({}, list, { primaryColumn: 'Panier' })], tables).failed, ['Produits'], 'la colonne liste a changé de nom côté table de travail : sautée et dite');
  const noId = d.applyJoins(lignes, [list], { Produits: produits.map((p) => ({ Cle: p.id, Prix: p.Prix })) });
  eq([noId.failed, 'Produits.COUNT(*)' in noId.rows[0]], [['Produits'], false], 'la table désignée n\'a plus de colonne `id` : dit, jamais « 0 produit » partout');
  const lostMeasure = d.applyJoins(lignes, [list], { Produits: produits.map((p) => ({ id: p.id, Cout: p.Prix })) });
  eq(lostMeasure.failed, ['Produits'], 'la colonne résumée a disparu : dit');
  const countOnly = Object.assign({}, list, { measures: [{ fn: 'COUNT', column: '*' }] });
  eq(d.applyJoins(lignes, [countOnly], { Produits: produits.map((p) => ({ id: p.id })) }).failed, [], 'un nombre de lignes ne cherche aucune colonne « * »');
  const emptyTable = d.applyJoins(lignes, [list], { Produits: [] });
  eq([emptyTable.failed, emptyTable.rows.map((r) => r['Produits.COUNT(*)'])], [[], [0, 0, 0]], 'une table sans ligne : 0 produit, ce n\'est pas un échec');
  eq(d.applyJoins([], [list], tables), { rows: [], failed: [] }, 'aucune ligne de départ : rien à résumer, rien d\'échoué');
  eq(d.applyJoins(lignes, [forward], tables).rows.map((r) => r['Clients.Nom']), ['Ada', 'Bob', null], 'une jointure vers l\'avant seule : comme avant');
}
// Le calcul des jointures vit dans js/data-joins.js (suite de js/data.js, coupé le 10/12/2026) : une version fautive remplace CE fichier dans le cache de
// `require`, le temps de charger un js/data.js neuf qui le lit, puis le remet.
const dataSource = read('js', 'data-joins.js');
function loadData(transform) {
  const joinsPath = path.join(__dirname, '..', 'js', 'data-joins.js');
  const saved = require.cache[joinsPath];
  if (transform) {
    const mutated = new Module(joinsPath, null);
    mutated.filename = joinsPath;
    mutated.paths = Module._nodeModulePaths(path.dirname(joinsPath));
    mutated._compile(transform(fs.readFileSync(joinsPath, 'utf8')), joinsPath);
    mutated.loaded = true;
    require.cache[joinsPath] = mutated;
  }
  try { return loadModule('data.js'); } finally {
    if (transform) { if (saved) require.cache[joinsPath] = saved; else delete require.cache[joinsPath]; }
  }
}
dataChecks(loadData());
console.log(`OK listes — le calcul : une ligne par commande, 0 contre vide, cellules qui trompent, même relation par deux chemins, jointures cumulées (${checks} vérifications)`);

// ---- 4. Versions FAUTIVES de js/data-joins.js (celles qui touchent aux listes) ----------------------------------------------------------------------
const DATA_MUTANTS = [
  ['une cellule qui n\'est pas une liste lue comme une liste', 'if (!Array.isArray(cell)) return [];', "if (!cell) return [];\n    if (typeof cell === 'object' && !Array.isArray(cell)) return Object.keys(cell).map(Number);"],
  ['le premier numéro perdu', "(cell[0] === 'L' ? cell.slice(1) : cell)", "(cell[0] === 'L' ? cell.slice(2) : cell)"],
  ['une liste sans marque ignorée', "(cell[0] === 'L' ? cell.slice(1) : cell)", "(cell[0] === 'L' ? cell.slice(1) : [])"],
  ['un numéro répété compté deux fois', 'if (typeof id !== \'number\' || !Number.isFinite(id) || seen.has(id)) return;', 'if (typeof id !== \'number\' || !Number.isFinite(id)) return;'],
  ['la liste cherchée dans l\'ordre inverse (la colonne de la table désignée)', 'listedRowIds(row[join.primaryColumn])', 'listedRowIds(row[join.secondaryColumn])'],
  ['une ligne désignée qui n\'existe plus comptée', 'if (!target) return;', 'if (!target) { entry = entry || newSummary(measures); entry.count += 1; return; }'],
  ['un résumé écrit sur la ligne d\'origine', 'addToSummary(entry, measures, target);\n      });\n      const merged = Object.assign({}, row);', 'addToSummary(entry, measures, target);\n      });\n      const merged = row;'],
  ['des colonnes de résumé seulement sur les lignes qui ont une liste', "merged[`${join.alias}.${m.fn}(${m.column})`] = summaryValue(m, entry, i); });\n      return merged;\n    });\n  }\n\n  // Plusieurs jointures",
    "if (entry) merged[`${join.alias}.${m.fn}(${m.column})`] = summaryValue(m, entry, i); });\n      return merged;\n    });\n  }\n\n  // Plusieurs jointures"],
  ['le genre `list` calculé comme des lignes qui visent', "rows = join.kind === 'list' ? aggregateListed(rows, secondary, join) : aggregateChildren(rows, secondary, join);", 'rows = aggregateChildren(rows, secondary, join);'],
  ['le genre `list` jamais lu', "if (join.kind === 'children' || join.kind === 'list') {", "if (join.kind === 'children') {"],
  ['la colonne `id` de la table désignée jamais vérifiée', '([join.secondaryColumn].concat(', '([].concat('],
  ['une colonne résumée disparue prise pour « 0 produit »', 'if (lost) { failed.push(join.alias); return; }', ''],
  ['une colonne liste absente non vue', '|| missingKey) { failed.push(join.alias); return; }', '|| false) { failed.push(join.alias); return; }'],
  ['COUNT qui cherche une colonne « * »', ".filter((m) => m.fn !== 'COUNT')", '']
];
let dataSeen = 0;
DATA_MUTANTS.forEach(([label, from, to]) => {
  assert.ok(dataSource.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/data-joins.js`);
  let caught = false;
  try { dataChecks(loadData((src) => src.replace(from, to))); } catch (e) { caught = true; }
  assert.ok(caught, `version fautive non vue : ${label}`);
  dataSeen += 1;
});
console.log(`OK listes — ${dataSeen} versions fautives de js/data-joins.js vues par les vérifications`);

// ---- 5. La configuration et le store : un résumé de liste s'enregistre avec le rapport, tel quel ----------------------------------------------
const configDone = (async () => {
  const data = require('../js/data.js');
  const actions = [];
  const { api, cfg } = loadApiWithFakeConfigTable(data, i18n, actions);
  const pages = [{ id: 'page_default', name: 'Page 1', tiles: [] }];
  const stored = () => JSON.parse(cfg.ConfigJSON[cfg.ConfigJSON.length - 1]);
  const summary = { alias: 'Produits', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Prix' }] };
  const kids = { alias: 'Retours', table: 'Retours', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Commande', measures: [{ fn: 'COUNT', column: '*' }] };
  const forward = { alias: 'Clients', table: 'Clients', primaryColumn: 'Client', secondaryColumn: 'id' };
  await api.saveConfig('T', pages, 'page_default', [], null, null, null, 'standard', {}, [forward, summary, kids]);
  eq(stored().joins, [forward, summary, kids], 'un résumé de liste s\'écrit avec le rapport, entre une jointure ordinaire et un résumé des lignes qui visent, avec son genre');
  const loaded = await api.loadConfig('T');
  eq(loaded.joins, [forward, summary, kids], 'et se relit tel quel');
  eq(require('../js/table-graph.js').sanitizeJoins(loaded.joins, []), [forward, summary, kids], 'nettoyé par l\'appelant : rien ne se perd');
  // Une ancienne version du widget (qui ne connaît pas `kind`) relit une jointure `list` comme une jointure ordinaire de `Produits.Produits` vers `Produits.id` : dit dans GFS-ETAT.md.
  const store = stateModule.createStore();
  store.setJoins([forward, summary]);
  const list = store.getState().joins;
  ok(list.length === 2 && list[1].kind === 'list', 'le store garde le genre');
  store.setJoins(list);
  ok(store.getState().joins === list, 'la même liste : la même référence');
  console.log('OK configuration — un résumé de liste s\'écrit et se relit avec le rapport, le store le garde');
})().catch((e) => { console.error(e); process.exit(1); });

// ---- 6. Le câblage, lu dans les sources ------------------------------------------------------------------------------------------------------
{
  const session = read('js', 'main-session.js');
  const fields = read('js', 'main-fields.js');
  ok(/const listed = new Set\(virtual\.filter\(\(v\) => v\.aggregate && v\.aggregate\.list\)\.map\(\(v\) => v\.id\)\);/.test(fields), 'la liste des résumés de liste est connue des listes de colonnes');
  ok(/o\.aggregate \? \(listed\.has\(o\.value\) \? 'joins\.pick\.hintList' : 'joins\.pick\.hintChildren'\) : 'joins\.pick\.hint'/.test(fields), 'l\'infobulle d\'un résumé de liste dit ce qu\'il fait, celle d\'un résumé des lignes qui visent aussi');
  ok(/virtual\.aggregate\.list \? 'joins\.pick\.doneList' : 'joins\.pick\.doneChildren'/.test(session), 'la phrase de confirmation dit « liste » pour une liste');
  ok(/j\.kind === 'list' \? t\('joins\.viaList', \{ column: j\.primaryColumn \}\)/.test(session), 'la liste « Tables liées » dit la colonne liste (échappée avec le reste)');
  ok(!/tableGraph\.listRoutesFrom|refListTarget/.test(session + fields + read('js', 'main-filters.js') + read('js', 'main-panel.js') + read('js', 'main-form.js')), 'un seul endroit décide : js/table-graph.js (les listes passent par childColumns)');

  // Les textes : fr et en, sans variable orpheline.
  const KEYS = ['joins.pick.hintList', 'joins.viaList', 'joins.pick.doneList'];
  KEYS.forEach((k) => assert.ok(i18n.STRINGS[k] && i18n.STRINGS[k].fr && i18n.STRINGS[k].en, `clé ${k} en fr et en`));
  ['fr', 'en'].forEach((lang) => {
    i18n.setLang(lang);
    [['joins.pick.hintList', { table: 'Produits' }], ['joins.viaList', { column: 'Options' }], ['joins.pick.doneList', { tables: 'Produits' }]].forEach(([k, vars]) => {
      const s = i18n.t(k, vars);
      assert.ok(s && !/[{}]|NaN|undefined/.test(s), `${lang} ${k} : « ${s} »`);
    });
  });
  i18n.setLang('fr');
  ok(/Produits/.test(i18n.t('joins.viaList', { column: 'Produits' })) && /liste/.test(i18n.t('joins.viaList', { column: 'x' })), 'la ligne de « Tables liées » parle de liste');
  ok(/filtres du tableau de bord ne s'y appliquent pas/.test(i18n.t('joins.pick.doneList', { tables: 'Produits' })), 'la limite est dite en toutes lettres');
  i18n.setLang('en');
  ok(/do not apply/.test(i18n.t('joins.pick.doneList', { tables: 'Products' })) && /list/.test(i18n.t('joins.viaList', { column: 'x' })), 'et en anglais');
  i18n.setLang('fr');
  console.log('OK câblage — listes de colonnes, phrase de confirmation, liste « Tables liées », textes fr/en');
}

configDone.then(() => console.log(`\nOK — résumés des listes de références (lot 4b) : tous les essais passent (${checks} vérifications)`));
