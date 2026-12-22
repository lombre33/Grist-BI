/*
 * Objectifs et cibles, lot 3 (10/12/2026, étude du 19/11/2026) : la JAUGE avec objectif (repère sur le cadran, arc coloré selon le niveau, phrase
 * « 55 % de l'objectif (10 000) ») et le SEUIL VERTICAL d'un histogramme (`tile.threshold`).
 * Lancer : node dev-tests/test-targets-gauge.js
 * Pur JS sous Node : le calcul (`js/data-cards.js` : `gaugeGoal`, `histogramThresholdOf`), la place de la phrase (`js/format.js:gaugeLayout`), le dessin de
 * `js/charts-targets.js` joué sur des options et des mises en page fabriquées (jamais un navigateur), les conseils (`js/advice-tile.js`), l'export Excel de la
 * jauge, le câblage lu dans les sources (formulaire, rendu, module graphique), les textes fr/en et une configuration d'avant ce lot, relue octet pour octet.
 * Le geste réel (formulaire, vrai clic sur « Ajouter » / « Modifier », arc et repère lus dans ECharts et dans l'image, vrai clic sur une barre, en page directe
 * ET en cadre isolé) est joué dans `dev-tests/test-browser.js` (`TEST_BROWSER_ONLY=gaugehist`).
 * Les vérifications sont rejouées sur des versions FAUTIVES des fichiers : une version qui passe l'essai est un trou de l'essai.
 */
'use strict';
const { assert, vm, createChecks, loadModule, loadWithReplaced, readJs } = require('./lib/shared.js');
const i18n = require('../js/i18n.js');
const { read, readMain } = require('./lib/helpers.js');

const checks = createChecks({ normalize: (v) => JSON.parse(JSON.stringify(v === undefined ? null : v)) });
const { ok, eq, same } = checks;
const near = (a, b, eps, label) => ok(typeof a === 'number' && Math.abs(a - b) <= eps, `${label} : ${a} proche de ${b}`);

// ---- Fixtures --------------------------------------------------------------------------------------------------------------------------------
const gaugeTile = (extra) => Object.assign({ id: 'g', type: 'gauge', title: 'G', measure: 'Montant', aggFn: 'sum', gaugeMin: 0, gaugeMax: 2000, target: 1000 }, extra);
const histTile = (extra) => Object.assign({ id: 'h', type: 'histogram', title: 'H', measure: 'Montant', threshold: 600 }, extra);
// Dix classes de 200 : de 0 à 2000.
const BINS = Array.from({ length: 10 }, (_, i) => ({ lo: i * 200, hi: (i + 1) * 200, count: i + 1, last: i === 9 }));

