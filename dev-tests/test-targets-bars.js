/*
 * Objectifs et cibles, lot 2 (10/12/2026, étude du 19/11/2026) : un trait d'objectif PAR CATÉGORIE sur les barres et la courbe (colonne d'objectifs
 * de la « ligne de repère », agrégée par `tile.targetAgg`) et des barres COLORÉES selon leur niveau d'objectif (`tile.colorByTarget`).
 * Lancer : node dev-tests/test-targets-bars.js
 * Pur JS sous Node : le calcul (`js/data.js`, `js/data-cards.js`, `js/data-export.js`), le dessin de `js/charts-targets.js` joué sur des options ECharts
 * fabriquées (jamais un navigateur : séries posées, couleurs, infobulle, estompage), le câblage lu dans les sources (formulaire, `readTileForm`, module
 * graphique), les textes fr/en et une configuration d'avant ce lot, relue octet pour octet. Le geste réel (choisir « Colonne d'objectifs », cocher la
 * case, lire le graphique et l'infobulle, en page directe ET en cadre isolé) est joué dans `dev-tests/test-browser.js` (`TEST_BROWSER_ONLY=targetbars`).
 * Les vérifications sont rejouées sur des versions FAUTIVES des fichiers : une version qui passe l'essai est un trou de l'essai.
 */
'use strict';
const { assert, fs, path, vm, createChecks, loadModule, loadWithReplaced, readJs } = require('./lib/shared.js');
const i18n = require('../js/i18n.js');
const { read, readMain } = require('./lib/helpers.js');

const checks = createChecks({ normalize: (v) => JSON.parse(JSON.stringify(v === undefined ? null : v)) });
const { ok, eq, same } = checks;

// ---- Fixtures --------------------------------------------------------------------------------------------------------------------------------
const CATS = ['Nord', 'Sud', 'Est', 'Ouest'];
const VALUES = [1150, 750, 400, 700];
// Objectif de 1 000 par région, sauf l'Ouest qui n'en a pas (cellule vide agrégée : 0, ce que renvoient toutes les agrégations).
const TARGET_GROUPS = [{ dimension: 'Nord', value: 1000 }, { dimension: 'Sud', value: 1000 }, { dimension: 'Est', value: 1000 }, { dimension: 'Ouest', value: 0 }];
const barTile = (extra) => Object.assign({ id: 'b', type: 'bar', title: 'B', dimension: 'Region', measure: 'Montant', aggFn: 'sum', refLine: 'column', targetColumn: 'Cible' }, extra);

