/*
 * Apparence de l'interface — Réglages > Thème et couleurs (lot 3 de « Aligner l'habillage sur GFS », 03/12/2026) — sans navigateur ni GFS :
 *   node dev-tests/test-appearance.js
 *
 *  - `js/appearance.js` (pur) : les deux choix personnels (thème Automatique / Clair / Sombre = `data-theme`, couleurs Grist Factory / Grist = `data-palette`) :
 *    valeurs normalisées (rien d'hostile n'arrive dans un attribut), lecture du stockage, écriture (« Automatique » et « Grist Factory » RETIRENT la clé), ce que le
 *    stockage refuse ou lève, le verrou des couleurs « Grist » (hébergé par GFS, style de tableau de bord autre que Standard : le choix est GARDÉ mais sans effet),
 *    changement de port (GFS prêt), idempotence, démarrage dans un navigateur (faux document) ;
 *  - le câblage lu dans les sources (`index.html` et le harnais : le script en tête, avant tout dessin ; `js/main.js`, `js/main-render.js`, `js/main-core.js` ; textes fr/en) ;
 *  - la feuille de style (`css/style.css`) : chaque règle du thème « Grist » porte la garde du style de tableau de bord, les blocs sombres de la requête média ont leur jumeau,
 *    rien n'y lit un attribut que ce widget ne pose pas ;
 *  - des fautes volontaires : chacune doit être vue par au moins un des contrôles ci-dessus.
 * Ce que ni ce fichier ni le faux Grist ne prouvent — les couleurs rendues, les clics, les contrastes dans les trois thèmes de Grist — se joue dans Chromium :
 * `dev-tests/test-browser.js` (scénario « apparence », `TEST_BROWSER_ONLY=appearance`). Les valeurs de Grist viennent de `dev-tests/fixtures/grist-themes.json`
 * (relevé dans grist-static 0.1.6, copié de Publipostage+ : voir sa clé `_note`).
 */
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const { read, parseCssRules } = require('./lib/helpers.js');
const i18n = require('../js/i18n.js');

const ROOT = path.join(__dirname, '..');
const APPEARANCE_SOURCE = fs.readFileSync(path.join(ROOT, 'js/appearance.js'), 'utf8');

const J = (x) => JSON.stringify(x);

function loadModule(source) {
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(source, sandbox, { filename: 'appearance.js' });
  return sandbox.module.exports;
}

// Un faux <html> : les attributs, et le compte des écritures (une page qui réécrit à chaque rendu les mêmes attributs le ferait voir à ses observateurs).
function fakeRoot(initial) {
  const attrs = Object.assign({}, initial || {});
  const writes = [];
  return {
    attrs,
    writes,
    getAttribute: (k) => (Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null),
    hasAttribute: (k) => Object.prototype.hasOwnProperty.call(attrs, k),
    setAttribute: (k, v) => { writes.push(['set', k, String(v)]); attrs[k] = String(v); },
    removeAttribute: (k) => { writes.push(['remove', k]); delete attrs[k]; },
  };
}
// Un faux stockage. `mode` : 'ok' | 'refuse' (rend faux) | 'throw' (lève).
function fakePort(initial, mode) {
  const data = Object.assign({}, initial || {});
  const log = [];
  return {
    data,
    log,
    get(k) { if (mode === 'throw') throw new Error('stockage illisible'); return Object.prototype.hasOwnProperty.call(data, k) ? data[k] : null; },
    set(k, v) {
      if (mode === 'throw') throw new Error('stockage fermé');
      log.push([k, v]);
      if (mode === 'refuse') return false;
      if (v === null) delete data[k]; else data[k] = v;
      return true;
    },
  };
}

