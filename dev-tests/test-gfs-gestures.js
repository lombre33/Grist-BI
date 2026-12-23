/*
 * Les boutons « Ouvrir Apps et extensions » et « Recharger » (consigne GFS 042, 22/12/2026, règle 17 « jamais d'impasse ») — sans navigateur ni GFS :
 *   node dev-tests/test-gfs-gestures.js
 *
 * `js/gfs-gestures.js` : une fenêtre du kit qui porte le geste (`GfsLink.openApps()`, `GfsLink.reload()`), ou la RAISON de son absence quand GFS ne sait pas le faire (app seule, kit ou GFS
 * d'avant : les fenêtres du kit n'ont pas de bouton grisé, la phrase prend sa place). `js/main-session.js` : `closeAfterFlush(request)` retient le rapport ouvert quand GFS demande de
 * se fermer pour un rechargement (`raison: 'rechargement'`), `reopenAfterReload()` le rouvre au retour (`opening().raison === 'rechargement'`, jamais un rapport vierge). Ce fichier garde :
 *  1. le comportement du module avec un faux lien (hébergé, seul, kit sans le geste, GFS d'avant, refus, personne qui reste) et de vrais textes fr/en ;
 *  2. le comportement de `closeAfterFlush` / `rememberReportForReload` / `reopenAfterReload`, extraits de js/main-session.js et joués dans un `vm` ;
 *  3. le câblage lu dans les sources (les quatre fenêtres, la réponse à GFS jamais attendue, l'ordre des scripts, la branche d'ouverture) ;
 *  4. des versions fautives : chacune doit être vue par au moins une des vérifications ci-dessus.
 * Les gestes (vrais clics, faux GFS qui répond à `ouvrirApps` et `recharger`, fr et en) se jouent dans Chromium : `dev-tests/test-browser.js`, `TEST_BROWSER_ONLY=gestures`.
 */
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { loadModule, assertScriptOrder } = require('./lib/shared.js');
const i18n = require('../js/i18n.js');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
let checks = 0;
const ok = (cond, msg) => { checks += 1; assert.ok(cond, msg); };
const eq = (a, b, msg) => { checks += 1; assert.deepStrictEqual(a, b, msg); };
const BODY = 'Message de la fenêtre.';

// De vraies fenêtres, enregistrées : `confirmAnswer` = ce que la personne clique (true = le bouton du geste, false = « Fermer »).
function fakeDialogs(confirmAnswer) {
  const log = [];
  return {
    log,
    confirm: async (opts) => { log.push({ kind: 'confirm', opts }); return confirmAnswer; },
    notice: async (opts) => { log.push({ kind: 'notice', opts }); }
  };
}

// Un faux lien du kit : chaque geste rend ce qu'on lui donne ou lève, et note ses appels.
function fakeLink(spec) {
  const calls = [];
  const link = { hosted: spec.hosted !== false, ready: spec.ready || Promise.resolve() };
  ['openApps', 'reload'].forEach((name) => {
    const behaviour = spec[name];
    if (behaviour === undefined) return; // le kit n'a pas ce geste (kit d'avant la 0.49.0)
    link[name] = () => { calls.push(name); return typeof behaviour === 'function' ? behaviour() : Promise.resolve(behaviour); };
  });
  return { link, calls };
}
const rejecting = (code, message) => () => { const e = new Error(message || code); if (code) e.code = code; return Promise.reject(e); };

async function setup(mod, spec, answer, lang) {
  i18n.setLang(lang || 'fr');
  const dialogs = fakeDialogs(answer);
  const gestures = mod.create({ dialogs: () => dialogs, t: (key, vars) => i18n.t(key, vars) });
  const { link, calls } = fakeLink(spec || {});
  if (spec && spec.noLink) gestures.attach(Promise.resolve(null)); else gestures.attach(Promise.resolve(link));
  return { gestures, dialogs, calls, link };
}

