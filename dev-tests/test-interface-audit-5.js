/*
 * Audit de l'interface du 23/12/2026, lot 3 « Des mots courts », changement 11 — sans navigateur :
 *   node dev-tests/test-interface-audit-5.js
 *
 * La liste des mots validée par Antoine (carte de décision du 23/12/2026 : « tableau de bord » partout, jamais « rapport ») :
 *  - les champs du formulaire et les types de tuile portent les mots de la liste, en français et en anglais ;
 *  - aucun texte (dictionnaire, page, modèles, vitrine, README) ne reprend un mot retiré ; les exceptions sont écrites une à une, avec leur raison,
 *    et une exception qui ne sert plus se voit ;
 *  - le texte écrit dans la page (lu avant la traduction) est celui du dictionnaire, pour chaque élément traduit ;
 *  - la légende d'un calcul dans le temps passe par le dictionnaire (elle restait en français dans l'interface anglaise).
 *
 * Tout est rejoué sur des VERSIONS FAUTIVES : chacune doit être vue. Le rendu à 700 × 400 se joue dans Chromium (`dev-tests/test-browser.js`, scénarios
 * « audit de l'interface, mots courts », `TEST_BROWSER_ONLY=audit5`).
 */
'use strict';
const { assert, createChecks, loadInVm } = require('./lib/shared.js');
const { read } = require('./lib/helpers.js');
const { KEPT, retiredIn } = require('./lib/short-words.js');

const checks = createChecks({ normalize: (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value))) });
const { ok, eq } = checks;

const FILES = {
  app: ['js', 'i18n-strings-app.js'], panels: ['js', 'i18n-strings-panels.js'], advice: ['js', 'i18n-strings-advice.js'],
  html: ['index.html'], harness: ['dev-tests', 'harness.html'], data: ['js', 'data.js'], charts: ['js', 'charts-extra.js'],
  exports: ['js', 'data-export.js'], models: ['modeles', 'modeles.json'], showcase: ['vitrine', 'vitrine.json'], readme: ['README.md']
};
const sources = () => Object.fromEntries(Object.entries(FILES).map(([key, parts]) => [key, read(...parts)]));

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Les mots de la liste, là où la personne les lit
// ---------------------------------------------------------------------------------------------------------------------------------------------
const WORDS = {
  'tileForm.dimension.label': ['Regrouper par', 'Group by'],
  'tileForm.measure.label': ['Valeur', 'Value'],
  'tileForm.agg.label': ['Calcul', 'Calculation'],
  'tileForm.type.kpi': ['Chiffre clé', 'Key figure'],
  'tileForm.type.box': ['Moustaches', 'Box plot'],
  'tileForm.type.scatter': ['Points / bulles', 'Scatter / bubbles'],
  'tileForm.measureMode.ytd': ['Cumul depuis janvier', 'Total since January'],
  'tileForm.measureMode.yoy': ['Comparé à l’année d’avant', 'Compared with last year'],
  'tileForm.columnDimension.label': ['Colonnes', 'Columns'],
  'tileForm.measureY.label': ['Valeur Y', 'Y value'],
  'tileForm.drill.label': ['Détailler par', 'Drill down by'],
  'tileForm.trend.label': ['Évolution par', 'Change by'],
  'tilePanel.title.add': ['Ajouter une tuile', 'Add a tile'],
  'blend.title': ['Relier une autre table', 'Link another table'],
  'topbar.title': ['Grist BI', 'Grist BI']
};