// ---- Le calcul : js/data.js, js/data-cards.js, js/data-export.js ---------------------------------------------------------------------------
function dataChecks(D) {
  // Genre de ligne : la colonne d'objectifs est un genre de plus, et ne se trace que sur des barres (hors mode mesure) ou une courbe.
  eq(D.REF_LINE_KINDS, ['average', 'value', 'column'], 'trois genres de ligne de repère');
  same(D.refLineKind(barTile()), 'column', 'barres + colonne d’objectifs');
  same(D.refLineKind(barTile({ type: 'line' })), 'column', 'courbe + colonne d’objectifs');
  same(D.refLineKind(barTile({ targetColumn: '' })), '', 'une colonne d’objectifs sans nom : aucune ligne');
  same(D.refLineKind(barTile({ targetColumn: undefined })), '', 'colonne d’objectifs absente : aucune ligne');
  same(D.refLineKind(barTile({ targetColumn: 12 })), '', 'un nom de colonne qui n’est pas un texte : aucune ligne');
  same(D.refLineKind(barTile({ type: 'pie' })), '', 'un camembert n’a pas de ligne de repère');
  same(D.refLineKind(barTile({ measureMode: 'cumul' })), '', 'barres en mode mesure : pas de ligne');
  same(D.refLineKind(barTile({ seriesColumn: 'Famille', stacked: true, smallMultiples: true })), '', 'petits multiples : pas de ligne (chaque panneau a son axe)');
  same(D.refLineKind(barTile({ refLine: 'average' })), 'average', 'la moyenne reste ce qu’elle était');
  same(D.refLineKind(barTile({ refLine: 'value', refValue: 10 })), 'value', 'la valeur fixe reste ce qu’elle était');
  same(D.refLineKind(barTile({ refLine: 'band' })), '', 'un genre à venir n’est pas tracé');

  // Colorer selon l'objectif : barres brutes, une seule série, un objectif PAR catégorie (valeur fixe ou colonne), jamais la moyenne.
  ok(D.supportsTargetColor(barTile()), 'barres + colonne');
  ok(D.supportsTargetColor(barTile({ refLine: 'value', refValue: 1000 })), 'barres + valeur fixe');
  ok(!D.supportsTargetColor(barTile({ refLine: 'average' })), 'jamais avec la moyenne (une moyenne n’est pas un objectif)');
  ok(!D.supportsTargetColor(barTile({ refLine: undefined, targetColumn: undefined })), 'sans ligne de repère');
  ok(!D.supportsTargetColor(barTile({ type: 'line' })), 'une courbe n’a pas de barres à colorer');
  ok(!D.supportsTargetColor(barTile({ seriesColumn: 'Famille' })), 'plusieurs séries : un seul niveau par catégorie n’aurait pas de sens');
  ok(!D.supportsTargetColor(barTile({ measureMode: 'ytd' })), 'mode mesure');
  ok(!D.supportsTargetColor(null), 'tuile absente');
  ok(D.targetColorOn(barTile({ colorByTarget: true })), 'case cochée');
  ok(!D.targetColorOn(barTile()), 'case non cochée');
  ok(!D.targetColorOn(barTile({ colorByTarget: 'true' })), 'seul `true` vaut (une valeur d’un autre type n’active rien)');
  ok(!D.targetColorOn(barTile({ colorByTarget: 1 })), 'seul `true` vaut (1)');
  ok(!D.targetColorOn(barTile({ colorByTarget: true, seriesColumn: 'Famille' })), 'cochée mais plusieurs séries : rien');
  ok(!D.targetColorOn(null), 'tuile absente');

  // Objectifs par catégorie : pourcentage, niveau, côté, écart ; la catégorie sans objectif exploitable n'a ni trait ni couleur.
  const marks = D.targetMarkRows(barTile({ colorByTarget: true }), CATS, VALUES, TARGET_GROUPS);
  eq(marks.map((m) => [m.key, m.target, m.pct, m.level, m.side, m.gap]), [
    ['Nord', 1000, 115, 'good', 'over', 150],
    ['Sud', 1000, 75, 'warn', 'under', 250],
    ['Est', 1000, 40, 'bad', 'under', 600],
    ['Ouest', null, null, null, null, null]
  ], 'quatre catégories dont une sans objectif : un objectif nul n’est pas un objectif (jamais un trait posé à 0)');
  eq(D.targetMarkRows(barTile({ targetDir: 'atMost' }), CATS, VALUES, TARGET_GROUPS).map((m) => m.level), ['bad', 'good', 'good', null], '« ne pas dépasser » : niveaux inversés (115 % = rouge, 75 % = vert)');
  eq(D.targetMarkRows(barTile({ goodPct: 70, warnPct: 50 }), CATS, VALUES, TARGET_GROUPS).map((m) => m.level), ['good', 'good', 'bad', null], 'seuils choisis');
  // Objectif négatif, vide ou illisible = pas d'objectif.
  const odd = [{ dimension: 'Nord', value: -5 }, { dimension: 'Sud', value: null }, { dimension: 'Est', value: 'abc' }, { dimension: 'Ouest', value: 100 }];
  eq(D.targetMarkRows(barTile(), CATS, VALUES, odd).map((m) => m.target), [null, null, null, 100], 'négatif, absent, texte : aucun objectif');
  // Alignement par NOM de catégorie (String des deux côtés : DuckDB rend des BigInt), jamais par position.
  eq(D.targetMarkRows(barTile(), ['2024', '2025'], [10, 20], [{ dimension: 2025, value: 40 }, { dimension: 2024n, value: 20 }]).map((m) => m.target), [20, 40], 'alignement par nom, pas par rang (nombre et BigInt)');
  eq(D.targetMarkRows(barTile(), ['A', 'B'], [1, 2], [{ dimension: 'B', value: 4 }]).map((m) => m.target), [null, 4], 'une catégorie absente de la colonne : pas d’objectif');
  // Valeur fixe : même objectif partout, seulement quand les barres sont colorées.
  const fixed = barTile({ refLine: 'value', refValue: 800, targetColumn: undefined, colorByTarget: true });
  eq(D.targetMarkRows(fixed, CATS, VALUES, null).map((m) => [m.target, m.level]), [[800, 'good'], [800, 'good'], [800, 'bad'], [800, 'warn']], 'valeur fixe + couleur : le même objectif pour chaque barre');
  same(D.targetMarkRows(barTile({ refLine: 'value', refValue: 800, targetColumn: undefined }), CATS, VALUES, null), null, 'valeur fixe seule : rien de plus que la ligne actuelle');
  eq(D.targetMarkRows(Object.assign({}, fixed, { refValue: 0 }), CATS, VALUES, null).map((m) => m.target), [null, null, null, null], 'objectif fixe nul : pas d’objectif');
  eq(D.targetMarkRows(Object.assign({}, fixed, { refValue: -3 }), CATS, VALUES, null).map((m) => m.level), [null, null, null, null], 'objectif fixe négatif : pas de niveau');
  same(D.targetMarkRows(barTile({ refLine: 'average' }), CATS, VALUES, TARGET_GROUPS), null, 'la moyenne n’est pas un objectif');
  same(D.targetMarkRows(barTile(), CATS, VALUES, null), null, 'colonne d’objectifs non agrégée : rien');
  same(D.targetMarkRows(barTile({ type: 'pie' }), CATS, VALUES, TARGET_GROUPS), null, 'type sans ligne de repère');
  const frozen = JSON.stringify([CATS, VALUES, TARGET_GROUPS]);
  D.targetMarkRows(barTile({ colorByTarget: true }), CATS, VALUES, TARGET_GROUPS);
  same(JSON.stringify([CATS, VALUES, TARGET_GROUPS]), frozen, 'les entrées ne sont pas modifiées');
  eq(D.targetMarkRows(barTile(), CATS, null, TARGET_GROUPS).map((m) => [m.target, m.pct]), [[1000, null], [1000, null], [1000, null], [null, null]], 'sans valeurs (plusieurs séries) : l’objectif seul, aucun pourcentage');

  // Export Excel : le fichier montre ce que montre l'écran — la colonne d'objectifs agrégée par catégorie, avec son % et son écart.
  const rows = [];
  CATS.forEach((r, i) => { for (let k = 0; k < 5; k++) rows.push({ Region: r, Montant: VALUES[i] / 5, Cible: r === 'Ouest' ? null : 1000 }); });
  const state = { rows, activeFilters: [], advancedFilters: [], drillIns: {}, comments: [], pages: [] };
  const sheetMax = D.tileExportSheet(barTile({ targetAgg: 'max' }), state);
  eq(sheetMax.header, ['Region', 'Montant', 'Objectif', '% de l’objectif', 'Écart à l’objectif']);
  eq(sheetMax.rows, [['Nord', 1150, 1000, 115, 150], ['Sud', 750, 1000, 75, -250], ['Est', 400, 1000, 40, -600], ['Ouest', 700, '', '', '']], 'barres : objectif, %, écart (vide là où il n’y a pas d’objectif)');
  eq(D.tileExportSheet(barTile(), state).rows[0], ['Nord', 1150, 5000, 23, -3850], 'sans agrégation choisie : celle de la mesure, comme avant (somme : 5 x 1 000)');
  eq(D.tileExportSheet(barTile({ type: 'line', targetAgg: 'max' }), state).rows, sheetMax.rows, 'courbe : mêmes colonnes');
  eq(D.tileExportSheet(barTile({ refLine: undefined, targetColumn: undefined }), state), { name: 'B', header: ['Region', 'Montant'], rows: [['Nord', 1150], ['Sud', 750], ['Est', 400], ['Ouest', 700]] }, 'sans objectif : export inchangé');
  eq(D.tileExportSheet(barTile({ refLine: 'average', targetColumn: undefined }), state).header, ['Region', 'Montant'], 'la moyenne n’est jamais exportée');
  eq(D.tileExportSheet(barTile({ refLine: 'value', refValue: 1000, targetColumn: undefined }), state).header, ['Region', 'Montant'], 'la valeur fixe seule n’est jamais exportée (comme avant)');
  eq(D.tileExportSheet(barTile({ refLine: 'value', refValue: 1000, targetColumn: undefined, colorByTarget: true }), state).rows[1], ['Sud', 750, 1000, 75, -250], 'valeur fixe + couleur : l’objectif est exporté');
  const filtered = Object.assign({}, state, { rows: rows.filter((r) => r.Region !== 'Nord') });
  eq(D.tileExportSheet(barTile({ targetAgg: 'max' }), filtered).rows.map((r) => r[0]), ['Sud', 'Est', 'Ouest'], 'l’export suit les lignes visibles (filtres)');
  const withSeries = D.tileExportSheet(barTile({ targetAgg: 'max', seriesColumn: 'Famille' }), { rows: rows.map((r, i) => Object.assign({ Famille: i % 2 ? 'x' : 'y' }, r)), activeFilters: [], advancedFilters: [], drillIns: {}, comments: [], pages: [] });
  eq(withSeries.header[withSeries.header.length - 1], 'Objectif', 'plusieurs séries : une colonne « Objectif » en dernier');
  ok(withSeries.rows.every((r) => r.length === withSeries.header.length), 'plusieurs séries : autant de cellules que d’en-têtes');
  eq(D.tileExportSheet(barTile({ targetAgg: 'max', sortMode: 'value-desc' }), state).rows.map((r) => r[0]), ['Nord', 'Sud', 'Ouest', 'Est'], 'l’objectif suit le tri choisi (même ordre que l’écran)');
  same(D.tileExportSheet(barTile({ targetAgg: 'max', sortMode: 'value-desc' }), state).rows[2][2], '', 'et reste attaché à sa catégorie (Ouest : pas d’objectif)');
}

