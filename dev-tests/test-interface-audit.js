/*
 * Audit de l'interface du 23/12/2026, lot 1 « Place au contenu » — sans navigateur :
 *   node dev-tests/test-interface-audit.js
 *
 * Quatre changements, mesurés à 700 x 400 px (la taille d'un widget dans une page de Grist) :
 *  1. la barre du haut reste sur UNE ligne tant que les onglets tiennent entiers à côté des boutons (`js/appbar.js:fitTabsLevel`, palier 3 ;
 *     `js/main-render.js:fitPageTabs` ; `css/style.css`, bloc `@media (max-width: 760px)`) ;
 *  2. la vue suivie et les filtres tiennent sur une ligne (la pastille de la vue n'a plus son bouton « Mettre à jour », resté dans le menu Vues ;
 *     « Effacer les filtres » s'écrit « Effacer », ses mots entiers restent son nom accessible et son infobulle) ;
 *  4. l'accueil d'un onglet vide (les suggestions d'abord, l'explication derrière « Comment ça marche ? », un vrai écran vide en Lecture dont
 *     le bouton fait passer en Édition et ouvre le panneau) ;
 *  5. les types d'abord dans le panneau « Ajouter une visualisation » (une carte par type sur une ligne, le conseil dans l'infobulle et pour un
 *     lecteur d'écran, « Recommandé » = un point que la légende explique, les suggestions APRÈS les types).
 * (Le changement 3 attend GFS : rien n'est codé.)
 *
 * Ce fichier garde : le comportement (le choix du palier sur un modèle de largeurs, `fitPageTabs`, le bouton de l'écran vide et `markRecommended`
 * joués dans un `vm` sur un faux DOM), le câblage lu dans les sources, la feuille de style analysée règle par règle, les textes fr/en, puis des
 * VERSIONS FAUTIVES : chacune doit être vue. Les mesures en pixels et les vrais gestes se jouent dans Chromium (`dev-tests/test-browser.js`,
 * scénario « audit de l'interface, lot 1 », `TEST_BROWSER_ONLY=audit1`).
 */
'use strict';
const { assert, vm, createChecks, loadModule, codeOf, assertIdsInPages } = require('./lib/shared.js');
const { read, parseCssRules } = require('./lib/helpers.js');
const i18n = require('../js/i18n.js');

const checks = createChecks();
const { ok, eq, same } = checks;

const FILES = {
  appbar: ['js', 'appbar.js'], render: ['js', 'main-render.js'], panel: ['js', 'main-panel.js'], suggest: ['js', 'main-suggest.js'],
  core: ['js', 'main-core.js'], html: ['index.html'], css: ['css', 'style.css'],
  app: ['js', 'i18n-strings-app.js'], panels: ['js', 'i18n-strings-panels.js'], advice: ['js', 'i18n-strings-advice.js']
};
const sources = () => Object.fromEntries(Object.entries(FILES).map(([key, parts]) => [key, read(...parts)]));

// Une entrée du dictionnaire lue dans le TEXTE d'un fichier de chaînes (pour qu'une version fautive du fichier soit vue) : `{ fr, en }` ou `null`.
function entry(text, key) {
  // Une entrée tient sur une ligne (`'clé': { fr: '…', en: '…' },`) ; son texte peut porter des accolades (`{reason}`).
  const m = text.match(new RegExp(`'${key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}':\\s*(\\{.*\\})\\s*,?\\s*$`, 'm'));
  return m ? vm.runInNewContext(`(${m[1]})`) : null;
}
const both = (e) => Boolean(e) && typeof e.fr === 'string' && e.fr.trim() !== '' && typeof e.en === 'string' && e.en.trim() !== '';

// Le bloc d'un élément de la page : de sa balise d'ouverture à `until` (exclu).
function block(html, from, until) {
  const start = html.indexOf(from);
  const end = start === -1 ? -1 : html.indexOf(until, start + from.length);
  assert.ok(start !== -1 && end !== -1, `index.html : le bloc « ${from} » … « ${until} » est introuvable`);
  return html.slice(start, end);
}

// Les règles de la feuille dont le sélecteur (ou l'un des sélecteurs d'une liste) est exactement `selector`.
const rulesFor = (rules, selector) => rules.filter((r) => r.selector.split(',').map((s) => s.trim()).includes(selector));
const declOf = (rules, selector, prop) => rulesFor(rules, selector).map((r) => r.decls[prop]).filter((v) => v !== undefined);

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 1. La barre sur une ligne
// ---------------------------------------------------------------------------------------------------------------------------------------------

// Le modèle de largeurs de dev-tests/test-data.js, avec un palier de plus : sur leur propre ligne (3), les onglets ne sont jamais rognés.
const FULL = 300; // largeur offerte aux onglets par la barre complète
const NAME_W = 60; // gagnée en effaçant le nom de la vue
const LABELS_W = 100; // gagnée en effaçant en plus les libellés des boutons
function runFit(appbar, need, hasName, canStack) {
  const calls = [];
  let level = -1;
  const avail = () => (level === 3 ? Infinity : FULL + (level >= 1 && hasName ? NAME_W : 0) + (level === 2 ? LABELS_W : 0));
  const args = [() => need > avail(), (n) => { level = n; calls.push(n); }, hasName];
  if (canStack !== undefined) args.push(canStack);
  const result = appbar.fitTabsLevel(...args);
  return { result, calls, final: level };
}
// L'oracle, écrit sans la fonction : le premier palier qui suffit, dans l'ordre 0, 1 (s'il y a un nom), 2, puis 3 seulement s'il est permis.
function expectedLevel(need, hasName, canStack) {
  if (need <= FULL) return 0;
  if (hasName && need <= FULL + NAME_W) return 1;
  if (need <= FULL + (hasName ? NAME_W : 0) + LABELS_W) return 2;
  if (canStack) return 3;
  return hasName ? 1 : 0;
}

function verifyFitLevels(S) {
  const appbar = loadModule('appbar.js', () => S.appbar);
  for (const hasName of [true, false]) {
    for (const canStack of [undefined, false, true]) {
      for (let need = 200; need <= 700; need += 10) {
        const x = runFit(appbar, need, hasName, canStack);
        const label = `besoin ${need}, nom ${hasName}, empiler ${canStack}`;
        same(x.result, expectedLevel(need, hasName, Boolean(canStack)), `${label} : le palier attendu`);
        same(x.final, x.result, `${label} : le dernier réglage posé est le palier rendu`);
        ok(x.calls[0] === 0, `${label} : on repart toujours de la barre complète`);
        ok(x.calls.every((n, i) => i === 0 || n !== x.calls[i - 1]), `${label} : jamais deux fois de suite le même réglage`);
        if (!canStack) ok(!x.calls.includes(3), `${label} : sans permission, les onglets ne passent jamais dessous`);
        if (x.result === 3) ok(x.calls.includes(2), `${label} : les onglets ne passent dessous qu'après avoir essayé d'alléger la barre`);
      }
    }
  }
  // Trois arguments (l'appel d'avant ce lot) : exactement le comportement d'avant.
  eq(runFit(appbar, FULL + 500, true).calls, [0, 1, 2, 1], 'trois arguments, rien ne suffit : le nom reste effacé, les libellés reviennent');
  eq(runFit(appbar, FULL + 500, false).calls, [0, 2, 0], 'trois arguments, sans nom : la barre complète revient');
  eq(runFit(appbar, FULL + 500, true, true).calls, [0, 1, 2, 3], 'barre étroite, rien ne suffit : les onglets passent sur leur ligne, en dernier');
  eq(runFit(appbar, FULL + 500, false, true).calls, [0, 2, 3], 'barre étroite, sans nom de vue : pas de palier 1');
}

