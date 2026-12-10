/*
 * Résumer les lignes qui visent la table de travail (chantier « colonnes de toutes les tables », lot 4a, 10/12/2026) : le sens INVERSE d'une Référence.
 * `Clients` est la table de travail, `Commandes.Client` est une Référence vers elle : on ne joint JAMAIS les commandes aux clients (une ligne de client
 * par commande multiplierait chaque client et ses montants), on RÉSUME les commandes de chaque client AVANT la jointure (`COUNT(*)`, `SUM(Montant)`…),
 * une ligne par client. Ce qui est essayé ici : `js/table-graph.js` (routes inverses, résumés possibles, alias, ce qu'un choix change aux jointures,
 * nettoyage d'une configuration hostile), `js/data-joins.js:aggregateChildren` et `applyJoins` (le calcul, jamais comparé à l'horloge), puis le câblage lu
 * dans les sources et les textes fr/en. Chaque bloc est rejoué sur des versions FAUTIVES du fichier qu'il garde.
 * Lancer : node dev-tests/test-child-summaries.js
 * Ce qui ne se joue QUE dans un navigateur (un vrai clic sur un résumé, la liste « Tables liées », le cadre isolé) : `dev-tests/test-browser.js`, pas 13.
 */
'use strict';
const assert = require('assert');
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const i18n = require('../js/i18n.js');
const { read, readMain, plain, loadApiWithFakeConfigTable } = require('./lib/helpers.js');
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

// Un document : Clients (la table de travail), Commandes qui la vise (Client), Retours qui la vise et vise Commandes, Employes qui se vise (Manager),
// des colonnes qu'un résumé ne doit jamais proposer (texte, Référence, liste, pièces jointes, numéro de ligne, colonne d'aide).
const CHILD_SCHEMA = {
  tables: [
    { id: 'Clients', columns: [{ id: 'id', type: 'Int' }, { id: 'Nom', type: 'Text' }, { id: 'Ville', type: 'Text' }] },
    { id: 'Commandes', columns: [
      { id: 'id', type: 'Int' }, { id: 'manualSort', type: 'ManualSortPos' }, { id: 'Client', type: 'Ref:Clients' },
      { id: 'Montant', type: 'Numeric' }, { id: 'Quantite', type: 'Int' }, { id: 'Date', type: 'Date' }, { id: 'Heure', type: 'DateTime:Europe/Paris' },
      { id: 'Statut', type: 'Text' }, { id: 'Livreur', type: 'Ref:Personnes' }, { id: 'Notes', type: 'Attachments' }, { id: 'Tags', type: 'RefList:Produits' },
      { id: 'gristHelper_Display', type: 'Any' }
    ] },
    { id: 'Retours', columns: [
      { id: 'id', type: 'Int' }, { id: 'Client', type: 'Ref:Clients' }, { id: 'Commande', type: 'Ref:Commandes' }, { id: 'Motif', type: 'Text' },
      { id: 'Invites', type: 'RefList:Clients' }
    ] },
    { id: 'Employes', columns: [{ id: 'id', type: 'Int' }, { id: 'Nom', type: 'Text' }, { id: 'Manager', type: 'Ref:Employes' }, { id: 'Salaire', type: 'Numeric' }] },
    { id: 'Personnes', columns: [{ id: 'id', type: 'Int' }, { id: 'Nom', type: 'Text' }] },
    { id: 'Produits', columns: [{ id: 'id', type: 'Int' }, { id: 'Libelle', type: 'Text' }] }
  ]
};
// Deux Références de Commandes vers Clients (le client et le parrain) : l'alias dit par où l'on passe.
const TWO_REFS = {
  tables: CHILD_SCHEMA.tables.map((t) => (t.id !== 'Commandes' ? t : { id: t.id, columns: t.columns.concat([{ id: 'Parrain', type: 'Ref:Clients' }]) }))
};
const fnCols = (list) => list.map((m) => `${m.fn}(${m.column})`);

