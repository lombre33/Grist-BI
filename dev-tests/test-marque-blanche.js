/*
 * Marque blanche (consigne GFS 038, 10/12/2026) — sans navigateur ni GFS :
 *   node dev-tests/test-marque-blanche.js
 *
 *  - `js/marque-blanche.js` (pur) : quand l'adresse porte `marque=0` (exactement), les noms de la suite se lisent « Explorateur+ » (« Explorer+ »), la marque et le
 *    site ne disent rien, « de {nom.gfs} » s'élide (« d’Explorateur+ ») ; sans le paramètre, les noms d'avant (GFS, Grist Factory Suite) ;
 *  - cette reprise est COMPARÉE à celle du kit (`kit/js/noms.js` : NOMS, NOMS_MARQUE_BLANCHE, fillNames) pour chaque texte de l'interface, dans les deux langues,
 *    avec et sans la marque blanche : un kit qui renomme la suite fait échouer l'essai tant que la reprise n'a pas suivi ;
 *  - AUCUN texte de l'interface n'écrit « GFS » ni « Grist Factory » en dur (modèle : `prototype/test/marque-blanche.test.mjs` de GFS) : tout passe par `{nom.gfs}`,
 *    `{nom.suite}`, `{nom.marque}`, `{nom.site}` ; avec `marque=0` aucun texte (toutes les clés, les deux langues) ne dit plus le nom ni n'en laisse un non mis ;
 *  - sans le paramètre, les dix textes qui portaient un nom sont mot pour mot ceux d'avant (`dev-tests/fixtures/textes-avant-marque-blanche.json`) ;
 *  - `index.html` : le logo et les lignes Auteur, Site et Bio des Crédits (le terme ET sa définition) portent `data-sans-marque`, la licence jamais ; aucun nom en dur dans
 *    le reste de la page ; le script est dans l'en-tête avant tout autre ; la feuille cache `data-sans-marque` ; `js/main-core.js` appelle `Marque.start()` du kit ;
 *  - les fichiers exportés signent « Grist BI » (jamais le nom de la marque) ;
 *  - des fautes volontaires : chacune doit être vue par au moins un des contrôles ci-dessus.
 * Ce que montre l'écran (logo retiré, Crédits sans leurs trois lignes, nom « Par défaut ») se joue dans Chromium : `dev-tests/test-browser.js` (scénarios « marque blanche »).
 */
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const rd = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const J = (x) => JSON.stringify(x);

const MARQUE_SOURCE = rd('js/marque-blanche.js');
// Depuis le 10/12/2026 le dictionnaire est coupé en trois fichiers (js/i18n-strings-*.js) que js/i18n.js réunit : le moteur et les trois sont lus ensemble.
const I18N_FILES = { engine: 'js/i18n.js', app: 'js/i18n-strings-app.js', panels: 'js/i18n-strings-panels.js', advice: 'js/i18n-strings-advice.js' };
const I18N_SOURCE = Object.fromEntries(Object.entries(I18N_FILES).map(([k, f]) => [k, rd(f)]));
const INDEX = rd('index.html');
const HARNESS = rd('dev-tests/harness.html');
const CORE = rd('js/main-core.js');
const MODULES = rd('js/modules.js');
const CSS = rd('css/style.css');
const GOLDEN = JSON.parse(rd('dev-tests/fixtures/textes-avant-marque-blanche.json'));

// Un nom écrit en dur : « GFS » seul (jamais `GFS_Files`, un identifiant de table) ou « Grist Factory ».
const LITERAL = /\bGFS\b(?![_\w])|Grist Factory/;
const STILL_NAMED = /\bGFS\b(?![_\w])|Grist Factory/;
const ELISION_MISSED = /\b[Dd]e (Explorateur|Explorer)|\b[Qq]ue Explorateur|\b[Ll]orsque Explorateur/;
const VARS = { n: 2, total: 3, feature: 'F', extension: 'E', table: 'T', name: 'N', message: 'M', style: 'S', column: 'C', page: 'P', title: 'T', count: 3, sample: 's', value: 'v', reason: 'r' };

function mutate(source, from, to) {
  if (!source.includes(from)) throw new Error('faute impossible à poser : « ' + from.slice(0, 70) + ' »');
  return source.replace(from, to);
}

function loadMarque(source) {
  const sandbox = { module: { exports: {} }, URLSearchParams };
  vm.runInNewContext(source, sandbox, { filename: 'marque-blanche.js' });
  return sandbox.module.exports;
}

