/*
 * Essais du panneau « Ajouter une visualisation » du module graphique (js/graphique/champs.js, textes-panneau.js, panneau-refus.js, copie de travail de la consigne GFS 045), la partie qui ne demande ni page ni navigateur ; les gestes du
 * panneau lui-même (formes, champs, aperçu, ajout) sont joués dans un vrai navigateur par dev-tests/test-graphique-panneau-navigateur.js. Ici, sur les neuf formes que le module dessine :
 *  - CHAMPS : chaque champ proposé est un champ que `lireDefinition` connaît (jamais un réglage perdu en silence), chaque colonne proposée existe et a le bon genre, une dérivée de date n'est offerte
 *    qu'aux champs qui la lisent, « aucun » n'est offert qu'aux formes qui dessinent un point par ligne ;
 *  - DÉPART : la définition par défaut de chaque forme DESSINE (le module l'accepte et monte un graphique) sur une table à textes, nombres et dates, sans qu'aucun champ obligatoire ne manque ;
 *  - ÉCRITURE : `poser` ne modifie jamais l'ancienne définition, un champ vidé disparaît, changer de colonne d'entité efface la valeur comparée, `nettoyer` n'écrit que les champs que la forme montre,
 *    `manquants` dit les champs obligatoires (un radar en colonnes demande trois colonnes) ;
 *  - TEXTES : chaque forme, chaque champ, chaque valeur de choix et chaque code de refus a son texte en français ET en anglais, sans variable orpheline ;
 *  - REFUS : chaque refus du module a une phrase, jamais le code brut.
 * `node dev-tests/test-graphique-panneau.js`
 */
'use strict';
const assert = require('assert');
const path = require('path');
const { pathToFileURL } = require('url');
const { fauxElement, fauxEcharts } = require('./lib/graphique-faux');

const DOSSIER = path.join(__dirname, '..', 'js', 'graphique');
const charger = (nom) => import(pathToFileURL(path.join(DOSSIER, nom)).href);

const LIGNES = [];
for (let i = 0; i < 24; i += 1) {
  LIGNES.push({
    id: i + 1, Region: ['Nord', 'Sud', 'Est'][i % 3], Produit: ['A', 'B', 'C', 'D'][i % 4], Date: `2025-${String((i % 12) + 1).padStart(2, '0')}-${String((i % 27) + 1).padStart(2, '0')}`,
    Montant: 100 + i * 7, Quantite: 3 + (i % 5), Marge: 0.1 + (i % 4) / 10, Remise: (i % 6) * 2, Actif: i % 2 === 0, Note: `ligne ${i}`,
  });
}
const COLONNES = [
  { id: 'id', genre: 'number' }, { id: 'Region', genre: 'text' }, { id: 'Produit', genre: 'text' }, { id: 'Date', genre: 'date' }, { id: 'Montant', genre: 'number' },
  { id: 'Quantite', genre: 'number' }, { id: 'Marge', genre: 'number' }, { id: 'Remise', genre: 'number' }, { id: 'Actif', genre: 'bool' }, { id: 'Note', genre: 'text' },
];

