/*
 * Barre unique du widget (audit UI/UX du 18/11/2026, lot 1) : les menus déroulants (Données, Filtre,
 * Vues, Exporter), la navigation au clavier des onglets de page et des menus. Aucune logique métier
 * ici — js/main.js garde les données, les filtres, les modes Lecture/Édition ; ce fichier ne connaît
 * que des éléments marqués dans index.html :
 *
 *   <button data-popover="mon-panneau" aria-expanded="false" aria-haspopup="…">   le bouton
 *   <div id="mon-panneau" class="popover" hidden>…</div>                          le panneau
 *   n'importe quel élément du panneau avec `data-close-popover` : le referme au clic.
 *
 * Un seul panneau ouvert à la fois. Il se ferme : à Échap (le focus revient sur son bouton), à un
 * clic ailleurs, quand le focus sort (Tab), quand on en ouvre un autre. Placé en `position: fixed`
 * sous son bouton (au-dessus s'il n'a pas la place dessous), rabattu dans le cadre du widget (le panneau
 * de Grist peut ne faire que 700 × 400). Un bouton créé après le chargement (le « ⋯ » de chaque tuile, qui
 * partagent UN panneau) se branche par `GristBI.appbar.bind(bouton)`.
 *
 * UMD comme js/data.js : les fonctions pures (`placePopover`, `tabKeyTarget`, `menuKeyTarget`, `fitTabsLevel`) se
 * testent sous Node (dev-tests/test-data.js) ; le câblage DOM n'a lieu que dans un navigateur.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(null);
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.appbar = factory(typeof document !== 'undefined' ? document : null);
  }
})(typeof self !== 'undefined' ? self : this, function (doc) {
  'use strict';

  // --- Fonctions pures ---

  // Position d'un panneau sous son bouton. `anchor` : { left, right, bottom, top? } du bouton ;
  // `size` : { width, height? } du panneau ; `viewport` : { width, height } du cadre. Le bord gauche du panneau
  // s'aligne sur celui du bouton ; s'il déborde à droite, c'est son bord droit qui s'aligne sur le
  // bouton ; dans tous les cas il reste à `margin` px des bords. La hauteur maximale ne descend jamais
  // sous 120 px (le panneau défile alors, plutôt que d'être rogné). Avec `anchor.top` et `size.height`, un panneau
  // qui ne tient pas sous son bouton s'ouvre AU-DESSUS quand il y a plus de place (le menu d'une tuile du bas de l'écran).
  function placePopover(anchor, size, viewport, gap, margin) {
    const g = gap == null ? 6 : gap;
    const m = margin == null ? 8 : margin;
    let left = anchor.left;
    if (left + size.width > viewport.width - m) left = anchor.right - size.width;
    left = Math.max(m, Math.min(left, viewport.width - size.width - m));
    const top = anchor.bottom + g;
    const below = viewport.height - top - m;
    if (anchor.top != null && size.height != null) {
      const above = anchor.top - g - m;
      if (size.height > below && above > below) {
        const maxHeight = Math.max(120, above);
        return { left, top: Math.max(m, anchor.top - g - Math.min(size.height, maxHeight)), maxHeight };
      }
    }
    return { left, top, maxHeight: Math.max(120, below) };
  }

  // Onglet visé par une touche de flèche (bascule circulaire), ou `null` si la touche n'est pas gérée.
  // Même modèle que la navigation d'un tablist ARIA : ← → déplacent, Début/Fin sautent aux extrémités.
  function tabKeyTarget(key, index, count) {
    if (!(count > 0)) return null;
    switch (key) {
      case 'ArrowRight': return (index + 1) % count;
      case 'ArrowLeft': return (index - 1 + count) % count;
      case 'Home': return 0;
      case 'End': return count - 1;
      default: return null;
    }
  }

  // Paliers d'allègement de la barre pour que les onglets de page (la navigation) ne soient pas rognés — essayés dans l'ordre, à partir de
  // la barre complète (palier 0) : 1 = sans le nom de la vue suivie dans le bouton Vues (seulement s'il est affiché : `hasViewName`),
  // 2 = sans les libellés des boutons. Un palier n'est GARDÉ que s'il sert : le palier 2 est abandonné (retour au palier précédent) si les
  // onglets sont encore rognés (beaucoup de pages : les boutons gardent leur texte et les onglets défilent). `clipped()` mesure la barre
  // telle qu'elle est (DOM), `setLevel(n)` pose les classes ; la fonction rend le palier final. Pure : le DOM n'est jamais touché ici.
  // Palier 3 (audit de l'interface, 23/12/2026) : les onglets passent sur LEUR ligne, sous la barre. Il n'existe que dans une barre étroite
  // (`canStack`, le même seuil que la feuille de style : 760 px) et c'est le dernier recours : avant, toute barre étroite avait deux lignes,
  // même quand ses onglets tenaient entiers à côté des boutons (24 px de tuiles perdus). Il est gardé même s'il ne suffit pas : les
  // onglets y ont toute la largeur et défilent, comme avant.
  function fitTabsLevel(clipped, setLevel, hasViewName, canStack) {
    setLevel(0);
    if (!clipped()) return 0;
    let level = 0;
    if (hasViewName) {
      level = 1;
      setLevel(1);
      if (!clipped()) return 1;
    }
    setLevel(2);
    if (!clipped()) return 2;
    if (canStack) {
      setLevel(3);
      return 3;
    }
    setLevel(level);
    return level;
  }

  // Même chose pour un menu vertical : ↑ ↓, Début/Fin. Depuis « aucun élément actif » (`index` -1),
  // ↓ va au premier et ↑ au dernier.
  function menuKeyTarget(key, index, count) {
    if (!(count > 0)) return null;
    switch (key) {
      case 'ArrowDown': return index < 0 ? 0 : (index + 1) % count;
      case 'ArrowUp': return index < 0 ? count - 1 : (index - 1 + count) % count;
      case 'Home': return 0;
      case 'End': return count - 1;
      default: return null;
    }
  }

  // --- Câblage DOM ---

  let openState = null; // { toggle, panel } du panneau actuellement ouvert

  const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function place() {
    if (!openState) return;
    const { toggle, panel } = openState;
    const r = toggle.getBoundingClientRect();
    const win = doc.defaultView;
    const spot = placePopover(
      { left: r.left, right: r.right, top: r.top, bottom: r.bottom },
      // La hauteur du CONTENU (plus le trait) : `offsetHeight` serait déjà bornée par la hauteur maximale posée la fois d'avant.
      { width: panel.offsetWidth, height: panel.scrollHeight + panel.offsetHeight - panel.clientHeight },
      { width: win.innerWidth, height: win.innerHeight }
    );
    panel.style.left = spot.left + 'px';
    panel.style.top = spot.top + 'px';
    panel.style.maxHeight = spot.maxHeight + 'px';
  }

  // Un panneau `position: fixed` ne suit pas la page : le menu d'une tuile reste collé à son bouton quand la page défile, et se
  // ferme quand ce bouton sort de l'écran. (La barre est collante : ses menus ne bougent pas.) Le défilement DU panneau ne compte pas.
  function onDocumentScroll(e) {
    if (!openState || (e.target && e.target.nodeType === 1 && openState.panel.contains(e.target))) return;
    const r = openState.toggle.getBoundingClientRect();
    if (r.bottom <= 0 || r.top >= doc.defaultView.innerHeight) closePopovers(false);
    else place();
  }

  // Rappels appelés à l'ouverture d'un panneau (après `hidden = false`, AVANT que le focus soit donné), avec le bouton qui l'ouvre :
  // le menu Filtre y remet son 1er écran, pour que le champ `data-autofocus` soit déjà visible ; le menu d'une tuile y lit de quelle tuile il s'agit.
  const openHooks = {};
  function onOpen(panelId, fn) { openHooks[panelId] = fn; }

  function closePopovers(returnFocus) {
    if (!openState) return;
    const { toggle, panel } = openState;
    openState = null;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (returnFocus) toggle.focus();
  }

  // Éléments d'un menu qu'on peut atteindre au clavier : une entrée grisée par `aria-disabled` en fait partie (on y lit sa raison), une entrée masquée non.
  const menuItems = (panel) => Array.from(panel.querySelectorAll('[role="menuitem"]:not([disabled]):not([hidden])'));

  function openPopover(toggle) {
    const panel = doc.getElementById(toggle.dataset.popover);
    if (!panel) return;
    closePopovers(false);
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    openState = { toggle, panel };
    if (openHooks[panel.id]) openHooks[panel.id](toggle);
    place();
    // Le focus va : à l'élément marqué `data-autofocus` (le champ qu'on veut remplir tout de suite),
    // sinon au 1er élément UTILISABLE d'un menu (role="menu"), sinon au panneau lui-même — jamais d'office dans
    // un champ à liste déroulante (un combobox ouvre sa liste au focus : le panneau « Données »
    // s'ouvrirait avec la liste des tables déjà dépliée par-dessus).
    const items = panel.getAttribute('role') === 'menu' ? menuItems(panel) : [];
    const target = panel.querySelector('[data-autofocus]')
      || items.find((item) => item.getAttribute('aria-disabled') !== 'true')
      || items[0]
      || panel;
    target.focus();
  }

  function onToggleClick(e) {
    const toggle = e.currentTarget;
    if (toggle.disabled || toggle.getAttribute('aria-disabled') === 'true') return;
    if (openState && openState.toggle === toggle) closePopovers(false);
    else openPopover(toggle);
  }

  function onDocumentPointerDown(e) {
    if (!openState) return;
    if (openState.panel.contains(e.target) || openState.toggle.contains(e.target)) return;
    closePopovers(false);
  }

  function onDocumentKeyDown(e) {
    if (!openState) return;
    if (e.key === 'Escape') {
      // Un combobox ouvert dans le panneau consomme d'abord Échap pour fermer sa liste (voir
      // js/combobox.js) : on ne ferme le panneau que si la liste n'était pas ouverte. Ce gestionnaire
      // est enregistré en phase de capture, donc il lit l'état AVANT que le combobox ne la ferme.
      const list = openState.panel.querySelector('.combobox-list:not([hidden])');
      if (list) return;
      e.preventDefault();
      closePopovers(true);
      return;
    }
    if (openState.panel.getAttribute('role') === 'menu') {
      const items = menuItems(openState.panel);
      const target = menuKeyTarget(e.key, items.indexOf(doc.activeElement), items.length);
      if (target != null) { e.preventDefault(); items[target].focus(); }
    }
  }

  function onDocumentFocusIn(e) {
    if (!openState) return;
    if (openState.panel.contains(e.target) || openState.toggle.contains(e.target)) return;
    closePopovers(false);
  }

  function onPanelClick(e) {
    if (e.target.closest && e.target.closest('[data-close-popover]')) closePopovers(false);
  }

  // Branche un bouton `data-popover` (ceux d'index.html au chargement, ceux des tuiles à leur création). Le panneau n'est branché qu'une fois.
  const wiredPanels = new Set();
  function bind(toggle) {
    toggle.addEventListener('click', onToggleClick);
    const panel = doc.getElementById(toggle.dataset.popover);
    if (!panel || wiredPanels.has(panel)) return;
    wiredPanels.add(panel);
    panel.tabIndex = -1;
    panel.addEventListener('click', onPanelClick);
  }

  function init() {
    if (!doc) return;
    doc.querySelectorAll('[data-popover]').forEach(bind);
    doc.addEventListener('pointerdown', onDocumentPointerDown, true);
    // En phase de CAPTURE : ce test lit l'état AVANT que le combobox ait fermé sa liste (voir plus haut).
    doc.addEventListener('keydown', onDocumentKeyDown, true);
    doc.addEventListener('focusin', onDocumentFocusIn);
    doc.addEventListener('scroll', onDocumentScroll, true);
    doc.defaultView.addEventListener('resize', place);
  }

  if (doc) init();

  return {
    placePopover, tabKeyTarget, menuKeyTarget, fitTabsLevel, init, bind, onOpen,
    closePopovers: () => closePopovers(false),
    isOpen: (panelId) => !!openState && (panelId === undefined || openState.panel.id === panelId)
  };
});
