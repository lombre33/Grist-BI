/*
 * Essais des FORMES ajoutées au dessin du module graphique commun (copie de travail js/graphique/ depuis la consigne GFS 045 ; kit/js/graphique/ avant), une section par forme, sans navigateur (faux ECharts de dev-tests/lib/graphique-faux.js) ; la comparaison pixel à pixel
 * avec le dessin de Grist BI est dans dev-tests/test-graphique-navigateur.js. Le premier lot (barres, courbe, aire, secteurs) est dans dev-tests/test-graphique-dessin.js.
 *  - nuage de points et bulles : les points sont ceux de js/data.js (`groupByAggregate`, `splitBySeries`, `bubblePoints`) sur plusieurs définitions, l'aire d'une bulle suit la taille (`bubbleDiameters`),
 *    une taille nulle n'est pas une bulle, une couleur = une série et une entrée de légende, « aucun » = un point par ligne (échantillon dit), le clic rend les rangs de la source, le redimensionnement
 *    recalcule les diamètres, pas de modèle Office (`image-seule`), refus à codes stables (colonne de mesure absente ou de texte, trop de points).
 *  - barres + courbe à double axe et Pareto (`combo`) : les catégories, les barres et la courbe sont celles de js/data.js (`groupByAggregate`, `sortGroups`, `comboSeries`, `paretoSeries`), la courbe est
 *    alignée sur les barres PAR NOM (une catégorie sans valeur est un trou), deux axes (celui de droite fixe de 0 à 100 % en Pareto, avec le repère à 80 %), chaque série au format de SA colonne, la part
 *    cumulée tombe sur 100 exactement, « aucun » est refusé, pas de modèle Office (`image-seule`), le clic rend les lignes de la catégorie quelle que soit la série.
 *  - entonnoir (`funnel`) : le même agrégat que le camembert, l'ordre des étapes est celui des données (ou du tri choisi), jamais celui d'ECharts ; libellés à droite sur deux lignes, infobulle avec la part de la 1re
 *    étape (noms échappés), traits entre les étapes aux couleurs du thème, pas de modèle Office.
 *  - histogramme (`histogram`) : les classes, leur pas, leur total et leurs lignes sont celles de js/data.js (`histogramBins`, `histogramFilter`) sur dix jeux de données et treize nombres de classes voulus ; libellés d'échelle
 *    entière (jamais « 2 010 »), comptage sans le format de la colonne, pluriel de la langue, refus `vide` quand aucune valeur n'est numérique, clic avec la plage à poser en filtre, modèle Office.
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
      assert.deepStrictEqual([lu.base, lu.hausse, lu.baisse], [voulu.base, voulu.rise, voulu.fall], JSON.stringify(def));
      assert.strictEqual(lu.baseBas === null, voulu.below === null, `${JSON.stringify(def)} : le côté négatif n'existe que si le cumul passe sous zéro`);
    }
    // Un cumul qui passe sous zéro : les MÊMES séries que Grist BI, des deux côtés de zéro (depuis la correction du bug réel n°70, il n'y a plus de différence voulue).
    for (const valeurs of [[10, -25, -5, 30], [-5, -5, 20], [0, 0, 7], [3, -3, -3, 3, 8], [1.5, 2.25, -0.75], [-10], [4, -9, 5], [-1, 1, -1, 1]]) {
      const lu = marches(etapes(valeurs));
      const voulu = data.waterfallSeries(etapes(valeurs));
      assert.deepStrictEqual([lu.base, lu.hausse, lu.baisse], [voulu.base, voulu.rise, voulu.fall], JSON.stringify(valeurs));
      assert.deepStrictEqual(lu.baseBas === null ? null : [lu.baseBas, lu.hausseBas, lu.baisseBas], voulu.below && [voulu.below.base, voulu.below.rise, voulu.below.fall], `${JSON.stringify(valeurs)} : côté négatif`);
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

  // --- Histogramme -----------------------------------------------------------------------------------------------------------------
  {
    const blanc = (texteLu) => texteLu.replace(/\s/g, ' ');
    const histo = (extra = {}) => ({ type: 'histogram', measure: 'Prix', ...extra });
    const plan = (def, src = source(), langue = 'fr') => { const p = preparer(def, src, langue); assert.strictEqual(p.ok, true, JSON.stringify(p)); return p; };
    const option = (def, src = source(), langue = 'fr', taille = { largeur: 480, hauteur: 300 }) => construireOption(plan(def, src, langue), { theme: THEME_CLAIR, ...taille, animer: true });
    const { calculerHistogramme, pasRond, nombreDeCellule, rangsDeLaClasse } = await charger('serie-histogramme.js');
    const lignesDe = (valeurs, colonne = 'Prix') => valeurs.map((v, i) => ({ id: i + 1, [colonne]: v }));
    let rang = 12345;
    const alea = () => { rang = (rang * 1103515245 + 12345) % 2147483648; return rang / 2147483648; };
    const jeux = {
      annees: Array.from({ length: 200 }, (_, i) => 1990 + ((i * 7) % 35)),
      decimales: Array.from({ length: 60 }, (_, i) => Math.round((0.1 + i * 0.05) * 100) / 100).concat([0.1 + 0.2, 0.3, 0.30000000000000004]),
      une_valeur: [7, 7, 7, 7],
      deux_valeurs: [3, 9],
      negatives: Array.from({ length: 101 }, (_, i) => i - 50),
      sales: [5, 12, null, '', true, false, 'abc', '12', 30n, NaN, Infinity, 7.5, undefined, 44, 'x1', 18],
      grands: Array.from({ length: 80 }, (_, i) => 1e6 + i * 98765),
      minuscules: Array.from({ length: 40 }, (_, i) => 0.0001 + i * 0.00002),
      hasard: Array.from({ length: 500 }, () => Math.round(alea() * 1000) / 10),
      entiers_serres: Array.from({ length: 50 }, (_, i) => i % 4),
    };
    // Les classes sont EXACTEMENT celles de Grist BI (histogramBins) : bornes, comptes, pas, total, valeurs laissées de côté ; avec un nombre de classes demandé ou non.
    let compares = 0;
    for (const [nom, valeurs] of Object.entries(jeux)) {
      for (const demande of [undefined, 2, 5, 7, 20, 60, 100, 'abc', 1, 0, '8', 3.6, -4]) {
        const lignes = lignesDe(valeurs);
        const attendu = data.histogramBins(lignes, lignes, 'Prix', demande);
        const lu = calculerHistogramme({ measure: 'Prix', bins: demande }, lignes);
        // Mêmes classes, au bit près : depuis la correction du bug réel n°71, Grist BI étend lui aussi la dernière classe au maximum des données.
        assert.strictEqual(lu.classes.length, attendu.bins.length, `${nom} bins=${String(demande)} : le nombre de classes`);
        lu.classes.forEach((c, i) => assert.deepStrictEqual(c, attendu.bins[i], `${nom} bins=${String(demande)} classe ${i}`));
        assert.deepStrictEqual([lu.pas, lu.total, lu.ignorees], [attendu.step, attendu.total, attendu.ignored], `${nom} bins=${String(demande)} : pas, total, ignorées`);
        compares += 1;
        // Les lignes d'une classe sont celles que son filtre de plage retient, et leur nombre est son compte.
        lu.classes.forEach((classe, i) => {
          const filtre = data.histogramFilter(classe);
          // (Depuis le bug réel n°71, le filtre de plage de Grist BI ne laisse plus passer un booléen non plus : on compare au filtre seul, sans garde.)
          const voulues = lignes.map((l, r) => (data.matchesFilter(l.Prix, filtre) ? r : -1)).filter((r) => r >= 0);
          assert.deepStrictEqual(rangsDeLaClasse(lignes, 'Prix', classe), voulues, `${nom} classe ${i} : mêmes lignes que le filtre de plage`);
          assert.strictEqual(voulues.length, classe.count, `${nom} classe ${i} : compte = lignes`);
        });
      }
    }
    // Propriété : sur 300 jeux au hasard (décimales, entiers, négatifs, échelles minuscules et énormes), les comptes ne perdent aucune ligne, et les lignes de chaque classe sont exactement son compte.
    for (let essai = 0; essai < 300; essai += 1) {
      const echelle = [1e-4, 1, 1, 10, 1e6][essai % 5];
      const decimales = [0, 2, 4, 7][essai % 4];
      const brutes = Array.from({ length: 5 + Math.floor(alea() * 80) }, () => Math.round((alea() - 0.3) * 1000 * echelle * Math.pow(10, decimales)) / Math.pow(10, decimales));
      const lignes = lignesDe(brutes);
      const lu = calculerHistogramme({ measure: 'Prix', bins: [undefined, 3, 12, 60][essai % 4] }, lignes);
      assert.strictEqual(lu.classes.reduce((a, c) => a + c.count, 0), brutes.length, `essai ${essai} : aucune ligne perdue`);
      const vues = new Set();
      lu.classes.forEach((classe, i) => {
        const rangs = rangsDeLaClasse(lignes, 'Prix', classe);
        assert.strictEqual(rangs.length, classe.count, `essai ${essai} classe ${i} : compte = lignes (${JSON.stringify(classe)})`);
        rangs.forEach((r) => { assert.ok(!vues.has(r), `essai ${essai} : la ligne ${r} est dans deux classes`); vues.add(r); });
      });
      assert.strictEqual(vues.size, brutes.length, `essai ${essai} : toute ligne est dans une classe`);
    }
    // Le bruit de flottant du maximum (0,0001 + 39 x 0,00002 = 0,0008800000000000001) ne fait pas sortir une ligne de sa classe : la dernière borne englobe le maximum.
    const bruit = lignesDe(jeux.minuscules);
    const classeFinale = calculerHistogramme({ measure: 'Prix', bins: 60 }, bruit).classes.slice(-1)[0];
    assert.ok(classeFinale.hi >= Math.max(...jeux.minuscules) && rangsDeLaClasse(bruit, 'Prix', classeFinale).length === classeFinale.count);
    // Le pas rond de Grist BI.
    for (const brut of [0, -1, NaN, Infinity, 0.0003, 0.07, 1, 1.4, 1.5, 2.9, 3, 6.9, 7, 13, 250, 8e5]) assert.strictEqual(pasRond(brut), data.niceStep(brut), `pas rond de ${brut}`);
    // À la main : 1 à 10, quatre classes voulues -> pas de 2 : [0 ; 2[, [2 ; 4[, [4 ; 6[, [6 ; 8[, [8 ; 10] (la dernière fermée, le maximum y entre).
    const dix = calculerHistogramme({ measure: 'Prix', bins: 4 }, lignesDe([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
    assert.deepStrictEqual(dix.classes.map((c) => [c.lo, c.hi, c.count, c.last]), [[0, 2, 1, false], [2, 4, 2, false], [4, 6, 2, false], [6, 8, 2, false], [8, 10, 3, true]]);
    // Une valeur pile sur une borne est dans la classe qui COMMENCE par elle, jamais dans les deux ; sauf le maximum.
    assert.deepStrictEqual(calculerHistogramme({ measure: 'Prix', bins: 2 }, lignesDe([0, 5, 10])).classes.map((c) => c.count), [1, 2]);
    // Des entiers : jamais de classe plus étroite que 1 ; une seule valeur distincte : une seule classe fermée.
    assert.ok(calculerHistogramme({ measure: 'Prix', bins: 60 }, lignesDe([1, 2, 3, 4])).classes.every((c) => c.hi - c.lo >= 1));
    assert.deepStrictEqual(calculerHistogramme({ measure: 'Prix' }, lignesDe([7, 7, 7])).classes, [{ lo: 7, hi: 7, count: 3, last: true }]);
    // Ce qui n'est pas un nombre est laissé de côté et compté, jamais lu comme 0 (un texte d'espaces non plus : une différence voulue avec Grist BI, qui le lit 0).
    for (const rien of [null, undefined, '', ' ', '  ', true, false, 'abc', NaN, Infinity, -Infinity, {}, '1,5x']) assert.strictEqual(nombreDeCellule(rien), null, String(rien));
    for (const [cellule, voulu] of [[12, 12], ['12', 12], [' 12 ', 12], [7n, 7], [0, 0], ['0', 0], [-3.5, -3.5], ['1e3', 1000]]) assert.strictEqual(nombreDeCellule(cellule), voulu, String(cellule));
    const sale = calculerHistogramme({ measure: 'Prix' }, lignesDe([1, 2, ' ', null, 'abc', 3]));
    assert.deepStrictEqual([sale.total, sale.ignorees], [3, 3]);
    assert.strictEqual(sale.classes.reduce((a, c) => a + c.count, 0), 3);
    // Aucune valeur numérique : pas de classe.
    assert.deepStrictEqual(calculerHistogramme({ measure: 'Prix' }, lignesDe(['a', null, ''])).classes, []);

    // L'option : une barre par classe, classes contiguës, libellés « bas – haut », comptes en entiers, palette choisie.
    const lignesAnnees = lignesDe(jeux.annees, 'Annee');
    const srcAnnees = { lignes: lignesAnnees, colonnes: [{ id: 'id', genre: 'number' }, { id: 'Annee', genre: 'number' }], reglages: { locale: 'fr-FR', currency: 'EUR' } };
    const defAnnees = histo({ measure: 'Annee', palette: 'okabe' });
    const pa = plan(defAnnees, srcAnnees);
    const oa = construireOption(pa, { theme: THEME_CLAIR, largeur: 480, hauteur: 300, animer: true });
    const attenduAnnees = data.histogramBins(lignesAnnees, lignesAnnees, 'Annee', undefined);
    const echelleBI = format.forTile({ aggFn: undefined }, 'Annee', 'fr').forScale(attenduAnnees.bins[0].lo, attenduAnnees.bins[attenduAnnees.bins.length - 1].hi);
    const courtBI = (b) => (b.lo === b.hi ? echelleBI.axis(b.lo) : `${echelleBI.axis(b.lo)} – ${echelleBI.axis(b.hi)}`);
    assert.deepStrictEqual(oa.xAxis.data, attenduAnnees.bins.map(courtBI), 'libellés comme Grist BI');
    assert.ok(oa.xAxis.data.every((l) => /^\d{4} – \d{4}$/.test(l)), `des années en toutes lettres, jamais « 2,01 k » ni « 2 010 » : ${oa.xAxis.data.join(' | ')}`);
    assert.deepStrictEqual([oa.xAxis.axisLabel.width, oa.xAxis.axisLabel.interval, oa.xAxis.axisLabel.overflow], [84, 'auto', 'truncate'], 'largeur de libellé fixée : l\'habillage ne la tronque pas à la largeur d\'une barre');
    assert.deepStrictEqual([oa.yAxis.type, oa.yAxis.minInterval], ['value', 1]);
    const comptageBI = format.forTile({ aggFn: 'count' }, 'Annee', 'fr');
    assert.strictEqual(oa.yAxis.axisLabel.formatter(1234567), comptageBI.axis(1234567));
    assert.deepStrictEqual(oa.series.map((x) => [x.type, x.barCategoryGap, x.data]), [['bar', '8%', attenduAnnees.bins.map((b) => b.count)]]);
    assert.deepStrictEqual(oa.color, data.PALETTES.okabe);
    assert.strictEqual(oa.grid.containLabel, true);
    // L'infobulle : la classe en entier, le comptage au pluriel de la langue, la part du total.
    const total = attenduAnnees.total;
    const partBI = (n) => format.forTile({ aggFn: undefined }, 'Annee', 'fr').percent((n * 100) / total);
    const classe0 = attenduAnnees.bins[0];
    assert.strictEqual(blanc(oa.tooltip.formatter([{ dataIndex: 0 }])), blanc(`${echelleBI.format(classe0.lo)} – ${echelleBI.format(classe0.hi)}<br/>${comptageBI.format(classe0.count)} ${classe0.count <= 1 ? 'ligne' : 'lignes'} (${partBI(classe0.count)})`));
    assert.strictEqual(oa.tooltip.formatter([{ dataIndex: 999 }]), '', 'une classe qui n\'existe pas');
    assert.deepStrictEqual(oa.tooltip.axisPointer, { type: 'shadow' });
    // Le pluriel suit la règle de la langue : en français 0 et 1 sont au singulier, en anglais seul 1.
    const { ecrireLignes } = await charger('option-histogramme.js');
    const compte = plan(histo(), source()).formateurs[0];
    assert.deepStrictEqual([0, 1, 2, 1234].map((n) => blanc(ecrireLignes(n, compte, 'fr'))), ['0 ligne', '1 ligne', '2 lignes', '1 234 lignes']);
    assert.deepStrictEqual([0, 1, 2].map((n) => ecrireLignes(n, compte, 'en')), ['0 rows', '1 row', '2 rows']);
    // Un comptage n'a jamais le format de la colonne (la devise de « Prix » ne s'écrit pas sur « 12 lignes »), les bornes l'ont.
    const srcDevise = source(LIGNES, { colonnes: COLONNES.map((c) => (c.id === 'Prix' ? { ...c, format: { numMode: 'currency', currency: 'EUR', decimals: 2 } } : c)) });
    const pd = plan(histo({ numberFormat: { mode: 'column' } }), srcDevise);
    assert.ok(!/€/.test(blanc(pd.formateurs[0].format(12))), 'un comptage sans devise');
    assert.ok(/€/.test(pd.formateurs[1].format(12)), 'une borne avec la devise de la colonne');
    // Une colonne en euros : les BORNES de classes ont la devise, le comptage de l'infobulle non (« 1 ligne », jamais « 1,00 € ligne »).
    const lignesEuros = lignesDe([0.25, 0.5, 0.75, 1, 1.25, 1.5, 0.3, 0.9]);
    const srcEuros = { lignes: lignesEuros, colonnes: [{ id: 'id', genre: 'number' }, { id: 'Prix', genre: 'number', format: { numMode: 'currency', currency: 'EUR', decimals: 2 } }], reglages: { locale: 'fr-FR', currency: 'EUR' } };
    const oe = option(histo({ numberFormat: { mode: 'column' }, bins: 5 }), srcEuros);
    const infoEuros = blanc(oe.tooltip.formatter([{ dataIndex: 0 }]));
    assert.ok(/^0,\d\d € – 0,\d\d €<br\/>\d+ lignes? \(/.test(infoEuros), `bornes en euros, comptage sans devise : ${infoEuros}`);
    // Une classe unique (une seule valeur) : un seul libellé, la valeur ; la tuile ne casse pas avec une colonne constante.
    const ou = option(histo(), source(lignesDe([7, 7, 7]), { colonnes: [{ id: 'id', genre: 'number' }, { id: 'Prix', genre: 'number' }] }));
    assert.deepStrictEqual([ou.xAxis.data, ou.series[0].data], [['7'], [3]]);
    // La définition n'a ni dimension ni agrégat : sans dimension elle se dessine, avec (une tuile d'avant) la dimension est ignorée.
    assert.strictEqual(preparer({ type: 'histogram', measure: 'Prix' }, source(), 'fr').ok, true);
    assert.strictEqual(preparer({ type: 'histogram', measure: 'Prix', dimension: 'Produit', aggFn: 'sum' }, source(), 'fr').ok, true);
    assert.strictEqual(preparer({ type: 'histogram' }, source(), 'fr').champ, 'measure', 'la colonne mesurée est obligatoire');
    // Refus : aucune valeur numérique (vide, avec la raison), colonne absente, colonne de texte, cumul sur l'année (sens différent).
    const nul = preparer(histo(), source(lignesDe([null, '', 'abc'])), 'fr');
    assert.deepStrictEqual([nul.ok, nul.raison, nul.detail], [false, 'vide', 'valeurs']);
    assert.strictEqual(preparer(histo({ measure: 'Absente' }), source(), 'fr').colonne, 'Absente');
    const texteRefus = preparer(histo({ measure: 'Produit' }), source(), 'fr');
    assert.deepStrictEqual([texteRefus.raison, texteRefus.detail], ['colonne', 'genre']);
    assert.strictEqual(preparer(histo({ measureMode: 'ytd' }), source(), 'fr').champ, 'measureMode');
    // Jamais de volume : une seule passe sur les lignes, au plus 60 classes quel que soit le nombre de lignes.
    const gros = lignesDe(Array.from({ length: 300000 }, (_, i) => (i * 37) % 10007));
    const debut = Date.now();
    const pg = plan(histo(), source(gros, { colonnes: [{ id: 'id', genre: 'number' }, { id: 'Prix', genre: 'number' }] }));
    assert.ok(Date.now() - debut < 2000, `300 000 lignes : ${Date.now() - debut} ms`);
    assert.ok(pg.calcul.classes.length <= 60);
    // Le clic : les lignes de la classe (rangs de la source), son libellé complet, son compte et la plage à poser en filtre (borne haute exclue sauf la dernière classe).
    const echarts = fauxEcharts();
    const g = m.creerGraphique({ echarts, langue: 'fr' });
    assert.ok(g.formes.includes('histogram'));
    const lignesDix = lignesDe([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    const monte = g.monter(fauxElement(), { definition: histo({ bins: 4 }), source: source(lignesDix, { colonnes: [{ id: 'id', genre: 'number' }, { id: 'Prix', genre: 'number' }] }) });
    assert.strictEqual(monte.ok, true, JSON.stringify(monte));
    const recus = [];
    monte.vue.surMarque((marque) => recus.push(marque));
    const clic = (dataIndex) => echarts.journal.instances[0].handlers.click({ componentType: 'series', seriesType: 'bar', seriesIndex: 0, dataIndex, name: 'x', value: 0 });
    clic(1);
    clic(4);
    clic(99);
    assert.deepStrictEqual(recus.map((x) => [x.rangs, x.categorie, x.valeur, x.plage]), [
      [[1, 2], '2 – 4', 2, { min: 2, max: 4, maxExclusif: true }],
      [[7, 8, 9], '8 – 10', 3, { min: 8, max: 10, maxExclusif: false }],
    ]);
    // Le modèle Office : une série « Lignes » sous les libellés des classes, la couleur de la palette.
    const off = g.modeleOffice(histo({ bins: 4, title: 'Prix' }), { ...source(lignesDix, { colonnes: [{ id: 'id', genre: 'number' }, { id: 'Prix', genre: 'number' }] }) });
    assert.deepStrictEqual(off.modele, { type: 'bar', categories: ['0 – 2', '2 – 4', '4 – 6', '6 – 8', '8 – 10'], series: [{ nom: 'Lignes', valeurs: [1, 2, 2, 2, 3], couleur: '#2a78d6' }], titre: 'Prix' });
    assert.strictEqual(g.modeleOffice(histo({ bins: 4 }), source(lignesDix), { langue: 'en' }).modele.series[0].nom, 'Rows');
    console.log(`OK histogramme — ${compares} calculs comparés à js/data.js (classes, pas, total, ignorées, lignes de chaque classe), calculs à la main, valeurs sales, libellés d'échelle entière, infobulle au pluriel de la langue, comptage sans devise, refus (vide, colonne, genre), 300 000 lignes, clic avec sa plage, modèle Office`);
  }

  // --- Radar -----------------------------------------------------------------------------------------------------------------------
  {
    const blanc = (texteLu) => texteLu.replace(/\s/g, ' ');
    const NOTES = [
      { id: 1, Eleve: 'Ana', Annee: 2023, Matiere: 'Maths', Note: 12, Oral: 14, Ecrit: 10, Projet: 8 },
      { id: 2, Eleve: 'Ana', Annee: 2023, Matiere: 'Français', Note: 15, Oral: 16, Ecrit: 13, Projet: 12 },
      { id: 3, Eleve: 'Ana', Annee: 2024, Matiere: 'Histoire', Note: 9, Oral: 11, Ecrit: 7, Projet: 12 },
      { id: 4, Eleve: 'Bob', Annee: 2024, Matiere: 'Maths', Note: 18, Oral: 12, Ecrit: 19, Projet: 15 },
      { id: 5, Eleve: 'Bob', Annee: 2024, Matiere: 'Français', Note: 6, Oral: 8, Ecrit: 5, Projet: 9 },
      { id: 6, Eleve: 'Cléo', Annee: 2023, Matiere: 'Maths', Note: 10, Oral: 10, Ecrit: 11, Projet: 10 },
      { id: 7, Eleve: 'Cléo', Annee: 2023, Matiere: 'Sport', Note: 17, Oral: 15, Ecrit: 14, Projet: 16 },
    ];
    const COL = [
      { id: 'id', genre: 'number' }, { id: 'Eleve', genre: 'text' }, { id: 'Annee', genre: 'number' }, { id: 'Matiere', genre: 'text' },
      { id: 'Note', genre: 'number' }, { id: 'Oral', genre: 'number' }, { id: 'Ecrit', genre: 'number' }, { id: 'Projet', genre: 'number' },
    ];
    const src = (lignes = NOTES, extra = {}) => ({ lignes, colonnes: COL, reglages: { locale: 'fr-FR', currency: 'EUR' }, ...extra });
    const dim = (extra = {}) => ({ type: 'radar', dimension: 'Matiere', measure: 'Note', aggFn: 'avg', ...extra });
    const cols = (extra = {}) => ({ type: 'radar', radarAxisMode: 'columns', radarAxes: ['Oral', 'Ecrit', 'Projet'], ...extra });
    const plan = (def, s = src(), langue = 'fr') => { const p = preparer(def, s, langue); assert.strictEqual(p.ok, true, JSON.stringify(p)); return p; };
    const option = (def, s = src(), langue = 'fr', taille = { largeur: 480, hauteur: 300 }, mesurer) => construireOption(plan(def, s, langue), { theme: THEME_CLAIR, ...taille, mesurer, animer: true });
    const { calculerRadar, rangsDeLEntite } = await charger('serie-radar.js');
    const { dispositionRadar, placeDuNomDAxe, nomTronque } = await charger('geometrie-radar.js');
    const { optionRadar } = await charger('option-radar.js');
    const { estimerTexte, mesureur } = await charger('mesure.js');

    // Ce que dessine Grist BI (la branche `radar` de renderChart) pour la même tuile, à partir de js/data.js : axes, polygones (un axe que l'entité n'a pas vaut 0 chez lui), échelle commune.
    const biRadar = (def, lignes = NOTES) => {
      const colonnes = def.radarAxisMode === 'columns';
      const sommet = colonnes ? (def.radarAxes || []).filter(Boolean) : null;
      const groupe = colonnes ? null : data.groupByAggregate(lignes, def.dimension, def.measure, def.aggFn);
      const axes = colonnes ? sommet : groupe.map((d) => String(d.dimension));
      const valeursDuGroupe = colonnes ? sommet.map((c) => data.aggregateSingle(lignes, c, 'avg')) : groupe.map((d) => d.value);
      const lignesEntite = def.radarEntityColumn && def.radarEntityValue ? lignes.filter((l) => data.sameValue(l[def.radarEntityColumn], def.radarEntityValue)) : null;
      const avecEntite = !!(lignesEntite && lignesEntite.length);
      const nomDuGroupe = colonnes ? (avecEntite ? 'Moyenne du groupe' : def.title) : def.measure;
      let series = [{ name: nomDuGroupe, value: valeursDuGroupe }];
      if (avecEntite) {
        let valeursEntite;
        if (colonnes) valeursEntite = sommet.map((c) => data.aggregateSingle(lignesEntite, c, 'avg'));
        else {
          const parNom = new Map(data.groupByAggregate(lignesEntite, def.dimension, def.measure, def.aggFn).map((d) => [String(d.dimension), d.value]));
          valeursEntite = axes.map((n) => (parNom.has(n) ? parNom.get(n) : 0));
        }
        const entite = { name: String(def.radarEntityValue), value: valeursEntite };
        series = def.radarCompareAverage ? [entite, series[0]] : [entite];
      }
      const toutes = series.reduce((a, s) => a.concat(s.value), []);
      return { axes, series, max: Math.max(0, ...toutes), min: Math.min(0, ...toutes) };
    };
    const lu = (def, s = src()) => {
      const c = plan(def, s).calcul;
      return { axes: c.axes, series: c.series.map((x) => ({ name: x.nom, value: x.valeurs.map((v) => (v === null ? 0 : v)) })), max: c.max, min: c.min };
    };

    // --- Axes, polygones et échelle : les mêmes que ceux de Grist BI, dans les deux modes, avec et sans entité, avec et sans comparaison.
    const entites = [
      {},
      { radarEntityColumn: 'Eleve', radarEntityValue: 'Ana' },
      { radarEntityColumn: 'Eleve', radarEntityValue: 'Bob', radarCompareAverage: true },
      { radarEntityColumn: 'Eleve', radarEntityValue: 'Cléo', radarCompareAverage: true },
      { radarEntityColumn: 'Annee', radarEntityValue: '2024', radarCompareAverage: true },
      { radarEntityColumn: 'Annee', radarEntityValue: '2023' },
      { radarEntityColumn: 'Eleve', radarEntityValue: 'Zoé', radarCompareAverage: true },
      { radarEntityColumn: 'Eleve', radarCompareAverage: true },
      { radarEntityValue: 'Ana', radarCompareAverage: true },
    ];
    let compares = 0;
    for (const agregat of ['sum', 'avg', 'count', 'min', 'max']) {
      for (const e of entites) {
        const d = dim({ aggFn: agregat, ...e });
        assert.deepStrictEqual(lu(d), biRadar(d), `dimension ${agregat} ${JSON.stringify(e)}`);
        compares += 1;
      }
    }
    for (const e of entites) {
      for (const titre of [{}, { title: 'Compétences' }]) {
        const d = cols({ ...e, ...titre });
        // Sans titre, le polygone du groupe s'appelle « Moyenne du groupe » (Grist BI écrit le titre automatique de la tuile, que le module ne connaît pas).
        const attendu = biRadar({ title: 'Moyenne du groupe', ...d, ...titre });
        const obtenu = lu(d);
        assert.deepStrictEqual(obtenu, attendu, `colonnes ${JSON.stringify(e)} ${JSON.stringify(titre)}`);
        compares += 1;
      }
    }
    // Valeurs négatives ou nulles : l'échelle inclut toujours 0 (de part et d'autre), et un graphique de zéros garde un maximum de 1 (jamais un axe d'étendue nulle).
    const NEG = NOTES.map((l) => ({ ...l, Note: -l.Note, Oral: -l.Oral }));
    for (const agregat of ['sum', 'min', 'max', 'avg']) assert.deepStrictEqual(lu(dim({ aggFn: agregat }), src(NEG)), biRadar(dim({ aggFn: agregat }), NEG), `négatifs ${agregat}`);
    assert.deepStrictEqual(lu(cols(), src(NEG)), biRadar({ title: 'Moyenne du groupe', ...cols() }, NEG), 'colonnes avec une colonne négative');
    const cn = plan(dim({ aggFn: 'sum' }), src(NEG)).calcul;
    assert.deepStrictEqual([cn.max, cn.min], [0, -40], 'tous négatifs : de -40 à 0');
    const ZEROS = NOTES.map((l) => ({ ...l, Note: 0 }));
    assert.deepStrictEqual(option(dim(), src(ZEROS)).radar.indicator.map((x) => [x.max, x.min]), [[1, 0], [1, 0], [1, 0], [1, 0]], 'des zéros : maximum 1');
    // Les axes d'un radar « colonnes » : l'ordre choisi, les noms vides ou qui n'en sont pas écartés ; la dimension et la mesure ne servent à rien.
    assert.deepStrictEqual(plan(cols({ radarAxes: ['Projet', '', null, 'Oral', 7, 'Ecrit'], dimension: 'Matiere', measure: 'Note', aggFn: 'sum' })).calcul.axes, ['Projet', 'Oral', 'Ecrit']);
    // Calculs à la main : la moyenne de l'Oral (14+16+11+12+8+10+15)/7 = 86/7, celle des notes de Maths (12+18+10)/3 = 40/3 ; échelle commune de 0 au plus haut de tous les axes.
    const c0 = plan(cols()).calcul;
    assert.deepStrictEqual(c0.series[0].valeurs, [86 / 7, 79 / 7, 82 / 7]);
    assert.strictEqual(c0.max, 86 / 7);
    assert.strictEqual(c0.min, 0);
    assert.deepStrictEqual(plan(dim({ aggFn: 'avg' })).calcul.series[0].valeurs, [40 / 3, 10.5, 9, 17]);
    assert.deepStrictEqual(plan(dim({ aggFn: 'avg' })).calcul.axes, ['Maths', 'Français', 'Histoire', 'Sport']);
    // L'entité Bob n'a ni Histoire ni Sport : ces axes valent `null` chez nous (jamais 0 : l'infobulle dit « – »), 0 chez Grist BI ; ses autres axes sont ceux de js/data.js.
    const cb = plan(dim({ radarEntityColumn: 'Eleve', radarEntityValue: 'Bob' })).calcul;
    assert.deepStrictEqual(cb.series[0].valeurs, [18, 6, null, null]);
    assert.deepStrictEqual([cb.series[0].nom, cb.series[0].role, cb.series.length], ['Bob', 'entite', 1]);
    // Une entité qui n'a aucune ligne : la comparaison disparaît, le groupe seul est dessiné (comme Grist BI).
    const cz = plan(dim({ radarEntityColumn: 'Eleve', radarEntityValue: 'Zoé', radarCompareAverage: true })).calcul;
    assert.deepStrictEqual([cz.series.length, cz.series[0].role], [1, 'groupe']);
    // Les rangs de l'entité : les lignes dont la valeur écrite est celle choisie (2023 de la table et « 2023 » de la définition sont la même entité).
    assert.deepStrictEqual(rangsDeLEntite({ radarEntityColumn: 'Annee', radarEntityValue: '2023' }, NOTES), [0, 1, 5, 6]);
    assert.deepStrictEqual(rangsDeLEntite({ radarEntityColumn: 'Annee', radarEntityValue: 2023 }, NOTES), [0, 1, 5, 6]);
    assert.deepStrictEqual(rangsDeLEntite({ radarEntityColumn: 'Annee' }, NOTES), []);
    assert.deepStrictEqual(rangsDeLEntite({ radarEntityValue: 'Ana' }, NOTES), []);
    // Cellules vides : une colonne sans aucune valeur a une moyenne `null` (jamais 0), la moyenne ignore les cellules vides (Grist BI les compte pour 0 et divise par toutes les lignes).
    const VIDES = NOTES.map((l) => (l.Eleve === 'Cléo' ? { ...l, Oral: null, Projet: '' } : l));
    const cv = plan(cols({ radarEntityColumn: 'Eleve', radarEntityValue: 'Cléo', radarCompareAverage: true }), src(VIDES)).calcul;
    assert.deepStrictEqual(cv.series[0].valeurs, [null, 12.5, null], 'Cléo : Oral et Projet vides = null, Écrit = (11+14)/2');
    assert.deepStrictEqual(cv.series[1].valeurs, [(14 + 16 + 11 + 12 + 8) / 5, 79 / 7, (8 + 12 + 12 + 15 + 9) / 5]);
    assert.notStrictEqual(cv.series[1].valeurs[0], data.aggregateSingle(VIDES, 'Oral', 'avg'), 'Grist BI divise par les 7 lignes, comptant les vides pour 0');
    assert.strictEqual(data.aggregateSingle(VIDES, 'Oral', 'avg'), 61 / 7);
    assert.strictEqual(cv.max, Math.max(...cv.series[1].valeurs, 12.5));
    // Un nom de catégorie vide s'écrit « - » (chaque graphique du module le fait ; Grist BI écrit « null » sur un radar).
    const SANSNOM = NOTES.concat([{ id: 8, Eleve: 'Dan', Annee: 2024, Matiere: null, Note: 3, Oral: 1, Ecrit: 1, Projet: 1 }]);
    assert.deepStrictEqual(plan(dim(), src(SANSNOM)).calcul.axes.slice(-1), ['-']);
    assert.deepStrictEqual(biRadar(dim(), SANSNOM).axes.slice(-1), ['null']);
    // Le nom du polygone du groupe : la mesure ; en « colonnes » le titre, ou « Moyenne du groupe » / « Group average » quand le titre manque ou quand une entité est comparée.
    assert.strictEqual(plan(dim()).calcul.series[0].nom, 'Note');
    assert.strictEqual(plan(cols({ title: 'Compétences' })).calcul.series[0].nom, 'Compétences');
    assert.strictEqual(plan(cols(), src(), 'en').calcul.series[0].nom, 'Group average');
    assert.strictEqual(plan(cols({ title: 'Compétences', radarEntityColumn: 'Eleve', radarEntityValue: 'Ana', radarCompareAverage: true })).calcul.series[1].nom, 'Moyenne du groupe');
    assert.strictEqual(plan(cols({ title: 'Compétences', radarEntityColumn: 'Eleve', radarEntityValue: 'Ana', radarCompareAverage: true }), src(), 'en').calcul.series[1].nom, 'Group average');
    assert.strictEqual(calculerRadar(dim({ measure: undefined }), NOTES, {}, 'fr').series[0].nom, 'Lignes');

    // Une catégorie VIDE est un axe « - » pour le groupe comme pour l'entité : l'entité y a sa valeur (alignée par nom écrit, pas par la valeur brute), jamais un trou.
    const AVEC_VIDE = [{ id: 1, Eleve: 'Ana', Annee: 2023, Matiere: 'Maths', Note: 12 }, { id: 2, Eleve: 'Ana', Annee: 2023, Matiere: null, Note: 5 }, { id: 3, Eleve: 'Bob', Annee: 2023, Matiere: null, Note: 9 }, { id: 4, Eleve: 'Bob', Annee: 2023, Matiere: 'Maths', Note: 8 }];
    const vide = calculerRadar(dim({ radarEntityColumn: 'Eleve', radarEntityValue: 'Ana', radarCompareAverage: true }), AVEC_VIDE, {}, 'fr');
    assert.deepStrictEqual(vide.axes, ['Maths', '-']);
    assert.deepStrictEqual(vide.series.map((x) => [x.role, x.valeurs]), [['entite', [12, 5]], ['groupe', [10, 7]]]);

    // --- La géométrie en pixels est celle de Grist BI (radarLayout, radarNameRoom), pour toutes les tailles et tous les nombres d'axes.
    let geometries = 0;
    for (const largeur of [60, 150, 224, 270, 330, 480, 640, 900]) {
      for (const hauteur of [40, 120, 224, 300, 520]) {
        for (const legende of [false, true]) {
          assert.deepStrictEqual(dispositionRadar(largeur, hauteur, legende), format.radarLayout(largeur, hauteur, legende), `disposition ${largeur}x${hauteur} ${legende}`);
          for (const nombre of [1, 2, 3, 4, 5, 6, 7, 8, 12, 24, 36, 60, 100]) { // 36 et plus : des axes presque à la verticale (sin entre 0,1 et 0,2) ne sont ni « du haut » ni « du bas »
            for (let i = 0; i < nombre; i += 1) {
              assert.strictEqual(placeDuNomDAxe(largeur, hauteur, legende, i, nombre), format.radarNameRoom(largeur, hauteur, legende, i, nombre), `place ${largeur}x${hauteur} ${legende} ${i}/${nombre}`);
              geometries += 1;
            }
          }
        }
      }
    }
    assert.strictEqual(placeDuNomDAxe(300, 200, false, -3.7, 0), format.radarNameRoom(300, 200, false, -3.7, 0), 'index et nombre aberrants : mêmes bornes');
    // Un nom coupé tient dans sa place (avec la mesure donnée), garde au moins un signe et se termine par « … » ; un nom qui tient reste tel quel.
    const mesure = (t, taille) => t.length * taille * 0.5;
    assert.strictEqual(nomTronque('Maths', 100, 12, mesure), 'Maths');
    assert.strictEqual(nomTronque('Éducation physique et sportive', 100, 12, mesure), 'Éducation physi…');
    assert.strictEqual(mesure('Éducation physi…', 12) <= 100 && mesure('Éducation physiq…', 12) > 100, true, 'le plus long qui tienne');
    assert.strictEqual(nomTronque('Éducation physique', 1, 12, mesure), 'É…', 'au moins un signe, même dans une place minuscule');
    assert.strictEqual(nomTronque('abcd', 24, 12, mesure), 'abcd', 'un nom qui occupe exactement sa place tient');
    assert.strictEqual(nomTronque('abcde', 24, 12, mesure), 'abc…', 'un signe de plus ne tient plus (4 x 6 px)');
    assert.strictEqual(nomTronque(null, 100, 12, mesure), '');

    // --- L'option : sans légende (un polygone) le rayon est de 62 % ; avec une légende (deux polygones) légende compacte et polygone placé en pixels.
    const seul = option(dim());
    assert.strictEqual(seul.legend, undefined);
    assert.strictEqual(seul.radar.radius, '62%');
    assert.strictEqual(seul.radar.center, undefined);
    assert.deepStrictEqual(seul.radar.indicator, ['Maths', 'Français', 'Histoire', 'Sport'].map((name) => ({ name, max: 17, min: 0 })));
    assert.deepStrictEqual(seul.series.map((s) => [s.type, s.data]), [['radar', [{ name: 'Note', value: [40 / 3, 10.5, 9, 17] }]]]);
    assert.deepStrictEqual(seul.color, plan(dim()).palette);
    assert.strictEqual(seul.animation, undefined, 'animée sur l\'écran');
    assert.strictEqual(construireOption(plan(dim()), { theme: THEME_CLAIR, largeur: 480, hauteur: 300, animer: false }).animation, false);
    const deux = option(dim({ radarEntityColumn: 'Eleve', radarEntityValue: 'Ana', radarCompareAverage: true }));
    const L = format.radarLayout(480, 300, true);
    assert.deepStrictEqual([deux.legend.top, deux.legend.type, deux.legend.itemWidth, deux.legend.itemHeight, deux.legend.itemGap, deux.legend.textStyle.fontSize, deux.legend.data], [2, 'scroll', 14, 8, 14, 11, ['Ana', 'Note']]);
    assert.deepStrictEqual([deux.radar.radius, deux.radar.center, deux.radar.axisNameGap], [L.r, [L.cx, L.cy], L.gap]);
    assert.deepStrictEqual(deux.series[0].data.map((d) => d.name), ['Ana', 'Note']);
    // Sans taille connue (le conteneur n'est pas encore mesuré) : rayon en pourcentage, noms coupés à 16 signes comme Grist BI.
    const sansTaille = optionRadar({ axes: ['Éducation physique et sportive', 'Maths', 'Dix-sept signes !!'], series: [{ nom: 'a', role: 'groupe', valeurs: [1, 2, 3] }, { nom: 'b', role: 'entite', valeurs: [1, 2, 3] }], max: 3, min: 0 },
      { formateurs: plan(dim()).formateurs, palette: ['#000'], langue: 'fr' }, { largeur: 0, hauteur: 0, mesurer: estimerTexte });
    assert.deepStrictEqual(sansTaille.radar.indicator.map((x) => x.name), ['Éducation physi…', 'Maths', 'Dix-sept signes…']);
    assert.strictEqual(sansTaille.radar.radius, '62%');
    assert.strictEqual(sansTaille.radar.center, undefined);
    // Les thèmes : noms d'axe, traits et cercles aux couleurs du thème, plus de bandes claires.
    assert.deepStrictEqual([seul.radar.axisName.color, seul.radar.axisLine.lineStyle.color, seul.radar.splitLine.lineStyle.color, seul.radar.splitArea.show], [THEME_CLAIR.texteDiscret, THEME_CLAIR.grille, THEME_CLAIR.grille, false]);
    // Les noms d'axe sont coupés à la place de chacun (estimation de la largeur d'un texte) et jamais plus : ils tiennent tous, et aucun nom qui tient n'est touché.
    const LONGS = ['Éducation physique et sportive', 'Sciences de la vie et de la Terre', 'Maths', 'Histoire-géographie et éducation civique', 'Arts', 'Langues vivantes étrangères'];
    const lignesLongues = LONGS.map((m, i) => ({ id: i + 1, Eleve: 'x', Annee: 2024, Matiere: m, Note: 10 + i, Oral: 1, Ecrit: 1, Projet: 1 }));
    // Avec une légende (deux polygones) la place est celle de `radarNameRoom(…, true, …)`, qui n'est pas celle d'un radar sans légende.
    const avecLegendeDef = dim({ radarEntityColumn: 'Eleve', radarEntityValue: 'x', radarCompareAverage: true });
    let placesDifferentes = 0;
    for (const legende of [false, true]) for (const [largeur, hauteur] of [[224, 224], [270, 224], [330, 220], [480, 300], [640, 400], [150, 150]]) {
      const o = option(legende ? avecLegendeDef : dim(), src(lignesLongues), 'fr', { largeur, hauteur });
      assert.strictEqual(o.legend !== undefined, legende);
      o.radar.indicator.forEach((x, i) => {
        const place = format.radarNameRoom(largeur, hauteur, legende, i, LONGS.length);
        if (legende && place !== format.radarNameRoom(largeur, hauteur, false, i, LONGS.length)) placesDifferentes += 1;
        const attendu = estimerTexte(LONGS[i], 12) <= place ? LONGS[i] : null;
        if (attendu) assert.strictEqual(x.name, attendu, `${largeur}x${hauteur} axe ${i} : un nom qui tient n'est pas touché`);
        else {
          const garde = x.name.length - 1;
          assert.ok(x.name.endsWith('…') && LONGS[i].startsWith(x.name.slice(0, -1)) && (estimerTexte(x.name, 12) <= place || garde === 1), `${largeur}x${hauteur} axe ${i} : ${x.name} dans ${place} px`);
          if (garde > 1) assert.ok(estimerTexte(`${LONGS[i].slice(0, garde + 1)}…`, 12) > place, `${largeur}x${hauteur} axe ${i} : un signe de plus ne tiendrait pas`);
        }
      });
    }
    assert.ok(placesDifferentes > 0, 'l\'essai voit des axes dont la place change avec la légende');
    // Les colonnes des axes : des noms seulement (un nom vide, un nombre ou `null` n'est pas un axe), dans l'ordre choisi.
    const { colonnesDesAxes } = await charger('serie-radar.js');
    assert.deepStrictEqual(colonnesDesAxes({ radarAxes: ['Oral', '', null, 3, undefined, 'Ecrit', {}] }), ['Oral', 'Ecrit']);
    assert.deepStrictEqual(colonnesDesAxes({}), []);
    // La mesure vient d'ECharts quand l'hôte la donne : une police plus large coupe davantage, une mesure qui échoue ou qui n'est pas un nombre retombe sur l'estimation.
    const noms = (echartsFaux) => {
      const e = echartsFaux;
      const monte = m.creerGraphique({ echarts: e }).monter(fauxElement(), { definition: dim(), source: src(lignesLongues) });
      assert.strictEqual(monte.ok, true, JSON.stringify(monte));
      return e.journal.instances[0].option.radar.indicator.map((x) => x.name);
    };
    const etroite = noms(fauxEcharts({ largeurDuSigne: 0.3 }));
    const large = noms(fauxEcharts({ largeurDuSigne: 0.9 }));
    assert.ok(etroite.every((n, i) => n.length >= large[i].length) && etroite.some((n, i) => n.length > large[i].length), 'une police plus large coupe davantage');
    const estimes = option(dim(), src(lignesLongues), 'fr', { largeur: 500, hauteur: 300 }).radar.indicator.map((x) => x.name);
    assert.deepStrictEqual(noms(fauxEcharts({ mesureEchoue: true })), estimes, 'mesure qui échoue : l\'estimation');
    assert.deepStrictEqual(noms(fauxEcharts({ mesureFausse: true })), estimes, 'mesure qui n\'est pas un nombre : l\'estimation');
    const sansFormat = fauxEcharts();
    delete sansFormat.format;
    assert.deepStrictEqual(noms(sansFormat), estimes, 'ECharts sans mesure de texte : l\'estimation');
    // mesureur : la police du thème à la taille demandée, `sans-serif` à défaut, jamais d'exception.
    const fe = fauxEcharts();
    assert.strictEqual(mesureur(fe, 'Arial')('abcd', 10), 20);
    mesureur(fe)('abcd', 10);
    assert.deepStrictEqual(fe.journal.mesures, [['abcd', '10px Arial'], ['abcd', '10px sans-serif']]);
    assert.strictEqual(mesureur({}, 'Arial')('abcd', 10), estimerTexte('abcd', 10));
    assert.strictEqual(mesureur(null)('abcd', 10), estimerTexte('abcd', 10));
    assert.strictEqual(mesureur(fauxEcharts({ mesureEchoue: true }))('abcd', 10), estimerTexte('abcd', 10));
    assert.strictEqual(mesureur(fauxEcharts({ mesureFausse: true }))('abcd', 10), estimerTexte('abcd', 10));
    assert.ok(Math.abs(estimerTexte('abcd', 10) - 22.8) < 1e-9, 'quatre signes de 0,57 fois la taille');
    assert.strictEqual(estimerTexte(null, 10), estimerTexte('null', 10), 'null s\'écrit « null » (quatre signes)');

    // --- L'infobulle : une ligne par axe au format de la mesure (ou de la colonne en mode « colonnes »), noms échappés, « – » pour un axe sans valeur ; le titre est le nom du polygone.
    const fNote = format.forTile({ aggFn: 'avg' }, 'Note', 'fr');
    const infobulle = (def, s, dataIndex, p) => blanc(option(def, s).tooltip.formatter({ dataIndex, name: p.name, value: p.value }));
    const ox = infobulle(dim(), src(), 0, { name: 'Note', value: [40 / 3, 10.5, 9, 17] });
    assert.strictEqual(ox, blanc(`<b>Note</b><br/>Maths : ${fNote.format(40 / 3)}<br/>Français : ${fNote.format(10.5)}<br/>Histoire : ${fNote.format(9)}<br/>Sport : ${fNote.format(17)}`));
    const entiteBob = dim({ radarEntityColumn: 'Eleve', radarEntityValue: 'Bob', radarCompareAverage: true });
    const ob = infobulle(entiteBob, src(), 0, { name: 'Bob', value: [18, 6, 0, 0] });
    assert.strictEqual(ob, blanc(`<b>Bob</b><br/>Maths : ${fNote.format(18)}<br/>Français : ${fNote.format(6)}<br/>Histoire : –<br/>Sport : –`), 'un axe que l\'entité n\'a pas : « – » (le polygone, lui, passe par 0)');
    assert.deepStrictEqual(option(entiteBob).series[0].data[0].value, [18, 6, 0, 0], 'le polygone d\'une entité sans valeur sur un axe passe par 0');
    const oc = option(cols({ radarEntityColumn: 'Eleve', radarEntityValue: 'Ana' }), src());
    const fmt = (colonne) => format.forTile({ aggFn: 'avg' }, colonne, 'fr');
    assert.strictEqual(blanc(oc.tooltip.formatter({ dataIndex: 0, name: 'Ana', value: [41 / 3, 10, 32 / 3] })), blanc(`<b>Ana</b><br/>Oral : ${fmt('Oral').format(41 / 3)}<br/>Ecrit : ${fmt('Ecrit').format(10)}<br/>Projet : ${fmt('Projet').format(32 / 3)}`));
    // Ce qui vient de la table est échappé, titre compris ; l'infobulle d'un polygone qui n'existe pas ne casse pas et reprend les valeurs d'ECharts.
    const piege = [{ id: 1, Eleve: 'x', Annee: 1, Matiere: '<img src=x onerror=1>', Note: 5, Oral: 1, Ecrit: 1, Projet: 1 }, { id: 2, Eleve: 'x', Annee: 1, Matiere: 'a&b', Note: 3, Oral: 1, Ecrit: 1, Projet: 1 }];
    const op = option(dim({ radarEntityColumn: 'Eleve', radarEntityValue: 'x' }), src(piege));
    const infoPiege = op.tooltip.formatter({ dataIndex: 0, name: '<b>x</b>', value: [5, 3] });
    assert.ok(infoPiege.startsWith('<b>&lt;b&gt;x&lt;/b&gt;</b>') && !infoPiege.includes('<img'), infoPiege);
    assert.ok(infoPiege.includes('&lt;img src=x onerror=1&gt; : ') && infoPiege.includes('a&amp;b : '), infoPiege);
    assert.ok(op.tooltip.formatter({ dataIndex: 9, name: 'zz', value: [1, 2] }).includes('a&amp;b : '), 'polygone inconnu : les valeurs d\'ECharts');
    assert.ok(op.tooltip.formatter({ dataIndex: 9, name: undefined, value: 'pas un tableau' }).startsWith('<b></b>'));
    // Deux langues : seul le nom « Moyenne du groupe » change.
    assert.strictEqual(option(cols({ radarEntityColumn: 'Eleve', radarEntityValue: 'Ana', radarCompareAverage: true }), src(), 'en').legend.data[1], 'Group average');

    // --- Refus à codes stables : un réglage dont le sens serait changé (un axe par ligne, un cumul), une colonne absente ou de texte, rien à dessiner, trop d'axes.
    const refus = (def, s = src()) => preparer(def, s, 'fr');
    assert.strictEqual(refus(dim({ aggFn: 'none' })).champ, 'aggFn');
    assert.strictEqual(refus(dim({ aggFn: 'none' })).raison, 'dessin');
    assert.strictEqual(refus(cols({ aggFn: 'none' })).ok, true, 'en mode « colonnes » l\'agrégat n\'est pas lu');
    assert.strictEqual(refus(dim({ dimension: undefined })).champ, 'dimension');
    assert.strictEqual(refus(dim({ measure: undefined })).champ, 'measure');
    assert.strictEqual(refus(dim({ measureMode: 'ytd' })).champ, 'measureMode');
    assert.strictEqual(refus(cols({ measureMode: 'ytd' })).champ, 'measureMode');
    assert.strictEqual(refus(cols({ radarAxes: ['Oral', 'Absente'] })).colonne, 'Absente');
    const texteAxe = refus(cols({ radarAxes: ['Oral', 'Matiere'] }));
    assert.deepStrictEqual([texteAxe.raison, texteAxe.detail, texteAxe.colonne], ['colonne', 'genre', 'Matiere']);
    assert.strictEqual(refus(dim({ measure: 'Matiere' })).detail, 'genre');
    assert.strictEqual(refus(dim({ radarEntityColumn: 'Absente', radarEntityValue: 'x' })).colonne, 'Absente');
    const sansAxe = refus(cols({ radarAxes: [] }));
    assert.deepStrictEqual([sansAxe.ok, sansAxe.raison, sansAxe.detail], [false, 'vide', 'axes']);
    assert.strictEqual(refus(cols({ radarAxes: undefined })).detail, 'axes');
    assert.strictEqual(refus(dim(), src([])).raison, 'vide');
    const avantSeuils = { ...SEUILS_VOLUME };
    const nombreux = Array.from({ length: 120 }, (_, i) => ({ id: i + 1, Eleve: 'x', Annee: 1, Matiere: `m${i}`, Note: i, Oral: 1, Ecrit: 1, Projet: 1 }));
    const trop = refus(dim(), src(nombreux));
    assert.deepStrictEqual([trop.ok, trop.raison, trop.detail, trop.nombre, trop.plafond], [false, 'volume', 'axes', 120, SEUILS_VOLUME.axes]);
    assert.strictEqual(refus(dim(), src(nombreux.slice(0, 100))).ok, true, 'cent axes sont encore dessinés');
    try {
      SEUILS_VOLUME.axes = 3;
      assert.strictEqual(refus(dim(), src()).raison, 'volume', 'le plafond se règle (4 axes > 3)');
      assert.strictEqual(refus(cols(), src()).ok, true, '3 axes passent');
    } finally { Object.assign(SEUILS_VOLUME, avantSeuils); }
    assert.strictEqual(refus({ type: 'radar', radarAxisMode: 'columns', radarAxes: Array.from({ length: 30 }, () => 'Oral') }).ok, true, 'la définition tient les axes à 24 : le reste est ignoré, jamais un refus');

    // --- Clic, redimensionnement, Office : ce que la vue fait d'un radar.
    const echarts = fauxEcharts();
    const g = m.creerGraphique({ echarts, langue: 'fr' });
    assert.ok(g.formes.includes('radar'));
    const monte = g.monter(fauxElement(), { definition: dim({ radarEntityColumn: 'Eleve', radarEntityValue: 'Ana', radarCompareAverage: true }), source: src() });
    assert.strictEqual(monte.ok, true, JSON.stringify(monte));
    const recus = [];
    monte.vue.surMarque((marque) => recus.push(marque));
    const clic = (dataIndex, extra = {}) => echarts.journal.instances[0].handlers.click({ componentType: 'series', seriesType: 'radar', seriesIndex: 0, dataIndex, name: 'x', value: [0], ...extra });
    clic(0);
    clic(1);
    clic(7);
    assert.deepStrictEqual(recus.map((x) => [x.rangs, x.categorie, x.valeur, x.serie]), [
      [[0, 1, 2], 'Ana', [12, 15, 9, null], undefined],
      [[0, 1, 2, 3, 4, 5, 6], 'Note', [40 / 3, 10.5, 9, 17], undefined],
    ], 'le polygone de l\'entité : ses lignes ; la moyenne du groupe : toutes ; un polygone inconnu : rien');
    clic(0, { componentType: 'legend' });
    assert.strictEqual(recus.length, 2, 'un clic hors d\'une série n\'est pas une marque');
    // La hauteur entre dans la géométrie (rayon, noms) : une autre hauteur reconstruit l'option ; la largeur aussi.
    const i0 = echarts.journal.instances[0];
    const n0 = i0.options.length;
    i0.hauteur = 120;
    monte.vue.redimensionner();
    assert.strictEqual(i0.options.length, n0 + 1, 'une autre hauteur replace le polygone');
    assert.strictEqual(i0.option.radar.radius, format.radarLayout(500, 120, true).r);
    i0.largeur = 260;
    monte.vue.redimensionner();
    assert.strictEqual(i0.options.length, n0 + 2, 'une autre largeur aussi');
    assert.deepStrictEqual(i0.option.radar.center, [130, format.radarLayout(260, 120, true).cy]);
    // Un autre thème (police) refait la mesure des noms : la police du nouveau thème est celle qu'on demande à ECharts.
    const avant = echarts.journal.mesures.length;
    assert.strictEqual(monte.vue.mettre({ theme: { texte: '#111111', texteDiscret: '#666666', fond: '#ffffff', grille: '#dddddd', police: 'Georgia' } }).ok, true);
    assert.ok(echarts.journal.mesures.slice(avant).some(([, police]) => /Georgia$/.test(police)), 'la mesure des noms utilise la police du thème');
    // Office : un radar n'a pas de modèle neutre ; l'image reste possible.
    assert.deepStrictEqual(g.modeleOffice(dim(), src()), { ok: false, raison: 'image-seule' });
    assert.deepStrictEqual(g.modeleOffice(cols(), src()), { ok: false, raison: 'image-seule' });
    assert.strictEqual(g.modeleOffice(dim({ measure: 'Absente' }), src()).raison, 'colonne');
    // L'image hors écran mesure les noms avec la police de son thème, à la taille demandée (jamais celle de l'écran).
    const avantImage = echarts.journal.mesures.length;
    const image = g.image(cols({ radarEntityColumn: 'Eleve', radarEntityValue: 'Ana', radarCompareAverage: true }), src(), { largeur: 320, hauteur: 240, ratio: 1, element: fauxElement(), theme: { texte: '#111111', texteDiscret: '#222222', fond: '#fafafa', grille: '#dddddd', police: 'Courier' } });
    assert.strictEqual(image.ok, true, JSON.stringify(image));
    assert.ok(echarts.journal.mesures.slice(avantImage).length > 0 && echarts.journal.mesures.slice(avantImage).every(([, police]) => /Courier$/.test(police)), 'noms mesurés avec la police du thème de l\'image');
    const dernierInit = echarts.journal.inits[echarts.journal.inits.length - 1];
    assert.deepStrictEqual(dernierInit.option.radar.center, [160, format.radarLayout(320, 240, true).cy], 'le polygone est placé pour la taille de l\'image');
    console.log(`OK radar — ${compares} calculs comparés à Grist BI (deux modes, cinq agrégats, entité seule ou comparée à la moyenne), ${geometries} places de noms et dispositions comparées à js/format.js, noms coupés à leur place (mesure d'ECharts ou estimation), infobulle échappée (« – » pour un axe sans valeur), refus, plafond d'axes, clic (polygone de l'entité ou du groupe), redimensionnement, pas de modèle Office`);
  }

  console.log('\nTous les essais des formes du module graphique sont passés.');
})().catch((e) => { console.error(e); process.exit(1); });