// `fitPageTabs` (js/main-render.js) joué sur une fausse barre : les classes posées, la requête de largeur demandée, ce qui est mesuré.
function runFitPageTabs(S, scene) {
  const code = S.render;
  const start = code.indexOf('const NARROW_BAR');
  const end = code.indexOf('function revealActiveTab()');
  assert.ok(start !== -1 && end > start, 'js/main-render.js : `NARROW_BAR` … `fitPageTabs` sont introuvables');
  const classes = new Set();
  const asked = [];
  const after = [];
  const has = (name) => classes.has(name);
  const tabsRoom = () => (has('bar-tabs-below') ? Infinity : FULL + (has('bar-names-hidden') && scene.hasName ? NAME_W : 0) + (has('bar-labels-hidden') ? NAME_W + LABELS_W : 0));
  const sandbox = {
    window: {},
    pageTabsEl: { get scrollWidth() { return scene.need; }, get clientWidth() { return Math.min(scene.need, tabsRoom()); } },
    // La barre elle-même peut déborder alors que les onglets ne sont pas rognés (ils ne rétrécissent pas sous leur largeur minimale).
    appbarEl: {
      classList: { toggle: (name, on) => { if (on) classes.add(name); else classes.delete(name); } },
      get scrollWidth() { return 700 + (scene.barOverflow && !has('bar-tabs-below') ? scene.barOverflow : 0); },
      get clientWidth() { return 700; }
    },
    viewsActiveNameEl: { hidden: !scene.hasName },
    updateTabsOverflow: () => after.push('overflow'),
    revealActiveTab: () => after.push('reveal'),
    GristBI: { appbar: loadModule('appbar.js', () => S.appbar) }
  };
  if (scene.width !== undefined) {
    sandbox.window.matchMedia = (query) => {
      asked.push(query);
      const m = /^\(max-width:\s*(\d+)px\)$/.exec(query);
      return { matches: Boolean(m) && scene.width <= Number(m[1]) };
    };
  }
  vm.runInNewContext(`${code.slice(start, end)}\nthis.fitPageTabs = fitPageTabs;`, sandbox);
  sandbox.fitPageTabs();
  const first = { classes: [...classes].sort(), after: after.slice() };
  if (scene.thenNeed !== undefined) { scene.need = scene.thenNeed; sandbox.fitPageTabs(); }
  return { first, classes: [...classes].sort(), asked };
}

function verifyBar(S) {
  verifyFitLevels(S);
  const fit = (scene) => runFitPageTabs(S, scene);
  eq(fit({ width: 700, need: 280, hasName: true }).classes, [], 'barre étroite, les onglets tiennent : une seule ligne, rien n\'est allégé');
  eq(fit({ width: 700, need: FULL + 500, hasName: true }).classes, ['bar-tabs-below'], 'barre étroite, rien ne suffit : les onglets passent sur leur ligne (et rien d\'autre n\'est effacé)');
  eq(fit({ width: 700, need: FULL + NAME_W + 40, hasName: true }).classes, ['bar-labels-hidden'], 'barre étroite, les libellés suffisent : on reste sur une ligne');
  eq(fit({ width: 700, need: FULL + 30, hasName: true }).classes, ['bar-names-hidden'], 'barre étroite, le nom de la vue suffit');
  eq(fit({ width: 1000, need: FULL + 500, hasName: true }).classes, ['bar-names-hidden'], 'barre large : les onglets ne passent JAMAIS dessous (ils défilent)');
  eq(fit({ width: 1000, need: FULL + 500, hasName: false }).classes, [], 'barre large, sans nom de vue : la barre complète');
  eq(fit({ width: 761, need: FULL + 500, hasName: false }).classes, [], 'un pixel au-dessus du seuil : comme une barre large');
  eq(fit({ width: 760, need: FULL + 500, hasName: false }).classes, ['bar-tabs-below'], 'au seuil : barre étroite');
  eq(fit({ need: FULL + 500, hasName: false }).classes, [], 'un navigateur sans `matchMedia` : jamais d\'erreur, jamais d\'onglets dessous');
  eq(fit({ width: 700, need: 280, hasName: false, barOverflow: 7 }).classes, ['bar-tabs-below'], 'la barre déborde alors que les onglets tiennent (7 px mesurés en Lecture à 700 px) : c\'est rogné aussi');
  const twice = fit({ width: 700, need: FULL + 500, hasName: true, thenNeed: 280 });
  eq([twice.first.classes, twice.classes], [['bar-tabs-below'], []], 'un onglet retiré : la barre revient sur une ligne au prochain ajustement');
  eq(twice.first.after, ['overflow', 'reveal'], 'après le choix du palier : le fondu des onglets puis l\'onglet actif ramené dans la vue');

  // Le seuil : UNE valeur, écrite dans le script et dans la feuille.
  const asked = fit({ width: 700, need: FULL + 500, hasName: false }).asked;
  ok(asked.length === 1, 'la largeur de la fenêtre est demandée une fois par ajustement (jamais gardée d\'un ajustement à l\'autre)');
  const query = asked[0];
  ok(/^\(max-width: \d+px\)$/.test(query || ''), 'le seuil de la barre étroite est une requête de largeur');
  const rules = parseCssRules(S.css);
  const stacked = rules.filter((r) => r.selector.indexOf('.bar-tabs-below') !== -1);
  ok(stacked.length >= 6, 'la feuille a ses règles de barre étroite');
  const narrower = (media) => { const m = /max-width: (\d+)px/.exec(media || ''); return m ? Number(m[1]) : Infinity; };
  const limit = narrower(query);
  ok(stacked.every((r) => narrower(r.media) <= limit), 'toute règle qui lit `bar-tabs-below` vit sous le seuil de la barre étroite');
  const wrap = rules.filter((r) => r.selector === '.appbar.bar-tabs-below' && r.decls['flex-wrap'] === 'wrap');
  eq(wrap.map((r) => r.media), [`@media ${query}`], 'les onglets ne passent à la ligne que sous la classe, dans le bloc du MÊME seuil que le script');
  const tabs = rules.find((r) => r.selector === '.appbar.bar-tabs-below > .page-tabs' && r.media === `@media ${query}`);
  ok(tabs && tabs.decls.order === '10' && tabs.decls['overflow-x'] === 'auto' && /^1 1 calc\(100% /.test(tabs.decls.flex || ''), 'sur leur ligne : après les boutons, toute la largeur, défilables');
  // Rien ne fait passer la barre à la ligne sans la classe (c'était le cas avant : deux rangées à toute largeur étroite).
  const bare = rules.filter((r) => r.selector.split(',').some((s) => /^\.appbar(\s|>|$)/.test(s.trim()) || /^\.appbar:not\(\.bar-tabs-below\)/.test(s.trim())));
  ok(bare.length >= 5, 'des règles de la barre sans la classe existent (le modèle est le bon)');
  ok(bare.every((r) => r.decls['flex-wrap'] !== 'wrap' && r.decls.order === undefined), 'sans la classe : jamais de retour à la ligne ni d\'ordre changé');
  ok(rulesFor(rules, '.appbar:not(.bar-tabs-below) > #filter-toggle').some((r) => r.decls['margin-left'] === 'auto' && r.media === `@media ${query}`), 'sur une ligne, le premier bouton de droite se pousse lui-même');
  ok(rules.some((r) => r.media === `@media ${query}` && /\.appbar:not\(\.bar-tabs-below\) > \.appbar-spacer/.test(r.selector) && r.decls.display === 'none'), 'sur une ligne, l\'espace élastique ne coûte rien');

  // Câblage : les trois classes, le quatrième argument, ce qui est mesuré.
  const render = codeOf(S.render);
  ok(/classList\.toggle\('bar-names-hidden', level === 1\)/.test(render) && /classList\.toggle\('bar-labels-hidden', level === 2\)/.test(render) && /classList\.toggle\('bar-tabs-below', level === 3\)/.test(render), 'une classe par palier, jamais deux à la fois');
  ok(/\}, !viewsActiveNameEl\.hidden, barIsNarrow\(\)\);/.test(render), 'la permission d\'empiler vient de la largeur de la fenêtre, lue à chaque ajustement');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 2. La vue et les filtres sur une ligne