// Les contrôles du contrôleur : rend la liste des défauts (vide = tout va bien).
function checkController(appearance) {
  const bad = [];
  const eq = (label, got, want) => { if (J(got) !== J(want)) bad.push(label + ' : ' + J(got) + ', attendu ' + J(want)); };
  const ok = (label, cond) => { if (!cond) bad.push(label); };
  const make = (rootAttrs, portData, portMode, hosted) => {
    const root = fakeRoot(rootAttrs);
    const port = fakePort(portData, portMode);
    const ctl = appearance.create({ root, port, hosted: () => !!hosted });
    return { root, port, ctl };
  };

  // --- Les clés et les valeurs permises
  eq('clés', [appearance.THEME_KEY, appearance.PALETTE_KEY], ['gristbi_theme', 'gristbi_palette']);
  eq('thèmes', appearance.THEMES, ['system', 'light', 'dark']);
  eq('couleurs', appearance.PALETTES, ['factory', 'grist']);

  // --- Rien d'hostile ne passe
  const hostile = ['__proto__', 'constructor', 'Dark', 'dark ', ' dark', 'DARK', '', 'auto', 'light\n', '"><img src=x>', 123, null, undefined, {}, ['dark'], true, 'toString'];
  hostile.forEach((value) => {
    eq('thème hostile ' + J(value), appearance.normalizeTheme(value), 'system');
    eq('couleurs hostiles ' + J(value), appearance.normalizePalette(value), 'factory');
  });
  ['system', 'light', 'dark'].forEach((v) => eq('thème permis ' + v, appearance.normalizeTheme(v), v));
  ['factory', 'grist'].forEach((v) => eq('couleurs permises ' + v, appearance.normalizePalette(v), v));

  // --- Lecture du stockage
  {
    const { root, ctl } = make({}, { gristbi_theme: 'dark', gristbi_palette: 'grist' });
    eq('load rend les deux choix', ctl.load(), { theme: 'dark', palette: 'grist' });
    eq('load pose les deux attributs', root.attrs, { 'data-theme': 'dark', 'data-palette': 'grist' });
  }
  {
    const { root, ctl } = make({}, { gristbi_theme: 'sombre', gristbi_palette: '__proto__' });
    ctl.load();
    eq('valeurs gardées hostiles : aucun attribut', root.attrs, {});
    eq('valeurs gardées hostiles : réglages d\'origine', [ctl.theme(), ctl.palette()], ['system', 'factory']);
  }
  {
    const { root, ctl } = make({}, {}, 'throw');
    let threw = false;
    try { ctl.load(); } catch (e) { threw = true; }
    ok('un stockage illisible ne fait pas lever load()', !threw);
    eq('un stockage illisible : aucun attribut', root.attrs, {});
  }
  {
    const root = fakeRoot({});
    const ctl = appearance.create({ root, hosted: () => false });
    let threw = false;
    try { ctl.load(); ctl.setTheme('dark'); ctl.setPalette('grist'); } catch (e) { threw = true; }
    ok('sans stockage du tout, rien ne lève', !threw);
    eq('sans stockage, le choix s\'applique quand même', root.attrs, { 'data-theme': 'dark', 'data-palette': 'grist' });
    eq('sans stockage, setTheme dit qu\'il ne sera pas gardé', ctl.setTheme('light'), false);
  }
  {
    const ctl = appearance.create({ hosted: () => false });
    let threw = false;
    try { ctl.load(); ctl.setTheme('dark'); ctl.apply(); ctl.lock(); ctl.lockingStyle(); } catch (e) { threw = true; }
    ok('sans document non plus', !threw);
  }

  // --- Écriture : « Automatique » et « Grist Factory » retirent la clé
  {
    const { root, port, ctl } = make({}, {});
    eq('setTheme(dark) rend vrai', ctl.setTheme('dark'), true);
    eq('data-theme posé', root.attrs['data-theme'], 'dark');
    eq('clé écrite', port.data.gristbi_theme, 'dark');
    eq('setTheme(light)', [ctl.setTheme('light'), root.attrs['data-theme'], port.data.gristbi_theme], [true, 'light', 'light']);
    eq('setTheme(system) rend vrai', ctl.setTheme('system'), true);
    ok('« Automatique » retire data-theme', !('data-theme' in root.attrs));
    ok('« Automatique » retire la clé du stockage', !('gristbi_theme' in port.data));
    eq('« Automatique » écrit null, jamais le mot', port.log[port.log.length - 1], ['gristbi_theme', null]);
    eq('setTheme(hostile) = Automatique', [ctl.setTheme('"><x>'), ctl.theme(), 'data-theme' in root.attrs], [true, 'system', false]);

    eq('setPalette(grist) rend vrai', ctl.setPalette('grist'), true);
    eq('data-palette posé', root.attrs['data-palette'], 'grist');
    eq('clé des couleurs écrite', port.data.gristbi_palette, 'grist');
    ctl.setPalette('factory');
    ok('« Grist Factory » retire data-palette', !('data-palette' in root.attrs));
    ok('« Grist Factory » retire la clé du stockage', !('gristbi_palette' in port.data));
    eq('« Grist Factory » écrit null', port.log[port.log.length - 1], ['gristbi_palette', null]);
    ctl.setPalette('grist');
    ctl.setPalette('__proto__');
    eq('couleurs hostiles = Grist Factory', [ctl.palette(), 'data-palette' in root.attrs], ['factory', false]);
    eq('rien d\'autre que les deux attributs n\'est jamais posé', Object.keys(root.attrs).filter((k) => k !== 'data-theme' && k !== 'data-palette'), []);
  }
  {
    // Le thème ne touche jamais aux couleurs, ni l'inverse.
    const { root, ctl } = make({}, {});
    ctl.setPalette('grist');
    ctl.setTheme('dark');
    ctl.setTheme('system');
    eq('changer de thème garde les couleurs', root.attrs, { 'data-palette': 'grist' });
    ctl.setTheme('light');
    ctl.setPalette('factory');
    eq('changer de couleurs garde le thème', root.attrs, { 'data-theme': 'light' });
  }

  // --- Un stockage qui refuse ou qui lève : le choix s'applique, il ne survivra pas
  {
    const { root, ctl } = make({}, {}, 'refuse');
    eq('stockage qui refuse : setTheme rend faux', ctl.setTheme('dark'), false);
    eq('stockage qui refuse : le choix s\'applique', root.attrs['data-theme'], 'dark');
    eq('stockage qui refuse : setPalette rend faux', ctl.setPalette('grist'), false);
    eq('stockage qui refuse : les couleurs s\'appliquent', root.attrs['data-palette'], 'grist');
  }
  {
    const { root, ctl } = make({}, {}, 'throw');
    let result;
    let threw = false;
    try { result = [ctl.setTheme('dark'), ctl.setPalette('grist')]; } catch (e) { threw = true; }
    ok('stockage qui lève : setTheme/setPalette ne lèvent pas', !threw);
    eq('stockage qui lève : rend faux', result, [false, false]);
    eq('stockage qui lève : le choix s\'applique', root.attrs, { 'data-theme': 'dark', 'data-palette': 'grist' });
  }

  // --- Le verrou des couleurs « Grist »
  {
    const { root, port, ctl } = make({}, { gristbi_palette: 'grist' }, 'ok', true);
    ctl.load();
    eq('hébergé : le verrou dit « gfs »', ctl.lock(), 'gfs');
    ok('hébergé : pas de data-palette, même choisi', !('data-palette' in root.attrs));
    eq('hébergé : le choix est GARDÉ', [ctl.palette(), port.data.gristbi_palette], ['grist', 'grist']);
    ctl.setPalette('grist');
    ok('hébergé : setPalette ne pose rien', !('data-palette' in root.attrs));
    eq('hébergé : le thème, lui, vaut', [ctl.setTheme('dark'), root.attrs['data-theme']], [true, 'dark']);
    eq('hébergé : aucun style ne verrouille', ctl.lockingStyle(), '');
  }
  {
    const { root, ctl } = make({ 'data-dash-style': 'editorial' }, { gristbi_palette: 'grist' });
    ctl.load();
    eq('sous un style : le verrou dit « style »', ctl.lock(), 'style');
    eq('sous un style : le style qui verrouille', ctl.lockingStyle(), 'editorial');
    ok('sous un style : pas de data-palette', !('data-palette' in root.attrs));
    eq('sous un style : le choix est GARDÉ', ctl.palette(), 'grist');
    root.removeAttribute('data-dash-style');
    ctl.apply();
    eq('style retiré : les couleurs « Grist » reviennent', root.attrs['data-palette'], 'grist');
    eq('style retiré : plus de verrou', [ctl.lock(), ctl.lockingStyle()], ['', '']);
    root.setAttribute('data-dash-style', 'glass');
    ctl.apply();
    ok('style posé de nouveau : data-palette retiré', !('data-palette' in root.attrs));
    eq('style posé de nouveau : le choix tient toujours', ctl.palette(), 'grist');
  }
  {
    // Un `hosted` qui lève vaut « pas hébergé » ; un `hosted` absent aussi.
    const root = fakeRoot({});
    const ctl = appearance.create({ root, port: fakePort({}), hosted: () => { throw new Error('x'); } });
    let threw = false;
    try { ctl.setPalette('grist'); } catch (e) { threw = true; }
    ok('un `hosted` qui lève ne fait pas lever', !threw);
    eq('un `hosted` qui lève : pas hébergé', root.attrs['data-palette'], 'grist');
  }

  // --- Changement de port : GFS est prêt, les choix sont relus
  {
    const { root, ctl } = make({}, { gristbi_theme: 'light' });
    ctl.load();
    eq('avant : thème clair', root.attrs['data-theme'], 'light');
    const gfs = fakePort({ gristbi_theme: 'dark', gristbi_palette: 'grist' });
    eq('usePort rend les choix relus', ctl.usePort(gfs), { theme: 'dark', palette: 'grist' });
    eq('usePort les applique', root.attrs, { 'data-theme': 'dark', 'data-palette': 'grist' });
    ctl.setTheme('system');
    ok('après usePort, les écritures vont dans le nouveau port', !('gristbi_theme' in gfs.data) && gfs.log.length === 1);
    ctl.usePort(null);
    eq('usePort(null) : plus de stockage, retour aux réglages d\'origine', [ctl.theme(), ctl.palette(), 'data-theme' in root.attrs], ['system', 'factory', false]);
  }

  // --- Idempotence : rejouer `apply()` n'écrit rien (les observateurs de <html> ne doivent pas se réveiller à chaque rendu)
  {
    const { root, ctl } = make({}, { gristbi_theme: 'dark', gristbi_palette: 'grist' });
    ctl.load();
    const before = root.writes.length;
    for (let i = 0; i < 5; i++) ctl.apply();
    eq('apply() rejoué : aucune écriture', root.writes.length - before, 0);
    const { root: r2, ctl: c2 } = make({}, {});
    c2.load();
    for (let i = 0; i < 5; i++) c2.apply();
    eq('apply() sur un document neuf : aucune écriture', r2.writes.length, 0);
  }
  return bad;
}