// ---- Le calcul : js/data-cards.js, js/data-export.js -----------------------------------------------------------------------------------------
function dataChecks(D) {
  // Jauge avec objectif : même progression que la carte (seuils et sens compris), plus la place de l'objectif sur le cadran.
  eq(D.gaugeGoal(gaugeTile(), 550, 1000, 0, 2000), { pct: 55, fill: 0.55, level: 'bad', target: 1000, frac: 0.5 }, '55 % de 1 000 sur une échelle 0-2 000 : rouge, repère à la moitié');
  same(D.gaugeGoal(gaugeTile(), 800, 1000, 0, 2000).level, 'warn', '80 % : orange');
  same(D.gaugeGoal(gaugeTile(), 950, 1000, 0, 2000).level, 'good', '95 % : vert');
  same(D.gaugeGoal(gaugeTile({ goodPct: 50, warnPct: 30 }), 550, 1000, 0, 2000).level, 'good', 'seuils de la tuile');
  eq(D.gaugeGoal(gaugeTile({ targetDir: 'atMost' }), 1050, 1000, 0, 2000).level, 'warn', '« ne pas dépasser » : 105 % = orange');
  eq(D.gaugeGoal(gaugeTile({ targetDir: 'atMost' }), 550, 1000, 0, 2000).level, 'good', '« ne pas dépasser » : 55 % = vert');
  same(D.gaugeGoal(gaugeTile({ targetDir: 'atMost' }), 1300, 1000, 0, 2000).level, 'bad', '« ne pas dépasser » : 130 % = rouge');
  same(D.gaugeGoal(gaugeTile({ targetDir: 'atLeast' }), 550, 1000, 0, 2000).level, 'bad', 'un sens inconnu est lu comme « atteindre ou dépasser »');
  // La place sur le cadran : aux bornes, au milieu, hors de l'échelle.
  same(D.gaugeGoal(gaugeTile(), 1, 0.0001, 0, 2000).frac < 0.001, true, 'un objectif minuscule est tout près de la borne basse');
  same(D.gaugeGoal(gaugeTile(), 1, 2000, 0, 2000).frac, 1, 'objectif = borne haute : repère au bout du cadran');
  same(D.gaugeGoal(gaugeTile(), 1, 100, 100, 2000).frac, 0, 'objectif = borne basse : repère au début du cadran');
  same(D.gaugeGoal(gaugeTile(), 550, 3000, 0, 2000).frac, null, 'objectif au-delà de la borne haute : pas de repère');
  same(D.gaugeGoal(gaugeTile(), 550, 3000, 0, 2000).level, 'bad', 'mais le niveau et le pourcentage restent');
  near(D.gaugeGoal(gaugeTile(), 550, 3000, 0, 2000).pct, 18.333, 0.01, 'et le pourcentage');
  same(D.gaugeGoal(gaugeTile(), 50, 50, 100, 2000).frac, null, 'objectif sous la borne basse : pas de repère');
  same(D.gaugeGoal(gaugeTile(), 550, 1000, 2000, 0).frac, null, 'échelle à l’envers (max <= min) : pas de repère');
  same(D.gaugeGoal(gaugeTile(), 550, 1000, 0, 0).frac, null, 'échelle de largeur nulle : pas de repère');
  same(D.gaugeGoal(gaugeTile(), 5, 100, 100, 100).frac, null, 'échelle de largeur nulle et objectif posé dessus : jamais 0 / 0');
  same(D.gaugeGoal(gaugeTile(), 550, 1000, 'a', 2000).frac, null, 'borne illisible : pas de repère');
  eq(D.gaugeGoal(gaugeTile(), 550, 1000, -1000, 1000).frac, 1, 'échelle qui passe par zéro : (1000 - (-1000)) / 2000');
  // Sans objectif exploitable ou sans valeur : la jauge reste celle d'avant.
  [[0, 'nul'], [-5, 'négatif'], [null, 'absent'], [undefined, 'non défini'], ['abc', 'texte'], [NaN, 'NaN'], [Infinity, 'infini']].forEach(([target, label]) => {
    same(D.gaugeGoal(gaugeTile(), 550, target, 0, 2000), null, `objectif ${label} : aucun repère, aucune couleur de niveau`);
  });
  eq(D.gaugeGoal(gaugeTile(), 550, '1000', 0, 2000), { pct: 55, fill: 0.55, level: 'bad', target: 1000, frac: 0.5 }, 'un objectif en texte numérique est lu comme un nombre');
  same(typeof D.gaugeGoal(gaugeTile(), 550, '1000', 0, 2000).target, 'number', 'et rendu comme un nombre');
  eq(D.gaugeGoal(gaugeTile(), 550, 1000n, 0, 2000), { pct: 55, fill: 0.55, level: 'bad', target: 1000, frac: 0.5 }, 'un objectif BigInt (DuckDB) ne fait pas lever le calcul de place');
  same(D.gaugeGoal(gaugeTile(), null, 1000, 0, 2000), null, 'valeur absente : rien à comparer');
  same(D.gaugeGoal(null, 550, 1000, 0, 2000).level, 'bad', 'tuile absente : seuils par défaut, sans lever');

  // Seuil vertical d'un histogramme : seulement un VRAI nombre, dans les classes, sur un histogramme.
  eq(D.histogramThresholdOf(histTile(), BINS), { value: 600, lo: 0, hi: 2000, frac: 0.3 }, 'seuil 600 sur 0-2 000');
  eq(D.histogramThresholdOf(histTile({ threshold: 0 }), BINS), { value: 0, lo: 0, hi: 2000, frac: 0 }, 'à la borne basse : tracé (0 est une vraie valeur)');
  eq(D.histogramThresholdOf(histTile({ threshold: 2000 }), BINS).frac, 1, 'à la borne haute : tracé');
  eq(D.histogramThresholdOf(histTile({ threshold: 600.5 }), BINS).value, 600.5, 'un seuil décimal reste décimal');
  const SHIFTED = [{ lo: 100, hi: 200, count: 3, last: false }, { lo: 200, hi: 300, count: 5, last: true }];
  eq(D.histogramThresholdOf(histTile({ threshold: 200 }), SHIFTED), { value: 200, lo: 100, hi: 300, frac: 0.5 }, 'classes qui ne commencent pas à 0 : la place se compte depuis la borne basse');
  same(D.histogramThresholdOf(histTile({ threshold: 50 }), SHIFTED), null, 'sous la borne basse de la première classe (qui n’est pas 0) : rien à tracer');
  same(D.histogramThresholdOf(histTile({ threshold: -1 }), BINS), null, 'sous la première classe : rien à tracer');
  same(D.histogramThresholdOf(histTile({ threshold: 2000.01 }), BINS), null, 'au-dessus de la dernière classe : rien à tracer');
  same(D.histogramThresholdOf(histTile({ threshold: '600' }), BINS), null, 'un texte relu d’une configuration n’est jamais un seuil');
  same(D.histogramThresholdOf(histTile({ threshold: NaN }), BINS), null, 'NaN');
  same(D.histogramThresholdOf(histTile({ threshold: Infinity }), BINS), null, 'infini');
  same(D.histogramThresholdOf(histTile({ threshold: null }), BINS), null, 'null');
  same(D.histogramThresholdOf(histTile({ threshold: undefined }), BINS), null, 'absent');
  same(D.histogramThresholdOf(histTile({ threshold: [600] }), BINS), null, 'une liste');
  same(D.histogramThresholdOf(histTile({ threshold: true }), BINS), null, 'un booléen');
  same(D.histogramThresholdOf(histTile({ type: 'bar' }), BINS), null, 'un autre type de tuile n’a pas de seuil vertical');
  same(D.histogramThresholdOf(histTile(), []), null, 'aucune classe');
  same(D.histogramThresholdOf(histTile(), null), null, 'classes absentes');
  same(D.histogramThresholdOf(null, BINS), null, 'tuile absente');
  same(D.histogramThresholdOf(histTile(), [{ lo: 5, hi: 5 }]), null, 'une classe de largeur nulle : pas d’axe');

  // Export Excel : la jauge dit son objectif comme la carte chiffre clé ; sans objectif, elle exporte ce qu'elle exportait.
  const rows = [];
  ['Nord', 'Sud'].forEach((r, i) => { for (let k = 0; k < 4; k++) rows.push({ Region: r, Montant: 100 * (i + 1), Cible: k ? null : 5000 }); });
  const state = { rows, activeFilters: [], advancedFilters: [], drillIns: {}, comments: [], pages: [] };
  eq(D.tileExportSheet(gaugeTile({ target: 1200 }), state), { name: 'G', header: ['Mesure', 'Valeur', 'Objectif', '% de l’objectif', 'Écart à l’objectif'], rows: [['sum(Montant)', 1200, 1200, 100, 0]] }, 'jauge à objectif saisi : objectif, %, écart');
  eq(D.tileExportSheet(gaugeTile({ target: undefined, targetColumn: 'Cible', targetAgg: 'max' }), state).rows, [['sum(Montant)', 1200, 5000, 24, -3800]], 'jauge à colonne d’objectifs (Max : une seule fois, pas 4 x 5 000)');
  eq(D.tileExportSheet(gaugeTile({ target: undefined }), state), { name: 'G', header: ['Mesure', 'Valeur'], rows: [['sum(Montant)', 1200]] }, 'sans objectif : exactement l’export d’avant');
  eq(D.tileExportSheet({ id: 'k', type: 'kpi', title: 'K', measure: 'Montant', aggFn: 'sum', target: 1200 }, state).header.length, 5, 'la carte chiffre clé exporte toujours son objectif');
}

// ---- La place de la phrase : js/format.js:gaugeLayout ----------------------------------------------------------------------------------------
function layoutChecks(F) {
  same(F.GAUGE_GOAL_ROOM, 18, 'une ligne de 18 px pour la phrase d’objectif');
  const before = F.gaugeLayout(280, 160);
  eq(F.gaugeLayout(280, 160, undefined, 0), before, 'sans place pour la phrase : exactement la mise en page d’avant');
  eq(F.gaugeLayout(280, 160, undefined, undefined), before, 'paramètre absent : la mise en page d’avant');
  eq(F.gaugeLayout(280, 160, undefined, -5), before, 'place négative : ignorée');
  eq(F.gaugeLayout(280, 160, undefined, NaN), before, 'place illisible : ignorée');
  const withGoal = F.gaugeLayout(280, 160, undefined, F.GAUGE_GOAL_ROOM);
  near(withGoal.below - before.below, 18, 1e-9, 'la place sous le cadran grandit de la ligne de phrase');
  ok(withGoal.r < before.r, 'dans une tuile basse, l’arc rétrécit pour garder la place de la phrase');
  ok(withGoal.cy + 12 + 1.25 * withGoal.valueMaxFont + 18 <= 160, 'la phrase tient dans la hauteur de la tuile');
  // Une tuile haute et étroite : le rayon est limité par la largeur, donc il ne bouge pas.
  eq(F.gaugeLayout(160, 400, undefined, F.GAUGE_GOAL_ROOM).r, F.gaugeLayout(160, 400).r, 'tuile haute : la phrase ne rétrécit pas l’arc');
  const ticks = [{ frac: 0.25, w10: 20 }, { frac: 0.5, w10: 20 }, { frac: 0.75, w10: 20 }];
  const t0 = F.gaugeLayout(280, 200, ticks);
  const t1 = F.gaugeLayout(280, 200, ticks, 18);
  ok(t1.r <= t0.r, 'avec des graduations aussi : l’arc ne grandit jamais');
  eq(F.gaugeLayout(280, 200, ticks, 0), t0, 'graduations sans phrase : comme avant');
}

