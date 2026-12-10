/*
 * Ce que les essais des suggestions (`test-advice*.js`) recopiaient d'un fichier à l'autre (lot 5 de la bêta, A-DUP-01) : le corpus
 * et ses accesseurs, `suggest`, les recalculs indépendants (quantile, Pearson), le contrôle « chaque clé citée existe en français ET
 * en anglais et se résout », celui des miniatures (valeurs dans [0 ; 1]) et celui du déterminisme.
 * Aucune dépendance autre que le corpus ; jamais chargé par `index.html`.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const corpus = require('./advice-corpus.js');

/** Le corpus et ses accesseurs pour un module `advice` donné. */
function setup(advice) {
  const tables = corpus.build();
  const table = (name) => tables.find((t) => t.name === name);
  const prep = (t) => { advice.setColumnInfo(t.info || {}); return t; };
  const suggest = (rowsOrTable, opts) => {
    const t = Array.isArray(rowsOrTable) ? { rows: rowsOrTable, info: {} } : rowsOrTable;
    advice.setColumnInfo(t.info || {});
    return advice.suggestTiles(t.rows, undefined, Object.assign({ limit: 40, lang: 'fr', columnInfo: t.info || {} }, opts || {}));
  };
  return { tables, table, prep, suggest, bigTable: corpus.sortedBigTable };
}

const quantile = (xs, q) => { const s = xs.slice().sort((a, b) => a - b); const pos = (s.length - 1) * q; const lo = Math.floor(pos); const hi = Math.ceil(pos); return s[lo] + (s[hi] - s[lo]) * (pos - lo); };

const pearson = (xs, ys) => {
  const n = xs.length; const mx = xs.reduce((a, b) => a + b, 0) / n; const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0; let sxx = 0; let syy = 0;
  for (let i = 0; i < n; i++) { sxy += (xs[i] - mx) * (ys[i] - my); sxx += (xs[i] - mx) ** 2; syy += (ys[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
};

/**
 * Chaque clé `advice.insight|reason|title.*` citée par les fichiers existe en français ET en anglais et se résout (aucune variable
 * orpheline) ; chaque `tileTitle.*` cité existe ; chaque intention nommée a sa clé dans les deux langues.
 * @param {{ files: string[], minKeys: number, vars: object, intents: string[], i18n: object, advice: object }} spec
 */
function assertCitedKeysTranslated(spec) {
  const { i18n, advice } = spec;
  const source = spec.files.map((f) => fs.readFileSync(path.join(__dirname, '..', '..', 'js', f), 'utf8')).join('\n');
  const keys = new Set((source.match(/'advice\.(insight|reason|title)\.[A-Za-z]+'/g) || []).map((k) => k.slice(1, -1)));
  assert.ok(keys.size >= spec.minKeys, `${keys.size} clés citées par ${spec.files.join(' + ')}`);
  keys.forEach((key) => {
    assert.ok(i18n.STRINGS[key] && i18n.STRINGS[key].fr && i18n.STRINGS[key].en, `traduction fr ET en : ${key}`);
    ['fr', 'en'].forEach((lang) => { i18n.setLang(lang); const text = i18n.t(key, spec.vars); assert.ok(!/[{}]/.test(text), `${key} (${lang}) : variable non résolue dans « ${text} »`); });
  });
  i18n.setLang('fr');
  (source.match(/'tileTitle\.[A-Za-z]+'/g) || []).forEach((k) => assert.ok(i18n.STRINGS[k.slice(1, -1)], `titre de tuile : ${k}`));
  spec.intents.forEach((intent) => {
    assert.strictEqual(advice.INTENT_KEYS[intent], 'advice.intent.' + intent);
    assert.ok(i18n.STRINGS['advice.intent.' + intent].fr && i18n.STRINGS['advice.intent.' + intent].en);
  });
  return keys;
}

/** Toutes les valeurs numériques d'une miniature sont finies et dans le cadre [0 ; 1]. */
function assertPreviewUnit(pv, kind) {
  const numbers = [];
  (function walk(v) { if (typeof v === 'number') numbers.push(v); else if (v && typeof v === 'object') Object.keys(v).forEach((key) => walk(v[key])); })(pv);
  assert.ok(numbers.length > 0, `${kind} : des valeurs à dessiner`);
  numbers.forEach((n) => assert.ok(Number.isFinite(n) && n >= -1e-9 && n <= 1 + 1e-9, `${kind} : valeur hors de [0 ; 1] : ${n}`));
}

/** Deux appels de `suggest` sur la même table rendent la même liste. */
function assertDeterministic(suggest, t) {
  const signature = () => suggest(t).map((s) => s.type + s.tileData.dimension + s.score).join('|');
  assert.strictEqual(signature(), signature(), 'déterministe');
}

/** Chaque nombre de `facts` d'une suggestion est fini. */
function assertFactsFinite(s, t) {
  if (s.facts) Object.keys(s.facts).forEach((key) => { if (typeof s.facts[key] === 'number') assert.ok(Number.isFinite(s.facts[key]), `${t.name} / ${s.type} : ${key} fini`); });
}

/**
 * Un fichier de types suggérés reste propre : aucun import circulaire de `advice.js` ni de `advice-types.js`, aucun accès au
 * navigateur ni horloge, aucun texte lisible en dur (que des clés i18n), moins de 600 lignes.
 */
function assertTypeFilePure(file) {
  const source = fs.readFileSync(path.join(__dirname, '..', '..', 'js', file), 'utf8');
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.ok(!/require\(['"]\.\/advice\.js['"]\)/.test(code) && !/require\(['"]\.\/advice-types\.js['"]\)/.test(code) && !/GristBI\.advice\b(?!Types|Insights)/.test(code), `${file} : pas d'import circulaire`);
  ['document', 'window', 'localStorage', 'fetch(', 'eval(', 'Function(', 'Math.random', 'Date.now', 'new Date'].forEach((w) => assert.ok(!code.includes(w), `${file} : jamais ${w}`));
  const strings = (code.match(/'[^'\n]*'/g) || []).map((x) => x.slice(1, -1)).filter((x) => /[A-Za-zÀ-ÿ]{4,} [A-Za-zÀ-ÿ]{3,}/.test(x));
  assert.deepStrictEqual(strings.filter((x) => !/^(advice|tileTitle)\./.test(x) && !/^[a-z-]+$/.test(x)), [], `${file} : aucun texte lisible en dur, que des clés i18n`);
  assert.ok(source.split('\n').length < 600, `${file} : moins de 600 lignes`);
}

module.exports = { setup, quantile, pearson, assertCitedKeysTranslated, assertPreviewUnit, assertDeterministic, assertFactsFinite, assertTypeFilePure };
