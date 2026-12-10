/*
 * Essais des FORMES ajoutées au dessin du module graphique commun (js/graphique/), une section par forme, sans navigateur (faux ECharts de dev-tests/lib/graphique-faux.js) ; la comparaison pixel à pixel
 * avec le dessin de Grist BI est dans dev-tests/test-graphique-navigateur.js. Le premier lot (barres, courbe, aire, secteurs) est dans dev-tests/test-graphique-dessin.js.
 *  - nuage de points et bulles : les points sont ceux de js/data.js (`groupByAggregate`, `splitBySeries`, `bubblePoints`) sur plusieurs définitions, l'aire d'une bulle suit la taille (`bubbleDiameters`),
 *    une taille nulle n'est pas une bulle, une couleur = une série et une entrée de légende, « aucun » = un point par ligne (échantillon dit), le clic rend les rangs de la source, le redimensionnement
 *    recalcule les diamètres, pas de modèle Office (`image-seule`), refus à codes stables (colonne de mesure absente ou de texte, trop de points).
 *  - barres + courbe à double axe et Pareto (`combo`) : les catégories, les barres et la courbe sont celles de js/data.js (`groupByAggregate`, `sortGroups`, `comboSeries`, `paretoSeries`), la courbe est
 *    alignée sur les barres PAR NOM (une catégorie sans valeur est un trou), deux axes (celui de droite fixe de 0 à 100 % en Pareto, avec le repère à 80 %), chaque série au format de SA colonne, la part
 *    cumulée tombe sur 100 exactement, « aucun » est refusé, pas de modèle Office (`image-seule`), le clic rend les lignes de la catégorie quelle que soit la série.
 *  - entonnoir (`funnel`) : le même agrégat que le camembert, l'ordre des étapes est celui des données (ou du tri choisi), jamais celui d'ECharts ; libellés à droite sur deux lignes, infobulle avec la part de la 1re
 *    étape (noms échappés), traits entre les étapes aux couleurs du thème, pas de modèle Office.
 * `node dev-tests/test-graphique-formes.js`
 */
'use strict';
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const { fauxElement, fauxEcharts } = require('./lib/graphique-faux');

const DOSSIER = path.join(__dirname, '..', 'js', 'graphique');
const charger = (nom) => import(pathToFileURL(path.join(DOSSIER, nom)).href);

const LIGNES = [
  { id: 1, Produit: 'Stylo', Famille: 'Papeterie', Prix: 2, Quantite: 100, Marge: 0.4, Note: 'a' },
  { id: 2, Produit: 'Cahier', Famille: 'Papeterie', Prix: 4, Quantite: 40, Marge: 0.5, Note: 'b' },
  { id: 3, Produit: 'Stylo', Famille: 'Papeterie', Prix: 3, Quantite: 60, Marge: 0.3, Note: 'c' },
  { id: 4, Produit: 'Table', Famille: 'Meuble', Prix: 120, Quantite: 5, Marge: 0.2, Note: 'd' },
  { id: 5, Produit: 'Chaise', Famille: 'Meuble', Prix: 60, Quantite: 12, Marge: null, Note: 'e' },
  { id: 6, Produit: 'Lampe', Famille: null, Prix: 25, Quantite: 0, Marge: 0.35, Note: 'f' },
  { id: 7, Produit: '<b>Gras</b>', Famille: 'Meuble', Prix: 10, Quantite: -3, Marge: 0.1, Note: 'g' },
];
const COLONNES = [
  { id: 'id', genre: 'number' }, { id: 'Produit', genre: 'text' }, { id: 'Famille', genre: 'text' }, { id: 'Prix', genre: 'number' }, { id: 'Quantite', genre: 'number' },
  { id: 'Marge', genre: 'number' }, { id: 'Note', genre: 'text' },
];
const source = (lignes = LIGNES, extra = {}) => ({ lignes, colonnes: COLONNES, reglages: { locale: 'fr-FR', currency: 'EUR' }, ...extra });
const nuage = (extra = {}) => ({ type: 'scatter', dimension: 'Produit', measure: 'Prix', measureY: 'Quantite', aggFn: 'sum', ...extra });