// ---- Le dessin : js/charts-targets.js sur des options fabriquées -----------------------------------------------------------------------------
function loadDrawing(D, transform) {
  const calls = [];
  const parts = {
    chartTheme: () => ({ text: '#111111' }),
    cssVar: (name, fallback) => fallback,
    computeGroupBy: (rows, dimension, column, agg) => { calls.push({ dimension, column, agg }); return Promise.resolve([{ dimension: 'Nord', value: 1 }]); }
  };
  const window = { GristBI: { chartParts: parts, data: D, i18n: { t: i18n.t } } };
  const source = readJs('charts-targets.js');
  vm.runInNewContext(transform ? transform(source) : source, { window }, { filename: 'charts-targets.js' });
  return { parts, calls };
}
const F = { format: (v) => String(v), percent: (p) => `${Math.round(p)} %` };
const clone = (o) => JSON.parse(JSON.stringify(o));
const optionFor = (values, extra) => Object.assign({
  tooltip: { trigger: 'axis' }, grid: { top: 10, left: 40, right: 10, bottom: 20 }, xAxis: { type: 'category', data: CATS }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: values.slice() }]
}, extra);
const horizontalOption = (values) => ({ tooltip: { trigger: 'axis' }, grid: { top: 10 }, yAxis: { type: 'category', data: CATS }, xAxis: { type: 'value' }, series: [{ type: 'bar', data: values.slice() }] });
const COLORS = { good: '#0ca30c', warn: '#e8a200', bad: '#d03b3b' };