// js/i18n.js dans un `vm` : `require('./marque-blanche.js')` rend la marque donnée, `require('./i18n-strings-*.js')` les trois fichiers du dictionnaire.
function loadI18n(sources, marqueApi) {
  const quiet = { warn() {}, log() {}, error() {} };
  const strings = (src, name) => {
    const box = { module: { exports: {} }, console: quiet, Intl };
    vm.runInNewContext(src, box, { filename: name });
    return box.module.exports;
  };
  const dictionary = {
    './i18n-strings-app.js': strings(sources.app, 'i18n-strings-app.js'),
    './i18n-strings-panels.js': strings(sources.panels, 'i18n-strings-panels.js'),
    './i18n-strings-advice.js': strings(sources.advice, 'i18n-strings-advice.js')
  };
  const sandbox = { module: { exports: {} }, require: (name) => (name in dictionary ? dictionary[name] : marqueApi), console: quiet, Intl };
  vm.runInNewContext(sources.engine, sandbox, { filename: 'i18n.js' });
  return sandbox.module.exports;
}

function fakeDoc() {
  const attrs = {};
  return { attrs, documentElement: { setAttribute(k, v) { attrs[k] = v; } } };
}

// Retire de la page ce que `marque=0` retire : commentaires, scripts, styles et chaque élément `data-sans-marque` (dt, dd, img).
function pageWithoutBrand(html) {
  let s = html.replace(/<!--[\s\S]*?-->/g, '').replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
  s = s.replace(/<(dt|dd)\b[^>]*\bdata-sans-marque\b[^>]*>[\s\S]*?<\/\1>/g, '');
  s = s.replace(/<img\b[^>]*\bdata-sans-marque\b[^>]*>/g, '');
  return s;
}

