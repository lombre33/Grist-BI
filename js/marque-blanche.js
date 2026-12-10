/*
 * Marque blanche (consigne GFS 038, 10/12/2026) : quand l'adresse de CE widget porte `marque=0`, GFS
 * (ou la personne qui l'héberge) veut une app sans le nom Grist Factory — « tout disparaît, sauf la
 * licence, rien n'est mis à la place » — et une suite dont le nom se lit « Explorateur+ » (« Explorer+ »).
 * Sans le paramètre, rien ne change : ni un texte, ni un attribut.
 *
 * Ce fichier fait deux choses, avant tout dessin (chargé dans l'EN-TÊTE d'index.html, comme js/appearance.js) :
 *   1. pose `data-marque="blanche"` sur <html> : la feuille (css/style.css) cache aussitôt tout élément
 *      `data-sans-marque` (le logo, trois lignes des Crédits). Le kit (`Marque.start()`, kit/js/marque.js, appelé
 *      par js/main-core.js) les RETIRE ensuite de la page ; la règle de la feuille couvre l'intervalle, et le cas
 *      où le kit ne se charge pas (page ouverte en `file://`, dossier `kit/` absent) : la marque ne reparaît jamais.
 *   2. met à disposition les NOMS de la suite pour les phrases : une phrase n'écrit jamais « GFS » ni « Grist
 *      Factory Suite », elle écrit `{nom.gfs}`, `{nom.suite}`, `{nom.marque}` ou `{nom.site}`, et `fill(texte, langue)`
 *      met le nom (js/i18n.js l'appelle avant de remplir les autres variables, comme le fait `I18n.t` du kit).
 *      Renommer la suite = changer `NOMS` du kit (kit/js/noms.js), rien d'autre.
 *
 * Pourquoi une table de noms ICI alors que le kit a la sienne : js/i18n.js est un script classique chargé en
 * tout premier et traduit la page tout de suite, avant que le kit (un module ES, chargé après l'analyse de la
 * page) existe ; sans nom à cet instant on dessinerait « {nom.gfs} » en clair. La table ci-dessous est donc la
 * REPRISE exacte de celle du kit, et `adopt()` la remplace par celle du kit dès qu'il est chargé (js/main-core.js).
 * `dev-tests/test-marque-blanche.js` compare les deux, pour chaque texte, dans les deux langues, avec et sans la
 * marque blanche : un kit qui renomme la suite fait échouer l'essai tant que cette reprise n'a pas suivi.
 *
 * UMD comme js/data.js : testable sous Node (`create({ search })`), sans DOM ni Grist. Ne change JAMAIS un
 * identifiant (tables `GFS_*`, `gfs.json`, paramètre `gfs=`, `GfsLink`) : ce ne sont pas des noms que la personne lit.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    const api = factory();
    root.GristBI = root.GristBI || {};
    root.GristBI.marqueCore = api;
    root.GristBI.marque = api.create({
      search: typeof location !== 'undefined' ? location.search : '',
      doc: typeof document !== 'undefined' ? document : null
    });
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Reprise de kit/js/noms.js (NOMS et NOMS_MARQUE_BLANCHE) : les mêmes valeurs, comparées par l'essai.
  const NOMS = Object.freeze({ marque: 'Grist Factory', suite: 'Grist Factory Suite', gfs: 'GFS', site: 'grist-factory.fr' });
  const NOMS_MARQUE_BLANCHE = Object.freeze({
    fr: Object.freeze({ marque: '', suite: 'Explorateur+', gfs: 'Explorateur+', site: '' }),
    en: Object.freeze({ marque: '', suite: 'Explorer+', gfs: 'Explorer+', site: '' })
  });

  // « de {nom.gfs} » devient « d’Explorateur+ » en français quand le nom commence par une voyelle (« de », « que » et leurs
  // composés) ; avec « GFS » ou « Grist Factory », rien ne change. Mêmes expressions que kit/js/noms.js.
  const ELISION = /(^|[^\p{L}])([Dd]e|[Qq]ue|[Ll]orsque|[Pp]uisque|[Jj]usque|[Qq]uoique) \{nom\.(marque|suite|gfs|site)\}/gu;
  const VOWEL = /^[aeiouyàâäéèêëîïôöùûüœ]/i;
  const PLACEHOLDER = /\{nom\.(marque|suite|gfs|site)\}/g;

  // Marque blanche : le paramètre `marque` de l'adresse de la page vaut exactement « 0 » (comme kit/js/host.js:whiteLabel).
  function isWhite(search) {
    try { return new URLSearchParams(search || '').get('marque') === '0'; } catch (e) { return false; }
  }

  function namesFor(opts) {
    const o = opts || {};
    return o.whiteLabel ? NOMS_MARQUE_BLANCHE[o.lang === 'en' ? 'en' : 'fr'] : NOMS;
  }

  function fillNames(text, names, lang) {
    if (typeof text !== 'string' || !text.includes('{')) return text;
    const elide = lang !== 'en';
    const spaced = elide ? text.replace(ELISION, (all, before, word, name) => {
      const value = names[name];
      return VOWEL.test(value) ? before + word.slice(0, -1) + '’' + value : all;
    }) : text;
    return spaced.replace(PLACEHOLDER, (all, name) => names[name]);
  }

  // Une marque pour une adresse. `doc` : le document dont on pose `data-marque` (absent : sous Node).
  function create(opts) {
    const o = opts || {};
    const white = isWhite(o.search);
    let engine = { namesFor, fillNames };
    if (white && o.doc && o.doc.documentElement) o.doc.documentElement.setAttribute('data-marque', 'blanche');
    return {
      // Vrai quand la marque est retirée (l'adresse porte `marque=0`).
      on: white,
      // Les noms qui valent dans cette langue (ceux de la marque blanche, ou ceux de la suite).
      names(lang) { return engine.namesFor({ whiteLabel: white, lang: lang === 'en' ? 'en' : 'fr' }); },
      // Le texte `text` (pas encore rempli de ses variables) avec les noms mis. Sans accolade : tel quel.
      fill(text, lang) { return engine.fillNames(text, engine.namesFor({ whiteLabel: white, lang: lang === 'en' ? 'en' : 'fr' }), lang === 'en' ? 'en' : 'fr'); },
      // Le kit est chargé : ses noms et son remplissage remplacent la reprise (un seul endroit où renommer la suite).
      // Rend vrai quand le remplacement a eu lieu ; un objet qui n'a pas les deux fonctions est refusé.
      adopt(kit) {
        if (!kit || typeof kit.namesFor !== 'function' || typeof kit.fillNames !== 'function') return false;
        engine = { namesFor: kit.namesFor, fillNames: kit.fillNames };
        return true;
      }
    };
  }

  return { create, isWhite, namesFor, fillNames, NOMS, NOMS_MARQUE_BLANCHE };
});