// ---- 1. Le module : les vérifications, rejouées ensuite sur des versions FAUTIVES --------------------------------------------------------------
function graphChecks(g) {
  const idx = g.indexSchema(CHILD_SCHEMA);

  // Les tables qui visent la table de travail : une Référence simple seulement, dans l'ordre du document.
  eq(g.childRoutesFrom(idx, 'Clients'), [{ table: 'Commandes', column: 'Client' }, { table: 'Retours', column: 'Client' }], 'Commandes.Client et Retours.Client, jamais la liste Retours.Invites');
  eq(g.childRoutesFrom(idx, 'Employes'), [{ table: 'Employes', column: 'Manager' }], 'une table peut se viser elle-même (les subordonnés)');
  eq(g.childRoutesFrom(idx, 'Commandes'), [{ table: 'Retours', column: 'Commande' }], 'les retours d\'une commande');
  eq(g.childRoutesFrom(idx, 'Produits'), [], 'une liste de références n\'est pas une route (lot 4b)');
  eq(g.childRoutesFrom(idx, 'Fantome'), [], 'une table qui n\'existe pas ne mène nulle part');
  eq(g.childRoutesFrom(null, 'Clients'), [], 'schéma absent');
  const wide = { tables: [{ id: 'Clients', columns: [{ id: 'id', type: 'Int' }] }].concat(Array.from({ length: 60 }, (_, i) => ({ id: `T${i}`, columns: [{ id: 'Client', type: 'Ref:Clients' }] }))) };
  eq(g.childRoutesFrom(wide, 'Clients').length, g.MAX_ROUTES, 'un document très relié : quarante routes au plus');
  eq(g.childRoutesFrom(g.indexSchema(CHILD_SCHEMA), 'Clients'), g.childRoutesFrom(CHILD_SCHEMA, 'Clients'), 'un schéma brut ou déjà indexé : même réponse');

  // Les résumés qu'on peut demander : le nombre de lignes, puis somme/moyenne/min/max d'un nombre, min/max d'une date.
  eq(fnCols(g.measuresOfColumns(idx.get('Commandes'), 'Client')),
    ['COUNT(*)', 'SUM(Montant)', 'AVERAGE(Montant)', 'MIN(Montant)', 'MAX(Montant)', 'SUM(Quantite)', 'AVERAGE(Quantite)', 'MIN(Quantite)', 'MAX(Quantite)',
      'MIN(Date)', 'MAX(Date)', 'MIN(Heure)', 'MAX(Heure)'],
    'ni texte, ni Référence, ni liste, ni pièces jointes, ni numéro de ligne, ni colonne d\'aide, ni la colonne du lien');
  eq(fnCols(g.measuresOfColumns(idx.get('Commandes'), 'Montant')).filter((s) => /Montant/.test(s)), [], 'la colonne qui fait le lien n\'est pas résumée');
  eq(g.measuresOfColumns(idx.get('Retours'), 'Client').map((m) => m.fn), ['COUNT'], 'une table sans nombre ni date : seulement le nombre de lignes');
  eq(g.measuresOfColumns(null, 'x').map((m) => m.fn), ['COUNT'], 'colonnes absentes : le nombre de lignes reste');
  const types = Object.fromEntries(g.measuresOfColumns(idx.get('Commandes'), 'Client').map((m) => [`${m.fn}(${m.column})`, m.type]));
  eq([types['COUNT(*)'], types['SUM(Montant)'], types['AVERAGE(Quantite)'], types['MAX(Quantite)'], types['MIN(Date)'], types['MAX(Heure)']],
    ['Int', 'Numeric', 'Numeric', 'Int', 'Date', 'DateTime:Europe/Paris'], 'le type de la colonne résumée : une moyenne est décimale, un maximum garde le type de sa colonne');

  // Les colonnes proposées pour la table de travail, avec leur alias.
  const cols = g.childColumns(idx, 'Clients', [], []);
  eq(cols.map((c) => c.id).filter((id) => /^Retours\./.test(id)), ['Retours.COUNT(*)'], 'Retours : seulement le nombre de lignes');
  eq(cols.filter((c) => c.alias === 'Commandes').length, 13, 'treize résumés pour Commandes');
  eq(cols[0], {
    id: 'Commandes.COUNT(*)', column: '*', table: 'Commandes', alias: 'Commandes', type: 'Int', route: 'children:Commandes.Client', joined: false, steps: [],
    aggregate: { fn: 'COUNT', column: '*', via: 'Client', list: false }
  }, 'une entrée : mêmes champs qu\'une colonne virtuelle, plus de quoi poser la jointure');
  ok(cols.every((c) => c.steps.length === 0 && c.joined === false), 'aucune étape : le résumé n\'est pas une route vers l\'avant');
  ok(!cols.some((c) => /\(id\)|\(Statut\)|\(Notes\)|\(Tags\)|\(Livreur\)|\(Client\)/.test(c.id)), 'jamais id, texte, pièce jointe, liste, Référence ni la colonne du lien');
  eq(g.childColumns(idx, 'Clients', [], ['Commandes.COUNT(*)', 'Commandes.SUM(Montant)']).map((c) => c.id).filter((id) => /^Commandes\.(COUNT|SUM\(Montant)/.test(id)), [],
    'un résumé déjà dans les lignes n\'est pas reproposé');
  eq(g.childColumns(idx, 'Employes', [], []).map((c) => `${c.alias}|${c.id}`), [
    'Employes (Manager)|Employes (Manager).COUNT(*)', 'Employes (Manager)|Employes (Manager).SUM(Salaire)', 'Employes (Manager)|Employes (Manager).AVERAGE(Salaire)',
    'Employes (Manager)|Employes (Manager).MIN(Salaire)', 'Employes (Manager)|Employes (Manager).MAX(Salaire)'
  ], 'une table qui se vise : son alias n\'est jamais le nom de la table de travail');
  eq(Array.from(new Set(g.childColumns(g.indexSchema(TWO_REFS), 'Clients', [], []).map((c) => c.alias))), ['Commandes (Client)', 'Commandes (Parrain)', 'Retours'],
    'deux Références vers la table : l\'alias dit laquelle ; une seule : le nom nu');
  // Une jointure posée garde son alias, même si une autre Référence apparaît ensuite.
  const posed = [{ alias: 'Cmd', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }] }];
  eq(Array.from(new Set(g.childColumns(g.indexSchema(TWO_REFS), 'Clients', posed, []).map((c) => c.alias))), ['Cmd', 'Commandes (Parrain)', 'Retours'], 'un alias enregistré ne change jamais');
  eq(g.childColumns(idx, 'Clients', posed, ['Cmd.COUNT(*)']).filter((c) => c.alias === 'Cmd').map((c) => c.id).indexOf('Cmd.COUNT(*)'), -1, 'sous son alias enregistré, un résumé présent n\'est pas reproposé');
  // Un alias pris par une jointure vers l'avant : le résumé en prend un autre.
  eq(g.childColumns(idx, 'Clients', [{ alias: 'Commandes', table: 'Commandes', primaryColumn: 'Derniere', secondaryColumn: 'id' }], [])[0].alias, 'Commandes (Client)', 'un alias déjà pris');
  // Les colonnes vers l'avant, elles, ne changent pas : ni résumé, ni route inverse.
  ok(g.virtualColumns(idx, 'Commandes', [], ['id']).every((v) => !v.aggregate), 'virtualColumns ne propose aucun résumé');

  // Ce que choisir une colonne change aux jointures.
  const count = cols[0];
  const sum = cols.find((c) => c.id === 'Commandes.SUM(Montant)');
  const first = g.planChoice([], count, 0);
  eq(first, {
    joins: [{ alias: 'Commandes', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }] }],
    changed: true, created: ['Commandes'], measure: { alias: 'Commandes', fn: 'COUNT', column: '*' }, full: ''
  }, 'un premier résumé pose une jointure `children` : id -> la Référence de l\'autre table');
  const joined = first.joins;
  const snapshot = JSON.stringify(joined);
  const second = g.planChoice(joined, sum, joined.length);
  eq(second.joins[0].measures, [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Montant' }], 'un second résumé de la même table s\'ajoute à la même jointure');
  eq([second.changed, second.created, second.measure], [true, [], { alias: 'Commandes', fn: 'SUM', column: 'Montant' }], 'aucune jointure neuve, un résumé de plus');
  ok(JSON.stringify(joined) === snapshot && second.joins !== joined, 'la liste d\'entrée n\'est jamais modifiée : une liste neuve');
  const again = g.planChoice(second.joins, sum, 1);
  ok(again.changed === false && again.joins === second.joins && again.created.length === 0 && again.full === '', 'le même résumé deux fois : rien ne change, même liste');
  eq(g.planChoice(joined, count, 12).changed, false, 'un résumé déjà là ne demande pas de place');
  eq([g.planChoice([], count, 12).full, g.planChoice([], count, 12).changed, g.planChoice([], count, 12).joins.length], ['joins', false, 0], 'au-delà de douze jointures : refusé, rien ne change');
  eq(g.planChoice([], count, 11).full, '', 'la douzième passe');
  const many = [{ alias: 'Commandes', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client',
    measures: Array.from({ length: 24 }, (_, i) => ({ fn: 'SUM', column: `C${i}` })) }];
  const capped = g.planChoice(many, sum, 1);
  eq([capped.full, capped.changed, capped.joins === many], ['measures', false, true], 'vingt-quatre résumés au plus par table liée');
  eq(g.planChoice([], null, 0).changed, false, 'aucune colonne : rien');
  // Un choix vers l'avant garde ses règles : jointures ajoutées, aucun résumé.
  const forward = g.virtualColumns(g.indexSchema(CHILD_SCHEMA), 'Retours', [], ['id', 'Client', 'Commande', 'Motif'])[0];
  const fwdPlan = g.planChoice([], forward, 0);
  ok(fwdPlan.changed && fwdPlan.measure === null && fwdPlan.created.length >= 1 && !('kind' in fwdPlan.joins[0]), 'un choix vers l\'avant pose une jointure ordinaire, sans résumé');

  // Défaire un choix : sur la liste COURANTE.
  eq(g.undoChoice(joined, first), [], 'la jointure neuve est retirée');
  eq(g.undoChoice(second.joins, second), joined, 'un résumé ajouté à une jointure déjà là est retiré seul, la jointure reste');
  eq(g.undoChoice([], first), [], 'une jointure déjà partie : rien à faire, pas d\'erreur');
  ok(g.undoChoice(joined, null) === joined, 'aucun plan : la liste telle quelle');
  eq(g.undoChoice(joined.concat([{ alias: 'Z', table: 'Z', primaryColumn: 'x', secondaryColumn: 'id' }]), first).map((j) => j.alias), ['Z'], 'les autres jointures ne bougent pas');
  eq(g.removeMeasure(second.joins, 'Commandes', 'COUNT', '*')[0].measures, [{ fn: 'SUM', column: 'Montant' }], 'un résumé retiré, l\'autre reste');
  eq(g.removeMeasure(joined, 'Commandes', 'COUNT', '*'), [], 'le dernier résumé retiré emporte la jointure');
  ok(g.removeMeasure(joined, 'Autre', 'COUNT', '*')[0] === joined[0], 'un autre alias : intact');

  // Nommer les résumés posés.
  const index = g.measureIndex(second.joins.concat([{ alias: 'Pays', table: 'Pays', primaryColumn: 'Pays', secondaryColumn: 'id' }]));
  eq(Array.from(index.entries()), [['Commandes.COUNT(*)', { alias: 'Commandes', fn: 'COUNT', column: '*' }], ['Commandes.SUM(Montant)', { alias: 'Commandes', fn: 'SUM', column: 'Montant' }]],
    'l\'index des résumés posés ; une jointure ordinaire n\'en a pas');
  eq([g.measureId('Commandes', { fn: 'SUM', column: 'Montant' }), g.measureId('Cmd (Client)', { fn: 'COUNT', column: '*' })], ['Commandes.SUM(Montant)', 'Cmd (Client).COUNT(*)'],
    'l\'identifiant d\'une colonne de résumé : jamais un mot de la langue de l\'interface');
  eq(Array.from(g.measureIndex(null).keys()), [], 'aucune jointure');

  // Rangement : la liste dit qu'une entrée est un résumé, l'appelant la nomme.
  const grouped = g.groupColumns(['id', 'Nom'], cols.slice(0, 2), [], 'Clients');
  eq(grouped.map((o) => [o.value, o.group, !!o.pending, !!o.aggregate]), [['id', 'Clients', false, false], ['Nom', 'Clients', false, false], ['Commandes.COUNT(*)', 'Commandes', true, true], ['Commandes.SUM(Montant)', 'Commandes', true, true]],
    'les résumés sont rangés sous l\'alias de leur jointure, à relier, et marqués');
  ok(g.groupColumns(['id', 'Nom'], [], [], 'Clients').every((o) => typeof o === 'string'), 'sans résumé ni table liée : la liste d\'avant');

  // Configuration : une ligne que quelqu'un d'autre a pu écrire.
  const good = { alias: 'Commandes', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Montant' }] };
  const clean = g.sanitizeJoins([good]);
  eq(clean, [good], 'une jointure `children` bien formée est gardée');
  ok(clean[0] !== good && clean[0].measures !== good.measures && clean[0].measures[0] !== good.measures[0], 'des objets NEUFS : jamais ceux de la configuration');
  const bad = (measures, extra) => g.sanitizeJoins([Object.assign({}, good, { measures }, extra || {})]);
  eq(bad([{ fn: 'MEDIAN', column: 'Montant' }]), [], 'un résumé inconnu : aucun résumé valide, la jointure n\'est pas gardée');
  eq(bad([{ fn: 'MEDIAN', column: 'Montant' }, { fn: 'MAX', column: 'Montant' }])[0].measures, [{ fn: 'MAX', column: 'Montant' }], 'les résumés valides restent');
  eq(bad([{ fn: 'COUNT', column: 'Montant' }]), [], 'COUNT porte toujours sur *');
  eq(bad([{ fn: 'SUM', column: '*' }]), [], 'jamais une somme de *');
  eq(bad([{ fn: 'SUM', column: 'Montant' }, { fn: 'SUM', column: 'Montant' }, { fn: 'SUM', column: 'Quantite' }])[0].measures.length, 2, 'pas de doublon');
  eq(bad(Array.from({ length: 30 }, (_, i) => ({ fn: 'SUM', column: `C${i}` })))[0].measures.length, 24, 'vingt-quatre au plus');
  eq([bad('x'), bad(null), bad({ fn: 'COUNT', column: '*' }), bad([null, 3, 'x', [], {}])], [[], [], [], []], 'des résumés mal formés');
  eq(bad([{ fn: 'SUM', column: 'x'.repeat(200) }, { fn: 'SUM', column: 'a\nb' }, { fn: 'SUM', column: '' }, { fn: 'SUM', column: 3 }]), [], 'noms trop longs, de contrôle, vides ou pas un texte');
  eq(Object.keys(bad([{ fn: 'COUNT', column: '*', evil: 1 }], { evil: 1 })[0]).sort(), ['alias', 'kind', 'measures', 'primaryColumn', 'secondaryColumn', 'table'], 'les champs en trop disparaissent');
  eq(Object.keys(bad([{ fn: 'COUNT', column: '*', evil: 1 }])[0].measures[0]), ['fn', 'column'], 'idem pour un résumé');
  const hostile = JSON.parse('{"alias":"H","table":"Commandes","kind":"children","primaryColumn":"id","secondaryColumn":"Client","measures":[{"fn":"SUM","column":"x","__proto__":{"fn":"COUNT"}}],"__proto__":{"alias":"P"}}');
  eq(g.sanitizeJoins([hostile]), [{ alias: 'H', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'SUM', column: 'x' }] }], '__proto__ n\'entre pas');
  // Un résumé vide ne prend pas son alias : une jointure ordinaire de même alias, derrière lui, est gardée.
  eq(g.sanitizeJoins([Object.assign({}, good, { measures: [] }), { alias: 'Commandes', table: 'Commandes', primaryColumn: 'Derniere', secondaryColumn: 'id' }]).map((j) => j.kind || 'forward'), ['forward'],
    'une jointure sans résumé valide n\'est pas gardée et ne prend pas son alias');
  eq(g.sanitizeJoins([good], ['Commandes']), [], 'un alias réservé (le réglage manuel) : refusé');
  eq(g.sanitizeJoins([good, Object.assign({}, good, { table: 'Retours' })]).length, 1, 'deux jointures de même alias : la première');
  eq(g.sanitizeJoins([{ alias: 'A', table: 'T', kind: 'autre', primaryColumn: 'x', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }] }]),
    [{ alias: 'A', table: 'T', primaryColumn: 'x', secondaryColumn: 'id' }], 'un genre inconnu : une jointure ordinaire, jamais un résumé');
  eq(g.sanitizeJoins(Array.from({ length: 20 }, (_, i) => Object.assign({}, good, { alias: `A${i}` }))).length, g.MAX_JOINS, 'douze jointures au plus, résumés compris');

  // Comparer deux listes : les résumés comptent.
  const a = [good];
  ok(g.sameJoins(a, [Object.assign({}, good, { measures: good.measures.slice() })]), 'mêmes résumés : mêmes jointures');
  ok(!g.sameJoins(a, [Object.assign({}, good, { measures: [good.measures[0]] })]), 'un résumé de moins : autre liste');
  ok(!g.sameJoins(a, [Object.assign({}, good, { measures: [good.measures[0], { fn: 'MAX', column: 'Montant' }] })]), 'un autre résumé : autre liste');
  ok(!g.sameJoins([{ alias: 'Commandes', table: 'Commandes', primaryColumn: 'id', secondaryColumn: 'Client' }], a), 'un résumé n\'est pas une jointure ordinaire');
  ok(g.isSummaryJoin(good) && !g.isSummaryJoin({ alias: 'x' }) && !g.isSummaryJoin(null) && !g.isSummaryJoin({ kind: 'children' }), 'ce qui est un résumé');

  // Les jointures vers l'avant n'en sont pas troublées : la jointure déjà posée est cherchée parmi les ordinaires seulement ; ajouter n'écrase pas un résumé.
  const added = g.addJoin([good], null, 'Pays', 'Pays');
  ok(added.added && added.joins.length === 2 && added.joins[0] === good, 'ajouter une jointure garde le résumé tel quel');
  // Ce qui lit un résumé le retient : les colonnes `Commandes.…` comptent pour l'alias.
  eq(g.usageOf({ pages: [{ tiles: [{ id: 't', measure: 'Commandes.SUM(Montant)' }] }], activeFilters: [{ column: 'Commandes.COUNT(*)' }] }, ['Commandes'], (t) => [t.measure]),
    { tiles: 1, filters: 1, bookmarks: 0 }, 'une tuile qui somme les montants lit la jointure');
  eq(g.removeJoin([good, { alias: 'Pays', table: 'Pays', primaryColumn: 'Pays', secondaryColumn: 'id' }], 'Pays').joins, [good], 'retirer une jointure ordinaire laisse le résumé');
  eq(g.removeJoin([good], 'Commandes').joins, [], 'retirer le résumé retire la jointure entière');
  eq([g.MAX_MEASURES, g.COUNT_COLUMN, g.MEASURE_FUNCTIONS], [24, '*', ['COUNT', 'SUM', 'AVERAGE', 'MIN', 'MAX']], 'les constantes');
}
const graphSource = read('js', 'table-graph.js');
graphChecks(require('../js/table-graph.js'));
console.log(`OK résumés — routes inverses, résumés possibles, alias stables, choix et retour en arrière, nettoyage de la configuration (${checks} vérifications)`);

