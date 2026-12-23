/*
 * Chaînes de l'interface, fr ET en côte à côte (suite de js/i18n.js, coupé le 10/12/2026 : audit `gwaudit`
 * A-TAILLE-01, un fichier de plus de 600 lignes de code). Ce fichier : boutons d'action d'une tuile, détail, mots-clés, commentaires, imports Power BI/CSV, panneau latéral, connexion, barre et menus, dialogues, extensions, titres, GFS, noms de la configuration.
 *
 * Même schéma que js/data-tiles.js : un fichier de données PUR, sans DOM ni dépendance, chargé AVANT
 * js/i18n.js (qui les réunit : voir `STRINGS` dans ce fichier). Sous Node il rend l'objet par
 * `require` ; dans un navigateur il s'ajoute à `GristBI.i18nStrings`. UNE clé n'est définie que
 * dans UN fichier (`dev-tests/test-data.js` le vérifie) ; une nouvelle chaîne va dans le fichier
 * qui porte son sujet, avec fr ET en.
 */
(function (root, factory) {
  if (typeof module !== 'object' || !module.exports) {
    root.GristBI = root.GristBI || {};
    root.GristBI.i18nStrings = Object.assign(root.GristBI.i18nStrings || {}, factory());
    return;
  }
  module.exports = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return {
    // --- Boutons d'action d'une tuile (js/main.js:buildTileElement) ---
    'tile.moveLeft': { fr: 'Déplacer vers la gauche', en: 'Move left' },
    'tile.moveRight': { fr: 'Déplacer vers la droite', en: 'Move right' },
    'tile.moveLeft.none': { fr: 'Cette tuile ne peut pas aller plus à gauche.', en: 'This tile cannot go further left.' },
    'tile.moveRight.none': { fr: 'Cette tuile ne peut pas aller plus à droite.', en: 'This tile cannot go further right.' },
    'tile.more': { fr: 'Autres actions', en: 'More actions' },
    'tile.menu.aria': { fr: 'Autres actions : {title}', en: 'More actions: {title}' },
    'tile.menu.data': { fr: 'Voir les données', en: 'View the data' },
    'tile.edit.aria': { fr: 'Modifier', en: 'Edit' },
    'tile.edit.title': { fr: 'Modifier la tuile', en: 'Edit tile' },
    'tile.remove.aria': { fr: 'Supprimer', en: 'Delete' },
    'tile.comments.aria': { fr: 'Commentaires', en: 'Comments' },
    'tile.comments.title': { fr: 'Commentaires de la tuile', en: 'Tile comments' },
    'tile.detail.aria': { fr: 'Détail', en: 'Detail' },
    'tile.detail.title': { fr: 'Voir les lignes de données de la tuile', en: 'View the tile’s data rows' },
    // Agrandir une tuile dans la zone au-dessus de la grille (retours d'Antoine du 18/11/2026, point 8).
    'tile.zoom.aria': { fr: 'Agrandir la tuile', en: 'Enlarge tile' },
    'tile.zoom.title': { fr: 'Agrandir cette tuile au-dessus des autres', en: 'Enlarge this tile above the others' },
    'tile.unzoom.aria': { fr: 'Réduire la tuile', en: 'Shrink tile' },
    'tile.unzoom.title': { fr: 'Remettre cette tuile dans la grille', en: 'Put this tile back in the grid' },
    'zoom.zone.aria': { fr: 'Tuiles agrandies', en: 'Enlarged tiles' },
    'zoom.count': { fr: '{n} {n|tuile agrandie|tuiles agrandies}', en: '{n} enlarged {n|tile|tiles}' },
    'zoom.reset': { fr: 'Tout réduire', en: 'Shrink all' },

    // --- Modale de détail (substitut du drillthrough Power BI, panneau ouvert depuis une tuile) ---
    'detail.modal.title': { fr: 'Détail — {n} {n|ligne|lignes}', en: 'Detail — {n} {n|row|rows}' },
    'detail.modal.empty': { fr: 'Aucune ligne pour l’instant.', en: 'No rows yet.' },
    'detail.modal.truncated': {
      fr: 'Affichage des {shown} premières lignes sur {total}. Exportez en Excel pour tout voir.',
      en: 'Showing the first {shown} rows out of {total}. Export to Excel to see everything.'
    },

    // --- Mots-clés des publications (menu Données > « Mots-clés des publications », js/main.js,
    // logique pure js/publications.js ; consigne GFS 019, extension « Mots-clés des PDF ») ---
    'keywords.open': { fr: 'Mots-clés des publications…', en: 'Publication keywords…' },
    'keywords.title': { fr: 'Mots-clés des publications', en: 'Publication keywords' },
    'keywords.intro': {
      fr: 'Remplit une colonne de mots-clés à partir du texte de chaque publication, lu dans votre navigateur : rien n’est envoyé ailleurs. Une cellule déjà remplie n’est jamais modifiée.',
      en: 'Fills a keywords column from the text of each publication, read in your browser: nothing is sent elsewhere. A cell that already has a value is never changed.'
    },
    'keywords.source.legend': { fr: 'D’où vient le texte ?', en: 'Where does the text come from?' },
    'keywords.source.pdf': { fr: 'Le PDF joint à la ligne', en: 'The PDF attached to the row' },
    'keywords.source.text': { fr: 'Une colonne de texte (titre, résumé…)', en: 'A text column (title, abstract…)' },
    'keywords.source.pdfColumn': { fr: 'Colonne des pièces jointes', en: 'Attachments column' },
    'keywords.source.textColumn': { fr: 'Colonne de texte', en: 'Text column' },
    'keywords.target.label': { fr: 'Colonne des mots-clés automatiques', en: 'Automatic keywords column' },
    'keywords.target.new': { fr: 'Nouvelle colonne « {name} »', en: 'New column “{name}”' },
    'keywords.manual.label': { fr: 'Mots-clés saisis à la main (facultatif)', en: 'Keywords typed by hand (optional)' },
    'keywords.manual.none': { fr: 'Aucune colonne', en: 'No column' },
    'keywords.manual.hint': { fr: 'Ces mots ne sont pas répétés dans la colonne automatique.', en: 'These words are not repeated in the automatic column.' },
    'keywords.max.label': { fr: 'Mots-clés par publication', en: 'Keywords per publication' },
    'keywords.lang.label': { fr: 'Langue du texte', en: 'Text language' },
    'keywords.lang.auto': { fr: 'Automatique', en: 'Automatic' },
    'keywords.lang.fr': { fr: 'Français', en: 'French' },
    'keywords.lang.en': { fr: 'Anglais', en: 'English' },
    'keywords.plan': {
      fr: '{todo} {todo|ligne|lignes} à compléter sur {total}.',
      en: '{todo} {todo|row|rows} to fill out of {total}.'
    },
    'keywords.plan.filled': { fr: '{n} déjà {n|remplie|remplies}', en: '{n} already filled' },
    'keywords.plan.noSource': { fr: '{n} sans texte à lire', en: '{n} with no text to read' },
    'keywords.plan.none': {
      fr: 'Rien à compléter : chaque ligne a déjà ses mots-clés, ou n’a pas de texte à lire.',
      en: 'Nothing to fill: every row already has its keywords, or has no text to read.'
    },
    'keywords.noColumns.pdf': { fr: 'Cette table n’a aucune colonne de pièces jointes.', en: 'This table has no attachments column.' },
    'keywords.noColumns.text': { fr: 'Cette table n’a aucune colonne de texte.', en: 'This table has no text column.' },
    'keywords.noTable': { fr: 'Connectez d’abord une table de travail (menu Données).', en: 'Connect a working table first (Data menu).' },
    'keywords.start': { fr: 'Extraire les mots-clés', en: 'Extract keywords' },
    'keywords.stop': { fr: 'Arrêter', en: 'Stop' },
    'keywords.confirm.title': { fr: 'Écrire dans votre table ?', en: 'Write to your table?' },
    'keywords.confirm.message': {
      fr: 'Les mots-clés de {todo} {todo|ligne|lignes} vont être écrits dans la colonne « {column} » de la table « {table} ». Les cellules déjà remplies ne sont pas touchées.',
      en: 'The keywords of {todo} {todo|row|rows} will be written to the “{column}” column of the “{table}” table. Cells that already have a value are not touched.'
    },
    'keywords.confirm.newColumn': { fr: ' La colonne sera créée.', en: ' The column will be created.' },
    'keywords.confirm.ok': { fr: 'Écrire', en: 'Write' },
    'keywords.progress': { fr: 'Ligne {n} sur {total}…', en: 'Row {n} of {total}…' },
    'keywords.done.written': { fr: '{n} {n|ligne complétée|lignes complétées}.', en: '{n} {n|row|rows} filled.' },
    'keywords.done.noText': { fr: '{n} sans texte lisible (un PDF scanné n’a pas de texte).', en: '{n} with no readable text (a scanned PDF has no text).' },
    'keywords.done.noPdf': { fr: '{n} sans PDF parmi les pièces jointes.', en: '{n} with no PDF among the attachments.' },
    'keywords.done.noKeywords': { fr: '{n} sans mot-clé trouvé.', en: '{n} with no keyword found.' },
    'keywords.done.errors': { fr: '{n} {n|ligne en erreur|lignes en erreur} (ex. : {sample}).', en: '{n} {n|row|rows} failed (e.g. {sample}).' },
    'keywords.done.cancelled': { fr: 'Arrêté : ce qui était déjà fait est enregistré.', en: 'Stopped: what was already done is saved.' },
    'keywords.error.write': { fr: 'Grist a refusé l’écriture : {message}', en: 'Grist refused the write: {message}' },
    'keywords.error.token': {
      fr: 'Les pièces jointes ne sont pas lisibles ici : {message}',
      en: 'Attachments cannot be read here: {message}'
    },
    'keywords.error.pdfjsMissing': {
      fr: 'L’extension « Mots-clés des PDF » n’est plus ajoutée, ou son fichier a été refusé par le navigateur.',
      en: 'The “PDF keywords” extension is no longer added, or the browser refused its file.'
    },
    // Les deux messages de js/pdf-text.js (affichés par keywords.error.pdfjs) : le nom de la suite se met par `{nom.gfs}`, jamais écrit à la main.
    'pdf.error.notProvided': { fr: '{nom.gfs} ne donne pas pdf.js : l’extension n’est pas active.', en: '{nom.gfs} does not provide pdf.js: the extension is not active.' },
    'pdf.error.unavailable': { fr: 'PDF.js non disponible : extraction de texte PDF désactivée tant que {nom.gfs} n’a pas ajouté la bibliothèque.', en: 'PDF.js unavailable: PDF text extraction is off until {nom.gfs} has added the library.' },
    'keywords.error.pdfjs': { fr: 'PDF.js n’a pas pu être chargé : {message}', en: 'PDF.js could not be loaded: {message}' },
    'keywords.error.column': { fr: 'La colonne « {name} » n’a pas pu être créée : {message}', en: 'The “{name}” column could not be created: {message}' },
    'keywords.sample': { fr: 'Ligne {id} : {words}', en: 'Row {id}: {words}' },
    'keywords.needsGfs.note': {
      fr: 'Demande l’extension « Mots-clés des PDF » de {nom.suite}.',
      en: 'Needs the “PDF keywords” extension of {nom.suite}.'
    },
    'keywords.needsGfs.add': { fr: 'Ajouter l’extension', en: 'Add the extension' },
    'keywords.needsGfs.how': { fr: 'Comment l’avoir', en: 'How to get it' },

    // --- Commentaires collaboratifs (panneau ouvert depuis une tuile) ---
    'comments.modal.title': { fr: 'Commentaires', en: 'Comments' },
    'comments.empty': { fr: 'Aucun commentaire pour l’instant.', en: 'No comments yet.' },
    'comments.author.placeholder': { fr: 'Votre nom', en: 'Your name' },
    'comments.author.label': { fr: 'Auteur', en: 'Author' },
    'comments.author.autoNote': { fr: 'Reconnu depuis votre compte Grist.', en: 'Recognized from your Grist account.' },
    'comments.text.label': { fr: 'Commentaire', en: 'Comment' },
    'comments.author.autoTitle': {
      fr: 'Identifié automatiquement via votre session Grist quand c’est possible, sinon à saisir à la main.',
      en: 'Automatically identified from your Grist session when possible, otherwise type it in by hand.'
    },
    'comments.text.placeholder': { fr: 'Écrire un commentaire…', en: 'Write a comment…' },
    'comments.submit': { fr: 'Ajouter', en: 'Add' },
    'comments.count': { fr: '{n} {n|commentaire|commentaires}', en: '{n} {n|comment|comments}' },
    'comments.noReport': { fr: "Le commentaire est écrit, mais ce rapport n'est pas encore enregistré dans le document : il n'est rattaché à aucun rapport. Faites une modification (le tableau de bord s'enregistre tout seul) pour que les prochains le soient.", en: "The comment is written, but this report isn't saved in the document yet, so it isn't attached to any report. Make a change (the dashboard saves itself) so that the next ones are." },
    'comments.tag.title': { fr: 'Taguer une personne', en: 'Tag a person' },
    'comments.tag.noAddress': { fr: "Cette personne n'a pas d'adresse connue : elle ne peut pas être taguée, rien n'a été écrit.", en: "This person has no known address, so they can't be tagged. Nothing was written." },
    'comments.tag.chooseAnother': { fr: 'Choisir une autre personne', en: 'Choose another person' },
    'comments.tag.failed': { fr: 'Le choix d’une personne n’a pas abouti : {nom.gfs} n’a pas répondu. Le « @ » reste du texte.', en: 'Choosing a person did not work: {nom.gfs} did not answer. The “@” stays as text.' },
    'comments.tag.refused': { fr: 'Le choix d’une personne n’est pas disponible ici : {nom.gfs} ne le permet pas à cette app. Le « @ » reste du texte ; vous pouvez écrire le nom à la main.', en: 'Choosing a person is not available here: {nom.gfs} does not allow it for this app. The “@” stays as text; you can type the name by hand.' },
    'comments.addFailed': { fr: "Échec de l'ajout du commentaire — voir la console (F12).", en: 'Failed to add the comment — see the console (F12).' },

    // --- Import de la mise en page d'un fichier Power BI (.pbix/.pbit) ---
    'pbixImport.button': { fr: 'Importer Power BI', en: 'Import Power BI' },
    'pbixImport.title': { fr: 'Importer un fichier Power BI', en: 'Import a Power BI file' },
    'pbixImport.intro': {
      fr: "Lit les visuels d'un fichier .pbix ou .pbit (type de graphique, colonnes utilisées, titre) et propose des tuiles correspondantes sur la table de travail actuelle. Les données du fichier Power BI ne sont pas importées par ce chemin.",
      en: 'Reads the visuals of a .pbix or .pbit file (chart type, columns used, title) and suggests matching tiles on the current working table. The Power BI file’s data is not imported through this path.'
    },
    'pbixImport.dataHint': {
      fr: 'Pour les vraies données du fichier (pas seulement sa mise en page) : exportez-les depuis Power BI (clic droit sur un visuel → « Exporter les données », ou « Analyser dans Excel »), puis importez le fichier obtenu dans Grist via son import natif. Les tuiles ci-dessous retrouveront alors les bonnes colonnes.',
      en: 'For the file’s actual data (not just its layout): export it from Power BI (right-click a visual → "Export data", or "Analyze in Excel"), then import the resulting file into Grist via its native import. The tiles below will then find the matching columns.'
    },
    'pbixImport.reading': { fr: 'Lecture du fichier…', en: 'Reading the file…' },
    'pbixImport.noLayout': {
      fr: "Aucune mise en page trouvée dans ce fichier (entrée « Report/Layout » absente) — est-ce bien un .pbix/.pbit ?",
      en: 'No layout found in this file (missing "Report/Layout" entry) — is this really a .pbix/.pbit?'
    },
    'pbixImport.readFailed': { fr: 'Échec de la lecture du fichier — voir la console (F12).', en: 'Failed to read the file — see the console (F12).' },
    'pbixImport.noVisual': {
      fr: "Aucun visuel pris en charge trouvé dans ce fichier (types comme carte/tableau croisé/ligne/aire ne sont pas convertis automatiquement).",
      en: 'No supported visual found in this file (types like map/matrix/line/area are not converted automatically).'
    },
    'pbixImport.found': { fr: '{n} {n|tuile proposée|tuiles proposées} sur {total} {total|visuel lu|visuels lus}.', en: '{n} {n|tile proposed|tiles proposed} out of {total} {total|visual read|visuals read}.' },
    'pbixImport.missingColumns': {
      fr: 'Colonnes introuvables dans la table connectée : {columns}',
      en: 'Columns not found in the connected table: {columns}'
    },
    'pbixImport.createSelected': { fr: 'Créer les tuiles sélectionnées', en: 'Create selected tiles' },
    'pbixImport.created': { fr: '{n} {n|tuile créée|tuiles créées}.', en: '{n} {n|tile created|tiles created}.' },

    // --- Import des DONNÉES d'un CSV exporté depuis Power BI (complète l'import ci-dessus) ---
    'pbixImport.csvTitle': { fr: 'Données (CSV exporté de Power BI)', en: 'Data (CSV exported from Power BI)' },
    'pbixImport.csvIntro': {
      fr: 'Déposez ici le CSV exporté depuis Power BI (clic droit sur un visuel → « Exporter les données », ou « Analyser dans Excel » puis enregistrement en CSV). Le widget détecte les colonnes et leur type et vous montre un aperçu ; la table n’est créée dans votre document Grist qu’après votre confirmation explicite.',
      en: 'Drop here the CSV exported from Power BI (right-click a visual → "Export data", or "Analyze in Excel" then save as CSV). The widget detects the columns and their type and shows you a preview; the table is only created in your Grist document after your explicit confirmation.'
    },
    'pbixImport.csvReading': { fr: 'Lecture du fichier…', en: 'Reading the file…' },
    'pbixImport.csvEmpty': {
      fr: 'Aucune ligne de données trouvée dans ce fichier — est-ce bien un CSV avec un en-tête de colonnes ?',
      en: 'No data row found in this file — is this really a CSV with a column header?'
    },
    'pbixImport.csvReadFailed': { fr: 'Échec de la lecture du fichier CSV — voir la console (F12).', en: 'Failed to read the CSV file — see the console (F12).' },
    'pbixImport.csvFound': {
      fr: 'Aperçu : {columns} {columns|colonne|colonnes}, {rows} {rows|ligne|lignes}.',
      en: 'Preview: {columns} {columns|column|columns}, {rows} {rows|row|rows}.'
    },
    'pbixImport.csvTableName': { fr: 'Nom de la table', en: 'Table name' },
    'pbixImport.fileAria': { fr: 'Fichier Power BI (.pbix ou .pbit)', en: 'Power BI file (.pbix or .pbit)' },
    'pbixImport.csvFileAria': { fr: 'Fichier CSV exporté de Power BI', en: 'CSV file exported from Power BI' },
    'pbixImport.csvCreate': { fr: 'Créer la table', en: 'Create table' },
    'pbixImport.csvNameRequired': { fr: 'Choisissez un nom de table.', en: 'Choose a table name.' },
    'pbixImport.csvConfirmText': {
      fr: 'Créer la table « {table} » avec {columns} {columns|colonne|colonnes} et {rows} {rows|ligne|lignes} dans ce document Grist ?',
      en: 'Create the table "{table}" with {columns} {columns|column|columns} and {rows} {rows|row|rows} in this Grist document?'
    },
    'pbixImport.csvConfirmYes': { fr: 'Confirmer la création', en: 'Confirm creation' },
    'pbixImport.csvConfirmNo': { fr: 'Annuler', en: 'Cancel' },
    'pbixImport.csvCreating': { fr: 'Création de la table…', en: 'Creating the table…' },
    'pbixImport.csvCreatingProgress': { fr: 'Création de la table… ({sent}/{total} lignes)', en: 'Creating the table… ({sent}/{total} rows)' },
    'pbixImport.csvCreated': {
      fr: 'Table « {table} » créée avec {rows} {rows|ligne|lignes} — widget reconnecté à cette table.',
      en: 'Table "{table}" created with {rows} {rows|row|rows} — widget reconnected to this table.'
    },
    'pbixImport.csvCreateFailed': { fr: 'Échec de la création de la table — voir la console (F12).', en: 'Failed to create the table — see the console (F12).' },


    // --- Panneau latéral « Ajouter / Modifier une visualisation » (js/main.js ; audit UI/UX du
    // 18/11/2026, lot 2). Les noms de type viennent de `tileForm.type.*`, les lignes des cartes de
    // `advice.*` (js/advice.js). ---
    'tilePanel.open': { fr: 'Ajouter', en: 'Add' },
    'tilePanel.open.aria': { fr: 'Ajouter une visualisation', en: 'Add a visualization' },
    'tilePanel.welcomeAdd': { fr: 'Ajouter une visualisation', en: 'Add a visualization' },
    'tilePanel.title.add': { fr: 'Ajouter une visualisation', en: 'Add a visualization' },
    'tilePanel.title.edit': { fr: 'Modifier la visualisation', en: 'Edit the visualization' },
    'tilePanel.close': { fr: 'Fermer', en: 'Close' },
    'tilePanel.choose.lead': { fr: 'Quelle question voulez-vous poser à vos données ?', en: 'What question do you want to ask your data?' },
    'tilePanel.recommended': { fr: 'Recommandé', en: 'Recommended' },
    'tilePanel.recommended.legend': { fr: 'Recommandé pour vos données', en: 'Recommended for your data' },
    'tilePanel.recommended.why': { fr: 'Recommandé pour vos données : {reason}', en: 'Recommended for your data: {reason}' },
    'tilePanel.complete.title': { fr: 'Pour compléter ce tableau de bord', en: 'To complete this dashboard' },
    'tilePanel.complete.lead': { fr: 'Ce que vos données permettent et que vos tuiles ne montrent pas encore.', en: 'What your data allows and your tiles do not show yet.' },
    'tilePanel.complete.added': { fr: '« {title} » est ajoutée.', en: '“{title}” was added.' },
    'tilePanel.complete.table': { fr: 'Dans la table « {table} »', en: 'In the “{table}” table' },
    'tilePanel.complete.addAriaTable': { fr: 'Ajouter la visualisation « {title} » (table « {table} »)', en: 'Add the visualization “{title}” (“{table}” table)' },
    'tilePanel.column.title': { fr: 'Que faire avec cette colonne ?', en: 'What can I do with this column?' },
    'tilePanel.column.label': { fr: 'Colonne', en: 'Column' },
    'tilePanel.column.table': { fr: 'Table', en: 'Table' },
    'tilePanel.column.tableLoading': { fr: 'Lecture de la table « {table} »…', en: 'Reading table “{table}”…' },
    'tilePanel.column.tableScope': { fr: 'Les propositions portent sur la table « {table} » : seules les visualisations posées sur cette table comptent.', en: 'Suggestions are about table “{table}”: only visualizations placed on that table count.' },
    'tilePanel.column.tableFailed': { fr: 'La table « {table} » n\'a pas pu être lue : aucune colonne à proposer.', en: 'Table “{table}” could not be read: no column to suggest.' },
    'tilePanel.column.tableEmpty': { fr: 'La table « {table} » est vide : aucune colonne à proposer.', en: 'Table “{table}” is empty: no column to suggest.' },
    'tilePanel.column.placeholder': { fr: 'Choisir une colonne', en: 'Pick a column' },
    'tilePanel.column.working': { fr: 'Analyse de la colonne…', en: 'Looking at the column…' },
    // « Analyser par nom plutôt que par numéro » (js/advice-join.js) : relier la table d'une colonne Référence.
    'advice.join.title': { fr: 'Relier la table « {table} »', en: 'Link the “{table}” table' },
    'advice.join.reason': {
      fr: '« {column} » ne contient que des numéros de ligne de {table}. La relier permet d\'analyser par {axes}.',
      en: '“{column}” only holds row numbers from {table}. Linking it lets you analyse by {axes}.'
    },
    'tilePanel.join.title': { fr: 'Analyser par nom plutôt que par numéro', en: 'Analyse by name rather than by number' },
    'tilePanel.join.lead': {
      fr: 'Des colonnes de cette table ne contiennent que des numéros de ligne d\'une autre table. La relier donne accès à son contenu.',
      en: 'Some columns of this table only hold row numbers from another table. Linking that table gives you access to its content.'
    },
    'tilePanel.join.add': { fr: 'Relier « {table} »', en: 'Link “{table}”' },
    'tilePanel.join.addAria': { fr: 'Relier la table « {table} » par la colonne « {column} »', en: 'Link the “{table}” table through the “{column}” column' },
    'tilePanel.join.done': {
      fr: '« {table} » est reliée : ses colonnes ({axes}…) sont disponibles. Menu Données › « Joindre une autre table » pour la retirer.',
      en: '“{table}” is linked: its columns ({axes}…) are now available. Data menu › “Join another table” to remove it.'
    },
    // « Compter les lignes liées » (js/advice-join.js, lot 4c) : d'autres lignes visent celles de la table de travail (une Référence, ou une liste qui les désigne).
    'advice.join.count.title': { fr: 'Nombre de lignes de « {table} » par ligne', en: 'Number of “{table}” rows per row' },
    'advice.join.count.reason': {
      fr: 'Chaque ligne de cette table est visée par de {min} à {max} lignes de « {table} » (colonne « {column} »). Ce nombre devient une colonne : de quoi comparer, trier ou regrouper.',
      en: 'Each row of this table is pointed to by {min} to {max} “{table}” rows (“{column}” column). That number becomes a column you can compare, sort or group by.'
    },
    'advice.join.countList.title': { fr: 'Nombre de lignes de « {table} » dans chaque liste', en: 'Number of “{table}” rows in each list' },
    'advice.join.countList.reason': {
      fr: 'La liste « {column} » de chaque ligne désigne de {min} à {max} lignes de « {table} ». Ce nombre devient une colonne : de quoi comparer, trier ou regrouper.',
      en: 'The “{column}” list of each row points to {min} to {max} “{table}” rows. That number becomes a column you can compare, sort or group by.'
    },
    'tilePanel.count.title': { fr: 'Compter les lignes liées', en: 'Count linked rows' },
    'tilePanel.count.lead': {
      fr: 'D\'autres lignes renvoient à celles de cette table, ou leur liste les désigne : leur nombre peut devenir une colonne.',
      en: 'Other rows point to the rows of this table, or their list points to them: their number can become a column.'
    },
    'tilePanel.count.add': { fr: 'Ajouter le nombre de « {table} »', en: 'Add the number of “{table}”' },
    'tilePanel.count.addAria': {
      fr: 'Ajouter une colonne : le nombre de lignes de la table « {table} » liées par « {column} »',
      en: 'Add a column: the number of “{table}” rows linked through “{column}”'
    },
    // « Ajouter une page entière » (js/advice-pages.js) : les modèles de rapport proposés comme pages d'un tableau de bord déjà commencé.
    'advice.pages.title': { fr: 'Onglet « {page} »', en: '“{page}” tab' },
    'advice.pages.reason.overview': {
      fr: '{n} nouvelles visualisations pour voir l\'ensemble d\'un coup d\'œil : {titles}',
      en: '{n} new charts to see the big picture at a glance: {titles}'
    },
    'advice.pages.reason.evolution': {
      fr: '{n} nouvelles visualisations pour suivre l\'évolution dans le temps : {titles}',
      en: '{n} new charts to follow how things change over time: {titles}'
    },
    'advice.pages.reason.breakdown': {
      fr: '{n} nouvelles visualisations pour voir comment le total se répartit : {titles}',
      en: '{n} new charts to see how the total splits up: {titles}'
    },
    'tilePanel.pages.title': { fr: 'Ajouter un onglet entier', en: 'Add a whole tab' },
    'tilePanel.pages.lead': {
      fr: 'Un ensemble de visualisations qui se complètent, dans un nouvel onglet.',
      en: 'A set of charts that work together, in a new tab.'
    },
    'tilePanel.pages.add': { fr: 'Ajouter l’onglet', en: 'Add the tab' },
    'tilePanel.pages.addAria': {
      fr: 'Ajouter l’onglet « {page} » ({n} visualisations)',
      en: 'Add the “{page}” tab ({n} charts)'
    },
    'tilePanel.pages.added': {
      fr: 'Onglet « {page} » ajouté : {n} {n|visualisation|visualisations}.',
      en: '“{page}” tab added: {n} {n|chart|charts}.'
    },
    'tilePanel.column.found': { fr: '{n} {n|proposition|propositions} pour « {column} ».', en: '{n} {n|suggestion|suggestions} for “{column}”.' },
    'tilePanel.back': { fr: 'Changer de type', en: 'Change type' },
    'tilePanel.titleField.label': { fr: 'Titre (facultatif)', en: 'Title (optional)' },
    'tilePanel.titleField.placeholder': { fr: 'Titre automatique', en: 'Automatic title' },
    'tilePanel.preview.title': { fr: 'Aperçu', en: 'Preview' },
    'tilePanel.preview.empty': { fr: "Complétez les champs obligatoires pour voir l'aperçu.", en: 'Fill in the required fields to see the preview.' },
    'tilePanel.advanced': { fr: 'Options avancées', en: 'Advanced options' },
    'tileForm.error.columnsRequired': { fr: 'Cochez au moins une colonne.', en: 'Tick at least one column.' },
    'tileForm.error.targetRequired': { fr: 'Saisissez un objectif ou choisissez une colonne d’objectifs.', en: 'Enter a target or choose a target column.' },
    'tileForm.error.targetPositive': { fr: 'L’objectif doit être un nombre supérieur à 0.', en: 'The target must be a number greater than 0.' },
    'tileForm.error.thresholds': { fr: 'Le seuil orange doit être inférieur au seuil vert.', en: 'The orange threshold must be lower than the green one.' },
    'tileForm.error.thresholdsMax': { fr: 'Le seuil vert doit être supérieur à 0 et inférieur au seuil orange.', en: 'The green threshold must be above 0 and lower than the orange one.' },
    'tileForm.error.textRequired': { fr: 'Saisissez le texte à afficher.', en: 'Enter the text to display.' },
    'tileForm.error.measureRequired': { fr: 'Choisissez la colonne à mesurer.', en: 'Choose the column to measure.' },
    'tileForm.error.dimensionRequired': { fr: 'Choisissez la colonne de regroupement.', en: 'Choose the column to group by.' },
    'tileForm.error.measureYRequired': { fr: "Choisissez la colonne de l'axe Y.", en: 'Choose the Y-axis column.' },
    'tileForm.error.comboMeasureRequired': { fr: 'Choisissez la colonne de la courbe, ou passez en Pareto.', en: 'Choose the line column, or switch to Pareto.' },
    'tileForm.error.binsRange': { fr: 'Entrez un nombre entier de classes entre 2 et 60, ou laissez vide.', en: 'Enter a whole number of classes between 2 and 60, or leave empty.' },
    'tileForm.error.thresholdNumber': { fr: 'Le seuil doit être un nombre, ou laissez vide.', en: 'The threshold must be a number, or leave it empty.' },
    'tileForm.error.columnDimensionRequired': { fr: 'Choisissez la colonne qui forme les colonnes du tableau.', en: "Choose the column that forms the table's columns." },
    'tileForm.error.seriesSameAsDimension': { fr: 'Choisissez une colonne différente de la dimension : une série par valeur de cette colonne.', en: 'Choose a column other than the dimension: one series per value of this column.' },
    'tileForm.error.radarAxisRequired': { fr: 'Ajoutez au moins un axe.', en: 'Add at least one axis.' },

    // --- État vide ---
    'emptyState.hint': {
      fr: "Aucune tuile pour l'instant. Utilisez « Ajouter une visualisation » pour en créer une. Cliquer sur une barre/part filtre les autres tuiles (cumulable entre colonnes différentes ; recliquer retire le filtre). Une tuile avec un « Drill-down » se détaille au clic ; une carte KPI avec une « Tendance vs » affiche l'évolution par rapport à la période précédente.",
      en: 'No tile yet. Use “Add a visualization” to create one. Clicking a bar/slice filters the other tiles (stackable across different columns; click again to remove the filter). A tile with a “Drill-down” expands on click; a KPI card with a “Trend vs” shows the change compared to the previous period.',
    },
    // --- Connexion / statut (js/main.js:bootstrap) ---
    'status.connecting': { fr: 'Connexion…', en: 'Connecting…' },
    'status.noTables': {
      fr: 'Aucune table dans ce document — importez un fichier avec le bouton ci-dessous, ou créez une table dans Grist puis choisissez-la via le sélecteur en haut à gauche.',
      en: 'No table in this document — import a file with the button below, or create a table in Grist and pick it from the selector at the top left.'
    },
    'status.connectionFailed': { fr: 'Échec de la connexion aux données — voir la console (F12).', en: 'Failed to connect to the data — see the console (F12).' },
    'status.retry': { fr: 'Réessayer', en: 'Retry' },
    'status.importFile': { fr: 'Importer un fichier…', en: 'Import a file…' },
    // Libellés COURTS de la pastille « Données » (la phrase complète va dans l'état vide, ci-dessous).
    'status.noTables.short': { fr: 'Aucune table', en: 'No table' },
    'status.failed.short': { fr: 'Connexion impossible', en: 'Connection failed' },

    // --- Barre unique, menus, modes Lecture/Édition (js/main.js, js/appbar.js ; audit UI/UX du
    // 18/11/2026, lot 1). Bloc à part pour ne pas se marcher dessus avec `advice.*`. ---
    'bar.filter': { fr: 'Filtre', en: 'Filter' },
    'bar.views': { fr: 'Vues', en: 'Views' },
    'bar.export': { fr: 'Exporter', en: 'Export' },
    'mode.edit': { fr: 'Modifier', en: 'Edit' },
    'mode.done': { fr: 'Terminer', en: 'Done' },
    'pages.tablist': { fr: 'Onglets', en: 'Tabs' },
    'pages.rename.hint': { fr: 'Double-clic pour renommer', en: 'Double-click to rename' },
    'data.popover.aria': { fr: 'Données', en: 'Data' },
    'filters.popover.aria': { fr: 'Filtre', en: 'Filter' },
    'filters.popover.title': { fr: 'Filtrer sur quelle colonne ?', en: 'Filter on which column?' },
    'filters.column.search': { fr: 'Rechercher une colonne…', en: 'Search for a column…' },
    'filters.column.none': { fr: 'Aucune colonne ne correspond.', en: 'No column matches.' },
    'filters.column.aria': { fr: '{name}, colonne de type {kind}', en: '{name}, {kind} column' },
    'filters.kind.text': { fr: 'texte', en: 'text' },
    'filters.kind.number': { fr: 'nombre', en: 'number' },
    'filters.kind.date': { fr: 'date', en: 'date' },
    'filters.back': { fr: '← Colonnes', en: '← Columns' },
    'filters.values.aria': { fr: 'Valeurs de la colonne', en: 'Column values' },
    'filters.values.more': { fr: '{n} autres valeurs : tapez pour affiner.', en: '{n} more values: type to narrow down.' },
    'filters.values.hint': { fr: 'Cliquez une valeur pour filtrer tout de suite, ou tapez un morceau de texte.', en: 'Click a value to filter right away, or type part of a text.' },
    'views.popover.aria': { fr: 'Vues', en: 'Views' },
    'views.saved': { fr: 'Vues sauvegardées', en: 'Saved views' },
    // Suivi de la vue active (retours d'Antoine du 18/11/2026, point 4).
    'views.empty': {
      fr: 'Aucune vue sauvegardée pour l\'instant. Posez des filtres, puis sauvegardez-les ici pour y revenir en un clic.',
      en: 'No saved view yet. Set some filters, then save them here to come back to them in one click.'
    },
    'views.modified': { fr: 'modifiée', en: 'modified' },
    'views.current': { fr: 'vue active', en: 'current view' },
    'views.apply.aria': { fr: 'Appliquer la vue « {name} »', en: 'Apply view “{name}”' },
    'views.delete.aria': { fr: 'Supprimer la vue « {name} »', en: 'Delete view “{name}”' },
    'views.delete.title': { fr: 'Supprimer la vue', en: 'Delete view' },
    'views.delete.confirm': {
      fr: 'Supprimer la vue « {name} » ? Les filtres actuels ne changent pas.',
      en: 'Delete view “{name}”? The current filters stay as they are.'
    },
    'views.update': { fr: 'Mettre à jour « {name} »', en: 'Update “{name}”' },
    'views.saveNew': { fr: 'Sauvegarder comme nouvelle vue', en: 'Save as a new view' },
    'views.leave': { fr: 'Quitter la vue (les filtres restent)', en: 'Leave the view (filters stay)' },
    'views.chip.label': { fr: 'Vue', en: 'View' },
    'views.toggle.aria': { fr: 'Vues — vue active : {name}', en: 'Views — current view: {name}' },
    'views.toggle.ariaModified': { fr: 'Vues — vue active : {name} (modifiée)', en: 'Views — current view: {name} (modified)' },
    'export.menu.aria': { fr: 'Exporter', en: 'Export' },
    'blend.title': { fr: 'Joindre une autre table', en: 'Join another table' },
    'emptyState.read.title': { fr: 'Cet onglet est vide', en: 'This tab is empty' },
    'emptyState.read.text': { fr: 'Ajoutez une première visualisation pour le remplir.', en: 'Add a first visualization to fill it.' },

    // --- Fenêtres de dialogue du kit (js/dialogs.js, audit UI/UX du 18/11/2026) : remplacent
    // window.prompt/confirm/alert, muets dans le cadre isolé de GFS (pas de `allow-modals`). ---
    'dialog.confirm': { fr: 'Valider', en: 'OK' },
    'dialog.cancel': { fr: 'Annuler', en: 'Cancel' },
    'dialog.close': { fr: 'Fermer', en: 'Close' },
    'dialog.notice.title': { fr: 'Information', en: 'Notice' },
    'grey.title': { fr: 'Pas disponible pour l’instant', en: 'Not available right now' },
    'grey.noTable': { fr: 'Disponible dès qu’une table est connectée.', en: 'Available once a table is connected.' },
    'grey.busy': { fr: 'En cours…', en: 'In progress…' },
    'keywords.start.noSource': { fr: 'Choisissez d’abord une colonne source.', en: 'Choose a source column first.' },
    'tileForm.columns.first': { fr: 'Déjà en première position.', en: 'Already first.' },
    'tileForm.columns.last': { fr: 'Déjà en dernière position.', en: 'Already last.' },
    'opening.set.current': { fr: 'Cette vue s’ouvre déjà sur cet onglet.', en: 'This view already opens on this tab.' },

    // --- Extensions de GFS (js/extensions.js, consigne 019) : une fonction d'extension est grisée, jamais masquée ---
    'ext.name.nuage-de-mots': { fr: 'Nuage de mots', en: 'Word cloud' },
    'ext.name.mots-cles-pdf': { fr: 'Mots-clés des PDF', en: 'PDF keywords' },
    'ext.add': { fr: 'Ajouter l’extension', en: 'Add the extension' },
    'ext.pending.hosted': { fr: 'Pas encore : extension « {extension} » à ajouter', en: 'Not yet: add the “{extension}” extension' },
    'ext.pending.standalone': { fr: 'Pas encore : disponible dans {nom.suite}', en: 'Not yet: available in {nom.suite}' },
    'ext.standalone.title': { fr: 'Cette fonction demande {nom.suite}', en: 'This feature needs {nom.suite}' },
    'ext.standalone.body': {
      fr: '« {feature} » fait partie de l’extension « {extension} », disponible quand Grist BI tourne dans {nom.suite}. Pour l’ajouter sans rien perdre : dans le panneau de droite de Grist, remplacez l’adresse du widget par celle de {nom.suite}. Ne passez pas par la galerie des widgets : elle effacerait les réglages de cette vue. Vos rapports et vos réglages restent tels quels, et vous pourrez revenir à l’adresse de Grist BI à tout moment.',
      en: '“{feature}” is part of the “{extension}” extension, available when Grist BI runs inside {nom.suite}. To add it without losing anything: in Grist’s right panel, replace the widget’s address with the {nom.suite} address. Do not use the widget gallery: it would erase this view’s settings. Your reports and settings stay as they are, and you can switch back to the Grist BI address at any time.'
    },
    'ext.install.failed.title': { fr: 'L’extension n’a pas pu être ajoutée', en: 'The extension could not be added' },
    'ext.install.failed.body': {
      fr: '{nom.gfs} n’a pas ouvert l’ajout de l’extension « {extension} ». Ouvrez « Apps et extensions » dans {nom.gfs}, choisissez l’extension et ajoutez-la, puis revenez ici : la tuile se dessinera toute seule.',
      en: '{nom.gfs} did not open the “{extension}” extension. Open “Apps and extensions” in {nom.gfs}, pick the extension and add it, then come back here: the tile will draw itself.'
    },
    'dialog.error.title': { fr: 'Une erreur est survenue', en: 'Something went wrong' },

    // --- Boutons qui appellent GFS (js/gfs-gestures.js, consigne GFS 042, règle 17 « jamais d'impasse ») ---
    'gfs.openApps': { fr: 'Ouvrir Apps et extensions', en: 'Open Apps and extensions' },
    'gfs.reload': { fr: 'Recharger', en: 'Reload' },
    'gfs.gesture.unavailable': { fr: '« {button} » n’est disponible que dans {nom.gfs}.', en: '“{button}” is only available in {nom.gfs}.' },
    'gfs.gesture.failed': { fr: '{nom.gfs} n’a pas pu faire « {button} ». Réessayez dans un instant.', en: '{nom.gfs} could not do “{button}”. Try again in a moment.' },
    'pages.new.title': { fr: 'Nouvel onglet', en: 'New tab' },
    'pages.new.confirm': { fr: 'Créer l’onglet', en: 'Create tab' },
    'pages.rename.title': { fr: 'Renommer l’onglet', en: 'Rename tab' },
    'pages.rename.confirm': { fr: 'Renommer', en: 'Rename' },
    'pages.remove.dialogTitle': { fr: 'Supprimer l’onglet', en: 'Delete tab' },
    'pages.remove.confirmLabel': { fr: 'Supprimer', en: 'Delete' },
    'bookmarks.save.title': { fr: 'Sauvegarder la vue', en: 'Save view' },
    'bookmarks.save.confirm': { fr: 'Sauvegarder', en: 'Save' },
    'views.delete.dialogTitle': { fr: 'Supprimer la vue', en: 'Delete view' },
    'views.delete.confirmLabel': { fr: 'Supprimer', en: 'Delete' },

    // --- Titres de tuile composés automatiquement (js/main.js:autoTileTitle ; la tuile garde aussi
    // son `title` en clair, voir i18n.js:tileTitle). ---
    'tileTitle.measureByDimension': { fr: '{measure} par {dimension}', en: '{measure} by {dimension}' },
    'tileTitle.measureByDimensionSeries': { fr: '{measure} par {dimension} et {series}', en: '{measure} by {dimension} and {series}' },
    'tileTitle.pivot': { fr: '{measure} par {dimension} × {columnDimension}', en: '{measure} by {dimension} × {columnDimension}' },
    'tileTitle.radarColumns': { fr: 'Radar : {axes}', en: 'Radar: {axes}' },
    'tileTitle.text': { fr: 'Texte', en: 'Text' },
    'tileTitle.progress': { fr: 'Progression : {measure} par {dimension}', en: 'Progress: {measure} by {dimension}' },
    'tileTitle.combo': { fr: '{measure} et {measureY} par {dimension}', en: '{measure} and {measureY} by {dimension}' },
    'tileTitle.pareto': { fr: 'Pareto : {measure} par {dimension}', en: 'Pareto: {measure} by {dimension}' },
    'tileTitle.histogram': { fr: 'Répartition de {measure}', en: 'Distribution of {measure}' },
    'tileTitle.box': { fr: 'Répartition de {measure} par {dimension}', en: 'Distribution of {measure} by {dimension}' },
    'tileTitle.bubble': { fr: '{measure} et {measureY} par {dimension}, taille : {measureSize}', en: '{measure} and {measureY} by {dimension}, size: {measureSize}' },
    'tileTitle.calendar': { fr: '{measure} par jour ({dimension})', en: '{measure} per day ({dimension})' },
    'tileTitle.sankey': { fr: '{measure} : {dimension} → {columnDimension}', en: '{measure}: {dimension} → {columnDimension}' },
    'tileTitle.sunburst': { fr: '{measure} : {levels}', en: '{measure}: {levels}' },
    'tileTitle.heatmap': { fr: '{measure} par {dimension} × {columnDimension}', en: '{measure} by {dimension} × {columnDimension}' },
    'tileTitle.table': { fr: 'Table : {columns}', en: 'Table: {columns}' },
    'tileTitle.wordCloud': { fr: 'Nuage de mots : {dimension}', en: 'Word cloud: {dimension}' },
    'tileTitle.cumulative': { fr: 'Cumul : {agg}({measure})', en: 'Running total: {agg}({measure})' },
    'tileTitle.ytd': { fr: 'YTD : {agg}({measure})', en: 'YTD: {agg}({measure})' },
    'tileTitle.yoy': { fr: 'Comparaison N-1 : {agg}({measure})', en: 'Year-over-year: {agg}({measure})' },

    // --- GFS (js/grist-api.js:nextNewReportName, consigne 007) : nom par défaut d'un nouveau
    // rapport, posé au premier enregistrement — seul cas où js/grist-api.js (normalement sans
    // dépendance au DOM) passe par ce module, la consigne demandant explicitement ce nom "dans la
    // langue de la personne" plutôt qu'un texte figé.
    'gfs.newReportName': { fr: 'Rapport BI {n}', en: 'BI report {n}' },

    // --- Noms de BI_Dashboard_Config (consigne GFS 030, js/main-session.js) : « Réunir » les deux jeux de noms d'un document, et l'écriture refusée
    // parce qu'un nom a changé dans un autre onglet. (La fenêtre de mise à jour des noms elle-même est celle du kit : ses textes sont les siens.)
    'namesMerge.title': { fr: 'Réunir les deux jeux de noms ?', en: 'Merge the two sets of names?' },
    'namesMerge.message': {
      fr: 'Ce document garde des rapports sous les anciens noms de colonnes ET sous les nouveaux. Aucune ligne n\'est supprimée. Ce qui est rempli sous l\'ancien nom est copié vers le nouveau, seulement là où celui-ci est vide ({cells} {cells|valeur|valeurs}).',
      en: 'This document keeps reports under the old column names AND the new ones. No row is deleted. What is filled under the old name is copied to the new one, only where it is empty ({cells} {cells|value|values}).'
    },
    'namesMerge.confirm': { fr: 'Réunir', en: 'Merge' },
    'namesMerge.done': { fr: 'Les deux jeux de noms sont réunis.', en: 'The two sets of names are merged.' },
    'namesMerge.failed': { fr: 'Impossible de réunir les noms pour l\'instant. Les rapports restent lisibles.', en: 'Could not merge the names for now. Reports stay readable.' },
    'configNames.reload': { fr: 'Les noms des colonnes de ce document ont changé dans un autre onglet. Rechargez la page pour continuer à enregistrer.', en: 'The column names of this document were changed in another tab. Reload the page to keep saving.' },
  };
});
