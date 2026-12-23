/*
 * Audit de l'interface du 23/12/2026, lot 4 « Les parcours » — sans navigateur :
 *   node dev-tests/test-interface-audit-4.js
 *
 *  - changement 13 : les Réglages en deux groupes (« Pour moi », « Pour ce document »), une ligne par réglage qui dit ce qui est choisi ;
 *  - changement 14 : le menu Données replié (« Joindre une autre table », « Tables liées »), des lignes de menu de même hauteur ;
 *  - changement 16 : un nom vide rouvre la question avec sa raison, un commentaire vide se dit sous le champ, une connexion lente s'explique, « Annuler »
 *    avant le bouton qui fait l'action, et aucun texte écrit par le code n'est repris par la traduction de la page (le bouton de mode disait le mauvais mot).
 * La question avant de supprimer une tuile (changement 15) est jouée par `dev-tests/test-interface-audit-2.js`, avec le menu de la tuile.
 *
 * Tout est rejoué sur des VERSIONS FAUTIVES : chacune doit être vue. Les gestes réels se jouent dans Chromium (`dev-tests/test-browser.js`,
 * `TEST_BROWSER_ONLY=audit4`).
 */
'use strict';
const { assert, vm, createChecks, codeOf, loadInVm, readPages } = require('./lib/shared.js');
const { read, parseCssRules } = require('./lib/helpers.js');

// Les objets d'un `vm` ont d'autres prototypes : on compare le contenu.
const checks = createChecks({ normalize: (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value))) });
const { ok, eq } = checks;

const FILES = {
  html: ['index.html'], css: ['css', 'style.css'], dialogs: ['js', 'dialogs.js'], render: ['js', 'main-render.js'], main: ['js', 'main.js'],
  session: ['js', 'main-session.js'], windows: ['js', 'main-dialogs.js'], core: ['js', 'main-core.js'], fields: ['js', 'main-fields.js'],
  form: ['js', 'main-form.js'], panel: ['js', 'main-panel.js'], filters: ['js', 'main-filters.js'], keywords: ['js', 'keywords-panel.js'],
  welcome: ['js', 'welcome.js']
};
const sources = () => Object.fromEntries(Object.entries(FILES).map(([key, parts]) => [key, read(...parts)]));

// ---------------------------------------------------------------------------------------------------------------------------------------------
// La page : le balisage d'un élément, retrouvé par son identifiant
// ---------------------------------------------------------------------------------------------------------------------------------------------
const VOID = /^(?:area|br|col|hr|img|input|link|meta|path|circle|rect|line|use)$/i;

function elementAt(html, start) {
  const name = /^<([a-z0-9]+)/i.exec(html.slice(start))[1];
  const tag = new RegExp(`<(/?)${name}\\b[^>]*?(/?)>`, 'gi');
  tag.lastIndex = start;
  let depth = 0;
  for (let m = tag.exec(html); m; m = tag.exec(html)) {
    if (m[1]) depth -= 1;
    else if (!m[2] && !VOID.test(name)) depth += 1;
    if (depth === 0) return html.slice(start, tag.lastIndex);
  }
  return html.slice(start);
}

function elementById(html, id) {
  const m = new RegExp(`<[a-z0-9]+\\b[^>]*\\bid="${id}"`, 'i').exec(html);
  return m ? elementAt(html, m.index) : '';
}

const openingTag = (element) => (/^<[^>]*>/.exec(element) || [''])[0];
const place = (html, cited) => { const i = html.indexOf(cited); ok(i >= 0, `« ${cited} » est dans la page`); return i; };
const inOrder = (html, list, message) => eq(list.map((cited) => place(html, cited)), list.map((cited) => html.indexOf(cited)).sort((a, b) => a - b), message);
const declared = (css, selector) => parseCssRules(css).filter((rule) => !rule.media && rule.selector.split(',').map((s) => s.trim()).includes(selector))
  .reduce((all, rule) => Object.assign(all, rule.decls), {});

