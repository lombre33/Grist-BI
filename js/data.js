/*
 * Fonctions pures d'agrégation et de filtrage. Aucune dépendance au DOM ni à l'API Grist :
 * testables directement sous Node (voir dev-tests/test-data.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.data = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Colonnes que Grist ajoute lui-même à toute table (jamais demandées via AddColumn côté widget) et
  // que `fetchTable()` renvoie donc mêlées aux vraies colonnes du document : `manualSort` (position
  // flottante utilisée pour le glisser-déposer manuel des lignes) est de celles-là. [DÉFAUT RÉEL,
  // confirmé en conditions réelles Grist — voir TEST_PROTOCOL.md #19] Sans ce filtre, `manualSort`
  // apparaissait dans les sélecteurs Dimension/Mesure/Filtre du formulaire d'ajout de tuile, et s'y
  // retrouvait même pré-sélectionnée par défaut (1re colonne de la liste). Le mock `grist-stub.js` ne
  // la simulait pas, donc aucun test ne l'exerçait avant.
  const GRIST_TECHNICAL_COLUMNS = new Set(['manualSort']);

  // Fonctions de js/data-tiles.js, js/data-cards.js et js/data-export.js (voir `api.extend`, tout en bas) : posées ici à leur chargement. Les
  // raccourcis qui suivent sont celles que le reste de ce fichier appelle par leur nom, résolues À L'APPEL.
  const tileFunctions = {};
  const isSmallMultiplesTile = (...args) => tileFunctions.isSmallMultiplesTile(...args);

  // Une colonne Grist réellement typée `Date`/`DateTime` renvoie sa valeur, via `fetchTable()`, en
  // nombre de secondes depuis l'epoch UTC (minuit pour `Date`) — PAS la chaîne ISO 'AAAA-MM-JJ' que
  // ce widget écrit lui-même via AddRecord (voir js/demo-data.js:deriveDateColumn) et que le reste du
  // code (parseDateValue, inferColumnKind dans main.js) suppose partout en entrée. Sans conversion,
  // une vraie colonne Date (comme `Date` de BI_StressTest, `{id:'Date', type:'Date'}` dans
  // js/demo-data.js:COLUMNS_LARGE) serait classée "nombre" par inferColumnKind au lieu de "date" —
  // cassant silencieusement le drill-down hiérarchique automatique (js/main.js:withDateHierarchies)
  // et le sélecteur de colonne date des mesures façon DAX. [Point relevé le 29/09/2026 en vérifiant
  // le format réel de l'API Grist après la livraison du drill-down — voir HYPOTHESES.md : la
  // campagne en conditions réelles du 19/09/2026 n'avait testé ni le format Date, ni le format
  // Reference, seulement le round-trip volumétrique/l'idempotence/l'export.] Cette conversion ne
  // s'applique QUE si l'appelant connaît le type réel de la colonne (voir `dateColumnIds` plus bas) —
  // sans lecture de `_grist_Tables_column`, ce widget n'a cette information que pour les colonnes de
  // sa PROPRE table de travail (voir grist-api.js:loadOrCreateTable), jamais pour une table
  // quelconque choisie via le sélecteur de table (voir loadTable) : ce cas reste un point ouvert,
  // documenté dans HYPOTHESES.md plutôt que traité par une heuristique fragile sur la seule valeur.
  function epochSecondsToIsoDate(seconds) {
    const utcDate = new Date(seconds * 1000);
    const yyyy = utcDate.getUTCFullYear();
    const mm = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(utcDate.getUTCDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  }

  // grist.docApi.fetchTable() renvoie un format colonnaire ({id:[...], ColA:[...], ...}) ;
  // grist.onRecords() renvoie déjà des objets-lignes. On garde ce convertisseur pour le premier cas
  // (utilisé par grist-api.js pour lire la table de config interne et la table de travail).
  // `dateColumnIds` (optionnel, tableau/Set d'id de colonnes) : voir epochSecondsToIsoDate ci-dessus —
  // seules ces colonnes voient leur valeur numérique convertie en chaîne ISO, jamais une conversion
  // globale par valeur (une vraie mesure numérique ne doit jamais être touchée).
  function tableToRows(table, dateColumnIds) {
    const keys = Object.keys(table || {}).filter((k) => k !== 'id' && !GRIST_TECHNICAL_COLUMNS.has(k));
    const dateKeys = dateColumnIds ? new Set(dateColumnIds) : null;
    const n = (table && table.id ? table.id.length : 0);
    const rows = [];
    for (let i = 0; i < n; i++) {
      const row = { id: table.id[i] };
      for (const k of keys) {
        const v = table[k][i];
        row[k] = (dateKeys && dateKeys.has(k) && typeof v === 'number' && Number.isFinite(v))
          ? epochSecondsToIsoDate(v)
          : v;
      }
      rows.push(row);
    }
    return rows;
  }

  // `filters`: [{column, value}, ...] appliqués en ET (une ligne doit matcher TOUS les filtres).
  // Au plus un filtre par colonne dans l'usage réel (voir state.js:toggleFilter) mais cette
  // fonction ne le suppose pas — elle applique simplement tout ce qu'on lui passe.
  //
  // Comparaison en chaîne (sameValue) plutôt que ===: `value` vient souvent d'un clic ECharts
  // (`params.name`), TOUJOURS une chaîne même pour une dimension numérique (ex. Annee=2025) — une
  // comparaison stricte contre le nombre 2025 de la ligne échouerait alors silencieusement et
  // filtrerait toutes les lignes (vécu en pratique avec le drill-down par Année, pas théorique).
  function sameValue(a, b) { return String(a) === String(b); }

  // Parse une date au format ISO 'AAAA-MM-JJ' (seul format utilisé par ce POC, voir
  // GristBI.demoData:isoDate) en timestamp minuit UTC, ou `null` si la valeur n'est pas une date
  // valide dans ce format — plutôt que de tenter `new Date(x)` sur n'importe quelle chaîne, ce qui
  // accepterait aussi des formats ambigus (MM/JJ/AAAA vs JJ/MM/AAAA) selon le moteur JS.
  function parseDateValue(value) {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
    const t = Date.parse(value + 'T00:00:00Z');
    return Number.isFinite(t) ? t : null;
  }

  const MS_PER_DAY = 24 * 60 * 60 * 1000;

  // Presets pour le filtre "dates relatives" (Roadmap Tier 1) : chacun calcule sa plage [début, fin]
  // en millisecondes à partir de `now` (paramètre plutôt que `Date.now()` en dur, pour rester
  // testable sous Node sans dépendre de l'horloge réelle). Bornes inclusives des deux côtés.
  const RELATIVE_DATE_PRESETS = {
    last7d: (now) => [now - 6 * MS_PER_DAY, now],
    last30d: (now) => [now - 29 * MS_PER_DAY, now],
    thisMonth: (now) => {
      const dateUtc = new Date(now);
      const start = Date.UTC(dateUtc.getUTCFullYear(), dateUtc.getUTCMonth(), 1);
      const end = Date.UTC(dateUtc.getUTCFullYear(), dateUtc.getUTCMonth() + 1, 0);
      return [start, end];
    },
    thisYear: (now) => {
      const yearDate = new Date(now);
      return [Date.UTC(yearDate.getUTCFullYear(), 0, 1), Date.UTC(yearDate.getUTCFullYear(), 11, 31)];
    },
    last12m: (now) => [now - 364 * MS_PER_DAY, now]
  };

  function relativeDateRange(preset, now) {
    const fn = RELATIVE_DATE_PRESETS[preset];
    return fn ? fn(now == null ? Date.now() : now) : null;
  }

  // Une ligne matche un filtre selon son `type` (par défaut 'eq', le comportement historique posé
  // par un clic ECharts — voir state.js:toggleFilter/drillInto). Chaque type ignore silencieusement
  // (ne matche jamais) une valeur qu'il ne sait pas interpréter (ex. 'range' sur une colonne texte)
  // plutôt que de lever une erreur — un mauvais choix de colonne dans le formulaire de filtre avancé
  // doit juste vider le résultat, pas casser le rendu du dashboard.
  function matchesFilter(rowValue, filter) {
    switch (filter.type) {
      case 'range': {
        // Une cellule vide n'est pas 0 (`Number(null)` et `Number('')` valent 0) : elle ne passe jamais une plage.
        if (rowValue == null || rowValue === '') return false;
        const num = Number(rowValue);
        if (!Number.isFinite(num)) return false;
        if (filter.min != null && num < filter.min) return false;
        // `maxExclusive` : borne haute EXCLUE (classe [a ; b[ d'un histogramme, voir histogramBins) — sans quoi une valeur
        // pile sur la borne appartiendrait aux deux classes voisines. Absent = borne incluse (filtres avancés).
        if (filter.max != null && (filter.maxExclusive ? num >= filter.max : num > filter.max)) return false;
        return true;
      }
      case 'dateRange': {
        const t = parseDateValue(rowValue);
        if (t == null) return false;
        if (filter.start && t < parseDateValue(filter.start)) return false;
        if (filter.end && t > parseDateValue(filter.end)) return false;
        return true;
      }
      case 'relativeDate': {
        const t = parseDateValue(rowValue);
        if (t == null) return false;
        const range = relativeDateRange(filter.preset, filter.now);
        return !!range && t >= range[0] && t <= range[1];
      }
      case 'contains':
        return String(rowValue).toLowerCase().includes(String(filter.query || '').toLowerCase());
      default: // 'eq'
        return sameValue(rowValue, filter.value);
    }
  }

  // Vrai si le filtre actif `filter` (croisé : égalité, ou plage posée par un histogramme) retient la valeur `value` d'une
  // catégorie : sert à estomper les catégories NON retenues. Pour l'égalité, c'est `sameValue` comme avant.
  function filterSelects(filter, value) {
    if (!filter) return false;
    return filter.type && filter.type !== 'eq' ? matchesFilter(value, filter) : sameValue(filter.value, value);
  }

  // --- Ligne de repère (`tile.refLine`) -------------------------------------------------------------
  // Un trait horizontal (vertical sur des barres horizontales) tracé à une valeur : la MOYENNE des valeurs affichées (`'average'`) ou un
  // objectif saisi (`'value'`, `tile.refValue`). Barres et courbe seulement (pas la tuile Barres en mode mesure temporelle : son axe est un
  // mois calculé, pas une catégorie), jamais deux lignes. Pur : le rendu (js/charts.js) ne fait que le tracer.
  const REF_LINE_KINDS = ['average', 'value'];
  function supportsRefLine(tile) {
    // Petits multiples : une ligne de repère est une valeur lue contre UN axe ; chaque panneau a le sien, le repère n'y est pas tracé.
    return !!tile && !isSmallMultiplesTile(tile) && ((tile.type === 'bar' && (!tile.measureMode || tile.measureMode === 'brut')) || tile.type === 'line');
  }
  // Nombre fini représenté par `v` (nombre ou chaîne numérique), sinon null — une cellule vide n'est jamais 0.
  function finiteOrNull(v) {
    if (v === null || v === undefined || v === '' || typeof v === 'boolean') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
  }
  // Genre de ligne réellement tracé pour cette tuile (`'average'`, `'value'` ou `''`) : une clé inconnue, un type qui n'en porte pas ou
  // un objectif sans nombre valide donnent `''`.
  function refLineKind(tile) {
    if (!supportsRefLine(tile)) return '';
    if (tile.refLine === 'average') return 'average';
    if (tile.refLine === 'value' && finiteOrNull(tile.refValue) !== null) return 'value';
    return '';
  }
  // Valeur où tracer la ligne, ou null : l'objectif saisi, ou la moyenne des `values` (les valeurs affichées, une par catégorie : cellules
  // vides ignorées, `BigInt` accepté). Aucune valeur affichée -> pas de moyenne, donc pas de ligne.
  function refLineValue(tile, values) {
    const kind = refLineKind(tile);
    if (kind === 'value') return finiteOrNull(tile.refValue);
    if (kind === 'average') {
      const nums = (values || []).map((v) => finiteOrNull(typeof v === 'bigint' ? Number(v) : v)).filter((n) => n !== null);
      return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
    }
    return null;
  }

  // Clic sur une case (carte de chaleur) : quels `toggleFilter(colonne, valeur)` appeler pour que les filtres de la LIGNE et de la
  // COLONNE soient posés ? Si cette case est déjà la sélection (les deux filtres d'égalité posés), les deux appels les retirent ;
  // sinon seulement ceux qui manquent — un clic sur une autre case de la même ligne ne doit pas lever le filtre de la ligne, ce
  // que feraient deux `toggleFilter` aveugles (le 2e clic sur « Nord » le retire). Un filtre de plage posé par un histogramme sur
  // la même colonne n'est pas une égalité : il est remplacé par `toggleFilter`.
  function cellFilterToggles(activeFilters, rowColumn, rowValue, colColumn, colValue) {
    const on = (column, value) => (activeFilters || []).some((f) => f.column === column && (f.type === undefined || f.type === 'eq') && sameValue(f.value, value));
    const rowOn = on(rowColumn, rowValue);
    const colOn = on(colColumn, colValue);
    const row = { column: rowColumn, value: String(rowValue) };
    const col = { column: colColumn, value: String(colValue) };
    if (rowOn && colOn) return [row, col];
    return [].concat(rowOn ? [] : [row], colOn ? [] : [col]);
  }

  function applyFilters(rows, filters) {
    if (!filters || !filters.length) return rows;
    return rows.filter((row) => filters.every((f) => matchesFilter(row[f.column], f)));
  }

  const AGGREGATORS = {
    sum: (values) => values.reduce((acc, v) => acc + (Number(v) || 0), 0),
    avg: (values) => (values.length ? AGGREGATORS.sum(values) / values.length : 0),
    count: (values) => values.length,
    min: (values) => (values.length ? Math.min.apply(null, values.map(Number)) : 0),
    max: (values) => (values.length ? Math.max.apply(null, values.map(Number)) : 0)
  };

  // Regroupe `rows` par `dimensionCol` et agrège `measureCol` avec `aggFn` ("sum"|"avg"|"count"|"min"|"max").
  function groupByAggregate(rows, dimensionCol, measureCol, aggFn) {
    const groups = new Map();
    for (const row of rows) {
      const key = row[dimensionCol];
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(row[measureCol]);
    }
    // Ordre de première apparition dans `rows` (celui du Map), PAS un tri alphabétique : pour une
    // dimension comme "Mois", trier "Avril" < "Janvier" < "Mai" casserait l'ordre chronologique.
    // L'appelant qui veut un ordre précis (chronologique, custom...) doit trier `rows` en amont.
    const aggregator = AGGREGATORS[aggFn] || AGGREGATORS.sum;
    return Array.from(groups.entries())
      .map(([key, values]) => ({ dimension: key, value: aggregator(values) }));
  }

  function aggregateSingle(rows, measureCol, aggFn) {
    const aggregator = AGGREGATORS[aggFn] || AGGREGATORS.sum;
    return aggregator(rows.map((r) => r[measureCol]));
  }

  // Fréquence des mots d'une colonne texte pour la tuile "Nuage de mots" — deux modes
  // (`tile.wordCloudSplit`, voir js/main.js) :
  //  - `splitCells` falsy (défaut) : une entrée par ligne, la cellule entière est UN mot (ex. une
  //    colonne Auteurs où chaque ligne porte déjà un seul nom) — strictement équivalent à
  //    `groupByAggregate(rows, column, measureCol, aggFn)`, exposé ici pour que l'appelant n'ait
  //    pas à choisir entre deux fonctions selon le mode de la tuile.
  //  - `splitCells` vrai : la cellule est découpée en plusieurs mots (ex. une colonne Keywords
  //    "génétique, cohorte, adolescent") et chaque mot obtenu compte pour lui-même, cumulé sur
  //    TOUTES les lignes. `measureCol`/`aggFn` sont ignorés dans ce mode : pondérer un mot
  //    individuel par une mesure portée par sa ligne n'aurait pas de sens univoque dès qu'une
  //    cellule contient plusieurs mots — seul le compte d'occurrences est utilisé. Comptage
  //    insensible à la casse (une cellule "Santé" et une cellule "santé" sont le même mot), la
  //    graphie affichée est celle de la première occurrence rencontrée. Pas d'ordre de première
  //    apparition imposé ici (contrairement à `groupByAggregate`) : le rendu nuage de mots trie par
  //    fréquence, pas par ordre d'apparition — à la charge de l'appelant.
  function wordFrequency(rows, column, splitCells, measureCol, aggFn) {
    if (!splitCells) return groupByAggregate(rows, column, measureCol, aggFn);
    const counts = new Map(); // mot en minuscule -> { label, count }
    for (const row of (rows || [])) {
      const raw = row[column];
      if (raw == null || raw === '') continue;
      const tokens = String(raw).split(/[^\p{L}\p{N}'-]+/u).filter((w) => w.length >= 2);
      for (const token of tokens) {
        const key = token.toLowerCase();
        const entry = counts.get(key);
        if (entry) entry.count += 1;
        else counts.set(key, { label: token, count: 1 });
      }
    }
    return Array.from(counts.values()).map((e) => ({ dimension: e.label, value: e.count }));
  }

  // Tableau croisé dynamique : regroupe `rows` par DEUX dimensions (`rowDim` en lignes, `colDim` en
  // colonnes) plutôt qu'une seule (voir groupByAggregate) et agrège `measureCol` à chaque
  // intersection. `rowKeys`/`colKeys` dans l'ordre de première apparition (même convention que
  // groupByAggregate/distinctColumnValues, pas alphabétique). `cells[i][j]` vaut `null` (pas un 0)
  // quand aucune ligne ne correspond à cette intersection précise — distinction importante pour un
  // agrégat comme "moyenne" ou "min", où 0 serait une vraie valeur alors que `null` veut dire
  // "aucune donnée". Les totaux de ligne/colonne/général sont calculés en agrégeant DIRECTEMENT
  // l'ensemble des lignes concernées (ignorant l'autre dimension), PAS en recombinant les valeurs
  // déjà agrégées des cellules affichées : recombiner fonctionnerait pour "somme" mais serait FAUX
  // pour "moyenne"/"min"/"max" (la moyenne des moyennes par colonne n'est pas la moyenne globale de
  // la ligne dès que les colonnes n'ont pas le même nombre de lignes).
  function pivotTable(rows, rowDim, colDim, measureCol, aggFn) {
    const aggregator = AGGREGATORS[aggFn] || AGGREGATORS.sum;
    const rowKeys = [];
    const rowKeysSeen = new Set();
    const colKeys = [];
    const colKeysSeen = new Set();
    const cellValues = new Map(); // `${rowKey}\u0000${colKey}` -> [measureValue, ...]
    const rowValues = new Map(); // rowKey -> [measureValue, ...] (toutes colonnes confondues)
    const colValues = new Map(); // colKey -> [measureValue, ...] (toutes lignes confondues)
    const allValues = [];
    for (const row of rows) {
      const rk = row[rowDim];
      const ck = row[colDim];
      const v = row[measureCol];
      if (!rowKeysSeen.has(rk)) { rowKeysSeen.add(rk); rowKeys.push(rk); }
      if (!colKeysSeen.has(ck)) { colKeysSeen.add(ck); colKeys.push(ck); }
      const cellKey = rk + '\u0000' + ck;
      if (!cellValues.has(cellKey)) cellValues.set(cellKey, []);
      cellValues.get(cellKey).push(v);
      if (!rowValues.has(rk)) rowValues.set(rk, []);
      rowValues.get(rk).push(v);
      if (!colValues.has(ck)) colValues.set(ck, []);
      colValues.get(ck).push(v);
      allValues.push(v);
    }
    const cells = rowKeys.map((rk) => colKeys.map((ck) => {
      const values = cellValues.get(rk + '\u0000' + ck);
      return values ? aggregator(values) : null;
    }));
    const rowTotals = rowKeys.map((rk) => aggregator(rowValues.get(rk)));
    const colTotals = colKeys.map((ck) => aggregator(colValues.get(ck)));
    const grandTotal = aggregator(allValues);
    return { rowKeys, colKeys, cells, rowTotals, colTotals, grandTotal };
  }

  // Valeurs distinctes (converties en chaîne) présentes dans `column`, dans l'ordre de première
  // apparition (même convention que groupByAggregate — pas de tri alphabétique, qui casserait un
  // ordre chronologique comme les mois). Sert à SUGGÉRER des valeurs dans la barre de filtres
  // avancés (voir js/main.js) : `null`/`undefined`/`''` ignorés (rien à suggérer), et un plafond
  // `max` pour rester utilisable même sur une colonne quasi unique (ex. Montant sur ~47 000 lignes)
  // sans construire une liste de dizaines de milliers d'entrées pour rien.
  function distinctColumnValues(rows, column, max) {
    const limit = max || 500;
    const seen = new Set();
    const out = [];
    for (const row of rows) {
      const v = row[column];
      if (v === null || v === undefined || v === '') continue;
      const s = String(v);
      if (seen.has(s)) continue;
      seen.add(s);
      out.push(s);
      if (out.length >= limit) break;
    }
    return out;
  }

  // Cœur de computeTrend, extrait pour être réutilisable sur un résultat de groupByAggregate déjà
  // obtenu PAR N'IMPORTE QUEL MOYEN (JS pur ci-dessous, ou DuckDB-WASM côté js/charts.js pour un
  // gros volume — voir computeGroupBy dans js/charts.js) : ne garde que les groupes dont la clé est
  // numérique (ex. Annee=2025/2026 ; une dimension texte comme "Mois" est ignorée plutôt que de
  // produire un delta absurde), et compare les deux plus grandes clés numériques trouvées. Retourne
  // null si la comparaison n'a pas de sens ici (moins de 2 groupes numériques présents - ex. déjà
  // filtré sur une seule période - ou groupe précédent nul).
  function trendFromGroups(groups) {
    const numericGroups = groups
      .map((g) => ({ key: Number(g.dimension), value: g.value }))
      .filter((g) => Number.isFinite(g.key))
      .sort((a, b) => b.key - a.key);
    if (numericGroups.length < 2) return null;
    const [latest, previous] = numericGroups;
    if (!previous.value) return null; // évite une division par zéro / un delta infini
    return {
      latestKey: latest.key,
      previousKey: previous.key,
      deltaPct: ((latest.value - previous.value) / previous.value) * 100
    };
  }

  // Tendance d'une carte KPI vs la période précédente : regroupe `rows` par `trendDimension` en JS
  // pur (voir trendFromGroups ci-dessus pour la logique de comparaison elle-même, partagée avec le
  // chemin DuckDB de js/charts.js pour un gros volume).
  function computeTrend(rows, trendDimension, measureCol, aggFn) {
    if (!trendDimension) return null;
    return trendFromGroups(groupByAggregate(rows, trendDimension, measureCol, aggFn));
  }

  // Libellé d'axe pour une période 'AAAA-MM-JJ' renvoyée par
  // GristBI.duckdbEngine.timeSeriesMeasures (toujours le 1er du mois, voir sa doc) : 'AAAA-MM'
  // seulement, format non ambigu/triable, sans dépendre d'une table de noms de mois localisés.
  function periodLabel(period) {
    return typeof period === 'string' ? period.slice(0, 7) : String(period);
  }

  // Transforme le résultat de GristBI.duckdbEngine.timeSeriesMeasures en catégories/séries
  // affichables, selon le mode choisi pour la tuile ('cumulative'/'ytd'/'yoy'). Pure (aucune
  // dépendance ECharts) pour rester testable sous Node comme le reste de ce module — charts.js ne
  // fait plus que mapper `series` sur des séries ECharts. 'yoy' (comparaison N-1) est la seule à
  // produire 2 séries ; `previousYear` peut contenir des `null` (pas de données l'année précédente
  // pour ce mois, voir timeSeriesMeasures) — laissés tels quels, ECharts affiche un trou plutôt
  // qu'un zéro trompeur.
  function measureSeriesForTile(measureMode, timeSeries) {
    const categories = timeSeries.map((r) => periodLabel(r.period));
    if (measureMode === 'ytd') {
      return { categories, series: [{ label: 'Cumul annuel (YTD)', data: timeSeries.map((r) => r.ytd) }] };
    }
    if (measureMode === 'yoy') {
      return {
        categories,
        series: [
          { label: 'Valeur', data: timeSeries.map((r) => r.value) },
          { label: 'N-1', data: timeSeries.map((r) => r.previousYear) }
        ]
      };
    }
    return { categories, series: [{ label: 'Cumul', data: timeSeries.map((r) => r.cumulative) }] }; // 'cumulative' par défaut
  }

  // Décompose un agrégat (même forme que groupByAggregate : [{dimension, value}, ...], DÉJÀ dans
  // l'ordre voulu — jamais retrié ici, voir piège n°14 CLAUDE.md §7) en 3 séries empilables pour
  // simuler une tuile "waterfall" avec 2 séries de barres ECharts (aucune série native pour ce
  // type, voir ROADMAP.md) : `base` (la partie du cumul déjà atteinte avant cette catégorie,
  // invisible à l'écran), `rise` (hauteur visible pour une valeur positive) et `fall` (hauteur
  // visible, toujours positive, pour une valeur négative — la couleur distingue hausse/baisse, pas
  // le signe de la donnée empilée). Pure/synchrone, testable sous Node (voir js/charts.js pour le
  // câblage ECharts, DOM-dépendant lui).
  function waterfallSeries(agg) {
    let running = 0;
    const base = [];
    const rise = [];
    const fall = [];
    agg.forEach((d) => {
      const start = running;
      const end = running + d.value;
      base.push(Math.min(start, end));
      rise.push(d.value >= 0 ? d.value : 0);
      fall.push(d.value < 0 ? -d.value : 0);
      running = end;
    });
    return { base, rise, fall };
  }

  // Tri d'AFFICHAGE optionnel d'un agrégat (`tile.sortMode`, voir js/main.js:updateFormFieldsForType),
  // pour les seuls types dont l'ordre des catégories n'a pas de sens propre : Barres (hors mode
  // mesure temporelle, dont l'axe est un mois calculé), Courbe/Aire, Camembert et Entonnoir. Jamais pour
  // Cascade (l'ordre EST le sens du cumul), Treemap, Radar ni Nuage de mots.
  // `groupByAggregate` garde son contrat (ordre d'apparition, piège n°14 CLAUDE.md §7) : le tri est
  // une étape SÉPARÉE appliquée après, jamais fusionnée dedans, et sans `sortMode` (ou avec une
  // valeur inconnue, ex. une tuile sauvegardée par une version future) l'agrégat revient inchangé.
  // Partagée par le rendu (js/charts.js) et l'export Excel (tileExportSheet) : ce qui est exporté
  // doit rester dans l'ordre affiché à l'écran.
  const SORT_MODES = ['value-desc', 'value-asc', 'label'];
  // Entonnoir : `sort: 'none'` côté ECharts (js/charts.js), c'est ce tri-ci qui décide de l'ordre des
  // étapes — « Ordre des données » reste donc possible pour un parcours dont les étapes sont déjà
  // rangées dans la table (Visite, Inscription, Achat).
  const SORTABLE_TILE_TYPES = ['bar', 'line', 'pie', 'funnel', 'combo', 'sunburst'];

  function isSortableTile(tile) {
    if (!tile || SORTABLE_TILE_TYPES.indexOf(tile.type) === -1) return false;
    // Pareto : l'ordre est celui de la méthode (du plus grand au plus petit), jamais un réglage.
    if (tile.type === 'combo' && tile.comboMode === 'pareto') return false;
    return !(tile.type === 'bar' && tile.measureMode && tile.measureMode !== 'brut');
  }

  function compareLabels(a, b) {
    if (typeof a === 'number' && typeof b === 'number' && !Number.isNaN(a) && !Number.isNaN(b)) return a - b;
    // `numeric: true` : "2" avant "10", "T2" avant "T10" ; `sensitivity: 'base'` ignore casse/accents.
    return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  }

  function sortGroups(agg, mode) {
    if (SORT_MODES.indexOf(mode) === -1) return agg;
    const copy = agg.slice(); // jamais de tri en place : `agg` peut être réutilisé tel quel ailleurs
    if (mode === 'label') return copy.sort((x, y) => compareLabels(x.dimension, y.dimension));
    const direction = mode === 'value-desc' ? -1 : 1;
    const isMissing = (v) => v == null || Number.isNaN(v);
    return copy.sort((x, y) => {
      // Valeur absente (min/max sur un groupe sans valeur numérique) toujours en dernier, quel que
      // soit le sens du tri : ni "la plus grande" ni "la plus petite", juste sans valeur à comparer.
      if (isMissing(x.value) || isMissing(y.value)) return (isMissing(x.value) ? 1 : 0) - (isMissing(y.value) ? 1 : 0);
      return direction * (x.value - y.value);
    });
  }

  // --- Séries multiples (`tile.seriesColumn`, barres/courbe/aire) --------------------------------
  // Une série par valeur distincte de la colonne « Séries », sur le même axe des catégories
  // (`tile.dimension`). Trois étapes pures, séparées pour que le rendu puisse faire passer CHAQUE
  // série par DuckDB (js/charts.js:computeSeriesGroups) sans que ce fichier ne connaisse le moteur :
  // `splitBySeries` (une série par valeur, ordre de première apparition — piège n°14), puis un
  // `groupByAggregate` par série (JS ou DuckDB), puis `assembleSeries` qui aligne les séries sur les
  // catégories. La colonne « Séries » ne concerne que les barres (hors mode mesure temporelle) et la
  // courbe/aire : le camembert, le treemap, l'entonnoir… n'ont qu'UNE série par nature.
  function isSeriesTile(tile) {
    if (!tile || !tile.seriesColumn) return false;
    if (tile.type === 'line') return true;
    return tile.type === 'bar' && !(tile.measureMode && tile.measureMode !== 'brut');
  }

  // --- Bulles : le nuage de points + une 3e mesure (taille) et une colonne de couleur (`type: 'scatter'`) ---------------------
  // Un nuage de points a déjà un point par valeur de la dimension (X = `measure`, Y = `measureY`, même agrégat `aggFn`). Deux
  // options en font un graphique à bulles : `tile.measureSize` (+ `tile.aggFnSize`, écrit seulement s'il diffère de `aggFn`) =
  // l'AIRE de la bulle ; `tile.seriesColumn` = une couleur (et une entrée de légende) par valeur de cette colonne. Les deux sont
  // indépendantes. Sans elles, la tuile reste EXACTEMENT le nuage de points d'avant.
  function isBubbleTile(tile) { return !!tile && tile.type === 'scatter' && !!tile.measureSize; }
  function isColorSplitTile(tile) { return !!tile && tile.type === 'scatter' && !!tile.seriesColumn; }

  // Points d'un nuage de points ou de bulles : `[{dimension, x, y, size}]`, un par groupe de `groupsX`. Les deux autres mesures sont
  // alignées PAR NOM (`String`, jamais par position ni par clé brute : DuckDB rend une dimension entière en BigInt, le JS en nombre).
  // Une mesure sans valeur pour ce groupe vaut `null`, jamais 0 (un trou n'est pas un zéro) ; `size` reste `undefined` sans mesure de
  // taille. Un point sans X ou sans Y ne peut pas se placer : il est écarté (`skipped` les compte).
  function bubblePoints(groupsX, groupsY, groupsSize) {
    const keyOf = (v) => (v === null || v === undefined ? '\u0000' : String(v));
    const byName = (groups) => new Map((groups || []).map((d) => [keyOf(d.dimension), d.value]));
    const yBy = byName(groupsY);
    const sizeBy = groupsSize ? byName(groupsSize) : null;
    const finite = (v) => (typeof v === 'bigint' ? Number(v) : v);
    const points = [];
    let skipped = 0;
    (groupsX || []).forEach((d) => {
      const x = finite(d.value);
      const yRaw = yBy.has(keyOf(d.dimension)) ? yBy.get(keyOf(d.dimension)) : null;
      const y = finite(yRaw);
      if (!Number.isFinite(x) || !Number.isFinite(y)) { skipped++; return; }
      const point = { dimension: d.dimension, x, y };
      if (sizeBy) {
        const raw = sizeBy.has(keyOf(d.dimension)) ? finite(sizeBy.get(keyOf(d.dimension))) : null;
        point.size = Number.isFinite(raw) ? raw : null;
      }
      points.push(point);
    });
    return { points, skipped };
  }

  // Diamètres en pixels pour des valeurs de taille : l'AIRE est proportionnelle à la valeur (diamètre ~ racine carrée, jamais
  // proportionnel au diamètre qui exagérerait les écarts), la plus grande valeur prenant `maxDiameter`, avec un plancher
  // `minDiameter` pour qu'une petite bulle reste visible. Une taille nulle, négative ou absente n'a pas d'aire : `null` (pas de
  // bulle) plutôt qu'un petit disque qui affirmerait « un peu ». `bigint` accepté. L'échelle est partagée par TOUTES les séries.
  function bubbleDiameters(sizes, maxDiameter, minDiameter) {
    const list = (sizes || []).map((v) => { const n = typeof v === 'bigint' ? Number(v) : v; return Number.isFinite(n) && n > 0 ? n : null; });
    const top = list.reduce((m, v) => (v !== null && v > m ? v : m), 0);
    const maxD = Number.isFinite(maxDiameter) && maxDiameter > 0 ? maxDiameter : 40;
    const minD = Math.min(maxD, Number.isFinite(minDiameter) && minDiameter >= 0 ? minDiameter : 6);
    return list.map((v) => (v === null || !(top > 0) ? null : Math.max(minD, maxD * Math.sqrt(v / top))));
  }

  // --- Combo barres + courbe (`type: 'combo'`, double axe) ---------------------------------------
  // Deux lectures d'une même catégorie : des barres (axe de gauche, `measure`/`aggFn`) et une courbe (axe de
  // droite). Deux modes :
  //   - 'measure' (défaut) : la courbe est une AUTRE mesure (`measureY`, `aggFnY`, par défaut l'agrégat des
  //     barres), p. ex. le montant en barres et le nombre de commandes en courbe ;
  //   - 'pareto' : barres triées du plus grand au plus petit, courbe = part CUMULÉE du total en % (0 à 100),
  //     qui répond à « quelles catégories font 80 % du total ? ». Pas de seconde mesure.
  // Fonctions pures : le rendu (js/charts.js) y passe des groupes obtenus par JS ou par DuckDB.
  function comboModeOf(tile) {
    return tile && tile.comboMode === 'pareto' ? 'pareto' : 'measure';
  }

  // `groups` = [{dimension, value}] dans l'ordre d'apparition. Rend les groupes TRIÉS par valeur décroissante
  // (copie, jamais en place) et la part cumulée de chacun en % du total. Une valeur négative ou absente compte
  // pour 0 : une part de total n'a de sens que pour des quantités positives. Total nul -> parts à 0, jamais NaN.
  // Le dernier point vaut 100 exactement (sinon 99,99999999999999 s'afficherait « 100,0 % » sans l'être).
  function paretoSeries(groups) {
    const sorted = sortGroups(groups || [], 'value-desc');
    const part = (d) => { const v = Number(d.value); return Number.isFinite(v) && v > 0 ? v : 0; };
    const total = sorted.reduce((sum, d) => sum + part(d), 0);
    let running = 0;
    const cumulative = sorted.map((d, i) => {
      running += part(d);
      if (!(total > 0)) return 0;
      return i === sorted.length - 1 ? 100 : (running * 100) / total;
    });
    return { groups: sorted, cumulative, total };
  }

  // Aligne la courbe sur les barres PAR NOM de catégorie (jamais par position : les deux agrégations peuvent ne
  // pas couvrir les mêmes catégories — DuckDB rend aussi des BigInt, d'où `String`). Rend ce que le rendu et
  // l'export affichent : `categories`, `bars`, `line` (null là où la courbe n'a pas de valeur : trou, jamais 0).
  function comboSeries(tile, groups, groupsY) {
    if (comboModeOf(tile) === 'pareto') {
      const p = paretoSeries(groups);
      return { mode: 'pareto', categories: p.groups.map((d) => d.dimension), bars: p.groups.map((d) => d.value), line: p.cumulative, total: p.total };
    }
    const byName = new Map((groupsY || []).map((d) => [String(d.dimension), d.value]));
    return {
      mode: 'measure',
      categories: groups.map((d) => d.dimension),
      bars: groups.map((d) => d.value),
      line: groups.map((d) => (byName.has(String(d.dimension)) ? byName.get(String(d.dimension)) : null)),
      total: null
    };
  }

  // --- Palettes de couleurs (`tile.palette`) -----------------------------------------------------
  // Six palettes au choix par tuile ; `standard` est la palette historique du tableau de bord (elle ne
  // change JAMAIS : une tuile sans `palette` doit rester identique). Toutes ont été passées au
  // validateur de la skill dataviz du projet, surface #fcfcfb ET #ffffff (HYPOTHESES.md) :
  //   - `standard` : 8 teintes catégorielles, CVD ΔE 9,1 entre voisines (cible >= 8) ;
  //   - `okabe`    : Okabe-Ito (conçue pour le daltonisme), 6 teintes DANS la bande de luminosité
  //     (le jaune et le noir de la palette d'origine en sortent), CVD ΔE 9,6 entre voisines ;
  //   - `blue`/`orange`/`green`/`gray` : dégradés d'UNE teinte, 7 pas du FONCÉ au CLAIR (la 1re
  //     série, ou l'unique couleur d'une barre simple, est la plus lisible), écart de luminosité
  //     >= 0,06 entre pas voisins, pas le plus clair >= 2:1 sur la surface. Pour des catégories
  //     ORDONNÉES (étapes, tranches d'âge, paliers) — pas pour des séries sans ordre.
  // Tableau trop court pour le nombre de séries/parts : ECharts reprend au début (js/advice.js le dit).
  const PALETTES = {
    standard: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948'],
    okabe: ['#0072b2', '#d55e00', '#009e73', '#e69f00', '#cc79a7', '#56b4e9'],
    blue: ['#002f63', '#004285', '#0856a6', '#236cc1', '#3f83d7', '#5d9be9', '#7db2f6'],
    orange: ['#511f00', '#6e2e01', '#8d3e03', '#ae4d05', '#d05e07', '#e47a3e', '#f49867'],
    green: ['#003c17', '#025222', '#04692e', '#04813a', '#2b974e', '#51ac69', '#75c186'],
    gray: ['#303030', '#434343', '#575757', '#6c6c6c', '#828282', '#989898', '#afafaf']
  };
  const PALETTE_KEYS = Object.keys(PALETTES);
  // Une clé inconnue (config d'une version future, tuile importée) retombe sur `standard` : jamais de
  // tuile sans couleur. `hasOwnProperty` : une clé comme « constructor » n'est pas une palette.
  function paletteColors(key) {
    return Object.prototype.hasOwnProperty.call(PALETTES, key) ? PALETTES[key] : PALETTES.standard;
  }
  // Types dont les couleurs viennent de la palette. Hors liste : la cascade (vert = hausse, rouge =
  // baisse : un sens, pas une identité), le KPI et le tableau croisé (aucune couleur de série).
  const PALETTE_TILE_TYPES = ['bar', 'line', 'pie', 'funnel', 'treemap', 'scatter', 'radar', 'gauge', 'wordcloud', 'combo', 'histogram', 'heatmap', 'box', 'sankey', 'calendar', 'gantt', 'sunburst'];
  function supportsPalette(tile) {
    if (!tile) return false;
    // Tableau croisé : une palette n'a de sens que si ses cellules sont colorées (`pivotHeat`).
    if (tile.type === 'pivot') return !!tile.pivotHeat;
    return PALETTE_TILE_TYPES.indexOf(tile.type) !== -1;
  }



  // Types qui AFFICHENT une valeur numérique (donc concernés par `tile.numberFormat`, voir js/format.js) :
  // tout type de tuile nouveau qui montre un nombre s'ajoute ici, pour que le champ « Format des nombres »
  // du panneau apparaisse. Le nuage de mots n'y est que pour la valeur de son infobulle ; la table plate l'applique à chacune de ses colonnes numériques (`format.cellNumber`).
  const NUMBER_FORMAT_TILE_TYPES = ['kpi', 'gauge', 'bar', 'line', 'pie', 'funnel', 'treemap', 'waterfall', 'radar', 'scatter', 'pivot', 'wordcloud', 'table', 'progress', 'combo', 'histogram', 'heatmap', 'box', 'sankey', 'calendar', 'sunburst'];
  function supportsNumberFormat(tile) {
    return !!tile && NUMBER_FORMAT_TILE_TYPES.indexOf(tile.type) !== -1;
  }

  // Empilé (`tile.stacked`) : séries superposées au lieu de côte à côte. Seulement avec une colonne
  // Séries, et pour les barres ou l'AIRE (courbe + `areaFill`) : une courbe sans remplissage empilée
  // serait une courbe cumulée — un autre graphique, que personne ne lit comme tel.
  function isStackedTile(tile) {
    if (!tile || !tile.stacked || !isSeriesTile(tile) || isSmallMultiplesTile(tile)) return false; // petits multiples : une série par panneau, rien à empiler
    return tile.type === 'bar' || (tile.type === 'line' && !!tile.areaFill);
  }

  // 100 % empilé (`tile.stackPercent`, en plus de `stacked`) : chaque catégorie ramenée à ses parts (en %), pour comparer la COMPOSITION
  // plutôt que la hauteur. Une catégorie dont le total n'est pas positif n'a aucune part (`null`, jamais un 0 % trompeur) ; une cellule
  // absente reste `null`. Des valeurs négatives dans une pile n'ont pas de part lisible : le conseil (js/advice.js) le dit.
  function isStackedPercentTile(tile) { return isStackedTile(tile) && !!tile.stackPercent; }
  // Parts en % de `values` (une catégorie, une valeur par série).
  function shareOfTotal(values) {
    const nums = (values || []).map((v) => finiteOrNull(typeof v === 'bigint' ? Number(v) : v));
    const total = nums.reduce((a, v) => a + (v === null ? 0 : v), 0);
    return nums.map((v) => ((v === null || !(total > 0)) ? null : (v / total) * 100));
  }
  // Même chose pour tout le graphique : `seriesValues[s][c]` -> `parts[s][c]` (chaque colonne `c` somme à 100 quand elle a un total positif).
  function stackShares(seriesValues) {
    const list = seriesValues || [];
    const nCat = list.reduce((m, v) => Math.max(m, (v || []).length), 0);
    const out = list.map(() => new Array(nCat).fill(null));
    for (let catIndex = 0; catIndex < nCat; catIndex++) shareOfTotal(list.map((v) => (v || [])[catIndex])).forEach((x, s) => { out[s][catIndex] = x; });
    return out;
  }

  // Tracé de la courbe (`tile.lineShape`) : droit (absent), lissé ou en escalier. Courbe/aire seulement. Un lissage dessine des valeurs
  // qui n'existent pas entre deux points (il peut passer sous zéro) : à réserver aux tendances ; l'escalier dit « valable jusqu'au suivant ».
  const LINE_SHAPES = ['smooth', 'step'];
  function lineShapeOf(tile) {
    return tile && tile.type === 'line' && LINE_SHAPES.indexOf(tile.lineShape) !== -1 ? tile.lineShape : '';
  }
  // Étiquettes de valeur (`tile.valueLabels`) : barres (hors mode mesure temporelle) et courbe, comme la ligne de repère.
  function supportsValueLabels(tile) { return supportsRefLine(tile); }

  // libellé affiché (la valeur en texte, ou `emptyLabel` pour une cellule vide).
  function splitBySeries(rows, seriesColumn, emptyLabel) {
    const bySeries = new Map();
    for (const row of rows) {
      const key = row[seriesColumn];
      if (!bySeries.has(key)) bySeries.set(key, []);
      bySeries.get(key).push(row);
    }
    return Array.from(bySeries.entries()).map(([key, groupRows]) => ({
      key,
      name: (key === null || key === undefined || key === '') ? (emptyLabel || '(vide)') : String(key),
      rows: groupRows
    }));
  }

  // Aligne les séries sur `categories` (les valeurs de la dimension, DÉJÀ dans l'ordre d'apparition
  // des lignes) : `perSeries` = `[{ name, groups }]` où `groups` est un `groupByAggregate` de CETTE
  // série. Une catégorie absente d'une série vaut `null` (un trou, jamais 0 : ce n'est pas la même
  // information). `sortMode` (même vocabulaire que sortGroups) trie les catégories sur le TOTAL de
  // leurs valeurs toutes séries confondues — pour une moyenne, c'est la somme des moyennes, un simple
  // critère d'ordre et non une valeur affichée. Rend `{ categories, series: [{ name, values }] }`.
  function assembleSeries(categories, perSeries, sortMode) {
    // Clés comparées en TEXTE (même règle que sameValue, piège n°7) : les catégories viennent du
    // groupement de TOUTES les lignes, les séries de celui de leurs lignes seules — or l'un peut passer
    // par DuckDB-WASM (au-delà du seuil de js/charts-core.js, relevé pour les essais seulement) et l'autre par le JS pur, et
    // DuckDB rend une dimension entière (une année) en BigInt (2022n) là où le JS rend 2022 : un `Map`
    // comparant 2022n et 2022 ne les confond jamais, et toute la série tombait à « pas de valeur » (une
    // aire empilée par année plate à 0 sur un tableau de plus de 5 000 lignes). Un `null` garde sa
    // propre clé, jamais celle de la chaîne « null ».
    const keyOf = (v) => (v === null || v === undefined ? '\u0000' : String(v));
    const lookups = perSeries.map((s) => new Map(s.groups.map((g) => [keyOf(g.dimension), g.value])));
    let order = categories.map((_, i) => i);
    if (SORT_MODES.indexOf(sortMode) !== -1) {
      const totals = categories.map((category, index) => ({
        dimension: category,
        index,
        value: lookups.reduce((sum, lookup) => {
          const v = lookup.get(keyOf(category));
          return Number.isFinite(v) ? sum + v : sum;
        }, 0)
      }));
      order = sortGroups(totals, sortMode).map((g) => g.index);
    }
    return {
      categories: order.map((i) => categories[i]),
      series: perSeries.map((s, j) => ({
        name: s.name,
        values: order.map((i) => (lookups[j].has(keyOf(categories[i])) ? lookups[j].get(keyOf(categories[i])) : null))
      }))
    };
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // Niveaux de drill-down d'une tuile, au-delà de sa dimension racine (`tile.dimension`) : jusqu'à
  // 2 niveaux supplémentaires (`tile.drillDimensions`). Compatible avec l'ancien format à un seul
  // niveau (`tile.drillDimension`, une chaîne) pour ne pas faire disparaître silencieusement le
  // drill-down d'une tuile déjà sauvegardée par une version antérieure du widget.
  function tileDrillLevels(tile) {
    if (Array.isArray(tile.drillDimensions) && tile.drillDimensions.length) return tile.drillDimensions;
    if (tile.drillDimension) return [tile.drillDimension];
    return [];
  }

  // Dimension actuellement affichée par une tuile bar/pie/treemap/scatter : sa dimension racine si
  // `drillPath` est vide, sinon le niveau correspondant à la profondeur atteinte (voir
  // state.js:drillInto/drillUp). Partagée entre le rendu (charts.js) et l'export Excel
  // (buildWorkbookSheets ci-dessous) : les deux doivent afficher/exporter le même niveau de détail.
  function currentDimension(tile, drillPath) {
    if (!drillPath || !drillPath.length) return tile.dimension;
    const levels = tileDrillLevels(tile);
    return levels[drillPath.length - 1] || tile.dimension;
  }

  // Lignes visibles pour `tile` compte tenu de l'état interactif courant : filtres croisés posés
  // par les AUTRES tuiles (`tile` reste non filtrée sur SON PROPRE filtre pour rester cliquable sur
  // tous ses segments, voir charts.js), filtres avancés (s'appliquent à toutes les tuiles sans
  // exception), et son propre chemin de drill-down. Seule source de vérité pour cette composition de
  // filtres, réutilisée par charts.js (rendu) ET l'export Excel (buildWorkbookSheets) : ce que
  // l'utilisateur exporte doit correspondre exactement à ce qu'il voit à l'écran.
  function rowsForTile(tile, state) {
    const view = stateForTile(tile, state);
    const filtersFromOtherTiles = view.activeFilters.filter((f) => f.sourceTileId !== tile.id);
    const drillPath = (view.drillIns && view.drillIns[tile.id]) || [];
    return applyFilters(view.rows, filtersFromOtherTiles.concat(view.advancedFilters || []).concat(drillPath));
  }

  // ---- Une tuile, sa table (lot 2 de « colonnes de toutes les tables », 26/11/2026) -------------------------------
  // Une tuile lit par défaut la table de travail du rapport (`state.rows`, jointures comprises) ; avec `tile.table` elle lit une AUTRE table
  // du document (`state.tableRows[table]`, lue à la demande par js/main-session.js). Un rapport d'avant ce lot n'a aucun `tile.table` : rien ne
  // change pour lui, et `stateForTile` rend alors l'état LUI-MÊME (même référence, aucune copie).
  const isTableName = (v) => typeof v === 'string' && v !== '' && v.length <= 160 && !/[\u0000-\u001f\u007f]/.test(v);

  // La table lue par `tile` : '' pour la table de travail (pas de `table`, ou la même que celle du rapport), sinon le nom de l'autre table.
  function tileTable(tile, state) {
    const table = tile && isTableName(tile.table) ? tile.table : '';
    return table !== ((state && state.workingTable) || '') ? table : '';
  }

  // La table qu'un filtre restreint : même règle que pour une tuile (le champ `table` n'existe que pour une autre table que celle de travail).
  function filterTable(filter, state) {
    const table = filter && isTableName(filter.table) ? filter.table : '';
    return table !== ((state && state.workingTable) || '') ? table : '';
  }

  // Les lignes d'une table : celles de la table de travail pour '', sinon celles qu'on a lues. `loading` = pas encore lue, `failed` = illisible.
  function tableRowsStatus(state, table) {
    if (!table) return 'ready';
    const rows = state.tableRows && Object.prototype.hasOwnProperty.call(state.tableRows, table) ? state.tableRows[table] : undefined;
    if (Array.isArray(rows)) return 'ready';
    return rows === null ? 'failed' : 'loading';
  }

  // L'état tel que le voit UNE tuile : ses lignes (celles de SA table) et seulement les filtres de cette table. Un filtre posé sur les ventes ne touche
  // jamais une tuile des RH, même si les deux tables ont une colonne `Region` : ce serait filtrer une table par le choix fait sur une autre. Une table pas
  // encore lue ou illisible donne zéro ligne (la tuile le dit par son badge). Idempotente : appliquée à une vue, elle rend la même vue.
  function stateForTile(tile, state) {
    if (state.__tileView === tile.id) return state;
    const table = tileTable(tile, state);
    const filters = state.activeFilters || [];
    const advanced = state.advancedFilters || [];
    const mixed = filters.some((f) => filterTable(f, state)) || advanced.some((f) => filterTable(f, state));
    if (!table && !mixed) return state;
    const rows = table ? (tableRowsStatus(state, table) === 'ready' ? state.tableRows[table] : []) : state.rows;
    return Object.assign({}, state, {
      rows,
      activeFilters: filters.filter((f) => filterTable(f, state) === table),
      advancedFilters: advanced.filter((f) => filterTable(f, state) === table),
      __tileView: tile.id
    });
  }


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
      rows = blendRows(rows, secondary, join.primaryColumn, join.secondaryColumn, join.alias, columnsByTable ? columnsByTable[join.table] : null);
    });
    return { rows, failed };
  }

  // Drill-down hiérarchique automatique (ROADMAP.md Tier 2) : dérive Année/Trimestre/Mois à partir
  // d'UNE colonne Date déjà présente dans les lignes (`dateColumn`, format AAAA-MM-JJ, voir
  // `parseDateValue`). Le niveau "Jour" n'est PAS dérivé séparément — la colonne Date d'origine
  // (déjà une chaîne unique par jour) sert elle-même de dernier niveau, voir js/main.js
  // (suggestion de hiérarchie sur le formulaire de tuile, jamais silencieuse : ROADMAP.md dit
  // explicitement "reste une suggestion à confirmer").
  //
  // Trimestre/Mois en `T1`.."T4"/`01`.."12", SANS préfixer l'année : une fois drillé dans une Année
  // donnée, `GristBI.data.rowsForTile` a déjà filtré les lignes sur cette année (chaque niveau du
  // chemin de drill s'applique en filtre AND, voir `rowsForTile`/`drillInto` dans js/state.js) —
  // `T1`/`01` restent donc sans ambiguïté au niveau où ils sont group-by, pas besoin d'un préfixe
  // qui alourdirait l'affichage.
  //
  // Colonnes dérivées TOUJOURS EN PLUS de `dateColumn` (jamais un remplacement), nommées
  // `${dateColumn}.Annee`/`.Trimestre`/`.Mois` (même convention de préfixe que `blendRows` pour les
  // colonnes secondaires) : une ligne dont `dateColumn` ne parse pas comme date reçoit `null` pour
  // les 3, jamais une clé absente (même raison que `blendRows` : `availableColumns()`, js/main.js,
  // ne lit que `rows[0]` pour peupler les sélecteurs de colonne).
  //
  // Pas de niveau "Pays > Région > Ville" ou autre hiérarchie non temporelle : ROADMAP.md le dit
  // explicitement non fiable sans un type Grist dédié, contrairement à une colonne Date — resterait
  // une pure suggestion de nom de colonne à deviner, hors périmètre de ce premier jet.
  function deriveDateHierarchyColumns(rows, dateColumn) {
    const anneeKey = `${dateColumn}.Annee`;
    const trimestreKey = `${dateColumn}.Trimestre`;
    const moisKey = `${dateColumn}.Mois`;
    return (rows || []).map((row) => {
      const ms = parseDateValue(row[dateColumn]);
      if (ms == null) return Object.assign({}, row, { [anneeKey]: null, [trimestreKey]: null, [moisKey]: null });
      const rowDate = new Date(ms);
      const month = rowDate.getUTCMonth(); // 0-11
      return Object.assign({}, row, {
        [anneeKey]: rowDate.getUTCFullYear(),
        [trimestreKey]: `T${Math.floor(month / 3) + 1}`,
        [moisKey]: String(month + 1).padStart(2, '0')
      });
    });
  }

  // Commentaires d'une tuile donnée (comparaison sur `TileId`, pas `TableId` : les id de tuile
  // sont déjà globalement uniques dans ce widget — voir `Date.now()`+aléatoire en js/main.js —
  // donc pas besoin de connaître la table de travail courante pour filtrer). Triés du plus ancien
  // au plus récent : `fetchTable` ne garantit pas de renvoyer les lignes dans l'ordre d'insertion
  // (même prudence que pour `groupByAggregate`, voir CLAUDE.md §7 piège n°14) — `CreatedAt` est un
  // ISO 8601, donc comparable directement en chaîne.
  function commentsForTile(comments, tileId) {
    return (comments || [])
      .filter((c) => c.TileId === tileId)
      .slice()
      .sort((a, b) => (a.CreatedAt < b.CreatedAt ? -1 : a.CreatedAt > b.CreatedAt ? 1 : 0));
  }

  // Consigne GFS 012 : une fois « Partager » activé sur `BI_Dashboard_Config` (la table que le
  // manifeste de ce widget déclare comme ses « fichiers »), Grist refuse l'`UpdateRecord`/
  // `AddRecord` d'une ligne que la personne ne fait que lire, avec un message dont le texte réel
  // contient toujours « access rules » (ex. « Blocked by row update access rules »). Détecté ici
  // en JS pur, testable sous Node (voir dev-tests/test-data.js), pour que `js/main.js` distingue ce
  // refus précis — qui ne se corrigera jamais tout seul (jamais de réessai) — d'un échec réseau
  // quelconque, et le dise clairement plutôt que de laisser la sauvegarde disparaître en silence
  // dans la seule console (voir js/main.js:runPendingSave).
  function isAccessRuleRefusal(error) {
    const text = (error && typeof error.message === 'string') ? error.message : String(error || '');
    return /blocked by[^]*access rules/i.test(text);
  }


  // Les calculs des types de tuile récents (histogramme, calendrier, Gantt, boîte à moustaches, flux, carte de chaleur,
  // soleil, petits multiples) vivent dans js/data-tiles.js, qui reçoit de quoi travailler (`tileCore`) et rend ses
  // fonctions : elles rejoignent ici l'API publique (`GristBI.data.histogramBins`, etc., inchangée). Sous Node, ce fichier
  // charge l'autre tout de suite ; dans un navigateur, index.html charge js/data-tiles.js juste après celui-ci.
  const tileCore = {
    AGGREGATORS, MS_PER_DAY, PALETTES, aggregateSingle, assembleSeries, comboModeOf, comboSeries, currentDimension,
    escapeHtml, filterSelects, finiteOrNull, groupByAggregate, isBubbleTile, isColorSplitTile, isSeriesTile,
    isSortableTile, measureSeriesForTile, parseDateValue, pivotTable, rowsForTile, sameValue, sortGroups, splitBySeries,
    stateForTile, tileDrillLevels, wordFrequency, tileFunctions
  };
  const api = {
    tableToRows, epochSecondsToIsoDate, applyFilters, matchesFilter, sameValue, parseDateValue, relativeDateRange,
    RELATIVE_DATE_PRESETS, groupByAggregate, aggregateSingle, wordFrequency, pivotTable, distinctColumnValues,
    computeTrend, trendFromGroups, periodLabel, measureSeriesForTile, waterfallSeries, sortGroups, isSortableTile,
    isSeriesTile, isBubbleTile, isColorSplitTile, bubblePoints, bubbleDiameters, comboModeOf, paretoSeries,
    comboSeries, filterSelects, LINE_SHAPES, lineShapeOf, supportsValueLabels, isStackedPercentTile, shareOfTotal,
    stackShares, REF_LINE_KINDS, supportsRefLine, refLineKind, refLineValue, cellFilterToggles, isStackedTile,
    splitBySeries, assembleSeries, PALETTES, PALETTE_KEYS, paletteColors, supportsPalette, supportsNumberFormat,
    NUMBER_FORMAT_TILE_TYPES, escapeHtml, tileDrillLevels, currentDimension, rowsForTile, tileTable, filterTable,
    tableRowsStatus, stateForTile, blendRows, applyJoins, deriveDateHierarchyColumns, commentsForTile,
    isAccessRuleRefusal, AGGREGATORS
  };
  api.extend = function extend(factory) {
    Object.assign(tileFunctions, factory(tileCore));
    Object.assign(api, tileFunctions);
    return api;
  };
  if (typeof module === 'object' && module.exports) {
    api.extend(require('./data-tiles.js'));
    api.extend(require('./data-cards.js'));
    api.extend(require('./data-export.js'));
  }
  return api;
});
