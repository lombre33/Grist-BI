/*
 * Bootstrap de l'UI — les autres tables du document : lecture à la demande pour les tuiles qui nomment une autre table (`tile.table`) et, en silence,
 * pour les suggestions. Coupé de `js/main-session.js` (10/12/2026, audit `gwaudit` A-TAILLE-01 : ce fichier-là dépassait 600 lignes de code
 * avec la file d'écriture de la consigne GFS 036). Ce fichier se charge JUSTE AVANT `js/main-session.js`, qui lui demande `forgetTileTables`
 * et `ensureTileTables` ; il ne lit rien de ce que `main-session.js` dépose. Voir js/main.js.
 */
(function (global) {
  'use strict';
  const GristBI = global.GristBI || (global.GristBI = {});
  const parts = GristBI.mainParts;
  const S = parts.S;
  const { t } = GristBI.i18n;
  const { showError, store, withDateHierarchies } = parts;
  Object.assign(parts, { ensureTileTables, ensureAllTileTables, ensureTableRows, forgetTileTables, loadTileTable, suggestionTable });

  // Les autres tables que lisent des tuiles (`tile.table`, lot 2 de « colonnes de toutes les tables », 26/11/2026). Chaque table est lue UNE fois
  // par rapport ouvert, à la demande : dès qu'une tuile de la page affichée la nomme (`ensureTileTables`, appelée par `render()`). Les lignes
  // vont dans le store (`setTableRows`) : un tableau, ou `null` quand la table est illisible — la tuile le dit par son badge, et il n'y a pas
  // de nouvel essai avant un rechargement (sinon `render()` relirait sans fin une table qu'une règle d'accès interdit). Une réponse qui arrive
  // après un changement de table de travail n'écrit rien (`epoch`). Seules les tables que `listAvailableTables` rend sont lues : ni une
  // table système (`_grist_*`), ni une table interne de ce widget, ni un nom forgé dans une configuration.
  const tileTablesAsked = new Map(); // table -> la promesse de sa lecture (la même pour tous ceux qui l'attendent : le formulaire de tuile aussi)
  async function loadTileTable(table, epoch) {
    let rows = null;
    try {
      // Des lignes déjà lues pour les suggestions (`suggestionTable`) servent telles quelles : une table n'est jamais lue deux fois.
      const early = suggestionTables.has(table) ? await suggestionTables.get(table) : null;
      if (early && Array.isArray(early.rows)) rows = early.rows;
      else {
        const available = await GristBI.api.listAvailableTables();
        if (available.indexOf(table) === -1) throw new Error(`"${table}" n'est pas une table du document`);
        const res = await GristBI.api.loadTable(table);
        rows = withDateHierarchies(res.rows);
      }
    } catch (e) {
      console.error(`[GristBI] table "${table}" illisible pour une tuile`, e);
      rows = null;
    }
    if (store.getState().workingTable !== epoch) return; // une autre table de travail est ouverte entre-temps
    if (rows === null) showError(t('tileTable.failed', { table }));
    store.setTableRows(table, rows);
  }

  // Les lignes d'une autre table pour les SUGGESTIONS (lot 3, `js/advice-tables.js`) : lues en silence (une table illisible n'ouvre aucune fenêtre,
  // elle n'est simplement pas proposée) et SANS passer par le store — chaque `setTableRows` ferait redessiner toutes les tuiles pour une lecture que
  // personne n'a demandée à l'écran. Une table que le store connaît déjà n'est jamais relue, et une tuile qui la demande ensuite réutilise ces lignes
  // (`loadTileTable`). Rend `{ rows, columnInfo }` : `rows` = `null` si la table est illisible ou n'est pas une table du document, `columnInfo` = les
  // types Grist de SES colonnes (`{}` si illisibles : le profil juge alors les valeurs) — jamais ceux de la table de travail.
  const suggestionTables = new Map(); // table -> la promesse de sa lecture
  function suggestionTable(table) {
    if (!suggestionTables.has(table)) {
      const epoch = store.getState().workingTable;
      suggestionTables.set(table, (async () => {
        let rows = null;
        let columnInfo = {};
        try {
          const known = store.getState().tableRows[table];
          if (Array.isArray(known)) rows = known;
          else {
            const available = await GristBI.api.listAvailableTables();
            if (available.indexOf(table) === -1) throw new Error(`"${table}" n'est pas une table du document`);
            rows = withDateHierarchies((await GristBI.api.loadTable(table)).rows);
          }
          const info = GristBI.api.readColumnFormats ? await GristBI.api.readColumnFormats(table) : null;
          if (info && info.columns && typeof info.columns === 'object') columnInfo = info.columns;
        } catch (e) {
          console.warn(`[GristBI] table "${table}" illisible pour les suggestions`, e);
          if (!Array.isArray(rows)) rows = null;
        }
        if (store.getState().workingTable !== epoch) return { rows: null, columnInfo: {} }; // une autre table de travail est ouverte entre-temps
        return { rows, columnInfo };
      })());
    }
    return suggestionTables.get(table);
  }

  // Lit la table `table` si elle ne l'est pas encore (une seule lecture, quel que soit le nombre de demandeurs) ; la promesse rendue se termine quand
  // les lignes — ou l'échec — sont dans le store.
  function ensureTableRows(table) {
    const state = store.getState();
    if (GristBI.data.tableRowsStatus(state, table) !== 'loading') return Promise.resolve();
    if (!tileTablesAsked.has(table)) tileTablesAsked.set(table, loadTileTable(table, state.workingTable));
    return tileTablesAsked.get(table);
  }

  // Toutes les tables que lisent les tuiles du rapport, toutes pages comprises (un export les veut toutes) : se termine quand chacune est lue ou
  // en échec.
  function ensureAllTileTables() {
    const state = store.getState();
    const tables = new Set();
    state.pages.forEach((page) => (page.tiles || []).forEach((tile) => {
      const table = GristBI.data.tileTable(tile, state);
      if (table) tables.add(table);
    }));
    return Promise.all(Array.from(tables).map(ensureTableRows));
  }

  // Demande les tables des tuiles de la page affichée qui n'ont pas encore été lues. Sans effet pendant le chargement d'un rapport (les tuiles
  // de l'ancien rapport ne doivent rien faire lire) : `switchTable` la rappelle une fois le rapport prêt.
  function ensureTileTables(state) {
    if (!S.dashboardReady || !state.workingTable) return;
    state.tiles.forEach((tile) => {
      const table = GristBI.data.tileTable(tile, state);
      if (table) ensureTableRows(table);
    });
  }

  // Oublie tout ce qui a été lu : un autre rapport ou d'autres données (les tables lues appartenaient à l'ancien).
  function forgetTileTables() {
    tileTablesAsked.clear();
    suggestionTables.clear();
    if (GristBI.imageTile) GristBI.imageTile.clear(); // les pièces jointes lues appartiennent à l'ancien rapport ou aux anciennes données
  }
})(window);
