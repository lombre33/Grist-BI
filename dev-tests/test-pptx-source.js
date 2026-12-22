/*
 * D'où vient PptxGenJS pour l'export PowerPoint (consigne GFS 041, 22/12/2026) — sans navigateur ni GFS :
 *   node dev-tests/test-pptx-source.js
 *
 * `js/pptx-export.js` lit `GfsLink.native('pptxgenjs')` (la copie figée que GFS sert SEULEMENT quand la personne l'a choisie) ; elle ne vaut que de la version de cette app (4.0.1) et de forme
 * `script` ; mon CDN (jsDelivr) reste le repli, et la copie de secours de GFS (`GfsLink.secours('pptxgenjs', '4.0.1')`) prend le relais quand le CDN échoue ou tarde. Ce fichier garde :
 *  1. le choix des sources, pur (`sourcesFor`, `usableCopy`) : hors GFS, sans choix, d'une autre version, de forme module, avec un lien qui lève ;
 *  2. le chargement (`loadFirst`) : l'ordre des essais, ce que reçoit le chargeur (adresse, empreinte, pas de référent, l'hôte du CDN et seulement lui), la patience du CDN, une bibliothèque qui n'est
 *     pas posée par le fichier, l'échec de toutes les sources (`PPTX_LIB_LOAD`) ;
 *  3. le câblage lu dans les sources (le lien branché au démarrage, le chargement attend le lien, l'adresse et l'empreinte de mon CDN inchangées) ;
 *  4. des versions fautives du fichier : chacune doit être vue par au moins une des vérifications ci-dessus.
 * Le geste réel (un VRAI clic sur « Exporter > PowerPoint » face à un faux GFS qui donne `natives`, le fichier relu) se joue dans Chromium : `dev-tests/test-browser.js`, `TEST_BROWSER_ONLY=pptxsource`.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const { loadModule } = require('./lib/shared.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
// Le code sans ses commentaires (un `//` précédé d'une espace ou en tête de ligne : celui d'une adresse `https://` n'en est pas un).
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const NEVER = () => new Promise(() => {});
const GFS_COPY = { version: '4.0.1', src: 'https://gfs.example/vendor/pptxgenjs/4.0.1/pptxgen.bundle.js', integrite: 'sha384-GFSCOPYAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', forme: 'script' };
const SPARE = { version: '4.0.1', src: 'https://gfs.example/secours/pptxgenjs/4.0.1/pptxgen.bundle.js', integrite: 'sha384-SPAREAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', forme: 'script' };
let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.deepStrictEqual(a, b, msg); };

// Un faux lien du kit : `native`/`secours` rendent ce qu'on leur donne et notent leurs appels.
function fakeLink(spec) {
  const calls = [];
  const link = {
    hosted: spec.hosted !== false,
    ready: Promise.resolve(),
    native: (id) => { calls.push(['native', id]); if (spec.nativeThrows) throw new Error('kit'); return spec.native === undefined ? null : spec.native; },
    secours: (id, version) => { calls.push(['secours', id, version]); return spec.spare === undefined ? null : spec.spare; }
  };
  return { link, calls };
}

function sourcesChecks(mod) {
  const { sourcesFor, usableCopy, PPTX_LIB_URL } = mod;
  const origins = (list) => list.map((s) => s.origin);

  // 1. Une copie utilisable : de cette version, de forme script, avec adresse et empreinte.
  ok(usableCopy(GFS_COPY), 'la copie de GFS de cette version est utilisable');
  [
    ['autre version', { ...GFS_COPY, version: '4.0.0' }],
    ['version plus récente', { ...GFS_COPY, version: '4.1.0' }],
    ['forme module', { ...GFS_COPY, forme: 'module' }],
    ['sans forme', { ...GFS_COPY, forme: undefined }],
    ['sans adresse', { ...GFS_COPY, src: '' }],
    ['sans empreinte', { ...GFS_COPY, integrite: '' }],
    ['adresse qui n\'est pas un texte', { ...GFS_COPY, src: 42 }],
    ['rien', null],
    ['indéfini', undefined]
  ].forEach(([label, copy]) => ok(!usableCopy(copy), `une copie qui n'est pas utilisable : ${label}`));

  // 2. Hors de GFS, ou sans choix : mon CDN seul, comme avant la consigne.
  const cdnOnly = (list, label) => {
    eq(origins(list), ['cdn'], label + ' : mon CDN seul');
    eq([list[0].src, list[0].integrity, list[0].hosts, list[0].patience], [PPTX_LIB_URL.src, PPTX_LIB_URL.integrity, ['cdn.jsdelivr.net'], 0], label + ' : adresse, empreinte et hôte de mon CDN, aucune patience sans secours');
  };
  cdnOnly(sourcesFor(null), 'aucun lien');
  cdnOnly(sourcesFor(undefined), 'lien indéfini');
  cdnOnly(sourcesFor(fakeLink({ hosted: false, native: GFS_COPY, spare: SPARE }).link), 'app seule (le lien dit non hébergé) même si le lien rendait une copie');
  cdnOnly(sourcesFor(fakeLink({}).link), 'hébergée, aucune copie choisie ni de secours');
  cdnOnly(sourcesFor(fakeLink({ native: { ...GFS_COPY, version: '4.0.0' } }).link), 'copie choisie d\'une autre version');
  cdnOnly(sourcesFor(fakeLink({ native: { ...GFS_COPY, forme: 'module' } }).link), 'copie choisie de forme module');
  cdnOnly(sourcesFor(fakeLink({ nativeThrows: true }).link), 'un lien dont la lecture lève');
  cdnOnly(sourcesFor({ hosted: true }), 'un lien sans native ni secours');

  // 3. La copie figée choisie passe AVANT mon CDN, qui reste le repli.
  const chosen = fakeLink({ native: GFS_COPY });
  const withChoice = sourcesFor(chosen.link);
  eq(origins(withChoice), ['gfs', 'cdn'], 'copie figée choisie : GFS d\'abord, mon CDN ensuite');
  eq([withChoice[0].src, withChoice[0].integrity, withChoice[0].hosts], [GFS_COPY.src, GFS_COPY.integrite, undefined], 'la copie de GFS : son adresse et son empreinte, sans liste d\'hôtes (l\'empreinte la garde)');
  eq(chosen.calls[0], ['native', 'pptxgenjs'], 'la copie est demandée sous le nom pptxgenjs');
  ok(chosen.calls.some((c) => c[0] === 'secours' && c[1] === 'pptxgenjs' && c[2] === '4.0.1'), 'le secours est demandé pour la version 4.0.1');

  // 4. Sans choix mais avec un secours : mon CDN d'abord (patient), puis la copie de secours.
  const withSpare = sourcesFor(fakeLink({ spare: SPARE }).link);
  eq(origins(withSpare), ['cdn', 'secours'], 'sans choix, avec un secours : CDN puis secours');
  eq(withSpare[0].patience, mod.PPTX_CDN_PATIENCE_MS, 'le CDN n\'est patient que s\'il y a un secours derrière lui');
  ok(withSpare[0].patience > 0 && withSpare[0].patience <= 15000, 'une patience de quelques secondes');
  eq([withSpare[1].src, withSpare[1].integrity], [SPARE.src, SPARE.integrite], 'le secours : son adresse et son empreinte');
  eq(origins(sourcesFor(fakeLink({ spare: { ...SPARE, version: '4.0.0' } }).link)), ['cdn'], 'un secours d\'une autre version ne vaut pas');

  // 5. Copie choisie ET secours : trois essais, sauf quand c'est le même fichier.
  eq(origins(sourcesFor(fakeLink({ native: GFS_COPY, spare: SPARE }).link)), ['gfs', 'cdn', 'secours'], 'copie choisie, CDN puis secours');
  eq(origins(sourcesFor(fakeLink({ native: GFS_COPY, spare: GFS_COPY }).link)), ['gfs', 'cdn'], 'le secours qui est la copie choisie n\'est pas réessayé');
}

async function loadChecks(mod) {
  const { loadFirst, PPTX_LIB_URL } = mod;
  const quiet = console.warn;
  console.warn = () => {};
  try {
    const base = (overrides) => {
      const log = [];
      return { log, deps: { script: (spec) => { log.push(spec); return Promise.resolve(); }, available: () => true, wait: NEVER, ...overrides && overrides(log) } };
    };
    const gfs = { origin: 'gfs', src: GFS_COPY.src, integrity: GFS_COPY.integrite };
    const cdn = (patience) => ({ origin: 'cdn', src: PPTX_LIB_URL.src, integrity: PPTX_LIB_URL.integrity, hosts: ['cdn.jsdelivr.net'], patience: patience || 0 });
    const spare = { origin: 'secours', src: SPARE.src, integrity: SPARE.integrite };

    // La 1re source qui répond gagne ; le chargeur reçoit l'adresse, l'empreinte, pas de référent, l'hôte du CDN seulement pour lui.
    let t = base();
    eq(await loadFirst([gfs, cdn(0)], t.deps), 'gfs', 'la copie de GFS gagne quand elle charge');
    eq(t.log.length, 1, 'un seul fichier chargé');
    eq(t.log[0], { src: GFS_COPY.src, integrity: GFS_COPY.integrite, referrer: 'no-referrer' }, 'la copie de GFS : adresse, empreinte, aucun référent, aucune liste d\'hôtes');
    eq(mod.loadedFrom(), 'gfs', 'la page sait d\'où vient le fichier');
    t = base();
    eq(await loadFirst([cdn(0)], t.deps), 'cdn', 'le CDN seul');
    eq(t.log[0], { src: PPTX_LIB_URL.src, integrity: PPTX_LIB_URL.integrity, referrer: 'no-referrer', hosts: ['cdn.jsdelivr.net'] }, 'le CDN : adresse, empreinte, aucun référent, SON hôte');

    // La copie de GFS échoue (empreinte refusée, réseau) : mon CDN prend le relais.
    t = base((log) => ({ script: (spec) => { log.push(spec); return spec.src === GFS_COPY.src ? Promise.reject(new Error('refusé')) : Promise.resolve(); } }));
    eq(await loadFirst([gfs, cdn(0)], t.deps), 'cdn', 'la copie de GFS refusée : le CDN');
    eq(t.log.map((s) => s.src), [GFS_COPY.src, PPTX_LIB_URL.src], 'les deux essais, dans l\'ordre');

    // Le CDN échoue : le secours de GFS.
    t = base((log) => ({ script: (spec) => { log.push(spec); return spec.src === PPTX_LIB_URL.src ? Promise.reject(new Error('réseau')) : Promise.resolve(); } }));
    eq(await loadFirst([cdn(8000), spare], t.deps), 'secours', 'le CDN en échec : le secours de GFS');

    // Le CDN tarde (jamais de réponse) : au-delà de la patience, le secours.
    t = base((log) => ({ script: (spec) => { log.push(spec); return spec.src === PPTX_LIB_URL.src ? NEVER() : Promise.resolve(); }, wait: () => Promise.resolve() }));
    eq(await loadFirst([cdn(8000), spare], t.deps), 'secours', 'le CDN qui tarde : le secours de GFS');
    // Un CDN qui répond avant la patience garde la main.
    t = base((log) => ({ wait: NEVER }));
    eq(await loadFirst([cdn(8000), spare], t.deps), 'cdn', 'un CDN qui répond à temps n\'est pas doublé');
    eq(t.log.length, 1, 'le secours n\'est pas chargé quand le CDN a répondu');

    // Le fichier est chargé mais ne pose pas PptxGenJS : ce n'est pas une réussite.
    let ready = false;
    t = base((log) => ({ script: (spec) => { log.push(spec); if (spec.src === PPTX_LIB_URL.src) ready = true; return Promise.resolve(); }, available: () => ready }));
    eq(await loadFirst([gfs, cdn(0)], t.deps), 'cdn', 'une copie qui ne pose pas PptxGenJS : on passe à la suivante');

    // Tout échoue : l'erreur porte le code que `js/main-render.js` sait annoncer.
    t = base(() => ({ script: () => Promise.reject(new Error('non')) }));
    let failure = null;
    try { await loadFirst([gfs, cdn(0), spare], t.deps); } catch (e) { failure = e; }
    ok(failure && failure.code === 'PPTX_LIB_LOAD', 'toutes les sources échouent : code PPTX_LIB_LOAD');
    ok(failure && failure.cause && /non/.test(failure.cause.message), 'la cause est gardée');
    ok(failure && /Échec de chargement du script/.test(failure.message), 'le message dit l\'échec de chargement');
  } finally {
    console.warn = quiet;
  }
}

function wiringChecks(sources) {
  ok(/GristBI\.exportPptx\.attach\(S\.gfsLinkReady\);/.test(sources.core), 'js/main-core.js branche le lien du kit sur l\'export PPTX');
  ok(sources.core.indexOf('GristBI.exportPptx.attach(S.gfsLinkReady)') > sources.core.indexOf('GristBI.extensions.attach(S.gfsLinkReady)'), 'branché juste après les extensions');
  ok(/attached\.then\(\(theLink\) => loadFirst\(sourcesFor\(theLink\), browserDeps\(\)\)\)/.test(sources.code), 'le chargement attend le lien (donc la réponse de GFS) avant de choisir sa source');
  ok(/if \(link && link\.ready\) \{ try \{ await link\.ready; \}/.test(sources.code), 'attach attend `link.ready` : avant la réponse de GFS, native() est vide');
  ok(/const PPTX_VERSION = '4\.0\.1';/.test(sources.code) && /pptxgenjs@4\.0\.1\/dist/.test(sources.code), 'la version attendue est celle de l\'adresse de mon CDN');
  ok(!/GristBI\.loader\.script/.test(sources.code.replace(/script: \(spec\) => GristBI\.loader\.script\(spec\)/, '')), 'le chargeur unique est le seul moyen de charger (aucun autre appel)');
  ok(!/createElement\(['"]script/.test(sources.code) && !/\bimport\s*\(/.test(sources.code), 'ni createElement(script) ni import() ici');
  const bare = withoutComments(sources.code);
  ok(!/gfs\./i.test(bare), 'aucune adresse de GFS écrite dans le code');
  ok(!/https:\/\/(?!cdn\.jsdelivr\.net)/.test(bare), 'la seule adresse écrite est celle de mon CDN');
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// 4. Les versions fautives : chacune doit faire échouer au moins une vérification.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
const MUTANTS = [
  ['la version n\'est pas comparée', "copy.version === PPTX_VERSION && ", ''],
  ['la forme n\'est pas vérifiée', "copy.forme === 'script'\n      && ", ''],
  ['la copie sans empreinte est acceptée', " && typeof copy.integrite === 'string' && copy.integrite !== ''", ''],
  ['mon CDN passe avant la copie de GFS', "list.push({ origin: 'cdn',", "list.unshift({ origin: 'cdn',"],
  ['le lien non hébergé est lu', "!theLink || !theLink.hosted || typeof", "!theLink || typeof"],
  ['la lecture qui lève fait échouer l\'export', "try { return theLink[name](...args); } catch (e) { return null; }", "return theLink[name](...args);"],
  ['le secours est demandé sans version', "read('secours', PPTX_ID, PPTX_VERSION)", "read('secours', PPTX_ID)"],
  ['la copie de GFS est demandée sous un autre nom', "read('native', PPTX_ID)", "read('native', 'pptx')"],
  ['le secours identique à la copie choisie est réessayé', " && !(list[0] && list[0].src === spare.src)", ''],
  ['la patience est posée même sans secours', "patience: spareOk ? PPTX_CDN_PATIENCE_MS : 0", "patience: PPTX_CDN_PATIENCE_MS"],
  ['le CDN n\'a pas sa liste d\'hôtes', "hosts: PPTX_LIB_HOSTS, patience", "patience"],
  ['l\'empreinte n\'est pas donnée au chargeur', "integrity: source.integrity, referrer", "referrer"],
  ['le référent est envoyé', "integrity: source.integrity, referrer: 'no-referrer'", "integrity: source.integrity"],
  ['le CDN qui tarde retient l\'export', "await (late ? Promise.race([run, late]) : run);", "await run;"],
  ['une bibliothèque absente compte pour une réussite', "if (!deps.available()) throw", "if (false) throw"],
  ['l\'origine du fichier n\'est pas retenue', "loadedFrom = source.origin;", ""],
  ['le code d\'erreur de chargement est perdu', "e.code = LOAD_ERROR_CODE;", ""],
  ['la cause de l\'échec est perdue', "e.cause = last;", ""],
  ['on ne passe pas à la source suivante', "last = cause;", "throw cause;"]
];

// Une version fautive peut laisser une promesse rejetée sans écouteur (le délai du CDN) : c'est une faute VUE, pas un plantage de l'essai.
let tolerate = false;
process.on('unhandledRejection', (e) => { if (!tolerate) { console.error(e); process.exit(1); } });

(async () => {
  sourcesChecks(loadModule('pptx-export.js'));
  await loadChecks(loadModule('pptx-export.js'));
  const code = read('js/pptx-export.js');
  wiringChecks({ core: read('js/main-core.js'), code });
  console.log(`OK source de PptxGenJS — copie figée de GFS d'abord, mon CDN en repli, secours de GFS, chargement et câblage : ${checks} vérifications`);

  const source = code;
  tolerate = true;
  let seen = 0;
  for (const [label, from, to] of MUTANTS) {
    assert.ok(source.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/pptx-export.js`);
    let caught = false;
    try {
      const mutated = loadModule('pptx-export.js', (src) => src.replace(from, to));
      sourcesChecks(mutated);
      // Chaque essai asynchrone est borné : une version fautive qui ne rend jamais la main (le CDN qui tarde) est une faute VUE, pas un blocage.
      await Promise.race([loadChecks(mutated), new Promise((_, reject) => setTimeout(() => reject(new Error('bloqué')), 1500))]);
      wiringChecks({ core: read('js/main-core.js'), code: src2(from, to, source) });
    } catch (e) { caught = true; }
    assert.ok(caught, `version fautive non vue : ${label}`);
    seen += 1;
  }
  // Le câblage a ses propres fautes (le texte lu, pas le module chargé).
  const core = read('js/main-core.js');
  for (const [label, sources] of [
    ['le lien n\'est pas branché sur l\'export', { core: core.replace('GristBI.exportPptx.attach(S.gfsLinkReady);', ''), code }],
    ['le chargement lit le lien sans l\'attendre', { core, code: code.replace('attached.then((theLink) => loadFirst(sourcesFor(theLink), browserDeps()))', 'Promise.resolve().then(() => loadFirst(sourcesFor(link), browserDeps()))') }],
    ['attach n\'attend pas la réponse de GFS', { core, code: code.replace('if (link && link.ready) { try { await link.ready; }', 'if (false) { try { await link.ready; }') }],
    ['une adresse de GFS écrite dans le code', { core, code: code + "\nconst X = 'https://gfs.example/pptxgen.js';" }],
    ['une autre adresse que mon CDN', { core, code: code + "\nconst Y = 'https://cdnjs.cloudflare.com/x.js';" }],
    ['un createElement(script) ici', { core, code: code + "\ndocument.createElement('script');" }]
  ]) {
    let caught = false;
    try { wiringChecks(sources); } catch (e) { caught = true; }
    assert.ok(caught, `version fautive non vue : ${label}`);
    seen += 1;
  }
  console.log(`OK ${seen} versions fautives, toutes vues`);
  console.log('\nTous les essais de la source de PptxGenJS sont passés.');
})().catch((e) => { console.error(e); process.exit(1); });

function src2(from, to, source) { return source.replace(from, to); }
