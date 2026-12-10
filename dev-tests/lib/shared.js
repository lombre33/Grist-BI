/*
 * Ce que les essais Node de `dev-tests/` recopiaient d'un fichier à l'autre (lot 5 de la bêta, A-DUP-01) : le compteur de
 * vérifications (`ok`/`eq`/`same`), le chargement d'un module du dépôt avec un texte éventuellement modifié, le contrôle
 * « ce fichier est pur » (ni DOM, ni Grist, ni horloge, ni texte en dur) et la recherche d'identifiants dans `index.html`
 * et dans le harnais. Aucune dépendance, Node seulement ; jamais chargé par `index.html`.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const Module = require('module');
const vm = require('vm');
const { readI18n, readApi } = require('./helpers.js');

const ROOT = path.join(__dirname, '..', '..');
const readJs = (file) => fs.readFileSync(path.join(ROOT, 'js', file), 'utf8');

/**
 * Le compteur de vérifications d'un essai. `normalize` (facultatif) passe les deux côtés d'un `eq` avant de les comparer :
 * les objets d'un contexte vm n'ont pas le prototype d'ici (voir `plain` dans `helpers.js`).
 * @returns {{ ok: Function, eq: Function, same: Function, tick: Function, count: number }}
 */
function createChecks(options) {
  const normalize = (options && options.normalize) || ((value) => value);
  const state = { count: 0 };
  return {
    ok(cond, msg) { state.count += 1; assert.ok(cond, msg); },
    eq(a, b, msg) { state.count += 1; assert.deepStrictEqual(normalize(a), normalize(b), msg); },
    same(a, b, msg) { state.count += 1; assert.strictEqual(a, b, msg); },
    tick() { state.count += 1; },
    get count() { return state.count; },
  };
}

/** Charge un module du dépôt (UMD) avec un texte éventuellement modifié : `require` y reste relatif au fichier (data.js lit data-tiles.js). */
function loadModule(file, transform) {
  const full = path.join(ROOT, 'js', file);
  const text = fs.readFileSync(full, 'utf8');
  const m = new Module(full, null);
  m.filename = full;
  m.paths = Module._nodeModulePaths(path.dirname(full));
  m._compile(transform ? transform(text) : text, full);
  return m.exports;
}

/**
 * Charge `file` (un module de js/) avec UNE de ses suites remplacée par une version fautive : `replaced` prend la place de l'original dans le cache de
 * `require`, le temps que `file` le lise, puis l'original revient. Sans `transform`, charge simplement `file`.
 */
function loadWithReplaced(file, replaced, transform) {
  const replacedPath = path.join(ROOT, 'js', replaced);
  const saved = require.cache[replacedPath];
  if (transform) {
    const mutated = new Module(replacedPath, null);
    mutated.filename = replacedPath;
    mutated.paths = Module._nodeModulePaths(path.dirname(replacedPath));
    mutated._compile(transform(fs.readFileSync(replacedPath, 'utf8')), replacedPath);
    mutated.loaded = true;
    require.cache[replacedPath] = mutated;
  }
  try { return loadModule(file); } finally {
    if (transform) { if (saved) require.cache[replacedPath] = saved; else delete require.cache[replacedPath]; }
  }
}

/** Le code d'un fichier sans ses commentaires (bloc, ligne entière, fin de ligne). */
const codeOf = (source) => source.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !/^\s*\/\//.test(l)).map((l) => l.replace(/\s\/\/.*$/, '')).join('\n');

const IMPURE = ['document', 'window', 'grist.', 'localStorage', 'Date.now', 'new Date', 'Math.random', 'eval(', 'new Function', 'innerHTML', 'fetch('];

/**
 * Un fichier de `js/` qui doit rester pur : ni DOM, ni Grist, ni horloge ou hasard, ni `eval`, aucune lettre accentuée hors des
 * commentaires (pas de texte en dur : tout passe par une clé i18n), 600 lignes au plus.
 * @param {string} file chemin sous `js/`
 * @param {{ label?: string, accents?: boolean, also?: string[] }} [options] `accents: false` ne contrôle pas les lettres accentuées ; `also` ajoute des mots interdits
 * @returns {{ source: string, code: string }} le texte du fichier et son code sans commentaires
 */