function drawingChecks(D, load) {
  i18n.setLang('fr');
  const { parts, calls } = load();
  const { addTargetMarks, computeTargetGroups } = parts;
  ok(typeof addTargetMarks === 'function' && typeof computeTargetGroups === 'function', 'les deux fonctions sont déposées dans `parts`');

  // Barres, une série, colonne d'objectifs : un trait par catégorie qui a un objectif, une légende, la place de la légende.
  let option = optionFor(VALUES);
  addTargetMarks(option, barTile(), TARGET_GROUPS, F);
  same(option.series.length, 2, 'une série de plus : les traits');
  const marks = option.series[1];
  same(marks.type, 'custom', 'série `custom` (un trait posé par le rendu)');
  same(marks.name, 'Objectif');
  same(marks.silent, true, 'le trait ne capte pas le clic (le clic va à la barre)');
  eq(marks.tooltip, { show: false }, 'hors de l’infobulle d’axe : l’infobulle dit l’objectif elle-même');
  eq(marks.data, [[0, 1000, 1], [1, 1000, 1], [2, 1000, 1]], 'trois traits : l’Ouest, sans objectif, n’en a pas');
  eq(marks.encode, { x: 0, y: 1 }, 'barres verticales : catégorie en x, objectif en y');
  eq(option.legend, { top: 0, right: 0, data: ['Objectif'], itemWidth: 14, itemHeight: 3 }, 'légende « Objectif » seule, en haut à droite');
  ok(option.grid.top >= 32, 'la grille laisse la place de la légende');
  same(option.grid.left, 40, 'le reste de la grille est gardé');
  same(option.series[0].data.every((d) => typeof d === 'number'), true, 'sans couleur : les barres gardent la couleur de la série');
  // Le trait : centré sur la barre, 82 % de la largeur de bande, 3 px, horizontal.
  const api = { value: (i) => marks.data[0][i], coord: ([c, v]) => [100 + c * 50, 300 - v / 5], size: ([a, b]) => [a ? 40 : 0, b ? 40 : 0] };
  const item = marks.renderItem({}, api);
  same(item.type, 'line');
  eq([item.shape.y1 === item.shape.y2, Math.round(item.shape.x2 - item.shape.x1)], [true, 33], 'trait horizontal de 0,82 x la largeur de bande');
  eq([item.style.stroke, item.style.lineWidth, item.style.opacity], ['#111111', 3, 1], 'couleur du texte du thème, 3 px, opaque');

  // Infobulle : valeur, objectif, % — la couleur ne dit jamais seule le niveau.
  const tip = (opt, i) => opt.tooltip.formatter([{ seriesType: 'bar', dataIndex: i, value: VALUES[i], marker: '●', axisValueLabel: CATS[i], seriesName: 'Montant' }, { seriesType: 'custom', dataIndex: 0 }]);
  same(tip(option, 0), 'Nord<br/>●Réel : 1150<br/>Objectif : 1000<br/>115 % de l’objectif', 'infobulle : réel, objectif, pourcentage');
  same(tip(option, 3), 'Ouest<br/>●Réel : 700', 'sans objectif : le réel seul (ni « Objectif : 0 » ni pourcentage)');
  same(option.tooltip.trigger, 'axis', 'le reste de l’infobulle est gardé');
  same(option.tooltip.formatter([{ seriesType: 'custom', dataIndex: 0 }]), '', 'une infobulle qui ne contient que le trait ne montre rien');
  const hostile = optionFor(VALUES, { xAxis: { type: 'category', data: ['<img src=x onerror=alert(1)>', 'Sud', 'Est', 'Ouest'] } });
  addTargetMarks(hostile, barTile(), TARGET_GROUPS, F);
  ok(!/<img/.test(hostile.tooltip.formatter([{ seriesType: 'bar', dataIndex: 0, value: 1, marker: '', axisValueLabel: '<img src=x onerror=alert(1)>' }])), 'le nom de catégorie est échappé dans l’infobulle');

  // Barres horizontales : le trait est vertical, la catégorie est en y.
  option = horizontalOption(VALUES);
  addTargetMarks(option, barTile({ horizontal: true }), TARGET_GROUPS, F);
  eq(option.series[1].encode, { x: 1, y: 0 }, 'barres horizontales : objectif en x, catégorie en y');
  const hApi = { value: (i) => option.series[1].data[0][i], coord: ([a, b]) => [100 + a / 5, 50 + b * 40], size: () => [0, 40] };
  const hItem = option.series[1].renderItem({}, hApi);
  eq([hItem.shape.x1 === hItem.shape.x2, Math.round(hItem.shape.y2 - hItem.shape.y1)], [true, 33], 'trait vertical de 0,82 x la largeur de bande');

  // Colorer : la couleur de chaque barre = son niveau ; une barre sans objectif garde la couleur de la série.
  option = optionFor(VALUES);
  addTargetMarks(option, barTile({ colorByTarget: true }), TARGET_GROUPS, F);
  eq(option.series[0].data.map((d) => (typeof d === 'object' ? d.itemStyle.color : d)), [COLORS.good, COLORS.warn, COLORS.bad, 700], 'vert, orange, rouge, et la barre sans objectif inchangée');
  eq(option.series[0].data.map((d) => (typeof d === 'object' ? d.value : d)), VALUES, 'les valeurs ne changent pas');
  option = optionFor(VALUES);
  addTargetMarks(option, barTile({ colorByTarget: true, targetDir: 'atMost' }), TARGET_GROUPS, F);
  eq(option.series[0].data.map((d) => (typeof d === 'object' ? d.itemStyle.color : d)), [COLORS.bad, COLORS.good, COLORS.good, 700], '« ne pas dépasser » : 115 % rouge, 75 % vert');
  // Une barre estompée par un filtre garde son opacité, avec sa couleur de niveau ; son trait est estompé aussi.
  option = optionFor([VALUES[0], { value: VALUES[1], itemStyle: { opacity: 0.3 } }, VALUES[2], VALUES[3]]);
  addTargetMarks(option, barTile({ colorByTarget: true }), TARGET_GROUPS, F);
  eq(option.series[0].data[1], { value: 750, itemStyle: { opacity: 0.3, color: COLORS.warn } }, 'opacité du filtre gardée, couleur du niveau ajoutée');
  eq(option.series[1].data.map((d) => d[2]), [1, 0.3, 1], 'le trait d’une catégorie estompée l’est aussi');
  // Valeur fixe : barres colorées, pas de série de traits (la ligne pointillée existante fait le trait), pas de légende de plus.
  option = optionFor(VALUES);
  addTargetMarks(option, barTile({ refLine: 'value', refValue: 800, targetColumn: undefined, colorByTarget: true }), null, F);
  same(option.series.length, 1, 'valeur fixe : aucune série de plus');
  same(option.legend, undefined, 'valeur fixe : aucune légende de plus');
  eq(option.series[0].data.map((d) => d.itemStyle.color), [COLORS.good, COLORS.good, COLORS.bad, COLORS.warn], 'valeur fixe : barres colorées selon 800');
  same(tip(option, 0), 'Nord<br/>●Réel : 1150<br/>Objectif : 800<br/>144 % de l’objectif', 'valeur fixe : l’infobulle dit l’objectif et le pourcentage');
  // Ce qui ne change rien : pas d'objectif à tracer = option intacte.
  [['moyenne', barTile({ refLine: 'average' })], ['valeur fixe seule', barTile({ refLine: 'value', refValue: 800, targetColumn: undefined })], ['aucune ligne', barTile({ refLine: undefined, targetColumn: undefined })], ['colonne non agrégée', barTile()]].forEach(([label, tile]) => {
    const o = optionFor(VALUES);
    const before = clone(o);
    addTargetMarks(o, tile, label === 'colonne non agrégée' ? null : TARGET_GROUPS, F);
    eq(o, before, `option intacte : ${label}`);
  });
  [['sans catégories', { xAxis: { type: 'category' } }], ['sans série', { series: [] }]].forEach(([label, extra]) => {
    const o = Object.assign(optionFor(VALUES), extra);
    const before = clone(o);
    addTargetMarks(o, barTile({ colorByTarget: true }), TARGET_GROUPS, F);
    eq(o, before, `option intacte : ${label}`);
  });
  addTargetMarks(null, barTile(), TARGET_GROUPS, F);

  // Plusieurs séries : les traits oui, la couleur de niveau non (une barre par série), le pourcentage non.
  option = optionFor(VALUES);
  option.series = [{ type: 'bar', name: 'Alpha', data: [600, 400, 200, 300] }, { type: 'bar', name: 'Beta', data: [550, 350, 200, 400] }];
  option.legend = { top: 0, data: ['Alpha', 'Beta'] };
  addTargetMarks(option, barTile({ seriesColumn: 'Famille', colorByTarget: true }), TARGET_GROUPS, F);
  same(option.series.length, 3, 'plusieurs séries : les traits s’ajoutent');
  eq(option.series.slice(0, 2).map((s) => s.data.every((d) => typeof d === 'number')), [true, true], 'plusieurs séries : aucune barre colorée');
  eq(option.legend.data, ['Alpha', 'Beta'], 'plusieurs séries : la légende des séries est gardée');
  same(option.tooltip.formatter([{ seriesType: 'bar', dataIndex: 0, value: 600, marker: '●', axisValueLabel: 'Nord', seriesName: 'Alpha' }, { seriesType: 'bar', dataIndex: 0, value: 550, marker: '○', axisValueLabel: 'Nord', seriesName: 'Beta' }]), 'Nord<br/>●Alpha : 600<br/>○Beta : 550<br/>Objectif : 1000', 'plusieurs séries : chaque série sous son nom, l’objectif, aucun pourcentage');

  // Courbe : un escalier pointillé, un trou là où il n'y a pas d'objectif ; l'infobulle d'axe le montre déjà.
  option = optionFor(VALUES);
  option.series = [{ type: 'line', data: VALUES.slice() }];
  addTargetMarks(option, barTile({ type: 'line', colorByTarget: true }), TARGET_GROUPS, F);
  const step = option.series[1];
  eq([step.type, step.step, step.lineStyle.type, step.silent, step.symbol], ['line', 'middle', 'dashed', true, 'none'], 'escalier pointillé');
  eq(step.data.map((d) => d.value), [1000, 1000, 1000, null], 'un trou (jamais 0) là où il manque');
  same(option.tooltip.formatter, undefined, 'courbe : l’infobulle d’axe montre déjà la série « Objectif »');
  same(option.series[0].data.every((d) => typeof d === 'number'), true, 'courbe : rien à colorer');
  same(option.legend.data[0], 'Objectif', 'courbe seule : légende minimale');
  option = optionFor([VALUES[0], { value: 750, itemStyle: { opacity: 0.3 } }, 400, 700]);
  option.series = [{ type: 'line', data: option.series[0].data }];
  addTargetMarks(option, barTile({ type: 'line' }), TARGET_GROUPS, F);
  eq(option.series[1].data.map((d) => (d.itemStyle ? d.itemStyle.opacity : 1)), [1, 0.3, 1, 1], 'courbe : le palier d’une catégorie estompée l’est aussi');

  // La colonne d'objectifs est agrégée comme la carte KPI : `targetAgg` choisie, sinon l'agrégat de la mesure ; rien pour les autres genres.
  return Promise.all([
    computeTargetGroups([{}], 'Region', barTile({ targetAgg: 'max' })),
    computeTargetGroups([{}], 'Region', barTile()),
    computeTargetGroups([{}], 'Region', barTile({ aggFn: 'avg' })),
    computeTargetGroups([{}], 'Region', barTile({ refLine: 'average' })),
    computeTargetGroups([{}], 'Region', barTile({ refLine: 'value', refValue: 1 }))
  ]).then((res) => {
    eq(calls.map((c) => [c.dimension, c.column, c.agg]), [['Region', 'Cible', 'max'], ['Region', 'Cible', 'sum'], ['Region', 'Cible', 'avg']], 'agrégation : celle choisie, sinon celle de la mesure ; un seul calcul par tuile à colonne');
    same(res[0].length, 1, 'le calcul rend les groupes');
    eq(res.slice(3), [null, null], 'moyenne ou valeur fixe : aucun calcul de plus');
  });
}

