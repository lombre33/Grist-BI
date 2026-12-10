/*
 * Conseil de visualisation et assistance au premier lancement (onboarding) : fonctions pures,
 * testables sous Node (voir dev-tests/test-data.js), sans DOM ni Grist — même convention que
 * js/pbix-layout.js et js/keywords.js. Ce module décide QUOI proposer à partir des données ; ce
 * sont js/main.js et index.html (écran d'accueil, étape « Choisir ») qui décident COMMENT l'afficher.
 *
 * AUCUN TEXTE EN DUR : toute suggestion ou tout conseil renvoie une clé i18n + ses variables
 * (`titleKey`/`titleVars`, `reasonKey`/`reasonVars`, `{ key, vars }`), que l'appelant traduit via
 * `GristBI.i18n.t(key, vars)` (clés `advice.*` de js/i18n.js — un test Node vérifie que chaque clé
 * citée ici existe bien en fr ET en anglais). Seule exception, `tileData.title` : un titre de tuile
 * est une chaîne persistée dans la configuration du tableau de bord, donc résolue à la création
 * (via `opts.t` si l'appelant le fournit, sinon un repli neutre fait des seuls noms de colonnes).
 *
 * Les données sont lues telles quelles (tableau de lignes `{colonne: valeur}` déjà enrichi par
 * js/main.js:withDateHierarchies, donc avec les colonnes dérivées `<date>.Annee/.Trimestre/.Mois`
 * quand le tableau a une colonne date) : ce module ne lit jamais le type Grist réel d'une colonne,
 * il l'infère des valeurs — comme js/main.js:inferColumnKind, dont `columnKind` ci-dessous est la
 * version « vote sur un échantillon » plutôt que « première valeur non vide ».
 *
 * Heuristiques volontairement prudentes : mieux vaut ne rien proposer qu'un graphique absurde. Tout
 * ce qui est deviné depuis le NOM d'une colonne (identifiant, jours/mois) reste un indice
 * supplémentaire, jamais la seule raison d'une décision, puisque les noms sont ceux de la personne.
 *
 * Coupé en trois le 10/12/2026 (audit `gwaudit` A-TAILLE-01) : le PROFIL des colonnes est dans js/advice-profile.js (chargé avant), les
 * tuiles SUGGÉRÉES (candidats, notes d'intérêt, choix) sont ici, et les valeurs par défaut d'un type, les avertissements de lisibilité et
 * les miniatures dans js/advice-tile.js (`extend`, comme js/data.js et js/data-tiles.js ; sous Node ce fichier le charge tout seul).
 * `GristBI.advice` garde exactement la même API.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./data.js'), require('./advice-insights.js'), require('./advice-types.js'), require('./advice-names.js'), require('./advice-profile.js'));
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.advice = factory(root.GristBI.data, root.GristBI.adviceInsights, root.GristBI.adviceTypes, root.GristBI.adviceNames, root.GristBI.adviceProfile);
  }
})(typeof self !== 'undefined' ? self : this, function (data, insights, types, names, profile) {
  'use strict';

  // Le profil des colonnes (js/advice-profile.js) : ce que ce fichier en lit.
  const {
    MAX_CATEGORIES, RADAR_MAX_AXES, LONG_LABEL, isEmpty, sampleOf, isUnitPriceName, UNIT_PRICE_RANK_PENALTY, aggFor, additive,
    sortableByLabel, cardinalityFit, findTimeAxis, analyzeColumns, appearsAscending
  } = profile;

  // Fonctions de js/advice-tile.js (voir `api.extend`, tout en bas) : posées ici à son chargement. `defaultsFor` du `typeCore` ci-dessous
  // appelle `defaultsForType` par son nom.
  const tileFunctions = {};
  const defaultsForType = (...args) => tileFunctions.defaultsForType(...args);

  // ---------------------------------------------------------------------------------------------
  // Tuiles suggérées
  // ---------------------------------------------------------------------------------------------

  // Titre du formulaire manuel (js/main.js) : « <mesure> par <dimension> » — repris ici à travers
  // `t` pour suivre la langue ; sans `t`, un repli sans mot de la langue.
  function resolveTitle(opts, key, vars, fallback) {
    return (opts && typeof opts.t === 'function') ? opts.t(key, vars) : fallback;
  }

  // Un FLUX de choses qui ont un état (tickets, tâches, candidatures, opportunités) : une clé par ligne ET un axe qui s'appelle statut, priorité,
  // étape (le dictionnaire de `js/advice-names.js` classe étape, phase et stade parmi les statuts)… La première question est « combien par état ? », avant même la moyenne d'une note : le dénombrement entre alors parmi les mesures
  // (`withCount`, réservé à la construction des suggestions : les types spécialisés gardent leur propre choix de mesure). Sans cet axe-là, compter
  // les lignes ne dit rien de plus que les mesures déjà proposées.
  const STATE_KINDS = new Set(['status', 'level']);
  function isStateAxis(p) { return STATE_KINDS.has(p.sem); }
  function entityRows(ctx) {
    return ctx.profiles.some((p) => p.role === 'identifier') && ctx.categories.some(isStateAxis);
  }

  function measureOptions(ctx, withCount) {
    // Un numéro de mois, de semaine ou de jour (petit entier dense répété sur de nombreuses lignes) n'est pas une quantité : « Mois par
    // Poste » ou « Mois pèse 17 % du total » n'ont aucun sens. Il ne sert de mesure que s'il n'y a rien d'autre à mesurer.
    const real = ctx.measures.filter((p) => !p.ordinal);
    const options = (real.length ? real : ctx.measures).slice(0, 2).map((p) => ({ column: p.id, aggFn: aggFor(p), count: false, profile: p }));
    if (ctx.countColumn && (!options.length || (withCount && entityRows(ctx)))) {
      // Des choses qui passent par des états ET dont aucune mesure ne s'additionne (des notes, des taux, des prix : on les moyenne) : leur NOMBRE est la
      // seule quantité de la table, donc LA première mesure (« combien de candidatures ? »), la moyenne vient après. Sans cela, « note d'entretien
      // moyenne » (chiffre clé, courbe, barres) passait devant le nombre de candidatures, que la table existe pour compter.
      const leading = options.every((m) => m.aggFn !== 'sum');
      // Sinon dernière de la liste, mais comptée comme la DEUXIÈME pour le score de ses tuiles (`slot`) : elle ne fait pas reculer les vraies mesures.
      const counted = { column: ctx.countColumn, aggFn: 'count', count: true, profile: null, extra: options.length > 0 && !leading };
      if (leading) options.unshift(counted);
      else options.push(counted);
    }
    return options;
  }

  // Rang d'une option de mesure pour la pénalité de score (0,8 par rang) : un dénombrement ajouté après les mesures vaut au plus la deuxième.
  function slot(m, i) { return m.extra ? Math.min(i, 1) : i; }

  function nonNegative(m) { return m.count || (m.profile && m.profile.negatives === 0); }

  // L'intention d'une tuile : ce que la personne cherche à savoir. Sert d'étiquette sur la carte de suggestion et à varier les propositions.
  const INTENT_BY_TYPE = Object.assign({
    kpi: 'overview', line: 'trend', bar: 'compare', pie: 'share', treemap: 'share', scatter: 'relation', pivot: 'cross', radar: 'profile'
  }, types.INTENT_BY_TYPE);
  // Littéraux (et non construits par concaténation) pour que le test de couverture i18n les retrouve dans ce fichier.
  const INTENT_KEYS = {
    overview: 'advice.intent.overview',
    trend: 'advice.intent.trend',
    compare: 'advice.intent.compare',
    share: 'advice.intent.share',
    relation: 'advice.intent.relation',
    cross: 'advice.intent.cross',
    profile: 'advice.intent.profile',
    concentrate: 'advice.intent.concentrate',
    distribution: 'advice.intent.distribution',
    change: 'advice.intent.change',
    stages: 'advice.intent.stages',
    rhythm: 'advice.intent.rhythm',
    schedule: 'advice.intent.schedule',
    structure: 'advice.intent.structure',
    goal: 'advice.intent.goal'
  };

  function candidate(base) { return Object.assign({ dims: [], measures: [], intent: INTENT_BY_TYPE[base.type] || 'compare' }, base); }

  function buildCandidates(rows, ctx, opts) {
    const out = [];
    const measureOpts = measureOptions(ctx, true);
    if (!measureOpts.length) return out;
    const dimsCat = ctx.categories.slice(0, 3);
    const title = (m, dimension) => (m.count
      ? { key: 'advice.title.countBy', vars: { dimension }, fallback: dimension }
      : { key: 'advice.title.byDimension', vars: { measure: m.column, dimension }, fallback: `${m.column} / ${dimension}` });

    // 1. KPI : le total (avec tendance quand il existe au moins deux années).
    measureOpts.forEach((m, i) => {
      const trendDimension = (ctx.time && ctx.time.numericKeys && ctx.byId.get(ctx.time.dimension).distinct >= 2)
        ? ctx.time.dimension : undefined;
      const titleSpec = m.count
        ? { key: 'advice.title.countAll', vars: {}, fallback: m.column }
        : (m.aggFn === 'avg'
          ? { key: 'advice.title.average', vars: { measure: m.column }, fallback: m.column }
          : { key: 'advice.title.total', vars: { measure: m.column }, fallback: m.column });
      out.push(candidate({
        type: 'kpi',
        score: 7 + (trendDimension ? 1 : 0) - slot(m, i) * 0.8,
        measures: [m.column],
        tileData: Object.assign(
          { type: 'kpi', dimension: '', measure: m.column, aggFn: m.aggFn,
            title: resolveTitle(opts, titleSpec.key, titleSpec.vars, titleSpec.fallback) },
          trendDimension ? { trendDimension } : {}
        ),
        titleKey: titleSpec.key,
        titleVars: titleSpec.vars,
        reasonKey: trendDimension ? 'advice.reason.kpiTrend'
          : (m.count ? 'advice.reason.kpiCount' : (m.aggFn === 'avg' ? 'advice.reason.kpiAverage' : 'advice.reason.kpiTotal')),
        reasonVars: trendDimension ? { measure: m.column, dimension: trendDimension } : { measure: m.column }
      }));
    });

    // 2. Courbe dans le temps.
    if (ctx.time) {
      measureOpts.forEach((m, i) => {
        const ts = title(m, ctx.time.dimension);
        const sortable = !ctx.time.unchecked && sortableByLabel(sampleOf(rows).map((r) => r[ctx.time.dimension]));
        const ascending = !sortable || appearsAscending(rows, ctx.time.dimension);
        out.push(candidate({
          type: 'line',
          score: 9 - slot(m, i) * 0.8,
          dims: [ctx.time.dimension],
          measures: [m.column],
          tileData: Object.assign(
            { type: 'line', dimension: ctx.time.dimension, measure: m.column, aggFn: m.aggFn,
              title: resolveTitle(opts, ts.key, ts.vars, ts.fallback) },
            ctx.time.drillDimensions ? { drillDimensions: ctx.time.drillDimensions } : {},
            ascending ? {} : { sortMode: 'label' }
          ),
          titleKey: ts.key,
          titleVars: ts.vars,
          reasonKey: 'advice.reason.lineTime',
          reasonVars: { dimension: ctx.time.dimension }
        }));
      });
    }

    // 3. Comparaison de catégories (barres triées, horizontales si nombreuses ou à libellés longs).
    dimsCat.forEach((d) => {
      measureOpts.filter((m) => m.column !== d.id).forEach((m, i) => {
        const ts = title(m, d.id);
        // Axe qui a déjà son ordre (nombre, mois, trimestre) : on ne le retrie pas par valeur.
        const ordinal = d.kind === 'number' || d.timeLike;
        const horizontal = d.distinct >= 9 || (d.distinct >= 4 && d.maxLen > LONG_LABEL);
        out.push(candidate({
          type: 'bar',
          score: 8 + cardinalityFit(d.distinct) - slot(m, i) * 0.8 - (ordinal ? 1 : 0),
          dims: [d.id],
          measures: [m.column],
          tileData: Object.assign(
            { type: 'bar', dimension: d.id, measure: m.column, aggFn: m.aggFn,
              title: resolveTitle(opts, ts.key, ts.vars, ts.fallback) },
            ordinal ? {} : { sortMode: 'value-desc' },
            horizontal ? { horizontal: true } : {}
          ),
          titleKey: ts.key,
          titleVars: ts.vars,
          reasonKey: 'advice.reason.barCompare',
          reasonVars: { n: d.distinct, dimension: d.id }
        }));
      });
    });

    // 4. Part d'un tout : anneau, seulement quand peu de parts et aucune valeur négative.
    dimsCat.filter((d) => d.kind === 'text' && d.distinct >= 2 && d.distinct <= 6).forEach((d) => {
      measureOpts.filter((m) => nonNegative(m) && additive(m)).forEach((m, i) => {
        const ts = title(m, d.id);
        out.push(candidate({
          type: 'pie',
          score: 6.5 - slot(m, i) * 0.8,
          dims: [d.id],
          measures: [m.column],
          tileData: { type: 'pie', dimension: d.id, measure: m.column, aggFn: m.aggFn,
            title: resolveTitle(opts, ts.key, ts.vars, ts.fallback), donut: true, showPct: true, sortMode: 'value-desc' },
          titleKey: ts.key,
          titleVars: ts.vars,
          reasonKey: 'advice.reason.piePart',
          reasonVars: { n: d.distinct, dimension: d.id }
        }));
      });
    });

    // 5. Treemap : beaucoup de catégories positives, que des barres rendraient trop denses.
    ctx.categories.filter((d) => d.kind === 'text' && d.distinct >= 9 && d.distinct <= MAX_CATEGORIES).slice(0, 2).forEach((d) => {
      measureOpts.filter((m) => nonNegative(m) && additive(m)).slice(0, 1).forEach((m) => {
        const ts = title(m, d.id);
        out.push(candidate({
          type: 'treemap',
          score: 5,
          dims: [d.id],
          measures: [m.column],
          tileData: { type: 'treemap', dimension: d.id, measure: m.column, aggFn: m.aggFn,
            title: resolveTitle(opts, ts.key, ts.vars, ts.fallback) },
          titleKey: ts.key,
          titleVars: ts.vars,
          reasonKey: 'advice.reason.treemapShare',
          reasonVars: { n: d.distinct, dimension: d.id }
        }));
      });
    });

    // 6. Nuage de points : deux vraies mesures, un point par catégorie ou par individu.
    const numericMeasures = ctx.measures.filter((p) => !p.ordinal);
    const pointDims = ctx.profiles.filter((p) => (p.role === 'category' && !p.yearLike && p.distinct >= 5)
      || (p.role === 'highCardinality' && p.distinct <= 300) || (p.role === 'identifier' && p.kind === 'text' && p.distinct <= 300));
    if (numericMeasures.length >= 2 && pointDims.length) {
      const pointDimension = pointDims[0];
      const [x, y] = numericMeasures;
      out.push(candidate({
        type: 'scatter',
        score: 5.5,
        dims: [pointDimension.id],
        measures: [x.id, y.id],
        tileData: { type: 'scatter', dimension: pointDimension.id, measure: x.id, measureY: y.id, aggFn: (x.score || y.score) ? 'avg' : 'sum', // un seul agrégat pour X et Y : dès qu'une note est en jeu, des moyennes par point
          title: resolveTitle(opts, 'advice.title.scatter', { measure: x.id, measureY: y.id, dimension: pointDimension.id }, `${y.id} / ${x.id}`) },
        titleKey: 'advice.title.scatter',
        titleVars: { measure: x.id, measureY: y.id, dimension: pointDimension.id },
        reasonKey: 'advice.reason.scatterRelation',
        reasonVars: { measure: x.id, measureY: y.id }
      }));
    }

    // 7. Tableau croisé : deux axes catégoriels peu fournis.
    const smallDims = ctx.categories.filter((d) => d.kind === 'text' && d.distinct >= 2 && d.distinct <= 12);
    if (smallDims.length >= 2) {
      const [d1, d2] = smallDims;
      measureOpts.slice(0, 1).forEach((m) => {
        out.push(candidate({
          type: 'pivot',
          score: 5,
          dims: [d1.id, d2.id],
          measures: [m.column],
          tileData: { type: 'pivot', dimension: d1.id, columnDimension: d2.id, measure: m.column, aggFn: m.aggFn,
            title: resolveTitle(opts, 'advice.title.byTwoDimensions', { measure: m.column, dimension: d1.id, columnDimension: d2.id },
              `${m.column} / ${d1.id} × ${d2.id}`) },
          titleKey: 'advice.title.byTwoDimensions',
          titleVars: { measure: m.column, dimension: d1.id, columnDimension: d2.id },
          reasonKey: 'advice.reason.pivotCross',
          reasonVars: { dimension: d1.id, columnDimension: d2.id }
        }));
      });
    }

    // 8. Radar « compétences en colonnes » : au moins 3 mesures sur une échelle commune.
    const radarAxes = radarAxisColumns(ctx);
    if (radarAxes.length >= 3) {
      out.push(candidate({
        type: 'radar',
        score: 7.5,
        measures: radarAxes,
        tileData: { type: 'radar', radarAxisMode: 'columns', radarAxes, dimension: '', measure: radarAxes[0], aggFn: 'avg',
          title: resolveTitle(opts, 'advice.title.radar', { axes: radarAxes.join(', ') }, radarAxes.join(', ')) },
        titleKey: 'advice.title.radar',
        titleVars: { axes: radarAxes.join(', ') },
        reasonKey: 'advice.reason.radarSkills',
        reasonVars: { n: radarAxes.length }
      }));
    }

    // 9. Les types spécialisés (Pareto, barres + courbe, histogramme, boîtes, cascade, entonnoir, calendrier, planning, carte de chaleur,
    // soleil, objectif) : js/advice-types.js et les deux fichiers qu'il appelle.
    return dropSuperseded(out.concat(types.candidates(rows, ctx, opts, typeCore)));
  }

  // Une suggestion plus précise remplace celle qu'elle englobe : le chiffre clé AVEC son objectif prend la place des chiffres clés nus de la
  // mesure et de sa cible (le total de l'objectif n'apprend rien de plus) et des graphiques qui ne mettent face à face que ces deux colonnes
  // (barres + courbe, nuage de points : la progression les dit mieux), la carte de chaleur celle du tableau croisé des mêmes deux colonnes, et le
  // soleil celle du tableau croisé de deux colonnes emboîtées (région × département : chaque département n'a qu'une case, le tableau n'est
  // qu'une diagonale vide).
  function dropSuperseded(list) {
    const goals = list.filter((c) => c.type === 'kpi' && c.tileData.targetColumn);
    const crossed = list.filter((c) => c.type === 'heatmap' || c.type === 'sunburst').map((c) => c.dims.slice().sort().join('\u0001'));
    const onlyGoalColumns = (c) => goals.some((g) => c.measures.length === 2 && c.measures.every((m) => g.measures.indexOf(m) !== -1));
    // Un soleil dessine déjà, en anneau central, les parts de sa première colonne : l'anneau, le treemap et les barres de CETTE colonne (même mesure, même
    // agrégat) ne disent rien de plus. Les graphiques de la colonne du dehors (l'anneau extérieur) restent : le soleil les montre, il ne les remplace pas.
    const ringKey = (c) => [c.tileData.dimension, c.tileData.measure, c.tileData.aggFn].join('\u0001');
    const centres = list.filter((c) => c.type === 'sunburst').map(ringKey);
    return list.filter((c) => {
      if (['bar', 'pie', 'treemap'].indexOf(c.type) !== -1 && centres.indexOf(ringKey(c)) !== -1) return false;
      if (c.type === 'kpi' && !c.tileData.targetColumn) return !goals.some((g) => g.measures.indexOf(c.tileData.measure) !== -1);
      if (c.type === 'pivot') return crossed.indexOf(c.dims.slice().sort().join('\u0001')) === -1;
      if (c.type === 'scatter' || (c.type === 'combo' && c.tileData.comboMode !== 'pareto')) return !onlyGoalColumns(c);
      return true;
    });
  }

  // Colonnes numériques qui ressemblent à des « compétences » : au moins 3, toutes entre 0 et 100,
  // d'amplitudes comparables (une note sur 20 et un chiffre d'affaires en millions ne se superposent
  // pas), au plus 8 pour rester lisibles.
  function radarAxisColumns(ctx) {
    // Une famille de notes (au moins 3 colonnes de la même échelle : Maths, Français, Anglais sur 20) est LE cas d'usage du radar ;
    // on prend la plus nombreuse, dans l'ordre des colonnes de la table.
    const families = new Map();
    ctx.profiles.filter((p) => p.score && p.scaleTop > 1).forEach((p) => families.set(p.scaleTop, (families.get(p.scaleTop) || []).concat(p)));
    let family = [];
    families.forEach((list) => { if (list.length > family.length) family = list; });
    if (family.length >= 3) return family.slice(0, RADAR_MAX_AXES).map((p) => p.id);
    const scored = ctx.measures.filter((p) => !p.lowCardinality && p.min >= 0 && p.max <= 100 && p.max > 0);
    if (scored.length < 3) return [];
    const top = Math.max.apply(null, scored.map((p) => p.max));
    const comparable = scored.filter((p) => p.max >= top / 5);
    return comparable.length >= 3 ? comparable.slice(0, RADAR_MAX_AXES).map((p) => p.id) : [];
  }

  // ---------------------------------------------------------------------------------------------
  // Intérêt tiré des DONNÉES, et explication chiffrée (niveau 2)
  // ---------------------------------------------------------------------------------------------

  // Le score fixe de chaque type est un a priori (une courbe vaut mieux qu'un tableau croisé) ; ce que montrent les données le
  // corrige : `score = a priori + SCORE_SPAN x (intérêt - SCORE_NEUTRAL)`, soit de -1,6 (graphique qui ne montre rien : barres
  // toutes égales, nuage sans lien) à +2,4 (très net). Un candidat dont on ne sait rien calculer garde son a priori.
  const SCORE_SPAN = 4;
  const SCORE_NEUTRAL = 0.4;
  // En dessous de cet intérêt, le graphique n'a « rien à montrer » (sa propre explication le dit) : il passe derrière tout ce qui a
  // un fait à raconter, même à fort a priori, et ne revient qu'à défaut d'autre chose.
  const DULL_INTEREST = 0.2;
  const DULL_PENALTY = 1.5;
  // Rapport entre le plus grand et le plus petit groupe à partir duquel on le dit (« 1,3 fois plus élevé ») ; en dessous, les groupes sont « proches ».
  const SPREAD_MIN_RATIO = 1.25;

  // Les groupes `dimension` x `mesure` (agrégat `aggFn`) sur les lignes qui servent aux chiffres (l'échantillon réparti, voir
  // sampleOf), calculés UNE fois par suggestTiles : une table de 300 000 lignes ne se regroupe pas trente fois.
  function groupsFor(ctx, dimension, measure, aggFn, sortMode) {
    if (!ctx.groupCache) ctx.groupCache = new Map();
    const key = [dimension, measure, aggFn, sortMode || ''].join('\u0001');
    if (!ctx.groupCache.has(key)) {
      const groups = data.groupByAggregate(ctx.insightRows, dimension, measure, aggFn);
      ctx.groupCache.set(key, sortMode ? data.sortGroups(groups, sortMode) : groups);
    }
    return ctx.groupCache.get(key);
  }

  // Valeur par CASE d'un tableau croisé (`[{ dimension: 'a × b', value }]`) : même agrégat que la tuile, une passe.
  function cellGroups(ctx, first, second, measure, aggFn) {
    const cells = new Map();
    for (const row of ctx.insightRows) {
      const a = row[first];
      const b = row[second];
      if (isEmpty(a) || isEmpty(b)) continue;
      const key = `${a} × ${b}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(row[measure]);
    }
    return Array.from(cells.entries()).map(([key, values]) => ({
      dimension: key,
      value: data.aggregateSingle(values.map((v) => ({ v })), 'v', aggFn)
    }));
  }

  const fmt = (x, ctx, digits) => insights.formatNumber(x, ctx.lang, digits);

  // Ce que js/advice-types.js reçoit de ce fichier (il ne l'importe pas : pas d'import circulaire) : les fonctions communes aux candidats.
  const typeCore = {
    candidate, resolveTitle, groupsFor, aggFor, fmt, sampleOf, appearsAscending, measureOptions,
    // Les valeurs par défaut d'un type (les mêmes que le formulaire), pour les colonnes de `ctx` : le planning y lit ses deux colonnes de dates.
    defaultsFor: (type, rows, ctx) => defaultsForType(type, rows, ctx.profiles.map((p) => p.id))
  };

  // Une explication « Nord pèse 42 % du total de Montant » : la part d'un groupe quand les valeurs s'additionnent.
  function shareReason(c, share, ctx, withTop3) {
    const count = !!c.countMeasure;
    const top3 = withTop3 && share.n >= 4 && share.top3Share < 0.995;
    if (top3) {
      return {
        key: count ? 'advice.insight.pieTopThreeCount' : 'advice.insight.pieTopThree',
        vars: { top: share.topName, pct: insights.percentOf(share.topShare), pct3: insights.percentOf(share.top3Share), measure: c.measures[0] }
      };
    }
    return {
      key: count ? 'advice.insight.topShareCount' : 'advice.insight.topShare',
      vars: { top: share.topName, pct: insights.percentOf(share.topShare), measure: c.measures[0] }
    };
  }

  // Remplit `c.facts` (les NOMBRES derrière l'explication, pour les essais et pour qui voudra les montrer autrement),
  // `c.interest` (0 à 1), `c.insight` (clé + variables de l'explication chiffrée) et ajuste `c.score`. Ne jette JAMAIS : un
  // calcul qui échoue laisse la suggestion avec son a priori et sa raison générique.
  function annotate(c, ctx) {
    try {
      const td = c.tileData;
      const aggFn = td.aggFn;
      const measure = td.measure;
      c.countMeasure = aggFn === 'count';
      const isAdditive = aggFn === 'sum' || aggFn === 'count';
      let facts = null;
      let note = null;
      let insight = null;

      if (c.type === 'kpi' && !types.handles(c)) {
        const trend = td.trendDimension ? data.computeTrend(ctx.insightRows, td.trendDimension, measure, aggFn) : null;
        if (trend) {
          facts = { deltaPct: trend.deltaPct, latestKey: trend.latestKey, previousKey: trend.previousKey };
          // Le chiffre clé est la base d'un tableau de bord : une évolution nulle ne le dégrade pas (note neutre au plus bas), une forte l'élève.
          note = SCORE_NEUTRAL + (1 - SCORE_NEUTRAL) * Math.min(1, Math.abs(trend.deltaPct) / 30);
          const pct = Math.round(Math.abs(trend.deltaPct));
          insight = {
            key: pct === 0 ? 'advice.insight.kpiFlat' : (trend.deltaPct > 0 ? 'advice.insight.kpiUp' : 'advice.insight.kpiDown'),
            vars: { measure, pct, latest: trend.latestKey, previous: trend.previousKey }
          };
        }
      } else if (c.type === 'line') {
        const groups = groupsFor(ctx, td.dimension, measure, aggFn, td.sortMode === 'label' ? 'label' : undefined);
        const trend = insights.trendStats(groups.map((g) => g.value));
        if (trend) {
          facts = { changePct: trend.changePct, direction: trend.direction, r2: trend.r2, n: trend.n, from: String(groups[0].dimension), to: String(groups[groups.length - 1].dimension) };
          note = insights.interest.trend(trend);
          if (trend.changePct !== null) {
            const pct = Math.round(Math.abs(trend.changePct));
            insight = {
              key: pct < 5 || trend.direction === 'flat' ? 'advice.insight.lineFlat' : (trend.direction === 'up' ? 'advice.insight.lineUp' : 'advice.insight.lineDown'),
              vars: { measure, pct, from: facts.from, to: facts.to }
            };
          }
        }
      } else if (c.type === 'bar' || c.type === 'pie' || c.type === 'treemap') {
        const groups = groupsFor(ctx, td.dimension, measure, aggFn);
        const share = isAdditive ? insights.shareStats(groups) : null;
        const spread = insights.spreadStats(groups);
        if (share || spread) {
          facts = {};
          if (share) Object.assign(facts, { topName: share.topName, topShare: share.topShare, top3Share: share.top3Share, n: share.n });
          if (spread) Object.assign(facts, { ratio: spread.ratio, cv: spread.cv, maxName: spread.maxName, minName: spread.minName });
          note = c.type === 'bar' ? insights.interest.compare(share, spread) : insights.interest.share(share);
          if (share && (c.type !== 'bar' || share.topShare >= Math.max(0.25, 1.5 * share.equalShare))) {
            insight = shareReason(c, share, ctx, c.type !== 'bar');
          } else if (spread && spread.ratio !== null && spread.ratio >= SPREAD_MIN_RATIO) {
            insight = { key: c.countMeasure ? 'advice.insight.spreadCount' : 'advice.insight.spread', vars: { measure, high: spread.maxName, low: spread.minName, ratio: fmt(spread.ratio, ctx, 1) } };
          } else if (c.type === 'bar' && spread && spread.ratio === null && spread.minValue < 0 && spread.maxValue !== spread.minValue) {
            // Groupes de signes mêlés (recettes et dépenses) : pas de rapport, mais un plus haut et un plus bas qui se disent.
            insight = { key: 'advice.insight.signed', vars: { high: spread.maxName, low: spread.minName, highValue: fmt(spread.maxValue, ctx, 0), lowValue: fmt(spread.minValue, ctx, 0) } };
          } else if (c.type === 'bar' && spread && spread.ratio !== null) {
            // « Proches » seulement quand le rapport existe (la plus petite valeur est positive) : des groupes de signes mêlés (un poste de
            // recettes et un poste de dépenses) ne sont jamais « proches », ils n'ont simplement pas de rapport.
            insight = { key: 'advice.insight.flat', vars: { dimension: td.dimension, n: groups.length } };
          }
        }
      } else if (c.type === 'scatter') {
        const xs = groupsFor(ctx, td.dimension, measure, aggFn);
        const ys = new Map(groupsFor(ctx, td.dimension, td.measureY, aggFn).map((g) => [String(g.dimension), g.value]));
        const pairs = xs.filter((g) => ys.has(String(g.dimension)));
        const corr = insights.correlationStats(pairs.map((g) => g.value), pairs.map((g) => ys.get(String(g.dimension))));
        if (!corr) {
          note = 0.2; // trop peu de points pour établir un lien : l'a priori d'un nuage de points ne tient plus
        } else {
          facts = { r: corr.r, n: corr.n };
          note = insights.interest.relation(corr);
          c.score += insights.interest.relationBonus(corr);
          const vars = { measure, measureY: td.measureY, r: insights.formatCorrelation(corr.r, ctx.lang) };
          insight = { key: corr.r >= 0.5 ? 'advice.insight.scatterUp' : (corr.r <= -0.5 ? 'advice.insight.scatterDown' : 'advice.insight.scatterWeak'), vars };
        }
      } else if (c.type === 'pivot') {
        const cells = cellGroups(ctx, td.dimension, td.columnDimension, measure, aggFn);
        const share = isAdditive ? insights.shareStats(cells) : null;
        const spread = insights.spreadStats(cells);
        if (share || spread) {
          facts = share ? { topCell: share.topName, topShare: share.topShare, cells: share.n } : { cells: spread.n, ratio: spread.ratio };
          note = share ? insights.interest.share(share) : insights.interest.compare(null, spread);
          if (share) insight = { key: c.countMeasure ? 'advice.insight.pivotTopCount' : 'advice.insight.pivotTop', vars: { cell: share.topName, pct: insights.percentOf(share.topShare), measure } };
          else if (spread.ratio !== null && spread.ratio >= SPREAD_MIN_RATIO) insight = { key: c.countMeasure ? 'advice.insight.spreadCount' : 'advice.insight.spread', vars: { measure, high: spread.maxName, low: spread.minName, ratio: fmt(spread.ratio, ctx, 1) } };
        }
      } else if (types.handles(c)) {
        const typed = types.annotate(c, ctx, typeCore);
        if (typed) { facts = typed.facts; note = typed.note; insight = typed.insight; if (typed.bonus) c.score += typed.bonus; }
      } else if (c.type === 'radar') {
        const axes = td.radarAxisMode === 'columns' ? (td.radarAxes || []) : [];
        const means = axes.map((col) => ({ dimension: col, value: data.aggregateSingle(ctx.insightRows, col, 'avg') }));
        const spread = insights.spreadStats(means);
        if (spread) {
          facts = { high: spread.maxName, low: spread.minName, ratio: spread.ratio, cv: spread.cv };
          note = insights.interest.profile(spread);
          insight = (spread.ratio !== null && spread.ratio < 1.15)
            ? { key: 'advice.insight.radarEven', vars: { n: spread.n } }
            : { key: 'advice.insight.radarProfile', vars: { high: spread.maxName, low: spread.minName, highValue: fmt(spread.maxValue, ctx, 1), lowValue: fmt(spread.minValue, ctx, 1) } };
        }
      }

      // Un prix unitaire n'est jamais le chiffre vedette (il se moyenne, il ne s'additionne pas) : il passe derrière tout vrai montant, quoi
      // que disent les données (bug réel n°47 : la barre « prix par produit » varie beaucoup, ce n'est pas pour autant le premier réflexe).
      // (Un histogramme ou des boîtes de prix, eux, n'agrègent rien : voir la répartition des prix est un usage normal.)
      if (measure && aggFn && isUnitPriceName(measure)) c.score -= UNIT_PRICE_RANK_PENALTY;
      c.score += nameBonus(c, ctx);
      if (facts) c.facts = facts;
      if (note !== null) {
        c.interest = Math.round(note * 1000) / 1000;
        c.score += SCORE_SPAN * (note - SCORE_NEUTRAL) - (note < DULL_INTEREST ? DULL_PENALTY : 0);
      }
      if (insight) c.insight = insight;
    } catch (e) { /* un chiffre qui échoue ne retire jamais une suggestion : elle garde son a priori */ }
    return c;
  }

  // Le coup de pouce que le NOM des colonnes donne à une suggestion : une mesure qui s'appelle « Montant », « CA » ou « Salaire » (même avec une faute) passe un peu
  // devant une mesure sans nom d'argent, un axe qui s'appelle « Statut » ou « Région » devant un axe sans nom. Petit (les données, elles, disent le fait) : de
  // quoi départager deux suggestions voisines, jamais de quoi en faire passer une qui n'a rien à montrer.
  const NAME_BONUS_MEASURE = { amount: 0.3, rate: 0.3, quantity: 0.1 };
  const NAME_BONUS_AXIS = 0.15;
  const NAME_BONUS_COUNT_BY_STATE = 0.8;
  function nameBonus(c, ctx) {
    let bonus = 0;
    const m = c.tileData && c.tileData.measure ? ctx.byId.get(c.tileData.measure) : null;
    if (m && !c.countMeasure) bonus += NAME_BONUS_MEASURE[m.sem] || 0;
    const axis = (c.dims || []).map((d) => ctx.byId.get(d)).find((p) => p && (p.sem === 'status' || p.sem === 'category' || p.sem === 'categoryMod'));
    // « Combien par statut / par priorité » : la question de base d'un flux de choses qui ont un état (voir `entityRows`).
    const stateAxis = c.countMeasure && (c.dims || []).map((d) => ctx.byId.get(d)).some((p) => p && isStateAxis(p));
    return bonus + (axis ? NAME_BONUS_AXIS : 0) + (stateAxis ? NAME_BONUS_COUNT_BY_STATE : 0);
  }

  // Choisit `limit` suggestions variées : à score proche, un type, une dimension ou une mesure déjà
  // retenus pèsent contre un nouveau candidat — trois « barres par région » ne montrent rien de plus
  // qu'une seule. Une même INTENTION (comparer, répartir, suivre dans le temps…) pèse un peu aussi : la
  // personne veut voir trois choses différentes, pas trois réponses à la même question.
  const ANOTHER_QUESTION = new Set(['waterfall']);
  function pickDiverse(candidates, limit) {
    const chosen = [];
    const pool = candidates.slice();
    while (chosen.length < limit && pool.length) {
      let best = -1;
      let bestScore = -Infinity;
      pool.forEach((c, i) => {
        let s = c.score;
        chosen.forEach((k) => {
          if (k.type === c.type) s -= 3;
          if (k.intent === c.intent) s -= 0.75;
          if (c.dims.some((d) => k.dims.indexOf(d) !== -1)) s -= 1.5;
          // Les MÊMES colonnes dites autrement (une barre et un anneau de « Salaire par Service », avec la même phrase) : la 2e n'apprend rien.
          // Sauf une cascade : elle pose une AUTRE question sur les mêmes colonnes (de quoi le solde est fait) — la barre des postes et la
          // cascade des postes ne se remplacent pas (une barre ne dit pas le solde).
          if (!ANOTHER_QUESTION.has(c.type) && !ANOTHER_QUESTION.has(k.type)
            && c.dims.length && c.dims.length === k.dims.length && c.dims.every((d) => k.dims.indexOf(d) !== -1)
            && c.measures.length === k.measures.length && c.measures.every((m) => k.measures.indexOf(m) !== -1)) s -= 2.5;
          if (c.measures.some((m) => k.measures.indexOf(m) !== -1)) s -= 0.25;
        });
        if (s > bestScore) { bestScore = s; best = i; }
      });
      chosen.push(pool.splice(best, 1)[0]);
    }
    return chosen;
  }

  // Ce que le classement lit : profil des colonnes, échantillon réparti, langue. Partagé par `suggestTiles` et `suggestAround`. Rend `null` sans ligne
  // ni colonne exploitable.
  function prepareContext(rows, columnIds, opts) {
    if (!Array.isArray(rows) || !rows.length) return null;
    const ctx = analyzeColumns(rows, columnIds, opts && opts.columnInfo);
    if (!ctx.profiles.length) return null;
    // Les chiffres (parts, tendance, corrélation…) se calculent sur l'échantillon réparti : ce sont des rapports, jamais des totaux.
    ctx.insightRows = sampleOf(rows);
    ctx.allRows = rows; // les calculs qui ne se tirent pas au sort (jours d'un calendrier) lisent toutes les lignes
    ctx.lang = (opts && opts.lang) === 'en' ? 'en' : 'fr';
    return ctx;
  }

  function toSuggestion(c) {
    return {
      type: c.type,
      dimension: c.tileData.dimension,
      measure: c.tileData.measure,
      aggFn: c.tileData.aggFn,
      tileData: c.tileData,
      intent: c.intent,
      intentKey: INTENT_KEYS[c.intent],
      score: Math.round(c.score * 100) / 100,
      interest: c.interest,
      facts: c.facts,
      // L'explication chiffrée quand les données en donnent une, sinon la raison générique du type.
      insightKey: c.insight ? c.insight.key : undefined,
      titleKey: c.titleKey,
      titleVars: c.titleVars,
      reasonKey: c.insight ? c.insight.key : c.reasonKey,
      reasonVars: c.insight ? c.insight.vars : c.reasonVars,
      baseReasonKey: c.reasonKey,
      baseReasonVars: c.reasonVars
    };
  }

  // Tuiles à proposer pour un tableau sans aucune tuile : `opts.limit` (3 par défaut), classées par
  // pertinence. Chaque élément porte `tileData` (à passer à `store.addTile` avec un `id`), un
  // `score` et les clés d'affichage de la carte : `titleKey/titleVars` et `reasonKey/reasonVars`.
  // `opts.t` (facultatif) résout le titre persisté de la tuile dans la langue courante.
  function suggestTiles(rows, columnIds, opts) {
    const ctx = prepareContext(rows, columnIds, opts);
    if (!ctx) return [];
    const limit = (opts && opts.limit) || 3;
    const candidates = buildCandidates(rows, ctx, opts).map((c) => annotate(c, ctx));
    return pickDiverse(candidates, limit).map(toSuggestion);
  }

  // « Que faire avec cette colonne ? » (js/advice-column.js) : le MÊME catalogue de tuiles, mais la colonne choisie passe en tête de son rôle —
  // première mesure, première catégorie, axe du temps — au lieu d'attendre qu'elle soit la mieux classée (le catalogue ne regarde que les deux
  // premières mesures et les trois premières catégories : une troisième colonne n'y paraissait jamais). Rend `{ profile, suggestions }` (TOUS les
  // candidats annotés, sans choix : c'est l'appelant qui écarte ceux qui ne lisent pas la colonne, les doublons, et qui choisit) ou `null`
  // (aucune ligne, colonne inconnue). Une colonne qui n'a aucun rôle graphique (identifiant, référence, liste, texte libre, constante) rend un profil
  // et la liste que le catalogue en tire telle quelle, souvent vide.
  function focusContext(ctx, p) {
    const first = (list) => [p].concat(list.filter((q) => q !== p));
    const focus = Object.assign({}, ctx);
    if (p.role === 'measure') {
      focus.measures = first(ctx.measures);
      if (ctx.categories.indexOf(p) !== -1) focus.categories = first(ctx.categories);
    } else if (p.role === 'category' && !p.yearLike) {
      focus.categories = first(ctx.categories);
    } else if (p.role === 'time' || (p.role === 'category' && p.yearLike)) {
      focus.time = findTimeAxis([p], ctx.byId);
    }
    return focus;
  }

  function suggestAround(rows, columnIds, column, opts) {
    const ctx = prepareContext(rows, columnIds, opts);
    const profile = ctx && ctx.byId.get(column);
    if (!profile) return null;
    const focus = focusContext(ctx, profile);
    const candidates = buildCandidates(rows, focus, opts).map((c) => annotate(c, focus));
    return { profile, suggestions: candidates.map(toSuggestion) };
  }
  // Ce que js/advice-tile.js reçoit : le profil des colonnes, `data`/`types`/`insights`, et ce qui se construit ici.
  const tileCore = Object.assign({}, profile, {
    data, types, insights, typeCore, INTENT_BY_TYPE, INTENT_KEYS, radarAxisColumns, suggestTiles, suggestAround
  });
  // Deux contrôles de forme que les modules d'assistance (advice-complete, -column, -join, -pages, -tables) partagent au lieu de les recopier.
  const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const text = (v) => (typeof v === 'string' && v !== '' ? v : '');
  const api = {
    isObject, text, INTENT_KEYS, INTENT_BY_TYPE, setColumnInfo: profile.setColumnInfo,
    profileColumns: profile.profileColumns, analyzeColumns, columnKind: profile.columnKind,
    suggestTiles, suggestAround, appearsAscending, isUnitPriceName, aggFor, HIERARCHY_RE: profile.HIERARCHY_RE
  };
  api.extend = function extend(factory) {
    Object.assign(tileFunctions, factory(tileCore));
    Object.assign(api, tileFunctions);
    return api;
  };
  if (typeof module === 'object' && module.exports) api.extend(require('./advice-tile.js'));
  return api;
});