// Le démarrage dans un navigateur : un faux document, un faux stockage, une adresse.
function checkBrowserStart(source) {
  const bad = [];
  const eq = (label, got, want) => { if (J(got) !== J(want)) bad.push(label + ' : ' + J(got) + ', attendu ' + J(want)); };
  const start = (stored, search, storageMode) => {
    const root = fakeRoot({});
    const calls = [];
    const localStorage = {
      getItem(k) { calls.push(['get', k]); if (storageMode === 'throw') throw new Error('SecurityError'); return Object.prototype.hasOwnProperty.call(stored, k) ? stored[k] : null; },
      setItem(k, v) { calls.push(['set', k, v]); if (storageMode === 'throw') throw new Error('SecurityError'); stored[k] = v; },
      removeItem(k) { calls.push(['remove', k]); if (storageMode === 'throw') throw new Error('SecurityError'); delete stored[k]; },
    };
    const sandbox = { document: { documentElement: root }, localStorage, location: { search }, self: null };
    sandbox.self = sandbox;
    let threw = null;
    try { vm.runInNewContext(source, sandbox, { filename: 'appearance.js' }); } catch (e) { threw = e; }
    return { root, stored, sandbox, calls, threw };
  };

  let r = start({ gristbi_theme: 'dark', gristbi_palette: 'grist' }, '');
  eq('démarrage : le contrôleur est exposé', !!(r.sandbox.GristBI && r.sandbox.GristBI.appearance && r.sandbox.GristBI.appearance.ctl), true);
  eq('démarrage : les deux choix gardés sont posés avant tout dessin', r.root.attrs, { 'data-theme': 'dark', 'data-palette': 'grist' });

  r = start({ gristbi_palette: 'grist' }, '?gfs=3');
  eq('hébergé (`gfs=<n>` dans l\'adresse) : jamais de data-palette, même un instant', r.root.attrs, {});
  r = start({ gristbi_palette: 'grist' }, '?foo=1&gfs=0');
  eq('`gfs=0` compte aussi', r.root.attrs, {});
  r = start({ gristbi_palette: 'grist' }, '?gfsx=3');
  eq('`gfsx=3` n\'est pas `gfs=`', r.root.attrs, { 'data-palette': 'grist' });

  r = start({}, '', 'throw');
  eq('stockage fermé (cadre isolé) : ne lève pas', r.threw, null);
  eq('stockage fermé : aucun attribut', r.root.attrs, {});
  const ctl = r.sandbox.GristBI.appearance.ctl;
  eq('stockage fermé : setTheme rend faux mais applique', [ctl.setTheme('dark'), r.root.attrs['data-theme']], [false, 'dark']);

  r = start({}, '');
  r.sandbox.GristBI.appearance.ctl.setTheme('dark');
  r.sandbox.GristBI.appearance.ctl.setTheme('system');
  eq('« Automatique » supprime la clé du navigateur (removeItem, jamais le mot « null »)', [r.calls.filter((c) => c[0] === 'remove').length, r.stored], [1, {}]);
  return bad;
}