// ---- Le câblage lu dans les sources -----------------------------------------------------------------------------------------------------------
function wiring(src) {
  const { main, index, harness, charts, formes, definition, champs, cartesien, textes } = src;
  // Formulaire
  ok(/<option value="column" data-i18n="tileForm\.refLine\.column"/.test(index), 'index.html : « Colonne d’objectifs » dans la ligne de repère');
  ok(/id="tile-target-slot"/.test(index) && index.indexOf('id="tile-target-slot"') > index.indexOf('id="tile-refvalue-field"'), 'les champs d’objectif se rangent sous la ligne de repère (Options avancées)');
  ok(/id="tile-color-target"/.test(index) && /id="tile-color-target-field"[^>]*hidden/.test(index), 'case « Colorer les barres selon l’objectif », masquée par défaut');
  ok(index.indexOf('id="tile-color-target-field"') < index.indexOf('id="tile-target-dir-field"'), 'la case se coche avant le sens et les seuils qu’elle fait apparaître');
  ok(/id="tile-target-column-label"/.test(index) && /id="tile-target-column-hint"/.test(index), 'libellé et aide de la colonne retrouvables (ils changent avec le type)');
  ok(/colorTarget = isBar && !measureMode && !seriesSelect\.value && colorTargetCheckbox\.checked && \(refKind === 'value' \|\| refKind === 'column'\)/.test(main), 'colorer : barres brutes, une série, valeur fixe ou colonne');
  ok(/tileData\.colorByTarget = colorTarget \? true : undefined/.test(main), 'colorByTarget écrit seulement coché (et jamais `false`)');
  ok(/const targetColumn = \(usesTarget \|\| refKind === 'column'\) \? targetColumnSelect\.value : ''/.test(main), 'colonne d’objectifs : carte, Progression, ou ligne de repère « colonne »');
  ok(/refKind === 'column' && !targetColumn\) fail\('tile-target-column', 'tileForm\.error\.refColumnRequired'\)/.test(main), 'choisir « colonne » sans colonne est refusé');
  ok(/colorTarget && refKind === 'value' && !\(refValue > 0\)\) fail\('tile-refvalue', 'tileForm\.error\.targetPositive'\)/.test(main), 'barres colorées + valeur fixe : objectif positif exigé');
  ok(/colorTargetCheckbox\.checked = !!tile\.colorByTarget/.test(main), 'fillEditForm relit la case');
  ok(/colorTargetCheckbox\.addEventListener\('change', updateFormFieldsForType\)/.test(main), 'cocher la case montre le sens et les seuils');
  ok(/colorTargetCheckbox\.checked = false/.test(main), 'ouverture à neuf : case décochée');
  ok(/colorShown = isBarBrut && refShown && !seriesSelect\.value && \(refLineSelect\.value === 'value' \|\| columnKind\)/.test(main), 'la case n’est proposée que pour des barres brutes à une série avec un objectif par catégorie');
  ok(/targetAggField\.hidden = !\(\(own \|\| columnKind\) && targetColumnSelect\.value\)/.test(main), 'l’agrégation de la colonne aussi pour la ligne de repère');
  ok(/updateTargetFields\(type, isBarBrut\)/.test(main), 'updateFormFieldsForType range les champs d’objectif');
  ok(/hasTarget = \(usesTarget && \(target !== undefined \|\| Boolean\(targetColumn\)\)\) \|\| colorTarget/.test(main), 'seuils et sens écrits seulement avec un niveau à afficher');
  // Rendu
  ok(/computeTargetGroups\(rows, dimension, tile\)/.test(charts), 'charts.js : la colonne d’objectifs est calculée avec les autres groupes');
  ok(/addTargetMarks\(option, tile, targetGroups, tileFormat\)/.test(charts), 'charts.js : les traits sont posés sur l’option');
  ok(charts.indexOf('addRefLine(option') < charts.indexOf('addTargetMarks(option'), 'les traits après la ligne de repère');
  ok(charts.indexOf('addTargetMarks(option') < charts.indexOf('finalizeOption(option, instance)'), 'les traits avant la passe de thème et de style');
  // Chargement : fichier présent, après les autres rendus et avant charts.js (qui le lit), dans la page ET le harnais.
  [index, harness].forEach((page, i) => {
    const order = ['charts-extra.js', 'charts-targets.js', 'charts.js"'].map((n) => page.indexOf(`/${n.replace('"', '')}${n.endsWith('"') ? '"' : '"'}`));
    ok(order[0] > 0 && order[0] < order[1] && order[1] < order[2], `${i ? 'harness.html' : 'index.html'} : charts-targets.js entre charts-extra.js et charts.js`);
  });
  // Module graphique : la valeur « column » et la case sont connues (sinon une définition ouverte les perdrait, ou les refuserait en silence).
  ok(/refLine: \['average', 'value', 'column'\]/.test(formes), 'kit/js/graphique/formes.js : refLine accepte « column »');
  ok(/'colorByTarget'/.test(definition), 'kit/js/graphique/definition.js : colorByTarget est un champ booléen connu');
  ok(/export const HORS_PANNEAU = \['colorByTarget'/.test(champs), 'kit/js/graphique/champs.js : colorByTarget garde sa valeur à l’ouverture');
  ok(/ASPECT_NON_DESSINE = \[[^\]]*'colorByTarget'/.test(cartesien), 'kit/js/graphique/forme-cartesien.js : réglage pas encore dessiné par le module');
  ok(/'colorByTarget': \['[^']+', '[^']+'\]/.test(textes), 'kit/js/graphique/textes-panneau.js : sa phrase de refus');
}

