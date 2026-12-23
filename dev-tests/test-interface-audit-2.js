/*
 * Audit de l'interface du 23/12/2026, lot 2 « Un seul jeu de composants » — sans navigateur :
 *   node dev-tests/test-interface-audit-2.js
 *
 * Trois changements (les changements 6 et 8 attendent les composants communs de GFS : rien n'est codé) :
 *  7. l'en-tête d'une tuile : quatre boutons de 26 px en Édition, trois en Lecture ; déplacer, voir les données et supprimer sont écrits en toutes
 *     lettres dans le menu « ⋯ » (`js/main-tile-menu.js`, `js/appbar.js`) ; supprimer demande d'abord (changement 15, lot 4 : la même mécanique) ;
 *  9. des zones de clic de 24 px au moins (`css/style.css`) ;
 * 10. les fenêtres : trois largeurs, un en-tête qui reste, Échap et un clic à côté quand il n'y a rien à perdre, le clavier dedans (`js/app-windows.js`).
 *
 * Ce fichier joue `js/app-windows.js` et `js/main-tile-menu.js` sur un faux DOM, lit le câblage dans les sources et la feuille de style règle par règle,
 * puis rejoue tout sur des VERSIONS FAUTIVES : chacune doit être vue. Les pixels, le vrai clavier et la vraie souris se jouent dans Chromium
 * (`dev-tests/test-browser.js`, scénarios « audit de l'interface, lot 2 », `TEST_BROWSER_ONLY=audit2`).
 */
'use strict';
const { assert, vm, createChecks, loadModule, codeOf, assertIdsInPages, assertScriptOrder } = require('./lib/shared.js');
const { read, parseCssRules } = require('./lib/helpers.js');

const checks = createChecks({ normalize: (value) => (value === undefined ? null : JSON.parse(JSON.stringify(value))) });
const { ok, eq, same } = checks;

