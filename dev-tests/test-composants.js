/*
 * Les composants communs du kit (consigne GFS 047, kit 0.52.0) — sans navigateur :
 *   node dev-tests/test-composants.js
 *
 *  - `js/greyed.js` : UN seul grisé (`GristBI.greyed.set`). Avant le kit un bouton est désactivé pour de bon, après il passe à `aria-disabled` et le kit explique ;
 *    une entrée « sans bruit » ne doit JAMAIS laisser le kit ouvrir sa fenêtre par défaut (elle fermait le menu et perdait le focus) ; une demande plus récente
 *    gagne ; sans le kit l'élément reste désactivé avec sa raison. Joué dans un `vm`, avec un faux chargeur que l'essai libère à la main.
 *  - le câblage : la feuille du kit liée AVANT celle du widget, le module nommé dans `js/modules.js`, UN seul bleu plein par écran (la liste est écrite ici),
 *    aucun bouton ni onglet ni titre de section à soi (les classes d'avant ont disparu), aucun `disabled` posé sur un bouton hors de `js/greyed.js`,
 *    le bouton plein d'une fenêtre qui est grisé ne reprend pas le bleu (1,2:1 vu dans Chromium).
 *
 * Tout est rejoué sur des VERSIONS FAUTIVES : chacune doit être vue. Les vrais clics, les contrastes et les mesures à 700 × 400 se jouent dans Chromium
 * (`dev-tests/test-browser.js`, scénario « composants »).
 */
'use strict';
const { assert, fs, path, vm, createChecks, readPages, assertScriptOrder } = require('./lib/shared.js');
const { read } = require('./lib/helpers.js');

const checks = createChecks({ normalize: (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value))) });
const { ok, eq, same } = checks;
const ROOT = path.join(__dirname, '..');

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 1. js/greyed.js, dans un vm
// ---------------------------------------------------------------------------------------------------------------------------------------------
function fakeElement(tag) {
  const classes = new Set();
  const attrs = {};
  return {
    tagName: tag || 'BUTTON', disabled: false, attrs,
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
    setAttribute: (k, v) => { attrs[k] = String(v); },
    removeAttribute: (k) => { delete attrs[k]; },
    getAttribute: (k) => (k in attrs ? attrs[k] : null)
  };
}

/**
 * Le texte de `js/greyed.js` (éventuellement faussé) face à un faux `GristBI`. `kit` : 'ok' (le chargeur répond quand l'essai le libère), 'fail' (il refuse) ou
 * 'none' (aucun chargeur). Rend de quoi piloter : `release()`, `greyCalls`, `notices`, `warnings`, `loaderCalls`.
 */
function loadGreyed(source, kit) {
  const world = { greyCalls: [], notices: [], warnings: [], loaderCalls: [] };
  let resolveKit; let rejectKit;
  const gate = new Promise((resolve, reject) => { resolveKit = resolve; rejectKit = reject; });
  const Components = {
    grey(el, reason, opts) {
      world.greyCalls.push({ el, reason, opts });
      if (reason) { el.classList.add('gf-greyed'); el.setAttribute('aria-disabled', 'true'); el.setAttribute('title', reason); }
      else { el.classList.remove('gf-greyed'); el.removeAttribute('aria-disabled'); el.removeAttribute('title'); }
    }
  };
  const GristBI = {
    i18n: { t: (key) => 'T:' + key },
    dialogs: { notice: (options) => { world.notices.push(options); return undefined; } }
  };
  if (kit !== 'none') GristBI.loader = { module: (name) => { world.loaderCalls.push(name); return gate; } };
  const sandbox = { GristBI, console: { warn: (...args) => world.warnings.push(args.join(' ')), log() {}, error() {} } };
  vm.runInNewContext(source, sandbox, { filename: 'greyed.js' });
  world.greyed = sandbox.GristBI.greyed;
  world.release = async () => {
    if (kit === 'fail') rejectKit(new Error('kit absent')); else resolveKit({ Components });
    for (let i = 0; i < 6; i += 1) await Promise.resolve();
    await new Promise((resolve) => setImmediate(resolve));
  };
  return world;
}