function i18nChecks() {
  ['tileForm.refLine.column', 'tileForm.targetColumn.labelBars', 'tileForm.targetColumn.hintBars', 'tileForm.colorTarget.label', 'tileForm.colorTarget.hint', 'tileForm.error.refColumnRequired', 'chart.target.actual'].forEach((key) => {
    ok(i18n.STRINGS[key] && i18n.STRINGS[key].fr && i18n.STRINGS[key].en, `traduction fr/en : ${key}`);
    ok(i18n.STRINGS[key].fr !== i18n.STRINGS[key].en, `l’anglais n’est pas le français recopié : ${key}`);
  });
  ok(/filtres/i.test(i18n.STRINGS['tileForm.targetColumn.hintBars'].fr), 'l’aide dit que la colonne suit les filtres');
  ok(/couleur|colorer|colored/i.test(i18n.STRINGS['tileForm.colorTarget.label'].fr + i18n.STRINGS['tileForm.colorTarget.label'].en), 'le libellé de la case parle de couleur');
}

// Une configuration d'avant ce lot reste identique octet pour octet : aucune clé nouvelle n'apparaît tant qu'elle n'est pas choisie.
function configChecks() {
  const S = require('../js/state.js');
  const store = S.createStore();
  store.setRows([]);
  const old = { id: 'b', type: 'bar', title: 'B', dimension: 'Region', measure: 'Montant', aggFn: 'sum', refLine: 'value', refValue: 1000 };
  store.setPages([{ id: 'p1', name: 'P', tiles: [old] }], 'p1');
  same(JSON.stringify(store.getState().tiles[0]), JSON.stringify(old), 'une tuile d’avant ce lot est relue telle quelle');
  const fromForm = Object.assign({}, old, { colorByTarget: undefined, targetColumn: undefined, targetAgg: undefined, targetDir: undefined, goodPct: undefined, warnPct: undefined });
  same(JSON.stringify(fromForm), JSON.stringify(old), 'des champs à `undefined` ne s’écrivent pas');
  const future = { id: 'f', type: 'bar', title: 'F', dimension: 'Region', measure: 'Montant', aggFn: 'sum', refLine: 'band', colorByTarget: 'oui' };
  store.setPages([{ id: 'p1', name: 'P', tiles: [future] }], 'p1');
  same(store.getState().tiles[0].refLine, 'band', 'un genre de ligne à venir est gardé à la sauvegarde');
  same(JSON.stringify(store.getState().tiles[0]), JSON.stringify(future), 'une valeur étrangère n’est jamais réécrite');
  const D = require('../js/data.js');
  same(D.refLineKind(future), '', 'et se lit sans ligne');
  ok(!D.targetColorOn(future), 'et sans couleur');
}

