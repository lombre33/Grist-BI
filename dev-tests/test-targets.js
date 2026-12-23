/*
 * Objectifs et cibles, lot 1 (10/12/2026, étude du 19/11/2026) : l'agrégation propre de la colonne d'objectifs (`tile.targetAgg`), le sens de
 * l'objectif (`tile.targetDir` : atteindre ou ne pas dépasser) et l'écart en valeur absolue, sur la carte KPI, la tuile Progression et l'export Excel.
 * Lancer : node dev-tests/test-targets.js
 * Pur JS sous Node : le calcul (`js/data-cards.js`, `js/data-export.js`, par `js/data.js`), les phrases fr/en, le câblage lu dans les sources (formulaire, rendu, styles). Le geste réel (choisir
 * « Max », « Ne pas dépasser », lire la carte et la ligne de Progression, en page directe ET en cadre isolé) est joué dans `dev-tests/test-browser.js`.
 * Les vérifications sont rejouées sur des versions FAUTIVES des fichiers : une version qui passe l'essai est un trou de l'essai.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const i18n = require('../js/i18n.js');
const { read, readMain, readCharts } = require('./lib/helpers.js');

let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg); };
const same = (a, b, msg) => { checks += 1; assert.strictEqual(a, b, msg); };

// Charge l'API de données (`js/data.js` et ses fichiers frères : data-tiles, data-cards, data-export, data-joins) avec le texte de UN de ces fichiers
// éventuellement modifié. Les fichiers frères sont rechargés à chaque appel (jamais un texte fautif laissé dans le cache de `require`).
const DATA_FILES = ['data.js', 'data-tiles.js', 'data-cards.js', 'data-export.js', 'data-joins.js'];
function loadData(file, transform) {
  const base = path.join(__dirname, '..', 'js');
  const forget = () => DATA_FILES.forEach((n) => { delete require.cache[path.join(base, n)]; });
  const original = Module.prototype._compile;
  forget();
  Module.prototype._compile = function (content, filename) {
    if (transform && path.resolve(filename) === path.join(base, file)) content = transform(content);
    return original.call(this, content, filename);
  };
  try { return require(path.join(base, 'data.js')); } finally { Module.prototype._compile = original; forget(); }
}

// Une table où l'objectif est RECOPIÉ sur chaque ligne (le piège mesuré de l'étude) : 6 régions x 5 ventes de 100, cible de 1 000 par région.
const rows = [];
['Nord', 'Sud', 'Est', 'Ouest', 'Centre', 'Sud-Est'].forEach((r) => { for (let k = 0; k < 5; k++) rows.push({ Region: r, Montant: 100, Cible: 1000 }); });
const state = { rows, activeFilters: [], advancedFilters: [], drillIns: {}, comments: [], pages: [] };

function dataChecks(D) {
  // ---- Ce qui ne bouge pas : sans agrégation ni sens, le calcul est celui d'avant ----------------------------------------------------------
  eq(D.targetProgress(82, 100), { pct: 82, fill: 0.82, level: 'warn' }, 'forme du retour inchangée (aucune clé de plus)');
  eq(D.targetProgress(82, 100, undefined, undefined, 'atLeast'), D.targetProgress(82, 100), 'le sens « atteindre » est le défaut');
  eq(D.targetProgress(82, 100, undefined, undefined, 'n’importe quoi'), D.targetProgress(82, 100), 'un sens inconnu est lu comme « atteindre »');
  same(D.DEFAULT_GOOD_PCT, 90, 'seuil vert d’origine');
  same(D.DEFAULT_WARN_PCT, 60, 'seuil orange d’origine');
  eq(D.targetProgress(90, 100).level, 'good', '90 % = vert (borne comprise)');
  eq(D.targetProgress(60, 100).level, 'warn', '60 % = orange (borne comprise)');
  eq(D.targetProgress(59.9, 100).level, 'bad');
  same(D.targetProgress(5, 0), null, 'objectif nul : rien');
  same(D.targetProgress(5, -3), null, 'objectif négatif : rien');
  same(D.targetProgress(null, 10), null, 'valeur absente : rien');
  eq(D.targetProgress(50n, 100n).pct, 50, 'BigInt (DuckDB)');

  // ---- Agrégation de la colonne d'objectifs ------------------------------------------------------------------------------------------------
  same(D.targetAggOf({ aggFn: 'sum' }), 'sum', 'absente = celle de la mesure');
  same(D.targetAggOf({ aggFn: 'avg' }), 'avg', 'absente = celle de la mesure (moyenne)');
  same(D.targetAggOf({ aggFn: 'sum', targetAgg: 'max' }), 'max');
  same(D.targetAggOf({ aggFn: 'sum', targetAgg: 'min' }), 'min');
  same(D.targetAggOf({ aggFn: 'sum', targetAgg: 'avg' }), 'avg');
  same(D.targetAggOf({ aggFn: 'avg', targetAgg: 'sum' }), 'sum', 'une valeur choisie gagne sur celle de la mesure');
  same(D.targetAggOf({ aggFn: 'sum', targetAgg: 'count' }), 'sum', 'jamais « count » : un nombre de lignes n’est pas une cible');
  same(D.targetAggOf({ aggFn: 'sum', targetAgg: 'inconnu' }), 'sum', 'valeur inconnue (version à venir) : celle de la mesure');
  same(D.targetAggOf({ aggFn: 'sum', targetAgg: '__proto__' }), 'sum', 'valeur hostile');
  same(D.targetAggOf(null), undefined, 'tuile absente');
  eq(D.TARGET_AGGS, ['sum', 'avg', 'max', 'min']);

  // Le piège mesuré : 6 régions x 5 lignes, la cible (1 000 par région) recopiée sur chaque ligne.
  const prog = { id: 'p', type: 'progress', title: 'Obj', dimension: 'Region', measure: 'Montant', aggFn: 'sum', targetColumn: 'Cible' };
  const sheetSum = D.tileExportSheet(prog, state);
  eq(sheetSum.rows[0], ['Nord', 500, 5000, 10, -4500], 'Somme : la cible est additionnée 5 fois (le défaut d’avant, gardé tel quel)');
  const sheetMax = D.tileExportSheet(Object.assign({}, prog, { targetAgg: 'max' }), state);
  eq(sheetMax.rows[0], ['Nord', 500, 1000, 50, -500], 'Max : la cible de la région, une fois');
  eq(D.tileExportSheet(Object.assign({}, prog, { targetAgg: 'avg' }), state).rows[0], ['Nord', 500, 1000, 50, -500], 'Moyenne : idem sur une cible constante');
  eq(D.tileExportSheet(Object.assign({}, prog, { targetAgg: 'min' }), state).rows[0], ['Nord', 500, 1000, 50, -500], 'Min : idem sur une cible constante');
  const kpi = { id: 'k', type: 'kpi', title: 'K', measure: 'Montant', aggFn: 'sum', targetColumn: 'Cible' };
  eq(D.tileExportSheet(kpi, state).rows[0], ['sum(Montant)', 3000, 30000, 10, -27000], 'KPI, Somme : 6 x 5 x 1 000');
  eq(D.tileExportSheet(Object.assign({}, kpi, { targetAgg: 'max' }), state).rows[0], ['sum(Montant)', 3000, 1000, 300, 2000], 'KPI, Max : 1 000, dépassé');
  eq(D.tileExportSheet(Object.assign({}, kpi, { targetAgg: 'sum', aggFn: 'avg' }), state).rows[0], ['avg(Montant)', 100, 30000, 0.3, -29900], 'la cible n’emprunte pas l’agrégat de la mesure quand on en choisit un');
  // Un objectif SAISI n'est jamais agrégé : `targetAgg` ne le touche pas.
  eq(D.tileExportSheet({ id: 'k2', type: 'kpi', title: 'K2', measure: 'Montant', aggFn: 'sum', target: 4000, targetAgg: 'max' }, state).rows[0], ['sum(Montant)', 3000, 4000, 75, -1000], 'objectif saisi : tel quel');

  // ---- Sens de l'objectif ------------------------------------------------------------------------------------------------------------------
  eq(D.defaultThresholds('atLeast'), { good: 90, warn: 60 });
  eq(D.defaultThresholds('atMost'), { good: 100, warn: 110 });
  eq(D.defaultThresholds(undefined), { good: 90, warn: 60 }, 'sens absent : ceux d’origine');
  same(D.targetDirOf({ targetDir: 'atMost' }), 'atMost');
  same(D.targetDirOf({ targetDir: 'atLeast' }), 'atLeast');
  same(D.targetDirOf({}), 'atLeast');
  same(D.targetDirOf({ targetDir: 'inconnu' }), 'atLeast', 'valeur inconnue : « atteindre »');
  same(D.targetDirOf(null), 'atLeast');
  eq(D.TARGET_DIRS, ['atLeast', 'atMost']);
  // « Ne pas dépasser » : le pourcentage reste la part de la limite consommée, le niveau s'inverse (100 % et 110 % par défaut).
  eq(D.targetProgress(90, 100, undefined, undefined, 'atMost'), { pct: 90, fill: 0.9, level: 'good' }, '90 % de la limite : vert');
  eq(D.targetProgress(100, 100, undefined, undefined, 'atMost').level, 'good', 'pile sur la limite : vert (borne comprise)');
  eq(D.targetProgress(100.5, 100, undefined, undefined, 'atMost').level, 'warn', 'juste au-dessus : orange');
  eq(D.targetProgress(110, 100, undefined, undefined, 'atMost').level, 'warn', '110 % : orange (borne comprise)');
  eq(D.targetProgress(110.5, 100, undefined, undefined, 'atMost').level, 'bad', 'au-delà : rouge');
  eq(D.targetProgress(250, 100, undefined, undefined, 'atMost'), { pct: 250, fill: 1, level: 'bad' }, 'pct non plafonné, fill plafonné');
  eq(D.targetProgress(5, 100, undefined, undefined, 'atMost').level, 'good', 'très en dessous de la limite : vert (jamais rouge)');
  // Seuils choisis pour « ne pas dépasser ».
  eq(['80', '90', '96'].map((v) => D.targetProgress(Number(v), 100, 80, 95, 'atMost').level), ['good', 'warn', 'bad'], 'seuils réglés à 80 / 95');
  // Le même chiffre se lit à l'envers selon le sens : 40 % de l'objectif = rouge à atteindre, vert à ne pas dépasser.
  eq([D.targetProgress(40, 100).level, D.targetProgress(40, 100, undefined, undefined, 'atMost').level], ['bad', 'good']);

  // ---- Écart en valeur absolue --------------------------------------------------------------------------------------------------------------
  eq(D.targetGap(5500, 10000), { side: 'under', gap: 4500 });
  eq(D.targetGap(10600, 10000), { side: 'over', gap: 600 });
  eq(D.targetGap(10000, 10000), { side: 'equal', gap: 0 });
  eq(D.targetGap(0.1 + 0.2, 0.3), { side: 'equal', gap: 0 }, 'bruit de flottant : égal');
  eq(D.targetGap(0.1 + 0.7, 1), { side: 'under', gap: 0.2 }, '0,8 sur 1 : il reste 0,2, jamais 0,19999999999999996');
  eq(D.targetGap(50n, 100n), { side: 'under', gap: 50 }, 'BigInt');
  eq([D.targetGap(5, 0), D.targetGap(5, -1), D.targetGap(null, 10), D.targetGap(5, null), D.targetGap(5, ''), D.targetGap('abc', 10), D.targetGap(NaN, 10), D.targetGap(5, Infinity)],
    [null, null, null, null, null, null, null, null], 'sans objectif ou sans valeur exploitable : rien (comme targetProgress)');
  same(D.signedGap(120, 150), -30, 'export : valeur − objectif, négatif = il reste');
  same(D.signedGap(10600, 10000), 600, 'positif = dépassé');
  same(D.signedGap(10000, 10000), 0);
  same(D.signedGap(0.1 + 0.2, 0.3), 0, 'sans bruit de flottant');
  same(D.signedGap(null, 10), '', 'cellule vide sans valeur');
  same(D.signedGap(5, 0), '', 'cellule vide sans objectif exploitable');

  // ---- Lignes d'une Progression : un écart et un côté par catégorie, le sens passé jusqu'au niveau ------------------------------------------------
  const groups = [{ dimension: 'A', value: 50 }, { dimension: 'B', value: 120 }, { dimension: 'C', value: 100 }];
  const atLeastRows = D.progressRows(groups, null, 100);
  eq(atLeastRows.map((r) => [r.key, r.pct, r.level, r.side, r.gap]), [['A', 50, 'bad', 'under', 50], ['B', 120, 'good', 'over', 20], ['C', 100, 'good', 'equal', 0]]);
  const atMostRows = D.progressRows(groups, null, 100, undefined, undefined, 'atMost');
  eq(atMostRows.map((r) => [r.key, r.pct, r.level, r.side, r.gap]), [['A', 50, 'good', 'under', 50], ['B', 120, 'bad', 'over', 20], ['C', 100, 'good', 'equal', 0]], 'le sens atteint le niveau de chaque ligne');
  const noTarget = D.progressRows(groups, [{ dimension: 'A', value: 100 }], undefined);
  eq([noTarget[1].pct, noTarget[1].side, noTarget[1].gap, noTarget[1].level], [null, null, null, null], 'catégorie sans objectif : ni pourcentage, ni écart, ni niveau');

  // ---- Export : la colonne d'écart suit le sens sans le changer (signée), tuile sans objectif inchangée ----------------------------------------------
  eq(D.tileExportSheet({ id: 'k3', type: 'kpi', title: 'K3', measure: 'Montant', aggFn: 'sum' }, state), { name: 'K3', header: ['Calcul', 'Valeur'], rows: [['sum(Montant)', 3000]] }, 'carte sans objectif : export inchangé');
  eq(D.tileExportSheet(Object.assign({}, kpi, { targetAgg: 'max' }), state).header, ['Calcul', 'Valeur', 'Objectif', '% de l’objectif', 'Écart à l’objectif']);
  eq(D.tileExportSheet(Object.assign({}, prog, { targetAgg: 'max', targetDir: 'atMost' }), state).rows[0], ['Nord', 500, 1000, 50, -500], 'écart signé : valeur − objectif, quel que soit le sens');
}

// Les textes : chaque clé existe en fr ET en anglais, les phrases d'écart portent leur nombre.
function i18nChecks() {
  [
    'tileForm.target.hint', 'tileForm.targetAgg.label', 'tileForm.targetAgg.same', 'tileForm.targetAgg.hint', 'tileForm.targetDir.label', 'tileForm.targetDir.atLeast',
    'tileForm.targetDir.atMost', 'tileForm.targetDir.hint', 'tileForm.goodPctMax.label', 'tileForm.warnPctMax.label', 'tileForm.error.thresholdsMax', 'chart.progress.legendMax',
    'chart.gap.atLeast.under', 'chart.gap.atLeast.equal', 'chart.gap.atLeast.over', 'chart.gap.atMost.under', 'chart.gap.atMost.equal', 'chart.gap.atMost.over'
  ].forEach((key) => {
    ok(i18n.STRINGS[key] && i18n.STRINGS[key].fr && i18n.STRINGS[key].en, `traduction fr/en : ${key}`);
    ok(i18n.STRINGS[key].fr !== i18n.STRINGS[key].en, `l’anglais n’est pas le français recopié : ${key}`);
  });
  ['under', 'over'].forEach((side) => ['atLeast', 'atMost'].forEach((dir) => ['fr', 'en'].forEach((lang) => {
    ok(i18n.STRINGS[`chart.gap.${dir}.${side}`][lang].includes('{gap}'), `la phrase d’écart porte {gap} : ${dir}.${side}.${lang}`);
  })));
  ['atLeast', 'atMost'].forEach((dir) => ['fr', 'en'].forEach((lang) => {
    ok(!i18n.STRINGS[`chart.gap.${dir}.equal`][lang].includes('{gap}'), 'la phrase « égal » ne porte pas de nombre');
  }));
  ok(i18n.STRINGS['chart.progress.legendMax'].fr.includes('{good}') && i18n.STRINGS['chart.progress.legendMax'].fr.includes('{warn}'), 'la légende de la limite porte ses deux seuils');
  ok(/colonne/i.test(i18n.STRINGS['tileForm.target.hint'].fr) && /filtres/i.test(i18n.STRINGS['tileForm.target.hint'].fr), 'l’aide du champ dit ce que suit l’objectif (la colonne suit les filtres, la valeur saisie non)');
}

// Le câblage lu dans les sources : formulaire, rendu, styles, module graphique.
function wiring(src) {
  const { main, charts, index, css, layoutsCss, formes } = src;
  // Formulaire : les deux champs existent, sont rangés avant les seuils et lus par `readTileForm`.
  ok(/id="tile-target-agg"/.test(index) && /id="tile-target-dir"/.test(index) && /id="tile-target-agg-field"/.test(index) && /id="tile-target-dir-field"/.test(index), 'index.html : champs agrégation et sens');
  ok(index.indexOf('id="tile-target-dir-field"') < index.indexOf('id="tile-thresholds-field"'), 'le sens se choisit avant les seuils qu’il détermine');
  ok(/<option value="atMost"/.test(index) && /<option value="atLeast"/.test(index), 'les deux sens sont proposés');
  ['sum', 'avg', 'max', 'min'].forEach((a) => ok(new RegExp(`id="tile-target-agg"[\\s\\S]*?<option value="${a}"`).test(index), `agrégation proposée : ${a}`));
  ok(!/id="tile-target-agg"[\s\S]*?<option value="count"[\s\S]*?<\/select>/.test(index.slice(index.indexOf('id="tile-target-agg"'), index.indexOf('id="tile-target-dir-field"'))), 'jamais « Comptage » pour un objectif');
  ok(/id="tile-good-pct-label"/.test(index) && /id="tile-warn-pct-label"/.test(index), 'libellés de seuils retrouvables (ils changent avec le sens)');
  // readTileForm : écrit seulement ce qui diffère du défaut, valide les deux sens.
  ok(/tileData\.targetAgg = targetColumn && targetAgg \? targetAgg : undefined/.test(main), 'targetAgg écrit seulement avec une colonne d’objectifs ET un choix');
  ok(/tileData\.targetDir = hasTarget && targetDir === 'atMost' \? 'atMost' : undefined/.test(main), 'targetDir écrit seulement pour « ne pas dépasser »');
  ok(/const thresholdDefaults = GristBI\.data\.defaultThresholds\(targetDir\)/.test(main) && /goodPct !== thresholdDefaults\.good/.test(main) && /warnPct !== thresholdDefaults\.warn/.test(main), 'les seuils se comparent aux défauts DU SENS');
  ok(/tileForm\.error\.thresholdsMax/.test(main) && /goodPct > 0 && goodPct < warnPct/.test(main), 'validation des seuils d’une limite : 0 < vert < orange');
  ok(/warnPct >= 0 && goodPct > warnPct/.test(main), 'validation d’origine gardée pour « atteindre »');
  // Édition : la tuile est relue (agrégation, sens, seuils du sens).
  ok(/targetAggSelect\.value = GristBI\.data\.TARGET_AGGS\.includes\(tile\.targetAgg\)/.test(main) && /setTargetDirForm\(tile\.targetDir\)/.test(main), 'fillEditForm relit agrégation et sens');
  ok(/defaultThresholds\(targetDirSelect\.value\)/.test(main), 'fillEditForm : seuils par défaut du sens de la tuile');
  // Changement de sens : les seuils encore par défaut suivent, ceux que la personne a modifiés restent.
  ok(/targetDirSelect\.addEventListener\('change'/.test(main) && /Number\(goodPctInput\.value\) === before\.good && Number\(warnPctInput\.value\) === before\.warn/.test(main), 'le changement de sens échange les seuils seulement s’ils sont encore ceux par défaut');
  ok(/targetColumnSelect\.addEventListener\('change', updateFormFieldsForType\)/.test(main), 'choisir une colonne d’objectifs montre son agrégation');
  ok(/targetAggField\.hidden = !\(\(own \|\| columnKind\) && targetColumnSelect\.value\)/.test(main), 'agrégation visible seulement avec une colonne d’objectifs');
  ok(/targetDirField\.hidden = thresholdsField\.hidden = !\(own \|\| \(colorShown && colorTargetCheckbox\.checked\)\)/.test(main), 'sens et seuils : la carte KPI et la Progression, ou des barres colorées selon l’objectif');
  ok(/goodPctLabel\.textContent = t\(atMostForm \? 'tileForm\.goodPctMax\.label' : 'tileForm\.goodPct\.label'\)/.test(main), 'libellés des seuils selon le sens');
  ok(/setTargetDirForm\('atLeast'\)/.test(main) && /targetAggSelect\.value = ''/.test(main), 'ouverture à neuf : défauts');
  // Rendu : la carte et la Progression lisent l'agrégation et le sens.
  ok((charts.match(/computeAggregateSingle\(rows, tile\.targetColumn, targetAggOf\(tile\)\)/g) || []).length === 2, 'carte KPI et jauge (lot 3) : cible agrégée par targetAggOf');
  ok(/computeGroupBy\(rows, tile\.dimension, tile\.targetColumn, targetAggOf\(tile\)\)/.test(charts), 'Progression : cible agrégée par targetAggOf');
  ok(/targetProgress\(value, targetValue, tile\.goodPct, tile\.warnPct, dir\)/.test(charts), 'carte KPI : le sens passe au niveau');
  ok(/progressRows\([^)]*dir\)/.test(charts), 'Progression : le sens passe aux lignes');
  ok(/chart\.progress\.legendMax/.test(charts), 'légende de la Progression pour une limite');
  ok(/gapPhrase\(dir, gap, kpiFmt\)/.test(charts) && /gapEl\.title = gapEl\.textContent/.test(charts), 'phrase d’écart de la carte, entière en infobulle');
  ok(/`chart\.gap\.\$\{dir\}\.\$\{gap\.side\}`/.test(charts), 'la phrase dépend du sens ET du côté');
  ok(/class="goal-gap" hidden/.test(main), 'balisage de la carte : ligne d’écart masquée par défaut');
  // Styles : la ligne reste sur UNE ligne (tuile de hauteur fixe) et se masque vraiment ; le chiffre phare est assez serré pour la loger.
  ok(/\.goal-gap\s*\{[^}]*white-space: nowrap[^}]*text-overflow: ellipsis/.test(css), 'ligne d’écart sur une seule ligne, rognée par une ellipse');
  ok(/\.goal-gap\[hidden\]\s*\{\s*display: none;\s*\}/.test(css), 'règle [hidden] explicite (piège n°10)');
  ok(/layout-first \.tile-kpi-value \{ --kpi-max: 56px; line-height: 1\.05; \}/.test(layoutsCss) && (layoutsCss.match(/--kpi-max: 56px; line-height: 1\.05;/g) || []).length === 2, 'chiffre phare des trois dispositions : interligne serré (sinon la ligne d’écart déborde)');
  // Module graphique : les deux champs sont des choix fermés (ils changent ce qui s'affiche).
  ok(/targetAgg: \['sum', 'avg', 'max', 'min'\]/.test(formes) && /targetDir: \['atLeast', 'atMost'\]/.test(formes), 'kit/js/graphique/formes.js : targetAgg et targetDir dans FERMES');
}

function loadSources() {
  return {
    main: readMain(), charts: readCharts(), index: read('index.html'), css: read('css/style.css'), layoutsCss: read('css/layouts.css'), formes: read('kit/js/graphique/formes.js')
  };
}

// Une configuration d'avant ce lot reste identique octet pour octet : aucune clé nouvelle n'apparaît tant qu'elle n'est pas choisie.
function configChecks(D) {
  const S = require('../js/state.js');
  const store = S.createStore();
  store.setRows(rows);
  const old = { id: 'k', type: 'kpi', title: 'K', measure: 'Montant', aggFn: 'sum', targetColumn: 'Cible' };
  store.setPages([{ id: 'p1', name: 'P', tiles: [old] }], 'p1');
  same(JSON.stringify(store.getState().tiles[0]), JSON.stringify(old), 'une tuile d’avant ce lot est relue telle quelle');
  // `readTileForm` pose `undefined` quand rien n'est choisi : JSON.stringify n'écrit pas la clé.
  const fromForm = Object.assign({}, old, { targetAgg: undefined, targetDir: undefined, goodPct: undefined, warnPct: undefined });
  same(JSON.stringify(fromForm), JSON.stringify(old), 'des champs à `undefined` ne s’écrivent pas');
  // Une valeur d'un sens ou d'une agrégation à venir est gardée à la relecture (jamais perdue en silence) et lue avec le défaut.
  const future = { id: 'f', type: 'kpi', title: 'F', measure: 'Montant', aggFn: 'sum', targetColumn: 'Cible', targetAgg: 'median', targetDir: 'band' };
  store.setPages([{ id: 'p1', name: 'P', tiles: [future] }], 'p1');
  same(store.getState().tiles[0].targetAgg, 'median', 'valeur à venir gardée à la sauvegarde');
  same(D.targetAggOf(future), 'sum', 'et lue avec le défaut');
  same(D.targetDirOf(future), 'atLeast');
}

// ---- Rejeu ------------------------------------------------------------------------------------------------------------------------------------
const goodData = loadData();
dataChecks(goodData);
i18nChecks();
configChecks(goodData);
const sources = loadSources();
wiring(sources);

// ---- Versions fautives : chacune doit faire ÉCHOUER au moins une vérification -------------------------------------------------------------------------
let mutants = 0;
function mutantData(name, from, to) {
  const file = DATA_FILES.find((f) => fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8').includes(from));
  assert.ok(file, `texte à rendre fautif introuvable (${name}) : l'essai doit suivre le code`);
  let D;
  try { D = loadData(file, (s) => s.replace(from, to)); } catch (e) { mutants += 1; return; }
  assert.throws(() => dataChecks(D), `version fautive non vue : ${name}`);
  mutants += 1;
}
function mutantSource(name, key, from, to) {
  assert.ok(sources[key].includes(from), `texte à rendre fautif introuvable (${name}) : l'essai doit suivre le code`);
  assert.throws(() => wiring(Object.assign({}, sources, { [key]: sources[key].replace(from, to) })), `version fautive non vue : ${name}`);
  mutants += 1;
}

mutantData('l\'agrégation choisie est ignorée', "if (tile && TARGET_AGGS.includes(tile.targetAgg)) return tile.targetAgg;", 'if (false) return tile.targetAgg;');
mutantData('« count » accepté comme agrégation de cible', "const TARGET_AGGS = ['sum', 'avg', 'max', 'min'];", "const TARGET_AGGS = ['sum', 'avg', 'max', 'min', 'count'];");
mutantData('le sens est ignoré', "const atMost = dir === 'atMost';", "const atMost = false;");
mutantData('niveaux de « ne pas dépasser » non inversés', "const level = atMost ? (pct <= good ? 'good' : (pct <= warn ? 'warn' : 'bad')) :", "const level = atMost ? (pct >= good ? 'good' : (pct >= warn ? 'warn' : 'bad')) :");
mutantData('borne de la limite exclue', "(pct <= good ? 'good' : (pct <= warn ? 'warn' : 'bad'))", "(pct < good ? 'good' : (pct <= warn ? 'warn' : 'bad'))");
mutantData('seuils par défaut d\'une limite = ceux d\'origine', "return dir === 'atMost' ? { good: DEFAULT_GOOD_PCT_MAX, warn: DEFAULT_WARN_PCT_MAX } :", "return dir === 'atMost' ? { good: DEFAULT_GOOD_PCT, warn: DEFAULT_WARN_PCT } :");
mutantData('fill non plafonné', 'fill: Math.min(1, Math.max(0, pct / 100))', 'fill: Math.max(0, pct / 100)');
mutantData('écart : côtés inversés', "side: gap === 0 ? 'equal' : (v < g ? 'under' : 'over')", "side: gap === 0 ? 'equal' : (v < g ? 'over' : 'under')");
mutantData('écart : bruit de flottant gardé', 'const gap = Math.round(Math.abs(g - v) * 1e6) / 1e6;', 'const gap = Math.abs(g - v);');
mutantData('écart : objectif nul accepté', "if (v == null || g == null || g <= 0) return null;\n    const gap", "if (v == null || g == null) return null;\n    const gap");
mutantData('écart exporté : signe inversé', 'return Math.round((v - g) * 1e6) / 1e6;', 'return Math.round((g - v) * 1e6) / 1e6;');
mutantData('écart exporté : jamais vide', "if (v == null || g == null || g <= 0) return '';", "if (v == null || g == null) return '';");
mutantData('Progression : le sens n\'atteint pas les lignes', 'const prog = targetProgress(g.value, target, goodPct, warnPct, dir);', 'const prog = targetProgress(g.value, target, goodPct, warnPct);');
mutantData('Progression : pas d\'écart par ligne', 'side: gap ? gap.side : null, gap: gap ? gap.gap : null', 'side: null, gap: null');
mutantData('export Progression : cible agrégée comme la mesure', 'groupByAggregate(rows, tile.dimension, tile.targetColumn, targetAggOf(tile))', 'groupByAggregate(rows, tile.dimension, tile.targetColumn, tile.aggFn)');
mutantData('export KPI : cible agrégée comme la mesure', 'aggregateSingle(rows, tile.targetColumn, targetAggOf(tile))', 'aggregateSingle(rows, tile.targetColumn, tile.aggFn)');
mutantData('export : colonne d\'écart absente', "header: ['Calcul', 'Valeur', 'Objectif', '% de l’objectif', 'Écart à l’objectif']", "header: ['Calcul', 'Valeur', 'Objectif', '% de l’objectif']");
mutantData('sens inconnu lu comme « ne pas dépasser »', "return tile && tile.targetDir === 'atMost' ? 'atMost' : 'atLeast';", "return tile && tile.targetDir ? 'atMost' : 'atLeast';");

mutantSource('formulaire : sens toujours écrit', 'main', "tileData.targetDir = hasTarget && targetDir === 'atMost' ? 'atMost' : undefined;", "tileData.targetDir = hasTarget ? targetDir : undefined;");
mutantSource('formulaire : agrégation écrite sans colonne', 'main', "tileData.targetAgg = targetColumn && targetAgg ? targetAgg : undefined;", "tileData.targetAgg = targetAgg ? targetAgg : undefined;");
mutantSource('formulaire : seuils comparés aux défauts d\'origine', 'main', 'goodPct !== thresholdDefaults.good', 'goodPct !== GristBI.data.DEFAULT_GOOD_PCT');
mutantSource('formulaire : seuils d\'une limite non validés', 'main', "goodPct > 0 && goodPct < warnPct", "goodPct > warnPct");
mutantSource('formulaire : seuils échangés même modifiés', 'main', 'Number(goodPctInput.value) === before.good && Number(warnPctInput.value) === before.warn', 'true');
mutantSource('formulaire : agrégation toujours visible', 'main', "targetAggField.hidden = !((own || columnKind) && targetColumnSelect.value);", "targetAggField.hidden = !(own || columnKind);");
mutantSource('formulaire : choix de colonne sans mise à jour', 'main', "targetColumnSelect.addEventListener('change', updateFormFieldsForType);", '');
mutantSource('formulaire : sens non relu à la modification', 'main', 'setTargetDirForm(tile.targetDir);', "setTargetDirForm('atLeast');");
mutantSource('rendu KPI : cible agrégée comme la mesure', 'charts', 'computeAggregateSingle(rows, tile.targetColumn, targetAggOf(tile))', 'computeAggregateSingle(rows, tile.targetColumn, tile.aggFn)');
mutantSource('rendu Progression : cible agrégée comme la mesure', 'charts', 'computeGroupBy(rows, tile.dimension, tile.targetColumn, targetAggOf(tile))', 'computeGroupBy(rows, tile.dimension, tile.targetColumn, tile.aggFn)');
mutantSource('rendu KPI : sens non transmis', 'charts', 'targetProgress(value, targetValue, tile.goodPct, tile.warnPct, dir)', 'targetProgress(value, targetValue, tile.goodPct, tile.warnPct)');
mutantSource('rendu KPI : phrase sans infobulle', 'charts', 'gapEl.title = gapEl.textContent;', '');
mutantSource('style : l\'écart passe à la ligne', 'css', 'white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }\n.goal-gap[hidden]', '}\n.goal-gap[hidden]');
mutantSource('style : [hidden] sans règle', 'css', '.goal-gap[hidden] { display: none; }', '');
mutantSource('style : chiffre phare à interligne normal', 'layoutsCss', '--kpi-max: 56px; line-height: 1.05; }', '--kpi-max: 56px; }');
mutantSource('module graphique : targetDir non fermé', 'formes', "  targetDir: ['atLeast', 'atMost'],\n", '');

console.log(`OK objectifs et cibles (lot 1) — agrégation de la cible, sens (niveaux inversés), écart absolu et signé, Progression, export, textes fr/en, câblage, configuration d'avant intacte : ${checks} vérifications, ${mutants} versions fautives vues sur ${mutants}`);