async function verifyGreyed(source) {
  // Avant le kit : un bouton est désactivé pour de bon et porte déjà le rendu du grisé.
  let w = loadGreyed(source, 'ok');
  assert.strictEqual(w.greyed.set(null, 'x'), null, 'set(null) rend null');
  const a = fakeElement('BUTTON');
  assert.strictEqual(w.greyed.set(a, 'Pas de table'), a, 'set rend l\'élément');
  assert.ok(a.disabled, 'avant le kit un bouton grisé est désactivé pour de bon (le geste ne part pas)');
  assert.ok(a.classList.contains('gf-greyed'), 'avant le kit il porte déjà la classe du grisé');
  assert.ok(w.greyed.is(a), 'is() dit vrai');
  assert.strictEqual(w.greyCalls.length, 0, 'le kit n\'est pas encore là : aucun appel');
  const div = fakeElement('DIV');
  w.greyed.set(div, 'raison');
  assert.ok(!div.disabled, 'un élément qui n\'est pas un bouton n\'est jamais désactivé');
  assert.ok(div.classList.contains('gf-greyed'), 'mais il porte la classe du grisé');
  // Dégrisé avant que le kit ne soit là.
  const early = fakeElement('BUTTON');
  w.greyed.set(early, 'r'); w.greyed.set(early, '');
  assert.ok(!early.disabled && !early.classList.contains('gf-greyed'), 'dégrisé avant le kit : plus de classe ni de désactivation');
  assert.ok(!w.greyed.is(early), 'is() dit faux');

  // Le kit arrive.
  await w.release();
  assert.strictEqual(JSON.stringify(w.loaderCalls), '["kit-composants"]', 'le module est demandé UNE fois, par son nom');
  const mine = w.greyCalls.filter((c) => c.el === a);
  assert.strictEqual(mine.length, 1, 'le kit grise le bouton une fois');
  assert.strictEqual(mine[0].reason, 'Pas de table', 'avec la raison demandée');
  assert.strictEqual(typeof mine[0].opts.explain, 'function', 'un clic EXPLIQUE (le kit a besoin d\'une fonction)');
  assert.ok(!a.disabled, 'le kit a pris le relais : le bouton garde le focus (aria-disabled, pas disabled)');
  assert.strictEqual(a.getAttribute('aria-disabled'), 'true', 'aria-disabled');
  mine[0].opts.explain('Pas de table'); // le kit passe la raison à la fonction
  assert.deepStrictEqual(JSON.parse(JSON.stringify(w.notices)), [{ title: 'T:grey.title', message: 'Pas de table' }], 'l\'explication est une fenêtre qui dit la raison');
  assert.ok(!w.greyCalls.some((c) => c.el === early && c.reason), 'ce qui avait été dégrisé n\'est pas grisé par le kit');

  // Après le kit : grisé, « sans bruit », dégrisé.
  const quiet = fakeElement('BUTTON');
  w.greyed.set(quiet, 'Déjà en haut', { silent: true });
  const quietCall = w.greyCalls.filter((c) => c.el === quiet)[0];
  assert.ok(quietCall, 'après le kit le grisé est immédiat');
  assert.strictEqual(typeof quietCall.opts.explain, 'function', 'une entrée sans bruit reçoit quand même une FONCTION : sans elle le kit ouvre sa fenêtre par défaut');
  const before = w.notices.length;
  assert.strictEqual(quietCall.opts.explain('Déjà en haut'), undefined, 'rien n\'est rendu');
  assert.strictEqual(w.notices.length, before, 'et aucune fenêtre ne s\'ouvre');
  w.greyed.set(quiet, '', { silent: true });
  assert.strictEqual(w.greyCalls.filter((c) => c.el === quiet).pop().reason, '', 'dégrisé : le kit reçoit une raison vide');
  assert.ok(!quiet.classList.contains('gf-greyed') && !w.greyed.is(quiet), 'plus grisé');
  w.greyed.set(quiet, 'Encore', {});
  w.greyCalls.filter((c) => c.el === quiet).pop().opts.explain('Encore');
  assert.strictEqual(w.notices.length, before + 1, 'sans l\'option « silent » un clic explique de nouveau');
  const other = fakeElement('BUTTON');
  w.greyed.set(other, 'r');
  assert.strictEqual(JSON.stringify(w.loaderCalls), '["kit-composants"]', 'le kit n\'est pas redemandé pour chaque élément');

  // Une demande plus récente gagne, même si le kit arrive après.
  w = loadGreyed(source, 'ok');
  const b = fakeElement('BUTTON');
  w.greyed.set(b, 'première'); w.greyed.set(b, 'seconde');
  await w.release();
  assert.strictEqual(JSON.stringify(w.greyCalls.filter((c) => c.el === b).map((c) => c.reason)), '["seconde"]', 'seule la dernière raison est écrite');
  const c = fakeElement('BUTTON');
  w.greyed.set(c, 'grisé'); // le kit est déjà là
  w = loadGreyed(source, 'ok');
  const d = fakeElement('BUTTON');
  w.greyed.set(d, 'grisé'); w.greyed.set(d, '');
  await w.release();
  assert.ok(!w.greyCalls.some((x) => x.el === d && x.reason), 'dégrisé avant l\'arrivée du kit : le kit ne le grise pas après coup');
  assert.ok(!d.disabled && !d.classList.contains('gf-greyed'), 'et il reste normal');

  // Le kit n'arrive pas : il reste désactivé, avec sa raison, et on le dit une fois.
  for (const mode of ['fail', 'none']) {
    w = loadGreyed(source, mode);
    const e = fakeElement('BUTTON');
    const f = fakeElement('BUTTON');
    w.greyed.set(e, 'Pas de kit'); w.greyed.set(f, 'Autre');
    await w.release();
    assert.ok(e.disabled, `kit ${mode} : le bouton reste désactivé (le geste n'est jamais fait par erreur)`);
    assert.strictEqual(e.getAttribute('aria-disabled'), 'true', `kit ${mode} : aria-disabled`);
    assert.strictEqual(e.getAttribute('title'), 'Pas de kit', `kit ${mode} : la raison en infobulle`);
    if (mode === 'fail') assert.strictEqual(w.warnings.length, 1, 'l\'échec du kit est dit UNE fois en console');
    w.greyed.set(e, '');
    await w.release();
    assert.strictEqual(e.getAttribute('aria-disabled'), null, `kit ${mode} : dégrisé, plus d'aria-disabled`);
    assert.strictEqual(e.getAttribute('title'), null, `kit ${mode} : ni d'infobulle`);
    assert.ok(!e.disabled, `kit ${mode} : ni désactivé`);
  }
}

