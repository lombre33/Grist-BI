/*
 * Les fichiers coupés pour l'audit `gwaudit` (A-TAILLE-01, lot 3 du plan bêta, 10/12/2026) — sans navigateur ni Grist. L'outil sanctionne tout fichier JS de plus de
 * 600 lignes de code (majeur au-delà de 1 200) ; ce que cet essai tient, pour que la prochaine modification ne le défasse pas sans rien dire :
 *   1. aucun fichier de `js/` ne dépasse 600 lignes de code (même règle de comptage que l'outil : ni lignes vides ni commentaires) ;
 *   2. chaque famille de fichiers que les essais lisent « bout à bout » (`readMain`, `readCharts`, `readApi`, `readI18n`, `readPanel`) est dans l'ordre exact où
 *      `index.html` et le harnais les chargent (sinon un essai lirait un autre code que celui qui tourne) ;
 *   3. le pont vers Grist (`js/grist-api.js` + `js/grist-api-comments.js` + `js/grist-api-host.js`) : le cœur seul n'expose que ses 18 fonctions et `GristBI.apiParts`,
 *      les trois ensemble exposent les 37 noms (36 d'avant la coupure + `readAttachmentsMeta`), chaque fichier dit clairement qu'il se charge après le cœur ;
 *   4. les fichiers de l'interface (`js/main-*.js`) : chaque liaison tardive `const { f } = parts.late('f')` (`parts.late`, posé par `js/main-core.js`) vise un nom que l'un des fichiers dépose
 *      dans `parts`, et aucune fonction n'est déposée par deux fichiers ;
 *   5. des fautes volontaires : le compteur voit un fichier trop long, l'ordre inversé et un fichier de moins sont refusés.
 * Lancer avec : node dev-tests/test-file-split.js
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { read, readApi, API_FILES, MAIN_FILES, CHARTS_FILES, I18N_FILES, ROOT } = require('./lib/helpers.js');

const LIMIT = 600;

// Le comptage de l'outil : lignes qui ne sont ni vides ni (début de) commentaire.
function codeLines(source) {
  let n = 0;
  let inBlock = false;
  for (const raw of source.split('\n')) {
    let line = raw.trim();
    if (inBlock) {
      const end = line.indexOf('*/');
      if (end < 0) continue;
      line = line.slice(end + 2).trim();
      inBlock = false;
    }
    while (line.startsWith('/*')) {
      const end = line.indexOf('*/');
      if (end < 0) { inBlock = true; line = ''; break; }
      line = line.slice(end + 2).trim();
    }
    if (line && !line.startsWith('//')) n++;
  }
  return n;
}

// Les fichiers JS du dépôt que l'outil compte : `js/` sans les bibliothèques embarquées (`js/vendor/`).
function jsFiles() {
  const out = [];
  (function walk(dir) {
    for (const name of fs.readdirSync(dir)) {
      const full = path.join(dir, name);
      if (fs.statSync(full).isDirectory()) { if (name !== 'vendor') walk(full); } else if (name.endsWith('.js')) out.push(full);
    }
  })(path.join(ROOT, 'js'));
  return out;
}

// Les fichiers trop longs d'un ensemble de sources `{ fichier: texte }`.
const tooLong = (sources) => Object.keys(sources).filter((f) => codeLines(sources[f]) > LIMIT);

// L'ordre des balises `<script src="…js/<fichier>">` d'une page, restreint à une liste de fichiers.
function scriptOrder(html, files) {
  const order = [];
  const re = /<script src="(?:\.\.\/)?js\/([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) if (files.includes(m[1])) order.push(m[1]);
  return order;
}

// ---- 0. le compteur lui-même -------------------------------------------------------------------------------------------------------------------------------
{
  const body = (n) => Array.from({ length: n }, (_, i) => `const a${i} = ${i};`).join('\n');
  const noise = '\n\n// un commentaire\n/* un bloc\n   sur deux lignes */\n   \n/** doc */ const x = 1;\n';
  assert.strictEqual(codeLines(body(5) + noise), 6, 'ni lignes vides ni commentaires, mais une ligne de code qui suit un bloc compte');
  assert.deepStrictEqual(tooLong({ 'ok.js': body(599) + noise, 'long.js': body(601) }), ['long.js'], '600 lignes de code passent, 601 non');
  console.log('OK compteur — lignes vides et commentaires ignorés, la limite est 600');
}

