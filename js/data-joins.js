/*
 * Jointures entre tables : `blendRows` (LEFT JOIN d'une table secondaire sur une colonne, le data blending), `aggregateChildren` (le
 * RÉSUMÉ des lignes liées, le sens inverse d'une Référence, lot 4a de « Colonnes de toutes les tables »), `aggregateListed` (le même résumé pour
 * les lignes qu'une liste de références désigne, lot 4b) et `applyJoins` (plusieurs
 * jointures de suite, celles que js/table-graph.js décrit). Pur JS, sans DOM ni API Grist, testable sous Node (dev-tests/test-data.js,
 * dev-tests/test-child-summaries.js, dev-tests/test-list-summaries.js).
 *
 * Ce fichier est la suite de js/data.js (coupé le 10/12/2026, audit `gwaudit` A-TAILLE-01 : un fichier ne dépasse pas 600 lignes
 * de code), au même titre que js/data-tiles.js, js/data-cards.js et js/data-export.js : il reçoit de js/data.js les fonctions communes
 * dont il se sert (`core`) et lui rend les siennes, qui rejoignent l'API publique `GristBI.data` sans changer de nom. Sous Node,
 * js/data.js le charge tout seul ; dans un navigateur, index.html le charge JUSTE APRÈS js/data-export.js, avant tout script qui lit
 * `GristBI.data.applyJoins` (js/main-session.js) ou `GristBI.data.blendRows` (js/advice-join.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory;
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.data.extend(factory);
  }
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';

  const { parseDateValue } = core;

  // Data blending multi-tables (ROADMAP.md Tier 2) : LEFT JOIN en JS pur entre `primaryRows` (table
  // de travail courante) et `secondaryRows` (table secondaire choisie via le sélecteur, voir
  // js/main.js), sur `primaryJoinCol`/`secondaryJoinCol`. Chaque colonne de la table secondaire est
  // reportée préfixée `${secondaryTableId}.` pour ne jamais entrer en collision avec une colonne de
  // la table principale (même homonyme). En JS pur plutôt que via DuckDB-WASM
  // (js/duckdb-engine.js) : un enrichissement de lignes avant tout calcul n'est pas une agrégation —
  // pas de coût de chargement WASM à payer pour ça, et ça reste testable sous Node comme le reste de
  // ce fichier (voir dev-tests/test-data.js).
  //
  // Comparaison de clé via `sameValue` (String(a) === String(b), voir plus haut) : même
  // justification que pour un clic ECharts — une clé de jointure numérique côté Grist (ex. un
  // identifiant) peut arriver en nombre d'un côté et en chaîne de l'autre.
  //
  // Toute ligne principale garde EXACTEMENT le même jeu de colonnes secondaires que les autres,
  // qu'une correspondance ait été trouvée ou non (valeurs à `null` sinon) : `availableColumns()`
  // (js/main.js) ne lit que `rows[0]` pour peupler les sélecteurs de colonne, donc une forme de
  // ligne qui varierait selon le résultat du match rendrait les colonnes secondaires invisibles dès
  // que la toute première ligne ne matche pas.
  // `secondaryColumns` (facultatif, chantier « colonnes de toutes les tables », 26/11/2026) : les colonnes de la table secondaire quand ELLE n'a aucune
  // ligne (ses lignes seules ne les disent pas) ; sans lui, les colonnes de sa 1re ligne, comme avant. `secondaryTableId` sert de préfixe : c'est
  // l'alias de la jointure (`Clients`, ou `Personnes (Livreur)` quand deux Références visent la même table).
  function blendRows(primaryRows, secondaryRows, primaryJoinCol, secondaryJoinCol, secondaryTableId, secondaryColumns) {
    const secondaryCols = (secondaryRows && secondaryRows.length)
      ? Object.keys(secondaryRows[0]).filter((k) => k !== 'id')
      : (Array.isArray(secondaryColumns) ? secondaryColumns.filter((k) => typeof k === 'string' && k !== 'id') : []);
    const bySecondaryKey = new Map();
    // Dernière ligne gagne en cas de clé dupliquée côté secondaire (LEFT JOIN 1-n non géré ici :
    // limite connue documentée dans HYPOTHESES.md — un vrai blending 1-n demanderait d'agréger la
    // table secondaire au préalable, hors périmètre de ce premier jet).
    (secondaryRows || []).forEach((row) => { bySecondaryKey.set(String(row[secondaryJoinCol]), row); });
    return (primaryRows || []).map((row) => {
      const match = bySecondaryKey.get(String(row[primaryJoinCol]));
      const merged = Object.assign({}, row);
      secondaryCols.forEach((col) => { merged[`${secondaryTableId}.${col}`] = match ? match[col] : null; });
      return merged;
    });
  }

  // Un résumé en cours pour UNE ligne de départ : le nombre de lignes liées et, par résumé demandé, les nombres lus (`cells[i]`, `null` tant qu'aucun).
  function newSummary(measures) { return { count: 0, cells: new Array(measures.length).fill(null) }; }

  // Ajoute UNE ligne liée au résumé : elle compte pour COUNT(*) et, pour chaque résumé, sa cellule compte si c'est un nombre fini (ou une date ISO pour MIN/MAX).
  function addToSummary(entry, measures, row) {
    entry.count += 1;
    for (let i = 0; i < measures.length; i++) {
      const fn = measures[i].fn;
      if (fn === 'COUNT') continue;
      const v = row[measures[i].column];
      const isNumber = typeof v === 'number' && Number.isFinite(v);
      const isDate = !isNumber && (fn === 'MIN' || fn === 'MAX') && parseDateValue(v) !== null;
      if (!isNumber && !isDate) continue;
      const cell = entry.cells[i] || (entry.cells[i] = { n: 0, sum: 0, min: null, max: null, dmin: null, dmax: null });
      if (isNumber) {
        cell.n += 1;
        cell.sum += v;
        if (cell.min === null || v < cell.min) cell.min = v;
        if (cell.max === null || v > cell.max) cell.max = v;
      } else {
        if (cell.dmin === null || v < cell.dmin) cell.dmin = v;
        if (cell.dmax === null || v > cell.dmax) cell.dmax = v;
      }
    }
  }

  // La valeur du `i`-ième résumé pour une ligne de départ (`entry` = `null` quand aucune ligne ne lui est liée).
  function summaryValue(m, entry, i) {
    if (m.fn === 'COUNT') return entry ? entry.count : 0;
    const cell = entry ? entry.cells[i] : null;
    if (m.fn === 'SUM') return cell ? cell.sum : 0;
    if (!cell) return null;
    if (m.fn === 'AVERAGE') return cell.n ? cell.sum / cell.n : null;
    if (m.fn === 'MIN') return cell.min !== null ? cell.min : cell.dmin;
    if (m.fn === 'MAX') return cell.max !== null ? cell.max : cell.dmax;
    return null;
  }

  // Résumer les lignes liées (chantier « colonnes de toutes les tables », lot 4a, 10/12/2026) : « pour chaque ligne de `primaryRows`, que disent les lignes
  // de `childRows` dont la colonne `join.secondaryColumn` vise cette ligne ? ». Le résumé est calculé AVANT la jointure, une seule fois par ligne
  // liée : chaque ligne de départ reste UNE ligne (jamais multipliée comme le ferait une jointure ordinaire sur une clé qui se répète), et la valeur qu'elle
  // porte est déjà le total de ses lignes liées — qu'on additionne ensuite sur plusieurs lignes de départ, rien n'est compté deux fois. Chaque résumé
  // `join.measures` = `{ fn, column }` ajoute la colonne `${alias}.${fn}(${column})` à TOUTES les lignes (même forme partout, comme `blendRows`) :
  //   - COUNT(*) : le nombre de lignes liées ; 0 quand il n'y en a aucune ;
  //   - SUM : la somme des nombres de la colonne ; 0 quand il n'y en a aucun (comme `SUM([])` de Grist : « 0 € de commandes ») ;
  //   - AVERAGE, MIN, MAX : `null` quand il n'y a aucune valeur à résumer, jamais 0 (une moyenne de rien n'est pas 0) ;
  //   - MIN/MAX lisent aussi des dates ISO `AAAA-MM-JJ` (les colonnes de dates sont déjà lues comme telles, voir `tableToRows`).
  // Une cellule vide, du texte, un booléen, une liste ou un nombre non fini n'est JAMAIS un nombre : il ne compte ni dans la somme, ni dans la moyenne
  // (qui divise par le nombre de valeurs LUES, pas de lignes), mais la ligne compte pour COUNT(*). La clé se compare comme une chaîne (`sameValue`) : la
  // Référence d'un côté et le numéro de ligne de l'autre peuvent ne pas avoir le même type. Une ligne liée dont la clé est vide ou ne vise aucune ligne de
  // départ ne compte pour personne.
  function aggregateChildren(primaryRows, childRows, join) {
    const measures = Array.isArray(join && join.measures) ? join.measures : [];
    const keyColumn = join && join.secondaryColumn;
    const perKey = new Map();
    (childRows || []).forEach((row) => {
      const raw = row ? row[keyColumn] : undefined;
      if (raw === null || raw === undefined || raw === '') return;
      const key = String(raw);
      let entry = perKey.get(key);
      if (!entry) { entry = newSummary(measures); perKey.set(key, entry); }
      addToSummary(entry, measures, row);
    });
    return (primaryRows || []).map((row) => {
      const raw = row[join.primaryColumn];
      const entry = raw === null || raw === undefined || raw === '' ? null : perKey.get(String(raw)) || null;
      const merged = Object.assign({}, row);
      measures.forEach((m, i) => { merged[`${join.alias}.${m.fn}(${m.column})`] = summaryValue(m, entry, i); });
      return merged;
    });
  }

  // Les numéros de ligne d'une cellule de LISTE de références (lot 4b, 10/12/2026) : Grist rend `['L', 3, 5]` (ou une liste nue) ; une cellule vide, une valeur
  // qui n'est pas une liste ou un élément qui n'est pas un nombre fini ne désignent aucune ligne. Un numéro répété ne compte qu'une fois.
  function listedRowIds(cell) {
    if (!Array.isArray(cell)) return [];
    const seen = new Set();
    const out = [];
    (cell[0] === 'L' ? cell.slice(1) : cell).forEach((id) => {
      if (typeof id !== 'number' || !Number.isFinite(id) || seen.has(id)) return;
      seen.add(id);
      out.push(id);
    });
    return out;
  }

  // Résumer les lignes qu'une LISTE de références désigne (`join.kind === 'list'`) : « pour chaque ligne de `primaryRows`, que disent les lignes de
  // `listedRows` (par leur `id`) que la liste de sa colonne `join.primaryColumn` désigne ? ». Mêmes résumés, mêmes valeurs et mêmes colonnes que
  // `aggregateChildren` (COUNT(*) = les lignes de la liste qui existent ; une ligne désignée qui n'existe plus ne compte pas) ; une ligne de départ reste UNE ligne.
  function aggregateListed(primaryRows, listedRows, join) {
    const measures = Array.isArray(join && join.measures) ? join.measures : [];
    const byId = new Map();
    (listedRows || []).forEach((row) => { if (row && typeof row.id === 'number') byId.set(row.id, row); });
    return (primaryRows || []).map((row) => {
      let entry = null;
      listedRowIds(row[join.primaryColumn]).forEach((id) => {
        const target = byId.get(id);
        if (!target) return;
        if (!entry) entry = newSummary(measures);
        addToSummary(entry, measures, target);
      });
      const merged = Object.assign({}, row);
      measures.forEach((m, i) => { merged[`${join.alias}.${m.fn}(${m.column})`] = summaryValue(m, entry, i); });
      return merged;
    });
  }

  // Plusieurs jointures de suite (js/table-graph.js) : `joins` = `[{ alias, table, primaryColumn, secondaryColumn }]` dans l'ordre où elles se
  // jouent, `tableRows` = `{ [table]: lignes }` (une table illisible est absente ou `null`), `columnsByTable` = `{ [table]: [colonnes] }` pour une
  // table sans ligne. Chaque jointure part des lignes DÉJÀ jointes : le 2e saut d'une route (`Clients.Pays -> Pays`) lit la colonne que le 1er a
  // ajoutée. Une jointure dont la table est illisible, ou dont la colonne de départ manque (sa propre route a échoué), est sautée et rendue dans
  // `failed` (par alias) : le reste s'applique, jamais un tableau de bord vide à cause d'une table. Chaque jointure est un LEFT JOIN sur `id`
  // (`blendRows`) : une ligne de départ pour une ligne d'arrivée, donc jamais un comptage multiplié.
  function applyJoins(primaryRows, joins, tableRows, columnsByTable) {
    let rows = primaryRows || [];
    const failed = [];
    (joins || []).forEach((join) => {
      const secondary = tableRows ? tableRows[join.table] : null;
      const first = rows[0];
      const missingKey = first && !Object.prototype.hasOwnProperty.call(first, join.primaryColumn);
      if (!Array.isArray(secondary) || missingKey) { failed.push(join.alias); return; }
      if (join.kind === 'children' || join.kind === 'list') {
        // Un résumé lit des colonnes précises de l'autre table : si l'une a disparu (renommée, supprimée) toutes les lignes se croiraient SANS ligne liée
        // (« 0 commande » pour tout le monde) — la jointure est sautée et dite, jamais un total faux sans erreur.
        const child = secondary[0];
        const lost = child && ([join.secondaryColumn].concat((join.measures || []).filter((m) => m.fn !== 'COUNT').map((m) => m.column)))
          .some((column) => !Object.prototype.hasOwnProperty.call(child, column));
        if (lost) { failed.push(join.alias); return; }
        rows = join.kind === 'list' ? aggregateListed(rows, secondary, join) : aggregateChildren(rows, secondary, join);
        return;
      }
      rows = blendRows(rows, secondary, join.primaryColumn, join.secondaryColumn, join.alias, columnsByTable ? columnsByTable[join.table] : null);
    });
    return { rows, failed };
  }

  return { blendRows, aggregateChildren, aggregateListed, listedRowIds, applyJoins };
});
