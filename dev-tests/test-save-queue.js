/*
 * Toujours enregistré (règle 16 du guide des apps de GFS, consigne GFS 036, 10/12/2026) — sans navigateur ni Grist :
 *   node dev-tests/test-save-queue.js
 *
 *  - `js/save-queue.js` (pur) joué avec une HORLOGE FAUSSE (rien n'est mesuré à l'heure réelle) : un geste s'écrit 600 ms après, une suite de gestes sans pause s'écrit quand même
 *    au plus 2,5 s après le premier (règle 16 b), UNE écriture à la fois, le premier geste d'un rapport neuf part tout de suite, une écriture refusée se réessaie (1 s, 3 s, 8 s, puis
 *    30 s) sans jamais être perdue ni remplacer un geste plus récent, un refus définitif (droits) est lâché et ne bloque pas un autre rapport, `flush` (la fermeture) rend vrai ou faux
 *    selon ce qui reste, la garde de page (`pagehide`, onglet caché) fait partir ce qui attend ;
 *  - le câblage lu dans les sources (js/main-session.js : plus de minuterie à la main, une écriture par rapport, le rapport neuf n'est jamais écrit deux fois ; js/main-core.js : la
 *    fermeture demande quand Grist refuse ; bandeau « non enregistré », textes fr/en, ordre des scripts dans index.html et harness.html) ;
 *  - des fautes volontaires : chacune doit être vue par au moins un des contrôles ci-dessus.
 * Le geste réel (deux gestes pendant une première écriture lente = UNE seule ligne ; une écriture refusée puis réessayée) se joue dans Chromium : `dev-tests/test-browser.js`
 * (scénarios « toujours enregistré »).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.join(__dirname, '..');
const QUEUE_SOURCE = fs.readFileSync(path.join(ROOT, 'js/save-queue.js'), 'utf8');

function load(source) {
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(source, sandbox, { filename: 'save-queue.js' });
  return sandbox.module.exports;
}

const J = (x) => JSON.stringify(x);

// Une promesse qui ne se résout jamais ne fait pas échouer Node : il QUITTE avec le code 0, sans un mot (piège n°57 f). Une montre fait donc échouer l'essai, et chaque file
// fautive est jouée sous un délai : une file qui reste en attente de ce qui ne viendra pas est « vue » comme fautive.
const watchdog = setTimeout(() => { console.error('ÉCHEC toujours enregistré : l\'essai ne finit pas (promesse jamais résolue ?)'); process.exit(1); }, 90000);
// Une file fautive peut laisser échapper une exception hors de toute promesse attendue : elle ne doit pas arrêter l'essai (c'est la « faute vue »), mais la vraie file, elle, n'en laisse aucune.
let phase = 'real';
const strays = [];
process.on('unhandledRejection', (error) => { if (phase === 'real') strays.push(error); });
function within(ms, promise) {
  let timer;
  const stop = new Promise((resolve, reject) => { timer = setTimeout(() => reject(new Error('ne finit pas')), ms); });
  return Promise.race([promise, stop]).finally(() => clearTimeout(timer));
}

// Les microtâches se vident à la main : rien ne dépend de l'heure réelle.
async function settle() { for (let i = 0; i < 40; i++) await Promise.resolve(); }

function createClock() {
  let now = 1000;
  let seq = 0;
  const timers = new Map();
  return {
    now: () => now,
    setTimeout(fn, ms) { const id = ++seq; timers.set(id, { at: now + Math.max(0, ms), fn, id }); return id; },
    clearTimeout(id) { timers.delete(id); },
    get timers() { return timers.size; },
    async advance(ms) {
      const target = now + ms;
      let fired = 0;
      for (;;) {
        if (++fired > 2000) throw new Error('trop de minuteries : la file tourne en boucle'); // une file qui boucle est « vue » comme fautive, jamais un essai qui ne finit pas
        await settle();
        let next = null;
        for (const timer of timers.values()) {
          if (timer.at <= target && (!next || timer.at < next.at || (timer.at === next.at && timer.id < next.id))) next = timer;
        }
        if (!next) break;
        timers.delete(next.id);
        now = Math.max(now, next.at);
        next.fn();
      }
      now = target;
      await settle();
    }
  };
}

// Une écriture qu'on pilote : `behave(payload)` dit 'ok', 'fail' (refus qui peut passer), 'perm' (refus définitif) ou 'hold' (reste en route jusqu'à `release`).
function rig(Q, extra) {
  const clock = createClock();
  const r = { clock, calls: [], active: 0, maxActive: 0, held: [], behave: () => 'ok', states: [] };
  const write = async (payload) => {
    r.calls.push({ payload, at: clock.now() });
    r.active += 1;
    r.maxActive = Math.max(r.maxActive, r.active);
    try {
      const how = r.behave(payload);
      if (how === 'hold') await new Promise((resolve, reject) => { r.held.push({ resolve, reject, payload }); });
      else if (how === 'fail') throw new Error('refus (peut passer)');
      else if (how === 'perm') throw Object.assign(new Error('refus définitif'), { permanent: true });
    } finally { r.active -= 1; }
  };
  r.q = Q.createSaveQueue(Object.assign({ write, isPermanent: (e) => Boolean(e && e.permanent), clock }, extra || {}));
  r.q.onState((s) => r.states.push(s));
  r.at = (i) => (r.calls[i] ? r.calls[i].at - 1000 : null); // le moment de l'écriture n°i, depuis le départ
  return r;
}

async function checkQueue(Q) {
  const bad = [];
  const eq = (label, got, want) => { if (J(got) !== J(want)) bad.push(label + ' : ' + J(got) + ', attendu ' + J(want)); };
  const ok = (label, cond) => { if (!cond) bad.push(label); };

  // --- Un geste : 600 ms après, pas avant
  {
    const r = rig(Q);
    ok('état de départ', r.q.state === 'saved' && !r.q.dirty);
    r.q.touch({ n: 1 }, { key: 'a' });
    eq('un geste : état', r.q.state, 'dirty');
    await r.clock.advance(599);
    eq('un geste : rien avant 600 ms', r.calls.length, 0);
    await r.clock.advance(1);
    eq('un geste : écrit à 600 ms', [r.calls.length, r.at(0)], [1, 600]);
    eq('un geste : écrit', r.q.state, 'saved');
    eq('un geste : les états', r.states, ['dirty', 'saving', 'saved']);
    await r.clock.advance(60000);
    eq('un geste : écrit UNE fois', r.calls.length, 1);
    eq('un geste : plus de minuterie', r.clock.timers, 0);
  }

  // --- Deux gestes rapprochés : un seul écrit, le plus récent, 600 ms après le dernier
  {
    const r = rig(Q);
    r.q.touch({ n: 1 }, { key: 'a' });
    await r.clock.advance(400);
    r.q.touch({ n: 2 }, { key: 'a' });
    await r.clock.advance(599);
    eq('deux gestes : rien avant 600 ms après le dernier', r.calls.length, 0);
    await r.clock.advance(1);
    eq('deux gestes : une écriture, la plus récente, à 1 000 ms', [r.calls.map((c) => c.payload.n), r.at(0)], [[2], 1000]);
  }

  // --- Règle 16 (b) : une suite de gestes SANS pause s'écrit quand même, 2,5 s au plus après le premier geste pas encore écrit
  {
    const r = rig(Q);
    let touched = 0;
    const touchAt = (n) => (n - 1) * 200; // le n-ième geste a eu lieu à cet instant (depuis le départ)
    for (let t = 0; t < 10000; t += 200) { r.q.touch({ n: ++touched }, { key: 'a' }); await r.clock.advance(200); }
    ok('suite de gestes : au moins trois écritures en 10 s (' + r.calls.length + ')', r.calls.length >= 3);
    eq('suite de gestes : la première à 2,5 s', r.at(0), 2500);
    let covered = 0; // le dernier geste déjà écrit
    r.calls.forEach((c, i) => {
      const waited = r.at(i) - touchAt(covered + 1);
      ok('suite de gestes : l\'écriture ' + i + ' part ' + waited + ' ms après le premier geste pas encore écrit (2 500 au plus)', waited <= 2500);
      covered = c.payload.n;
    });
    await r.clock.advance(5000);
    eq('suite de gestes : tout est écrit', [r.q.state, r.calls[r.calls.length - 1].payload.n], ['saved', touched]);
  }

  // --- Jamais deux écritures à la fois ; un geste fait pendant l'écriture part APRÈS elle
  {
    const r = rig(Q);
    r.behave = (p) => (p.n === 1 ? 'hold' : 'ok');
    r.q.touch({ n: 1 }, { key: 'a', immediate: true });
    await r.clock.advance(0);
    eq('écriture lente : en route', [r.calls.length, r.q.state], [1, 'saving']);
    r.q.touch({ n: 2 }, { key: 'a' });
    r.q.touch({ n: 3 }, { key: 'a' });
    await r.clock.advance(5000);
    eq('écriture lente : rien ne part pendant qu\'elle tourne', r.calls.length, 1);
    r.held[0].resolve();
    await r.clock.advance(600);
    eq('écriture lente : puis UNE écriture, la plus récente', r.calls.map((c) => c.payload.n), [1, 3]);
    eq('écriture lente : jamais deux à la fois', r.maxActive, 1);
    eq('écriture lente : fini', r.q.state, 'saved');
  }

  // --- Le premier geste d'un rapport neuf part tout de suite
  {
    const r = rig(Q);
    r.q.touch({ n: 1 }, { key: 'new', immediate: true });
    await r.clock.advance(0);
    eq('rapport neuf : écrit tout de suite', [r.calls.length, r.at(0)], [1, 0]);
  }

  // --- Une écriture refusée : réessayée à 1 s, 3 s, 8 s, puis toutes les 30 s ; dite ; jamais perdue
  {
    const r = rig(Q);
    r.behave = () => 'fail';
    r.q.touch({ n: 1 }, { key: 'a' });
    await r.clock.advance(600);
    eq('refus : un essai, dit', [r.calls.length, r.q.state, r.q.dirty], [1, 'error', true]);
    await r.clock.advance(999);
    eq('refus : pas de nouvel essai avant 1 s', r.calls.length, 1);
    await r.clock.advance(1);
    eq('refus : 2e essai 1 s après', [r.calls.length, r.at(1)], [2, 1600]);
    await r.clock.advance(3000);
    eq('refus : 3e essai 3 s après', [r.calls.length, r.at(2)], [3, 4600]);
    await r.clock.advance(8000);
    eq('refus : 4e essai 8 s après', [r.calls.length, r.at(3)], [4, 12600]);
    await r.clock.advance(29999);
    eq('refus : puis pas avant 30 s', r.calls.length, 4);
    await r.clock.advance(1);
    eq('refus : 5e essai 30 s après', [r.calls.length, r.at(4)], [5, 42600]);
    await r.clock.advance(30000);
    eq('refus : et ainsi de suite', r.calls.length, 6);
    ok('refus : toujours le même geste', r.calls.every((c) => c.payload.n === 1));
    eq('refus : toujours dit', r.q.state, 'error');
    r.behave = () => 'ok';
    await r.clock.advance(30000);
    eq('refus puis succès : écrit', [r.q.state, r.q.dirty, r.q.failures], ['saved', false, 0]);
    eq('refus puis succès : les états', r.states.filter((s, i, a) => a[i - 1] !== s), ['dirty', 'saving', 'error', 'saving', 'error', 'saving', 'error', 'saving', 'error', 'saving', 'error', 'saving', 'error', 'saving', 'saved']);
    await r.clock.advance(60000);
    eq('refus puis succès : plus rien à écrire', r.clock.timers, 0);
  }

  // --- Un geste pendant un refus : il REMPLACE l'écriture refusée (jamais l'ancien état écrit après), sans hâter le nouvel essai
  {
    const r = rig(Q);
    r.behave = (p) => (p.n === 1 ? 'fail' : 'ok');
    r.q.touch({ n: 1 }, { key: 'a' });
    await r.clock.advance(600);
    eq('geste pendant un refus : refusé', [r.calls.length, r.q.state], [1, 'error']);
    await r.clock.advance(100);
    r.q.touch({ n: 2 }, { key: 'a' });
    await r.clock.advance(500);
    eq('geste pendant un refus : pas plus vite que le nouvel essai prévu', r.calls.length, 1);
    await r.clock.advance(400);
    eq('geste pendant un refus : le plus récent part au nouvel essai', [r.calls.map((c) => c.payload.n), r.at(1)], [[1, 2], 1600]);
    eq('geste pendant un refus : écrit', r.q.state, 'saved');
    await r.clock.advance(60000);
    eq('geste pendant un refus : l\'ancien état n\'est jamais écrit après', r.calls.map((c) => c.payload.n), [1, 2]);
  }

  // --- Un geste « tout de suite » (rapport neuf) fait pendant un refus ne hâte pas le nouvel essai
  {
    const r = rig(Q);
    r.behave = () => 'fail';
    r.q.touch({ n: 1 }, { key: 'new', immediate: true });
    await r.clock.advance(0);
    eq('geste immédiat refusé : un essai, dit', [r.calls.length, r.q.state], [1, 'error']);
    r.q.touch({ n: 2 }, { key: 'new', immediate: true });
    r.q.touch({ n: 3 }, { key: 'new', immediate: true });
    await r.clock.advance(900);
    eq('geste immédiat pendant un refus : pas de nouvel essai avant 1 s', r.calls.length, 1);
    await r.clock.advance(100);
    eq('geste immédiat pendant un refus : un seul nouvel essai, avec le plus récent', [r.calls.length, r.calls[1] && r.calls[1].payload.n], [2, 3]);
  }

  // --- Un geste fait pendant qu'une écriture refusée est en route : il garde sa place, l'ancien état n'est pas remis par-dessus
  {
    const r = rig(Q);
    r.behave = (p) => (p.n === 1 ? 'hold' : 'ok');
    r.q.touch({ n: 1 }, { key: 'a', immediate: true });
    await r.clock.advance(0);
    r.q.touch({ n: 2 }, { key: 'a' });
    r.held[0].reject(new Error('refus (peut passer)'));
    await r.clock.advance(0);
    eq('refus pendant un geste : dit', r.q.state, 'error');
    await r.clock.advance(1000);
    eq('refus pendant un geste : c\'est le plus récent qui part, jamais l\'ancien', r.calls.map((c) => c.payload.n), [1, 2]);
    eq('refus pendant un geste : écrit', r.q.state, 'saved');
  }

  // --- Un refus définitif (droits, noms) : lâché, dit, jamais réessayé seul ; il ne bloque pas un autre rapport
  {
    const r = rig(Q);
    r.behave = (p) => (p.key === 'shared' ? 'perm' : 'ok');
    r.q.touch({ key: 'shared', n: 1 }, { key: 'shared' });
    await r.clock.advance(600);
    eq('refus définitif : un essai', [r.calls.length, r.q.state, r.q.refusals], [1, 'refused', 1]);
    await r.clock.advance(120000);
    eq('refus définitif : jamais réessayé seul', r.calls.length, 1);
    eq('refus définitif : plus de minuterie', r.clock.timers, 0);
    r.q.touch({ key: 'mine', n: 2 }, { key: 'mine' });
    r.q.touch({ key: 'shared', n: 3 }, { key: 'shared' });
    await r.clock.advance(5000);
    eq('refus définitif : un autre rapport s\'écrit malgré lui', r.calls.filter((c) => c.payload.key === 'mine').length, 1);
    eq('refus définitif : un nouveau geste sur lui réessaie une fois', r.calls.filter((c) => c.payload.key === 'shared').length, 2);
    eq('refus définitif : fini', r.q.state, 'refused');
    r.behave = () => 'ok';
    r.q.touch({ key: 'shared', n: 4 }, { key: 'shared' });
    await r.clock.advance(600);
    eq('refus définitif levé : écrit', r.q.state, 'saved');
  }

  // --- Plusieurs rapports : une écriture chacun, dans l'ordre où ils ont été touchés ; un refus de A ne laisse pas B passer devant
  {
    const r = rig(Q);
    let refusedOnce = false;
    r.behave = (p) => { if (p.key === 'a' && !refusedOnce) { refusedOnce = true; return 'fail'; } return 'ok'; };
    r.q.touch({ key: 'a', n: 1 }, { key: 'a' });
    r.q.touch({ key: 'b', n: 1 }, { key: 'b' });
    await r.clock.advance(600);
    eq('deux rapports : A d\'abord, il est refusé', r.calls.map((c) => c.payload.key + c.payload.n), ['a1']);
    await r.clock.advance(1000);
    eq('deux rapports : A est réessayé avant B', r.calls.map((c) => c.payload.key + c.payload.n).slice(0, 2), ['a1', 'a1']);
    await r.clock.advance(2000);
    ok('deux rapports : B est écrit une fois A passé', r.calls.some((c) => c.payload.key === 'b'));
    eq('deux rapports : tout est écrit', r.q.state, 'saved');
    eq('deux rapports : une écriture chacun', r.calls.filter((c) => c.payload.key === 'b').length, 1);
  }
  {
    const r = rig(Q);
    r.q.touch({ key: 'a', n: 1 }, { key: 'a' });
    r.q.touch({ key: 'b', n: 1 }, { key: 'b' });
    r.q.touch({ key: 'a', n: 2 }, { key: 'a' });
    await r.clock.advance(5000);
    eq('deux rapports : le même rapport est remplacé et garde sa place', r.calls.map((c) => c.payload.key + c.payload.n), ['a2', 'b1']);
  }

  // --- flush : écrit tout de suite, dit vrai ou faux
  {
    const r = rig(Q);
    r.q.touch({ n: 1 }, { key: 'a' });
    const done = await r.q.flush();
    eq('flush : écrit tout de suite', [done, r.calls.length, r.at(0), r.q.state], [true, 1, 0, 'saved']);
    eq('flush : plus de minuterie', r.clock.timers, 0);
    eq('flush sans rien : vrai', await r.q.flush(), true);
    eq('flush sans rien : aucune écriture de plus', r.calls.length, 1);
  }
  {
    const r = rig(Q);
    r.behave = () => 'hold';
    r.q.touch({ n: 1 }, { key: 'a', immediate: true });
    await r.clock.advance(0);
    let settled = null;
    r.q.flush().then((v) => { settled = v; });
    await r.clock.advance(1000);
    eq('flush pendant une écriture : attend qu\'elle finisse', settled, null);
    r.behave = () => 'ok';
    r.held[0].resolve();
    await r.clock.advance(0);
    eq('flush pendant une écriture : vrai quand elle a fini', [settled, r.q.state], [true, 'saved']);
  }
  {
    const r = rig(Q);
    r.behave = () => 'fail';
    r.q.touch({ n: 1 }, { key: 'a' });
    const done = await r.q.flush();
    eq('flush refusé : faux', [done, r.q.state, r.q.dirty], [false, 'error', true]);
    ok('flush refusé : un nouvel essai est déjà prévu', r.clock.timers === 1);
    r.behave = () => 'ok';
    eq('flush refusé puis accepté : vrai', await r.q.flush(), true);
    eq('flush refusé puis accepté : écrit', r.q.state, 'saved');
  }
  {
    const r = rig(Q);
    r.behave = () => 'perm';
    r.q.touch({ n: 1 }, { key: 'a' });
    eq('flush sur un refus définitif : vrai (rien ne passera en réessayant, l\'appelant l\'a dit)', await r.q.flush(), true);
    eq('flush sur un refus définitif : refusé', r.q.state, 'refused');
  }

  // --- Un `isPermanent` qui lève, une écriture qui lève tout de suite, un abonné qui lève : rien ne casse
  {
    const r = rig(Q, { isPermanent: () => { throw new Error('boum'); } });
    r.behave = () => 'fail';
    r.q.touch({ n: 1 }, { key: 'a' });
    await r.clock.advance(600);
    eq('isPermanent qui lève : refus qui peut passer', r.q.state, 'error');
  }
  {
    const clock = createClock();
    let n = 0;
    const q = Q.createSaveQueue({ write: () => { n += 1; throw new Error('tout de suite'); }, clock });
    q.onState(() => { throw new Error('abonné'); });
    q.touch({}, { key: 'a' });
    await clock.advance(600);
    eq('écriture qui lève sans promesse : refus, dit', [n, q.state], [1, 'error']);
  }
  {
    let threw = false;
    try { Q.createSaveQueue({}); } catch (e) { threw = Boolean(e && e.name === 'TypeError'); }
    ok('sans `write` : refusé', threw);
  }

  // --- stop : plus de minuterie ; onState se désabonne
  {
    const r = rig(Q);
    r.q.touch({ n: 1 }, { key: 'a' });
    r.q.stop();
    eq('stop : plus de minuterie', r.clock.timers, 0);
    await r.clock.advance(5000);
    eq('stop : rien n\'est écrit', r.calls.length, 0);
    const r2 = rig(Q);
    const seen = [];
    const off = r2.q.onState((s) => seen.push(s));
    off();
    r2.q.touch({ n: 1 }, { key: 'a' });
    await r2.clock.advance(600);
    eq('onState : désabonné', seen, []);
  }

  // --- Garde de page : ce qui attend part quand la page est cachée ou quittée
  {
    const listeners = {};
    const scope = { document: { visibilityState: 'visible' }, addEventListener: (n, f) => { (listeners[n] = listeners[n] || []).push(f); }, removeEventListener: (n, f) => { listeners[n] = (listeners[n] || []).filter((x) => x !== f); } };
    const fire = (name) => (listeners[name] || []).forEach((f) => f());
    const r = rig(Q);
    const off = Q.guardPage(r.q, scope);
    fire('pagehide');
    await r.clock.advance(0);
    eq('garde : rien à écrire, rien n\'est écrit', r.calls.length, 0);
    r.q.touch({ n: 1 }, { key: 'a' });
    fire('visibilitychange');
    await r.clock.advance(0);
    eq('garde : onglet encore visible, rien ne part', r.calls.length, 0);
    scope.document.visibilityState = 'hidden';
    fire('visibilitychange');
    await r.clock.advance(0);
    eq('garde : onglet caché, ça part tout de suite', [r.calls.length, r.at(0)], [1, 0]);
    r.q.touch({ n: 2 }, { key: 'a' });
    fire('pagehide');
    await r.clock.advance(0);
    eq('garde : page quittée, ça part tout de suite', r.calls.map((c) => c.payload.n), [1, 2]);
    off();
    eq('garde : écoutes retirées', [(listeners.pagehide || []).length, (listeners.visibilitychange || []).length], [0, 0]);
    eq('garde : sans portée, rien ne plante', typeof Q.guardPage(r.q, {}), 'function');
  }

  // --- Les constantes de la règle 16
  eq('constantes', [Q.DELAY, Q.MAX_WAIT, Array.from(Q.RETRY), Q.RETRY_EVERY], [600, 2500, [1000, 3000, 8000], 30000]);
  return bad;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------------
// Le câblage : lu dans les sources.
function read(file) { return fs.readFileSync(path.join(ROOT, file), 'utf8'); }
const session = read('js/main-session.js');
const core = read('js/main-core.js');
const render = read('js/main-render.js');
const dialogsJs = read('js/dialogs.js');
const indexHtml = read('index.html');
const harnessHtml = read('dev-tests/harness.html');
const i18nSource = require('./lib/helpers.js').readI18n(); // le dictionnaire est coupé en trois fichiers de données (lot 3 de la bêta)
const css = read('css/style.css');

function mutate(source, from, to) {
  if (!source.includes(from)) throw new Error('faute volontaire introuvable (le code a changé ?) : ' + from);
  return source.replace(from, to);
}

function checkWiring(sessionSource, coreSource, dialogsSource, index, harness, i18nText, cssText) {
  const bad = [];
  const ok = (label, cond) => { if (!cond) bad.push(label); };
  const code = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/\s\/\/ .*$/gm, '');
  const sess = code(sessionSource);
  const cor = code(coreSource);

  // main-session.js : plus de minuterie à la main, une file, une écriture par rapport
  ok('main-session.js crée la file d\'écriture', /GristBI\.saveQueue\.createSaveQueue\(\{/.test(sess));
  ok('main-session.js n\'a plus de minuterie d\'enregistrement à la main', !/saveTimer|pendingSave\b/.test(sess));
  ok('main-session.js : scheduleSave passe par la file', /saveQueue\.touch\(/.test(sess));
  ok('main-session.js : une écriture par rapport (clé)', /key:\s*saveKey\(/.test(sess) || /\{\s*key[,:]/.test(sess));
  ok('main-session.js : le premier geste d\'un rapport neuf part tout de suite', /immediate:\s*(p|payload)\.reportId === 'new'|immediate:\s*currentReportId === 'new'/.test(sess));
  ok('main-session.js : flushPendingSave = la file', /function flushPendingSave\(\)\s*\{\s*return saveQueue\.flush\(\);?\s*\}/.test(sess));
  ok('main-session.js : un rapport neuf garde son numéro de série', /newSeq/.test(sess) && /adoptedRows/.test(sess));
  ok('main-session.js : la ligne adoptée sert aux écritures en attente', /adoptedRows\.get\(/.test(sess) && /adoptedRows\.set\(/.test(sess));
  ok('main-session.js : la ligne n\'est adoptée que si c\'est un entier', /Number\.isInteger\(rowId\)/.test(sess));
  ok('main-session.js : les refus qui ne passeront pas sont dits à part', /isPermanent:\s*isPermanentSaveError/.test(sess) && /isNameError\(/.test(sess) && /isAccessRuleRefusal\(/.test(sess));
  ok('main-session.js : l\'état de la file allume le bandeau « non enregistré »', /saveQueue\.onState\(/.test(sess) && /saveErrorWarning\.hidden\s*=/.test(sess));
  ok('main-session.js : la page cachée ou quittée écrit', /saveQueue\.guardPage\(saveQueue\)/.test(sess));
  ok('main-session.js : la fermeture demande quand Grist refuse', /GristBI\.dialogs\.confirm\(/.test(sess) && /confirmLabel:\s*t\('save\.close\.abandon'\)/.test(sess) && /cancelLabel:\s*t\('save\.close\.stay'\)/.test(sess) && /danger:\s*true/.test(sess));
  ok('main-session.js : la fermeture ne demande rien quand tout est écrit (ou refusé pour de bon, déjà dit)', /const saved = await flushPendingSave\(\);\s*if \(saved\) return true;/.test(sess));
  ok('main-session.js : closeAfterFlush est exposé à main-core.js', /closeAfterFlush/.test(sess));
  ok('main-session.js : l\'avertissement des droits n\'est dit qu\'une fois par refus', /sharedReadOnlyWarning\.hidden = false/.test(sess));
  ok('main-session.js : le message « Rechargez la page » reste dit une seule fois', /reloadAsked/.test(sess));

  // main-core.js : la fermeture
  ok('main-core.js : la fermeture passe par closeAfterFlush', /GfsLink\.onClose\(\s*(?:async\s*)?\(\)\s*=>\s*closeAfterFlush\(\)\s*\)/.test(cor));
  ok('main-core.js : plus de « toujours vrai » à la fermeture', !/onClose\(async \(\) => \{\s*await flushPendingSave\(\);\s*return true;/.test(cor));
  ok('main-core.js : le bandeau est exposé', /saveErrorWarning/.test(cor));

  // dialogs.js : le bouton d'annulation peut changer de libellé
  ok('dialogs.js : confirm accepte un libellé d\'annulation', /cancelLabel:\s*opts\.cancelLabel\s*\|\|\s*t\('dialog\.cancel'\)/.test(dialogsSource));

  // index.html et harness.html : le script avant tout fichier qui l'utilise, le bandeau
  for (const [label, html, prefix] of [['index.html', index, 'js/'], ['harness.html', harness, '../js/']]) {
    const at = html.indexOf('<script src="' + prefix + 'save-queue.js"></script>');
    ok(label + ' charge js/save-queue.js', at !== -1);
    const coreAt = html.indexOf('<script src="' + prefix + 'main-core.js"></script>');
    ok(label + ' charge js/save-queue.js avant js/main-core.js', at !== -1 && coreAt !== -1 && at < coreAt);
    ok(label + ' a le bandeau « non enregistré »', /id="save-error-warning"[^>]*role="status"|role="status"[^>]*id="save-error-warning"/.test(html));
    ok(label + ' : le bandeau est caché au départ', /<[^>]*id="save-error-warning"[^>]*\bhidden\b/.test(html));
    ok(label + ' : le bandeau est traduit', /data-i18n="save\.error\.banner"/.test(html));
  }

  // les textes, en français et en anglais
  for (const key of ['save.error.banner', 'save.close.title', 'save.close.message', 'save.close.abandon', 'save.close.stay']) {
    const entry = new RegExp("'" + key.replace(/\./g, '\\.') + "':\\s*\\{\\s*fr:\\s*[\"'`][^\\n]+\\n\\s*en:\\s*[\"'`][^\\n]+");
    ok('js/i18n.js : ' + key + ' en français ET en anglais', entry.test(i18nText));
  }
  ok('css/style.css : le bandeau a son style', /#save-error-warning|\.save-error-warning/.test(cssText) || /warning-banner/.test(cssText));
  return bad;
}

(async () => {
  const failures = [];
  const Q = load(QUEUE_SOURCE);

  for (const bad of await within(20000, checkQueue(Q))) failures.push(bad);
  await new Promise((resolve) => setTimeout(resolve, 20));
  for (const error of strays) failures.push('file : exception échappée de la vraie file : ' + (error && error.message));
  for (const bad of checkWiring(session, core, dialogsJs, indexHtml, harnessHtml, i18nSource, css)) failures.push('câblage : ' + bad);

  // --- Les fautes volontaires de la file : chacune doit être vue
  phase = 'mutants';
  const queueFaults = {
    'plus de plafond de 2,5 s : une suite de gestes n\'écrit jamais': mutate(QUEUE_SOURCE, 'return Math.max(0, Math.min(delay, firstAt + maxWait - clock.now()));', 'return delay;'),
    'deux écritures à la fois': mutate(QUEUE_SOURCE, '      if (running) return running;\n      if (!pending.size) return Promise.resolve();', '      if (!pending.size) return Promise.resolve();'),
    'le premier geste d\'un rapport neuf attend': mutate(QUEUE_SOURCE, "if (o.immediate && state !== 'error') { schedule(0); return; }", ''),
    'une écriture refusée est perdue': mutate(QUEUE_SOURCE, 'if (!newer) pending = new Map([[key, payload]].concat(Array.from(pending)));', ''),
    'une écriture refusée écrase un geste plus récent': mutate(QUEUE_SOURCE, 'if (!newer) pending = new Map([[key, payload]].concat(Array.from(pending)));', 'pending.set(key, payload);'),
    'un refus définitif est réessayé': mutate(QUEUE_SOURCE, 'if (permanent) {', 'if (false) {'),
    'un refus définitif bloque les autres rapports': mutate(QUEUE_SOURCE, 'refusals += 1;', 'refusals += 1; pending = new Map([[key, payload]].concat(Array.from(pending)));'),
    'un refus n\'est pas dit': mutate(QUEUE_SOURCE, "setState('error');\n        schedule(newer", "schedule(newer"),
    'les essais ne s\'espacent pas après le troisième': mutate(QUEUE_SOURCE, ': retryEvery;', ': 0;'),
    'les essais s\'arrêtent après le troisième': mutate(QUEUE_SOURCE, 'schedule(newer ? Math.max(delay, gestureWait()) : retryWait());', 'if (newer || retry[failures - 1] !== undefined) schedule(newer ? Math.max(delay, gestureWait()) : retryWait());'),
    'un geste pendant un refus hâte le nouvel essai': mutate(QUEUE_SOURCE, "if (state === 'error' && timer !== null) return; // un nouvel essai est déjà prévu\n", ''),
    'un geste ne remet pas « en attente »': mutate(QUEUE_SOURCE, "if (state === 'saved' || state === 'refused') setState('dirty');", ''),
    'un geste ne remplace pas celui du même rapport': mutate(QUEUE_SOURCE, 'pending.set(key, payload); // un rapport déjà en attente garde sa place dans l\'ordre', 'pending.delete(key); pending.set(key, payload);'),
    'la fermeture n\'attend pas l\'écriture en cours': mutate(QUEUE_SOURCE, 'round < 50 && (pending.size || running); round++', 'round < 50 && pending.size; round++'),
    'la fermeture dit vrai quand Grist refuse': mutate(QUEUE_SOURCE, "        if (state === 'error') return false;\n      }\n      return state !== 'error' && !pending.size && !running;", '      }\n      return true;'),
    'la fermeture n\'écrit pas tout de suite': mutate(QUEUE_SOURCE, '    async function flush() {\n      clearTimer();\n', '    async function flush() {\n      await new Promise((resolve) => clock.setTimeout(resolve, delay));\n'),
    'stop laisse la minuterie': mutate(QUEUE_SOURCE, '    function stop() {\n      clearTimer();', '    function stop() {'),
    'la page quittée n\'écrit pas': mutate(QUEUE_SOURCE, "    scope.addEventListener('pagehide', leave);\n", ''),
    'l\'onglet visible écrit comme s\'il était caché': mutate(QUEUE_SOURCE, "scope.document.visibilityState === 'hidden'", 'true'),
    'un abonné qui lève arrête l\'écriture': mutate(QUEUE_SOURCE, 'try { fn(state); } catch (e) { /* un abonné qui lève ne retient pas l\'écriture */ }', 'fn(state);'),
    'un `isPermanent` qui lève arrête la file': mutate(QUEUE_SOURCE, 'try { permanent = Boolean(isPermanent(error)); } catch (e) { permanent = false; }', 'permanent = Boolean(isPermanent(error));'),
    'le compte d\'échecs ne repart pas à zéro': mutate(QUEUE_SOURCE, '          failures = 0;\n', ''),
    'un geste immédiat pendant un refus hâte le nouvel essai': mutate(QUEUE_SOURCE, "if (o.immediate && state !== 'error') {", 'if (o.immediate) {'),
    'les écritures de rapports différents se mélangent': mutate(QUEUE_SOURCE, "const key = o.key === undefined ? '' : String(o.key);", "const key = '';")
  };
  for (const [name, source] of Object.entries(queueFaults)) {
    let seen = 0;
    try { seen = (await within(5000, checkQueue(load(source)))).length; } catch (e) { seen = 1; } // une file qui plante ou ne finit pas est « vue » aussi
    if (seen === 0) failures.push('FAUTE NON VUE (file) : ' + name);
  }

  // --- Les fautes volontaires du câblage
  const wiringFaults = {
    'la minuterie à la main est revenue': () => checkWiring(session + '\nlet saveTimer = null;', core, dialogsJs, indexHtml, harnessHtml, i18nSource, css),
    'le rapport neuf n\'a plus de numéro de série': () => checkWiring(mutate(session, 'adoptedRows.get(', 'adoptedRowsX.get('), core, dialogsJs, indexHtml, harnessHtml, i18nSource, css),
    'une ligne qui n\'est pas un entier est adoptée': () => checkWiring(mutate(session, 'Number.isInteger(rowId)', 'true'), core, dialogsJs, indexHtml, harnessHtml, i18nSource, css),
    'les refus définitifs ne sont plus reconnus': () => checkWiring(mutate(session, 'isPermanent: isPermanentSaveError', 'isPermanent: () => false'), core, dialogsJs, indexHtml, harnessHtml, i18nSource, css),
    'le bandeau n\'est plus allumé': () => checkWiring(mutate(session, 'saveErrorWarning.hidden =', 'saveErrorWarningX.hidden ='), core, dialogsJs, indexHtml, harnessHtml, i18nSource, css),
    'la page quittée n\'écrit plus': () => checkWiring(mutate(session, 'saveQueue.guardPage(saveQueue)', 'void saveQueue'), core, dialogsJs, indexHtml, harnessHtml, i18nSource, css),
    'la fermeture dit toujours oui': () => checkWiring(session, mutate(core, 'GfsLink.onClose(() => closeAfterFlush())', 'GfsLink.onClose(async () => { await flushPendingSave(); return true; })'), dialogsJs, indexHtml, harnessHtml, i18nSource, css),
    'la fermeture ne propose plus « Rester »': () => checkWiring(mutate(session, "cancelLabel: t('save.close.stay')", "cancelLabelX: t('save.close.stay')"), core, dialogsJs, indexHtml, harnessHtml, i18nSource, css),
    'le dialogue ne change pas le bouton d\'annulation': () => checkWiring(session, core, dialogsJs.replace('cancelLabel: opts.cancelLabel ||', 'cancelLabel:'), indexHtml, harnessHtml, i18nSource, css),
    'index.html sans le script': () => checkWiring(session, core, dialogsJs, indexHtml.replace('<script src="js/save-queue.js"></script>', ''), harnessHtml, i18nSource, css),
    'harness.html sans le script': () => checkWiring(session, core, dialogsJs, indexHtml, harnessHtml.replace('<script src="../js/save-queue.js"></script>', ''), i18nSource, css),
    'le script arrive après js/main-core.js': () => checkWiring(session, core, dialogsJs, indexHtml.replace('<script src="js/save-queue.js"></script>', '').replace('<script src="js/main-core.js"></script>', '<script src="js/main-core.js"></script><script src="js/save-queue.js"></script>'), harnessHtml, i18nSource, css),
    'le bandeau n\'est pas dans la page': () => checkWiring(session, core, dialogsJs, indexHtml.replace('id="save-error-warning"', 'id="autre"'), harnessHtml, i18nSource, css),
    'le bandeau est visible au départ': () => checkWiring(session, core, dialogsJs, indexHtml.replace(/(<[^>]*id="save-error-warning"[^>]*)\bhidden\b/, '$1'), harnessHtml, i18nSource, css),
    'un texte manque en anglais': () => checkWiring(session, core, dialogsJs, indexHtml, harnessHtml, i18nSource.replace(/('save\.close\.stay':\s*\{\s*fr:[^\n]+\n\s*)en:/, '$1enX:'), css)
  };
  for (const [name, run] of Object.entries(wiringFaults)) {
    let bad;
    try { bad = run(); } catch (e) { bad = [String(e && e.message)]; }
    if (bad.length === 0) failures.push('FAUTE NON VUE (câblage) : ' + name);
  }

  phase = 'real';
  clearTimeout(watchdog);
  if (failures.length) {
    console.error('ÉCHEC toujours enregistré :\n  - ' + failures.join('\n  - '));
    process.exit(1);
  }
  console.log('OK toujours enregistré — file d\'écriture (600 ms, 2,5 s au plus, une à la fois, rapport neuf tout de suite, refus réessayés et dits, refus définitif lâché, fermeture, page quittée), câblage, textes, ' + (Object.keys(queueFaults).length + Object.keys(wiringFaults).length) + ' fautes volontaires, toutes vues');
})().catch((e) => { console.error('ÉCHEC toujours enregistré (essai lui-même) :', e); process.exit(1); });
