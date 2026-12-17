/*
 * Ce que le widget demande à l'hôte (Grist, ou GFS qui l'héberge) — la suite de js/grist-api.js (chargé AVANT : ce fichier en reprend les internes par
 * `GristBI.apiParts`, et ajoute ses fonctions à `GristBI.api`) : le démarrage (`grist.ready`), les options de la vue (page d'ouverture), les pièces jointes
 * (mots-clés des publications) et le `port` de la fenêtre de mise à jour des noms. Coupé du cœur le 10/12/2026 (audit `gwaudit` A-TAILLE-01 : un fichier de
 * plus de 600 lignes de code) ; rien n'a changé dans ce que font les fonctions.
 */
(function (global) {
  const GristBI = global.GristBI || (global.GristBI = {});
  if (!GristBI.apiParts) throw new Error('js/grist-api-host.js se charge après js/grist-api.js');
  const { CONFIG_TABLE, probeConfigTable, readColumnMeta } = GristBI.apiParts;

  // Ne s'appuie plus sur `grist.onRecords()`/la table liée au widget dans la page (voir
  // HYPOTHESES.md) : le dashboard se connecte directement, au démarrage, à la 1re table du document
  // (voir main.js:bootstrap et GristBI.api.listAvailableTables/loadTable plus bas) — même pattern
  // que publipostageGrist qui gère ses propres tables internes sans dépendre d'une sélection de
  // table faite par l'auteur de la page Grist, mais sans plus jamais créer lui-même de table de
  // données (demande explicite de l'utilisateur, 2026-09-19 — voir CLAUDE.md §1/§7, seules
  // BI_Dashboard_Config/BI_Dashboard_Comments/BI_Dashboard_UserProbe restent créées par ce widget).
  // `hooks.onEditOptions` : le bouton « Ouvrir la configuration » que Grist montre dans le panneau de droite d'un widget qui en déclare un (le
  // widget y ouvre ses Réglages, où se choisit la page d'ouverture de la vue).
  async function init(hooks) {
    if (typeof grist === 'undefined') {
      console.warn('[GristBI] grist-plugin-api.js indisponible (widget ouvert hors Grist ?).');
      return;
    }
    // AVANT `ready` : Grist envoie les options enregistrées de la section dès que le widget se déclare, un écouteur posé après pourrait les manquer.
    startViewOptionsWatch();
    try {
      const settings = { requiredAccess: 'full' };
      if (hooks && typeof hooks.onEditOptions === 'function') settings.onEditOptions = hooks.onEditOptions;
      grist.ready(settings);
    } catch (e) {
      console.error('[GristBI] grist.ready() a échoué', e);
    }
  }

  // ---- Page d'ouverture de CETTE vue de Grist (demande d'Antoine, 30/11/2026) ----------------------------------------------------------
  // Les options enregistrées de la section qui porte le widget (`js/widget-sections.js` dit pourquoi et comment on les écrit nous-mêmes, sans
  // le bouton « Enregistrer » de Grist). Lire : `grist.onOptions` les donne dès le démarrage et à chaque changement (le nôtre compris). Une
  // version de Grist ou un hôte (GFS) qui ne les envoie pas : le délai d'attente s'écoule et le widget s'ouvre comme avant, jamais plus tard
  // que `VIEW_OPTIONS_WAIT_MS` après son démarrage.
  const VIEW_OPTIONS_WAIT_MS = 1500;
  let _viewOptions = null;
  let _viewSectionId = 0; // la section retrouvée par la poignée de main, gardée pour la session
  let _viewOptionsReady = Promise.resolve();
  const _viewOptionsListeners = new Set();

  function startViewOptionsWatch() {
    let finish = () => {};
    _viewOptionsReady = new Promise((resolve) => { finish = resolve; });
    const timer = setTimeout(finish, VIEW_OPTIONS_WAIT_MS);
    if (timer && typeof timer.unref === 'function') timer.unref();
    if (typeof grist.onOptions !== 'function') { finish(); return; }
    try {
      grist.onOptions((options) => {
        _viewOptions = options && typeof options === 'object' && !Array.isArray(options) ? options : null;
        finish();
        _viewOptionsListeners.forEach((listener) => {
          try { listener(_viewOptions); } catch (e) { console.error('[GristBI] écouteur des options de la vue en échec', e); }
        });
      });
    } catch (e) {
      console.warn('[GristBI] grist.onOptions indisponible : pas de page d\'ouverture par vue', e);
      finish();
    }
  }

  const viewDefaultOf = (options) => (GristBI.state ? GristBI.state.viewDefaultFromOptions(options) : null);

  // La page d'ouverture de cette vue (`{ table, page, pageName }`) ou `null` ; attend au plus `VIEW_OPTIONS_WAIT_MS` depuis le démarrage.
  async function readViewDefault() {
    await _viewOptionsReady;
    return viewDefaultOf(_viewOptions);
  }

  function currentViewDefault() { return viewDefaultOf(_viewOptions); }

  // `callback(def | null)` à chaque changement des options de la vue (le nôtre comme celui d'une autre personne) ; rend la désinscription.
  function onViewDefaultChange(callback) {
    const listener = (options) => callback(viewDefaultOf(options));
    _viewOptionsListeners.add(listener);
    return () => { _viewOptionsListeners.delete(listener); };
  }

  function viewPort() {
    return {
      selfUrl: global.location && global.location.href,
      echoTimeoutMs: GristBI.widgetSections.ECHO_TIMEOUT_MS,
      fetchSections: () => grist.docApi.fetchTable(GristBI.widgetSections.SECTIONS_TABLE),
      apply: (actions) => grist.docApi.applyUserActions(actions),
      onEcho: (callback) => {
        _viewOptionsListeners.add(callback);
        return () => { _viewOptionsListeners.delete(callback); };
      },
      delay: (ms) => new Promise((resolve) => { setTimeout(resolve, ms); }),
      token: () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10),
      warn: (message) => console.warn('[GristBI] ' + message)
    };
  }

  let _viewWriteChain = Promise.resolve();
  // Pose (`def` = `{ table, page, pageName }`) ou retire (`def` nul) la page d'ouverture de cette vue, pour tout le monde. Rend
  // `{ ok: true, defaultView }` ou `{ ok: false, why, detail? }` (`why` : 'unsupported', 'no-section', 'too-many', 'no-match', 'denied',
  // 'invalid' — voir `js/widget-sections.js`) ; ne lève jamais. Les appels sont mis en file : deux poignées de main à la fois se
  // gêneraient (chacune verrait les jetons de l'autre).
  function writeViewDefault(def) {
    const run = _viewWriteChain.then(async () => {
      try {
        if (typeof grist === 'undefined' || !grist.docApi || !GristBI.widgetSections || !GristBI.state) return { ok: false, why: 'unsupported' };
        const ws = GristBI.widgetSections;
        const result = await ws.update(viewPort(), _viewSectionId, (old) => GristBI.state.viewDefaultOptions(ws.stripProbe(old), def));
        if (!result.ok) return result;
        _viewSectionId = result.id;
        _viewOptions = result.options;
        const written = viewDefaultOf(result.options);
        _viewOptionsListeners.forEach((listener) => {
          try { listener(_viewOptions); } catch (e) { console.error('[GristBI] écouteur des options de la vue en échec', e); }
        });
        return { ok: true, defaultView: written };
      } catch (e) {
        console.warn('[GristBI] page d\'ouverture de la vue : écriture impossible', (e && e.message) || e);
        return { ok: false, why: 'denied', detail: String((e && e.message) || e) };
      }
    });
    _viewWriteChain = run.catch(() => {});
    return run;
  }

  // ---------------------------------------------------------------------------------------------
  // Mots-clés des publications (fenêtre « Mots-clés des publications », js/main.js ; logique pure dans
  // js/publications.js). Trois gestes sur la table de TRAVAIL de la personne, tous déclenchés par un
  // clic explicite dans cette fenêtre, jamais au démarrage :
  //  - lire une pièce jointe (`getAccessToken` en LECTURE SEULE + `GET .../attachments/<id>/download`,
  //    la seule façon pour un widget d'obtenir les octets d'une pièce jointe) ;
  //  - ajouter une colonne de texte vide (`AddColumn`, après confirmation de la personne) ;
  //  - écrire les mots-clés d'une ligne (`UpdateRecord`, jamais sur une cellule déjà remplie : c'est
  //    `GristBI.publications.planRows` qui choisit les lignes).
  // Dans GFS, `getAccessToken` n'est ouvert à une app que si son manifeste déclare la capacité `jeton`
  // (contrats 3.4, point 1) : GFS la déclare en lecture seule pour Grist-BI, et l'écriture dans la table de la
  // personne (`ecrit: ["*"]`) y était déjà couverte (consigne GFS 022). Sans elle, `checkAttachmentAccess` rend
  // `{ ok: false }` et la fenêtre le dit avant de lancer quoi que ce soit.
  // MESURÉ par GFS avec cette app dans un vrai Grist 1.7.19 (consigne 022, 18/11/2026) : la réponse de
  // `getAccessToken` est `{ token, baseUrl, ttlMsecs }`, `GET <baseUrl>/attachments/<id>/download?auth=<jeton>`
  // rend les octets du PDF octet pour octet, un numéro absent donne `ATTACHMENT_HTTP` 404, `AddColumn` rend le
  // vrai identifiant de colonne (`MotsCles2` quand le nom est pris). NON rejoué : la fenêtre « Mots-clés des
  // publications » elle-même dans le vrai GFS (voir HYPOTHESES.md).
  // ---------------------------------------------------------------------------------------------
  const ATTACHMENT_MAX_BYTES = 80 * 1024 * 1024; // une publication plus lourde est laissée de côté, avec son erreur
  let _attachmentAuth = null; // { token, baseUrl, expiresAt }

  // L'adresse de l'API du document, telle que Grist la donne avec le jeton, est la SEULE destination du
  // téléchargement : le jeton part dans son adresse (`?auth=`). Elle n'est connue qu'à l'exécution, donc ne
  // s'écrit pas en constante (audit `gwaudit` C-EXFIL-02) ; on la REFUSE plutôt que de l'utiliser telle quelle quand
  // elle n'a pas la forme d'une adresse d'API : pas `https:` (ni `http:` pour la machine locale, ni pour un widget
  // lui-même servi en `http:`), un identifiant ou un mot de passe, une requête ou un fragment. Pure, testée sous Node.
  function safeAttachmentBase(baseUrl, pageProtocol) {
    let u;
    try { u = new URL(String(baseUrl)); } catch (e) { throw new Error('Grist a donné une adresse d\'API invalide : le jeton n\'est pas utilisé.'); }
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
    const httpOk = u.protocol === 'http:' && (loopback || pageProtocol === 'http:');
    if (u.protocol !== 'https:' && !httpOk) throw new Error('Grist a donné une adresse d\'API qui n\'est pas en https : le jeton n\'est pas utilisé.');
    if (u.username || u.password || u.search || u.hash) throw new Error('Grist a donné une adresse d\'API inattendue (identifiant, requête ou fragment) : le jeton n\'est pas utilisé.');
    return (u.origin + u.pathname).replace(/\/+$/, '');
  }

  async function attachmentAuth(force) {
    const now = Date.now();
    if (!force && _attachmentAuth && _attachmentAuth.expiresAt - 30000 > now) return _attachmentAuth;
    const access = await grist.docApi.getAccessToken({ readOnly: true });
    if (!access || !access.token || !access.baseUrl) throw new Error('Grist n\'a pas donné de jeton de lecture.');
    const ttl = Number(access.ttlMsecs) > 0 ? Number(access.ttlMsecs) : 60000;
    const pageProtocol = (typeof location !== 'undefined' && location.protocol) || '';
    _attachmentAuth = { token: access.token, baseUrl: safeAttachmentBase(access.baseUrl, pageProtocol), expiresAt: now + ttl };
    return _attachmentAuth;
  }

  // Vérifie, AVANT de lancer un travail sur des centaines de lignes, qu'un jeton de lecture est donné.
  async function checkAttachmentAccess() {
    try {
      await attachmentAuth(true);
      return { ok: true };
    } catch (e) {
      return { ok: false, message: (e && e.message) || String(e) };
    }
  }

  // Octets d'une pièce jointe (ArrayBuffer). Un 401/403 (jeton expiré entre-temps) est retenté une
  // fois avec un jeton neuf ; toute autre réponse en erreur lève avec son code HTTP.
  async function getAttachmentBytes(attachmentId, options) {
    const maxBytes = (options && options.maxBytes) || ATTACHMENT_MAX_BYTES;
    for (let attempt = 0; attempt < 2; attempt++) {
      const auth = await attachmentAuth(attempt > 0);
      const url = `${auth.baseUrl}/attachments/${encodeURIComponent(attachmentId)}/download?auth=${encodeURIComponent(auth.token)}`;
      // Sans cookie (le jeton suffit) et sans `Referer` : l'adresse de la page n'a pas à suivre la requête.
      const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (res.status === 401 || res.status === 403) {
        if (attempt === 0) continue;
      }
      if (!res.ok) {
        const err = new Error(`Pièce jointe ${attachmentId} : réponse ${res.status} de Grist.`);
        err.code = 'ATTACHMENT_HTTP';
        throw err;
      }
      const declared = Number(res.headers && res.headers.get && res.headers.get('content-length'));
      if (declared && declared > maxBytes) {
        const err = new Error(`Pièce jointe ${attachmentId} : ${Math.round(declared / 1048576)} Mo, au-delà de la limite de ${Math.round(maxBytes / 1048576)} Mo.`);
        err.code = 'ATTACHMENT_TOO_LARGE';
        throw err;
      }
      return res.arrayBuffer();
    }
    throw new Error(`Pièce jointe ${attachmentId} : accès refusé par Grist.`);
  }

  // Ce que Grist sait des pièces jointes du document (`_grist_Attachments`, lisible avec l'accès `full` comme les autres tables système que ce widget
  // lit) : `Map` numéro -> `{ name, type (MIME), size, deleted }`, pour que la tuile « Texte et image » choisisse une image sans télécharger un PDF.
  // Les colonnes (`fileName`, `fileType`, `fileSize`, `timeDeleted`) sont celles du schéma de grist-core (`sandbox/grist/schema.py`), relues dans la source ;
  // jamais rejouées dans un vrai Grist depuis cette session. `null` quand la lecture échoue (droits, version de Grist) : l'appelant se rabat alors sur le
  // numéro de pièce jointe seul, le type étant vérifié sur les octets au téléchargement. Jamais d'exception.
  async function readAttachmentsMeta() {
    try {
      const t = await grist.docApi.fetchTable('_grist_Attachments');
      const meta = new Map();
      (t.id || []).forEach((id, i) => {
        meta.set(id, { name: String((t.fileName || [])[i] || ''), type: String((t.fileType || [])[i] || ''), size: Number((t.fileSize || [])[i]) || 0, deleted: Number((t.timeDeleted || [])[i]) > 0 });
      });
      return meta;
    } catch (e) {
      return null;
    }
  }

  // La table de travail telle que Grist la rend (format colonnaire, sans conversion de dates) : sert à
  // choisir les lignes à compléter, pas à l'affichage.
  async function fetchRawTable(tableId) {
    return grist.docApi.fetchTable(tableId);
  }

  // Ajoute à `tableId` une colonne de texte vide et rend son identifiant RÉEL (Grist peut en changer
  // quand il est déjà pris : on lit la réponse, comme pour `AddTable` plus haut, sinon on garde le nom
  // demandé). Pas de formule : une colonne de données, comme le reste de ce projet (CLAUDE.md §8).
  async function addTextColumn(tableId, colId) {
    const result = await grist.docApi.applyUserActions([['AddColumn', tableId, colId, { type: 'Text', isFormula: false }]]);
    const rv = result && result.retValues && result.retValues[0];
    return (rv && rv.colId) || colId;
  }

  // Écrit une valeur de texte dans `colId` pour chaque ligne de `entries` (`[{ id, value }]`), en UN
  // appel — `UpdateRecord`, verbe déjà utilisé par ce widget partout ailleurs.
  async function writeColumnValues(tableId, colId, entries) {
    if (!entries || !entries.length) return;
    await grist.docApi.applyUserActions(entries.map((e) => ['UpdateRecord', tableId, e.id, { [colId]: e.value }]));
  }

  // ---- La mise à jour des noms (consigne GFS 030) : tout ce que la fenêtre commune du kit demande au widget, le `port` -----------------------------------
  // Le kit (`kit/js/names-update/`, `NamesUpdate.run({ port, plan, appName })`) ne touche ni au document ni à la page : tout passe par ce `port`. Le calcul du lot
  // (`CN.renamePlan`) est pur et dans `js/config-names.js` ; ici seulement la parole avec Grist.

  // Les noms du document maintenant : { tables: { '<table>': ['<colonne>', …] } }, lus dans les tables système que ce widget lit déjà (`_grist_Tables`,
  // `_grist_Tables_column`, voir `realDateColumnIds`). Toutes les tables, pas seulement les miennes : le kit y cherche la colonne `id_sync` de Sync+ (une table que
  // Sync+ utilise ne change ni de nom ni de colonnes). Le premier contrôle d'existence de la session passe par `tableExistsConfirmed` : même garde contre la course avec
  // la négociation d'accès de `grist.ready()` que pour la lecture de la table de configuration (une liste vide lue trop tôt ne doit pas faire croire « rien à faire »).
  async function readDocumentSchema() {
    await probeConfigTable();
    const [tables, columns] = await readColumnMeta();
    const byRow = new Map();
    const out = {};
    (tables.id || []).forEach((rowId, i) => { const id = tables.tableId[i]; byRow.set(rowId, id); out[id] = []; });
    (columns.id || []).forEach((_, i) => { const table = byRow.get(columns.parentId[i]); if (table !== undefined) out[table].push(columns.colId[i]); });
    return { tables: out };
  }

  // La preuve que cette personne est propriétaire du document (seule une personne qui l'est peut renommer : Grist le refuse aux autres), sans jamais lire un corps de
  // réponse : `GET /webhooks` de l'API REST, que Grist rend aux propriétaires seuls (200), refuse aux autres (403 « No owner access »), faits vérifiés de GFS (contrats
  // 5.2 point 8) ; la même preuve que `createRestPort(…).isOwner` du kit. Seule : un jeton d'écriture (`getAccessToken({ readOnly: false })`, jamais gardé, jamais autre
  // chose qu'un GET sur cette adresse, sans cookie ni référent). **Demandé seulement quand il y a quelque chose à renommer** (le kit n'appelle `isOwner` qu'alors).
  // `true`/`false` quand Grist a répondu 200/403, `null` pour tout le reste (pas de jeton, pas de réponse, un 404 d'une autre version de Grist) : le kit traite `null` comme
  // « non » et n'ouvre pas la fenêtre. Dans GFS le jeton d'écriture est refusé à une app qui ne l'a pas déclaré (le mien est en lecture seule) : la preuve vient alors
  // de GFS (`contexte.role.proprietaire`, donnée par `hostedOwner`) ou n'existe pas (`null`) — jamais un essai de jeton d'écriture dans GFS.
  async function documentOwnerProof(options) {
    const hosted = options && options.hosted;
    if (hosted) {
      const fromHost = options.hostedOwner ? options.hostedOwner() : null;
      return fromHost === true || fromHost === false ? fromHost : null;
    }
    try {
      const access = await grist.docApi.getAccessToken({ readOnly: false });
      if (!access || !access.token || !access.baseUrl) return null;
      const base = safeAttachmentBase(access.baseUrl, (typeof location !== 'undefined' && location.protocol) || '');
      const res = await fetch(`${base}/webhooks?auth=${encodeURIComponent(access.token)}`, { credentials: 'omit', referrerPolicy: 'no-referrer' });
      if (res.status === 200) return true;
      if (res.status === 403) return false;
      return null;
    } catch (e) {
      return null;
    }
  }

  // Le `port` du kit. `options` : { hosted (GFS héberge le widget), hostedOwner() -> true | false | null (ce que GFS dit du rôle), readOnly() -> booléen (la page ne
  // peut pas écrire) }. `apply` envoie UN lot (Grist le passe en entier ou pas du tout) ; `rowCount` ne sait compter que BI_Dashboard_Config (une ligne par rapport :
  // petite, jamais BI_Dashboard_Comments, qui grossit avec l'usage et se compterait en la lisant toute entière, faits vérifiés de GFS 161).
  function namesPort(options) {
    const opts = options || {};
    return {
      readSchema: readDocumentSchema,
      isOwner: () => documentOwnerProof(opts),
      readOnly: () => Boolean(opts.readOnly && opts.readOnly()),
      apply: async (actions) => { await grist.docApi.applyUserActions(actions); },
      rowCount: async (table) => {
        if (table !== CONFIG_TABLE) throw new Error('rowCount : seule BI_Dashboard_Config se compte');
        return ((await grist.docApi.fetchTable(CONFIG_TABLE)).id || []).length;
      }
    };
  }

  Object.assign(GristBI.api, {
    init, readViewDefault, currentViewDefault, onViewDefaultChange, writeViewDefault,
    checkAttachmentAccess, getAttachmentBytes, readAttachmentsMeta, fetchRawTable, addTextColumn, writeColumnValues, safeAttachmentBase,
    namesPort, readDocumentSchema, documentOwnerProof
  });
})(window);
