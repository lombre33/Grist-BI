/*
 * Bootstrap de l'UI — le menu « ⋯ » d'une tuile (audit de l'interface du 23/12/2026, changement 7) : déplacer, voir les données,
 * supprimer, écrits en toutes lettres. L'en-tête d'une tuile avait sept boutons de 24 × 22 px qui mangeaient son titre ; il en garde
 * quatre en Édition (modifier, agrandir, commentaires, « ⋯ ») et trois en Lecture (agrandir, commentaires, détail). Voir js/main.js.
 *
 * UN panneau (`#tile-menu`, index.html) pour toutes les tuiles, ouvert par js/appbar.js comme ceux de la barre : Échap, clic ailleurs,
 * flèches et focus y sont déjà faits. La tuile est celle du bouton qui l'ouvre ; son état est relu à CHAQUE ouverture et à chaque
 * clic (jamais l'objet de sa création : CLAUDE.md §7, piège n°18).
 */
(function (global) {
  'use strict';
  const GristBI = global.GristBI || (global.GristBI = {});
  const parts = GristBI.mainParts;
  const S = parts.S;
  const { t } = GristBI.i18n;
  const { addTileOpenBtn, closeTilePanel, flashTile, openDetailModal, store, workspaceMainEl } = parts;
  Object.assign(parts, { refreshTileMenu });

  const menuEl = document.getElementById('tile-menu');
  const leftItem = document.getElementById('tile-menu-left');
  const rightItem = document.getElementById('tile-menu-right');
  const dataItem = document.getElementById('tile-menu-data');
  const removeItem = document.getElementById('tile-menu-remove');

  let tileId = null; // la tuile dont le menu est ouvert (la dernière, une fois fermé)

  const tileOf = (state, id) => state.tiles.find((x) => x.id === id) || null;
  const moreButton = (id) => (id ? workspaceMainEl.querySelector(`.tile[data-tile-id="${id}"] .tile-more`) : null);

  // Un déplacement sans effet reste lisible : l'entrée est grisée et dit pourquoi (dans une disposition, une tuile ne dépasse que
  // celles de son groupe — js/layouts.js:moveTarget). Une tuile agrandie n'est plus dans la grille : rien à déplacer.
  function refreshMoveItem(item, state, direction, reasonKey) {
    item.hidden = state.zoomedTileIds.includes(tileId);
    const stuck = GristBI.layouts.moveTarget(state.pageLayout, state.tiles, tileId, direction) === null;
    GristBI.greyed.set(item, stuck ? t(reasonKey) : '', { silent: true }); // le grisé du kit : bord en pointillé, la raison en infobulle, le menu reste ouvert
  }

  // Appelée à l'ouverture et à chaque rendu : la tuile a pu être supprimée, déplacée ou agrandie pendant que le menu était ouvert.
  function refreshTileMenu() {
    if (menuEl.hidden) return;
    const state = store.getState();
    const tile = tileOf(state, tileId);
    if (!tile || S.mode === 'read') { GristBI.appbar.closePopovers(); return; }
    menuEl.setAttribute('aria-label', t('tile.menu.aria', { title: GristBI.i18n.tileTitle(tile) }));
    refreshMoveItem(leftItem, state, -1, 'tile.moveLeft.none');
    refreshMoveItem(rightItem, state, 1, 'tile.moveRight.none');
    dataItem.hidden = tile.type === 'text'; // une note n'a pas de données
  }

  GristBI.appbar.onOpen('tile-menu', (toggle) => {
    tileId = toggle.closest('.tile').dataset.tileId;
    refreshTileMenu();
  });

  // Une entrée choisie : le menu se ferme et le focus revient sur le « ⋯ » de la tuile AVANT l'action (la fenêtre du détail retient
  // d'où l'on vient ; au clavier, on peut rouvrir le menu tout de suite). Une entrée grisée ne fait rien, le menu reste ouvert.
  function onChoose(item, action) {
    item.addEventListener('click', () => {
      if (item.getAttribute('aria-disabled') === 'true') return;
      const id = tileId;
      GristBI.appbar.closePopovers();
      focusMore(id);
      action(id);
    });
  }

  function focusMore(id) {
    const button = moreButton(id);
    if (button) button.focus({ preventScroll: true });
    return Boolean(button);
  }

  // Le rendu déplace l'élément dans la page, ce qui lui retire le focus : on le lui rend, et la tuile clignote à sa nouvelle place.
  function moveTile(id, direction) {
    const state = store.getState();
    const target = GristBI.layouts.moveTarget(state.pageLayout, state.tiles, id, direction);
    if (target === null) return;
    store.moveTile(id, direction, target);
    focusMore(id);
    flashTile(id);
  }

  // Une tuile supprimée ne revient pas (aucun « annuler » dans ce widget) : la question d'abord, comme pour une vue ou un onglet (audit du
  // 23/12/2026, changement 15). Pendant la question la tuile a pu disparaître (autre onglet, autre table) : on ne retire que ce qui est encore là.
  async function askRemoveTile(id) {
    const tile = tileOf(store.getState(), id);
    if (!tile) return;
    const ok = await GristBI.dialogs.confirm({
      title: t('tile.remove.dialogTitle'), message: t('tile.remove.confirm', { title: GristBI.i18n.tileTitle(tile) }),
      confirmLabel: t('tile.remove.confirmLabel'), danger: true
    });
    if (ok && tileOf(store.getState(), id)) removeTile(id);
  }

  // Après une suppression le focus va à la tuile qui a pris la place, sinon à la précédente, sinon au bouton « Ajouter » : jamais nulle part.
  function removeTile(id) {
    const shown = Array.from(workspaceMainEl.querySelectorAll('.tile[data-tile-id]')).map((el) => el.dataset.tileId);
    const rank = shown.indexOf(id);
    if (id === S.editingTileId) closeTilePanel(false); // formulaire en cours d'édition sur une tuile qui disparaît
    store.removeTile(id);
    if (!focusMore(shown[rank + 1]) && !focusMore(shown[rank - 1])) addTileOpenBtn.focus({ preventScroll: true });
  }

  onChoose(leftItem, (id) => moveTile(id, -1));
  onChoose(rightItem, (id) => moveTile(id, 1));
  onChoose(dataItem, (id) => { const tile = tileOf(store.getState(), id); if (tile) openDetailModal(tile); });
  onChoose(removeItem, askRemoveTile);
})(window);