(async () => {
  const champs = await charger('champs.js');
  const textes = await charger('textes-panneau.js');
  const refusTextes = await charger('panneau-refus.js');
  const index = await charger('index.js');
  const definition = await charger('definition.js');
  const colonnes = champs.colonnesDe({ lignes: LIGNES, colonnes: COLONNES });
  const connus = new Set(definition.CHAMPS_CONNUS);

  // --- Les colonnes de la table -------------------------------------------------------------------------------------------------
  {
    assert.ok(!colonnes.some((c) => c.id === 'id'), 'le numéro de ligne de Grist n\'est jamais proposé');
    assert.deepStrictEqual(champs.colonnesDe({ lignes: [{ a: 1, b: 'x', c: '2025-01-02', d: true, e: null }] }).map((c) => [c.id, c.genre]),
      [['a', 'number'], ['b', 'text'], ['c', 'date'], ['d', 'bool'], ['e', 'any']], 'sans description de l\'hôte, le genre se lit sur les valeurs');
    assert.strictEqual(champs.genreInfere([{ a: 1 }, { a: 'x' }], 'a'), 'any', 'des valeurs qui se contredisent : « any »');
    assert.deepStrictEqual(champs.colonnesDe({ lignes: [] }), [], 'une table sans ligne ni description n\'a pas de colonne');
    assert.deepStrictEqual(champs.colonnesDe(null), []);
    const nombre = { portee: 'nombre' };
    assert.deepStrictEqual(champs.colonnesPour(nombre, colonnes).map((c) => c.id), ['Montant', 'Quantite', 'Marge', 'Remise'], 'une mesure est un nombre');
    const axe = champs.colonnesPour({ portee: 'axe' }, colonnes).map((c) => c.id);
    assert.ok(axe.includes('Region') && axe.includes('Date') && axe.includes('Actif') && axe.includes('Montant'), 'un axe : texte, date, booléen ou nombre');
    assert.ok(!axe.some((id) => id.startsWith('Date.')), 'sans `derivees`, pas de colonne dérivée');
    const avecDerivees = champs.colonnesPour({ portee: 'axe', derivees: true }, colonnes).map((c) => c.id);
    for (const d of ['Date.Annee', 'Date.Trimestre', 'Date.Mois']) assert.ok(avecDerivees.includes(d), d);
    assert.deepStrictEqual(champs.valeursDeColonne(LIGNES, 'Region'), ['Nord', 'Sud', 'Est'], 'les valeurs d\'une colonne, dans l\'ordre d\'apparition');
    assert.deepStrictEqual(champs.valeursDeColonne(LIGNES, 'Montant'), [], 'seulement des textes');
    console.log('OK colonnes — id retiré, genre lu, portée nombre/axe, dérivées de date réservées aux champs qui les lisent');
  }

  // --- Les champs : tous connus de la définition, toutes colonnes valides ------------------------------------------------------------
  {
    assert.deepStrictEqual(champs.TYPES.slice().sort(), Array.from(index.FORMES_DESSINEES).sort(), 'le panneau règle exactement les formes que le module dessine');
    for (const type of champs.TYPES) {
      const depart = champs.defautsDe(type, colonnes, LIGNES);
      const liste = champs.champsDe(depart);
      assert.ok(liste.length >= 3, `${type} : des champs`);
      const ids = liste.map((c) => c.id);
      assert.strictEqual(new Set(ids).size, ids.length, `${type} : un champ une seule fois`);
      for (const c of liste) {
        assert.ok(connus.has(c.id), `${type} : le champ « ${c.id} » est inconnu de lireDefinition (il serait perdu en silence)`);
        assert.ok(['colonne', 'colonnes', 'agregat', 'choix', 'valeur', 'case', 'texte', 'entier'].includes(c.sorte), `${type}.${c.id} : sorte ${c.sorte}`);
        if (c.sorte === 'choix') assert.ok(Array.isArray(c.valeurs) && c.valeurs.length >= 1, `${type}.${c.id} : des valeurs`);
      }
      for (const c of liste.filter((x) => x.sorte === 'colonne' || x.sorte === 'colonnes')) {
        const offertes = champs.colonnesPour(c, colonnes);
        assert.ok(offertes.length > 0, `${type}.${c.id} : au moins une colonne sur cette table`);
        for (const o of offertes) assert.ok(colonnes.some((k) => k.id === o.id) || o.derivee, `${type}.${c.id} : ${o.id} n'existe pas`);
      }
    }
    // « aucun » (un point par ligne) n'est offert qu'aux formes qui le dessinent.
    const aucun = (type) => champs.valeursDe(champs.champsDe({ type }).find((c) => c.id === 'aggFn'), type).includes('none');
    for (const type of ['bar', 'line', 'scatter']) assert.strictEqual(aucun(type), true, `${type} : « aucun » offert`);
    for (const type of ['pie', 'combo', 'funnel', 'waterfall', 'radar']) assert.strictEqual(aucun(type), false, `${type} : « aucun » refusé`);
    // Un champ qui dépend d'un autre n'apparaît qu'avec lui.
    const a = (d) => champs.champsDe(d).map((c) => c.id);
    assert.ok(!a({ type: 'bar' }).includes('stacked') && a({ type: 'bar', seriesColumn: 'Region' }).includes('stacked'), 'empiler demande une série');
    assert.ok(!a({ type: 'bar', aggFn: 'count' }).includes('measure') && a({ type: 'bar', aggFn: 'sum' }).includes('measure'), 'compter les lignes n\'a pas de mesure');
    assert.ok(!a({ type: 'scatter' }).includes('aggFnSize') && a({ type: 'scatter', measureSize: 'Quantite' }).includes('aggFnSize'), 'le calcul de la taille demande une taille');
    assert.ok(a({ type: 'combo' }).includes('measureY') && !a({ type: 'combo', comboMode: 'pareto' }).includes('measureY'), 'un Pareto n\'a pas de 2e mesure');
    assert.ok(a({ type: 'radar', radarAxisMode: 'columns' }).includes('radarAxes') && !a({ type: 'radar', radarAxisMode: 'columns' }).includes('dimension'), 'radar en colonnes : des colonnes, pas de catégories');
    assert.ok(a({ type: 'radar', radarEntityColumn: 'Region' }).includes('radarEntityValue') && !a({ type: 'radar' }).includes('radarEntityValue'), 'la valeur comparée demande sa colonne');
    assert.deepStrictEqual(champs.champsDe({ type: 'inconnu' }), []);
    assert.deepStrictEqual(champs.champsDe(null), []);
    console.log(`OK champs — ${champs.TYPES.length} formes : chaque champ est connu de la définition, chaque colonne proposée existe, « aucun » seulement où il se dessine`);
  }

  // --- Le départ de chaque forme DESSINE ---------------------------------------------------------------------------------------------
  {
    const echarts = fauxEcharts();
    const graphique = index.creerGraphique({ echarts, langue: 'fr' });
    assert.deepStrictEqual(champs.manquants({ type: 'bar' }).sort(), ['dimension', 'measure']);
    for (const type of champs.TYPES) {
      const depart = champs.defautsDe(type, colonnes, LIGNES);
      assert.deepStrictEqual(champs.manquants(depart), type === 'radar' ? [] : [], `${type} : aucun champ obligatoire vide au départ`);
      const ecrite = champs.nettoyer(depart);
      assert.strictEqual(ecrite.v, 2);
      const relue = definition.lireDefinition(ecrite);
      assert.strictEqual(relue.ok, true, `${type} : lue`);
      assert.deepStrictEqual(relue.ignores, [], `${type} : aucun champ ignoré`);
      assert.deepStrictEqual(definition.ecrireDefinition(ecrite), ecrite, `${type} : écrire est idempotent`);
      const element = fauxElement();
      const montee = graphique.monter(element, { definition: ecrite, source: { lignes: LIGNES, colonnes: COLONNES } });
      assert.strictEqual(montee.ok, true, `${type} : l'aperçu de départ se dessine (${JSON.stringify(montee)})`);
      montee.vue.detruire();
    }
    // Une table sans nombre : le comptage dessine quand même ; une table sans texte : une date sert d'axe.
    const sansNombre = champs.colonnesDe({ lignes: LIGNES.map((l) => ({ Region: l.Region, Produit: l.Produit })) });
    const compte = champs.defautsDe('bar', sansNombre, LIGNES);
    assert.strictEqual(compte.aggFn, 'count', 'sans nombre, on compte les lignes');
    assert.deepStrictEqual(champs.manquants(compte), []);
    const seulementDates = champs.colonnesDe({ lignes: LIGNES.map((l) => ({ Date: l.Date, Montant: l.Montant })) });
    assert.strictEqual(champs.defautsDe('line', seulementDates, LIGNES).dimension, 'Date', 'une date sert d\'axe faute de texte');
    assert.deepStrictEqual(champs.defautsDe('histogram', champs.colonnesDe({ lignes: [{ a: 'x' }] }), [{ a: 'x' }]), { v: 2, type: 'histogram' }, 'sans nombre, un histogramme n\'a rien de réglé');
    console.log('OK départ — la définition par défaut de chaque forme est lue sans rien perdre et se dessine sur une table à textes, nombres et dates');
  }

  // --- Écrire une définition ------------------------------------------------------------------------------------------------------
  {
    const d0 = Object.freeze({ v: 2, type: 'bar', dimension: 'Region', aggFn: 'sum', measure: 'Montant', stacked: true });
    const d1 = champs.poser(d0, 'measure', 'Quantite');
    assert.strictEqual(d1.measure, 'Quantite');
    assert.strictEqual(d0.measure, 'Montant', 'l\'ancienne définition n\'est jamais modifiée');
    for (const vide of ['', undefined, null, false, [], NaN]) assert.ok(!('stacked' in champs.poser(d0, 'stacked', vide)), `un champ vidé (${JSON.stringify(vide)}) disparaît`);
    assert.strictEqual(champs.poser(d0, 'bins', 0).bins, 0, 'zéro est une valeur');
    const radar = { v: 2, type: 'radar', radarEntityColumn: 'Region', radarEntityValue: 'Nord', radarCompareAverage: true };
    const autre = champs.poser(radar, 'radarEntityColumn', 'Produit');
    assert.ok(!('radarEntityValue' in autre) && !('radarCompareAverage' in autre), 'une autre colonne d\'entité efface la valeur comparée');
    assert.strictEqual(champs.poser(radar, 'palette', 'okabe').radarEntityValue, 'Nord', 'les autres champs gardent la valeur comparée');
    // nettoyer : seulement ce que la forme montre (un « donut » laissé sur des barres n'est jamais écrit).
    const sale = champs.nettoyer({ v: 2, type: 'bar', dimension: 'Region', aggFn: 'count', measure: 'Montant', donut: true, table: 'Ventes', stacked: true });
    assert.deepStrictEqual(sale, { v: 2, type: 'bar', table: 'Ventes', dimension: 'Region', aggFn: 'count' }, 'ni la mesure d\'un comptage, ni un réglage d\'une autre forme, ni « empiler » sans série');
    // Les réglages que le panneau ne propose pas se gardent à l'ouverture d'une définition (jamais effacés en silence) ; seuls les champs d'une autre forme ou cachés disparaissent.
    const ouverte = { v: 2, type: 'bar', table: 'Ventes', dimension: 'Region', aggFn: 'sum', measure: 'Montant', seriesColumn: 'Produit', stacked: true, stackPercent: true, refLine: 'average', refValue: 12, valueLabels: true, numberFormat: { mode: 'custom' }, donut: true };
    const gardee = champs.nettoyer(ouverte);
    assert.deepStrictEqual(Object.keys(gardee).sort(), ['aggFn', 'dimension', 'measure', 'numberFormat', 'refLine', 'refValue', 'seriesColumn', 'stackPercent', 'stacked', 'table', 'type', 'v', 'valueLabels'], 'les réglages hors panneau sont gardés, le « donut » d\'une autre forme non');
    assert.deepStrictEqual(champs.nettoyer({ v: 2, type: 'bar', dimension: 'Region', aggFn: 'count', stackPercent: undefined }).stackPercent, undefined, 'un réglage hors panneau vide n\'est pas écrit');
    assert.ok(!Object.keys(champs.nettoyer(Object.create({ refLine: 'average' }, { type: { value: 'bar', enumerable: true } }))).includes('refLine'), 'un réglage hérité d\'un prototype n\'est jamais gardé');
    // La partition : le catalogue de toutes les formes + les réglages hors panneau + (v, type, table, id) = EXACTEMENT les champs que lireDefinition connaît.
    const sondes = [{}, { seriesColumn: 'S', stacked: true, measureSize: 'M', comboMode: 'pareto', radarAxisMode: 'columns', radarEntityColumn: 'E', aggFn: 'sum' }, { seriesColumn: 'S' }, { radarAxisMode: 'columns' }, { radarEntityColumn: 'E' },
      { comboMode: 'pareto' }, { measureSize: 'M' }, { aggFn: 'count' }, { aggFn: 'none' }];
    const catalogue = new Set();
    for (const type of champs.TYPES) for (const sonde of sondes) for (const c of champs.champsDe({ v: 2, type, ...sonde })) catalogue.add(c.id);
    const reste = definition.CHAMPS_CONNUS.filter((id) => !catalogue.has(id) && !['v', 'type', 'table', 'id'].includes(id)).sort();
    assert.deepStrictEqual(reste, champs.HORS_PANNEAU.slice().sort(), 'un champ connu de la définition est soit proposé par une forme, soit gardé tel quel (HORS_PANNEAU) : à choisir pour tout champ nouveau');
    assert.ok(!champs.HORS_PANNEAU.some((id) => catalogue.has(id)), 'un réglage proposé n\'est pas aussi « hors panneau »');
    // manquants
    assert.deepStrictEqual(champs.manquants({ type: 'histogram' }), ['measure']);
    assert.deepStrictEqual(champs.manquants({ type: 'radar', radarAxisMode: 'columns', radarAxes: ['Montant', 'Quantite'] }), ['radarAxes'], 'un radar en colonnes en demande trois');
    assert.deepStrictEqual(champs.manquants({ type: 'radar', radarAxisMode: 'columns', radarAxes: ['Montant', 'Quantite', 'Marge'] }), []);
    assert.deepStrictEqual(champs.manquants({ type: 'radar', radarAxisMode: 'dimension', dimension: 'Region', aggFn: 'sum', radarEntityColumn: 'Region' }).sort(), ['measure', 'radarEntityValue'], 'la valeur comparée est obligatoire avec sa colonne');
    console.log('OK écriture — définition jamais modifiée, champ vidé retiré, valeur comparée effacée, seuls les champs montrés sont écrits, champs obligatoires dits');
  }

  // --- Les textes, en français ET en anglais ------------------------------------------------------------------------------------------
  {
    const manque = [];
    for (const [cle, valeur] of Object.entries(textes.TEXTES)) {
      for (const langue of ['fr', 'en']) {
        if (typeof valeur[langue] !== 'string' || !valeur[langue].trim()) manque.push(`${cle} (${langue})`);
      }
    }
    // Les textes qui peuvent être vides : aucun (même « Ordre des lignes » est une phrase).
    assert.deepStrictEqual(manque, [], `textes sans traduction : ${manque.join(', ')}`);
    for (const langue of ['fr', 'en']) {
      const tr = textes.creerTraduction(langue);
      for (const type of champs.TYPES) {
        assert.ok(tr.has(`forme.${type}`) && tr.has(`forme.${type}.aide`), `${langue} : forme ${type}`);
        const depart = champs.defautsDe(type, colonnes, LIGNES);
        const tout = [...champs.champsDe(depart), ...champs.champsDe({ ...depart, seriesColumn: 'Region', measureSize: 'Quantite', areaFill: true, radarEntityColumn: 'Region', radarAxisMode: 'columns', comboMode: undefined })];
        for (const c of tout) {
          assert.ok(tr.has(`champ.${type}.${c.id}`) || tr.has(`champ.${c.id}`), `${langue} : libellé de ${type}.${c.id}`);
          assert.notStrictEqual(textes.libelleChamp(tr, type, c.id), '', `${type}.${c.id}`);
          for (const v of (c.sorte === 'choix' || c.sorte === 'agregat') ? champs.valeursDe(c, type) : []) {
            const lu = textes.libelleValeur(tr, c.id, v);
            assert.ok(lu && lu !== String(v) || /^(Standard|Orange|Minimum|Maximum|Radar)$/.test(lu), `${langue} : libellé de la valeur ${c.id}=${v} (« ${lu} »)`);
          }
        }
      }
      for (const v of ['', 'smooth', 'step']) assert.ok(tr.has(`valeur.lineShape.${v}`), `${langue} : lineShape ${v}`);
      for (const v of ['', 'value-desc', 'value-asc', 'label', 'axis']) assert.ok(tr.has(`valeur.sortMode.${v}`), `${langue} : sortMode ${v}`);
      for (const d of ['Annee', 'Trimestre', 'Mois']) assert.ok(/Date/.test(tr.t(`valeur.derivee.${d}`, { colonne: 'Date' })), `${langue} : dérivée ${d}`);
    }
    // Une variable de chaque phrase du panneau est remplie : aucune accolade ne reste.
    for (const langue of ['fr', 'en']) {
      const tr = textes.creerTraduction(langue);
      const vars = { n: 5, table: 'Ventes', champs: 'Mesure', sur: 5000, champ: 'Tri', colonne: 'Montant' };
      for (const cle of Object.keys(textes.TEXTES).filter((k) => k.startsWith('panneau.') || k.startsWith('refus.'))) assert.doesNotMatch(tr.t(cle, vars), /[{}]/, `${langue} : ${cle}`);
    }
    assert.strictEqual(textes.creerTraduction('fr').t('panneau.nLignes', { n: 1 }), 'Une ligne dans cette table');
    assert.strictEqual(textes.creerTraduction('en').t('panneau.nLignes', { n: 24 }), '24 rows in this table');
    console.log('OK textes — chaque forme, champ, valeur et phrase du panneau en français et en anglais, aucune variable laissée');
  }

  // --- Les refus du module, dits avec des mots ------------------------------------------------------------------------------------------
  {
    const refus = [
      { raison: 'dessin', detail: 'forme' }, { raison: 'dessin', detail: 'reglage', champ: 'stackPercent' }, { raison: 'invalide', detail: 'champ', champ: 'dimension' }, { raison: 'v1' },
      { raison: 'colonne', detail: 'absente', colonne: 'Prix' }, { raison: 'colonne', detail: 'genre', colonne: 'Prix' }, { raison: 'colonne', detail: 'jointure', colonne: 'Clients.Ville' },
      { raison: 'vide', detail: 'valeurs' }, { raison: 'volume', detail: 'points', nombre: 9, plafond: 5 }, { raison: 'moteur' }, { raison: 'element' }, { raison: 'image-seule' }, { raison: 'quelconque' }, {},
    ];
    for (const langue of ['fr', 'en']) {
      const tr = textes.creerTraduction(langue);
      const vus = new Set();
      for (const r of refus) {
        const phrase = refusTextes.texteDeRefus(tr, r);
        assert.ok(phrase && phrase.length > 8, `${langue} : ${JSON.stringify(r)}`);
        assert.doesNotMatch(phrase, /[{}]|undefined|\bNaN\b/, `${langue} : ${phrase}`);
        assert.ok(!Object.values(r).some((v) => typeof v === 'string' && /^(dessin|invalide|colonne|vide|volume|moteur|element|v1)$/.test(v) && phrase === v), 'jamais le code brut');
        vus.add(phrase);
      }
      assert.ok(vus.size >= 9, `${langue} : des phrases différentes selon le refus (${vus.size})`);
      assert.match(refusTextes.texteDeRefus(tr, { raison: 'colonne', detail: 'absente', colonne: 'Prix' }), /Prix/, 'la phrase nomme la colonne');
      for (const [champ, mot] of [['stackPercent', /100/], ['smallMultiples', /multiples|Small/], ['aggFn', /Calcul|Calculation/]]) {
        assert.match(refusTextes.texteDeRefus(tr, { raison: 'dessin', detail: 'reglage', champ }), mot, `${langue} : le réglage refusé est nommé (${champ})`);
      }
      assert.strictEqual(textes.libelleChamp(tr, 'bar', 'champInconnu'), 'champInconnu', 'un champ sans texte se dit par son id, sans avertissement');
      for (const champ of ['refLine', 'refValue', 'valueLabels']) assert.ok(tr.has(`champ.${champ}`), `${langue} : ${champ} se dit dans « pas encore dessiné »`);
    }
    console.log('OK refus — chaque code de refus du module a sa phrase en français et en anglais, la colonne est nommée, jamais le code brut');
  }

  console.log('\nTous les essais du panneau (partie sans navigateur) sont passés.');
})().catch((e) => { console.error(e); process.exit(1); });
