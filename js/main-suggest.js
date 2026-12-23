/*
 * Bootstrap de l'UI — les suggestions du panneau « Ajouter une visualisation » : « Pour compléter ce tableau de bord » (et les badges
 * « Recommandé »), « Analyser par nom plutôt que par numéro » (jointure d'une colonne Référence), « Ajouter une page entière » et « Que faire
 * avec cette colonne ? ». Suite de js/main-panel.js (coupé le 10/12/2026, audit `gwaudit` A-TAILLE-01 : un fichier ne dépasse pas 600
 * lignes de code) ; voir js/main.js pour la famille de fichiers. Chargé juste après js/main-panel.js.
 */
(function (global) {
  'use strict';
  const GristBI = global.GristBI || (global.GristBI = {});
  const parts = GristBI.mainParts;
  const S = parts.S;
  const { escapeHtml } = GristBI.data;
  const { t } = GristBI.i18n;
  const {
    availableColumns, columnEmptyEl, columnListEl, columnLiveEl, columnPickEl, columnProfileEl, columnTableField,
    columnTableNoteEl, columnTablesEl, columnUsedEl, fillCombobox, genTileId, icon, store, tileCompleteEl,
    tileCompleteListEl, tileCompleteLiveEl, tileCountDoneEl, tileCountEl, tileCountListEl, tileJoinDoneEl, tileJoinEl, tileJoinListEl, tilePagesEl,
    tilePagesListEl,
    tilePagesLiveEl, tilePanel, tilePanelCloseBtn, typeGridEl, typeLegendEl
  } = parts;
  // Définies dans un fichier chargé plus tard, ou plus bas dans js/main-panel.js : liaison tardive, résolue à l'appel.
  const { flashTile, joinColumn, linkTable, suggestionTable } = parts.late('flashTile', 'joinColumn', 'linkTable', 'suggestionTable');
  Object.assign(parts, {
    hideColumnResults, hideCompletion, hideJoin, hidePages, loadColumnTables, renderColumnHelper, renderCompletion,
    renderJoin, renderPages, resetColumnTable, welcomeOtherTables
  });

  // « Pour compléter ce tableau de bord » (niveau 3 des suggestions, js/advice-complete.js) : SOUS les cartes de type (audit du 23/12/2026), jusqu'à trois tuiles
  // que les données permettent et que les tuiles posées (toutes pages) ne montrent pas encore, chacune avec ce qu'elle comble. Calculé APRÈS
  // l'ouverture du panneau (une table de plusieurs dizaines de milliers de lignes se profile en quelques centaines de millisecondes : le panneau
  // ne doit pas attendre), et seulement quand les lignes, la langue ou les tuiles ont changé depuis la dernière fois.
  let completion = { rows: null, lang: null, tiles: null, items: [] };
  let completionToken = 0;

  // Les tuiles de TOUTES les pages du rapport (« ce tableau de bord » est le rapport, pas la page courante).
  const tilesOfAllPages = (state) => state.pages.reduce((all, page) => all.concat(page.tiles || []), []);

  // Les tuiles du rapport qui lisent la table de TRAVAIL (celles qui n'en nomment aucune autre). Tout ce qui juge les lignes de la table de travail
  // (« Que faire avec cette colonne ? », « Ajouter une page entière ») ne compte que celles-là : une tuile de `Clients` ne répond jamais à une
  // question de `Ventes`, même si les deux tables ont une colonne `Nom`.
  const workingTableOf = (state) => state.workingTable || S.currentTableId || '';
  const tilesOfWorkingTable = (state) => (GristBI.adviceTables
    ? GristBI.adviceTables.tilesOf(tilesOfAllPages(state), workingTableOf(state), true)
    : tilesOfAllPages(state));

  const sameRefs = (a, b) => Array.isArray(a) && Array.isArray(b) && a.length === b.length && a.every((x, i) => x === b[i]);

  function hideCompletion() {
    completionToken++;
    tileCompleteEl.hidden = true;
    tileCompleteListEl.textContent = '';
    markRecommended([]);
  }

  // Badge « Recommandé » sur les cartes de TYPE que les propositions du moment utilisent (celles de « Pour compléter ce tableau de bord », ou les
  // meilleures suggestions d'un tableau de bord vide) : un POINT sur la carte (son texte « Recommandé » reste lu par un lecteur d'écran), la
  // légende au-dessus des cartes qui dit ce qu'il veut dire, et la raison en infobulle (le manque dit, sinon la raison chiffrée), À LA SUITE de
  // l'infobulle de la carte (`data-hint` : nom entier et conseil du type, posés par js/main-panel.js:renderTypeCards), jamais à sa place.
  // L'ordre des cartes ne change jamais. Un type que la personne ne peut pas choisir (extension absente) n'est jamais recommandé.
  function markRecommended(items) {
    typeGridEl.querySelectorAll('.type-card').forEach((card) => {
      card.classList.remove('type-card-recommended');
      delete card.dataset.recommended;
      if (card.dataset.hint) card.title = card.dataset.hint; else card.removeAttribute('title');
      const old = card.querySelector('.type-card-badge');
      if (old) old.remove();
    });
    items.forEach((item) => {
      const card = typeGridEl.querySelector(`.type-card[data-type="${item.type}"]`);
      if (!card || card.getAttribute('aria-disabled') === 'true' || card.dataset.recommended) return;
      const why = item.gapKey ? t(item.gapKey, item.gapVars) : t(item.reasonKey, item.reasonVars);
      const badge = document.createElement('span');
      badge.className = 'type-card-badge';
      const said = document.createElement('span'); // le mot, pour un lecteur d'écran seulement (jamais un texte transparent : il serait « visible » à 1:1)
      said.className = 'sr-only';
      said.textContent = t('tilePanel.recommended');
      badge.appendChild(said);
      card.appendChild(badge);
      card.classList.add('type-card-recommended');
      card.dataset.recommended = 'true';
      const reason = t('tilePanel.recommended.why', { reason: why });
      card.title = card.dataset.hint ? `${card.dataset.hint}\n${reason}` : reason;
    });
    typeLegendEl.hidden = !typeGridEl.querySelector('.type-card-recommended');
  }

  // `showList` : la section « Pour compléter » n'a de sens que s'il y a déjà des tuiles ; les badges des types, eux, valent aussi pour un tableau de bord vide.
  function paintCompletion(items, rows, lang, showList) {
    tileCompleteListEl.textContent = '';
    tileCompleteEl.hidden = !showList || !items.length;
    // Un badge « Recommandé » dit « ce type convient à CETTE table » : une proposition d'une autre table n'en pose pas.
    markRecommended(items.filter((item) => !item.table));
    if (!showList) return;
    fillCards(tileCompleteListEl, items, rows, lang, 'data-complete');
  }

  // Les cartes d'une liste de propositions (celles de « Pour compléter » et de « Que faire avec cette colonne ? » sont les mêmes) : aperçu,
  // titre, manque dit, raison chiffrée, bouton « Ajouter » portant son rang dans l'attribut `attr`.
  function fillCards(listEl, items, rows, lang, attr) {
    items.forEach((s, i) => {
      const title = t(s.titleKey, s.titleVars);
      const li = document.createElement('li');
      li.className = 'complete-card';
      // Une proposition d'une AUTRE table (`s.table`, lot 3) dit laquelle sous son titre et dessine son aperçu avec SES lignes (`s.rows`).
      const other = typeof s.table === 'string' && s.table !== '';
      const addAria = other ? t('tilePanel.complete.addAriaTable', { title, table: s.table }) : t('welcome.addAria', { title });
      GristBI.safeHtml.setHtml(li, `<div class="complete-preview">${GristBI.welcome.previewSvg(GristBI.advice.previewFor(s.tileData, Array.isArray(s.rows) ? s.rows : rows), { lang })}</div>`
        + `<div class="complete-body"><h4 class="complete-card-title">${escapeHtml(title)}</h4>`
        + (other ? `<p class="complete-card-table">${escapeHtml(t('tilePanel.complete.table', { table: s.table }))}</p>` : '')
        + (s.gapKey ? `<p class="complete-card-gap">${escapeHtml(t(s.gapKey, s.gapVars))}</p>` : '')
        + `<p class="complete-card-reason">${escapeHtml(t(s.reasonKey, s.reasonVars))}</p>`
        + `<button type="button" class="gf-btn gf-btn-sm" ${attr}="${i}" aria-label="${escapeHtml(addAria)}">${escapeHtml(t('welcome.add'))}</button></div>`);
      listEl.appendChild(li);
    });
  }

  // Lecture d'une autre table pour les suggestions : une table qui ne répond pas en `SUGGESTION_READ_TIMEOUT_MS` n'est simplement pas proposée.
  const SUGGESTION_READ_TIMEOUT_MS = 8000;
  const NO_TABLE = { rows: null, columnInfo: {} };
  const pause = () => new Promise((resolve) => setTimeout(resolve, 0));
  function readWithin(promise, ms) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => resolve(NO_TABLE), ms);
      promise.then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(NO_TABLE); });
    });
  }

  // Les tables que la table de travail vise par une colonne Référence (`Ref:Clients`) : elles passent avant les autres quand il y en a plus que
  // `MAX_TABLES` (le schéma des liens ne dit rien tant qu'il n'est pas lu : aucune).
  function referencedTables(working) {
    const out = [];
    if (S.linkSchema instanceof Map && S.linkSchema.has(working)) {
      S.linkSchema.get(working).forEach((col) => {
        const m = /^Ref:(.+)$/.exec(String(col && col.type || ''));
        if (m && out.indexOf(m[1]) === -1) out.push(m[1]);
      });
    }
    return out;
  }

  // Lit et profile les AUTRES tables du document (lot 3 : « Pour compléter » et l'écran d'accueil) : chaque table que `pickTables` retient (celles que des
  // tuiles lisent, celles qu'une Référence vise, puis l'ordre du document) est lue en silence (8 s au plus) puis jugée par `js/advice-tables.js:completeTable`
  // avec SES tuiles, en rendant la main entre deux profilages. Rend `{ parts, rowsOf }`, ou `null` si le calcul est devenu périmé (`stale()`).
  async function profileOtherTables(state, tiles, lang, stale) {
    const adviceTables = GristBI.adviceTables;
    const working = workingTableOf(state);
    let names = [];
    try { names = await GristBI.api.listAvailableTables(); } catch (e) { console.warn('[GristBI] liste des tables illisible (suggestions)', e); }
    if (stale()) return null;
    const others = adviceTables.pickTables(names, working, tiles, referencedTables(working));
    const reads = await Promise.all(others.map((name) => readWithin(suggestionTable(name), SUGGESTION_READ_TIMEOUT_MS)));
    if (stale()) return null;
    const parts = [];
    const rowsOf = {};
    for (let i = 0; i < others.length; i++) {
      await pause(); // chaque profilage rend la main : l'interface reste réactive entre deux tables
      if (stale()) return null;
      rowsOf[others[i]] = reads[i].rows;
      parts.push(adviceTables.completeTable({ id: others[i], rows: reads[i].rows, columnInfo: reads[i].columnInfo }, tiles, { t, lang }));
    }
    return { parts, rowsOf };
  }

  // Les propositions sur TOUT le document (lot 3, js/advice-tables.js) : la table de travail et — seulement quand le rapport a déjà des tuiles — les
  // autres tables du document (au plus `MAX_TABLES` en tout). Rend `null` si le calcul est devenu périmé (panneau fermé, autre calcul lancé).
  async function suggestAcrossDocument(state, tiles, lang, token) {
    const adviceTables = GristBI.adviceTables;
    const stale = () => token !== completionToken || tilePanel.hidden;
    const others = tiles.length ? await profileOtherTables(state, tiles, lang, stale) : { parts: [], rowsOf: {} };
    if (others === null) return null;
    const workingPart = adviceTables.completeTable({ id: workingTableOf(state), rows: state.rows, working: true }, tiles, { t, lang });
    const items = adviceTables.merge([workingPart].concat(others.parts), { limit: 3 });
    items.forEach((item) => { if (item.table) item.rows = others.rowsOf[item.table]; });
    return items;
  }

  // Les propositions des AUTRES tables pour l'écran d'accueil (lot 3B, js/welcome.js) : un tableau de bord sans tuile, donc rien à confronter — les
  // meilleures suggestions de chaque autre table, fusionnées comme « Pour compléter » le fait (deux au plus par table, jamais sous le seuil). Elles
  // s'ajoutent après celles de la table de travail, dans les suggestions repliées. Rend `null` si périmé (`stale()` : l'accueil a changé entre-temps).
  const WELCOME_OTHER_LIMIT = 4;
  async function welcomeOtherTables(state, lang, stale) {
    const adviceTables = GristBI.adviceTables;
    if (!adviceTables || !state.rows.length) return [];
    const got = await profileOtherTables(state, [], lang, stale);
    if (got === null) return null;
    const items = adviceTables.merge(got.parts, { limit: WELCOME_OTHER_LIMIT });
    items.forEach((item) => { item.rows = got.rowsOf[item.table]; });
    return items;
  }

  // `afterPaint` (facultatif) : appelé une fois la liste dessinée (ou masquée) — le focus d'un clic sur « Ajouter » ne peut aller qu'à une carte qui existe.
  function renderCompletion(afterPaint) {
    const token = ++completionToken;
    const done = () => { if (afterPaint) afterPaint(); };
    const state = store.getState();
    const tiles = tilesOfAllPages(state);
    if (!GristBI.adviceComplete || S.editingTileId || !state.rows.length) { hideCompletion(); done(); return; }
    const lang = GristBI.i18n.getLang();
    if (completion.rows === state.rows && completion.lang === lang && sameRefs(completion.tiles, tiles)) { paintCompletion(completion.items, state.rows, lang, tiles.length > 0); done(); return; }
    // Une liste calculée pour d'autres tuiles se retire d'abord : elle proposerait, un instant, ce qui vient d'être posé.
    tileCompleteEl.hidden = true;
    tileCompleteListEl.textContent = '';
    markRecommended([]);
    setTimeout(async () => {
      if (token !== completionToken || tilePanel.hidden) return; // fermé, rouvert ou déjà recalculé entre-temps
      let items;
      if (GristBI.adviceTables) {
        items = await suggestAcrossDocument(state, tiles, lang, token);
        if (items === null || token !== completionToken || tilePanel.hidden) return;
      } else {
        items = GristBI.adviceComplete.complete(state.rows, tilesOfWorkingTable(state), { t, lang, limit: 3 }).items;
      }
      completion = { rows: state.rows, lang, tiles, items };
      paintCompletion(items, state.rows, lang, tiles.length > 0);
      done();
    }, 0);
  }

  // Ajouter une suggestion : la tuile est posée comme l'écran d'accueil le fait, la liste se recalcule (la tuile posée n'y est plus, une autre
  // intention passe devant) et le focus reste dans la liste, jamais perdu avec le bouton qui disparaît.
  tileCompleteListEl.addEventListener('click', (evt) => {
    const btn = evt.target.closest('button[data-complete]');
    const item = btn && completion.items[Number(btn.dataset.complete)];
    if (!item) return;
    const id = genTileId(0);
    store.addTile(Object.assign({ id }, item.tileData));
    flashTile(id);
    tileCompleteLiveEl.textContent = t('tilePanel.complete.added', { title: t(item.titleKey, item.titleVars) });
    renderPages();
    renderCompletion(() => { (tileCompleteListEl.querySelector('button[data-complete]') || typeGridEl.querySelector('.type-card') || tilePanelCloseBtn).focus(); });
  });

  // « Analyser par nom plutôt que par numéro » (js/advice-join.js) : une colonne Référence de Grist ne contient que des numéros de ligne d'une autre
  // table ; si la relier apporte des axes (une ville, un segment, un nom), le panneau le propose, avec la phrase de ce qu'elle apporte. Un clic pose
  // la jointure (`linkTable`, la même que « Joindre une autre table » du menu Données), puis les suggestions se recalculent sur les lignes jointes.
  // Il faut LIRE l'autre table (une lecture par table, au plus quatre) : rien n'est écrit tant que la lecture n'est pas revenue, et un résultat
  // périmé (panneau fermé, lignes changées, autre calcul) n'écrit rien (`joinToken`). Une jointure déjà posée = aucune proposition.
  let joinToken = 0;
  let joinItems = [];
  let joinShown = null; // { rows, lang } : ce que les cartes affichées ont lu (un `change` ou un recalcul identique ne refait rien)
  let joinDone = null;  // { table, column, axes } : la jointure posée depuis ce panneau, redite tant que le panneau reste ouvert
  let countItems = [];  // « Compter les lignes liées » (lot 4c) : les propositions affichées, calculées dans la même passe que les jointures
  let countDone = null; // { id } : le résumé posé depuis ce panneau (sa phrase est écrite par `joinColumn`), redite tant que sa colonne est dans les lignes

  function paintJoinDone() {
    const state = store.getState();
    // La phrase ne vaut que tant que CETTE jointure est en place (retirée par le menu Données, elle disparaît).
    const still = !!joinDone && (state.joins || []).some((j) => j.table === joinDone.table && j.primaryColumn === joinDone.column);
    tileJoinDoneEl.textContent = still ? t('tilePanel.join.done', { table: joinDone.table, axes: joinDone.axes }) : '';
    tileJoinDoneEl.hidden = !still;
    return still;
  }

  function paintJoin(items) {
    joinItems = items;
    tileJoinListEl.textContent = '';
    items.forEach((p, i) => {
      const title = t(p.titleKey, p.titleVars);
      const li = document.createElement('li');
      li.className = 'complete-card join-card';
      GristBI.safeHtml.setHtml(li, `<div class="complete-body"><h4 class="complete-card-title">${escapeHtml(title)}</h4>`
        + `<p class="complete-card-reason">${escapeHtml(t(p.reasonKey, p.reasonVars))}</p>`
        + `<button type="button" class="gf-btn gf-btn-sm" data-join="${i}" aria-label="${escapeHtml(t('tilePanel.join.addAria', { table: p.table, column: p.column }))}">${escapeHtml(t('tilePanel.join.add', { table: p.table }))}</button></div>`);
      tileJoinListEl.appendChild(li);
    });
    const showDone = paintJoinDone();
    tileJoinEl.hidden = !items.length && !showDone;
  }

  // La phrase de confirmation d'un résumé (écrite par `joinColumn`) ne vaut que tant que sa colonne est dans les lignes (le menu Données a pu retirer la jointure).
  function paintCountDone() {
    const first = store.getState().rows[0];
    const still = !!countDone && !!first && Object.prototype.hasOwnProperty.call(first, countDone.id);
    if (!still) tileCountDoneEl.textContent = '';
    tileCountDoneEl.hidden = !still || !tileCountDoneEl.textContent;
    return !tileCountDoneEl.hidden;
  }

  function paintCount(items) {
    countItems = items;
    tileCountListEl.textContent = '';
    items.forEach((p, i) => {
      const li = document.createElement('li');
      li.className = 'complete-card join-card count-card';
      GristBI.safeHtml.setHtml(li, `<div class="complete-body"><h4 class="complete-card-title">${escapeHtml(t(p.titleKey, p.titleVars))}</h4>`
        + `<p class="complete-card-reason">${escapeHtml(t(p.reasonKey, p.reasonVars))}</p>`
        + `<button type="button" class="gf-btn gf-btn-sm" data-count="${i}" aria-label="${escapeHtml(t('tilePanel.count.addAria', { table: p.table, column: p.column }))}">${escapeHtml(t('tilePanel.count.add', { table: p.table }))}</button></div>`);
      tileCountListEl.appendChild(li);
    });
    const showDone = paintCountDone();
    tileCountEl.hidden = !items.length && !showDone;
  }

  function hideJoin() {
    joinToken++;
    joinItems = [];
    countItems = [];
    joinShown = null;
    joinDone = null;
    countDone = null;
    [tileJoinListEl, tileJoinDoneEl, tileCountListEl, tileCountDoneEl].forEach((el) => { el.textContent = ''; });
    tileJoinDoneEl.hidden = true;
    tileCountDoneEl.hidden = true;
    tileJoinEl.hidden = true;
    tileCountEl.hidden = true;
  }

  // Les comptages « nombre de lignes liées » que la table de travail permet encore d'ajouter : les colonnes `Table.COUNT(*)` du graphe des tables qui ne sont pas
  // déjà dans les lignes (celles que le formulaire propose aussi, js/main-fields.js:columnOptions).
  function summaryColumnsOf(state) {
    const graph = GristBI.tableGraph;
    if (!graph || !(S.linkSchema instanceof Map) || !S.currentTableId || !state.rows.length) return [];
    return graph.childColumns(S.linkSchema, S.currentTableId, graph.allJoins(state.blend, state.joins), Object.keys(state.rows[0]));
  }

  // `afterPaint` (facultatif) : appelé une fois les cartes dessinées (ou retirées).
  function renderJoin(afterPaint) {
    const token = ++joinToken;
    const done = () => { if (afterPaint) afterPaint(); };
    const state = store.getState();
    if (!GristBI.adviceJoin || S.editingTileId || !state.rows.length) { hideJoin(); done(); return; }
    const lang = GristBI.i18n.getLang();
    // Les jointures déjà posées (plusieurs depuis le lot 1) : une colonne déjà jointe vers sa table n'est plus proposée.
    const opts = { currentTable: S.currentTableId, blend: state.blend, joined: state.joins, summaries: summaryColumnsOf(state) };
    const cands = GristBI.adviceJoin.candidates(state.rows, opts);
    const countCands = GristBI.adviceJoin.summaryCandidates(opts);
    if (!cands.length && !countCands.length) {
      joinItems = []; countItems = []; joinShown = null; tileJoinListEl.textContent = ''; tileCountListEl.textContent = '';
      const showDone = paintJoinDone();
      const showCountDone = paintCountDone();
      tileJoinEl.hidden = !showDone;
      tileCountEl.hidden = !showCountDone;
      done();
      return;
    }
    if (joinShown && joinShown.rows === state.rows && joinShown.lang === lang) { paintJoin(joinItems); paintCount(countItems); done(); return; }
    // Des cartes d'avant (autres lignes, autre langue) se retirent d'abord : elles proposeraient, un instant, ce qui n'est plus vrai.
    tileJoinEl.hidden = true;
    tileCountEl.hidden = true;
    tileJoinListEl.textContent = '';
    tileCountListEl.textContent = '';
    const tables = GristBI.adviceJoin.tablesToLoad(cands.concat(countCands));
    Promise.all(tables.map((table) => GristBI.api.loadTable(table).then((res) => [table, res && res.rows], () => [table, null]))).then((pairs) => {
      if (token !== joinToken || tilePanel.hidden || store.getState().rows !== state.rows) return; // fermé, rouvert, lignes changées ou déjà recalculé
      const secondary = {};
      pairs.forEach(([table, rows]) => { if (Array.isArray(rows)) secondary[table] = rows; });
      const result = GristBI.adviceJoin.propose(state.rows, secondary, opts);
      const counts = GristBI.adviceJoin.proposeSummaries(state.rows, secondary, opts);
      joinShown = { rows: state.rows, lang };
      paintJoin(result.proposals);
      paintCount(counts.proposals);
      done();
    });
  }

  tileJoinListEl.addEventListener('click', (evt) => {
    const btn = evt.target.closest('button[data-join]');
    const item = btn && joinItems[Number(btn.dataset.join)];
    if (!item) return;
    GristBI.greyed.set(btn, t('grey.busy'), { silent: true });
    linkTable(item.join).then((joined) => {
      if (!joined) { renderJoin(); return; }
      joinDone = { table: item.table, column: item.column, axes: item.reasonVars.axes };
      // Les lignes ont changé (colonnes de l'autre table) : la phrase de confirmation prend la place des cartes, les suggestions se recalculent.
      renderJoin();
      renderPages();
      renderCompletion(() => { (tileCompleteListEl.querySelector('button[data-complete]') || typeGridEl.querySelector('.type-card') || tilePanelCloseBtn).focus({ preventScroll: true }); });
    });
  });

  // Un clic sur « Ajouter le nombre de … » pose le résumé `COUNT(*)` (`joinColumn` : la jointure, les lignes refaites, la phrase de confirmation dans
  // `tileCountDoneEl`) ; si la colonne n'arrive pas les cartes reviennent, sinon les suggestions se recalculent sur les lignes qui portent le nombre.
  tileCountListEl.addEventListener('click', (evt) => {
    const btn = evt.target.closest('button[data-count]');
    const item = btn && countItems[Number(btn.dataset.count)];
    if (!item) return;
    GristBI.greyed.set(btn, t('grey.busy'), { silent: true });
    joinColumn(item.id, tileCountDoneEl).then((joined) => {
      if (!joined) { renderJoin(); return; }
      countDone = { id: item.id };
      renderJoin();
      renderPages();
      renderCompletion(() => { (tileCompleteListEl.querySelector('button[data-complete]') || typeGridEl.querySelector('.type-card') || tilePanelCloseBtn).focus({ preventScroll: true }); });
    });
  });

  // « Ajouter une page entière » (js/advice-pages.js) : les modèles de rapport (vue d'ensemble, évolution, répartition) proposés comme PAGES quand ils
  // apportent au moins trois visualisations que les tuiles posées (toutes pages) ne montrent pas encore. Un clic crée la page (`store.addPage`, qui y
  // navigue) et y pose ces visualisations ; la proposition disparaît d'elle-même (ses visualisations sont désormais des tuiles posées). Même discipline
  // que `renderCompletion` : calcul différé après le dessin, jamais écrit s'il est périmé (`pagesToken`), liste retirée avant le recalcul, focus rendu
  // APRÈS le dessin, annonce dans une zone de statut. Rien tant que le tableau de bord n'a aucune tuile (l'écran d'accueil s'en charge).
  let pagesToken = 0;
  let pagesItems = [];
  let pagesShown = null; // { rows, lang, tiles, names } : ce que les cartes affichées ont lu (rien ne se refait si rien de cela n'a changé)

  const pageNamesOf = (state) => state.pages.map((page) => page.name).join('\u0001');

  function hidePages() {
    pagesToken++;
    pagesItems = [];
    pagesShown = null;
    tilePagesListEl.textContent = '';
    tilePagesEl.hidden = true;
  }

  function paintPages(items) {
    pagesItems = items;
    tilePagesListEl.textContent = '';
    items.forEach((p, i) => {
      const title = t(p.titleKey, p.titleVars);
      const li = document.createElement('li');
      li.className = 'complete-card page-card';
      const types = p.tiles.map((tile) => `<span class="page-card-type">${icon('type-' + tile.type)}</span>`).join('');
      GristBI.safeHtml.setHtml(li, `<div class="complete-body"><h4 class="complete-card-title">${escapeHtml(title)}</h4>`
        + `<div class="page-card-types" aria-hidden="true">${types}</div>`
        + `<p class="complete-card-reason">${escapeHtml(t(p.reasonKey, p.reasonVars))}</p>`
        + `<button type="button" class="gf-btn gf-btn-sm" data-page="${i}" aria-label="${escapeHtml(t('tilePanel.pages.addAria', { page: p.pageName, n: p.tiles.length }))}">${escapeHtml(t('tilePanel.pages.add'))}</button></div>`);
      tilePagesListEl.appendChild(li);
    });
    tilePagesEl.hidden = !items.length;
  }

  // `afterPaint` (facultatif) : appelé une fois les cartes dessinées (ou retirées).
  function renderPages(afterPaint) {
    const token = ++pagesToken;
    const done = () => { if (afterPaint) afterPaint(); };
    const state = store.getState();
    const tiles = tilesOfWorkingTable(state);
    if (!GristBI.advicePages || S.editingTileId || !state.rows.length || !tiles.length) { hidePages(); done(); return; }
    const lang = GristBI.i18n.getLang();
    const names = pageNamesOf(state);
    if (pagesShown && pagesShown.rows === state.rows && pagesShown.lang === lang && pagesShown.names === names && sameRefs(pagesShown.tiles, tiles)) { paintPages(pagesItems); done(); return; }
    // Des cartes calculées pour d'autres tuiles ou d'autres pages se retirent d'abord : elles proposeraient, un instant, ce qui vient d'être posé.
    tilePagesEl.hidden = true;
    tilePagesListEl.textContent = '';
    setTimeout(() => {
      if (token !== pagesToken || tilePanel.hidden) return; // fermé, rouvert ou déjà recalculé entre-temps
      const result = GristBI.advicePages.propose(state.rows, tiles, state.pages, { t, lang });
      pagesShown = { rows: state.rows, lang, tiles, names };
      paintPages(result.proposals);
      done();
    }, 0);
  }

  tilePagesListEl.addEventListener('click', (evt) => {
    const btn = evt.target.closest('button[data-page]');
    const item = btn && pagesItems[Number(btn.dataset.page)];
    if (!item) return;
    store.addPage(item.pageName);
    item.tiles.forEach((tile, i) => store.addTile(Object.assign({ id: genTileId(i) }, tile)));
    tilePagesLiveEl.textContent = t('tilePanel.pages.added', { page: item.pageName, n: item.tiles.length });
    renderCompletion();
    renderPages(() => { (tilePagesListEl.querySelector('button[data-page]') || tileCompleteListEl.querySelector('button[data-complete]') || typeGridEl.querySelector('.type-card') || tilePanelCloseBtn).focus({ preventScroll: true }); });
  });

  // « Que faire avec cette colonne ? » (js/advice-column.js) : la personne choisit une colonne dans le champ à autocomplétion, on lui dit ce qu'elle est
  // (une phrase), combien de tuiles la lisent déjà, et on lui montre jusqu'à trois tuiles qui la lisent — les MÊMES cartes que « Pour compléter ».
  // Même discipline que `renderCompletion` : calcul différé après le dessin (un jeton écarte un résultat périmé), liste retirée avant le recalcul,
  // focus rendu APRÈS le dessin, annonce dans une zone de statut. Rien tant qu'aucune colonne n'est choisie.
  let columnToken = 0;
  let columnItems = [];
  // Ce que les résultats affichés ont lu (colonne, lignes, langue, tuiles posées) : tant que rien de cela n'a changé, un événement `change` du
  // champ ne refait RIEN. Il en arrive un second à la perte du focus (le navigateur le déclenche à son tour après celui que le combobox émet
  // lui-même) : refaire la liste à ce moment retirait le bouton « Ajouter » entre le bouton de la souris enfoncé et relâché, et le clic se perdait
  // (trouvé par un vrai clic Playwright, pas par la lecture).
  let columnShown = null;
  S.columnHelperRows = null; // les lignes pour lesquelles les résultats affichés ont été calculés (voir refreshColumnSelects)

  function columnResultsAreFresh() {
    const ctx = columnContext(store.getState());
    return !!columnShown && columnShown.column === columnPickEl.value && columnShown.table === ctx.table && columnShown.rows === ctx.rows
      && columnShown.lang === GristBI.i18n.getLang() && sameRefs(columnShown.tiles, ctx.tiles);
  }

  // --- La table de « Que faire avec cette colonne ? » (lot 3C de « Colonnes de toutes les tables », 26/11/2026) ---------------------------
  // Des boutons de table, comme dans le menu Filtre (au moins deux tables dans le document) : le choix par défaut est la table de travail ; une
  // autre table donne SES colonnes (lue en silence, comme pour les suggestions du lot 3A) et des propositions qui ne comptent que les tuiles posées
  // sur cette table et se posent avec `table`. Le choix est oublié à chaque ouverture et fermeture du panneau, et dès que les lignes lues sont
  // périmées (changement de table de travail, rechargement des données).
  S.columnTable = '';       // '' = la table de travail
  S.columnTableRows = null; // les lignes de l'autre table choisie (`null` tant qu'elle n'est pas lue, ou si elle est illisible ou vide)
  S.columnTableInfo = {};   // les types Grist de SES colonnes (jamais ceux de la table de travail)
  let columnTableNames = [];
  let columnTablesShown = '';
  let columnTableStatus = ''; // 'loading' | 'ready' | 'failed' | 'empty' ('' = la table de travail)
  let columnTableToken = 0;   // le dernier choix de table compte (la lecture d'une table peut arriver après un autre clic)

  // Ce sur quoi le bloc raisonne : la table choisie, ses lignes, ses types Grist et les tuiles qui la lisent.
  function columnContext(state) {
    const table = S.columnTable;
    if (!table) return { table: '', rows: state.rows, info: undefined, tiles: tilesOfWorkingTable(state) };
    return { table, rows: S.columnTableRows, info: S.columnTableInfo, tiles: GristBI.adviceTables ? GristBI.adviceTables.tilesOf(tilesOfAllPages(state), table, false) : [] };
  }

  function updateColumnTableNote() {
    const table = S.columnTable;
    const key = !table ? '' : ({ loading: 'tilePanel.column.tableLoading', failed: 'tilePanel.column.tableFailed', empty: 'tilePanel.column.tableEmpty' }[columnTableStatus] || 'tilePanel.column.tableScope');
    columnTableNoteEl.hidden = !key;
    columnTableNoteEl.textContent = key ? t(key, { table }) : '';
  }

  // Les boutons : reconstruits seulement si la liste des tables change (sinon seul `aria-pressed` bouge, le focus reste sur le bouton cliqué).
  function renderColumnTables() {
    const current = S.columnTable || workingTableOf(store.getState());
    columnTableField.hidden = !GristBI.adviceTables || columnTableNames.length < 2;
    const key = columnTableNames.join('\u0001');
    if (key !== columnTablesShown) {
      columnTablesShown = key;
      GristBI.safeHtml.setHtml(columnTablesEl, columnTableNames.map((name) => `<button type="button" class="gf-btn gf-btn-sm filter-table-btn" data-table="${escapeHtml(name)}" aria-pressed="false">${escapeHtml(name)}</button>`).join(''));
    }
    columnTablesEl.querySelectorAll('.filter-table-btn').forEach((btn) => btn.setAttribute('aria-pressed', btn.dataset.table === current ? 'true' : 'false'));
    updateColumnTableNote();
  }

  async function loadColumnTables() {
    let tables = [];
    try { tables = await GristBI.api.listAvailableTables(); } catch (e) { console.warn('[GristBI] liste des tables illisible (Que faire avec cette colonne ?)', e); }
    columnTableNames = tables;
    renderColumnTables();
  }

  // Le champ « Colonne » porte les colonnes de la table choisie : celles de la table de travail (js/main-fields.js:fillColumnPick, avec les tables
  // liées), ou celles de l'autre table, sans jointure — aucune tant qu'elle n'est pas lue.
  function refreshColumnPick() {
    if (!S.columnTable) { parts.fillColumnPick(store.getState().rows); return; }
    const rows = S.columnTableRows;
    fillCombobox(columnPickEl, rows && GristBI.adviceColumn ? GristBI.adviceColumn.pickableColumns(availableColumns(rows)) : [], { keepEmpty: true });
  }

  async function chooseColumnTable(table) {
    const next = table && table !== store.getState().workingTable ? table : '';
    if (next === S.columnTable) return;
    const token = ++columnTableToken;
    S.columnTable = next;
    S.columnTableRows = null;
    S.columnTableInfo = {};
    columnTableStatus = next ? 'loading' : '';
    columnPickEl.value = '';
    hideColumnResults();
    renderColumnTables();
    refreshColumnPick();
    if (!next) return;
    const read = await readWithin(suggestionTable(next), SUGGESTION_READ_TIMEOUT_MS);
    if (token !== columnTableToken || S.columnTable !== next) return;
    const ok = Array.isArray(read.rows) && read.rows.length > 0;
    S.columnTableRows = ok ? read.rows : null;
    S.columnTableInfo = read.columnInfo || {};
    columnTableStatus = !Array.isArray(read.rows) ? 'failed' : (ok ? 'ready' : 'empty');
    updateColumnTableNote();
    refreshColumnPick();
  }

  // Le choix de table est oublié : à l'ouverture et à la fermeture du panneau, et quand les lignes lues ne sont plus celles du document
  // (js/main-session.js : changement de table de travail, rechargement des données).
  function resetColumnTable() {
    columnTableToken++;
    const had = S.columnTable !== '';
    S.columnTable = '';
    S.columnTableRows = null;
    S.columnTableInfo = {};
    columnTableStatus = '';
    if (had) { columnPickEl.value = ''; hideColumnResults(); parts.fillColumnPick(store.getState().rows); }
    renderColumnTables();
  }

  function hideColumnResults() {
    columnToken++;
    columnItems = [];
    columnShown = null;
    S.columnHelperRows = null;
    columnProfileEl.textContent = '';
    columnUsedEl.textContent = '';
    columnEmptyEl.textContent = '';
    columnEmptyEl.hidden = true;
    columnListEl.textContent = '';
    columnLiveEl.textContent = '';
  }

  function renderColumnHelper(afterPaint) {
    const token = ++columnToken;
    const done = () => { if (afterPaint) afterPaint(); };
    const column = columnPickEl.value;
    const state = store.getState();
    const ctx = columnContext(state);
    if (!GristBI.adviceColumn || S.editingTileId || !column || !ctx.rows || !ctx.rows.length) { hideColumnResults(); done(); return; }
    // Les résultats d'avant se retirent d'abord : ils parleraient de la colonne précédente ou de tuiles qui ont changé.
    columnItems = [];
    columnShown = null;
    columnUsedEl.textContent = '';
    columnEmptyEl.hidden = true;
    columnListEl.textContent = '';
    columnProfileEl.textContent = t('tilePanel.column.working');
    setTimeout(() => {
      if (token !== columnToken || tilePanel.hidden) return; // fermé, rouvert, autre colonne ou déjà recalculé entre-temps
      const lang = GristBI.i18n.getLang();
      // Une AUTRE table (`ctx.table`) : ses types Grist, les tuiles posées sur elle, et des propositions qui portent `table`.
      const result = GristBI.adviceColumn.describe(ctx.rows, ctx.tiles, column, { t, lang, limit: 3, table: ctx.table, columnInfo: ctx.info });
      if (!result.ok) { hideColumnResults(); done(); return; }
      S.columnHelperRows = ctx.rows;
      columnShown = { column, table: ctx.table, rows: ctx.rows, lang, tiles: ctx.tiles };
      columnItems = result.items;
      columnProfileEl.textContent = t(result.roleKey, result.roleVars);
      columnUsedEl.textContent = result.usedBy ? t(GristBI.adviceColumn.USED_KEY, { n: result.usedBy }) : '';
      columnListEl.textContent = '';
      fillCards(columnListEl, result.items, ctx.rows, lang, 'data-column-add');
      columnEmptyEl.hidden = !result.emptyKey;
      columnEmptyEl.textContent = result.emptyKey ? t(result.emptyKey) : '';
      columnLiveEl.textContent = result.items.length ? t('tilePanel.column.found', { n: result.items.length, column }) : t(result.emptyKey);
      done();
    }, 0);
  }

  columnPickEl.addEventListener('change', () => { if (!columnResultsAreFresh()) renderColumnHelper(); });
  columnTablesEl.addEventListener('click', (evt) => {
    const btn = evt.target.closest('.filter-table-btn');
    if (btn) chooseColumnTable(btn.dataset.table);
  });
  columnListEl.addEventListener('click', (evt) => {
    const btn = evt.target.closest('button[data-column-add]');
    const item = btn && columnItems[Number(btn.dataset.columnAdd)];
    if (!item) return;
    const id = genTileId(0);
    store.addTile(Object.assign({ id }, item.tileData));
    flashTile(id);
    // La tuile posée n'est plus à compléter : « Pour compléter » et les pages proposées se recalculent aussi.
    renderCompletion();
    renderPages();
    renderColumnHelper(() => {
      // La tuile posée n'est plus proposée : le focus reste dans la liste (jamais perdu avec le bouton qui disparaît), puis sur le champ.
      (columnListEl.querySelector('button[data-column-add]') || columnPickEl).focus({ preventScroll: true });
    });
  });
})(window);