// Toutes les vérifications. `ctx` : { marque (module), kit, i18n (module chargé avec une marque), sources… }. Rend la liste des défauts.
function checkAll(ctx) {
  const bad = [];
  const eq = (label, got, want) => { if (J(got) !== J(want)) bad.push(label + ' : ' + J(got) + ', attendu ' + J(want)); };
  const ok = (label, cond) => { if (!cond) bad.push(label); };
  const { marque, kit } = ctx;
  const mk = (search) => marque.create({ search });
  // js/i18n.js appelle `require('./marque-blanche.js').create({ search: '' })` : on lui rend une marque faite pour l'adresse voulue.
  const i18nFor = (search) => {
    const brand = mk(search);
    const api = loadI18n(ctx.i18nSource, { create: () => brand });
    return { api, brand };
  };

  // --- Le paramètre : exactement `marque=0`
  for (const [search, want] of [['?marque=0', true], ['?a=1&marque=0', true], ['marque=0', true], ['?marque=1', false], ['?marque=', false], ['?marque=00', false], ['?marque=false', false], ['?x=marque%3D0', false], ['', false], [undefined, false], [null, false], ['?marques=0', false]]) {
    eq('isWhite(' + J(search) + ')', marque.isWhite(search), want);
  }

  // --- `data-marque` posé seulement avec le paramètre
  { const d = fakeDoc(); marque.create({ search: '?marque=0', doc: d }); eq('attribut posé', d.attrs, { 'data-marque': 'blanche' }); }
  { const d = fakeDoc(); marque.create({ search: '?x=1', doc: d }); eq('aucun attribut sans le paramètre', d.attrs, {}); }
  { const d = fakeDoc(); marque.create({ search: '?marque=1', doc: d }); eq('aucun attribut pour marque=1', d.attrs, {}); }
  ok('sans document, rien ne casse', marque.create({ search: '?marque=0' }).on === true);
  ok('document sans documentElement, rien ne casse', marque.create({ search: '?marque=0', doc: {} }).on === true);

  // --- Les noms et l'élision
  eq('noms sans marque blanche (fr)', mk('').names('fr'), { marque: 'Grist Factory', suite: 'Grist Factory Suite', gfs: 'GFS', site: 'grist-factory.fr' });
  eq('noms marque blanche (fr)', mk('?marque=0').names('fr'), { marque: '', suite: 'Explorateur+', gfs: 'Explorateur+', site: '' });
  eq('noms marque blanche (en)', mk('?marque=0').names('en'), { marque: '', suite: 'Explorer+', gfs: 'Explorer+', site: '' });
  eq('une langue inconnue : le français', mk('?marque=0').names('de'), mk('?marque=0').names('fr'));
  eq('fill : sans accolade, tel quel', mk('?marque=0').fill('Bonjour', 'fr'), 'Bonjour');
  eq('fill : pas un texte', mk('?marque=0').fill(undefined, 'fr'), undefined);
  eq('fill : GFS sans marque blanche', mk('').fill('dans {nom.gfs}', 'fr'), 'dans GFS');
  eq('fill : Explorateur+ en marque blanche', mk('?marque=0').fill('dans {nom.gfs}', 'fr'), 'dans Explorateur+');
  eq('fill : élision de « de » devant une voyelle', mk('?marque=0').fill('un lien de {nom.suite}', 'fr'), 'un lien d’Explorateur+');
  eq('fill : « que » élidé', mk('?marque=0').fill('Il faut que {nom.gfs} réponde', 'fr'), 'Il faut qu’Explorateur+ réponde');
  eq('fill : jamais d\'élision devant GFS', mk('').fill('un lien de {nom.gfs}', 'fr'), 'un lien de GFS');
  eq('fill : jamais d\'élision en anglais', mk('?marque=0').fill('a link of {nom.suite}', 'en'), 'a link of Explorer+');
  eq('fill : « de » dans un mot n\'est pas élidé', mk('?marque=0').fill('code {nom.gfs}', 'fr'), 'code Explorateur+');
  eq('fill : un nom vide ne s\'élide pas', mk('?marque=0').fill('de {nom.marque}', 'fr'), 'de ');
  eq('fill : les quatre noms', mk('').fill('{nom.marque}|{nom.suite}|{nom.gfs}|{nom.site}', 'fr'), 'Grist Factory|Grist Factory Suite|GFS|grist-factory.fr');
  eq('fill : une variable de l\'app n\'est pas touchée', mk('').fill('{n} {nom.gfs}', 'fr'), '{n} GFS');
  { const b = mk('?marque=0'); eq('adopt refuse un objet sans les fonctions', [b.adopt(null), b.adopt({}), b.adopt({ namesFor() {} })], [false, false, false]); eq('après un refus, la reprise sert encore', b.fill('{nom.gfs}', 'fr'), 'Explorateur+'); }
  { const b = mk(''); const z = { marque: 'Zorg Co', suite: 'Zorg Suite', gfs: 'Zorg', site: 'zorg.example' };
    eq('adopt remplace les noms', b.adopt({ namesFor: () => z, fillNames: kit.fillNames }), true);
    eq('les noms du kit servent', b.fill('{nom.suite} / {nom.gfs}', 'fr'), 'Zorg Suite / Zorg'); }

  // --- La reprise ET le kit : mêmes noms, même remplissage
  eq('NOMS comme le kit', marque.NOMS, kit.NOMS);
  eq('NOMS_MARQUE_BLANCHE comme le kit', marque.NOMS_MARQUE_BLANCHE, kit.NOMS_MARQUE_BLANCHE);
  for (const lang of ['fr', 'en']) for (const white of [false, true]) {
    eq('namesFor ' + lang + ' ' + white, marque.namesFor({ whiteLabel: white, lang }), kit.namesFor({ whiteLabel: white, lang }));
  }
  const probes = ['de {nom.gfs}', 'que {nom.suite}', 'Lorsque {nom.gfs} répond', 'puisque {nom.suite}', 'jusque {nom.gfs}', 'quoique {nom.suite}', 'De {nom.gfs}', '(de {nom.suite})', 'l’app de {nom.marque}', 'code de{nom.gfs}', '{nom.site}', 'sans nom', '{n} {nom.gfs}'];
  const { api: i18nPlain } = i18nFor('');
  const allTexts = [];
  for (const key of Object.keys(i18nPlain.STRINGS)) for (const lang of ['fr', 'en']) { const v = i18nPlain.STRINGS[key][lang]; if (typeof v === 'string') allTexts.push([v, lang]); }
  for (const lang of ['fr', 'en']) for (const white of [false, true]) {
    const brand = mk(white ? '?marque=0' : '');
    for (const text of probes.concat(allTexts.filter((x) => x[1] === lang).map((x) => x[0]))) {
      const want = kit.fillNames(text, kit.namesFor({ whiteLabel: white, lang }), lang);
      const got = brand.fill(text, lang);
      if (got !== want) { bad.push('fill ≠ kit (' + lang + ', blanche ' + white + ') pour « ' + text.slice(0, 60) + ' » : ' + J(got) + ' contre ' + J(want)); break; }
    }
  }

  // --- Aucun texte de l'interface n'écrit le nom en dur
  const STR = i18nPlain.STRINGS;
  for (const lang of ['fr', 'en']) {
    const hard = Object.keys(STR).filter((key) => typeof STR[key][lang] === 'string' && LITERAL.test(STR[key][lang]));
    eq('textes ' + lang + ' qui écrivent le nom en dur', hard, []);
  }
  eq('mêmes clés dans les deux langues pour les variantes', Object.keys(STR).filter((k) => k.endsWith('.blanche')).filter((k) => !(STR[k].fr && STR[k].en)), []);

  // --- Marque blanche : plus un seul nom, dans AUCUN texte
  for (const lang of ['fr', 'en']) {
    const { api } = i18nFor('?marque=0');
    // `t` suit la langue du module : on la pose par setLang (sans DOM ni stockage sous Node).
    api.setLang(lang);
    for (const key of Object.keys(api.STRINGS)) {
      const text = api.t(key, VARS);
      if (STILL_NAMED.test(text)) bad.push('marque=0 ' + lang + ' ' + key + ' dit encore le nom : ' + text.slice(0, 100));
      if (/\{nom\./.test(text)) bad.push('marque=0 ' + lang + ' ' + key + ' laisse un nom non mis : ' + text.slice(0, 100));
      if (ELISION_MISSED.test(text)) bad.push('marque=0 ' + lang + ' ' + key + ' rate une élision : ' + text.slice(0, 100));
    }
  }

  // --- Sans la marque blanche : les textes d'avant, mot pour mot
  for (const lang of ['fr', 'en']) {
    const { api } = i18nFor('');
    api.setLang(lang);
    for (const [key, before] of Object.entries(GOLDEN)) eq('texte d\'avant ' + lang + ' ' + key, api.t(key), before[lang]);
    for (const key of Object.keys(api.STRINGS)) if (/\{nom\./.test(api.t(key, VARS))) bad.push('sans marque blanche ' + lang + ' ' + key + ' laisse un nom non mis');
  }

  // --- Ce qui change avec la marque blanche : les textes à noms et les variantes `.blanche`, rien d'autre
  for (const lang of ['fr', 'en']) {
    const before = i18nFor('').api; before.setLang(lang);
    const after = i18nFor('?marque=0').api; after.setLang(lang);
    const keys = Object.keys(before.STRINGS).filter((k) => !k.endsWith('.blanche'));
    const changed = keys.filter((k) => before.t(k, VARS) !== after.t(k, VARS));
    const named = keys.filter((k) => /\{nom\./.test(before.STRINGS[k][lang]));
    const variants = keys.filter((k) => Object.hasOwn(before.STRINGS, k + '.blanche'));
    eq('clés qui changent avec marque=0 (' + lang + ')', changed.sort(), [...new Set([...named, ...variants])].sort());
  }
  { const fr = i18nFor('?marque=0').api; fr.setLang('fr');
    eq('le nom de la palette devient « Par défaut »', fr.t('appearance.palette.factory'), 'Par défaut');
    ok('la phrase du choix ne dit plus le nom de la palette', fr.t('appearance.palette.hint').startsWith('« Par défaut » garde nos couleurs.'));
    eq('élision : « de {nom.suite} » → « d’Explorateur+ »', fr.t('keywords.needsGfs.note'), 'Demande l’extension « Mots-clés des PDF » d’Explorateur+.');
    const en = i18nFor('?marque=0').api; en.setLang('en');
    eq('palette (en)', en.t('appearance.palette.factory'), 'Default');
    eq('suite (en)', en.t('ext.pending.standalone'), 'Not yet: available in Explorer+'); }
  { const fr = i18nFor('').api; fr.setLang('fr'); eq('sans marque blanche : le nom de la palette', fr.t('appearance.palette.factory'), 'Grist Factory'); }

  // --- Une valeur de variable qui s'écrirait comme un nom n'en devient jamais un (les noms sont mis AVANT les variables, comme `I18n.t` du kit)
  { const { api } = i18nFor(''); api.setLang('fr');
    eq('une valeur « {nom.gfs} » reste telle quelle', api.t('ext.standalone.body', { feature: '{nom.gfs}', extension: 'E' }).slice(0, 13), '« {nom.gfs} »'); }

  // --- Les variantes `.blanche` : une clé de base, les deux langues, les mêmes variables, aucun nom
  const vars = (text) => [...new Set([...text.matchAll(/\{(\w+)[|}]/g)].map((m) => m[1]))].sort().join(',');
  for (const key of Object.keys(STR).filter((k) => k.endsWith('.blanche'))) {
    const base = key.slice(0, -'.blanche'.length);
    ok(key + ' : sa clé de base existe', Object.hasOwn(STR, base));
    for (const lang of ['fr', 'en']) {
      const text = STR[key][lang];
      ok(key + ' ' + lang + ' : un texte', typeof text === 'string' && text.length > 0);
      if (typeof text === 'string') { ok(key + ' ' + lang + ' : ne dit aucun nom', !STILL_NAMED.test(text) && !/\{nom\./.test(text)); if (Object.hasOwn(STR, base)) eq(key + ' ' + lang + ' : les mêmes variables que la clé de base', vars(text), vars(STR[base][lang].replace(/\{nom\.\w+\}/g, ''))); }
    }
  }

  // --- Renommer la suite : changer les noms (au kit) change tous les textes, sans nom écrit
  for (const lang of ['fr', 'en']) {
    const { api, brand } = i18nFor('');
    brand.adopt({ namesFor: () => ({ marque: 'Zorg Co', suite: 'Zorg Suite', gfs: 'Zorg', site: 'zorg.example' }), fillNames: kit.fillNames });
    api.setLang(lang);
    for (const key of Object.keys(api.STRINGS)) {
      const text = api.t(key, VARS);
      if (STILL_NAMED.test(text) || /\{nom\./.test(text)) bad.push('renommée ' + lang + ' ' + key + ' : ' + text.slice(0, 100));
    }
    ok('renommée ' + lang + ' : la suite est le nom du kit', /Zorg Suite/.test(api.t('ext.standalone.title')));
  }

  // --- index.html (et le harnais, qui en recopie le corps)
  for (const [label, html] of [['index.html', ctx.index], ['harness.html', ctx.harness]]) {
    const body = pageWithoutBrand(html);
    ok(label + ' : un nom écrit en dur hors de ce que marque=0 retire : ' + (body.match(LITERAL) || [''])[0], !LITERAL.test(body));
    ok(label + ' : le logo porte data-sans-marque', /<img\b[^>]*class="brand-logo"[^>]*\bdata-sans-marque\b/.test(html));
    for (const key of ['settings.credits.author', 'settings.credits.website', 'settings.credits.bio']) {
      ok(label + ' : le terme ' + key + ' porte data-sans-marque', new RegExp('<dt\\b[^>]*data-i18n="' + key + '"[^>]*\\bdata-sans-marque\\b').test(html));
    }
    ok(label + ' : la définition de l\'Auteur porte data-sans-marque', /<dd\b[^>]*\bdata-sans-marque\b[^>]*>Grist Factory<\/dd>/.test(html));
    ok(label + ' : la définition du Site porte data-sans-marque', /<dd\b[^>]*\bdata-sans-marque\b[^>]*><a href="https:\/\/grist-factory\.fr"/.test(html));
    ok(label + ' : la définition de la Bio porte data-sans-marque', /<dd\b[^>]*data-i18n="settings\.credits\.bioText"[^>]*\bdata-sans-marque\b/.test(html));
    ok(label + ' : la licence ne porte jamais data-sans-marque', /<dt\b[^>]*data-i18n="settings\.credits\.license"[^>]*>/.test(html) && !/<dt\b[^>]*data-i18n="settings\.credits\.license"[^>]*data-sans-marque/.test(html) && /<dd><a href="https:\/\/github\.com\/lombre33\/Grist-BI\/blob\/main\/LICENSE"/.test(html));
    eq(label + ' : sept éléments data-sans-marque (le logo, trois termes, trois définitions)', (html.match(/<(img|dt|dd)\b[^>]*\bdata-sans-marque\b/g) || []).length, 7);
    const head = html.slice(0, html.indexOf('</head>'));
    const tagAt = (re) => { const m = re.exec(head); return m ? m.index : -1; };
    const iMarque = tagAt(/<script src="[^"]*marque-blanche\.js"><\/script>/);
    const iGrist = tagAt(/<script src="https:\/\/docs\.getgrist\.com\/grist-plugin-api\.js"><\/script>/);
    const iEcharts = tagAt(/<script src="[^"]*echarts\.min\.js"><\/script>/);
    ok(label + ' : js/marque-blanche.js est dans l\'en-tête', iMarque > 0);
    // Le harnais n'a pas la balise de l'API de Grist (un faux `grist` en ligne la remplace) : seul index.html doit la porter.
    ok(label + ' : js/marque-blanche.js avant l\'API de Grist et ECharts', iMarque > 0 && (iGrist > iMarque || (label !== 'index.html' && iGrist < 0)) && iEcharts > iMarque);
    ok(label + ' : js/marque-blanche.js avant js/i18n.js', iMarque > 0 && html.indexOf('<script src="' + (label === 'index.html' ? '' : '../') + 'js/i18n.js">') > iMarque);
    ok(label + ' : js/marque-blanche.js n\'est chargé qu\'une fois', (html.match(/<script src="[^"]*marque-blanche\.js">/g) || []).length === 1);
  }
  ok('index.html : le palette « factory » garde sa valeur', /name="settings-palette" value="factory"/.test(ctx.index));

  // --- La feuille
  ok('feuille : la marque blanche cache data-sans-marque, avec !important', /:root\[data-marque="blanche"\] \[data-sans-marque\]\s*\{\s*display:\s*none\s*!important;?\s*\}/.test(ctx.css));

  // --- Le démarrage : Marque.start() du kit, noms adoptés
  ok('main-core : charge le module kit-marque', /loader\.module\('kit-marque'\)/.test(ctx.core));
  ok('main-core : appelle Marque.start()', /\{\s*Marque\s*\}\)\s*=>\s*Marque\.start\(\)/.test(ctx.core));
  ok('main-core : charge kit-noms et adopte ses noms', /loader\.module\('kit-noms'\)[\s\S]{0,200}GristBI\.marque\.adopt\(noms\)/.test(ctx.core));
  ok('main-core : refait les textes après l\'adoption', /adopt\(noms\)[\s\S]{0,80}applyTranslations\(\)/.test(ctx.core));
  ok('main-core : un échec du kit est dit, pas propagé (marque)', /kit-marque[\s\S]{0,200}\.catch\(/.test(ctx.core));
  ok('modules.js : kit-marque en chemin littéral', /'kit-marque': \(\) => import\('\.\.\/kit\/js\/marque\.js'\)/.test(ctx.modules));
  ok('modules.js : kit-noms en chemin littéral', /'kit-noms': \(\) => import\('\.\.\/kit\/js\/noms\.js'\)/.test(ctx.modules));

  // --- Les exports signent « Grist BI »
  for (const [file, re] of [['js/export.js', /wb\.creator = 'Grist BI'/], ['js/export.js', /wb\.lastModifiedBy = 'Grist BI'/], ['js/pdf-writer.js', /\/Producer ' \+ pdfTextString\('Grist BI'\)/], ['js/pdf-export.js', /creator: 'Grist BI'/]]) {
    ok(file + ' signe « Grist BI »', re.test(rd(file)));
  }
  for (const file of ['js/export.js', 'js/pdf-writer.js', 'js/pdf-export.js', 'js/pptx-export.js']) {
    const code = rd(file).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    ok(file + ' : aucun nom de la marque dans le code', !LITERAL.test(code));
  }

  // --- Aucun nom écrit à la main dans le code des fichiers js/ (hors commentaires et messages de console)
  for (const f of fs.readdirSync(path.join(ROOT, 'js')).filter((n) => n.endsWith('.js') && n !== 'marque-blanche.js' && n !== 'i18n.js' && !/^i18n-strings-/.test(n))) {
    const code = rd('js/' + f).replace(/\/\*[\s\S]*?\*\//g, '').split('\n').map((l) => l.replace(/^\s*\/\/.*$/, '').replace(/\s\/\/ .*$/, '')).filter((l) => !/console\./.test(l)).join('\n');
    const hit = code.split('\n').find((l) => LITERAL.test(l));
    if (hit) bad.push('js/' + f + ' écrit un nom en dur : ' + hit.trim().slice(0, 100));
  }
  return bad;
}

(async () => {
  let kitModule;
  try {
    kitModule = await import(path.join(ROOT, 'kit/js/noms.js'));
  } catch (e) {
    console.error('ÉCHEC marque blanche : le kit (sous-module `kit/`, kit/js/noms.js) ne se charge pas : ' + e.message + '\n  (git submodule update --init)');
    process.exit(1);
  }
  const base = () => ({ marque: loadMarque(MARQUE_SOURCE), kit: kitModule, i18nSource: I18N_SOURCE, index: INDEX, harness: HARNESS, core: CORE, modules: MODULES, css: CSS });
  const failures = [];

  const real = checkAll(base());
  failures.push(...real);

  // --- Fautes volontaires : chacune doit être vue
  const faults = {};
  const withMarque = (from, to) => ({ ...base(), marque: loadMarque(mutate(MARQUE_SOURCE, from, to)) });
  // Une faute posée dans celui des quatre fichiers (moteur ou dictionnaire) qui porte le texte cité.
  const withI18n = (from, to) => {
    const holders = Object.keys(I18N_SOURCE).filter((k) => I18N_SOURCE[k].includes(from));
    if (holders.length !== 1) throw new Error('faute impossible à poser (' + holders.length + ' fichiers) : « ' + from.slice(0, 70) + ' »');
    return { ...base(), i18nSource: { ...I18N_SOURCE, [holders[0]]: mutate(I18N_SOURCE[holders[0]], from, to) } };
  };
  // Une faute posée dans index.html ET dans le harnais (qui en recopie le corps) ; `harnessFrom`/`harnessTo` si le texte diffère dans le harnais (chemins en `../`).
  const withHtml = (from, to, harnessFrom, harnessTo) => ({ ...base(), index: mutate(INDEX, from, to), harness: mutate(HARNESS, harnessFrom || from, harnessTo === undefined ? to : harnessTo) });

  faults['marque=0 reconnu par « marque » seul'] = withMarque("get('marque') === '0'", "has('marque')");
  faults['marque=1 vaut marque blanche'] = withMarque("get('marque') === '0'", "get('marque') !== null");
  faults['l\'attribut est posé sans le paramètre'] = withMarque("if (white && o.doc && o.doc.documentElement)", "if (o.doc && o.doc.documentElement)");
  faults['l\'attribut n\'est jamais posé'] = withMarque("o.doc.documentElement.setAttribute('data-marque', 'blanche');", "");
  faults['le nom de la suite reste Grist Factory Suite en marque blanche'] = withMarque("suite: 'Explorateur+', gfs:", "suite: 'Grist Factory Suite', gfs:");
  faults['la marque garde son nom en marque blanche'] = withMarque("fr: Object.freeze({ marque: '',", "fr: Object.freeze({ marque: 'Grist Factory',");
  faults['le site garde son nom en marque blanche'] = withMarque("en: Object.freeze({ marque: '', suite: 'Explorer+', gfs: 'Explorer+', site: '' })", "en: Object.freeze({ marque: '', suite: 'Explorer+', gfs: 'Explorer+', site: 'grist-factory.fr' })");
  faults['l\'anglais se dit Explorateur+'] = withMarque("suite: 'Explorer+', gfs: 'Explorer+'", "suite: 'Explorateur+', gfs: 'Explorateur+'");
  faults['pas d\'élision'] = withMarque("return VOWEL.test(value) ? before + word.slice(0, -1) + '’' + value : all;", "return all;");
  faults['élision aussi en anglais'] = withMarque("const elide = lang !== 'en';", "const elide = true;");
  faults['élision devant une consonne'] = withMarque("return VOWEL.test(value) ?", "return true ?");
  faults['apostrophe droite'] = withMarque("word.slice(0, -1) + '’' + value", "word.slice(0, -1) + \"'\" + value");
  faults['une variable de l\'app est prise pour un nom'] = withMarque("/\\{nom\\.(marque|suite|gfs|site)\\}/g;", "/\\{(nom\\.)?(marque|suite|gfs|site|n)\\}/g;");
  faults['un seul nom est mis'] = withMarque("return spaced.replace(PLACEHOLDER, (all, name) => names[name]);", "return spaced.replace(PLACEHOLDER, (all, name) => name === 'gfs' ? names.gfs : all);");
  faults['la reprise du kit n\'est jamais adoptée'] = withMarque("engine = { namesFor: kit.namesFor, fillNames: kit.fillNames };\n        return true;", "return true;");
  faults['adopt accepte n\'importe quoi'] = withMarque("if (!kit || typeof kit.namesFor !== 'function' || typeof kit.fillNames !== 'function') return false;", "");
  faults['une langue inconnue donne l\'anglais'] = withMarque("namesFor({ whiteLabel: white, lang: lang === 'en' ? 'en' : 'fr' })", "namesFor({ whiteLabel: white, lang: lang === 'fr' ? 'fr' : 'en' })");

  faults['i18n : les noms ne sont plus mis'] = withI18n("if (brand) s = brand.fill(s, lang);", "");
  faults['i18n : les noms sont mis APRÈS les variables'] = withI18n("if (brand) s = brand.fill(s, lang);\n    if (vars) {\n      s = expandPlurals(s, vars);\n      Object.keys(vars).forEach((k) => { s = s.split('{' + k + '}').join(vars[k]); });\n    }", "if (vars) {\n      s = expandPlurals(s, vars);\n      Object.keys(vars).forEach((k) => { s = s.split('{' + k + '}').join(vars[k]); });\n    }\n    if (brand) s = brand.fill(s, lang);");
  faults['i18n : la variante .blanche n\'est jamais prise'] = withI18n("const white = brand && brand.on ? STRINGS[key + '.blanche'] : null;", "const white = null;");
  faults['i18n : la variante .blanche est prise sans marque blanche'] = withI18n("const white = brand && brand.on ? STRINGS[key + '.blanche'] : null;", "const white = STRINGS[key + '.blanche'] || null;");
  faults['i18n : « Par défaut » devient « Grist Factory »'] = withI18n("'appearance.palette.factory.blanche': { fr: 'Par défaut', en: 'Default' }", "'appearance.palette.factory.blanche': { fr: 'Grist Factory', en: 'Grist Factory' }");
  faults['i18n : un texte écrit « GFS » en dur'] = withI18n("'ext.pending.standalone': { fr: 'Pas encore : disponible dans {nom.suite}'", "'ext.pending.standalone': { fr: 'Pas encore : disponible dans GFS'");
  faults['i18n : un texte écrit « Grist Factory » en dur'] = withI18n("'ext.standalone.title': { fr: 'Cette fonction demande {nom.suite}', en: 'This feature needs {nom.suite}' }", "'ext.standalone.title': { fr: 'Cette fonction demande {nom.suite}', en: 'This feature needs Grist Factory Suite' }");
  faults['i18n : le texte « word for word » d\'avant a changé'] = withI18n("fr: 'Dans {nom.suite}, les couleurs sont celles", "fr: 'Dans {nom.suite} les couleurs sont celles");
  faults['i18n : la marque dans la bio n\'est plus un nom'] = withI18n("fr: '{nom.marque} conçoit des widgets libres", "fr: 'Nous concevons des widgets libres");
  faults['i18n : une variante .blanche dit encore le nom'] = withI18n("fr: '« Par défaut » garde nos couleurs.", "fr: '« {nom.marque} » garde nos couleurs.");
  faults['i18n : une variante .blanche change de variables'] = withI18n("'appearance.palette.hint.blanche': {\n      fr: '« Par défaut » garde nos couleurs.", "'appearance.palette.hint.blanche': {\n      fr: '« Par défaut » {n} garde nos couleurs.");
  faults['i18n : élision ratée (de + nom en voyelle écrit à la main)'] = withI18n("Demande l’extension « Mots-clés des PDF » de {nom.suite}.", "Demande l’extension « Mots-clés des PDF » de  {nom.suite}.");

  faults['index : le logo n\'est plus retiré'] = withHtml('class="brand-logo" data-sans-marque', 'class="brand-logo"');
  faults['index : le terme Auteur reste'] = withHtml('<dt data-i18n="settings.credits.author" data-sans-marque>', '<dt data-i18n="settings.credits.author">');
  faults['index : la définition de l\'Auteur reste'] = withHtml('<dd data-sans-marque>Grist Factory</dd>', '<dd>Grist Factory</dd>');
  faults['index : le terme Site reste'] = withHtml('<dt data-i18n="settings.credits.website" data-sans-marque>', '<dt data-i18n="settings.credits.website">');
  faults['index : la définition du Site reste'] = withHtml('<dd data-sans-marque><a href="https://grist-factory.fr"', '<dd><a href="https://grist-factory.fr"');
  faults['index : le terme Bio reste'] = withHtml('<dt data-i18n="settings.credits.bio" data-sans-marque>', '<dt data-i18n="settings.credits.bio">');
  faults['index : la bio reste'] = withHtml('<dd data-i18n="settings.credits.bioText" data-sans-marque>', '<dd data-i18n="settings.credits.bioText">');
  faults['index : la licence est retirée'] = withHtml('<dt data-i18n="settings.credits.license">', '<dt data-i18n="settings.credits.license" data-sans-marque>');
  faults['index : le nom de la palette écrit en dur'] = withHtml('<span data-i18n="appearance.palette.factory">{nom.marque}</span>', '<span data-i18n="appearance.palette.factory">Grist Factory</span>');
  faults['index : « Grist Factory Suite » écrit en dur dans la note des mots-clés'] = withHtml('de {nom.suite}.</span>', 'de Grist Factory Suite.</span>');
  faults['index : le script est retiré de l\'en-tête'] = withHtml('<script src="js/marque-blanche.js"></script>\n', '', '<script src="../js/marque-blanche.js"></script>\n', '');
  faults['index : le script passe après l\'API de Grist'] = (() => { const c = base(); const tag = '<script src="js/marque-blanche.js"></script>\n'; c.index = INDEX.replace(tag, '').replace('<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>\n', '<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>\n' + tag); return c; })();
  faults['harnais : le script est retiré'] = { ...base(), harness: mutate(HARNESS, '<script src="../js/marque-blanche.js"></script>\n', '') };
  faults['feuille : la règle est retirée'] = { ...base(), css: mutate(CSS, ':root[data-marque="blanche"] [data-sans-marque] { display: none !important; }', '') };
  faults['feuille : sans !important'] = { ...base(), css: mutate(CSS, '[data-sans-marque] { display: none !important; }', '[data-sans-marque] { display: none; }') };
  faults['main-core : Marque.start() n\'est plus appelé'] = { ...base(), core: mutate(CORE, 'then(({ Marque }) => Marque.start())', 'then(({ Marque }) => Marque)') };
  faults['main-core : les noms du kit ne sont pas adoptés'] = { ...base(), core: mutate(CORE, 'GristBI.marque.adopt(noms)', 'false') };
  faults['main-core : les textes ne sont pas refaits'] = { ...base(), core: mutate(CORE, '&& GristBI.i18n) GristBI.i18n.applyTranslations();', '&& GristBI.i18n) 0;') };
  faults['main-core : un échec du kit n\'est pas attrapé'] = { ...base(), core: mutate(CORE, "console.warn('[GristBI] marque blanche du kit indisponible (kit/ absent ou erreur de chargement)', e);", 'throw e;').replace(/GristBI\.loader\.module\('kit-marque'\)\.then\(\(\{ Marque \}\) => Marque\.start\(\)\)\.catch\(/, "GristBI.loader.module('kit-marque').then(({ Marque }) => Marque.start()).finally(") };
  faults['modules.js : kit-marque absent'] = { ...base(), modules: mutate(MODULES, "  'kit-marque': () => import('../kit/js/marque.js'),\n", '') };
  faults['modules.js : kit-noms absent'] = { ...base(), modules: mutate(MODULES, "  'kit-noms': () => import('../kit/js/noms.js'),\n", '') };

  for (const [name, ctx] of Object.entries(faults)) {
    let seen;
    try { seen = checkAll(ctx).length > 0; } catch (e) { seen = true; }
    if (!seen) failures.push('FAUTE NON VUE : ' + name);
  }

  if (failures.length) {
    console.error('ÉCHEC marque blanche :\n  - ' + failures.slice(0, 40).join('\n  - ') + (failures.length > 40 ? '\n  … et ' + (failures.length - 40) + ' autres' : ''));
    process.exit(1);
  }
  console.log('OK marque blanche — paramètre, noms, élision, reprise comparée au kit sur ' + allTextsCount() + ' textes x 2 langues x 2 modes, aucun nom en dur, textes d\'avant mot pour mot, index.html, démarrage, exports, ' + Object.keys(faults).length + ' fautes volontaires, toutes vues');
})();

function allTextsCount() {
  const i = loadI18n(I18N_SOURCE, { create: () => loadMarque(MARQUE_SOURCE).create({ search: '' }) });
  return Object.keys(i.STRINGS).length;
}