function checkFold(element, label, titleKey, valueId) {
  ok(/^<details\b[^>]*\bclass="[^"]*\bfold\b/.test(element), `${label} : une ligne repliée`);
  ok(!/^<details\b[^>]*\sopen\b/.test(element), `${label} : fermée au départ`);
  const summary = elementAt(element, element.indexOf('<summary'));
  ok(/^<summary class="fold-head">/.test(summary), `${label} : la ligne entière s'ouvre au clic et au clavier`);
  ok(summary.includes(`data-i18n="${titleKey}"`), `${label} : la ligne porte le nom du réglage`);
  ok(new RegExp(`<span class="fold-value" id="${valueId}"></span>`).test(summary), `${label} : la ligne porte ce qui est choisi`);
  ok(element.indexOf('class="fold-body"') > element.indexOf('</summary>'), `${label} : le détail est dessous`);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Changement 13 : les Réglages
// ---------------------------------------------------------------------------------------------------------------------------------------------
function checkSettings(src) {
  const settings = elementById(src.html, 'settings-modal');
  inOrder(settings, ['data-i18n="settings.group.me"', 'id="settings-appearance-section"', 'data-i18n="settings.language.title"', 'data-i18n="settings.group.doc"',
    'id="settings-style-section"', 'id="settings-layout-section"', 'id="settings-opening-section"', 'data-i18n="settings.credits.title"'],
  'ce qui est à moi (apparence, langue), puis ce qui est au document (style, disposition, ouverture), puis les crédits');
  ok(settings.includes('data-i18n="settings.group.me.note"') && settings.includes('data-i18n="settings.group.doc.note"'), 'chaque groupe dit pour qui il vaut');
  const folds = { appearance: 'appearance.title', style: 'style.title', layout: 'layout.title', opening: 'opening.title' };
  Object.entries(folds).forEach(([key, title]) => {
    checkFold(elementById(settings, `settings-${key}-section`), `Réglages, ${key}`, title, `settings-${key}-value`);
    ok(new RegExp(`setFoldValue\\('${key}', `).test(codeOf(src.main)), `${key} : la ligne dit ce qui est choisi`);
  });
  ok(/\shidden>$/.test(openingTag(elementById(settings, 'settings-opening-section'))), 'l\'ouverture de la vue reste cachée tant que Grist ne la permet pas');
  ok(/class="settings-section settings-row"/.test(settings) && !/<details[^>]*>(?:(?!<\/details>)[\s\S])*settings-lang-fr/.test(settings), 'la langue se choisit sur sa ligne, sans rien déplier');
  ok(/openingSectionEl\.open = true;/.test(codeOf(src.main)), 'venu de Grist pour l\'ouverture de la vue, on trouve ce réglage déplié');
  ok(/const themeName = /.test(src.main) && /locked \? themeName : /.test(src.main), 'l\'apparence dit le thème, et les couleurs quand elles se choisissent');
  eq([declared(src.css, '.fold-head')['min-height'], declared(src.css, '.settings-row')['min-height']], ['38px', '38px'], 'les lignes des Réglages ont la même hauteur');
  ok(declared(src.css, '.fold-value')['text-overflow'] === 'ellipsis', 'une valeur longue se coupe, elle ne pousse pas la ligne');
  ok(/outline:/.test(src.css.slice(src.css.indexOf('.fold-head:focus-visible'), src.css.indexOf('.fold-head:focus-visible') + 80)), 'une ligne repliée montre le focus du clavier');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Changement 14 : le menu Données
// ---------------------------------------------------------------------------------------------------------------------------------------------
function checkDataMenu(src) {
  const menu = elementById(src.html, 'data-popover');
  inOrder(menu, ['id="table-select"', 'id="blend-bar"', 'id="joins-bar"', 'id="open-keywords"', 'id="open-pbix-import"', 'id="render-time"'], 'la table de travail d\'abord, l\'import en dernier');
  checkFold(elementById(menu, 'blend-bar'), 'Joindre une autre table', 'blend.title', 'blend-value');
  checkFold(elementById(menu, 'joins-bar'), 'Tables liées', 'joins.title', 'joins-value');
  ['blend-secondary-table', 'blend-primary-column', 'blend-secondary-column'].forEach((id) => ok(elementById(menu, 'blend-bar').includes(`id="${id}"`), `${id} est dans le détail replié`));
  ['blend-bar', 'joins-bar'].forEach((id) => ok(/\bedit-only\b/.test(openingTag(elementById(menu, id))), `${id} ne se montre qu'en Édition`));
  ['open-keywords', 'open-pbix-import'].forEach((id) => ok(/class="menu-item edit-only"/.test(openingTag(elementById(menu, id))), `${id} est une ligne de menu comme les autres`));
  const session = codeOf(src.session);
  ok(/function showBlendValue\(\) \{ blendValueEl\.textContent = \(currentBlend && currentBlend\.secondaryTableId\) \|\| ''; \}/.test(session), 'la ligne dit la table jointe à la main, ou rien');
  ok((session.match(/showBlendValue\(\);/g) || []).length >= 2, 'elle suit un changement de table et un changement de jointure');
  ok(/joinsValueEl\.textContent = joins\.map\(\(j\) => j\.alias\)\.join\(', '\);/.test(session), 'la ligne « Tables liées » les nomme');
  eq(declared(src.css, '.popover-data .fold-head')['min-height'], '33px', 'les lignes du menu Données ont la hauteur des autres menus');
  eq(declared(src.css, '.views-item')['min-height'], '31px', 'celles du menu Vues aussi');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Changement 16 : un nom vide dit pourquoi (les fenêtres jouées avec un faux kit)
// ---------------------------------------------------------------------------------------------------------------------------------------------
function loadDialogs(source, { kit = true, answers = [] } = {}) {
  const asked = [];
  const next = () => (answers.length ? answers.shift() : null);
  const Dialogs = { prompt: async (opts) => { asked.push(opts); if (asked.length > 6) throw new Error('la question se rouvre sans fin'); return next(); } };
  const global = {
    console: { warn() {} },
    prompt: (message, value) => { asked.push({ message, value }); if (asked.length > 6) throw new Error('la question se rouvre sans fin'); return next(); },
    GristBI: { loader: { module: () => (kit ? Promise.resolve({ Dialogs }) : Promise.reject(new Error('kit absent'))) }, i18n: { t: (key) => key } }
  };
  global.self = global;
  vm.runInNewContext(source, global);
  return { dialogs: global.GristBI.dialogs, asked };
}

async function checkEmptyNames(src) {
  const play = async (answers, opts, kit) => {
    const { dialogs, asked } = loadDialogs(src.dialogs, { answers, kit });
    return { result: await dialogs.prompt(opts), messages: asked.map((a) => a.message), asked };
  };
  const NAME = { title: 'T', label: 'L', value: 'V', emptyMessage: 'Le nom est vide' };
  let r = await play(['', '   ', ' Ventes '], NAME);
  eq([r.result, r.messages], ['Ventes', [undefined, 'Le nom est vide', 'Le nom est vide']], 'un nom vide, ou fait d\'espaces, rouvre la question avec sa raison ; le nom rendu n\'a pas d\'espace au bord');
  r = await play([null], NAME);
  eq([r.result, r.asked.length], [null, 1], 'annuler reste annuler');
  r = await play(['', null], NAME);
  eq([r.result, r.asked.length], [null, 2], 'on peut encore annuler après le reproche');
  r = await play([''], { title: 'T', label: 'L' });
  eq([r.result, r.asked.length], ['', 1], 'une question sans nom obligatoire rend la réponse telle quelle');
  r = await play(['', 'Ventes'], NAME, false);
  eq([r.result, r.messages], ['Ventes', ['L', 'Le nom est vide\n\nL']], 'sans le kit, la boîte du navigateur dit la même chose');

  const render = codeOf(src.render);
  eq((render.match(/emptyMessage: t\('pages\.name\.required'\)/g) || []).length, 2, 'un nouvel onglet et un onglet renommé demandent un nom');
  eq((render.match(/emptyMessage: t\('bookmarks\.save\.required'\)/g) || []).length, 1, 'une vue aussi');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Changement 16 : une connexion lente s'explique (minuterie fausse)
// ---------------------------------------------------------------------------------------------------------------------------------------------
function cut(source, from, to) {
  const start = source.indexOf(from);
  const end = source.indexOf(to, start);
  assert.ok(start >= 0 && end > start, `« ${from} » puis « ${to} » sont dans le source`);
  return source.slice(start, end);
}

function checkSlowConnection(src) {
  const timers = [];
  const context = {
    S: { connectionState: 'connecting' }, store: { getState: () => ({}) }, t: (key) => key, drawn: 0,
    setTimeout: (fn, ms) => { timers.push({ fn, ms, on: true }); return timers.length; },
    clearTimeout: (id) => { timers[id - 1].on = false; }
  };
  vm.runInNewContext(`${cut(src.render, '  const SLOW_CONNECTION_MS', '  // Texte COURT de la pastille')}\nfunction renderConnectionStatus() { drawn += 1; }\nthis.watch = watchSlowConnection; this.message = connectionMessage;`, context);
  const running = () => timers.filter((timer) => timer.on);
  context.watch(true);
  context.watch(true);
  eq([running().length, running()[0].ms, context.message()], [1, 3000, 'status.connecting'], 'une attente courte dit « Connexion… », et une seule minuterie court');
  running()[0].fn();
  eq([context.message(), context.drawn], ['status.connecting.slow', 1], 'au-delà de trois secondes la phrase dit ce qui se passe, tout de suite à l\'écran');
  context.watch(false);
  eq([running().length, context.message()], [0, 'status.connecting'], 'connecté : la minuterie s\'arrête et la phrase part');
  context.watch(true);
  eq([running().length, context.message()], [1, 'status.connecting'], 'une autre attente repart de « Connexion… »');
  context.S.connectionState = 'noTables';
  eq(context.message(), 'status.noTables', 'un document sans table garde sa phrase');
  context.S.connectionState = 'failed';
  eq(context.message(), 'status.connectionFailed', 'une connexion refusée garde la sienne');
  ok(/watchSlowConnection\(!connected && S\.connectionState !== 'noTables' && S\.connectionState !== 'failed'\);/.test(src.render), 'seule une vraie attente est comptée');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Changement 16 : un commentaire vide se dit sous le champ (faux champs)
// ---------------------------------------------------------------------------------------------------------------------------------------------
function fakeField(id, value) {
  const attributes = {};
  const listeners = {};
  return {
    id, value, hidden: true, attributes, focused: 0,
    setAttribute(name, text) { attributes[name] = String(text); }, removeAttribute(name) { delete attributes[name]; },
    addEventListener(type, fn) { listeners[type] = fn; }, type(text) { this.value = text; if (listeners.input) listeners.input(); }, focus() { this.focused += 1; }
  };
}

async function playComment(source, author, text) {
  const author$ = fakeField('comment-author', author);
  const text$ = fakeField('comment-text', text);
  const errors = { 'comment-author-error': fakeField('comment-author-error'), 'comment-text-error': fakeField('comment-text-error') };
  const context = { document: { getElementById: (id) => errors[id] }, commentAuthorInput: author$, commentTextInput: text$, clearCommentErrors: null, commentsModalTileId: 't1', sent: 0 };
  const body = cut(source, '    const commentAuthorErrorEl', '      // Pas la peine de mémoriser en localStorage un auteur');
  vm.runInNewContext(`${body}\n sent += 1; }\nthis.submit = submitComment;`, context);
  await context.submit();
  const shown = () => [!errors['comment-author-error'].hidden, !errors['comment-text-error'].hidden];
  return { context, author$, text$, shown };
}

async function checkComments(src) {
  let r = await playComment(src.windows, '', '  ');
  eq([r.context.sent, r.shown(), r.author$.focused, r.text$.focused], [0, [true, true], 1, 0], 'rien d\'écrit : les deux champs le disent, le focus va au premier');
  eq([r.author$.attributes, r.text$.attributes], [{ 'aria-invalid': 'true', 'aria-describedby': 'comment-author-error' }, { 'aria-invalid': 'true', 'aria-describedby': 'comment-text-error' }], 'un lecteur d\'écran entend la raison');
  r.author$.type('A');
  eq([r.shown(), r.author$.attributes], [[false, true], {}], 'le reproche part dès la première lettre, l\'autre champ garde le sien');
  r.context.clearCommentErrors();
  eq(r.shown(), [false, false], 'rouvrir la fenêtre repart sans reproche');
  r = await playComment(src.windows, 'Anne', '');
  eq([r.context.sent, r.shown(), r.text$.focused], [0, [false, true], 1], 'un commentaire vide seul : sa raison et son focus');
  r = await playComment(src.windows, 'Anne', 'Bien');
  eq([r.context.sent, r.shown()], [1, [false, false]], 'un commentaire complet part');
  const form = elementById(src.html, 'comment-form');
  [['comment-author-error', 'comments.author.required'], ['comment-text-error', 'comments.text.required']].forEach(([id, key]) => {
    const tag = openingTag(elementById(form, id));
    ok(/class="field-error"/.test(tag) && /role="alert"/.test(tag) && tag.includes(`data-i18n="${key}"`) && /\shidden>$/.test(tag), `${id} : la phrase, dite à voix haute, cachée au départ`);
  });
  ok(/clearCommentErrors\(\);\s*renderCommentsModal\(\);/.test(codeOf(src.windows)), 'la fenêtre s\'ouvre sans reproche');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Changement 16 : un texte écrit par le code n'est jamais repris par la traduction de la page
// ---------------------------------------------------------------------------------------------------------------------------------------------
const CODE_FILES = ['render', 'main', 'session', 'windows', 'core', 'fields', 'form', 'panel', 'filters', 'keywords', 'welcome'];

/** Les éléments de la page dont le code écrit le texte : { nom de la variable -> sélecteur }, seulement s'il y écrit autre chose que du vide. */
function writtenByCode(src) {
  const code = CODE_FILES.map((key) => codeOf(src[key])).join('\n');
  const selectors = new Map();
  for (const m of code.matchAll(/\b([\w$]+)(?: =|:) (?:document\.)?(?:(?:getElementById|byId)\('([\w-]+)'\)|querySelector\('label\[for="([\w-]+)"\]'\))/g)) selectors.set(m[1], m[2] ? { id: m[2] } : { labelOf: m[3] });
  const found = [];
  for (const m of code.matchAll(/\b(?:el\.)?([\w$]+)\.textContent = (?!'';)/g)) if (selectors.has(m[1])) found.push(selectors.get(m[1]));
  return found;
}

function checkLabels(src) {
  const written = writtenByCode(src);
  ok(written.length >= 30, `les textes écrits par le code sont trouvés (${written.length})`);
  const taken = written.filter((el) => {
    const tag = el.id ? openingTag(elementById(src.html, el.id)) : (new RegExp(`<label\\b[^>]*\\bfor="${el.labelOf}"[^>]*>`).exec(src.html) || [''])[0];
    return / data-i18n="/.test(tag);
  }).map((el) => el.id || `label de ${el.labelOf}`);
  eq(Array.from(new Set(taken)), [], 'aucun de ces éléments ne porte `data-i18n` : le prochain rendu remettrait le texte d\'origine');
  ['mode-toggle-label', 'tile-dimension-label', 'tile-measure-label', 'tile-agg-label', 'keywords-source-label'].forEach((id) => ok(written.some((el) => el.id === id), `${id} fait partie des textes suivis`));
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Changement 16 : « Annuler » avant le bouton qui fait l'action, comme dans les fenêtres du kit
// ---------------------------------------------------------------------------------------------------------------------------------------------
function checkButtons(src) {
  inOrder(src.html, ['id="filter-cancel"', 'id="apply-advanced-filter"'], 'filtre : « Annuler » puis « Ajouter le filtre »');
  inOrder(src.html, ['id="csv-import-confirm-no"', 'id="csv-import-confirm-yes"'], 'import : « Annuler » puis la création de la table');
  eq(declared(src.css, '.popover .pop-actions:not(.pop-actions-stack)')['justify-content'], 'flex-end', 'les deux boutons sont à droite, comme dans une fenêtre');
}

const KEYS = ['settings.group.me', 'settings.group.me.note', 'settings.group.doc', 'settings.group.doc.note', 'opening.value.none', 'opening.value.stale', 'pages.name.required',
  'bookmarks.save.required', 'comments.author.required', 'comments.text.required', 'status.connecting.slow'];

async function verify(src) {
  checkSettings(src);
  checkDataMenu(src);
  await checkEmptyNames(src);
  checkSlowConnection(src);
  await checkComments(src);
  checkLabels(src);
  checkButtons(src);
}

const MUTANTS = [
  // Réglages
  ['le style passe avant la langue', 'html', '<h4 class="settings-group-title gf-section-title"><span data-i18n="settings.group.doc">', '<h4 class="settings-group-title gf-section-title"><span data-i18n="settings.group.autre">'],
  ['un groupe ne dit plus pour qui il vaut', 'html', ' <small data-i18n="settings.group.me.note">sans effet pour les autres personnes</small>', ''],
  ['le style est déplié d\'office', 'html', '<details class="settings-section fold" id="settings-style-section">', '<details class="settings-section fold" id="settings-style-section" open>'],
  ['la disposition n\'est plus une ligne', 'html', '<details class="settings-section fold" id="settings-layout-section">', '<div class="settings-section" id="settings-layout-section">'],
  ['la ligne du style ne dit plus ce qui est choisi', 'html', '<span class="fold-value" id="settings-style-value"></span>', ''],
  ['l\'ouverture de la vue se montre partout', 'html', 'id="settings-opening-section" hidden>', 'id="settings-opening-section">'],
  ['le code n\'écrit plus la disposition choisie', 'main', "setFoldValue('layout', ", "setFoldValue('style', "],
  ['le code n\'écrit plus l\'apparence choisie', 'main', "setFoldValue('appearance', ", "void ('appearance', "],
  ['venu de Grist, le réglage reste replié', 'main', 'openingSectionEl.open = true;', ''],
  ['les couleurs sont dites même quand elles sont fermées', 'main', 'locked ? themeName : ', ''],
  ['les lignes n\'ont plus la même hauteur', 'css', 'gap: 12px; min-height: 38px;', 'gap: 12px;'],
  ['une valeur longue pousse la ligne', 'css', 'text-align: right; text-overflow: ellipsis; white-space: nowrap; font-size: 12.5px;', 'text-align: right; white-space: nowrap; font-size: 12.5px;'],
  // Menu Données
  ['« Joindre une autre table » est déplié d\'office', 'html', '<details id="blend-bar" class="fold edit-only">', '<details id="blend-bar" class="fold edit-only" open>'],
  ['« Joindre » se montre en Lecture', 'html', '<details id="blend-bar" class="fold edit-only">', '<details id="blend-bar" class="fold">'],
  ['les tables liées ne sont plus nommées', 'session', "joinsValueEl.textContent = joins.map((j) => j.alias).join(', ');", ''],
  ['la table jointe n\'est plus dite', 'session', "blendValueEl.textContent = (currentBlend && currentBlend.secondaryTableId) || '';", "blendValueEl.textContent = '';"],
  ['l\'import n\'est plus une ligne de menu', 'html', '<button id="open-pbix-import" type="button" class="menu-item edit-only"', '<button id="open-pbix-import" type="button" class="gf-btn edit-only"'],
  ['les lignes du menu Données sont plus hautes', 'css', '.popover-data .fold-head { min-height: 33px;', '.popover-data .fold-head { min-height: 38px;'],
  // Noms vides
  ['un nom vide est accepté', 'dialogs', 'if (text) return text;', 'return text;'],
  ['un nom vide ferme la question sans rien dire', 'dialogs', 'message = opts.emptyMessage;', 'return null;'],
  ['la raison n\'est plus dite', 'dialogs', 'message = opts.emptyMessage;', "message = '';"],
  ['les espaces au bord restent', 'dialogs', 'const text = answer.trim();', 'const text = answer;'],
  ['on ne peut plus annuler', 'dialogs', 'if (answer == null || !opts.emptyMessage) return answer;', 'if (!opts.emptyMessage) return answer; if (answer == null) { message = opts.emptyMessage; continue; }'],
  ['toute question exige une réponse', 'dialogs', 'if (answer == null || !opts.emptyMessage) return answer;', 'if (answer == null) return answer;'],
  ['la boîte du navigateur ne dit plus la raison', 'dialogs', 'message ? `${message}\\n\\n${question}` : question', 'question'],
  ['une vue sans nom ne dit rien', 'render', "emptyMessage: t('bookmarks.save.required')", ''],
  // Connexion lente
  ['la phrase vient tout de suite', 'render', 'const SLOW_CONNECTION_MS = 3000;', 'const SLOW_CONNECTION_MS = 0;'],
  ['la phrase ne s\'affiche pas d\'elle-même', 'render', 'connectionIsSlow = true; renderConnectionStatus(store.getState());', 'connectionIsSlow = true;'],
  ['la phrase ne vient jamais', 'render', "connectionIsSlow ? 'status.connecting.slow' : 'status.connecting'", "'status.connecting'"],
  ['une minuterie de plus à chaque rendu', 'render', 'if (waiting && !slowTimer) {', 'if (waiting) {'],
  ['la minuterie court encore une fois connecté', 'render', '      clearTimeout(slowTimer);\n', ''],
  ['la prochaine attente s\'explique tout de suite', 'render', '      slowTimer = null;\n      connectionIsSlow = false;\n', '      slowTimer = null;\n'],
  ['un document sans table dit « Connexion… »', 'render', "watchSlowConnection(!connected && S.connectionState !== 'noTables' && ", 'watchSlowConnection(!connected && '],
  // Commentaires
  ['un commentaire vide part', 'windows', 'if (!authorOk || !textOk) {', 'if (!authorOk) {'],
  ['un commentaire vide ne dit rien', 'windows', '      errorEl.hidden = !shown;\n', ''],
  ['le focus ne va plus au champ vide', 'windows', '(authorOk ? commentTextInput : commentAuthorInput).focus();', ''],
  ['la raison n\'est plus liée au champ', 'windows', "input.setAttribute('aria-describedby', errorEl.id);", ''],
  ['le reproche reste pendant qu\'on écrit', 'windows', "    commentAuthorInput.addEventListener('input', forgetAuthorError);\n", ''],
  ['le reproche revient à la réouverture', 'windows', '    clearCommentErrors();\n    renderCommentsModal();', '    renderCommentsModal();'],
  ['la raison est affichée d\'office', 'html', 'data-i18n="comments.text.required" hidden>', 'data-i18n="comments.text.required">'],
  // Textes écrits par le code
  ['le bouton de mode reprend « Lecture » au prochain rendu', 'html', 'id="mode-toggle-label"', 'id="mode-toggle-label" data-i18n="mode.edit"'],
  ['« Dimension (lignes) » redevient « Dimension »', 'html', 'id="tile-dimension-label"', 'id="tile-dimension-label" data-i18n="tileForm.dimension.label"'],
  ['le libellé de la source des mots-clés revient', 'html', 'id="keywords-source-label"', 'id="keywords-source-label" data-i18n="keywords.source.pdfColumn"'],
  ['« Comment l\'avoir » redevient « Ajouter l\'extension »', 'html', '<button id="keywords-pdf-add"', '<button data-i18n="keywords.needsGfs.add" id="keywords-pdf-add"'],
  ['« Voir moins » redevient « Voir d\'autres suggestions »', 'html', 'id="welcome-more"', 'id="welcome-more" data-i18n="welcome.more"'],
  // Ordre des boutons
  ['les boutons du filtre sont à gauche', 'css', '.popover .pop-actions:not(.pop-actions-stack) { justify-content: flex-end; }', '']
];

(async () => {
  const STRINGS = Object.assign({}, ...['app', 'panels'].map((name) => loadInVm(read('js', `i18n-strings-${name}.js`), `${name}.js`)));
  KEYS.forEach((key) => ok(STRINGS[key] && STRINGS[key].fr && STRINGS[key].en && STRINGS[key].fr !== STRINGS[key].en, `${key} existe en français et en anglais`));
  await verify(sources());
  // Le harnais porte le même corps que la page.
  const pages = readPages();
  Object.values(pages).forEach((page) => { checkSettings(Object.assign(sources(), { html: page })); checkDataMenu(Object.assign(sources(), { html: page })); });
  const passed = checks.count;
  const missed = [];
  for (const [label, key, cited, replacement] of MUTANTS) {
    const base = sources();
    assert.strictEqual(base[key].split(cited).length - 1, 1, `version fautive « ${label} » : le texte cité doit figurer une fois, et une seule, dans ${FILES[key].join('/')}`);
    const faulty = Object.assign({}, base, { [key]: base[key].replace(cited, () => replacement) });
    let seen = false;
    try { await verify(faulty); } catch (e) { seen = true; }
    if (!seen) missed.push(label);
  }
  assert.deepStrictEqual(missed, [], `versions fautives non vues : ${missed.join(' ; ')}`);
  console.log(`OK audit de l'interface, lot 4 — ${passed} vérifications (Réglages en deux groupes, menu Données replié, noms et commentaires vides, connexion lente, textes écrits par le code), ${MUTANTS.length} versions fautives vues sur ${MUTANTS.length}`);
})().catch((e) => { console.error(String(e.stack || e).slice(0, 1800)); process.exitCode = 1; });
