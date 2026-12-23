/*
 * Essais des CINQ formes que la consigne GFS 045 demande de tracer dans le module graphique commun (Publipostage+ ne les trouvait pas dans ce module) : sans navigateur (faux ECharts de
 * dev-tests/lib/graphique-faux.js) ; la parité de pixels avec le dessin de Grist BI est dans dev-tests/test-graphique-navigateur.js.
 *  1. l'EMPILÉ À 100 % (`stackPercent`, barres et aire) : les parts sont celles de js/data.js (`shareOfTotal`, `stackShares`), chaque catégorie qui a un total positif somme à 100, une série absente
 *     est un trou (0 dessiné, valeur brute `null` gardée pour l'infobulle), l'axe va de 0 à 100 %, l'infobulle écrit la part ET la valeur brute ET le total, noms échappés ; sans pile, aucun effet.
 *  2. PLUS DE HUIT SÉRIES : 24 mesures au plus (au-delà, les suivantes sont écartées et dites), 24 couleurs libres au plus.
 *  3. LES COULEURS d'un fichier : `colors` remplace la palette (camembert, entonnoir, barres, séries), `varyColors` donne une couleur par barre d'une série unique (jamais avec une colonne de séries : dit).
 *  4. LE RADAR DE PLUSIEURS SÉRIES : une colonne qui découpe (`seriesColumn`) ou plusieurs mesures (`measures`), une couleur par série, un format par série, le clic rend les lignes de la série,
 *     refus de ce qui n'a pas de sens (série ET entité, agrégat « aucun », mesures ET colonne), plafond de 24 polygones.
 *  5. LES ÉTIQUETTES DE VALEUR d'un graphique à axes (`valueLabels`) : au-dessus, à droite d'une barre horizontale, DANS un segment de pile (noir ou blanc selon la couleur du segment),
 *     compactes, en % sur une pile à 100 %, jamais de « NaN » ni de 0 dans une pile, le modèle Office les porte.
 * Chaque vérification est rejouée sur des VERSIONS FAUTIVES du module (une copie du dossier dont UN texte unique est changé) : l'essai doit les voir échouer toutes.
 * `node dev-tests/test-graphique-045.js`
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { pathToFileURL } = require('url');
const { fauxElement, fauxEcharts } = require('./lib/graphique-faux');
const data = require('../js/data.js');

const DOSSIER = path.join(__dirname, '..', 'js', 'graphique');

const LIGNES = [
  { Produit: 'A', Region: 'Nord', Montant: 30, Qte: 1 }, { Produit: 'B', Region: 'Nord', Montant: 40, Qte: 2 }, { Produit: 'C', Region: 'Nord', Montant: 5, Qte: 3 },
  { Produit: 'A', Region: 'Sud', Montant: 7, Qte: 4 }, { Produit: 'C', Region: 'Sud', Montant: 60, Qte: 5 },
];
const COLONNES = [
  { id: 'Produit', genre: 'text' }, { id: 'Region', genre: 'text' }, { id: 'Montant', genre: 'number', format: { numMode: 'currency', currency: 'EUR', decimals: 2 } }, { id: 'Qte', genre: 'number' },
];
const source = (extra = {}) => ({ lignes: LIGNES, colonnes: COLONNES, reglages: { locale: 'fr-FR', currency: 'EUR' }, ...extra });
const sp = (texte) => String(texte).replace(/\s/g, ' ');
const proche = (a, b, message) => {
  if (a === null || b === null) return assert.strictEqual(a, b, message);
  assert.ok(Math.abs(a - b) < 1e-9, `${message || ''} ${a} !== ${b}`);
};
const procheListe = (a, b, message) => { assert.strictEqual(a.length, b.length, message); a.forEach((v, i) => proche(v, b[i], `${message} [${i}]`)); };

async function verifier(dir) {
  const L = (nom) => import(pathToFileURL(path.join(dir, nom)).href);
  const parts = await L('parts.js');
  const { preparer } = await L('plan.js');
  const { construireOption } = await L('option.js');
  const { THEME_CLAIR } = await L('habillage.js');
  const { modeleOffice } = await L('office.js');
  const { creerGraphique } = await L('index.js');
  const { lireDefinition } = await L('definition.js');
  const { champsDe } = await L('champs.js');
  const { SEUILS_VOLUME } = await L('seuils.js');

  const OPT = { theme: THEME_CLAIR, largeur: 480, hauteur: 300, animer: false };
  const plan = (def, s = source()) => { const p = preparer(def, s, 'fr'); assert.strictEqual(p.ok, true, JSON.stringify(p)); return p; };
  const option = (def, s) => construireOption(plan(def, s), OPT);
  const barres = { type: 'bar', dimension: 'Produit', measure: 'Montant', aggFn: 'sum' };
  const empile100 = { ...barres, seriesColumn: 'Region', stacked: true, stackPercent: true };
  const STANDARD = ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300', '#4a3aa7', '#e34948'];

  // ---- 1. les parts d'une pile à 100 % : les mêmes que Grist BI (js/data.js)
  for (const jeu of [[1, null, 3], [0, 0], [-1, 2], [], [5], [1, 2, 3, 4], [0.1, 0.2, 0.3], [null, null], [10, 0, null, 5], [0, 5], [1e9, 1]]) {
    procheListe(parts.partsDuTotal(jeu), data.shareOfTotal(jeu), `partsDuTotal ${JSON.stringify(jeu)}`);
  }
  for (const jeu of [[[1, 2], [3, null]], [[1, 2, 3], [3]], [[0, 0], [0, 0]], [[5], [5], [10]], [[1, null], [null, null]], [[], []], [[2, 8, 0], [8, 2, 0], [null, null, 0]]]) {
    const mien = parts.partsEmpilees(jeu);
    const leur = data.stackShares(jeu);
    assert.strictEqual(mien.length, leur.length);
    mien.forEach((serie, s) => procheListe(serie, leur[s], `partsEmpilees ${JSON.stringify(jeu)} série ${s}`));
  }
  assert.deepStrictEqual(parts.partsDuTotal([1, null, 3]), [25, null, 75]);
  assert.deepStrictEqual(parts.partsDuTotal([0, 0]), [null, null], 'un total nul n\'a aucune part');
  assert.deepStrictEqual(parts.partsDuTotal(['12', true, NaN, 4]), [null, null, null, 100], 'seul un vrai nombre fini compte');

  // ---- la couleur d'un texte posé sur une couleur : celle de js/data.js (heatTextColor)
  const niveaux = [0, 51, 102, 153, 204, 255];
  let essais = 0;
  for (const r of niveaux) for (const g of niveaux) for (const b of niveaux) {
    const hex = '#' + [r, g, b].map((n) => n.toString(16).padStart(2, '0')).join('');
    assert.strictEqual(parts.couleurDeTexteSur(hex), data.heatTextColor(hex), `couleur de texte sur ${hex}`);
    essais += 1;
  }
  for (const hex of STANDARD) assert.strictEqual(parts.couleurDeTexteSur(hex), data.heatTextColor(hex), hex);
  assert.strictEqual(essais, 216);
  assert.strictEqual(parts.couleurDeTexteSur('#ffffff'), '#000000');
  assert.strictEqual(parts.couleurDeTexteSur('#000000'), '#ffffff');

  // ---- 2 et 3. la définition : séries, couleurs libres, une couleur par barre
  const lues = lireDefinition({ type: 'bar', colors: ['#ABCDEF', 'rouge', '#123', 12, '#00ff00'], varyColors: 'oui' });
  assert.strictEqual(lues.ok, true);
  assert.deepStrictEqual(lues.definition.colors, ['#abcdef', '#00ff00'], 'les couleurs mal formées sont écartées seules, en minuscules');
  assert.strictEqual(lues.definition.varyColors, undefined);
  assert.deepStrictEqual([...lues.ignores].sort(), ['colors', 'varyColors']);
  assert.strictEqual(lireDefinition({ type: 'bar', varyColors: true }).definition.varyColors, true);
  const sans = lireDefinition({ type: 'bar', colors: [] });
  assert.strictEqual(sans.definition.colors, undefined);
  assert.deepStrictEqual(sans.ignores, []);
  assert.deepStrictEqual(lireDefinition({ type: 'bar', colors: 'x' }).ignores, ['colors']);
  const hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const vingtQuatre = Array.from({ length: 24 }, (_, i) => hex(i + 1));
  assert.strictEqual(lireDefinition({ type: 'bar', colors: vingtQuatre }).definition.colors.length, 24);
  assert.deepStrictEqual(lireDefinition({ type: 'bar', colors: vingtQuatre }).ignores, []);
  const trente = Array.from({ length: 30 }, (_, i) => hex(i + 1));
  const coupees = lireDefinition({ type: 'bar', colors: trente });
  assert.strictEqual(coupees.definition.colors.length, 24, 'au plus 24 couleurs libres');
  assert.deepStrictEqual(coupees.definition.colors, trente.slice(0, 24));
  assert.deepStrictEqual(coupees.ignores, ['colors']);
  const mesure = { column: 'Montant', aggFn: 'sum' };
  const vingtQuatreMesures = lireDefinition({ type: 'bar', dimension: 'Produit', measures: Array.from({ length: 24 }, () => mesure) });
  assert.strictEqual(vingtQuatreMesures.definition.measures.length, 24, 'jusqu\'à 24 séries (Publipostage+ en importe plus de huit)');
  assert.deepStrictEqual(vingtQuatreMesures.ignores, []);
  const quarante8 = lireDefinition({ type: 'bar', dimension: 'Produit', measures: Array.from({ length: 48 }, () => mesure) });
  assert.strictEqual(quarante8.definition.measures.length, 24);
  assert.deepStrictEqual(quarante8.ignores, ['measures'], 'les séries en trop sont écartées et DITES');

  // douze séries se dessinent (plus de huit)
  const douze = option({ type: 'bar', dimension: 'Produit', measures: Array.from({ length: 12 }, (_, i) => ({ column: i % 2 ? 'Qte' : 'Montant', aggFn: 'sum' })) });
  assert.strictEqual(douze.series.length, 12);

  // ---- 1. l'empilé à 100 %
  const p100 = plan(empile100);
  const o100 = construireOption(p100, OPT);
  assert.deepStrictEqual(p100.nonDessines, [], 'le 100 % n\'est plus un réglage non dessiné');
  assert.strictEqual(o100.yAxis.min, 0);
  assert.strictEqual(o100.yAxis.max, 100);
  assert.strictEqual(sp(o100.yAxis.axisLabel.formatter(50)), sp(p100.formateurs[0].percent(50)), 'l\'axe écrit des pourcentages');
  const [nord, sud] = o100.series;
  assert.deepStrictEqual(nord.data.map((d) => d.raw), [30, 40, 5], 'la valeur brute est gardée pour l\'infobulle');
  assert.deepStrictEqual(sud.data.map((d) => d.raw), [7, null, 60]);
  for (let i = 0; i < 3; i++) proche(nord.data[i].value + sud.data[i].value, 100, `la catégorie ${i} somme à 100`);
  proche(nord.data[0].value, (30 / 37) * 100, 'la part de Nord pour A');
  assert.strictEqual(sud.data[1].value, 0, 'une série absente est un trou : 0 dessiné');
  assert.strictEqual(nord.stack, 'total');
  const lignesZero = [{ Produit: 'A', Region: 'Nord', Montant: 10, Qte: 1 }, { Produit: 'Z', Region: 'Nord', Montant: 0, Qte: 1 }, { Produit: 'Z', Region: 'Sud', Montant: 0, Qte: 1 }, { Produit: 'Y', Region: 'Sud', Montant: -5, Qte: 1 }];
  const oz = option(empile100, source({ lignes: lignesZero }));
  oz.series.forEach((s) => s.data.forEach((d) => assert.ok(Number.isFinite(d.value), 'jamais NaN : un total nul ou négatif n\'a aucune part')));
  assert.deepStrictEqual(oz.series[0].data.map((d) => d.raw), [10, 0, null]);
  const ph = option({ ...empile100, horizontal: true });
  assert.strictEqual(ph.xAxis.max, 100, 'barres horizontales : l\'axe des valeurs est celui de x');
  assert.strictEqual(ph.xAxis.min, 0);
  const tip = o100.tooltip.formatter([
    { axisValueLabel: 'A', seriesName: 'Nord', value: nord.data[0].value, data: nord.data[0], marker: '●' },
    { axisValueLabel: 'A', seriesName: 'Sud', value: sud.data[0].value, data: sud.data[0], marker: '●' },
  ]);
  const t = sp(tip);
  assert.ok(t.includes('Nord : 81,1 % (30)'), t);
  assert.ok(t.includes('Sud : 18,9 % (7)'), t);
  assert.ok(t.includes('<b>Total : 37</b>'), t);
  assert.ok(sp(o100.tooltip.formatter([{ axisValueLabel: 'A', seriesName: '<i>x</i>', value: 50, data: { value: 50, raw: 1 }, marker: '' }])).includes('&lt;i&gt;x&lt;/i&gt;'), 'les noms de série sont échappés');
  const absente = sp(o100.tooltip.formatter([{ axisValueLabel: 'B', seriesName: 'Sud', value: 0, data: { value: 0, raw: null }, marker: '' }]));
  assert.ok(absente.includes('Sud : 0 %') && !absente.includes('('), 'une série absente s\'écrit « 0 % » sans valeur brute entre parenthèses');
  const ligne100 = option({ type: 'line', dimension: 'Produit', measure: 'Montant', aggFn: 'sum', seriesColumn: 'Region', areaFill: true, stacked: true, stackPercent: true });
  assert.strictEqual(ligne100.yAxis.max, 100);
  assert.strictEqual(ligne100.series[0].areaStyle.opacity, 0.65, 'une aire empilée est plus opaque qu\'une aire seule');
  assert.strictEqual(ligne100.series[0].stack, 'total');
  const seule = option({ type: 'line', dimension: 'Produit', measure: 'Montant', aggFn: 'sum', areaFill: true });
  assert.strictEqual(seule.series[0].areaStyle.opacity, 0.25);
  const sansPile = plan({ ...barres, stackPercent: true });
  assert.strictEqual(construireOption(sansPile, OPT).yAxis.max, undefined, 'le 100 % ne vaut que sur une pile');
  assert.deepStrictEqual(sansPile.nonDessines, []);

  // ---- 5. les étiquettes de valeur
  const etiq = plan({ ...barres, valueLabels: true });
  const oe = construireOption(etiq, OPT);
  const fe = etiq.formateurs[0];
  assert.strictEqual(oe.series[0].label.show, true);
  assert.strictEqual(oe.series[0].label.position, 'top');
  assert.strictEqual(oe.series[0].label.color, THEME_CLAIR.texte);
  assert.deepStrictEqual(oe.series[0].labelLayout, { hideOverlap: true });
  assert.strictEqual(sp(oe.series[0].label.formatter({ value: 1234 })), sp(fe.axis(1234)), 'étiquette compacte comme l\'axe');
  assert.strictEqual(oe.series[0].label.formatter({ value: null }), '');
  assert.strictEqual(oe.series[0].label.formatter({ value: NaN }), '');
  assert.notStrictEqual(oe.series[0].label.formatter({ value: 0 }), '', 'hors pile, un 0 s\'écrit');
  assert.ok(!option(barres).series[0].label || !option(barres).series[0].label.show, 'sans `valueLabels`, aucune étiquette');
  assert.strictEqual(option({ ...barres, valueLabels: true, horizontal: true }).series[0].label.position, 'right');
  assert.strictEqual(option({ type: 'line', dimension: 'Produit', measure: 'Montant', aggFn: 'sum', valueLabels: true }).series[0].label.position, 'top');
  const sombre = '#112233';
  const clair = '#ffcc00';
  const pile = option({ ...barres, seriesColumn: 'Region', stacked: true, valueLabels: true, colors: [sombre, clair] });
  assert.strictEqual(pile.series[0].label.position, 'inside', 'dans le segment d\'une pile');
  assert.strictEqual(pile.series[0].label.color, '#ffffff', 'blanc sur un segment sombre');
  assert.strictEqual(pile.series[1].label.color, '#000000', 'noir sur un segment clair');
  assert.strictEqual(pile.series[0].label.formatter({ value: 0 }), '', 'jamais « 0 » dans un segment de pile');
  assert.notStrictEqual(pile.series[0].label.formatter({ value: 12 }), '');
  const e100 = plan({ ...empile100, valueLabels: true });
  const o100e = construireOption(e100, OPT);
  assert.strictEqual(sp(o100e.series[0].label.formatter({ value: 50 })), sp(e100.formateurs[0].percent(50)), 'en 100 %, l\'étiquette est une part');
  assert.strictEqual(o100e.series[0].label.formatter({ value: 0 }), '');

  // ---- 3. les couleurs
  const libres = ['#112233', '#445566', '#778899'];
  const parBarre = plan({ ...barres, varyColors: true, colors: libres });
  const opb = construireOption(parBarre, OPT);
  assert.strictEqual(opb.series[0].colorBy, 'data', 'une couleur par barre');
  assert.deepStrictEqual(opb.color, libres);
  assert.deepStrictEqual(parBarre.palette, libres);
  assert.deepStrictEqual(parBarre.nonDessines, []);
  const uneMesureColoree = option({ type: 'bar', dimension: 'Produit', varyColors: true, colors: libres, measures: [{ column: 'Montant', aggFn: 'sum', color: '#aa0000' }] });
  assert.strictEqual(uneMesureColoree.series[0].colorBy, 'data');
  assert.deepStrictEqual(uneMesureColoree.color, libres, 'une couleur par barre : la palette, pas la couleur unique de la mesure');
  assert.deepStrictEqual(plan({ ...barres, varyColors: true }).palette, STANDARD, 'sans couleurs libres : la palette nommée');
  assert.deepStrictEqual(option({ ...barres, varyColors: true }).color, STANDARD);
  assert.strictEqual(option(barres).series[0].colorBy, undefined, 'sans `varyColors`, une seule couleur pour la série');
  const avecSeries = plan({ ...barres, seriesColumn: 'Region', varyColors: true });
  assert.deepStrictEqual(avecSeries.nonDessines, ['varyColors'], 'une couleur par barre ET par série : dit, jamais mal dessiné');
  assert.strictEqual(construireOption(avecSeries, OPT).series[0].colorBy, undefined);
  assert.strictEqual(option({ ...barres, varyColors: true, horizontal: true, valueLabels: true }).series[0].colorBy, 'data');
  assert.deepStrictEqual(option({ type: 'pie', dimension: 'Produit', measure: 'Montant', aggFn: 'sum', colors: libres }).color, libres);
  assert.deepStrictEqual(option({ type: 'funnel', dimension: 'Produit', measure: 'Montant', aggFn: 'sum', colors: ['#112233'] }).color, ['#112233']);
  assert.deepStrictEqual(option({ ...barres, seriesColumn: 'Region', colors: ['#112233', '#445566'] }).color, ['#112233', '#445566'], 'une couleur par série');

  // ---- 4. le radar de plusieurs séries
  const radarColonne = { type: 'radar', dimension: 'Produit', measure: 'Montant', aggFn: 'sum', seriesColumn: 'Region' };
  const rc = plan(radarColonne);
  assert.deepStrictEqual(rc.calcul.axes, ['A', 'B', 'C']);
  assert.deepStrictEqual(rc.calcul.series.map((s) => s.nom), ['Nord', 'Sud']);
  assert.deepStrictEqual(rc.calcul.series.map((s) => s.valeurs), [[30, 40, 5], [7, null, 60]]);
  const orc = construireOption(rc, OPT);
  assert.deepStrictEqual(orc.legend.data, ['Nord', 'Sud']);
  assert.deepStrictEqual(orc.series[0].data.map((d) => d.name), ['Nord', 'Sud']);
  assert.deepStrictEqual(orc.color, STANDARD, 'une couleur de la palette par polygone');
  const rm = plan({ type: 'radar', dimension: 'Produit', measures: [{ column: 'Montant', aggFn: 'sum', color: '#aa0000' }, { column: 'Qte', aggFn: 'sum' }] });
  const orm = construireOption(rm, OPT);
  assert.deepStrictEqual(orm.series[0].data.map((d) => d.value), [[37, 40, 65], [5, 2, 8]]);
  assert.deepStrictEqual(orm.color, ['#aa0000', '#eb6834'], 'la couleur d\'une série vient de sa mesure, sinon de la palette');
  assert.strictEqual(orm.legend.type, 'scroll');
  // un format par série : Montant en euros, un comptage en nombre
  const rf = plan({ type: 'radar', dimension: 'Produit', numberFormat: { mode: 'column' }, measures: [{ column: 'Montant', aggFn: 'sum' }, { column: 'Qte', aggFn: 'count' }] });
  const orf = construireOption(rf, OPT);
  assert.strictEqual(sp(rf.formateurs[0].format(37)), '37,00 €');
  assert.strictEqual(rf.formateurs[1].format(37), '37');
  assert.strictEqual(sp(orf.tooltip.formatter({ name: 'Montant', dataIndex: 0, value: [1] })), '<b>Montant</b><br/>A : 37,00 €<br/>B : 40,00 €<br/>C : 65,00 €');
  assert.strictEqual(sp(orf.tooltip.formatter({ name: 'Qte', dataIndex: 1, value: [1] })), '<b>Qte</b><br/>A : 2<br/>B : 1<br/>C : 2');
  // ce qui n'a pas de sens est refusé avec sa raison
  assert.deepStrictEqual(preparer({ ...radarColonne, radarEntityColumn: 'Produit', radarEntityValue: 'A' }, source(), 'fr'), { ok: false, raison: 'dessin', detail: 'reglage', champ: 'radarEntityColumn' });
  assert.deepStrictEqual(preparer({ type: 'radar', dimension: 'Produit', aggFn: 'sum', measures: [{ column: 'Montant', aggFn: 'none' }] }, source(), 'fr'), { ok: false, raison: 'dessin', detail: 'reglage', champ: 'measures' });
  assert.deepStrictEqual(preparer({ ...radarColonne, measures: [{ column: 'Montant' }] }, source(), 'fr'), { ok: false, raison: 'invalide', detail: 'series', champ: 'measures' });
  // trop de polygones : refus `volume`
  assert.strictEqual(SEUILS_VOLUME.polygones, 24);
  const beaucoup = Array.from({ length: 30 }, (_, i) => ({ Produit: ['A', 'B', 'C'][i % 3], Region: 'R' + i, Montant: i + 1, Qte: 1 }));
  assert.deepStrictEqual(preparer(radarColonne, source({ lignes: beaucoup }), 'fr'), { ok: false, raison: 'volume', detail: 'series', nombre: 30, plafond: 24 });
  assert.strictEqual(preparer(radarColonne, source({ lignes: beaucoup.slice(0, 24) }), 'fr').ok, true, '24 polygones passent');
  // le clic sur un polygone rend ses lignes
  const echarts = fauxEcharts();
  const monte = creerGraphique({ echarts, langue: 'fr' }).monter(fauxElement(), { definition: radarColonne, source: source() });
  assert.strictEqual(monte.ok, true);
  const recus = [];
  monte.vue.surMarque((m) => recus.push(m));
  echarts.journal.instances[0].handlers.click({ componentType: 'series', seriesType: 'radar', seriesIndex: 0, dataIndex: 1, name: 'Sud', data: {}, value: [7, 0, 60] });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(recus)), [{ rangs: [3, 4], categorie: 'Sud', valeur: [7, null, 60] }], 'le polygone Sud = les lignes de la région Sud');
  const echarts2 = fauxEcharts();
  const monte2 = creerGraphique({ echarts: echarts2, langue: 'fr' }).monter(fauxElement(), { definition: { type: 'radar', dimension: 'Produit', aggFn: 'sum', measures: [{ column: 'Montant', aggFn: 'sum' }, { column: 'Qte', aggFn: 'sum' }] }, source: source() });
  const recus2 = [];
  monte2.vue.surMarque((m) => recus2.push(m));
  echarts2.journal.instances[0].handlers.click({ componentType: 'series', seriesType: 'radar', seriesIndex: 0, dataIndex: 1, name: 'Qte', data: {}, value: [1] });
  assert.deepStrictEqual(JSON.parse(JSON.stringify(recus2)), [{ rangs: [0, 1, 2, 3, 4], categorie: 'Qte', valeur: [5, 2, 8] }], 'un polygone par mesure : toutes les lignes');

  // ---- le modèle Office porte le 100 %, les étiquettes et les couleurs par point
  const mo = modeleOffice({ ...empile100, valueLabels: true }, source(), 'fr');
  assert.strictEqual(mo.ok, true);
  assert.deepStrictEqual(mo.nonDessines, []);
  assert.strictEqual(mo.modele.type, 'bar');
  assert.strictEqual(mo.modele.empile, true);
  assert.strictEqual(mo.modele.pourcent, true);
  assert.strictEqual(mo.modele.etiquettes, true);
  assert.deepStrictEqual(mo.modele.series.map((s) => s.valeurs), [[30, 40, 5], [7, null, 60]], 'les valeurs brutes : c\'est Office qui calcule les parts');
  const moc = modeleOffice({ ...barres, varyColors: true, colors: libres }, source(), 'fr');
  assert.deepStrictEqual(moc.modele.series[0].couleurs, libres, 'une couleur par barre dans le modèle Office');
  assert.strictEqual(modeleOffice(barres, source(), 'fr').modele.pourcent, undefined);
  assert.strictEqual(modeleOffice(barres, source(), 'fr').modele.etiquettes, undefined);

  // ---- le panneau propose ces réglages (et seulement quand ils ont un sens)
  const ids = (d) => champsDe(d).map((c) => c.id);
  assert.deepStrictEqual(ids({ type: 'bar', seriesColumn: 'Region', stacked: true }), ['dimension', 'aggFn', 'measure', 'seriesColumn', 'horizontal', 'stacked', 'stackPercent', 'valueLabels', 'sortMode', 'palette', 'title']);
  assert.deepStrictEqual(ids({ type: 'bar' }), ['dimension', 'aggFn', 'measure', 'seriesColumn', 'horizontal', 'varyColors', 'valueLabels', 'sortMode', 'palette', 'title']);
  assert.ok(!ids({ type: 'bar', seriesColumn: 'Region' }).includes('stackPercent'), 'pas de 100 % sans pile');
  assert.ok(!ids({ type: 'bar', seriesColumn: 'Region' }).includes('varyColors'), 'pas de couleur par barre avec des séries');
  assert.deepStrictEqual(ids({ type: 'line', areaFill: true, seriesColumn: 'Region', stacked: true }), ['dimension', 'aggFn', 'measure', 'seriesColumn', 'areaFill', 'stacked', 'stackPercent', 'lineShape', 'valueLabels', 'sortMode', 'palette', 'title']);
  assert.ok(ids({ type: 'radar', dimension: 'Produit' }).includes('seriesColumn'), 'le radar propose « un polygone par… »');
  assert.ok(!ids({ type: 'radar', dimension: 'Produit', seriesColumn: 'Region' }).includes('radarEntityColumn'), 'série ET entité : jamais proposé');
  return true;
}

// ---- les versions fautives : une copie du dossier dont UN texte (unique) est changé, rejouée par la même vérification
const FAUTES = [
  ['definition.js', 'const MAX_MESURES = 24;', 'const MAX_MESURES = 8;', 'plafond de séries resté à huit'],
  ['definition.js', 'const MAX_COULEURS = 24;', 'const MAX_COULEURS = 4;', 'plafond de couleurs libres trop bas'],
  ['definition.js', "if (gardees.length !== brut.colors.length) ignores.push('colors');", '', 'couleurs écartées sans le dire'],
  ['parts.js', '((v === null || !(total > 0)) ? null : (v / total) * 100)', '((v === null) ? null : (v / total) * 100)', 'total non positif : parts infinies'],
  ['parts.js', '(v / total) * 100', '(v / total)', 'part en fraction au lieu de pourcentage'],
  ['parts.js', 'somme + (v === null ? 0 : v)', 'somme + (v === null ? 1 : v)', 'une valeur absente compte pour 1'],
  ['parts.js', 'return contrasteNoir >= contrasteBlanc ? NOIR : BLANC;', 'return contrasteNoir >= contrasteBlanc ? BLANC : NOIR;', 'couleur de texte inversée'],
  ['parts.js', 'const contrasteBlanc = 1.05 / (l + 0.05);', 'const contrasteBlanc = 1.0 / (l + 0.05);', 'contraste du blanc mal calculé'],
  ['option-cartesien.js', 'return !!definition.stackPercent && estEmpile(definition, calcul);', 'return !!definition.stackPercent;', '100 % appliqué sans pile'],
  ['option-cartesien.js', 'min: 0, max: 100,', 'min: 0,', 'axe du 100 % sans borne haute'],
  ['option-cartesien.js', '{ value: parts[i] === null ? 0 : parts[i], raw: v }', '{ value: parts[i] === null ? 0 : parts[i], raw: null }', 'valeur brute perdue'],
  ['option-cartesien.js', 'parts[i] === null ? 0 : parts[i]', 'parts[i]', 'série absente non remise à zéro'],
  ['option-cartesien.js', 'ctx.empile ? 0.65 : 0.25', '0.25', 'aire empilée aussi transparente qu\'une aire seule'],
  ['option-cartesien.js', "(dedans && v === 0)", 'false', 'zéro écrit dans un segment de pile'],
  ['option-cartesien.js', 'if (dedans) label.color = couleurDeTexteSur(ctx.couleur);', '', 'étiquette de segment sans couleur propre'],
  ['option-cartesien.js', "ctx.enPourcent ? formateur.percent(v) : (formateur.axis(v) || '')", "(formateur.axis(v) || '')", 'étiquette de 100 % en valeur brute'],
  ['option-cartesien.js', "type === 'bar' && ctx.horizontal ? 'right' : 'top'", "'top'", 'étiquette de barre horizontale au-dessus'],
  ['option-cartesien.js', "if (ctx.parCouleur && type === 'bar') sortie.colorBy = 'data';", '', 'une couleur par barre jamais posée'],
  ['option-cartesien.js', 'color: variesCouleurs(definition) ? contexte.palette : couleursDeSeries,', 'color: couleursDeSeries,', 'couleurs libres ignorées par les barres'],
  ['option-cartesien.js', '!definition.seriesColumn && lesMesures(definition).length === 1', 'lesMesures(definition).length === 1', 'couleur par barre aussi avec des séries'],
  ['option-cartesien.js', 'ajout: fini ? Number(brute) : 0', 'ajout: Number(p.value)', 'total de l\'infobulle sur les parts'],
  ['option-cartesien.js', '${echapper(p.seriesName)} : ${formateur.percent(Number(p.value))}', '${p.seriesName} : ${formateur.percent(Number(p.value))}', 'nom de série non échappé'],
  ['plan.js', 'palette: definition.colors || couleursDePalette(definition.palette)', 'palette: couleursDePalette(definition.palette)', 'couleurs libres ignorées'],
  ['office.js', 'if (dessin.pourcent) modele.pourcent = true;', '', '100 % absent du modèle Office'],
  ['office.js', 'if (dessin.etiquettes) modele.etiquettes = true;', '', 'étiquettes absentes du modèle Office'],
  ['forme-cartesien.js', 'if (estEnPourcent(plan.definition, plan.calcul)) sortie.pourcent = true;', '', '100 % jamais dit à Office'],
  ['serie-radar.js', 'formatsParSerie: !definition.seriesColumn && series.length > 1', 'formatsParSerie: false', 'un seul format pour tous les polygones'],
  ['option-radar.js', 'calcul.formatsParSerie ? contexte.formateurs[indexSerie] : contexte.formateurs[i]', 'contexte.formateurs[i]', 'infobulle du radar sans le format de la série'],
  ['option-radar.js', 's.couleur || contexte.palette[i % contexte.palette.length]', 'contexte.palette[i % contexte.palette.length]', 'couleur de mesure du radar ignorée'],
  ['forme-radar.js', "if (avecSeries(definition) && definition.radarEntityColumn) return 'radarEntityColumn';", '', 'série et entité acceptées ensemble'],
  ['forme-radar.js', 'calcul.series.length > SEUILS_VOLUME.polygones', 'calcul.series.length > 1000', 'plafond de polygones jamais appliqué'],
  ['forme-radar.js', "else if (serie.role === 'serie' && 'cle' in serie) rangs = rangsDeLaSerie(plan, serie.cle);", "else if (serie.role === 'serie' && 'cle' in serie) rangs = [];", 'clic sur un polygone de série sans ses lignes'],
  ['seuils.js', 'polygones: 24,', 'polygones: 100,', 'plafond de polygones relevé'],
  ['habillage.js', 'label: { color: th.texte, ...serie.label }', 'label: { ...serie.label }', 'étiquettes sans la couleur du thème'],
];

function copie() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'graphique-045-'));
  fs.cpSync(DOSSIER, tmp, { recursive: true });
  return tmp;
}

(async () => {
  await verifier(DOSSIER);
  console.log('Les cinq formes de la consigne 045 : vérifications passées sur le dossier courant.');
  let vues = 0;
  const restantes = [];
  for (const [fichier, de, vers, nom] of FAUTES) {
    const tmp = copie();
    try {
      const chemin = path.join(tmp, fichier);
      const texte = fs.readFileSync(chemin, 'utf8');
      const n = texte.split(de).length - 1;
      assert.strictEqual(n, 1, `l'ancre de « ${nom} » doit être UNIQUE dans ${fichier} (${n} occurrences) : ${de}`);
      const fautif = texte.replace(de, () => vers);
      assert.notStrictEqual(fautif, texte);
      fs.writeFileSync(chemin, fautif);
      let echoue = false;
      try { await verifier(tmp); } catch (e) { echoue = true; if (e.code === 'ERR_ASSERTION' && /doit être UNIQUE/.test(e.message)) throw e; }
      if (echoue) vues += 1; else restantes.push(nom);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  }
  console.log(`Versions fautives vues : ${vues} sur ${FAUTES.length}.`);
  assert.deepStrictEqual(restantes, [], 'versions fautives que les essais ne voient pas : ' + restantes.join(' | '));
  console.log('OK');
})().catch((e) => { console.error(e); process.exit(1); });
