/*
 * Traduction FR/EN de l'interface, attribut `data-i18n` (voir index.html/harness.html) résolu par
 * ce module — même mécanisme que `lombre33/publipostageGrist` (`js/i18n.js`), demandé par le
 * cadrage d'identité Grist Factory (`planning/identite-ui-ux-grist-factory.md` : "Chaque chaîne
 * d'interface visible passe par un attribut data-i18n... résolu par un module i18n dédié").
 *
 * Chargé en TOUT PREMIER (avant data.js/combobox.js/.../main.js, voir index.html) pour que les
 * autres scripts lisent GristBI.i18n.t()/getLang() comme un global déjà prêt, même schéma de
 * dépendance implicite par ordre de <script> que le reste de ce projet.
 *
 * UMD comme js/data.js (testable sous Node, dev-tests/test-data.js) : `t`/`getLang`/`setLang`
 * fonctionnent sans DOM ni localStorage (repli silencieux), seul `applyTranslations()` a besoin
 * d'un vrai `document`.
 *
 * MAINTENANCE : chaque entrée porte fr ET en côte à côte dans le même objet littéral. `t()`
 * avertit en console (jamais un échec silencieux) si une traduction 'en' manque. Le dictionnaire
 * lui-même vit dans js/i18n-strings-app.js, js/i18n-strings-panels.js et js/i18n-strings-advice.js
 * (coupé le 10/12/2026, audit `gwaudit` A-TAILLE-01) ; ce fichier-ci est le moteur : langue,
 * pluriel, variables, attributs `data-i18n-*`.
 *
 * Périmètre délibéré : seule la CHROME de l'interface (libellés, boutons, messages, badges,
 * infobulles) passe par ce module. Le CONTENU généré (noms de colonnes du jeu de données, titres
 * de tuile auto-composés à partir de ces noms comme "Montant par Région", en-têtes de feuille
 * Excel dans js/data.js) reste tel quel — js/data.js reste volontairement sans dépendance au DOM
 * ni à ce module (voir son en-tête), pour rester pur et testable sous Node ; l'étendre à l'i18n
 * serait un chantier à part, pas cette petite fondation. Voir HYPOTHESES.md.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.i18n = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // La marque blanche (js/marque-blanche.js, chargé dans l'en-tête d'index.html) : met les noms de la suite dans les phrases.
  // Sous Node, une marque sans paramètre (essais : `useBrand` en pose une autre).
  let brand = null;
  if (typeof module === 'object' && module.exports) brand = require('./marque-blanche.js').create({ search: '' });
  else if (typeof self !== 'undefined' && self.GristBI && self.GristBI.marque) brand = self.GristBI.marque;

  // Le dictionnaire, coupé en trois fichiers (A-TAILLE-01, 10/12/2026) chargés AVANT celui-ci : sous
  // Node par `require`, dans un navigateur par `GristBI.i18nStrings` (voir index.html). Une clé n'est
  // définie que dans UN fichier (`dev-tests/test-data.js` le vérifie) ; l'ordre ci-dessous est celui
  // du dictionnaire d'origine.
  const STRINGS = typeof module === 'object' && module.exports
    ? Object.assign({}, require('./i18n-strings-app.js'), require('./i18n-strings-panels.js'), require('./i18n-strings-advice.js'))
    : (typeof GristBI !== 'undefined' && GristBI.i18nStrings) || {};

  // Repli français si `localStorage` lève (consigne GFS 007, point 1) : dans le sous-cadre isolé
  // d'un hébergeur comme GFS (sandbox sans allow-same-origin), lire `localStorage` — y compris via
  // `typeof` — lève une exception, elle n'est jamais simplement absente comme sous Node. Le `try`
  // doit donc envelopper le `typeof` lui-même, pas seulement l'accès qui le suit.
  let lang = 'fr';
  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem('gristbi_lang') === 'en') lang = 'en';
  } catch (e) { /* stockage indisponible (cadre isolé compris) - repli français */ }

  // Pluriel sans parenthèses, même syntaxe que publipostageGrist (`js/i18n.js`) : `{n|forme au
  // singulier|forme au pluriel}` prend l'une ou l'autre selon la règle de pluriel RÉELLE de la
  // langue active (Intl.PluralRules — en français 0 ET 1 sont au singulier, en anglais seul 1),
  // pas juste "n === 1". Traité AVANT les variables simples pour qu'une valeur de variable ne soit
  // jamais lue comme un pluriel.
  const pluralRules = {};
  function expandPlurals(s, vars) {
    let out = '';
    let i = 0;
    while (i < s.length) {
      const open = s.indexOf('{', i);
      if (open < 0) return out + s.slice(i);
      out += s.slice(i, open);
      const head = /^\{(\w+)\|/.exec(s.slice(open));
      if (!head || !vars || !(head[1] in vars)) { out += '{'; i = open + 1; continue; }
      let depth = 0;
      let split = -1;
      let close = -1;
      for (let j = open; j < s.length && close < 0; j++) {
        if (s[j] === '{') depth++;
        else if (s[j] === '}') { if (--depth === 0) close = j; }
        else if (s[j] === '|' && depth === 1 && j >= open + head[0].length && split < 0) split = j;
      }
      if (close < 0 || split < 0) { out += '{'; i = open + 1; continue; }
      const rules = pluralRules[lang] || (pluralRules[lang] = new Intl.PluralRules(lang));
      const chosen = rules.select(Number(vars[head[1]])) === 'one' ? s.slice(open + head[0].length, split) : s.slice(split + 1, close);
      out += expandPlurals(chosen, vars);
      i = close + 1;
    }
    return out;
  }

  function translate(key, vars) {
    const entry = STRINGS[key];
    if (!entry) { console.warn('[GristBI.i18n] clé inconnue :', key); return key; }
    if (!entry[lang]) console.warn('[GristBI.i18n] traduction "' + lang + '" manquante pour "' + key + '" (repli FR).');
    // Marque blanche : la clé `<clé>.blanche`, si elle existe, remplace le texte (le nom d'un thème, une phrase qui ne se dit plus sans le nom).
    const white = brand && brand.on ? STRINGS[key + '.blanche'] : null;
    let s = (white && (white[lang] || white.fr)) || entry[lang] || entry.fr;
    // Les noms de la suite d'abord (`{nom.gfs}`, `{nom.suite}`, `{nom.marque}`, `{nom.site}`), AVANT les variables : une valeur saisie
    // qui s'écrirait `{nom.gfs}` ne devient jamais un nom (même ordre que `I18n.t` du kit).
    if (brand) s = brand.fill(s, lang);
    if (vars) {
      s = expandPlurals(s, vars);
      Object.keys(vars).forEach((k) => { s = s.split('{' + k + '}').join(vars[k]); });
    }
    return s;
  }

  // Titre d'affichage d'une tuile : si elle porte la clé de traduction de son titre auto-composé
  // (`titleKey`/`titleVars`, posés par js/main.js à la création/modification), le titre suit la
  // langue de l'interface ; sinon (tuile antérieure à ce champ, import Power BI, titre saisi à la
  // main) le texte stocké (`title`) tel quel. Jamais utilisé pour nommer une feuille d'export
  // (js/data.js reste pur, sans dépendance à ce module) : ces exports gardent `tile.title`.
  function tileTitle(tile) {
    if (tile && tile.titleKey && STRINGS[tile.titleKey]) return translate(tile.titleKey, tile.titleVars);
    return (tile && tile.title) || '';
  }

  function getLang() { return lang; }

  // Abonnés notifiés après chaque changement de langue — pour tout ce qu'aucun attribut
  // data-i18n-* ne peut porter parce que ça se compose à l'exécution selon un autre état que la
  // langue (ex. le libellé "Dimension" vs "Dimension (lignes)" selon le type de tuile choisi, ou
  // le texte du bouton "+ Ajouter"/"Modifier" selon le mode édition — voir js/main.js).
  const changeListeners = [];
  function onChange(fn) { if (typeof fn === 'function') changeListeners.push(fn); }

  function setLang(next) {
    lang = next === 'en' ? 'en' : 'fr';
    // Même garde que la lecture plus haut (consigne GFS 007, point 1) : le `typeof` doit être DANS
    // le `try`, pas seulement `setItem` - sinon il lève, lui aussi, dans un cadre isolé.
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem('gristbi_lang', lang);
    } catch (e) { /* stockage indisponible (cadre isolé compris) - la langue ne survivra pas au rechargement, sans plus de conséquence */ }
    if (typeof document !== 'undefined') document.documentElement.lang = lang;
    applyTranslations();
    changeListeners.forEach((fn) => { try { fn(lang); } catch (e) { console.warn('[GristBI.i18n] un abonné au changement de langue a levé une exception', e); } });
  }

  // Parcourt le DOM (ou un sous-arbre `root`) et applique les 5 variantes d'attribut de traduction
  // déclarative — le texte français d'origine reste en dur dans le HTML comme repli si ce fichier
  // n'a pas encore chargé. `data-i18n-html` (contrairement à Publipostage+) : nécessaire ici pour
  // le bandeau d'avertissement ECharts, dont la traduction contient un <code> imbriqué — seules des
  // valeurs de ce dictionnaire y passent, jamais une donnée utilisateur.
  function applyTranslations(root) {
    if (typeof document === 'undefined') return; // Node (tests) : pas de DOM à mettre à jour.
    const scope = root || document;
    scope.querySelectorAll('[data-i18n]').forEach((el) => { el.textContent = translate(el.getAttribute('data-i18n')); });
    scope.querySelectorAll('[data-i18n-html]').forEach((el) => { GristBI.safeHtml.setHtml(el, translate(el.getAttribute('data-i18n-html'))); });
    scope.querySelectorAll('[data-i18n-title]').forEach((el) => { el.setAttribute('title', translate(el.getAttribute('data-i18n-title'))); });
    scope.querySelectorAll('[data-i18n-aria]').forEach((el) => { el.setAttribute('aria-label', translate(el.getAttribute('data-i18n-aria'))); });
    scope.querySelectorAll('[data-i18n-placeholder]').forEach((el) => { el.setAttribute('placeholder', translate(el.getAttribute('data-i18n-placeholder'))); });
  }

  // Applique tout de suite (pas seulement lors d'un futur setLang) : ce script est placé après tout
  // le HTML du widget (les <script> sont en fin de <body>, voir index.html), donc le DOM à traduire
  // existe déjà — un utilisateur ayant déjà choisi EN voit l'anglais dès l'ouverture.
  if (typeof document !== 'undefined') document.documentElement.lang = lang;
  applyTranslations();

  // Pour les essais : la marque (ses noms, son état blanc ou non) dont `t()` se sert ; rend la précédente.
  function useBrand(next) { const before = brand; brand = next || null; return before; }

  return { t: translate, tileTitle, getLang, setLang, applyTranslations, onChange, STRINGS, useBrand };
});
