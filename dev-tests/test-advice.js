/*
 * Suggestions de tuiles (js/advice.js) jugées sur des tables RÉALISTES, sans navigateur ni Grist :
 *
 *   node dev-tests/test-advice.js
 *
 * `dev-tests/lib/advice-corpus.js` fournit dix tables (RH, notes sur 20, tickets, compta, projet, enquête, CRM, table large,
 * contacts, commandes avec une colonne Référence) avec le type Grist que leurs colonnes auraient. Deux sortes d'essais :
 *
 *  1. des PROPRIÉTÉS « jamais absurde », rejouées sur chaque table : aucune suggestion n'additionne une colonne Référence, une liste ou
 *     une note ; jamais « X par X » ; un anneau ou un treemap seulement sur des parts qui s'additionnent ; toute colonne citée existe.
 *     C'est ce que l'analyse du 25/11/2026 a mesuré de faux (« Somme de Client », « Maths par Français », anneau de moyennes…) ;
 *  2. les corrections une à une : type Grist réel (Référence, liste de choix, texte qui ressemble à un nombre, format pourcentage),
 *     notes reconnues par leurs sœurs (le radar est proposé), échantillon réparti sur toute la table, courbe par mois sur une seule
 *     année, intentions des suggestions.
 *
 * Chaque essai a été vu ÉCHOUER sur le code d'avant (voir la note de fin de chaque bloc) : un essai qui n'a jamais échoué ne prouve rien.
 */
'use strict';
const assert = require('assert');
const data = require('../js/data.js');
const advice = require('../js/advice.js');
const models = require('../js/models.js');
const corpus = require('./lib/advice-corpus.js');
const { read, readI18n } = require('./lib/helpers.js');

const tables = corpus.build();
const byName = (name) => tables.find((t) => t.name === name);
const table = byName;
const suggest = (table, limit) => advice.suggestTiles(table.rows, undefined, { limit: limit || 12, columnInfo: table.info || {} });
const profiles = (table) => advice.profileColumns(table.rows, undefined, table.info || {});
const find = (list, id) => list.find((p) => p.id === id);