function assertPureFile(file, options) {
  const opts = options || {};
  const source = readJs(file);
  const code = codeOf(source);
  IMPURE.concat(opts.also || []).forEach((bad) => assert.ok(code.indexOf(bad) === -1, `${opts.label || file} est pur : « ${bad} »`));
  if (opts.accents !== false) assert.ok(!/[àâçéèêëîïôûùü]/i.test(code), 'aucune lettre accentuée hors des commentaires : pas de texte en dur');
  assert.ok(source.split('\n').length <= 600, 'au plus 600 lignes');
  return { source, code };
}

/** `index.html` et le harnais, lus une fois. */
function readPages() {
  return {
    html: fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8'),
    harness: fs.readFileSync(path.join(ROOT, 'dev-tests', 'harness.html'), 'utf8'),
  };
}

/** Chaque identifiant est posé dans `index.html` ET dans le harnais. */
function assertIdsInPages(ids) {
  const { html, harness } = readPages();
  ids.forEach((id) => {
    assert.ok(html.indexOf(`id="${id}"`) !== -1, `index.html : #${id}`);
    assert.ok(harness.indexOf(`id="${id}"`) !== -1, `harness.html : #${id}`);
  });
}

/** Ces scripts de `js/` sont tous chargés, dans cet ordre, par `index.html` ET par le harnais. */
function assertScriptOrder(names, message) {
  const { html, harness } = readPages();
  [[html, ''], [harness, '../']].forEach(([text, prefix]) => {
    const at = names.map((n) => text.indexOf(`<script src="${prefix}js/${n}"></script>`));
    assert.ok(at[0] > 0 && at.every((pos, i) => i === 0 || pos > at[i - 1]), message || names.join(', puis '));
  });
}

/**
 * Les versions fautives d'un module de `js/` : chacune remplace `from` par `to` dans son texte, le module ainsi faussé est confié aux
 * vérifications de l'essai (`runChecks`) et DOIT les faire échouer. Rend le nombre de versions fautives vues.
 * @param {string} file chemin sous `js/`
 * @param {Array<[string, string, string]>} mutants `[libellé, texte à remplacer, remplacement]`
 * @param {(mod: object) => void} runChecks
 * @param {(transform: (src: string) => string) => object} [load] comment charger la version fautive (par défaut `loadModule(file, transform)`)
 */