// ---- 2. Versions FAUTIVES de js/table-graph.js ----------------------------------------------------------------------------------------------
const GRAPH_MUTANTS = [
  ['une liste de références suivie en sens inverse', 'if (refTarget(col.type) !== workingTable) continue;', "if (!String(col.type).endsWith(':' + workingTable)) continue;"],
  ['plus de plafond de routes inverses', 'if (routes.length >= MAX_ROUTES) return routes;\n      }\n    }\n    return routes;\n  }\n\n  /**\n   * Les listes', 'if (false) return routes;\n      }\n    }\n    return routes;\n  }\n\n  /**\n   * Les listes'],
  ['le nombre de lignes oublié', "const out = [{ fn: 'COUNT', column: COUNT_COLUMN, type: 'Int' }];", 'const out = [];'],
  ['la colonne du lien résumée', 'if (col.id === via || HIDDEN_NAME.test(col.id) || HIDDEN_TYPES.test(col.type)) return;', 'if (HIDDEN_NAME.test(col.id) || HIDDEN_TYPES.test(col.type)) return;'],
  ['le texte résumé', "if (kind === 'number') {\n        out.push({ fn: 'SUM'", "if (kind !== 'date') {\n        out.push({ fn: 'SUM'"],
  ['le numéro de ligne résumé', 'const HIDDEN_NAME = /^(id|manualSort|gristHelper_.*)$/;', 'const HIDDEN_NAME = /^(manualSort|gristHelper_.*)$/;'],
  ['une moyenne du type de sa colonne', "out.push({ fn: 'AVERAGE', column: col.id, type: 'Numeric' });", "out.push({ fn: 'AVERAGE', column: col.id, type: col.type });"],
  ['les dates sans maximum', "out.push({ fn: 'MIN', column: col.id, type: col.type });\n        out.push({ fn: 'MAX', column: col.id, type: col.type });\n      }\n    });\n    return out;", "out.push({ fn: 'MIN', column: col.id, type: col.type });\n      }\n    });\n    return out;"],
  ['le nom de la table de travail pris pour alias', 'taken.add(workingTable);', ''],
  ['un alias nu même à deux Références', 'freshAlias(route.table, route.column, taken, perTable.get(route.table) <= 1)', 'freshAlias(route.table, route.column, taken, true)'],
  ['l\'alias d\'une jointure posée oublié', 'if (existing) alias = existing.alias;', 'if (false) alias = existing.alias;'],
  ['un résumé déjà dans les lignes reproposé', 'const id = measureId(alias, m);\n        if (have.has(id) || ids.has(id)) return;', 'const id = measureId(alias, m);\n        if (ids.has(id)) return;'],
  ['le même résumé ajouté deux fois', 'if (existing.measures.some((m) => m.fn === a.fn && m.column === a.column)) return unchanged;', ''],
  ['plus de plafond de résumés', "if (existing.measures.length >= MAX_MEASURES) return Object.assign({}, unchanged, { full: 'measures' });", ''],
  ['plus de plafond de jointures pour un résumé', "if ((allCount || 0) + 1 > MAX_JOINS) return Object.assign({}, unchanged, { full: 'joins' });", ''],
  ['la liste d\'entrée modifiée par un second résumé', 'existing.measures.concat([{ fn: a.fn, column: a.column }])', '(existing.measures.push({ fn: a.fn, column: a.column }), existing.measures)'],
  ['la jointure d\'un résumé posée sans genre', ": { alias: virtual.alias, table: virtual.table, kind: 'children', primaryColumn: 'id'", ": { alias: virtual.alias, table: virtual.table, primaryColumn: 'id'"],
  ['le résumé ajouté pas retiré au retour en arrière', "if (plan.measure && (plan.created || []).indexOf(plan.measure.alias) === -1) out = removeMeasure(out, plan.measure.alias, plan.measure.fn, plan.measure.column);", ''],
  ['une jointure sans résumé gardée', 'if (measures.length) out.push(Object.assign({}, j, { measures }));', 'out.push(Object.assign({}, j, { measures }));'],
  ['un résumé retiré de toutes les jointures', 'if (j.alias !== alias || !isSummaryJoin(j)) { out.push(j); return; }', 'if (!isSummaryJoin(j)) { out.push(j); return; }'],
  ['COUNT sur une colonne accepté', "if ((m.fn === 'COUNT') !== (m.column === COUNT_COLUMN)) return;", ''],
  ['un résumé en double gardé', 'if (seen.has(key)) return;', ''],
  ['plus de plafond de résumés à la lecture', 'if (out.length >= MAX_MEASURES || !isObject(m) ||', 'if (!isObject(m) ||'],
  ['un résumé inconnu gardé', 'MEASURE_FUNCTIONS.indexOf(m.fn) === -1 ||', ''],
  ['une jointure sans résumé valide gardée', "if (!measures.length || (j.kind === 'list'", "if (false || (j.kind === 'list'"],
  ['le genre perdu à la lecture', "out.push({ alias: j.alias, table: j.table, kind: j.kind, primaryColumn", 'out.push({ alias: j.alias, table: j.table, primaryColumn'],
  ['l\'objet de la configuration gardé pour un résumé', "out.push({ alias: j.alias, table: j.table, kind: j.kind, primaryColumn: j.primaryColumn, secondaryColumn: j.secondaryColumn, measures });", 'out.push(j);'],
  ['les résumés oubliés en comparant deux listes', '(!isSummaryJoin(j) || (j.kind === b[i].kind && sameMeasures(j.measures, b[i].measures)))', 'true'],
  ['un résumé pris pour une jointure ordinaire en comparant', 'isSummaryJoin(j) === isSummaryJoin(b[i]) &&', ''],
  ['l\'index des résumés qui lit aussi les jointures ordinaires', "if (!isSummaryJoin(j)) return;\n      j.measures.forEach", "j.measures.forEach"],
  ['la marque de résumé perdue au rangement', 'if (v.aggregate) entry.aggregate = true;', ''],
  ['un genre sans tableau de résumés pris pour un résumé', "const isSummaryJoin = (j) => isObject(j) && SUMMARY_KINDS.indexOf(j.kind) !== -1 && Array.isArray(j.measures);", "const isSummaryJoin = (j) => isObject(j) && SUMMARY_KINDS.indexOf(j.kind) !== -1;"]
];
let graphSeen = 0;
GRAPH_MUTANTS.forEach(([label, from, to]) => {
  assert.ok(graphSource.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/table-graph.js`);
  let caught = false;
  try { graphChecks(loadGraph(graphSource.replace(from, to))); } catch (e) { caught = true; }
  assert.ok(caught, `version fautive non vue : ${label}`);
  graphSeen += 1;
});
console.log(`OK résumés — ${graphSeen} versions fautives de js/table-graph.js vues par les vérifications`);

// ---- 3. Le calcul : js/data-joins.js ---------------------------------------------------------------------------------------------------------------
// Les commandes : de quoi tester chaque cas qui trompe un résumé (clé en texte, clé vide, clé orpheline, montant en texte, NaN, booléen, date illisible).
const CLIENTS = [{ id: 1, Nom: 'Ada' }, { id: 2, Nom: 'Bob' }, { id: 3, Nom: 'Cy' }, { id: 4, Nom: 'Di' }];
const COMMANDES = [
  { id: 1, Client: 1, Montant: 10, Quantite: 2, Date: '2025-03-02' },
  { id: 2, Client: 1, Montant: 5.5, Quantite: 1, Date: '2025-01-15' },
  { id: 3, Client: 2, Montant: NaN, Quantite: 3, Date: null },
  { id: 4, Client: '1', Montant: '7', Quantite: true, Date: 'pas une date' },
  { id: 5, Client: 9, Montant: 100, Quantite: 1, Date: '2024-12-31' },
  { id: 6, Client: null, Montant: 50, Quantite: 5, Date: '2025-02-02' },
  { id: 7, Client: '', Montant: 60, Quantite: 6, Date: '2025-02-03' },
  { id: 8, Client: 2, Montant: -4, Quantite: 0, Date: '2025-06-30' },
  { id: 9, Client: 0, Montant: 70, Quantite: 7, Date: '2025-02-04' },
  { id: 10, Client: 1, Montant: Infinity, Quantite: undefined, Date: undefined }
];
const ALL_MEASURES = [
  { fn: 'COUNT', column: '*' },
  { fn: 'SUM', column: 'Montant' }, { fn: 'AVERAGE', column: 'Montant' }, { fn: 'MIN', column: 'Montant' }, { fn: 'MAX', column: 'Montant' },
  { fn: 'SUM', column: 'Quantite' }, { fn: 'AVERAGE', column: 'Quantite' }, { fn: 'MIN', column: 'Quantite' }, { fn: 'MAX', column: 'Quantite' },
  { fn: 'MIN', column: 'Date' }, { fn: 'MAX', column: 'Date' }
];
const JOIN = { alias: 'Commandes', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: ALL_MEASURES };
const colId = (m) => `Commandes.${m.fn}(${m.column})`;

// Le même calcul, écrit autrement (filtres et réductions, pas une table de hachage) : l'oracle de chaque case.
function oracle(parent, children, fn, column) {
  const mine = children.filter((c) => c.Client !== null && c.Client !== undefined && c.Client !== '' && String(c.Client) === String(parent.id));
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
  const parents = JSON.parse(JSON.stringify(CLIENTS));
  const kids = COMMANDES.map((c) => Object.assign({}, c));
  const before = JSON.stringify([parents, kids.map((k) => Object.assign({}, k, { Montant: String(k.Montant), Quantite: String(k.Quantite) }))]);
  const out = d.aggregateChildren(parents, kids, JOIN);

  // Une ligne par client, jamais multipliée, jamais perdue.
  eq(out.map((r) => r.id), [1, 2, 3, 4], 'autant de lignes qu\'avant, dans le même ordre');
  ok(out.every((r) => ALL_MEASURES.every((m) => Object.prototype.hasOwnProperty.call(r, colId(m)))), 'chaque ligne a TOUTES les colonnes de résumé (un vide n\'est pas une colonne absente)');
  // Les valeurs écrites à la main.
  const row = (id) => out.find((r) => r.id === id);
  eq([row(1)['Commandes.COUNT(*)'], row(1)['Commandes.SUM(Montant)'], row(1)['Commandes.AVERAGE(Montant)'], row(1)['Commandes.MIN(Montant)'], row(1)['Commandes.MAX(Montant)']],
    [4, 15.5, 7.75, 5.5, 10], 'le client 1 : trois commandes (dont une dont la clé est le TEXTE « 1 »), un montant en texte, un infini et un booléen ne comptent pas, la moyenne divise par les montants lus');
  eq([row(1)['Commandes.SUM(Quantite)'], row(1)['Commandes.AVERAGE(Quantite)'], row(1)['Commandes.MIN(Quantite)'], row(1)['Commandes.MAX(Quantite)']], [3, 1.5, 1, 2], 'un booléen n\'est pas un nombre');
  eq([row(1)['Commandes.MIN(Date)'], row(1)['Commandes.MAX(Date)']], ['2025-01-15', '2025-03-02'], 'les dates : la plus ancienne, la plus récente ; un texte qui n\'en est pas une est ignoré');
  eq([row(2)['Commandes.COUNT(*)'], row(2)['Commandes.SUM(Montant)'], row(2)['Commandes.MIN(Montant)'], row(2)['Commandes.SUM(Quantite)'], row(2)['Commandes.MIN(Quantite)'], row(2)['Commandes.MIN(Date)'], row(2)['Commandes.MAX(Date)']],
    [2, -4, -4, 3, 0, '2025-06-30', '2025-06-30'], 'le client 2 : un NaN ne compte pas, un zéro et un négatif si, une date vide est ignorée');
  eq([row(3)['Commandes.COUNT(*)'], row(3)['Commandes.SUM(Montant)'], row(3)['Commandes.AVERAGE(Montant)'], row(3)['Commandes.MIN(Montant)'], row(3)['Commandes.MAX(Date)']], [0, 0, null, null, null],
    'aucune commande : 0 commande, 0 de somme (comme Grist), mais pas de moyenne ni de minimum inventés');
  // Chaque case contre l'oracle.
  parents.forEach((p) => ALL_MEASURES.forEach((m) => {
    const got = row(p.id)[colId(m)];
    const want = oracle(p, kids, m.fn, m.column);
    assert.ok(Object.is(got, want) || got === want, `client ${p.id} ${colId(m)} : ${got} au lieu de ${want}`);
    checks += 1;
  }));
  // Rien n'est compté deux fois : les commandes sans client, avec une clé vide ou orpheline n'entrent chez personne.
  eq(out.reduce((s, r) => s + r['Commandes.COUNT(*)'], 0), 6, 'le total des comptes = les commandes qui visent un client (10 - clé 9, null, vide, 0)');
  eq(out.reduce((s, r) => s + r['Commandes.SUM(Montant)'], 0), 11.5, 'le total des sommes ne double rien : 15,5 + (-4)');
  ok(JSON.stringify([parents, kids.map((k) => Object.assign({}, k, { Montant: String(k.Montant), Quantite: String(k.Quantite) }))]) === before && out[0] !== parents[0] && !('Commandes.COUNT(*)' in parents[0]),
    'les lignes d\'origine ne sont pas modifiées : des lignes neuves');

  // Les clés : une clé en texte lie la même ligne ; null, vide et 0 ne lient personne.
  const textKeys = d.aggregateChildren([{ id: '1' }, { id: 2 }], [{ Client: 1 }, { Client: '1' }, { Client: '2' }], { alias: 'C', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }] });
  eq(textKeys.map((r) => r['C.COUNT(*)']), [2, 1], 'les clés se comparent comme du texte des deux côtés');
  const nullParent = d.aggregateChildren([{ id: 'null' }, { id: null }, { id: undefined }, { id: '' }, { id: 'undefined' }], [{ Client: null }, { Client: undefined }, { Client: '' }, { Client: 0 }],
    { alias: 'C', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }] });
  eq(nullParent.map((r) => r['C.COUNT(*)']), [0, 0, 0, 0, 0], 'une cellule vide n\'est pas le texte « null » ni « undefined » ; une Référence vide (0) ne lie aucun client (leurs numéros partent de 1)');
  eq(d.aggregateChildren([{ id: 1 }], [{ Client: 1, Montant: 3 }], { alias: 'C', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'MEDIAN', column: 'Montant' }] })[0]['C.MEDIAN(Montant)'], null,
    'un résumé inconnu rend un vide, jamais une exception');
  // Sans résumé, sans lignes, sans jointure.
  const none = d.aggregateChildren(CLIENTS, COMMANDES, { alias: 'C', primaryColumn: 'id', secondaryColumn: 'Client', measures: [] });
  eq(none, CLIENTS, 'aucun résumé : les mêmes lignes');
  ok(none[0] !== CLIENTS[0], 'des lignes neuves');
  eq(d.aggregateChildren(CLIENTS, [], { alias: 'C', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Montant' }] }).map((r) => [r['C.COUNT(*)'], r['C.SUM(Montant)']]),
    [[0, 0], [0, 0], [0, 0], [0, 0]], 'une table sans ligne : 0 partout');
  eq(d.aggregateChildren([], COMMANDES, JOIN), [], 'aucune ligne de départ');
  eq([d.aggregateChildren(null, null, null), d.aggregateChildren(undefined, undefined, undefined)], [[], []], 'entrées absentes');
  // Toute fonction annoncée par le module du graphe est lue ici : aucune n'est oubliée.
  require('../js/table-graph.js').MEASURE_FUNCTIONS.forEach((fn) => {
    const column = fn === 'COUNT' ? '*' : 'Montant';
    const v = d.aggregateChildren([{ id: 1 }], [{ Client: 1, Montant: 4 }, { Client: 1, Montant: 6 }], { alias: 'C', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn, column }] })[0][`C.${fn}(${column})`];
    ok(v !== null && v !== undefined, `${fn} est calculé`);
  });
  eq(['COUNT', 'SUM', 'AVERAGE', 'MIN', 'MAX'].map((fn) => d.aggregateChildren([{ id: 1 }], [{ Client: 1, Montant: 4 }, { Client: 1, Montant: 6 }],
    { alias: 'C', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn, column: fn === 'COUNT' ? '*' : 'Montant' }] })[0][`C.${fn}(${fn === 'COUNT' ? '*' : 'Montant'})`]), [2, 10, 5, 4, 6],
  'quatre et six : deux lignes, dix, cinq, quatre, six');

  // applyJoins : la jointure `children` se joue comme les autres, après ou avant une jointure vers l'avant.
  const lignes = [{ id: 1, Nom: 'Ada', Pays: 1 }, { id: 2, Nom: 'Bob', Pays: 2 }, { id: 3, Nom: 'Cy', Pays: 0 }];
  const pays = [{ id: 1, Nom: 'France' }, { id: 2, Nom: 'Chili' }];
  const orders = [{ id: 1, Client: 1, Montant: 10 }, { id: 2, Client: 1, Montant: 20 }, { id: 3, Client: 2, Montant: 7 }];
  const forward = { alias: 'Pays', table: 'Pays', primaryColumn: 'Pays', secondaryColumn: 'id' };
  const sum = { alias: 'Commandes', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Montant' }] };
  [[forward, sum], [sum, forward]].forEach((joins, i) => {
    const res = d.applyJoins(lignes, joins, { Pays: pays, Commandes: orders });
    eq(res.failed, [], `rien n'échoue (ordre ${i})`);
    eq(res.rows.length, 3, `autant de lignes qu'avant (ordre ${i})`);
    eq(res.rows.map((r) => [r['Pays.Nom'], r['Commandes.COUNT(*)'], r['Commandes.SUM(Montant)']]), [['France', 2, 30], ['Chili', 1, 7], [null, 0, 0]], `les deux sortes de jointure se cumulent (ordre ${i})`);
  });
  // Une table illisible ou une colonne disparue : sautée et dite, jamais « 0 commande » pour tout le monde.
  const unreadable = d.applyJoins(lignes, [sum, forward], { Pays: pays, Commandes: null });
  eq(unreadable.failed, ['Commandes'], 'table illisible : sautée et dite');
  eq(unreadable.rows.map((r) => [r['Pays.Nom'], 'Commandes.COUNT(*)' in r]), [['France', false], ['Chili', false], [null, false]], 'les autres jointures s\'appliquent, aucune colonne de résumé à moitié');
  eq(d.applyJoins(lignes, [Object.assign({}, sum, { primaryColumn: 'Ident' })], { Commandes: orders }).failed, ['Commandes'], 'la colonne de départ manque : sautée et dite');
  const renamedVia = orders.map((o) => ({ id: o.id, Acheteur: o.Client, Montant: o.Montant }));
  const lostVia = d.applyJoins(lignes, [sum], { Commandes: renamedVia });
  eq([lostVia.failed, 'Commandes.COUNT(*)' in lostVia.rows[0]], [['Commandes'], false], 'la colonne du lien a changé de nom : dit, jamais un « 0 commande » partout');
  const lostMeasure = d.applyJoins(lignes, [sum], { Commandes: orders.map((o) => ({ id: o.id, Client: o.Client, Total: o.Montant })) });
  eq(lostMeasure.failed, ['Commandes'], 'la colonne résumée a disparu : dit');
  const countOnly = Object.assign({}, sum, { measures: [{ fn: 'COUNT', column: '*' }] });
  eq(d.applyJoins(lignes, [countOnly], { Commandes: orders.map((o) => ({ id: o.id, Client: o.Client })) }).failed, [], 'un nombre de lignes ne cherche aucune colonne « * »');
  const emptyTable = d.applyJoins(lignes, [sum], { Commandes: [] });
  eq([emptyTable.failed, emptyTable.rows.map((r) => r['Commandes.COUNT(*)'])], [[], [0, 0, 0]], 'une table sans ligne : 0 commande, ce n\'est pas un échec');
  // Les jointures ordinaires ne sont pas touchées.
  eq(d.applyJoins(lignes, [forward], { Pays: pays }).rows.map((r) => r['Pays.Nom']), ['France', 'Chili', null], 'une jointure vers l\'avant seule : comme avant');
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
console.log(`OK résumés — le calcul : une ligne par client, 0 contre vide, clés et cellules qui trompent, jointures cumulées, table illisible ou colonne disparue (${checks} vérifications)`);

// ---- 4. Versions FAUTIVES de js/data-joins.js -------------------------------------------------------------------------------------------------------
const DATA_MUTANTS = [
  ['la clé comparée sans la passer en texte', 'const key = String(raw);', 'const key = raw;'],
  ['la clé du client lue sans la passer en texte', 'perKey.get(String(raw)) || null', 'perKey.get(raw) || null'],
  ['une clé vide comptée', "if (raw === null || raw === undefined || raw === '') return;\n      const key", 'const key'],
  ['un client sans commande : vide au lieu de 0', "if (m.fn === 'COUNT') return entry ? entry.count : 0;", "if (m.fn === 'COUNT') return entry ? entry.count : null;"],
  ['une somme sans montant : vide au lieu de 0', "if (m.fn === 'SUM') return cell ? cell.sum : 0;", "if (m.fn === 'SUM') return cell ? cell.sum : null;"],
  ['une moyenne divisée par le nombre de commandes', 'cell.n ? cell.sum / cell.n : null', 'cell.n ? cell.sum / entry.count : null'],
  ['un texte lu comme un nombre', "const isNumber = typeof v === 'number' && Number.isFinite(v);", "const isNumber = v !== null && v !== undefined && v !== '' && Number.isFinite(Number(v));"],
  ['un NaN ou un infini lu comme un nombre', "const isNumber = typeof v === 'number' && Number.isFinite(v);", "const isNumber = typeof v === 'number';"],
  ['les dates ignorées', "(fn === 'MIN' || fn === 'MAX') && parseDateValue(v) !== null", 'false'],
  ['un minimum qui garde le plus grand', 'if (cell.min === null || v < cell.min) cell.min = v;', 'if (cell.min === null || v > cell.min) cell.min = v;'],
  ['un maximum qui garde le plus petit', 'if (cell.max === null || v > cell.max) cell.max = v;', 'if (cell.max === null || v < cell.max) cell.max = v;'],
  ['la date la plus récente prise pour la plus ancienne', 'if (cell.dmin === null || v < cell.dmin) cell.dmin = v;', 'if (cell.dmin === null || v > cell.dmin) cell.dmin = v;'],
  ['les lignes de départ modifiées', "const merged = Object.assign({}, row);\n      measures.forEach", "const merged = row;\n      measures.forEach"],
  ['des colonnes de résumé seulement sur les clients qui en ont', "merged[`${join.alias}.${m.fn}(${m.column})`] = summaryValue(m, entry, i);", "if (entry) merged[`${join.alias}.${m.fn}(${m.column})`] = summaryValue(m, entry, i);"],
  ['un résumé inconnu qui lève', "    return null;\n  }\n\n  // Résumer les lignes liées", "    throw new Error('inconnu');\n  }\n\n  // Résumer les lignes liées"],
  ['le genre `children` jamais lu', "if (join.kind === 'children' || join.kind === 'list') {", 'if (false) {'],
  ['une colonne de départ qui manque non vue', '|| missingKey) { failed.push(join.alias); return; }', '|| false) { failed.push(join.alias); return; }'],
  ['une colonne disparue prise pour « 0 commande »', 'if (lost) { failed.push(join.alias); return; }', ''],
  ['la colonne du lien jamais vérifiée', '([join.secondaryColumn].concat(', '([].concat('],
  ['COUNT qui cherche une colonne « * »', ".filter((m) => m.fn !== 'COUNT')", ''],
  ['le résumé n\'est pas rendu après', "rows = join.kind === 'list' ? aggregateListed(rows, secondary, join) : aggregateChildren(rows, secondary, join);\n        return;", "(join.kind === 'list' ? aggregateListed(rows, secondary, join) : aggregateChildren(rows, secondary, join));\n        return;"]
];
let dataSeen = 0;
DATA_MUTANTS.forEach(([label, from, to]) => {
  assert.ok(dataSource.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/data-joins.js`);
  let caught = false;
  try { dataChecks(loadData((src) => src.replace(from, to))); } catch (e) { caught = true; }
  assert.ok(caught, `version fautive non vue : ${label}`);
  dataSeen += 1;
});
console.log(`OK résumés — ${dataSeen} versions fautives de js/data-joins.js vues par les vérifications`);

// ---- 5. La configuration et le store : un résumé s'enregistre avec le rapport, tel quel ------------------------------------------------------
const configDone = (async () => {
  const data = require('../js/data.js');
  const actions = [];
  const { api, cfg } = loadApiWithFakeConfigTable(data, i18n, actions);
  const pages = [{ id: 'page_default', name: 'Page 1', tiles: [] }];
  const stored = () => JSON.parse(cfg.ConfigJSON[cfg.ConfigJSON.length - 1]);
  const summary = { alias: 'Commandes', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }, { fn: 'SUM', column: 'Montant' }] };
  const forward = { alias: 'Pays', table: 'Pays', primaryColumn: 'Pays', secondaryColumn: 'id' };
  await api.saveConfig('T', pages, 'page_default', [], null, null, null, 'standard', {}, [forward, summary]);
  eq(stored().joins, [forward, summary], 'un résumé s\'écrit avec le rapport, à côté d\'une jointure ordinaire, avec son genre et ses résumés');
  const loaded = await api.loadConfig('T');
  eq(loaded.joins, [forward, summary], 'et se relit tel quel');
  const graph = require('../js/table-graph.js');
  eq(graph.sanitizeJoins(loaded.joins, []), [forward, summary], 'nettoyé par l\'appelant : rien ne se perd');
  // Une ancienne version du widget (qui ne connaît pas `kind`) relit une jointure `children` comme une jointure ordinaire vers `Commandes.id` : dit dans GFS-ETAT.md.
  // Le store garde une liste de résumés comme une autre : la même référence tant que rien ne change.
  const store = stateModule.createStore();
  store.setJoins([forward, summary]);
  const list = store.getState().joins;
  ok(list.length === 2 && list[1].kind === 'children', 'le store garde le genre');
  store.setJoins(list);
  ok(store.getState().joins === list, 'la même liste : la même référence');
  console.log('OK configuration — un résumé s\'écrit et se relit avec le rapport, côte à côte avec une jointure ordinaire, le store le garde');
})().catch((e) => { console.error(e); process.exit(1); });

// ---- 6. Le câblage, lu dans les sources ------------------------------------------------------------------------------------------------------
{
  const main = readMain();
  const session = read('js', 'main-session.js');
  const fields = read('js', 'main-fields.js');
  ok(/graph\.virtualColumns\(S\.linkSchema, S\.currentTableId, joins, present\)\.concat\(graph\.childColumns\(S\.linkSchema, S\.currentTableId, joins, present\)\)/.test(fields),
    'les listes de colonnes proposent les colonnes vers l\'avant PUIS les résumés des lignes qui visent la table de travail');
  ok(/const summaries = graph\.measureIndex\(joins\);/.test(fields) && /summaries\.set\(v\.id, \{ alias: v\.alias, fn: v\.aggregate\.fn, column: v\.aggregate\.column \}\)/.test(fields),
    'un résumé se nomme qu\'il soit déjà posé ou à poser');
  ok(/t\('joins\.agg\.' \+ summary\.fn\.toLowerCase\(\), \{ column: summary\.column \}\)/.test(fields), 'le nom d\'un résumé est dans la langue de l\'interface, jamais l\'identifiant technique');
  ok(/o\.aggregate \? \(listed\.has\(o\.value\) \? 'joins\.pick\.hintList' : 'joins\.pick\.hintChildren'\) : 'joins\.pick\.hint'/.test(fields), 'l\'infobulle d\'un résumé dit ce qu\'il fait');
  ok(/graph\.virtualColumns\(S\.linkSchema, S\.currentTableId, all, present\)\.concat\(graph\.childColumns\(S\.linkSchema, S\.currentTableId, all, present\)\)\s*\.find\(\(v\) => v\.id === id\)/.test(session),
    'joinColumn retrouve la colonne choisie parmi les deux sortes');
  ok(/const plan = graph\.planChoice\(state\.joins, virtual, all\.length\);/.test(session) && /store\.setJoins\(plan\.joins\);/.test(session), 'le choix passe par planChoice');
  ok(/plan\.full === 'measures' \? t\('joins\.fullMeasures', \{ max: graph\.MAX_MEASURES \}\) : t\('joins\.full', \{ max: graph\.MAX_JOINS \}\)/.test(session), 'un plafond atteint est dit, avec le bon nombre');
  ok(/plans\.slice\(\)\.reverse\(\)\.forEach\(\(plan\) => \{ joins = graph\.undoChoice\(joins, plan\); \}\);/.test(session), 'si la colonne n\'arrive pas, chaque choix est défait, le dernier d\'abord, sur la liste courante');
  ok(/t\(noteKey, \{ tables: created\.join\(', '\) \}\)/.test(session) && /let noteKey = 'joins\.pick\.done';/.test(session), 'la phrase dit que les filtres du tableau de bord ne s\'appliquent pas aux lignes résumées');
  ok(/if \(virtual\.aggregate && plan\.created\.length\) noteKey = virtual\.aggregate\.list \? 'joins\.pick\.doneList' : 'joins\.pick\.doneChildren';/.test(session), 'la phrase du résumé seulement quand une jointure de résumé est née');
  ok(/escapeHtml\(j\.kind === 'children' \? t\('joins\.viaChildren', \{ column: j\.secondaryColumn \}\) : j\.kind === 'list' \? t\('joins\.viaList', \{ column: j\.primaryColumn \}\) : t\('joins\.via', \{ column: j\.primaryColumn \}\)\)/.test(session),
    'la liste « Tables liées » dit, pour un résumé, la colonne qui lie les lignes (échappée)');
  ok(/GristBI\.tableGraph\.sanitizeJoins\(saved\.joins/.test(main), 'un rapport relu passe par le nettoyage');
  // Le menu Filtre, « Que faire avec cette colonne ? » et la table plate n'ont rien de plus à faire : ils passent par columnOptions et joinColumn.
  const filters = read('js', 'main-filters.js');
  ok(/columnOptions\(/.test(filters) && /joinColumn\(/.test(filters), 'le menu Filtre lit les mêmes listes et pose les mêmes jointures');
  ok(!/childColumns|planChoice|measureIndex/.test(filters + read('js', 'main-panel.js') + read('js', 'main-form.js')), 'un seul endroit décide : main-fields.js (listes) et main-session.js (jointures)');

  // Les textes : fr et en, sans variable orpheline.
  const KEYS = ['joins.pick.hintChildren', 'joins.viaChildren', 'joins.agg.count', 'joins.agg.sum', 'joins.agg.average', 'joins.agg.min', 'joins.agg.max', 'joins.fullMeasures', 'joins.pick.doneChildren'];
  KEYS.forEach((k) => assert.ok(i18n.STRINGS[k] && i18n.STRINGS[k].fr && i18n.STRINGS[k].en, `clé ${k} en fr et en`));
  require('../js/table-graph.js').MEASURE_FUNCTIONS.forEach((fn) => assert.ok(i18n.STRINGS[`joins.agg.${fn.toLowerCase()}`], `une phrase pour ${fn}`));
  ['fr', 'en'].forEach((lang) => {
    i18n.setLang(lang);
    [['joins.pick.hintChildren', { table: 'Commandes' }], ['joins.viaChildren', { column: 'Client' }], ['joins.agg.count', { column: '*' }], ['joins.agg.sum', { column: 'Montant' }],
      ['joins.agg.average', { column: 'Montant' }], ['joins.agg.min', { column: 'Montant' }], ['joins.agg.max', { column: 'Montant' }], ['joins.fullMeasures', { max: 24 }],
      ['joins.pick.doneChildren', { tables: 'Commandes' }]].forEach(([k, vars]) => {
      const s = i18n.t(k, vars);
      assert.ok(s && !/[{}]|NaN|undefined/.test(s), `${lang} ${k} : « ${s} »`);
    });
  });
  i18n.setLang('fr');
  ok(/Montant \(somme\)/.test(i18n.t('joins.agg.sum', { column: 'Montant' })) && /nombre de lignes/.test(i18n.t('joins.agg.count', { column: '*' })), 'les libellés d\'une liste : « Montant (somme) », « nombre de lignes »');
  ok(/filtres du tableau de bord ne s'y appliquent pas/.test(i18n.t('joins.pick.doneChildren', { tables: 'Commandes' })), 'la limite est dite en toutes lettres');
  i18n.setLang('en');
  ok(/do not apply/.test(i18n.t('joins.pick.doneChildren', { tables: 'Orders' })), 'et en anglais');
  i18n.setLang('fr');

  // Le module reste pur et court (même règle que le lot 1a).
  const code = graphSource.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/.*$/, '')).join('\n');
  ['document', 'window', 'grist.', 'localStorage', 'Date.now', 'new Date', 'Math.random', 'eval(', 'new Function', 'innerHTML', 'fetch('].forEach((bad) => assert.ok(code.indexOf(bad) === -1, `js/table-graph.js est pur : « ${bad} »`));
  assert.ok(!/[àâçéèêëîïôûùü]/i.test(code), 'aucune lettre accentuée hors des commentaires');
  assert.ok(graphSource.split('\n').length <= 600, 'au plus 600 lignes');
  console.log('OK câblage — listes de colonnes, jointure posée ou défaite, phrase de la limite, liste « Tables liées », textes fr/en, fichier pur');
}

configDone.then(() => console.log(`\nOK — résumés des lignes liées (lot 4a) : tous les essais passent (${checks} vérifications)`));