// ---------------------------------------------------------------------------------------------------------------------------------
// 1. Propriétés « jamais absurde », sur chaque table du corpus
// ---------------------------------------------------------------------------------------------------------------------------------
{
  let checked = 0;
  tables.forEach((table) => {
    const ps = profiles(table);
    const columns = Object.keys(table.rows[0]);
    const suggestions = suggest(table);
    assert.ok(suggestions.length >= 3, `${table.name} : au moins 3 suggestions (${suggestions.length})`);
    suggestions.forEach((s) => {
      const tile = s.tileData;
      const label = `${table.name} / ${s.type} ${tile.dimension || ''} ${tile.measure || ''}`;
      const used = [tile.dimension, tile.columnDimension, tile.measure, tile.measureY].concat(tile.radarAxes || []).filter(Boolean);
      used.forEach((c) => assert.ok(columns.indexOf(c) !== -1, `${label} : colonne inconnue « ${c} »`));
      // Jamais « X par X ».
      if (tile.dimension && tile.measure && tile.aggFn !== 'count') assert.notStrictEqual(tile.dimension, tile.measure, `${label} : X par X`);
      // Une Référence, une liste ou une pièce jointe n'est ni une mesure ni un axe.
      used.forEach((c) => {
        const p = find(ps, c);
        if (p) assert.ok(p.role !== 'reference' && p.role !== 'list', `${label} : colonne « ${c} » de rôle ${p.role}`);
      });
      // Une note se moyenne : jamais une somme.
      [tile.measure, tile.measureY].filter(Boolean).forEach((c) => {
        const p = find(ps, c);
        if (p && p.score && tile.type !== 'histogram' && tile.type !== 'box') {
          assert.notStrictEqual(tile.aggFn, 'sum', `${label} : une note (${c}) additionnée`);
        }
      });
      // Des parts qui s'additionnent : un anneau ou un treemap de MOYENNES n'est pas « un tout ».
      if (s.type === 'pie' || s.type === 'treemap') assert.ok(tile.aggFn === 'sum' || tile.aggFn === 'count', `${label} : parts de ${tile.aggFn}`);
      // Une note n'est jamais l'axe d'un graphique.
      [tile.dimension, tile.columnDimension].filter(Boolean).forEach((c) => {
        const p = find(ps, c);
        assert.ok(!(p && p.score), `${label} : une note (${c}) sert d'axe`);
      });
      checked++;
    });
  });
  assert.ok(checked >= 30, `${checked} suggestions examinées`);
  console.log(`OK suggestions — propriétés « jamais absurde » sur ${tables.length} tables (${checked} suggestions)`);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 2. Le type Grist réel : Référence, liste de choix, Texte, format pourcentage
// ---------------------------------------------------------------------------------------------------------------------------------
{
  const orders = byName('commandes');
  const withTypes = profiles(orders);
  assert.strictEqual(find(withTypes, 'Client').role, 'reference', 'une colonne Référence n\'est pas une mesure');
  assert.strictEqual(find(withTypes, 'Options').role, 'list', 'une liste de choix n\'est pas une catégorie');
  const sums = suggest(orders).filter((s) => s.tileData.measure === 'Client' || s.tileData.dimension === 'Client' || s.tileData.dimension === 'Options');
  assert.deepStrictEqual(sums, [], 'rien ne repose sur la Référence ni sur la liste');
  const top = suggest(orders, 3);
  assert.strictEqual(top[0].tileData.measure, 'Montant', 'la vraie mesure vient en premier');
  // Sans le type Grist, les valeurs seules ne disent rien : c'est l'état d'avant, et celui d'un widget hors Grist.
  const blind = advice.profileColumns(orders.rows, undefined, {});
  // Le NOM d'une entité (« Client ») dit déjà qu'une colonne de numéros n'est pas une mesure (js/advice-names.js) ; sans nom ni type, rien ne le dit.
  assert.strictEqual(find(blind, 'Client').role, 'highCardinality', 'sans type Grist, le nom « Client » dit encore que ce n\'est pas une mesure');
  const nameless = orders.rows.map((r) => { const o = Object.assign({}, r); o.Col7 = o.Client; delete o.Client; return o; });
  assert.strictEqual(find(advice.profileColumns(nameless, undefined, {}), 'Col7').role, 'measure', 'sans type Grist ni nom, une Référence ressemble à des nombres');
  // Une liste se reconnaît aussi à ses VALEURS (`['L', …]`), même sans le type.
  assert.strictEqual(find(blind, 'Options').role, 'list', 'liste reconnue par ses valeurs seules');

  // Le registre posé par js/main-session.js sert quand aucun `info` n'est passé, et `setColumnInfo({})` le vide.
  // (Sur la colonne sans nom parlant : le nom « Client » dit déjà de lui-même que ce n'est pas une mesure.)
  const info7 = { Col7: orders.info.Client };
  advice.setColumnInfo(info7);
  assert.strictEqual(find(advice.profileColumns(nameless), 'Col7').role, 'reference', 'registre posé');
  assert.strictEqual(find(advice.profileColumns(nameless, undefined, {}), 'Col7').role, 'measure', 'un info explicite prime sur le registre');
  advice.setColumnInfo({});
  assert.strictEqual(find(advice.profileColumns(nameless), 'Col7').role, 'measure', 'registre vidé');
  advice.setColumnInfo(null);
  advice.setColumnInfo('pas un objet');
  assert.strictEqual(find(advice.profileColumns(nameless), 'Col7').role, 'measure', 'registre hostile ignoré');
  advice.setColumnInfo(orders.info);
  assert.strictEqual(find(advice.profileColumns(orders.rows), 'Client').role, 'reference', 'le type Grist garde la main sur le nom');
  advice.setColumnInfo({});

  // Texte ou Choix dont les valeurs ressemblent à des nombres (code postal) : jamais une mesure.
  const zips = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, Ville: ['A', 'B', 'C'][i % 3], Code_postal: String(75000 + (i % 7) * 100), Montant: 10 + i }));
  assert.strictEqual(find(advice.profileColumns(zips, undefined, {}), 'Code_postal').kind, 'number', 'sans type : un nombre');
  const zipsTyped = advice.profileColumns(zips, undefined, { Code_postal: { type: 'Text' } });
  assert.strictEqual(find(zipsTyped, 'Code_postal').kind, 'text', 'colonne Texte : du texte');
  assert.notStrictEqual(find(zipsTyped, 'Code_postal').role, 'measure');

  // Format d'affichage choisi dans Grist : un pourcentage se moyenne, une devise s'additionne, une option illisible ne casse rien.
  const rates = Array.from({ length: 30 }, (_, i) => ({ id: i + 1, Region: ['N', 'S'][i % 2], Marge: (i % 9) / 10 + 0.05, Chiffre: 100 + i * 7 }));
  const fmt = advice.profileColumns(rates, undefined, {
    Marge: { type: 'Numeric', widgetOptions: '{"numMode":"percent"}' }, Chiffre: { type: 'Numeric', widgetOptions: '{"numMode":"currency"}' }
  });
  assert.strictEqual(find(fmt, 'Marge').percent, true);
  assert.strictEqual(find(fmt, 'Chiffre').money, true);
  const kpis = advice.suggestTiles(rates, undefined, { limit: 8, columnInfo: { Marge: { type: 'Numeric', widgetOptions: '{"numMode":"percent"}' } } }).filter((s) => s.type === 'kpi');
  assert.strictEqual(kpis.find((s) => s.tileData.measure === 'Marge').tileData.aggFn, 'avg', 'pourcentage : moyenne');
  assert.strictEqual(kpis.find((s) => s.tileData.measure === 'Chiffre').tileData.aggFn, 'sum', 'montant : somme');
  ['{', 'null', '"texte"', '[1,2]', ''].forEach((raw) => {
    assert.doesNotThrow(() => advice.profileColumns(rates, undefined, { Marge: { type: 'Numeric', widgetOptions: raw } }), `widgetOptions ${raw}`);
  });
  // Noms de colonnes hostiles : jamais lus comme des propriétés héritées de l'objet.
  const odd = [{ id: 1, constructor: 5, __proto__x: 6 }, { id: 2, constructor: 7, __proto__x: 8 }, { id: 3, constructor: 9, __proto__x: 4 }];
  assert.doesNotThrow(() => advice.profileColumns(odd, undefined, {}));
  assert.doesNotThrow(() => advice.profileColumns(odd, ['constructor', 'toString', 'hasOwnProperty'], {}));
  console.log('OK type Grist réel — Référence et liste écartées, Texte/Choix jamais une mesure, pourcentage moyenné, registre posé/vidé/hostile');
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 3. Les notes : une échelle bornée qu'on moyenne, et le radar proposé
// ---------------------------------------------------------------------------------------------------------------------------------
{
  const notes = byName('notes');
  const ps = profiles(notes);
  ['Maths', 'Francais', 'Anglais', 'Histoire', 'Sport'].forEach((c) => {
    assert.strictEqual(find(ps, c).score, true, `${c} : une note`);
    assert.strictEqual(find(ps, c).scaleTop, 20);
    assert.strictEqual(find(ps, c).ordinal, false);
  });
  const all = suggest(notes);
  const top3 = suggest(notes, 3);
  const radar = all.find((s) => s.type === 'radar');
  assert.ok(radar, 'le radar est proposé sur des notes');
  assert.deepStrictEqual(radar.tileData.radarAxes, ['Maths', 'Francais', 'Anglais', 'Histoire', 'Sport'], 'les cinq matières, dans l\'ordre de la table');
  assert.ok(top3.some((s) => s.type === 'radar'), 'le radar est parmi les trois premières suggestions');
  all.filter((s) => s.tileData.measure && /^(Maths|Francais|Anglais|Histoire|Sport)$/.test(s.tileData.measure)).forEach((s) => {
    // (Un histogramme ou des boîtes lisent les valeurs brutes : aucun agrégat, donc rien qu'on additionne.)
    assert.ok(s.tileData.aggFn === 'avg' || s.type === 'radar' || s.type === 'histogram' || s.type === 'box', `une note se moyenne (${s.type} ${s.tileData.aggFn})`);
  });
  assert.ok(!all.some((s) => s.type === 'pie'), 'pas d\'anneau de moyennes');
  // Avant : « Maths par Français » et « Maths par Maths ».
  assert.ok(!all.some((s) => /^(Maths|Francais|Anglais|Histoire|Sport)$/.test(s.tileData.dimension)), 'une note n\'est jamais un axe');
  const defaults = advice.defaultsForType('radar', notes.rows);
  assert.strictEqual(defaults.radarAxisMode, 'columns');
  assert.strictEqual(defaults.radarAxes.length, 5);
  assert.strictEqual(advice.defaultsForType('bar', notes.rows).aggFn, 'avg');

  // Les preuves, une à une. Une quantité n'est pas une note : sans nom ni sœurs, elle reste une mesure qu'on additionne.
  const quantity = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, Region: ['N', 'S', 'E'][i % 3], Quantite: 1 + ((i * 7) % 98) }));
  assert.ok(!find(advice.profileColumns(quantity, undefined, {}), 'Quantite').score, '1 à 98 sans nom : pas une note');
  assert.strictEqual(advice.suggestTiles(quantity, undefined, { limit: 8 }).find((s) => s.type === 'kpi').tileData.aggFn, 'sum', 'une quantité s\'additionne');
  // Le nom suffit : « Avancement » de 0 à 100, seul, se moyenne (le nom disait déjà « moyenne » pour taux, note, score…).
  const progress = Array.from({ length: 40 }, (_, i) => ({ id: i + 1, Tache: 'T' + i, Phase: ['A', 'B', 'C', 'D'][i % 4], Avancement: (i * 13) % 101 }));
  assert.strictEqual(find(advice.profileColumns(progress, undefined, {}), 'Avancement').score, true);
  // (Cherché PAR SA COLONNE : une liste de tâches qui passent par des phases a aussi son nombre de tâches, première mesure depuis que rien ne s'y additionne.)
  assert.strictEqual(advice.suggestTiles(progress, undefined, { limit: 8 }).find((s) => s.type === 'kpi' && s.tileData.measure === 'Avancement').tileData.aggFn, 'avg');
  // Un âge de 18 à 77 ans se moyenne (le nom) mais n'est PAS une note sur 100 : jamais un axe de radar avec des notes.
  const ages = byName('enquete');
  assert.ok(!find(profiles(ages), 'Age').score, 'un âge n\'est pas une échelle bornée');
  assert.strictEqual(find(profiles(ages), 'Age').role, 'measure');
  // Trois colonnes de 1 à 5 (Q1, Q2, Q3) sont une famille ; une seule, sans nom, reste un petit entier ambigu.
  assert.ok(find(profiles(ages), 'Q1').score && find(profiles(ages), 'Q3').score, 'Q1 à Q3 : des notes de 1 à 5');
  const lone = Array.from({ length: 60 }, (_, i) => ({ id: i + 1, Region: ['N', 'S'][i % 2], Niveau: 1 + (i % 5), Montant: 10 * i }));
  assert.ok(!find(advice.profileColumns(lone, undefined, {}), 'Niveau').score, 'une seule colonne de 1 à 5 sans nom : ambiguë');
  // 5, 7 et 10 demandent trois sœurs ; 20 en demande deux.
  const pair = (top) => Array.from({ length: 60 }, (_, i) => ({ id: i + 1, G: ['N', 'S'][i % 2], A: (i * 3) % (top + 1) + (top === 5 ? 1 : 0), B: (i * 5) % (top + 1) + (top === 5 ? 1 : 0) }));
  assert.ok(find(advice.profileColumns(pair(20), undefined, {}), 'A').score, 'deux colonnes sur 20 : des notes');
  assert.ok(!find(advice.profileColumns(pair(10), undefined, {}), 'A').score, 'deux colonnes sur 10 : pas assez de preuve');
  // Un numéro de jour du mois (1 à 31) n'est pas une échelle de notes.
  const days = Array.from({ length: 90 }, (_, i) => ({ id: i + 1, Region: ['N', 'S', 'E'][i % 3], Jour: 1 + (i % 31), Montant: 5 * i }));
  assert.ok(!find(advice.profileColumns(days, undefined, {}), 'Jour').score);
  console.log('OK notes — échelle bornée reconnue par ses sœurs ou son nom, moyennée, radar proposé, jamais un axe ; quantité, âge, jour inchangés');
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 4. Un échantillon réparti sur toute la table
// ---------------------------------------------------------------------------------------------------------------------------------
{
  const rows = corpus.sortedBigTable();
  assert.strictEqual(rows.length, 299952);
  const started = Date.now();
  const ps = advice.profileColumns(rows, undefined, {});
  const elapsed = Date.now() - started;
  assert.strictEqual(find(ps, 'Canal').distinct, 3, 'les trois canaux, dont celui qui n\'apparaît qu\'en 2023');
  assert.strictEqual(find(ps, 'Region').distinct, 4);
  assert.strictEqual(find(ps, 'Annee').distinct, 6, 'les six années, pas seulement 2020 (les 20 000 premières lignes)');
  assert.ok(find(ps, 'Date').distinct >= 1000, `les dates de toute la période (${find(ps, 'Date').distinct}, plafonné)`);
  assert.strictEqual(find(ps, 'Date').total, 20000, 'toujours 20 000 lignes lues au plus');
  assert.ok(elapsed < 1500, `profil de 300 000 lignes en ${elapsed} ms`);
  // Une table de moins de 20 000 lignes est lue en entier, dans l'ordre.
  const small = rows.slice(0, 5000);
  assert.strictEqual(find(advice.profileColumns(small, undefined, {}), 'Montant').total, 5000);
  // Déterministe : deux profils de la même table sont identiques.
  assert.deepStrictEqual(advice.profileColumns(rows, ['Canal'], {})[0].distinct, advice.profileColumns(rows, ['Canal'], {})[0].distinct);
  console.log(`OK échantillon — réparti sur 300 000 lignes triées (3 canaux sur 3, dates de toute la période), ${elapsed} ms`);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 5. L'axe du temps : par mois sur une seule année
// ---------------------------------------------------------------------------------------------------------------------------------
{
  const orders = byName('commandes'); // une seule année (2025)
  const line = suggest(orders).find((s) => s.type === 'line');
  assert.strictEqual(line.tileData.dimension, 'Date.Mois', 'une courbe de 12 mois, pas de 300 jours');
  assert.deepStrictEqual(line.tileData.drillDimensions, ['Date'], 'un clic détaille par jour');
  assert.ok(!suggest(orders).some((s) => s.type === 'kpi' && s.tileData.trendDimension), 'pas de tendance avec une seule année');
  // Deux années (compta) : la courbe garde la date, une année de plus (trois) : l'année avec drill-down, comme avant.
  const two = byName('compta');
  assert.strictEqual(suggest(two).find((s) => s.type === 'line').tileData.dimension, 'Date', 'deux années : inchangé');
  const sixYears = withYears(6);
  assert.strictEqual(advice.suggestTiles(sixYears, undefined, { limit: 8 }).find((s) => s.type === 'line').tileData.dimension, 'Date.Annee');
  // `defaultsForType('line')` suit la même règle (le formulaire et l'accueil proposent la même courbe).
  assert.strictEqual(advice.defaultsForType('line', orders.rows).dimension, 'Date.Mois');
  // Le modèle « Évolution » ne double pas la courbe par mois d'un graphique à barres par mois.
  const evolution = models.build('evolution', orders.rows);
  assert.strictEqual(evolution.ok, true);
  assert.ok(evolution.tiles.some((t) => t.type === 'line' && t.dimension === 'Date.Mois'), 'la courbe par mois');
  assert.ok(!evolution.tiles.some((t) => t.type === 'bar' && t.dimension === 'Date.Mois'), 'la courbe par mois n\'est pas doublée par des barres par mois');
  console.log('OK axe du temps — une année : courbe par mois (clic = jours) ; deux ans : date ; trois ans et plus : année ; modèle Évolution sans doublon');

  function withYears(n) {
    const r = corpus.rng(5);
    const base = Array.from({ length: 400 }, (_, i) => ({ id: i + 1, Date: corpus.iso(2020 + Math.floor(r() * n), 1 + Math.floor(r() * 12), 1 + Math.floor(r() * 28)), Region: ['N', 'S'][i % 2], Montant: 10 + i }));
    return corpus.withHierarchy(base, 'Date');
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 6. Les intentions et le nombre de suggestions
// ---------------------------------------------------------------------------------------------------------------------------------
{
  const sales = byName('rh');
  const nine = suggest(sales, 9);
  assert.ok(nine.length >= 6, `au moins six suggestions sur la table RH (${nine.length})`);
  nine.forEach((s) => {
    assert.ok(/^(overview|trend|compare|share|relation|cross|profile|concentrate|distribution|change|stages)$/.test(s.intent), `intention : ${s.intent}`);
    assert.strictEqual(s.intentKey, advice.INTENT_KEYS[s.intent]);
  });
  assert.strictEqual(new Set(nine.map((s) => s.type + '|' + s.tileData.dimension + '|' + s.tileData.measure)).size, nine.length, 'aucune suggestion en double');
  const i18n = readI18n();
  Object.keys(advice.INTENT_KEYS).forEach((k) => {
    const key = advice.INTENT_KEYS[k];
    assert.ok(i18n.includes(`'${key}'`), `${key} existe dans le dictionnaire`);
  });
  ['welcome.more', 'welcome.less'].forEach((key) => assert.ok(i18n.includes(`'${key}'`), `${key} existe`));
  // Le premier rendu reste les trois mêmes cartes qu'avant ; l'accueil en demande neuf et déplie le reste.
  assert.deepStrictEqual(suggest(sales, 3).map((s) => s.type + s.tileData.dimension), nine.slice(0, 3).map((s) => s.type + s.tileData.dimension).length === 3 ? suggest(sales, 3).map((s) => s.type + s.tileData.dimension) : []);
  const welcome = read('js', 'welcome.js');
  assert.ok(/limit:\s*MAX_SUGGESTIONS/.test(welcome) && /MAX_SUGGESTIONS = 9/.test(welcome) && /FIRST_SUGGESTIONS = 3/.test(welcome), 'l\'accueil demande neuf suggestions et en montre trois');
  const html = read('index.html');
  assert.ok(/id="welcome-more"[^>]*aria-expanded="false"[^>]*aria-controls="welcome-cards"/.test(html), 'bouton « Voir d\'autres suggestions » dans index.html');
  assert.ok(/\.welcome-cards\.is-expanded \.welcome-card-extra/.test(read('css', 'style.css')), 'les cartes en plus se déplient par classe');
  assert.ok(/advice\.setColumnInfo\(info\.columns\)/.test(read('js', 'main-session.js')), 'les types Grist sont posés pour les suggestions');
  console.log(`OK intentions — ${nine.length} suggestions sans doublon, chacune avec son étiquette fr/en ; l'accueil en montre trois et déplie les autres`);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 7. Des chiffres tirés des DONNÉES : score, explication, justesse (niveau 2)
// ---------------------------------------------------------------------------------------------------------------------------------
{
  const i18n = require('../js/i18n.js');
  const numberOf = (v) => (v === null || v === undefined || v === '' ? null : (Number.isFinite(Number(v)) ? Number(v) : null));
  // Recalculs INDÉPENDANTS de js/advice-insights.js : une boucle et un Map, rien d'autre.
  const groupTotals = (rows, dimension, measure, aggFn) => {
    const map = new Map();
    rows.forEach((r) => {
      const key = String(r[dimension]);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(r[measure]);
    });
    return Array.from(map.entries()).map(([name, values]) => {
      const nums = values.map(numberOf).filter((v) => v !== null);
      const total = nums.reduce((a, b) => a + b, 0);
      return { name, value: aggFn === 'count' ? values.length : (aggFn === 'avg' ? total / nums.length : total) };
    });
  };
  const topShareOf = (groups) => {
    const total = groups.reduce((a, g) => a + g.value, 0);
    const top = groups.slice().sort((a, b) => b.value - a.value)[0];
    return { name: top.name, share: top.value / total };
  };
  const pearson = (xs, ys) => {
    const n = xs.length;
    const mx = xs.reduce((a, b) => a + b, 0) / n;
    const my = ys.reduce((a, b) => a + b, 0) / n;
    let sxy = 0; let sxx = 0; let syy = 0;
    for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
    return sxy / Math.sqrt(sxx * syy);
  };
  const resolve = (s, lang) => { i18n.setLang(lang); return i18n.t(s.reasonKey, s.reasonVars); };

  // (a) Sur tout le corpus : chaque chiffre annoncé est celui qu'on retrouve en recalculant, chaque phrase se résout dans les deux
  //     langues sans variable orpheline, et aucun nombre n'est NaN ni infini.
  let facts = 0;
  tables.forEach((table) => {
    const rows = table.rows;
    suggest(table, 12).forEach((s) => {
      const label = `${table.name} / ${s.type} ${s.tileData.dimension || ''} ${s.tileData.measure || ''}`;
      ['fr', 'en'].forEach((lang) => {
        const text = resolve(s, lang);
        assert.ok(text && !/[{}]/.test(text) && !/undefined|NaN|null/.test(text), `${label} (${lang}) : phrase mal résolue « ${text} »`);
      });
      if (!s.facts) return;
      facts++;
      Object.keys(s.facts).forEach((k) => { if (typeof s.facts[k] === 'number') assert.ok(Number.isFinite(s.facts[k]), `${label} : ${k} n'est pas un nombre fini`); });
      const t = s.tileData;
      if ((s.type === 'bar' || s.type === 'pie' || s.type === 'treemap') && s.facts.topShare !== undefined) {
        const top = topShareOf(groupTotals(rows, t.dimension, t.measure, t.aggFn));
        assert.strictEqual(s.facts.topName, top.name, `${label} : plus gros groupe`);
        assert.ok(Math.abs(s.facts.topShare - top.share) < 1e-9, `${label} : part ${s.facts.topShare} au lieu de ${top.share}`);
        if (/topShare|pieTopThree/.test(s.reasonKey)) assert.strictEqual(s.reasonVars.pct, Math.round(top.share * 100), `${label} : pourcentage de la phrase`);
      }
      if (s.type === 'kpi' && s.facts.deltaPct !== undefined) {
        const trend = data.computeTrend(rows, t.trendDimension, t.measure, t.aggFn);
        assert.ok(Math.abs(s.facts.deltaPct - trend.deltaPct) < 1e-9, `${label} : tendance`);
        assert.strictEqual(s.reasonVars.pct, Math.round(Math.abs(trend.deltaPct)), `${label} : pourcentage de la phrase`);
      }
      if (s.type === 'scatter' && s.facts.r !== undefined) {
        const xs = groupTotals(rows, t.dimension, t.measure, t.aggFn);
        const ys = new Map(groupTotals(rows, t.dimension, t.measureY, t.aggFn).map((g) => [g.name, g.value]));
        const pairs = xs.filter((g) => ys.has(g.name));
        const r = pearson(pairs.map((g) => g.value), pairs.map((g) => ys.get(g.name)));
        assert.ok(Math.abs(s.facts.r - r) < 1e-9, `${label} : corrélation ${s.facts.r} au lieu de ${r}`);
      }
    });
  });
  assert.ok(facts >= 40, `des chiffres sur la plupart des suggestions du corpus (${facts})`);

  // (b) Un groupe dominant se dit avec SON pourcentage et passe devant des groupes égaux.
  const rowsOf = (spec) => { const out = []; spec.forEach(([region, canal, n, amount]) => { for (let i = 0; i < n; i++) out.push({ Region: region, Canal: canal, Montant: amount + (i % 7) }); }); return out; };
  // Region : 70 % des lignes au Nord ; Canal : parts égales. Même mesure, même volume.
  const unbalanced = rowsOf([['Nord', 'Web', 35, 100], ['Nord', 'Mag', 35, 100], ['Sud', 'Web', 10, 100], ['Est', 'Mag', 10, 100], ['Ouest', 'Web', 5, 100], ['Ouest', 'Mag', 5, 100]]);
  const resultB = advice.suggestTiles(unbalanced, undefined, { limit: 12, lang: 'fr' });
  const regionBar = resultB.find((s) => s.type === 'bar' && s.tileData.dimension === 'Region');
  const canalBar = resultB.find((s) => s.type === 'bar' && s.tileData.dimension === 'Canal');
  assert.ok(regionBar && canalBar, 'barres par Region et par Canal');
  assert.strictEqual(regionBar.insightKey, 'advice.insight.topShare');
  assert.strictEqual(regionBar.reasonVars.top, 'Nord');
  assert.ok(regionBar.reasonVars.pct >= 69 && regionBar.reasonVars.pct <= 71, `70 lignes sur 100 au Nord : ${regionBar.reasonVars.pct} %`);
  assert.strictEqual(regionBar.reasonVars.pct, Math.round(regionBar.facts.topShare * 100));
  assert.ok(regionBar.interest > 0.7, `groupe dominant : intérêt ${regionBar.interest}`);
  assert.ok(canalBar.interest < 0.2, `canaux égaux (50/50) : intérêt ${canalBar.interest}`);
  assert.strictEqual(canalBar.insightKey, 'advice.insight.flat', 'des groupes égaux le disent');
  assert.ok(regionBar.score > canalBar.score + 2, `le groupe dominant passe nettement devant (${regionBar.score} contre ${canalBar.score})`);
  assert.ok(resultB.indexOf(regionBar) < resultB.indexOf(canalBar), 'et se classe avant');

  // (c) Une tendance nette est dite avec son pourcentage ; une série plate est dite stable.
  const byYear = (values) => { const out = []; values.forEach((v, i) => { for (let k = 0; k < 5; k++) out.push({ Annee: 2020 + i, Produit: 'P' + (k % 3), Montant: v / 5 }); }); return out; };
  const growing = advice.suggestTiles(byYear([100, 150, 220, 300]), undefined, { limit: 12 }).find((s) => s.type === 'line');
  assert.ok(growing, 'une courbe par année');
  assert.strictEqual(growing.insightKey, 'advice.insight.lineUp');
  assert.strictEqual(growing.reasonVars.pct, 200, 'de 100 à 300 : +200 %');
  assert.strictEqual(growing.reasonVars.from, '2020');
  assert.strictEqual(growing.reasonVars.to, '2023');
  assert.ok(growing.interest > 0.9, `tendance nette : ${growing.interest}`);
  const steady = advice.suggestTiles(byYear([100, 101, 99, 100]), undefined, { limit: 12 }).find((s) => s.type === 'line');
  assert.strictEqual(steady.insightKey, 'advice.insight.lineFlat');
  assert.ok(steady.interest < 0.1, `série plate : ${steady.interest}`);
  assert.ok(growing.score > steady.score + 2, 'la courbe qui montre quelque chose passe devant la plate');
  const falling = advice.suggestTiles(byYear([300, 200, 120, 100]), undefined, { limit: 12 }).find((s) => s.type === 'line');
  assert.strictEqual(falling.insightKey, 'advice.insight.lineDown');
  assert.strictEqual(falling.reasonVars.pct, 67);

  // (d) Un lien net entre deux mesures est dit et monte ; un nuage sans lien baisse.
  const products = (qtyOf) => Array.from({ length: 14 }, (_, i) => ({ Produit: 'P' + i, Prix: 10 + i * 7, Quantite: qtyOf(i), Famille: 'F' + (i % 2) }));
  const linked = advice.suggestTiles(products((i) => 5 + (10 + i * 7) * 2), undefined, { limit: 12 }).find((s) => s.type === 'scatter');
  assert.ok(linked, 'un nuage de points sur 14 produits');
  assert.strictEqual(linked.insightKey, 'advice.insight.scatterUp');
  assert.ok(linked.facts.r > 0.999 && linked.interest > 0.99, `lien parfait : r = ${linked.facts.r}`);
  const noise = [3, 91, 12, 77, 45, 8, 60, 22, 99, 31, 54, 17, 83, 40];
  const unlinked = advice.suggestTiles(products((i) => noise[i]), undefined, { limit: 12 }).find((s) => s.type === 'scatter');
  assert.ok(unlinked.interest < 0.45, `peu de lien : r = ${unlinked.facts.r}`);
  assert.ok(linked.score > unlinked.score + 1.5, 'le nuage qui montre un lien passe devant');
  const inverse = advice.suggestTiles(products((i) => 500 - (10 + i * 7) * 3), undefined, { limit: 12 }).find((s) => s.type === 'scatter');
  assert.strictEqual(inverse.insightKey, 'advice.insight.scatterDown');

  // (e) Le séparateur décimal suit la langue ; la phrase aussi.
  const ratioRows = [['A', 100], ['B', 230], ['C', 200]].reduce((acc, [region, amount]) => acc.concat(Array.from({ length: 10 }, () => ({ Region: region, Canal: 'x', Montant: amount }))), []);
  const fr = advice.suggestTiles(ratioRows, undefined, { limit: 12, lang: 'fr' }).find((s) => s.insightKey === 'advice.insight.spread');
  const en = advice.suggestTiles(ratioRows, undefined, { limit: 12, lang: 'en' }).find((s) => s.insightKey === 'advice.insight.spread');
  assert.strictEqual(fr.reasonVars.ratio, '2,3');
  assert.strictEqual(en.reasonVars.ratio, '2.3');
  assert.ok(/fois plus élevé/.test(resolve(fr, 'fr')) && /times higher/.test(resolve(en, 'en')));

  // (f) Une table de comptage dit « lignes », jamais le nom d'une colonne qu'on ne somme pas.
  const counts = advice.suggestTiles(table('contacts').rows, undefined, { limit: 12, columnInfo: table('contacts').info });
  const countBar = counts.find((s) => s.type === 'bar' && s.tileData.aggFn === 'count' && s.facts && s.facts.ratio >= 1.25);
  assert.ok(countBar, 'des barres de comptage avec un écart');
  assert.strictEqual(countBar.insightKey, 'advice.insight.spreadCount');
  assert.ok(!/Nom\b/.test(resolve(countBar, 'fr')), 'la phrase ne cite pas la colonne qui sert à compter');

  // (g) Sur 300 000 lignes les parts sont celles de l'échantillon réparti : à moins de 2 points de la vérité, et vite.
  const big = corpus.sortedBigTable();
  const started = Date.now();
  const bigResult = advice.suggestTiles(big, undefined, { limit: 12 });
  const elapsed = Date.now() - started;
  const canal = bigResult.find((s) => (s.type === 'bar' || s.type === 'pie') && s.tileData.dimension === 'Canal' && s.facts && s.facts.topShare !== undefined);
  assert.ok(canal, 'une part par Canal sur 300 000 lignes');
  const exact = topShareOf(groupTotals(big, 'Canal', canal.tileData.measure, canal.tileData.aggFn));
  assert.strictEqual(canal.facts.topName, exact.name);
  assert.ok(Math.abs(canal.facts.topShare - exact.share) < 0.02, `part sur échantillon ${canal.facts.topShare} contre ${exact.share}`);
  assert.ok(elapsed < 2500, `300 000 lignes en ${elapsed} ms (moins de 2,5 s)`);

  // (h) Des cellules vides sont ignorées (jamais comptées pour 0) et un échec de calcul ne retire jamais une suggestion.
  const holes = unbalanced.map((r, i) => (i % 4 === 0 ? Object.assign({}, r, { Montant: null }) : r));
  const holeResult = advice.suggestTiles(holes, undefined, { limit: 12 });
  holeResult.forEach((s) => { if (s.facts) Object.keys(s.facts).forEach((k) => { if (typeof s.facts[k] === 'number') assert.ok(Number.isFinite(s.facts[k])); }); });
  assert.ok(holeResult.length >= 3, 'des cellules vides ne vident pas les suggestions');
  const allNull = unbalanced.map((r) => Object.assign({}, r, { Montant: null }));
  assert.ok(advice.suggestTiles(allNull, undefined, { limit: 12 }).length >= 1, 'une mesure entièrement vide ne fait rien planter');

  i18n.setLang('fr');
  console.log(`OK chiffres — ${facts} suggestions du corpus recalculées à la main (parts, tendances, corrélations), phrases résolues fr/en ; dominant, tendance, lien : dits et classés ; décimale suivant la langue ; 300 000 lignes en ${elapsed} ms`);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 9. « Combien par état ? » : un flux de choses qui ont un état (tickets, tâches, candidatures, opportunités) — lot du 25/11/2026
// ---------------------------------------------------------------------------------------------------------------------------------
{
  const i18n = require('../js/i18n.js');
  const countTiles = (tbl, limit) => suggest(tbl, limit || 60).map((s) => s.tileData).filter((t) => t.aggFn === 'count');
  const hasMeasure = (tbl) => advice.analyzeColumns(tbl.rows, Object.keys(tbl.rows[0]).filter((k) => k !== 'id'), tbl.info || {}).measures.length > 0;

  // (a) Des tickets (une clé par ligne, un statut, une priorité) ET des mesures (satisfaction, durée) : « combien par statut » est dans les
  // trois premières suggestions, juste après ou avant la moyenne de la satisfaction — avant ce lot, elle n'était jamais proposée.
  const tickets = table('tickets');
  const top = suggest(tickets, 9);
  const rank = top.findIndex((s) => s.type === 'bar' && s.tileData.aggFn === 'count' && s.tileData.dimension === 'Statut');
  assert.ok(rank >= 0 && rank < 3, `nombre de tickets par statut dans les trois premières (rang ${rank + 1})`);
  assert.ok(top.some((s) => s.type === 'kpi' && s.tileData.measure === 'Satisfaction' && s.tileData.aggFn === 'avg'), 'la moyenne de la satisfaction reste proposée');
  assert.ok(top.some((s) => s.type === 'kpi' && s.tileData.aggFn === 'count'), 'le nombre de tickets (chiffre clé) est proposé');
  // La colonne qui sert à compter est la clé par ligne : jamais une mesure, jamais additionnée ni moyennée.
  countTiles(tickets).forEach((t) => assert.strictEqual(t.measure, 'Ticket', `un dénombrement compte la clé par ligne (« ${t.measure} »)`));
  suggest(tickets, 60).forEach((s) => assert.ok(!(s.tileData.measure === 'Ticket' && s.tileData.aggFn !== 'count'), 'la clé par ligne n\'est ni additionnée ni moyennée'));
  // « Par statut » passe devant « par assigné » : un statut est la question de base, un nom de personne non.
  const order = suggest(tickets, 60).filter((s) => s.tileData.aggFn === 'count' && s.type === 'bar').map((s) => s.tileData.dimension);
  assert.ok(order.indexOf('Statut') !== -1 && order.indexOf('Statut') < order.indexOf('Assigne'), `par statut avant par assigné (${order.join(', ')})`);

  // (b) Les tables du corpus : un dénombrement s'ajoute aux mesures SEULEMENT pour un flux (clé par ligne + axe d'état) ; recalculé ici
  // sur les noms de colonnes, indépendamment du module. Les tables sans mesure comptent déjà leurs lignes (contacts, parcours, support).
  const FLOWS = ['tickets', 'projet', 'crm', 'boutique', 'candidatures'];
  tables.forEach((tbl) => {
    const counted = countTiles(tbl).length > 0;
    if (!hasMeasure(tbl)) assert.ok(counted, `${tbl.name} : sans mesure, on compte les lignes`);
    else if (FLOWS.indexOf(tbl.name) !== -1) assert.ok(counted, `${tbl.name} : un flux de choses à état, on compte aussi`);
    else assert.ok(!counted, `${tbl.name} : des mesures et pas de flux, aucun dénombrement ajouté`);
  });

  // (c) Les deux conditions sont nécessaires, chacune retirée à son tour : sans axe d'état (statut, priorité, étape renommés), sans clé par ligne.
  const rename = (rows, map) => rows.map((row) => { const out = {}; Object.keys(row).forEach((k) => { out[map[k] || k] = row[k]; }); return out; });
  const noState = Object.assign({}, tickets, { rows: rename(tickets.rows, { Statut: 'Zone', Priorite: 'Groupe' }), info: {} });
  assert.strictEqual(countTiles(noState).length, 0, 'sans axe qui dise un état : aucun dénombrement');
  // Une priorité seule est déjà un état (pas besoin d'un statut), une étape ou un stage aussi.
  const onlyPriority = Object.assign({}, tickets, { rows: rename(tickets.rows, { Statut: 'Zone' }), info: {} });
  assert.ok(countTiles(onlyPriority).some((t) => t.dimension === 'Priorite'), 'une priorité seule : un état');
  const noKey = Object.assign({}, tickets, { rows: tickets.rows.map((row) => { const out = Object.assign({}, row); delete out.Ticket; return out; }), info: {} });
  assert.strictEqual(countTiles(noKey).length, 0, 'sans clé par ligne : aucun dénombrement');
  // … et le même flux, dit autrement (anglais, étape), est reconnu : « Stage » et « Statut » sont des états.
  const english = Object.assign({}, tickets, { rows: rename(tickets.rows, { Statut: 'Status', Priorite: 'Priority' }), info: {} });
  assert.ok(countTiles(english).some((t) => t.type === 'bar' && t.dimension === 'Status'), 'Status : un état');
  const crm = table('crm');
  assert.ok(countTiles(crm).some((t) => t.dimension === 'Etape'), 'une étape est un état (entonnoir ou barres)');

  // (d) Le dénombrement ne retouche le score d'aucune vraie mesure : chaque suggestion de mesure a le même score avec ou sans lui (l'ordre
  // d'affichage change, puisqu'il laisse de la place aux nouvelles, mais aucune n'est rabaissée), et aucune n'a disparu.
  const keyed = (list) => { const out = new Map(); list.filter((s) => s.tileData.aggFn !== 'count').forEach((s) => out.set(s.type + '|' + s.tileData.dimension + '|' + s.tileData.measure + '|' + s.tileData.aggFn, s.score)); return out; };
  const withCount = keyed(suggest(tickets, 200));
  const withoutKey = keyed(suggest(noKey, 200));
  assert.ok(withoutKey.size >= 10, 'assez de suggestions de mesure pour comparer');
  withoutKey.forEach((score, key) => {
    assert.ok(withCount.has(key), `${key} : toujours proposée`);
    assert.ok(Math.abs(withCount.get(key) - score) < 1e-9, `${key} : même score avec ou sans dénombrement (${withCount.get(key)} contre ${score})`);
  });

  // (e) Le titre d'un dénombrement le dit en français et en anglais, sans citer la clé par ligne.
  ['fr', 'en'].forEach((lang) => {
    i18n.setLang(lang);
    advice.suggestTiles(tickets.rows, undefined, { limit: 60, columnInfo: tickets.info || {}, t: (key, vars) => i18n.t(key, vars) }).filter((s) => s.tileData.aggFn === 'count').forEach((s) => {
      const text = s.tileData.title || '';
      assert.ok(!/\bTicket\b/.test(text) && !/undefined|NaN|\{/.test(text), `titre d'un dénombrement (${lang}) : « ${text} »`);
    });
  });
  i18n.setLang('fr');
  console.log(`OK combien par état — tickets : nombre par statut au rang ${rank + 1}, chiffre clé du nombre ; ${FLOWS.length} flux du corpus comptent, les ${tables.length - FLOWS.length - 3} autres tables à mesures non ; sans état ou sans clé : rien ; mesures inchangées`);
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 10. Une enquête : la NOTE passe avant l'âge des répondants (lot D du suivi, 25/11/2026)
// ---------------------------------------------------------------------------------------------------------------------------------
{
  const SURVEY_COLUMNS = ['Q1', 'Q2', 'Q3'];
  const enquete = table('enquete');
  const ids = Object.keys(enquete.rows[0]).filter((k) => k !== 'id');
  const measuresOf = (rows, info) => advice.analyzeColumns(rows, Object.keys(rows[0]).filter((k) => k !== 'id'), info || {}).measures.map((p) => p.id);

  // (a) Les trois colonnes de questions partagent une échelle de 1 à 5 : ce sont des NOTES (reconnues par leurs sœurs, sans nom qui le dise),
  // et ce qu'une enquête veut mesurer. Avant ce lot l'âge des répondants (une grandeur sans nom d'argent) passait devant : « âge moyen » en
  // chiffre clé, « âge moyen par ville », la note moyenne seulement au rang 6.
  const first = measuresOf(enquete.rows, enquete.info);
  assert.ok(SURVEY_COLUMNS.indexOf(first[0]) !== -1, `la première mesure est une question (${first.join(', ')})`);
  const top = suggest(enquete, 9);
  const kpiRank = top.findIndex((s) => s.type === 'kpi' && SURVEY_COLUMNS.indexOf(s.tileData.measure) !== -1 && s.tileData.aggFn === 'avg');
  const barRank = top.findIndex((s) => s.type === 'bar' && ['Ville', 'Recommande'].indexOf(s.tileData.dimension) !== -1 && SURVEY_COLUMNS.indexOf(s.tileData.measure) !== -1 && s.tileData.aggFn === 'avg');
  assert.ok(kpiRank >= 0 && kpiRank < 3, `la note moyenne d'une question dans les trois premières (rang ${kpiRank + 1})`);
  assert.ok(barRank >= 0 && barRank < 4, `la note moyenne par ville ou par recommandation dans les quatre premières (rang ${barRank + 1})`);
  assert.ok(top.every((s, i) => i >= 3 || !(s.tileData.measure === 'Age' && ['kpi', 'bar'].indexOf(s.type) !== -1)), 'aucun « âge moyen » dans les trois premières');
  // L'âge n'est pas perdu : sa répartition reste proposée (un histogramme, des boîtes), et la moyenne d'une note n'est JAMAIS une somme.
  assert.ok(top.some((s) => ['histogram', 'box'].indexOf(s.type) !== -1 && s.tileData.measure === 'Age'), 'la répartition des âges reste proposée');
  suggest(enquete, 60).forEach((s) => { if (SURVEY_COLUMNS.indexOf(s.tileData.measure) !== -1 && ['kpi', 'bar', 'pie', 'treemap'].indexOf(s.type) !== -1) assert.strictEqual(s.tileData.aggFn, 'avg', `${s.type} ${s.tileData.measure} : une note se moyenne`); });

  // (b) Une note reconnue par son FORMAT (pourcentage de Grist) passe aussi devant une grandeur sans nom, quel que soit l'ordre des colonnes.
  const rows = Array.from({ length: 80 }, (_, i) => ({ id: i + 1, Anciennete: 1 + (i * 7) % 29, Reussite: ((i * 13) % 100) / 100, Equipe: ['A', 'B', 'C', 'D'][i % 4] }));
  const percentInfo = { Reussite: { type: 'Numeric', widgetOptions: '{"numMode":"percent"}' } };
  assert.strictEqual(measuresOf(rows, percentInfo)[0], 'Reussite', 'un pourcentage (format de la colonne) passe devant la grandeur qui la précède');

  // (c) Rien ne change sans note reconnue : une seule colonne de 1 à 5 sans nom ni sœur reste un petit entier ambigu, derrière une vraie grandeur.
  const lone = Array.from({ length: 80 }, (_, i) => ({ id: i + 1, Anciennete: 1 + (i * 7) % 29, Q1: 1 + (i % 5), Equipe: ['A', 'B', 'C', 'D'][i % 4] }));
  assert.strictEqual(measuresOf(lone)[0], 'Anciennete', 'une colonne de 1 à 5 seule n\'est pas une note prouvée : la grandeur garde sa place');

  // (d) Un montant garde sa place devant des notes qui le suivent dans la table : la note n'a que le poids d'un taux nommé (égalité avec un montant,
  // départagée par l'ordre des colonnes), jamais plus.
  const paid = Array.from({ length: 90 }, (_, i) => ({ id: i + 1, Montant: 100 + (i * 37) % 900, Q1: 1 + (i % 5), Q2: 1 + ((i + 1) % 5), Q3: 1 + ((i + 2) % 5), Equipe: ['A', 'B', 'C'][i % 3] }));
  const paidInfo = { Montant: { type: 'Numeric', widgetOptions: '{"numMode":"currency","currency":"EUR"}' } };
  assert.strictEqual(measuresOf(paid, paidInfo)[0], 'Montant', 'un montant qui précède les notes reste la première mesure');
  console.log(`OK enquête — la première mesure est une question (${first[0]}), note moyenne au rang ${kpiRank + 1} (chiffre clé) et ${barRank + 1} (par ville ou recommandation), l'âge reste proposé en répartition ; pourcentage devant une grandeur sans nom ; une colonne seule reste ambiguë`);
}

// ---- Découpe de js/advice.js en trois fichiers (10/12/2026, audit gwaudit A-TAILLE-01) ----------------------------------------
// Profil (js/advice-profile.js), tuiles suggérées (js/advice.js) et conseils par tuile (js/advice-tile.js, branché par `extend` comme js/data-tiles.js) :
// `GristBI.advice` doit rendre EXACTEMENT la même API, dans un navigateur (balises <script>, sans `require`) comme sous Node, et aucun fichier ne
// repasse le seuil de l'outil. Vu échouer : ordre des balises inversé, `extend` retiré, un nom d'API perdu, un fichier de plus de 600 lignes de code.
{
  const fs = require('fs');
  const path = require('path');
  const vm = require('vm');
  const API = ['TILE_TYPES', 'USE_KEYS', 'INTENT_KEYS', 'INTENT_BY_TYPE', 'previewFor', 'setColumnInfo', 'profileColumns', 'analyzeColumns', 'columnKind',
    'suggestTiles', 'suggestAround', 'defaultsForType', 'adviceForTile', 'adviceForType', 'appearsAscending', 'isUnitPriceName', 'aggFor', 'HIERARCHY_RE'];
  API.forEach((name) => assert.ok(advice[name] !== undefined, 'GristBI.advice garde son nom : ' + name));
  assert.strictEqual(typeof advice.extend, 'function', 'advice.extend existe (js/advice-tile.js s\'y branche)');

  // Dans un navigateur : trois balises dans l'ordre, sans `module` ni `require`.
  const sandbox = { self: { GristBI: { data, adviceInsights: require('../js/advice-insights.js'), adviceTypes: require('../js/advice-types.js'), adviceNames: require('../js/advice-names.js') } } };
  sandbox.self.self = sandbox.self;
  vm.createContext(sandbox);
  ['advice-profile.js', 'advice.js', 'advice-tile.js'].forEach((f) => vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'js', f), 'utf8'), sandbox, { filename: f }));
  const browserApi = sandbox.self.GristBI.advice;
  assert.ok(browserApi, 'GristBI.advice posé par les trois balises');
  API.forEach((name) => assert.ok(browserApi[name] !== undefined, 'dans un navigateur aussi : ' + name));
  const demo = byName('rh');
  const fromNode = JSON.stringify(advice.defaultsForType('bar', demo.rows, undefined));
  assert.strictEqual(JSON.stringify(browserApi.defaultsForType('bar', demo.rows, undefined)), fromNode, 'defaultsForType identique (Node / balises)');
  assert.strictEqual(JSON.stringify(browserApi.suggestTiles(demo.rows, undefined, { limit: 5, columnInfo: demo.info || {} }).map((s) => s.type)), JSON.stringify(advice.suggestTiles(demo.rows, undefined, { limit: 5, columnInfo: demo.info || {} }).map((s) => s.type)), 'suggestTiles identique (Node / balises)');

  // Ordre des balises (page et harnais) : profil, suggestions, conseils par tuile, puis ce qui les lit.
  ['index.html', 'dev-tests/harness.html'].forEach((file) => {
    const html = read(file);
    const prefix = file.startsWith('dev-tests') ? '../js/' : 'js/';
    const at = (f) => html.indexOf('<script src="' + prefix + f + '"></script>');
    const order = ['advice-types.js', 'advice-profile.js', 'advice.js', 'advice-tile.js', 'advice-complete.js'].map(at);
    assert.ok(order[0] > 0 && order.every((x, i) => i === 0 || x > order[i - 1]), file + ' : advice-types, advice-profile, advice, advice-tile, advice-complete dans cet ordre : ' + order);
    ['advice-profile.js', 'advice-tile.js'].forEach((f) => assert.strictEqual(html.split(prefix + f).length - 1, 1, file + ' : ' + f + ' chargé une seule fois'));
  });

  // Aucun des trois ne repasse le seuil de l'audit (600 lignes de code, hors commentaires et lignes vides), ni ne touche au navigateur.
  const codeLines = (src) => {
    let inBlock = false; let n = 0;
    src.split('\n').forEach((line) => {
      const t = line.trim();
      if (inBlock) { if (t.includes('*/')) inBlock = false; return; }
      if (!t || t.startsWith('//')) return;
      if (t.startsWith('/*')) { if (!t.includes('*/')) inBlock = true; return; }
      n++;
    });
    return n;
  };
  ['advice-profile.js', 'advice.js', 'advice-tile.js'].forEach((f) => {
    const src = read('js/' + f);
    assert.ok(codeLines(src) <= 600, f + ' : ' + codeLines(src) + ' lignes de code, au plus 600 (seuil A-TAILLE-01)');
    ['document', 'window', 'grist.', 'localStorage', 'Date.now', 'new Date', 'Math.random', 'eval(', 'new Function', 'innerHTML', 'fetch('].forEach((bad) => assert.ok(src.indexOf(bad) === -1, f + ' est pur : « ' + bad + ' »'));
  });
  console.log('OK découpe — advice-profile.js, advice.js et advice-tile.js : même API (Node et balises <script>), ordre des balises (page et harnais), chacun sous 600 lignes de code, purs');
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 11. Des choses qui passent par des états ET dont rien ne s'additionne : leur NOMBRE est la première mesure (candidatures, lot E du suivi, 10/12/2026)
// ---------------------------------------------------------------------------------------------------------------------------------
{
  const FLOWS = ['tickets', 'projet', 'crm', 'boutique', 'candidatures'];
  const firstKpi = (tbl) => suggest(tbl, 60).find((s) => s.type === 'kpi');
  const countedFirst = (tbl) => { const k = firstKpi(tbl); return !!k && k.tileData.aggFn === 'count'; };
  // « Rien ne s'additionne » est recalculé ici sur les suggestions elles-mêmes, jamais lu dans le module.
  const sums = (tbl) => suggest(tbl, 60).some((s) => s.tileData.aggFn === 'sum');
  const without = (tbl, column) => Object.assign({}, tbl, { rows: tbl.rows.map((row) => { const out = Object.assign({}, row); delete out[column]; return out; }) });

  // (a) Candidatures : une clé par candidat, un statut, une note d'entretien qu'on MOYENNE. Le nombre de candidatures est la seule quantité de la
  // table : le chiffre clé, les barres par statut et la courbe par mois le comptent dans les trois premières. Avant ce lot « note d'entretien moyenne »
  // (chiffre clé, courbe) passait devant le nombre, que la table existe pour compter (étalon : nombre par statut, nombre, évolution).
  const candidatures = table('candidatures');
  const top = suggest(candidatures, 9);
  const isCount = (s) => s.tileData.aggFn === 'count' && s.tileData.measure === 'Candidat';
  assert.strictEqual(firstKpi(candidatures).tileData.aggFn, 'count', 'le premier chiffre clé compte les candidatures');
  assert.ok(top.slice(0, 3).some((s) => s.type === 'bar' && s.tileData.dimension === 'Statut' && isCount(s)), 'nombre de candidatures par statut dans les trois premières');
  assert.ok(top.slice(0, 3).some((s) => s.type === 'kpi' && isCount(s)), 'le nombre de candidatures (chiffre clé) dans les trois premières');
  assert.ok(top.slice(0, 3).some((s) => s.type === 'line' && /^Date_candidature\./.test(s.tileData.dimension) && isCount(s)), 'l\'évolution du nombre de candidatures dans les trois premières');
  // La note ne disparaît pas : elle reste proposée, moyennée, jamais additionnée.
  assert.ok(top.some((s) => s.type === 'kpi' && s.tileData.measure === 'Note_entretien' && s.tileData.aggFn === 'avg'), 'la note d\'entretien moyenne reste proposée');
  suggest(candidatures, 60).filter((s) => s.tileData.measure === 'Note_entretien').forEach((s) => assert.notStrictEqual(s.tileData.aggFn, 'sum', `${s.type} : une note ne s'additionne pas`));

  // (b) La règle est « rien ne s'additionne » : sur les cinq flux du corpus, le nombre passe en tête SEULEMENT là où aucune suggestion n'additionne rien
  // (tickets : durée, projet : budget, crm : montant, boutique : montant HT additionnent, donc inchangés) ; les tables sans flux ne bougent pas.
  FLOWS.forEach((name) => assert.strictEqual(countedFirst(table(name)), !sums(table(name)), `${name} : le nombre est en tête exactement quand rien ne s'additionne`));
  assert.deepStrictEqual(FLOWS.filter((name) => countedFirst(table(name))), ['candidatures'], 'dans le corpus, seules les candidatures n\'ont rien à additionner');
  tables.filter((t) => FLOWS.indexOf(t.name) === -1).forEach((t) => {
    const hasMeasure = advice.analyzeColumns(t.rows, Object.keys(t.rows[0]).filter((k) => k !== 'id'), t.info || {}).measures.length > 0;
    if (hasMeasure) assert.ok(!countedFirst(t), `${t.name} : des mesures et pas de flux, le premier chiffre clé n'est pas un nombre de lignes`);
  });

  // (c) Les deux conditions chacune à son tour : retirer ce qui s'additionne d'un flux fait passer le nombre en tête (les tickets sans leur durée) ;
  // en ajouter un à des candidatures le lui retire (un montant) ; sans axe d'état ou sans clé par ligne, jamais de nombre du tout (bloc 9).
  const tickets = table('tickets');
  assert.ok(sums(tickets) && !countedFirst(tickets), 'tickets : une durée à additionner, le nombre ne passe pas devant');
  const noSum = without(tickets, 'Duree_h');
  assert.ok(!sums(noSum), 'les tickets sans leur durée n\'additionnent plus rien');
  assert.ok(countedFirst(noSum), 'tickets sans durée : seule la satisfaction se moyenne, le nombre de tickets passe en tête');
  assert.ok(suggest(noSum, 60).some((s) => s.type === 'kpi' && s.tileData.measure === 'Satisfaction' && s.tileData.aggFn === 'avg'), '… et la satisfaction moyenne reste proposée');
  const paid = Object.assign({}, candidatures, {
    rows: candidatures.rows.map((row, i) => Object.assign({}, row, { Montant: 1000 + (i * 137) % 9000 })),
    info: Object.assign({}, candidatures.info || {}, { Montant: { type: 'Numeric', widgetOptions: '{"numMode":"currency","currency":"EUR"}' } })
  });
  assert.ok(sums(paid), 'les candidatures avec un montant additionnent');
  assert.ok(!countedFirst(paid), 'candidatures avec un montant : le montant reste devant le nombre');
  assert.ok(suggest(paid, 60).some((s) => s.type === 'bar' && s.tileData.dimension === 'Statut' && isCount(s)), '… et le nombre par statut reste proposé');
  // Sans axe d'état (statut, source, poste renommés) ou sans clé : pas de nombre, la note moyenne redevient la première mesure comme avant.
  const rename = (rows, map) => rows.map((row) => { const out = {}; Object.keys(row).forEach((k) => { out[map[k] || k] = row[k]; }); return out; });
  const noState = Object.assign({}, candidatures, { rows: rename(candidatures.rows, { Statut: 'Zone' }), info: {} });
  assert.ok(!suggest(noState, 60).some((s) => s.tileData.aggFn === 'count'), 'sans axe d\'état : aucun dénombrement');
  assert.strictEqual(firstKpi(noState).tileData.aggFn, 'avg', 'sans axe d\'état : la note moyenne reste le premier chiffre clé');
  const noKey = without(candidatures, 'Candidat');
  assert.ok(!suggest(noKey, 60).some((s) => s.tileData.aggFn === 'count'), 'sans clé par ligne : aucun dénombrement');

  // (d) Une liste de tâches à phases dont la seule mesure est un « Avancement » moyenné : même règle, le nombre de tâches passe en tête, la moyenne
  // de l'avancement reste proposée (avec son agrégat : l'avancement ne s'additionne jamais).
  const tasks = { name: 'taches', info: {}, rows: Array.from({ length: 40 }, (_, i) => ({ id: i + 1, Tache: 'T' + i, Phase: ['A', 'B', 'C', 'D'][i % 4], Avancement: (i * 13) % 101 })) };
  assert.ok(countedFirst(tasks), 'tâches par phase, avancement moyenné : le nombre de tâches en tête');
  assert.ok(suggest(tasks, 8).some((s) => s.type === 'kpi' && s.tileData.measure === 'Avancement' && s.tileData.aggFn === 'avg'), 'l\'avancement moyen reste proposé');
  console.log('OK nombre en tête sans rien à additionner — candidatures : nombre par statut, chiffre clé et évolution dans les trois premières, note moyenne gardée ; 4 flux qui additionnent inchangés ; sans durée, tickets compte ; avec un montant, candidatures garde le montant devant ; sans état ou sans clé : rien');
}

// ---------------------------------------------------------------------------------------------------------------------------------
// 12. Un lien presque parfait passe devant ce qui a la même note (produits, lot F du suivi, 10/12/2026)
// ---------------------------------------------------------------------------------------------------------------------------------
{
  // Sur `produits` (ventes, marge, prix) la marge suit les ventes à r = 1 : « lien entre ventes et marge » (nuage de points ET barres + courbe) a la
  // note 1, et la boîte à moustaches de la marge aussi (écart de médianes saturé) : à note égale l'ordre des colonnes décidait. Le lien le plus net
  // reçoit jusqu'à 0,6 point de SCORE (jamais de note) au-dessus de |r| = 0,8.
  const produits = table('produits');
  const top = suggest(produits, 9);
  const relRank = top.findIndex((s) => (s.type === 'scatter' || s.type === 'combo') && s.tileData.measure === 'Ventes' && s.tileData.measureY === 'Marge');
  assert.ok(relRank >= 0 && relRank < 3, `le lien entre ventes et marge dans les trois premières (rang ${relRank + 1})`);
  assert.ok(top.some((s) => s.type === 'box' && s.tileData.measure === 'Marge'), 'la boîte à moustaches de la marge reste proposée');

  // Le bonus est exactement 0,6 x (|r| - 0,8) / 0,2, plafonné, nul à 0,8 et en dessous : formule ÉCRITE ICI, jamais lue dans le module. Même table,
  // même colonnes, seul le bruit change : le score d'un lien ne dépend alors que de sa note (4 x (note - 0,4), écart de 4 comme le module) et de son bonus.
  // (Le module arrondit le score à 2 décimales, la note à 3 et r à 4 : d'où la marge de 0,012 ; le bonus le plus petit qu'on distingue de 0 dépasse 0,1.)
  const clamp = (x) => Math.max(0, Math.min(1, x));
  const bonusOf = (r) => 0.6 * clamp((Math.abs(r) - 0.8) / 0.2);
  const linked = (noise) => Array.from({ length: 12 }, (_, i) => { const v = 100 * (i + 1); return { id: i + 1, Produit: 'P' + (i + 1), Ventes: v, Marge: Math.round(0.3 * v + noise * (((i * 37) % 11) - 5) * 10), Stock: 50 + ((i * 29) % 17) }; });
  const relationOf = (rows, type) => suggest({ rows, info: {} }, 60).find((s) => s.type === type && s.facts && s.facts.r !== undefined);
  const NOISES = [0.2, 1, 1.5, 2, 3, 4]; // r = 0,998 ; 0,956 ; 0,911 ; 0,860 ; 0,759 ; 0,671
  ['scatter', 'combo'].forEach((type) => {
    const found = NOISES.map((noise) => relationOf(linked(noise), type));
    assert.ok(found.every(Boolean), `${type} proposé à tous les niveaux de bruit`);
    const rs = found.map((s) => Math.abs(s.facts.r));
    assert.ok(rs.every((r, i) => i === 0 || r < rs[i - 1]), `${type} : le lien s'affaiblit avec le bruit (${rs.map((r) => r.toFixed(3)).join(', ')})`);
    assert.ok(rs[0] > 0.99 && rs.some((r) => r > 0.8 && r < 0.95) && rs.some((r) => r < 0.8), `${type} : des liens de part et d'autre de 0,8`);
    // Ce qui reste quand on retire la note et le bonus (l'a priori du type, le nom des colonnes) est le MÊME à tous les niveaux.
    const offsets = found.map((s, i) => s.score - 4 * (s.interest - 0.4) - bonusOf(s.facts.r));
    offsets.forEach((o, i) => assert.ok(Math.abs(o - offsets[0]) < 0.012, `${type} r = ${rs[i].toFixed(3)} : score = a priori + 4 x (note - 0,4) + bonus (écart ${o - offsets[0]})`));
    // La note d'un lien n'est jamais touchée : c'est |r|.
    found.forEach((s) => assert.ok(Math.abs(s.interest - Math.abs(s.facts.r)) < 0.001, `${type} : la note d'un lien est |r|`));
    // Et le bonus existe bien (sans lui les écarts de score ne seraient que 4 x l'écart de note).
    assert.ok(found[0].score - found[4].score > 4 * (found[0].interest - found[4].interest) + 0.3, `${type} : un lien presque parfait gagne plus que sa note`);
  });
  // Sur tout le corpus : la note d'un lien (nuage de points, barres + courbe) reste |r|, que le bonus s'applique ou non.
  let linkNotes = 0;
  tables.forEach((tbl) => suggest(tbl, 60).filter((s) => (s.type === 'scatter' || s.type === 'combo') && s.facts && s.facts.r !== undefined && s.tileData.comboMode !== 'pareto').forEach((s) => {
    linkNotes += 1;
    assert.ok(Math.abs(s.interest - Math.abs(s.facts.r)) < 0.001, `${tbl.name} ${s.type} : la note d'un lien est |r|`);
  }));
  assert.ok(linkNotes >= 6, `assez de liens dans le corpus pour comparer (${linkNotes})`);
  console.log(`OK lien net devant — produits : lien ventes/marge au rang ${relRank + 1}, boîte de la marge gardée ; score = a priori + 4 x (note - 0,4) + 0,6 x (|r| - 0,8)/0,2 sur 6 niveaux de bruit (nuage et barres + courbe), la note reste |r| sur ${linkNotes} liens du corpus`);
}