// ---- 1. aucun fichier de js/ au-dessus de la limite ------------------------------------------------------------------------------------------------------
const real = {};
for (const f of jsFiles()) real[path.relative(ROOT, f)] = fs.readFileSync(f, 'utf8');
{
  assert.deepStrictEqual(tooLong(real).map((f) => `${f} (${codeLines(real[f])})`), [], `aucun fichier de js/ ne dépasse ${LIMIT} lignes de code`);
  const biggest = Object.keys(real).map((f) => [codeLines(real[f]), f]).sort((a, b) => b[0] - a[0])[0];
  console.log(`OK taille — ${Object.keys(real).length} fichiers de js/, le plus long : ${biggest[1]} (${biggest[0]} lignes de code, limite ${LIMIT})`);
}

// ---- 2. les familles lues bout à bout suivent l'ordre de chargement --------------------------------------------------------------------------------------
const FAMILIES = {
  'API_FILES (readApi)': API_FILES,
  'MAIN_FILES (readMain)': MAIN_FILES,
  'CHARTS_FILES (readCharts)': CHARTS_FILES,
  'I18N_FILES (readI18n)': I18N_FILES,
  'panneau (readPanel)': ['main-panel.js', 'main-suggest.js']
};
const pages = { 'index.html': read('index.html'), 'dev-tests/harness.html': read('dev-tests/harness.html') };
{
  for (const [name, files] of Object.entries(FAMILIES)) {
    for (const [page, html] of Object.entries(pages)) {
      assert.deepStrictEqual(scriptOrder(html, files), files, `${page} charge ${name} dans l'ordre où les essais le lisent`);
    }
    files.forEach((f) => assert.ok(fs.existsSync(path.join(ROOT, 'js', f)), `${f} existe`));
  }
  // `js/main.js` est le dernier de sa famille, et le bootstrap ne vit que là.
  assert.strictEqual(MAIN_FILES[MAIN_FILES.length - 1], 'main.js', 'main.js est chargé en dernier (il lance render() et bootstrap())');
  console.log('OK ordre — les cinq familles de fichiers lues bout à bout sont dans l\'ordre de index.html et du harnais');
}

// ---- 3. le pont vers Grist, en trois fichiers --------------------------------------------------------------------------------------------------------------
const CORE_NAMES = ['afterNamesUpdate', 'blankConfig', 'configNamesStatus', 'createTableFromRows', 'isNameError', 'latestReportTableId',
  'listAvailableTables', 'loadConfig', 'loadConfigById', 'loadTable', 'mergeConfigNames', 'organizeInternalPages', 'readColumnFormats', 'readLinkSchema',
  'refColumnsForTable', 'refreshConfigNames', 'reportRowId', 'saveConfig'];
const OTHER_NAMES = ['addComment', 'addTextColumn', 'checkAttachmentAccess', 'commentsCarryReportId', 'currentViewDefault', 'documentOwnerProof', 'fetchRawTable',
  'getAttachmentBytes', 'getCurrentUserEmail', 'init', 'loadOrCreateComments', 'namesPort', 'onViewDefaultChange', 'readAttachmentsMeta', 'readDocumentSchema', 'readViewDefault',
  'safeAttachmentBase', 'writeColumnValues', 'writeViewDefault'];
const ALL_API_NAMES = CORE_NAMES.concat(OTHER_NAMES).sort();

function loadApi(files) {
  const sandbox = { console: { error() {}, log() {}, warn() {} }, setTimeout, URL };
  sandbox.window = sandbox;
  sandbox.GristBI = { configNames: require('../js/config-names.js'), data: require('../js/data.js'), state: require('../js/state.js') };
  vm.runInNewContext(files.join('\n'), sandbox);
  return sandbox.GristBI;
}
const apiSource = (f) => read('js', f);
{
  const core = loadApi([apiSource('grist-api.js')]);
  assert.deepStrictEqual(Object.keys(core.api).sort(), CORE_NAMES.slice().sort(), 'le cœur seul expose ses 18 fonctions');
  assert.ok(core.apiParts && ['CONFIG_TABLE', 'COMMENTS_TABLE', 'USER_PROBE_TABLE', 'tableExistsConfirmed', 'actualAddTableId', 'loadOrCreateTable', 'organizeInternalPages', 'probeConfigTable', 'readColumnMeta', 'forgetTableList'].every((k) => k in core.apiParts), 'le cœur dépose ce que les deux autres fichiers reprennent');
  const all = loadApi(API_FILES.map(apiSource));
  assert.deepStrictEqual(Object.keys(all.api).sort(), ALL_API_NAMES, 'les trois fichiers ensemble exposent les 37 noms (les 36 d\'avant la coupure et la lecture des pièces jointes)');
  assert.strictEqual(ALL_API_NAMES.length, 37);
  Object.values(all.api).forEach((v) => assert.ok(typeof v === 'function', 'chaque nom de l\'API est une fonction'));
  // Le cœur est le seul à poser `GristBI.api = …` : les deux autres l'AJOUTENT, sans le remplacer.
  assert.ok(!/GristBI\.api\s*=[^=]/.test(apiSource('grist-api-comments.js')) && !/GristBI\.api\s*=[^=]/.test(apiSource('grist-api-host.js')), 'les deux fichiers voisins ajoutent à GristBI.api, ils ne le remplacent pas');
  // Chacun dit qu'il se charge après le cœur, au lieu de planter plus loin sur un nom indéfini.
  for (const f of ['grist-api-comments.js', 'grist-api-host.js']) {
    assert.throws(() => loadApi([apiSource(f)]), /se charge après js\/grist-api\.js/, `${f} sans le cœur dit pourquoi il refuse`);
  }
  console.log('OK pont Grist — le cœur seul : 18 fonctions et ses internes ; les trois : les 37 noms, une fonction chacun ; chaque voisin refuse de se charger sans le cœur');
}

