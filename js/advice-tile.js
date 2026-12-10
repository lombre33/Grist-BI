/*
 * Conseils par tuile (js/advice.js, 3e part, coupé le 10/12/2026 : audit `gwaudit` A-TAILLE-01) : les VALEURS PAR DÉFAUT à poser quand on choisit
 * un type de tuile (`defaultsForType`), les AVERTISSEMENTS de lisibilité d'une tuile existante ou en cours de saisie (`adviceForTile`, `typeFit`,
 * `adviceForType`) et les MINIATURES d'une suggestion (`previewFor`). Pur JS, sans DOM ni Grist, testable sous Node (dev-tests/test-advice.js).
 *
 * Même convention que js/data-tiles.js : ce fichier reçoit de js/advice.js les fonctions communes dont il se sert (`core` : le profil des colonnes
 * de js/advice-profile.js, `data`, `types`, `typeCore`…) et lui rend les siennes, qui rejoignent `GristBI.advice` sans changer de nom. Sous Node,
 * js/advice.js le charge tout seul ; dans un navigateur, index.html le charge JUSTE APRÈS js/advice.js.
 *
 * AUCUN TEXTE EN DUR : clés i18n `advice.*` + variables, traduites par l'appelant, comme js/advice.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory;
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.advice.extend(factory);
  }
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';

  const {
    data, types, typeCore, RADAR_MAX_AXES, LONG_LABEL, isEmpty, sampleOf, numericValue, aggFor, timeLikeRatio, sortableByLabel,
    profileColumns, niceCeil, analyzeColumns, appearsAscending, radarAxisColumns
  } = core;

  // Seuils de lisibilité (voir adviceForTile) — chiffres classiques de la littérature de dataviz :
  // un camembert se lit jusqu'à ~6-7 parts, un radar jusqu'à ~8 axes, des libellés de plus de ~14
  // caractères ne tiennent plus sous une barre verticale.
  const PIE_MAX_SLICES = 7;
  // Rapport entre la plus grande et la plus petite moyenne de colonne, au-delà duquel un radar « colonnes » écrase ses petits axes.
  const RADAR_SCALE_RATIO = 20;
  const BAR_MAX_VERTICAL = 12;
  const FUNNEL_MAX_STAGES = 10;
  // Autant de séries que de couleurs de la palette du tableau de bord (js/charts.js:CATEGORICAL_PALETTE).
  const SERIES_MAX = 8;
  const SMALL_MULTIPLES_MAX_CATEGORIES = 24; // au-delà, les catégories d'un petit panneau (une cinquantaine de pixels de large) ne se lisent plus

  // Tous les types de tuile que le formulaire sait créer (voir index.html, #tile-type).
  const TABLE_DEFAULT_COLUMNS = 6;
  // Au-delà, une carte de chaleur dans une tuile n'écrit plus rien dans ses cases (voir js/charts.js:renderHeatmap).
  const HEATMAP_MAX_AXIS = 24;
  const TILE_TYPES = ['bar', 'line', 'pie', 'treemap', 'funnel', 'scatter', 'waterfall', 'radar', 'wordcloud', 'kpi', 'gauge', 'pivot'];

  // « Quand l'utiliser » : une ligne par type pour l'étape « Choisir ». Littéraux (pas de clé
  // construite par concaténation) pour que le test de couverture i18n les retrouve par simple
  // recherche de texte dans ce fichier.
  const USE_KEYS = {
    bar: 'advice.use.bar',
    line: 'advice.use.line',
    combo: 'advice.use.combo',
    histogram: 'advice.use.histogram',
    box: 'advice.use.box',
    sankey: 'advice.use.sankey',
    calendar: 'advice.use.calendar',
    gantt: 'advice.use.gantt',
    pie: 'advice.use.pie',
    treemap: 'advice.use.treemap',
    sunburst: 'advice.use.sunburst',
    funnel: 'advice.use.funnel',
    scatter: 'advice.use.scatter',
    waterfall: 'advice.use.waterfall',
    radar: 'advice.use.radar',
    wordcloud: 'advice.use.wordcloud',
    kpi: 'advice.use.kpi',
    gauge: 'advice.use.gauge',
    pivot: 'advice.use.pivot',
    heatmap: 'advice.use.heatmap',
    // Hors TILE_TYPES : aucune agrégation (texte : aucune donnée ; table : les lignes telles quelles), donc ni
    // miniature ni avertissement ; seule la table préremplit ses colonnes (`defaultsForType`).
    table: 'advice.use.table',
    progress: 'advice.use.progress',
    text: 'advice.use.text'
  };

  // ---------------------------------------------------------------------------------------------
  // Valeurs proposées par défaut pour un type de tuile
  // ---------------------------------------------------------------------------------------------

  // Champs du formulaire à préremplir quand on choisit `type`, ou null si ce tableau n'a aucune
  // colonne. Jamais « Région / Région / Somme » : la dimension est une vraie catégorie, la mesure
  // une vraie colonne numérique, distinctes — ou un comptage de lignes s'il n'existe aucun nombre.
  function defaultsForType(type, rows, columnIds) {
    if (type === 'text') return {}; // une note n'a rien à préremplir
    // Table plate : les premières colonnes de la table (une table de travail en compte vite des dizaines : une
    // tuile de 224 px n'en montre que quelques-unes ; on en coche six, la personne ajoute ou retire).
    if (type === 'table') return { columns: (columnIds || []).filter((c) => c !== 'id').slice(0, TABLE_DEFAULT_COLUMNS) };
    const ctx = analyzeColumns(rows, columnIds);
    if (!ctx.profiles.length) return null;
    const measure = ctx.measures[0];
    const m = measure
      ? { column: measure.id, aggFn: aggFor(measure) }
      : { column: ctx.countColumn, aggFn: 'count' };
    const firstCat = ctx.categories[0];
    const anyColumn = ctx.profiles[0].id;
    const dimensionFallback = (firstCat && firstCat.id) || (ctx.time && ctx.time.dimension) || anyColumn;
    const out = { measure: m.column, aggFn: m.aggFn };

    switch (type) {
      case 'bar': {
        out.dimension = dimensionFallback;
        const dimensionProfile = ctx.byId.get(out.dimension);
        if (dimensionProfile && dimensionProfile.role === 'category' && dimensionProfile.kind === 'text' && !dimensionProfile.timeLike && dimensionProfile.distinct >= 5) out.sortMode = 'value-desc';
        if (dimensionProfile && (dimensionProfile.distinct >= 9 || (dimensionProfile.distinct >= 4 && dimensionProfile.maxLen > LONG_LABEL))) out.horizontal = true;
        break;
      }
      case 'line': {
        const time = ctx.time;
        out.dimension = time ? time.dimension : dimensionFallback;
        if (time && time.drillDimensions) out.drillDimensions = time.drillDimensions;
        if (time && !time.unchecked && sortableByLabel(sampleOf(rows).map((r) => r[time.dimension]))
          && !appearsAscending(rows, time.dimension)) out.sortMode = 'label';
        break;
      }
      case 'histogram': {
        // Une colonne numérique, de préférence une vraie mesure (pas un identifiant ni un rang) ; ni dimension ni agrégat.
        const real = ctx.measures.filter((p) => !p.ordinal);
        if (!(real[0] || measure)) return null;
        out.measure = (real[0] || measure).id;
        out.dimension = '';
        delete out.aggFn;
        break;
      }
      case 'box': {
        // Une vraie colonne numérique (valeurs brutes, jamais un agrégat) réparties entre quelques groupes : une catégorie de 2 à
        // BOX_MAX_GROUPS valeurs, de préférence avec assez de lignes par groupe pour que des quartiles aient un sens.
        const real = ctx.measures.filter((p) => !p.ordinal);
        if (!(real[0] || measure)) return null;
        out.measure = (real[0] || measure).id;
        const fit = ctx.categories.filter((d) => d.id !== out.measure && d.kind === 'text' && d.distinct >= 2 && d.distinct <= data.BOX_MAX_GROUPS);
        const roomy = fit.filter((d) => rows.length / d.distinct >= data.BOX_MIN_RELIABLE);
        out.dimension = ((roomy[0] || fit[0] || {}).id) || dimensionFallback;
        delete out.aggFn;
        break;
      }
      case 'calendar': {
        // Une vraie colonne de DATES (jamais une année ou un mois dérivés : une case = un jour), de préférence avec plusieurs jours distincts.
        const dates = ctx.profiles.filter((p) => p.role === 'time');
        const best = dates.find((p) => p.distinct >= 7) || dates[0];
        if (!best) return null;
        out.dimension = best.id;
        break;
      }
      case 'gantt': {
        // Deux vraies colonnes de DATES (début, fin) : la 1re est celle qui précède l'autre sur la majorité des lignes (jugé sur les VALEURS,
        // jamais sur le nom). Libellé = une colonne texte à une valeur (presque) par ligne, sinon la catégorie la plus variée ; couleur =
        // une petite catégorie (2 à 8 valeurs) différente du libellé. Ni mesure ni agrégat : une barre est une tâche, pas un total.
        const dates = ctx.profiles.filter((p) => p.role === 'time');
        if (dates.length < 2) return null;
        let [startCol, endCol] = dates;
        let earlier = 0;
        let later = 0;
        for (const r of sampleOf(rows)) {
          const startValue = r[startCol.id];
          const endValue = r[endCol.id];
          if (isEmpty(startValue) || isEmpty(endValue)) continue;
          if (String(startValue) < String(endValue)) earlier++; else if (String(startValue) > String(endValue)) later++;
        }
        if (later > earlier) [startCol, endCol] = [endCol, startCol];
        out.startColumn = startCol.id;
        out.endColumn = endCol.id;
        const texts = ctx.profiles.filter((p) => p.kind === 'text' && p.role !== 'constant' && p.role !== 'time');
        const taskLike = texts.filter((p) => p.role === 'identifier' || p.role === 'highCardinality');
        const label = taskLike[0] || [...texts].sort((a, b) => b.distinct - a.distinct)[0];
        out.dimension = label ? label.id : dimensionFallback;
        const status = ctx.categories.find((d) => d.kind === 'text' && d.id !== out.dimension && d.distinct >= 2 && d.distinct <= 8);
        if (status) out.seriesColumn = status.id;
        delete out.measure;
        delete out.aggFn;
        break;
      }
      case 'combo': {
        // Barres = la mesure principale ; courbe = une AUTRE vraie mesure s'il y en a une. Sinon (une seule
        // mesure) un Pareto, qui n'en demande pas d'autre : barres triées + part cumulée.
        out.dimension = dimensionFallback;
        const second = ctx.measures.filter((p) => !p.ordinal).find((p) => p.id !== out.measure);
        if (second) {
          out.measureY = second.id;
          if (aggFor(second) !== out.aggFn) out.aggFnY = aggFor(second);
        } else {
          out.comboMode = 'pareto';
          out.aggFn = measure ? 'sum' : 'count'; // un Pareto additionne : jamais une moyenne
        }
        break;
      }
      case 'pie': {
        const small = ctx.categories.find((d) => d.kind === 'text' && d.distinct >= 2 && d.distinct <= 6);
        out.dimension = (small && small.id) || dimensionFallback;
        out.donut = true;
        out.showPct = true;
        out.sortMode = 'value-desc';
        break;
      }
      case 'funnel': {
        // Peu d'étapes (3 à 8), triées par valeur : le sens habituel d'un entonnoir. Une dimension
        // qui se range d'elle-même (mois, périodes) garde l'ordre des données : ce sont des étapes.
        const stages = ctx.categories.find((d) => d.kind === 'text' && d.distinct >= 3 && d.distinct <= 8 && !d.timeLike);
        out.dimension = (stages && stages.id) || dimensionFallback;
        const dimensionColumn = ctx.byId.get(out.dimension);
        if (!(dimensionColumn && (dimensionColumn.timeLike || dimensionColumn.role === 'time' || dimensionColumn.role === 'timePart'))) out.sortMode = 'value-desc';
        break;
      }
      case 'treemap':
      case 'waterfall':
      case 'wordcloud':
      case 'progress': // une barre par catégorie : la même dimension qu'un treemap (l'objectif se saisit)
        out.dimension = dimensionFallback;
        if (type === 'wordcloud') {
          const text = ctx.profiles.find((p) => p.role === 'freeText') || ctx.profiles.find((p) => p.kind === 'text' && p.role !== 'constant');
          if (text) out.dimension = text.id;
          delete out.measure;
          delete out.aggFn;
          if (text && text.avgLen > 20) out.wordCloudSplit = true;
        } else if (type === 'waterfall' && ctx.time) {
          out.dimension = ctx.time.dimension;
        }
        break;
      case 'scatter': {
        const real = ctx.measures.filter((p) => !p.ordinal);
        out.measure = (real[0] || measure || {}).id || m.column;
        out.measureY = (real[1] || real[0] || measure || {}).id || m.column;
        out.aggFn = measure ? (((real[0] && real[0].score) || (real[1] && real[1].score)) ? 'avg' : 'sum') : 'count';
        const point = ctx.profiles.find((p) => (p.role === 'category' && !p.yearLike && p.distinct >= 5) || p.role === 'highCardinality');
        out.dimension = (point && point.id) || dimensionFallback;
        break;
      }
      case 'radar': {
        const axes = radarAxisColumns(ctx);
        if (axes.length >= 3) {
          out.radarAxisMode = 'columns';
          out.radarAxes = axes;
          out.dimension = '';
          out.measure = axes[0];
          out.aggFn = 'avg';
        } else {
          const small = ctx.categories.find((d) => d.distinct >= 3 && d.distinct <= RADAR_MAX_AXES);
          out.radarAxisMode = 'dimension';
          out.dimension = (small && small.id) || dimensionFallback;
          out.aggFn = measure ? 'avg' : 'count';
        }
        break;
      }
      case 'sunburst': {
        // Deux anneaux au moins : deux catégories (un soleil à un seul anneau n'est qu'un camembert). De préférence une VRAIE hiérarchie, jugée sur
        // les valeurs : chaque valeur de la colonne du dehors n'apparaît que sous UNE valeur de la colonne du centre (département dans région) ;
        // sinon les deux premières petites catégories. Toujours Somme (ou Comptage) : l'angle d'une part s'additionne.
        const small = ctx.categories.filter((d) => d.kind === 'text' && d.distinct >= 2 && d.distinct <= data.SUNBURST_MAX_CHILDREN);
        let pair = null;
        for (const parent of small) {
          for (const child of small) {
            if (parent.id === child.id || child.distinct <= parent.distinct) continue;
            const owners = new Map();
            let nested = true;
            for (const r of rows) {
              const childValue = r[child.id];
              const p = r[parent.id];
              if (childValue == null || childValue === '' || p == null || p === '') continue;
              const seen = owners.get(String(childValue));
              if (seen === undefined) owners.set(String(childValue), String(p));
              else if (seen !== String(p)) { nested = false; break; }
            }
            if (nested && !pair) pair = [parent.id, child.id];
          }
        }
        if (!pair && small.length >= 2) pair = [small[0].id, small[1].id];
        out.dimension = pair ? pair[0] : ((small[0] && small[0].id) || dimensionFallback);
        const other = pair ? pair[1] : ctx.categories.map((d) => d.id).find((id) => id !== out.dimension);
        if (other) out.drillDimensions = [other];
        out.aggFn = measure ? 'sum' : 'count';
        break;
      }
      case 'pivot':
      case 'heatmap':
      case 'sankey': {
        const small = ctx.categories.filter((d) => d.kind === 'text' && d.distinct >= 2 && d.distinct <= 12);
        out.dimension = (small[0] && small[0].id) || dimensionFallback;
        const other = (small[1] && small[1].id) || ctx.categories.map((d) => d.id).find((id) => id !== out.dimension);
        if (other) out.columnDimension = other;
        // Un flux s'additionne : jamais une moyenne, même si c'est l'agrégat habituel de cette colonne (une note).
        if (type === 'sankey') out.aggFn = measure ? 'sum' : 'count';
        break;
      }
      case 'kpi':
        out.dimension = '';
        if (ctx.time && ctx.time.numericKeys && ctx.byId.get(ctx.time.dimension).distinct >= 2) out.trendDimension = ctx.time.dimension;
        break;
      case 'gauge': {
        out.dimension = '';
        const value = data.aggregateSingle(rows, m.column, m.aggFn);
        out.gaugeMin = (measure && measure.negatives > 0) ? -niceCeil(Math.abs(measure.min)) : 0;
        out.gaugeMax = niceCeil(Math.max(value, 0) * 1.1);
        break;
      }
      default:
        return null;
    }
    return out;
  }

  // ---------------------------------------------------------------------------------------------
  // Avertissements de lisibilité
  // ---------------------------------------------------------------------------------------------

  function round(x) { return Math.round(x * 100) / 100; }

  // Un conseil sur la tuile `tile` (existante ou brouillon du formulaire) pour les données `rows`,
  // ou null : `{ key, vars, level }` — `level` vaut 'warn' (le graphique est trompeur ou illisible)
  // ou 'tip' (il se lit mieux autrement). Un seul conseil, le plus important : l'interface n'a
  // jamais à arbitrer entre plusieurs. Évalué sur TOUTES les lignes, sans tenir compte des
  // filtres croisés actifs : un conseil qui apparaîtrait ou disparaîtrait à chaque clic sur une
  // autre tuile ne serait pas un conseil sur le graphique lui-même.
  function adviceForTile(tile, rows) {
    if (!tile || !tile.type || tile.type === 'text' || tile.type === 'table' || !Array.isArray(rows) || !rows.length) return null;
    const type = tile.type;
    const noDimension = type === 'kpi' || type === 'gauge' || (type === 'bar' && tile.measureMode && tile.measureMode !== 'brut')
      || (type === 'radar' && tile.radarAxisMode === 'columns');
    const hasDimension = !!tile.dimension && !noDimension;
    const dimProfile = hasDimension ? profileColumns(rows, [tile.dimension])[0] : null;
    const measureProfile = (tile.measure && tile.aggFn !== 'count') ? profileColumns(rows, [tile.measure])[0] : null;
    const warn = (key, vars) => ({ key, vars: vars || {}, level: 'warn' });
    const tip = (key, vars) => ({ key, vars: vars || {}, level: 'tip' });
    const agg = hasDimension && tile.measure
      ? data.groupByAggregate(rows, tile.dimension, tile.measure, tile.aggFn || 'sum')
      : [];
    const n = agg.length;
    const timeLike = !!dimProfile && (dimProfile.role === 'time' || dimProfile.role === 'timePart' || dimProfile.yearLike
      || (dimProfile.kind === 'number')
      || timeLikeRatio(agg.map((g) => g.dimension)) >= 0.7);

    // Graphiques trompeurs ou illisibles.
    if (type === 'pie') {
      if (agg.some((g) => g.value < 0)) return warn('advice.pie.negative');
      if (n > PIE_MAX_SLICES) return warn('advice.pie.tooManySlices', { n });
    }
    if (type === 'treemap' && agg.some((g) => g.value < 0)) return warn('advice.treemap.negative');
    if (type === 'histogram' && measureProfile && measureProfile.distinct < 5) return warn('advice.histogram.fewValues');
    if (type === 'histogram' && typeof tile.threshold === 'number' && Number.isFinite(tile.threshold) && tile.measure) {
      // Un seuil hors des classes n'a pas de place sur l'axe : le trait n'est pas dessiné, la personne doit le savoir.
      const bins = data.histogramBins(rows, rows, tile.measure, tile.bins).bins;
      if (bins.length && !data.histogramThresholdOf(tile, bins)) return warn('advice.histogram.thresholdOutside');
    }
    if (type === 'gauge' && Number.isFinite(tile.gaugeMax) && (tile.targetColumn || data.finiteNumber(tile.target) != null)) {
      // Un objectif au-delà des bornes du cadran n'a pas de repère : seul le niveau (couleur de l'arc) reste, sans trait.
      const target = data.finiteNumber(tile.targetColumn ? data.aggregateSingle(rows, tile.targetColumn, data.targetAggOf(tile)) : tile.target);
      const lo = Number.isFinite(tile.gaugeMin) ? tile.gaugeMin : 0;
      if (target != null && target > 0 && (target < lo || target > tile.gaugeMax)) return warn('advice.gauge.targetOutside');
    }
    if (type === 'box' && hasDimension && tile.measure) {
      // Trop de boîtes pour la largeur d'une tuile, ou trop peu de valeurs par boîte pour que des quartiles disent quelque chose.
      const stats = data.boxStatsByGroup(rows, tile.dimension, tile.measure).groups;
      if (stats.length > data.BOX_MAX_GROUPS) return warn('advice.box.tooManyGroups', { n: stats.length });
      if (stats.length && stats.every((g) => g.n < data.BOX_MIN_RELIABLE)) return warn('advice.box.fewValues');
    }
    if (type === 'heatmap' && tile.columnDimension) {
      // Une case lisible demande de la place : au-delà de ~24 lignes ou colonnes, plus de nombre dans la case, des libellés
      // masqués un sur deux — mieux vaut regrouper (par mois plutôt que par jour, par famille plutôt que par produit).
      const colCount = new Set(rows.map((r) => r[tile.columnDimension])).size;
      if (n > HEATMAP_MAX_AXIS || colCount > HEATMAP_MAX_AXIS) return warn('advice.heatmap.tooBig', { rows: n, columns: colCount });
    }
    if (type === 'calendar' && tile.dimension && tile.measure) {
      // Une case par jour : la colonne doit contenir de vraies dates, il en faut assez pour que le calendrier dise quelque chose,
      // et au-delà d'un an seule la dernière année est dessinée.
      const cal = data.calendarDays(rows, tile.dimension, tile.measure, tile.aggFn);
      if (!cal.total) return warn('advice.calendar.notDate', { dimension: tile.dimension });
      if (cal.total < 7) return warn('advice.calendar.fewDays', { n: cal.total });
      if (cal.hidden > 0) return tip('advice.calendar.truncated', { days: data.CALENDAR_MAX_DAYS, hidden: cal.hidden });
    }
    if (type === 'gantt' && tile.dimension && tile.startColumn && tile.endColumn) {
      // Une barre demande un début ET une fin valides, la fin ne précédant pas le début ; au-delà de quelques centaines de lignes la tuile
      // n'en dessine que les premières ; au-delà de la longueur de la palette, deux statuts partagent une couleur.
      const gt = data.ganttTasks(rows, tile.dimension, tile.startColumn, tile.endColumn, tile.seriesColumn);
      if (!gt.total) return warn('advice.gantt.noTask', { start: tile.startColumn, end: tile.endColumn });
      if (gt.statuses.length > data.paletteColors(tile.palette).length) return warn('advice.gantt.manyStatuses', { n: gt.statuses.length, max: data.paletteColors(tile.palette).length });
      if (gt.ignored > 0) return tip('advice.gantt.ignored', { n: gt.ignored });
      if (gt.hidden > 0) return tip('advice.gantt.truncated', { max: data.GANTT_MAX_ROWS, hidden: gt.hidden });
    }
    if (type === 'sankey' && tile.dimension && tile.columnDimension && tile.measure) {
      // Un flux s'additionne ; au-delà d'une quinzaine de nœuds ce n'est plus qu'un écheveau ; un flux nul ou négatif n'a pas d'épaisseur.
      if (tile.aggFn === 'avg' || tile.aggFn === 'min' || tile.aggFn === 'max') return warn('advice.sankey.notAdditive');
      const sk = data.sankeyFlows(rows, tile.dimension, tile.columnDimension, tile.measure, tile.aggFn);
      const nodes = sk.sources.length + sk.targets.length;
      if (nodes > data.SANKEY_MAX_NODES) return warn('advice.sankey.tooManyNodes', { nodes });
      if (sk.dropped > 0) return tip('advice.sankey.dropped', { n: sk.dropped });
    }
    if (type === 'sunburst' && tile.dimension) {
      // Un anneau additionne ses parts ; une valeur négative n'a pas d'angle ; au-delà de la palette, les couleurs des parts centrales se répètent ;
      // des anneaux au-delà du plafond ou des petites parts écartées ne se voient pas.
      if (tile.aggFn === 'avg' || tile.aggFn === 'min' || tile.aggFn === 'max') return warn('advice.sunburst.notAdditive');
      const levelsWanted = [tile.dimension].concat(data.tileDrillLevels(tile)).filter((c, i, all) => c && all.indexOf(c) === i);
      const sb = data.sunburstTree(rows, data.sunburstLevels(tile), tile.measure, tile.aggFn);
      if (sb.negative > 0) return warn('advice.sunburst.negative');
      if (levelsWanted.length > data.SUNBURST_MAX_LEVELS) return warn('advice.sunburst.tooManyLevels', { max: data.SUNBURST_MAX_LEVELS });
      const colors = data.paletteColors(tile.palette).length;
      if (sb.roots.length > colors) return tip('advice.sunburst.tooManyColors', { n: sb.roots.length, max: colors });
      if (sb.hidden > 0) return tip('advice.sunburst.hidden', { n: sb.hidden, max: data.SUNBURST_MAX_CHILDREN });
    }
    if (type === 'combo') {
      if (tile.comboMode === 'pareto') {
        if (tile.aggFn === 'avg' || tile.aggFn === 'min' || tile.aggFn === 'max') return warn('advice.combo.paretoAgg');
        if (agg.some((g) => g.value < 0)) return warn('advice.combo.paretoNegative');
      } else if (tile.measureY === tile.measure && (tile.aggFnY || tile.aggFn) === tile.aggFn) {
        return warn('advice.combo.sameSeries');
      }
      if (n > BAR_MAX_VERTICAL * 2) return warn('advice.combo.manyBars', { n });
    }
    if (type === 'funnel') {
      if (agg.some((g) => g.value < 0)) return warn('advice.funnel.negative');
      if (n > FUNNEL_MAX_STAGES) return warn('advice.funnel.tooManyStages', { n });
    }
    if (type === 'line' && hasDimension) {
      if (!timeLike) return warn('advice.line.notTime', { dimension: tile.dimension });
      if (tile.sortMode === 'value-desc' || tile.sortMode === 'value-asc') return warn('advice.line.valueSort');
    }
    if (type === 'scatter' && hasDimension) {
      // Bulles : la colonne de couleur ne peut pas être celle des points ; au-delà du nombre de couleurs de la palette elles se
      // répètent ; une taille nulle ou négative n'a pas d'aire (la bulle n'est pas dessinée).
      if (tile.seriesColumn) {
        if (tile.seriesColumn === tile.dimension) return warn('advice.bubble.sameAsDimension');
        const colors = new Set(rows.map((r) => r[tile.seriesColumn])).size;
        const cap = Math.min(SERIES_MAX, data.paletteColors(tile.palette).length);
        if (colors > cap) return warn('advice.bubble.tooManyColors', { n: colors, max: cap });
      }
      if (tile.measureSize) {
        const sizes = data.groupByAggregate(rows, tile.dimension, tile.measureSize, tile.aggFnSize || tile.aggFn || 'sum');
        const flat = sizes.filter((g) => { const v = typeof g.value === 'bigint' ? Number(g.value) : g.value; return !(Number.isFinite(v) && v > 0); }).length;
        if (flat) return warn('advice.bubble.sizeSign', { n: flat });
      }
    }
    if (data.isSeriesTile(tile)) {
      if (tile.seriesColumn === tile.dimension) return warn('advice.series.sameAsDimension');
      const seriesCount = new Set(rows.map((r) => r[tile.seriesColumn])).size;
      // Au-delà du nombre de couleurs de la palette choisie, ECharts reprend au début : deux séries
      // auraient la même couleur. Le plafond suit donc la palette (8 en Standard, 6 en Okabe-Ito…).
      const seriesCap = Math.min(SERIES_MAX, data.paletteColors(tile.palette).length);
      // Petits multiples : une couleur par série n'est plus le sujet (chaque série a son panneau) ; le plafond est le nombre de panneaux,
      // et des catégories trop nombreuses n'ont plus la place de se lire dans un panneau étroit.
      const small = data.isSmallMultiplesTile(tile);
      if (small && seriesCount > data.SMALL_MULTIPLES_MAX) return warn('advice.smallMultiples.tooMany', { n: seriesCount, max: data.SMALL_MULTIPLES_MAX });
      if (small && seriesCount < 2) return tip('advice.smallMultiples.single');
      if (small && n > SMALL_MULTIPLES_MAX_CATEGORIES) return tip('advice.smallMultiples.tooManyCategories', { n, max: SMALL_MULTIPLES_MAX_CATEGORIES });
      if (!small && seriesCount > seriesCap) return warn('advice.series.tooMany', { n: seriesCount, max: seriesCap });
      // Une pile additionne les hauteurs : sans sens pour une moyenne, un minimum ou un maximum.
      if (data.isStackedTile(tile) && (tile.aggFn === 'avg' || tile.aggFn === 'min' || tile.aggFn === 'max')) return warn('advice.stacked.notAdditive');
      // 100 % : une part n'a de sens que pour des valeurs positives (un total nul ou une pile qui descend sous zéro ne se lit pas en %).
      if (data.isStackedPercentTile(tile) && tile.aggFn === 'sum' && rows.some((r) => numericValue(r[tile.measure]) !== null && numericValue(r[tile.measure]) < 0)) return warn('advice.stackedPercent.negative');
    }
    // Palette choisie plus courte que le nombre de parts/étapes : la 1re couleur revient (et un camembert
    // fait se toucher la 1re et la dernière part). Seulement quand une palette a été choisie : le
    // comportement de la palette historique ne change pas.
    if (tile.palette && (type === 'pie' || type === 'funnel' || type === 'treemap')) {
      const colors = data.paletteColors(tile.palette).length;
      if (n > colors) return warn('advice.palette.tooFewColors', { n, max: colors });
    }
    if (type === 'radar') {
      const axes = tile.radarAxisMode === 'columns' ? (tile.radarAxes || []).length : n;
      if (axes > RADAR_MAX_AXES) return warn('advice.radar.tooManyAxes', { n: axes });
      // Mode colonnes : tous les axes partagent la MÊME échelle (voulu : une compétence notée sur 20 ne se compare qu'à une
      // autre notée sur 20). Des colonnes d'ordres de grandeur très différents (une quantité à 19 et un montant à 65 420)
      // écrasent alors les petites au centre : un avertissement plutôt qu'une normalisation qui fausserait la comparaison.
      if (tile.radarAxisMode === 'columns') {
        const means = (tile.radarAxes || []).filter(Boolean)
          .map((col) => ({ col, v: Math.abs(Number(data.aggregateSingle(rows, col, 'avg'))) }))
          .filter((m) => Number.isFinite(m.v) && m.v > 0);
        if (means.length > 1) {
          const small = means.reduce((a, b) => (b.v < a.v ? b : a));
          const big = means.reduce((a, b) => (b.v > a.v ? b : a));
          if (big.v / small.v >= RADAR_SCALE_RATIO) return warn('advice.radar.mixedScales', { small: small.col, big: big.col });
        }
      }
    }
    if (type === 'gauge' && tile.measure && Number.isFinite(tile.gaugeMin) && Number.isFinite(tile.gaugeMax)) {
      const value = data.aggregateSingle(rows, tile.measure, tile.aggFn || 'sum');
      if (value < tile.gaugeMin || value > tile.gaugeMax) {
        return warn('advice.gauge.outOfRange', { value: round(value), min: tile.gaugeMin, max: tile.gaugeMax });
      }
    }

    // Données incomplètes : la tuile n'en montre qu'une partie.
    const emptyColumn = [dimProfile, measureProfile].find((p) => p && p.emptyRatio > 0.5);
    if (emptyColumn) return warn('advice.data.mostlyEmpty', { column: emptyColumn.id, pct: Math.round(emptyColumn.emptyRatio * 100) });

    // Se lit mieux autrement.
    if ((type === 'line' || type === 'waterfall') && hasDimension && tile.sortMode !== 'label' && timeLike
      && sortableByLabel(agg.map((g) => g.dimension)) && !appearsAscending(rows, tile.dimension)) {
      return tip(type === 'line' ? 'advice.line.unordered' : 'advice.waterfall.unordered', { dimension: tile.dimension });
    }
    if (type === 'line' && hasDimension && n > 0 && n < 3) return tip('advice.line.fewPoints', { n });
    if (type === 'bar' && hasDimension && !tile.measureMode && !tile.horizontal) {
      if (n > BAR_MAX_VERTICAL) return tip('advice.bar.horizontal', { n });
      const longest = agg.reduce((m, g) => Math.max(m, String(g.dimension).length), 0);
      if (n >= 4 && longest > LONG_LABEL) return tip('advice.bar.longLabels', { maxLen: longest });
    }
    if ((type === 'bar' || type === 'pie') && hasDimension && !tile.sortMode && n >= 6 && !timeLike
      && !(tile.measureMode && tile.measureMode !== 'brut')) {
      return tip('advice.bar.unsorted');
    }
    return null;
  }

  // Pourquoi un type est inutilisable avec ces données (rien de plus parlant qu'un champ qui se
  // remplit tout seul d'une mauvaise colonne), ou null.
  function typeFit(type, ctx) {
    const hasMeasure = ctx.measures.length > 0;
    switch (type) {
      case 'scatter':
        return ctx.measures.filter((p) => !p.ordinal).length < 2 ? 'advice.fit.needTwoMeasures' : null;
      case 'pivot':
      case 'heatmap':
      case 'sankey':
      case 'sunburst':
        return ctx.categories.filter((d) => d.distinct >= 2).length < 2 ? 'advice.fit.needTwoDimensions' : null;
      case 'wordcloud':
        return ctx.profiles.some((p) => p.kind === 'text' && p.role !== 'constant') ? null : 'advice.fit.needText';
      case 'line':
        return ctx.time ? null : 'advice.fit.noTime';
      case 'calendar':
        return ctx.profiles.some((p) => p.role === 'time') ? null : 'advice.fit.noDate';
      case 'gantt':
        return ctx.profiles.filter((p) => p.role === 'time').length >= 2 ? null : 'advice.fit.noTwoDates';
      case 'kpi':
      case 'gauge':
      case 'histogram':
      case 'box':
        return hasMeasure ? null : 'advice.fit.noMeasure';
      default:
        return null;
    }
  }

  // Une ligne par type pour l'étape « Choisir » : l'avertissement que ce type provoquerait avec les
  // valeurs par défaut du tableau (voir defaultsForType), sinon la raison pour laquelle ces données ne
  // s'y prêtent pas, sinon la phrase générique « quand l'utiliser ». Toujours un objet, jamais null.
  function adviceForType(type, rows, columnIds) {
    const generic = { key: USE_KEYS[type] || USE_KEYS.bar, vars: {}, level: 'info' };
    if (type === 'text' || type === 'table') return generic;
    if (!USE_KEYS[type] || !Array.isArray(rows) || !rows.length) return generic;
    const ctx = analyzeColumns(rows, columnIds);
    if (!ctx.profiles.length) return generic;
    const unfit = typeFit(type, ctx);
    if (unfit) return { key: unfit, vars: {}, level: 'warn' };
    const defaults = defaultsForType(type, rows, columnIds);
    const warning = defaults ? adviceForTile(Object.assign({ type }, defaults), rows) : null;
    return warning || generic;
  }

  // ---------------------------------------------------------------------------------------------
  // Aperçu d'une suggestion
  // ---------------------------------------------------------------------------------------------

  // Plus grand nombre de points tracés dans une miniature : au-delà, on ne voit qu'une tendance.
  const PREVIEW_MAX_POINTS = 24;
  const PREVIEW_MAX_BARS = 6;

  function topShares(groups, max) {
    const positive = groups.filter((g) => Number.isFinite(g.value) && g.value > 0)
      .sort((a, b) => b.value - a.value).slice(0, max);
    const total = positive.reduce((sum, g) => sum + g.value, 0);
    return total > 0 ? positive.map((g) => g.value / total) : null;
  }

  function evenSample(values, max) {
    if (values.length <= max) return values;
    return Array.from({ length: max }, (_, i) => values[Math.round(i * (values.length - 1) / (max - 1))]);
  }

  // Miniature d'une tuile à partir des vraies données, SANS ECharts : des nombres normalisés (0 à 1)
  // qu'une fonction de dessin SVG (js/welcome.js:previewSvg) transforme en quelques traits. Une
  // vraie instance ECharts par carte d'accueil coûterait un graphique complet (et ses gestionnaires
  // de clic, branchés sur le store) pour une vignette de 120 pixels. `null` si le type n'a pas de
  // miniature ou si les données n'en donnent aucune.
  function previewFor(tileData, rows) {
    if (!tileData || !Array.isArray(rows) || !rows.length) return null;
    const type = tileData.type;
    const aggFn = tileData.aggFn || 'sum';
    const grouped = () => {
      const groups = data.groupByAggregate(rows, tileData.dimension, tileData.measure, aggFn);
      return data.isSortableTile(tileData) ? data.sortGroups(groups, tileData.sortMode) : groups;
    };
    switch (type) {
      case 'kpi': {
        const trend = tileData.trendDimension
          ? data.computeTrend(rows, tileData.trendDimension, tileData.measure, aggFn) : null;
        return { kind: 'value', value: data.aggregateSingle(rows, tileData.measure, aggFn), trendPct: trend ? trend.deltaPct : null };
      }
      case 'bar': {
        const values = grouped().slice(0, PREVIEW_MAX_BARS).map((g) => Math.abs(Number(g.value)) || 0);
        const top = Math.max.apply(null, values);
        return top > 0 ? { kind: 'bars', values: values.map((v) => v / top), horizontal: !!tileData.horizontal } : null;
      }
      case 'line': {
        const values = evenSample(grouped().map((g) => Number(g.value) || 0), PREVIEW_MAX_POINTS);
        if (values.length < 2) return null;
        const lo = Math.min.apply(null, values);
        const hi = Math.max.apply(null, values);
        return { kind: 'line', values: values.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo))), area: !!tileData.areaFill };
      }
      case 'pie': {
        const values = topShares(grouped(), PREVIEW_MAX_BARS);
        return values ? { kind: 'pie', values, donut: !!tileData.donut } : null;
      }
      case 'treemap': {
        const values = topShares(grouped(), PREVIEW_MAX_BARS);
        return values ? { kind: 'treemap', values } : null;
      }
      case 'funnel': {
        // Largeurs relatives à la plus large étape, dans l'ordre affiché (tri choisi ou ordre des données).
        const values = grouped().slice(0, PREVIEW_MAX_BARS).map((g) => Math.max(0, Number(g.value) || 0));
        const top = Math.max.apply(null, values);
        return (values.length >= 2 && top > 0) ? { kind: 'funnel', values: values.map((v) => v / top) } : null;
      }
      case 'scatter': {
        const xs = data.groupByAggregate(rows, tileData.dimension, tileData.measure, aggFn).map((g) => Number(g.value) || 0);
        const ys = data.groupByAggregate(rows, tileData.dimension, tileData.measureY, aggFn).map((g) => Number(g.value) || 0);
        const n = Math.min(xs.length, ys.length, 20);
        if (n < 2) return null;
        const norm = (arr) => {
          const lo = Math.min.apply(null, arr);
          const hi = Math.max.apply(null, arr);
          return arr.map((v) => (hi === lo ? 0.5 : (v - lo) / (hi - lo)));
        };
        const nx = norm(xs.slice(0, n));
        const ny = norm(ys.slice(0, n));
        return { kind: 'points', points: nx.map((x, i) => ({ x, y: ny[i] })) };
      }
      case 'radar': {
        const values = tileData.radarAxisMode === 'columns'
          ? (tileData.radarAxes || []).map((col) => data.aggregateSingle(rows, col, 'avg'))
          : grouped().map((g) => Number(g.value) || 0);
        const top = Math.max.apply(null, values.map(Math.abs));
        return (values.length >= 3 && top > 0) ? { kind: 'radar', values: values.map((v) => Math.abs(v) / top) } : null;
      }
      case 'gauge': {
        const value = data.aggregateSingle(rows, tileData.measure, aggFn);
        const span = tileData.gaugeMax - tileData.gaugeMin;
        return span > 0 ? { kind: 'gauge', ratio: Math.max(0, Math.min(1, (value - tileData.gaugeMin) / span)) } : null;
      }
      case 'pivot':
        return { kind: 'grid' };
      case 'heatmap':
        // Les vraies cases (la plus chaude se voit), sinon la trame d'un tableau.
        return types.previewFor(tileData, rows, typeCore) || { kind: 'grid' };
      default:
        // Pareto / barres + courbe, histogramme, boîtes, cascade, calendrier, planning, soleil, objectif : js/advice-types.js.
        return types.previewFor(tileData, rows, typeCore);
    }
  }
  return {
    TILE_TYPES, USE_KEYS, previewFor, defaultsForType, adviceForTile, adviceForType
  };
});