(async () => {
  const m = await import(pathToFileURL(path.join(DOSSIER, 'index.js')).href);
  const { preparer, SEUILS_VOLUME } = await charger('plan.js');
  const { construireOption } = await charger('option.js');
  const { diametres, diametreMaximal } = await charger('option-nuage.js');

  const { THEME_CLAIR } = await charger('habillage.js');
  const data = require('../js/data.js');
  const format = require('../js/format.js');

  // --- Nuage de points et bulles -----------------------------------------------------------------------------------------------
  {
    const plan = (def, src = source(), langue = 'fr') => { const p = preparer(def, src, langue); assert.strictEqual(p.ok, true, JSON.stringify(p)); return p; };
    const option = (def, taille = { largeur: 480, hauteur: 300 }, src = source()) => construireOption(plan(def, src), { theme: THEME_CLAIR, ...taille, animer: true });

    // Les points sont ceux de Grist BI : groupByAggregate de X et de Y, alignés par nom (bubblePoints).
    const attendus = (def, lignes = LIGNES) => {
      const jeux = def.seriesColumn
        ? data.splitBySeries(lignes, def.seriesColumn, '(vide)').map((s) => ({ name: s.name, rows: s.rows }))
        : [{ name: '', rows: lignes }];
      return jeux.map((jeu) => {
        const gx = data.groupByAggregate(jeu.rows, def.dimension, def.measure, def.aggFn);
        const gy = data.groupByAggregate(jeu.rows, def.dimension, def.measureY, def.aggFn);
        const gs = def.measureSize ? data.groupByAggregate(jeu.rows, def.dimension, def.measureSize, def.aggFnSize || def.aggFn) : null;
        return { name: jeu.name, points: data.bubblePoints(gx, gy, gs).points };
      });
    };
    const definitions = [
      nuage(), nuage({ aggFn: 'avg' }), nuage({ aggFn: 'max' }), nuage({ dimension: 'Famille' }), nuage({ measureSize: 'Marge' }), nuage({ measureSize: 'Quantite', aggFnSize: 'count' }),
      nuage({ seriesColumn: 'Famille' }), nuage({ seriesColumn: 'Famille', measureSize: 'Marge', aggFnSize: 'avg' }), nuage({ aggFn: 'count', measure: 'Prix', measureY: 'Quantite' }),
    ];
    // Comparées sur des lignes sans cellule vide : c'est la seule différence voulue avec Grist BI (une moyenne de cellules vides y vaut 0 et place le point sur l'axe ; ici le point n'existe pas, voir plus bas).
    const PLEINES = LIGNES.filter((l) => l.Marge !== null);
    for (const def of definitions) {
      const p = plan(def, source(PLEINES));
      const voulus = attendus(def, PLEINES);
      assert.deepStrictEqual(p.calcul.jeux.map((j) => j.nom), voulus.map((j) => j.name), `jeux de ${JSON.stringify(def)}`);
      p.calcul.jeux.forEach((jeu, i) => {
        const vus = jeu.points.map((pt) => [pt.dimension, pt.x, pt.y, pt.taille === undefined ? undefined : pt.taille]);
        const faits = voulus[i].points.map((pt) => [pt.dimension, pt.x, pt.y, pt.size]);
        assert.deepStrictEqual(vus, faits, `points de ${JSON.stringify(def)}`);
      });
    }

    // Un nuage simple : un jeu, des points ronds de 14 px, pas de légende, deux axes de valeurs au format de CHAQUE colonne, infobulle qui nomme les mesures.
    const simple = option(nuage());
    assert.strictEqual(simple.series.length, 1);
    assert.strictEqual(simple.series[0].type, 'scatter');
    assert.strictEqual(simple.series[0].symbolSize, 14);
    assert.strictEqual(simple.series[0].name, undefined);
    assert.deepStrictEqual(simple.series[0].data.map((d) => d.name), ['Stylo', 'Cahier', 'Table', 'Chaise', 'Lampe', '<b>Gras</b>']);
    assert.deepStrictEqual(simple.series[0].data[0].value, [5, 160], 'Stylo : somme des prix (2 + 3) et des quantités (100 + 60)');
    assert.ok(simple.series[0].data.every((d) => d.symbolSize === 14 && d.itemStyle === undefined), 'points ronds, sans bulle');
    assert.strictEqual(simple.legend, undefined);
    assert.deepStrictEqual(simple.grid, { containLabel: true, left: 8, right: 16, top: 24, bottom: 8 });
    assert.strictEqual(simple.xAxis.type, 'value');
    assert.strictEqual(simple.yAxis.type, 'value');
    assert.strictEqual(simple.tooltip.trigger, 'item');
    assert.deepStrictEqual(simple.color, data.PALETTES.standard);
    format.setColumnInfo({}, null);
    const reference = format.forTile({ aggFn: 'sum' }, 'Prix', 'fr');
    assert.strictEqual(simple.xAxis.axisLabel.formatter(1500000), reference.axis(1500000), 'graduations de X');
    assert.strictEqual(simple.yAxis.axisLabel.formatter(1500000), reference.axis(1500000), 'graduations de Y');
    const bulle = simple.tooltip.formatter({ name: '<b>Gras</b>', value: [10, -3], marker: '●' });
    assert.strictEqual(bulle, `&lt;b&gt;Gras&lt;/b&gt;<br/>Prix : ${reference.format(10)}<br/>Quantite : ${reference.format(-3)}`, 'infobulle : nom échappé, une ligne par mesure');
    assert.ok(!bulle.includes('<b>'), bulle);
    // Le format de CHAQUE axe est celui de sa colonne : devise sur X, rien sur Y.
    const devise = option(nuage({ numberFormat: { mode: 'column' } }), undefined, source(LIGNES, { colonnes: COLONNES.map((c) => (c.id === 'Prix' ? { ...c, format: { numMode: 'currency', currency: 'EUR', decimals: 2 } } : c)) }));
    assert.ok(/€|EUR/.test(devise.tooltip.formatter({ name: 'x', value: [12.5, 3] })), devise.tooltip.formatter({ name: 'x', value: [12.5, 3] }));

    // Bulles : l'AIRE suit la taille, échelle commune, plancher, taille nulle ou négative = pas de bulle.
    const bulles = option(nuage({ measureSize: 'Quantite', aggFnSize: 'sum', aggFn: 'sum', measureY: 'Marge' }));
    const tailles = attendus(nuage({ measureSize: 'Quantite', aggFnSize: 'sum', aggFn: 'sum', measureY: 'Marge' }))[0].points.map((pt) => pt.size);
    const diametresBI = data.bubbleDiameters(tailles, diametreMaximal(480, 300));
    const dessines = bulles.series[0].data;
    assert.deepStrictEqual(dessines.map((d) => d.symbolSize), diametresBI.filter((d) => d !== null), 'diamètres = ceux de Grist BI');
    assert.ok(dessines.every((d) => d.itemStyle.opacity === 0.8), 'bulles à 0,8 d\'opacité');
    assert.ok(dessines.every((d) => d.value.length === 3), 'x, y, taille');
    assert.strictEqual(tailles.filter((t) => !(t > 0)).length, 2, 'le jeu de données a une taille nulle (Lampe) et une négative (-3) : sans bulle');
    assert.strictEqual(dessines.length, tailles.length - 2, 'une taille nulle ou négative n\'est pas dessinée');
    assert.ok(!dessines.some((d) => d.name === '<b>Gras</b>' || d.name === 'Lampe'));
    const plusGrande = dessines.reduce((a, b) => (b.symbolSize > a.symbolSize ? b : a));
    assert.strictEqual(plusGrande.symbolSize, diametreMaximal(480, 300), 'la plus grande bulle prend le diamètre maximal');
    assert.strictEqual(diametreMaximal(480, 300), 54);
    assert.strictEqual(diametreMaximal(0, 0), 40, 'sans taille connue : 300 x 220');
    assert.strictEqual(diametreMaximal(2000, 2000), 56, 'au plus 56 px');
    assert.strictEqual(diametreMaximal(40, 40), 18, 'au moins 18 px');
    const petit = option(nuage({ measureSize: 'Quantite', measureY: 'Marge' }), { largeur: 200, hauteur: 120 });
    assert.strictEqual(Math.max(...petit.series[0].data.map((d) => d.symbolSize)), diametreMaximal(200, 120), 'le diamètre suit la plus petite côté du graphique');
    assert.deepStrictEqual(diametres([4, 1, 0, -2, null, 'x', 9], 30), [20, 10, null, null, null, null, 30], 'aire proportionnelle : racine carrée, plancher 6 px');
    assert.deepStrictEqual(diametres([1, 400], 30), [6, 30], 'le plancher garde une petite bulle visible');
    assert.deepStrictEqual(diametres([], 30), []);
    assert.deepStrictEqual(diametres([0, 0], 30), [null, null], 'aucune taille positive : aucune bulle');
    // L'infobulle d'une bulle nomme la 3e mesure « (taille) » dans la langue.
    const infoBulle = bulles.tooltip.formatter({ name: 'Table', value: [120, 0.2, 5] });
    assert.ok(infoBulle.includes('Quantite (taille) :'), infoBulle);
    const anglais = construireOption(plan(nuage({ measureSize: 'Quantite', measureY: 'Marge' }), source(), 'en'), { theme: THEME_CLAIR, largeur: 480, hauteur: 300, animer: true });
    assert.ok(anglais.tooltip.formatter({ name: 'Table', value: [120, 0.2, 5] }).includes('Quantite (size) :'));
    assert.ok(/–$/.test(bulles.tooltip.formatter({ name: 'x', value: [1, 2, null] })), 'une taille absente est un tiret');

    // Une couleur par valeur de la colonne : une série et une entrée de légende chacune, une échelle de bulles commune.
    const couleurs = option(nuage({ seriesColumn: 'Famille', measureSize: 'Quantite', measureY: 'Marge' }));
    assert.deepStrictEqual(couleurs.series.map((s) => s.name), ['Papeterie', 'Meuble', '(vide)']);
    assert.strictEqual(couleurs.legend.type, 'scroll');
    assert.strictEqual(couleurs.legend.top, 0);
    assert.strictEqual(couleurs.grid.top, 40);
    assert.strictEqual(option(nuage({ seriesColumn: 'Famille' }), undefined, source(LIGNES.filter((l) => l.Famille === 'Meuble'))).legend, undefined, 'une seule couleur : pas de légende');
    assert.ok(/Famille : Meuble/.test(couleurs.tooltip.formatter({ name: 'Table', seriesName: 'Meuble', marker: '●', value: [120, 0.2, 5] })), 'l\'infobulle dit la série');
    const toutes = [].concat(...couleurs.series.map((s) => s.data.map((d) => d.value[2])));
    assert.strictEqual(Math.max(...[].concat(...couleurs.series.map((s) => s.data.map((d) => d.symbolSize)))), diametreMaximal(480, 300), 'échelle commune : la plus grande bulle de TOUTES les couleurs');
    assert.ok(toutes.every((t) => t > 0));
    assert.strictEqual(option(nuage({ seriesColumn: 'Famille' }), undefined, source(LIGNES, { colonnes: COLONNES })).series[2].name, '(vide)');
    assert.strictEqual(construireOption(plan(nuage({ seriesColumn: 'Famille' }), source(), 'en'), { theme: THEME_CLAIR, largeur: 480, hauteur: 300, animer: true }).series[2].name, '(empty)');

    // « aucun » : un point par ligne, une ligne sans X ou sans Y est écartée et comptée.
    const parLigne = plan(nuage({ aggFn: 'none', measureY: 'Marge' }));
    assert.strictEqual(parLigne.calcul.jeux[0].points.length, 6, 'une ligne sans Marge n\'a pas de Y : écartée');
    assert.strictEqual(parLigne.calcul.saute, 1);
    assert.deepStrictEqual(parLigne.calcul.jeux[0].points.map((pt) => pt.rangs), [[0], [1], [2], [3], [5], [6]]);
    assert.deepStrictEqual(parLigne.calcul.jeux[0].points[0], { dimension: 'Stylo', x: 2, y: 0.4, rangs: [0] });
    assert.strictEqual(plan(nuage({ aggFn: 'none', measureSize: 'Quantite', measureY: 'Marge' })).calcul.jeux[0].points[0].taille, 100);

    // Sans valeur : jamais 0. Une moyenne de cellules vides n'est pas un point.
    const vides = [{ Produit: 'A', Prix: 1, Quantite: null }, { Produit: 'B', Prix: 2, Quantite: 5 }];
    const sansY = plan(nuage({ aggFn: 'avg' }), { lignes: vides });
    assert.deepStrictEqual(sansY.calcul.jeux[0].points.map((pt) => pt.dimension), ['B'], 'A n\'a pas de Y : écarté, pas placé à 0');
    assert.strictEqual(sansY.calcul.saute, 1);

    // Le volume : trop de points -> refus ; « aucun » est échantillonné et le dit.
    const avant = { ...SEUILS_VOLUME };
    try {
      SEUILS_VOLUME.points = 3;
      assert.deepStrictEqual(preparer(nuage(), source(), 'fr'), { ok: false, raison: 'volume', detail: 'points', nombre: 6, plafond: 3 });
      SEUILS_VOLUME.points = 20000;
      SEUILS_VOLUME.echantillon = 3;
      const echantillonne = preparer(nuage({ aggFn: 'none' }), source(), 'fr');
      assert.deepStrictEqual(echantillonne.echantillon, { sur: 7, tires: 3 }, 'l\'échantillon est DIT');
      assert.deepStrictEqual(echantillonne.ordre, [0, 3, 6]);
    } finally { Object.assign(SEUILS_VOLUME, avant); }

    // Refus à codes stables.
    const refus = (def, src = source()) => preparer(def, src, 'fr');
    assert.deepStrictEqual(refus({ type: 'scatter', dimension: 'Produit', measure: 'Prix', aggFn: 'sum' }), { ok: false, raison: 'invalide', detail: 'champ', champ: 'measureY' }, 'un nuage veut deux mesures');
    assert.deepStrictEqual(refus(nuage({ measureY: 'Absente' })), { ok: false, raison: 'colonne', colonne: 'Absente', detail: 'absente' });
    assert.deepStrictEqual(refus(nuage({ measureSize: 'Absente' })), { ok: false, raison: 'colonne', colonne: 'Absente', detail: 'absente' });
    assert.deepStrictEqual(refus(nuage({ measureSize: 'Note' })), { ok: false, raison: 'colonne', colonne: 'Note', detail: 'genre' }, 'une taille de texte n\'est pas une taille');
    assert.deepStrictEqual(refus(nuage({ measureY: 'Note' })), { ok: false, raison: 'colonne', colonne: 'Note', detail: 'genre' });
    assert.deepStrictEqual(refus(nuage({ seriesColumn: 'Absente' })), { ok: false, raison: 'colonne', colonne: 'Absente', detail: 'absente' });
    assert.strictEqual(refus(nuage({ aggFn: 'count', measureY: 'Note' })).ok, true, 'compter n\'exige pas de nombre');
    assert.strictEqual(refus(nuage({ measureMode: 'ytd' })).champ, 'measureMode');
    assert.strictEqual(refus(nuage({ stacked: true, stackPercent: true })).ok, true, 'un réglage de barres n\'a pas de sens ici : ignoré, pas refusé');
    assert.strictEqual(refus(nuage({ aggFn: 'median' })).raison, 'invalide');
    assert.deepStrictEqual(refus(nuage()).nonDessines, []);
    // Les colonnes d'une autre forme ne sont pas demandées : une `measureY` d'une ancienne tuile en barres n'est pas lue par des barres.
    assert.strictEqual(refus({ type: 'bar', dimension: 'Produit', measure: 'Prix', aggFn: 'sum', measureY: 'Absente' }).ok, true);

    console.log('OK nuage de points — points de Grist BI (9 définitions), bulles à aire proportionnelle, échelle commune, taille nulle sans bulle, couleurs et légende, « aucun » et échantillon, volume, refus');
  }

  // --- Clic, redimensionnement, Office : ce que la vue fait d'un nuage ---------------------------------------------------------------
  {
    const echarts = fauxEcharts();
    const g = m.creerGraphique({ echarts, langue: 'fr' });
    assert.ok(g.formes.includes('scatter'));
    const def = nuage({ seriesColumn: 'Famille', measureSize: 'Quantite', measureY: 'Marge' });
    const monte = g.monter(fauxElement(), { definition: def, source: source() });
    assert.strictEqual(monte.ok, true);
    const instance = echarts.journal.instances[0];
    const recus = [];
    monte.vue.surMarque((marque) => recus.push(marque));
    const serie = instance.option.series[1];
    assert.strictEqual(serie.name, 'Meuble');
    const point = serie.data[0];
    instance.handlers.click({ componentType: 'series', seriesType: 'scatter', seriesIndex: 1, seriesName: 'Meuble', name: point.name, data: point, value: point.value });
    assert.deepStrictEqual(recus.pop(), { rangs: [3], categorie: 'Table', valeur: point.value, serie: 'Meuble' }, 'la ligne du point (Table), sa catégorie et sa série');
    // Sans colonne de couleur : pas de série dans la marque ; les rangs d'un point regroupé.
    const e2 = fauxEcharts();
    const v2 = m.creerGraphique({ echarts: e2 }).monter(fauxElement(), { definition: nuage(), source: source() }).vue;
    v2.surMarque((marque) => recus.push(marque));
    const premier = e2.journal.instances[0].option.series[0].data[0];
    e2.journal.instances[0].handlers.click({ componentType: 'series', seriesIndex: 0, data: premier, value: premier.value });
    assert.deepStrictEqual(recus.pop(), { rangs: [0, 2], categorie: 'Stylo', valeur: [5, 160] }, 'Stylo = les lignes 0 et 2');
    e2.journal.instances[0].handlers.click({ componentType: 'series', seriesIndex: 5, data: { point: 99 }, value: [1, 2] });
    assert.strictEqual(recus.length, 0, 'un clic sur un point inconnu n\'est pas une marque');
    // « aucun » échantillonné : les rangs de l'échantillon redeviennent ceux de la source.
    const { SEUILS_VOLUME } = await charger('seuils.js');
    const avantSeuils = { ...SEUILS_VOLUME };
    try {
      SEUILS_VOLUME.echantillon = 3;
      const e3 = fauxEcharts();
      const v3 = m.creerGraphique({ echarts: e3 }).monter(fauxElement(), { definition: nuage({ aggFn: 'none', measureY: 'Marge' }), source: source() });
      assert.deepStrictEqual(v3.echantillon, { sur: 7, tires: 3 });
      v3.vue.surMarque((marque) => recus.push(marque));
      const dessin = e3.journal.instances[0].option.series[0].data;
      assert.strictEqual(dessin.length, 3, 'trois points tracés sur sept lignes');
      e3.journal.instances[0].handlers.click({ componentType: 'series', seriesIndex: 0, data: dessin[2], value: dessin[2].value });
      assert.deepStrictEqual(recus.pop().rangs, [6], 'le 3e point de l\'échantillon est la ligne 6 de la source');
    } finally { Object.assign(SEUILS_VOLUME, avantSeuils); }

    // Le redimensionnement : la HAUTEUR entre dans la taille des bulles (pas dans celle d'un nuage sans taille ni de barres).
    const e4 = fauxEcharts();
    const bulles = m.creerGraphique({ echarts: e4 }).monter(fauxElement(), { definition: nuage({ measureSize: 'Quantite', measureY: 'Marge' }), source: source() }).vue;
    const i4 = e4.journal.instances[0];
    const n0 = i4.options.length;
    i4.hauteur = 120;
    bulles.redimensionner();
    assert.strictEqual(i4.options.length, n0 + 1, 'une autre hauteur recalcule les diamètres des bulles');
    assert.strictEqual(Math.max(...i4.option.series[0].data.map((d) => d.symbolSize)), diametreMaximal(500, 120));
    const e5 = fauxEcharts();
    const barres = m.creerGraphique({ echarts: e5 }).monter(fauxElement(), { definition: { type: 'bar', dimension: 'Produit', measure: 'Prix', aggFn: 'sum' }, source: source() }).vue;
    const n5 = e5.journal.instances[0].options.length;
    e5.journal.instances[0].hauteur = 120;
    barres.redimensionner();
    assert.strictEqual(e5.journal.instances[0].options.length, n5, 'une barre ne dépend pas de la hauteur : rien n\'est reconstruit');

    // Office : un nuage n'a pas de modèle neutre (catégories + valeurs) ; l'image reste possible.
    assert.deepStrictEqual(g.modeleOffice(nuage(), source()), { ok: false, raison: 'image-seule' });
    assert.strictEqual(g.modeleOffice(nuage({ measureY: 'Absente' }), source()).raison, 'colonne', 'un refus du plan reste dit tel quel');
    const image = g.image(nuage({ measureSize: 'Quantite', measureY: 'Marge' }), source(), { element: fauxElement(), largeur: 400, hauteur: 200 });
    assert.strictEqual(image.ok, true);
    assert.strictEqual(Math.max(...echarts.journal.instances.at(-1).option.series[0].data.map((d) => d.symbolSize)) <= 56, true);
    console.log('OK clic — rangs de la source, catégorie, série ; un point inconnu n\'est pas une marque');
  }

  // --- Barres + courbe à double axe, Pareto ------------------------------------------------------------------------------------
  {
    const combo = (extra = {}) => ({ type: 'combo', dimension: 'Produit', measure: 'Prix', aggFn: 'sum', measureY: 'Quantite', ...extra });
    const plan = (def, src = source(), langue = 'fr') => { const p = preparer(def, src, langue); assert.strictEqual(p.ok, true, JSON.stringify(p)); return p; };
    const option = (def, src = source(), langue = 'fr') => construireOption(plan(def, src, langue), { theme: THEME_CLAIR, largeur: 480, hauteur: 300, animer: true });
    const PLEINES = LIGNES.filter((l) => l.Marge !== null);
    const nomsDe = (calcul) => calcul.categories.map((c) => String(c));

    // Les catégories, les barres et la courbe sont celles de Grist BI (comboSeries sur des groupes triés comme le rendu les trie).
    const attendu = (def, lignes) => {
      const tuile = { ...def };
      const barres = data.groupByAggregate(lignes, def.dimension, def.measure, def.aggFn);
      const triables = def.comboMode !== 'pareto';
      const groupes = triables ? data.sortGroups(barres, def.sortMode) : barres;
      const courbe = def.comboMode === 'pareto' ? null : data.groupByAggregate(lignes, def.dimension, def.measureY, def.aggFnY || def.aggFn);
      return data.comboSeries(tuile, groupes, courbe);
    };
    const definitions = [
      combo(), combo({ aggFn: 'avg', aggFnY: 'sum' }), combo({ aggFnY: 'count' }), combo({ sortMode: 'value-desc' }), combo({ sortMode: 'value-asc' }), combo({ sortMode: 'label' }),
      combo({ dimension: 'Famille' }), combo({ measureY: 'Prix', aggFnY: 'avg' }), combo({ measureY: 'Prix', aggFnY: 'max', aggFn: 'min' }),
      combo({ comboMode: 'pareto' }), combo({ comboMode: 'pareto', aggFn: 'count', measure: undefined }), combo({ comboMode: 'pareto', measure: 'Quantite' }), combo({ comboMode: 'pareto', dimension: 'Famille' }),
    ];
    for (const def of definitions) {
      const p = plan(def, source(PLEINES));
      const voulu = attendu(def, PLEINES);
      assert.deepStrictEqual(nomsDe(p.calcul), voulu.categories.map(String), `catégories de ${JSON.stringify(def)}`);
      assert.deepStrictEqual(p.calcul.bars, voulu.bars, `barres de ${JSON.stringify(def)}`);
      assert.deepStrictEqual(p.calcul.line, voulu.line, `courbe de ${JSON.stringify(def)}`);
    }

    // Une valeur calculée à la main : 50, 30, 15, 5 -> 50, 80, 95, 100 % ; le dernier point est 100 EXACTEMENT, et l'ordre est celui du plus grand au plus petit quel que soit celui des lignes.
    const lignesP = [['b', 30], ['a', 50], ['d', 5], ['c', 15]].map(([Produit, Prix], i) => ({ id: i + 1, Produit, Prix }));
    const colP = [{ id: 'id', genre: 'number' }, { id: 'Produit', genre: 'text' }, { id: 'Prix', genre: 'number' }];
    const pareto = plan(combo({ comboMode: 'pareto', measureY: undefined }), { lignes: lignesP, colonnes: colP });
    assert.deepStrictEqual(pareto.calcul.categories, ['a', 'b', 'c', 'd']);
    assert.deepStrictEqual(pareto.calcul.bars, [50, 30, 15, 5]);
    assert.deepStrictEqual(pareto.calcul.line, [50, 80, 95, 100]);
    assert.strictEqual(pareto.calcul.total, 100);
    // 0,4 + 0,2 + 0,1 : en flottants la dernière part vaut 99,99999999999999 (0,7 x 100 / 0,7000000000000001) ; le dernier point est EXACTEMENT 100, sinon « 100,0 % » s'afficherait sans l'être.
    const tiers = plan(combo({ comboMode: 'pareto', measureY: undefined }), { lignes: [{ id: 1, Produit: 'a', Prix: 0.4 }, { id: 2, Produit: 'b', Prix: 0.2 }, { id: 3, Produit: 'c', Prix: 0.1 }], colonnes: colP });
    assert.strictEqual(tiers.calcul.line[2], 100);
    assert.ok(Math.abs(tiers.calcul.line[0] - 57.142857142857146) < 1e-9 && Math.abs(tiers.calcul.line[1] - 85.71428571428571) < 1e-9);
    // Une valeur négative ou absente compte pour 0 dans le total ; un total nul ne donne jamais NaN.
    const mele = plan(combo({ comboMode: 'pareto', aggFn: 'avg', measureY: undefined }), { lignes: [{ id: 1, Produit: 'a', Prix: 10 }, { id: 2, Produit: 'b', Prix: -5 }, { id: 3, Produit: 'c', Prix: null }], colonnes: colP });
    assert.deepStrictEqual(mele.calcul.categories, ['a', 'b', 'c']);
    assert.deepStrictEqual(mele.calcul.line, [100, 100, 100]);
    assert.deepStrictEqual(mele.calcul.bars, [10, -5, null], 'la barre négative reste négative, la barre absente est un trou');
    const nul = plan(combo({ comboMode: 'pareto', measureY: undefined }), { lignes: [{ id: 1, Produit: 'a', Prix: 0 }, { id: 2, Produit: 'b', Prix: 0 }], colonnes: colP });
    assert.deepStrictEqual(nul.calcul.line, [0, 0]);
    // La courbe est alignée PAR NOM : une catégorie sans valeur pour la courbe y a un trou, jamais le chiffre de sa voisine.
    const trous = plan(combo({ aggFnY: 'avg', measureY: 'Marge' }), source());
    const parCat = Object.fromEntries(trous.calcul.categories.map((c, i) => [String(c), trous.calcul.line[i]]));
    assert.strictEqual(parCat.Chaise, null, 'Chaise n\'a aucune marge : un trou, pas 0');
    assert.strictEqual(parCat.Table, 0.2);
    // Tri par abscisse sur un axe de nombres : l'ordre des nombres, pas celui des lignes.
    const parPrix = plan(combo({ dimension: 'Prix', sortMode: 'axis' }), source());
    assert.deepStrictEqual(parPrix.calcul.categories, [2, 3, 4, 10, 25, 60, 120]);

    // L'option : deux axes de valeurs, barres à gauche et courbe à droite, chacune au format de SA colonne.
    const o = option(combo({ measure: 'Prix', aggFn: 'sum', measureY: 'Quantite', aggFnY: 'count' }));
    assert.strictEqual(o.yAxis.length, 2);
    assert.strictEqual(o.yAxis[1].position, 'right');
    assert.strictEqual(o.yAxis[1].splitLine.show, false);
    assert.deepStrictEqual(o.series.map((x) => [x.type, x.yAxisIndex, x.name]), [['bar', 0, 'Prix'], ['line', 1, 'Quantite']]);
    assert.strictEqual(o.legend.type, 'scroll');
    assert.strictEqual(o.grid.top, 40);
    assert.strictEqual(o.yAxis[1].min, undefined, 'hors Pareto l\'axe de droite n\'est pas figé');
    const formatBarres = o.series[0].tooltip.valueFormatter(1234.5);
    const formatCourbe = o.series[1].tooltip.valueFormatter(7);
    assert.ok(/^1\s?235$/.test(formatBarres), formatBarres);
    assert.strictEqual(formatCourbe, '7', 'un comptage n\'a jamais le format de la colonne (ici une devise)');
    assert.strictEqual(o.series[1].tooltip.valueFormatter(null), '–', 'un trou s\'écrit « – » dans l\'infobulle');
    assert.strictEqual(o.series[1].markLine, undefined);
    // La même colonne des deux côtés : la légende dit l'agrégat pour qu'on distingue les deux séries.
    const memeCol = option(combo({ measure: 'Prix', aggFn: 'sum', measureY: 'Prix', aggFnY: 'avg' }));
    assert.deepStrictEqual(memeCol.series.map((x) => x.name), ['Prix (Somme)', 'Prix (Moyenne)']);
    assert.deepStrictEqual(option(combo({ measure: 'Prix', aggFn: 'sum', measureY: 'Prix', aggFnY: 'avg' }), source(), 'en').series.map((x) => x.name), ['Prix (Sum)', 'Prix (Average)']);
    // Pareto : l'axe de droite va de 0 à 100 %, un repère pointillé sans étiquette marque 80 %, la courbe s'appelle « Part cumulée ».
    const op = option(combo({ comboMode: 'pareto', measureY: undefined }));
    assert.strictEqual(op.yAxis[1].min, 0);
    assert.strictEqual(op.yAxis[1].max, 100);
    assert.deepStrictEqual(op.series[1].markLine.data, [{ yAxis: 80 }]);
    assert.strictEqual(op.series[1].markLine.label.show, false);
    assert.strictEqual(op.series[1].markLine.lineStyle.type, 'dashed');
    assert.deepStrictEqual(op.series.map((x) => x.name), ['Prix', 'Part cumulée']);
    assert.strictEqual(option(combo({ comboMode: 'pareto', measureY: undefined }), source(), 'en').series[1].name, 'Cumulative share');
    assert.ok(/80/.test(op.yAxis[1].axisLabel.formatter(80)) && /%/.test(op.yAxis[1].axisLabel.formatter(80)), 'la graduation de droite est un pourcentage');
    assert.ok(/%/.test(op.series[1].tooltip.valueFormatter(66.7)));
    assert.strictEqual(op.series[1].tooltip.valueFormatter(undefined), '–');
    // Le nom d'une catégorie est une donnée de la table : dans l'axe, jamais interprété (le texte HTML n'est écrit que par l'infobulle d'ECharts).
    assert.ok(o.xAxis.data.includes('<b>Gras</b>'));

    // Refus à codes stables : « aucun » (un point par ligne) n'a pas de sens pour des barres et une courbe de mêmes catégories ; un mode de mesure change le sens ; une colonne absente.
    assert.deepStrictEqual(preparer(combo({ aggFn: 'none' }), source(), 'fr'), { ok: false, raison: 'dessin', detail: 'reglage', champ: 'aggFn' });
    assert.deepStrictEqual(preparer(combo({ aggFnY: 'none' }), source(), 'fr'), { ok: false, raison: 'dessin', detail: 'reglage', champ: 'aggFn' });
    assert.strictEqual(preparer(combo({ measureMode: 'cumulative' }), source(), 'fr').champ, 'measureMode');
    assert.strictEqual(preparer(combo({ measureY: 'Absente' }), source(), 'fr').colonne, 'Absente');
    assert.strictEqual(preparer(combo({ measureY: undefined }), source(), 'fr').champ, 'measureY', 'sans 2e mesure, hors Pareto : invalide');
    assert.strictEqual(plan(combo({ comboMode: 'pareto', measureY: 'Absente' })).ok, true, 'en Pareto la 2e mesure n\'est pas lue : une colonne absente ne refuse rien');
    assert.strictEqual(plan(combo({ aggFn: 'count', measure: undefined, aggFnY: 'count', measureY: undefined })).calcul.bars[0], 2, 'compter des lignes ne demande aucune colonne');
    const { SEUILS_VOLUME: seuils } = await charger('seuils.js');
    const avant = { ...seuils };
    try {
      seuils.categories = 3;
      const trop = preparer(combo(), source(), 'fr');
      assert.deepStrictEqual([trop.raison, trop.detail, trop.plafond], ['volume', 'categories', 3]);
    } finally { Object.assign(seuils, avant); }
    // Les colonnes demandées : la courbe est lue hors Pareto seulement.
    const dependances = (await charger('colonnes.js')).dependancesDeDefinition;
    assert.deepStrictEqual(dependances(combo()).colonnes.map((c) => c.id).sort(), ['Prix', 'Produit', 'Quantite']);

    // Le clic : les lignes de la catégorie, que l'on clique la barre ou la courbe.
    const echarts = fauxEcharts();
    const g = m.creerGraphique({ echarts, langue: 'fr' });
    assert.ok(g.formes.includes('combo'));
    const monte = g.monter(fauxElement(), { definition: combo(), source: source() });
    assert.strictEqual(monte.ok, true);
    const instance = echarts.journal.instances[0];
    const recus = [];
    monte.vue.surMarque((marque) => recus.push(marque));
    instance.handlers.click({ componentType: 'series', seriesType: 'bar', seriesIndex: 0, dataIndex: 0, name: 'Stylo', value: 160 });
    instance.handlers.click({ componentType: 'series', seriesType: 'line', seriesIndex: 1, dataIndex: 0, name: 'Stylo', value: 160 });
    assert.deepStrictEqual(recus.map((x) => [x.rangs, x.categorie]), [[[0, 2], 'Stylo'], [[0, 2], 'Stylo']]);
    // Office : pas de modèle (axe secondaire à convenir avec Publipostage+), l'image reste possible.
    assert.deepStrictEqual(g.modeleOffice(combo(), source()), { ok: false, raison: 'image-seule' });
    assert.deepStrictEqual(g.modeleOffice(combo({ comboMode: 'pareto' }), source()), { ok: false, raison: 'image-seule' });
    assert.strictEqual(g.image(combo({ comboMode: 'pareto' }), source(), { element: fauxElement(), largeur: 400, hauteur: 200 }).ok, true);
    console.log('OK barres + courbe et Pareto — comparés à js/data.js sur 13 définitions, deux axes, Pareto à la main (50/30/15/5), négatifs, total nul, trous, refus, clic');
  }

  // --- Entonnoir -----------------------------------------------------------------------------------------------------------------
  {
    const blanc = (texteLu) => texteLu.replace(/\s/g, ' '); // le français met une espace insécable avant « % »
    const entonnoir = (extra = {}) => ({ type: 'funnel', dimension: 'Produit', measure: 'Quantite', aggFn: 'sum', ...extra });
    const plan = (def, src = source(), langue = 'fr') => { const p = preparer(def, src, langue); assert.strictEqual(p.ok, true, JSON.stringify(p)); return p; };
    const option = (def, taille = { largeur: 480, hauteur: 300 }, src = source(), langue = 'fr') => construireOption(plan(def, src, langue), { theme: THEME_CLAIR, ...taille, animer: true });
    // Les étapes sont celles de Grist BI : groupByAggregate puis sortGroups quand un tri est choisi.
    for (const def of [entonnoir(), entonnoir({ sortMode: 'value-desc' }), entonnoir({ sortMode: 'value-asc' }), entonnoir({ sortMode: 'label' }), entonnoir({ dimension: 'Famille', aggFn: 'avg', measure: 'Prix' }), entonnoir({ aggFn: 'count' })]) {
      const p = plan(def);
      const voulu = data.sortGroups(data.groupByAggregate(LIGNES, def.dimension, def.measure, def.aggFn), def.sortMode);
      assert.deepStrictEqual(p.calcul.points.map((x) => [x.dimension, x.value]), voulu.map((x) => [x.dimension, x.value]), JSON.stringify(def));
    }
    // L'ordre est celui des données (un parcours : Visite, Inscription, Achat), jamais remis à plat par ECharts.
    const parcours = [['Visite', 100], ['Inscription', 40], ['Achat', 10], ['Fidélité', 12]].map(([Etape, N], i) => ({ id: i + 1, Etape, N }));
    const colonnesP = [{ id: 'id', genre: 'number' }, { id: 'Etape', genre: 'text' }, { id: 'N', genre: 'number' }];
    const o = option({ type: 'funnel', dimension: 'Etape', measure: 'N', aggFn: 'sum' }, { largeur: 480, hauteur: 300 }, { lignes: parcours, colonnes: colonnesP });
    assert.strictEqual(o.series[0].type, 'funnel');
    assert.strictEqual(o.series[0].sort, 'none');
    assert.deepStrictEqual(o.series[0].data.map((d) => d.name), ['Visite', 'Inscription', 'Achat', 'Fidélité']);
    assert.deepStrictEqual([o.series[0].width, o.series[0].minSize, o.series[0].gap, o.series[0].label.position], ['55%', '8%', 2, 'right']);
    // Le cadre est explicite et les libellés tiennent à droite : la place est celle qui reste (45 % moins le trait), jamais moins de 48 px.
    assert.strictEqual(o.series[0].label.width, Math.floor((480 - 16) * 0.45 - 22));
    assert.strictEqual(option({ type: 'funnel', dimension: 'Etape', measure: 'N', aggFn: 'sum' }, { largeur: 60, hauteur: 300 }, { lignes: parcours, colonnes: colonnesP }).series[0].label.width, 48);
    assert.strictEqual(option({ type: 'funnel', dimension: 'Etape', measure: 'N', aggFn: 'sum' }, { largeur: 0, hauteur: 0 }, { lignes: parcours, colonnes: colonnesP }).series[0].label.width, 48, 'sans taille connue, la place minimale');
    // Le libellé : nom puis valeur compacte sur deux lignes ; l'infobulle : le nom (échappé), la valeur complète et la part de la 1re étape.
    assert.strictEqual(o.series[0].label.formatter({ name: 'Inscription', value: 40 }), 'Inscription\n40');
    assert.strictEqual(blanc(o.tooltip.formatter({ name: 'Inscription', value: 40 })), 'Inscription<br/>40<br/>40 % de la 1re étape');
    const oe = option({ type: 'funnel', dimension: 'Etape', measure: 'N', aggFn: 'sum' }, undefined, { lignes: parcours, colonnes: colonnesP }, 'en');
    assert.strictEqual(blanc(oe.tooltip.formatter({ name: 'Achat', value: 10 })), 'Achat<br/>10<br/>10% of the first stage');
    assert.strictEqual(blanc(o.tooltip.formatter({ name: '<img src=x>', value: 10 })), '&lt;img src=x&gt;<br/>10<br/>10 % de la 1re étape');
    assert.strictEqual(o.tooltip.formatter({ name: 'a', value: null }), 'a<br/>', 'une étape sans valeur : pas de part inventée');
    // Une 1re étape à 0 ne donne jamais une part infinie.
    const zero = option({ type: 'funnel', dimension: 'Etape', measure: 'N', aggFn: 'sum' }, undefined, { lignes: [{ id: 1, Etape: 'a', N: 0 }, { id: 2, Etape: 'b', N: 5 }], colonnes: colonnesP });
    assert.strictEqual(blanc(zero.tooltip.formatter({ name: 'b', value: 5 })), 'b<br/>5', 'une 1re étape à 0 : le nom et la valeur, aucune part');
    // Le libellé est COMPACT (la place est comptée), l'infobulle donne la valeur complète : sur un grand nombre les deux ne s'écrivent pas pareil.
    const grand = option({ type: 'funnel', dimension: 'Etape', measure: 'N', aggFn: 'sum' }, { largeur: 480, hauteur: 300 }, { lignes: [{ id: 1, Etape: 'a', N: 1234567 }, { id: 2, Etape: 'b', N: 600000 }], colonnes: colonnesP });
    const libelle = grand.series[0].label.formatter({ name: 'a', value: 1234567 });
    const infobulle = blanc(grand.tooltip.formatter({ name: 'a', value: 1234567 }));
    assert.ok(libelle.startsWith('a\n'), libelle);
    assert.notStrictEqual(libelle.split('\n')[1], infobulle.split('<br/>')[1], 'libellé compact, infobulle complète');
    assert.ok(libelle.split('\n')[1].length < infobulle.split('<br/>')[1].length, 'le libellé est plus court que la valeur complète');
    // « aucun » : une étape par ligne, comme le camembert.
    assert.strictEqual(plan(entonnoir({ aggFn: 'none' })).calcul.points.length, LIGNES.length);
    // Le thème : étiquettes à la couleur du texte, traits entre les étapes à la couleur du fond.
    assert.strictEqual(o.series[0].label.color, THEME_CLAIR.texte);
    assert.strictEqual(o.series[0].itemStyle.borderColor, THEME_CLAIR.fond);
    // Refus et volume.
    assert.strictEqual(preparer(entonnoir({ measure: 'Absente' }), source(), 'fr').colonne, 'Absente');
    assert.strictEqual(preparer(entonnoir({ measureMode: 'ytd' }), source(), 'fr').champ, 'measureMode');
    const { SEUILS_VOLUME: seuils } = await charger('seuils.js');
    const avant = { ...seuils };
    try {
      seuils.secteurs = 2;
      const trop = preparer(entonnoir(), source(), 'fr');
      assert.deepStrictEqual([trop.raison, trop.detail, trop.plafond], ['volume', 'etapes', 2]);
    } finally { Object.assign(seuils, avant); }
    // Le clic : une étape = ses lignes ; pas de modèle Office.
    const echarts = fauxEcharts();
    const g = m.creerGraphique({ echarts, langue: 'fr' });
    assert.ok(g.formes.includes('funnel'));
    const monte = g.monter(fauxElement(), { definition: entonnoir(), source: source() });
    const recus = [];
    monte.vue.surMarque((marque) => recus.push(marque));
    echarts.journal.instances[0].handlers.click({ componentType: 'series', seriesType: 'funnel', seriesIndex: 0, dataIndex: 0, name: 'Stylo', value: 160 });
    assert.deepStrictEqual(recus.map((x) => [x.rangs, x.categorie, x.valeur]), [[[0, 2], 'Stylo', 160]]);
    assert.deepStrictEqual(g.modeleOffice(entonnoir(), source()), { ok: false, raison: 'image-seule' });
    console.log('OK entonnoir — étapes de Grist BI sur 6 définitions, ordre des données, cadre et libellés, infobulle (part de la 1re étape, échappée), thème, refus, volume, clic');
  }

  // --- Cascade --------------------------------------------------------------------------------------------------------------------
  {
    const blanc = (texteLu) => texteLu.replace(/\s/g, ' ');
    const cascade = (extra = {}) => ({ type: 'waterfall', dimension: 'Produit', measure: 'Quantite', aggFn: 'sum', ...extra });
    const plan = (def, src = source(), langue = 'fr') => { const p = preparer(def, src, langue); assert.strictEqual(p.ok, true, JSON.stringify(p)); return p; };
    const option = (def, src = source(), langue = 'fr', taille = { largeur: 480, hauteur: 300 }) => construireOption(plan(def, src, langue), { theme: THEME_CLAIR, ...taille, animer: true });
    const { marches } = await charger('serie-cascade.js');
    const etapes = (valeurs) => valeurs.map((value, i) => ({ dimension: `e${i}`, value }));
    // Cumul toujours positif : EXACTEMENT les séries de Grist BI (waterfallSeries), avec ses catégories dans l'ordre des données (jamais triées).
    for (const def of [cascade(), cascade({ measure: 'Prix' }), cascade({ aggFn: 'count' }), cascade({ dimension: 'Famille', aggFn: 'avg', measure: 'Prix' }), cascade({ sortMode: 'value-desc' })]) {
      const p = plan(def);
      const agg = data.groupByAggregate(LIGNES, def.dimension, def.measure, def.aggFn);
      assert.deepStrictEqual(p.calcul.points.map((x) => [x.dimension, x.value]), agg.map((x) => [x.dimension, x.value]), `${JSON.stringify(def)} : ni trié ni retouché`);
      const voulu = data.waterfallSeries(agg);
      const lu = marches(p.calcul.points);
      if (lu.baseBas !== null) continue; // un cumul sous zéro : voir plus bas, le dessin diffère volontairement
      assert.deepStrictEqual([lu.base, lu.hausse, lu.baisse], [voulu.base, voulu.rise, voulu.fall], JSON.stringify(def));
    }
    // À la main : +100, -30, -20, +5 (cumul 100, 70, 50, 55).
    const a = marches(etapes([100, -30, -20, 5]));
    assert.deepStrictEqual([a.base, a.hausse, a.baisse, a.final], [[0, 70, 50, 50], [100, 0, 0, 5], [0, 30, 20, 0], 55]);
    assert.deepStrictEqual([a.baseBas, a.hausseBas, a.baisseBas], [null, null, null], 'aucune série du côté négatif tant que le cumul reste positif');
    // Un cumul qui passe sous zéro : +10, -25, -5, +30 (cumul 10, -15, -20, 10), chaque marche répartie de part et d'autre de zéro.
    const b = marches(etapes([10, -25, -5, 30]));
    assert.deepStrictEqual([b.base, b.baseBas], [[0, 0, 0, 0], [0, 0, -15, 0]]);
    assert.deepStrictEqual([b.hausse, b.hausseBas], [[10, 0, 0, 10], [0, 0, 0, -20]]);
    assert.deepStrictEqual([b.baisse, b.baisseBas, b.final], [[0, 10, 0, 0], [0, -15, -5, 0], 10]);
    // Pour chaque marche, ce qui est visible couvre exactement l'intervalle [cumul avant ; cumul après], des deux côtés de zéro (côté positif : de `base` à `base + visible` ; côté négatif : de `baseBas + visibleBas` à `baseBas`).
    for (const valeurs of [[10, -25, -5, 30], [-5, -5, 20], [0, 0, 7], [3, -3, -3, 3, 8], [1.5, 2.25, -0.75]]) {
      const r = marches(etapes(valeurs));
      let cumul = 0;
      valeurs.forEach((v, i) => {
        const bas = Math.min(cumul, cumul + v);
        const haut = Math.max(cumul, cumul + v);
        const visibleHaut = (r.hausse[i] || 0) + r.baisse[i];
        const visibleBas = r.baseBas ? r.hausseBas[i] + r.baisseBas[i] : 0;
        const ou = `marche ${i} de ${JSON.stringify(valeurs)}`;
        if (visibleHaut > 0) {
          assert.ok(Math.abs(r.base[i] - Math.max(0, bas)) < 1e-9, `${ou} : bas du côté positif`);
          assert.ok(Math.abs(r.base[i] + visibleHaut - Math.max(0, haut)) < 1e-9, `${ou} : haut du côté positif`);
        } else assert.ok(haut <= 1e-9, `${ou} : rien de visible au-dessus de zéro alors que la marche y monte`);
        if (visibleBas < 0) {
          assert.ok(Math.abs(r.baseBas[i] - Math.min(0, haut)) < 1e-9, `${ou} : haut du côté négatif`);
          assert.ok(Math.abs(r.baseBas[i] + visibleBas - Math.min(0, bas)) < 1e-9, `${ou} : bas du côté négatif`);
        } else assert.ok(bas >= -1e-9, `${ou} : rien de visible sous zéro alors que la marche y descend`);
        cumul += v;
      });
    }
    // Une valeur absente est une marche sans barre (un trou), jamais un 0 dessiné ; le cumul continue.
    const vide = marches([{ dimension: 'a', value: 10 }, { dimension: 'b', value: null }, { dimension: 'c', value: -4 }]);
    assert.deepStrictEqual([vide.hausse, vide.baisse, vide.base, vide.final], [[10, null, 0], [0, 0, 4], [0, 10, 6], 6]);
    // L'option : la pile de Grist BI (base invisible, hausse verte, baisse rouge — couleurs FIXES de la palette standard), légende, une ligne d'infobulle.
    const o = option(cascade({ palette: 'okabe' }));
    assert.deepStrictEqual(o.series.map((x) => [x.name, x.type, x.stack]), [['Base (cumul)', 'bar', 'cascade'], ['Hausse', 'bar', 'cascade'], ['Baisse', 'bar', 'cascade']]);
    assert.strictEqual(o.series[0].itemStyle.color, 'transparent');
    assert.deepStrictEqual([o.series[1].itemStyle.color, o.series[2].itemStyle.color], ['#1baf7a', '#e34948'], 'ni la palette choisie ni le thème ne changent hausse et baisse');
    assert.deepStrictEqual(o.legend.data, ['Hausse', 'Baisse']);
    assert.deepStrictEqual(o.xAxis.data, plan(cascade()).calcul.points.map((x) => x.dimension));
    assert.strictEqual(o.grid.top, 40);
    // Les noms de catégorie de la table sont échappés dans l'infobulle ; une ligne : la variation signée sous la bonne légende.
    const pc = plan(cascade());
    const rangGras = pc.calcul.points.findIndex((x) => x.dimension === '<b>Gras</b>');
    const rangStylo = pc.calcul.points.findIndex((x) => x.dimension === 'Stylo');
    const info = (rang, nom, marqueur = '●') => o.tooltip.formatter([{ dataIndex: rang, seriesName: nom, marker: marqueur }]);
    assert.strictEqual(blanc(info(rangGras, 'Baisse')), '&lt;b&gt;Gras&lt;/b&gt;<br/>●Baisse : -3');
    assert.strictEqual(blanc(info(rangStylo, 'Hausse')), 'Stylo<br/>●Hausse : 160');
    assert.strictEqual(o.tooltip.formatter([{ dataIndex: 99, seriesName: 'Hausse' }]), '');
    assert.deepStrictEqual(option(cascade(), source(), 'en').legend.data, ['Increase', 'Decrease']);
    // Un cumul qui passe sous zéro ajoute les séries du côté négatif (mêmes noms, mêmes couleurs) : la baisse est dessinée EN dessous de zéro.
    const negatives = [{ id: 1, Produit: 'a', Quantite: 10 }, { id: 2, Produit: 'b', Quantite: -25 }, { id: 3, Produit: 'c', Quantite: -5 }, { id: 4, Produit: 'd', Quantite: 30 }];
    const colN = [{ id: 'id', genre: 'number' }, { id: 'Produit', genre: 'text' }, { id: 'Quantite', genre: 'number' }];
    const on = option(cascade(), { lignes: negatives, colonnes: colN });
    assert.deepStrictEqual(on.series.map((x) => x.name), ['Base (cumul)', 'Base (cumul)', 'Hausse', 'Hausse', 'Baisse', 'Baisse']);
    assert.deepStrictEqual(on.series.map((x) => x.data), [[0, 0, 0, 0], [0, 0, -15, 0], [10, 0, 0, 10], [0, 0, 0, -20], [0, 10, 0, 0], [0, -15, -5, 0]]);
    assert.deepStrictEqual(on.legend.data, ['Hausse', 'Baisse'], 'la légende ne double pas les entrées');
    // « Total » : une dernière marche de zéro au cumul final, à la couleur de la palette choisie, légende et infobulle comprises.
    const ot = option(cascade({ total: true, palette: 'okabe' }), { lignes: negatives, colonnes: colN });
    assert.deepStrictEqual(ot.xAxis.data, ['a', 'b', 'c', 'd', 'Total']);
    assert.deepStrictEqual(ot.legend.data, ['Hausse', 'Baisse', 'Total']);
    const serieTotal = ot.series[ot.series.length - 1];
    assert.deepStrictEqual([serieTotal.name, serieTotal.stack, serieTotal.itemStyle.color, serieTotal.data], ['Total', 'cascade', '#0072b2', [null, null, null, null, 10]]);
    assert.strictEqual(blanc(ot.tooltip.formatter([{ dataIndex: 4, seriesName: 'Total', marker: '●' }])), 'Total<br/>●Total : 10');
    assert.strictEqual(option(cascade({ total: false })).series.length, 3, 'sans total : la pile de Grist BI');
    assert.strictEqual(option(cascade({ total: true, aggFn: 'sum' })).series.length, 4);
    // « aucun » : une marche par ligne, dans l'ordre des lignes.
    assert.deepStrictEqual(plan(cascade({ aggFn: 'none' })).calcul.points.map((x) => x.value), LIGNES.map((l) => l.Quantite));
    // Refus : ce qui change le sens (cumul sur l'année) n'est pas dessiné ; colonne absente.
    assert.strictEqual(preparer(cascade({ measureMode: 'ytd' }), source(), 'fr').champ, 'measureMode');
    assert.strictEqual(preparer(cascade({ measure: 'Absente' }), source(), 'fr').colonne, 'Absente');
    const { SEUILS_VOLUME: seuils } = await charger('seuils.js');
    const avant = { ...seuils };
    try {
      seuils.categories = 2;
      const trop = preparer(cascade(), source(), 'fr');
      assert.deepStrictEqual([trop.raison, trop.detail, trop.plafond], ['volume', 'categories', 2]);
    } finally { Object.assign(seuils, avant); }
    // Le clic : la marche dit ses lignes et sa variation SIGNÉE (pas la hauteur de la barre) ; la marche Total : toutes les lignes et le cumul final.
    const echarts = fauxEcharts();
    const g = m.creerGraphique({ echarts, langue: 'fr' });
    assert.ok(g.formes.includes('waterfall'));
    const monte = g.monter(fauxElement(), { definition: cascade({ total: true }), source: source() });
    const recus = [];
    monte.vue.surMarque((marque) => recus.push(marque));
    const clic = (dataIndex, seriesIndex = 2, value = 0) => echarts.journal.instances[0].handlers.click({ componentType: 'series', seriesType: 'bar', seriesIndex, dataIndex, name: 'x', value });
    clic(rangStylo, 1, 160);
    clic(rangGras, 2, 3);
    clic(pc.calcul.points.length, 3, 214);
    clic(99);
    assert.deepStrictEqual(recus.map((x) => [x.rangs, x.categorie, x.valeur]), [
      [[0, 2], 'Stylo', 160],
      [[6], '<b>Gras</b>', -3],
      [[0, 1, 2, 3, 4, 5, 6], 'Total', 214],
    ]);
    assert.deepStrictEqual(g.modeleOffice(cascade(), source()), { ok: false, raison: 'image-seule' });
    console.log('OK cascade — séries de Grist BI sur 5 définitions, marches calculées à la main, cumul sous zéro réparti de part et d\'autre, total, infobulle (échappée), refus, volume, clic');
  }

  console.log('\nTous les essais des formes du module graphique sont passés.');
})().catch((e) => { console.error(e); process.exit(1); });