// --- Les sources
const SOURCE_FILES = {
  index: 'index.html',
  harness: 'dev-tests/harness.html',
  main: 'js/main.js',
  mainRender: 'js/main-render.js',
  mainCore: 'js/main-core.js',
  css: 'css/style.css',
  dash: 'css/dash-styles.css',
  runAll: 'dev-tests/run-all.sh',
};
const loadSources = () => Object.fromEntries(Object.entries(SOURCE_FILES).map(([k, f]) => [k, read(f)]));

function checkSources(src, strings) {
  const bad = [];
  const ok = (label, cond) => { if (!cond) bad.push(label); };

  // Le script en tête, avant tout dessin : le thème choisi est posé sur <html> avant le premier affichage.
  [['index.html', src.index, 'js/appearance.js'], ['harness.html', src.harness, '../js/appearance.js']].forEach(([name, html, ref]) => {
    const head = html.slice(0, html.indexOf('</head>'));
    const at = head.indexOf('<script src="' + ref + '"></script>');
    ok(name + ' : appearance.js est dans <head>', at !== -1);
    const gristApi = head.search(/<script[^>]*grist-plugin-api|<script[^>]*grist-stub/);
    ok(name + ' : appearance.js passe avant l\'API de Grist', at !== -1 && (gristApi === -1 || at < gristApi));
    const safeHtml = html.search(/<script[^>]*safe-html\.js/);
    ok(name + ' : appearance.js passe avant safe-html.js', at !== -1 && (safeHtml === -1 || at < safeHtml));
    const firstSheet = head.search(/<link[^>]*rel="stylesheet"/);
    ok(name + ' : appearance.js passe avant les feuilles de style (sinon un premier dessin dans l\'autre thème)', at !== -1 && (firstSheet === -1 || at < firstSheet));
  });

  // Les Réglages : trois thèmes, deux couleurs, la phrase du verrou, la phrase du stockage refusé ; identique en Lecture et en Édition.
  const section = (src.index.match(/<div class="settings-section settings-appearance"[\s\S]*?<p class="settings-hint" id="settings-appearance-unsaved"[^>]*>/) || [''])[0];
  ok('index.html : la section d\'apparence existe', section.length > 0);
  ['system', 'light', 'dark'].forEach((v) => ok('index.html : radio du thème « ' + v + ' »', section.includes('name="settings-theme" value="' + v + '"')));
  ['factory', 'grist'].forEach((v) => ok('index.html : radio des couleurs « ' + v + ' »', section.includes('name="settings-palette" value="' + v + '"')));
  ok('index.html : la phrase du verrou est une zone `status` masquée', /id="settings-palette-lock"[^>]*role="status"[^>]*hidden|id="settings-palette-lock"[^>]*hidden[^>]*role="status"|role="status"[^>]*id="settings-palette-lock"[^>]*hidden/.test(section));
  ok('index.html : les deux groupes de radios sont nommés', /role="radiogroup"[^>]*aria-labelledby="settings-theme-title"/.test(section) && /role="radiogroup"[^>]*aria-labelledby="settings-palette-title"/.test(section));
  ok('index.html : la section n\'est pas réservée à l\'Édition (les Réglages sont les mêmes dans les deux modes)', !/edit-only/.test(section));
  ok('index.html : chaque texte vient de data-i18n', !/<(p|h4|span)(?![^>]*data-i18n)[^>]*>[A-Za-zÀ-ÿ]/.test(section.replace(/<p class="settings-hint" id="settings-palette-lock"[^>]*><\/p>/, '')));
  ok('harness.html : la même section (sync-harness)', src.harness.includes('id="settings-appearance-section"') && src.harness.includes('name="settings-palette" value="grist"'));

  // main.js : les radios, le choix, l'observateur des graphiques.
  ok('main.js : l\'observateur des graphiques lit data-theme et data-palette', /attributeFilter: \[[^\]]*'data-theme'[^\]]*'data-palette'[^\]]*\]/.test(src.main) || /attributeFilter: \[[^\]]*'data-palette'[^\]]*'data-theme'[^\]]*\]/.test(src.main));
  ok('main.js : les trois radios de thème et les deux de couleurs sont lus', src.main.includes('input[name="settings-theme"]') && src.main.includes('input[name="settings-palette"]'));
  ok('main.js : le thème passe par setTheme, les couleurs par setPalette', src.main.includes("chooseAppearance('setTheme'") && src.main.includes("chooseAppearance('setPalette'"));
  ok('main.js : le stockage refusé est dit (phrase `unsaved`)', /appearanceUnsavedEl\.hidden = kept/.test(src.main));
  ok('main.js : le verrou grise les radios des couleurs et dit pourquoi', /r\.disabled = locked/.test(src.main) && src.main.includes("t('appearance.palette.lockGfs')") && src.main.includes("t('appearance.palette.lockStyle'"));
  ok('main.js : refreshAppearanceOptions est déposée dans `parts` (main-render l\'appelle)', /Object\.assign\(parts, \{[^}]*refreshAppearanceOptions/.test(src.main));
  // main-render.js : après le style, dans render().
  const render = src.mainRender.slice(src.mainRender.indexOf('function render(state)'));
  const afterStyle = render.indexOf('refreshStyleOptions(state.dashStyle, state.dashStyleOptions);');
  const call = render.indexOf('refreshAppearanceOptions();');
  ok('main-render.js : render() rappelle refreshAppearanceOptions APRÈS le style (le verrou suit le style posé)', afterStyle !== -1 && call !== -1 && call > afterStyle);
  ok('main-render.js : le raccourci résolu à l\'appel', src.mainRender.includes('const refreshAppearanceOptions = (...args) => parts.refreshAppearanceOptions(...args);'));
  // main-core.js : le port du kit, après `ready`.
  ok('main-core.js : le port du kit sert après GfsLink.ready', /GfsLink\.ready\.then\(\(\) => \{\s*GristBI\.appearance\.ctl\.usePort\(/.test(src.mainCore));
  ok('main-core.js : le port lit et écrit par GfsLink.storageGet / storageSet', src.mainCore.includes('GfsLink.storageGet(key)') && src.mainCore.includes('GfsLink.storageSet(key, value)'));

  // Les textes, en français et en anglais.
  const keys = ['appearance.title', 'appearance.hint', 'appearance.theme.title', 'appearance.theme.system', 'appearance.theme.light', 'appearance.theme.dark', 'appearance.theme.hint',
    'appearance.palette.title', 'appearance.palette.factory', 'appearance.palette.grist', 'appearance.palette.hint', 'appearance.palette.lockGfs', 'appearance.palette.lockStyle', 'appearance.unsaved'];
  keys.forEach((key) => {
    ['fr', 'en'].forEach((lang) => {
      const entry = strings[key];
      ok('i18n : « ' + key + ' » en ' + lang, !!entry && typeof entry[lang] === 'string' && entry[lang].trim().length > 0);
    });
  });
  ok('i18n : le verrou par un style cite le style ({style}) dans les deux langues', strings['appearance.palette.lockStyle'] && /\{style\}/.test(strings['appearance.palette.lockStyle'].fr) && /\{style\}/.test(strings['appearance.palette.lockStyle'].en));
  ok('i18n : « Automatique » (fr) / « Automatic » (en), jamais « Système » (c\'est Grist qui passe avant)', strings['appearance.theme.system'] && strings['appearance.theme.system'].fr === 'Automatique' && strings['appearance.theme.system'].en === 'Automatic');
  // Depuis la marque blanche (consigne GFS 038) le nom n'est plus écrit en dur : `{nom.marque}` (« Grist Factory » sans le paramètre `marque=0`, voir js/marque-blanche.js et
  // dev-tests/test-marque-blanche.js), et le même nom dans les deux langues (un nom propre n'est pas traduit).
  ok('i18n : « Grist Factory » n\'est pas traduit', strings['appearance.palette.factory'] && strings['appearance.palette.factory'].fr === '{nom.marque}' && strings['appearance.palette.factory'].en === '{nom.marque}' && i18n.t('appearance.palette.factory') === 'Grist Factory');

  // La feuille de style : les règles du thème « Grist ».
  const rules = parseCssRules(src.css).filter((r) => r.selector.includes('[data-palette="grist"]'));
  ok('style.css : des règles du thème « Grist » existent', rules.length >= 8);
  rules.forEach((r) => {
    ok('style.css : « ' + r.selector.slice(0, 90) + ' » porte la garde du style de tableau de bord', r.selector.includes(':where(:not([data-dash-style]))'));
    ok('style.css : « ' + r.selector.slice(0, 90) + ' » est liée à data-palette AVANT un attribut du mode', /^:root\[data-palette="grist"\]/.test(r.selector));
    ok('style.css : « ' + r.selector.slice(0, 90) + ' » ne lit pas data-gfs-* (le kit de ce widget ne le pose pas)', !/data-gfs/.test(r.selector));
  });
  // Les neutres et l'accent ne lisent Grist que si le mode AFFICHÉ est celui de Grist.
  rules.filter((r) => /--grist-theme-/.test(J(r.decls))).forEach((r) => {
    const light = /data-grist-appearance="light"\]:not\(\[data-theme="dark"\]\)/.test(r.selector);
    const dark = /data-grist-appearance="dark"\]:not\(\[data-theme="light"\]\)/.test(r.selector);
    const modeFree = /^:root\[data-palette="grist"\]\[data-grist-appearance\]:where/.test(r.selector); // l'angle et la police : valables dans les deux modes
    ok('style.css : « ' + r.selector.slice(0, 90) + ' » ne lit les variables de Grist que dans le mode de Grist', light || dark || modeFree);
  });
  // Les blocs sombres de la requête média ont leur jumeau explicite, de mêmes valeurs.
  const media = rules.filter((r) => r.media && /prefers-color-scheme: dark/.test(r.media));
  const twins = rules.filter((r) => r.selector.includes(':where([data-theme="dark"], [data-grist-appearance="dark"]:not([data-theme="light"]))'));
  ok('style.css : l\'accent sombre « Grist » existe sous la requête média ET en jumeau explicite', media.length >= 1 && twins.length >= 1);
  media.forEach((m) => {
    ok('style.css : le bloc média « Grist » ne vaut que sans choix ni mode de Grist', m.selector.includes(':where(:not([data-theme]):not([data-grist-appearance]))'));
    const twin = twins.find((t) => J(t.decls) === J(m.decls));
    ok('style.css : le bloc média « Grist » a son jumeau de mêmes valeurs', !!twin);
  });
  // Le fichier des styles de tableau de bord ne pose jamais data-palette.
  ok('dash-styles.css : ne lit ni ne pose data-palette', !/data-palette/.test(src.dash.replace(/\/\*[\s\S]*?\*\//g, '')));

  // L'essai est lancé avec les autres.
  ok('run-all.sh : lance test-appearance', /\btest-appearance\b/.test(src.runAll.split('\n').filter((l) => /^for t in/.test(l)).join('\n')));
  return bad;
}

// --- Lancement ---------------------------------------------------------------------------------------------------------------------------------------------
let failed = false;
function report(label, bad) {
  if (bad.length) { failed = true; console.error('ÉCHEC ' + label + ' :\n   - ' + bad.join('\n   - ')); } else console.log('OK ' + label);
}

const appearance = loadModule(APPEARANCE_SOURCE);
report('apparence — contrôleur : valeurs hostiles, lecture, écriture (les deux retirent la clé), stockage refusé ou fermé, verrous (GFS, style), changement de port, idempotence', checkController(appearance));
report('apparence — démarrage dans un navigateur : choix gardés posés avant le dessin, `gfs=` jamais de couleurs « Grist », stockage fermé, removeItem', checkBrowserStart(APPEARANCE_SOURCE));
const strings = i18n.STRINGS || {};
const sources = loadSources();
report('apparence — sources : script en tête, Réglages, câblage de main*.js, textes fr/en, feuille de style (gardes, jumeaux), essai lancé par run-all', checkSources(sources, strings));

// Hygiène du fichier : pur, sans réseau, sans code dynamique, le document seulement par `root` (et le démarrage gardé).
{
  const bad = [];
  const code = APPEARANCE_SOURCE.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  [['eval', /\beval\s*\(/], ['new Function', /new\s+Function\s*\(/], ['fetch', /\bfetch\s*\(/], ['XMLHttpRequest', /XMLHttpRequest/], ['import()', /\bimport\s*\(/], ['importScripts', /importScripts/],
    ['innerHTML', /innerHTML|outerHTML|insertAdjacentHTML/], ['document.write', /document\.write/], ['createElement', /createElement/], ['querySelector', /querySelector/], ['addEventListener', /addEventListener/],
    ['console', /\bconsole\./], ['window', /\bwindow\b/], ['grist (l\'API)', /\bgrist\./], ['Date', /\bDate\b|Math\.random/]].forEach(([name, re]) => { if (re.test(code)) bad.push('js/appearance.js contient ' + name); });
  const docUses = (code.match(/\bdocument\b/g) || []).length;
  if (docUses > 3) bad.push('`document` sert au seul démarrage du navigateur (' + docUses + ' occurrences)');
  if (!/^\s*\(function \(root, factory\)/m.test(code)) bad.push('le fichier n\'est plus un UMD');
  report('apparence — fichier pur : ni réseau, ni code dynamique, ni balisage, ni horloge', bad);
}

// --- Fautes volontaires : chacune doit être vue ------------------------------------------------------------------------------------------------------------
const mutations = [];
const mutateModule = (label, from, to) => mutations.push({ label, run: () => { if (!APPEARANCE_SOURCE.includes(from)) return ['faute introuvable : ' + label]; const m = APPEARANCE_SOURCE.replace(from, to); return checkController(loadModule(m)).concat(checkBrowserStart(m)); } });
const mutateSource = (label, file, from, to) => mutations.push({ label, run: () => {
  const copy = Object.assign({}, sources);
  if (!copy[file].includes(from)) return ['faute introuvable : ' + label];
  copy[file] = copy[file].replace(from, to);
  return checkSources(copy, strings);
} });
const mutateStrings = (label, edit) => mutations.push({ label, run: () => { const copy = JSON.parse(J(strings)); edit(copy); return checkSources(sources, copy); } });

mutateModule('les valeurs gardées ne sont plus vérifiées (thème)', "typeof value === 'string' && THEMES.indexOf(value) !== -1 ? value : 'system'", "typeof value === 'string' ? value : 'system'");
mutateModule('les valeurs gardées ne sont plus vérifiées (couleurs)', "typeof value === 'string' && PALETTES.indexOf(value) !== -1 ? value : 'factory'", "typeof value === 'string' ? value : 'factory'");
mutateModule('GFS ne verrouille plus les couleurs', "if (isHosted) return 'gfs';", '');
mutateModule('un style ne verrouille plus les couleurs', "return attr('data-dash-style') ? 'style' : '';", "return '';");
mutateModule('« Automatique » laisse data-theme', "if (state.theme === 'system') { if (attr('data-theme') !== null) doc.removeAttribute('data-theme'); }", "if (state.theme === 'system') { }");
mutateModule('« Grist Factory » laisse data-palette', "else if (attr('data-palette') !== null) doc.removeAttribute('data-palette');", '');
mutateModule('« Automatique » écrit le mot dans le stockage', "write(THEME_KEY, state.theme === 'system' ? null : state.theme)", 'write(THEME_KEY, state.theme)');
mutateModule('« Grist Factory » écrit le mot dans le stockage', "write(PALETTE_KEY, state.palette === 'factory' ? null : state.palette)", 'write(PALETTE_KEY, state.palette)');
mutateModule('l\'écriture ne rattrape plus un stockage qui lève', 'try { return !!(port && port.set(key, value)); } catch (e) { return false; }', 'return !!(port && port.set(key, value));');
mutateModule('la lecture ne rattrape plus un stockage qui lève', 'try {\n        const value = port ? port.get(key) : null;\n        return typeof value === \'string\' ? value : null;\n      } catch (e) { return null; }', 'const value = port ? port.get(key) : null; return typeof value === \'string\' ? value : null;');
mutateModule('un stockage refusé n\'est plus dit', 'return !!(port && port.set(key, value));', 'port && port.set(key, value); return true;');
mutateModule('usePort ne relit plus les choix', 'usePort(next) { port = next || null; return load(); }', 'usePort(next) { port = next || null; return { theme: state.theme, palette: state.palette }; }');
mutateModule('load n\'applique plus', 'state.palette = normalizePalette(read(PALETTE_KEY));\n      apply();', 'state.palette = normalizePalette(read(PALETTE_KEY));');
mutateModule('apply() réécrit à chaque rendu (thème)', "else if (attr('data-theme') !== state.theme) doc.setAttribute('data-theme', state.theme);", "else doc.setAttribute('data-theme', state.theme);");
mutateModule('apply() réécrit à chaque rendu (couleurs)', "if (on) { if (attr('data-palette') !== 'grist') doc.setAttribute('data-palette', 'grist'); }", "if (on) { doc.setAttribute('data-palette', 'grist'); }");
mutateModule('la clé du thème change', "const THEME_KEY = 'gristbi_theme';", "const THEME_KEY = 'pp_theme';");
mutateModule('l\'adresse `gfs=` n\'est plus reconnue', '/[?&]gfs=\\d/', '/[?&]gfsx=\\d/');
mutateModule('« Automatique » écrit « null » en texte dans le navigateur', "if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);", 'localStorage.setItem(key, String(value));');
mutateModule('le contrôleur ne démarre plus au chargement', 'api.ctl.load();', '');

mutateSource('le script passe après l\'API de Grist (index.html)', 'index', '<script src="js/appearance.js"></script>\n<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>', '<script src="https://docs.getgrist.com/grist-plugin-api.js"></script>\n<script src="js/appearance.js"></script>');
mutateSource('le script est retiré du harnais', 'harness', '<script src="../js/appearance.js"></script>', '');
mutateSource('une couleur change : l\'observateur ne lit plus data-palette', 'main', "'data-grist-appearance', 'data-palette']", "'data-grist-appearance']");
mutateSource('le verrou ne grise plus les radios', 'main', 'if (r.disabled !== locked) r.disabled = locked;', '');
mutateSource('le stockage refusé n\'est plus dit', 'main', 'appearanceUnsavedEl.hidden = kept', 'appearanceUnsavedEl.hidden = true');
mutateSource('render() n\'appelle plus refreshAppearanceOptions', 'mainRender', '    refreshAppearanceOptions();\n', '');
mutateSource('le port du kit n\'est plus donné', 'mainCore', 'GristBI.appearance.ctl.usePort(appearancePort);', '');
mutateSource('une règle « Grist » perd la garde du style', 'css', ':root[data-palette="grist"]:where(:not([data-dash-style])) {\n  /* Les cases', ':root[data-palette="grist"] {\n  /* Les cases');
mutateSource('une règle « Grist » lit data-gfs-hosted', 'css', ':root[data-palette="grist"][data-grist-appearance]:where(:not([data-dash-style])) {', ':root[data-palette="grist"][data-gfs-hosted][data-grist-appearance]:where(:not([data-dash-style])) {');
mutateSource('le bloc média « Grist » perd sa garde de mode', 'css', ':root[data-palette="grist"]:where(:not([data-theme]):not([data-grist-appearance])):where(:not([data-dash-style])) {', ':root[data-palette="grist"]:where(:not([data-dash-style])) {');
mutateSource('le jumeau sombre « Grist » change de valeur', 'css', '--accent-soft: #2f4748;\n  --accent-soft-border: #276656;\n}\n@media', '--accent-soft: #2f4749;\n  --accent-soft-border: #276656;\n}\n@media');
mutateSource('les neutres de Grist lus quel que soit le mode', 'css', ':root[data-palette="grist"][data-grist-appearance="light"]:not([data-theme="dark"]):where(:not([data-dash-style])) {\n  --bg:', ':root[data-palette="grist"]:where(:not([data-dash-style])) {\n  --bg:');
mutateSource('un style de tableau de bord pose data-palette', 'dash', '.settings-appearance-grid {', ':root[data-palette="grist"] .settings-appearance-grid {');
mutateSource('la section n\'est plus nommée', 'index', 'aria-labelledby="settings-theme-title"', '');
mutateSource('la section passe en Édition seulement', 'index', '<div class="settings-section settings-appearance"', '<div class="settings-section settings-appearance edit-only"');
mutateSource('le radio « Grist » disparaît', 'index', 'name="settings-palette" value="grist"', 'name="settings-palette" value="gris"');
mutateSource('l\'essai n\'est plus lancé', 'runAll', ' test-appearance', '');
mutateStrings('« Automatique » devient « Système »', (s) => { s['appearance.theme.system'].fr = 'Système'; });
mutateStrings('une phrase n\'a plus d\'anglais', (s) => { delete s['appearance.unsaved'].en; });
mutateStrings('le verrou par un style n\'a plus son {style}', (s) => { s['appearance.palette.lockStyle'].fr = 'Verrouillé.'; });

mutations.forEach((m) => {
  let bad;
  try { bad = m.run(); } catch (e) { bad = ['la faute a fait lever l\'essai : ' + e.message]; }
  if (bad.length && !bad.every((b) => /^faute introuvable/.test(b))) console.log('OK faute volontaire vue : ' + m.label);
  else { failed = true; console.error('ÉCHEC faute volontaire NON vue : ' + m.label + (bad.length ? ' (' + bad[0] + ')' : '')); }
});

if (failed) { console.error('\nDes essais de l\'apparence ont échoué.'); process.exit(1); }
console.log('\nTous les essais de l\'apparence sont passés (' + mutations.length + ' fautes volontaires vues).');