// ---- Le dessin : js/charts-targets.js sur des mises en page et des options fabriquées -----------------------------------------------------------
function loadDrawing(D, F, transform) {
  const parts = {
    chartTheme: () => ({ text: '#111111', surface: '#ffffff' }),
    cssVar: (name, fallback) => fallback,
    clamp: (v, lo, hi) => Math.min(hi, Math.max(lo, v)),
    measureText: (s, px) => String(s).length * px * 0.55,
    computeGroupBy: () => Promise.resolve(null)
  };
  const window = { GristBI: { chartParts: parts, data: D, format: F, i18n: { t: i18n.t } } };
  const source = readJs('charts-targets.js');
  vm.runInNewContext(transform ? transform(source) : source, { window }, { filename: 'charts-targets.js' });
  return parts;
}
const FMT = { format: (v) => String(v), percent: (p) => `${Math.round(p)} %` };
const TH = { text: '#111111', surface: '#ffffff' };
const clone = (o) => JSON.parse(JSON.stringify(o));

function drawingChecks(D, F, load) {
  i18n.setLang('fr');
  const parts = load();
  const { gaugeGoalGraphic, addHistogramThreshold } = parts;
  ok(typeof gaugeGoalGraphic === 'function' && typeof addHistogramThreshold === 'function', 'les deux fonctions sont déposées dans `parts`');

  // ---- Le repère et la phrase d'une jauge ------------------------------------------------------------------------------------------------------
  const L = F.gaugeLayout(300, 200, undefined, F.GAUGE_GOAL_ROOM);
  const goal = (frac, pct, target) => ({ pct, fill: Math.min(1, pct / 100), level: 'bad', target, frac });
  const graphic = (g, layout, font) => gaugeGoalGraphic(layout || L, { goal: g, fmt: FMT }, TH, 'sans-serif', font || 24);
  const angleOf = (line) => Math.atan2(L.cy - line.shape.y2, line.shape.x2 - L.cx); // 0 = bout droit du cadran, π = bout gauche

  let els = graphic(goal(0.5, 55, 1000));
  eq(els.map((e) => e.type), ['line', 'line', 'text'], 'un halo, un trait, une phrase');
  const [halo, mark, text] = els;
  eq([halo.style.stroke, halo.style.lineWidth, mark.style.stroke, mark.style.lineWidth], ['#ffffff', 6, '#111111', 3], 'halo de la couleur de la carte (6 px), trait de la couleur du texte (3 px)');
  eq([halo.silent, mark.silent, text.silent], [true, true, true], 'rien ne capte le clic (il va à la tuile)');
  eq(mark.shape, halo.shape, 'halo et trait suivent la même ligne');
  near(angleOf(mark), Math.PI / 2, 1e-9, 'objectif au milieu : trait à la verticale');
  near(mark.shape.x1, L.cx, 1e-9, 'à la verticale : x du centre');
  near(Math.hypot(mark.shape.x1 - L.cx, mark.shape.y1 - L.cy), L.r - L.ringW - 3, 1e-9, 'le trait commence juste sous l’arc');
  near(Math.hypot(mark.shape.x2 - L.cx, mark.shape.y2 - L.cy), L.r + 2, 1e-9, 'et le dépasse de 2 px (les graduations commencent après)');
  near(angleOf(graphic(goal(0, 0, 100))[1]), Math.PI, 1e-9, 'fraction 0 : bout gauche du cadran');
  near(angleOf(graphic(goal(1, 100, 100))[1]), 0, 1e-9, 'fraction 1 : bout droit du cadran');
  near(angleOf(graphic(goal(0.25, 25, 100))[1]), Math.PI * 0.75, 1e-9, 'fraction 0,25 : à 135°');
  near(angleOf(graphic(goal(0.8, 80, 100))[1]), Math.PI * 0.2, 1e-9, 'fraction 0,8 : à 36°');
  // Pas de place sur l'échelle : la phrase seule.
  eq(graphic(goal(null, 55, 1000)).map((e) => e.type), ['text'], 'objectif hors de l’échelle : aucun trait, la phrase reste');
  // La phrase : pourcentage (écrit, jamais la couleur seule), objectif, place sous la valeur, centrée.
  same(text.style.text, '55 % de l’objectif (1000)', 'la phrase dit le pourcentage ET l’objectif');
  eq([text.x, text.style.textAlign, text.style.textVerticalAlign], [L.cx, 'center', 'top'], 'centrée sous la valeur');
  near(text.y, L.cy + 12 + 24 * 1.2 + 2, 1e-9, 'sous la valeur (12 px + 1,2 x la police + 2 px)');
  ok(/^\d+(\.\d+)?px /.test(text.style.font) && parseFloat(text.style.font) <= 13 && parseFloat(text.style.font) >= 9, 'police entre 9 et 13 px');
  same(graphic(goal(0.5, 153.3, 26648))[2].style.text, '153 % de l’objectif (26648)', 'au-delà de 100 % : le pourcentage dit tout');
  same(gaugeGoalGraphic(L, { goal: goal(0.5, 55, 1000), fmt: { format: () => '', percent: FMT.percent } }, TH, 'sans-serif', 24)[2].style.text, '55 % de l’objectif (1000)', 'un format qui ne rend rien : l’objectif brut');
  i18n.setLang('en');
  same(graphic(goal(0.5, 55, 1000))[2].style.text, '55 % of target (1000)', 'en anglais');
  i18n.setLang('fr');
  // Une tuile étroite : la phrase courte (sans l'objectif) plutôt qu'une phrase rognée ; une très large garde la longue.
  const narrow = F.gaugeLayout(130, 160, undefined, F.GAUGE_GOAL_ROOM);
  same(gaugeGoalGraphic(narrow, { goal: goal(0.5, 55, 123456789), fmt: { format: (v) => String(v), percent: FMT.percent } }, TH, 'sans-serif', 20)[2].style.text, '55 % de l’objectif', 'tuile de 130 px : la phrase courte');
  const wide = F.gaugeLayout(300, 160, undefined, F.GAUGE_GOAL_ROOM);
  ok(wide.valueMaxWidth < 2 * wide.cx - 16, 'précondition : la phrase a plus de place que l’anneau (elle passe sous les bornes)');
  same(gaugeGoalGraphic(wide, { goal: goal(0.5, 55, 74258), fmt: FMT }, TH, 'sans-serif', 20)[2].style.text, '55 % de l’objectif (74258)', 'tuile de 300 px : la phrase entière tient sous la valeur');
  const tiny = F.gaugeLayout(60, 160, undefined, F.GAUGE_GOAL_ROOM);
  same(parseFloat(gaugeGoalGraphic(tiny, { goal: goal(0.5, 55, 1000), fmt: FMT }, TH, 'sans-serif', 20)[2].style.font), 9, 'une tuile minuscule : la police s’arrête à 9 px (jamais illisible)');
  const small = parts.measureText(gaugeGoalGraphic(narrow, { goal: goal(0.5, 55, 1), fmt: FMT }, TH, 'sans-serif', 20)[2].style.text, 9);
  ok(small <= 2 * narrow.cx, 'même la plus petite phrase ne dépasse pas la tuile');

  // ---- Le seuil vertical d'un histogramme ------------------------------------------------------------------------------------------------------
  const histOption = (extra) => Object.assign({ tooltip: { trigger: 'axis' }, grid: { top: 10, left: 40, right: 10, bottom: 20 }, xAxis: { type: 'category', data: BINS.map((b) => `${b.lo} – ${b.hi}`) }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: BINS.map((b) => b.count) }] }, extra);
  let option = histOption();
  addHistogramThreshold(option, histTile(), { bins: BINS }, (v) => String(v));
  same(Array.isArray(option.xAxis) && option.xAxis.length, 2, 'un second axe horizontal');
  eq(option.xAxis[0], { type: 'category', data: BINS.map((b) => `${b.lo} – ${b.hi}`) }, 'l’axe des classes est gardé tel quel');
  eq(option.xAxis[1], { type: 'value', min: 0, max: 2000, show: false, gridIndex: 0, boundaryGap: false, axisPointer: { show: false } }, 'axe numérique masqué, des bornes des classes (un markLine sur l’axe des classes arrondirait à la barre voisine)');
  same(option.series.length, 2, 'une série de plus');
  const line = option.series[1];
  eq([line.type, line.xAxisIndex, line.yAxisIndex, line.data, line.silent], ['line', 1, 0, [], true], 'série vide, sur le second axe, qui ne capte pas le clic');
  eq(line.tooltip, { show: false }, 'hors de l’infobulle');
  eq(line.markLine.data, [{ xAxis: 600 }], 'le trait est à la valeur du seuil, sur l’axe numérique');
  eq([line.markLine.symbol, line.markLine.silent, line.markLine.lineStyle.type, line.markLine.lineStyle.width, line.markLine.lineStyle.color], ['none', true, 'dashed', 2, '#d03b3b'], 'trait pointillé de 2 px, couleur d’alerte de la page');
  same(line.markLine.label.formatter, 'Seuil 600', 'libellé « Seuil 600 »');
  same(line.markLine.label.align, 'center', 'libellé centré sur le trait');
  same(option.grid.top, 28, 'la grille laisse la place du libellé au-dessus du trait');
  eq([option.grid.left, option.grid.right, option.grid.bottom], [40, 10, 20], 'le reste de la grille est gardé');
  same(option.tooltip.trigger, 'axis', 'l’infobulle est gardée');
  option = histOption({ grid: { top: 40 } });
  addHistogramThreshold(option, histTile(), { bins: BINS }, String);
  same(option.grid.top, 40, 'une marge déjà plus haute est gardée');
  [[100, 'left'], [600, 'center'], [1900, 'right']].forEach(([v, align]) => {
    const o = histOption();
    addHistogramThreshold(o, histTile({ threshold: v }), { bins: BINS }, String);
    same(o.series[1].markLine.label.align, align, `seuil ${v} : libellé ${align} (il ne sort pas de la tuile)`);
  });
  option = histOption();
  addHistogramThreshold(option, histTile({ threshold: 600.5 }), { bins: BINS }, (v) => `${v} u`);
  same(option.series[1].markLine.label.formatter, 'Seuil 600.5 u', 'valeur écrite au format de la colonne');
  option = histOption();
  addHistogramThreshold(option, histTile(), { bins: BINS }, () => '');
  same(option.series[1].markLine.label.formatter, 'Seuil 600', 'un format qui ne rend rien : la valeur brute');
  i18n.setLang('en');
  option = histOption();
  addHistogramThreshold(option, histTile(), { bins: BINS }, String);
  same(option.series[1].markLine.label.formatter, 'Threshold 600', 'en anglais');
  i18n.setLang('fr');
  // Ce qui ne change rien : option intacte.
  [
    ['sans seuil', histTile({ threshold: undefined }), { bins: BINS }, histOption()],
    ['seuil texte', histTile({ threshold: '600' }), { bins: BINS }, histOption()],
    ['seuil NaN', histTile({ threshold: NaN }), { bins: BINS }, histOption()],
    ['seuil sous les classes', histTile({ threshold: -1 }), { bins: BINS }, histOption()],
    ['seuil au-dessus des classes', histTile({ threshold: 2001 }), { bins: BINS }, histOption()],
    ['autre type de tuile', histTile({ type: 'bar' }), { bins: BINS }, histOption()],
    ['classes absentes', histTile(), null, histOption()],
    ['aucune classe', histTile(), { bins: [] }, histOption()],
    ['axe déjà double', histTile(), { bins: BINS }, histOption({ xAxis: [{ type: 'category' }, { type: 'value' }] })],
    ['sans axe', histTile(), { bins: BINS }, histOption({ xAxis: undefined })],
    ['sans série', histTile(), { bins: BINS }, histOption({ series: undefined })]
  ].forEach(([label, tile, hist, o]) => {
    const before = clone(o);
    addHistogramThreshold(o, tile, hist, String);
    eq(o, before, `option intacte : ${label}`);
  });
  addHistogramThreshold(null, histTile(), { bins: BINS }, String);
  const binsBefore = clone(BINS);
  addHistogramThreshold(histOption(), histTile(), { bins: BINS }, String);
  eq(BINS, binsBefore, 'les classes ne sont pas modifiées');
}