// ---------------------------------------------------------------------------------------------------------------------------------------------
function verifyChips(S) {
  ok(S.html.indexOf('view-chip-update') === -1, 'la pastille de la vue n\'a plus son bouton « Mettre à jour »');
  ok(/<button id="update-bookmark"/.test(S.html), '« Mettre à jour la vue » reste dans le menu Vues');
  const js = codeOf(S.render) + codeOf(S.core) + codeOf(S.panel) + codeOf(S.suggest);
  ok(js.indexOf('viewChipUpdate') === -1, 'plus aucune référence au bouton retiré');
  ok(/updateBookmarkBtn\.addEventListener\('click'/.test(js), 'le bouton du menu Vues met toujours la vue à jour');
  ok(rulesFor(parseCssRules(S.css), '.view-chip .link-btn').length === 0, 'plus de style pour le bouton retiré');
  ok(entry(S.panels, 'views.chip.update') === null && entry(S.app, 'views.chip.update') === null, 'la phrase du bouton retiré n\'est plus dans le dictionnaire');

  const clear = S.html.match(/<button id="clear-filter"([^>]*)>([\s\S]*?)<\/button>/);
  ok(clear, 'le bouton « Effacer » de la rangée des filtres');
  ok(/data-i18n-aria="topbar\.clearFilters"/.test(clear[1]) && /data-i18n-title="topbar\.clearFilters"/.test(clear[1]), 'son nom accessible et son infobulle gardent les mots entiers');
  ok(/aria-label="Effacer les filtres"/.test(clear[1]) && /title="Effacer les filtres"/.test(clear[1]), 'avant la traduction aussi');
  ok(/<span data-i18n="topbar\.clearFilters\.short">Effacer<\/span>/.test(clear[2]), 'son texte visible est le mot court');
  const long = entry(S.app, 'topbar.clearFilters');
  const short = entry(S.app, 'topbar.clearFilters.short');
  ok(both(long) && both(short), 'les deux textes, fr et en');
  for (const lang of ['fr', 'en']) ok(long[lang].indexOf(short[lang]) === 0 && short[lang].length < long[lang].length, `${lang} : le mot court est le début des mots entiers`);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 4. L'accueil d'un onglet vide
// ---------------------------------------------------------------------------------------------------------------------------------------------
function verifyWelcome(S) {
  const suggestions = block(S.html, '<div id="welcome-suggestions"', '<div id="empty-state"');
  ok(suggestions.indexOf('welcome.subtitle') === -1 && suggestions.indexOf('welcome-sub') === -1, 'les suggestions viennent tout de suite sous leur titre, sans phrase d\'explication');
  const empty = block(S.html, '<div id="empty-state"', '<button id="welcome-add"');
  ok(/<div id="empty-state-readhint" class="gf-empty empty-state-read read-only">/.test(empty), 'l\'écran vide est celui du kit (`.gf-empty`), et celui de la Lecture seulement');
  ok(/<h2 class="gf-empty-title" data-i18n="emptyState\.read\.title">/.test(empty) && /<p class="gf-empty-text" data-i18n="emptyState\.read\.text">/.test(empty), 'un titre et une phrase, ceux du kit');
  ok(/<button id="empty-state-add" type="button" class="gf-btn gf-btn-primary" data-i18n="tilePanel\.welcomeAdd">/.test(empty), 'et un bouton qui fait le geste');
  ok(/<span class="gf-empty-icon"><svg class="icon"[^>]*aria-hidden="true"/.test(empty), 'l\'icône est un décor, dans le cadre d\'icône du kit');
  ok(empty.indexOf('empty-state-hint') === -1, 'le long texte d\'explication n\'est plus dans le cadre');
  const help = S.html.match(/<details id="welcome-help" class="([^"]*)"( hidden)?>([\s\S]*?)<\/details>/);
  ok(help, '« Comment ça marche ? » est un bloc dépliable');
  ok(help[1].split(' ').includes('edit-only') && help[2] === ' hidden', 'en Édition seulement, et masqué tant que la table n\'est pas connectée');
  ok(!/<details id="welcome-help"[^>]* open/.test(S.html), 'replié au départ');
  ok(/<summary data-i18n="welcome\.help">/.test(help[3]) && /<p data-i18n="welcome\.subtitle">/.test(help[3]) && /<p id="empty-state-hint" data-i18n-html="emptyState\.hint">/.test(help[3]), 'il porte les deux textes d\'avant, entiers');
  ok(S.html.indexOf('<details id="welcome-help"') > S.html.indexOf('<button id="welcome-add"'), 'il vient en dernier, sous les suggestions');

  const render = codeOf(S.render);
  ok(/welcomeHelpEl\.hidden = !connected;/.test(render), 'l\'explication n\'apparaît qu\'une fois la table connectée');
  ok(/emptyState\.classList\.toggle\('is-connected', connected\);/.test(render), 'le cadre sait quand la table est connectée');
  ok(/emptyStateReadHintEl\.hidden = !connected;/.test(render), 'l\'écran vide de la Lecture aussi');
  const core = codeOf(S.core);
  ok(/getElementById\('empty-state-add'\)/.test(core) && /getElementById\('welcome-help'\)/.test(core), 'les deux éléments sont lus une fois, au socle');

  // Le bouton de l'écran vide : passer en Édition, donner le focus au bouton « Ajouter » de la barre (celui que la fermeture du panneau
  // retrouvera : le bouton cliqué disparaît avec la Lecture), puis ouvrir le panneau — dans cet ordre.
  const handler = codeOf(S.panel).match(/emptyStateAddBtn\.addEventListener\('click', (\(\) => \{[\s\S]*?\n {2}\})\);/);
  ok(handler, 'le bouton de l\'écran vide a son geste');
  const log = [];
  vm.runInNewContext(`(${handler[1]})()`, {
    setMode: (mode) => log.push(`mode:${mode}`),
    addTileOpenBtn: { focus: (opts) => log.push(`focus:${Boolean(opts && opts.preventScroll)}`) },
    openTilePanel: (...args) => log.push(`open:${args.length}`)
  });
  eq(log, ['mode:edit', 'focus:true', 'open:0'], 'Édition, focus au bouton de la barre (sans faire défiler), panneau à l\'étape « Choisir »');

  const rules = parseCssRules(S.css);
  eq(declOf(rules, 'body[data-mode="edit"] .empty-state.is-connected', 'display'), ['none'], 'en Édition, table connectée, le cadre n\'a plus rien à dire : il disparaît');
  eq(declOf(parseCssRules(read('kit', 'css', 'composants.css')), '.gf-empty', 'display'), ['flex'], 'l\'écran vide est une colonne : celle du kit…');
  eq(declOf(rules, '.empty-state-read[hidden]', 'display'), ['none'], '… donc `hidden` doit être redit (une règle d\'auteur `display` bat l\'attribut)');
  for (const own of ['.empty-state-read', '.empty-state-icon', '.empty-state-title', '.empty-state-text']) ok(rulesFor(rules, own).length === 0 || own === '.empty-state-read' && declOf(rules, own, 'display').length === 0, `plus de style propre pour ${own} (c\'est celui du kit)`);
  ok(rules.some((r) => /^\.welcome:has\(#welcome-suggestions:not\(\[hidden\]\) > #welcome-suggestions-body:not\(\[hidden\]\)\) > #welcome-add$/.test(r.selector) && r.decls.display === 'none'), 'quand des suggestions sont proposées, le gros bouton « Ajouter » ne fait pas doublon avec celui de la barre');
  ok(declOf(rules, '.welcome-cards', 'grid-template-columns').some((v) => /minmax\(190px, 1fr\)/.test(v)), 'trois cartes de suggestion par rangée à 700 px (190 px au moins chacune)');
  ok(rulesFor(rules, '.welcome-sub').length === 0, 'plus de style pour la phrase retirée');

  const title = entry(S.panels, 'emptyState.read.title');
  const text = entry(S.panels, 'emptyState.read.text');
  ok(both(title) && both(text) && both(entry(S.advice, 'welcome.help')), 'les trois textes nouveaux, fr et en');
  for (const lang of ['fr', 'en']) ok(title[lang].length <= 24 && text[lang].length <= 60, `${lang} : un écran vide se lit d'un coup d'œil (titre de 24 signes au plus, phrase de 60)`);
  ok(entry(S.panels, 'emptyState.readHint') === null, 'l\'ancienne phrase de la Lecture (« passez en Édition… ») n\'est plus dans le dictionnaire');
  ok(S.panels.indexOf('\'emptyState.hint\':') !== -1 && both(entry(S.advice, 'welcome.subtitle')), 'les deux textes d\'explication existent toujours (derrière « Comment ça marche ? »)');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 5. Les types d'abord dans le panneau d'ajout
// ---------------------------------------------------------------------------------------------------------------------------------------------

// Un faux DOM, juste ce que `markRecommended` touche : des cartes de type, leurs badges, la légende.
function fakeGrid(specs) {
  const cards = specs.map((spec) => {
    const attrs = {};
    const classes = new Set(['type-card']);
    const children = [];
    const card = {
      dataset: { type: spec.type },
      classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c), contains: (c) => classes.has(c) },
      getAttribute: (name) => (name in attrs ? attrs[name] : null),
      removeAttribute: (name) => { delete attrs[name]; },
      querySelector: (sel) => (sel === '.type-card-badge' ? children.find((c) => c.className === 'type-card-badge') || null : null),
      appendChild: (el) => { el.remove = () => children.splice(children.indexOf(el), 1); children.push(el); },
      badges: () => children.filter((c) => c.className === 'type-card-badge'),
      hasTitle: () => 'title' in attrs
    };
    Object.defineProperty(card, 'title', { get: () => attrs.title, set: (v) => { attrs.title = String(v); } });
    if (spec.hint) { card.dataset.hint = spec.hint; card.title = spec.hint; }
    if (spec.disabled) attrs['aria-disabled'] = 'true';
    return card;
  });
  const byType = (type) => cards.find((c) => c.dataset.type === type);
  return {
    cards,
    byType,
    el: {
      querySelectorAll: (sel) => (sel === '.type-card' ? cards : []),
      querySelector: (sel) => {
        if (sel === '.type-card-recommended') return cards.find((c) => c.classList.contains('type-card-recommended')) || null;
        const m = /^\.type-card\[data-type="([^"]+)"\]$/.exec(sel);
        return m ? byType(m[1]) || null : null;
      }
    }
  };
}

function runMarkRecommended(S, grid, legend, calls) {
  const code = S.suggest;
  const start = code.indexOf('function markRecommended(items) {');
  const end = code.indexOf('\n  }\n', start);
  assert.ok(start !== -1 && end !== -1, 'js/main-suggest.js : `markRecommended` est introuvable');
  const sandbox = {
    typeGridEl: grid.el,
    typeLegendEl: legend,
    document: { createElement: (tag) => { const kids = []; return { tag, className: '', textContent: '', kids, appendChild: (el) => { kids.push(el); } }; } },
    t: (key, vars) => (key === 'tilePanel.recommended.why' ? `POURQUOI ${vars.reason}` : key === 'tilePanel.recommended' ? 'Recommandé' : `T(${key})`)
  };
  vm.runInNewContext(`${code.slice(start, end + 4)}\nthis.markRecommended = markRecommended;`, sandbox);
  calls.forEach((items) => sandbox.markRecommended(items));
}

function verifyTypes(S) {
  // L'ordre de l'étape « Choisir » : la question, la légende, les types, PUIS les suggestions.
  const choose = block(S.html, '<section id="tile-panel-choose"', '<section id="tile-panel-configure"');
  const order = ['class="type-head"', 'id="tile-type-legend"', 'id="tile-type-grid"', 'id="tile-join"', 'id="tile-count"', 'id="tile-complete"', 'id="tile-pages"', 'id="tile-column"'];
  const at = order.map((mark) => choose.indexOf(mark));
  ok(at.every((pos, i) => pos !== -1 && (i === 0 || pos > at[i - 1])), 'les types viennent d\'abord, les suggestions après, dans leur ordre');
  eq(S.html.split('id="tile-type-grid"').length - 1, 1, 'une seule grille de types');
  const head = block(choose, '<div class="type-head">', '<div id="tile-type-grid"');
  ok(/data-i18n="tilePanel\.choose\.lead"/.test(head), 'la question de l\'étape reste écrite au-dessus des types');
  ok(/<p id="tile-type-legend" class="type-legend" hidden><span class="type-legend-dot" aria-hidden="true"><\/span><span data-i18n="tilePanel\.recommended\.legend">/.test(head), 'la légende du point : masquée au départ, le point lui-même est un décor');

  // La carte d'un type : son nom, le conseil gardé pour un lecteur d'écran et dans l'infobulle, un signe quand le type convient mal.
  const panel = codeOf(S.panel);
  const cards = panel.slice(panel.indexOf('function renderTypeCards()'), panel.indexOf('GristBI.combobox.attach(tableInput'));
  ok(cards.length > 500, 'js/main-panel.js : `renderTypeCards`');
  ok(/typeGridEl\.innerHTML = '';\s*typeLegendEl\.hidden = true;/.test(cards), 'des cartes refaites n\'ont plus de badge : la légende se masque avec elles');
  ok(/<span class="type-card-name">\$\{nameHtml\}<\/span>/.test(cards), 'le nom du type');
  ok(/<span class="type-card-advice" data-level="[^"]*">\$\{escapeHtml\(adviceText\)\}<\/span>/.test(cards), 'la phrase de conseil reste DANS la carte (lue par un lecteur d\'écran), échappée');
  ok(/card\.dataset\.hint = adviceText \? `\$\{fullName\}\\n\$\{adviceText\}` : fullName;/.test(cards), 'l\'infobulle : le nom entier, puis le conseil');
  ok(/card\.title = card\.dataset\.hint;/.test(cards), 'posée sur la carte');
  ok(/if \(!locked && advice && advice\.level === 'warn'\) card\.dataset\.fit = 'warn';/.test(cards), 'un type qui convient mal à ces données garde un signe, jamais un type grisé (qui a déjà sa raison)');
  ok(/card\.setAttribute\('aria-disabled', 'true'\)/.test(cards) && /card\.addEventListener\('click', \(\) => chooseType\(type\)\)/.test(cards), 'grisé jamais masqué, toujours cliquable (le clic ouvre l\'installation)');

  // La parenthèse d'un nom (« Cascade (waterfall) ») n'est plus affichée mais reste lue : le motif, joué sur les 23 noms, fr et en.
  const source = (cards.match(/fullName\.match\((\/.+\/)\);/) || [])[1];
  ok(source, 'le motif qui sépare le nom de sa parenthèse');
  const pattern = vm.runInNewContext(source);
  ok(/escapeHtml\(paren\[1\]\)\}<span class="sr-only"> \$\{escapeHtml\(paren\[2\]\)\}<\/span>/.test(cards), 'la parenthèse reste dans la carte, pour un lecteur d\'écran, échappée comme le reste');
  const types = vm.runInNewContext((panel.match(/const TYPE_CARDS = (\[[^\]]*\]);/) || [])[1] || '[]');
  ok(types.length >= 23, 'les types du panneau');
  for (const lang of ['fr', 'en']) {
    i18n.setLang(lang);
    let cut = 0;
    types.forEach((type) => {
      const name = i18n.t(`tileForm.type.${type}`);
      const m = name.match(pattern);
      if (/\)\s*$/.test(name)) {
        cut += 1;
        ok(m && m[1] === m[1].trim() && m[1] !== '' && /^\(.*\)$/.test(m[2]), `${lang}, ${type} : « ${name} » se coupe en un nom et sa parenthèse`);
        same(`${m[1]} ${m[2]}`, name.replace(/\s+/g, ' ').trim(), `${lang}, ${type} : rien n'est perdu`);
      } else ok(!m, `${lang}, ${type} : « ${name} » reste entier`);
    });
    ok(cut >= 3, `${lang} : des noms à parenthèse existent (le motif sert)`);
  }
  i18n.setLang('fr');

  // « Recommandé » : un point sur la carte, la raison À LA SUITE de l'infobulle de la carte, la légende seulement s'il y a un point.
  const grid = fakeGrid([
    { type: 'bar', hint: 'Barres\nComparer des catégories.' },
    { type: 'pie', hint: 'Camembert' },
    { type: 'kpi' },
    { type: 'wordcloud', hint: 'Nuage de mots\nPas encore.', disabled: true }
  ]);
  const legend = { hidden: true };
  const items = [
    { type: 'bar', reasonKey: 'raison.barres' },
    { type: 'bar', gapKey: 'manque.barres' },
    { type: 'wordcloud', reasonKey: 'raison.nuage' },
    { type: 'kpi', gapKey: 'manque.chiffre', reasonKey: 'raison.chiffre' },
    { type: 'absent', reasonKey: 'raison.absent' }
  ];
  runMarkRecommended(S, grid, legend, [items]);
  const bar = grid.byType('bar');
  eq(bar.badges().map((b) => b.kids.map((k) => `${k.className}:${k.textContent}`)), [['sr-only:Recommandé']], 'un seul point par type ; le mot « Recommandé » y reste pour un lecteur d\'écran (`.sr-only`)');
  same(bar.badges()[0].textContent, '', 'le point lui-même ne porte aucun texte (un texte transparent compterait comme un texte illisible)');
  ok(bar.classList.contains('type-card-recommended') && bar.dataset.recommended === 'true', 'la carte recommandée est marquée');
  same(bar.title, 'Barres\nComparer des catégories.\nPOURQUOI T(raison.barres)', 'l\'infobulle garde le nom et le conseil, la raison (celle de la 1re proposition) vient à la suite');
  same(grid.byType('kpi').title, 'POURQUOI T(manque.chiffre)', 'sans infobulle de carte, la raison seule ; un manque dit passe avant la raison chiffrée');
  const cloud = grid.byType('wordcloud');
  ok(cloud.badges().length === 0 && !cloud.classList.contains('type-card-recommended') && cloud.title === 'Nuage de mots\nPas encore.', 'une carte grisée n\'est jamais recommandée, et garde son infobulle');
  same(grid.byType('pie').title, 'Camembert', 'une carte non recommandée garde son infobulle');
  same(legend.hidden, false, 'la légende apparaît avec le premier point');
  runMarkRecommended(S, grid, legend, [items, items]);
  eq(bar.badges().length, 1, 'recalculer ne double pas le point');
  same(bar.title, 'Barres\nComparer des catégories.\nPOURQUOI T(raison.barres)', 'ni la raison dans l\'infobulle');
  runMarkRecommended(S, grid, legend, [items, []]);
  ok(grid.cards.every((c) => c.badges().length === 0 && !c.classList.contains('type-card-recommended') && c.dataset.recommended === undefined), 'plus de proposition : plus de point');
  same(bar.title, 'Barres\nComparer des catégories.', 'l\'infobulle de la carte revient, jamais effacée');
  ok(!grid.byType('kpi').hasTitle(), 'une carte sans infobulle n\'en garde pas de fausse');
  same(legend.hidden, true, 'et la légende se masque');
  ok(/getElementById\('tile-type-legend'\)/.test(codeOf(S.core)) && /\btypeLegendEl\b[\s\S]*\} = parts;/.test(codeOf(S.suggest).slice(0, 2500)), 'la légende est lue une fois, au socle, et reprise par le fichier des suggestions');

  const rules = parseCssRules(S.css);
  ok(declOf(rules, '.type-grid', 'grid-template-columns').some((v) => /^repeat\(auto-fill, minmax\(max\(136px, calc\(25% - 6px\)\), 1fr\)\)$/.test(v)), 'quatre types par rangée quand la place y est, jamais des cartes de moins de 136 px');
  // Fenêtre basse : 14 px repris au-dessus des types (mesuré dans Chromium : sans eux la dernière rangée dépasse de 9 px quand la barre prend
  // deux rangées). Les valeurs larges restent celles d'une fenêtre haute.
  const px = (v) => { const m = /^(-?\d+(?:\.\d+)?)px$/.exec(String(v || '').trim()); return m ? Number(m[1]) : NaN; };
  const sides = (v) => { const p = String(v || '').trim().split(/\s+/).map(px); return { top: p[0], bottom: p.length > 2 ? p[2] : p[0] }; };
  const low = (selector) => rules.filter((r) => r.selector === selector && r.media === '@media (max-height: 480px)');
  const wide = (selector) => rules.filter((r) => r.selector === selector && !r.media);
  const headerWide = sides(wide('.tile-panel-header')[0].decls.padding);
  const stepWide = sides(wide('.tile-panel-step')[0].decls.padding);
  const headWide = sides(wide('.type-head')[0].decls.margin);
  eq([low('.tile-panel-header').length, low('.tile-panel-step').length, low('.type-head').length], [1, 1, 1], 'fenêtre basse : une règle pour l\'en-tête du panneau, une pour l\'étape, une pour la ligne au-dessus des types');
  const gained = (headerWide.top - px(low('.tile-panel-header')[0].decls['padding-top'])) + (headerWide.bottom - px(low('.tile-panel-header')[0].decls['padding-bottom']))
    + (stepWide.top - px(low('.tile-panel-step')[0].decls['padding-top'])) + (headWide.bottom - px(low('.type-head')[0].decls['margin-bottom']));
  ok(gained >= 12, `fenêtre basse : au moins 12 px repris au-dessus des types (il en manquait 9) : ${gained}`);
  ok(px(low('.tile-panel-header')[0].decls['padding-top']) >= 4 && px(low('.tile-panel-step')[0].decls['padding-top']) >= 8, 'fenêtre basse : l\'en-tête et l\'étape gardent une marge');
  ok(!rules.some((r) => r.media === '@media (max-height: 480px)' && /type-card|type-grid/.test(r.selector)), 'fenêtre basse : les cartes de type gardent leur taille (zone de clic)');
  const advice = rulesFor(rules, '.type-card-advice');
  ok(advice.length === 1 && advice[0].decls.position === 'absolute' && advice[0].decls.width === '1px' && /^rect\(0, 0, 0, 0\)$/.test(advice[0].decls.clip || '') && advice[0].decls.display === undefined && advice[0].decls.visibility === undefined, 'le conseil est masqué à l\'œil seulement (ni `display: none` ni `visibility: hidden`, qui le retireraient aussi d\'un lecteur d\'écran)');
  const badge = rulesFor(rules, '.type-card-badge');
  ok(badge.some((r) => r.decls['border-radius'] === '50%' && r.decls.width === '8px' && r.decls.height === '8px'), '« Recommandé » est un point de 8 px');
  ok(!badge.some((r) => r.decls['font-size'] === '0' || r.decls.color === 'transparent'), 'son mot n\'est jamais caché par une couleur transparente ni une taille nulle (c\'est `.sr-only` qui le cache)');
  const srOnly = rulesFor(rules, '.sr-only');
  ok(srOnly.some((r) => r.decls.position === 'absolute' && r.decls.width === '1px' && r.decls.height === '1px' && r.decls.overflow === 'hidden'), '`.sr-only` retire le mot de l\'écran sans le retirer de la page');
  ok(rulesFor(rules, '.type-legend-dot').some((r) => r.decls.background === 'var(--accent)'), 'le point de la légende est le même');
  const name = rulesFor(rules, '.type-card-name')[0];
  ok(name && name.decls['white-space'] === 'nowrap' && name.decls['text-overflow'] === 'ellipsis' && name.decls['min-width'] === '0', 'un nom trop long se coupe proprement, sur une ligne');
  eq(declOf(rules, '.type-card[data-fit="warn"] .icon', 'color'), ['var(--warning-text)'], 'le signe d\'un type qui convient mal : la couleur d\'avertissement de la page');
  const complete = rulesFor(rules, '.tile-complete')[0];
  ok(complete && /solid var\(--border\)/.test(complete.decls['border-top'] || '') && complete.decls['border-bottom'] === undefined, 'les suggestions sont séparées des types par un trait au-dessus d\'elles');
  ok(both(entry(S.panels, 'tilePanel.recommended.legend')) && both(entry(S.panels, 'tilePanel.recommended')) && both(entry(S.panels, 'tilePanel.recommended.why')), 'la légende, le mot du point et la raison, fr et en');
}

