/*
 * Essais des FORMES ajoutées au dessin du module graphique commun (js/graphique/), une section par forme, sans navigateur (faux ECharts de dev-tests/lib/graphique-faux.js) ; la comparaison pixel à pixel
 * avec le dessin de Grist BI est dans dev-tests/test-graphique-navigateur.js. Le premier lot (barres, courbe, aire, secteurs) est dans dev-tests/test-graphique-dessin.js.
 *  - nuage de points et bulles : les points sont ceux de js/data.js (`groupByAggregate`, `splitBySeries`, `bubblePoints`) sur plusieurs définitions, l'aire d'une bulle suit la taille (`bubbleDiameters`),
 *    une taille nulle n'est pas une bulle, une couleur = une série et une entrée de légende, « aucun » = un point par ligne (échantillon dit), le clic rend les rangs de la source, le redimensionnement
 *    recalcule les diamètres, pas de modèle Office (`image-seule`), refus à codes stables (colonne de mesure absente ou de texte, trop de points).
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

  console.log('\nTous les essais des formes du module graphique sont passés.');
})().catch((e) => { console.error(e); process.exit(1); });
