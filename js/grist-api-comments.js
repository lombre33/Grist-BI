/*
 * Les commentaires collaboratifs et la sonde de l'auteur courant — la suite de js/grist-api.js (chargé AVANT : ce fichier en reprend les internes par
 * `GristBI.apiParts`, et ajoute ses fonctions à `GristBI.api`). Coupé du cœur le 10/12/2026 (audit `gwaudit` A-TAILLE-01 : un fichier de plus de 600 lignes de
 * code) ; rien n'a changé dans ce que font les fonctions.
 */
(function (global) {
  const GristBI = global.GristBI || (global.GristBI = {});
  if (!GristBI.apiParts) throw new Error('js/grist-api-comments.js se charge après js/grist-api.js');
  const { COMMENTS_TABLE, USER_PROBE_TABLE, tableExistsConfirmed, actualAddTableId, loadOrCreateTable, organizeInternalPages, forgetTableList } = GristBI.apiParts;

  // Table dédiée aux commentaires collaboratifs (ROADMAP.md Tier 2, 2026-09-29) : 1 LIGNE PAR
  // COMMENTAIRE, plutôt qu'un champ de plus dans le blob JSON de BI_Dashboard_Config — ce blob est
  // une seule ligne par table de travail, donc deux commentaires ajoutés en même temps par deux
  // personnes s'écraseraient l'un l'autre (dernière écriture gagne). Une ligne par commentaire n'a
  // pas ce problème : deux `AddRecord` concurrents créent simplement deux lignes.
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
    forgetTableList();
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

  // Ce document porte-t-il la colonne ReportId ? Sert à ne parler d'un rapport sans ligne que là où cela compte (main-dialogs.js).
  function commentsCarryReportId() { return _commentsHaveReportId; }

  Object.assign(GristBI.api, { loadOrCreateComments, addComment, commentsCarryReportId, getCurrentUserEmail });
})(window);
