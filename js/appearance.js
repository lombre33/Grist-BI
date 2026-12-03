/*
 * Apparence de l'interface — les deux choix PERSONNELS de Réglages > Thème (lot 3 de « Aligner l'habillage sur GFS », 03/12/2026 ; même
 * réglage que Publipostage+ : `pp_theme`/`pp_palette`, js/settings.js de ce widget frère) :
 *  - le THÈME : « Automatique » (rien n'est posé : le mode est celui de Grist, à défaut celui du système, css/style.css), « Clair » ou
 *    « Sombre » (`data-theme="light|dark"` sur <html>, qui passe devant Grist et le système) ;
 *  - les COULEURS : « Grist Factory » (nos couleurs, au départ) ou « Grist » (`data-palette="grist"` sur <html> : les jetons suivent le
 *    thème que Grist envoie au widget, `--grist-theme-*`, css/style.css).
 * Un choix personnel n'est PAS enregistré avec le tableau de bord (contrairement au style des tuiles) : il est retenu pour la personne, dans
 * le stockage que le port donne (`GfsLink.storageGet/storageSet` dans GFS, `localStorage` sinon : js/main.js) ; « Automatique » et « Grist
 * Factory » RETIRENT la clé (même convention que `Theme.set` du kit : une clé absente est le réglage d'origine).
 *
 * Pur JS, UMD, testable sous Node : le document et le stockage sont des PORTS (`root` : getAttribute/setAttribute/removeAttribute/hasAttribute ;
 * `port` : get(clé) -> texte | null, set(clé, texte | null) -> booléen). Aucun appel au DOM autrement que par `root`.
 *
 * Les couleurs « Grist » n'ont pas de sens dans deux cas, où le choix est GARDÉ mais sans effet (la case est grisée, la phrase dit pourquoi) :
 *  - hébergé par GFS (`hosted()`) : l'ambiance choisie chez GFS pose ses jetons EN LIGNE sur <html> (kit/js/ambiance.js) et passe devant ;
 *  - un style de tableau de bord autre que Standard est actif (`data-dash-style` sur <html>) : il pose ses propres couleurs (css/dash-styles.css).
 * Chargé dans l'EN-TÊTE d'index.html (avant le premier dessin : sinon la page s'afficherait en clair puis basculerait, ce qui se voit), donc avant
 * `js/safe-html.js` et tout le reste : ce fichier n'a besoin de rien d'autre. Au chargement il lit le stockage du NAVIGATEUR (dans le cadre isolé
 * de GFS la lecture échoue, rien n'est posé) ; `js/main.js` donne ensuite le port du kit (`usePort`) quand le contexte de GFS est arrivé.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.appearance = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const THEME_KEY = 'gristbi_theme';
  const PALETTE_KEY = 'gristbi_palette';
  const THEMES = Object.freeze(['system', 'light', 'dark']);
  const PALETTES = Object.freeze(['factory', 'grist']);

  // Une valeur gardée qui n'est pas l'une de la liste (ancienne version, clé vidée, valeur hostile) vaut le réglage d'origine.
  const normalizeTheme = (value) => (typeof value === 'string' && THEMES.indexOf(value) !== -1 ? value : 'system');
  const normalizePalette = (value) => (typeof value === 'string' && PALETTES.indexOf(value) !== -1 ? value : 'factory');

  // `create({ root, port, hosted })` -> le contrôleur de la page. `hosted` : () => booléen (GFS héberge le widget).
  function create(options) {
    const opts = options || {};
    const doc = opts.root;
    let port = opts.port || null;
    const hosted = typeof opts.hosted === 'function' ? opts.hosted : () => false;
    const state = { theme: 'system', palette: 'factory' };

    function read(key) {
      try {
        const value = port ? port.get(key) : null;
        return typeof value === 'string' ? value : null;
      } catch (e) { return null; }
    }
    function write(key, value) {
      try { return !!(port && port.set(key, value)); } catch (e) { return false; }
    }
    const attr = (name) => { try { return doc && doc.getAttribute(name); } catch (e) { return null; } };

    // Pourquoi le choix des couleurs est sans effet : 'gfs', 'style' (l'id du style est celui de `data-dash-style`), ou '' (il vaut).
    function lock() {
      let isHosted = false;
      try { isHosted = !!hosted(); } catch (e) { isHosted = false; }
      if (isHosted) return 'gfs';
      return attr('data-dash-style') ? 'style' : '';
    }

    // Pose les deux attributs d'après les choix en mémoire. Idempotent : sans effet quand rien ne change.
    function apply() {
      if (!doc) return;
      if (state.theme === 'system') { if (attr('data-theme') !== null) doc.removeAttribute('data-theme'); }
      else if (attr('data-theme') !== state.theme) doc.setAttribute('data-theme', state.theme);
      const on = state.palette === 'grist' && lock() === '';
      if (on) { if (attr('data-palette') !== 'grist') doc.setAttribute('data-palette', 'grist'); }
      else if (attr('data-palette') !== null) doc.removeAttribute('data-palette');
    }

    // Relit les deux choix dans le port courant, puis les applique.
    function load() {
      state.theme = normalizeTheme(read(THEME_KEY));
      state.palette = normalizePalette(read(PALETTE_KEY));
      apply();
      return { theme: state.theme, palette: state.palette };
    }

    // Rend le booléen du port : faux = le choix s'applique mais ne survivra pas au rechargement (stockage refusé ou pas encore prêt).
    function setTheme(value) {
      state.theme = normalizeTheme(value);
      apply();
      return write(THEME_KEY, state.theme === 'system' ? null : state.theme);
    }
    function setPalette(value) {
      state.palette = normalizePalette(value);
      apply();
      return write(PALETTE_KEY, state.palette === 'factory' ? null : state.palette);
    }

    return {
      load,
      apply,
      lock,
      setTheme,
      setPalette,
      theme: () => state.theme,
      palette: () => state.palette,
      // Le style de tableau de bord qui verrouille les couleurs (« editorial »…), '' sinon.
      lockingStyle: () => (lock() === 'style' ? String(attr('data-dash-style') || '') : ''),
      // js/main.js : le port du kit (GFS ou navigateur) remplace celui du navigateur quand le lien est prêt ; les choix sont relus.
      usePort(next) { port = next || null; return load(); },
    };
  }

  const api = { THEME_KEY, PALETTE_KEY, THEMES, PALETTES, normalizeTheme, normalizePalette, create, ctl: null };

  // Dans un navigateur : le contrôleur de la page, démarré tout de suite (en-tête d'index.html), sur le stockage du navigateur.
  if (typeof document !== 'undefined' && document.documentElement) {
    const browserPort = {
      get(key) { try { return localStorage.getItem(key); } catch (e) { return null; } },
      set(key, value) {
        try {
          if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, value);
          return true;
        } catch (e) { return false; }
      },
    };
    // `gfs=<n>` dans l'adresse du cadre = hébergé par GFS (même règle que kit/js/host.js) : connu AVANT que le lien du kit soit chargé,
    // donc les couleurs « Grist » ne passent jamais, même un instant, sous l'ambiance de GFS.
    const hostedHint = () => {
      try { return /[?&]gfs=\d/.test(String(location.search)); } catch (e) { return false; }
    };
    api.hostedHint = hostedHint;
    api.browserPort = browserPort;
    api.ctl = create({ root: document.documentElement, port: browserPort, hosted: hostedHint });
    api.ctl.load();
  }

  return api;
});