// ---- 4. les fichiers de l'interface : liaisons tardives et dépôts ---------------------------------------------------------------------------------------------
{
  const sources = {};
  for (const f of MAIN_FILES) sources[f] = read('js', f);
  const deposits = {};
  const lateBound = {};
  for (const f of MAIN_FILES) {
    const code = sources[f];
    for (const m of code.matchAll(/Object\.assign\(parts, \{([^}]*)\}\)/g)) {
      for (const name of m[1].split(',').map((x) => x.trim()).filter(Boolean)) {
        assert.ok(/^[A-Za-z_$][\w$]*$/.test(name), `${f} : dépôt mal formé (${name})`);
        (deposits[name] = deposits[name] || []).push(f);
      }
    }
    lateBound[f] = [];
    for (const m of code.matchAll(/const \{([^}]*)\} = parts\.late\(([^)]*)\);/g)) {
      const bound = m[1].split(',').map((x) => x.trim()).filter(Boolean);
      const asked = [...m[2].matchAll(/'(\w+)'/g)].map((x) => x[1]);
      assert.deepStrictEqual(bound, asked, `${f} : les noms liés tardivement et ceux demandés à parts.late sont les mêmes, dans le même ordre`);
      lateBound[f].push(...bound);
    }
  }
  // `parts.late` : posé UNE fois par js/main-core.js (le premier fichier chargé), appelé par tous les autres.
  assert.ok(/parts\.late = \(\.\.\.names\) => Object\.fromEntries\(names\.map\(\(name\) => \[name, \(\.\.\.args\) => parts\[name\]\(\.\.\.args\)\]\)\);/.test(sources['main-core.js']), 'main-core.js pose parts.late');
  assert.ok(!MAIN_FILES.some((f) => /\(\.\.\.args\) => parts\.\w+\(\.\.\.args\)/.test(sources[f])), 'plus aucune liaison tardive écrite à la main (doublon de code : A-DUP-01)');
  const twice = Object.keys(deposits).filter((n) => deposits[n].length > 1);
  assert.deepStrictEqual(twice, [], 'aucun nom n\'est déposé par deux fichiers');
  for (const [f, names] of Object.entries(lateBound)) {
    for (const n of names) assert.ok(deposits[n], `${f} : la liaison tardive ${n} vise un nom que personne ne dépose dans parts`);
  }
  // Une liaison tardive vers un nom que le même fichier dépose serait inutile (et cache un doublon de définition).
  for (const [f, names] of Object.entries(lateBound)) {
    for (const n of names) assert.ok(!(deposits[n] || []).includes(f), `${f} : ${n} est déposé ici ET lié tardivement`);
  }
  // Le fichier des suggestions dépose ce que le panneau lie tardivement, et seulement dans le sens panneau -> suggestions.
  const panelLate = lateBound['main-panel.js'].filter((n) => (deposits[n] || []).includes('main-suggest.js'));
  assert.deepStrictEqual(panelLate.sort(), ['hideColumnResults', 'hideCompletion', 'hideJoin', 'hidePages', 'loadColumnTables', 'renderColumnHelper', 'renderCompletion', 'renderJoin', 'renderPages', 'resetColumnTable'], 'le panneau lie tardivement les dix fonctions que main-suggest.js dépose');
  assert.ok(deposits.welcomeOtherTables && deposits.welcomeOtherTables[0] === 'main-suggest.js', 'welcomeOtherTables (l\'accueil) vient de main-suggest.js');
  const names = Object.keys(deposits).length;
  console.log(`OK interface — ${names} noms déposés dans parts, chacun par un seul fichier ; ${Object.values(lateBound).reduce((n, l) => n + l.length, 0)} liaisons tardives, toutes résolues`);
}