const FILES = {
  windows: ['js', 'app-windows.js'], menu: ['js', 'main-tile-menu.js'], appbar: ['js', 'appbar.js'], render: ['js', 'main-render.js'],
  dialogs: ['js', 'main-dialogs.js'], keywords: ['js', 'keywords-panel.js'], html: ['index.html'], css: ['css', 'style.css'], dash: ['css', 'dash-styles.css'],
  app: ['js', 'i18n-strings-app.js'], panels: ['js', 'i18n-strings-panels.js']
};
const sources = () => Object.fromEntries(Object.entries(FILES).map(([key, parts]) => [key, read(...parts)]));

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Un faux DOM : ce que ces deux fichiers lisent, rien de plus
// ---------------------------------------------------------------------------------------------------------------------------------------------
function fakeDom() {
  const doc = { activeElement: null, listeners: {}, focusLog: [] };
  const bubble = (listeners, type, event) => (listeners[type] || []).forEach((fn) => fn(event));
  function el(selectors, props) {
    const node = {
      selectors: selectors.split(' '), children: [], parent: null, hidden: false, dataset: {}, attrs: {}, listeners: {}, textContent: '', className: '', title: '',
      disabled: false, tabIndex: 0, scrollTop: 0, isConnected: true, display: 'block',
      append(child) { child.parent = node; node.children.push(child); },
      get firstElementChild() { return node.children[0] || null; },
      setAttribute(k, v) { node.attrs[k] = String(v); },
      getAttribute(k) { return k in node.attrs ? node.attrs[k] : null; },
      removeAttribute(k) { delete node.attrs[k]; if (k === 'data-i18n') delete node.dataset.i18n; },
      addEventListener(type, fn) { (node.listeners[type] = node.listeners[type] || []).push(fn); },
      focus() { if (node.disabled) return; doc.activeElement = node; doc.focusLog.push(node); },
      getClientRects() { if (!node.isConnected) return []; for (let e = node; e; e = e.parent) if (e.hidden) return []; return [1]; },
      contains(other) { for (let e = other; e; e = e.parent) if (e === node) return true; return false; },
      closest(sel) { for (let e = node; e; e = e.parent) if (e.selectors.includes(sel)) return e; return null; },
      all() { return node.children.flatMap((c) => [c, ...c.all()]); },
      querySelector(sel) { return node.all().find((c) => c.selectors.includes(sel)) || null; },
      querySelectorAll(sel) { return node.all().filter((c) => (sel.includes('button') ? c.selectors.includes('button') : c.selectors.includes(sel))); },
      // Un clic part de l'élément et remonte jusqu'au document, comme dans une page.
      click() { const e = { target: node }; for (let n = node; n; n = n.parent) bubble(n.listeners, 'click', e); bubble(doc.listeners, 'click', e); },
    };
    return Object.assign(node, props);
  }
  Object.assign(doc, {
    addEventListener(type, fn) { (doc.listeners[type] = doc.listeners[type] || []).push(fn); },
    createElement: (tag) => el(tag),
    kit: [], roots: [],
    querySelectorAll: (sel) => (sel === '.pp-modal' ? doc.kit : []),
    querySelector: (sel) => doc.roots.find((r) => r.selectors.includes(sel)) || null,
    getElementById: (id) => doc.roots.find((r) => r.selectors.includes('#' + id)) || null,
    press(node) { bubble(doc.listeners, 'pointerdown', { target: node }); },
    key(key, extra) {
      const e = { key, shiftKey: false, defaultPrevented: false, isComposing: false, preventDefault() { e.defaultPrevented = true; }, ...extra };
      bubble(doc.listeners, 'keydown', e);
      return e;
    },
  });
  return { doc, el };
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 10. Les fenêtres
// ---------------------------------------------------------------------------------------------------------------------------------------------
function windowsHarness(source) {
  const { doc, el } = fakeDom();
  const context = { document: doc, getComputedStyle: (n) => ({ display: n.display, visibility: n.visibility || 'visible' }), GristBI: { i18n: { t: (key) => `<${key}>` } } };
  context.self = context;
  vm.runInNewContext(source, context);
  const make = (options, buttons) => {
    const modal = el('.settings-modal', { hidden: true });
    const content = el('.settings-modal-content');
    const header = el('.settings-modal-header');
    const cross = el('button cross');
    modal.append(content); content.append(header); header.append(cross);
    const inner = (buttons || ['un', 'deux']).map((name) => el('button ' + name));
    inner.forEach((b) => content.append(b));
    const calls = { closed: 0 };
    context.GristBI.appWindows.register(modal, { closeButton: cross, onClose: () => { calls.closed += 1; }, ...options });
    return { modal, content, header, cross, inner, calls, note: () => header.children.find((c) => c.className === 'window-note') };
  };
  return { doc, el, win: context.GristBI.appWindows, make };
}

function checkWindows(src) {
  const pure = loadModule('app-windows.js', () => src.windows);
  // L'oracle de Tab : au bord de la liste on fait le tour, ailleurs le navigateur avance tout seul.
  for (let count = 0; count <= 4; count++) {
    for (let index = -1; index < count; index++) {
      [false, true].forEach((back) => {
        const next = back ? index - 1 : index + 1;
        const expected = count === 0 ? -1 : (index === -1 ? (back ? count - 1 : 0) : (next < 0 ? count - 1 : (next === count ? 0 : null)));
        same(pure.tabTarget(count, index, back), expected, `Tab : ${count} élément(s), rang ${index}, ${back ? 'en arrière' : 'en avant'}`);
      });
    }
  }

  // Ouvrir : le focus entre, la fenêtre est en haut ; Échap la ferme et le focus revient au bouton qui l'a ouverte.
  let h = windowsHarness(src.windows);
  let w = h.make();
  const opener = h.el('button opener');
  opener.focus();
  w.content.scrollTop = 300;
  h.win.open(w.modal);
  same(w.modal.hidden, false, 'la fenêtre ne s\'ouvre pas');
  same(w.content.scrollTop, 0, 'une fenêtre rouverte garde son défilement');
  same(h.doc.activeElement, w.content, 'le focus doit entrer dans la fenêtre');
  same(w.content.tabIndex, -1, 'le cadre doit pouvoir recevoir le focus sans entrer dans le tour de Tab');
  same(w.note().getAttribute('role'), 'status', 'la phrase doit être annoncée');
  let e = h.doc.key('Escape');
  ok(w.modal.hidden && e.defaultPrevented, 'Échap doit fermer une fenêtre qui n\'a rien à perdre');
  same(h.doc.activeElement, opener, 'le focus doit revenir au bouton qui a ouvert la fenêtre');
  same(w.calls.closed, 1, '`onClose` doit être appelé une fois');
  h.doc.key('Escape');
  same(w.calls.closed, 1, 'Échap sans fenêtre ouverte ne doit rien faire');

  // Un champ choisi, un bouton qui a disparu, un bouton d'un menu refermé.
  h.win.open(w.modal, { focus: w.inner[1], opener });
  same(h.doc.activeElement, w.inner[1], '`focus` doit être respecté');
  opener.isConnected = false;
  h.win.close(w.modal);
  same(h.doc.activeElement, w.inner[1], 'un bouton qui n\'est plus dans la page ne doit pas recevoir le focus');
  const popover = h.el('.popover', { id: 'data-popover', hidden: true });
  const item = h.el('button item');
  popover.append(item);
  const toggle = h.el('[data-popover="data-popover"]');
  h.doc.roots.push(toggle);
  h.win.open(w.modal, { opener: item });
  h.win.close(w.modal);
  same(h.doc.activeElement, toggle, 'ouverte depuis un menu refermé : le focus revient au bouton du menu');

  // Tab reste dans la fenêtre (croix, un, deux) ; un élément désactivé, caché ou hors du tour ne compte pas.
  h = windowsHarness(src.windows);
  w = h.make({}, ['un', 'deux', 'desactive', 'cache', 'hors']);
  w.inner[2].disabled = true; w.inner[3].hidden = true; w.inner[4].tabIndex = -1;
  h.win.open(w.modal);
  h.doc.key('Tab');
  same(h.doc.activeElement, w.cross, 'premier Tab : le premier élément');
  e = h.doc.key('Tab');
  ok(!e.defaultPrevented, 'au milieu, le navigateur avance tout seul');
  h.doc.key('Tab', { shiftKey: true });
  same(h.doc.activeElement, w.inner[1], 'Maj+Tab sur le premier : le dernier élément UTILISABLE');
  h.doc.key('Tab');
  same(h.doc.activeElement, w.cross, 'Tab sur le dernier : retour au premier');
  // Un réglage replié (Réglages) : sa première ligne s'atteint, ce qu'il contient non, même si le navigateur lui garde un rectangle.
  const fold = h.el('details:not([open])');
  const foldHead = h.el('button ligne');
  fold.append(foldHead);
  fold.append(h.el('button dedans'));
  w.content.append(fold);
  h.doc.key('Tab', { shiftKey: true });
  same(h.doc.activeElement, foldHead, 'un réglage replié : Tab s\'arrête sur sa ligne, jamais sur ce qu\'il cache');
  fold.selectors = ['details'];
  h.doc.activeElement = w.cross;
  h.doc.key('Tab', { shiftKey: true });
  same(h.doc.activeElement, fold.children[1], 'le même réglage déplié : ce qu\'il contient s\'atteint');
  // Une fenêtre du kit est par-dessus : le clavier est à elle.
  h.doc.kit.push(h.el('.pp-modal', { display: 'flex' }));
  h.doc.key('Escape');
  ok(!w.modal.hidden, 'Échap appartient à la fenêtre du kit posée par-dessus');
  ok(!h.doc.key('Tab').defaultPrevented, 'Tab aussi');
  h.doc.kit[0].display = 'none';
  h.doc.key('Escape', { defaultPrevented: true });
  h.doc.key('Escape', { isComposing: true });
  ok(!w.modal.hidden, 'Échap déjà pris (une liste ouverte, une saisie en cours) ne ferme pas la fenêtre');
  h.doc.key('Escape');
  ok(w.modal.hidden, 'la fenêtre du kit refermée, Échap ferme la nôtre');

  // Un clic à côté : l'appui ET le relâchement sur le voile.
  h.win.open(w.modal);
  h.doc.press(w.inner[0]); w.modal.click();
  ok(!w.modal.hidden, 'un glissé qui finit sur le voile ne ferme pas');
  h.doc.press(w.modal); w.inner[0].click();
  ok(!w.modal.hidden, 'un appui sur le voile relâché dans la fenêtre ne ferme pas');
  h.doc.press(w.modal); w.modal.click();
  ok(w.modal.hidden, 'un clic à côté doit fermer');

  // Quelque chose à perdre : elle reste, le dit, rend le focus au champ ; la croix ferme quand même.
  let lost = null;
  h = windowsHarness(src.windows);
  w = h.make({ keep: () => lost });
  h.win.open(w.modal);
  lost = { key: 'windows.keep.comment', field: w.inner[0] };
  h.doc.key('Escape');
  ok(!w.modal.hidden, 'Échap ne doit pas fermer une fenêtre qui a quelque chose à perdre');
  same(w.note().textContent, '<windows.keep.comment>', 'la fenêtre doit dire pourquoi elle reste');
  same(w.note().dataset.i18n, 'windows.keep.comment', 'la phrase doit suivre un changement de langue');
  same(h.doc.activeElement, w.inner[0], 'le focus revient à ce qui serait perdu');
  w.content.listeners.input.forEach((fn) => fn({}));
  same(w.note().textContent, '', 'la phrase s\'efface dès qu\'on reprend la saisie');
  h.doc.press(w.modal); w.modal.click();
  ok(!w.modal.hidden && w.note().textContent !== '', 'un clic à côté suit la même règle');
  h.doc.press(w.inner[1]); w.inner[1].click();
  same(w.note().textContent, '', 'la phrase s\'efface à un clic dans la fenêtre');
  h.doc.key('Escape');
  w.cross.click();
  ok(w.modal.hidden && w.calls.closed === 1, 'la croix ferme toujours');
  same(w.note().textContent, '', 'la phrase ne reste pas pour la prochaine ouverture');
  same(w.note().dataset.i18n, undefined, 'ni sa clé');

  // Une seconde fenêtre ne double pas les écoutes de la page.
  h = windowsHarness(src.windows);
  h.make(); h.make();
  eq([h.doc.listeners.keydown.length, h.doc.listeners.click.length, h.doc.listeners.pointerdown.length], [1, 1, 1], 'les écoutes de la page se posent une fois');

  // Le câblage : cinq fenêtres, chacune avec son titre et déclarée ; plus aucune n'est ouverte ou fermée à la main.
  const modals = [...src.html.matchAll(/<div id="([\w-]+-modal)" class="settings-modal"[^>]*hidden>\s*<div class="settings-modal-content[^"]*" role="dialog" aria-modal="true" aria-labelledby="([\w-]+)">/g)];
  eq(modals.map((m) => m[1]).sort(), ['comments-modal', 'detail-modal', 'keywords-modal', 'pbix-import-modal', 'settings-modal'], 'les cinq fenêtres et leur titre');
  modals.forEach((m) => ok(new RegExp(`<h3[^>]*\\bid="${m[2]}"`).test(src.html), `${m[1]} : le titre « ${m[2]} » doit exister`));
  same((src.dialogs.match(/^ {2}register\(/gm) || []).length, 4, 'Réglages, Détail, Commentaires et Import se déclarent dans js/main-dialogs.js');
  ok(/appWindows\.register\(el\.modal/.test(src.keywords), 'la fenêtre des mots-clés se déclare elle-même');
  ok(!/(?:[mM]odal)\.hidden = /.test(codeOf(src.dialogs) + codeOf(src.keywords)), 'une fenêtre s\'ouvre et se ferme par js/app-windows.js, jamais par `hidden`');
  ok(/keep: \(\) => \(commentTextInput\.value\.trim\(\) \? \{ key: 'windows\.keep\.comment'/.test(src.dialogs), 'un commentaire commencé retient la fenêtre');
  ok(/keep: \(\) => \(job \? \{ key: 'windows\.keep\.keywords'/.test(src.keywords), 'un travail en cours retient la fenêtre des mots-clés');
  ok(/onClose: \(\) => \{ if \(job\) job\.controller\.abort\(\); \}/.test(src.keywords), 'la croix arrête le travail en cours');
  ok(/if \(GristBI\.greyed\.is\(csvImportCreateBtn\)\) return[^\n]*\n\s*if \(csvImportParsed\) return[^\n]*\n\s*return pbixImportSuggestions\.length \?/.test(src.dialogs), 'un import en cours ou prêt retient la fenêtre');
  ok(/const tileId = commentsModalTileId;/.test(src.dialogs) && /addComment\(S\.currentTableId, tileId, author, text, reportId\)/.test(src.dialogs), 'un commentaire reste celui de la tuile sur laquelle il a été écrit');
  ['comment', 'keywords', 'import', 'importing'].forEach((k) => ok(hasBoth(src.app, `windows.keep.${k}`), `la phrase « ${k} » en français et en anglais`));
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 7. L'en-tête d'une tuile et son menu « ⋯ »
// ---------------------------------------------------------------------------------------------------------------------------------------------
function menuHarness(source) {
  const { doc, el } = fakeDom();
  const log = [];
  const state = { tiles: [{ id: 'a', type: 'bar', title: 'A' }, { id: 'b', type: 'text', title: 'B' }, { id: 'c', type: 'kpi', title: 'C' }], zoomedTileIds: [], pageLayout: 'grid' };
  const items = {};
  ['tile-menu', 'tile-menu-left', 'tile-menu-right', 'tile-menu-data', 'tile-menu-remove'].forEach((id) => { items[id] = el('#' + id); doc.roots.push(items[id]); });
  items['tile-menu'].hidden = true;
  const workspace = el('.workspace-main');
  const more = {};
  const draw = () => {
    workspace.children = [];
    state.tiles.forEach((tile) => {
      const box = el('.tile .tile[data-tile-id]', { dataset: { tileId: tile.id } });
      more[tile.id] = more[tile.id] || el('.tile-more');
      box.append(more[tile.id]);
      workspace.append(box);
    });
  };
  draw();
  workspace.querySelector = (sel) => { const m = /data-tile-id="([^"]+)"/.exec(sel); return m && state.tiles.some((x) => x.id === m[1]) ? more[m[1]] : null; };
  const addButton = el('button add');
  const greyCalls = [];
  let hook = null;
  const store = {
    getState: () => state,
    moveTile(id, direction, target) { log.push(['move', id, direction, target]); const i = state.tiles.findIndex((x) => x.id === id); const [tile] = state.tiles.splice(i, 1); state.tiles.splice(i + direction, 0, tile); draw(); doc.activeElement = null; },
    removeTile(id) { log.push(['remove', id]); state.tiles = state.tiles.filter((x) => x.id !== id); draw(); doc.activeElement = null; },
  };
  const S = { mode: 'edit', editingTileId: null };
  const question = { answer: true, before: null, last: null }; // ce que la personne répond, et ce qui se passe pendant qu'elle réfléchit
  const confirm = async (opts) => { question.last = opts; log.push(['ask', opts.message]); if (question.before) question.before(); return question.answer; };
  const parts = { S, addTileOpenBtn: addButton, closeTilePanel: (focus) => log.push(['closePanel', focus]), flashTile: (id) => log.push(['flash', id]), openDetailModal: (tile) => log.push(['detail', tile.id, doc.activeElement === more[tile.id]]), store, workspaceMainEl: workspace };
  const moveTarget = (layout, tiles, id, direction) => { const i = tiles.findIndex((x) => x.id === id) + direction; return i < 0 || i >= tiles.length ? null : tiles[i].id; };
  const window = { GristBI: {
    mainParts: parts, dialogs: { confirm }, i18n: { t: (k, v) => k + (v ? JSON.stringify(v) : ''), tileTitle: (tile) => tile.title }, layouts: { moveTarget },
    appbar: { onOpen: (id, fn) => { assert.strictEqual(id, 'tile-menu'); hook = fn; }, closePopovers: () => { items['tile-menu'].hidden = true; log.push(['closeMenu']); } },
    // Le grisé du widget (`js/greyed.js`, joué à part par `dev-tests/test-composants.js`) : ce que le kit laisse sur l'élément une fois chargé.
    greyed: { set: (node, reason, opts) => { greyCalls.push([reason, Boolean(opts && opts.silent)]); if (reason) { node.setAttribute('aria-disabled', 'true'); node.title = reason; } else { node.removeAttribute('aria-disabled'); node.title = ''; } return node; } },
  } };
  vm.runInNewContext(source, { window, document: doc });
  const open = (id) => { items['tile-menu'].hidden = false; hook(more[id]); log.length = 0; };
  return { doc, items, state, S, log, question, more, addButton, greyCalls, open, refresh: () => parts.refreshTileMenu(), item: (name) => items['tile-menu-' + name] };
}

async function checkTileMenu(src) {
  const settled = () => new Promise((resolve) => { setImmediate(resolve); });
  let h = menuHarness(src.menu);
  h.open('a');
  same(h.items['tile-menu'].getAttribute('aria-label'), 'tile.menu.aria{"title":"A"}', 'le menu doit dire de quelle tuile il s\'agit');
  same(h.item('left').getAttribute('aria-disabled'), 'true', 'la première tuile ne va pas plus à gauche');
  same(h.item('left').title, 'tile.moveLeft.none', 'une entrée grisée dit pourquoi');
  same(h.item('right').getAttribute('aria-disabled'), null, 'elle peut aller à droite');
  same(h.item('right').title, '', 'une entrée utilisable n\'a pas de raison à dire');
  ok(h.greyCalls.length > 0 && h.greyCalls.every((c) => c[1] === true), 'le grisé d\'une entrée de menu est silencieux : la raison est dans son infobulle, un clic n\'ouvre pas de fenêtre');
  h.item('left').click();
  eq([h.log, h.items['tile-menu'].hidden], [[], false], 'une entrée grisée ne fait rien, le menu reste ouvert');
  h.item('right').click();
  eq(h.log, [['closeMenu'], ['move', 'a', 1, 'b'], ['flash', 'a']], 'déplacer : le menu se ferme, la tuile change de place et clignote');
  same(h.doc.activeElement, h.more.a, 'le focus revient sur le « ⋯ » de la tuile déplacée');
  h.open('a');
  same(h.item('left').getAttribute('aria-disabled'), null, 'l\'état est relu à chaque ouverture : la tuile n\'est plus la première');

  h.open('b');
  same(h.item('data').hidden, true, 'une note n\'a pas de données à voir');
  h.open('c');
  same(h.item('data').hidden, false, 'une autre tuile, si');
  same(h.item('right').getAttribute('aria-disabled'), 'true', 'la dernière ne va pas plus à droite');
  same(h.item('right').title, 'tile.moveRight.none', 'et le dit');
  h.item('data').click();
  eq(h.log, [['closeMenu'], ['detail', 'c', true]], 'voir les données : la fenêtre s\'ouvre APRÈS le retour du focus sur le « ⋯ »');

  // Une tuile agrandie n'est plus dans la grille : rien à déplacer.
  h.state.zoomedTileIds = ['c'];
  h.open('c');
  eq([h.item('left').hidden, h.item('right').hidden], [true, true], 'une tuile agrandie ne se déplace pas');
  h.state.zoomedTileIds = [];

  // Supprimer : le focus va à la suivante, sinon à la précédente, sinon au bouton « Ajouter ».
  h = menuHarness(src.menu);
  h.S.editingTileId = 'b';
  h.open('b');
  h.item('remove').click();
  eq(h.log, [['closeMenu'], ['ask', 'tile.remove.confirm{"title":"B"}']], 'supprimer demande d\'abord, en nommant la tuile : rien n\'est encore parti');
  same(h.doc.activeElement, h.more.b, 'le focus est sur le « ⋯ » avant la question : la fenêtre l\'y rendra');
  eq([h.question.last.title, h.question.last.confirmLabel, h.question.last.danger], ['tile.remove.dialogTitle', 'tile.remove.confirmLabel', true], 'un titre, « Supprimer » et la couleur d\'un danger');
  await settled();
  eq(h.log.slice(2), [['closePanel', false], ['remove', 'b']], 'supprimer la tuile en cours de réglage ferme son panneau');
  same(h.doc.activeElement, h.more.c, 'puis la tuile qui a pris sa place');
  h.open('c');
  h.item('remove').click();
  await settled();
  eq(h.log, [['closeMenu'], ['ask', 'tile.remove.confirm{"title":"C"}'], ['remove', 'c']], 'supprimer une autre tuile ne ferme pas le panneau');
  same(h.doc.activeElement, h.more.a, 'puis la précédente');
  h.open('a');
  h.item('remove').click();
  await settled();
  same(h.doc.activeElement, h.addButton, 'puis le bouton « Ajouter »');

  // « Annuler » garde tout, le focus reste au « ⋯ » ; une tuile partie pendant la question (autre onglet, autre table) n'est pas supprimée deux fois.
  h = menuHarness(src.menu);
  h.S.editingTileId = 'b';
  h.question.answer = false;
  h.open('b');
  h.item('remove').click();
  await settled();
  eq([h.log.length, h.state.tiles.map((x) => x.id)], [2, ['a', 'b', 'c']], '« Annuler » garde la tuile et son panneau');
  same(h.doc.activeElement, h.more.b, 'et le focus');
  h.question.answer = true;
  h.question.before = () => { h.state.tiles = h.state.tiles.filter((x) => x.id !== 'b'); };
  h.open('b');
  h.item('remove').click();
  await settled();
  eq(h.log.filter((x) => x[0] !== 'ask'), [['closeMenu']], 'une tuile disparue pendant la question n\'est pas retirée une seconde fois');
  ['tile.remove.dialogTitle', 'tile.remove.confirm', 'tile.remove.confirmLabel'].forEach((k) => ok(hasBoth(src.panels, k) || hasBothBlock(src.panels, k), `${k} en français et en anglais`));

  // Un rendu pendant que le menu est ouvert : il dit l'état d'aujourd'hui, ou se ferme.
  h = menuHarness(src.menu);
  h.open('b');
  h.state.tiles.pop();
  h.refresh();
  same(h.item('right').getAttribute('aria-disabled'), 'true', 'un rendu met le menu ouvert à jour');
  h.state.tiles = h.state.tiles.filter((x) => x.id !== 'b');
  h.refresh();
  eq(h.log, [['closeMenu']], 'le menu d\'une tuile disparue se ferme');
  h.log.length = 0;
  h.refresh();
  eq(h.log, [], 'un menu fermé ne se referme pas à chaque rendu');
  h.open('a');
  h.S.mode = 'read';
  h.refresh();
  eq(h.log, [['closeMenu']], 'passer en Lecture ferme le menu');

  // Le balisage : quatre boutons en Édition, trois en Lecture ; le menu et ses quatre entrées écrites en toutes lettres.
  const actions = src.render.slice(src.render.indexOf('<span class="tile-actions">'));
  const buttons = [...actions.slice(0, actions.indexOf('</span>`}</div>')).matchAll(/<button class="([^"]+)"([^>]*)>/g)];
  const shown = (mode) => buttons.filter((b) => !b[1].split(' ').includes(mode === 'edit' ? 'read-only' : 'edit-only')).map((b) => b[1].split(' ').find((c) => c.startsWith('tile-'))).sort();
  eq(shown('edit'), ['tile-comments', 'tile-edit', 'tile-more', 'tile-zoom'], 'les quatre boutons de l\'Édition');
  eq(shown('read'), ['tile-comments', 'tile-detail', 'tile-zoom'], 'les trois boutons de la Lecture');
  buttons.forEach((b) => ok(/aria-label=/.test(b[2]) && /title=/.test(b[2]), `${b[1]} : un nom et une infobulle`));
  const moreAttrs = buttons.find((b) => b[1].split(' ').includes('tile-more'))[2];
  ['data-popover="tile-menu"', 'aria-haspopup="menu"', 'aria-controls="tile-menu"', 'aria-expanded="false"'].forEach((a) => ok(moreAttrs.includes(a), `« ⋯ » : ${a}`));
  ok(/GristBI\.appbar\.bind\(el\.querySelector\('\.tile-more'\)\)/.test(src.render), 'le « ⋯ » de chaque tuile se branche à sa création');
  ok(/^ {4}refreshTileMenu\(\);/m.test(src.render), 'chaque rendu met le menu ouvert à jour');
  const menu = src.html.slice(src.html.indexOf('<div id="tile-menu"'));
  const entries = [...menu.slice(0, menu.indexOf('</div>\n\n')).matchAll(/<button id="tile-menu-(\w+)"[^>]*role="menuitem" data-i18n="([\w.]+)"/g)].map((m) => [m[1], m[2]]);
  eq(entries, [['left', 'tile.moveLeft'], ['right', 'tile.moveRight'], ['data', 'tile.menu.data'], ['remove', 'tile.remove.aria']], 'les entrées du menu, la suppression en dernier');
  entries.map((x) => x[1]).concat('tile.more', 'tile.menu.aria', 'tile.moveLeft.none', 'tile.moveRight.none').forEach((k) => ok(hasBoth(src.panels, k), `${k} en français et en anglais`));

  // Le panneau d'un bouton du bas de l'écran s'ouvre au-dessus.
  const { placePopover } = loadModule('appbar.js', () => src.appbar);
  const view = { width: 700, height: 400 };
  const at = (top, height) => placePopover({ left: 100, right: 126, top, bottom: top + 26 }, { width: 210, height }, view);
  eq(at(100, 150), { left: 100, top: 132, maxHeight: 260 }, 'de la place dessous : dessous');
  eq(at(210, 100), { left: 100, top: 242, maxHeight: 150 }, 'plus de place au-dessus, mais assez dessous : dessous');
  eq(at(340, 150), { left: 100, top: 184, maxHeight: 326 }, 'pas de place dessous : au-dessus, collé au bouton');
  eq(at(230, 390), { left: 100, top: 8, maxHeight: 216 }, 'trop haut des deux côtés : le côté le plus grand, sans sortir de l\'écran');
  eq(at(120, 390), { left: 100, top: 152, maxHeight: 240 }, 'trop haut des deux côtés, plus de place dessous : dessous');
  eq(placePopover({ left: 100, right: 126, bottom: 366 }, { width: 210 }, view), { left: 100, top: 372, maxHeight: 120 }, 'sans hauteur connue : dessous, comme avant');
  // Le clavier du menu : une entrée grisée s'atteint (sa raison s'y lit), une entrée masquée non ; à l'ouverture, la première utilisable.
  ok(src.appbar.includes('[role="menuitem"]:not([disabled]):not([hidden])'), 'une entrée masquée ne se compte pas');
  ok(/items\.find\(\(item\) => item\.getAttribute\('aria-disabled'\) !== 'true'\)\s*\|\| items\[0\]/.test(src.appbar), 'le focus va à la première entrée utilisable');
  ok(/openHooks\[panel\.id\]\(toggle\)/.test(src.appbar), 'le menu sait quel bouton l\'ouvre');
  ok(/addEventListener\('scroll', onDocumentScroll, true\)/.test(src.appbar), 'le menu suit la page qui défile');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// 9 et 10. La feuille de style
// ---------------------------------------------------------------------------------------------------------------------------------------------
/** La même question pour une entrée écrite sur plusieurs lignes. */
function hasBothBlock(text, key) {
  const m = text.match(new RegExp(`'${key.replace(/\./g, '\\.')}': (\\{\\n[^{}]*(?:\\{\\w+\\}[^{}]*)*\\n    \\})`));
  const entry = m && vm.runInNewContext(`(${m[1]})`);
  return Boolean(entry && entry.fr && entry.en && entry.fr !== entry.en);
}

function hasBoth(text, key) {
  const m = text.match(new RegExp(`'${key.replace(/\./g, '\\.')}':\\s*(\\{.*\\})\\s*,?\\s*$`, 'm'));
  const entry = m && vm.runInNewContext(`(${m[1]})`);
  return Boolean(entry && entry.fr && entry.en && entry.fr !== entry.en);
}

function checkCss(src) {
  const rules = parseCssRules(src.css);
  const decl = (selector, prop) => {
    const found = rules.filter((r) => !r.media && r.selector.split(',').map((s) => s.trim()).includes(selector)).map((r) => r.decls[prop]).filter((v) => v !== undefined);
    return found.length ? found[found.length - 1] : undefined;
  };
  const px = (selector, prop) => parseFloat(decl(selector, prop)) || 0;
  const rulesFor = (list, selector) => list.filter((r) => r.selector.split(',').map((x) => x.trim()).includes(selector));

  // Des carrés de 24 px au moins ; des lignes d'au moins 24 px de haut (les pixels réels se mesurent dans Chromium).
  ['.filter-chip-remove', '.advanced-filter-chip-remove', '.page-tab-remove', '.col-move'].forEach((s) => {
    ok(px(s, 'width') >= 24 && px(s, 'height') >= 24, `${s} : une zone de clic de 24 px au moins (${decl(s, 'width')} × ${decl(s, 'height')})`);
    same(decl(s, 'padding'), '0', `${s} : l'icône reste au milieu du carré`);
  });
  ['.settings-radio-row label', '.keywords-radio', '.field-checkbox label', '.columns-list label', '.prog-row', '.gantt-chip', 'input[type="file"]::file-selector-button']
    .forEach((s) => ok(px(s, 'min-height') >= 24, `${s} : 24 px de haut au moins (${decl(s, 'min-height')})`));
  // Les boutons de l'en-tête d'une tuile sont le bouton MOYEN du kit (26 px, sans bord) : ni largeur ni hauteur à eux dans la feuille ; une icône seule n'a pas de remplissage.
  ok(['.tile-actions button', '.tile-actions .gf-btn'].every((s) => decl(s, 'width') === undefined && decl(s, 'height') === undefined), 'l\'en-tête d\'une tuile n\'a plus de taille de bouton à lui');
  same(decl('.tile-actions .gf-btn', 'padding'), '0', 'une icône seule fait le carré du kit (remplissage nul)');
  ok((src.render.match(/<button class="gf-btn gf-btn-quiet tile-/g) || []).length === 5, 'les cinq boutons de l\'en-tête d\'une tuile sont des boutons du kit (moyen, sans bord)');
  // Les croix des fenêtres, la roue des Réglages et les petits boutons de la barre sont des boutons du kit (24 à 26 px de haut, `kit/css/composants.css`) :
  // aucune taille à eux dans la feuille (consigne GFS 047), seulement la forme qu'ils prennent dans ce widget.
  const html = src.html;
  ok(/class="gf-btn gf-btn-quiet settings-close"/.test(html) && (html.match(/class="gf-btn gf-btn-quiet settings-close"/g) || []).length === 5, 'les cinq croix de fenêtre sont des boutons du kit');
  ok(/id="open-settings" type="button" class="gf-btn gf-btn-quiet settings-btn"/.test(html), 'la roue des Réglages est un bouton du kit');
  ok(/id="clear-filter" type="button" class="gf-btn gf-btn-sm btn-chip"/.test(html) && /id="tiles-focus-reset" type="button" class="gf-btn gf-btn-sm btn-chip"/.test(html), 'les boutons de rangée (Effacer, Tout réduire) sont des petits boutons du kit');
  ok(rulesFor(rules, '.link-btn').length === 0 && rulesFor(rules, '.btn-chip').filter((r) => r.decls['min-height'] !== undefined).length === 0, 'plus de taille de bouton à soi dans la feuille');
  // Ce qui grossit sans pousser ses voisins : la marge négative rend ce que le remplissage ajoute.
  eq([decl('.breadcrumb-link', 'padding'), decl('.breadcrumb-link', 'margin')], ['5px 4px', '-5px -4px'], 'le fil d\'Ariane ne prend pas de place au graphique');
  eq([decl('.settings-credits-list a', 'padding'), decl('.settings-credits-list a', 'margin')], ['5px 0', '-5px 0'], 'les liens des Crédits ne poussent pas les lignes');
  same(decl('.filter-chip-remove', 'margin'), '-5px -5px -5px -2px', 'la croix ne grossit pas la pastille d\'un filtre');

  // L'en-tête d'une tuile garde ses 30 px dans les deux modes : changer de mode ne redimensionne aucun graphique.
  const header = 'body[data-mode="edit"] .workspace-main .tile-header';
  same(px(header, 'min-height') + px(header, 'margin-bottom'), 30, 'l\'en-tête d\'une tuile occupe 30 px en Édition');
  same(px('.workspace-main .tiles:not([data-layout]) .tile-header', 'min-height') + px('.workspace-main .tiles:not([data-layout]) .tile-header', 'margin-bottom'), 30, 'et 30 px en Lecture');
  same(decl('.menu-item[hidden]', 'display'), 'none', 'une entrée masquée du menu ne se voit pas');
  same(decl('.menu-item-danger', 'color'), 'var(--danger-ink)', 'la suppression a la couleur d\'un danger');

  // Trois largeurs de fenêtre, un en-tête qui reste.
  same(decl('.settings-modal-content', 'width'), '480px', 'la largeur commune des fenêtres');
  same(decl('.settings-modal-content', 'max-height'), 'calc(100vh - 24px)', 'une fenêtre tient dans l\'écran');
  same(decl('.settings-modal-content', 'overflow-y'), 'auto', 'et défile');
  const dash = parseCssRules(src.dash);
  const widths = rules.concat(dash).filter((r) => !r.media && /-modal \.(settings|detail)-modal-content$|^\.detail-modal-content$/.test(r.selector) && r.decls.width).map((r) => [r.selector, r.decls.width]).sort();
  eq(widths, [['#detail-modal .detail-modal-content', '720px'], ['#settings-modal .settings-modal-content', '960px']], 'deux largeurs de plus, pas une autre');
  eq([decl('.settings-modal-header', 'position'), decl('.settings-modal-header', 'top')], ['sticky', '-16px'], 'l\'en-tête d\'une fenêtre reste en haut');
  ok(/var\(--surface\)$/.test(decl('.settings-modal-header', 'background')) && /var\(--stripe, none\)/.test(decl('.settings-modal-header', 'background')), 'sur un fond opaque, avec le filet de l\'ambiance');
  same(decl('.window-note:empty', 'display'), 'none', 'une phrase vide ne prend pas de place');
}

async function verify(src) {
  checkWindows(src);
  await checkTileMenu(src);
  checkCss(src);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
assertIdsInPages(['tile-menu', 'tile-menu-left', 'tile-menu-right', 'tile-menu-data', 'tile-menu-remove', 'settings-title', 'comments-title', 'pbix-import-title']);
assertScriptOrder(['app-windows.js', 'keywords-panel.js', 'appbar.js', 'main-dialogs.js', 'main-tile-menu.js', 'main-render.js'], 'les fenêtres avant ce qui en ouvre une, le menu d\'une tuile avant le rendu');

const swap = (from, to) => (text) => text.replace(from, () => to);
// `[libellé, fichier, texte cité (il doit y être, une seule fois), ce qui le remplace]`
const MUTANTS = [
  // les fenêtres
  ['le focus n\'entre pas dans la fenêtre', 'windows', '(focus || win.content).focus({ preventScroll: true });', ''],
  ['le champ demandé n\'a pas le focus', 'windows', '(focus || win.content).focus(', 'win.content.focus('],
  ['la fenêtre garde son défilement', 'windows', '    modal.hidden = false;\n    win.content.scrollTop = 0;', '    modal.hidden = false;'],
  ['le focus ne revient pas', 'windows', '    giveFocusBack(opener);', ''],
  ['le focus se perd dans un menu refermé', 'windows', 'isShown(opener) ? opener : (popover && document.querySelector(\'[data-popover="\' + popover.id + \'"]\'))', 'opener'],
  ['Échap ne ferme pas', 'windows', '{ e.preventDefault(); requestClose(win); return; }', '{ e.preventDefault(); return; }'],
  ['Échap ferme sans rien demander', 'windows', '{ e.preventDefault(); requestClose(win); return; }', '{ e.preventDefault(); close(win.modal); return; }'],
  ['Échap laisse passer la touche', 'windows', '{ e.preventDefault(); requestClose(win); return; }', '{ requestClose(win); return; }'],
  ['une fenêtre du kit par-dessus perd le clavier', 'windows', 'if (!win || kitWindowOpen()) return;', 'if (!win) return;'],
  ['Échap déjà pris par une liste ferme la fenêtre', 'windows', 'e.defaultPrevented || e.isComposing || ', 'e.isComposing || '],
  ['Échap pendant une saisie composée ferme la fenêtre', 'windows', 'e.defaultPrevented || e.isComposing || ', 'e.defaultPrevented || '],
  ['Tab sort au dernier élément', 'windows', 'if (!backwards && index === count - 1) return 0;', ''],
  ['Maj+Tab sort au premier élément', 'windows', 'if (backwards && index === 0) return count - 1;', ''],
  ['Tab s\'arrête sur un élément désactivé', 'windows', '!el.disabled && el.tabIndex >= 0', 'el.tabIndex >= 0'],
  ['Tab s\'arrête sur un élément hors du tour', 'windows', '!el.disabled && el.tabIndex >= 0', '!el.disabled'],
  ['Tab s\'arrête sur un élément caché', 'windows', ' && isShown(el) && !isFolded(el)', ' && !isFolded(el)'],
  ['Tab s\'arrête dans un réglage replié', 'windows', ' && !isFolded(el)', ''],
  ['Tab saute la ligne d\'un réglage replié', 'windows', ' && fold.firstElementChild !== node', ''],
  ['un glissé hors de la fenêtre la ferme', 'windows', 'e.target === win.modal && pressed === win.modal', 'e.target === win.modal'],
  ['un clic à côté ne ferme pas', 'windows', 'if (e.target === win.modal && pressed === win.modal) requestClose(win);\n    else if', 'if'],
  ['la phrase n\'est pas dite', 'windows', 'win.note.textContent = root.GristBI.i18n.t(kept.key);', ''],
  ['la phrase ne suit pas la langue', 'windows', 'win.note.dataset.i18n = kept.key;', ''],
  ['la phrase n\'est pas annoncée', 'windows', 'note.setAttribute(\'role\', \'status\');', ''],
  ['le champ à garder n\'a pas le focus', 'windows', 'if (kept.field) kept.field.focus({ preventScroll: true });', ''],
  ['la phrase reste pendant la saisie', 'windows', 'content.addEventListener(\'input\', () => clearNote(win));', ''],
  ['la phrase reste après un clic dans la fenêtre', 'windows', 'else if (win.content.contains(e.target)) clearNote(win);', ''],
  ['la phrase reste à la prochaine ouverture', 'windows', '    modal.hidden = true;\n    clearNote(win);', '    modal.hidden = true;'],
  ['la croix demande avant de fermer', 'windows', 'closeButton.addEventListener(\'click\', () => close(modal));', 'closeButton.addEventListener(\'click\', () => requestClose(win));'],
  ['`onClose` oublié', 'windows', 'if (win.onClose) win.onClose();', ''],
  ['les écoutes doublées', 'windows', 'if (windows.length > 1) return;', ''],
  ['une fenêtre sans titre pour un lecteur d\'écran', 'html', 'role="dialog" aria-modal="true" aria-labelledby="comments-title"', 'role="dialog" aria-modal="true"'],
  ['un titre qui n\'existe pas', 'html', '<h3 id="settings-title"', '<h3 id="settings-heading"'],
  ['la fenêtre Import n\'est pas déclarée', 'dialogs', '  register(pbixImportModal, {', '  void (pbixImportModal, {'],
  ['un commentaire commencé se perd', 'dialogs', 'commentTextInput.value.trim() ? { key: \'windows.keep.comment\', field: commentTextInput } : null', 'null'],
  ['un fichier prêt à importer se perd', 'dialogs', 'if (csvImportParsed) return { key: \'windows.keep.import\', field: csvImportTableNameInput };', ''],
  ['le commentaire part sur une autre tuile', 'dialogs', 'addComment(S.currentTableId, tileId, author', 'addComment(S.currentTableId, commentsModalTileId, author'],
  ['un travail en cours ne retient pas la fenêtre', 'keywords', 'keep: () => (job ? { key: \'windows.keep.keywords\', field: el.stop } : null),', ''],
  ['la croix laisse le travail tourner', 'keywords', 'onClose: () => { if (job) job.controller.abort(); }', 'onClose: () => {}'],
  ['une phrase sans anglais', 'app', 'en: \'The work is in progress. The cross stops it and closes.\'', 'en: \'\''],
  // la question avant de supprimer
  ['supprimer ne demande plus', 'menu', 'onChoose(removeItem, askRemoveTile);', 'onChoose(removeItem, removeTile);'],
  ['« Annuler » supprime quand même', 'menu', 'if (ok && tileOf(store.getState(), id)) removeTile(id);', 'if (tileOf(store.getState(), id)) removeTile(id);'],
  ['une tuile disparue est supprimée deux fois', 'menu', 'if (ok && tileOf(store.getState(), id)) removeTile(id);', 'if (ok) removeTile(id);'],
  ['la question ne nomme pas la tuile', 'menu', "t('tile.remove.confirm', { title: GristBI.i18n.tileTitle(tile) })", "t('tile.remove.confirm')"],
  ['le bouton dit « OK »', 'menu', "confirmLabel: t('tile.remove.confirmLabel'), danger: true", 'danger: true'],
  ['la suppression n\'a plus la couleur d\'un danger', 'menu', "confirmLabel: t('tile.remove.confirmLabel'), danger: true", "confirmLabel: t('tile.remove.confirmLabel')"],
  ['la question sans anglais', 'panels', 'en: \'Delete the “{title}” tile? Its settings will be lost. Your data does not change.\'', 'en: \'\''],
  // le menu d'une tuile
  ['l\'entrée grisée agit quand même', 'menu', 'if (item.getAttribute(\'aria-disabled\') === \'true\') return;', ''],
  ['l\'entrée grisée ne dit pas pourquoi', 'menu', 'GristBI.greyed.set(item, stuck ? t(reasonKey) : \'\', { silent: true });', 'GristBI.greyed.set(item, stuck ? \'-\' : \'\', { silent: true });'],
  ['l\'entrée reste grisée', 'menu', 'GristBI.greyed.set(item, stuck ? t(reasonKey) : \'\', { silent: true });', 'GristBI.greyed.set(item, t(reasonKey), { silent: true });'],
  ['l\'entrée grisée explique au clic (une fenêtre par-dessus le menu)', 'menu', 'GristBI.greyed.set(item, stuck ? t(reasonKey) : \'\', { silent: true });', 'GristBI.greyed.set(item, stuck ? t(reasonKey) : \'\');'],
  ['les raisons échangées', 'menu', 'refreshMoveItem(rightItem, state, 1, \'tile.moveRight.none\')', 'refreshMoveItem(rightItem, state, 1, \'tile.moveLeft.none\')'],
  ['une tuile agrandie se déplace', 'menu', 'item.hidden = state.zoomedTileIds.includes(tileId);', ''],
  ['une note propose ses données', 'menu', 'dataItem.hidden = tile.type === \'text\';', ''],
  ['le menu ne se ferme pas', 'menu', '      const id = tileId;\n      GristBI.appbar.closePopovers();', '      const id = tileId;'],
  ['le focus se perd avant l\'action', 'menu', '      focusMore(id);\n      action(id);', '      action(id);'],
  ['le focus se perd après un déplacement', 'menu', '    focusMore(id);\n    flashTile(id);', '    flashTile(id);'],
  ['la tuile déplacée ne se voit pas', 'menu', '    flashTile(id);\n', '\n'],
  ['déplacement sans cible', 'menu', 'store.moveTile(id, direction, target);', 'store.moveTile(id, direction);'],
  ['gauche et droite échangés', 'menu', 'onChoose(leftItem, (id) => moveTile(id, -1));', 'onChoose(leftItem, (id) => moveTile(id, 1));\n  onChoose(rightItem, (id) => moveTile(id, -1));'],
  ['le panneau d\'une tuile supprimée reste ouvert', 'menu', 'if (id === S.editingTileId) closeTilePanel(false);', ''],
  ['le panneau d\'une autre tuile se ferme', 'menu', 'if (id === S.editingTileId) closeTilePanel(false);', 'closeTilePanel(false);'],
  ['après une suppression, la précédente d\'abord', 'menu', '!focusMore(shown[rank + 1]) && !focusMore(shown[rank - 1])', '!focusMore(shown[rank - 1]) && !focusMore(shown[rank + 1])'],
  ['après la dernière suppression, le focus n\'est nulle part', 'menu', 'addTileOpenBtn.focus({ preventScroll: true });', '{}'],
  ['le menu survit à sa tuile', 'menu', '!tile || S.mode === \'read\'', 'S.mode === \'read\''],
  ['le menu reste ouvert en Lecture', 'menu', '!tile || S.mode === \'read\'', '!tile'],
  ['un menu fermé se referme à chaque rendu', 'menu', 'if (menuEl.hidden) return;', ''],
  ['un cinquième bouton en Édition', 'render', 'class="gf-btn gf-btn-quiet tile-detail read-only"', 'class="gf-btn gf-btn-quiet tile-detail"'],
  ['le « ⋯ » se montre en Lecture', 'render', 'class="gf-btn gf-btn-quiet tile-more edit-only"', 'class="gf-btn gf-btn-quiet tile-more"'],
  ['le « ⋯ » n\'est pas branché', 'render', 'GristBI.appbar.bind(el.querySelector(\'.tile-more\'));', ''],
  ['le menu ouvert n\'est pas mis à jour', 'render', '    refreshTileMenu();', '    void 0;'],
  ['la suppression passe en tête', 'html', '<button id="tile-menu-left" type="button" class="menu-item" role="menuitem" data-i18n="tile.moveLeft">', '<button id="tile-menu-remove" type="button" class="menu-item" role="menuitem" data-i18n="tile.remove.aria">'],
  ['un texte du menu sans anglais', 'panels', 'en: \'View the data\'', 'en: \'\''],
  ['le menu sort par le bas', 'appbar', 'if (size.height > below && above > below) {', 'if (false) {'],
  ['le menu s\'ouvre toujours au-dessus', 'appbar', 'if (size.height > below && above > below) {', 'if (above > below) {'],
  ['le menu s\'ouvre au-dessus sans place', 'appbar', 'if (size.height > below && above > below) {', 'if (size.height > below) {'],
  ['une entrée masquée se prend au clavier', 'appbar', ':not([disabled]):not([hidden])', ':not([disabled])'],
  ['le focus va sur une entrée grisée', 'appbar', 'items.find((item) => item.getAttribute(\'aria-disabled\') !== \'true\')', 'items[0]'],
  ['le menu ne suit pas la page', 'appbar', 'doc.addEventListener(\'scroll\', onDocumentScroll, true);', ''],
  // la feuille
  ['la croix d\'un filtre redevient petite', 'css', '  width: 24px;\n  height: 24px;\n  margin: -5px -5px -5px -2px;', '  margin: -5px -5px -5px -2px;'],
  ['la croix d\'un filtre grossit la pastille', 'css', 'margin: -5px -5px -5px -2px;', 'margin: 0;'],
  ['la croix d\'un onglet redevient petite', 'css', '  width: 24px;\n  height: 24px;\n  margin: 0 2px 0 -4px;', '  width: 18px;\n  height: 18px;\n  margin: 0 2px 0 -4px;'],
  ['les flèches d\'ordre redeviennent petites', 'css', '.col-move { width: 24px; height: 24px;', '.col-move {'],
  ['le bouton « Effacer » n\'est plus un bouton du kit', 'html', 'id="clear-filter" type="button" class="gf-btn gf-btn-sm btn-chip"', 'id="clear-filter" type="button" class="btn-chip"'],
  ['une croix de fenêtre n\'est plus un bouton du kit', 'html', '<button id="keywords-close" type="button" class="gf-btn gf-btn-quiet settings-close"', '<button id="keywords-close" type="button" class="settings-close"'],
  ['les cases redeviennent basses', 'css', '.field-checkbox label {\n  display: flex;\n  min-height: 24px;', '.field-checkbox label {\n  display: flex;'],
  ['le fil d\'Ariane mange le graphique', 'css', 'margin: -5px -4px;', 'margin: 0;'],
  ['les boutons d\'une tuile ont une taille à eux', 'css', '.tile-actions .gf-btn { padding: 0; color: var(--text-muted); }', '.tile-actions .gf-btn { padding: 0; width: 22px; height: 22px; color: var(--text-muted); }'],
  ['les boutons d\'une tuile ne sont plus des boutons du kit', 'render', '<button class="gf-btn gf-btn-quiet tile-zoom"', '<button class="tile-zoom"'],
  ['l\'en-tête d\'une tuile change de hauteur', 'css', 'min-height: 26px; margin-bottom: 4px;', 'min-height: 26px; margin-bottom: 8px;'],
  ['une entrée masquée du menu se voit', 'css', '.menu-item[hidden] { display: none; }', ''],
  ['une quatrième largeur de fenêtre', 'css', '#comments-modal .settings-modal-content { display: flex;', '#comments-modal .settings-modal-content { width: 380px; display: flex;'],
  ['l\'en-tête d\'une fenêtre défile', 'css', '.settings-modal-header {\n  position: sticky;', '.settings-modal-header {\n  position: relative;'],
  ['l\'en-tête d\'une fenêtre est transparent', 'css', 'no-repeat var(--surface);\n  border-top-left-radius: inherit;', 'no-repeat transparent;\n  border-top-left-radius: inherit;'],
  ['les Réglages perdent leur largeur', 'dash', '#settings-modal .settings-modal-content { width: 960px; }', '']
];

(async () => {
  const missed = [];
  await verify(sources());
  const passed = checks.count;
  for (const [label, key, cited, replacement] of MUTANTS) {
    const base = sources();
    assert.strictEqual(base[key].split(cited).length - 1, 1, `version fautive « ${label} » : le texte cité doit figurer une fois, et une seule, dans ${FILES[key].join('/')}`);
    const mutated = swap(cited, replacement)(base[key]);
    try { await verify(Object.assign({}, base, { [key]: mutated })); missed.push(label); } catch (e) { /* vue */ }
  }
  assert.deepStrictEqual(missed, [], `versions fautives non vues : ${missed.join(' ; ')}`);

  console.log(`OK audit de l'interface, lot 2 — ${passed} vérifications (en-tête et menu d'une tuile, zones de clic, fenêtres), ${MUTANTS.length} versions fautives vues sur ${MUTANTS.length}`);
})().catch((e) => { console.error(String(e.stack || e).slice(0, 1500)); process.exitCode = 1; });
