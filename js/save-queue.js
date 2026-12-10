/*
 * Toujours enregistré (règle 16 du guide des apps de GFS ; consigne GFS 036, décision du porteur du 03/12/2026 : « on est cloud : dès que la personne fait une action, on enregistre,
 * toujours »). Le moteur d'écriture du rapport : pur JS, sans DOM ni Grist, testable sous Node (dev-tests/test-save-queue.js) ; js/main-session.js lui donne ce qu'il écrit
 * (`write`) et c'est lui qui décide QUAND, comme le fait `Autosave` du kit (kit/js/autosave.js, 0.42.0) — ce widget garde le sien parce que ce qu'il écrit est une COPIE de l'état
 * prise au geste (table, rapport, onglets), pas « l'état d'aujourd'hui » (il y en a donc une par rapport, `key`), et qu'il doit marcher sans le kit.
 *
 * Ce que ce module garantit :
 *   - UNE écriture à la fois : un geste fait pendant une écriture en programme une autre, qui part quand la première a fini (avant, deux écritures pouvaient courir ensemble et un
 *     rapport neuf recevait deux lignes) ;
 *   - un instant après le dernier geste (`delay`, 600 ms), jamais plus de `maxWait` (2,5 s) après le premier geste non écrit : une suite de gestes sans pause s'écrit quand même ;
 *   - le premier geste sur un rapport qui n'a pas encore de ligne s'écrit tout de suite (`touch(payload, { immediate: true })`) ;
 *   - une écriture refusée se réessaie (`retry` : 1 s, 3 s, 8 s, puis toutes les `retryEvery` = 30 s) et l'état le dit (`error`) tant que ce qui a été fait n'est pas écrit ;
 *     un refus qui ne passera pas en réessayant (`isPermanent` : droits, noms de colonne) n'est PAS réessayé seul : il est lâché (état `refused`), l'appelant l'a dit à la personne,
 *     et ce qui attend derrière continue (le rapport partagé en lecture seule ne bloque pas le rapport qu'on peut écrire) ;
 *   - ce qui n'est pas écrit n'est JAMAIS perdu par un refus qui peut passer : l'écriture reste en attente, à sa place (sauf si un geste plus récent SUR LE MÊME RAPPORT la remplace :
 *     chaque écriture porte l'état entier) ;
 *   - `flush()` écrit tout de suite ce qui attend (et laisse finir une écriture en cours) et rend vrai quand rien ne peut plus être écrit en réessayant, faux quand Grist refuse encore ;
 *   - `guardPage` fait partir ce qui attend quand la page est cachée ou quittée, sans attendre la réponse (la page peut disparaître).
 *
 * AUCUN TEXTE EN DUR : l'interface (bandeau « non enregistré », question à la fermeture) est dans js/main-session.js et js/i18n.js.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.GristBI = root.GristBI || {};
    root.GristBI.saveQueue = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DELAY = 600; // ms après le dernier geste
  const MAX_WAIT = 2500; // ms au plus après le premier geste non écrit (règle 16, point b)
  const RETRY = Object.freeze([1000, 3000, 8000]); // les attentes avant chaque nouvel essai après un refus
  const RETRY_EVERY = 30000; // puis un essai toutes les 30 s : jamais abandonné, jamais un appel refusé par seconde

  function createSaveQueue(options) {
    const opts = options || {};
    if (typeof opts.write !== 'function') throw new TypeError('createSaveQueue : `write` est une fonction');
    const write = opts.write;
    const isPermanent = typeof opts.isPermanent === 'function' ? opts.isPermanent : () => false;
    const delay = Number.isFinite(opts.delay) ? opts.delay : DELAY;
    const maxWait = Number.isFinite(opts.maxWait) ? opts.maxWait : MAX_WAIT;
    const retry = Array.isArray(opts.retry) ? opts.retry : RETRY;
    const retryEvery = Number.isFinite(opts.retryEvery) ? opts.retryEvery : RETRY_EVERY;
    const clock = Object.assign({
      now: () => Date.now(),
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (id) => clearTimeout(id)
    }, opts.clock);

    // 'saved' (tout est écrit), 'dirty' (une écriture attend), 'saving' (elle est en route), 'error' (refusée, réessayée), 'refused' (le dernier refus ne passera pas, voir plus haut)
    let state = 'saved';
    let pending = new Map(); // une écriture par rapport (`key`), dans l'ordre où les rapports ont été touchés
    let firstAt = 0; // l'heure du premier geste pas encore écrit
    let timer = null;
    let running = null;
    let failures = 0;
    let refusals = 0;
    const listeners = new Set();

    function setState(next) {
      if (next === state) return;
      state = next;
      Array.from(listeners).forEach((fn) => { try { fn(state); } catch (e) { /* un abonné qui lève ne retient pas l'écriture */ } });
    }

    function clearTimer() {
      if (timer === null) return;
      clock.clearTimeout(timer);
      timer = null;
    }

    function schedule(ms) {
      clearTimer();
      timer = clock.setTimeout(() => { timer = null; run(); }, ms);
    }

    // Le délai d'un geste : un instant après le dernier, sans dépasser `maxWait` depuis le premier non écrit.
    function gestureWait() {
      return Math.max(0, Math.min(delay, firstAt + maxWait - clock.now()));
    }

    function retryWait() {
      return retry[failures - 1] !== undefined ? retry[failures - 1] : retryEvery;
    }

    // Une écriture, jamais deux : appelée pendant l'une d'elles, elle rend la sienne.
    function run() {
      clearTimer();
      if (running) return running;
      if (!pending.size) return Promise.resolve();
      const key = pending.keys().next().value;
      const payload = pending.get(key);
      pending.delete(key);
      firstAt = pending.size ? clock.now() : 0; // un geste fait pendant l'écriture relance l'horloge
      setState('saving');
      running = (async () => {
        let failed = false;
        let permanent = false;
        try {
          await write(payload);
        } catch (error) {
          failed = true;
          try { permanent = Boolean(isPermanent(error)); } catch (e) { permanent = false; }
        }
        running = null;
        if (!failed) {
          failures = 0;
          if (pending.size) { setState('dirty'); schedule(gestureWait()); } else setState('saved');
          return;
        }
        if (permanent) {
          // Lâchée : réessayer ne la ferait pas passer. L'appelant l'a dite ; ce qui attend derrière part.
          refusals += 1;
          if (pending.size) { setState('dirty'); schedule(gestureWait()); } else setState('refused');
          return;
        }
        failures += 1;
        const newer = pending.has(key); // un geste plus récent sur ce rapport a pris la place : c'est lui qui part, pas un nouvel essai de l'ancien
        if (!newer) pending = new Map([[key, payload]].concat(Array.from(pending))); // refusée : elle reste à écrire, la première
        if (!firstAt) firstAt = clock.now();
        setState('error');
        schedule(newer ? Math.max(delay, gestureWait()) : retryWait());
      })();
      return running;
    }

    // La personne vient de faire quelque chose : `payload` est ce qu'il faut écrire (l'état entier du rapport `key`, il remplace celui qui attendait pour ce rapport).
    // `immediate` : sans attendre (rapport neuf, première écriture).
    function touch(payload, touchOptions) {
      const o = touchOptions || {};
      const key = o.key === undefined ? '' : String(o.key);
      pending.set(key, payload); // un rapport déjà en attente garde sa place dans l'ordre
      if (!firstAt) firstAt = clock.now();
      if (state === 'saved' || state === 'refused') setState('dirty');
      if (running) return; // la fin de l'écriture en cours programme la suivante
      if (o.immediate && state !== 'error') { schedule(0); return; } // jamais pendant un refus : un geste ne hâte pas le nouvel essai prévu
      if (state === 'error' && timer !== null) return; // un nouvel essai est déjà prévu
      schedule(state === 'error' ? Math.max(delay, gestureWait()) : gestureWait());
    }

    // Écrit tout de suite ce qui attend. Vrai quand rien ne peut plus être écrit en réessayant, faux quand Grist refuse encore (rien n'est perdu : l'écriture reste en attente,
    // un nouvel essai est déjà prévu).
    async function flush() {
      clearTimer();
      for (let round = 0; round < 50 && (pending.size || running); round++) {
        await run();
        if (state === 'error') return false;
      }
      return state !== 'error' && !pending.size && !running;
    }

    // L'app n'écrit plus : plus de minuterie, plus d'abonné.
    function stop() {
      clearTimer();
      listeners.clear();
    }

    // `fn(état)` à chaque changement d'état ; rend de quoi s'en désabonner.
    function onState(fn) {
      listeners.add(fn);
      return () => { listeners.delete(fn); };
    }

    return {
      touch, flush, stop, onState,
      get state() { return state; },
      get dirty() { return state === 'dirty' || state === 'saving' || state === 'error' || pending.size > 0; },
      get waiting() { return pending.size; },
      get failures() { return failures; },
      get refusals() { return refusals; }
    };
  }

  // La page est cachée (autre onglet, autre page de Grist) ou quittée : ce qui attend part tout de suite, sans attendre la réponse. Rend de quoi retirer l'écoute.
  function guardPage(queue, target) {
    const scope = target || (typeof globalThis !== 'undefined' ? globalThis : null);
    if (!scope || typeof scope.addEventListener !== 'function') return () => {};
    const leave = () => { if (queue.dirty) { queue.flush().catch(() => {}); } };
    const hidden = () => { if (scope.document && scope.document.visibilityState === 'hidden') leave(); };
    scope.addEventListener('pagehide', leave);
    scope.addEventListener('visibilitychange', hidden);
    return () => {
      scope.removeEventListener('pagehide', leave);
      scope.removeEventListener('visibilitychange', hidden);
    };
  }

  return { createSaveQueue, guardPage, DELAY, MAX_WAIT, RETRY, RETRY_EVERY };
});
