/*
 * Glue vers l'API Grist Custom Widget. Patterns repris (et simplifiés) du widget
 * publipostageGrist du même auteur : grist.ready({requiredAccess:'full'}) et des tables internes
 * cachées (préfixe "BI_") pour la config/les commentaires/la détection d'auteur — même mécanisme que
 * Publipostage_Modeles/Publipostage_LiensTables, dont on sait qu'il fonctionne en Grist réel. Ce
 * widget ne crée en revanche AUCUNE table de données lui-même (demande explicite de l'utilisateur,
 * 2026-09-19 — voir CLAUDE.md §1/§7) : il se connecte à la table de travail de l'utilisateur, qu'il
 * s'agisse de la 1re table du document (connexion automatique au démarrage, voir main.js:bootstrap)
 * ou d'une autre table choisie via le sélecteur. Pas de dépendance à grist.onRecords()/la table
 * liée au widget dans la page (voir HYPOTHESES.md et main.js:bootstrap). Voir HYPOTHESES.md pour ce
 * qui reste à valider (ex. grist.setOptions() comme alternative plus simple à la table de config,
 * non testée ici).
 */
(function (global) {
  const GristBI = global.GristBI || (global.GristBI = {});

  const CONFIG_TABLE = 'BI_Dashboard_Config';
  // Un rapport est une LIGNE de cette table, repérée par son `id` Grist (consigne GFS 007, point
  // 2) — plusieurs rapports peuvent partager le même `TableId` (plusieurs tableaux de bord pour la
  // même table de travail). `Name`/`ReportType`/`ModifiedAt`/`ModifiedBy` sont les noms attendus par
  // le manifeste de GFS pour que l'explorateur liste/renomme chaque ligne comme un fichier ; posés
  // par `AddColumn` sur une table déjà existante (jamais recréée, voir CLAUDE.md §3/§8), jamais
  // backfillés en masse pour les lignes déjà là — seulement à LEUR PROCHAIN enregistrement, sur un
  // geste réel de la personne (voir saveConfig plus bas), jamais au démarrage.
  // CONSIGNE GFS 030 (25/11/2026, « tout en anglais ») : ces quatre colonnes s'appelaient `Nom`, `TypeRapport`, `DateModif` et
  // `ModifiePar`. Les documents déjà en service portent encore ces noms : ce fichier lit et écrit sous LES NOMS QUE LE DOCUMENT A
  // (colonne par colonne, `js/config-names.js`), ne crée jamais une colonne anglaise à côté d'une française, et le passage d'un jeu à
  // l'autre ne se fait que par la fenêtre commune du kit (`js/main-session.js:runNamesUpdate`, jamais ici, jamais en silence).
  const CN = GristBI.configNames;
  // Les colonnes de la table créée à neuf : les noms anglais (tout document créé depuis cette version).
  const CONFIG_COLUMNS = CN.newColumns();
  // Les noms que le document porte MAINTENANT (nouveau ou ancien jeu, par colonne), relus à chaque lecture de la table : null tant qu'elle n'a pas été lue.
  let _configCols = null;
  const CONFIG_REPORT_TYPE = 'rapport'; // seule valeur de ReportType (ex-TypeRapport) que ce widget pose/reconnaît : la VALEUR ne change pas avec le nom de la colonne
  // Table dédiée aux commentaires collaboratifs (ROADMAP.md Tier 2, 2026-09-29) : 1 LIGNE PAR
  // COMMENTAIRE, plutôt qu'un champ de plus dans le blob JSON de BI_Dashboard_Config — ce blob est
  // une seule ligne par table de travail, donc deux commentaires ajoutés en même temps par deux
  // personnes s'écraseraient l'un l'autre (dernière écriture gagne). Une ligne par commentaire n'a
  // pas ce problème : deux `AddRecord` concurrents créent simplement deux lignes.
  const COMMENTS_TABLE = 'BI_Dashboard_Comments';
  const COMMENTS_COLUMNS = [
    { id: 'TableId', type: 'Text' }, // table de travail concernée, comme BI_Dashboard_Config
    { id: 'TileId', type: 'Text' }, // id de tuile déjà globalement unique dans ce widget (voir js/main.js)
    { id: 'Author', type: 'Text' }, // rempli par getCurrentUserEmail() quand possible, sinon saisi à la main (voir js/main.js)
    { id: 'Text', type: 'Text' },
    { id: 'CreatedAt', type: 'Text' }, // ISO 8601, calculé en JS au moment de l'ajout
    // Consigne GFS 031, point 2 : le numéro de LIGNE du rapport dans BI_Dashboard_Config (le `currentReportId` de js/main-session.js), pour que la cloche de GFS sache
    // de quel fichier est un commentaire sans jamais lire le contenu des rapports. Une colonne entière AJOUTÉE aux documents qui existent (jamais une table recréée) ; les
    // commentaires d'avant gardent la valeur par défaut de Grist (0 = sans rapport, GFS les ignore) : on n'y touche pas. Jamais écrite avant d'exister (`_commentsHaveReportId`).
    { id: 'ReportId', type: 'Int' }
  ];
  // La table de commentaires du document porte-t-elle ReportId ? Posé par loadOrCreateComments, une fois par session. Faux tant que la colonne n'existe pas (ou n'a pas pu être
  // ajoutée : droits de structure refusés) : `addComment` n'écrit alors pas ReportId, car une seule colonne absente fait échouer tout l'AddRecord et plus aucun commentaire ne partirait.
  let _commentsHaveReportId = false;
  // Table-sonde dédiée à UNE SEULE formule Grist (ROADMAP.md, "Identité de l'utilisateur courant",
  // pattern porté de publipostageGrist:getCurrentUserEmail()) — SEULE exception du projet à la règle
  // "jamais de langage de formule Grist" (voir CLAUDE.md §8) : il n'existe aucun autre moyen pour du
  // JS exécuté dans l'iframe du widget de connaître l'identité de l'utilisateur courant, alors que ce
  // moteur de formules tourne côté serveur Grist et y a accès (`user.Email`). Colonne dédiée plutôt
  // qu'ajoutée à BI_Dashboard_Comments : une formule Grist normale RECALCULE à chaque lecture par
  // N'IMPORTE QUEL viewer du document, donc une valeur ainsi posée sur une ligne de commentaire
  // existante changerait de signification au fil des ouvertures — inutilisable comme auteur figé.
  // Au lieu de ça, `getCurrentUserEmail()` (plus bas) ajoute une ligne, lit la valeur calculée pour
  // CET utilisateur juste après l'AddRecord qui déclenche son calcul, puis supprime aussitôt la ligne
  // (RemoveRecord) : seul le round-trip compte, jamais une valeur relue plus tard sur cette table.
  const USER_PROBE_TABLE = 'BI_Dashboard_UserProbe';
  // FORMULE DÉCLENCHÉE (`isFormula: false` + `formula`, « appliquer aux nouveaux enregistrements » dans
  // l'interface de Grist), PAS une formule ordinaire : `user` n'existe que dans une formule
  // déclenchée (et dans les règles d'accès). Avec `isFormula: true` — ce que ce widget a créé jusqu'au
  // 18/11/2026 — la cellule vaut `NameError` dans un vrai document, et `fetchTable` la rend sous la
  // forme `['E', 'NameError']` que le champ Auteur affichait tel quel (« E,NameError », retour
  // d'Antoine du 18/11/2026, bug réel n°35). Voir aussi `repairUserProbeColumn` plus bas pour les
  // documents qui ont déjà la mauvaise colonne.
  const USER_PROBE_FORMULA = 'user.Email';
  const USER_PROBE_COLUMNS = [
    { id: 'Email', type: 'Text', isFormula: false, formula: USER_PROBE_FORMULA }
  ];
  // Nombre d'actions envoyées par appel à applyUserActions() lors d'une génération/suppression en
  // masse : un seul appel avec des dizaines de milliers d'actions est un pari risqué (timeout,
  // limite de payload côté Grist - aucune des deux non testée ici, voir HYPOTHESES.md) ; les
  // envoyer par lots donne aussi une progression visible à l'utilisateur plutôt qu'une attente
  // opaque.
  const ACTION_CHUNK_SIZE = 2000;

  let _rawTables = null;
  let _configRowIdByTable = {};
  // Lignes de BI_Dashboard_Config déjà confirmées "nommées" (Name/Nom non vide) cette session — évite de
  // relire toute la table à CHAQUE sauvegarde une fois qu'un rapport a reçu son nom par défaut (voir
  // saveConfig plus bas) : seule la toute première sauvegarde d'un rapport donné, par session, paie
  // cette lecture supplémentaire.
  const _namedReportRowIds = new Set();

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

  async function listAllTablesCached() {
    if (!_rawTables) _rawTables = (await grist.docApi.listTables()) || [];
    return _rawTables;
  }

  function tableExistsIn(tables, tableId) {
    return tables.some((t) => (typeof t === 'string' ? t : t.id) === tableId);
  }

  // [DÉFAUT RÉEL remonté par l'utilisateur : une table se "regénérait" (barre de progression "Création…"
  // complète) à chaque réouverture du widget, alors qu'elle existait déjà dans le document réel.]
  // `grist.ready()` ne renvoie PAS de promesse (voir la doc de l'API Grist) : la vraie négociation
  // d'accès avec l'hôte se termine de façon asynchrone, APRÈS que `ready()` a déjà rendu la main.
  // `bootstrap()` (main.js) enchaîne pourtant IMMÉDIATEMENT sur `listTables()` sans le moindre délai
  // — si cet appel part avant la fin de cette négociation, il peut renvoyer une liste incomplète/vide,
  // faisant croire à tort qu'une table n'existe pas encore. Un faux négatif ici déclenche `AddTable` +
  // le remplissage complet (`fillTable`), dupliquant potentiellement des dizaines de milliers de
  // lignes dans le document de l'utilisateur À CHAQUE rechargement du widget.
  // Avant de conclure qu'une table n'existe VRAIMENT pas (et donc avant toute action destructrice de
  // création), on revérifie plusieurs fois avec une lecture FRAÎCHE (pas le cache potentiellement pris
  // trop tôt) plutôt que de faire confiance à la toute première réponse.
  // [CORRECTIF v2, bug remonté À NOUVEAU par l'utilisateur après un premier correctif à délai unique
  // de 500ms : insuffisant en conditions réelles — la négociation d'accès peut visiblement dépasser
  // 500ms selon le réseau/la charge du document Grist réel (jamais mesuré précisément ici, voir
  // HYPOTHESES.md : ce sandbox ne peut pas reproduire un vrai aller-retour réseau avec l'hôte Grist)].
  // Plusieurs tentatives à délai CROISSANT plutôt qu'un unique essai : le budget total (~9,3s dans le
  // pire cas, RACE_GUARD_RETRY_DELAYS_MS) est délibérément généreux — une table réellement neuve
  // n'attend cette rallonge qu'une seule fois dans toute la vie du document (coût mineur : un peu plus
  // de "Connexion…" affiché), alors qu'un faux négatif coûte potentiellement des dizaines de milliers
  // de lignes dupliquées. Un second filet de sécurité INDÉPENDANT (voir `loadOrCreateTable` plus bas)
  // neutralise même le cas où CE budget s'avérerait malgré tout insuffisant.
  // `_raceGuardArmed` : cette revérification ne s'applique qu'au TOUT PREMIER contrôle d'existence de
  // la session (typiquement celui de `BI_Dashboard_Config`, juste après `grist.ready()` — le seul
  // moment où la négociation d'accès peut réellement être encore en cours ; générique par ordre
  // d'appel, pas câblé sur un nom de table précis) ; tous les contrôles suivants (ex.
  // `BI_Dashboard_Comments`, quelques instants plus tard) font confiance à un seul appel : le canal a
  // déjà forcément été prouvé actif par au moins un aller-retour réussi entre-temps. Sans ce
  // désarmement, chaque contrôle paierait le budget complet même sans le moindre risque de course.
  const RACE_GUARD_RETRY_DELAYS_MS = [300, 600, 1200, 2400, 4800];
  let _raceGuardArmed = true;
  async function tableExistsConfirmed(tableId) {
    const guardThisCall = _raceGuardArmed;
    _raceGuardArmed = false;
    if (tableExistsIn(await listAllTablesCached(), tableId)) return true;
    if (!guardThisCall) return false;
    for (const delay of RACE_GUARD_RETRY_DELAYS_MS) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      _rawTables = null;
      if (tableExistsIn(await listAllTablesCached(), tableId)) return true;
    }
    // [Trouvé par une revue adversariale du correctif ci-dessus, pas par l'utilisateur] Si le budget
    // s'épuise SANS jamais avoir trouvé `tableId`, `_rawTables` reste ici sur le dernier tableau lu
    // pendant la boucle — qui peut lui-même être encore contaminé par la course si la négociation
    // d'accès n'a TOUJOURS pas fini au bout de ce budget déjà généreux (~9,3s). Comme `_raceGuardArmed`
    // vient d'être définitivement désarmé, tout contrôle suivant de la session ferait confiance à ce
    // cache SANS le moindre nouvel appel réseau — le remettre à `null` force au moins UNE lecture
    // fraîche pour ce contrôle suivant plutôt que de réutiliser un résultat déjà connu comme
    // potentiellement obsolète. Ne résout pas le cas encore
    // plus extrême où la négociation dépasse la totalité du budget (voir HYPOTHESES.md, point 13bis :
    // aucun mécanisme à délai borné ne peut couvrir un délai réseau non borné), mais referme la fenêtre
    // pour le cas, bien plus probable, où la négociation se termine PENDANT ce contrôle suivant.
    _rawTables = null;
    return false;
  }

  // Extrait le `table_id` RÉELLEMENT assigné par un `AddTable` depuis son retour
  // (`applyUserActions` renvoie `{retValues: [{id, table_id, columns}]}` pour cette action précise
  // — vérifié contre le moteur Grist réel, voir HYPOTHESES.md). Peut différer du `tableId` demandé :
  // voir `loadOrCreateTable`/`ensureConfigTableExists` plus bas pour pourquoi c'est important.
  function actualAddTableId(applyResult) {
    const rv = applyResult && applyResult.retValues && applyResult.retValues[0];
    return (rv && rv.table_id) || null;
  }

  // Rangement des PAGES des tables internes (demande d'Antoine, 19/11/2026, bêta) : `AddTable` fait créer à Grist une page de plus par
  // table, au bout de la liste de gauche. Les trois tables internes se retrouvent donc entre les vraies pages du document ; on les range
  // en sous-pages REPLIÉES d'une page parente, UNE SEULE FOIS par page. Tout le calcul (quelle page est le parent, que déplacer, ce qu'on
  // ne touche plus) est dans `js/internal-pages.js`, pur et testé sous Node ; ici seulement la lecture des tables système, l'écriture et le
  // filet : toute erreur (droits en lecture seule, règles d'accès, GFS qui refuse d'écrire `_grist_Pages`) est attrapée et dite UNE fois dans la
  // console — le widget marche pareil, ses pages restent simplement où Grist les a mises. Les appels sont SÉRIALISÉS (deux créations de table
  // rapprochées lisent chacune l'arbre dans l'état laissé par l'autre) et jamais attendus par leur appelant.
  let _organizeChain = Promise.resolve();
  let _organizeWarned = false;
  async function runOrganizeInternalPages() {
    try {
      if (typeof grist === 'undefined' || !GristBI.internalPages) return null;
      const [tables, pages, sections] = await Promise.all([
        grist.docApi.fetchTable('_grist_Tables'),
        grist.docApi.fetchTable('_grist_Pages'),
        grist.docApi.fetchTable('_grist_Views_section')
      ]);
      const result = GristBI.internalPages.plan({ tables, pages, sections, selfUrl: global.location && global.location.href });
      if (result.actions.length) await grist.docApi.applyUserActions(result.actions);
      return result;
    } catch (e) {
      if (!_organizeWarned) {
        _organizeWarned = true;
        console.warn('[GristBI] Rangement des pages des tables internes impossible (les pages restent où Grist les a créées) :', (e && e.message) || e);
      }
      return null;
    }
  }
  function organizeInternalPages() {
    const run = _organizeChain.then(runOrganizeInternalPages);
    _organizeChain = run.catch(() => {});
    return run;
  }

  // [DÉFAUT RÉEL trouvé le 21/10/2026, lors de l'audit UX/UI, sur un document VRAIMENT vide (aucune
  // table utilisateur)] `loadConfig()` et `saveConfig()` appelaient CHACUNE `ensureConfigTableExists()` (depuis la consigne GFS 033, `loadConfig`
  // ne fait plus que LIRE : voir `configTableExistsForRead` plus bas ; le contrôle gardé de l'existence est maintenant partagé, `probeConfigTable`)
  // — hors, dans `main.js:switchTable`, `store.clearFilter()`/`store.clearAdvancedFilter()` (avant
  // `loadConfig`) déclenchent déjà un `render()` (store.subscribe) qui peut programmer une sauvegarde
  // (`scheduleSave`, `currentTableId` déjà posé à ce stade) : son debounce (600ms) peut retomber
  // PENDANT que le tout premier `tableExistsConfirmed(CONFIG_TABLE)` de `loadConfig` est encore en
  // train de réessayer (budget ~9,3s, voir RACE_GUARD_RETRY_DELAYS_MS) — deux appels CONCURRENTS à
  // cette fonction pour la MÊME table, chacun pouvant lancer son propre `AddTable`. Repris EXACTEMENT
  // comme `getCurrentUserEmail()` ci-dessous mémorise `_currentUserEmailPromise` : un seul appel
  // réseau par session, tous les appels concurrents/suivants attendent ou réutilisent CE MÊME résultat
  // plutôt que de se court-circuiter l'un l'autre.
  let _configTableExistsPromise = null;

  // [Consigne GFS 033, 01/12/2026 : « la table de configuration ne naît qu'au premier geste »] Le contrôle d'existence de `BI_Dashboard_Config` — celui qui est gardé contre
  // la course avec la négociation d'accès (`tableExistsConfirmed`, ~9,3 s si la table n'existe pas) — est fait UNE fois par session et PARTAGÉ : la lecture du schéma du
  // démarrage (`readDocumentSchema`), la lecture d'un rapport (`configTableExistsForRead`) et la première écriture (`ensureConfigTableExists`) attendent la même réponse,
  // jamais deux contrôles gardés ni un contrôle non gardé qui se croirait le premier (c'est ce que le commentaire ci-dessus empêche). Remis à zéro avec le reste par
  // `afterNamesUpdate`.
  let _configProbe = null;
  function probeConfigTable() {
    if (!_configProbe) _configProbe = tableExistsConfirmed(CONFIG_TABLE);
    return _configProbe;
  }

  // Lecture d'un rapport : la table de configuration est-elle là ? **Ne la crée JAMAIS** : ouvrir un rapport n'écrit rien dans le document de la personne (guide des apps
  // de GFS, règle 4 ; consigne 033). Un document qui n'a pas encore cette table n'a aucun rapport enregistré : l'appelant rend un tableau de bord vierge, et la table
  // naît au premier enregistrement (`saveConfig` -> `ensureConfigTableExists`), c'est-à-dire au premier geste de la personne. Table présente : la suite est celle
  // d'avant (`ensureConfigTableExists` ne fait alors que compléter les colonnes qui manqueraient à une table d'avant la consigne 007, jamais une table).
  async function configTableExistsForRead() {
    if (_configTableExistsPromise) { await _configTableExistsPromise; return true; }
    const asked = Boolean(_configProbe);
    let found = await probeConfigTable();
    if (!found && asked) {
      // Le contrôle gardé date d'une lecture plus ancienne de la session : la table a pu naître depuis (une autre personne, un autre onglet) — un seul contrôle frais.
      _rawTables = null;
      found = tableExistsIn(await listAllTablesCached(), CONFIG_TABLE);
    }
    if (!found) return false;
    await ensureConfigTableExists();
    return true;
  }

  function ensureConfigTableExists() {
    if (_configTableExistsPromise) return _configTableExistsPromise;
    _configTableExistsPromise = (async () => {
      const asked = Boolean(_configProbe);
      let alreadyExists = await probeConfigTable();
      if (!alreadyExists && asked) {
        // Une lecture de la session a déjà constaté l'absence (c'est le cas normal : la table naît ICI, au premier enregistrement, des secondes ou des heures après
        // l'ouverture) : un contrôle frais avant `AddTable`, la table a pu naître entre-temps (autre onglet, autre personne). Pas de nouvelle attente gardée : le canal
        // a déjà répondu à ce contrôle, la course avec `grist.ready()` n'a plus lieu d'être.
        _rawTables = null;
        alreadyExists = tableExistsIn(await listAllTablesCached(), CONFIG_TABLE);
      }
      if (!alreadyExists) {
        const result = await grist.docApi.applyUserActions([['AddTable', CONFIG_TABLE, CONFIG_COLUMNS]]);
        // [Filet de sécurité, voir loadOrCreateTable plus bas pour la version complète/documentée
        // de ce mécanisme] Si Grist a silencieusement suffixé le nom (collision malgré
        // tableExistsConfirmed), la table de config réelle préexistante reste "BI_Dashboard_Config"
        // — loadConfig/saveConfig la relisent toujours directement par ce nom, donc aucune perte de
        // données ; on retombe simplement sur le chemin "la table existe déjà" ci-dessous (au cas
        // où elle daterait d'avant cette consigne et lui manquerait encore des colonnes).
        const actualTableId = actualAddTableId(result);
        if (actualTableId && actualTableId !== CONFIG_TABLE) {
          console.error(
            `[GristBI] AddTable("${CONFIG_TABLE}") a créé "${actualTableId}" à la place (collision de nom : ` +
            'la table existait déjà malgré la vérification). Table vide orpheline à supprimer manuellement ' +
            'dans Grist si besoin — aucune donnée de config perdue ni dupliquée.'
          );
          _rawTables = null;
        } else {
          // `_rawTables` peut valoir `null` ici (budget de `tableExistsConfirmed` épuisé juste
          // avant, voir sa documentation) — même garde que `loadOrCreateTable` plus bas, même
          // raison. Table toute neuve, déjà au schéma CONFIG_COLUMNS complet : rien à migrer.
          _configCols = CN.resolve(CONFIG_COLUMNS.map((c) => c.id));
          if (_rawTables) _rawTables.push(CONFIG_TABLE);
          organizeInternalPages();
          return;
        }
      }
      // Table déjà existante (ou collision découverte ci-dessus) : ajoute seulement les colonnes de
      // CONFIG_COLUMNS qui lui manquent encore (consigne GFS 007, point 2 — "des colonnes ajoutées
      // à la table qui existe, comme ton ensureColumnsUpToDate") — jamais de valeur posée ici pour
      // les lignes déjà là, voir le commentaire sur CONFIG_COLUMNS plus haut.
      await ensureConfigColumnsExist();
    })();
    return _configTableExistsPromise;
  }

  // Ajoute à BI_Dashboard_Config les colonnes encore manquantes, sans toucher aux lignes déjà présentes (contrairement à
  // `ensureColumnsUpToDate` plus bas, utilisée par BI_Dashboard_Comments : ici, aucune valeur n'est calculée pour les lignes déjà là —
  // leur Name/ReportType/ModifiedAt/ModifiedBy restent vides tant que `saveConfig` ne les a pas backfillés à leur propre prochain
  // enregistrement, sur un geste réel de la personne, jamais au démarrage).
  // Une colonne est « là » sous l'un OU l'autre de ses deux noms (`Name` ou `Nom`…) : on n'ajoute JAMAIS la colonne anglaise à côté
  // de la française (consigne GFS 030 : ce serait deux jeux dans un document, que la fenêtre commune refuse ensuite de renommer) —
  // seulement celle dont aucun des deux noms n'existe, sous son nom anglais.
  async function ensureConfigColumnsExist() {
    const table = await grist.docApi.fetchTable(CONFIG_TABLE);
    const existingIds = Object.keys(table).filter((k) => k !== 'id');
    _configCols = CN.resolve(existingIds);
    const have = new Set(existingIds.map((id) => id.toLowerCase()));
    const missing = CONFIG_COLUMNS.filter((c) => {
      const key = CN.KEYS.find((k) => CN.NAMES[k][0] === c.id);
      return key ? !_configCols[key].present : !have.has(c.id.toLowerCase());
    });
    if (!missing.length) return;
    await grist.docApi.applyUserActions(missing.map((c) => ['AddColumn', CONFIG_TABLE, c.id, { type: c.type }]));
    _configCols = CN.resolve(existingIds.concat(missing.map((c) => c.id)));
  }

  // Relit les noms de colonnes de BI_Dashboard_Config (après un échec « introuvable » : un renommage est passé dans un autre onglet ou par une autre personne).
  async function refreshConfigNames() {
    const table = await grist.docApi.fetchTable(CONFIG_TABLE);
    _configCols = CN.resolve(Object.keys(table).filter((k) => k !== 'id'));
    return table;
  }

  // Une écriture sur BI_Dashboard_Config sous les noms que le document a maintenant. `build()` est rappelée pour CHAQUE essai (les champs dépendent des noms) ;
  // une erreur « introuvable » juste après un renommage venu d'ailleurs : relit les noms et recommence UNE fois (guide des apps de GFS, 1.1 point 15) ; sinon
  // l'erreur remonte telle quelle, rien d'autre n'est écrit (l'appelant dit « Rechargez la page », voir `GristBI.api.isNameError`).
  async function writeConfig(build) {
    try {
      return await grist.docApi.applyUserActions(build(_configCols || CN.resolve([])));
    } catch (e) {
      if (!CN.isNameError(e)) throw e;
      await refreshConfigNames();
      return grist.docApi.applyUserActions(build(_configCols));
    }
  }

  // "Rapport BI N" / "BI report N" (consigne GFS 007, point 2 : dans la langue de la personne) pour
  // un rapport tout neuf — le plus petit N dont le nom par défaut n'est pas déjà pris par une AUTRE
  // ligne (les lignes déjà nommées, y compris par un renommage manuel, ne sont jamais reproposées).
  function nextNewReportName(existingNames) {
    let n = 1;
    while (existingNames.has(GristBI.i18n.t('gfs.newReportName', { n }))) n++;
    return GristBI.i18n.t('gfs.newReportName', { n });
  }

  // Nom par défaut d'une ligne D'AVANT cette consigne (jamais nommée jusqu'ici) : son `TableId` tel
  // quel (ex. "Clients"), ou désambiguïsé si une autre ligne porte déjà exactement ce nom — un nom
  // doit rester unique dans BI_Dashboard_Config (consigne GFS 007, point 2 : "GFS refuse un nom que
  // porte déjà un autre fichier de la table").
  function uniqueDefaultName(base, existingNames) {
    if (!existingNames.has(base)) return base;
    let n = 2;
    while (existingNames.has(`${base} ${n}`)) n++;
    return `${base} ${n}`;
  }

  // Le format sauvegardé a changé deux fois (voir ci-dessous) : normalise le plus ancien (un simple
  // tableau de tuiles, avant l'ajout des bookmarks), l'intermédiaire (`{tiles, bookmarks}`, avant
  // les pages) et le format courant (`{pages, currentPageId, bookmarks}`), pour ne pas casser la
  // lecture d'une config déjà sauvegardée par une version antérieure du widget - même classe de
  // problème que l'évolution de schéma d'une table interne de ce widget (voir `ensureColumnsUpToDate`
  // plus bas), mais réglée ici en JS pur puisque ConfigJSON est un blob texte, pas des colonnes
  // Grist typées.
  // `blend` (data blending multi-tables, voir GristBI.data.blendRows/js/main.js) suit exactement la
  // même convention de compatibilité ascendante que `bookmarks` : absent des 3 formats historiques
  // (antérieurs à cette feature), donc toujours `null` ("aucune jointure") tant que l'utilisateur
  // n'en a pas configuré une pour cette table.
  // `style` (style global des tuiles, js/styles.js) suit la même convention : absent de tous les formats d'avant ce réglage, donc
  // `'standard'` tant que la personne n'en a pas choisi un. Un texte d'une autre forme qu'un id est ignoré (Standard).
  // `styleOptions` (options valables pour tous les styles : tuiles sans bordure, tableau de bord uni) : même convention, `{}` tant
  // qu'aucune n'est cochée ; seule une valeur `true` est retenue.
  // `joins` (jointures posées depuis les colonnes Référence, js/table-graph.js, 26/11/2026) : même convention, `[]` tant qu'aucune n'est posée ;
  // c'est le store (`setJoins`, après `GristBI.tableGraph.sanitizeJoins`) qui en vérifie la forme, comme pour `pages`.
  function singlePageConfig(tiles, bookmarks, blend, style, styleOptions, joins) {
    const pageId = (GristBI.state && GristBI.state.DEFAULT_PAGE_ID) || 'page_default';
    return { pages: [{ id: pageId, name: 'Page 1', tiles: tiles || [] }], currentPageId: pageId, bookmarks: bookmarks || [], blend: blend || null, joins: Array.isArray(joins) ? joins : [], style: normalizeStyleValue(style), styleOptions: normalizeStyleOptions(styleOptions) };
  }

  function normalizeStyleValue(style) {
    return (typeof style === 'string' && /^[a-z][a-z0-9-]{0,31}$/.test(style)) ? style : 'standard';
  }

  const STYLE_OPTION_KEYS = ['hideBorders', 'uniform']; // les mêmes que js/styles.js:OPTION_KEYS (un test Node le vérifie)
  function normalizeStyleOptions(raw) {
    const out = {};
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) STYLE_OPTION_KEYS.forEach((k) => { if (Object.prototype.hasOwnProperty.call(raw, k) && raw[k] === true) out[k] = true; });
    return out;
  }

  function normalizeConfig(raw) {
    if (Array.isArray(raw)) return singlePageConfig(raw, [], null);
    if (raw && typeof raw === 'object') {
      if (Array.isArray(raw.pages) && raw.pages.length) {
        const currentPageId = raw.pages.some((p) => p.id === raw.currentPageId) ? raw.currentPageId : raw.pages[0].id;
        return { pages: raw.pages, currentPageId, bookmarks: raw.bookmarks || [], blend: raw.blend || null, joins: Array.isArray(raw.joins) ? raw.joins : [], style: normalizeStyleValue(raw.style), styleOptions: normalizeStyleOptions(raw.styleOptions) };
      }
      return singlePageConfig(raw.tiles, raw.bookmarks, raw.blend, raw.style, raw.styleOptions, raw.joins);
    }
    return singlePageConfig([], [], null);
  }

  async function loadConfig(tableId) {
    try {
      // Lecture : jamais de création de la table ici (consigne GFS 033) — elle naît au premier enregistrement.
      if (!(await configTableExistsForRead())) return singlePageConfig([], [], null);
      const configTable = await grist.docApi.fetchTable(CONFIG_TABLE);
      _configCols = CN.resolve(Object.keys(configTable || {}).filter((k) => k !== 'id'));
      const ids = (configTable && configTable.id) || [];
      for (let i = 0; i < ids.length; i++) {
        if (configTable.TableId[i] === tableId) {
          _configRowIdByTable[tableId] = ids[i];
          try { return normalizeConfig(JSON.parse(configTable.ConfigJSON[i] || '[]')); }
          catch (e) { return singlePageConfig([], [], null); }
        }
      }
    } catch (e) {
      console.warn('[GristBI] loadConfig: lecture impossible', e);
    }
    return singlePageConfig([], [], null);
  }

  // `reportId` (consigne GFS 007, point 2/3) cible explicitement UNE ligne de BI_Dashboard_Config,
  // au-delà de la convention habituelle "la première ligne qui porte ce TableId" :
  //  - absent/null (comportement HISTORIQUE, inchangé) : cherche/crée la ligne par TableId, comme
  //    avant cette consigne — c'est tout ce que le sélecteur de table/le bootstrap standalone
  //    utilisent, jamais un rapport précis ;
  //  - un id réel (rapport ouvert via GfsLink.opening()/onOpen, voir main.js:openReportById) :
  //    cible CETTE ligne, jamais une recherche par TableId (plusieurs rapports peuvent partager le
  //    même TableId) ;
  //  - le jeton `'new'` (rapport vierge de "Nouveau", voir main.js) : force un `AddRecord`, même si
  //    ce TableId porte déjà un autre rapport — jamais confondu avec lui. `main.js` relit l'id réel
  //    renvoyé (voir son `then`) pour cibler cette même ligne aux sauvegardes suivantes.
  // `authorLabel` (adresse détectée, ou "Nom <adresse>", voir main.js:currentReportAuthorLabel) est
  // omis de la ligne quand ni l'un ni l'autre n'est connu, plutôt que d'y écrire une chaîne vide.
  // `style` (style global des tuiles, js/styles.js) n'est écrit que s'il n'est pas le Standard : une configuration sans choix de
  // style reste octet pour octet celle d'avant ce réglage. Même règle pour `styleOptions` (options valables pour tous les styles) :
  // le champ n'existe que si au moins une option est cochée, et ne contient que celles-là.
  // `joins` (dernier paramètre, 26/11/2026) : n'est écrit que s'il n'est pas vide, comme `style` : une configuration sans jointure automatique
  // reste octet pour octet celle d'avant.
  async function saveConfig(tableId, pages, currentPageId, bookmarks, blend, reportId, authorLabel, style, styleOptions, joins) {
    if (!tableId) return;
    await ensureConfigTableExists();
    const styleValue = normalizeStyleValue(style);
    const optionsValue = normalizeStyleOptions(styleOptions);
    const json = JSON.stringify(Object.assign({ pages, currentPageId, bookmarks: bookmarks || [], blend: blend || null },
      Array.isArray(joins) && joins.length ? { joins } : {},
      styleValue !== 'standard' ? { style: styleValue } : {},
      Object.keys(optionsValue).length ? { styleOptions: optionsValue } : {}));
    // Champs LOGIQUES (`modifiedAt`…) : `CN.fieldsFor` les écrit sous les noms que le document a maintenant (Name ou Nom…), à chaque essai de `writeConfig`.
    const logical = { ConfigJSON: json, modifiedAt: Math.floor(Date.now() / 1000) };
    if (authorLabel) logical.modifiedBy = authorLabel;
    const physical = (cols, extra) => CN.fieldsFor(cols, Object.assign({}, logical, extra));

    let rowId = null;
    if (typeof reportId === 'number') rowId = reportId; // GfsLink.opening()/onOpen : cible CETTE ligne
    else if (reportId !== 'new') rowId = _configRowIdByTable[tableId]; // comportement historique
    if (rowId && _namedReportRowIds.has(rowId)) {
      // Déjà confirmé nommé plus tôt cette session (voir plus bas) : inutile de relire Name/
      // ReportType à chaque sauvegarde — seul un renommage externe (F2 dans GFS) pourrait différer,
      // et cette table interne n'est relue qu'au prochain chargement de ce rapport, jamais en cours
      // de session (même convention que `_configRowIdByTable` ci-dessus).
      await writeConfig((cols) => [['UpdateRecord', CONFIG_TABLE, rowId, physical(cols)]]);
      _configRowIdByTable[tableId] = rowId;
      return rowId;
    }

    // Première sauvegarde de la session pour cette ligne (rapport neuf, rapport déjà existant mais
    // pas encore vu cette session, ou ligne d'avant cette consigne sans nom) : relit l'état réel de
    // BI_Dashboard_Config pour savoir s'il faut poser Name/ReportType, et pour le garde-fou
    // "ReportType inconnu" ci-dessous (consigne GFS 007, guide des apps, test "Inconnu").
    const savedTable = await refreshConfigNames();
    const ids = (savedTable && savedTable.id) || [];
    let idx = -1;
    if (rowId) {
      idx = ids.indexOf(rowId);
    } else if (reportId !== 'new') {
      // Comportement historique : revérifie qu'une ligne n'existe pas déjà côté doc (créée par une
      // session précédente) avant d'en ajouter une — jamais pour le jeton 'new', qui doit toujours
      // créer une ligne séparée même si ce TableId en porte déjà une autre.
      for (let i = 0; i < ids.length; i++) if (savedTable.TableId[i] === tableId) { idx = i; rowId = ids[i]; break; }
    }
    const existingType = idx !== -1 ? CN.cell(savedTable, _configCols, 'reportType', idx) : '';
    if (existingType && existingType !== CONFIG_REPORT_TYPE) {
      // Un ReportType que ce widget ne connaît pas n'est ni ouvert, ni réenregistré (consigne GFS
      // 007) — ne devrait jamais arriver en pratique (seul Grist-BI écrit dans cette table), gardé
      // par précaution plutôt que d'écraser silencieusement la ligne d'une autre app/un futur type.
      console.error(
        `[GristBI] ligne ${rowId} de "${CONFIG_TABLE}" avec ReportType="${existingType}" inconnu — ` +
        'sauvegarde ignorée pour ne pas l\'écraser.'
      );
      return rowId || null;
    }
    const existingName = idx !== -1 ? CN.cell(savedTable, _configCols, 'name', idx) : '';
    const naming = {};
    if (!existingName) {
      const existingNames = new Set(CN.values(savedTable, _configCols, 'name'));
      naming.name = idx !== -1 ? uniqueDefaultName(tableId, existingNames) : nextNewReportName(existingNames);
      naming.reportType = CONFIG_REPORT_TYPE;
    }

    if (idx !== -1) {
      await writeConfig((cols) => [['UpdateRecord', CONFIG_TABLE, rowId, physical(cols, naming)]]);
    } else {
      const result = await writeConfig((cols) => [
        ['AddRecord', CONFIG_TABLE, null, Object.assign({ TableId: tableId }, physical(cols, naming))]
      ]);
      rowId = result.retValues[0];
    }
    _configRowIdByTable[tableId] = rowId;
    _namedReportRowIds.add(rowId);
    return rowId;
  }

  // Charge UN rapport précis par sa ligne (consigne GFS 007, point 3 : `GfsLink.opening()`/
  // `onOpen` donnent un `id` de ligne, en texte, jamais un `TableId`) — `null` si la ligne n'existe
  // plus, ou si son `ReportType` (ex-`TypeRapport`) est connu et différent de 'rapport' (un type que ce widget ne
  // connaît pas n'est jamais ouvert, même règle que le garde-fou de saveConfig ci-dessus).
  async function loadConfigById(reportId) {
    const numericId = Number(reportId);
    if (!Number.isInteger(numericId)) return null;
    if (!(await configTableExistsForRead())) return null; // pas de table de configuration : aucun rapport à ouvrir, et rien n'est créé en lisant (consigne GFS 033)
    const reportTable = await refreshConfigNames();
    const idx = (reportTable.id || []).indexOf(numericId);
    if (idx === -1) return null;
    const reportType = CN.cell(reportTable, _configCols, 'reportType', idx);
    if (reportType && reportType !== CONFIG_REPORT_TYPE) return null;
    const name = CN.cell(reportTable, _configCols, 'name', idx);
    if (name) _namedReportRowIds.add(numericId);
    let config;
    try { config = normalizeConfig(JSON.parse(reportTable.ConfigJSON[idx] || '[]')); }
    catch (e) { config = singlePageConfig([], [], null); }
    const tableId = reportTable.TableId[idx];
    _configRowIdByTable[tableId] = numericId;
    return { id: numericId, tableId, name, config };
  }

  // Table du rapport enregistré le PLUS RÉCEMMENT (colonne ModifiedAt, ex-DateModif), parmi `available` : sert de table de départ quand la
  // personne n'a pas de dernière table mémorisée (js/main-session.js:chooseStartTable). Lecture seule : ne crée jamais BI_Dashboard_Config
  // (un document qui n'en a pas encore n'a aucun rapport), ne dit rien d'une ligne de type inconnu (même règle que `saveConfig`/
  // `loadConfigById`) et rend '' au moindre doute — l'appelant retombe alors sur la première table, comme avant ce réglage.
  async function latestReportTableId(available) {
    try {
      if (!(GristBI.state && GristBI.state.latestReportTable)) return '';
      if (!tableExistsIn(await listAllTablesCached(), CONFIG_TABLE)) return '';
      const table = await refreshConfigNames();
      const ids = (table && table.id) || [];
      const entries = [];
      for (let i = 0; i < ids.length; i++) {
        const type = CN.cell(table, _configCols, 'reportType', i);
        if (type && type !== CONFIG_REPORT_TYPE) continue;
        entries.push({ table: table.TableId[i], modifiedAt: CN.cell(table, _configCols, 'modifiedAt', i), id: ids[i] });
      }
      return GristBI.state.latestReportTable(entries, available);
    } catch (e) {
      console.warn('[GristBI] latestReportTableId : lecture impossible, la première table sera ouverte', e);
      return '';
    }
  }

  // Dashboard vierge, prêt pour `store.setPages`/`setBookmarks`/`setBlend` — utilisé pour "Nouveau"
  // (consigne GFS 007, point 3) : un rapport qui ne s'écrit qu'à son premier enregistrement, jamais
  // au démarrage (voir main.js:bootstrap/switchTable).
  function blankConfig() {
    return singlePageConfig([], [], null);
  }

  // Envoie `actions` par lots de `ACTION_CHUNK_SIZE` plutôt qu'en un seul appel géant - voir la
  // justification au niveau d'ACTION_CHUNK_SIZE. `onProgress(phase, sent, total)` est appelé après
  // chaque lot (facultatif), pour afficher une progression réelle plutôt qu'un bouton figé.
  // Les lots partent EN SÉRIE, volontairement (audit gwaudit A-PERF-01, AUDIT-GW.md) : l'ordre des
  // `AddRecord` est l'ordre des lignes de la table, et un échec en route laisse un préfixe connu.
  async function applyActionsInChunks(phase, actions, onProgress) {
    for (let i = 0; i < actions.length; i += ACTION_CHUNK_SIZE) {
      const chunk = actions.slice(i, i + ACTION_CHUNK_SIZE);
      await grist.docApi.applyUserActions(chunk);
      if (onProgress) onProgress(phase, Math.min(i + ACTION_CHUNK_SIZE, actions.length), actions.length);
    }
  }

  async function fillTable(tableId, rows, columns, onProgress) {
    const actions = rows.map((row) => {
      const fields = {};
      for (const col of columns) fields[col.id] = row[col.id];
      return ['AddRecord', tableId, null, fields];
    });
    await applyActionsInChunks('fill', actions, onProgress);
  }

  // Ajoute à `tableId` (déjà existante) les colonnes de `columns` qui lui manquent encore
  // (`AddColumn`), puis remplit leur valeur pour les lignes déjà présentes avec de VRAIES valeurs
  // calculées par `deriveMissingColumns(row)` et envoyées explicitement via `UpdateRecord` (comme
  // `fillTable` envoie ses `AddRecord`) — PAS une formule Grist : ce projet n'utilise nulle part le
  // langage de formules Grist, cohérent avec le reste du schéma (demande explicite de l'utilisateur,
  // qui a aussi demandé à ne plus jamais recréer de table pour un changement de schéma : ce
  // mécanisme d'ajout de colonne en place remplace définitivement la logique de versionnage de nom
  // de table utilisée avant). No-op si aucune colonne ne manque.
  // Id des colonnes déclarées `Date` dans le schéma JS STATIQUE d'une table interne de ce widget
  // (aujourd'hui, seule `COMMENTS_COLUMNS` passe par `loadOrCreateTable`/ce chemin — voir plus bas ;
  // reste générique au cas où une future colonne de ce type s'ajouterait à une table interne) —
  // utilisable sans le moindre appel réseau supplémentaire. Voir `realDateColumnIds` plus bas pour la
  // version générale (n'importe quelle table du document, y compris la table de travail de
  // l'utilisateur, via les tables système Grist), dont le résultat est fusionné avec celui-ci partout
  // où `tableToRows` est appelé.
  function dateColumnIdsFrom(columns) {
    return columns.filter((c) => c.type === 'Date').map((c) => c.id);
  }

  // Lecture des tables système qui décrivent les colonnes (30/11/2026, fil « Accélérer le premier affichage »). Avant ce correctif, le démarrage lisait
  // `_grist_Tables` puis `_grist_Tables_column` UN PAR UN, et ce dans quatre fonctions de suite (types de dates, formats, schéma des liens, document) : une
  // dizaine d'allers-retours en file vers Grist avant la première tuile (~60 ms chacun mesurés, bien plus sur un document hébergé). Les deux lectures sont
  // indépendantes : elles partent ensemble, et deux fonctions qui les demandent DANS LE MÊME INSTANT partagent la même demande plutôt que de la refaire.
  // « Dans le même instant » veut dire dans le même tour de boucle (la demande n'est partagée que jusqu'à la fin des micro-tâches en cours) : jamais une
  // réponse déjà revenue, donc jamais un schéma périmé qu'une écriture (AddTable, AddColumn…) aurait changé entre-temps.
  const _systemReads = new Map();
  function readSystemTable(name) {
    let read = _systemReads.get(name);
    if (!read) {
      read = grist.docApi.fetchTable(name);
      _systemReads.set(name, read);
      Promise.resolve().then(() => { if (_systemReads.get(name) === read) _systemReads.delete(name); });
    }
    return read;
  }
  function readColumnMeta() {
    return Promise.all([readSystemTable('_grist_Tables'), readSystemTable('_grist_Tables_column')]);
  }

  // Lit le VRAI type de chaque colonne de `tableId` via les tables système Grist
  // (`_grist_Tables`/`_grist_Tables_column`) — contrairement à `dateColumnIdsFrom` ci-dessus (limité
  // au schéma JS statique d'une table interne de ce widget), fonctionne pour N'IMPORTE QUELLE table
  // du document, y compris la table de travail de l'utilisateur (voir `loadTable` plus bas, le
  // chemin par lequel ce widget se connecte désormais à TOUTE table, y compris la 1re table du
  // document au démarrage — voir main.js:bootstrap) : LE point aveugle réel relevé le 29/09/2026
  // (voir HYPOTHESES.md point 15/16 et CLAUDE.md §7 piège n°16) — Antoine choisira ses propres
  // tables, avec ses propres colonnes Date, jamais couvertes par un schéma statique de ce widget.
  // `_grist_Tables_column.parentId` relie
  // chaque ligne à la ligne de `_grist_Tables` dont l'`id` (l'id de ligne interne, PAS `tableId`)
  // correspond à la table visée — accessible avec l'accès `full` déjà demandé par ce widget (voir
  // §3 de CLAUDE.md), sans lecture supplémentaire à négocier ; simplement jamais tenté avant
  // aujourd'hui (voir la correction technique du 2026-09-15 dans ROADMAP.md, qui l'avait déjà
  // identifié comme possible). Un type `DateTime:<fuseau>` est traité comme `Date` (même
  // conversion en 'AAAA-MM-JJ', composante horaire perdue) : `parseDateValue` (js/data.js) ne sait
  // de toute façon gérer qu'une précision journalière, donc aucune perte de capacité réelle par
  // rapport à ce que le reste du widget sait déjà exploiter — traiter les deux séparément
  // n'apporterait rien tant que cette précision journalière reste la seule supportée. Repli sur un
  // tableau vide en cas d'échec (droits restreints, tables système absentes/renommées dans une
  // version de Grist future) plutôt que de faire planter tout le chargement du dashboard pour cette
  // lecture annexe — dans ce cas, seul le schéma JS statique (dateColumnIdsFrom) continue de
  // s'appliquer, exactement comme avant cette extension.
  async function realDateColumnIds(tableId) {
    try {
      const [tablesMeta, columnsMeta] = await readColumnMeta();
      const rowIdx = (tablesMeta.tableId || []).indexOf(tableId);
      if (rowIdx < 0) return [];
      const parentRowId = tablesMeta.id[rowIdx];
      const result = [];
      const n = (columnsMeta.id || []).length;
      for (let i = 0; i < n; i++) {
        const type = columnsMeta.type[i] || '';
        if (columnsMeta.parentId[i] === parentRowId && (type === 'Date' || type.startsWith('DateTime'))) {
          result.push(columnsMeta.colId[i]);
        }
      }
      return result;
    } catch (e) {
      console.warn(
        '[GristBI] lecture des vrais types de colonnes (_grist_Tables_column) impossible pour ' +
        `"${tableId}" — repli sur le schéma JS statique de ce widget uniquement pour la détection ` +
        'des colonnes Date', e
      );
      return [];
    }
  }

  // Fusionne les deux sources de détection de colonnes Date (schéma JS statique + lecture réelle
  // des tables système, voir les deux fonctions ci-dessus) — un `Set` élimine les doublons pour
  // BI_Dashboard_Comments (si une future colonne Date s'y ajoutait), où les deux sources
  // désigneraient alors normalement la même colonne.
  async function mergedDateColumnIds(tableId, columns) {
    return Array.from(new Set(dateColumnIdsFrom(columns).concat(await realDateColumnIds(tableId))));
  }

  // Colonnes de RÉFÉRENCE SIMPLE (`Ref:<AutreTable>`) de `tableId`, avec la table ciblée par chacune
  // — même mécanisme de lecture que `realDateColumnIds` ci-dessus (`_grist_Tables`/
  // `_grist_Tables_column`, déjà confirmé lisible avec l'accès `full` sur un vrai Grist le
  // 30/09/2026), réutilisé pour suggérer une clé de jointure de data blending (ROADMAP.md : "Auto-
  // détection des clés via Ref:/RefList: délibérément pas tentée dans ce premier jet... piste
  // future", voir aussi CLAUDE.md §6) plutôt que de laisser l'utilisateur deviner quelle colonne
  // réfère quelle table. **`RefList:` est délibérément EXCLUE** : une telle colonne porte une LISTE
  // d'ids, jamais une valeur scalaire — `GristBI.data.blendRows` ne fait qu'une égalité simple par
  // ligne, inadaptée à une liste (joindre dessus donnerait silencieusement une jointure toujours
  // fausse, jamais une vraie jointure 1-N). Le type d'une colonne Ref Grist encode directement la
  // table ciblée après le préfixe (`Ref:NomTable`), pas besoin d'un second aller-retour. Repli sur
  // `[]` en cas d'échec, même raison que `realDateColumnIds` (droits restreints, tables système
  // absentes/renommées) : la suggestion disparaît simplement, l'utilisateur choisit ses clés à la
  // main comme avant cette fonctionnalité.
  async function refColumnsForTable(tableId) {
    try {
      const [tablesMeta, columnsMeta] = await readColumnMeta();
      const rowIdx = (tablesMeta.tableId || []).indexOf(tableId);
      if (rowIdx < 0) return [];
      const parentRowId = tablesMeta.id[rowIdx];
      const result = [];
      const n = (columnsMeta.id || []).length;
      for (let i = 0; i < n; i++) {
        const type = columnsMeta.type[i] || '';
        if (columnsMeta.parentId[i] === parentRowId && type.startsWith('Ref:')) {
          result.push({ colId: columnsMeta.colId[i], targetTableId: type.slice('Ref:'.length) });
        }
      }
      return result;
    } catch (e) {
      console.warn(
        '[GristBI] lecture des colonnes de référence (_grist_Tables_column) impossible pour ' +
        `"${tableId}" — aucune clé de jointure ne sera suggérée pour le data blending`, e
      );
      return [];
    }
  }

  // Le SCHÉMA des liens du document (chantier « colonnes de toutes les tables », lot 1, 26/11/2026) : pour chaque table de la personne, ses colonnes et leur
  // type Grist (`Ref:Clients`, `Numeric`, `Text`…), lus en UNE fois dans `_grist_Tables`/`_grist_Tables_column` (accès `full`, même mécanisme que
  // `realDateColumnIds`/`refColumnsForTable`). C'est ce qui permet de suivre les colonnes Référence de la table de travail vers les autres tables
  // (js/table-graph.js). Rend `{ tables: [{ id, columns: [{ id, type }] }] }` : les tables internes de ce widget, les tables système (`_grist_*`
  // n'y sont pas) et les colonnes d'aide de Grist (`gristHelper_*`) n'y sont jamais. Repli sur `{ tables: [] }` (aucune colonne d'autre table
  // proposée, le widget marche comme avant) si la lecture échoue : droits restreints, tables système absentes ou renommées.
  // Les types viennent de la documentation du moteur et du faux Grist du dépôt : le vrai `_grist_Tables_column` d'un document à beaucoup de tables
  // n'a pas été lu depuis cette session (voir HYPOTHESES.md).
  async function readLinkSchema() {
    const empty = { tables: [] };
    try {
      const [tablesMeta, columnsMeta] = await readColumnMeta();
      const internal = new Set([CONFIG_TABLE, USER_PROBE_TABLE, COMMENTS_TABLE]);
      const byParent = new Map();
      const n = (columnsMeta.id || []).length;
      for (let i = 0; i < n; i++) {
        const colId = columnsMeta.colId[i];
        if (!colId || /^gristHelper_/.test(colId)) continue;
        const parent = columnsMeta.parentId[i];
        if (!byParent.has(parent)) byParent.set(parent, []);
        byParent.get(parent).push({ id: colId, type: columnsMeta.type[i] || '' });
      }
      const tables = [];
      (tablesMeta.tableId || []).forEach((tableId, i) => {
        if (!tableId || internal.has(tableId) || /^_grist_/.test(tableId)) return;
        tables.push({ id: tableId, columns: byParent.get(tablesMeta.id[i]) || [] });
      });
      return { tables };
    } catch (e) {
      console.warn('[GristBI] schéma du document (_grist_Tables_column) illisible : aucune colonne des tables liées ne sera proposée', e);
      return empty;
    }
  }

  async function ensureColumnsUpToDate(tableId, columns, deriveMissingColumns, onProgress) {
    const table = await grist.docApi.fetchTable(tableId);
    const existingIds = new Set(Object.keys(table).filter((k) => k !== 'id'));
    const missingColumns = columns.filter((c) => !existingIds.has(c.id));
    if (!missingColumns.length) return;
    await grist.docApi.applyUserActions(missingColumns.map((c) => ['AddColumn', tableId, c.id, { type: c.type }]));
    const rows = GristBI.data.tableToRows(table, await mergedDateColumnIds(tableId, columns));
    const actions = [];
    rows.forEach((row, i) => {
      const derived = deriveMissingColumns(row);
      const fields = {};
      for (const missingColumn of missingColumns) {
        if (derived[missingColumn.id] !== undefined) fields[missingColumn.id] = derived[missingColumn.id];
      }
      // Rien à calculer pour cette ligne (BI_Dashboard_Comments : `() => ({})`) : on ne l'écrit pas. Grist donne déjà leur valeur par défaut aux lignes qui existent ;
      // un UpdateRecord sans valeur par ligne ne servirait qu'à toucher des commentaires que personne n'a modifiés (consigne GFS 031 : « tu n'y touches pas »).
      if (Object.keys(fields).length) actions.push(['UpdateRecord', tableId, table.id[i], fields]);
    });
    if (actions.length) await applyActionsInChunks('migrate', actions, onProgress);
  }

  // Se connecte à une table interne cachée (`BI_Dashboard_Config`/`BI_Dashboard_Comments`, voir leurs
  // appelants plus bas — JAMAIS la table de données de travail de l'utilisateur, voir CLAUDE.md
  // §1/§7) : la CRÉE et la REMPLIT seulement si elle n'existe pas encore ; si elle existe déjà,
  // complète seulement les colonnes manquantes (voir `ensureColumnsUpToDate`) sans jamais renvoyer
  // les lignes déjà présentes ni recréer la table.
  // Volontairement idempotent : un rechargement du widget ne doit pas renvoyer des dizaines de
  // milliers de lignes à Grist à chaque fois une fois que la table existe déjà. `alreadyExists` est
  // calculé UNE SEULE fois via `tableExistsConfirmed` (voir sa documentation, budget d'attente
  // renforcé) et réutilisé pour LES DEUX décisions (créer la table ET la remplir) — deux vérifications
  // séparées à des instants différents pourraient en théorie se contredire l'une l'autre selon l'état
  // de la négociation d'accès avec Grist, ce qui a été la source du bug initial.
  //
  // [Filet de sécurité INDÉPENDANT du garde-fou anti-course ci-dessus, ajouté après que le bug a été
  // remonté À NOUVEAU malgré un premier correctif : même si `tableExistsConfirmed` se trompe malgré
  // son budget d'attente généreux, `AddTable` sur un `tableId` qui existe DÉJÀ réellement ne lève
  // JAMAIS d'erreur côté moteur Grist — il suffixe silencieusement l'id réellement créé
  // (`pick_table_ident`, vérifié contre le moteur Grist réel, voir HYPOTHESES.md) pour éviter la
  // collision. `applyUserActions` renvoie ce `table_id` réel dans sa réponse : on le compare
  // systématiquement au `tableId` demandé. S'ils diffèrent, la preuve est faite qu'un faux négatif a
  // échappé au garde-fou anti-course — on abandonne IMMÉDIATEMENT tout remplissage (la table
  // nouvellement créée est fantôme, vide, sans rapport avec les vraies données) et on retombe sur le
  // chemin "la table existe déjà", garanti sans duplication. La table fantôme vide reste orpheline
  // dans le document (jamais nettoyée via un `RemoveTable` : verbe délibérément jamais utilisé dans ce
  // projet, voir HYPOTHESES.md — un orphelin visible et inoffensif est préférable à un verbe de
  // suppression jamais éprouvé dans le chemin de code le plus critique du widget côté sécurité des
  // données).
  // `opts.tolerateSchemaFailure` : si AJOUTER les colonnes manquantes à une table qui existe est refusé (une personne qui n'a pas le droit de modifier la structure du document),
  // la table est lue telle quelle au lieu de tout faire échouer ; `columns` (rendu avec les lignes) dit alors lesquelles elle porte vraiment.
  async function loadOrCreateTable(tableId, columns, buildRows, deriveMissingColumns, onProgress, opts) {
    let alreadyExists = await tableExistsConfirmed(tableId);
    if (!alreadyExists) {
      const result = await grist.docApi.applyUserActions([['AddTable', tableId, columns]]);
      const actualTableId = actualAddTableId(result);
      if (actualTableId && actualTableId !== tableId) {
        console.error(
          `[GristBI] AddTable("${tableId}") a créé "${actualTableId}" à la place (collision de nom : ` +
          'la table existait déjà malgré la vérification). Table vide orpheline à supprimer ' +
          `manuellement dans Grist si besoin — les données de "${tableId}" n'ont PAS été dupliquées.`
        );
        _rawTables = null;
        alreadyExists = true;
      } else {
        // [DÉFAUT RÉEL trouvé le 21/10/2026, lors de l'audit UX/UI, en testant un document VRAIMENT
        // vide (aucune table utilisateur) : `_rawTables` peut valoir `null` ici, pas seulement un
        // tableau à compléter. C'est le cas précis où CETTE création est le tout premier contrôle
        // d'existence de la session (`_raceGuardArmed` encore `true`, voir tableExistsConfirmed) ET
        // que la table ne préexistait vraiment pas : le budget de nouvelles tentatives s'épuise alors
        // en entier et `tableExistsConfirmed` remet volontairement `_rawTables` à `null` avant de
        // renvoyer `false` (pour forcer une lecture fraîche au contrôle suivant) — un `.push()`
        // inconditionnel plantait alors ici (`TypeError: Cannot read properties of null`), avant même
        // `fillTable()`. Repéré sur `BI_Dashboard_Comments` : sans aucune table utilisateur, son
        // `loadOrCreateComments()` (bootstrap()) devient le tout premier contrôle de la session, alors
        // que `BI_Dashboard_Config` (qui l'aurait été avant, primant `_rawTables` au passage) n'est
        // jamais chargée dans ce cas précis (voir CLAUDE.md §3 : `loadConfig` ne s'exécute que dans
        // switchTable(), jamais appelée tant qu'aucune table n'est connectée). Ne RIEN écrire dans
        // `_rawTables` quand il est `null` : une prochaine lecture (listAllTablesCached) refera de
        // toute façon un appel réseau frais, qui trouvera la table tout juste créée — reconstruire un
        // tableau tronqué ici serait pire (il remplacerait ce futur appel réseau par un cache
        // incomplet, voir `if (!_rawTables) _rawTables = ...` dans listAllTablesCached).
        if (_rawTables) _rawTables.push(tableId);
        await fillTable(tableId, buildRows(), columns, onProgress);
      }
    }
    if (alreadyExists) {
      try {
        await ensureColumnsUpToDate(tableId, columns, deriveMissingColumns, onProgress);
      } catch (e) {
        if (!(opts && opts.tolerateSchemaFailure)) throw e;
        console.warn(`[GristBI] colonnes de "${tableId}" non mises à jour (structure du document refusée ?) : la table est lue telle quelle`, e);
      }
    }
    const table = await grist.docApi.fetchTable(tableId);
    return { tableId, rows: GristBI.data.tableToRows(table, await mergedDateColumnIds(tableId, columns)), created: !alreadyExists, columns: Object.keys(table || {}).filter((k) => k !== 'id') };
  }

  // Même mécanisme idempotent que loadOrCreateTable (garde-fous anti-duplication inclus), mais SANS
  // aucune ligne de départ (`() => []` : une table de commentaires neuve doit rester vide) et sans
  // colonne dérivée à recalculer pour l'instant (`() => ({})` — à réviser le jour où une colonne
  // serait ajoutée à COMMENTS_COLUMNS). Cette table reste créée par ce widget (contrairement à la
  // table de données elle-même, voir CLAUDE.md §1/§7) : elle ne porte que les commentaires, jamais
  // les données de travail de l'utilisateur.
  async function loadOrCreateComments(onProgress) {
    const result = await loadOrCreateTable(COMMENTS_TABLE, COMMENTS_COLUMNS, () => [], () => ({}), onProgress, { tolerateSchemaFailure: true });
    _commentsHaveReportId = result.columns.indexOf('ReportId') !== -1;
    // Appelée UNE fois par session, au démarrage, qu'on vienne de créer la table ou non : c'est ce qui range aussi les pages d'un document
    // que l'alpha a déjà rempli de tables internes (Config, Comments, UserProbe), sans attendre qu'on en recrée une.
    organizeInternalPages();
    return result;
  }

  // Mémorisée pour toute la session (comme les commentaires, voir main.js:bootstrap) : l'identité de
  // l'utilisateur courant ne change pas en cours de session, inutile de refaire ce round-trip à
  // chaque ouverture du panneau Commentaires. `null` = détection indisponible (widget ouvert hors
  // Grist, mock de dev-tests/ qui ne simule PAS le moteur de formules — voir grist-stub.js — droits
  // insuffisants pour créer BI_Dashboard_UserProbe, etc.) : main.js retombe alors sur la saisie
  // manuelle existante, inchangée.
  let _currentUserEmailPromise = null;

  // AddTable sur BI_Dashboard_UserProbe suit le MÊME garde-fou anti-collision que loadOrCreateTable
  // (tableExistsConfirmed + comparaison de l'actualTableId réellement créé) mais SANS jamais appeler
  // loadOrCreateTable lui-même : ce dernier recourt à ensureColumnsUpToDate/deriveMissingColumns pour
  // faire évoluer un schéma via de VRAIES valeurs calculées en JS puis écrites par UpdateRecord — un
  // mécanisme délibérément incompatible avec une colonne à formule Grist (voir le commentaire sur
  // USER_PROBE_COLUMNS plus haut), qu'il ne faut surtout pas laisser réécrire.
  async function ensureUserProbeTableExists() {
    if (await tableExistsConfirmed(USER_PROBE_TABLE)) return;
    const result = await grist.docApi.applyUserActions([['AddTable', USER_PROBE_TABLE, USER_PROBE_COLUMNS]]);
    const actualTableId = actualAddTableId(result);
    if (actualTableId && actualTableId !== USER_PROBE_TABLE) {
      // Même filet de sécurité que loadOrCreateTable : une collision prouve qu'un faux négatif a
      // échappé à tableExistsConfirmed — la table demandée existe déjà réellement, on l'utilise donc
      // telle quelle (son schéma est fixe et identique, et cette table ne porte aucune ligne à
      // perdre : seule son existence compte, voir getCurrentUserEmail plus bas).
      console.error(
        `[GristBI] AddTable("${USER_PROBE_TABLE}") a créé "${actualTableId}" à la place (collision de nom).`
      );
    }
    _rawTables = null;
    organizeInternalPages();
  }

  // Table-sonde à formule déclenchée (voir USER_PROBE_COLUMNS ci-dessus) : AddRecord déclenche le
  // calcul de `user.Email` POUR L'UTILISATEUR COURANT, on relit la valeur fraîchement calculée via
  // fetchTable, puis on supprime la ligne (RemoveRecord — jamais utilisé ailleurs dans ce projet,
  // contrairement à RemoveTable qui reste délibérément évité partout, voir CLAUDE.md §3/§8 : ce verbe
  // porte ici sur une ligne de table éphémère que ce widget vient tout juste de créer lui-même, pas
  // sur une table ou une donnée de l'utilisateur). Repli sur `null` à la moindre étape en échec :
  // jamais de blocage de l'ajout de commentaire pour cette seule fonctionnalité annexe.
  // Une adresse ressemble à `x@y.z`. Tout le reste — `null`, `''`, un tableau d'erreur Grist
  // (`['E', 'NameError']`), un nombre — n'est PAS une identité : jamais proposée comme auteur.
  function validEmailOrNull(value) {
    if (typeof value !== 'string') return null;
    const v = value.trim();
    return /^[^\s@,]+@[^\s@,]+\.[^\s@,]+$/.test(v) ? v : null;
  }

  // Un tour de sonde : AddRecord (déclenche la formule POUR L'UTILISATEUR COURANT), relecture de la
  // cellule, RemoveRecord. Renvoie la valeur BRUTE de la cellule (adresse, `null`, tableau d'erreur…) :
  // c'est l'appelant qui juge si c'est une adresse.
  async function probeUserCellOnce() {
    const addResult = await grist.docApi.applyUserActions([['AddRecord', USER_PROBE_TABLE, null, {}]]);
    const rowId = addResult.retValues[0];
    const table = await grist.docApi.fetchTable(USER_PROBE_TABLE);
    const idx = table.id.indexOf(rowId);
    const raw = idx === -1 ? null : table.Email[idx];
    await grist.docApi.applyUserActions([['RemoveRecord', USER_PROBE_TABLE, rowId]]);
    return raw;
  }

  // Documents où `BI_Dashboard_UserProbe` a été créée AVANT le 18/11/2026 : sa colonne `Email` est une
  // formule ordinaire (donc `NameError`). On la convertit en formule déclenchée (ModifyColumn : ni
  // table ni donnée supprimée, la table ne porte aucune ligne durable). Une seule tentative par
  // session ; si Grist la refuse, la détection retombe simplement sur la saisie manuelle.
  async function repairUserProbeColumn() {
    await grist.docApi.applyUserActions([[
      'ModifyColumn', USER_PROBE_TABLE, 'Email', { isFormula: false, formula: USER_PROBE_FORMULA }
    ]]);
  }

  // Table-sonde à formule déclenchée (voir USER_PROBE_COLUMNS ci-dessus) : AddRecord déclenche le
  // calcul de `user.Email` POUR L'UTILISATEUR COURANT, on relit la valeur fraîchement calculée via
  // fetchTable, puis on supprime la ligne (RemoveRecord — jamais utilisé ailleurs dans ce projet,
  // contrairement à RemoveTable qui reste délibérément évité partout, voir CLAUDE.md §3/§8 : ce verbe
  // porte ici sur une ligne de table éphémère que ce widget vient tout juste de créer lui-même, pas
  // sur une table ou une donnée de l'utilisateur). Repli sur `null` à la moindre étape en échec — ET
  // si la valeur lue n'est pas une adresse (formule en erreur, utilisateur anonyme sans e-mail) :
  // jamais de blocage de l'ajout de commentaire pour cette seule fonctionnalité annexe, jamais une
  // valeur d'erreur affichée comme nom d'auteur.
  async function getCurrentUserEmail() {
    if (_currentUserEmailPromise) return _currentUserEmailPromise;
    _currentUserEmailPromise = (async () => {
      try {
        await ensureUserProbeTableExists();
        let raw = await probeUserCellOnce();
        let email = validEmailOrNull(raw);
        if (!email && Array.isArray(raw)) {
          // Cellule en ERREUR (['E', 'NameError']) : la colonne est l'ancienne formule ordinaire.
          try {
            await repairUserProbeColumn();
            raw = await probeUserCellOnce();
            email = validEmailOrNull(raw);
          } catch (repairError) {
            console.error('[GristBI] réparation de la colonne Email de ' + USER_PROBE_TABLE + ' impossible', repairError);
          }
        }
        return email;
      } catch (e) {
        console.error(
          '[GristBI] échec de la détection automatique de l\'auteur courant (table-sonde ' +
          `${USER_PROBE_TABLE}) — repli sur la saisie manuelle du nom de l'auteur`, e
        );
        return null;
      }
    })();
    return _currentUserEmailPromise;
  }

  // Ajoute UN commentaire (AddRecord isolé, même pattern que saveConfig ci-dessus) — jamais par
  // lot, un commentaire est toujours un geste utilisateur unique, pas un remplissage en masse.
  // Renvoie la ligne complète (avec son id Grist réel) pour un ajout optimiste côté store
  // (js/state.js:addCommentLocal), sans re-fetch de toute la table à chaque commentaire.
  // `reportId` (consigne GFS 031, point 2) : le numéro de ligne du rapport dans BI_Dashboard_Config, écrit dans ReportId SEULEMENT si c'est un entier positif ET que la colonne
  // existe dans ce document (`_commentsHaveReportId`) : un rapport sans ligne (jamais enregistré) ou une colonne absente donnent un commentaire sans ReportId, jamais un AddRecord refusé.
  async function addComment(tableId, tileId, author, text, reportId) {
    const fields = { TableId: tableId, TileId: tileId, Author: author, Text: text, CreatedAt: new Date().toISOString() };
    if (_commentsHaveReportId && Number.isInteger(reportId) && reportId > 0) fields.ReportId = reportId;
    const result = await grist.docApi.applyUserActions([['AddRecord', COMMENTS_TABLE, null, fields]]);
    return Object.assign({ id: result.retValues[0] }, fields);
  }

  // La ligne de BI_Dashboard_Config que ce widget lit et écrit pour cette table de travail quand aucun rapport précis n'a été ouvert (le comportement historique : « la première
  // ligne qui porte ce TableId », voir loadConfig/saveConfig) ; `null` tant que le rapport n'a jamais été enregistré. C'est le numéro que GFS attend dans ReportId (consigne 031).
  function reportRowId(tableId) {
    const id = _configRowIdByTable[tableId];
    return Number.isInteger(id) && id > 0 ? id : null;
  }

  // Ce document porte-t-il la colonne ReportId ? Sert à ne parler d'un rapport sans ligne que là où cela compte (main-dialogs.js).
  function commentsCarryReportId() { return _commentsHaveReportId; }

  // Toutes les tables du document, tables internes de ce widget exclues (jamais une donnée à
  // visualiser, ni une table de travail valide pour la connexion automatique du démarrage — voir
  // main.js:bootstrap, qui se connecte à la 1re table renvoyée ici) — pour le sélecteur de table
  // (voir main.js). `COMMENTS_TABLE` est exclue pour la même raison que `CONFIG_TABLE`/
  // `USER_PROBE_TABLE` : sans ce filtre, `BI_Dashboard_Comments` apparaîtrait dans la liste et
  // pourrait même être choisie comme 1re table au démarrage, le widget se connectant alors par
  // erreur à ses propres commentaires comme s'il s'agissait de données à visualiser. `_rawTables`
  // remis à `null` avant de relire : volontairement une lecture FRAÎCHE à chaque appel (pas de
  // cache ici, contrairement à `listAllTablesCached` utilisé ailleurs pour les vérifications
  // d'existence internes) — la liste proposée à l'utilisateur doit refléter les tables les plus
  // récentes du document, y compris une table créée dans Grist depuis le dernier chargement du
  // widget.
  async function listAvailableTables() {
    _rawTables = null;
    const tables = await listAllTablesCached();
    return tables
      .map((t) => (typeof t === 'string' ? t : t.id))
      .filter((id) => id !== CONFIG_TABLE && id !== USER_PROBE_TABLE && id !== COMMENTS_TABLE);
  }

  // Lit une table déjà existante (table de travail choisie via le sélecteur, voir main.js, OU la
  // Format des nombres « comme dans la colonne » (lot 3 de l'audit de lisibilité, 18/11/2026) : lit, pour
  // `tableId`, le TYPE et les `widgetOptions` (JSON texte : numMode, currency, decimals, maxDecimals,
  // numSign...) de chaque colonne dans `_grist_Tables_column`, et les réglages du DOCUMENT (`locale`,
  // `currency`) dans `documentSettings` de `_grist_DocInfo`. Même mécanisme de lecture que
  // `realDateColumnIds` (tables système lisibles avec l'accès `full`) ; le JSON n'est PAS interprété ici
  // (`GristBI.format.parseWidgetOptions` s'en charge, testé sous Node). Repli sur `{columns: {}, docSettings:
  // null}` en cas d'échec : le format de chaque tuile retombe alors sur Automatique, jamais d'erreur.
  // `documentSettings` est un texte JSON (`{"locale":"en-US","engine":"python3"}`), vérifié par GFS dans un vrai Grist (consigne 020, 18/11/2026) ; la forme exacte
  // de `widgetOptions` de `_grist_Tables_column` et la devise du document n'ont PAS été mesurées sur un vrai document Grist depuis cette session.
  async function readColumnFormats(tableId) {
    const empty = { columns: {}, docSettings: null };
    try {
      // Les réglages du document (`_grist_DocInfo`) partent avec les deux lectures de colonnes ; leur échec ne retire rien aux options de colonne.
      const docSettingsRead = new Promise((resolve) => resolve(readSystemTable('_grist_DocInfo'))).then((info) => {
        const raw = (info.documentSettings || [])[0];
        return (GristBI.format && GristBI.format.parseDocSettings) ? GristBI.format.parseDocSettings(raw) : null;
      }).catch(() => null); // réglages du document illisibles : les options de colonne restent utilisables
      const [tablesMeta, columnsMeta] = await readColumnMeta();
      const rowIdx = (tablesMeta.tableId || []).indexOf(tableId);
      if (rowIdx < 0) return empty;
      const parentRowId = tablesMeta.id[rowIdx];
      const columns = {};
      const n = (columnsMeta.id || []).length;
      for (let i = 0; i < n; i++) {
        if (columnsMeta.parentId[i] !== parentRowId) continue;
        const colId = columnsMeta.colId[i];
        if (!colId || /^gristHelper_/.test(colId)) continue;
        columns[colId] = {
          type: columnsMeta.type[i] || '',
          widgetOptions: (columnsMeta.widgetOptions || [])[i] || ''
        };
      }
      const docSettings = await docSettingsRead;
      return { columns, docSettings };
    } catch (e) {
      console.warn(`[GristBI] lecture du format des colonnes (_grist_Tables_column) impossible pour "${tableId}" — format des nombres Automatique`, e);
      return empty;
    }
  }

  // 1re table du document connectée automatiquement au démarrage — voir main.js:bootstrap, depuis
  // que ce widget ne crée plus lui-même aucune table de données, CLAUDE.md §1/§7) — ne crée ni ne
  // remplit jamais rien : la table doit déjà exister (elle vient de `listAvailableTables`), sinon
  // `fetchTable` renverrait une table vide silencieusement. AUCUN schéma JS statique connu pour une
  // table arbitraire de l'utilisateur : `realDateColumnIds` (voir plus haut) est ici la SEULE source
  // possible de détection des colonnes Date — c'était, avant cette fonction, le point aveugle réel
  // relevé le 29/09/2026 (voir HYPOTHESES.md point 15/16) : une vraie colonne Date de la table
  // choisie par l'utilisateur restait mal classée par `inferColumnKind` (js/main.js), cassant
  // silencieusement le drill-down et les mesures façon DAX pour toute table sans schéma JS statique.
  async function loadTable(tableId) {
    // La table et le type de ses colonnes (pour reconnaître les dates) sont indépendants : un seul aller-retour d'attente au lieu de trois en file.
    const [table, dateColumnIds] = await Promise.all([grist.docApi.fetchTable(tableId), realDateColumnIds(tableId)]);
    return { tableId, rows: GristBI.data.tableToRows(table, dateColumnIds) };
  }

  // Crée une NOUVELLE table de DONNÉES dans le document, à partir de lignes déjà prêtes (ex. un CSV
  // exporté de Power BI, lu et parsé dans le navigateur par js/csv-import.js — voir
  // js/main.js:handleCsvImportConfirm) — à la différence de `loadOrCreateTable` ci-dessus (tables
  // INTERNES à ce widget, un nom FIXE représentant toujours la MÊME table conceptuelle d'une
  // session à l'autre), ce chemin crée une vraie table de données, sous un nom choisi par
  // l'utilisateur, après la pop-up de confirmation qu'il voit dans la modale d'import — exception
  // PONCTUELLE à la règle habituelle "ce widget ne crée aucune table de données" (CLAUDE.md
  // §1/§3/§7/§8), accordée par Antoine le 03/11/2026 spécifiquement pour l'import Power BI.
  // Appelée seulement sur un clic explicite de l'utilisateur, bien après `grist.ready()` — jamais
  // au bootstrap — donc sans le risque de course qui justifie le budget d'attente de
  // `tableExistsConfirmed` (voir sa documentation) : seul le filet de sécurité INDÉPENDANT reste
  // pertinent ici (comparaison de `actualAddTableId`), pour PRÉVENIR l'utilisateur plutôt que le
  // cacher si Grist a dû renommer silencieusement en cas de collision avec une table déjà
  // existante (ex. un second import sous le même nom) — contrairement à `loadOrCreateTable`, une
  // collision ici ne doit jamais faire taire l'appelant : main.js affiche le nom réellement créé.
  async function createTableFromRows(tableId, columns, rows, onProgress) {
    const result = await grist.docApi.applyUserActions([['AddTable', tableId, columns]]);
    const actualTableId = actualAddTableId(result) || tableId;
    _rawTables = null; // la nouvelle table doit apparaître au prochain listAvailableTables()
    await fillTable(actualTableId, rows, columns, onProgress);
    return actualTableId;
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

  // Après la fenêtre (renommage fait, déjà fait, refusé…) : les noms mémorisés et le « la table existe » de la session ne valent plus rien, la prochaine lecture les refait.
  function afterNamesUpdate() {
    _configCols = null;
    _configTableExistsPromise = null;
    _configProbe = null;
    _rawTables = null;
  }

  // « Réunir » (consigne GFS 030, point 4c) : un document qui porte les DEUX jeux de noms de BI_Dashboard_Config (par exemple une version d'avant
  // cette consigne, restée ouverte, a recréé `Nom` à côté de `Name` après le renommage d'un autre onglet) n'est jamais renommé — Grist ajouterait
  // « 2 » au nom pris. Le widget le lit déjà réuni (`CN.cell` : le premier nom non vide) ; ceci dit s'il reste des valeurs à copier dans le nouveau
  // nom, et les copie SEULEMENT après la confirmation de la personne (`js/main-session.js:offerMergeConfigNames`), dans un seul lot, jamais sur une
  // cellule déjà remplie, sans supprimer l'ancienne colonne (RemoveColumn n'est jamais utilisé par ce widget).
  async function configNamesStatus() {
    // Jamais de création de table pour poser une question : un document sans BI_Dashboard_Config n'a rien à réunir.
    if (!tableExistsIn(await listAllTablesCached(), CONFIG_TABLE)) return { both: [], rows: 0, cells: 0 };
    const table = await refreshConfigNames();
    const actions = CN.mergePlan(table);
    return { both: CN.KEYS.filter((k) => _configCols[k].both), rows: new Set(actions.flatMap((a) => a[2])).size, cells: actions.reduce((n, a) => n + a[2].length, 0) };
  }
  async function mergeConfigNames() {
    const table = await refreshConfigNames();
    const actions = CN.mergePlan(table);
    if (actions.length) await grist.docApi.applyUserActions(actions);
    return { cells: actions.reduce((n, a) => n + a[2].length, 0) };
  }

  GristBI.api = {
    configNamesStatus, mergeConfigNames, refreshConfigNames, isNameError: CN.isNameError, namesPort, afterNamesUpdate, readDocumentSchema, documentOwnerProof,
    init, loadConfig, saveConfig, loadConfigById, blankConfig, latestReportTableId, readLinkSchema,
    listAvailableTables, loadTable, loadOrCreateComments, addComment, reportRowId, commentsCarryReportId, refColumnsForTable,
    getCurrentUserEmail, createTableFromRows, readColumnFormats, organizeInternalPages,
    readViewDefault, currentViewDefault, onViewDefaultChange, writeViewDefault,
    checkAttachmentAccess, getAttachmentBytes, fetchRawTable, addTextColumn, writeColumnValues, safeAttachmentBase
  };
})(window);