function checkDictionary(dictionary) {
  Object.entries(WORDS).forEach(([key, [fr, en]]) => {
    ok(dictionary[key], key + ' existe');
    eq([dictionary[key].fr, dictionary[key].en], [fr, en], key + ' : le mot de la liste');
  });
  const found = [];
  const used = new Set();
  Object.entries(dictionary).forEach(([key, entry]) => ['fr', 'en'].forEach((lang) => {
    const word = retiredIn(entry[lang], lang);
    if (!word) return;
    if (KEPT[key]) used.add(key);
    else found.push(`${key} (${lang}) : « ${word} »`);
  }));
  eq(found, [], 'aucun texte de l\'interface ne reprend un mot retiré');
  eq(Object.keys(KEPT).filter((key) => !used.has(key)), [], 'chaque exception sert encore');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// La page, avant toute traduction
// ---------------------------------------------------------------------------------------------------------------------------------------------
const plain = (text) => text.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
const ATTRIBUTES = { 'data-i18n-title': 'title', 'data-i18n-aria': 'aria-label', 'data-i18n-placeholder': 'placeholder' };

function checkPage(page, dictionary, name) {
  const html = page.replace(/<!--[\s\S]*?-->/g, '');
  const wrong = [];
  let read = 0;
  const compare = (key, written) => {
    read += 1;
    if (!dictionary[key]) wrong.push(key + ' : inconnu du dictionnaire');
    else if (plain(written) !== plain(dictionary[key].fr)) wrong.push(`${key} : la page dit « ${plain(written)} »`);
  };
  for (const tag of html.matchAll(/<([a-z0-9]+)((?:\s+[a-z0-9-]+(?:="[^"]*")?)*)\s*\/?>/gi)) {
    const attributes = Object.fromEntries(Array.from(tag[2].matchAll(/([a-z0-9-]+)(?:="([^"]*)")?/gi), (m) => [m[1], m[2]]));
    const start = tag.index + tag[0].length;
    const inside = () => html.slice(start, html.indexOf('</' + tag[1], start));
    ['data-i18n', 'data-i18n-html'].forEach((attribute) => { if (attributes[attribute]) compare(attributes[attribute], inside()); });
    // Un attribut que la page n'écrit pas encore est posé par la traduction : rien à comparer.
    Object.entries(ATTRIBUTES).forEach(([attribute, target]) => { if (attributes[attribute] && attributes[target] !== undefined) compare(attributes[attribute], attributes[target]); });
  }
  ok(read > 300, `${name} : les textes de la page sont lus (${read})`);
  eq(wrong, [], name + ' : le texte écrit dans la page est celui du dictionnaire');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Un calcul dans le temps : la légende suit la langue, l'export dit les mêmes mots
// ---------------------------------------------------------------------------------------------------------------------------------------------
function checkTimeSeries(src, dictionary) {
  const series = Array.from(src.data.matchAll(/\{ label: '([^']+)', labelKey: '([^']+)'/g), (m) => [m[2], m[1]]);
  eq(series.map(([key]) => key), ['tileForm.measureMode.ytd', 'tileForm.measure.label', 'chart.yoy.previous', 'tileForm.measureMode.cumulative'], 'les quatre séries ont leur clé');
  series.forEach(([key, label]) => eq(label, dictionary[key] && dictionary[key].fr, key + ' : l\'export et l\'écran disent le même mot'));
  ok(src.charts.includes('name: t(s.labelKey), data: s.data'), 'la légende passe par le dictionnaire');
  ok(!/name: s\.label\b/.test(src.charts), 'la légende n\'est jamais le mot français de l\'export');
  ok(!/'(?:Agrégat|Mesure|Dimension)'/.test(src.exports.replace(/^\s*\/\/.*$/gm, '')), 'les en-têtes de l\'export Excel portent les mots de la liste');
  ok(src.exports.includes("['Calcul', 'Valeur'"), 'l\'export d\'une valeur seule dit « Calcul » et « Valeur »');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Ce que GFS et la page d'accueil du projet montrent
// ---------------------------------------------------------------------------------------------------------------------------------------------
function checkOutside(src) {
  const bilingual = [];
  JSON.parse(src.models).forEach((model) => { bilingual.push(['modèle ' + model.id, model.nom], ['modèle ' + model.id, model.description]); });
  const showcase = JSON.parse(src.showcase);
  bilingual.push(['vitrine', showcase.description]);
  showcase.captures.forEach((capture) => bilingual.push(['vitrine ' + capture.fichier, capture.legende]));
  const found = [];
  bilingual.forEach(([name, text]) => {
    const word = retiredIn(text.fr, 'fr') || (/^Trend over time$/.test(text.en) ? '' : retiredIn(text.en, 'en'));
    if (word) found.push(`${name} : « ${word} »`);
    if (/\bpages?\b/i.test(text.fr + ' ' + text.en)) found.push(name + ' : « page » (un onglet)');
  });
  eq(found, [], 'modèles et vitrine parlent comme l\'interface');
  // README : le résumé anglais commence à son titre ; le reste est en français. « Drill-down » y est expliqué une fois, entre guillemets.
  const [french, english] = src.readme.split('## English summary');
  ok(english, 'le README garde son résumé anglais');
  eq((french.match(/\bvisualisations?\b|\bKPI\b|\bYTD\b|\bN-1\b|boîte à moustaches|\bagrégat\b|\bla mesure\b/gi) || []), [], 'README : les mots retirés ne reviennent pas');
  eq((english.match(/\bvisuali[sz]ations?\b|\bKPIs?\b|\byear-to-date\b/gi) || []), [], 'README, résumé anglais : idem');
}

function verify(src) {
  const dictionary = {};
  ['app', 'panels', 'advice'].forEach((name) => Object.assign(dictionary, loadInVm(src[name], name + '.js')));
  ok(Object.keys(dictionary).length > 900, 'le dictionnaire entier est lu');
  checkDictionary(dictionary);
  checkPage(src.html, dictionary, 'index.html');
  checkPage(src.harness, dictionary, 'harness.html');
  ok(src.html.includes('<title>Grist BI</title>'), 'l\'onglet du navigateur dit le nom du produit');
  checkTimeSeries(src, dictionary);
  checkOutside(src);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Versions fautives
// ---------------------------------------------------------------------------------------------------------------------------------------------
const MUTANTS = [
  ['« Dimension » revient', 'app', "'tileForm.dimension.label': { fr: 'Regrouper par'", "'tileForm.dimension.label': { fr: 'Dimension'"],
  ['« Measure » revient en anglais', 'app', "'tileForm.measure.label': { fr: 'Valeur', en: 'Value' }", "'tileForm.measure.label': { fr: 'Valeur', en: 'Measure' }"],
  ['« Drill-down » revient en français', 'app', "'tileForm.drill.label': { fr: 'Détailler par'", "'tileForm.drill.label': { fr: 'Drill-down'"],
  ['un mot retiré dans un texte hors de la liste', 'app', "'tileForm.aggSize.label': { fr: 'Calcul de la taille'", "'tileForm.aggSize.label': { fr: 'Agrégat de la taille'"],
  ['« visualisation » revient', 'panels', "'tilePanel.title.edit': { fr: 'Modifier la tuile'", "'tilePanel.title.edit': { fr: 'Modifier la visualisation'"],
  ['« rapport » revient pour un tableau de bord', 'panels', 'Vos tableaux de bord ne changent pas.', 'Vos rapports ne changent pas.'],
  ['« reports » revient en anglais', 'panels', 'Your dashboards do not change.', 'Your reports do not change.'],
  ['« joindre » revient', 'panels', "'blend.title': { fr: 'Relier une autre table'", "'blend.title': { fr: 'Joindre une autre table'"],
  ['« boîte à moustaches » revient', 'advice', "'tileForm.type.box': { fr: 'Moustaches'", "'tileForm.type.box': { fr: 'Boîte à moustaches'"],
  ['une exception qui ne sert plus', 'advice', "'advice.intent.trend': { fr: 'Évolution', en: 'Trend' }", "'advice.intent.trend': { fr: 'Évolution', en: 'Change' }"],
  ['la page garde un ancien libellé', 'html', 'data-i18n="tileForm.trend.label">Évolution par<', 'data-i18n="tileForm.trend.label">Tendance vs<'],
  ['le harnais n\'est pas régénéré', 'harness', 'data-i18n="tileForm.trend.label">Évolution par<', 'data-i18n="tileForm.trend.label">Tendance vs<'],
  ['l\'onglet du navigateur garde l\'ancien nom', 'html', '<title>Grist BI</title>', '<title>Dashboard BI</title>'],
  ['la légende reste en français', 'charts', 'name: t(s.labelKey), data: s.data', 'name: s.label, data: s.data'],
  ['une série sans clé', 'data', "{ label: 'Année d’avant', labelKey: 'chart.yoy.previous',", "{ label: 'Année d’avant',"],
  ['l\'export dit un autre mot que l\'écran', 'data', "{ label: 'Cumul depuis janvier',", "{ label: 'Cumul annuel (YTD)',"],
  ['l\'export Excel garde « Agrégat »', 'exports', "header: ['Calcul', 'Valeur'], rows", "header: ['Agrégat', 'Valeur'], rows"],
  ['un modèle garde « tendance »', 'models', 'Chiffres clés avec évolution,', 'Chiffres clés avec tendance,'],
  ['un modèle garde « trend » en anglais', 'models', 'Key figures with change,', 'Key figures with trend,'],
  ['la vitrine garde « drill-down »', 'showcase', 'avec détail par niveaux, onglets', 'avec drill-down, onglets'],
  ['la vitrine garde « pages »', 'showcase', 'tabs, saved views', 'pages, saved views'],
  ['le README garde « visualisation »', 'readme', '« Ajouter une tuile », la liste', '« Ajouter une visualisation », la liste'],
  ['le résumé anglais garde « visualizations »', 'readme', 'it suggests tiles based on your columns', 'it suggests visualizations based on your columns']
];

verify(sources());
const passed = checks.count;
const missed = [];
for (const [label, key, cited, replacement] of MUTANTS) {
  const base = sources();
  assert.strictEqual(base[key].split(cited).length - 1, 1, `version fautive « ${label} » : le texte cité doit figurer une fois, et une seule, dans ${FILES[key].join('/')}`);
  let seen = false;
  try { verify(Object.assign({}, base, { [key]: base[key].replace(cited, () => replacement) })); } catch (e) { seen = true; }
  if (!seen) missed.push(label);
}
assert.deepStrictEqual(missed, [], `versions fautives non vues : ${missed.join(' ; ')}`);
console.log(`OK audit de l'interface, mots courts — ${passed} vérifications (liste validée, aucun mot retiré, page égale au dictionnaire, légendes traduites), ${MUTANTS.length} versions fautives vues sur ${MUTANTS.length}`);
