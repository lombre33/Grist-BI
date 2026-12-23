/*
 * La marge près de la barre flottante de GFS (consigne GFS 046, 23/12/2026) — sans navigateur ni GFS :
 *   node dev-tests/test-bar-margin.js
 *
 * `js/bar-margin.js` : `plan(bar, geometry)` (pur) dit, d'après la zone que la barre de GFS recouvre (`GfsLink.bar()`), de combien écarter la barre du haut de l'app et son contenu,
 * SEULEMENT là où ce que l'app place croise la zone ; `attach(lien)` la lit, l'écoute (`onBar`) et l'écrit en variables CSS sur <html> ; `css/bar-margin.css` ne lit que cela. Ce fichier garde :
 *  1. le calcul aux quatre bords, sur des nombres calculés à la main (zone qui touche seulement, gouttière déjà là, forme inconnue, borne, arrondi, barre du haut absente) ;
 *  2. la pose sur <html> (variables écrites et retirées, attribut, rien réécrit quand la mesure ne change pas) et l'abonnement (bar, onBar, ready, resize, lien absent, lien qui lève) ;
 *  3. le câblage lu dans les sources (feuille de style et script dans index.html ET le harnais, l'ordre, l'appel de js/main-core.js, la feuille qui ne s'applique que sous l'attribut) ;
 *  4. des versions fautives : chacune doit être vue par au moins une des vérifications ci-dessus.
 * Le geste réel (la vraie barre d'un faux GFS aux quatre bords, le vrai kit, des mesures de pixels) se joue dans Chromium : `dev-tests/test-browser.js`, `TEST_BROWSER_ONLY=bar`.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadModule, runMutants } = require('./lib/shared.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.deepStrictEqual(JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), msg); };

const ZERO = { chromeTop: 0, chromeLeft: 0, chromeRight: 0, contentLeft: 0, contentRight: 0, contentBottom: 0 };
const of = (patch) => Object.assign({}, ZERO, patch);
const bar = (bord, x, y, largeur, hauteur, epaisseur) => ({ bord, epaisseur: epaisseur === undefined ? 33 : epaisseur, zone: { x, y, largeur, hauteur } });
// Un cadre de 700 x 400, une barre du haut de 49 px : le contenu va de y = 49 à y = 376 (24 px de gouttière en bas), de x = 16 à x = 684.
const G = { width: 700, height: 400, chromeHeight: 49 };

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// 1. Le calcul
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
function planChecks(mod) {
  const plan = (b, g) => mod.plan(b, g === undefined ? G : g);

  // Gauche : la zone (0 à 37 px) dépasse la gouttière de 16 px de 21 px. Au milieu du cadre elle ne croise que le contenu, pas la barre du haut.
  eq(plan(bar('gauche', 0, 100, 37, 200)), of({ contentLeft: 21 }), 'gauche, au milieu : le contenu seul prend 21 px');
  // Plus haute, elle croise aussi la barre du haut : celle-ci prend la même marge.
  eq(plan(bar('gauche', 0, 20, 37, 200)), of({ contentLeft: 21, chromeLeft: 21 }), 'gauche, jusque dans la barre du haut : les deux');
  // Une zone qui ne couvre QUE la barre du haut (y de 0 à 49) : le contenu, qui commence à y = 49, ne la croise pas (se toucher n'est pas se croiser).
  eq(plan(bar('gauche', 0, 0, 37, 49)), of({ chromeLeft: 21 }), 'gauche, dans la barre du haut seulement : la barre seule');
  // Une zone qui ne couvre que le bas du cadre (au-delà de la gouttière du bas, y >= 376) : rien à écarter.
  eq(plan(bar('gauche', 0, 376, 37, 24)), ZERO, 'gauche, sous le contenu : rien');
  // Une zone qui reste dans la gouttière de 16 px : rien, et une zone qui la dépasse d'un pixel : 1 px.
  eq(plan(bar('gauche', 0, 100, 16, 200)), ZERO, 'gauche, dans la gouttière : rien');
  eq(plan(bar('gauche', 0, 100, 17, 200)), of({ contentLeft: 1 }), 'gauche, un pixel de plus que la gouttière : 1 px');

  // Droite : la zone commence à x = 660, la boîte finit à 684 : 24 px.
  eq(plan(bar('droite', 660, 100, 40, 200)), of({ contentRight: 24 }), 'droite, au milieu : le contenu seul prend 24 px');
  eq(plan(bar('droite', 660, 10, 40, 200)), of({ contentRight: 24, chromeRight: 24 }), 'droite, jusque dans la barre du haut : les deux');
  eq(plan(bar('droite', 684, 100, 16, 200)), ZERO, 'droite, dans la gouttière : rien');

  // Haut : la zone (0 à 40 px) croise la barre du haut, qui prend 40 px ; le contenu, qui commence à 49 px, n'est pas touché.
  eq(plan(bar('haut', 250, 0, 200, 40)), of({ chromeTop: 40 }), 'haut : la barre du haut prend 40 px, le contenu rien');
  // Hors de la largeur utile de l'app (la zone d'une barre centrée sur un cadre plus large) : rien.
  eq(plan(bar('haut', 900, 0, 200, 40)), ZERO, 'haut, hors du cadre : rien');
  // Une zone plus haute que la barre du haut : la barre prend toute la hauteur de la zone, et le contenu, qui est dessous, n'est pas écarté deux fois.
  eq(plan(bar('haut', 250, 0, 200, 60)), of({ chromeTop: 60 }), 'haut, zone plus haute que la barre : 60 px sur la barre');

  // Bas : la zone commence à y = 360, la gouttière du bas finit à 376 : il manque 16 px pour que le bout de la page sorte de la zone.
  eq(plan(bar('bas', 250, 360, 200, 40)), of({ contentBottom: 16 }), 'bas : le contenu prend 16 px en bas');
  eq(plan(bar('bas', 250, 376, 200, 24)), ZERO, 'bas, dans la gouttière de 24 px : rien');
  eq(plan(bar('bas', 250, 300, 200, 100)), of({ contentBottom: 76 }), 'bas, plus haute : 76 px');

  // Arrondi : on ne rend jamais moins que ce qu'il faut (36,2 px de zone = 20,2 px au-delà de la gouttière = 21 px).
  eq(plan(bar('gauche', 0, 100, 36.2, 200)), of({ contentLeft: 21 }), 'arrondi vers le haut');
  // Borne : une zone absurde ne mange jamais plus de 120 px.
  eq(plan(bar('gauche', 0, 100, 500, 200)), of({ contentLeft: 120 }), 'borne à 120 px');
  eq(mod.MAX_INSET, 120, 'la borne est 120');
  // Sans barre du haut (hauteur 0) : le contenu commence tout en haut et rien ne croise une barre qui n'existe pas.
  eq(plan(bar('gauche', 0, 10, 37, 100), { width: 700, height: 400, chromeHeight: 0 }), of({ contentLeft: 21 }), 'sans barre du haut');
  eq(plan(bar('haut', 250, 0, 200, 40), { width: 700, height: 400, chromeHeight: 0 }), ZERO, 'haut sans barre du haut : rien à écarter');

  // La forme du contrat, ou rien : `null` (rien ne recouvre ou hors de GFS), un bord inconnu, une zone qui manque ou qui est absurde.
  [null, undefined, 'barre', 3, [], {},
    { bord: 'dessus', epaisseur: 33, zone: { x: 0, y: 0, largeur: 37, hauteur: 200 } },
    { bord: 'gauche', epaisseur: 33 },
    { bord: 'gauche', epaisseur: 33, zone: null },
    { bord: 'gauche', epaisseur: 33, zone: { x: 0, y: 100, largeur: 37 } },
    { bord: 'gauche', epaisseur: 33, zone: { x: '0', y: 100, largeur: 37, hauteur: 200 } },
    bar('gauche', -5, 100, 37, 200), bar('gauche', 0, -1, 37, 200), bar('gauche', 0, 100, 0, 200), bar('gauche', 0, 100, 37, 0),
    bar('gauche', 0, 100, NaN, 200), bar('gauche', 0, 100, Infinity, 200)
  ].forEach((value, i) => eq(plan(value), ZERO, 'forme inconnue n° ' + i + ' : rien n\'est écarté'));
  // Une mesure du cadre inutilisable : rien.
  [undefined, null, {}, { width: 0, height: 400, chromeHeight: 49 }, { width: 700, height: NaN, chromeHeight: 49 }, { width: '700', height: 400, chromeHeight: 49 }]
    .forEach((g, i) => eq(mod.plan(bar('gauche', 0, 100, 37, 200), g), ZERO, 'mesure inutilisable n° ' + i));
  // Un objet de zone qui n'est pas modifié, et un plan qui rend un objet neuf à chaque appel (le résultat ne se partage pas).
  const frozen = Object.freeze({ bord: 'gauche', epaisseur: 33, zone: Object.freeze({ x: 0, y: 100, largeur: 37, hauteur: 200 }) });
  const first = plan(frozen); const second = plan(frozen);
  eq(first, second, 'le même calcul deux fois');
  ok(first !== second, 'un résultat neuf à chaque appel');
  // Une barre du haut plus haute que le cadre (cadre minuscule) ne fait pas déborder le contenu.
  eq(plan(bar('gauche', 0, 0, 37, 400), { width: 700, height: 40, chromeHeight: 300 }), of({ chromeLeft: 21 }), 'barre du haut plus haute que le cadre : jamais de contenu négatif');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// 2. La pose et l'abonnement
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Un <html> de faille : les variables et l'attribut, et le nombre d'écritures.
function fakeRoot() {
  const props = new Map(); const attrs = new Map(); const calls = { set: 0, remove: 0 };
  return {
    calls, props, attrs,
    style: { setProperty(name, value) { calls.set += 1; props.set(name, value); }, removeProperty(name) { calls.remove += 1; props.delete(name); } },
    setAttribute(name, value) { attrs.set(name, value); },
    removeAttribute(name) { attrs.delete(name); },
    hasAttribute(name) { return attrs.has(name); }
  };
}
function fakeWin(width, height) {
  const listeners = { resize: [] };
  const win = { innerWidth: width, innerHeight: height, addEventListener(name, fn) { (listeners[name] = listeners[name] || []).push(fn); }, fire(name) { (listeners[name] || []).forEach((fn) => fn()); } };
  return win;
}
function fakeLink(initial) {
  const state = { bar: initial === undefined ? null : initial, listeners: [], readyResolve: null };
  const link = {
    bar: () => state.bar,
    onBar: (fn) => { state.listeners.push(fn); return () => {}; },
    ready: new Promise((resolve) => { state.readyResolve = resolve; })
  };
  return { link, state, set(next) { state.bar = next; state.listeners.forEach((fn) => fn(next)); } };
}
const tick = () => new Promise((resolve) => setImmediate(resolve));

async function attachChecks(mod) {
  // Hors de GFS ou barre qui ne recouvre rien : aucune variable, aucun attribut.
  {
    const root = fakeRoot(); const win = fakeWin(700, 400); const chrome = { getBoundingClientRect: () => ({ height: 49 }) };
    const { link } = fakeLink(null);
    mod.attach(Promise.resolve(link), { root, win, chrome, observe: null });
    await tick();
    ok(root.props.size === 0 && !root.hasAttribute('data-bar-inset'), 'barre null : rien n\'est posé');
    eq({ set: root.calls.set, remove: root.calls.remove }, { set: 0, remove: 0 }, 'barre null : <html> n\'est même pas touché (hors de GFS rien ne change)');
  }
  // Une barre à gauche : les variables et l'attribut ; puis l'événement `barre` d'une autre zone ; puis `null` retire tout.
  {
    const root = fakeRoot(); const win = fakeWin(700, 400); const chrome = { getBoundingClientRect: () => ({ height: 49 }) };
    const fake = fakeLink(bar('gauche', 0, 100, 37, 200));
    const handle = mod.attach(Promise.resolve(fake.link), { root, win, chrome, observe: null });
    await tick();
    eq(root.props.get('--bar-left'), '21px', 'barre à gauche : --bar-left');
    ok(!root.props.has('--bar-chrome-left') && !root.props.has('--bar-right') && !root.props.has('--bar-bottom') && !root.props.has('--bar-chrome-top'), 'barre à gauche : les autres variables ne sont pas posées');
    ok(root.hasAttribute('data-bar-inset'), 'l\'attribut est posé');
    eq(handle.current(), of({ contentLeft: 21 }), 'le dernier plan est rendu');

    fake.set(bar('droite', 660, 10, 40, 200));
    eq(root.props.get('--bar-right'), '24px', 'l\'événement `barre` : la barre passe à droite');
    eq(root.props.get('--bar-chrome-right'), '24px', 'la barre du haut aussi (la zone la croise)');
    ok(!root.props.has('--bar-left') && !root.props.has('--bar-chrome-left'), 'l\'ancienne marge à gauche est retirée');

    fake.set(bar('haut', 250, 0, 200, 40));
    eq(root.props.get('--bar-chrome-top'), '40px', 'la barre en haut : --bar-chrome-top');
    ok(!root.props.has('--bar-right'), 'plus de marge à droite');

    fake.set(bar('bas', 250, 360, 200, 40));
    eq(root.props.get('--bar-bottom'), '16px', 'la barre en bas : --bar-bottom');
    ok(!root.props.has('--bar-chrome-top'), 'plus de marge en haut');

    fake.set(null);
    ok(root.props.size === 0 && !root.hasAttribute('data-bar-inset'), 'l\'explorateur s\'ouvre (barre null) : tout est retiré');
  }
  // La même mesure ne réécrit rien (aucune boucle avec l'observateur de la barre du haut).
  {
    const root = fakeRoot(); const win = fakeWin(700, 400); const chrome = { getBoundingClientRect: () => ({ height: 49 }) };
    const fake = fakeLink(bar('gauche', 0, 100, 37, 200));
    const handle = mod.attach(Promise.resolve(fake.link), { root, win, chrome, observe: null });
    await tick();
    const before = { set: root.calls.set, remove: root.calls.remove };
    handle.refresh(); handle.refresh(); win.fire('resize'); fake.set(bar('gauche', 0, 100, 37, 200));
    eq({ set: root.calls.set, remove: root.calls.remove }, before, 'une mesure qui ne change pas ne réécrit rien');
  }
  // Le redimensionnement : la hauteur du cadre change ce que la zone croise.
  {
    const root = fakeRoot(); const win = fakeWin(700, 400); let chromeHeight = 49; const chrome = { getBoundingClientRect: () => ({ height: chromeHeight }) };
    const fake = fakeLink(bar('gauche', 0, 60, 37, 100));
    mod.attach(Promise.resolve(fake.link), { root, win, chrome, observe: null });
    await tick();
    ok(root.props.get('--bar-left') === '21px' && !root.props.has('--bar-chrome-left'), 'la zone (y 60 à 160) ne croise que le contenu');
    chromeHeight = 73; win.fire('resize');
    eq(root.props.get('--bar-chrome-left'), '21px', 'la barre du haut passe à 73 px (deux rangées) : la zone la croise, elle prend la marge');
  }
  // `ready` : le contexte de GFS arrive après le branchement, la zone est relue.
  {
    const root = fakeRoot(); const win = fakeWin(700, 400); const chrome = { getBoundingClientRect: () => ({ height: 49 }) };
    const fake = fakeLink(null);
    mod.attach(Promise.resolve(fake.link), { root, win, chrome, observe: null });
    await tick();
    ok(root.props.size === 0, 'avant le contexte : rien');
    fake.state.bar = bar('gauche', 0, 100, 37, 200); // le contexte donne la zone SANS événement
    fake.state.readyResolve();
    await tick();
    eq(root.props.get('--bar-left'), '21px', 'le contexte arrive (ready) : la zone est lue');
  }
  // Un lien absent, un lien sans `bar`, un lien qui lève : jamais d'exception, jamais de marge.
  {
    for (const given of [null, undefined, {}, { bar: 3 }]) {
      const root = fakeRoot();
      mod.attach(Promise.resolve(given), { root, win: fakeWin(700, 400), chrome: null, observe: null });
      await tick();
      ok(root.props.size === 0, 'lien inutilisable : rien');
    }
    const root = fakeRoot();
    const throwing = { bar: () => { throw new Error('GFS ne répond pas'); }, onBar: (fn) => { fn(); }, ready: Promise.resolve() };
    mod.attach(Promise.resolve(throwing), { root, win: fakeWin(700, 400), chrome: null, observe: null });
    await tick();
    ok(root.props.size === 0, 'une barre qui lève : rien, sans exception');
    mod.attach(Promise.reject(new Error('kit absent')), { root, win: fakeWin(700, 400), chrome: null, observe: null });
    await tick();
    ok(true, 'un lien qui échoue ne casse rien');
    // Une barre qui répondait puis qui lève : la marge est retirée, jamais gardée à tort.
    const root2 = fakeRoot(); const win2 = fakeWin(700, 400); let failing = false;
    const flaky = { bar: () => { if (failing) throw new Error('GFS ne répond plus'); return bar('gauche', 0, 100, 37, 200); }, onBar: () => {}, ready: Promise.resolve() };
    mod.attach(Promise.resolve(flaky), { root: root2, win: win2, chrome: null, observe: null });
    await tick();
    ok(root2.props.get('--bar-left') === '21px', 'la barre répond : la marge est posée');
    failing = true; win2.fire('resize');
    ok(root2.props.size === 0 && !root2.hasAttribute('data-bar-inset'), 'la barre lève ensuite : la marge est retirée');
  }
  // L'observateur de la barre du haut : il rappelle la mesure.
  {
    const root = fakeRoot(); const win = fakeWin(700, 400); let chromeHeight = 49; const chrome = { getBoundingClientRect: () => ({ height: chromeHeight }) };
    let callback = null;
    class FakeObserver { constructor(fn) { callback = fn; } observe() {} }
    const fake = fakeLink(bar('gauche', 0, 60, 37, 100));
    mod.attach(Promise.resolve(fake.link), { root, win, chrome, observe: FakeObserver });
    await tick();
    ok(!root.props.has('--bar-chrome-left'), 'avant : la barre du haut n\'est pas croisée');
    chromeHeight = 73; callback();
    eq(root.props.get('--bar-chrome-left'), '21px', 'l\'observateur de la barre du haut rappelle la mesure');
  }
  // Les pièces : `apply` pose et retire, `signature` ne confond pas deux marges.
  {
    const root = fakeRoot();
    mod.apply(root, of({ contentLeft: 5, chromeTop: 7 }));
    eq([root.props.get('--bar-left'), root.props.get('--bar-chrome-top'), root.hasAttribute('data-bar-inset')], ['5px', '7px', true], 'apply pose');
    mod.apply(root, ZERO);
    eq([root.props.size, root.hasAttribute('data-bar-inset')], [0, false], 'apply retire');
    ok(mod.signature(of({ contentLeft: 1 })) !== mod.signature(of({ contentRight: 1 })), 'deux marges différentes, deux signatures');
    ok(mod.signature(of({ chromeLeft: 1 })) !== mod.signature(of({ contentLeft: 1 })), 'la marge de la barre du haut n\'est pas celle du contenu');
  }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
// 3. Le câblage lu dans les sources
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
function wiringChecks(sources) {
  const s = sources || {};
  const html = s.html !== undefined ? s.html : read('index.html');
  const harness = s.harness !== undefined ? s.harness : read('dev-tests/harness.html');
  const core = s.core !== undefined ? s.core : read('js/main-core.js');
  const css = s.css !== undefined ? s.css : read('css/bar-margin.css');
  const mod = s.mod !== undefined ? s.mod : read('js/bar-margin.js');
  const style = s.style !== undefined ? s.style : read('css/style.css');

  [[html, ''], [harness, '../']].forEach(([page, prefix]) => {
    const link = page.indexOf('<link rel="stylesheet" href="' + prefix + 'css/bar-margin.css" />');
    ok(link > 0, 'la feuille de style de la marge est liée');
    ok(link > page.indexOf(prefix + 'css/layouts.css') && page.indexOf(prefix + 'css/layouts.css') > 0, 'la feuille de la marge vient APRÈS layouts.css (même spécificité : l\'ordre fait la règle)');
    const script = page.indexOf('<script src="' + prefix + 'js/bar-margin.js"></script>');
    ok(script > 0, 'le script de la marge est chargé');
    ok(script > page.indexOf('<script src="' + prefix + 'js/appbar.js"></script>'), 'après js/appbar.js');
    ok(script < page.indexOf('<script src="' + prefix + 'js/main-core.js"></script>'), 'avant js/main-core.js, qui l\'appelle');
  });
  ok(/GristBI\.barMargin\.attach\(S\.gfsLinkReady\)/.test(core), 'js/main-core.js branche la marge sur le lien du kit');
  // Le script est classique : jamais un `import()` ni un module de plus (la politique de sécurité et js/modules.js n'ont rien à apprendre).
  ok(!/type="module"[^>]*bar-margin/.test(html), 'bar-margin.js est un script classique');

  // La feuille : rien ne s'applique sans l'attribut posé par le script ; les six variables sont celles du script ; les remplissages de repli sont ceux de css/style.css.
  const rules = withoutComments(css).split('}').map((r) => r.trim()).filter((r) => r.indexOf('{') !== -1);
  ok(rules.length >= 3, 'la feuille a ses règles');
  rules.forEach((rule) => ok(/:root\[data-bar-inset\]/.test(rule.split('{')[0]) || /^@media/.test(rule), 'chaque règle est sous `:root[data-bar-inset]` : ' + rule.split('{')[0].trim()));
  ['--bar-left', '--bar-right', '--bar-bottom', '--bar-chrome-top', '--bar-chrome-left', '--bar-chrome-right'].forEach((name) => {
    ok(css.indexOf('var(' + name + ', 0px)') !== -1, 'la feuille lit ' + name + ' avec un repli de 0');
    ok(mod.indexOf("'" + name + "'") !== -1, 'le script écrit ' + name);
  });
  ok(/body \{[^}]*padding: 0 16px 24px/.test(style) || /body\s*\{[^}]*padding: 0 16px 24px/.test(style), 'css/style.css : `body` a bien 16 px sur les côtés et 24 px en bas (les gouttières du script)');
  ok(/\.chrome \{[^}]*margin: 0 -16px 12px;[^}]*padding: 0 16px;/.test(style), 'css/style.css : `.chrome` a bien la marge négative et le remplissage de 16 px');
  ok(/padding-left: calc\(16px \+ var\(--bar-left, 0px\)\)/.test(css) && /padding-right: calc\(16px \+ var\(--bar-right, 0px\)\)/.test(css) && /padding-bottom: calc\(24px \+ var\(--bar-bottom, 0px\)\)/.test(css), 'la marge du contenu s\'AJOUTE aux remplissages de `body`');
  ok(/margin-left: calc\(-16px - var\(--bar-left, 0px\)\)/.test(css) && /margin-right: calc\(-16px - var\(--bar-right, 0px\)\)/.test(css), 'la barre du haut garde sa pleine largeur (sa marge négative suit celle de `body`)');
  ok(/padding-left: calc\(16px \+ var\(--bar-chrome-left, 0px\)\)/.test(css) && /padding-right: calc\(16px \+ var\(--bar-chrome-right, 0px\)\)/.test(css) && /padding-top: var\(--bar-chrome-top, 0px\)/.test(css), 'la barre du haut ne reçoit que SA marge');
  ok(/\.tile-panel \{\s*max-height: calc\(100vh - var\(--chrome-h, 56px\) - 24px - var\(--bar-bottom, 0px\)\)/.test(css), 'le panneau collant s\'arrête au-dessus de la barre du bas');
  // Aucune couleur, aucun texte, aucun `z-index` : c'est de la mise en page.
  ok(!/#[0-9a-f]{3,8}\b|rgb\(|z-index/i.test(withoutComments(css)), 'la feuille ne pose ni couleur ni z-index');
}

function fileChecks() {
  const source = read('js/bar-margin.js');
  const code = withoutComments(source);
  ok(source.split('\n').length <= 600, 'au plus 600 lignes');
  ['innerHTML', 'eval(', 'new Function', 'import(', 'fetch(', 'localStorage', 'console.', 'Date.now', 'Math.random'].forEach((bad) => ok(code.indexOf(bad) === -1, 'js/bar-margin.js ne contient pas « ' + bad + ' »'));
  ok(!/[àâçéèêëîïôûùü]/i.test(code), 'aucune lettre accentuée hors des commentaires : pas de texte en dur');
  // Les bords sont ceux du kit (lus par `kit/js/context-message.js` depuis le kit 0.51.0 ; avant, dans `gfs-link.js`).
  const kit = read('kit/js/context-message.js');
  const edges = /const EDGES = \[([^\]]*)\]/.exec(kit);
  ok(edges, 'le kit déclare ses bords');
  eq(edges[1].split(',').map((x) => x.trim().replace(/'/g, '')), ['gauche', 'haut', 'droite', 'bas'], 'les quatre bords du kit sont ceux du script');
  ok(/const zone = \{ x: size\(raw\.zone\.x\), y: size\(raw\.zone\.y\), largeur: size\(raw\.zone\.largeur\), hauteur: size\(raw\.zone\.hauteur\) \}/.test(kit), 'le kit rend `zone: { x, y, largeur, hauteur }`, les champs que le script lit');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------
(async () => {
  const mod = loadModule('bar-margin.js');
  planChecks(mod);
  await attachChecks(mod);
  wiringChecks();
  fileChecks();

  // 4. Les versions fautives : chacune doit être vue.
  const mutants = [
    ['la poussée de gauche oublie le bord lointain de la zone', 'zone.x + zone.w - box.x', 'zone.x - box.x'],
    ['la poussée de droite oublie le bord lointain', 'box.x + box.w - zone.x', 'box.x - zone.x'],
    ['la poussée du haut oublie la hauteur de la zone', 'zone.y + zone.h - box.y', 'zone.y - box.y'],
    ['la poussée du bas oublie la hauteur de la boîte', 'box.y + box.h - zone.y', 'box.y - zone.y'],
    ['se toucher par le bas du contenu compte pour se croiser', 'a.y < b.y + b.h', 'a.y <= b.y + b.h'],
    ['se toucher par le haut du contenu compte pour se croiser', 'b.y < a.y + a.h', 'b.y <= a.y + a.h'],
    ['la zone ne borne plus la marge', 'Math.min(MAX_INSET, Math.ceil(amount))', 'Math.ceil(amount)'],
    ['la marge est arrondie vers le bas', 'Math.ceil(amount)', 'Math.floor(amount)'],
    ['une zone absurde est acceptée', 'x < 0 || y < 0 || largeur <= 0 || hauteur <= 0', 'false'],
    ['la barre du haut ne reçoit rien à droite', "out.chromeRight = clamp(push('droite', zone, chrome))", 'out.chromeRight = 0'],
    ['la barre du haut ne reçoit rien à gauche', "out.chromeLeft = clamp(push('gauche', zone, chrome))", 'out.chromeLeft = 0'],
    ['la barre du haut ne reçoit rien en haut', "out.chromeTop = clamp(push('haut', zone, chrome))", 'out.chromeTop = 0'],
    ['le bas est mesuré sur la barre du haut', "out.contentBottom = clamp(push('bas', zone, content))", "out.contentBottom = clamp(push('bas', zone, chrome))"],
    ['la gouttière du bas oubliée', 'const GUTTER_BOTTOM = 24;', 'const GUTTER_BOTTOM = 0;'],
    ['la gouttière des côtés oubliée', 'const GUTTER_X = 16;', 'const GUTTER_X = 0;'],
    ['la borne est de 600 px', 'const MAX_INSET = 120;', 'const MAX_INSET = 600;'],
    ['une marge à 0 reste posée', 'else style.removeProperty(VARIABLES[key]);', ''],
    ['l\'attribut n\'est jamais retiré', 'if (isEmpty(margins)) rootEl.removeAttribute(ATTRIBUTE);', 'if (isEmpty(margins)) { /* gardé */ }'],
    ['la même mesure réécrit tout', 'if (next === state.signature) return;', ''],
    ['hors de GFS <html> est quand même touché', 'signature: signature(NONE),', "signature: '',"],
    ['l\'événement `barre` n\'est pas écouté', "if (typeof link.onBar === 'function') link.onBar(refresh);", ''],
    ['le redimensionnement n\'est pas écouté', "if (typeof win.addEventListener === 'function') win.addEventListener('resize', refresh);", ''],
    ['le contexte (`ready`) n\'est pas attendu', "if (link.ready && typeof link.ready.then === 'function') link.ready.then(refresh, () => {});", ''],
    ['la hauteur de la barre du haut est ignorée', 'chromeHeight: rect ? rect.height : 0', 'chromeHeight: 0'],
    ['l\'observateur de la barre du haut n\'est pas branché', 'try { new observe(refresh).observe(chromeEl); }', 'try { }'],
    ['une barre qui lève garde sa marge', 'catch (error) { bar = null; }', 'catch (error) { return; }']
  ];
  let seen = 0;
  for (const [label, from, to] of mutants) {
    const source = read('js/bar-margin.js');
    assert.ok(source.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/bar-margin.js`);
    let caught = false;
    try {
      const faulty = loadModule('bar-margin.js', (text) => text.replace(from, to));
      planChecks(faulty);
      await attachChecks(faulty);
    } catch (e) { caught = true; }
    assert.ok(caught, `version fautive non vue : ${label}`);
    seen += 1;
  }

  // Le câblage, lui aussi, a ses versions fautives.
  const html = read('index.html'); const harness = read('dev-tests/harness.html'); const core = read('js/main-core.js'); const css = read('css/bar-margin.css');
  const wiringMutants = [
    ['la feuille de la marge n\'est pas liée dans index.html', { html: html.replace('<link rel="stylesheet" href="css/bar-margin.css" />\n', '') }],
    ['la feuille de la marge précède layouts.css', { html: html.replace('<link rel="stylesheet" href="css/bar-margin.css" />\n', '').replace('<link rel="stylesheet" href="css/layouts.css" />', '<link rel="stylesheet" href="css/bar-margin.css" />\n<link rel="stylesheet" href="css/layouts.css" />') }],
    ['le harnais n\'a pas la feuille', { harness: harness.replace('<link rel="stylesheet" href="../css/bar-margin.css" />\n', '') }],
    ['le script vient après js/main-core.js', { html: html.replace('  <script src="js/bar-margin.js"></script>\n', '').replace('<script src="js/main-core.js"></script>', '<script src="js/main-core.js"></script>\n  <script src="js/bar-margin.js"></script>') }],
    ['le harnais n\'a pas le script', { harness: harness.replace('  <script src="../js/bar-margin.js"></script>\n', '') }],
    ['js/main-core.js ne branche rien', { core: core.replace('GristBI.barMargin.attach(S.gfsLinkReady);', '') }],
    ['une règle de la feuille s\'applique toujours', { css: css.replace(':root[data-bar-inset] body {', 'body {') }],
    ['la marge du contenu REMPLACE le remplissage de body', { css: css.replace('padding-left: calc(16px + var(--bar-left, 0px));', 'padding-left: var(--bar-left, 0px);') }],
    ['la barre du haut perd sa pleine largeur', { css: css.replace('margin-left: calc(-16px - var(--bar-left, 0px));', 'margin-left: -16px;') }],
    ['la barre du haut reçoit la marge du contenu', { css: css.replace('padding-left: calc(16px + var(--bar-chrome-left, 0px));', 'padding-left: calc(16px + var(--bar-left, 0px));') }],
    ['le panneau collant ignore la barre du bas', { css: css.replace(' - var(--bar-bottom, 0px));\n  }', ');\n  }') }],
    ['une couleur est posée', { css: css + '\n:root[data-bar-inset] .chrome { background: #fff; }\n' }]
  ];
  for (const [label, patch] of wiringMutants) {
    let caught = false;
    try { wiringChecks(patch); } catch (e) { caught = true; }
    assert.ok(caught, `version fautive du câblage non vue : ${label}`);
    seen += 1;
  }
  console.log(`OK test-bar-margin — ${checks} vérifications ; ${seen} fautes volontaires vues sur ${mutants.length + wiringMutants.length}`);
})().catch((e) => { console.error(e); process.exit(1); });
