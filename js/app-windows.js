/*
 * app-windows.js — les fenêtres de ce widget (Réglages, Mots-clés, Commentaires, Détail d'une tuile, Import) au clavier et à la souris.
 *
 * Audit de l'interface du 23/12/2026, changement 10 : les cinq fenêtres s'ouvraient par `hidden = false`, sans rien d'autre. Le focus restait derrière, Tab partait
 * dans la page cachée, Échap ne faisait rien. Elles se comportent maintenant comme celles du kit commun (kit/js/modal-base.js), sans être reconstruites : leur
 * balisage reste dans index.html, ce module ne fait que les OUVRIR et les FERMER.
 *
 * À l'ouverture, le focus entre dans la fenêtre ; Tab y reste ; à la fermeture il revient au bouton qui l'a ouverte. La croix ferme toujours. Échap et un clic à côté
 * ferment aussi, SAUF quand il y a quelque chose à perdre (`keep` : un commentaire commencé, un travail en cours, un fichier lu mais pas encore importé) : la fenêtre
 * reste, le dit en une phrase sous son titre, et rend le focus à ce qui serait perdu.
 *
 * UMD : `tabTarget` est pure (testée sous Node), le reste n'agit que dans un navigateur.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(null);
  else { root.GristBI = root.GristBI || {}; root.GristBI.appWindows = factory(root); }
})(typeof self !== 'undefined' ? self : this, function (root) {
  'use strict';

  const FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex]';

  /*
   * Où doit aller Tab dans une fenêtre de `count` éléments atteignables, le focus étant sur le `index`-ième (-1 : ailleurs, sur le voile ou sur le cadre) ?
   * `null` : le navigateur fait le pas tout seul ; -1 : rien à atteindre (le cadre garde le focus) ; sinon le rang de l'élément.
   */
  function tabTarget(count, index, backwards) {
    if (count <= 0) return -1;
    if (index < 0) return backwards ? count - 1 : 0;
    if (backwards && index === 0) return count - 1;
    if (!backwards && index === count - 1) return 0;
    return null;
  }

  const windows = []; // { modal, content, note, keep, onClose, opener }
  let pressedOn = null; // l'élément sur lequel le bouton de la souris s'est enfoncé

  const isShown = (node) => Boolean(node && node.getClientRects().length); // caché ou retiré de la page : aucun rectangle
  // Le contenu d'un <details> fermé garde un rectangle (Chromium le masque sans le retirer), mais Tab n'y va pas : seule sa première ligne s'atteint.
  const isFolded = (node) => {
    const fold = node.closest('details:not([open])');
    return Boolean(fold) && fold.firstElementChild !== node;
  };
  const entryOf = (modal) => windows.find((w) => w.modal === modal) || null;
  const topWindow = () => windows.filter((w) => !w.modal.hidden).pop() || null;

  // Une fenêtre du kit (confirmation, message) s'ouvre PAR-DESSUS les nôtres : c'est elle qui a le clavier.
  const kitWindowOpen = () => Array.from(document.querySelectorAll('.pp-modal')).some((el) => root.getComputedStyle(el).display !== 'none');

  function focusables(content) {
    return Array.from(content.querySelectorAll(FOCUSABLE)).filter((el) => !el.disabled && el.tabIndex >= 0 && isShown(el) && !isFolded(el) && root.getComputedStyle(el).visibility !== 'hidden');
  }

  function clearNote(win) {
    win.note.removeAttribute('data-i18n');
    win.note.textContent = '';
  }

  // Le bouton qui a ouvert la fenêtre peut être caché depuis (il était dans un menu qui s'est refermé) : c'est alors le bouton de ce menu qui reçoit le focus.
  function giveFocusBack(opener) {
    if (!opener) return;
    const popover = opener.closest('.popover');
    const target = isShown(opener) ? opener : (popover && document.querySelector('[data-popover="' + popover.id + '"]'));
    if (target) target.focus({ preventScroll: true });
  }

  /*
   * Ouvre la fenêtre. `focus` : l'élément à mettre au clavier (sinon le cadre lui-même, pour qu'un lecteur d'écran en lise le titre). Le bouton qui l'ouvre est
   * celui qui a le focus à cet instant, ou `opener` quand l'appelant le connaît mieux.
   */
  function open(modal, { focus = null, opener = null } = {}) {
    const win = entryOf(modal);
    if (!win) return;
    if (modal.hidden) win.opener = opener || document.activeElement;
    clearNote(win);
    modal.hidden = false;
    win.content.scrollTop = 0;
    (focus || win.content).focus({ preventScroll: true });
  }

  function close(modal) {
    const win = entryOf(modal);
    if (!win || modal.hidden) return;
    modal.hidden = true;
    clearNote(win);
    const { opener } = win;
    win.opener = null;
    if (win.onClose) win.onClose();
    giveFocusBack(opener);
  }

  // Échap ou un clic à côté : une demande, que `keep` peut refuser en disant pourquoi.
  function requestClose(win) {
    const kept = win.keep ? win.keep() : null;
    if (!kept) { close(win.modal); return; }
    win.note.dataset.i18n = kept.key; // la phrase suit un changement de langue comme le reste de la page
    win.note.textContent = root.GristBI.i18n.t(kept.key);
    win.content.scrollTop = 0;
    if (kept.field) kept.field.focus({ preventScroll: true });
  }

  function onKeyDown(e) {
    if (e.defaultPrevented || e.isComposing || (e.key !== 'Escape' && e.key !== 'Tab')) return;
    const win = topWindow();
    if (!win || kitWindowOpen()) return;
    if (e.key === 'Escape') { e.preventDefault(); requestClose(win); return; }
    const list = focusables(win.content);
    const target = tabTarget(list.length, list.indexOf(document.activeElement), e.shiftKey);
    if (target === null) return;
    e.preventDefault();
    (target < 0 ? win.content : list[target]).focus();
  }

  function onClick(e) {
    const win = topWindow();
    const pressed = pressedOn;
    pressedOn = null;
    if (!win) return;
    // L'appui ET le relâchement sont sur le voile : sélectionner un texte en débordant de la fenêtre ne la ferme pas.
    if (e.target === win.modal && pressed === win.modal) requestClose(win);
    else if (win.content.contains(e.target)) clearNote(win);
  }

  /*
   * Déclare une fenêtre : `closeButton` (sa croix), `keep()` (rien, ou `{ key, field }` : la phrase et le champ de ce qui serait perdu) et `onClose()`.
   */
  function register(modal, { closeButton = null, keep = null, onClose = null } = {}) {
    if (!modal || entryOf(modal)) return;
    const content = modal.querySelector('.settings-modal-content');
    content.tabIndex = -1;
    const note = document.createElement('p');
    note.className = 'window-note';
    note.setAttribute('role', 'status');
    content.querySelector('.settings-modal-header').append(note);
    const win = { modal, content, note, keep, onClose, opener: null };
    windows.push(win);
    content.addEventListener('input', () => clearNote(win));
    if (closeButton) closeButton.addEventListener('click', () => close(modal));
    if (windows.length > 1) return;
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', (e) => { pressedOn = e.target; }, true);
    document.addEventListener('click', onClick);
  }

  return { register, open, close, tabTarget };
});
