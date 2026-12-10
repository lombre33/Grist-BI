/*
 * Export tabulaire des tuiles : `tileExportKind`/`tileExportSheet` (une feuille d'export par tuile, mêmes agrégats que le rendu),
 * noms de feuille Excel (`sanitizeSheetName`), et les classeurs (`buildWorkbookSheets`, `buildWorkbookSheetsAsync`,
 * `buildExportPagesAsync`, `measureExportSheet`). Pur JS, sans DOM ni API Grist, testable sous Node (dev-tests/test-data.js) ;
 * le calcul DuckDB des mesures Cumul/YTD/N-1 est INJECTÉ par js/export.js, jamais importé ici.
 *
 * Ce fichier est la suite de js/data.js (coupé le 10/12/2026, audit `gwaudit` A-TAILLE-01 : un fichier ne dépasse pas 600 lignes
 * de code), au même titre que js/data-tiles.js et js/data-cards.js : il reçoit de js/data.js les fonctions communes dont il se sert
 * (`core`) et lui rend les siennes, qui rejoignent l'API publique `GristBI.data` sans changer de nom. Sous Node, js/data.js le
 * charge tout seul ; dans un navigateur, index.html le charge JUSTE APRÈS js/data-cards.js. Un nouveau type de tuile qui a besoin
 * d'une feuille d'export : sa branche va dans `tileExportSheet`, ici.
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

  const {
    aggregateSingle, assembleSeries, comboModeOf, comboSeries, currentDimension, groupByAggregate, isBubbleTile,
    isColorSplitTile, isSeriesTile, isSortableTile, measureSeriesForTile, pivotTable, rowsForTile, sameValue, sortGroups,
    splitBySeries, stateForTile, wordFrequency
  } = core;

  // Fonctions des autres fichiers de la famille (js/data-tiles.js, js/data-cards.js), résolues À L'APPEL : ils se chargent avant ou après
  // celui-ci selon la page, mais toujours avant le premier appel.
  const { tileFunctions } = core;
  const boxStatsByGroup = (...args) => tileFunctions.boxStatsByGroup(...args);
  const calendarDays = (...args) => tileFunctions.calendarDays(...args);
  const ganttTasks = (...args) => tileFunctions.ganttTasks(...args);
  const histogramBins = (...args) => tileFunctions.histogramBins(...args);
  const sankeyFlows = (...args) => tileFunctions.sankeyFlows(...args);
  const sunburstLevels = (...args) => tileFunctions.sunburstLevels(...args);
  const sunburstTree = (...args) => tileFunctions.sunburstTree(...args);
  const plainTextOf = (...args) => tileFunctions.plainTextOf(...args);
  const progressRows = (...args) => tileFunctions.progressRows(...args);
  const tableSheet = (...args) => tileFunctions.tableSheet(...args);
  const targetProgress = (...args) => tileFunctions.targetProgress(...args);
  const targetAggOf = (...args) => tileFunctions.targetAggOf(...args);
  const targetMarkRows = (...args) => tileFunctions.targetMarkRows(...args);
  const signedGap = (...args) => tileFunctions.signedGap(...args);
  const finiteNumber = (...args) => tileFunctions.finiteNumber(...args);

  // Comment une tuile doit être représentée dans un export visuel (PDF/PPT, voir js/pdf-export.js) :
  // 'image' pour toute tuile rendue par une instance ECharts déjà en cache (bar y compris en mode
  // mesure DAX, pie, treemap, scatter, gauge — voir GristBI.charts.getInstance), capturée telle
  // qu'affichée à l'écran plutôt que recalculée (contourne le calcul ASYNCHRONE des mesures DAX,
  // contrairement à tileExportSheet qui doit s'en excuser explicitement pour rester synchrone) ;
  // 'table' pour le pivot (déjà une table HTML, pas de graphique) et le KPI (texte simple, pas de
  // graphique) — ces deux réutilisent directement tileExportSheet, déjà correct pour eux.
  function tileExportKind(tile) {
    if (tile.type === 'text') return 'text'; // ni graphique ni tableau : le texte lui-même
    return (tile.type === 'kpi' || tile.type === 'pivot' || tile.type === 'table' || tile.type === 'progress' || tile.type === 'gantt') ? 'table' : 'image';
  }

  // Représentation tabulaire d'une tuile pour l'export Excel : mêmes agrégats que le rendu
  // (aggregateSingle pour kpi/gauge, groupByAggregate pour bar/pie/treemap, les deux mesures pour
  // scatter), mais en lignes de tableau plutôt qu'en graphique. `header`/`rows` plutôt qu'un tableau
  // d'objets : contrôle explicite des en-têtes même quand `rows` est vide (aucune ligne visible
  // après filtrage), ce qu'un export à partir d'objets (`json_to_sheet([])` de SheetJS, par exemple) ne permettrait pas (pas d'en-tête sans
  // au moins un objet pour les déduire).
  function tileExportSheet(tile, state, maxRows) {
    // Tuile Texte : aucune donnée. Les classeurs Excel l'ignorent (voir buildWorkbookSheets), mais un appel
    // direct reste sûr plutôt que de produire « undefined(undefined) ».
    if (tile.type === 'text') return { name: tile.title || 'Texte', header: ['Texte'], rows: [[plainTextOf(tile.text)]] };
    const rows = rowsForTile(tile, state);
    if (tile.type === 'table') return tableSheet(tile, rows, maxRows);
    const title = tile.title || `${tile.aggFn}(${tile.measure})`;
    if (tile.type === 'progress') {
      const valueGroups = groupByAggregate(rows, tile.dimension, tile.measure, tile.aggFn);
      const targetGroups = tile.targetColumn ? groupByAggregate(rows, tile.dimension, tile.targetColumn, targetAggOf(tile)) : null;
      return {
        name: title,
        header: [tile.dimension, 'Valeur', 'Objectif', '% de l’objectif', 'Écart à l’objectif'],
        rows: progressRows(valueGroups, targetGroups, tile.target, tile.goodPct, tile.warnPct)
          .map((r) => [r.key, r.value, r.target == null ? '' : r.target, r.pct == null ? '' : Math.round(r.pct * 10) / 10, signedGap(r.value, r.target)])
      };
    }
    if (tile.type === 'kpi' || tile.type === 'gauge') {
      const value = aggregateSingle(rows, tile.measure, tile.aggFn);
      const row = [`${tile.aggFn}(${tile.measure})`, value];
      // Carte KPI avec objectif : l'objectif et le % atteint suivent la valeur (rien de plus sans objectif).
      if ((tile.type === 'kpi' || tile.type === 'gauge') && (tile.targetColumn || tile.target != null)) {
        const target = tile.targetColumn ? aggregateSingle(rows, tile.targetColumn, targetAggOf(tile)) : tile.target;
        const prog = targetProgress(value, target, tile.goodPct, tile.warnPct);
        return { name: title, header: ['Mesure', 'Valeur', 'Objectif', '% de l’objectif', 'Écart à l’objectif'], rows: [row.concat([finiteNumber(target) == null ? '' : finiteNumber(target), prog ? Math.round(prog.pct * 10) / 10 : '', signedGap(value, target)])] };
      }
      return { name: title, header: ['Mesure', 'Valeur'], rows: [row] };
    }
    if (tile.type === 'pivot' || tile.type === 'heatmap') {
      // Même grille que le rendu (js/charts.js:renderPivot) : une ligne "Total" et une colonne
      // "Total" ajoutées à la fin, cellule vide (pas 0) quand pivotTable renvoie `null` (aucune
      // ligne à cette intersection) — cohérent avec l'affichage "–" du rendu.
      const pivot = pivotTable(rows, tile.dimension, tile.columnDimension, tile.measure, tile.aggFn);
      const header = [tile.dimension].concat(pivot.colKeys.map(String), ['Total']);
      const bodyRows = pivot.rowKeys.map((rk, i) => [rk]
        .concat(pivot.cells[i].map((v) => (v == null ? '' : v)))
        .concat([pivot.rowTotals[i]]));
      bodyRows.push(['Total'].concat(pivot.colTotals, [pivot.grandTotal]));
      return { name: title, header, rows: bodyRows };
    }
    // Mode de calcul temporel (voir GristBI.duckdbEngine.timeSeriesMeasures) : ce calcul est
    // ASYNCHRONE (une vraie requête SQL DuckDB-WASM), alors que cette fonction est volontairement
    // PURE/synchrone (testable sous Node, voir plus haut) — impossible de produire les vraies
    // valeurs Cumul/YTD/N-1 ici. Un appel direct et synchrone sur une tuile en mode mesure (plus
    // aucun dans ce dépôt depuis que `buildWorkbookSheetsAsync` ci-dessous gère ce cas à part, mais
    // gardé pour tout futur appelant direct) retombe donc sur ce texte explicite plutôt qu'un export
    // silencieusement incohérent (sans cette branche, `dimension` serait vide et produirait une
    // seule ligne "undefined" trompeuse au lieu des vraies valeurs affichées à l'écran).
    if (tile.type === 'bar' && tile.measureMode && tile.measureMode !== 'brut') {
      return { name: title, header: ['Info'], rows: [['Export non disponible pour les tuiles avec un mode de calcul temporel (Cumul/YTD/N-1) — voir GristBI.data.buildWorkbookSheetsAsync.']] };
    }
    // Comparaison élève/moyenne du groupe filtré (tile.radarEntityColumn/radarEntityValue/
    // radarCompareAverage, voir js/charts.js) : lignes de l'entité choisie, calculées une seule fois
    // ici puisque les deux modes d'axes du radar ci-dessous en ont besoin. `null` (pas juste un
    // tableau vide) distingue "aucune comparaison choisie" de "comparaison choisie mais aucune ligne
    // ne correspond" (valeur orpheline après un changement de table) — dans les deux cas, pas de
    // 2e ligne, mais le sens diffère pour un futur lecteur de ce code.
    const radarEntityRows = (tile.type === 'radar' && tile.radarEntityColumn && tile.radarEntityValue)
      ? rows.filter((r) => sameValue(r[tile.radarEntityColumn], tile.radarEntityValue))
      : null;
    const hasRadarEntity = !!(radarEntityRows && radarEntityRows.length);
    // Radar "compétences en colonnes" (tile.radarAxisMode === 'columns', voir js/charts.js) : les
    // axes sont des colonnes choisies, pas une dimension catégorielle groupée — une colonne par axe.
    // AVANT `currentDimension` ci-dessous : un radar n'a jamais de drill-down (voir
    // supportsDrillDown côté js/main.js), donc `tile.dimension` resterait `undefined` dans ce mode.
    if (tile.type === 'radar' && tile.radarAxisMode === 'columns') {
      const axesColumns = (tile.radarAxes || []).filter(Boolean);
      // Sans comparaison : une seule ligne (la moyenne de chaque colonne sur `rows`), EXACTEMENT le
      // format du premier jet de ce mode (pas de colonne "Série" en plus) — comportement inchangé.
      if (!hasRadarEntity) {
        return { name: title, header: axesColumns, rows: [axesColumns.map((col) => aggregateSingle(rows, col, 'avg'))] };
      }
      const exportRows = [[String(tile.radarEntityValue)].concat(axesColumns.map((col) => aggregateSingle(radarEntityRows, col, 'avg')))];
      if (tile.radarCompareAverage) {
        exportRows.push(['Moyenne'].concat(axesColumns.map((col) => aggregateSingle(rows, col, 'avg'))));
      }
      return { name: title, header: ['Série'].concat(axesColumns), rows: exportRows };
    }
    const drillPath = (state.drillIns && state.drillIns[tile.id]) || [];
    const dimension = currentDimension(tile, drillPath);
    if (tile.type === 'scatter') {
      // Bulles : une colonne de plus pour la taille ; couleur = une colonne « série » et un jeu de points par valeur (mêmes agrégats que l'écran).
      const sizeAgg = tile.aggFnSize || tile.aggFn;
      const header = [dimension].concat(isColorSplitTile(tile) ? [tile.seriesColumn] : [], [tile.measure, tile.measureY], isBubbleTile(tile) ? [tile.measureSize] : []);
      const pointsOf = (list) => {
        const x = groupByAggregate(list, dimension, tile.measure, tile.aggFn);
        const y = groupByAggregate(list, dimension, tile.measureY, tile.aggFn);
        const size = isBubbleTile(tile) ? groupByAggregate(list, dimension, tile.measureSize, sizeAgg) : null;
        const yBy = new Map(y.map((d) => [String(d.dimension), d.value]));
        const sizeBy = size ? new Map(size.map((d) => [String(d.dimension), d.value])) : null;
        return x.map((d) => ({ d, y: yBy.get(String(d.dimension)), size: sizeBy ? sizeBy.get(String(d.dimension)) : undefined }));
      };
      const exportRows = [];
      if (isColorSplitTile(tile)) {
        splitBySeries(rows, tile.seriesColumn, '').forEach((sr) => pointsOf(sr.rows).forEach((p) => {
          exportRows.push([p.d.dimension, sr.name, p.d.value, p.y].concat(isBubbleTile(tile) ? [p.size] : []));
        }));
      } else {
        pointsOf(rows).forEach((p) => exportRows.push([p.d.dimension, p.d.value, p.y].concat(isBubbleTile(tile) ? [p.size] : [])));
      }
      return { name: title, header, rows: exportRows };
    }
    // Radar "dimension" (classique) + comparaison active : même principe que ci-dessus, mais les
    // axes viennent du groupement par dimension plutôt que de colonnes choisies. `groupAgg` sert
    // deux fois (liste des axes ET valeurs de la série "Moyenne"), son ordre définissant celui des
    // deux — jamais recalculé séparément. Sans comparaison (`!hasRadarEntity`), tombe directement
    // dans la branche générique ci-dessous, comportement inchangé pour toute tuile radar classique.
    if (tile.type === 'radar' && hasRadarEntity) {
      const groupAgg = groupByAggregate(rows, dimension, tile.measure, tile.aggFn);
      const axisNames = groupAgg.map((d) => String(d.dimension));
      const entityByName = new Map(groupByAggregate(radarEntityRows, dimension, tile.measure, tile.aggFn).map((d) => [String(d.dimension), d.value]));
      const exportRows = [[String(tile.radarEntityValue)].concat(axisNames.map((name) => (entityByName.has(name) ? entityByName.get(name) : 0)))];
      if (tile.radarCompareAverage) {
        exportRows.push(['Moyenne'].concat(groupAgg.map((d) => d.value)));
      }
      return { name: title, header: ['Série'].concat(axisNames), rows: exportRows };
    }
    // Nuage de mots en mode "découpage de cellule" (tile.wordCloudSplit, voir js/charts.js) :
    // fréquence de mots, pas un groupement par dimension — `groupByAggregate` ci-dessous ne
    // conviendrait pas (il grouperait des cellules entières, jamais découpées). Trié par fréquence
    // décroissante pour l'export, comme le nuage de mots affiché à l'écran met en avant les mots les
    // plus fréquents en premier (pas un ordre de première apparition, qui n'aurait aucun sens ici).
    // En-tête 'Occurrences' en dur (pas de clé i18n) : même convention que 'Mesure'/'Valeur'/'Total'
    // plus haut dans cette fonction — contenu généré, hors périmètre i18n (voir js/i18n.js).
    if (tile.type === 'wordcloud' && tile.wordCloudSplit) {
      const freq = wordFrequency(rows, dimension, true).slice().sort((a, b) => b.value - a.value);
      return { name: title, header: [dimension, 'Occurrences'], rows: freq.map((d) => [d.dimension, d.value]) };
    }
    // Combo barres + courbe : le même alignement que le rendu (`comboSeries`), pour que le fichier montre ce qui
    // est affiché — barres, puis la 2e mesure OU la part cumulée en % (Pareto, en nombre de 0 à 100).
    if (tile.type === 'combo') {
      const barsAgg = groupByAggregate(rows, dimension, tile.measure, tile.aggFn);
      const lineAgg = comboModeOf(tile) === 'pareto' ? null : groupByAggregate(rows, dimension, tile.measureY, tile.aggFnY || tile.aggFn);
      const combo = comboSeries(tile, isSortableTile(tile) ? sortGroups(barsAgg, tile.sortMode) : barsAgg, lineAgg);
      const lineHeader = combo.mode === 'pareto' ? '% cumulé' : tile.measureY;
      return {
        name: title,
        header: [dimension, tile.measure, lineHeader],
        rows: combo.categories.map((c, i) => [c, combo.bars[i], combo.line[i] == null ? '' : combo.line[i]])
      };
    }
    // Histogramme : une ligne par classe (mêmes classes et mêmes comptes que l'écran). En-têtes en dur, comme les autres
    // exports (contenu généré, hors i18n) ; la borne haute est exclue sauf pour la dernière classe.
    if (tile.type === 'histogram') {
      const hist = histogramBins(stateForTile(tile, state).rows, rows, tile.measure, tile.bins);
      return { name: title, header: [tile.measure + ' : borne basse', 'borne haute', 'Lignes'], rows: hist.bins.map((b) => [b.lo, b.hi, b.count]) };
    }
    // Boîte à moustaches : une ligne par groupe, les statistiques tracées (effectif, moustaches, quartiles, médiane) et le nombre de
    // valeurs aberrantes (leurs valeurs ne sont pas exportées une à une : le tableau de la table plate le fait). En-têtes en dur.
    if (tile.type === 'box') {
      const box = boxStatsByGroup(rows, tile.dimension, tile.measure);
      return {
        name: title,
        header: [tile.dimension, 'Effectif', 'Moustache basse', '1er quartile', 'Médiane', '3e quartile', 'Moustache haute', 'Valeurs aberrantes'],
        rows: box.groups.map((g) => [g.name, g.n, g.low, g.q1, g.median, g.q3, g.high, g.outlierCount])
      };
    }
    // Gantt : une ligne par tâche DESSINABLE (début et fin valides), triées par début, TOUTES (au-delà du plafond d'affichage aussi) ;
    // la colonne de couleur n'existe que si elle est choisie. Les filtres des autres tuiles s'appliquent.
    if (tile.type === 'gantt') {
      const gt = ganttTasks(rows, tile.dimension, tile.startColumn, tile.endColumn, tile.seriesColumn, Infinity);
      return {
        name: title,
        header: [tile.dimension, tile.startColumn, tile.endColumn].concat(tile.seriesColumn ? [tile.seriesColumn] : []),
        rows: gt.tasks.map((task) => [task.label, task.start, task.end].concat(tile.seriesColumn ? [task.status] : []))
      };
    }
    // Calendrier : une ligne par jour AVEC une valeur (les jours que le dessin n'affiche plus, au-delà de l'année, restent dans le
    // fichier ; les filtres des autres tuiles s'appliquent). `calendarDays` plafonne l'affichage : l'export prend toute la plage.
    if (tile.type === 'calendar') {
      const all = calendarDays(rows, tile.dimension, tile.measure, tile.aggFn, Infinity);
      return { name: title, header: [tile.dimension, tile.measure], rows: all.days.map((d) => [d.date, d.value]) };
    }
    // Flux (Sankey) : une ligne par paire source -> cible, TOUTES les paires (y compris nulles ou négatives, que le dessin écarte) ;
    // les filtres des autres tuiles s'appliquent. En-têtes = les noms de colonnes.
    if (tile.type === 'sankey') {
      const sk = sankeyFlows(rows, tile.dimension, tile.columnDimension, tile.measure, tile.aggFn);
      return { name: title, header: [tile.dimension, tile.columnDimension, tile.measure], rows: sk.pairs.map((f) => [f.source, f.target, f.value]) };
    }
    // Soleil : une ligne par part où des lignes s'arrêtent, les colonnes des anneaux (vides au-delà de l'anneau atteint) puis la valeur PROPRE
    // de la part — leur somme est le total, rien n'est compté deux fois (un parent et ses enfants ne figurent pas tous avec leur total) ;
    // toutes les parts, y compris celles que le dessin écarte (plafond par parent, tailles nulles).
    if (tile.type === 'sunburst') {
      const levels = sunburstLevels(tile);
      const tree = sunburstTree(rows, levels, tile.measure, tile.aggFn);
      return {
        name: title,
        header: levels.concat([tile.measure]),
        rows: tree.paths.map((e) => levels.map((_, i) => (i < e.path.length ? e.path[i] : '')).concat([e.value]))
      };
    }
    // Séries multiples (barres/courbe/aire avec `seriesColumn`) : une colonne par série, dans le même
    // ordre de catégories que le rendu ; une cellule vide (pas 0) là où la série n'a aucune ligne.
    if (isSeriesTile(tile)) {
      const categories = groupByAggregate(rows, dimension, tile.measure, tile.aggFn).map((d) => d.dimension);
      const perSeries = splitBySeries(rows, tile.seriesColumn).map((sr) => ({
        name: sr.name, groups: groupByAggregate(sr.rows, dimension, tile.measure, tile.aggFn)
      }));
      const assembled = assembleSeries(categories, perSeries, tile.sortMode);
      // Colonne d'objectifs (lot 2 de « Objectifs et cibles ») : le trait de chaque catégorie, en dernière colonne (plusieurs séries : pas de %).
      const seriesMarks = barTargetMarks(tile, rows, dimension, assembled.categories, null);
      return {
        name: title,
        header: [dimension].concat(assembled.series.map((sr) => sr.name), seriesMarks ? ['Objectif'] : []),
        rows: assembled.categories.map((c, i) => [c].concat(assembled.series.map((sr) => (sr.values[i] == null ? '' : sr.values[i])), seriesMarks ? [seriesMarks[i].target == null ? '' : seriesMarks[i].target] : []))
      };
    }
    // Même tri que le rendu (js/charts.js:renderChart) : jamais appliqué à un type non triable.
    const agg = sortGroups(groupByAggregate(rows, dimension, tile.measure, tile.aggFn), isSortableTile(tile) ? tile.sortMode : undefined);
    // Barres ou courbe avec objectif par catégorie (colonne d'objectifs, ou valeur fixe pour des barres colorées) : les trois colonnes de la
    // Progression, avec l'objectif tel que le trait le dessine (cellule vide là où il n'y en a pas).
    const marks = barTargetMarks(tile, rows, dimension, agg.map((d) => d.dimension), agg.map((d) => d.value));
    if (marks) {
      return {
        name: title,
        header: [dimension, tile.measure, 'Objectif', '% de l’objectif', 'Écart à l’objectif'],
        rows: agg.map((d, i) => [d.dimension, d.value, marks[i].target == null ? '' : marks[i].target, marks[i].pct == null ? '' : Math.round(marks[i].pct * 10) / 10, signedGap(d.value, marks[i].target)])
      };
    }
    return { name: title, header: [dimension, tile.measure], rows: agg.map((d) => [d.dimension, d.value]) };
  }

  // Les objectifs par catégorie d'un graphique (voir `targetMarkRows`) pour l'export, ou `null` quand la tuile n'en trace pas : mêmes
  // agrégats et mêmes catégories que le rendu, donc le fichier montre ce que montre l'écran.
  function barTargetMarks(tile, rows, dimension, categories, values) {
    const targetGroups = tile.refLine === 'column' && tile.targetColumn ? groupByAggregate(rows, dimension, tile.targetColumn, targetAggOf(tile)) : null;
    return targetMarkRows(tile, categories, values, targetGroups);
  }

  // Un nom de feuille Excel ne peut pas dépasser 31 caractères, ne peut pas contenir
  // `: \ / ? * [ ]`, ne peut ni commencer ni finir par une apostrophe, ne peut pas être « History »
  // (réservé) et doit être unique dans le classeur SANS tenir compte des majuscules (« Ventes » et
  // « ventes » sont le même nom pour Excel ; ExcelJS lève une erreur sinon, et SheetJS le faisait
  // déjà). Deux tuiles peuvent avoir le même titre. `usedNames` est un Set mutable rempli au fil des
  // appels (un par tuile exportée) pour garantir l'unicité sur tout le classeur, pas seulement dans
  // une page.
  const INVALID_SHEET_CHARS = /[:\\/?*[\]]/g;
  function sheetNameBase(name) {
    const cleaned = String(name || 'Feuille').replace(INVALID_SHEET_CHARS, ' ').trim().replace(/^'+/, '').trim();
    // Couper à 31 peut laisser une apostrophe ou une espace en bout : nettoyer APRÈS la coupe.
    return (cleaned.slice(0, 31).replace(/'+$/, '').trim()) || 'Feuille';
  }
  function sanitizeSheetName(name, usedNames) {
    const base = sheetNameBase(name);
    const taken = (candidate) => {
      const key = candidate.toLowerCase();
      if (key === 'history') return true;
      for (const used of usedNames) if (used.toLowerCase() === key) return true;
      return false;
    };
    let candidate = base;
    let n = 2;
    while (taken(candidate)) {
      const suffix = ` (${n})`;
      candidate = base.slice(0, 31 - suffix.length) + suffix;
      n++;
    }
    usedNames.add(candidate);
    return candidate;
  }

  // Une feuille par tuile, toutes pages confondues (pas seulement la page courante : exporter le
  // dashboard entier, pas juste ce qui est affiché à l'écran à cet instant précis). Le nom de page
  // préfixe le titre de la tuile seulement s'il y a plusieurs pages (sinon inutile, voir
  // sanitizeSheetName pour la troncature/l'unicité qui s'appliquent après ce préfixage).
  function buildWorkbookSheets(state) {
    const usedNames = new Set();
    const sheets = [];
    const multiPage = state.pages.length > 1;
    for (const page of state.pages) {
      for (const tile of page.tiles) {
        if (tile.type === 'text') continue; // une note n'est pas une donnée : pas de feuille Excel
        const sheet = tileExportSheet(tile, state);
        const label = multiPage ? `${page.name} - ${sheet.name}` : sheet.name;
        sheets.push({ name: sanitizeSheetName(label, usedNames), header: sheet.header, rows: sheet.rows });
      }
    }
    return sheets;
  }

  // Variante async de tileExportSheet, pour UNE tuile Barres en mode de calcul temporel
  // (Cumul/YTD/N-1) : contrairement au reste de ce fichier (volontairement pur/synchrone), ce cas
  // a besoin d'une vraie requête SQL DuckDB-WASM (voir GristBI.duckdbEngine.timeSeriesMeasures) —
  // c'était la limite assumée documentée plus haut (tileExportSheet renvoyait un texte explicite à
  // la place des valeurs). `computeMeasureSeries(tile, rows)` est INJECTÉ par l'appelant (voir
  // buildWorkbookSheetsAsync ci-dessous) plutôt qu'importé directement ici : ce module reste sans
  // dépendance à un autre module GristBI (voir l'en-tête de ce fichier), donc testable sous Node
  // avec une fonction de calcul factice (voir dev-tests/test-data.js), au lieu d'exiger un vrai
  // navigateur pour tester la composition header/rows elle-même. Même mise en forme que
  // measureSeriesForTile/renderMeasureChart (js/charts.js) : une colonne "Période" puis une colonne
  // par série (Cumul, ou Valeur+N-1 pour 'yoy'), valeur manquante (N-1 sans donnée) en chaîne vide
  // plutôt que `null` dans la cellule Excel — même convention que pivotTable/tileExportSheet
  // ci-dessus pour "aucune donnée". Un échec du calcul (DuckDB indisponible, erreur SQL) retombe
  // sur un message explicite PAR TUILE plutôt que de faire échouer tout le classeur — les autres
  // feuilles du classeur restent exportées normalement.
  async function measureExportSheet(tile, state, computeMeasureSeries) {
    const rows = rowsForTile(tile, state);
    const title = tile.title || `${tile.aggFn}(${tile.measure})`;
    try {
      const timeSeries = await computeMeasureSeries(tile, rows);
      const { categories, series } = measureSeriesForTile(tile.measureMode, timeSeries);
      const header = ['Période'].concat(series.map((s) => s.label));
      const bodyRows = categories.map((cat, i) => [cat].concat(series.map((s) => (s.data[i] == null ? '' : s.data[i]))));
      return { name: title, header, rows: bodyRows };
    } catch (e) {
      return { name: title, header: ['Info'], rows: [['Échec du calcul de la mesure temporelle (Cumul/YTD/N-1) — voir la console du navigateur.']] };
    }
  }

  // Variante async de buildWorkbookSheets : même composition (une feuille par tuile, toutes pages
  // confondues, même préfixage/troncature de nom via sanitizeSheetName), mais route une tuile
  // Barres en mode de calcul temporel vers measureExportSheet (ci-dessus) au lieu du texte
  // explicite de tileExportSheet — c'est la fonction que js/export.js doit appeler pour que
  // l'export Excel contienne les vraies valeurs Cumul/YTD/N-1, pas seulement un message.
  // `computeMeasureSeries` (même contrat que pour measureExportSheet) n'est appelé QUE pour les
  // tuiles qui en ont réellement besoin — toutes les autres tuiles restent calculées de façon pure
  // et synchrone via tileExportSheet, aucun changement de comportement pour elles.
  // Données d'UNE tuile pour l'export : la même composition que l'écran, y compris le mode de calcul temporel
  // (calcul injecté, voir plus haut). Partagée par buildWorkbookSheetsAsync (une feuille par tuile) et
  // buildExportPagesAsync (une feuille par page).
  function exportSheetFor(tile, state, computeMeasureSeries) {
    const isTemporalMeasure = tile.type === 'bar' && tile.measureMode && tile.measureMode !== 'brut';
    return isTemporalMeasure ? measureExportSheet(tile, state, computeMeasureSeries) : tileExportSheet(tile, state);
  }

  async function buildWorkbookSheetsAsync(state, computeMeasureSeries) {
    const usedNames = new Set();
    const sheets = [];
    const multiPage = state.pages.length > 1;
    for (const page of state.pages) {
      for (const tile of page.tiles) {
        if (tile.type === 'text') continue; // idem buildWorkbookSheets
        const sheet = await exportSheetFor(tile, state, computeMeasureSeries);
        const label = multiPage ? `${page.name} - ${sheet.name}` : sheet.name;
        sheets.push({ name: sanitizeSheetName(label, usedNames), header: sheet.header, rows: sheet.rows });
      }
    }
    return sheets;
  }

  // Le classeur de l'export Excel (js/export.js) : UNE FEUILLE PAR PAGE du tableau de bord, dans l'ordre des pages,
  // et dans chaque page UN BLOC PAR TUILE dans l'ordre enregistré — le graphique en image (que js/export.js ajoute
  // pour les blocs `kind === 'image'`) puis les données qui le dessinent. Remplace les « 33 feuilles de chiffres
  // bruts, aucun graphique » du premier export (retour d'Antoine, 18/11/2026). Une note (tuile Texte) est un bloc
  // `kind === 'text'` (le texte lui-même) : elle fait partie de la page, comme à l'écran. Une page sans tuile n'a
  // pas de feuille. `name` = nom de feuille Excel (31 signes, jamais deux pareils sans tenir compte de la casse) ;
  // `title` = nom de la page tel qu'on le lit. `tile` est la tuile elle-même : js/export.js en a besoin pour la dessiner
  // (titre affiché, graphique), pas pour les données, déjà dans `header`/`rows` (`truncated` = lignes laissées de côté).
  async function buildExportPagesAsync(state, computeMeasureSeries) {
    const usedNames = new Set();
    const pages = [];
    for (const page of state.pages) {
      if (!page.tiles.length) continue;
      const blocks = [];
      for (const tile of page.tiles) {
        const sheet = await exportSheetFor(tile, state, computeMeasureSeries);
        blocks.push({ tileId: tile.id, tile, kind: tileExportKind(tile), name: sheet.name, header: sheet.header, rows: sheet.rows, truncated: sheet.truncated || 0 });
      }
      pages.push({ id: page.id, title: page.name, layout: page.layout, name: sanitizeSheetName(page.name, usedNames), blocks });
    }
    return pages;
  }

  return {
    tileExportSheet, tileExportKind, sanitizeSheetName, buildWorkbookSheets, measureExportSheet,
    buildWorkbookSheetsAsync, buildExportPagesAsync
  };
});