// ---- Les conseils : js/advice-tile.js ---------------------------------------------------------------------------------------------------------
function adviceChecks(A) {
  const rows = [];
  for (let i = 0; i < 40; i++) rows.push({ Montant: 200 + i * 45, Cible: 5000 });
  const key = (tile) => { const a = A.adviceForTile(tile, rows); return a && a.key; };
  same(key({ type: 'histogram', measure: 'Montant', threshold: 1e9 }), 'advice.histogram.thresholdOutside', 'seuil hors des classes : le conseil le dit');
  same(key({ type: 'histogram', measure: 'Montant', threshold: -50 }), 'advice.histogram.thresholdOutside', 'seuil sous les classes aussi');
  ok(key({ type: 'histogram', measure: 'Montant', threshold: 600 }) !== 'advice.histogram.thresholdOutside', 'seuil dans les classes : aucun conseil de ce genre');
  ok(key({ type: 'histogram', measure: 'Montant' }) !== 'advice.histogram.thresholdOutside', 'sans seuil : aucun conseil de ce genre');
  ok(key({ type: 'histogram', measure: 'Montant', threshold: '1000000000' }) !== 'advice.histogram.thresholdOutside', 'un seuil texte n’est pas un seuil : rien à en dire');
  same(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', gaugeMax: 50000, target: 74258 }), 'advice.gauge.targetOutside', 'objectif au-delà du cadran : le conseil le dit');
  same(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', gaugeMin: 80000, gaugeMax: 90000, target: 74258 }), 'advice.gauge.targetOutside', 'objectif sous le cadran aussi');
  ok(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', gaugeMax: 100000, target: 74258 }) !== 'advice.gauge.targetOutside', 'objectif dans le cadran : rien à dire');
  ok(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', gaugeMax: 50000, targetColumn: 'Cible', targetAgg: 'max' }) !== 'advice.gauge.targetOutside', 'colonne d’objectifs (Max : 5 000) dans le cadran : rien à dire');
  same(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', gaugeMax: 3000, targetColumn: 'Cible', targetAgg: 'max' }), 'advice.gauge.targetOutside', 'colonne d’objectifs hors du cadran : le conseil le dit');
  ok(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', gaugeMax: 50000 }) !== 'advice.gauge.targetOutside', 'sans objectif : rien à dire');
  ok(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', gaugeMax: 50000, target: 0 }) !== 'advice.gauge.targetOutside', 'objectif nul : pas d’objectif, rien à dire');
  ok(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', gaugeMin: 80000, gaugeMax: 90000, target: 0 }) !== 'advice.gauge.targetOutside', 'objectif nul sous un cadran qui ne commence pas à 0 : toujours pas d’objectif, rien à dire');
  ok(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', gaugeMin: 80000, gaugeMax: 90000, target: -5 }) !== 'advice.gauge.targetOutside', 'objectif négatif : pas d’objectif non plus');
  ok(key({ type: 'gauge', measure: 'Montant', aggFn: 'sum', target: 74258 }) !== 'advice.gauge.targetOutside', 'sans borne haute choisie : la borne suit l’objectif, rien à dire');
}

// ---- Le câblage lu dans les sources ------------------------------------------------------------------------------------------------------------
function wiring(src) {
  const { main, index, harness, cards, extra, exportSrc, adviceTile, definition, champs, histogramme, textes, targets } = src;
  [index, harness].forEach((page, i) => {
    const name = i ? 'harness.html' : 'index.html';
    ok(/<div class="field" id="tile-threshold-field" hidden>/.test(page), `${name} : champ « Seuil », masqué par défaut`);
    ok(/<input type="number" id="tile-threshold" step="any"/.test(page), `${name} : saisie numérique libre`);
    ok(/<label for="tile-threshold" data-i18n="tileForm\.threshold\.label"/.test(page), `${name} : étiquetée (data-i18n)`);
  });
  // Formulaire
  ok(/thresholdField\.hidden = !isHistogram/.test(main), 'le seuil ne se propose que pour un histogramme');
  ok(/targetField\.hidden = !\(isKpi \|\| isProgress \|\| isGauge\)/.test(main), 'l’objectif se propose aussi pour la jauge');
  ok(/const usesTarget = isKpi \|\| isProgress \|\| isGauge/.test(main), 'readTileForm lit l’objectif d’une jauge');
  ok(/const own = type === 'kpi' \|\| type === 'progress' \|\| type === 'gauge'/.test(main), 'colonne, agrégation, sens et seuils aussi pour la jauge');
  ok(/const thresholdRaw = isHistogram \? thresholdInput\.value\.trim\(\) : ''/.test(main), 'le champ n’est lu que pour un histogramme');
  ok(/tileData\.threshold = isHistogram && thresholdValue !== undefined && Number\.isFinite\(thresholdValue\) \? thresholdValue : undefined/.test(main), '`threshold` écrit seulement rempli (une tuile qui n’y touche pas garde sa configuration)');
  ok(/fail\('tile-threshold', 'tileForm\.error\.thresholdNumber'\)/.test(main), 'un seuil qui n’est pas un nombre est refusé sous le champ');
  ok(/thresholdInput\.value = typeof tile\.threshold === 'number' && Number\.isFinite\(tile\.threshold\) \? tile\.threshold : ''/.test(main), '« Modifier » relit le seuil');
  ok(/thresholdInput\.value = ''/.test(main), 'ouverture à neuf : champ vidé');
  // Rendu
  ok((cards.match(/computeAggregateSingle\(rows, tile\.targetColumn, targetAggOf\(tile\)\)/g) || []).length === 2, 'charts-cards.js : la colonne d’objectifs agrégée par `targetAggOf` pour la carte ET la jauge');
  ok(/gaugeGoal\(tile, value == null \? null : shown, targetValue, min, max\)/.test(cards), 'la jauge calcule son objectif (sans valeur, pas de comparaison)');
  ok(/F\.gaugeLayout\(g\.w, g\.h, undefined, room\)/.test(cards) && /\}\)\), room\)/.test(cards), 'la place de la phrase est réservée avant de dimensionner l’arc (avec et sans graduations)');
  ok(/const room = g\.goal \? F\.GAUGE_GOAL_ROOM : 0/.test(cards), 'la place n’est prise que s’il y a un objectif');
  ok(/itemStyle: \{ color: g\.goal \? levelColor\(g\.goal\.level\) : paletteColors\(tile\.palette\)\[0\] \}/.test(cards), 'l’arc prend la couleur du niveau (sans objectif : la palette, comme avant)');
  ok(/g\.goal \? gaugeGoalGraphic\(L, g, th, family, fs\) : \[\]/.test(cards), 'repère et phrase posés avec les autres éléments du cadran');
  ok(/addHistogramThreshold\(option, tile, hist, scale\.format\)/.test(extra), 'charts-extra.js : le seuil est posé sur l’option de l’histogramme');
  ok(/addHistogramThreshold\(option, tile, hist, scale\.format\);\s*finalizeOption\(option, instance\)/.test(extra), 'juste avant la passe de thème et de style');
  ok(/Object\.assign\(parts, \{[^}]*gaugeGoalGraphic[^}]*addHistogramThreshold[^}]*levelColor/.test(targets), 'charts-targets.js dépose ses trois fonctions pour les autres fichiers de rendu');
  // Export, conseils
  ok(/\(tile\.type === 'kpi' \|\| tile\.type === 'gauge'\) && \(tile\.targetColumn \|\| tile\.target != null\)/.test(exportSrc), 'data-export.js : la jauge exporte son objectif comme la carte');
  ok(/warn\('advice\.histogram\.thresholdOutside'\)/.test(adviceTile) && /warn\('advice\.gauge\.targetOutside'\)/.test(adviceTile), 'advice-tile.js : les deux conseils');
  // Module graphique : le champ est connu (sinon une définition ouverte le perdrait en silence) mais pas dessiné.
  ok(/const CHAMPS_NOMBRES = \[[^\]]*'threshold'/.test(definition), 'kit/js/graphique/definition.js : threshold est un champ numérique connu');
  ok(/export const HORS_PANNEAU = \[[^\]]*'threshold'/.test(champs), 'kit/js/graphique/champs.js : threshold garde sa valeur à l’ouverture');
  ok(/return definition\.threshold !== undefined \? \['threshold'\] : \[\]/.test(histogramme) && /^\s+nonDessines,$/m.test(histogramme), 'kit/js/graphique/forme-histogramme.js : dit que le seuil n’est pas dessiné par le module');
  ok(/'threshold': \['[^']+', '[^']+'\]/.test(textes), 'kit/js/graphique/textes-panneau.js : sa phrase de refus');
}

function i18nChecks() {
  ['chart.gauge.goal', 'chart.histogram.threshold', 'tileForm.threshold.label', 'tileForm.threshold.placeholder', 'tileForm.threshold.hint', 'tileForm.error.thresholdNumber', 'advice.histogram.thresholdOutside', 'advice.gauge.targetOutside'].forEach((key) => {
    ok(i18n.STRINGS[key] && i18n.STRINGS[key].fr && i18n.STRINGS[key].en, `traduction fr/en : ${key}`);
    ok(i18n.STRINGS[key].fr !== i18n.STRINGS[key].en, `l’anglais n’est pas le français recopié : ${key}`);
  });
  ok(/\{pct\}/.test(i18n.STRINGS['chart.gauge.goal'].fr) && /\{target\}/.test(i18n.STRINGS['chart.gauge.goal'].fr) && /\{pct\}/.test(i18n.STRINGS['chart.gauge.goal'].en) && /\{target\}/.test(i18n.STRINGS['chart.gauge.goal'].en), 'la phrase de la jauge porte pourcentage et objectif dans les deux langues');
  ok(/\{value\}/.test(i18n.STRINGS['chart.histogram.threshold'].fr) && /\{value\}/.test(i18n.STRINGS['chart.histogram.threshold'].en), 'le libellé du seuil porte la valeur dans les deux langues');
}

// Une configuration d'avant ce lot reste identique octet pour octet : aucune clé nouvelle n'apparaît tant qu'elle n'est pas choisie.
function configChecks(D) {
  const S = require('../js/state.js');
  const store = S.createStore();
  store.setRows([]);
  const oldGauge = { id: 'g', type: 'gauge', title: 'G', measure: 'Montant', aggFn: 'sum', gaugeMin: 0, gaugeMax: 100 };
  const oldHist = { id: 'h', type: 'histogram', title: 'H', measure: 'Montant', bins: 10 };
  store.setPages([{ id: 'p1', name: 'P', tiles: [oldGauge, oldHist] }], 'p1');
  same(JSON.stringify(store.getState().tiles), JSON.stringify([oldGauge, oldHist]), 'des tuiles d’avant ce lot sont relues telles quelles');
  same(JSON.stringify(Object.assign({}, oldHist, { threshold: undefined })), JSON.stringify(oldHist), 'un seuil à `undefined` ne s’écrit pas');
  ok(D.gaugeGoal(oldGauge, 50, oldGauge.target, 0, 100) === null, 'une jauge d’avant n’a aucun objectif : rien à tracer');
  same(D.histogramThresholdOf(oldHist, BINS), null, 'un histogramme d’avant n’a aucun seuil');
  const future = { id: 'f', type: 'histogram', title: 'F', measure: 'Montant', threshold: '600', thresholdLabel: 'norme' };
  store.setPages([{ id: 'p1', name: 'P', tiles: [future] }], 'p1');
  same(JSON.stringify(store.getState().tiles[0]), JSON.stringify(future), 'une valeur étrangère (texte) et un champ à venir sont gardés à la sauvegarde');
  same(D.histogramThresholdOf(store.getState().tiles[0], BINS), null, 'mais un seuil texte ne trace jamais rien');
}

// ---- Rejeu ------------------------------------------------------------------------------------------------------------------------------------
const goodData = require('../js/data.js');
const goodFormat = require('../js/format.js');
const goodAdvice = require('../js/advice.js');
const run = async () => {
  dataChecks(goodData);
  layoutChecks(goodFormat);
  drawingChecks(goodData, goodFormat, () => loadDrawing(goodData, goodFormat));
  adviceChecks(goodAdvice);
  i18nChecks();
  configChecks(goodData);
  const sources = {
    main: readMain(), index: read('index.html'), harness: read('dev-tests', 'harness.html'), cards: read('js', 'charts-cards.js'), extra: read('js', 'charts-extra.js'),
    exportSrc: read('js', 'data-export.js'), adviceTile: read('js', 'advice-tile.js'), definition: read('kit', 'js', 'graphique', 'definition.js'), champs: read('kit', 'js', 'graphique', 'champs.js'),
    histogramme: read('kit', 'js', 'graphique', 'forme-histogramme.js'), textes: read('kit', 'js', 'graphique', 'textes-panneau.js'), targets: read('js', 'charts-targets.js')
  };
  wiring(sources);

  // ---- Versions fautives : chacune doit faire ÉCHOUER au moins une vérification ---------------------------------------------------------------
  let mutants = 0;
  const caught = (name, fn) => {
    let seen = false;
    try { fn(); } catch (e) { seen = true; }
    assert.ok(seen, `version fautive non vue : ${name}`);
    mutants += 1;
  };
  const mutantData = (name, file, from, to) => {
    assert.strictEqual(readJs(file).split(from).length, 2, `le texte à rendre fautif de « ${name} » doit être unique (une version fautive ne touche que la 1re occurrence)`);
    let D;
    try { D = file === 'data.js' ? loadModule('data.js', (s) => s.replace(from, to)) : loadWithReplaced('data.js', file, (s) => s.replace(from, to)); } catch (e) { mutants += 1; return; }
    caught(name, () => { dataChecks(D); drawingChecks(D, goodFormat, () => loadDrawing(D, goodFormat)); });
  };
  const mutantFormat = (name, from, to) => {
    assert.strictEqual(readJs('format.js').split(from).length, 2, `le texte à rendre fautif de « ${name} » doit être unique`);
    const F = loadModule('format.js', (s) => s.replace(from, to));
    caught(name, () => { layoutChecks(F); drawingChecks(goodData, F, () => loadDrawing(goodData, F)); });
  };
  const mutantDrawing = (name, from, to) => {
    assert.strictEqual(readJs('charts-targets.js').split(from).length, 2, `le texte à rendre fautif de « ${name} » doit être unique`);
    caught(name, () => drawingChecks(goodData, goodFormat, () => loadDrawing(goodData, goodFormat, (s) => s.replace(from, to))));
  };
  const mutantAdvice = (name, from, to) => {
    assert.strictEqual(readJs('advice-tile.js').split(from).length, 2, `le texte à rendre fautif de « ${name} » doit être unique`);
    let A;
    try { A = loadWithReplaced('advice.js', 'advice-tile.js', (s) => s.replace(from, to)); } catch (e) { mutants += 1; return; }
    caught(name, () => adviceChecks(A));
  };
  const mutantSource = (name, key, from, to) => {
    assert.ok(sources[key].includes(from), `texte à rendre fautif introuvable (${name}) : l'essai doit suivre le code`);
    assert.strictEqual(sources[key].split(from).length, 2, `le texte à rendre fautif de « ${name} » doit être unique : ${from.slice(0, 60)}`);
    caught(name, () => wiring(Object.assign({}, sources, { [key]: sources[key].replace(from, to) })));
  };

  // Calcul
  mutantData('jauge : repère accepté hors de l’échelle', 'data-cards.js', 'hi > lo && goal >= lo && goal <= hi;', 'hi > lo;');
  mutantData('jauge : repère accepté sous la borne basse', 'data-cards.js', 'goal >= lo && goal <= hi', 'goal <= hi');
  mutantData('jauge : place calculée sur 0-max au lieu de min-max', 'data-cards.js', '(goal - lo) / (hi - lo) : null', 'goal / hi : null');
  mutantData('jauge : échelle de largeur nulle acceptée', 'data-cards.js', 'hi > lo && goal', 'hi >= lo && goal');
  mutantData('jauge : sens ignoré', 'data-cards.js', 'targetProgress(value, target, tile && tile.goodPct, tile && tile.warnPct, targetDirOf(tile))', 'targetProgress(value, target, tile && tile.goodPct, tile && tile.warnPct)');
  mutantData('jauge : seuils de la tuile ignorés', 'data-cards.js', 'tile && tile.goodPct, tile && tile.warnPct, targetDirOf(tile))', 'undefined, undefined, targetDirOf(tile))');
  mutantData('jauge : objectif lu sans contrôle', 'data-cards.js', 'const goal = finiteNumber(target);\n    const lo', 'const goal = target;\n    const lo');
  mutantData('seuil : texte accepté', 'data-cards.js', "if (typeof value !== 'number' || !Number.isFinite(value)) return null;", 'if (value == null) return null;');
  mutantData('seuil : tout type de tuile', 'data-cards.js', "!tile || tile.type !== 'histogram' || !Array.isArray(bins)", '!tile || !Array.isArray(bins)');
  mutantData('seuil : hors des classes tracé', 'data-cards.js', 'if (!(hi > lo) || value < lo || value > hi) return null;', 'if (!(hi > lo)) return null;');
  mutantData('seuil : borne haute exclue', 'data-cards.js', 'value < lo || value > hi) return null;', 'value < lo || value >= hi) return null;');
  mutantData('seuil : borne basse exclue', 'data-cards.js', 'value < lo || value > hi) return null;', 'value <= lo || value > hi) return null;');
  mutantData('seuil : place sur 0-max', 'data-cards.js', 'frac: (value - lo) / (hi - lo) }', 'frac: value / hi }');
  mutantData('export : la jauge sans colonnes d’objectif', 'data-export.js', "(tile.type === 'kpi' || tile.type === 'gauge') && (tile.targetColumn || tile.target != null)", "tile.type === 'kpi' && (tile.targetColumn || tile.target != null)");
  // Place de la phrase
  mutantFormat('phrase : aucune place réservée', 'const below = 14 + 1.25 * fMax + (goalRoom > 0 ? goalRoom : 0);', 'const below = 14 + 1.25 * fMax;');
  mutantFormat('phrase : place réservée même sans objectif', 'const below = 14 + 1.25 * fMax + (goalRoom > 0 ? goalRoom : 0);', 'const below = 14 + 1.25 * fMax + (goalRoom !== undefined ? 18 : 0);');
  mutantFormat('phrase : place négative acceptée', 'goalRoom > 0 ? goalRoom : 0', 'goalRoom ? goalRoom : 0');
  mutantFormat('phrase : place de 4 px', 'const GAUGE_GOAL_ROOM = 18;', 'const GAUGE_GOAL_ROOM = 4;');
  // Dessin
  mutantDrawing('repère : angle à l’envers', 'const angle = Math.PI * (1 - goal.frac);', 'const angle = Math.PI * goal.frac;');
  mutantDrawing('repère : trait dans l’arc', 'const r2 = L.r + 2;', 'const r2 = L.r - L.ringW;');
  mutantDrawing('repère : trait posé sur les graduations', 'const r2 = L.r + 2;', 'const r2 = L.r + 12;');
  mutantDrawing('repère : trait dessiné sans place sur l’échelle', 'if (goal.frac != null) {', 'if (true) {');
  mutantDrawing('repère : pas de halo', "out.push({ type: 'line', silent: true, shape, style: { stroke: th.surface, lineWidth: 6, lineCap: 'butt' } });", '');
  mutantDrawing('repère : trait qui capte le clic', "out.push({ type: 'line', silent: true, shape, style: { stroke: th.text, lineWidth: 3,", "out.push({ type: 'line', shape, style: { stroke: th.text, lineWidth: 3,");
  mutantDrawing('repère : trait trop fin', "stroke: th.text, lineWidth: 3, lineCap: 'butt'", "stroke: th.text, lineWidth: 1, lineCap: 'butt'");
  mutantDrawing('phrase : jamais la version courte', 'const text = measure(full, font) <= room ? full : short;', 'const text = full;');
  mutantDrawing('phrase : toujours la version courte', 'const text = measure(full, font) <= room ? full : short;', 'const text = short;');
  mutantDrawing('phrase : place limitée à l’anneau', 'const room = Math.max(L.valueMaxWidth, 2 * L.cx - 16);', 'const room = L.valueMaxWidth;');
  mutantDrawing('phrase : sans l’objectif', "t('chart.gauge.goal', { pct, target: g.fmt.format(goal.target) || String(goal.target) })", "t('chart.kpi.goalPct', { pct })");
  mutantDrawing('phrase : pourcentage arrondi à la main', 'const pct = g.fmt.percent(goal.pct);', 'const pct = String(Math.round(goal.pct));');
  mutantDrawing('phrase : trop haut (sur la valeur)', 'y: L.cy + 12 + valueFont * 1.2 + 2,', 'y: L.cy,');
  mutantDrawing('phrase : police sans plancher', 'GristBI.format.fitFont(text, room, font, 9, measure)', 'GristBI.format.fitFont(text, room, font, 1, measure)');
  mutantDrawing('phrase : police trop grande', 'const font = clamp(L.labelFont, 10, 13);', 'const font = clamp(L.labelFont, 10, 40);');
  mutantDrawing('seuil : posé sur l’axe des classes', "{ type: 'value', min: mark.lo, max: mark.hi, show: false, gridIndex: 0, boundaryGap: false, axisPointer: { show: false } }", "{ type: 'category', show: false, gridIndex: 0 }");
  mutantDrawing('seuil : axe masqué qui ne va pas de bord à bord', 'min: mark.lo, max: mark.hi,', 'min: mark.lo, max: mark.value,');
  mutantDrawing('seuil : axe visible', 'max: mark.hi, show: false,', 'max: mark.hi, show: true,');
  mutantDrawing('seuil : série sur le premier axe', 'xAxisIndex: 1,\n      yAxisIndex: 0,', 'xAxisIndex: 0,\n      yAxisIndex: 0,');
  mutantDrawing('seuil : série qui capte le clic', '      data: [],\n      silent: true,', '      data: [],');
  mutantDrawing('seuil : série dans l’infobulle', "      tooltip: { show: false },\n      markLine", '      markLine');
  mutantDrawing('seuil : repère à la valeur d’une classe', 'data: [{ xAxis: mark.value }],', 'data: [{ xAxis: mark.lo }],');
  mutantDrawing('seuil : trait plein', "lineStyle: { color: levelColor('bad'), type: 'dashed', width: 2 }", "lineStyle: { color: levelColor('bad'), width: 2 }");
  mutantDrawing('seuil : couleur d’avertissement orange', "lineStyle: { color: levelColor('bad')", "lineStyle: { color: levelColor('warn')");
  mutantDrawing('seuil : libellé sans « Seuil »', "t('chart.histogram.threshold', { value: formatValue(mark.value) || String(mark.value) })", 'String(mark.value)');
  mutantDrawing('seuil : libellé qui sort de la tuile', "align: mark.frac > 0.85 ? 'right' : (mark.frac < 0.15 ? 'left' : 'center')", "align: 'center'");
  mutantDrawing('seuil : pas de place au-dessus du trait', 'option.grid = { ...grid, top: Math.max(Number(grid.top) || 0, 28) };', '');
  mutantDrawing('seuil : marge réduite à 28 même si elle était plus haute', 'Math.max(Number(grid.top) || 0, 28)', '28');
  mutantDrawing('seuil : grille remplacée', 'option.grid = { ...grid, top: Math.max(Number(grid.top) || 0, 28)', 'option.grid = { top: Math.max(Number(grid.top) || 0, 28)');
  mutantDrawing('seuil : axe double reposé en plus', "!option.xAxis || Array.isArray(option.xAxis) || !Array.isArray(option.series)", '!option.xAxis || !Array.isArray(option.series)');
  mutantDrawing('seuil : option modifiée sans seuil', 'if (!mark || !option', 'if (!option');
  // Conseils
  mutantAdvice('conseil : seuil hors des classes tu', 'if (bins.length && !data.histogramThresholdOf(tile, bins)) return warn(', 'if (false) return warn(');
  mutantAdvice('conseil : objectif hors cadran tu', 'if (target != null && target > 0 && (target < lo || target > tile.gaugeMax)) return warn(', 'if (false) return warn(');
  mutantAdvice('conseil : objectif nul signalé', 'target != null && target > 0 &&', 'target != null &&');
  mutantAdvice('conseil : colonne d’objectifs non lue', 'tile.targetColumn ? data.aggregateSingle(rows, tile.targetColumn, data.targetAggOf(tile)) : tile.target', 'tile.target');
  mutantAdvice('conseil : borne basse oubliée', 'target < lo || target > tile.gaugeMax', 'target > tile.gaugeMax');
  // Câblage
  mutantSource('formulaire : seuil proposé hors d’un histogramme', 'main', 'thresholdField.hidden = !isHistogram', 'thresholdField.hidden = false');
  mutantSource('formulaire : objectif refusé à la jauge', 'main', 'targetField.hidden = !(isKpi || isProgress || isGauge)', 'targetField.hidden = !(isKpi || isProgress)');
  mutantSource('formulaire : objectif de la jauge non lu', 'main', 'const usesTarget = isKpi || isProgress || isGauge', 'const usesTarget = isKpi || isProgress');
  mutantSource('formulaire : sens et seuils absents de la jauge', 'main', "const own = type === 'kpi' || type === 'progress' || type === 'gauge'", "const own = type === 'kpi' || type === 'progress'");
  mutantSource('formulaire : seuil toujours écrit', 'main', 'tileData.threshold = isHistogram && thresholdValue !== undefined && Number.isFinite(thresholdValue) ? thresholdValue : undefined', 'tileData.threshold = thresholdValue');
  mutantSource('formulaire : seuil non numérique accepté', 'main', "if (isHistogram && thresholdValue !== undefined && !Number.isFinite(thresholdValue)) fail('tile-threshold', 'tileForm.error.thresholdNumber');", '');
  mutantSource('formulaire : seuil non relu à la modification', 'main', "thresholdInput.value = typeof tile.threshold === 'number' && Number.isFinite(tile.threshold) ? tile.threshold : '';", "thresholdInput.value = '';");
  // La même ligne sert la carte chiffre clé (1re occurrence) et la jauge (la dernière) : on rend fautive la dernière.
  caught('rendu : cible de la jauge agrégée comme la mesure', () => {
    const from = 'computeAggregateSingle(rows, tile.targetColumn, targetAggOf(tile))';
    const at = sources.cards.lastIndexOf(from);
    assert.ok(at > sources.cards.indexOf(from), 'les deux occurrences existent');
    wiring(Object.assign({}, sources, { cards: sources.cards.slice(0, at) + 'computeAggregateSingle(rows, tile.targetColumn, tile.aggFn)' + sources.cards.slice(at + from.length) }));
  });
  mutantSource('rendu : place de la phrase non réservée', 'cards', 'F.gaugeLayout(g.w, g.h, undefined, room)', 'F.gaugeLayout(g.w, g.h, undefined)');
  mutantSource('rendu : arc toujours à la couleur de la palette', 'cards', 'itemStyle: { color: g.goal ? levelColor(g.goal.level) : paletteColors(tile.palette)[0] }', 'itemStyle: { color: paletteColors(tile.palette)[0] }');
  mutantSource('rendu : repère jamais posé', 'cards', 'g.goal ? gaugeGoalGraphic(L, g, th, family, fs) : []', '[]');
  mutantSource('rendu : seuil jamais posé', 'extra', 'addHistogramThreshold(option, tile, hist, scale.format);', '');
  mutantSource('export : jauge sans objectif', 'exportSrc', "(tile.type === 'kpi' || tile.type === 'gauge') && (tile.targetColumn", "(tile.type === 'kpi') && (tile.targetColumn");
  mutantSource('module graphique : seuil inconnu', 'definition', "'bins', 'threshold'];", "'bins'];");
  mutantSource('module graphique : seuil perdu à l’ouverture', 'champs', "'text', 'threshold', 'titleKey'", "'text', 'titleKey'");

  const total = checks.count;
  console.log(`OK objectifs et cibles (lot 3) — jauge avec objectif (repère, niveau, phrase, place), seuil vertical d’histogramme, conseils, export, formulaire, module graphique, textes fr/en, configuration d'avant intacte : ${total} vérifications, ${mutants} versions fautives toutes vues.`);
};
run().catch((e) => { console.error(e); process.exit(1); });
