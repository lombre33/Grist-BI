/*
 * Les boutons « jamais d'impasse » qui appellent GFS (consigne GFS 042, règle 17 du guide des apps ; kit 0.49.0+ : `GfsLink.openApps()` et `GfsLink.reload()`).
 *
 * Une phrase de cette app qui renvoie vers GFS (« ouvrez Apps et extensions dans GFS », « rechargez la page ») a son bouton : la fenêtre porte le geste, un clic l'accomplit.
 *   GristBI.gfsGestures.offer({ title, message, gesture }) -> Promise<{ shown, clicked?, ok?, why? }>
 *     gesture : 'openApps' (la fenêtre « Apps et extensions » de GFS s'ouvre par-dessus l'app, qui reste en place) ou 'reload' (GFS refait le cadre de l'app : elle s'enregistre
 *               d'abord, voir `closeAfterFlush` dans js/main-session.js, puis revient).
 *
 * Trois cas, jamais une impasse de plus :
 *  - GFS héberge l'app ET sait le geste : une fenêtre du kit (message, bouton du geste, « Fermer »), le clic appelle le geste ;
 *  - l'app tourne seule (`Error('GFS absent')`) ou GFS est d'avant le geste (`GFS_INCONNU`) : le bouton reste, GRISÉ par le kit (`confirmReason`, kit 0.52.0 : en pointillé, ne ferme
 *    rien) ; un clic écrit POURQUOI sous le message (« n'est disponible que dans GFS ») ;
 *  - GFS refuse ou ne répond pas : la phrase le dit et invite à réessayer (jamais un échec muet). Une personne qui reste (`reload()` rend `false` : elle a gardé une modification que
 *    l'app ne peut pas écrire) n'a rien à lire : elle vient de choisir.
 *   GristBI.gfsGestures.explainStandalone(fonction, extension) : la fenêtre d'une fonction grisée hors de GFS, en deux temps (ce qu'elle demande, puis « Comment faire ? »).
 * Ce fichier ne lit que le lien du kit reçu par `attach` (la promesse de js/main-core.js) : testable sous Node avec un faux lien (`dev-tests/test-gfs-gestures.js`).
 */
(function (global) {
  'use strict';

  const GESTURES = Object.freeze({ openApps: 'gfs.openApps', reload: 'gfs.reload' });

  function create(deps) {
    let link = null;
    let attached = Promise.resolve(null);

    const dialogs = () => deps.dialogs();
    const t = (key, vars) => deps.t(key, vars);

    function isKnown(gesture) { return Object.prototype.hasOwnProperty.call(GESTURES, gesture); }

    // Le lien sait-il ce geste ? Vrai seulement quand GFS héberge l'app et que le kit a la fonction (un kit d'avant la 0.49.0 ne l'a pas).
    function canTry(gesture) {
      return !!(link && link.hosted && isKnown(gesture) && typeof link[gesture] === 'function');
    }

    // Accomplit le geste : { ok: true, value } ou { ok: false, why } avec `why` = 'absent' (app seule), 'unknown' (GFS d'avant), 'failed' (refus, pas de réponse…).
    async function run(gesture) {
      await attached;
      if (!canTry(gesture)) return { ok: false, why: 'absent' };
      try {
        return { ok: true, value: await link[gesture]() };
      } catch (e) {
        const code = e && e.code;
        if (code === 'GFS_INCONNU') return { ok: false, why: 'unknown', code };
        if (e && /\babsent$/.test(String(e.message))) return { ok: false, why: 'absent' }; // le kit rejette hors de la suite par un « … absent »
        console.warn('[GristBI] GFS n\'a pas pu faire « ' + gesture + ' »', e);
        return { ok: false, why: 'failed', code };
      }
    }

    async function offer(opts) {
      if (!opts || !isKnown(opts.gesture)) throw new Error('geste inconnu : ' + (opts && opts.gesture));
      await attached;
      const label = t(GESTURES[opts.gesture]);
      if (!canTry(opts.gesture)) {
        // Le bouton reste là, GRISÉ par le kit (`confirmReason`, kit 0.52.0, consigne 047) : un clic écrit la raison sous le message, jamais un bouton qui disparaît.
        await dialogs().confirm({
          title: opts.title, message: opts.message, confirmLabel: label, cancelLabel: t('dialog.close'),
          confirmReason: t('gfs.gesture.unavailable', { button: label })
        });
        return { shown: 'unavailable' };
      }
      const wanted = await dialogs().confirm({ title: opts.title, message: opts.message, confirmLabel: label, cancelLabel: t('dialog.close') });
      if (wanted !== true) return { shown: 'offered', clicked: false };
      const result = await run(opts.gesture);
      if (result.ok) return { shown: 'offered', clicked: true, ok: true, value: result.value };
      await dialogs().notice({
        title: opts.title,
        message: t(result.why === 'failed' ? 'gfs.gesture.failed' : 'gfs.gesture.unavailable', { button: label })
      });
      return { shown: 'offered', clicked: true, ok: false, why: result.why };
    }

    // Une fonction grisée hors de la suite : ce qu'elle demande, en une phrase ; « Comment faire ? » ouvre la marche à suivre dans une seconde fenêtre (audit de l'interface,
    // changement 12 : tout à la fois faisait 430 signes). `feature` et `extension` = des noms déjà traduits.
    async function explainStandalone(feature, extension) {
      const wantsSteps = await dialogs().confirm({
        title: t('ext.standalone.title'),
        message: t('ext.standalone.body', { feature, extension }),
        confirmLabel: t('ext.standalone.how'),
        cancelLabel: t('dialog.close')
      });
      if (wantsSteps === true) await dialogs().notice({ title: t('ext.standalone.steps.title'), message: t('ext.standalone.steps') });
      return wantsSteps === true;
    }

    // `promesse` : celle de js/main-core.js (le lien du kit, ou null). On attend aussi la réponse de GFS (`link.ready`) : avant, `hosted` n'est pas encore fiable.
    function attach(promesse) {
      attached = Promise.resolve(promesse).then(async (theLink) => {
        link = theLink || null;
        if (link && link.ready) { try { await link.ready; } catch (e) { /* GFS muet : le geste dira son refus */ } }
        return link;
      }).catch(() => null);
      return attached;
    }

    return { GESTURES, canTry, run, offer, explainStandalone, attach };
  }

  const api = { create, GESTURES };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (global && typeof document !== 'undefined') {
    const GristBI = global.GristBI || (global.GristBI = {});
    GristBI.gfsGestures = create({ dialogs: () => GristBI.dialogs, t: (key, vars) => GristBI.i18n.t(key, vars) });
  }
})(typeof window !== 'undefined' ? window : globalThis);
