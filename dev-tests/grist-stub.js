/*
 * Mock minimal de l'API Grist Custom Widget pour tester dev-tests/harness.html hors d'un
 * vrai document Grist. Couvre uniquement ce que ce POC utilise : grist.ready, grist.onRecords,
 * grist.docApi.{listTables,fetchTable,applyUserActions} avec
 * AddTable/AddRecord/UpdateRecord/BulkUpdateRecord/RemoveRecord/AddColumn/RenameTable.
 * Ne PAS utiliser comme référence de l'API réelle — voir docs.getgrist.com pour la vraie surface.
 */
(function () {
  'use strict';

  const REGIONS = ['Nord', 'Sud', 'Est', 'Ouest'];
  const PRODUITS = ['Widget A', 'Widget B', 'Widget C'];
  const MOIS = ['Janvier', 'Février', 'Mars'];

  function buildSampleRows() {
    let id = 1;
    const rows = [];
    let seed = 42;
    const rand = () => {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      return seed / 0x7fffffff;
    };
    for (const region of REGIONS) {
      for (const produit of PRODUITS) {
        for (const mois of MOIS) {
          rows.push({
            id: id++,
            Region: region,
            Produit: produit,
            Mois: mois,
            Montant: Math.round(300 + rand() * 1700),
            Quantite: Math.round(2 + rand() * 20)
          });
        }
      }
    }
    return rows;
  }

  const SAMPLE_ROWS = buildSampleRows();
  const SAMPLE_TABLE_ID = 'Ventes';

  // Pré-remplissage optionnel AVANT ce script (via page.addInitScript(), voir table-race-test.js) :
  // simule un document Grist qui a DÉJÀ ces tables d'une session widget précédente, pour tester ce
  // qui se passe à la RECONNEXION (le seul moment où le "faux négatif" décrit ci-dessous a un sens —
  // sur une table qui vient tout juste d'être créée dans CETTE session, il n'y a rien à retrouver).
  const tables = window.__gristStubPreseed ? JSON.parse(JSON.stringify(window.__gristStubPreseed)) : {};
  let nextRowId = 1 + Object.values(tables).reduce((max, t) => Math.max(max, ...(t.id || [0])), 0);

  function cloneColumnar(t) { return JSON.parse(JSON.stringify(t)); }

  // Simulation minimale des tables système Grist `_grist_Tables`/`_grist_Tables_column` — seule
  // façon, côté widget, de connaître le VRAI type d'une colonne d'une table arbitraire (voir
  // js/grist-api.js:realDateColumnIds, ajouté le 29/09/2026 : le point aveugle réel relevé ce
  // jour-là, une table choisie par l'utilisateur via le sélecteur n'a aucun schéma JS statique
  // connu de ce widget). Seules les colonnes réellement lues par ce widget sont modélisées
  // (`tableId` côté `_grist_Tables` ; `parentId`/`colId`/`type` côté `_grist_Tables_column`) — un
  // vrai `_grist_Tables_column` porte aussi `label`/`isFormula`/`widgetOptions`/etc., jamais lus
  // ici, donc jamais simulés. N'écrase PAS un préremplissage existant (`__gristStubPreseed`) qui
  // fournirait déjà ces tables — seulement initialisé s'il manque, pour que d'anciens scripts de
  // test qui préremplissent une table SANS ces métadonnées continuent de fonctionner à l'identique
  // (repli sur schéma JS statique côté widget, voir dateColumnIdsFrom, sans planter ici).
  if (!tables['_grist_Tables']) tables['_grist_Tables'] = { id: [], tableId: [] };
  if (!tables['_grist_Tables_column']) tables['_grist_Tables_column'] = { id: [], parentId: [], colId: [], type: [] };

  // `widgetOptions` (JSON texte, format des nombres « comme dans la colonne », js/grist-api.js:readColumnFormats)
  // et `_grist_DocInfo.documentSettings` (locale/currency du document) : ajoutés le 18/11/2026. Un préremplissage
  // qui fournit déjà `_grist_Tables_column` SANS `widgetOptions` est complété (une chaîne vide par colonne) pour que
  // les tableaux restent alignés. Forme réelle de ces deux tables NON vérifiée sur un vrai document Grist.
  (function padWidgetOptions() {
    const m = tables['_grist_Tables_column'];
    if (!m.widgetOptions) m.widgetOptions = m.id.map(() => '');
  })();
  if (!tables['_grist_DocInfo']) tables['_grist_DocInfo'] = { id: [1], documentSettings: ['{}'] };

  // Arbre des PAGES du document (js/internal-pages.js, 19/11/2026) : `AddTable` fait créer à Grist une vue (`_grist_Views`) ET une page
  // (`_grist_Pages`, au bout de la liste, indentation 0) par table, et pose `_grist_Tables.primaryViewId` — mesuré sur un vrai Grist (grist-core
  // `useractions.py:doAddView`), `retValues[0].views` rend la vue créée. `BulkUpdateRecord` y applique des positions EXPLICITES (c'est tout ce
  // dont le widget a besoin ; `null` = à la fin) : le mock ne rejoue PAS « une position égale à celle d'une autre page insère avant elle », le
  // widget n'en dépend plus. Un préremplissage qui fournit déjà ces tables est respecté ; `_grist_Views_section` (pour retrouver la page d'un
  // widget par son adresse) n'est jamais écrite par ce mock, seulement préremplie par un essai.
  if (!tables['_grist_Views']) tables['_grist_Views'] = { id: [], name: [], type: [] };
  if (!tables['_grist_Pages']) tables['_grist_Pages'] = { id: [], viewRef: [], indentation: [], pagePos: [], shareRef: [], options: [] };
  if (!tables['_grist_Views_section']) tables['_grist_Views_section'] = { id: [], parentId: [], parentKey: [], options: [] };
  if (!tables['_grist_Tables'].primaryViewId) tables['_grist_Tables'].primaryViewId = tables['_grist_Tables'].id.map(() => 0);
  function addPageForTable(tableId, title) {
    const views = tables['_grist_Views'];
    const pages = tables['_grist_Pages'];
    const viewId = nextRowId++;
    views.id.push(viewId); views.name.push(title); views.type.push('raw_data');
    const pagePos = pages.pagePos.reduce((max, v) => Math.max(max, v), 0) + 1;
    pages.id.push(nextRowId++); pages.viewRef.push(viewId); pages.indentation.push(0); pages.pagePos.push(pagePos);
    pages.shareRef.push(0); pages.options.push('');
    const metaIdx = tables['_grist_Tables'].tableId.indexOf(tableId);
    if (metaIdx >= 0) tables['_grist_Tables'].primaryViewId[metaIdx] = viewId;
    return viewId;
  }

  function metaTableRowId(tableId) {
    const idx = tables['_grist_Tables'].tableId.indexOf(tableId);
    return idx >= 0 ? tables['_grist_Tables'].id[idx] : null;
  }
  function registerMetaTable(tableId) {
    const newId = nextRowId++;
    tables['_grist_Tables'].id.push(newId);
    tables['_grist_Tables'].tableId.push(tableId);
    tables['_grist_Tables'].primaryViewId.push(0);
    return newId;
  }
  function registerMetaColumn(parentRowId, colId, type, widgetOptions) {
    tables['_grist_Tables_column'].widgetOptions.push(widgetOptions || '');
    tables['_grist_Tables_column'].id.push(nextRowId++);
    tables['_grist_Tables_column'].parentId.push(parentRowId);
    tables['_grist_Tables_column'].colId.push(colId);
    tables['_grist_Tables_column'].type.push(type);
  }

  // Type déclaré de chaque colonne, PAR TABLE (jamais mêlé à `tables[tableId]` lui-même : ce dernier
  // est renvoyé tel quel par fetchTable() via cloneColumnar, un champ technique ici s'y retrouverait
  // donc à tort comme une "colonne" de plus). Alimenté par AddTable/AddColumn, déplacé par
  // RenameTable — seul moyen pour ce mock de savoir qu'une colonne donnée doit être sérialisée comme
  // une vraie colonne Grist `Date` (voir toStoredValue ci-dessous), puisque columns[].type n'est
  // fourni qu'au moment de la création, jamais relu depuis fetchTable().
  const columnTypesByTable = {};

  // [Fidélité du mock améliorée le 29/09/2026, en vérifiant le format réel de l'API Grist après la
  // livraison du drill-down (js/data.js:epochSecondsToIsoDate documente pourquoi c'est nécessaire).]
  // Avant ce correctif, ce mock renvoyait sur fetchTable() EXACTEMENT la valeur donnée à AddRecord/
  // UpdateRecord (ici, la chaîne ISO 'AAAA-MM-JJ' que ce widget écrit lui-même) — jamais le format
  // réel du moteur Grist (nombre de secondes depuis l'epoch UTC pour une colonne typée `Date`), donc
  // aucun test de ce dépôt n'aurait pu détecter que `js/data.js:parseDateValue`/`inferColumnKind`
  // (main.js) attendent une chaîne, pas un nombre. Reproduit ici pour toute colonne déclarée `Date` —
  // PAS `DateTime` : la seule colonne `DateTime` de ce projet (`BI_Dashboard_Config.DateModif`,
  // consigne GFS 007) est toujours écrite par ce widget comme un nombre de secondes DÉJÀ calculé
  // (`Math.floor(Date.now()/1000)`, js/grist-api.js:saveConfig), jamais comme une chaîne ISO à
  // convertir comme `Date` — ce mock la stocke donc telle quelle, sans conversion, conformément à
  // `toStoredValue` ci-dessous.
  function isoDateStringToEpochSeconds(s) {
    const t = Date.parse(s + 'T00:00:00Z');
    return Number.isFinite(t) ? t / 1000 : s;
  }
  function toStoredValue(tableId, colId, value) {
    const type = columnTypesByTable[tableId] && columnTypesByTable[tableId][colId];
    if (type === 'Date' && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
      return isoDateStringToEpochSeconds(value);
    }
    return value;
  }

  // Simulation du "faux négatif" d'existence de table trouvé en conditions réelles (voir
  // js/grist-api.js:tableExistsConfirmed) : `grist.ready()` ne renvoie pas de promesse, la vraie
  // négociation d'accès avec Grist se termine de façon ASYNCHRONE, et un `listTables()` envoyé trop
  // tôt côté widget peut renvoyer une liste incomplète/vide. `window.__gristStubRaceCalls` (compteur,
  // pas un délai réel — déterministe, pas de flakiness liée au timing du test) : tant qu'il est > 0,
  // chaque appel à `listTables()` renvoie `[]` (comme si la table n'existait pas encore) et
  // décrémente le compteur ; les tests qui veulent reproduire le bug l'arment explicitement via
  // `page.addInitScript()` (qui s'exécute AVANT ce script) — `typeof ... !== 'number'` pour ne PAS
  // écraser cette valeur pré-armée [DÉFAUT DE TEST trouvé en écrivant table-race-test.js : une
  // affectation inconditionnelle ici annulait silencieusement l'armement fait par le test avant même
  // que ce script ne s'exécute, rendant la simulation de course totalement inopérante — le test
  // "passait" alors indépendamment de la présence du correctif, donc sans jamais rien vérifier].
  if (typeof window.__gristStubRaceCalls !== 'number') window.__gristStubRaceCalls = 0;

  // Simulation du filet de sécurité indépendant de js/grist-api.js:loadOrCreateTable/
  // ensureConfigTableExists/migrateLegacyTableName : le vrai moteur Grist ne lève JAMAIS d'erreur sur
  // un AddTable OU un RenameTable en collision de nom, il suffixe silencieusement l'id réellement
  // utilisé (`pick_table_ident`, voir HYPOTHESES.md — vérifié pour les deux actions contre le moteur
  // Grist réel, `sandbox/grist/useractions.py`). Reproduit ici de façon INCONDITIONNELLE dès que le
  // tableId/newTableId visé existe déjà réellement dans `tables` (typiquement via
  // __gristStubPreseed) — [trouvé par une revue adversariale du correctif de course, pas par
  // l'utilisateur] un comportement seulement opt-in aurait laissé n'importe quel AUTRE test futur
  // créant une table déjà existante passer complètement à côté de ce filet de sécurité, contrairement
  // au vrai moteur. `window.__gristStubCollideOnAddTable`/`__gristStubCollideOnRenameTable` (un
  // tableId, ou `true`) restent disponibles pour FORCER une collision artificielle sur un nom qui
  // n'entrerait sinon pas en collision, via `page.addInitScript()` avant que ce script ne s'exécute.
  // Consommés une seule fois (mis à `null` après usage) comme `__gristStubRaceCalls`.
  let nextCollisionSuffix = 2;

  // ---- Options enregistrées de la section (grist.onOptions / getOptions), comme `ConfigNotifier` de Grist (lu dans ses sources, jamais rejoué dans
  // un vrai Grist) : `options` d'une ligne de `_grist_Views_section` est un texte JSON dont `customView` est un texte JSON qui porte `widgetOptions`.
  // `window.__gristStubSelfSection` : l'id de la ligne qui porte CE widget (aucune : le widget ne reçoit que `null`). `onOptions` reçoit un premier
  // message au démarrage, puis un autre à chaque écriture qui CHANGE ses options (comparaison profonde, comme Grist), après `__gristStubOptionsDelay`
  // ms (le serveur) ; le tout premier message arrive après `__gristStubOptionsFirstDelay` (0 par défaut : un vrai Grist met un aller-retour). `__gristStubNoOptions` : Grist n'envoie rien (ancienne version, hôte qui ne sait pas). `__gristStubDenySections` : l'écriture dans
  // `_grist_Views_section` est refusée (droits). `__gristStubReadySettings` garde le dernier `ready(...)` (le widget y déclare `onEditOptions`).
  const optionsListeners = [];
  function selfWidgetOptions() {
    const id = window.__gristStubSelfSection;
    const t = tables['_grist_Views_section'];
    const idx = id && t ? t.id.indexOf(id) : -1;
    if (idx < 0) return null;
    try {
      const o = JSON.parse(t.options[idx] || '{}');
      const cv = typeof o.customView === 'string' ? JSON.parse(o.customView || '{}') : (o.customView || {});
      return cv.widgetOptions && typeof cv.widgetOptions === 'object' ? cv.widgetOptions : null;
    } catch (e) {
      return null;
    }
  }
  let lastEchoedOptions = null;
  function echoOptions(initialOnly) {
    if (window.__gristStubNoOptions) return;
    const now = selfWidgetOptions();
    const text = JSON.stringify(now);
    if (!initialOnly && text === lastEchoedOptions) return;
    lastEchoedOptions = text;
    window.__gristStubOptionsEchoes = (window.__gristStubOptionsEchoes || 0) + 1;
    const send = () => optionsListeners.slice().forEach((cb) => cb(now ? JSON.parse(text) : null, { accessLevel: 'full' }));
    setTimeout(send, initialOnly ? (window.__gristStubOptionsFirstDelay || 0) : (window.__gristStubOptionsDelay || 0));
  }

  window.grist = {
    ready(opts) {
      window.__gristStubReadySettings = opts;
      console.log('[grist-stub] ready()', opts);
      echoOptions(true); // le premier message de `ConfigNotifier` (fromReady)
    },
    async getOptions() { return selfWidgetOptions(); },
    onRecords(callback) {
      // Le vrai grist.onRecords rappelle à chaque changement de sélection/donnée ; ici un seul
      // envoi suffit pour le POC (pas de simulation d'édition live de la table liée).
      setTimeout(() => callback(SAMPLE_ROWS, { tableId: SAMPLE_TABLE_ID }), 0);
    },
    onOptions(callback) { optionsListeners.push(callback); },
    docApi: {
      // Jeton d'accès en lecture (js/grist-api.js:attachmentAuth). La vraie réponse est `{ token, baseUrl, ttlMsecs }`,
      // `baseUrl` finissant par `/api/docs/<id>` : ici une adresse du même site (lue sur `location.href` : dans un cadre isolé,
      // `location.origin` vaut « null »), que les essais navigateur
      // interceptent (`page.route('**/_stub/**')`) pour servir de vraies pièces jointes. `__gristStubNoToken` simule
      // le refus de GFS quand l'app n'a pas la capacité `jeton`.
      async getAccessToken(options) {
        if (window.__gristStubNoToken) throw new Error('GFS_REFUSE : getAccessToken demande la capacité jeton');
        return { token: 'stub-token', baseUrl: new URL('/_stub/api/docs/stub', location.href).href, ttlMsecs: 600000, readOnly: !!(options && options.readOnly) };
      },
      async listTables() {
        // Le vrai grist.docApi.listTables() renvoie un tableau de chaînes (les tableId), PAS des
        // objets {id} — vérifié contre la définition TypeScript de l'API Grist réelle. Les tables
        // système `_grist_*` ne font PAS partie de cette liste côté vrai moteur Grist (seul
        // `fetchTable('_grist_Tables'...)` les expose, en connaissant déjà leur nom exact — voir
        // realDateColumnIds) : les exclure ici aussi, sans quoi elles apparaîtraient à tort dans le
        // sélecteur de table du widget (listAvailableTables, js/grist-api.js).
        if (window.__gristStubRaceCalls > 0) {
          window.__gristStubRaceCalls--;
          return [];
        }
        return Object.keys(tables).filter((id) => !id.startsWith('_grist_'));
      },
      async fetchTable(tableId) {
        // `window.__gristStubFetches` : combien de fois chaque table a été lue (les essais « une seule lecture par table » du navigateur).
        window.__gristStubFetches = window.__gristStubFetches || {};
        window.__gristStubFetches[tableId] = (window.__gristStubFetches[tableId] || 0) + 1;
        // `window.__gristStubFailTables` (liste de noms) : ces tables sont illisibles (règle d'accès, table disparue) — la lecture d'une table jointe échoue.
        if (Array.isArray(window.__gristStubFailTables) && window.__gristStubFailTables.indexOf(tableId) !== -1) throw new Error('table illisible (simulation)');
        return tables[tableId] ? cloneColumnar(tables[tableId]) : { id: [] };
      },
      async applyUserActions(actions) {
        // Toujours enregistré (consigne GFS 036) — les écritures de BI_Dashboard_Config peuvent être lentes (`window.__gristStubWriteDelayMs`, ms : un serveur chargé, la garde contre la course
        // du premier contrôle) et refusées (`window.__gristStubRefuseConfigWrites` : un nombre N = les N prochaines sont refusées puis elles passent, `true` = toutes le sont). Chaque
        // tentative est notée dans `window.__gristStubConfigWrites` ({ kind, start, end, refused, style }) et le nombre d'écritures en même temps dans `__gristStubConfigConcurrentMax`.
        const configWrite = actions.find((a) => (a[0] === 'AddRecord' || a[0] === 'UpdateRecord') && a[1] === 'BI_Dashboard_Config');
        if (configWrite) {
          const values = configWrite[3];
          const style = (/"style":"([a-z-]+)"/.exec(String((values && values.ConfigJSON) || '')) || [, 'standard'])[1];
          const note = { kind: configWrite[0], start: Date.now(), end: 0, refused: false, style };
          (window.__gristStubConfigWrites = window.__gristStubConfigWrites || []).push(note);
          window.__gristStubConfigConcurrent = (window.__gristStubConfigConcurrent || 0) + 1;
          window.__gristStubConfigConcurrentMax = Math.max(window.__gristStubConfigConcurrentMax || 0, window.__gristStubConfigConcurrent);
          try {
            if (window.__gristStubWriteDelayMs) await new Promise((resolve) => setTimeout(resolve, window.__gristStubWriteDelayMs));
            const refuse = window.__gristStubRefuseConfigWrites;
            if (refuse === true || refuse > 0) {
              if (refuse !== true) window.__gristStubRefuseConfigWrites = refuse - 1;
              note.refused = true;
              throw new Error('Grist indisponible (simulation)');
            }
          } finally {
            note.end = Date.now();
            window.__gristStubConfigConcurrent -= 1;
          }
        }
        // Un lot qui renomme une colonne est ATOMIQUE comme dans Grist (tout passe ou rien ne change : un refus au milieu du lot rend le document tel qu'il était) :
        // la copie n'est prise que pour ces lots-là (rares), jamais à chaque sauvegarde.
        const atomic = actions.some((a) => a[0] === 'RenameColumn' || a[0] === 'ModifyColumn');
        const snapshot = atomic ? JSON.stringify({ tables, columnTypesByTable }) : null;
        try {
          if (window.__gristStubDenySections && actions.some((a) => a[1] === '_grist_Views_section')) throw new Error('Access denied: schema edit required (simulation)');
          const applied = await applyAll(actions);
          if (actions.some((a) => a[1] === '_grist_Views_section')) echoOptions(false);
          return applied;
        } catch (error) {
          if (snapshot) {
            const back = JSON.parse(snapshot);
            for (const k of Object.keys(tables)) delete tables[k];
            Object.assign(tables, back.tables);
            for (const k of Object.keys(columnTypesByTable)) delete columnTypesByTable[k];
            Object.assign(columnTypesByTable, back.columnTypesByTable);
          }
          throw error;
        }
      }
    }
  };

  async function applyAll(actions) {
    const retValues = [];
    for (const action of actions) {
      const kind = action[0];
      const tableId = action[1];
      if (kind === 'AddTable') {
        const columns = action[2];
        let actualTableId = tableId;
        const forceCollide = window.__gristStubCollideOnAddTable;
        // Collision RÉELLE (le tableId demandé existe déjà côté "document", typiquement via
        // __gristStubPreseed) : comportement PAR DÉFAUT désormais, pas seulement sur demande
        // explicite — [trouvé par une revue adversariale du correctif de course, pas par
        // l'utilisateur] un comportement opt-in seulement laissait n'importe quel AUTRE test futur
        // créant une table qui se trouve déjà exister passer à côté de ce filet de sécurité sans
        // même s'en rendre compte, contrairement au vrai moteur Grist qui suffixe TOUJOURS,
        // inconditionnellement. `__gristStubCollideOnAddTable` reste disponible pour FORCER une
        // collision artificielle sur un nom qui n'entrerait sinon pas en collision.
        if (tables[tableId] || forceCollide === true || forceCollide === tableId) {
          // Table DÉJÀ existante côté "document" : ne JAMAIS l'écraser — c'est exactement ce que
          // ce filet de sécurité doit protéger. Le moteur réel suffixe l'id nouvellement créé, pas
          // l'existant.
          actualTableId = `${tableId}${nextCollisionSuffix++}`;
          window.__gristStubCollideOnAddTable = null;
        }
        const t = { id: [] };
        columnTypesByTable[actualTableId] = {};
        for (const col of columns) { t[col.id] = []; columnTypesByTable[actualTableId][col.id] = col.type; }
        // Grist ajoute lui-même `manualSort` à TOUTE table créée (position flottante pour le
        // glisser-déposer manuel des lignes) — jamais demandée dans `columns` ci-dessus, mais bien
        // présente dans le `fetchTable()` réel. [DÉFAUT RÉEL, voir TEST_PROTOCOL.md #19] Absente de ce
        // mock jusqu'ici, donc aucun test ne pouvait exercer le filtre de `GristBI.data.tableToRows`
        // qui l'exclut des sélecteurs de colonne.
        t.manualSort = [];
        tables[actualTableId] = t;
        const parentRowId = registerMetaTable(actualTableId);
        for (const col of columns) registerMetaColumn(parentRowId, col.id, col.type, col.widgetOptions);
        // `ManualSortPos` : type interne réel de la colonne `manualSort` côté moteur Grist —
        // affirmé de mémoire, jamais revérifié contre un vrai document dans cette session (sans
        // impact pratique ici : ni 'Date' ni 'DateTime', donc jamais retenue par
        // realDateColumnIds quelle que soit l'exactitude de cette chaîne précise).
        registerMetaColumn(parentRowId, 'manualSort', 'ManualSortPos');
        const viewId = addPageForTable(actualTableId, tableId);
        retValues.push({ id: Object.keys(tables).length, table_id: actualTableId, columns: columns.map((c) => c.id), views: [{ id: viewId, sections: [] }] });
      } else if (kind === 'AddRecord') {
        const fields = action[3] || {};
        const t = tables[tableId];
        const newId = nextRowId++;
        t.id.push(newId);
        const idx = t.id.length - 1;
        for (const key of Object.keys(fields)) {
          if (!t[key]) t[key] = [];
          t[key][idx] = toStoredValue(tableId, key, fields[key]);
        }
        // Le moteur réel assigne lui-même une position `manualSort` à chaque ligne ajoutée, que le
        // widget la fournisse ou non dans `fields` (jamais le cas ici) — voir la note sur `AddTable`
        // ci-dessus.
        if (t.manualSort && fields.manualSort === undefined) t.manualSort[idx] = idx + 1;
        retValues.push(newId);
      } else if (kind === 'UpdateRecord') {
        const rowId = action[2];
        const fields = action[3] || {};
        const t = tables[tableId];
        const idx = t.id.indexOf(rowId);
        if (idx >= 0) for (const key of Object.keys(fields)) t[key][idx] = toStoredValue(tableId, key, fields[key]);
        retValues.push(null);
      } else if (kind === 'BulkUpdateRecord') {
        const rowIds = action[2] || [];
        const colValues = action[3] || {};
        const t = tables[tableId];
        rowIds.forEach((rowId, k) => {
          const idx = t.id.indexOf(rowId);
          if (idx < 0) return;
          for (const key of Object.keys(colValues)) {
            let value = colValues[key][k];
            // `null` sur une colonne de position = à la fin de la liste (comme le moteur) : plus grand que toutes les autres.
            if (tableId === '_grist_Pages' && key === 'pagePos' && value === null) value = t.pagePos.reduce((max, v) => Math.max(max, v), 0) + 1;
            t[key][idx] = toStoredValue(tableId, key, value);
          }
        });
        retValues.push(null);
      } else if (kind === 'RemoveRecord') {
        const rowId = action[2];
        const t = tables[tableId];
        const idx = t.id.indexOf(rowId);
        if (idx >= 0) for (const key of Object.keys(t)) t[key].splice(idx, 1);
        retValues.push(null);
      } else if (kind === 'AddColumn') {
        const colId = action[2];
        const colOpts = action[3] || {};
        const t = tables[tableId];
        t[colId] = new Array(t.id.length).fill(null);
        if (!columnTypesByTable[tableId]) columnTypesByTable[tableId] = {};
        columnTypesByTable[tableId][colId] = colOpts.type;
        const parentRowId = metaTableRowId(tableId);
        if (parentRowId != null) registerMetaColumn(parentRowId, colId, colOpts.type, colOpts.widgetOptions);
        // Le vrai moteur rend `{ colRef, colId }` (l'identifiant réel, qu'il peut changer si le nom est pris) :
        // js/grist-api.js:addTextColumn le lit. Forme affirmée de mémoire, non revérifiée sur un vrai document.
        retValues.push({ colRef: nextRowId++, colId });
      } else if (kind === 'RenameColumn') {
        // `RenameColumn [table, ancien, nouveau]` (consigne GFS 030, fenêtre commune de mise à jour des noms) : comme le moteur de Grist, un nom
        // d'arrivée DÉJÀ PRIS (sans tenir compte des capitales) n'est pas refusé, il reçoit « 2 » (faits vérifiés de GFS, 158) ; `__gristStubRefuseRenames`
        // (essais) simule le refus du courtier. Le libellé suit l'identifiant tant qu'il en était la copie (colonne liée).
        const t = tables[tableId];
        const oldId = action[2];
        let newId = action[3];
        if (window.__gristStubRefuseRenames) throw new Error('GFS_REFUSE : renommage refusé par le courtier');
        if (!t || !(oldId in t)) throw new Error(`[Sandbox] KeyError '${oldId}'`);
        const taken = (id) => Object.keys(t).some((k) => k.toLowerCase() === id.toLowerCase() && k !== oldId);
        if (taken(newId)) { let n = 2; while (taken(`${newId}${n}`)) n++; newId = `${newId}${n}`; }
        const rebuilt = {};
        for (const key of Object.keys(t)) rebuilt[key === oldId ? newId : key] = t[key];
        tables[tableId] = rebuilt;
        if (columnTypesByTable[tableId] && oldId in columnTypesByTable[tableId]) {
          columnTypesByTable[tableId][newId] = columnTypesByTable[tableId][oldId];
          delete columnTypesByTable[tableId][oldId];
        }
        const parentRowId = metaTableRowId(tableId);
        const meta = tables['_grist_Tables_column'];
        meta.id.forEach((rowId, i) => { if (meta.parentId[i] === parentRowId && meta.colId[i] === oldId) meta.colId[i] = newId; });
        retValues.push(null);
      } else if (kind === 'ModifyColumn') {
        // Seul le libellé (et le type) d'une colonne : rien à tenir à jour ici, le mock ne modélise pas les libellés.
        const t = tables[tableId];
        if (!t || !(action[2] in t)) throw new Error(`[Sandbox] KeyError '${action[2]}'`);
        retValues.push(null);
      } else if (kind === 'RenameTable') {
        const oldTableId = action[1];
        let newTableId = action[2];
        // Même mécanisme d'unicité que AddTable (vérifié contre le moteur Grist réel — voir
        // js/grist-api.js:migrateLegacyTableName) : si `newTableId` existe déjà réellement, le
        // moteur suffixe silencieusement la DESTINATION, jamais l'existant. `RenameTable` ne
        // renvoie rien côté vrai moteur (`retValues` reste `null` même en cas de collision) —
        // contrairement à AddTable, ce mock ne peut donc PAS renvoyer l'id réel au code testé, qui
        // doit s'en apercevoir autrement (voir le contrôle post-renommage dans grist-api.js).
        const forceCollide = window.__gristStubCollideOnRenameTable;
        if (tables[newTableId] || forceCollide === true || forceCollide === newTableId) {
          newTableId = `${newTableId}${nextCollisionSuffix++}`;
          window.__gristStubCollideOnRenameTable = null;
        }
        tables[newTableId] = tables[oldTableId];
        delete tables[oldTableId];
        columnTypesByTable[newTableId] = columnTypesByTable[oldTableId];
        delete columnTypesByTable[oldTableId];
        const metaIdx = tables['_grist_Tables'].tableId.indexOf(oldTableId);
        if (metaIdx >= 0) tables['_grist_Tables'].tableId[metaIdx] = newTableId;
        retValues.push(null);
      } else {
        console.warn('[grist-stub] action non gérée par le mock:', kind);
        retValues.push(null);
      }
    }
    return { retValues };
  }
})();