// ---- Rejeu ------------------------------------------------------------------------------------------------------------------------------------
const goodData = require('../js/data.js');
const run = async () => {
  dataChecks(goodData);
  await drawingChecks(goodData, () => loadDrawing(goodData));
  i18nChecks();
  configChecks();
  const sources = {
    main: readMain(), charts: read('js', 'charts.js'), index: read('index.html'), harness: read('dev-tests', 'harness.html'), formes: read('kit', 'js', 'graphique', 'formes.js'),
    definition: read('kit', 'js', 'graphique', 'definition.js'), champs: read('kit', 'js', 'graphique', 'champs.js'), cartesien: read('kit', 'js', 'graphique', 'forme-cartesien.js'), textes: read('kit', 'js', 'graphique', 'textes-panneau.js')
  };
  wiring(sources);

  // ---- Versions fautives : chacune doit faire ÉCHOUER au moins une vérification ---------------------------------------------------------------
  let mutants = 0;
  const caught = async (name, fn) => {
    let seen = false;
    try { await fn(); } catch (e) { seen = true; }
    assert.ok(seen, `version fautive non vue : ${name}`);
    mutants += 1;
  };
  const mutantData = async (name, file, from, to) => {
    assert.ok(readJs(file).includes(from), `texte à rendre fautif introuvable (${name}) : l'essai doit suivre le code`);
    let D;
    try {
      D = file === 'data.js' ? loadModule('data.js', (s) => s.replace(from, to)) : loadWithReplaced('data.js', file, (s) => s.replace(from, to));
    } catch (e) { mutants += 1; return; }
    await caught(name, async () => { dataChecks(D); await drawingChecks(D, () => loadDrawing(D)); });
  };
  const mutantDrawing = async (name, from, to) => {
    assert.ok(readJs('charts-targets.js').includes(from), `texte à rendre fautif introuvable (${name}) : l'essai doit suivre le code`);
    await caught(name, () => drawingChecks(goodData, () => loadDrawing(goodData, (s) => s.replace(from, to))));
  };
  const mutantSource = async (name, key, from, to) => {
    assert.ok(sources[key].includes(from), `texte à rendre fautif introuvable (${name}) : l'essai doit suivre le code`);
    await caught(name, () => wiring(Object.assign({}, sources, { [key]: sources[key].replace(from, to) })));
  };

  await mutantData('« column » absent des genres de ligne', 'data.js', "const REF_LINE_KINDS = ['average', 'value', 'column'];", "const REF_LINE_KINDS = ['average', 'value'];");
  await mutantData('colonne d’objectifs sans nom acceptée', 'data.js', "typeof tile.targetColumn === 'string' && tile.targetColumn", "'targetColumn' in tile");
  await mutantData('couleur acceptée avec la moyenne', 'data-cards.js', "return kind === 'value' || kind === 'column';", "return kind === 'value' || kind === 'column' || kind === 'average';");
  await mutantData('couleur acceptée avec plusieurs séries', 'data-cards.js', "if (!tile || tile.type !== 'bar' || isSeriesTile(tile)) return false;", "if (!tile || tile.type !== 'bar') return false;");
  await mutantData('couleur sur une courbe', 'data-cards.js', "if (!tile || tile.type !== 'bar' || isSeriesTile(tile)) return false;", "if (!tile || isSeriesTile(tile)) return false;");
  await mutantData('case lue comme « vraie » pour toute valeur', 'data-cards.js', 'tile.colorByTarget === true && supportsTargetColor(tile)', 'tile.colorByTarget && supportsTargetColor(tile)');
  await mutantData('objectif nul gardé comme un trait à 0', 'data-cards.js', 'r.target != null && r.target > 0 ? r', 'r.target != null ? r');
  await mutantData('valeur fixe colorée sans la case', 'data-cards.js', "!(kind === 'value' && targetColorOn(tile))", "!(kind === 'value')");
  await mutantData('sens ignoré', 'data-cards.js', 'finiteNumber(tile.refValue) : null, tile.goodPct, tile.warnPct, targetDirOf(tile))', 'finiteNumber(tile.refValue) : null, tile.goodPct, tile.warnPct)');
  await mutantData('seuils de la tuile ignorés', 'data-cards.js', 'finiteNumber(tile.refValue) : null, tile.goodPct, tile.warnPct, targetDirOf(tile))', 'finiteNumber(tile.refValue) : null, undefined, undefined, targetDirOf(tile))');
  await mutantData('objectifs alignés par rang', 'data-cards.js', "(targetGroups || []).forEach((g) => byKey.set(String(g.dimension), g.value));", "(targetGroups || []).forEach((g, i) => byKey.set(String(valueGroups[i] && valueGroups[i].dimension), g.value));");
  await mutantData('export : la colonne d’objectifs agrégée comme la mesure', 'data-export.js', "groupByAggregate(rows, dimension, tile.targetColumn, targetAggOf(tile)) : null;\n    return targetMarkRows", "groupByAggregate(rows, dimension, tile.targetColumn, tile.aggFn) : null;\n    return targetMarkRows");
  await mutantData('export : barres sans colonnes d’objectif', 'data-export.js', "header: [dimension, tile.measure, 'Objectif', '% de l’objectif', 'Écart à l’objectif'],", "header: [dimension, tile.measure],");
  await mutantData('export : plusieurs séries sans colonne d’objectif', 'data-export.js', "seriesMarks ? ['Objectif'] : []", '[]');

  await mutantDrawing('trait sur la catégorie sans objectif', "r.target == null ? null : [i, r.target, dimmed(i) ? 0.3 : 1])).filter((d) => d !== null)", "[i, r.target, dimmed(i) ? 0.3 : 1])).filter((d) => d !== null)");
  await mutantDrawing('trait de la catégorie estompée non estompé', 'dimmed(i) ? 0.3 : 1])', '1])');
  await mutantDrawing('trait qui capte le clic', '          silent: true,\n          z: 5,', '          z: 5,');
  await mutantDrawing('trait dans l’infobulle d’axe', "tooltip: { show: false },\n          itemStyle", "itemStyle");
  await mutantDrawing('barres horizontales : trait horizontal', 'encode: horizontal ? { x: 1, y: 0 } : { x: 0, y: 1 }', 'encode: { x: 0, y: 1 }');
  await mutantDrawing('trait trop large (bande entière)', 'api.size(horizontal ? [0, 1] : [1, 0])[horizontal ? 1 : 0] * 0.82', 'api.size(horizontal ? [0, 1] : [1, 0])[horizontal ? 1 : 0]');
  await mutantDrawing('couleur de niveau jamais posée', 'const level = rows[i] && rows[i].level;\n        if (!level) return d;', 'return d;');
  await mutantDrawing('barre sans objectif colorée en rouge', 'if (!level) return d;', "if (!level) return { value: d, itemStyle: { color: levelColor('bad') } };");
  await mutantDrawing('opacité du filtre perdue en colorant', '{ ...item, itemStyle: { ...item.itemStyle, color: levelColor(level) } }', '{ ...item, itemStyle: { color: levelColor(level) } }');
  await mutantDrawing('niveaux : orange pris pour vert', "if (level === 'warn') return cssVar('--caution', '#e8a200');", "if (level === 'warn') return cssVar('--good', '#0ca30c');");
  await mutantDrawing('infobulle sans pourcentage', 'if (single && row.pct != null) body.push', 'if (false) body.push');
  await mutantDrawing('infobulle : nom de catégorie non échappé', 'const head = escapeHtml(String(list[0].axisValueLabel != null ? list[0].axisValueLabel : list[0].name));', 'const head = String(list[0].axisValueLabel != null ? list[0].axisValueLabel : list[0].name);');
  await mutantDrawing('infobulle : objectif écrit pour une catégorie sans objectif', 'if (row && row.target != null) {', 'if (row) {');
  await mutantDrawing('courbe : trou lu comme 0', 'data: rows.map((r, i) => ({ value: r.target,', 'data: rows.map((r, i) => ({ value: r.target == null ? 0 : r.target,');
  await mutantDrawing('courbe : escalier plein', "lineStyle: { color: th.text, type: 'dashed', width: 1.5 }", "lineStyle: { color: th.text, width: 1.5 }");
  await mutantDrawing('légende : place non prise sur la grille', "option.grid = { ...grid, top: Math.max(Number(grid.top) || 0, 32) };", '');
  await mutantDrawing('valeur fixe : série de traits en plus', 'const drawn = refLineKind(tile) === \'column\';', 'const drawn = refLineKind(tile) !== \'\';');
  await mutantDrawing('agrégation : toujours celle de la mesure', 'targetAggOf(tile)) : Promise.resolve(null)', 'tile.aggFn) : Promise.resolve(null)');
  await mutantDrawing('colonne calculée même sans colonne d’objectifs', "refLineKind(tile) === 'column' ? computeGroupBy", "refLineKind(tile) ? computeGroupBy");

  await mutantSource('formulaire : case écrite décochée', 'main', 'tileData.colorByTarget = colorTarget ? true : undefined;', 'tileData.colorByTarget = colorTarget;');
  await mutantSource('formulaire : colorer sans exiger une seule série', 'main', '&& !seriesSelect.value && colorTargetCheckbox.checked', '&& colorTargetCheckbox.checked');
  await mutantSource('formulaire : colonne « repère » sans colonne acceptée', 'main', "if (refKind === 'column' && !targetColumn) fail('tile-target-column', 'tileForm.error.refColumnRequired');", '');
  await mutantSource('formulaire : case non relue à la modification', 'main', 'colorTargetCheckbox.checked = !!tile.colorByTarget;', 'colorTargetCheckbox.checked = false;');
  await mutantSource('formulaire : cocher ne montre pas les seuils', 'main', "colorTargetCheckbox.addEventListener('change', updateFormFieldsForType);", '');
  await mutantSource('formulaire : case proposée avec la moyenne', 'main', "(refLineSelect.value === 'value' || columnKind)", "(refLineSelect.value !== '')");
  await mutantSource('formulaire : case non remise à zéro à l’ouverture', 'main', 'colorTargetCheckbox.checked = false;', '');
  await mutantSource('rendu : colonne d’objectifs non calculée', 'charts', 'computeTargetGroups(rows, dimension, tile)', 'Promise.resolve(null)');
  await mutantSource('rendu : traits non posés', 'charts', 'addTargetMarks(option, tile, targetGroups, tileFormat);', '');
  await mutantSource('page : script de rendu absent', 'index', '<script src="js/charts-targets.js"></script>\n', '');
  await mutantSource('module graphique : « column » inconnu', 'formes', "refLine: ['average', 'value', 'column']", "refLine: ['average', 'value']");
  await mutantSource('module graphique : colorByTarget perdu à l’ouverture', 'champs', "export const HORS_PANNEAU = ['colorByTarget', ", 'export const HORS_PANNEAU = [');

  const total = checks.count;
  console.log(`OK objectifs et cibles (lot 2) — colonne d’objectifs par catégorie (barres, courbe), barres colorées selon l’objectif, infobulle, estompage, export, formulaire, module graphique, textes fr/en, configuration d'avant intacte : ${total} vérifications, ${mutants} versions fautives vues sur ${mutants}`);
};
run().catch((e) => { console.error(e); process.exit(1); });
