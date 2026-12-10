/*
 * Les tables du document et les liens que leurs colonnes RÉFÉRENCE tracent entre elles (chantier « colonnes de toutes les tables », lot 1,
 * 26/11/2026, demande d'Antoine : se passer du choix d'une table, comme Publipostage+). Pur JS, sans DOM ni Grist, testable sous Node
 * (dev-tests/test-table-graph.js).
 *
 * Une colonne `Ref:Clients` de `Ventes` ne contient que le numéro de ligne d'UN client : suivre ce lien ne multiplie jamais les lignes (une ligne de
 * `Ventes` pour une ligne de `Clients`, c'est le `Référence -> id` de js/data-joins.js:blendRows). Les lignes de la table de travail ne sont donc jamais
 * multipliées par une jointure « vers l'avant ».
 *
 * L'INVERSE (« les commandes d'un client », lot 4a, 10/12/2026) est plusieurs lignes : une jointure ordinaire en garderait UNE (la dernière) et
 * se tromperait sans erreur. Il ne se pose donc jamais comme une jointure de colonnes mais comme un RÉSUMÉ : une jointure `kind: 'children'` dit
 * « pour chaque ligne de la table de travail, résume les lignes de la table `Commandes` dont la colonne `Client` vise cette ligne », avec la liste de
 * ses `measures` (`COUNT(*)`, `SUM(Montant)`, `AVERAGE(Montant)`, `MIN(Date)`…). Le résumé est calculé AVANT la jointure (js/data-joins.js:aggregateChildren) :
 * une ligne de la table de travail reste une ligne, la valeur qu'elle porte est déjà le total de ses lignes liées.
 *
 * LES LISTES DE RÉFÉRENCES (`RefList:Tags` : une ligne désigne plusieurs lignes de `Tags`, lot 4b, 10/12/2026) sont l'autre cas « plusieurs » : elles se
 * résument de la même façon, par une jointure `kind: 'list'` (`primaryColumn` = la colonne liste de la table de travail, `secondaryColumn` = `id`) dont
 * les `measures` portent sur les lignes de la liste de CHAQUE ligne. Une ligne de la table de travail reste une ligne, ici aussi.
 *
 * Trois notions :
 *   - une ROUTE : le chemin de la table de travail à une autre table, en 1 ou 2 sauts de Référence (`Ventes.Client -> Clients`, puis
 *     `Clients.Pays -> Pays`). Jamais de cycle, jamais un retour à la table de travail ;
 *   - une JOINTURE `{ alias, table, primaryColumn, secondaryColumn: 'id' }` : ce qu'on enregistre avec le rapport (champ `joins` de
 *     BI_Dashboard_Config). `alias` préfixe les colonnes jointes (`Clients.Ville`) ; `primaryColumn` est une colonne des lignes DÉJÀ jointes
 *     avant elle (la table de travail, ou `Clients.Pays` pour le 2e saut) ;
 *   - une COLONNE VIRTUELLE : une colonne d'une table atteignable que les lignes n'ont pas encore ; la choisir pose les jointures de sa route.
 *
 * Le NOM d'une jointure (`alias`) ne change jamais une fois enregistré : des tuiles enregistrées lisent `Clients.Ville`. Un alias se choisit donc
 * UNE fois, à la création : la table elle-même (`Clients`) tant qu'une seule route y mène, sinon `Personnes (Livreur)` pour dire laquelle — et une
 * jointure déjà posée garde son nom même si une 2e Référence vers la même table apparaît ensuite dans le document.
 *
 * AUCUN TEXTE EN DUR : seulement des identifiants de table et de colonne.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.tableGraph = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MAX_HOPS = 2;           // sauts de Référence suivis (Ventes -> Clients -> Pays)
  const MAX_ROUTES = 40;        // routes gardées (un document très relié ne noie pas les listes)
  const MAX_JOINS = 12;         // jointures enregistrées avec un rapport
  const MAX_ID_LENGTH = 160;
  const MAX_MEASURES = 24;      // résumés (`SUM(Montant)`…) d'une même jointure `children`
  const SUMMARY_KINDS = ['children', 'list']; // les deux sortes de résumé : les lignes qui visent la ligne, les lignes que sa liste désigne
  const COUNT_COLUMN = '*';     // `COUNT(*)` : le nombre de lignes liées, d'aucune colonne en particulier
  // Les résumés qu'on sait calculer (js/data-joins.js:aggregateChildren). Les noms sont ceux de Grist et d'Excel : ils s'écrivent dans l'identifiant de la
  // colonne (`Commandes.SUM(Montant)`), que des tuiles enregistrées relisent — jamais un mot de la langue de l'interface.
  const MEASURE_FUNCTIONS = ['COUNT', 'SUM', 'AVERAGE', 'MIN', 'MAX'];

  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const validId = (v) => typeof v === 'string' && v !== '' && v.length <= MAX_ID_LENGTH && !/[\u0000-\u001f]/.test(v);

  // Colonnes qu'on ne propose jamais comme colonne d'une table liée : un numéro de ligne n'est pas une information (on le suit, on ne le lit pas),
  // une liste de références ou des pièces jointes n'ont pas de valeur unique par ligne, une colonne d'aide de Grist n'est pas à la personne.
  const HIDDEN_TYPES = /^(Ref:|RefList:|Attachments$)/;
  const HIDDEN_NAME = /^(id|manualSort|gristHelper_.*)$/;

  /**
   * `schema` = `{ tables: [{ id, columns: [{ id, type }] }] }` (js/grist-api.js:readSchema) -> `Map(tableId -> [{ id, type }])`.
   * Une table ou une colonne mal formée est ignorée : jamais une exception.
   */
  function indexSchema(schema) {
    const out = new Map();
    const list = isObject(schema) && Array.isArray(schema.tables) ? schema.tables : [];
    list.forEach((t) => {
      if (!isObject(t) || !validId(t.id) || out.has(t.id)) return;
      const seen = new Set();
      const columns = [];
      (Array.isArray(t.columns) ? t.columns : []).forEach((c) => {
        if (!isObject(c) || !validId(c.id) || seen.has(c.id)) return;
        seen.add(c.id);
        columns.push({ id: c.id, type: typeof c.type === 'string' ? c.type : '' });
      });
      out.set(t.id, columns);
    });
    return out;
  }

  // La table visée par une Référence SIMPLE (`Ref:Clients` -> `Clients`), `''` sinon (jamais `RefList:`).
  function refTarget(type) {
    const m = /^Ref:(.+)$/.exec(typeof type === 'string' ? type : '');
    return m ? m[1] : '';
  }

  // La table que désigne une LISTE de références (`RefList:Tags` -> `Tags`), `''` sinon (jamais une Référence simple).
  function refListTarget(type) {
    const m = /^RefList:(.+)$/.exec(typeof type === 'string' ? type : '');
    return m ? m[1] : '';
  }

  /**
   * Les routes (1 à `maxHops` sauts) de `workingTable` vers les autres tables : `[{ target, steps: [{ table, column, target }] }]`, les routes à un
   * saut d'abord (dans l'ordre des colonnes), puis celles à deux sauts. Une table déjà traversée, et la table de travail, ne reviennent jamais ;
   * une table absente du document ne mène nulle part.
   */
  function routesFrom(schema, workingTable, maxHops) {
    const tables = schema instanceof Map ? schema : indexSchema(schema);
    const limit = maxHops > 0 ? Math.min(maxHops, MAX_HOPS) : MAX_HOPS;
    const routes = [];
    if (!tables.has(workingTable)) return routes;
    let frontier = [{ at: workingTable, steps: [], visited: [workingTable] }];
    for (let hop = 1; hop <= limit && routes.length < MAX_ROUTES; hop++) {
      const next = [];
      for (const node of frontier) {
        for (const col of tables.get(node.at) || []) {
          const target = refTarget(col.type);
          if (!target || !tables.has(target) || node.visited.indexOf(target) !== -1) continue;
          const steps = node.steps.concat([{ table: node.at, column: col.id, target }]);
          routes.push({ target, steps });
          next.push({ at: target, steps, visited: node.visited.concat([target]) });
          if (routes.length >= MAX_ROUTES) return routes;
        }
      }
      frontier = next;
    }
    return routes;
  }

  // Une jointure enregistrée par l'ancien réglage « Joindre une autre table » du menu Données (`blend`) est une jointure comme les autres.
  function legacyJoin(blend) {
    if (!isObject(blend) || !validId(blend.secondaryTableId) || !validId(blend.primaryColumn) || !validId(blend.secondaryColumn)) return null;
    return { alias: blend.secondaryTableId, table: blend.secondaryTableId, primaryColumn: blend.primaryColumn, secondaryColumn: blend.secondaryColumn };
  }

  // Toutes les jointures à jouer, dans l'ordre : le réglage manuel d'abord, puis celles qui viennent des Références. Deux jointures qui porteraient le
  // même alias (une configuration qui en a deux, ou le réglage manuel posé APRÈS une jointure de même nom) écraseraient leurs colonnes l'une l'autre :
  // la première gagne, la seconde est ignorée (jamais lue en silence à moitié).
  function allJoins(blend, joins) {
    const first = legacyJoin(blend);
    const seen = new Set();
    const out = [];
    (first ? [first] : []).concat(Array.isArray(joins) ? joins : []).forEach((j) => {
      if (!isObject(j) || typeof j.alias !== 'string' || seen.has(j.alias)) return;
      seen.add(j.alias);
      out.push(j);
    });
    return out;
  }

  /**
   * Nettoie les jointures lues d'une configuration (une ligne que quelqu'un d'autre a pu écrire) : une forme fermée, des textes courts, au plus
   * `MAX_JOINS`, un alias unique et jamais l'un des `reserved`. Rend un tableau NEUF de jointures NEUVES (jamais un objet de l'entrée).
   */
  function sanitizeJoins(raw, reserved) {
    const out = [];
    if (!Array.isArray(raw)) return out;
    const taken = new Set(Array.isArray(reserved) ? reserved : []);
    for (const j of raw) {
      if (out.length >= MAX_JOINS) break;
      if (!isObject(j) || !validId(j.alias) || !validId(j.table) || !validId(j.primaryColumn) || !validId(j.secondaryColumn)) continue;
      if (taken.has(j.alias)) continue;
      if (SUMMARY_KINDS.indexOf(j.kind) !== -1) {
        // Un résumé sans aucun résumé valide ne ferait rien : il n'est pas gardé (et ne prend pas son alias). Une liste se lit toujours par `id`.
        const measures = sanitizeMeasures(j.measures);
        if (!measures.length || (j.kind === 'list' && j.secondaryColumn !== 'id')) continue;
        taken.add(j.alias);
        out.push({ alias: j.alias, table: j.table, kind: j.kind, primaryColumn: j.primaryColumn, secondaryColumn: j.secondaryColumn, measures });
        continue;
      }
      taken.add(j.alias);
      out.push({ alias: j.alias, table: j.table, primaryColumn: j.primaryColumn, secondaryColumn: j.secondaryColumn });
    }
    return out;
  }

  // Les résumés d'une jointure `children` ou `list` lus d'une configuration : `{ fn, column }`, un `fn` connu, `COUNT` toujours sur `*` et jamais un autre résumé
  // sur `*`, pas de doublon, `MAX_MEASURES` au plus. Des objets NEUFS.
  function sanitizeMeasures(raw) {
    const out = [];
    const seen = new Set();
    (Array.isArray(raw) ? raw : []).forEach((m) => {
      if (out.length >= MAX_MEASURES || !isObject(m) || MEASURE_FUNCTIONS.indexOf(m.fn) === -1 || !validId(m.column)) return;
      if ((m.fn === 'COUNT') !== (m.column === COUNT_COLUMN)) return;
      const key = `${m.fn}(${m.column})`;
      if (seen.has(key)) return;
      seen.add(key);
      out.push({ fn: m.fn, column: m.column });
    });
    return out;
  }

  const isSummaryJoin = (j) => isObject(j) && SUMMARY_KINDS.indexOf(j.kind) !== -1 && Array.isArray(j.measures);

  // Le nom de la colonne qu'un résumé ajoute aux lignes : `Commandes.SUM(Montant)`, `Commandes.COUNT(*)`.
  const measureId = (alias, m) => `${alias}.${m.fn}(${m.column})`;

  function sameMeasures(a, b) {
    return a.length === b.length && a.every((m, i) => m.fn === b[i].fn && m.column === b[i].column);
  }

  function sameJoins(a, b) {
    if (a === b) return true;
    if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
    return a.every((j, i) => j.alias === b[i].alias && j.table === b[i].table && j.primaryColumn === b[i].primaryColumn && j.secondaryColumn === b[i].secondaryColumn
      && isSummaryJoin(j) === isSummaryJoin(b[i]) && (!isSummaryJoin(j) || (j.kind === b[i].kind && sameMeasures(j.measures, b[i].measures))));
  }

  // La jointure déjà posée qui suit cette étape (même table visée, même colonne de départ) : `null` s'il n'y en a pas. Un résumé (`children`, `list`) n'est
  // jamais une étape : il ne prête pas ses colonnes à une route.
  function findJoin(joins, step, fromAlias) {
    const primary = fromAlias ? `${fromAlias}.${step.column}` : step.column;
    return (joins || []).find((j) => !isSummaryJoin(j) && j.table === step.target && j.primaryColumn === primary && j.secondaryColumn === 'id') || null;
  }

  // Un alias libre : `table`, sinon `table (colonne)`, sinon `table (colonne) 2`…
  function freshAlias(table, via, taken, preferPlain) {
    const used = taken instanceof Set ? taken : new Set(taken || []);
    const plain = table;
    if (preferPlain && !used.has(plain)) return plain;
    const named = `${table} (${via})`;
    if (!used.has(named)) return named;
    let n = 2;
    while (used.has(`${named} ${n}`)) n++;
    return `${named} ${n}`;
  }

  /**
   * Résout une route face aux jointures déjà posées : pour chaque saut, soit la jointure existante, soit celle qu'il faudrait poser (avec son
   * alias). `siblingsOf(table)` = nombre de routes distinctes qui mènent à cette table : plus d'une, et l'alias dit par où l'on passe
   * (`Personnes (Livreur)`) au lieu de prendre le nom nu, que les tuiles enregistrées ne pourraient plus distinguer.
   */
  function resolveRoute(route, joins, siblingsOf) {
    const steps = [];
    const taken = new Set((joins || []).map((j) => j.alias));
    let fromAlias = '';
    route.steps.forEach((step) => {
      const existing = findJoin(joins, step, fromAlias);
      if (existing) {
        steps.push({ step, join: existing, alias: existing.alias, joined: true });
        fromAlias = existing.alias;
        return;
      }
      const primaryColumn = fromAlias ? `${fromAlias}.${step.column}` : step.column;
      const alone = (typeof siblingsOf === 'function' ? siblingsOf(step.target) : 1) <= 1;
      const alias = freshAlias(step.target, primaryColumn, taken, alone);
      taken.add(alias);
      steps.push({ step, join: { alias, table: step.target, primaryColumn, secondaryColumn: 'id' }, alias, joined: false });
      fromAlias = alias;
    });
    return steps;
  }

  const routeKey = (route) => route.steps.map((s) => `${s.table}.${s.column}`).join('>');

  /**
   * Les colonnes que la personne peut choisir dans les tables liées et que les lignes n'ont PAS encore : `[{ id, column, table, alias, type,
   * route }]` (`id` = `alias.colonne`, ce que les tuiles enregistrent). `present` = les colonnes des lignes actuelles (déjà jointes : pas virtuelles).
   * `joins` doit contenir TOUTES les jointures posées, le réglage manuel compris (`allJoins`).
   */
  function virtualColumns(schema, workingTable, joins, present) {
    const tables = schema instanceof Map ? schema : indexSchema(schema);
    const routes = routesFrom(tables, workingTable);
    const have = present instanceof Set ? present : new Set(present || []);
    const perTarget = new Map();
    routes.forEach((r) => perTarget.set(r.target, (perTarget.get(r.target) || 0) + 1));
    const siblingsOf = (table) => perTarget.get(table) || 0;
    const out = [];
    const ids = new Set();
    routes.forEach((route) => {
      const resolved = resolveRoute(route, joins, siblingsOf);
      const last = resolved[resolved.length - 1];
      (tables.get(route.target) || []).forEach((col) => {
        if (HIDDEN_NAME.test(col.id) || HIDDEN_TYPES.test(col.type)) return;
        const id = `${last.alias}.${col.id}`;
        if (have.has(id) || ids.has(id)) return;
        ids.add(id);
        out.push({ id, column: col.id, table: route.target, alias: last.alias, type: col.type, route: routeKey(route), joined: resolved.every((s) => s.joined), steps: resolved });
      });
    });
    return out;
  }

  /**
   * Les jointures à poser pour qu'une colonne virtuelle existe : celles de sa route qui ne sont pas encore là, dans l'ordre (le 2e saut part d'une
   * colonne du 1er). Vide si la route est déjà entièrement jointe.
   */
  function joinsToAdd(virtual) {
    return virtual && Array.isArray(virtual.steps) ? virtual.steps.filter((s) => !s.joined).map((s) => Object.assign({}, s.join)) : [];
  }

  /**
   * Ajoute une jointure demandée de l'extérieur (« Relier la table… » de js/advice-join.js, qui ne connaît que la table et la colonne) : la jointure
   * existante si elle y est déjà, sinon une nouvelle sous un alias libre (`join` vaut `null` au-delà de `MAX_JOINS`). Rend `{ joins, join, added }` — `joins`
   * est la liste d'entrée elle-même quand rien n'est ajouté.
   */
  function addJoin(joins, blend, table, primaryColumn) {
    const all = allJoins(blend, joins);
    const existing = all.find((j) => !isSummaryJoin(j) && j.table === table && j.primaryColumn === primaryColumn && j.secondaryColumn === 'id');
    if (existing) return { joins: joins || [], join: existing, added: false };
    if (all.length >= MAX_JOINS) return { joins: joins || [], join: null, added: false };
    const alias = freshAlias(table, primaryColumn, new Set(all.map((j) => j.alias)), true);
    const join = { alias, table, primaryColumn, secondaryColumn: 'id' };
    return { joins: (joins || []).concat([join]), join, added: true };
  }

  // ---- Résumer les lignes liées « vers l'arrière » (lot 4a, 10/12/2026) -----------------------------------------------------------------------

  /**
   * Les tables qui visent la table de travail par une Référence SIMPLE (`Commandes.Client` de type `Ref:Clients` quand la table de travail est `Clients`) :
   * `[{ table, column }]` dans l'ordre du document. La table de travail elle-même en fait partie quand elle se vise (`Employes.Manager` : les
   * subordonnés d'un employé). Jamais une liste de références (voir `listRoutesFrom`) ni une table qu'on ne connaît pas.
   */
  function childRoutesFrom(schema, workingTable) {
    const tables = schema instanceof Map ? schema : indexSchema(schema);
    const routes = [];
    if (!tables.has(workingTable)) return routes;
    for (const [table, columns] of tables) {
      for (const col of columns) {
        if (refTarget(col.type) !== workingTable) continue;
        routes.push({ table, column: col.id });
        if (routes.length >= MAX_ROUTES) return routes;
      }
    }
    return routes;
  }

  /**
   * Les listes de références de la table de travail (`Commandes.Produits` de type `RefList:Produits`) : `[{ table, column }]` dans l'ordre des colonnes,
   * `table` = la table que la liste désigne, `column` = la colonne liste de la table de travail. Une table qu'on ne connaît pas est écartée ; la table
   * de travail peut se désigner elle-même (`Employes.Collegues`). Un seul saut : la liste d'une table liée vers l'avant n'est pas suivie.
   */
  function listRoutesFrom(schema, workingTable) {
    const tables = schema instanceof Map ? schema : indexSchema(schema);
    const routes = [];
    (tables.get(workingTable) || []).forEach((col) => {
      const target = refListTarget(col.type);
      if (target && tables.has(target) && routes.length < MAX_ROUTES) routes.push({ table: target, column: col.id });
    });
    return routes;
  }

  /**
   * Les résumés qu'on peut demander sur les lignes d'une table liée : le nombre de lignes (`COUNT(*)`), et pour chaque colonne numérique sa somme, sa
   * moyenne, son minimum et son maximum, pour chaque colonne de dates son minimum et son maximum. Ni la colonne qui fait le lien (`via`), ni un numéro
   * de ligne, une Référence, une liste ou une pièce jointe, ni du texte : un résumé de texte (« le dernier statut ») n'a pas de réponse unique.
   * `[{ fn, column, type }]` — `type` = le type Grist qu'aura la colonne résumée.
   */
  function measuresOfColumns(columns, via) {
    const out = [{ fn: 'COUNT', column: COUNT_COLUMN, type: 'Int' }];
    (Array.isArray(columns) ? columns : []).forEach((col) => {
      if (col.id === via || HIDDEN_NAME.test(col.id) || HIDDEN_TYPES.test(col.type)) return;
      const kind = kindOfType(col.type);
      if (kind === 'number') {
        out.push({ fn: 'SUM', column: col.id, type: col.type });
        out.push({ fn: 'AVERAGE', column: col.id, type: 'Numeric' });
        out.push({ fn: 'MIN', column: col.id, type: col.type });
        out.push({ fn: 'MAX', column: col.id, type: col.type });
      } else if (kind === 'date') {
        out.push({ fn: 'MIN', column: col.id, type: col.type });
        out.push({ fn: 'MAX', column: col.id, type: col.type });
      }
    });
    return out;
  }

  /**
   * Les colonnes de résumé que la personne peut choisir et que les lignes n'ont PAS encore : mêmes entrées que `virtualColumns` (`id` = `alias.FN(colonne)`,
   * `steps` vide) avec en plus `aggregate: { fn, column, via, list }` — `list` vrai pour une liste de références de la table de travail (`via` = sa
   * colonne), faux pour les lignes d'une autre table qui visent la ligne (`via` = leur colonne Référence). L'alias est celui de la jointure déjà posée
   * pour ce lien, sinon un alias libre (le nom de la table quand un seul lien y mène, `Employes (Manager)` sinon ; jamais le nom de la table de travail :
   * ses colonnes ne se rangent pas sous un second intitulé de même nom). `joins` doit contenir TOUTES les jointures posées (`allJoins`).
   */
  function childColumns(schema, workingTable, joins, present) {
    const tables = schema instanceof Map ? schema : indexSchema(schema);
    const routes = childRoutesFrom(tables, workingTable).map((r) => ({ table: r.table, column: r.column, list: false }))
      .concat(listRoutesFrom(tables, workingTable).map((r) => ({ table: r.table, column: r.column, list: true })));
    const have = present instanceof Set ? present : new Set(present || []);
    const list = Array.isArray(joins) ? joins : [];
    const perTable = new Map();
    routes.forEach((r) => perTable.set(r.table, (perTable.get(r.table) || 0) + 1));
    const taken = new Set(list.map((j) => j.alias));
    taken.add(workingTable);
    const out = [];
    const ids = new Set();
    routes.forEach((route) => {
      const existing = list.find((j) => isSummaryJoin(j) && j.table === route.table && (route.list
        ? j.kind === 'list' && j.primaryColumn === route.column
        : j.kind === 'children' && j.secondaryColumn === route.column && j.primaryColumn === 'id'));
      let alias;
      if (existing) alias = existing.alias;
      else {
        alias = freshAlias(route.table, route.column, taken, perTable.get(route.table) <= 1);
        taken.add(alias);
      }
      measuresOfColumns(tables.get(route.table), route.list ? '' : route.column).forEach((m) => {
        const id = measureId(alias, m);
        if (have.has(id) || ids.has(id)) return;
        ids.add(id);
        out.push({ id, column: m.column, table: route.table, alias, type: m.type, route: `${route.list ? 'list' : 'children'}:${route.table}.${route.column}`, joined: false,
          steps: [], aggregate: { fn: m.fn, column: m.column, via: route.column, list: route.list } });
      });
    });
    return out;
  }

  /** Retire un résumé d'une jointure `children` (et la jointure quand c'était le dernier). Rend une liste NEUVE. */
  function removeMeasure(joins, alias, fn, column) {
    const out = [];
    (Array.isArray(joins) ? joins : []).forEach((j) => {
      if (j.alias !== alias || !isSummaryJoin(j)) { out.push(j); return; }
      const measures = j.measures.filter((m) => !(m.fn === fn && m.column === column));
      if (measures.length) out.push(Object.assign({}, j, { measures }));
    });
    return out;
  }

  /**
   * Ce que choisir une colonne virtuelle (`virtualColumns` ou `childColumns`) change aux jointures : `{ joins, changed, created, measure, full }`.
   * `created` = les alias de jointures NEUVES, `measure` = `{ alias, fn, column }` quand le choix ajoute un résumé (à une jointure neuve ou déjà là),
   * `full` = `'joins'` ou `'measures'` quand un plafond empêche le choix (rien n'est alors changé). `allCount` = le nombre de jointures posées, le réglage
   * manuel compris. Une liste NEUVE seulement quand quelque chose change.
   */
  function planChoice(joins, virtual, allCount) {
    const list = Array.isArray(joins) ? joins : [];
    const unchanged = { joins: list, changed: false, created: [], measure: null, full: '' };
    if (!virtual) return unchanged;
    if (virtual.aggregate) {
      const a = virtual.aggregate;
      const measure = { alias: virtual.alias, fn: a.fn, column: a.column };
      const existing = list.find((j) => isSummaryJoin(j) && j.alias === virtual.alias);
      if (existing) {
        if (existing.measures.some((m) => m.fn === a.fn && m.column === a.column)) return unchanged;
        if (existing.measures.length >= MAX_MEASURES) return Object.assign({}, unchanged, { full: 'measures' });
        const next = list.map((j) => (j === existing ? Object.assign({}, existing, { measures: existing.measures.concat([{ fn: a.fn, column: a.column }]) }) : j));
        return { joins: next, changed: true, created: [], measure, full: '' };
      }
      if ((allCount || 0) + 1 > MAX_JOINS) return Object.assign({}, unchanged, { full: 'joins' });
      const measures = [{ fn: a.fn, column: a.column }];
      const join = a.list
        ? { alias: virtual.alias, table: virtual.table, kind: 'list', primaryColumn: a.via, secondaryColumn: 'id', measures }
        : { alias: virtual.alias, table: virtual.table, kind: 'children', primaryColumn: 'id', secondaryColumn: a.via, measures };
      return { joins: list.concat([join]), changed: true, created: [virtual.alias], measure, full: '' };
    }
    const toAdd = joinsToAdd(virtual);
    if (!toAdd.length) return unchanged;
    if ((allCount || 0) + toAdd.length > MAX_JOINS) return Object.assign({}, unchanged, { full: 'joins' });
    return { joins: list.concat(toAdd), changed: true, created: toAdd.map((j) => j.alias), measure: null, full: '' };
  }

  /** Défait un `planChoice` sur la liste COURANTE (d'autres jointures ont pu bouger depuis) : retire les jointures neuves et le résumé ajouté. */
  function undoChoice(joins, plan) {
    let out = Array.isArray(joins) ? joins : [];
    if (!plan) return out;
    (plan.created || []).forEach((alias) => { out = removeJoin(out, alias).joins; });
    if (plan.measure && (plan.created || []).indexOf(plan.measure.alias) === -1) out = removeMeasure(out, plan.measure.alias, plan.measure.fn, plan.measure.column);
    return out;
  }

  /** `Map(id de colonne -> { alias, fn, column })` pour tous les résumés posés : de quoi nommer une colonne déjà dans les lignes. */
  function measureIndex(joins) {
    const out = new Map();
    (Array.isArray(joins) ? joins : []).forEach((j) => {
      if (!isSummaryJoin(j)) return;
      j.measures.forEach((m) => out.set(measureId(j.alias, m), { alias: j.alias, fn: m.fn, column: m.column }));
    });
    return out;
  }

  /**
   * Retire la jointure `alias` et celles qui en dépendent (le 2e saut part d'une colonne du 1er : `Clients.Pays`). Rend `{ joins, removed }`.
   */
  function removeJoin(joins, alias) {
    const gone = new Set([alias]);
    let grew = true;
    while (grew) {
      grew = false;
      (joins || []).forEach((j) => {
        if (gone.has(j.alias)) return;
        for (const a of gone) { if (j.primaryColumn.indexOf(`${a}.`) === 0) { gone.add(j.alias); grew = true; break; } }
      });
    }
    const kept = (joins || []).filter((j) => !gone.has(j.alias));
    return { joins: kept, removed: (joins || []).filter((j) => gone.has(j.alias)).map((j) => j.alias) };
  }

  /**
   * Ce qui lit encore les colonnes de `alias` (ou des jointures qui en dépendent) : `{ tiles, filters, bookmarks }` (nombres). Une jointure
   * qu'on retire sous des tuiles ou des filtres qui la lisent les viderait (un filtre sur une colonne absente retire toutes les lignes) : l'appelant
   * refuse tant que ce n'est pas 0. `columnsOf(tile)` = js/advice-complete.js:columnsOfTile.
   */
  function usageOf(state, aliases, columnsOf) {
    const list = Array.isArray(aliases) ? aliases : [aliases];
    const uses = (column) => typeof column === 'string' && list.some((a) => column.indexOf(`${a}.`) === 0);
    const out = { tiles: 0, filters: 0, bookmarks: 0 };
    const s = isObject(state) ? state : {};
    (Array.isArray(s.pages) ? s.pages : []).forEach((page) => {
      (page && Array.isArray(page.tiles) ? page.tiles : []).forEach((tile) => {
        if (isObject(tile) && (columnsOf ? columnsOf(tile) : []).some(uses)) out.tiles++;
      });
    });
    const filterUses = (f) => isObject(f) && uses(f.column);
    out.filters = (Array.isArray(s.activeFilters) ? s.activeFilters : []).filter(filterUses).length
      + (Array.isArray(s.advancedFilters) ? s.advancedFilters : []).filter(filterUses).length;
    (Array.isArray(s.bookmarks) ? s.bookmarks : []).forEach((b) => {
      if (!isObject(b)) return;
      if ((Array.isArray(b.activeFilters) ? b.activeFilters : []).some(filterUses) || (Array.isArray(b.advancedFilters) ? b.advancedFilters : []).some(filterUses)) out.bookmarks++;
    });
    return out;
  }

  /**
   * Le genre qu'une colonne aura une fois ses valeurs lues (`number` | `date` | `text`), d'après son TYPE Grist : les lignes d'une table qu'on n'a pas encore
   * jointe ne peuvent pas être échantillonnées (js/main-fields.js:inferColumnKind), alors qu'une liste réservée aux colonnes numériques doit déjà savoir
   * si `Clients.Age` en est une. Une colonne `Date`/`DateTime` est lue comme une date (ISO) par js/data.js:tableToRows.
   */
  function kindOfType(type) {
    const s = typeof type === 'string' ? type : '';
    if (s === 'Int' || s === 'Numeric') return 'number';
    if (s === 'Date' || /^DateTime(:|$)/.test(s)) return 'date';
    return 'text';
  }

  /**
   * Les colonnes d'une liste de choix, rangées par table : `plain` = les colonnes que les lignes ont déjà (celles de la table de travail, puis
   * `Alias.colonne` pour chaque table déjà jointe), `virtual` = celles des tables liées qu'on peut encore atteindre (`virtualColumns`). Rend `plain`
   * TEL QUEL tant qu'une seule table est en jeu (la liste d'avant, octet pour octet), sinon des options `{ value, label, group, pending?, table? }` :
   * la table de travail d'abord, puis les tables jointes dans l'ordre des jointures, puis celles qu'un choix relierait. `pending` = la valeur n'est pas
   * dans les lignes : la choisir pose d'abord la jointure. `joins` doit contenir TOUTES les jointures posées (`allJoins`) ; le préfixe le plus long gagne
   * (`Clients (Client).Ville` n'est pas une colonne de `Clients`).
   */
  function groupColumns(plain, virtual, joins, home) {
    const list = Array.isArray(plain) ? plain : [];
    const extra = Array.isArray(virtual) ? virtual : [];
    const aliases = (Array.isArray(joins) ? joins : []).map((j) => j.alias).filter((a) => typeof a === 'string' && a !== home);
    const groups = new Map();
    groups.set(home, []);
    aliases.forEach((a) => groups.set(a, []));
    list.forEach((col) => {
      let best = '';
      aliases.forEach((a) => { if (col.indexOf(`${a}.`) === 0 && a.length > best.length) best = a; });
      if (best) groups.get(best).push({ value: col, label: col.slice(best.length + 1), group: best });
      else groups.get(home).push({ value: col, label: col, group: home });
    });
    extra.forEach((v) => {
      if (!groups.has(v.alias)) groups.set(v.alias, []);
      // Un résumé (`aggregate`) n'a pas de libellé à lui ici (ce module n'écrit aucun texte) : l'appelant le nomme dans la langue de l'interface.
      const entry = { value: v.id, label: v.column, group: v.alias, pending: true, table: v.table };
      if (v.aggregate) entry.aggregate = true;
      groups.get(v.alias).push(entry);
    });
    const filled = Array.from(groups.values()).filter((entries) => entries.length);
    if (filled.length <= 1) return list.slice();
    return [].concat(...filled);
  }

  return {
    indexSchema, refTarget, routesFrom, legacyJoin, allJoins, sanitizeJoins, sameJoins, findJoin, freshAlias, resolveRoute, virtualColumns, joinsToAdd,
    addJoin, removeJoin, usageOf, kindOfType, groupColumns,
    refListTarget, listRoutesFrom, isSummaryJoin, childRoutesFrom, measuresOfColumns, childColumns, removeMeasure, planChoice, undoChoice, measureIndex, measureId, sanitizeMeasures,
    MAX_HOPS, MAX_ROUTES, MAX_JOINS, MAX_MEASURES, MEASURE_FUNCTIONS, COUNT_COLUMN
  };
});
