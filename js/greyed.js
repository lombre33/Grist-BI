/*
 * Le grisé de ce widget : UN seul rendu pour tout ce que l'état de la page ou du document ne permet pas encore (consigne GFS 047,
 * « un seul grisé » ; changement 8 de l'audit de l'interface du 23/12/2026). Le rendu (bord en pointillé, texte discret, aucune
 * transparence) et le comportement (`aria-disabled` et non `disabled`, la raison en infobulle, un clic qui EXPLIQUE au lieu de faire le
 * geste) sont ceux du kit (`Components.grey`, `kit/css/composants.css` : `.gf-greyed`) ; ce fichier ne les recopie pas, il les demande au
 * chargeur (`GristBI.loader.module('kit-composants')`) et ne fait que dire la raison dans la langue de l'interface.
 *
 *   GristBI.greyed.set(element, raison)   grise l'élément ; `raison` vide : il redevient normal (un texte déjà traduit, jamais une clé)
 *   GristBI.greyed.set(element, raison, { silent: true })   idem, mais un clic ne dit rien (une entrée de menu : la raison est dans son infobulle)
 *   GristBI.greyed.is(element)            vrai tant qu'il est grisé
 *
 * Le kit se charge à la demande : tant qu'il n'est pas là, un <button> reste désactivé pour de bon (il ne fait rien) et porte la classe
 * du grisé ; dès qu'il est là, l'élément passe à `aria-disabled` (il garde le focus et explique). Sans le kit (page ouverte en `file://`,
 * dossier `kit/` absent) il reste désactivé, avec sa raison en infobulle : le geste n'est jamais fait par erreur.
 * Les champs de saisie (<input>, <select>) ne passent PAS par ici : un champ qu'on ne peut pas remplir reste `disabled`.
 */
(function (global) {
  'use strict';

  const GristBI = global.GristBI || (global.GristBI = {});

  let components = null; // `Components` du kit, une fois chargé
  let kitPromise = null;
  const wanted = new WeakMap(); // élément -> dernière raison demandée (une réponse du kit arrivée en retard n'écrit rien)
  const greyed = new WeakSet();
  const silent = new WeakSet(); // éléments dont le clic ne dit rien (une entrée de menu : la raison est déjà dans son infobulle)

  const t = (key) => (GristBI.i18n ? GristBI.i18n.t(key) : key);

  function loadKit() {
    if (!kitPromise) {
      kitPromise = (GristBI.loader
        ? GristBI.loader.module('kit-composants').then((m) => { components = m.Components; return components; })
        : Promise.resolve(null)
      ).catch((e) => {
        console.warn('[GristBI] composants du kit indisponibles (kit/ absent ou erreur de chargement) — les éléments grisés restent désactivés', e);
        return null;
      });
    }
    return kitPromise;
  }

  // Ce que fait le clic sur un élément grisé : une fenêtre qui dit pourquoi (les boutons de la fenêtre sont ceux de ce widget).
  function explain(reason) {
    return GristBI.dialogs ? GristBI.dialogs.notice({ title: t('grey.title'), message: reason }) : undefined;
  }

  const noExplain = () => {};
  const isButton = (el) => el.tagName === 'BUTTON';

  function applyKit(C, el, reason) {
    if (wanted.get(el) !== reason) return; // une demande plus récente est passée
    C.grey(el, reason, { explain: silent.has(el) ? noExplain : explain }); // le kit ouvre sa propre fenêtre quand on ne lui dit rien : « sans bruit » est donc une fonction vide
    if (reason && isButton(el)) el.disabled = false; // le kit prend le relais : focus, infobulle, explication au clic
  }

  function applyFallback(el, reason) {
    if (wanted.get(el) !== reason) return;
    if (reason) { el.setAttribute('aria-disabled', 'true'); el.setAttribute('title', reason); } else { el.removeAttribute('aria-disabled'); el.removeAttribute('title'); }
  }

  function set(el, reason, opts) {
    if (!el) return el;
    const why = reason ? String(reason) : '';
    if (opts && opts.silent) silent.add(el); else silent.delete(el);
    wanted.set(el, why);
    if (why) { greyed.add(el); } else { greyed.delete(el); }
    if (components) { applyKit(components, el, why); return el; }
    // Avant le kit : désactivé pour de bon (le geste ne part pas) et déjà au rendu du grisé.
    if (why) { el.classList.add('gf-greyed'); if (isButton(el)) el.disabled = true; } else { el.classList.remove('gf-greyed'); if (isButton(el)) el.disabled = false; }
    loadKit().then((C) => (C ? applyKit(C, el, why) : applyFallback(el, why)));
    return el;
  }

  GristBI.greyed = { set, is: (el) => greyed.has(el) };
})(typeof self !== 'undefined' ? self : this);