const GREYED_MUTANTS = [
  ['le clic d\'une entrée sans bruit laisse le kit ouvrir sa fenêtre', 'C.grey(el, reason, { explain: silent.has(el) ? noExplain : explain });', 'C.grey(el, reason, silent.has(el) ? {} : { explain });'],
  ['« sans bruit » inversé', 'silent.has(el) ? noExplain : explain', 'silent.has(el) ? explain : noExplain'],
  ['le kit ne rend plus le focus au bouton', 'if (reason && isButton(el)) el.disabled = false;', ''],
  ['une demande plus récente ne gagne plus', 'if (wanted.get(el) !== reason) return; // une demande plus récente est passée', ''],
  ['sans le kit rien ne dit pourquoi', 'applyKit(C, el, why) : applyFallback(el, why)', 'applyKit(C, el, why) : undefined'],
  ['avant le kit le bouton reste cliquable', "el.classList.add('gf-greyed'); if (isButton(el)) el.disabled = true; }", "el.classList.add('gf-greyed'); }"],
  ['tout élément devient désactivable', "const isButton = (el) => el.tagName === 'BUTTON';", 'const isButton = () => true;'],
  ['le module est redemandé à chaque élément', 'if (!kitPromise) {', 'if (true) {'],
  ['is() ne suit plus le dégrisé', 'if (why) { greyed.add(el); } else { greyed.delete(el); }', 'greyed.add(el);'],
  ['la fenêtre d\'explication n\'a plus de titre', "title: t('grey.title')", "title: ''"],
  ['la raison n\'est plus l\'infobulle sans le kit', "el.setAttribute('title', reason);", ''],
  ['le dégrisé sans le kit laisse l\'infobulle', "el.removeAttribute('aria-disabled'); el.removeAttribute('title'); }", "el.removeAttribute('aria-disabled'); }"],
  ['l\'échec du kit ne se dit plus', 'console.warn(', 'console.log('],
  ['le dégrisé avant le kit laisse le bouton désactivé', "else { el.classList.remove('gf-greyed'); if (isButton(el)) el.disabled = false; }", "else { el.classList.remove('gf-greyed'); }"],
  ['le module a un autre nom', "loader.module('kit-composants').then(", "loader.module('kit-composant').then("]
];

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 2. Le câblage, lu dans les sources
// ---------------------------------------------------------------------------------------------------------------------------------------------
function jsSources() {
  const dir = path.join(ROOT, 'js');
  const files = {};
  fs.readdirSync(dir).filter((name) => name.endsWith('.js')).forEach((name) => { files[name] = fs.readFileSync(path.join(dir, name), 'utf8'); });
  return files;
}

