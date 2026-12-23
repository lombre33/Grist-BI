/*
 * Bootstrap de l'UI — panneau « Ajouter une visualisation » : choix du type, réglages, aperçu vivant, conseil. Voir js/main.js.
 * Les suggestions du panneau (« Pour compléter », jointure d'une colonne Référence, page entière, « Que faire avec cette colonne ? ») sont
 * dans js/main-suggest.js (coupé le 10/12/2026, audit `gwaudit` A-TAILLE-01).
 */
(function (global) {
  'use strict';
  const GristBI = global.GristBI || (global.GristBI = {});
  const parts = GristBI.mainParts;
  const S = parts.S;
  const { escapeHtml } = GristBI.data;
  const { t } = GristBI.i18n;
  const {
    addTileForm, addTileOpenBtn, advancedDetailsEl, aggSelect, aggSizeSelect, aggYSelect, areaCheckbox, availableColumns,
    binsInput, thresholdInput, chooseStepEl, clearFormErrors, columnDimensionSelect, comboModeSelect, configureStepEl, dateColumnSelect,
    dimensionSelect, donutCheckbox, drillCrossFilterCheckbox, emptyStateAddBtn, endColumnSelect, gaugeMaxInput, gaugeMinInput,
    goodPctInput, horizontalCheckbox, icon, lineShapeSelect, measureModeSelect, measureSelect, measureSizeSelect,
    measureYSelect, paletteSelect, panelBackBtn, pivotHeatCheckbox, radarCompareAverageCheckbox, radarEntityColumnSelect,
    colorTargetCheckbox, radarEntityValueSelect, radarModeSelect, readTileForm, refLineSelect, refValueInput, resetDrillLevels,
    resetRadarAxes, seriesSelect, setColumnsPicker, setDrillLevels, setNumberFormatForm, setRadarAxes, setTargetDirForm, showFormErrors,
    showPctCheckbox, smallMultiplesCheckbox, sortSelect, sparklineCheckbox, stackPercentCheckbox, stackedCheckbox,
    startColumnSelect, stopEditTile, store, submitTileBtn, targetAggSelect, targetColumnSelect, targetInput, tileAdviceEl, tileLinkNoteEl,
    columnPickEl, tilePanel, tilePanelCloseBtn, tilePanelTitle, tilePreviewEl, tilePreviewEmptyEl, tileTextInput,
    tileTitleInput, tileTypeSelect, trendDimensionSelect, typeGridEl, typeLegendEl, typeLineNameEl, updateFormFieldsForType,
    updateNumberFormatUI, valueLabelsCheckbox, warnPctInput, welcomeAddBtn, wordCloudSplitCheckbox, workspaceEl,
    workspaceMainEl, clearFormColumns, fillCombobox, formRows, refreshFormColumns, tableInput, tableNoteEl,
    updateTableFieldVisibility, writeTableNote, fillCommonFields
  } = parts;
  // Définies dans un fichier chargé plus tard (les suggestions : js/main-suggest.js, juste après celui-ci) : liaison tardive, résolue à l'appel.
  const {
    buildTileElement, setMode, ensureTableRows, hideColumnResults, hideCompletion, hideJoin, hidePages,
    loadColumnTables, renderColumnHelper, renderCompletion, renderJoin, renderPages, resetColumnTable
  } = parts.late(
    'buildTileElement', 'setMode', 'ensureTableRows', 'hideColumnResults', 'hideCompletion', 'hideJoin', 'hidePages',
    'loadColumnTables', 'renderColumnHelper', 'renderCompletion', 'renderJoin', 'renderPages', 'resetColumnTable'
  );
  Object.assign(parts, {
    closeTilePanel, flashTile, openTilePanel, refreshTableField, refreshTilePanelTexts, schedulePreview, updateAdvancedVisibility, updatePanelTexts
  });

  // =============================================================================================
  // Panneau latéral « Ajouter / Modifier une visualisation » (audit UI/UX du 18/11/2026, lot 2)
  // ---------------------------------------------------------------------------------------------
  // Deux étapes dans un même panneau : « Choisir » (une carte par type, avec la ligne de
  // js/advice.js:adviceForType) puis « Régler » (le formulaire d'avant, mêmes ids, options avancées
  // repliées, aperçu en direct, conseil en direct). Le panneau est en flux normal (voir css/style.css) :
  // il ne recouvre jamais la barre. Toute la lecture du formulaire passe par readTileForm() ci-dessus.
  // =============================================================================================
  const TYPE_CARDS = ['bar', 'histogram', 'box', 'line', 'combo', 'pie', 'treemap', 'sunburst', 'funnel', 'sankey', 'calendar', 'gantt', 'scatter', 'waterfall', 'radar', 'wordcloud', 'kpi', 'gauge', 'progress', 'pivot', 'heatmap', 'table', 'text'];

  const PREVIEW_TILE_ID = '__preview__';

  // Types de tuile portés par une extension de GFS (js/extensions.js:EXTENSIONS).
  const TYPE_EXTENSION = { wordcloud: 'nuage-de-mots' };

  let panelOpener = null;

  let previewTimer = null;

  function updatePanelTexts() {
    const editing = Boolean(S.editingTileId);
    tilePanelTitle.textContent = t(editing ? 'tilePanel.title.edit' : 'tilePanel.title.add');
    submitTileBtn.textContent = t(editing ? 'tileForm.submit.edit' : 'tileForm.submit.add');
    const type = tileTypeSelect.value;
    GristBI.safeHtml.setHtml(typeLineNameEl, `${icon('type-' + type)}<span>${escapeHtml(t('tileForm.type.' + type))}</span>`);
  }

  // Une carte par type, sur UNE ligne (icône + nom : audit de l'interface du 23/12/2026, changement 5). La phrase de conseil vient de
  // js/advice.js (avertissement propre à CES données, sinon « quand l'utiliser ») : elle n'est plus écrite sous le nom mais reste dans la carte
  // pour un lecteur d'écran (`.type-card-advice`, masquée à l'œil) et se lit dans l'infobulle (`data-hint`, que `markRecommended` complète
  // sans jamais l'effacer). Un type qui ne convient pas à ces données garde un signe : `data-fit="warn"` (icône de la couleur d'avertissement).
  // La parenthèse d'un nom (« Cascade (waterfall) ») n'est plus affichée : elle reste lue et dite par l'infobulle. Jamais de texte en dur.
  function renderTypeCards() {
    const rows = store.getState().rows;
    const columns = availableColumns(rows);
    typeGridEl.innerHTML = '';
    typeLegendEl.hidden = true;
    // Un type qui dépend d'une extension de GFS reste proposé, GRISÉ avec « pas encore » comme raison (consigne 019, point 4) ;
    // son clic ne choisit pas le type : voir `requestExtension`.
    TYPE_CARDS.forEach((type) => {
      const extensionId = TYPE_EXTENSION[type];
      const locked = Boolean(extensionId) && GristBI.extensions.stateOf(extensionId) !== 'active';
      const advice = GristBI.advice ? GristBI.advice.adviceForType(type, rows, columns) : null;
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'type-card';
      card.dataset.type = type;
      const adviceText = locked
        ? t(GristBI.extensions.stateOf(extensionId) === 'inactive' ? 'ext.pending.hosted' : 'ext.pending.standalone', { extension: t('ext.name.' + extensionId) })
        : (advice ? t(advice.key, advice.vars) : '');
      const fullName = t('tileForm.type.' + type);
      const paren = fullName.match(/^(.*\S)\s*(\([^)]*\))\s*$/);
      const nameHtml = paren ? `${escapeHtml(paren[1])}<span class="sr-only"> ${escapeHtml(paren[2])}</span>` : escapeHtml(fullName);
      GristBI.safeHtml.setHtml(card, `${icon('type-' + type)}<span class="type-card-name">${nameHtml}</span>`
        + `<span class="type-card-advice" data-level="${locked ? 'locked' : (advice ? advice.level : '')}">${escapeHtml(adviceText)}</span>`);
      card.dataset.hint = adviceText ? `${fullName}\n${adviceText}` : fullName;
      card.title = card.dataset.hint;
      if (!locked && advice && advice.level === 'warn') card.dataset.fit = 'warn';
      if (locked) { card.classList.add('type-card-locked', 'gf-greyed'); card.setAttribute('aria-disabled', 'true'); }
      card.addEventListener('click', () => chooseType(type));
      typeGridEl.appendChild(card);
    });
  }

  // --- Le champ « Table » (lot 2 de « colonnes de toutes les tables », 26/11/2026) ---------------------------------------------------------
  // Une visualisation lit la table de travail du rapport, sauf si on en choisit une autre ici : elle porte alors `tile.table` et ne voit que les
  // lignes (et les filtres) de cette table. Le champ ne se montre que si le document compte au moins deux tables. Les listes de colonnes du formulaire
  // suivent la table choisie (`S.formTable`, `formRows`) ; la table est lue à la demande (`ensureTableRows`).
  // Pas de `beforeOpen` (la liste s'ouvre alors tout de suite, comme celle des colonnes) : une liste qui s'ouvre après une attente échappe à l'Échap
  // synthétique de `showFormErrors`, qui fermerait le PANNEAU au lieu de la liste. La liste se relit à l'ouverture du panneau et à chaque prise de
  // focus du champ (une table créée dans Grist entre-temps se voit à l'ouverture suivante).
  GristBI.combobox.attach(tableInput, tableInput.nextElementSibling, { strict: true });

  let tableNames = '';
  async function loadTableOptions() {
    let tables = [];
    try { tables = await GristBI.api.listAvailableTables(); } catch (e) { console.error('[GristBI] liste des tables illisible (champ Table)', e); }
    S.tableCount = tables.length;
    // Une liste identique ne se repose pas : `setOptions` d'un champ strict efface un texte en cours de frappe.
    if (tables.join('\n') !== tableNames) {
      tableNames = tables.join('\n');
      const typing = tableInput.value;
      fillCombobox(tableInput, tables);
      if (tables.indexOf(typing) !== -1) tableInput.value = typing;
    }
    updateTableFieldVisibility();
    return tables;
  }

  async function refreshTableField() {
    await loadTableOptions();
    tableInput.value = S.formTable || store.getState().workingTable;
    updateTableNote();
    updateTableFieldVisibility();
  }

  tableInput.addEventListener('focus', () => { loadTableOptions(); });

  // Ce que dit le champ de la table choisie : lecture en cours, illisible, ou la portée de la tuile (ses filtres sont ceux de SA table).
  function updateTableNote() {
    writeTableNote(tableNoteEl, S.formTable, { failed: 'tileTable.failed', loading: 'tileForm.table.loading', scope: 'tileForm.table.other' });
  }

  // Un seul changement à la fois compte : le dernier (une lecture lente d'une table abandonnée n'écrit rien dans le formulaire).
  let tableChangeToken = 0;
  async function changeFormTable() {
    const chosen = tableInput.value;
    const table = chosen && chosen !== store.getState().workingTable ? chosen : '';
    if (table === S.formTable) return;
    const token = ++tableChangeToken;
    S.formTable = table;
    // Les colonnes choisies appartenaient à l'autre table : on les vide (un même nom ailleurs n'est pas la même colonne), sans toucher au reste.
    clearFormColumns();
    refreshFormColumns();
    updateTableNote();
    updateTableFieldVisibility();
    if (table) await ensureTableRows(table);
    if (token !== tableChangeToken || S.formTable !== table) return;
    updateTableNote();
    refreshFormColumns();
    if (!S.editingTileId) applyTypeDefaults(tileTypeSelect.value); // un nouvel ajout : les colonnes que cette table suggère, comme au choix du type
    updateFormFieldsForType();
    schedulePreview();
  }

  tableInput.addEventListener('change', changeFormTable);

  // Remet le formulaire à blanc (les valeurs du dernier ajout ne doivent pas fuiter dans le suivant).
  function resetTileForm() {
    dimensionSelect.value = '';
    measureSelect.value = '';
    aggSelect.value = 'sum';
    measureYSelect.value = '';
    aggYSelect.value = 'sum';
    measureSizeSelect.value = '';
    aggSizeSelect.value = 'sum';
    comboModeSelect.value = 'measure';
    binsInput.value = '';
    thresholdInput.value = '';
    columnDimensionSelect.value = '';
    startColumnSelect.value = '';
    endColumnSelect.value = '';
    seriesSelect.value = '';
    resetDrillLevels();
    drillCrossFilterCheckbox.checked = false;
    measureModeSelect.value = 'brut';
    dateColumnSelect.value = '';
    trendDimensionSelect.value = '';
    targetInput.value = '';
    targetColumnSelect.value = '';
    targetAggSelect.value = '';
    setTargetDirForm('atLeast');
    goodPctInput.value = GristBI.data.DEFAULT_GOOD_PCT;
    warnPctInput.value = GristBI.data.DEFAULT_WARN_PCT;
    sparklineCheckbox.checked = false;
    radarModeSelect.value = 'dimension';
    resetRadarAxes();
    radarEntityColumnSelect.value = '';
    radarEntityValueSelect.value = '';
    radarCompareAverageCheckbox.checked = false;
    wordCloudSplitCheckbox.checked = false;
    sortSelect.value = '';
    horizontalCheckbox.checked = false;
    areaCheckbox.checked = false;
    stackedCheckbox.checked = false;
    stackPercentCheckbox.checked = false;
    smallMultiplesCheckbox.checked = false;
    lineShapeSelect.value = '';
    valueLabelsCheckbox.checked = false;
    paletteSelect.value = 'standard';
    pivotHeatCheckbox.checked = false;
    refLineSelect.value = '';
    refValueInput.value = '';
    colorTargetCheckbox.checked = false;
    setNumberFormatForm(null);
    donutCheckbox.checked = false;
    showPctCheckbox.checked = false;
    gaugeMinInput.value = 0;
    gaugeMaxInput.value = 100;
    tileTitleInput.value = '';
    tileTextInput.value = '';
    setColumnsPicker([]);
    advancedDetailsEl.open = false;
  }

  // Préremplit le formulaire avec les valeurs que js/advice.js propose pour ce type et CES données
  // (vraie catégorie en dimension, vraie colonne numérique en mesure — jamais « Région / Région »).
  // Même ordre que startEditTile : ce qui commande la visibilité des champs d'abord, puis
  // updateFormFieldsForType(), puis mesure/agrégat/tendance.
  function applyTypeDefaults(type) {
    resetTileForm();
    tileTypeSelect.value = type;
    const rows = formRows();
    const typeDefaults = GristBI.advice ? GristBI.advice.defaultsForType(type, rows, availableColumns(rows)) : null;
    if (typeDefaults) {
      if (typeDefaults.dimension) dimensionSelect.value = typeDefaults.dimension;
      fillCommonFields(typeDefaults);
      if (typeDefaults.drillDimensions) setDrillLevels(typeDefaults.drillDimensions);
      if (Number.isFinite(typeDefaults.gaugeMin)) gaugeMinInput.value = typeDefaults.gaugeMin;
      if (Number.isFinite(typeDefaults.gaugeMax)) gaugeMaxInput.value = typeDefaults.gaugeMax;
      if (typeDefaults.radarAxisMode === 'columns') setRadarAxes(typeDefaults.radarAxes);
      donutCheckbox.checked = !!typeDefaults.donut;
      showPctCheckbox.checked = !!typeDefaults.showPct;
      if (typeDefaults.columns) setColumnsPicker(typeDefaults.columns);
    }
    updateFormFieldsForType();
    if (typeDefaults) {
      measureSelect.value = typeDefaults.measure || '';
      aggSelect.value = typeDefaults.aggFn || 'sum';
      aggYSelect.value = typeDefaults.aggFnY || typeDefaults.aggFn || 'sum';
      aggSizeSelect.value = typeDefaults.aggFn || 'sum';
      trendDimensionSelect.value = typeDefaults.trendDimension || '';
    }
  }

  // Un clic sur une fonction grisée (consigne 019, point 4) : dans GFS, sa fenêtre « Apps et extensions » s'ouvre sur la ligne de
  // l'extension ; l'app seule montre la fenêtre du grisé du guide (section 5). Rien n'est jamais ajouté sans le geste de la personne.
  async function requestExtension(extensionId, type) {
    const state = await GristBI.extensions.requestInstall(extensionId);
    if (state === 'refused') {
      // Règle 17 (consigne GFS 042) : le bouton « Ouvrir Apps et extensions » ouvre la fenêtre de GFS (`GfsLink.openApps()`) ; l'événement `extensions` repeint la tuile si la personne
      // y ajoute l'extension. Un GFS d'avant ce geste (ou refusé) : la même fenêtre dit pourquoi il n'y a pas de bouton.
      await GristBI.gfsGestures.offer({
        title: t('ext.install.failed.title'),
        message: t('ext.install.failed.body', { extension: t('ext.name.' + extensionId) }),
        gesture: 'openApps'
      });
      return;
    }
    if (state !== 'standalone') return;
    await GristBI.dialogs.notice({
      title: t('ext.standalone.title'),
      message: t('ext.standalone.body', { feature: t('tileForm.type.' + type), extension: t('ext.name.' + extensionId) })
    });
  }

  function chooseType(type) {
    const extensionId = TYPE_EXTENSION[type];
    if (extensionId && GristBI.extensions.stateOf(extensionId) !== 'active') { requestExtension(extensionId, type); return; }
    applyTypeDefaults(type);
    S.submitAttempted = false;
    clearFormErrors();
    setPanelStep('configure');
  }

  function setPanelStep(step) {
    chooseStepEl.hidden = step !== 'choose';
    configureStepEl.hidden = step !== 'configure';
    if (step === 'choose') {
      disposePreview();
      const first = typeGridEl.querySelector('.type-card');
      (first || tilePanelCloseBtn).focus();
    } else {
      updatePanelTexts();
      renderPreview();
      // Le focus va à l'étape elle-même, jamais dans un champ : un combobox ouvre sa liste au focus (voir
      // js/appbar.js) et la liste d'une dimension recouvrirait le reste du formulaire dès l'ouverture.
      // Tab mène au 1er champ.
      configureStepEl.focus({ preventScroll: true });
    }
  }

  function updateAdvancedVisibility() {
    advancedDetailsEl.hidden = !Array.from(advancedDetailsEl.querySelectorAll('.field')).some((f) => !f.hidden);
  }

  function openTilePanel(opts) {
    opts = opts || {};
    if (S.mode !== 'edit') setMode('edit'); // l'API publique peut être appelée depuis le mode Lecture
    const opener = document.activeElement;
    panelOpener = (opener && opener !== document.body && opener.id !== 'tile-panel-close') ? opener : addTileOpenBtn;
    const wasOpen = !tilePanel.hidden;
    if (!opts.editing) {
      stopEditTile();
      if (S.formTable) { S.formTable = ''; refreshFormColumns(); } // un nouvel ajout repart de la table de travail
      resetTileForm();
    }
    tilePanel.hidden = false;
    refreshTableField();
    resetColumnTable();
    loadColumnTables();
    workspaceEl.classList.add('panel-open');
    addTileOpenBtn.setAttribute('aria-expanded', 'true');
    S.submitAttempted = false;
    clearFormErrors();
    hideLinkNote();
    renderTypeCards();
    renderCompletion();
    renderJoin();
    renderPages();
    columnPickEl.value = '';
    hideColumnResults();
    updatePanelTexts();
    if (opts.type && !opts.editing) chooseType(opts.type);
    else setPanelStep(opts.step || 'choose');
    requestAnimationFrame(() => {
      GristBI.charts.resizeAll();
      if (!wasOpen) tilePanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  }

  // La phrase qui dit qu'un choix de colonne vient de relier une table (js/main-session.js:ensureColumnJoined) : valable le temps d'un panneau.
  function hideLinkNote() {
    tileLinkNoteEl.hidden = true;
    tileLinkNoteEl.textContent = '';
  }

  function closeTilePanel(returnFocus) {
    if (tilePanel.hidden) { if (S.editingTileId) stopEditTile(); return; }
    if (S.editingTileId) stopEditTile();
    if (S.formTable) { S.formTable = ''; refreshFormColumns(); }
    tilePanel.hidden = true;
    hideLinkNote();
    resetColumnTable();
    hideCompletion();
    hideJoin();
    hidePages();
    hideColumnResults();
    columnPickEl.value = '';
    workspaceEl.classList.remove('panel-open');
    addTileOpenBtn.setAttribute('aria-expanded', 'false');
    clearTimeout(previewTimer);
    disposePreview();
    clearFormErrors();
    S.submitAttempted = false;
    requestAnimationFrame(() => GristBI.charts.resizeAll());
    if (returnFocus) {
      const target = (panelOpener && document.body.contains(panelOpener) && panelOpener.getClientRects().length) ? panelOpener : addTileOpenBtn;
      target.focus();
    }
  }

  // Le bouton « Ajouter l'extension » de la tuile du nuage de mots (js/charts-cloud.js) fait le même geste que sa carte de type.
  GristBI.requestExtension = requestExtension;
  GristBI.openTilePanel = openTilePanel;

  GristBI.closeTilePanel = closeTilePanel;

  // --- Aperçu et conseil en direct ---------------------------------------------------------------
  function disposePreview() {
    GristBI.charts.disposeTile(PREVIEW_TILE_ID);
    tilePreviewEl.innerHTML = '';
  }

  function schedulePreview() {
    if (tilePanel.hidden || configureStepEl.hidden) return;
    clearTimeout(previewTimer);
    previewTimer = setTimeout(renderPreview, 200);
  }

  function renderPreview() {
    if (tilePanel.hidden || configureStepEl.hidden) return;
    const { tileData, errors, autoTitle } = readTileForm();
    tileTitleInput.placeholder = autoTitle || t('tilePanel.titleField.placeholder');
    refreshTileAdvice(tileData);
    disposePreview();
    tilePreviewEmptyEl.hidden = !errors.length;
    if (errors.length) return;
    const previewTile = Object.assign({}, tileData, { id: PREVIEW_TILE_ID });
    tilePreviewEl.appendChild(buildTileElement(previewTile, { preview: true }));
    GristBI.charts.renderTile(previewTile, store.getState(), tilePreviewEl);
  }

  // Un seul conseil à la fois (voir js/advice.js:adviceForTile), recalculé sur toutes les lignes.
  function refreshTileAdvice(tileData) {
    const advice = (GristBI.advice && tileData) ? GristBI.advice.adviceForTile(tileData, formRows()) : null;
    tileAdviceEl.hidden = !advice;
    if (advice) { tileAdviceEl.textContent = t(advice.key, advice.vars); tileAdviceEl.dataset.level = advice.level; }
    else tileAdviceEl.textContent = '';
  }

  // Après un changement de langue : les textes écrits par JS (titre, type, cartes, erreurs, aperçu).
  function refreshTilePanelTexts() {
    updatePanelTexts();
    if (tilePanel.hidden) return;
    renderTypeCards();
    renderCompletion();
    renderJoin();
    renderPages();
    if (columnPickEl.value) renderColumnHelper();
    if (!configureStepEl.hidden) {
      renderPreview();
      if (S.submitAttempted) showFormErrors(readTileForm().errors, false);
    }
  }

  // Un tuile qui vient d'être ajoutée ou modifiée clignote une fois : on voit où elle est tombée.
  function flashTile(id) {
    requestAnimationFrame(() => {
      const el = workspaceMainEl.querySelector(`.tile[data-tile-id="${id}"]`);
      if (!el) return;
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      el.classList.add('tile-flash');
      setTimeout(() => el.classList.remove('tile-flash'), 1600);
    });
  }

  function onFormActivity(evt) {
    // Pendant la frappe dans un combobox, la valeur n'est pas encore choisie : on attend son `change`.
    if (evt.type === 'input' && evt.target.classList && evt.target.classList.contains('combobox-input')) return;
    updateNumberFormatUI();
    schedulePreview();
    if (S.submitAttempted) showFormErrors(readTileForm().errors, false);
  }

  addTileForm.addEventListener('input', onFormActivity);

  addTileForm.addEventListener('change', onFormActivity);

  addTileOpenBtn.addEventListener('click', () => {
    if (!tilePanel.hidden && !S.editingTileId) closeTilePanel(true);
    else openTilePanel();
  });

  welcomeAddBtn.addEventListener('click', () => openTilePanel());

  // Le bouton de l'onglet vide en mode LECTURE (audit de l'interface du 23/12/2026, changement 4) : il passe en Édition et ouvre le panneau.
  // Il disparaît dès qu'on quitte la Lecture : le focus va d'abord au bouton « Ajouter » de la barre, qui devient celui que la fermeture
  // du panneau retrouve (`panelOpener`), jamais un bouton masqué.
  emptyStateAddBtn.addEventListener('click', () => {
    setMode('edit');
    addTileOpenBtn.focus({ preventScroll: true });
    openTilePanel();
  });

  tilePanelCloseBtn.addEventListener('click', () => closeTilePanel(true));

  panelBackBtn.addEventListener('click', () => setPanelStep('choose'));

  // Échap ferme le panneau — sauf si la liste d'un combobox est ouverte : c'est elle qui le prend
  // d'abord (phase de capture, pour lire l'état AVANT que combobox.js ne la ferme ; même règle que
  // js/appbar.js).
  tilePanel.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if (tilePanel.querySelector('.combobox-list:not([hidden])')) return;
    e.preventDefault();
    closeTilePanel(true);
  }, true);
})(window);
