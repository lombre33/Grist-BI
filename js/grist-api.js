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
 *
 * Ce fichier est le CŒUR (table de configuration, lecture des tables et du schéma, garde-fous anti-duplication) ; il est coupé en trois :
 * js/grist-api-comments.js (commentaires et sonde de l'auteur) et js/grist-api-host.js (ce que le widget demande à l'hôte : démarrage, options
 * de la vue, pièces jointes, mise à jour des noms) s'y ajoutent à `GristBI.api`, chargés juste après lui.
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
  // Les tables internes dont le cœur a besoin de connaître le NOM (la liste des tables à proposer les exclut, le rangement des pages les range) ; leurs colonnes, leur
  // création et ce que le widget y fait vivent dans js/grist-api-comments.js (commentaires collaboratifs, sonde de l'auteur courant).
  const COMMENTS_TABLE = 'BI_Dashboard_Comments';
  const USER_PROBE_TABLE = 'BI_Dashboard_UserProbe';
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

  // `init`, la lecture des options de la vue, les pièces jointes et la mise à jour des noms (tout ce que le widget demande à l'hôte) sont dans js/grist-api-host.js.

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
  // **Dans GFS, ce rangement ne fait RIEN** (consigne GFS 044, 23/12/2026) : GFS range lui-même les pages des tables internes de TOUTES les apps (depuis le 03/12) ; deux rangeurs se
  // contrediraient, et l'app n'a pas à lire `_grist_Pages` ni `_grist_Views_section` dans un document que GFS tient. Hors de GFS (Grist seul) le rangement reste le nôtre, inchangé.
  // « Hébergé » se lit dans l'adresse du cadre (`gfs=<n>`, la règle de `kit/js/host.js:hostContract`, connue tout de suite et sans rien demander : le premier appel part pendant le
  // démarrage, avant que le lien du kit ait répondu), jamais d'après un réglage de la page.
  let _organizeChain = Promise.resolve();
  let _organizeWarned = false;
  function hostedByGfs() {
    try { return /[?&]gfs=\d{1,6}(?:&|$)/.test(String((global.location && global.location.search) || '')); } catch (e) { return false; }
  }
  async function runOrganizeInternalPages() {
    try {
      if (typeof grist === 'undefined' || !GristBI.internalPages) return null;
      if (hostedByGfs()) return null;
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
  // comme `getCurrentUserEmail()` (js/grist-api-comments.js) mémorise sa promesse : un seul appel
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
  // (aujourd'hui, seule `COMMENTS_COLUMNS` (js/grist-api-comments.js) passe par `loadOrCreateTable`/ce chemin ;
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

  // Les commentaires et la sonde de l'auteur courant (`loadOrCreateComments`, `addComment`, `getCurrentUserEmail`) sont dans js/grist-api-comments.js.

  // La ligne de BI_Dashboard_Config que ce widget lit et écrit pour cette table de travail quand aucun rapport précis n'a été ouvert (le comportement historique : « la première
  // ligne qui porte ce TableId », voir loadConfig/saveConfig) ; `null` tant que le rapport n'a jamais été enregistré. C'est le numéro que GFS attend dans ReportId (consigne 031).
  function reportRowId(tableId) {
    const id = _configRowIdByTable[tableId];
    return Number.isInteger(id) && id > 0 ? id : null;
  }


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

  // Les pièces jointes (mots-clés des publications) et le `port` de la fenêtre de mise à jour des noms sont dans js/grist-api-host.js.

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

  // Les internes que js/grist-api-comments.js et js/grist-api-host.js reprennent (jamais l'API publique : chargés juste après ce fichier, voir index.html).
  GristBI.apiParts = {
    CONFIG_TABLE, COMMENTS_TABLE, USER_PROBE_TABLE,
    tableExistsConfirmed, actualAddTableId, loadOrCreateTable, organizeInternalPages, probeConfigTable, readColumnMeta,
    forgetTableList() { _rawTables = null; }
  };

  GristBI.api = {
    configNamesStatus, mergeConfigNames, refreshConfigNames, isNameError: CN.isNameError, afterNamesUpdate,
    loadConfig, saveConfig, loadConfigById, blankConfig, latestReportTableId, readLinkSchema,
    listAvailableTables, loadTable, reportRowId, refColumnsForTable,
    createTableFromRows, readColumnFormats, organizeInternalPages
  };
})(window);