async function behaviour(mod) {
  const offer = (gesture, extra) => Object.assign({ title: 'Titre', message: BODY, gesture }, extra);
  const t = (key, vars) => { i18n.setLang('fr'); return i18n.t(key, vars); };
  const reasonOf = (label) => t('gfs.gesture.unavailable', { button: label });

  // 1. Hébergé, GFS sait le geste : une fenêtre à bouton ; le clic l'appelle UNE fois ; rien d'autre n'est dit.
  for (const [gesture, label, value] of [['openApps', 'Ouvrir Apps et extensions', true], ['reload', 'Recharger', true]]) {
    const { gestures, dialogs, calls } = await setup(mod, { [gesture]: value }, true);
    const result = await gestures.offer(offer(gesture));
    eq(dialogs.log.length, 1, gesture + ' : une seule fenêtre');
    eq(dialogs.log[0].kind, 'confirm', gesture + ' : la fenêtre a un bouton (confirm)');
    eq(dialogs.log[0].opts.confirmLabel, label, gesture + ' : le bouton porte le nom du geste');
    eq(dialogs.log[0].opts.cancelLabel, 'Fermer', gesture + ' : l\'autre bouton ferme');
    eq(dialogs.log[0].opts.message, BODY, gesture + ' : le message est celui de l\'appelant, tel quel');
    eq(dialogs.log[0].opts.title, 'Titre', gesture + ' : le titre est celui de l\'appelant');
    eq(calls, [gesture], gesture + ' : le clic appelle le geste une fois');
    ok(result.ok === true && result.clicked === true, gesture + ' : réussi');
  }

  // 1b. En anglais, les libellés suivent la langue.
  {
    const { gestures, dialogs } = await setup(mod, { openApps: true, reload: true }, false, 'en');
    await gestures.offer(offer('openApps'));
    await gestures.offer(offer('reload'));
    eq([dialogs.log[0].opts.confirmLabel, dialogs.log[1].opts.confirmLabel], ['Open Apps and extensions', 'Reload'], 'en anglais, les boutons sont traduits');
    eq(dialogs.log[0].opts.cancelLabel, 'Close', 'en anglais, « Close »');
  }

  // 2. « Fermer » : le geste n'est pas appelé, rien n'est dit de plus.
  {
    const { gestures, dialogs, calls } = await setup(mod, { openApps: true }, false);
    const result = await gestures.offer(offer('openApps'));
    eq(calls, [], 'Fermer n\'appelle pas le geste');
    eq(dialogs.log.length, 1, 'Fermer ne dit rien de plus');
    ok(result.clicked === false, 'le résultat dit que la personne n\'a pas cliqué');
  }

  // 3. `reload()` rend false (la personne garde une modification et reste) : ce n'est pas un échec, rien n'est dit.
  {
    const { gestures, dialogs, calls } = await setup(mod, { reload: false }, true);
    const result = await gestures.offer(offer('reload'));
    eq(calls, ['reload'], 'le rechargement est demandé');
    eq(dialogs.log.length, 1, 'la personne qui reste ne reçoit aucune phrase de plus');
    ok(result.ok === true && result.value === false, 'la valeur `false` est rendue telle quelle');
  }

  // 4. Pas d'hébergement ou pas de geste : AUCUN bouton, la phrase dit pourquoi — jamais le geste appelé.
  for (const [label, spec] of [
    ['app seule', { hosted: false, openApps: rejecting(null, 'GFS absent'), reload: rejecting(null, 'GFS absent') }],
    ['lien absent (kit non chargé)', { noLink: true }],
    ['kit d\'avant la 0.49.0 (pas de geste)', {}]
  ]) {
    for (const [gesture, button] of [['openApps', 'Ouvrir Apps et extensions'], ['reload', 'Recharger']]) {
      const { gestures, dialogs, calls } = await setup(mod, spec, true);
      const result = await gestures.offer(offer(gesture));
      eq(dialogs.log.length, 1, `${label}, ${gesture} : une seule fenêtre`);
      eq(dialogs.log[0].kind, 'confirm', `${label}, ${gesture} : le bouton du geste reste dans la fenêtre…`);
      eq(dialogs.log[0].opts.confirmLabel, button, `${label}, ${gesture} : … sous son nom`);
      eq(dialogs.log[0].opts.confirmReason, reasonOf(button), `${label}, ${gesture} : … GRISÉ, avec la raison que son clic écrit`);
      eq(dialogs.log[0].opts.message, BODY, `${label}, ${gesture} : le message n'est pas allongé de la raison`);
      eq(dialogs.log[0].opts.cancelLabel, t('dialog.close'), `${label}, ${gesture} : l'autre bouton est « Fermer »`);
      eq(calls, [], `${label}, ${gesture} : le geste n'est jamais appelé`);
      ok(result.shown === 'unavailable', `${label}, ${gesture} : le résultat dit « indisponible »`);
    }
  }

  // 5. GFS d'avant le geste (`GFS_INCONNU`) : le bouton est offert (le kit a la fonction), le clic apprend l'absence, la raison est dite ; GFS absent de même.
  for (const [label, spec] of [['GFS d\'avant', { openApps: rejecting('GFS_INCONNU') }], ['GFS absent', { openApps: rejecting(null, 'GFS absent') }]]) {
    const { gestures, dialogs, calls } = await setup(mod, spec, true);
    const result = await gestures.offer(offer('openApps'));
    eq(calls, ['openApps'], label + ' : le geste a été tenté une fois');
    eq(dialogs.log.map((d) => d.kind), ['confirm', 'notice'], label + ' : le bouton, puis la raison');
    eq(dialogs.log[1].opts.message, reasonOf('Ouvrir Apps et extensions'), label + ' : la raison, sans phrase qui renvoie ailleurs');
    ok(result.ok === false && ['unknown', 'absent'].includes(result.why), label + ' : le résultat dit pourquoi');
  }

  // 6. GFS refuse ou ne répond pas : une phrase d'échec qui invite à réessayer, pas la raison « seulement dans GFS ».
  for (const code of ['GFS_REFUSE', 'GFS_ECHEC', '']) {
    const { gestures, dialogs } = await setup(mod, { reload: rejecting(code || null, 'pas de réponse') }, true);
    const result = await gestures.offer(offer('reload'));
    eq(dialogs.log.length, 2, 'refus ' + code + ' : la personne est prévenue');
    eq(dialogs.log[1].kind, 'notice', 'refus ' + code + ' : par une information');
    eq(dialogs.log[1].opts.message, t('gfs.gesture.failed', { button: 'Recharger' }), 'refus ' + code + ' : la phrase d\'échec');
    ok(result.why === 'failed', 'refus ' + code + ' : why = failed');
  }

  // 7. Le lien se règle APRÈS l'appel : `offer` attend `attach` et la réponse de GFS (`ready`).
  {
    let release;
    const ready = new Promise((resolve) => { release = resolve; });
    const dialogs = fakeDialogs(true);
    i18n.setLang('fr');
    const gestures = mod.create({ dialogs: () => dialogs, t: (key, vars) => i18n.t(key, vars) });
    const calls = [];
    const link = { hosted: false, ready, openApps: () => { calls.push('openApps'); return Promise.resolve(true); } };
    gestures.attach(Promise.resolve(link));
    const pending = gestures.offer(offer('openApps'));
    await new Promise((resolve) => setTimeout(resolve, 20));
    eq(dialogs.log.length, 0, 'tant que GFS n\'a pas répondu, aucune fenêtre');
    link.hosted = true; // le contexte de GFS arrive : l'app est hébergée
    release();
    await pending;
    eq(dialogs.log[0].kind, 'confirm', 'une fois GFS répondu, le bouton est offert');
    eq(calls, ['openApps'], 'et le geste appelé');
  }

  // 7b. `run` seul (sans passer par `offer`) attend aussi le lien : appelé avant que la promesse du kit soit tenue, il ne conclut pas « absent ».
  {
    const gestures = mod.create({ dialogs: () => fakeDialogs(true), t: (key, vars) => i18n.t(key, vars) });
    let give;
    gestures.attach(new Promise((resolve) => { give = resolve; }));
    const pending = gestures.run('reload');
    const calls = [];
    give({ hosted: true, ready: Promise.resolve(), reload: () => { calls.push('reload'); return Promise.resolve(true); } });
    const result = await pending;
    ok(result.ok === true && result.value === true, '`run` appelé trop tôt attend le lien, puis fait le geste');
    eq(calls, ['reload'], '`run` : le geste est appelé une fois');
  }

  // 8. Un geste inconnu est refusé tout de suite (jamais une fenêtre sans bouton ni nom).
  {
    const { gestures } = await setup(mod, { openApps: true }, true);
    let thrown = false;
    try { await gestures.offer(offer('format-disque')); } catch (e) { thrown = true; }
    ok(thrown, 'un geste inconnu est refusé');
    ok(!gestures.canTry('format-disque') && !gestures.canTry('__proto__') && !gestures.canTry('constructor'), 'canTry ne connaît que les deux gestes');
  }
}