// ---- 5. fautes volontaires : chacune doit être vue ---------------------------------------------------------------------------------------------------------
{
  let seen = 0;
  const mustFail = (name, fn) => {
    let caught = false;
    try { fn(); } catch (e) { caught = true; }
    assert.ok(caught, `FAUTE NON VUE : ${name}`);
    seen++;
  };
  const body = (n) => Array.from({ length: n }, (_, i) => `const a${i} = ${i};`).join('\n');

  mustFail('un fichier de js/ qui dépasse la limite', () => assert.deepStrictEqual(tooLong(Object.assign({}, real, { 'js/trop-long.js': body(601) })), []));
  mustFail('le fichier hôte retiré de la liste lue', () => assert.deepStrictEqual(Object.keys(loadApi(['grist-api.js', 'grist-api-comments.js'].map(apiSource)).api).sort(), ALL_API_NAMES));
  mustFail('le fichier de commentaires retiré de la liste lue', () => assert.deepStrictEqual(Object.keys(loadApi(['grist-api.js', 'grist-api-host.js'].map(apiSource)).api).sort(), ALL_API_NAMES));
  mustFail('l\'hôte qui n\'ajoute plus rien à l\'API', () => {
    const host = apiSource('grist-api-host.js').replace('Object.assign(GristBI.api, {', 'void ({');
    assert.deepStrictEqual(Object.keys(loadApi([apiSource('grist-api.js'), apiSource('grist-api-comments.js'), host]).api).sort(), ALL_API_NAMES);
  });
  mustFail('les commentaires qui remplacent GristBI.api', () => {
    const comments = apiSource('grist-api-comments.js').replace('Object.assign(GristBI.api, {', 'GristBI.api = ({');
    assert.deepStrictEqual(Object.keys(loadApi([apiSource('grist-api.js'), comments, apiSource('grist-api-host.js')]).api).sort(), ALL_API_NAMES);
  });
  mustFail('l\'ordre inversé dans la page', () => {
    const swapped = pages['index.html'].replace('<script src="js/grist-api-comments.js"></script>\n  <script src="js/grist-api-host.js"></script>', '<script src="js/grist-api-host.js"></script>\n  <script src="js/grist-api-comments.js"></script>');
    assert.notStrictEqual(swapped, pages['index.html']);
    assert.deepStrictEqual(scriptOrder(swapped, API_FILES), API_FILES);
  });
  mustFail('un fichier de l\'API absent de la page', () => {
    const missing = pages['index.html'].replace('<script src="js/grist-api-host.js"></script>', '');
    assert.notStrictEqual(missing, pages['index.html']);
    assert.deepStrictEqual(scriptOrder(missing, API_FILES), API_FILES);
  });
  mustFail('le cœur qui ne dépose plus un interne', () => {
    const core = apiSource('grist-api.js').replace('loadOrCreateTable, organizeInternalPages, probeConfigTable', 'organizeInternalPages, probeConfigTable');
    assert.notStrictEqual(core, apiSource('grist-api.js'));
    const g = loadApi([core]);
    assert.ok('loadOrCreateTable' in g.apiParts);
  });
  mustFail('une liaison tardive vers un nom jamais déposé', () => {
    const code = read('js', 'main-panel.js') + '\n  const { nulleCart } = parts.late(\'nulleCart\');';
    const late = [...code.matchAll(/const \{([^}]*)\} = parts\.late\(/g)].flatMap((m) => m[1].split(',').map((x) => x.trim()).filter(Boolean));
    const deposited = new Set();
    for (const f of MAIN_FILES) for (const m of read('js', f).matchAll(/Object\.assign\(parts, \{([^}]*)\}\)/g)) m[1].split(',').map((x) => x.trim()).forEach((n) => deposited.add(n));
    late.forEach((n) => assert.ok(deposited.has(n), n));
  });
  mustFail('un nom déposé par deux fichiers', () => {
    const dup = read('js', 'main-panel.js').replace('closeTilePanel, flashTile', 'closeTilePanel, renderJoin, flashTile');
    const seenIn = {};
    for (const [f, code] of [['main-panel.js', dup], ['main-suggest.js', read('js', 'main-suggest.js')]]) {
      for (const m of code.matchAll(/Object\.assign\(parts, \{([^}]*)\}\)/g)) m[1].split(',').map((x) => x.trim()).forEach((n) => { assert.ok(!seenIn[n], `${n} déposé deux fois`); seenIn[n] = f; });
    }
  });
  console.log(`OK ${seen} fautes volontaires, toutes vues`);
}