function verify(S) {
  verifyBar(S);
  verifyChips(S);
  verifyWelcome(S);
  verifyTypes(S);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Le dépôt tel qu'il est, puis les versions fautives
// ---------------------------------------------------------------------------------------------------------------------------------------------
verify(sources());
assertIdsInPages(['clear-filter', 'update-bookmark', 'empty-state', 'empty-state-readhint', 'empty-state-add', 'welcome-add', 'welcome-help', 'empty-state-hint', 'tile-type-legend', 'tile-type-grid']);
const passed = checks.count;

const cut = (from) => (text) => text.replace(from, '');
const swap = (from, to) => (text) => text.replace(from, to);
// `[libellé, fichier, texte cité (il doit y être), transformation]`
const MUTANTS = [
  // 1. la barre
  ['les onglets passent dessous sans permission', 'appbar', 'if (canStack) {', swap('if (canStack) {', 'if (true) {')],
  ['palier 3 rendu sans être posé', 'appbar', 'setLevel(3);\n      return 3;', swap('setLevel(3);\n      return 3;', 'return 3;')],
  ['les onglets passent dessous avant d\'alléger la barre', 'appbar', '    setLevel(2);\n    if (!clipped()) return 2;', swap('    setLevel(2);\n    if (!clipped()) return 2;', '    if (canStack) { setLevel(3); return 3; }\n    setLevel(2);\n    if (!clipped()) return 2;')],
  ['palier 2 jamais essayé sur une barre étroite', 'appbar', '    if (!clipped()) return 2;\n    if (canStack) {', swap('    if (!clipped()) return 2;\n    if (canStack) {', '    if (!clipped() && !canStack) return 2;\n    if (canStack) {')],
  ['seuil du script différent de celui de la feuille', 'render', '\'(max-width: 760px)\'', swap('\'(max-width: 760px)\'', '\'(max-width: 900px)\'')],
  ['les onglets dessous ET les libellés effacés', 'render', 'toggle(\'bar-tabs-below\', level === 3)', swap('toggle(\'bar-tabs-below\', level === 3)', 'toggle(\'bar-tabs-below\', level >= 2)')],
  ['la classe des onglets dessous jamais retirée', 'render', 'toggle(\'bar-tabs-below\', level === 3)', swap('appbarEl.classList.toggle(\'bar-tabs-below\', level === 3)', 'if (level === 3) appbarEl.classList.toggle(\'bar-tabs-below\', true)')],
  ['empiler permis à toute largeur', 'render', '}, !viewsActiveNameEl.hidden, barIsNarrow());', swap('}, !viewsActiveNameEl.hidden, barIsNarrow());', '}, !viewsActiveNameEl.hidden, true);')],
  ['empiler jamais permis', 'render', '}, !viewsActiveNameEl.hidden, barIsNarrow());', swap('}, !viewsActiveNameEl.hidden, barIsNarrow());', '}, !viewsActiveNameEl.hidden);')],
  ['le débordement de la barre n\'est pas mesuré', 'render', ' || (appbarEl && appbarEl.scrollWidth > appbarEl.clientWidth + 1)', cut(' || (appbarEl && appbarEl.scrollWidth > appbarEl.clientWidth + 1)')],
  ['un navigateur sans matchMedia lève', 'render', 'typeof window.matchMedia === \'function\' && ', cut('typeof window.matchMedia === \'function\' && ')],
  ['la barre passe à la ligne sans la classe (comme avant)', 'css', '.appbar.bar-tabs-below { flex-wrap: wrap; row-gap: 2px; }', swap('.appbar.bar-tabs-below { flex-wrap: wrap; row-gap: 2px; }', '.appbar { flex-wrap: wrap; row-gap: 2px; }')],
  ['seuil de la feuille différent de celui du script', 'css', '@media (max-width: 760px) {\n  .appbar:not(.bar-tabs-below) { gap: 6px; }', swap('@media (max-width: 760px) {\n  .appbar:not(.bar-tabs-below) { gap: 6px; }', '@media (max-width: 720px) {\n  .appbar:not(.bar-tabs-below) { gap: 6px; }')],
  ['les onglets changent d\'ordre sans la classe', 'css', '.appbar.bar-tabs-below > .page-tabs { order: 10;', swap('.appbar.bar-tabs-below > .page-tabs { order: 10;', '.appbar > .page-tabs { order: 10;')],
  ['les onglets dessous ne défilent plus', 'css', 'flex: 1 1 calc(100% - 44px); overflow-x: auto;', swap('flex: 1 1 calc(100% - 44px); overflow-x: auto;', 'flex: 1 1 calc(100% - 44px);')],
  ['l\'espace élastique reste sur une ligne', 'css', '.appbar:not(.bar-tabs-below) > .appbar-sep, .appbar:not(.bar-tabs-below) > .appbar-spacer { display: none; }', cut('.appbar:not(.bar-tabs-below) > .appbar-sep, .appbar:not(.bar-tabs-below) > .appbar-spacer { display: none; }')],
  // 2. la vue et les filtres
  ['le bouton « Mettre à jour » revient dans la pastille', 'html', '<button id="view-chip-leave"', swap('<button id="view-chip-leave"', '<button id="view-chip-update" type="button" class="link-btn">Mettre à jour</button><button id="view-chip-leave"')],
  ['« Mettre à jour la vue » retiré aussi du menu Vues', 'html', '<button id="update-bookmark"', swap('<button id="update-bookmark"', '<button id="update-view"')],
  ['le texte visible redevient « Effacer les filtres »', 'html', '<span data-i18n="topbar.clearFilters.short">Effacer</span>', swap('<span data-i18n="topbar.clearFilters.short">Effacer</span>', '<span data-i18n="topbar.clearFilters">Effacer les filtres</span>')],
  ['le nom accessible perd les mots entiers', 'html', 'data-i18n-aria="topbar.clearFilters" data-i18n-title="topbar.clearFilters" aria-label="Effacer les filtres"', swap('data-i18n-aria="topbar.clearFilters" data-i18n-title="topbar.clearFilters" aria-label="Effacer les filtres"', 'data-i18n-aria="topbar.clearFilters.short" data-i18n-title="topbar.clearFilters.short" aria-label="Effacer les filtres"')],
  ['le mot court n\'est pas plus court', 'app', '\'topbar.clearFilters.short\': { fr: \'Effacer\', en: \'Clear\' }', swap('\'topbar.clearFilters.short\': { fr: \'Effacer\', en: \'Clear\' }', '\'topbar.clearFilters.short\': { fr: \'Effacer les filtres\', en: \'Clear filters\' }')],
  ['le mot court sans anglais', 'app', '\'topbar.clearFilters.short\': { fr: \'Effacer\', en: \'Clear\' }', swap('\'topbar.clearFilters.short\': { fr: \'Effacer\', en: \'Clear\' }', '\'topbar.clearFilters.short\': { fr: \'Effacer\' }')],
  ['le style du bouton retiré revient', 'css', '.view-chip-name {', swap('.view-chip-name {', '.view-chip .link-btn { font-size: 12px; }\n.view-chip-name {')],
  // 4. l'accueil d'un onglet vide
  ['l\'explication se montre en Lecture', 'html', '<details id="welcome-help" class="welcome-help edit-only" hidden>', swap('<details id="welcome-help" class="welcome-help edit-only" hidden>', '<details id="welcome-help" class="welcome-help" hidden>')],
  ['l\'explication se montre avant la connexion', 'html', '<details id="welcome-help" class="welcome-help edit-only" hidden>', swap('<details id="welcome-help" class="welcome-help edit-only" hidden>', '<details id="welcome-help" class="welcome-help edit-only">')],
  ['l\'explication est dépliée d\'office', 'html', '<details id="welcome-help" class="welcome-help edit-only" hidden>', swap('<details id="welcome-help" class="welcome-help edit-only" hidden>', '<details id="welcome-help" class="welcome-help edit-only" hidden open>')],
  ['le long texte revient dans le cadre', 'html', '<div id="empty-state-readhint" class="gf-empty empty-state-read read-only">', swap('<div id="empty-state-readhint" class="gf-empty empty-state-read read-only">', '<p id="empty-state-hint-old" class="empty-state-hint">…</p><div id="empty-state-readhint" class="gf-empty empty-state-read read-only">')],
  ['l\'écran vide de la Lecture se montre en Édition', 'html', 'class="gf-empty empty-state-read read-only"', swap('class="gf-empty empty-state-read read-only"', 'class="gf-empty empty-state-read"')],
  ['l\'écran vide n\'a pas de bouton', 'html', '<button id="empty-state-add" type="button" class="gf-btn gf-btn-primary" data-i18n="tilePanel.welcomeAdd">', swap('<button id="empty-state-add" type="button" class="gf-btn gf-btn-primary" data-i18n="tilePanel.welcomeAdd">', '<button id="empty-state-add" type="button" class="btn-primary" data-i18n="tilePanel.welcomeAdd" hidden disabled>')],
  ['la phrase d\'explication reste au-dessus des suggestions', 'html', '<h2 class="welcome-title gf-section-title" data-i18n="welcome.title">', swap('<h2 class="welcome-title gf-section-title" data-i18n="welcome.title">', '<p class="welcome-sub" data-i18n="welcome.subtitle"></p><h2 class="welcome-title gf-section-title" data-i18n="welcome.title">')],
  ['l\'explication toujours visible', 'render', 'welcomeHelpEl.hidden = !connected;', swap('welcomeHelpEl.hidden = !connected;', 'welcomeHelpEl.hidden = false;')],
  ['le cadre ne sait pas que la table est connectée', 'render', 'emptyState.classList.toggle(\'is-connected\', connected);', cut('emptyState.classList.toggle(\'is-connected\', connected);')],
  ['l\'écran vide de la Lecture jamais montré', 'render', 'emptyStateReadHintEl.hidden = !connected;', swap('emptyStateReadHintEl.hidden = !connected;', 'emptyStateReadHintEl.hidden = true;')],
  ['le bouton de l\'écran vide n\'entre pas en Édition', 'panel', '    setMode(\'edit\');\n    addTileOpenBtn.focus({ preventScroll: true });', swap('    setMode(\'edit\');\n    addTileOpenBtn.focus({ preventScroll: true });', '    addTileOpenBtn.focus({ preventScroll: true });')],
  ['le panneau s\'ouvre avant le passage en Édition', 'panel', '    setMode(\'edit\');\n    addTileOpenBtn.focus({ preventScroll: true });\n    openTilePanel();', swap('    setMode(\'edit\');\n    addTileOpenBtn.focus({ preventScroll: true });\n    openTilePanel();', '    openTilePanel();\n    setMode(\'edit\');\n    addTileOpenBtn.focus({ preventScroll: true });')],
  ['le focus reste sur un bouton qui disparaît', 'panel', '    addTileOpenBtn.focus({ preventScroll: true });\n    openTilePanel();', swap('    addTileOpenBtn.focus({ preventScroll: true });\n    openTilePanel();', '    openTilePanel();')],
  ['le focus fait défiler la page', 'panel', 'addTileOpenBtn.focus({ preventScroll: true });\n    openTilePanel();', swap('addTileOpenBtn.focus({ preventScroll: true });\n    openTilePanel();', 'addTileOpenBtn.focus();\n    openTilePanel();')],
  ['le cadre reste affiché en Édition', 'css', 'body[data-mode="edit"] .empty-state.is-connected { display: none; }', cut('body[data-mode="edit"] .empty-state.is-connected { display: none; }')],
  ['`hidden` sans effet sur l\'écran vide', 'css', '.empty-state-read[hidden] { display: none; }', cut('.empty-state-read[hidden] { display: none; }')],
  ['deux gros boutons « Ajouter » avec les suggestions', 'css', '> #welcome-add { display: none; }', swap('> #welcome-add { display: none; }', '> #welcome-add { display: inline-flex; }')],
  ['deux cartes de suggestion par rangée', 'css', 'minmax(190px, 1fr)', swap('minmax(190px, 1fr)', 'minmax(260px, 1fr)')],
  ['le titre de l\'écran vide sans anglais', 'panels', '\'emptyState.read.title\': { fr: \'Cet onglet est vide\', en: \'This tab is empty\' }', swap('\'emptyState.read.title\': { fr: \'Cet onglet est vide\', en: \'This tab is empty\' }', '\'emptyState.read.title\': { fr: \'Cet onglet est vide\', en: \'\' }')],
  ['une phrase d\'écran vide trop longue', 'panels', 'fr: \'Ajoutez une première visualisation pour le remplir.\'', swap('fr: \'Ajoutez une première visualisation pour le remplir.\'', 'fr: \'Passez en mode Édition, puis ajoutez une première visualisation pour le remplir.\'')],
  ['l\'ancienne phrase de la Lecture revient', 'panels', '\'emptyState.read.title\':', swap('\'emptyState.read.title\':', '\'emptyState.readHint\': { fr: \'x\', en: \'x\' },\n    \'emptyState.read.title\':')],
  ['« Comment ça marche ? » sans texte', 'advice', '\'welcome.help\': {', swap('\'welcome.help\': {', '\'welcome.helpx\': {')],
  // 5. les types d'abord
  ['les suggestions restent avant les types', 'html', '<div id="tile-type-grid" class="type-grid"></div>', (text) => text.replace('<div id="tile-type-grid" class="type-grid"></div>', '').replace('<details id="tile-column"', '<div id="tile-type-grid" class="type-grid"></div>\n      <details id="tile-column"')],
  ['la légende est montrée sans point', 'html', '<p id="tile-type-legend" class="type-legend" hidden>', swap('<p id="tile-type-legend" class="type-legend" hidden>', '<p id="tile-type-legend" class="type-legend">')],
  ['le point de la légende est lu par un lecteur d\'écran', 'html', '<span class="type-legend-dot" aria-hidden="true"></span>', swap('<span class="type-legend-dot" aria-hidden="true"></span>', '<span class="type-legend-dot"></span>')],
  ['la légende reste après des cartes refaites', 'panel', 'typeLegendEl.hidden = true;', cut('typeLegendEl.hidden = true;')],
  ['le conseil n\'est plus dans la carte', 'panel', '${escapeHtml(adviceText)}</span>`);', swap('${escapeHtml(adviceText)}</span>`);', '</span>`);')],
  ['le conseil n\'est plus échappé', 'panel', '${escapeHtml(adviceText)}</span>`);', swap('${escapeHtml(adviceText)}</span>`);', '${adviceText}</span>`);')],
  ['l\'infobulle perd le conseil', 'panel', 'card.dataset.hint = adviceText ? `${fullName}\\n${adviceText}` : fullName;', swap('card.dataset.hint = adviceText ? `${fullName}\\n${adviceText}` : fullName;', 'card.dataset.hint = fullName;')],
  ['la carte n\'a plus d\'infobulle', 'panel', 'card.title = card.dataset.hint;', cut('card.title = card.dataset.hint;')],
  ['un type grisé porte aussi le signe d\'avertissement', 'panel', 'if (!locked && advice && advice.level === \'warn\')', swap('if (!locked && advice && advice.level === \'warn\')', 'if (advice && advice.level === \'warn\')')],
  ['la parenthèse du nom est perdue', 'panel', '<span class="sr-only"> ${escapeHtml(paren[2])}</span>', cut('<span class="sr-only"> ${escapeHtml(paren[2])}</span>')],
  ['le nom court garde une espace au bout', 'panel', '/^(.*\\S)\\s*(\\([^)]*\\))\\s*$/', swap('/^(.*\\S)\\s*(\\([^)]*\\))\\s*$/', '/^(.*)(\\([^)]*\\))\\s*$/')],
  ['un nom sans parenthèse est coupé', 'panel', '/^(.*\\S)\\s*(\\([^)]*\\))\\s*$/', swap('/^(.*\\S)\\s*(\\([^)]*\\))\\s*$/', '/^(.*\\S)\\s+(\\S+)\\s*$/')],
  ['l\'infobulle de la carte est effacée (comme avant)', 'suggest', 'if (card.dataset.hint) card.title = card.dataset.hint; else card.removeAttribute(\'title\');', swap('if (card.dataset.hint) card.title = card.dataset.hint; else card.removeAttribute(\'title\');', 'card.removeAttribute(\'title\');')],
  ['la raison prend la place de l\'infobulle', 'suggest', 'card.title = card.dataset.hint ? `${card.dataset.hint}\\n${reason}` : reason;', swap('card.title = card.dataset.hint ? `${card.dataset.hint}\\n${reason}` : reason;', 'card.title = reason;')],
  ['la raison n\'est plus dite', 'suggest', 'card.title = card.dataset.hint ? `${card.dataset.hint}\\n${reason}` : reason;', cut('card.title = card.dataset.hint ? `${card.dataset.hint}\\n${reason}` : reason;')],
  ['la légende jamais montrée', 'suggest', 'typeLegendEl.hidden = !typeGridEl.querySelector(\'.type-card-recommended\');', cut('typeLegendEl.hidden = !typeGridEl.querySelector(\'.type-card-recommended\');')],
  ['la légende jamais masquée', 'suggest', 'typeLegendEl.hidden = !typeGridEl.querySelector(\'.type-card-recommended\');', swap('typeLegendEl.hidden = !typeGridEl.querySelector(\'.type-card-recommended\');', 'if (typeGridEl.querySelector(\'.type-card-recommended\')) typeLegendEl.hidden = false;')],
  ['deux points sur le même type', 'suggest', ' || card.dataset.recommended) return;', swap(' || card.dataset.recommended) return;', ') return;')],
  ['une carte grisée est recommandée', 'suggest', 'card.getAttribute(\'aria-disabled\') === \'true\' || ', cut('card.getAttribute(\'aria-disabled\') === \'true\' || ')],
  ['le point n\'a plus de texte', 'suggest', 'said.textContent = t(\'tilePanel.recommended\');', swap('said.textContent = t(\'tilePanel.recommended\');', 'said.textContent = \'\';')],
  ['le mot du point n\'est plus réservé au lecteur d\'écran', 'suggest', 'said.className = \'sr-only\';', cut('said.className = \'sr-only\';')],
  ['le mot du point n\'est pas posé dans le point', 'suggest', 'badge.appendChild(said);', cut('badge.appendChild(said);')],
  ['le mot est écrit sur le point lui-même', 'suggest', 'badge.className = \'type-card-badge\';', swap('badge.className = \'type-card-badge\';', 'badge.className = \'type-card-badge\'; badge.textContent = t(\'tilePanel.recommended\');')],
  ['l\'ancien point n\'est pas retiré', 'suggest', 'if (old) old.remove();', cut('if (old) old.remove();')],
  ['la raison chiffrée passe avant le manque dit', 'suggest', 'item.gapKey ? t(item.gapKey, item.gapVars) : t(item.reasonKey, item.reasonVars)', swap('item.gapKey ? t(item.gapKey, item.gapVars) : t(item.reasonKey, item.reasonVars)', 'item.reasonKey ? t(item.reasonKey, item.reasonVars) : t(item.gapKey, item.gapVars)')],
  ['le conseil est retiré aussi d\'un lecteur d\'écran', 'css', '.type-card-advice { position: absolute;', (text) => text.replace(/\.type-card-advice \{[^}]*\}/, '.type-card-advice { display: none; }')],
  ['le mot « Recommandé » caché par une couleur transparente', 'css', '.type-card-badge { margin-left: auto; }', swap('.type-card-badge { margin-left: auto; }', '.type-card-badge { margin-left: auto; font-size: 0; color: transparent; }')],
  ['deux types par rangée', 'css', 'calc(25% - 6px)', swap('calc(25% - 6px)', 'calc(50% - 6px)')],
  ['fenêtre basse : l\'en-tête du panneau ne se resserre plus', 'css', '.tile-panel-header { padding-top: 6px; padding-bottom: 6px; }', cut('.tile-panel-header { padding-top: 6px; padding-bottom: 6px; }')],
  ['fenêtre basse : la marge de l\'étape ne se resserre plus', 'css', '.tile-panel-step { padding-top: 10px; }', swap('.tile-panel-step { padding-top: 10px; }', '.tile-panel-step { padding-top: 14px; }')],
  ['fenêtre basse : le seuil ne vaut plus pour un cadre de 400 px', 'css', '@media (max-height: 480px) {', swap('@media (max-height: 480px) {', '@media (max-height: 380px) {')],
  ['fenêtre basse : les cartes de type rapetissent', 'css', '  .type-head { margin-bottom: 8px; }', swap('  .type-head { margin-bottom: 8px; }', '  .type-head { margin-bottom: 8px; }\n  .type-card { min-height: 20px; }')],
  ['un nom long passe à la ligne', 'css', '.type-card-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;', swap('.type-card-name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;', '.type-card-name { min-width: 0; overflow: hidden;')],
  ['le signe d\'avertissement n\'a plus de couleur', 'css', '.type-card[data-fit="warn"] .icon { color: var(--warning-text); }', cut('.type-card[data-fit="warn"] .icon { color: var(--warning-text); }')],
  ['le trait des suggestions reste en dessous', 'css', '.tile-complete { margin: 18px 0 0; padding-top: 16px; border-top:', swap('.tile-complete { margin: 18px 0 0; padding-top: 16px; border-top:', '.tile-complete { margin: 0 0 18px; padding-bottom: 16px; border-bottom:')],
  ['la légende sans anglais', 'panels', 'en: \'Recommended for your data\' }', swap('en: \'Recommended for your data\' }', 'en: \'\' }')]
];

let seen = 0;
const missed = [];
MUTANTS.forEach(([label, key, cited, transform]) => {
  const base = sources();
  // Un texte cité deux fois ne serait rendu fautif qu'à sa PREMIÈRE occurrence, peut-être la mauvaise : il doit être unique dans son fichier.
  assert.strictEqual(base[key].split(cited).length - 1, 1, `version fautive « ${label} » : le texte cité doit figurer une fois, et une seule, dans ${FILES[key].join('/')}`);
  const mutated = transform(base[key]);
  assert.ok(mutated !== base[key], `version fautive « ${label} » : la transformation ne change rien`);
  let caught = false;
  try { verify(Object.assign({}, base, { [key]: mutated })); } catch (e) { caught = true; }
  if (caught) seen += 1; else missed.push(label);
});
assert.deepStrictEqual(missed, [], `versions fautives non vues : ${missed.join(' ; ')}`);

console.log(`OK audit de l'interface, lot 1 — ${passed} vérifications (barre sur une ligne, vue et filtres, onglet vide, types d'abord), ${seen} versions fautives vues sur ${MUTANTS.length}`);