const tagsOf = (html, name) => html.match(new RegExp(`<${name}\\b[^>]*>`, 'g')) || [];
const attrOf = (tag, attr) => { const m = new RegExp(`\\s${attr}="([^"]*)"`).exec(tag); return m ? m[1] : ''; };

/** Les seuls boutons de la page qui ne sont ni un bouton ni un onglet du kit : une croix de pastille et des lignes de menu. */
const NOT_KIT_BUTTONS = /\b(filter-chip-remove|menu-item)\b/;
/** UN seul bleu plein par écran : ces boutons, et eux seuls, portent `gf-btn-primary` (clé = identifiant, sinon la clé de texte). */
const PRIMARY_BUTTONS = ['add-tile-open', 'apply-advanced-filter', 'update-bookmark', 'keywords-start', 'comments.submit', 'pbix-import-create', 'csv-import-confirm-yes', 'welcome-add-all', 'empty-state-add', 'welcome-add', 'submit-tile'];
/** Les fichiers qui posent `.disabled` : des champs de saisie (jamais un bouton) ; un bouton passe par `GristBI.greyed`. */
const DISABLED_ALLOWED = ['greyed.js', 'keywords-panel.js', 'main-render.js', 'main.js'];

function verifyWiring(src) {
  const { html, harness, css, js } = src;

  // La feuille du kit avant celle du widget (une règle du widget l'emporte à égalité), la feuille des fenêtres du kit après.
  [[html, ''], [harness, '../']].forEach(([page, prefix]) => {
    const kitAt = page.indexOf(`<link rel="stylesheet" href="${prefix}kit/css/composants.css" />`);
    const own = page.indexOf(`<link rel="stylesheet" href="${prefix}css/style.css" />`);
    const windows = page.indexOf(`<link rel="stylesheet" href="${prefix}kit/css/windows.css" />`);
    assert.ok(kitAt > 0 && own > kitAt, 'la feuille des composants du kit est liée AVANT css/style.css');
    assert.ok(windows > own, 'la feuille des fenêtres du kit reste APRÈS css/style.css');
    assert.strictEqual(page.split('kit/css/composants.css').length - 1, 1, 'liée une seule fois');
  });
  ok(true, 'feuilles');
  assert.ok(js['modules.js'].includes("'kit-composants': () => import('../kit/js/composants.js'),"), 'js/modules.js nomme le module des composants (chemin littéral)');

  // Chaque bouton de la page est celui du kit, sauf la croix d'une pastille et les lignes de menu.
  const buttons = tagsOf(html, 'button');
  ok(buttons.length > 40, 'les boutons de la page sont lus (' + buttons.length + ')');
  buttons.forEach((tag) => {
    const cls = attrOf(tag, 'class');
    assert.ok(/\bgf-btn\b/.test(cls) || NOT_KIT_BUTTONS.test(cls), 'un bouton à soi : ' + tag.slice(0, 120));
  });
  const primaries = buttons.filter((tag) => /\bgf-btn-primary\b/.test(attrOf(tag, 'class'))).map((tag) => attrOf(tag, 'id') || attrOf(tag, 'data-i18n'));
  assert.deepStrictEqual(primaries.slice().sort(), PRIMARY_BUTTONS.slice().sort(), 'les boutons pleins de la page (UN par écran : « Ajouter » de la barre, l\'action d\'une fenêtre, de l\'écran vide…)');
  const flat = [html, harness, css].concat(Object.values(js)).join('\n');
  assert.ok(!/(?<![\w-])btn-(primary|secondary|danger|ghost)\b/.test(flat), 'plus aucune classe de bouton d\'avant (btn-primary, btn-secondary, btn-danger, btn-ghost)');

  // Les onglets, l'écran vide et les titres de section du kit.
  assert.ok(/id="page-tabs" class="page-tabs gf-tabs"/.test(html), 'les onglets de page sont des .gf-tabs');
  assert.ok(/class="gf-tab page-tab\$\{active/.test(js['main-render.js']), 'chaque onglet est un .gf-tab');
  assert.ok(/class="gf-empty empty-state-read read-only"/.test(html) && html.includes('gf-empty-title') && html.includes('gf-empty-text') && html.includes('gf-empty-icon'), 'l\'écran vide de la Lecture est un .gf-empty');
  // Les trois écrans vides (document sans table, table sans ligne, onglet vide) sont ceux du kit : icône, titre, phrase, bouton ; le cadre `#empty-state` n'a plus de trait ni de remplissage.
  assert.ok(/<div id="empty-state-connection" class="gf-empty empty-state-connection">\s*<span class="gf-empty-icon">[\s\S]*?<h2 id="empty-state-title" class="gf-empty-title"><\/h2>\s*<p id="empty-state-status" class="gf-empty-text" role="status" hidden><\/p>\s*<button id="retry-connect" type="button" class="gf-btn"/.test(html), 'l\'état de la connexion est un .gf-empty : icône, titre, phrase, boutons');
  assert.ok(/<div class="gf-empty welcome-empty-table">\s*<span class="gf-empty-icon">[\s\S]*?<h2 class="gf-empty-title" data-i18n="welcome\.emptyTable\.title">[^<]*<\/h2>\s*<p id="welcome-no-rows" class="gf-empty-text" role="status" hidden><\/p>/.test(html), 'la table sans ligne est un .gf-empty : icône, titre, phrase');
  assert.ok(/emptyStateTitleEl\.textContent = connected \? '' : connectionShortMessage\(\);/.test(js['main-render.js']) && /sentence === emptyStateTitleEl\.textContent/.test(js['main-render.js']), 'le titre de l\'écran de connexion est la forme courte, la phrase la forme complète (jamais redite)');
  assert.ok(!/(^|\n)\.empty-state\s*\{/.test(css) && !/(^|\n)\.welcome-no-rows\s*\{/.test(css) && !/#retry-connect, #import-file-connect \{/.test(css), 'plus de cadre en pointillé, de remplissage ni de centrage propres aux écrans vides');
  assert.ok(css.includes('.empty-state.is-connected .empty-state-connection { display: none; }') && css.includes('.welcome-empty-table:has(> #welcome-no-rows[hidden]) { display: none; }'), 'chaque écran vide se cache avec sa raison d\'être (`.gf-empty` est une colonne, `hidden` n\'y suffit pas)');
  assert.ok((html.match(/class="[^"]*\bgf-section-title\b/g) || []).length >= 12, 'les titres de section sont des .gf-section-title (les six titres de réglages sont devenus des lignes repliées au lot 4, restent les trois titres de groupe)');
  ['tile-edit edit-only', 'tile-zoom', 'tile-comments', 'tile-detail read-only', 'tile-more edit-only'].forEach((name) => {
    assert.ok(js['main-render.js'].includes(`<button class="gf-btn gf-btn-quiet ${name}"`), `le bouton « ${name} » de l'en-tête d'une tuile est un bouton du kit`);
  });

  // Rien de ce qu'un composant du kit fait déjà n'est refait dans css/style.css.
  assert.ok(!/(^|\n)\.(page-tab|pop-title|empty-state-icon|empty-state-title|empty-state-text|btn-primary|btn-secondary|btn-danger|btn-ghost)\s*[{,:\n]/.test(css), 'css/style.css ne refait ni onglet, ni titre de section, ni écran vide, ni bouton');
  assert.ok(!/(^|\n)(button\.)?gf-btn\s*\{/.test(css), 'css/style.css ne redéfinit pas le bouton du kit');
  assert.ok(css.includes('\n.gf-btn[hidden] { display: none; }'), 'un bouton du kit caché l\'est vraiment (display: inline-flex bat [hidden])');
  // Un seul bleu plein : quand l'accueil d'un onglet vide porte l'action en bleu, le « Ajouter » de la barre prend le fond doux (et pas sur un tableau de bord rempli).
  assert.ok(css.includes(':root body:has(#welcome:not([hidden]) #welcome-suggestions:not([hidden]) #welcome-add-all:not([hidden])) .bar-btn-add,'), 'le « Ajouter » de la barre devient doux avec « Ajouter ces visualisations »');
  assert.ok(css.includes(':root body:has(#welcome:not([hidden]) > #welcome-add:not([hidden])) .bar-btn-add {'), 'le « Ajouter » de la barre devient doux avec le gros bouton, seulement quand l\'accueil est affiché');
  assert.ok(/\.settings-close \{ width: 26px;/.test(css), 'la croix d\'une fenêtre est un bouton carré de 26 px');

  // Le bouton plein d'une fenêtre qui est grisé ne reprend pas le bleu de la règle d'ambiance (vu dans Chromium : texte discret sur fond bleu, 1,2:1).
  const fill = css.indexOf(':root .pp-modal-actions button.pp-modal-primary {');
  const hover = css.indexOf(':root .pp-modal-actions button.pp-modal-primary:hover {');
  const grey = css.indexOf(':root .pp-modal-actions button.pp-modal-primary[aria-disabled="true"], :root .pp-modal-actions button.pp-modal-primary[aria-disabled="true"]:hover { background: transparent;');
  assert.ok(fill > 0 && hover > fill && grey > hover, 'la règle du bouton plein grisé vient APRÈS celles du bleu, avec le même préfixe');

  // Un bouton ne se désactive jamais à la main : il passe par le grisé.
  const assigners = Object.keys(js).filter((name) => /\.disabled\s*=[^=]/.test(js[name])).sort();
  assert.deepStrictEqual(assigners.filter((name) => !DISABLED_ALLOWED.includes(name)), [], 'seuls ces fichiers posent `.disabled` (des champs de saisie) : ' + DISABLED_ALLOWED.join(', '));
  ['main-tile-menu.js', 'main-suggest.js', 'main-dialogs.js', 'main-fields.js'].forEach((name) => assert.ok(/GristBI\.greyed\.set\(/.test(js[name]), name + ' passe par GristBI.greyed'));

  // Un rendu ne dégrise pas ce qu'un autre fichier a grisé pour SA raison : les flèches ▲ ▼ d'une colonne (première / dernière place) survivent à `render()`.
  assert.ok(js['main-render.js'].includes("form.querySelectorAll('button:not(.col-move)').forEach((el) => GristBI.greyed.set(el, why));"), 'main-render.js : le grisé « pas de table » ne touche pas les flèches de colonne');

  // Les phrases du grisé existent dans les deux langues.
  const panels = js['i18n-strings-panels.js'];
  ['grey.title', 'grey.noTable', 'grey.busy'].forEach((key) => {
    const entry = new RegExp(`'${key.replace('.', '\\.')}': \\{ fr: '[^']+', en: '[^']+' \\}`).test(panels);
    assert.ok(entry, key + ' : fr et en');
  });
}

function sources() {
  const pages = readPages();
  return { html: pages.html, harness: pages.harness, css: fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8'), js: jsSources() };
}

const WIRING_MUTANTS = [
  ['la feuille des composants n\'est plus liée', 'html', '<link rel="stylesheet" href="kit/css/composants.css" />\n', ''],
  ['le harnais n\'a plus la feuille des composants', 'harness', '<link rel="stylesheet" href="../kit/css/composants.css" />\n', ''],
  ['la feuille des composants vient après celle du widget', 'html', '<link rel="stylesheet" href="kit/css/composants.css" />\n<link rel="stylesheet" href="css/style.css" />', '<link rel="stylesheet" href="css/style.css" />\n<link rel="stylesheet" href="kit/css/composants.css" />'],
  ['le module des composants n\'est plus nommé', 'modules', "  'kit-composants': () => import('../kit/js/composants.js'),\n", ''],
  ['un bouton à soi', 'html', 'id="export-pdf" type="button" class="menu-item"', 'id="export-pdf" type="button" class="bar-btn"'],
  ['la croix d\'une fenêtre n\'est plus un bouton du kit', 'html', 'id="settings-close" type="button" class="gf-btn gf-btn-quiet settings-close"', 'id="settings-close" type="button" class="settings-close"'],
  ['un second bleu plein', 'html', 'id="export-excel" type="button" class="menu-item"', 'id="export-excel" type="button" class="gf-btn gf-btn-primary menu-item"'],
  ['le bleu plein de la barre disparaît', 'html', 'id="add-tile-open" type="button" class="gf-btn gf-btn-primary bar-btn', 'id="add-tile-open" type="button" class="gf-btn bar-btn'],
  ['une classe de bouton d\'avant', 'html', 'id="export-pdf" type="button" class="menu-item"', 'id="export-pdf" type="button" class="menu-item btn-secondary"'],
  ['les onglets ne sont plus ceux du kit', 'html', 'id="page-tabs" class="page-tabs gf-tabs"', 'id="page-tabs" class="page-tabs"'],
  ['l\'écran de connexion n\'est plus celui du kit', 'html', '<div id="empty-state-connection" class="gf-empty empty-state-connection">', '<div id="empty-state-connection" class="empty-state-connection">'],
  ['la table sans ligne n\'est plus un écran du kit', 'html', '<div class="gf-empty welcome-empty-table">', '<div class="welcome-empty-table">'],
  ['le cadre en pointillé revient', 'css', '/* Les écrans vides sont ceux du kit', '.empty-state { border: 1px dashed var(--border-strong); padding: 36px 16px; }\n/* Les écrans vides sont ceux du kit'],
  ['l\'écran de connexion reste affiché une fois la table connectée', 'css', '.empty-state.is-connected .empty-state-connection { display: none; }', ''],
  ['l\'écran de la table sans ligne reste affiché sans sa phrase', 'css', '.welcome-empty-table:has(> #welcome-no-rows[hidden]) { display: none; }', ''],
  ['le titre de la connexion n\'est plus écrit', 'mainRender', "emptyStateTitleEl.textContent = connected ? '' : connectionShortMessage();", "emptyStateTitleEl.textContent = '';"],
  ['l\'écran vide n\'est plus celui du kit', 'html', 'class="gf-empty empty-state-read read-only"', 'class="empty-state-read read-only"'],
  ['un bouton de l\'en-tête d\'une tuile n\'est plus celui du kit', 'mainRender', '<button class="gf-btn gf-btn-quiet tile-zoom"', '<button class="tile-zoom"'],
  ['un onglet n\'est plus un .gf-tab', 'mainRender', 'class="gf-tab page-tab${active', 'class="page-tab${active'],
  ['le style refait un onglet', 'css', '.page-tab-group { display: inline-flex; align-items: center; }', '.page-tab { padding: 4px; }\n.page-tab-group { display: inline-flex; align-items: center; }'],
  ['le style refait le bouton du kit', 'css', '.btn-chip { gap: 5px;', 'gf-btn { height: 30px; }\n.btn-chip { gap: 5px;'],
  ['un bouton du kit caché reste visible', 'css', '\n.gf-btn[hidden] { display: none; }', '\n'],
  ['le « Ajouter » de la barre reste bleu à côté de l\'accueil (2 bleus)', 'css', ':root body:has(#welcome:not([hidden]) #welcome-suggestions:not([hidden]) #welcome-add-all:not([hidden])) .bar-btn-add,', ':root body:has(#zzz) .bar-btn-add,'],
  ['le « Ajouter » de la barre devient doux même sur un tableau de bord rempli', 'css', ':root body:has(#welcome:not([hidden]) > #welcome-add:not([hidden])) .bar-btn-add {', ':root body:has(#welcome-add:not([hidden])) .bar-btn-add {'],
  ['la croix d\'une fenêtre n\'est plus carrée', 'css', '.settings-close { width: 26px; padding: 0; justify-content: center;', '.settings-close { padding: 0 6px;'],
  ['le bouton plein grisé d\'une fenêtre redevient bleu', 'css', ':root .pp-modal-actions button.pp-modal-primary[aria-disabled="true"], :root .pp-modal-actions button.pp-modal-primary[aria-disabled="true"]:hover { background: transparent;', ':root .pp-modal-actions button.pp-modal-primary[aria-disabled="true"], :root .pp-modal-actions button.pp-modal-primary[aria-disabled="true"]:hover { background: var(--fill);'],
  ['le grisé « pas de table » dégrise les flèches de colonne', 'mainRender', "form.querySelectorAll('button:not(.col-move)').forEach((el) => GristBI.greyed.set(el, why));", "form.querySelectorAll('button').forEach((el) => GristBI.greyed.set(el, why));"],
  ['une entrée de menu se désactive à la main', 'tileMenu', "GristBI.greyed.set(item, stuck ? t(reasonKey) : '', { silent: true });", 'item.disabled = stuck;'],
  ['la phrase du grisé n\'a plus d\'anglais', 'panels', "'grey.noTable': { fr:", "'grey.noTable2': { fr:"]
];
const MUTANT_FILES = { modules: 'modules.js', mainRender: 'main-render.js', tileMenu: 'main-tile-menu.js', panels: 'i18n-strings-panels.js' };

function mutate(base, key, from, to) {
  const copy = { html: base.html, harness: base.harness, css: base.css, js: Object.assign({}, base.js) };
  const file = MUTANT_FILES[key];
  const holder = file ? copy.js : copy;
  const name = file || key;
  assert.strictEqual(holder[name].split(from).length - 1, 1, `version fautive : le texte cité doit figurer une fois, et une seule, dans ${name} : ${from.slice(0, 80)}`);
  holder[name] = holder[name].replace(from, () => to);
  return copy;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 3. Le kit lui-même : ce dont ce widget se sert existe
// ---------------------------------------------------------------------------------------------------------------------------------------------
function verifyKit() {
  const css = fs.readFileSync(path.join(ROOT, 'kit', 'css', 'composants.css'), 'utf8');
  ['.gf-btn', '.gf-btn-sm', '.gf-btn-lg', '.gf-btn-primary', '.gf-btn-quiet', '.gf-btn-danger', '.gf-greyed', '.gf-empty', '.gf-tabs', '.gf-tab', '.gf-section-title'].forEach((selector) => {
    assert.ok(css.includes(selector), 'kit/css/composants.css définit ' + selector);
  });
  const js = fs.readFileSync(path.join(ROOT, 'kit', 'js', 'composants.js'), 'utf8');
  assert.ok(/Components\s*=\s*\{[^}]*grey/.test(js) || /export const Components/.test(js), 'kit/js/composants.js exporte Components');
  // Les fenêtres du kit offrent un bouton grisé par `confirmReason` (kit 0.52.0) : js/dialogs.js le passe.
  const dialogs = fs.readFileSync(path.join(ROOT, 'js', 'dialogs.js'), 'utf8');
  assert.ok(/confirmReason/.test(dialogs), 'js/dialogs.js passe confirmReason au kit');
  const dialogsKit = fs.readFileSync(path.join(ROOT, 'kit', 'js', 'dialogs.js'), 'utf8');
  assert.ok(/confirmReason/.test(dialogsKit), 'le kit connaît confirmReason');
}

(async () => {
  const greyedSource = read('js', 'greyed.js');
  await verifyGreyed(greyedSource);
  ok(true, 'greyed.js');
  const base = sources();
  verifyWiring(base);
  ok(true, 'câblage');
  verifyKit();
  ok(true, 'kit');
  assertScriptOrder(['dialogs.js', 'greyed.js', 'main-core.js'], 'js/greyed.js est chargé après js/dialogs.js et avant js/main-core.js, dans index.html ET le harnais');
  ok(true, 'ordre des scripts');

  const missed = [];
  for (const [label, from, to] of GREYED_MUTANTS) {
    assert.strictEqual(greyedSource.split(from).length - 1, 1, `version fautive « ${label} » : le texte cité doit figurer une fois, et une seule, dans js/greyed.js`);
    let seen = false;
    try { await verifyGreyed(greyedSource.replace(from, () => to)); } catch (e) { seen = true; }
    if (!seen) missed.push(label);
  }
  for (const [label, key, from, to] of WIRING_MUTANTS) {
    let seen = false;
    try { verifyWiring(mutate(base, key, from, to)); } catch (e) { if (/doit figurer une fois/.test(String(e.message))) throw e; seen = true; }
    if (!seen) missed.push(label);
  }
  assert.deepStrictEqual(missed, [], `versions fautives non vues : ${missed.join(' ; ')}`);
  const total = GREYED_MUTANTS.length + WIRING_MUTANTS.length;
  console.log(`OK composants du kit (grisé unique, feuille et module, un seul bleu plein, aucun composant refait) — ${total} versions fautives vues sur ${total}`);
})().catch((e) => { console.error(String(e.stack || e.message || e).slice(0, 2000)); process.exitCode = 1; });