const MUTANTS = [
  ['un lien non hébergé est traité comme hébergé', 'link && link.hosted && isKnown(gesture)', 'link && isKnown(gesture)'],
  ['un kit sans le geste est traité comme s\'il l\'avait', " && typeof link[gesture] === 'function'", ''],
  ['le bouton ne porte plus le nom du geste', 'const wanted = await dialogs().confirm({ title: opts.title, message: opts.message, confirmLabel: label,', "const wanted = await dialogs().confirm({ title: opts.title, message: opts.message, confirmLabel: t('dialog.confirm'),"],
  ['le bouton grisé ne porte plus le nom du geste', 'confirmLabel: label, cancelLabel: t(\'dialog.close\'),\n          confirmReason', "confirmLabel: t('dialog.confirm'), cancelLabel: t('dialog.close'),\n          confirmReason"],
  ['« Fermer » n\'est plus le second bouton', "cancelLabel: t('dialog.close')", "cancelLabel: t('dialog.cancel')"],
  ['le bouton hors de GFS n\'est plus grisé', "confirmReason: t('gfs.gesture.unavailable', { button: label })", 'confirmReason: undefined'],
  ['le bouton hors de GFS disparaît (une simple information)', "await dialogs().confirm({\n          title: opts.title, message: opts.message, confirmLabel: label, cancelLabel: t('dialog.close'),", "await dialogs().notice({\n          title: opts.title, message: opts.message, confirmLabel: label, cancelLabel: t('dialog.close'),"],
  ['« Fermer » appelle le geste quand même', "if (wanted !== true) return { shown: 'offered', clicked: false };", ''],
  ['GFS_INCONNU est dit comme un échec', "if (code === 'GFS_INCONNU') return { ok: false, why: 'unknown', code };", ''],
  ['un échec dit la raison « seulement dans GFS »', "result.why === 'failed' ? 'gfs.gesture.failed' : 'gfs.gesture.unavailable'", "'gfs.gesture.unavailable'"],
  ['un échec ne dit rien', "return { shown: 'offered', clicked: true, ok: false, why: result.why };", "return { shown: 'offered', clicked: true, ok: true };"],
  ['`offer` n\'attend pas le lien', "await attached;\n      const label", 'const label'],
  ['`attach` n\'attend pas la réponse de GFS', 'if (link && link.ready) { try { await link.ready; }', 'if (false) { try { await link.ready; }'],
  ['un refus est avalé (`run` rend ok)', "return { ok: false, why: 'failed', code };", 'return { ok: true, value: false };'],
  ['`run` n\'attend pas le lien', "async function run(gesture) {\n      await attached;", 'async function run(gesture) {'],
  ['un geste inconnu n\'est plus refusé', "if (!opts || !isKnown(opts.gesture)) throw new Error('geste inconnu : ' + (opts && opts.gesture));", ''],
  ['`canTry` accepte un nom hérité (`constructor`)', 'Object.prototype.hasOwnProperty.call(GESTURES, gesture)', 'gesture in GESTURES']
];

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// 2. closeAfterFlush / rememberReportForReload / reopenAfterReload de js/main-session.js, tels qu'ils sont écrits.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
function sessionCode(src) {
  const start = src.indexOf('  async function closeAfterFlush(request) {');
  const end = src.indexOf('  // Rejoint `currentPrimaryRows`');
  if (start < 0 || end < start) throw new Error('closeAfterFlush / reopenAfterReload introuvables dans js/main-session.js');
  return src.slice(start, end);
}
function sessionHarness(src, opts) {
  const storage = new Map();
  const events = [];
  // Hors de GFS le lien a quand même ces deux fonctions (le kit les a toujours) : lire ou écrire par erreur s'y verrait.
  const gfsLink = {
    hosted: opts.hosted !== false,
    storageGet: (key) => { events.push(['get', key]); return storage.has(key) ? storage.get(key) : null; },
    storageSet: (key, value) => { if (opts.storageThrows) throw new Error('stockage'); events.push(['set', key, value]); if (value === null) storage.delete(key); else storage.set(key, value); return true; }
  };
  if (opts.remembered !== undefined) storage.set('gristbi_last_report', opts.remembered);
  const sandbox = {
    S: { gfsLink }, console, t: (k) => k, events,
    GristBI: { dialogs: { confirm: async () => opts.confirm } },
    flushPendingSave: async () => opts.saved !== false,
    openReportById: async (id) => { events.push(['open', id]); if (opts.openThrows) throw new Error('lecture'); return opts.openResult !== false; }
  };
  vm.runInNewContext(`
    let currentReportId = ${JSON.stringify(opts.currentReportId === undefined ? null : opts.currentReportId)};
    let currentNewSeq = ${opts.newSeq || 0};
    const adoptedRows = new Map(${JSON.stringify(opts.adopted || [])});
    ${sessionCode(src)}
    globalThis.__close = closeAfterFlush; globalThis.__reopen = reopenAfterReload;
  `, sandbox);
  return { close: sandbox.__close, reopen: sandbox.__reopen, storage, events };
}