function runMutants(file, mutants, runChecks, load) {
  const source = readJs(file);
  const loadMutated = load || ((transform) => loadModule(file, transform));
  let seen = 0;
  mutants.forEach(([label, from, to]) => {
    assert.ok(source.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/${file}`);
    let caught = false;
    try { runChecks(loadMutated((src) => src.replace(from, to))); } catch (e) { caught = true; }
    assert.ok(caught, `version fautive non vue : ${label}`);
    seen += 1;
  });
  return seen;
}

/** Le résumé d'une liste de lignes, écrit autrement que js/data-joins.js (filtres et réductions) : l'oracle de chaque case des essais de résumés. */
function summaryOracle(mine, fn, column) {
  if (fn === 'COUNT') return mine.length;
  const numbers = mine.map((c) => c[column]).filter((v) => typeof v === 'number' && Number.isFinite(v));
  const dates = mine.map((c) => c[column]).filter((v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)).sort();
  if (fn === 'SUM') return numbers.reduce((s, v) => s + v, 0);
  if (fn === 'AVERAGE') return numbers.length ? numbers.reduce((s, v) => s + v, 0) / numbers.length : null;
  if (fn === 'MIN') return numbers.length ? Math.min(...numbers) : (dates.length ? dates[0] : null);
  if (fn === 'MAX') return numbers.length ? Math.max(...numbers) : (dates.length ? dates[dates.length - 1] : null);
  return undefined;
}

const COLUMN_DEFAULTS = { Int: 0, Text: '' };

/**
 * Des tables en mémoire pour un faux `grist.docApi` : `addTable(nom, colonnes, lignes)` crée la table (une ligne reçoit la valeur par défaut du type pour une cellule absente).
 * @param {object} [types] si donné, y est noté le type de chaque colonne de chaque table
 */
function memoryTables(types) {
  const tables = {};
  const addTable = (name, cols, rows) => {
    tables[name] = { id: [] };
    if (types) types[name] = {};
    cols.forEach((c) => { tables[name][c.id] = []; if (types) types[name][c.id] = c.type; });
    (rows || []).forEach((row) => {
      tables[name].id.push(tables[name].id.length + 1);
      cols.forEach((c) => tables[name][c.id].push(row[c.id] !== undefined ? row[c.id] : COLUMN_DEFAULTS[c.type]));
    });
  };
  return { tables, addTable };
}

/**
 * Le vrai `js/grist-api.js` (ou une version fautive de son texte) dans un contexte vm, branché sur un faux `grist`.
 * @param {{ grist: object, source?: string, console?: object }} spec
 */
function loadApiInVm(spec) {
  const sandbox = { console: spec.console || { error() {}, log() {}, warn() {} }, setTimeout: (fn) => { fn(); return 0; } };
  sandbox.window = sandbox;
  sandbox.GristBI = { data: require('../../js/data.js'), i18n: require('../../js/i18n.js'), state: require('../../js/state.js') };
  vm.runInNewContext(readJs('config-names.js'), sandbox);
  sandbox.grist = spec.grist;
  vm.runInNewContext(spec.source || readApi(), sandbox);
  return sandbox.GristBI.api;
}

/** Un module UMD de `js/` évalué (texte éventuellement faussé) dans un contexte vm vierge : ce qu'il exporte. */
function loadInVm(source, filename) {
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(source, sandbox, { filename });
  return sandbox.module.exports;
}

/** Chaque sélecteur est écrit dans `css/style.css`. */
function assertCssSelectors(selectors) {
  const css = fs.readFileSync(path.join(ROOT, 'css', 'style.css'), 'utf8');
  selectors.forEach((sel) => assert.ok(css.indexOf(sel) !== -1, `style.css : ${sel}`));
}

/**
 * Les contrôles d'un essai « module faussé » : `eq`/`ok` ne lèvent rien, ils notent le défaut dans `bad` (vide = tout va bien), de sorte
 * qu'une version fautive soit VUE (au moins un défaut) au lieu d'arrêter l'essai.
 * @param {(value: any) => string} stringify
 */
function collectDefects(stringify) {
  const bad = [];
  const eq = (label, got, want) => { if (stringify(got) !== stringify(want)) bad.push(label + ' : ' + stringify(got) + ', attendu ' + stringify(want)); };
  const ok = (label, cond) => { if (!cond) bad.push(label); };
  return { bad, eq, ok };
}

/** Chaque clé i18n citée porte `{table}` dans sa phrase française ET dans l'anglaise (`ok` : le compteur de l'essai). */
function assertNamesTable(keys, ok) {
  const source = readI18n();
  keys.forEach((k) => {
    const entry = new RegExp(`'${k.replace(/\./g, '\\.')}': \\{ fr: '([^']+)', en: '([^']+)' \\}`).exec(source);
    ok(entry && entry[1].indexOf('{table}') !== -1 && entry[2].indexOf('{table}') !== -1, `${k} : fr et en nomment la table`);
  });
}

/** Le fichier de l'interface lie tardivement `name` : `const { …, name, … } = parts.late(…, 'name', …)` (`js/main-core.js:parts.late`). */
const lateBound = (source, name) => new RegExp(`const \\{[^}]*\\b${name}\\b[^}]*\\} = parts\\.late\\([^)]*'${name}'`).test(source);

module.exports = { lateBound, assert, fs, path, vm, createChecks, collectDefects, loadInVm, assertCssSelectors, COLUMN_DEFAULTS, memoryTables, loadApiInVm, assertNamesTable, runMutants, summaryOracle, loadInVm, loadModule, loadWithReplaced, codeOf, assertPureFile, assertIdsInPages, assertScriptOrder, readPages, readJs };
