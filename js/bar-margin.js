/*
 * La marge près de la barre flottante de GFS (consigne GFS 046, 23/12/2026 ; contrats 5.2 point 7).
 *
 * GFS ne réserve aucune place : le cadre de l'app va jusqu'au bord du panneau, et la barre de GFS flotte PAR-DESSUS, centrée sur son bord (`gauche`,
 * `haut`, `droite` ou `bas`, au choix de la personne). Le lien du kit rend ce que la barre recouvre : `GfsLink.bar()` / `GfsLink.onBar(fn)` donnent
 * `{ bord, epaisseur, zone: { x, y, largeur, hauteur } }`, la ZONE à laisser libre, en pixels du cadre de l'app (origine en haut à gauche, la barre et
 * 4 px tout autour) ; `null` quand rien ne recouvre le cadre (explorateur ouvert, ou hors de GFS). Hors de cette zone le cadre est à l'app.
 *
 * Ce fichier pose la marge SEULEMENT là où ce que l'app place recouvre la zone, au bord où est la barre, et d'à peine ce qu'il faut pour sortir de la zone :
 *  - `plan(bar, geometry)` : pur, sans DOM (testé sous Node). Deux boîtes de l'app comptent : la barre du haut (`.chrome`, collante, de toute la largeur utile) et
 *    le contenu (tuiles, panneau, qui défile sous la barre du haut jusqu'au bas du cadre). La zone « recouvre » une boîte quand les deux rectangles se
 *    croisent (se toucher n'est pas se croiser) ; la poussée est la distance de la boîte au bord lointain de la zone. Rien n'est posé quand la barre de GFS
 *    est absente, que sa forme est inconnue (le kit rend alors `null`) ou que la zone tombe dans la gouttière que l'app laisse déjà (16 px sur les côtés, 24 en bas).
 *  - `attach(lien)` : le collage au navigateur. Il lit la zone (`bar()`), l'écoute (`onBar`) et écrit des variables CSS sur `<html>` (`--bar-left`, `--bar-right`,
 *    `--bar-bottom` pour le contenu ; `--bar-chrome-top`, `--bar-chrome-left`, `--bar-chrome-right` pour la barre du haut) plus l'attribut `data-bar-inset` ;
 *    `css/bar-margin.css` ne lit que cela, et tant que l'attribut est absent aucune règle ne s'applique (rien ne change hors de GFS).
 *
 * Une marge qui change la place des boîtes peut changer ce que la zone recouvre : les valeurs écrites ne dépendent que de la hauteur de la barre du haut
 * (qui ne fait que grandir avec la marge) et sont comparées avant d'être posées, donc une même mesure ne réécrit rien (aucune boucle).
 * Aucun texte ici : rien ne s'affiche, tout est mise en page.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else { root.GristBI = root.GristBI || {}; root.GristBI.barMargin = factory(); }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const EDGES = Object.freeze(['gauche', 'haut', 'droite', 'bas']);
  const GUTTER_X = 16; // le remplissage de `body` à gauche et à droite (css/style.css)
  const GUTTER_BOTTOM = 24; // le remplissage de `body` en bas
  const MAX_INSET = 120; // jamais plus : une zone absurde ne doit pas écraser la page
  const ATTRIBUTE = 'data-bar-inset';
  const VARIABLES = Object.freeze({
    contentLeft: '--bar-left', contentRight: '--bar-right', contentBottom: '--bar-bottom',
    chromeTop: '--bar-chrome-top', chromeLeft: '--bar-chrome-left', chromeRight: '--bar-chrome-right'
  });

  const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
  const isObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);

  // La zone, ramenée à `{ bord, x, y, w, h }` ou `null` quand sa forme n'est pas celle du contrat (l'app n'écarte alors rien plutôt que n'importe quoi).
  function readZone(bar) {
    if (!isObject(bar) || !isObject(bar.zone) || EDGES.indexOf(bar.bord) === -1) return null;
    const { x, y, largeur, hauteur } = bar.zone;
    if (![x, y, largeur, hauteur].every(isNumber) || x < 0 || y < 0 || largeur <= 0 || hauteur <= 0) return null;
    return { bord: bar.bord, x, y, w: largeur, h: hauteur };
  }

  // Deux rectangles se croisent quand ils ont une surface commune : se toucher par un bord n'est pas se croiser.
  const crosses = (a, b) => a.w > 0 && a.h > 0 && b.w > 0 && b.h > 0 && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;

  // De combien la zone pousse une boîte à l'écart, du côté de la barre : la distance du bord de la boîte au bord LOINTAIN de la zone.
  function push(edge, zone, box) {
    if (edge === 'gauche') return zone.x + zone.w - box.x;
    if (edge === 'droite') return box.x + box.w - zone.x;
    if (edge === 'haut') return zone.y + zone.h - box.y;
    return box.y + box.h - zone.y;
  }

  const clamp = (amount) => (amount > 0 ? Math.min(MAX_INSET, Math.ceil(amount)) : 0);

  const NONE = Object.freeze({ chromeTop: 0, chromeLeft: 0, chromeRight: 0, contentLeft: 0, contentRight: 0, contentBottom: 0 });

  // `geometry` : `{ width, height, chromeHeight }` en pixels du cadre (`chromeHeight` : la hauteur de la barre du haut de l'app, 0 sans elle).
  // Rend les six marges, en pixels entiers (0 = rien à poser).
  function plan(bar, geometry) {
    const zone = readZone(bar);
    const g = geometry || {};
    if (!zone || !isNumber(g.width) || !isNumber(g.height) || g.width <= 0 || g.height <= 0) return NONE;
    const chromeHeight = isNumber(g.chromeHeight) && g.chromeHeight > 0 ? Math.min(g.chromeHeight, g.height) : 0;
    const out = { ...NONE };
    const usable = Math.max(0, g.width - 2 * GUTTER_X);
    // La barre du haut : du haut du cadre à sa hauteur, sur la largeur utile. Elle reçoit la marge du haut, de gauche et de droite (jamais du bas : elle est en haut).
    const chrome = { x: GUTTER_X, y: 0, w: usable, h: chromeHeight };
    if (crosses(zone, chrome)) {
      if (zone.bord === 'haut') out.chromeTop = clamp(push('haut', zone, chrome));
      else if (zone.bord === 'gauche') out.chromeLeft = clamp(push('gauche', zone, chrome));
      else if (zone.bord === 'droite') out.chromeRight = clamp(push('droite', zone, chrome));
    }
    // Le contenu : sous la barre du haut, jusqu'au bas du cadre (moins la gouttière du bas, où s'arrête la page tout en bas du défilement).
    const content = { x: GUTTER_X, y: chromeHeight, w: usable, h: Math.max(0, g.height - chromeHeight - GUTTER_BOTTOM) };
    if (crosses(zone, content)) {
      if (zone.bord === 'gauche') out.contentLeft = clamp(push('gauche', zone, content));
      else if (zone.bord === 'droite') out.contentRight = clamp(push('droite', zone, content));
      else if (zone.bord === 'bas') out.contentBottom = clamp(push('bas', zone, content));
    }
    return out;
  }

  // Une signature de la marge (pour ne rien réécrire quand elle ne change pas).
  const signature = (margins) => Object.keys(VARIABLES).map((key) => margins[key] || 0).join(',');
  const isEmpty = (margins) => Object.keys(VARIABLES).every((key) => !margins[key]);

  // Pose la marge sur un élément racine (`style.setProperty`, `setAttribute`) : une variable à 0 est retirée, l'attribut n'existe que s'il reste une marge.
  function apply(rootEl, margins) {
    const style = rootEl.style;
    for (const key of Object.keys(VARIABLES)) {
      if (margins[key]) style.setProperty(VARIABLES[key], margins[key] + 'px');
      else style.removeProperty(VARIABLES[key]);
    }
    if (isEmpty(margins)) rootEl.removeAttribute(ATTRIBUTE);
    else rootEl.setAttribute(ATTRIBUTE, '');
  }

  // `attach(promesse du lien, env?)` : lit la zone chez le lien du kit (quand il est là) et la suit. `env` = `{ root, win, chrome, observe }` pour les essais ; par défaut
  // la page (`document.documentElement`, `window`, `#chrome`, `ResizeObserver`). Rend `{ refresh, current }` (le dernier plan posé), jamais une promesse qui échoue.
  function attach(linkPromise, env) {
    const e = env || {};
    const doc = typeof document !== 'undefined' ? document : null;
    const rootEl = e.root || (doc && doc.documentElement);
    const win = e.win || (typeof window !== 'undefined' ? window : null);
    const chromeEl = e.chrome !== undefined ? e.chrome : doc && doc.getElementById('chrome');
    const state = { link: null, signature: signature(NONE), margins: NONE }; // hors de GFS (aucune zone) rien n'est jamais écrit sur <html>
    if (!rootEl || !win) return { refresh: () => {}, current: () => NONE };

    function measure() {
      const rect = chromeEl && typeof chromeEl.getBoundingClientRect === 'function' ? chromeEl.getBoundingClientRect() : null;
      return { width: win.innerWidth, height: win.innerHeight, chromeHeight: rect ? rect.height : 0 };
    }
    function refresh() {
      let bar = null;
      try { bar = state.link && typeof state.link.bar === 'function' ? state.link.bar() : null; } catch (error) { bar = null; }
      const margins = plan(bar, measure());
      const next = signature(margins);
      if (next === state.signature) return;
      state.signature = next;
      state.margins = margins;
      apply(rootEl, margins);
    }

    Promise.resolve(linkPromise).then((link) => {
      if (!link || typeof link.bar !== 'function') return;
      state.link = link;
      if (typeof link.onBar === 'function') link.onBar(refresh);
      if (link.ready && typeof link.ready.then === 'function') link.ready.then(refresh, () => {});
      refresh();
    }).catch(() => {});

    if (typeof win.addEventListener === 'function') win.addEventListener('resize', refresh);
    const observe = e.observe !== undefined ? e.observe : typeof ResizeObserver !== 'undefined' ? ResizeObserver : null;
    if (observe && chromeEl) { try { new observe(refresh).observe(chromeEl); } catch (error) { /* sans observateur : la mesure suit les autres signaux */ } }
    return { refresh, current: () => state.margins };
  }

  return { plan, apply, attach, readZone, signature, GUTTER_X, GUTTER_BOTTOM, MAX_INSET, ATTRIBUTE, VARIABLES };
});