async function sessionChecks(src) {
  const KEY = 'gristbi_last_report';
  // Rechargement, tout est écrit : le rapport ouvert est retenu AVANT la réponse « oui ».
  for (const [label, o, expected] of [
    ['rapport ouvert (numéro)', { currentReportId: 7 }, '7'],
    ['rapport ouvert (numéro en texte)', { currentReportId: '12' }, '12'],
    ['rapport vierge déjà enregistré', { currentReportId: 'new', newSeq: 3, adopted: [[3, 41]] }, '41'],
    ['rapport vierge jamais enregistré', { currentReportId: 'new', newSeq: 3 }, null],
    ['comportement historique (aucune ligne connue)', { currentReportId: null }, null],
    ['numéro invalide (0)', { currentReportId: 0 }, null],
    ['numéro invalide (négatif)', { currentReportId: -3 }, null],
    ['numéro invalide (texte)', { currentReportId: 'abc' }, null],
    ['numéro invalide (décimal)', { currentReportId: 1.5 }, null]
  ]) {
    const h = sessionHarness(src, Object.assign({ remembered: '99' }, o));
    const result = await h.close({ raison: 'rechargement' });
    eq(result, true, label + ' : l\'app part');
    eq(h.storage.has(KEY) ? h.storage.get(KEY) : null, expected, label + ' : ce que GFS garde');
  }
  // Une autre raison (la personne ouvre une autre app) ne touche pas à la mémoire.
  for (const raison of ['apps', 'fichier', '', undefined]) {
    const h = sessionHarness(src, { currentReportId: 7, remembered: '99' });
    eq(await h.close({ raison }), true, 'raison ' + raison + ' : l\'app part');
    eq(h.storage.get(KEY), '99', 'raison ' + raison + ' : rien n\'est retenu');
  }
  { const h = sessionHarness(src, { currentReportId: 7 }); eq(await h.close(), true, 'sans demande : l\'app part'); eq(h.storage.has(KEY), false, 'sans demande : rien n\'est retenu'); }
  // Grist refuse encore : la personne choisit. Abandonner = partir et retenir ; rester = ne rien retenir.
  { const h = sessionHarness(src, { currentReportId: 7, saved: false, confirm: true }); eq(await h.close({ raison: 'rechargement' }), true, 'abandon : l\'app part'); eq(h.storage.get(KEY), '7', 'abandon : le rapport est retenu'); }
  { const h = sessionHarness(src, { currentReportId: 7, saved: false, confirm: false }); eq(await h.close({ raison: 'rechargement' }), false, 'rester : l\'app reste'); eq(h.storage.has(KEY), false, 'rester : rien n\'est retenu'); }
  { const h = sessionHarness(src, { currentReportId: 7, saved: false, confirm: undefined }); eq(await h.close({ raison: 'rechargement' }), false, 'fenêtre annulée : l\'app reste'); }
  // Hors de GFS, ou stockage qui lève : jamais un échec de la fermeture.
  { const h = sessionHarness(src, { currentReportId: 7, hosted: false }); eq(await h.close({ raison: 'rechargement' }), true, 'app seule : l\'app part sans rien écrire'); eq(h.events.length, 0, 'app seule : aucun appel de stockage'); }
  { const h = sessionHarness(src, { currentReportId: 7, storageThrows: true }); eq(await h.close({ raison: 'rechargement' }), true, 'stockage qui lève : l\'app part quand même'); }

  // Au retour : le rapport retenu s'ouvre une fois, la mémoire est vidée dans tous les cas.
  { const h = sessionHarness(src, { remembered: '41' }); eq(await h.reopen(), true, 'le rapport retenu s\'ouvre'); eq(h.events.filter((e) => e[0] === 'open'), [['open', 41]], 'ouvert par son numéro, une fois'); eq(h.storage.has(KEY), false, 'la mémoire est vidée'); }
  { const h = sessionHarness(src, { remembered: '41', openResult: false }); eq(await h.reopen(), false, 'rapport disparu : l\'appelant ouvre la dernière table'); eq(h.storage.has(KEY), false, 'mémoire vidée même quand il a disparu'); }
  { const h = sessionHarness(src, { remembered: '41', openThrows: true }); eq(await h.reopen(), false, 'lecture qui échoue : faux, sans lever'); eq(h.storage.has(KEY), false, 'mémoire vidée même sur échec'); }
  for (const bad of ['', 'abc', '7abc', '-3', '0', '1.5', ' 7', '7 ']) {
    const h = sessionHarness(src, { remembered: bad });
    eq(await h.reopen(), false, 'mémoire « ' + bad + ' » : rien à ouvrir');
    eq(h.events.filter((e) => e[0] === 'open'), [], 'mémoire « ' + bad + ' » : aucun rapport ouvert');
  }
  { const h = sessionHarness(src, {}); eq(await h.reopen(), false, 'rien de retenu : faux'); }
  { const h = sessionHarness(src, { hosted: false, remembered: '41' }); eq(await h.reopen(), false, 'app seule : faux, sans lire de stockage'); eq(h.events, [], 'app seule : aucun appel de stockage'); }
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// 3. Le câblage, lu dans les sources.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
function wiringChecks(src) {
  const panel = withoutComments(src.panel);
  const keywords = withoutComments(src.keywords);
  const session = withoutComments(src.session);
  const core = withoutComments(src.core);
  const main = withoutComments(src.main);
  const gestures = withoutComments(src.gestures);

  ok(/if \(state === 'refused'\) \{\s*await GristBI\.gfsGestures\.offer\(\{\s*title: t\('ext\.install\.failed\.title'\),\s*message: t\('ext\.install\.failed\.body', \{ extension: t\('ext\.name\.' \+ extensionId\) \}\),\s*gesture: 'openApps'\s*\}\);\s*return;/.test(panel), 'la carte de type / le bouton de la tuile : un refus offre « Ouvrir Apps et extensions »');
  ok(/if \(result === 'refused'\) \{\s*await GristBI\.gfsGestures\.offer\(\{\s*title: t\('ext\.install\.failed\.title'\),\s*message: t\('ext\.install\.failed\.body', \{ extension: t\('ext\.name\.' \+ EXTENSION_ID\) \}\),\s*gesture: 'openApps'\s*\}\);/.test(keywords), 'la fenêtre des mots-clés : un refus offre « Ouvrir Apps et extensions »');
  ok(!/dialogs\.notice\(\{\s*title: t\('ext\.install\.failed\.title/.test(panel + keywords), 'plus de fenêtre sans bouton pour un ajout d\'extension refusé');

  ok(/function offerReload\(title, message\) \{\s*GristBI\.gfsGestures\.offer\(\{ title, message, gesture: 'reload' \}\)\.catch\(/.test(session), '`offerReload` offre « Recharger » et ne lève jamais');
  ok(/if \(!reloadAsked\) \{ reloadAsked = true; offerReload\(t\('dialog\.error\.title'\), t\('configNames\.reload'\)\); \}/.test(session), 'le bandeau « noms changés » : « Recharger », une seule fois');
  ok(/offerReload\(t\('models\.notOpened\.title'\), t\('models\.failed'\)\);\s*return false;/.test(session), 'le modèle non ouvert : « Recharger », la réponse à GFS ne l\'attend pas');
  ok(!/await offerReload|await GristBI\.gfsGestures/.test(session), 'jamais attendue : ni la file d\'écriture ni la réponse à GFS ne dépendent de la personne');
  ok(!/showError\(t\('configNames\.reload'\)\)|showNotice\(t\('models\.failed'\)\)/.test(session), 'les deux anciennes fenêtres sans bouton ont disparu');

  ok(/async function closeAfterFlush\(request\) \{/.test(session) && /if \(leave && request && request\.raison === 'rechargement'\) rememberReportForReload\(\);/.test(session), '`closeAfterFlush(request)` retient le rapport quand la raison est un rechargement, et seulement si l\'app part');
  ok(/const LAST_REPORT_KEY = 'gristbi_last_report';/.test(session) && /storageSet\(LAST_REPORT_KEY, row \? String\(row\) : null\)/.test(session), 'la mémoire est une clé de GFS, retirée quand il n\'y a rien à retenir');
  ok(/closeAfterFlush, reopenAfterReload\s*\}\);/.test(session), '`reopenAfterReload` est déposée dans `parts`');
  ok(/GfsLink\.onClose\(\(request\) => closeAfterFlush\(request\)\);/.test(core), '`onClose` passe la demande de GFS à `closeAfterFlush`');
  ok(/GristBI\.gfsGestures\.attach\(S\.gfsLinkReady\);/.test(core), 'le lien est branché sur les gestes au démarrage');

  const model = main.indexOf('opening && opening.modele');
  const reload = main.indexOf("opening && opening.raison === 'rechargement'");
  const blank = main.indexOf('} else if (opening) {');
  ok(model > 0 && reload > model && blank > reload, 'bootstrap : la branche « rechargement » passe après le fichier et le modèle, AVANT le rapport vierge');
  ok(/opening && opening\.raison === 'rechargement'\) \{\s*if \(!\(await reopenAfterReload\(\)\)\) await connectToFirstTable\(\);/.test(main), 'bootstrap : le rapport retenu, sinon la dernière table (jamais un rapport vierge)');
  ok(/reopenAfterReload, runNamesUpdate/.test(main), 'main.js emprunte `reopenAfterReload` aux autres fichiers');

  ok(/const GESTURES = Object\.freeze\(\{ openApps: 'gfs\.openApps', reload: 'gfs\.reload' \}\);/.test(gestures), 'les deux gestes, et eux seuls');
  ok(!/innerHTML|createElement|document\.|window\./.test(gestures), 'le module ne touche pas au DOM (les fenêtres sont celles du kit)');
  ok(!/https?:\/\//.test(gestures), 'aucune adresse écrite dans le module');
}

function textChecks() {
  const dict = i18n.STRINGS;
  ['gfs.openApps', 'gfs.reload', 'gfs.gesture.unavailable', 'gfs.gesture.failed'].forEach((key) => {
    ok(dict[key] && dict[key].fr && dict[key].en, key + ' : fr et en');
  });
  ok(/\{button\}/.test(dict['gfs.gesture.unavailable'].fr) && /\{button\}/.test(dict['gfs.gesture.unavailable'].en), 'la raison nomme le bouton (fr et en)');
  ok(/\{nom\.gfs\}/.test(dict['gfs.gesture.unavailable'].fr) && /\{nom\.gfs\}/.test(dict['gfs.gesture.unavailable'].en), 'la raison dit « {nom.gfs} », jamais un nom écrit (marque blanche)');
  ok(!/GFS|Grist Factory/.test(JSON.stringify([dict['gfs.gesture.unavailable'], dict['gfs.gesture.failed']])), 'aucun nom de suite écrit à la main dans les deux phrases');
  i18n.setLang('fr');
  eq(i18n.t('gfs.gesture.unavailable', { button: 'Recharger' }), '« Recharger » n’est disponible que dans GFS.', 'la raison en français');
  i18n.setLang('en');
  eq(i18n.t('gfs.gesture.unavailable', { button: 'Reload' }), '“Reload” is only available in GFS.', 'la raison en anglais');
  i18n.setLang('fr');
  ok(/(Réessayez|Try again)/.test(i18n.t('gfs.gesture.failed', { button: 'x' }) + ' ' + dict['gfs.gesture.failed'].en), 'l\'échec dit quoi faire');
}

function sources() {
  return {
    panel: read('js/main-panel.js'), keywords: read('js/keywords-panel.js'), session: read('js/main-session.js'),
    core: read('js/main-core.js'), main: read('js/main.js'), gestures: read('js/gfs-gestures.js')
  };
}

(async () => {
  const mod = loadModule('gfs-gestures.js');
  await behaviour(mod);
  await sessionChecks(read('js/main-session.js'));
  wiringChecks(sources());
  textChecks();
  assertScriptOrder(['extensions.js', 'gfs-gestures.js', 'main-core.js'], 'index.html ET le harnais : js/gfs-gestures.js après js/extensions.js, avant js/main-core.js');
  console.log(`OK boutons « Ouvrir Apps et extensions » et « Recharger » — comportement avec un faux lien, mémoire du rapport au rechargement, câblage, textes : ${checks} vérifications`);

  // 4. Les versions fautives.
  const gesturesSource = read('js/gfs-gestures.js');
  let seen = 0;
  const TIMEOUT = (ms) => new Promise((_, reject) => setTimeout(() => reject(new Error('bloqué')), ms));
  for (const [label, from, to] of MUTANTS) {
    assert.ok(gesturesSource.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/gfs-gestures.js`);
    let caught = false;
    try { await Promise.race([behaviour(loadModule('gfs-gestures.js', (text) => text.replace(from, to))), TIMEOUT(1500)]); } catch (e) { caught = true; }
    assert.ok(caught, `version fautive non vue : ${label}`);
    seen += 1;
  }
  const session = read('js/main-session.js');
  const SESSION_FAULTS = [
    ['le rapport est retenu même quand la raison n\'est pas un rechargement', "if (leave && request && request.raison === 'rechargement') rememberReportForReload();", 'if (leave) rememberReportForReload();'],
    ['le rapport est retenu même quand la personne reste', "if (leave && request && request.raison === 'rechargement') rememberReportForReload();", "if (request && request.raison === 'rechargement') rememberReportForReload();"],
    ['rien n\'est retenu au rechargement', "if (leave && request && request.raison === 'rechargement') rememberReportForReload();", ''],
    ['un rapport vierge jamais enregistré retient une ancienne ligne', "row ? String(row) : null", "row ? String(row) : '1'"],
    ['un numéro négatif est retenu', "Number(value) > 0 && /^\\d+$/.test(String(value)) ? Number(value) : 0", "Number.isInteger(Number(value)) ? Number(value) : 0"],
    ['la mémoire n\'est pas vidée au retour', "if (remembered) S.gfsLink.storageSet(LAST_REPORT_KEY, null);", ''],
    ['un identifiant à zéro est rouvert', "|| Number(remembered) < 1) return false;", ") return false;"],
    ['une lecture qui échoue fait tomber l\'appelant', "console.error('[GristBI] échec de la réouverture du rapport après un rechargement', e);\n      return false;", "throw e;"],
    ['la mémoire est lue hors de GFS', "if (S.gfsLink && S.gfsLink.hosted) {\n        remembered", "if (S.gfsLink) {\n        remembered"],
    ['un stockage qui lève fait échouer la fermeture', "} catch (e) { /* stockage indisponible : l'app rouvre la dernière table, sans mémoire du rapport */ }", "} catch (e) { throw e; }"]
  ];
  for (const [label, from, to] of SESSION_FAULTS) {
    assert.ok(session.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/main-session.js`);
    let caught = false;
    try { await sessionChecks(session.replace(from, to)); } catch (e) { caught = true; }
    assert.ok(caught, `version fautive non vue : ${label}`);
    seen += 1;
  }
  const base = sources();
  const WIRING_FAULTS = [
    ['un refus d\'ajout d\'extension redevient une fenêtre sans bouton (carte de type)', 'panel', "await GristBI.gfsGestures.offer({\n        title: t('ext.install.failed.title'),", "await GristBI.dialogs.notice({\n        title: t('ext.install.failed.title'),"],
    ['un refus d\'ajout d\'extension redevient une fenêtre sans bouton (mots-clés)', 'keywords', "await GristBI.gfsGestures.offer({\n        title: t('ext.install.failed.title'),", "await GristBI.dialogs.notice({\n        title: t('ext.install.failed.title'),"],
    ['la carte de type offre « Recharger » au lieu de « Ouvrir Apps et extensions »', 'panel', "gesture: 'openApps'\n      });\n      return;", "gesture: 'reload'\n      });\n      return;"],
    ['le bandeau « noms changés » n\'a plus son bouton', 'session', "offerReload(t('dialog.error.title'), t('configNames.reload'));", "showError(t('configNames.reload'));"],
    ['le modèle non ouvert n\'a plus son bouton', 'session', "offerReload(t('models.notOpened.title'), t('models.failed'));", "showNotice(t('models.failed'));"],
    ['la réponse à GFS attend la fenêtre', 'session', "offerReload(t('models.notOpened.title'), t('models.failed')); // jamais attendue", "await offerReload(t('models.notOpened.title'), t('models.failed')); // jamais attendue"],
    ['`offerReload` ne rattrape plus un échec', 'session', "gesture: 'reload' }).catch((e) => console.warn('[GristBI] la fenêtre « Recharger » a échoué', e));", "gesture: 'reload' });"],
    ['`onClose` ne passe plus la demande', 'core', 'GfsLink.onClose((request) => closeAfterFlush(request));', 'GfsLink.onClose(() => closeAfterFlush());'],
    ['le lien n\'est pas branché sur les gestes', 'core', 'GristBI.gfsGestures.attach(S.gfsLinkReady);', ''],
    ['bootstrap : plus de branche « rechargement »', 'main', "} else if (opening && opening.raison === 'rechargement') {", '} else if (opening && opening.raison === "autre") {'],
    ['bootstrap : un rechargement ouvre un rapport vierge', 'main', 'if (!(await reopenAfterReload())) await connectToFirstTable();', 'await openBlankReport();'],
    ['bootstrap : la branche « rechargement » passe après le rapport vierge', 'main', "} else if (opening) {\n      await openBlankReport();", "} else if (opening && opening.raison !== 'rechargement') {\n      await openBlankReport();"],
    ['le module écrit une adresse', 'gestures', "const GESTURES = Object.freeze(", "const SITE = 'https://gfs.example/';\n  const GESTURES = Object.freeze("],
    ['le module touche au DOM', 'gestures', 'function create(deps) {', 'function create(deps) {\n    document.createElement(\'div\');']
  ];
  for (const [label, key, from, to] of WIRING_FAULTS) {
    assert.ok(base[key].includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans la source « ${key} »`);
    let caught = false;
    try { wiringChecks(Object.assign({}, base, { [key]: base[key].replace(from, to) })); } catch (e) { caught = true; }
    assert.ok(caught, `version fautive non vue : ${label}`);
    seen += 1;
  }
  // L'ordre des scripts : le module avant `extensions.js`, ou absent d'une page, est vu.
  for (const [label, transform] of [
    ['le module est chargé après main-core.js', (text) => text.replace('<script src="js/gfs-gestures.js"></script>\n', '').replace('<script src="js/main-core.js"></script>', '<script src="js/main-core.js"></script>\n  <script src="js/gfs-gestures.js"></script>')],
    ['le module n\'est pas chargé par la page', (text) => text.replace('  <script src="js/gfs-gestures.js"></script>\n', '')]
  ]) {
    const original = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
    const changed = transform(original);
    assert.notStrictEqual(changed, original, `version fautive « ${label} » : rien n'a changé`);
    const at = ['js/extensions.js', 'js/gfs-gestures.js', 'js/main-core.js'].map((name) => changed.indexOf(`<script src="${name}"></script>`));
    const inOrder = at[0] > 0 && at[1] > at[0] && at[2] > at[1];
    assert.ok(!inOrder, `version fautive non vue : ${label}`);
    seen += 1;
  }
  console.log(`OK ${seen} versions fautives, toutes vues`);
  console.log('\nTous les essais des boutons « Ouvrir Apps et extensions » et « Recharger » sont passés.');
})().catch((e) => { console.error(e); process.exit(1); });
