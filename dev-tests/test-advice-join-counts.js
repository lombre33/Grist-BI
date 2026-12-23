/*
 * « Compter les lignes liées » (lot 4c du chantier « Colonnes de toutes les tables », 10/12/2026) : `js/advice-join.js` (`summaryCandidates`,
 * `evaluateSummary`, `proposeSummaries`) et son câblage dans le panneau « Ajouter une visualisation » (`js/main-suggest.js`, `index.html`) — sans navigateur
 * ni Grist :
 *
 *   node dev-tests/test-advice-join-counts.js
 *
 * Quand d'autres lignes visent celles de la table de travail (une Référence `Commandes.Client`, ou une liste `RefList:` qui les désigne), leur NOMBRE par
 * ligne est une colonne qu'on ne voyait pas : c'est le résumé `COUNT(*)` des lots 4a et 4b. Le module ne propose de l'ajouter que si ce nombre dit quelque
 * chose. Sept sortes d'essais :
 *  1. CANDIDATS : seuls les comptages (`COUNT`) du graphe des tables, un par route (autre table qui vise, ou liste), rien au plafond de jointures ;
 *  2. PORTES : au moins 5 lignes de la table de travail, 10 références renseignées, 80 % qui retrouvent leur ligne, un nombre qui VARIE (jamais le même
 *     partout, jamais seulement 0 ou 1) — chaque limite essayée des deux côtés, les nombres RECALCULÉS par une boucle indépendante ;
 *  3. LISTES : le même jugement pour une colonne liste (un numéro répété compté une fois, un numéro orphelin ignoré) ;
 *  4. PROPOSITIONS : au plus deux, les plus variables d'abord, une table sans ligne lue ignorée, l'auto-référence permise, ce que la proposition annonce
 *     est ce que la jointure donne vraiment (`data.applyJoins`) ;
 *  5. ROBUSTESSE : entrées hostiles, entrées intactes, déterminisme, phrases fr/en sans variable orpheline, 100 000 lignes ;
 *  6. CÂBLAGE : bloc du panneau, éléments, lecture des tables, clic, recalcul, fermeture ;
 *  7. VERSIONS FAUTIVES : chaque porte et chaque branche du module, et chaque fil du câblage, est cassé exprès et l'essai doit le voir.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const data = require('../js/data.js');
const graph = require('../js/table-graph.js');
const i18n = require('../js/i18n.js');
const join = require('../js/advice-join.js');
const { readMain, plain } = require('./lib/helpers.js');

let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.deepStrictEqual(plain(a), plain(b), msg); };

// Le module avec un texte éventuellement modifié (`require` y reste relatif au fichier : data.js, advice.js).
function loadJoin(transform) {
  const full = path.join(__dirname, '..', 'js', 'advice-join.js');
  const source = fs.readFileSync(full, 'utf8');
  const m = new Module(full, null);
  m.filename = full;
  m.paths = Module._nodeModulePaths(path.dirname(full));
  m._compile(transform ? transform(source) : source, full);
  return m.exports;
}

// ---------------------------------------------------------------------------------------------------------------------
// Le document d'essai : Clients (table de travail) est visée par Commandes.Client, Retours.Client et Avis.Client ; Commandes porte une liste vers Produits ;
// Employes se désigne elle-même (Manager).
// ---------------------------------------------------------------------------------------------------------------------
const SCHEMA = {
  tables: [
    { id: 'Clients', columns: [{ id: 'id', type: 'Int' }, { id: 'Nom', type: 'Text' }] },
    { id: 'Commandes', columns: [{ id: 'id', type: 'Int' }, { id: 'Client', type: 'Ref:Clients' }, { id: 'Montant', type: 'Numeric' }, { id: 'Produits', type: 'RefList:Produits' }] },
    { id: 'Retours', columns: [{ id: 'id', type: 'Int' }, { id: 'Client', type: 'Ref:Clients' }, { id: 'Motif', type: 'Text' }] },
    { id: 'Avis', columns: [{ id: 'id', type: 'Int' }, { id: 'Client', type: 'Ref:Clients' }, { id: 'Note', type: 'Int' }] },
    { id: 'Produits', columns: [{ id: 'id', type: 'Int' }, { id: 'Libelle', type: 'Text' }] },
    { id: 'Employes', columns: [{ id: 'id', type: 'Int' }, { id: 'Nom', type: 'Text' }, { id: 'Manager', type: 'Ref:Employes' }] }
  ]
};
const summariesOf = (working, joined, present) => graph.childColumns(SCHEMA, working, joined || [], present || ['id']);
const opts = (working, extra) => Object.assign({ currentTable: working, summaries: summariesOf(working) }, extra || {});

// `n` lignes de table de travail (ids 1..n) ; `kids(counts, ref)` = pour chaque ligne i, counts[i] lignes enfants qui la visent.
const parentsOf = (n) => Array.from({ length: n }, (_, i) => ({ id: i + 1, Nom: 'P' + (i + 1) }));
function kidsOf(counts, column) {
  const rows = [];
  counts.forEach((c, i) => { for (let k = 0; k < c; k++) rows.push({ id: rows.length + 1, [column || 'Client']: i + 1 }); });
  return rows;
}
const COUNTS = [1, 2, 3, 4, 1, 2, 3, 4, 0, 0, 5, 2]; // 12 clients, 29 lignes ; min 0, max 5
const clients = parentsOf(12);
const commandes = kidsOf(COUNTS);
const candidateOf = (working, table, via) => join.summaryCandidates(opts(working)).find((c) => c.table === table && c.via === via);

// ---------------------------------------------------------------------------------------------------------------------
// Les vérifications du module (rejouées sur chaque version fautive de l'étape 7).
// ---------------------------------------------------------------------------------------------------------------------
function moduleChecks(J) {
  // --- 1. Candidats ---
  const cands = J.summaryCandidates(opts('Clients'));
  eq(cands.map((c) => [c.table, c.via, c.list]), [['Commandes', 'Client', false], ['Retours', 'Client', false], ['Avis', 'Client', false]],
    'trois tables visent Clients : un comptage chacune, jamais une somme ni une moyenne');
  ok(cands.every((c) => /\.COUNT\(\*\)$/.test(c.id) && c.route.indexOf('children:') === 0), 'l\'identifiant est celui du comptage, la route celle d\'une autre table qui vise');
  eq(J.summaryCandidates(opts('Commandes')).map((c) => [c.table, c.via, c.list]), [['Produits', 'Produits', true]], 'une liste de références : sa table, la colonne liste');
  eq(J.summaryCandidates(opts('Employes')).map((c) => [c.table, c.via, c.list]), [['Employes', 'Manager', false]], 'une table peut se viser elle-même (le nombre de subordonnés)');
  eq(J.summaryCandidates({ currentTable: 'Clients', summaries: summariesOf('Clients').concat(summariesOf('Clients')) }).length, 3, 'une route n\'est proposée qu\'une fois');
  const sums = summariesOf('Clients');
  ok(sums.some((c) => c.aggregate.fn === 'SUM') && sums.some((c) => c.aggregate.fn === 'MAX'), 'le graphe propose aussi des sommes et des maxima : on ne garde que COUNT');
  eq(J.summaryCandidates({ summaries: sums.filter((c) => c.aggregate.fn !== 'COUNT') }), [], 'sans comptage : aucun candidat');
  const twelve = Array.from({ length: 12 }, (_, i) => ({ alias: 'A' + i, table: 'T' + i, primaryColumn: 'id' }));
  eq(J.summaryCandidates(opts('Clients', { joined: twelve })), [], 'douze jointures posées : plus rien n\'est proposé');
  eq(J.summaryCandidates(opts('Clients', { joined: twelve.slice(0, 11) })).length, 3, 'onze jointures : encore proposé');
  eq(J.summaryCandidates(opts('Clients', { blend: { secondaryTableId: 'X', primaryColumn: 'id' }, joined: twelve.slice(0, 11) })), [], 'l\'ancien réglage manuel compte dans le plafond');

  // --- 2. Portes (children) ---
  const cm = candidateOf('Clients', 'Commandes', 'Client');
  const good = J.evaluateSummary(clients, cm, commandes);
  ok(good.ok, 'un nombre qui varie (0 à 5), des références qui retrouvent leur ligne : proposé');
  const trueMin = Math.min.apply(null, COUNTS);
  const trueMax = Math.max.apply(null, COUNTS);
  eq(good.proposal.counts, { min: trueMin, max: trueMax }, 'min et max recalculés par une boucle indépendante');
  eq(good.proposal.reasonVars, { table: 'Commandes', column: 'Client', min: trueMin, max: trueMax }, 'la phrase dit la table, la colonne, le minimum et le maximum');
  eq([good.proposal.summary, good.proposal.id, good.proposal.table, good.proposal.column, good.proposal.list, good.proposal.coverage],
    [true, cm.id, 'Commandes', 'Client', false, 1], 'la proposition porte l\'identifiant de la colonne à poser et sa couverture');
  eq([good.proposal.titleKey, good.proposal.reasonKey], ['advice.join.count.title', 'advice.join.count.reason'], 'phrases des lignes qui visent');

  const five = [1, 2, 3, 4, 5];
  ok(J.evaluateSummary(parentsOf(5), cm, kidsOf(five)).ok, 'cinq lignes de table de travail : jugé');
  eq(J.evaluateSummary(parentsOf(4), cm, kidsOf([1, 2, 3, 5])), { ok: false, why: 'empty' }, 'quatre lignes : trop peu pour juger');
  ok(J.evaluateSummary(parentsOf(5), cm, kidsOf([2, 3, 4, 1, 0])).ok, 'dix références renseignées : jugé');
  eq(J.evaluateSummary(parentsOf(5), cm, kidsOf([2, 3, 4, 0, 0])), { ok: false, why: 'sparse' }, 'neuf références renseignées : trop peu');
  // 80 % : huit références retrouvées sur dix, 0,7 non.
  const withOrphans = (valid, orphans) => kidsOf(valid).concat(Array.from({ length: orphans }, (_, i) => ({ id: 900 + i, Client: 999 })));
  ok(J.evaluateSummary(parentsOf(5), cm, withOrphans([3, 2, 1, 1, 1], 2)).ok, '8 retrouvées sur 10 (0,8) : proposé');
  const low = J.evaluateSummary(parentsOf(5), cm, withOrphans([3, 2, 1, 1, 0], 3));
  eq([low.ok, low.why], [false, 'coverage'], '7 retrouvées sur 10 (0,7) : les références visent autre chose');
  // Une référence vide ne compte pas contre la jointure (une commande sans client n'est pas une erreur).
  const blanks = kidsOf([3, 2, 1, 1, 1]).concat([null, 0, '', '0', undefined].map((v, i) => ({ id: 800 + i, Client: v })));
  const withBlanks = J.evaluateSummary(parentsOf(5), cm, blanks.concat(kidsOf([1, 1]).map((r, i) => ({ id: 700 + i, Client: r.Client }))));
  ok(withBlanks.ok && withBlanks.proposal.coverage === 1, 'les références vides ne comptent ni comme renseignées ni comme manquées');
  // Un nombre qui ne varie pas ne dit rien.
  eq(J.evaluateSummary(parentsOf(6), cm, kidsOf([3, 3, 3, 3, 3, 3])), { ok: false, why: 'flat' }, 'toujours 3 : rien à comparer');
  eq(J.evaluateSummary(parentsOf(14), cm, kidsOf([1, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 0, 1, 1])), { ok: false, why: 'flat' }, '0 ou 1 : un simple « a des lignes liées », pas un nombre');
  eq(J.evaluateSummary(parentsOf(12), cm, kidsOf([1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1])), { ok: false, why: 'flat' }, 'toujours 1');
  ok(J.evaluateSummary(parentsOf(12), cm, kidsOf([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 12])).ok, 'un seul client très servi : ce nombre varie');
  eq(J.evaluateSummary(parentsOf(12), cm, kidsOf([2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2])), { ok: false, why: 'flat' }, 'toujours 2 : plat même au-dessus de 1');
  ok(J.evaluateSummary(parentsOf(12), cm, kidsOf([2, 2, 2, 2, 2, 2, 2, 0, 0, 0, 0, 0])).ok, 'de 0 à 2 : ça varie');

  // --- 3. Listes ---
  const lc = candidateOf('Commandes', 'Produits', 'Produits');
  const orders = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, Produits: ['L'].concat(Array.from({ length: i % 5 }, (_, k) => 1 + ((i + k) % 20))) }));
  orders[5].Produits = null;          // une liste vide (null de Grist)
  orders[6].Produits = ['L', 3, 3, 4]; // un numéro répété : compté une fois
  orders[7].Produits = ['L', 5, 99];   // un numéro qui ne désigne rien : ignoré
  const products = Array.from({ length: 20 }, (_, i) => ({ id: i + 1, Libelle: 'Produit ' + (i + 1) }));
  const listCount = (cell) => (Array.isArray(cell) ? new Set(cell.slice(1).filter((id) => id >= 1 && id <= 20)).size : 0);
  const listCounts = orders.map((o) => listCount(o.Produits));
  const listed = J.evaluateSummary(orders, lc, products);
  ok(listed.ok, 'une liste dont la longueur varie : proposée');
  eq(listed.proposal.counts, { min: Math.min.apply(null, listCounts), max: Math.max.apply(null, listCounts) }, 'min et max des listes : répétés comptés une fois, orphelins ignorés');
  eq([listed.proposal.list, listed.proposal.titleKey, listed.proposal.reasonKey, listed.proposal.column],
    [true, 'advice.join.countList.title', 'advice.join.countList.reason', 'Produits'], 'phrases de la liste, colonne = la liste de la table de travail');
  const listCoverage = (() => {
    let filled = 0; let found = 0;
    orders.forEach((o) => { if (Array.isArray(o.Produits)) new Set(o.Produits.slice(1)).forEach((id) => { filled++; if (id >= 1 && id <= 20) found++; }); });
    return found / filled;
  })();
  ok(Math.abs(listed.proposal.coverage - listCoverage) < 1e-12 && listCoverage < 1, 'couverture d\'une liste = numéros (distincts dans chaque liste) qui désignent une ligne / numéros écrits');
  const orphanLists = orders.map((o, i) => ({ id: o.id, Produits: ['L', 90 + i, 91 + i, 92 + i] }));
  eq(J.evaluateSummary(orphanLists, lc, products), { ok: false, why: 'coverage', coverage: 0 }, 'des listes qui ne désignent rien : jamais proposées');
  eq(J.evaluateSummary(orders.slice(0, 3).map((o) => ({ id: o.id, Produits: ['L', 1, 2] })), lc, products).why, 'empty', 'trois lignes : trop peu');
  eq(J.evaluateSummary(orders.map((o) => ({ id: o.id, Produits: ['L', 1, 2, 3] })), lc, products), { ok: false, why: 'flat' }, 'toujours trois produits : plat');
  eq(J.evaluateSummary(orders.map((o, i) => ({ id: o.id, Produits: i < 4 ? ['L', 1, 2] : null })).slice(0, 8), lc, products).why, 'sparse', 'sept numéros écrits en tout : trop peu');
  eq(J.evaluateSummary(orders, lc, []).why, 'empty', 'l\'autre table n\'a aucune ligne');

  // --- 4. Propositions ---
  const secondary = { Commandes: commandes, Retours: kidsOf([0, 0, 1, 0, 0, 0, 0, 0, 9, 0, 0, 0]), Avis: kidsOf([2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 3]) };
  const res = J.proposeSummaries(clients, secondary, opts('Clients'));
  const spread = (p) => p.counts.max - p.counts.min;
  eq(res.proposals.map((p) => p.table), ['Retours', 'Commandes'], 'au plus deux ; les plus variables d\'abord (0 à 9, puis 0 à 5 ; 1 à 3 passe après)');
  ok(res.proposals.length === 2 && spread(res.proposals[0]) >= spread(res.proposals[1]), 'trois propositions possibles, deux rendues');
  eq(J.proposeSummaries(clients, { Commandes: commandes }, opts('Clients')).proposals.map((p) => p.table), ['Commandes'], 'une table non lue : pas de proposition, les autres restent');
  eq(J.proposeSummaries(clients, {}, opts('Clients')), { proposals: [] }, 'aucune table lue : rien');
  // Même nombre de lignes enfants d'écart : la mieux retrouvée passe devant.
  const tie = J.proposeSummaries(clients, { Commandes: withOrphans([1, 2, 3, 4, 1, 2, 3, 4, 0, 0, 5, 2], 2), Retours: kidsOf([5, 4, 3, 2, 1, 0, 1, 2, 3, 4, 5, 0]), Avis: [] }, opts('Clients'));
  eq(tie.proposals.map((p) => p.table), ['Retours', 'Commandes'], 'à écart égal, la mieux retrouvée d\'abord');
  eq(J.proposeSummaries(clients, secondary, opts('Clients', { joined: twelve })), { proposals: [] }, 'au plafond de jointures : rien');
  // L'auto-référence : le nombre de subordonnés.
  const staff = parentsOf(12);
  const reports = kidsOf([4, 0, 0, 1, 0, 3, 0, 0, 0, 2, 0, 0], 'Manager');
  const own = J.proposeSummaries(staff, { Employes: reports }, opts('Employes'));
  eq(own.proposals.map((p) => [p.table, p.column, p.counts.min, p.counts.max]), [['Employes', 'Manager', 0, 4]], 'une table qui se vise elle-même : le nombre de subordonnés');
  // Ce que la proposition annonce est ce que la jointure donne.
  const joinDef = { alias: 'Commandes', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }] };
  const applied = data.applyJoins(clients, [joinDef], { Commandes: commandes });
  const real = applied.rows.map((r) => r['Commandes.COUNT(*)']);
  eq(applied.failed, [], 'la jointure du comptage se pose');
  eq(real, COUNTS, 'chaque client reçoit son vrai nombre de commandes');
  eq([Math.min.apply(null, real), Math.max.apply(null, real)], [res.proposals[1].counts.min, res.proposals[1].counts.max], 'la proposition annonce le minimum et le maximum que la colonne aura');
  eq(res.proposals[1].id, 'Commandes.COUNT(*)', 'l\'identifiant proposé est celui de la colonne que la jointure crée');
  // Une liste : même vérification contre `applyJoins`.
  const listJoin = { alias: 'Produits', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }] };
  const listApplied = data.applyJoins(orders, [listJoin], { Produits: products });
  eq(listApplied.rows.map((r) => r['Produits.COUNT(*)']), listCounts, 'chaque commande reçoit son vrai nombre de produits (répétés une fois, orphelins ignorés)');
  eq(J.proposeSummaries(orders, { Produits: products }, opts('Commandes')).proposals.map((p) => p.id), ['Produits.COUNT(*)'], 'la proposition d\'une liste porte l\'identifiant de sa colonne');

  // --- 5. Robustesse ---
  [null, undefined, 'x', 3, {}, [], [null], [1, 2], [{}], [{ id: 1 }]].forEach((bad) => {
    assert.doesNotThrow(() => J.summaryCandidates(bad), 'summaryCandidates(' + JSON.stringify(bad) + ')');
    assert.doesNotThrow(() => J.summaryCandidates({ summaries: bad }), 'summaries ' + JSON.stringify(bad));
    assert.doesNotThrow(() => J.proposeSummaries(bad, { Commandes: bad }, opts('Clients')), 'proposeSummaries ' + JSON.stringify(bad));
    assert.doesNotThrow(() => J.proposeSummaries(clients, { Commandes: bad }, opts('Clients')), 'table hostile ' + JSON.stringify(bad));
    assert.doesNotThrow(() => J.evaluateSummary(bad, cm, commandes) && J.evaluateSummary(clients, bad, commandes) && J.evaluateSummary(clients, cm, bad), 'evaluateSummary ' + JSON.stringify(bad));
  });
  ok(!J.evaluateSummary(clients, null, commandes).ok && !J.evaluateSummary(clients, cm, null).ok, 'sans candidat ou sans ligne : jamais proposé');
  [null, undefined, 'x', 3, []].forEach((bad) => assert.doesNotThrow(() => J.proposeSummaries(clients, bad, opts('Clients')), 'tables lues hostiles ' + JSON.stringify(bad)));
  assert.doesNotThrow(() => J.proposeSummaries(clients, 'x', opts('Clients')) && J.proposeSummaries(clients, null, null) && J.proposeSummaries(clients, secondary, { summaries: 'x', joined: 3 }), 'secondaire ou options hostiles');
  const hostile = [{ id: 1, Client: 1 }, null, 5, { id: NaN, Client: NaN }, { Client: 'a' }, { id: 'x', Client: { a: 1 } }];
  assert.doesNotThrow(() => J.proposeSummaries(clients, { Commandes: hostile, Retours: hostile, Avis: hostile }, opts('Clients')), 'lignes hostiles');
  assert.doesNotThrow(() => J.summaryCandidates({ summaries: [{ id: 'x.COUNT(*)', table: 'x', aggregate: { fn: 'COUNT', via: null } }, { aggregate: null }, null, 7, { id: 5, table: {}, aggregate: { fn: 'COUNT', via: 'a' } }] }), 'colonnes de résumé mal formées');
  eq(J.summaryCandidates({ summaries: [{ id: 'x.COUNT(*)', table: 'x', aggregate: { fn: 'COUNT', via: null } }, { id: 5, table: 'x', aggregate: { fn: 'COUNT', via: 'a' } }] }), [], 'une colonne de résumé mal formée n\'est jamais candidate');
  // Entrées intactes, réponse déterministe.
  const fresh = { parents: parentsOf(12), secondary: { Commandes: kidsOf(COUNTS), Retours: kidsOf([0, 0, 1, 0, 0, 0, 0, 0, 9, 0, 0, 0]), Avis: kidsOf([2, 1, 2, 1, 2, 1, 2, 1, 2, 1, 2, 3]) }, options: opts('Clients') };
  const before = JSON.stringify(fresh);
  const a = J.proposeSummaries(fresh.parents, fresh.secondary, fresh.options);
  eq(JSON.stringify(fresh), before, 'lignes, tables lues et options intactes');
  eq(J.proposeSummaries(fresh.parents, fresh.secondary, fresh.options), a, 'même entrée, même réponse');
}

moduleChecks(join);
console.log(`OK candidats, portes, listes, propositions, robustesse — ${checks} vérifications`);

// ---------------------------------------------------------------------------------------------------------------------
// Phrases : fr et en, sans variable orpheline ni NaN, et elles disent ce qu'on attend.
// ---------------------------------------------------------------------------------------------------------------------
{
  const children = join.evaluateSummary(clients, candidateOf('Clients', 'Commandes', 'Client'), commandes).proposal;
  const listCand = candidateOf('Commandes', 'Produits', 'Produits');
  const lists = join.evaluateSummary(Array.from({ length: 12 }, (_, i) => ({ id: i + 1, Produits: ['L'].concat(Array.from({ length: i % 4 }, (_, k) => k + 1)) })), listCand, Array.from({ length: 6 }, (_, i) => ({ id: i + 1 }))).proposal;
  ok(children && lists, 'les deux sortes de proposition existent');
  ['fr', 'en'].forEach((lang) => {
    i18n.setLang(lang);
    [children, lists].forEach((p) => {
      [[p.titleKey, p.titleVars], [p.reasonKey, p.reasonVars]].forEach(([key, vars]) => {
        const s = i18n.t(key, vars);
        ok(s && !/[{}]|NaN|undefined/.test(s), `${lang} ${key} : « ${s} »`);
        ok(s.indexOf(p.table) !== -1, `${lang} ${key} nomme la table « ${p.table} »`);
      });
      ok(i18n.t(p.reasonKey, p.reasonVars).indexOf(String(p.counts.max)) !== -1, `${lang} : la phrase dit le maximum`);
    });
    ['tilePanel.count.title', 'tilePanel.count.lead'].forEach((k) => ok(!/[{}]/.test(i18n.t(k)), `${lang} ${k}`));
    ['tilePanel.count.add', 'tilePanel.count.addAria'].forEach((k) => ok(!/[{}]/.test(i18n.t(k, { table: 'Commandes', column: 'Client' })), `${lang} ${k}`));
  });
  i18n.setLang('fr');
  ['advice.join.count.title', 'advice.join.count.reason', 'advice.join.countList.title', 'advice.join.countList.reason', 'tilePanel.count.title', 'tilePanel.count.lead',
    'tilePanel.count.add', 'tilePanel.count.addAria'].forEach((k) => ok(i18n.STRINGS[k] && i18n.STRINGS[k].fr && i18n.STRINGS[k].en && i18n.STRINGS[k].fr !== i18n.STRINGS[k].en, `clé définie en fr et en : ${k}`));
  console.log('OK phrases — fr et en, sans variable orpheline, la table et le maximum nommés');
}

// ---------------------------------------------------------------------------------------------------------------------
// 100 000 lignes : un parcours des références, un échantillon réparti pour les nombres — jamais une copie de toute la table.
// ---------------------------------------------------------------------------------------------------------------------
{
  const bigParents = Array.from({ length: 100000 }, (_, i) => ({ id: i + 1 }));
  const bigKids = Array.from({ length: 300000 }, (_, i) => ({ id: i + 1, Client: 1 + (i % 100000) }));
  for (let i = 0; i < 300; i++) bigKids.push({ id: 300001 + i, Client: 1 + (i * 5) });
  const start = Date.now();
  const res = join.evaluateSummary(bigParents, candidateOf('Clients', 'Commandes', 'Client'), bigKids);
  const ms = Date.now() - start;
  ok(res.ok && res.proposal.counts.max === 4 && ms < 2500, `100 000 lignes : ${ms} ms`);
  ok(res.ok && res.proposal.counts.min === 3, 'sur l\'échantillon réparti : le même minimum et maximum');
  console.log(`OK volume — 100 000 lignes de table de travail, 300 300 lignes liées : ${ms} ms`);
}

// ---------------------------------------------------------------------------------------------------------------------
// 6. CÂBLAGE du panneau
// ---------------------------------------------------------------------------------------------------------------------
const wiringChecks = (main, html, harness, core) => {
  const must = (re, msg) => assert.ok(re.test(main), msg);
  must(/GristBI\.adviceJoin\.summaryCandidates\(opts\)/, 'le panneau demande les candidats comptage');
  must(/GristBI\.adviceJoin\.proposeSummaries\(state\.rows, secondary, opts\)/, 'le panneau demande les propositions comptage avec les tables lues');
  must(/summaries: summaryColumnsOf\(state\)/, 'les colonnes de résumé du graphe sont passées au module');
  must(/graph\.childColumns\(S\.linkSchema, S\.currentTableId, graph\.allJoins\(state\.blend, state\.joins\), Object\.keys\(state\.rows\[0\]\)\)/, 'le graphe est lu avec les jointures posées (réglage manuel compris) et les colonnes déjà dans les lignes : jamais deux fois le même comptage');
  must(/!\(S\.linkSchema instanceof Map\) \|\| !S\.currentTableId \|\| !state\.rows\.length\) return \[\]/, 'sans schéma, sans table de travail ou sans ligne : aucun candidat');
  must(/tablesToLoad\(cands\.concat\(countCands\)\)/, 'les tables à lire sont celles des jointures ET des comptages (une lecture par table)');
  must(/if \(!cands\.length && !countCands\.length\) \{/, 'rien n\'est lu quand il n\'y a ni jointure ni comptage à juger');
  must(/paintJoin\(joinItems\); paintCount\(countItems\); done\(\); return;/, 'mêmes lignes et même langue : les deux listes se redessinent sans relire');
  must(/paintJoin\(result\.proposals\);\s*paintCount\(counts\.proposals\);/, 'les deux listes se dessinent ensemble après la lecture');
  must(/tileCountListEl\.addEventListener\('click'[\s\S]{0,200}button\[data-count\][\s\S]{0,300}joinColumn\(item\.id, tileCountDoneEl\)\.then\(\(joined\) => \{\s*if \(!joined\) \{ renderJoin\(\); return; \}\s*countDone = \{ id: item\.id \};\s*renderJoin\(\);\s*renderPages\(\);\s*renderCompletion\(/,
    'un clic pose le comptage (phrase dans sa zone), les cartes reviennent si ça échoue, sinon les suggestions se recalculent');
  must(/GristBI\.greyed\.set\(btn, t\('grey\.busy'\), \{ silent: true \}\);\s*joinColumn\(item\.id/, 'le bouton cliqué est grisé (sans fenêtre) pendant la pose');
  must(/Object\.prototype\.hasOwnProperty\.call\(first, countDone\.id\)/, 'la phrase de confirmation ne vaut que tant que la colonne est dans les lignes');
  must(/function hideJoin\(\) \{[\s\S]*?countItems = \[\];[\s\S]*?countDone = null;[\s\S]*?tileCountEl\.hidden = true;\s*\}/, 'la fermeture du panneau retire cartes, confirmation et bloc');
  must(/data-count="\$\{i\}"/, 'un bouton par carte');
  must(/tilePanel\.count\.add['"]/, 'libellé du bouton');
  must(/tilePanel\.count\.addAria/, 'nom accessible du bouton');
  must(/const \{[^}]*\bjoinColumn\b[^}]*\} = parts\.late\([^)]*'joinColumn'/, 'joinColumn est appelé par liaison tardive');
  assert.ok(/tileCountEl, tileCountListEl, tileCountDoneEl,/.test(core), 'main-core.js dépose les trois éléments');
  [['index.html', html], ['harness.html', harness]].forEach(([name, text]) => {
    ['tile-count', 'tile-count-title', 'tile-count-lead', 'tile-count-list', 'tile-count-done'].forEach((id) => assert.ok(text.indexOf(`id="${id}"`) !== -1, `${name} : #${id}`));
    assert.ok(/<section id="tile-count"[^>]*aria-labelledby="tile-count-title"[^>]*\bhidden\b/.test(text), `${name} : le bloc est une section nommée, masquée au départ`);
    assert.ok(/id="tile-count-done"[^>]*role="status"/.test(text), `${name} : la confirmation est une zone de statut`);
    assert.ok(/data-i18n="tilePanel\.count\.title"/.test(text) && /data-i18n="tilePanel\.count\.lead"/.test(text), `${name} : titre et chapeau traduits`);
    assert.ok(text.indexOf('id="tile-join"') < text.indexOf('id="tile-count"') && text.indexOf('id="tile-count"') < text.indexOf('id="tile-pages"'), `${name} : après « Relier », avant « Ajouter une page entière »`);
  });
};
const main = readMain();
const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const harness = fs.readFileSync(path.join(__dirname, 'harness.html'), 'utf8');
const core = fs.readFileSync(path.join(__dirname, '..', 'js', 'main-core.js'), 'utf8');
wiringChecks(main, html, harness, core);
{
  const css = fs.readFileSync(path.join(__dirname, '..', 'css', 'style.css'), 'utf8');
  ['.join-card', '.tile-join-done', '.tile-complete'].forEach((sel) => assert.ok(css.indexOf(sel) !== -1, `style.css : ${sel}`));
}
console.log('OK câblage — bloc du panneau, lecture des tables, clic, recalcul, fermeture');

// ---------------------------------------------------------------------------------------------------------------------
// 7. VERSIONS FAUTIVES : chacune doit faire échouer une vérification.
// ---------------------------------------------------------------------------------------------------------------------
const joinSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'advice-join.js'), 'utf8');
const GATES = "if (filled < MIN_FILLED) return { ok: false, why: 'sparse' };\n    const coverage = found / filled;\n    if (coverage < MIN_COVERAGE) return { ok: false, why: 'coverage', coverage };\n    if (!counts.length)";
const MODULE_MUTANTS = [
  ['cinq lignes de table de travail exigées -> quatre', 'const MIN_PARENTS = 5;', 'const MIN_PARENTS = 4;'],
  ['cinq lignes de table de travail exigées -> six', 'const MIN_PARENTS = 5;', 'const MIN_PARENTS = 6;'],
  ['seuil des références renseignées retiré', GATES, GATES.replace("if (filled < MIN_FILLED) return { ok: false, why: 'sparse' };\n", '')],
  ['couverture jamais vérifiée', GATES, GATES.replace("if (coverage < MIN_COVERAGE) return { ok: false, why: 'coverage', coverage };\n", '')],
  ['couverture comptée sur toutes les lignes enfants (références vides comprises)', "if (!filledRef(v)) return;\n        filled++;\n        if (ids.has(String(v))) found++;\n      });\n      rows = data.aggregateChildren",
    "filled++;\n        if (ids.has(String(v))) found++;\n      });\n      rows = data.aggregateChildren"],
  ['les lignes enfants jamais retrouvées par leur numéro', 'if (ids.has(String(v))) found++;\n      });\n      rows = data.aggregateChildren', 'if (ids.has(v)) found++;\n      });\n      rows = data.aggregateChildren'],
  ['un numéro de liste orphelin compté comme retrouvé', 'if (ids.has(id)) found++; }', 'found++; }'],
  ['un nombre toujours égal proposé', 'if (max < 2 || min === max) return', 'if (max < 2) return'],
  ['un simple 0 ou 1 proposé comme un nombre', 'if (max < 2 || min === max) return', 'if (min === max) return'],
  ['la colonne liste lue comme une Référence qui vise', 'if (candidate.list) {', 'if (false) {'],
  ['la phrase d\'une liste jamais utilisée', 'const keys = candidate.list ? COUNT_LIST_KEYS : COUNT_KEYS;', 'const keys = COUNT_KEYS;'],
  ['l\'indicateur de liste perdu dans la proposition', 'list: candidate.list,\n        route: candidate.route', 'list: false,\n        route: candidate.route'],
  ['minimum et maximum échangés dans la phrase', 'reasonVars: { table: candidate.table, column: candidate.via, min, max }', 'reasonVars: { table: candidate.table, column: candidate.via, min: max, max: min }'],
  ['une somme ou un maximum proposé comme comptage', "if (!a || a.fn !== 'COUNT'", 'if (!a'],
  ['une même route proposée deux fois', 'if (seen.has(route)) return;', ''],
  ['plafond de jointures ignoré pour les comptages', "if (joinedOf(o).length >= MAX_JOINS) return [];\n    const seen", 'const seen'],
  ['trois propositions rendues', 'const MAX_SUMMARY_PROPOSALS = 2;', 'const MAX_SUMMARY_PROPOSALS = 3;'],
  ['les moins variables d\'abord', '((b.counts.max - b.counts.min) - (a.counts.max - a.counts.min))', '((a.counts.max - a.counts.min) - (b.counts.max - b.counts.min))'],
  ['à écart égal, la moins bien retrouvée d\'abord', '|| (b.coverage - a.coverage));\n    return { proposals: out.slice(0, MAX_SUMMARY', '|| (a.coverage - b.coverage));\n    return { proposals: out.slice(0, MAX_SUMMARY'],
  ['une table non lue prise pour une table vide à juger', 'const res = evaluateSummary(rows, c, isObject(secondary) ? secondary[c.table] : null);', 'const res = evaluateSummary(rows, c, secondary[c.table]);'],
  ['les lignes d\'entrée modifiées', 'const parents = usable(allRows);\n    const kids = usable(allKids);', 'const parents = usable(allRows);\n    const kids = usable(allKids);\n    parents.forEach((r) => { r.__vu = true; });']
];
let seen = 0;
MODULE_MUTANTS.forEach(([label, from, to]) => {
  assert.ok(joinSource.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/advice-join.js`);
  let caught = false;
  try { moduleChecks(loadJoin((src) => src.replace(from, to))); } catch (e) { caught = true; }
  assert.ok(caught, `version fautive non vue : ${label}`);
  seen += 1;
});
console.log(`OK versions fautives — ${seen} de js/advice-join.js vues par les vérifications`);

const suggestSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'main-suggest.js'), 'utf8');
const WIRING_MUTANTS = [
  ['les comptages jamais demandés au module', 'const countCands = GristBI.adviceJoin.summaryCandidates(opts);', 'const countCands = [];'],
  ['les propositions de comptage jamais calculées', 'const counts = GristBI.adviceJoin.proposeSummaries(state.rows, secondary, opts);', 'const counts = { proposals: [] };'],
  ['le graphe des tables non passé au module', 'summaries: summaryColumnsOf(state) };', '};'],
  ['les jointures posées oubliées pour le graphe', 'graph.allJoins(state.blend, state.joins), Object.keys(state.rows[0])', '[], Object.keys(state.rows[0])'],
  ['les colonnes déjà dans les lignes oubliées pour le graphe', 'graph.allJoins(state.blend, state.joins), Object.keys(state.rows[0])', 'graph.allJoins(state.blend, state.joins), []'],
  ['une table de travail sans ligne lue quand même', '|| !state.rows.length) return [];\n    return graph.childColumns', ') return [];\n    return graph.childColumns'],
  ['les tables des comptages jamais lues', 'tablesToLoad(cands.concat(countCands))', 'tablesToLoad(cands)'],
  ['sortie anticipée quand seules les jointures manquent', 'if (!cands.length && !countCands.length) {', 'if (!cands.length) {'],
  ['les comptages non redessinés sans relire', 'paintJoin(joinItems); paintCount(countItems); done(); return;', 'paintJoin(joinItems); done(); return;'],
  ['les comptages jamais dessinés après la lecture', 'paintCount(counts.proposals);', ''],
  ['la zone de phrase d\'un autre bloc', 'joinColumn(item.id, tileCountDoneEl)', 'joinColumn(item.id, tileJoinDoneEl)'],
  ['un échec de pose sans retour des cartes', 'if (!joined) { renderJoin(); return; }\n      countDone', 'if (!joined) return;\n      countDone'],
  ['les suggestions non recalculées après la pose', 'countDone = { id: item.id };\n      renderJoin();\n      renderPages();', 'countDone = { id: item.id };'],
  ['le bouton cliqué reste actif', "GristBI.greyed.set(btn, t('grey.busy'), { silent: true });\n    joinColumn(", 'joinColumn('],
  ['la phrase gardée même quand la colonne a disparu', 'const still = !!countDone && !!first && Object.prototype.hasOwnProperty.call(first, countDone.id);', 'const still = !!countDone;'],
  ['la confirmation gardée à la fermeture', "countItems = [];\n    joinShown = null;\n    joinDone = null;\n    countDone = null;", "countItems = [];\n    joinShown = null;\n    joinDone = null;"],
  ['les cartes de comptage gardées à la fermeture', "tileJoinEl.hidden = true;\n    tileCountEl.hidden = true;\n  }", 'tileJoinEl.hidden = true;\n  }'],
  ['bouton sans numéro de carte', 'data-count="${i}"', 'data-count=""']
];
let wired = 0;
WIRING_MUTANTS.forEach(([label, from, to]) => {
  assert.ok(suggestSource.includes(from), `câblage fautif « ${label} » : le texte à remplacer n'est plus dans js/main-suggest.js`);
  let caught = false;
  try { wiringChecks(main.replace(from, to), html, harness, core); } catch (e) { caught = true; }
  assert.ok(caught, `câblage fautif non vu : ${label}`);
  wired += 1;
});
const HTML_MUTANTS = [
  ['bloc visible au départ', '<section id="tile-count" class="tile-complete tile-join tile-count" aria-labelledby="tile-count-title" hidden>', '<section id="tile-count" class="tile-complete tile-join tile-count" aria-labelledby="tile-count-title">'],
  ['confirmation muette pour un lecteur d\'écran', 'id="tile-count-done" class="tile-join-done" role="status"', 'id="tile-count-done" class="tile-join-done"']
];
HTML_MUTANTS.forEach(([label, from, to]) => {
  if (!html.includes(from)) { console.log(`(note) version fautive « ${label} » : balisage différent, essayée par expression régulière seulement`); return; }
  let caught = false;
  try { wiringChecks(main, html.replace(from, to), harness, core); } catch (e) { caught = true; }
  assert.ok(caught, `balisage fautif non vu : ${label}`);
  wired += 1;
});
let caughtCore = false;
try { wiringChecks(main, html, harness, core.replace('tileCountEl, tileCountListEl, tileCountDoneEl,', '')); } catch (e) { caughtCore = true; }
assert.ok(caughtCore, 'main-core.js sans les trois éléments : non vu');
wired += 1;
console.log(`OK versions fautives — ${wired} du câblage (js/main-suggest.js, index.html, js/main-core.js) vues par les vérifications`);

console.log('\nOK — « Compter les lignes liées » : tous les essais passent');
