/*
 * Chaînes de l'interface, fr ET en côte à côte (suite de js/i18n.js, coupé le 10/12/2026 : audit `gwaudit`
 * A-TAILLE-01, un fichier de plus de 600 lignes de code). Ce fichier : bandeau, sélecteur de table, jointures, onglets, vues, Réglages (apparence, style, ouverture, agencement), filtres avancés, bandeaux et formulaire de tuile.
 *
 * Même schéma que js/data-tiles.js : un fichier de données PUR, sans DOM ni dépendance, chargé AVANT
 * js/i18n.js (qui les réunit : voir `STRINGS` dans ce fichier). Sous Node il rend l'objet par
 * `require` ; dans un navigateur il s'ajoute à `GristBI.i18nStrings`. UNE clé n'est définie que
 * dans UN fichier (`dev-tests/test-data.js` le vérifie) ; une nouvelle chaîne va dans le fichier
 * qui porte son sujet, avec fr ET en.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.i18nStrings = Object.assign(root.GristBI.i18nStrings || {}, factory());
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  return {
    // --- Bandeau du haut ---
    'topbar.title': { fr: 'Dashboard BI', en: 'BI Dashboard' },
    'topbar.badgeAlpha': { fr: 'Alpha', en: 'Alpha' },
    'topbar.clearFilters': { fr: 'Effacer les filtres', en: 'Clear filters' },
    'status.rowCount': { fr: '{n} {n|ligne|lignes}', en: '{n} {n|row|rows}' },
    'status.renderTime': { fr: 'rendu : {ms} ms', en: 'rendered: {ms} ms' },

    // --- Sélecteur de table ---
    'table.label': { fr: 'Table de travail', en: 'Working table' },
    'table.connectFailed': {
      fr: 'Impossible de se connecter à la table "{table}" — voir la console (F12).',
      en: 'Could not connect to table "{table}" — see the console (F12).',
    },

    // --- Data blending multi-tables ---
    'blend.secondaryTable.label': { fr: 'Table secondaire', en: 'Secondary table' },
    'blend.primaryColumn.label': { fr: 'Clé (table principale)', en: 'Key (primary table)' },
    'blend.secondaryColumn.label': { fr: 'Clé (table secondaire)', en: 'Key (secondary table)' },
    'blend.none': { fr: '(aucune)', en: '(none)' },
    'blend.failed': {
      fr: 'Échec de la jointure avec la table "{table}" — voir la console (F12).',
      en: 'Join with table "{table}" failed — see the console (F12).',
    },

    // --- Tables liées par une colonne Référence (menu Données, js/table-graph.js) ---
    'joins.title': { fr: 'Tables liées', en: 'Linked tables' },
    'joins.via': { fr: 'par {column}', en: 'via {column}' },
    'joins.remove.aria': { fr: 'Délier la table « {alias} »', en: 'Unlink table “{alias}”' },
    'joins.remove.title': { fr: 'Délier cette table', en: 'Unlink this table' },
    'joins.full': {
      fr: 'Trop de tables liées (au plus {max}) : déliez-en une avant d\'en ajouter.',
      en: 'Too many linked tables ({max} at most): unlink one before adding another.',
    },
    'tile.table.title': { fr: 'Table lue par cette tuile : {table}', en: 'Table read by this tile: {table}' },
    'tile.table.failed': { fr: 'La table « {table} » n\'a pas pu être lue : cette tuile n\'a aucune donnée.', en: 'The table "{table}" could not be read: this tile has no data.' },
    'tileTable.failed': { fr: 'La table « {table} » n\'a pas pu être lue : les tuiles qui la lisent restent vides. Elle a peut-être été supprimée ou son accès est restreint.', en: 'The table "{table}" could not be read: the tiles that read it stay empty. It may have been deleted or its access restricted.' },
    'tileForm.table.label': { fr: 'Table', en: 'Table' },
    'tileForm.table.loading': { fr: 'Lecture de la table « {table} »…', en: 'Reading table “{table}”…' },
    'tileForm.table.other': { fr: 'Cette visualisation lit la table « {table} » : seuls les filtres posés sur cette table la touchent.', en: 'This visualization reads table “{table}”: only filters set on that table affect it.' },
    'tileForm.error.tableUnreadable': { fr: 'La table « {table} » n\'est pas lue : choisissez-en une autre ou réessayez plus tard.', en: 'Table “{table}” could not be read: pick another or try again later.' },
    'filters.table.label': { fr: 'Table', en: 'Table' },
    'filters.table.loading': { fr: 'Lecture de la table « {table} »…', en: 'Reading table “{table}”…' },
    'filters.table.scope': { fr: 'Ce filtre ne touche que les visualisations qui lisent la table « {table} ».', en: 'This filter only affects visualizations that read table “{table}”.' },
    'filters.table.failed': { fr: 'La table « {table} » n\'a pas pu être lue : aucune colonne à filtrer.', en: 'Table “{table}” could not be read: no column to filter.' },
    'tileForm.columns.pending': { fr: '{column} (relie la table « {table} »)', en: '{column} (links table “{table}”)' },
    'filters.column.ariaLinked': { fr: '{name}, colonne de type {kind}, relie la table « {table} »', en: '{name}, {kind} column, links table “{table}”' },
    'joins.pick.hint': { fr: 'Relie la table « {table} » à celle-ci', en: 'Links table “{table}” to this one' },
    'joins.pick.hintChildren': {
      fr: 'Résume, pour chaque ligne, les lignes de « {table} » qui la visent',
      en: 'Summarizes, for each row, the rows of “{table}” that point to it',
    },
    'joins.viaChildren': { fr: 'lignes liées par {column}', en: 'rows linked by {column}' },
    'joins.pick.hintList': {
      fr: 'Résume, pour chaque ligne, les lignes de « {table} » de sa liste',
      en: 'Summarizes, for each row, the rows of “{table}” in its list',
    },
    'joins.viaList': { fr: 'lignes de la liste {column}', en: 'rows listed in {column}' },
    'joins.agg.count': { fr: 'nombre de lignes', en: 'number of rows' },
    'joins.agg.sum': { fr: '{column} (somme)', en: '{column} (sum)' },
    'joins.agg.average': { fr: '{column} (moyenne)', en: '{column} (average)' },
    'joins.agg.min': { fr: '{column} (min)', en: '{column} (min)' },
    'joins.agg.max': { fr: '{column} (max)', en: '{column} (max)' },
    'joins.fullMeasures': {
      fr: 'Ce résumé ne peut pas être ajouté : {max} résumés au plus par table liée.',
      en: 'This summary cannot be added: at most {max} summaries per linked table.',
    },
    'joins.pick.doneChildren': {
      fr: 'Lignes de « {tables} » résumées pour chaque ligne, toutes les lignes de la table comprises : les filtres du tableau de bord ne s\'y appliquent pas. Pour retirer le résumé : menu des données, en haut, rubrique « Tables liées ».',
      en: 'Rows of “{tables}” summarized for each row, counting every row of that table: the dashboard filters do not apply to them. To remove the summary: data menu at the top, “Linked tables”.',
    },
    'joins.pick.doneList': {
      fr: 'Lignes de « {tables} » résumées pour chaque liste de la ligne, doublons comptés une fois : les filtres du tableau de bord ne s\'y appliquent pas. Pour retirer le résumé : menu des données, en haut, rubrique « Tables liées ».',
      en: 'Rows of “{tables}” summarized for each row\'s list, a duplicate counted once: the dashboard filters do not apply to them. To remove the summary: data menu at the top, “Linked tables”.',
    },
    'joins.pick.done': {
      fr: 'Table « {tables} » reliée. Pour la délier : menu des données, en haut, rubrique « Tables liées ».',
      en: 'Table “{tables}” linked. To unlink it: data menu at the top, “Linked tables”.',
    },
    'joins.inUse': {
      fr: '« {alias} » est encore lue par {tiles} {tiles|tuile|tuiles}, {filters} {filters|filtre|filtres} et {views} {views|vue|vues} : retirez-les d\'abord.',
      en: '“{alias}” is still read by {tiles} {tiles|tile|tiles}, {filters} {filters|filter|filters} and {views} {views|view|views}: remove them first.',
    },

    // --- Pages ---
    'pages.addPage.title': { fr: 'Ajouter un onglet', en: 'Add a tab' },
    'pages.remove.title': { fr: 'Supprimer cet onglet', en: 'Delete this tab' },
    'pages.rename.prompt': { fr: 'Nouveau nom de l’onglet :', en: 'New tab name:' },
    'pages.remove.confirm': {
      fr: 'Supprimer l’onglet « {name} » et toutes ses tuiles ?',
      en: 'Delete tab “{name}” and all its tiles?',
    },
    'pages.new.prompt': { fr: 'Nom du nouvel onglet :', en: 'Name of the new tab:' },

    // --- Vues sauvegardées (bookmarks) ---
    'bookmarks.save': { fr: 'Sauvegarder la vue actuelle', en: 'Save current view' },
    'bookmarks.save.prompt': { fr: 'Nom de la vue à sauvegarder :', en: 'Name of the view to save:' },
    'bookmarks.exportExcel': { fr: 'Exporter en Excel', en: 'Export to Excel' },
    'bookmarks.exportPdf': { fr: 'Exporter en PDF', en: 'Export to PDF' },
    'bookmarks.exportPptx': { fr: 'Exporter en PPTX', en: 'Export to PPTX' },
    'export.none': { fr: 'Aucune tuile à exporter.', en: 'No tile to export.' },
    'export.failed': { fr: "Échec de l'export Excel — voir la console (F12).", en: 'Excel export failed — see the console (F12).' },
    // Classeur Excel (js/export.js) : par page, une feuille « tableau de bord » (une image par tuile, à sa place) et une feuille de données (un tableau Excel par tuile).
    'export.xlsx.subtitle': { fr: 'Exporté le {date} · {rows} {rows|ligne|lignes} de données', en: 'Exported on {date} · {rows} data {rows|row|rows}' },
    'export.xlsx.filters': { fr: '{n} {n|filtre actif appliqué|filtres actifs appliqués} aux chiffres', en: '{n} active {n|filter|filters} applied to the figures' },
    'export.xlsx.noImage': { fr: 'Visuel indisponible pour cette tuile : ses données sont dans la feuille de données.', en: 'Visual unavailable for this tile: its data is in the data sheet.' },
    'export.xlsx.noRows': { fr: 'Aucune donnée pour cette tuile avec les filtres actuels.', en: 'No data for this tile with the current filters.' },
    'export.xlsx.truncated': { fr: '… {n} {n|ligne de plus n’est pas exportée|lignes de plus ne sont pas exportées}', en: '… {n} more {n|row is|rows are} not exported' },
    'export.xlsx.cut': { fr: 'Feuille pleine : les tableaux suivants ne sont pas exportés.', en: 'Sheet full: the following tables are not exported.' },
    'export.xlsx.dataSuffix': { fr: 'données', en: 'data' },
    'export.xlsx.dataSheet': { fr: 'Données', en: 'Data' },
    'export.xlsx.toData': { fr: 'Données de cet onglet ›', en: 'Data for this tab ›' },
    'export.xlsx.toDashboard': { fr: '‹ Tableau de bord', en: '‹ Dashboard' },
    'export.xlsx.preparing': { fr: 'Préparation du classeur Excel…', en: 'Preparing the Excel workbook…' },
    // PDF et PPTX (js/pdf-export.js, js/pptx-export.js) : la page est photographiée telle qu'elle est dessinée (js/snapshot.js).
    'export.pdf.failed': { fr: "Échec de l'export PDF — voir la console (F12).", en: 'PDF export failed — see the console (F12).' },
    'export.header.filters': { fr: 'Filtres actifs', en: 'Active filters' },
    'export.pptx.failed': { fr: "Échec de l'export PPTX — voir la console (F12).", en: 'PPTX export failed — see the console (F12).' },
    'export.pptx.networkError': {
      fr: "Échec de l'export PPTX — PptxGenJS est chargé à la demande depuis cdn.jsdelivr.net (pas vendorisé dans ce dépôt, voir CLAUDE.md) : vérifiez votre connexion, ou qu'un pare-feu ne bloque pas ce site. Détail dans la console (F12).",
      en: 'PPTX export failed — PptxGenJS is loaded on demand from cdn.jsdelivr.net (not vendored in this repo, see CLAUDE.md): check your connection, or whether a firewall blocks that site. Details in the console (F12).',
    },

    // --- Panneau Réglages (logo/Crédits/licence GPL v3, PR #7 ; langue, remplace le bouton de
    // bandeau #lang-toggle depuis le 29/09/2026 — placement de référence Publipostage+) ---
    'settings.button': { fr: 'Réglages', en: 'Settings' },
    'settings.close': { fr: 'Fermer', en: 'Close' },
    'settings.language.title': { fr: 'Langue', en: 'Language' },
    'settings.language.fr': { fr: 'Français', en: 'French' },
    'settings.language.en': { fr: 'Anglais', en: 'English' },
    // --- Apparence de l'interface (js/appearance.js) : Thème et Couleurs, un choix personnel (même réglage que Publipostage+) ---
    'appearance.title': { fr: 'Apparence de l’interface', en: 'Interface appearance' },
    'appearance.hint': {
      fr: 'Votre choix, pour ce navigateur : il n’est pas enregistré avec le tableau de bord. Les graphiques gardent la palette du tableau de bord.',
      en: 'Your choice, for this browser: it is not saved with the dashboard. Charts keep the dashboard’s palette.'
    },
    'appearance.theme.title': { fr: 'Thème', en: 'Theme' },
    'appearance.theme.system': { fr: 'Automatique', en: 'Automatic' },
    'appearance.theme.light': { fr: 'Clair', en: 'Light' },
    'appearance.theme.dark': { fr: 'Sombre', en: 'Dark' },
    'appearance.theme.hint': {
      fr: '« Automatique » reprend le thème de Grist, à défaut celui de votre système.',
      en: '“Automatic” follows Grist’s theme, or your system’s when Grist doesn’t say.'
    },
    'appearance.palette.title': { fr: 'Couleurs', en: 'Colours' },
    'appearance.palette.factory': { fr: '{nom.marque}', en: '{nom.marque}' },
    // Marque blanche (`marque=0`, consigne GFS 038) : une clé `<clé>.blanche` REMPLACE la clé du même nom tant que la marque est retirée (voir translate).
    // Le choix garde sa valeur `factory` (une clé de stockage, jamais un nom lu) ; seul son nom devient « Par défaut ».
    'appearance.palette.factory.blanche': { fr: 'Par défaut', en: 'Default' },
    'appearance.palette.grist': { fr: 'Grist', en: 'Grist' },
    'appearance.palette.hint': {
      fr: '« {nom.marque} » garde nos couleurs. « Grist » suit votre instance de Grist au plus près : ses gris, son vert, l’angle de ses boutons et sa police.',
      en: '“{nom.marque}” keeps our colours. “Grist” follows your Grist instance as closely as possible: its greys, its green, its button corners and its font.'
    },
    'appearance.palette.hint.blanche': {
      fr: '« Par défaut » garde nos couleurs. « Grist » suit votre instance de Grist au plus près : ses gris, son vert, l’angle de ses boutons et sa police.',
      en: '“Default” keeps our colours. “Grist” follows your Grist instance as closely as possible: its greys, its green, its button corners and its font.'
    },
    'appearance.palette.lockGfs': {
      fr: 'Dans {nom.suite}, les couleurs sont celles de l’ambiance choisie dans {nom.gfs} : ce choix ne change rien tant qu’elle est posée.',
      en: 'Inside {nom.suite} the colours are those of the ambiance chosen in {nom.gfs}: this choice changes nothing while one is applied.'
    },
    'appearance.palette.lockStyle': {
      fr: 'Le style « {style} » des tuiles pose ses propres couleurs : ce choix ne change rien tant qu’il est actif. Repassez au style Standard pour suivre Grist.',
      en: 'The “{style}” tile style sets its own colours: this choice changes nothing while it is active. Go back to the Standard style to follow Grist.'
    },
    'appearance.unsaved': {
      fr: 'Ce choix s’applique, mais votre navigateur n’a pas pu le garder : il ne survivra pas au rechargement.',
      en: 'This choice applies, but your browser could not keep it: it will not survive a reload.'
    },
    // --- Style global des tuiles (js/styles.js, css/dash-styles.css) ---
    'style.title': { fr: 'Style des tuiles', en: 'Tile style' },
    'style.hint': {
      fr: 'Change l’apparence de toutes les tuiles de ce tableau de bord. Enregistré avec lui.',
      en: 'Changes the look of every tile in this dashboard. Saved with it.'
    },
    'style.standard.name': { fr: 'Standard', en: 'Standard' },
    'style.standard.desc': { fr: 'Le rendu d’origine du widget.', en: 'The widget’s original look.' },
    'style.fluid.name': { fr: 'Fluide', en: 'Fluid' },
    'style.fluid.desc': {
      fr: 'Cartes très arrondies, ombres douces, barres pastel avec leur valeur, peu d’axes.',
      en: 'Very rounded cards, soft shadows, pastel bars labelled with their value, few axes.'
    },
    'style.editorial.name': { fr: 'Éditorial', en: 'Editorial' },
    'style.editorial.desc': {
      fr: 'Sobre, façon rapport imprimé : fond papier, filet en tête de carte, titres à empattements.',
      en: 'Sober, like a printed report: paper background, a rule above each card, serif headings.'
    },
    'style.console.name': { fr: 'Console', en: 'Console' },
    'style.console.desc': {
      fr: 'Toujours sombre, filets fins, chiffres à chasse fixe, courbes qui luisent : façon console de supervision.',
      en: 'Always dark, thin rules, monospaced figures, glowing lines: like a monitoring console.'
    },
    'style.glass.name': { fr: 'Verre dépoli', en: 'Frosted glass' },
    'style.glass.desc': {
      fr: 'Fond dégradé, cartes en verre dépoli translucide, barres en dégradé : façon interfaces modernes.',
      en: 'Gradient backdrop, translucent frosted-glass cards, gradient bars: like modern app interfaces.'
    },
    'style.options.title': { fr: 'Options de la disposition « Grille »', en: 'Options for the “Grid” layout' },
    'style.option.hideBorders': { fr: 'Tuiles sans bordure apparente', en: 'Tiles without a visible border' },
    'style.option.hideBorders.desc': {
      fr: 'Plus de trait de contour : les tuiles se distinguent par leur fond et leur ombre.',
      en: 'No outline: tiles stand out through their background and shadow.'
    },
    'style.option.uniform': { fr: 'Tableau de bord uni', en: 'Uniform dashboard' },
    'style.option.uniform.desc': {
      fr: 'Une seule surface : les tuiles prennent le fond de la page, se touchent, sans ombre ni coins arrondis.',
      en: 'One single surface: tiles take the page background and touch each other, with no shadow or rounded corners.'
    },
    // --- Ouverture de cette vue de Grist (js/main.js:refreshOpeningOptions, js/widget-sections.js) ---
    'opening.title': { fr: 'Ouverture de cette vue', en: 'Opening of this view' },
    'opening.hint': {
      fr: 'Choisissez l’onglet du tableau de bord sur lequel cette vue de Grist s’ouvre, pour tous ceux qui y arrivent. C’est le widget qui l’enregistre dans le document : rien à enregistrer dans Grist.',
      en: 'Choose the dashboard tab this Grist view opens on, for everyone who arrives on it. The widget saves it in the document itself: nothing to save in Grist.'
    },
    'opening.status.none': {
      fr: 'Aucun onglet choisi : le widget s’ouvre sur le dernier onglet utilisé.',
      en: 'No tab chosen: the widget opens on the last tab used.'
    },
    'opening.status.set': {
      fr: 'Cette vue s’ouvre sur l’onglet « {page} » (table {table}).',
      en: 'This view opens on the tab “{page}” (table {table}).'
    },
    'opening.status.stale': {
      fr: 'L’onglet choisi (« {page} », table {table}) n’existe plus : le widget s’ouvre sur le dernier onglet utilisé.',
      en: 'The chosen tab (“{page}”, table {table}) no longer exists: the widget opens on the last tab used.'
    },
    'opening.setGeneric': { fr: 'Ouvrir cette vue sur l’onglet actuel', en: 'Open this view on the current tab' },
    'opening.set': { fr: 'Ouvrir cette vue sur « {page} »', en: 'Open this view on “{page}”' },
    'opening.clear': { fr: 'Retirer', en: 'Remove' },
    'opening.working': { fr: 'Recherche de cette vue dans le document…', en: 'Looking for this view in the document…' },
    'opening.done.set': {
      fr: 'C’est enregistré : cette vue s’ouvrira sur « {page} » pour tout le monde.',
      en: 'Saved: this view will open on “{page}” for everyone.'
    },
    'opening.done.clear': {
      fr: 'C’est retiré : cette vue s’ouvre de nouveau sur le dernier onglet utilisé.',
      en: 'Removed: this view opens on the last tab used again.'
    },
    'opening.error.unsupported': { fr: 'Cette fonction n’est disponible que dans Grist.', en: 'This feature is only available inside Grist.' },
    'opening.error.noSection': {
      fr: 'Impossible de retrouver cette vue dans le document (le widget est-il ouvert par l’adresse que Grist connaît ?). Rien n’a été changé.',
      en: 'This view could not be found in the document (is the widget opened from the address Grist knows?). Nothing was changed.'
    },
    'opening.error.tooMany': {
      fr: 'Trop de vues du document utilisent ce widget pour retrouver celle-ci. Rien n’a été changé.',
      en: 'Too many views in the document use this widget to find this one. Nothing was changed.'
    },
    'opening.error.noMatch': {
      fr: 'Grist n’a pas confirmé à temps qu’il s’agissait de cette vue. Rien n’a été changé.',
      en: 'Grist did not confirm in time that this was the view. Nothing was changed.'
    },
    'opening.error.denied': {
      fr: 'Grist n’a pas autorisé la modification (il faut pouvoir modifier la structure du document). Rien n’a été changé.',
      en: 'Grist did not allow the change (you need to be able to edit the document structure). Nothing was changed.'
    },
    'opening.error.invalid': {
      fr: 'Les réglages enregistrés de cette vue sont illisibles. Rien n’a été changé.',
      en: 'The saved settings of this view are unreadable. Nothing was changed.'
    },
    'opening.marker': { fr: 'Onglet d’ouverture de cette vue', en: 'Opening tab of this view' },
    'opening.marker.aria': { fr: '{page}, onglet d’ouverture de cette vue', en: '{page}, opening tab of this view' },
    // --- Agencement d'une page (js/layouts.js, css/layouts.css) ---
    'layout.title': { fr: 'Disposition de l’onglet', en: 'Tab layout' },
    'layout.hint': {
      fr: 'Où se posent les tuiles de « {page} ». Chaque onglet a la sienne, enregistrée avec lui. Sur une zone étroite, la grille reprend.',
      en: 'Where the tiles of “{page}” are placed. Each tab has its own, saved with it. On a narrow area the grid takes over.'
    },
    'layout.grid.name': { fr: 'Grille', en: 'Grid' },
    'layout.grid.desc': { fr: 'Des cartes de même taille côte à côte : le rendu d’origine.', en: 'Equal cards side by side: the original layout.' },
    'layout.report.name': { fr: 'Rapport', en: 'Report' },
    'layout.report.desc': {
      fr: 'Sans cartes : les chiffres en tête, deux graphiques par ligne, un filet fin au-dessus de chaque bloc.',
      en: 'No cards: figures first, two charts per row, a thin rule above each block.'
    },
    'layout.board.name': { fr: 'Planche', en: 'Board' },
    'layout.board.desc': {
      fr: 'Une seule surface arrondie, un bandeau de chiffres teinté, des filets entre les cellules.',
      en: 'One rounded surface, a tinted band of figures, rules between the cells.'
    },
    'layout.spotlight.name': { fr: 'Vedette', en: 'Spotlight' },
    'layout.spotlight.desc': {
      fr: 'Les chiffres en tête, un grand graphique en vedette (le premier en barres ou en courbe), le reste autour.',
      en: 'Figures first, one large lead chart (the first bar or line chart), the rest around it.'
    },
    'layout.rail.name': { fr: 'Rail', en: 'Rail' },
    'layout.rail.desc': {
      fr: 'Une colonne de chiffres et de jauges à gauche, les graphiques à droite.',
      en: 'A column of figures and gauges on the left, the charts on the right.'
    },
    'settings.credits.title': { fr: 'Crédits', en: 'Credits' },
    'settings.credits.author': { fr: 'Auteur', en: 'Author' },
    'settings.credits.website': { fr: 'Site', en: 'Website' },
    'settings.credits.license': { fr: 'Licence', en: 'License' },
    'settings.credits.bio': { fr: 'Bio', en: 'Bio' },
    'settings.credits.bioText': {
      fr: '{nom.marque} conçoit des widgets libres pour Grist. Dashboard BI en est un : croiser vos données Grist dans des tableaux de bord multi-tuiles avec cross-filtering et drill-down, directement dans Grist.',
      en: '{nom.marque} builds free and open-source widgets for Grist. Dashboard BI is one of them: cross-reference your Grist data in multi-tile dashboards with cross-filtering and drill-down, directly inside Grist.',
    },

    // --- Filtres avancés ---
    'filters.advanced.label': { fr: 'Colonne', en: 'Column' },
    'filters.range.label': { fr: 'Plage', en: 'Range' },
    'filters.min.placeholder': { fr: 'Min', en: 'Min' },
    'filters.max.placeholder': { fr: 'Max', en: 'Max' },
    'filters.min.aria': { fr: 'Valeur minimale', en: 'Minimum value' },
    'filters.max.aria': { fr: 'Valeur maximale', en: 'Maximum value' },
    'filters.dateStart.aria': { fr: 'Date de début', en: 'Start date' },
    'filters.dateEnd.aria': { fr: 'Date de fin', en: 'End date' },
    'filters.mode.label': { fr: 'Mode', en: 'Mode' },
    'filters.mode.dateRange': { fr: 'Plage de dates', en: 'Date range' },
    'filters.mode.relativeDate': { fr: 'Période relative', en: 'Relative period' },
    'filters.dateRange.label': { fr: 'Du / au', en: 'From / to' },
    'filters.relative.label': { fr: 'Période', en: 'Period' },
    'filters.relative.last7d': { fr: '7 derniers jours', en: 'Last 7 days' },
    'filters.relative.last30d': { fr: '30 derniers jours', en: 'Last 30 days' },
    'filters.relative.thisMonth': { fr: 'Ce mois-ci', en: 'This month' },
    'filters.relative.thisYear': { fr: 'Cette année', en: 'This year' },
    'filters.relative.last12m': { fr: '12 derniers mois', en: 'Last 12 months' },
    'filters.text.label': { fr: 'Recherche', en: 'Search' },
    'filters.text.placeholder': { fr: 'contient…', en: 'contains…' },
    'filters.apply': { fr: 'Ajouter le filtre', en: 'Add filter' },
    'filters.remove.aria': { fr: 'Retirer ce filtre', en: 'Remove this filter' },
    'filters.emptyRange': { fr: '(plage vide)', en: '(empty range)' },
    'filters.rangeExclusive': { fr: '{column} : de {min} à moins de {max}', en: '{column}: {min} to under {max}' },
    'filters.contains': { fr: 'contient', en: 'contains' },
    'filters.minBoundRequired': { fr: 'Renseignez au moins une borne (Min ou Max).', en: 'Enter at least one bound (Min or Max).' },
    'filters.maxGteMin': { fr: 'Max doit être supérieur ou égal à Min.', en: 'Max must be greater than or equal to Min.' },
    'filters.dateBoundRequired': { fr: 'Renseignez au moins une date (Du ou au).', en: 'Enter at least one date (From or to).' },
    'filters.endAfterStart': { fr: 'La date de fin doit être postérieure à la date de début.', en: 'The end date must be after the start date.' },
    'filters.textRequired': { fr: 'Saisissez un texte à rechercher.', en: 'Enter text to search for.' },

    // --- Bandeau d'avertissement ECharts ---
    'warning.echarts': {
      fr: "La bibliothèque de graphiques (ECharts, <code>js/vendor/echarts/echarts.min.js</code>) n'a pas pu être chargée : les cartes KPI fonctionnent, mais les tuiles barres/camembert resteront vides. Ouvrez la console du navigateur (F12 → Console / Réseau) pour voir pourquoi.",
      en: 'The charting library (ECharts, <code>js/vendor/echarts/echarts.min.js</code>) could not be loaded: KPI cards still work, but bar/pie tiles will stay empty. Open the browser console (F12 → Console / Network) to see why.',
    },

    // --- Bandeau d'avertissement : rapport partagé en lecture seule (consigne GFS 012) ---
    'warning.sharedReadOnly': {
      fr: "Ce rapport vous est partagé en lecture seule : Grist refuse d'enregistrer vos modifications. Demandez l'accès en écriture à son propriétaire, ou travaillez sur une copie.",
      en: 'This report is shared with you as read-only: Grist is refusing to save your changes. Ask its owner for write access, or work on a copy.',
    },

    // --- Toujours enregistré (consigne GFS 036, règle 16) : écriture refusée, réessayée, et fermeture ---
    'save.error.banner': {
      fr: "Non enregistré : Grist n'a pas accepté vos dernières modifications. L'application réessaie ; tant que cette page reste ouverte, rien n'est perdu.",
      en: 'Not saved: Grist did not accept your latest changes. The app keeps trying; as long as this page stays open, nothing is lost.',
    },
    'save.close.title': {
      fr: 'Modifications non enregistrées',
      en: 'Unsaved changes',
    },
    'save.close.message': {
      fr: "Grist a refusé d'enregistrer vos dernières modifications. Rester pour réessayer, ou abandonner ces modifications et quitter ?",
      en: 'Grist refused to save your latest changes. Stay to try again, or discard these changes and leave?',
    },
    'save.close.abandon': {
      fr: 'Abandonner',
      en: 'Discard',
    },
    'save.close.stay': {
      fr: 'Rester',
      en: 'Stay',
    },

    // --- Formulaire d'ajout/édition de tuile ---
    'tileForm.type.label': { fr: 'Type', en: 'Type' },
    'tileForm.type.bar': { fr: 'Barres', en: 'Bars' },
    'tileForm.type.pie': { fr: 'Camembert', en: 'Pie chart' },
    'tileForm.type.treemap': { fr: 'Treemap', en: 'Treemap' },
    'tileForm.type.sunburst': { fr: 'Soleil (anneaux hiérarchiques)', en: 'Sunburst (hierarchical rings)' },
    'tileForm.type.funnel': { fr: 'Entonnoir', en: 'Funnel' },
    'tileForm.type.scatter': { fr: 'Nuage de points / bulles', en: 'Scatter / bubble chart' },
    'tileForm.type.kpi': { fr: 'Carte KPI', en: 'KPI card' },
    'tileForm.type.gauge': { fr: 'Jauge', en: 'Gauge' },
    'tileForm.type.text': { fr: 'Texte et image', en: 'Text and image' },
    'tileForm.type.table': { fr: 'Table', en: 'Table' },
    'tileForm.type.progress': { fr: 'Progression', en: 'Progress' },
    'tileForm.target.label': { fr: 'Objectif (valeur)', en: 'Target (value)' },
    'tileForm.targetColumn.label': { fr: 'Objectif (colonne, facultatif)', en: 'Target (column, optional)' },
    'tileForm.targetColumn.labelBars': { fr: 'Colonne d’objectifs', en: 'Target column' },
    'tileForm.targetColumn.hintBars': { fr: 'Un trait par catégorie : l’objectif de chaque catégorie, agrégé comme choisi ci-dessous. Il suit les filtres et le détail (drill-down).', en: 'One tick per category: each category’s target, aggregated as chosen below. It follows the filters and the drill-down.' },
    'tileForm.colorTarget.label': { fr: 'Colorer les barres selon l’objectif', en: 'Color the bars by target' },
    'tileForm.colorTarget.hint': { fr: 'Vert, orange ou rouge selon la part de l’objectif atteinte (mêmes seuils que la carte chiffre clé). La couleur n’est jamais seule : l’infobulle donne le réel, l’objectif et le pourcentage.', en: 'Green, orange or red according to the share of the target reached (same thresholds as the KPI card). Color is never alone: the tooltip gives the actual value, the target and the percentage.' },
    'tileForm.target.hint': { fr: 'Une colonne d’objectifs prend le pas sur la valeur saisie et suit les filtres ; la valeur saisie, elle, reste la même quels que soient les filtres.', en: 'A target column takes precedence over the typed value and follows the filters; the typed value stays the same whatever the filters.' },
    'tileForm.targetAgg.label': { fr: 'Agrégation de l’objectif', en: 'Target aggregation' },
    'tileForm.targetAgg.same': { fr: 'Comme la mesure', en: 'Same as the measure' },
    'tileForm.targetAgg.hint': { fr: 'Un objectif recopié sur chaque ligne (une cible par région répétée sur chaque vente) : choisissez Max ou Moyenne, sinon il est additionné autant de fois. Une seule ligne par catégorie : Somme.', en: 'A target copied onto every row (one target per region repeated on every sale): choose Max or Average, otherwise it is added up once per row. One row per category: Sum.' },
    'tileForm.targetDir.label': { fr: 'Sens de l’objectif', en: 'Target direction' },
    'tileForm.targetDir.atLeast': { fr: 'Atteindre ou dépasser', en: 'Reach or exceed' },
    'tileForm.targetDir.atMost': { fr: 'Ne pas dépasser', en: 'Stay under' },
    'tileForm.targetDir.hint': { fr: '« Ne pas dépasser » convient à un coût, un délai, un taux d’absence : la couleur s’inverse (vert tant que la limite est respectée).', en: '“Stay under” suits a cost, a lead time, an absence rate: the colour is reversed (green while the limit is respected).' },
    'tileForm.goodPct.label': { fr: 'Vert à partir de (% de l’objectif)', en: 'Green from (% of target)' },
    'tileForm.warnPct.label': { fr: 'Orange à partir de (% de l’objectif)', en: 'Orange from (% of target)' },
    'tileForm.goodPctMax.label': { fr: 'Vert jusqu’à (% de l’objectif)', en: 'Green up to (% of target)' },
    'tileForm.warnPctMax.label': { fr: 'Orange jusqu’à (% de l’objectif)', en: 'Orange up to (% of target)' },
    'tileForm.sparkline.label': { fr: 'Tracer la courbe de la tendance', en: 'Draw the trend line' },
    'tileForm.columns.label': { fr: 'Colonnes à afficher', en: 'Columns to show' },
    'tileForm.columns.hint': { fr: 'Cochez les colonnes ; les flèches changent leur ordre.', en: 'Tick the columns; the arrows change their order.' },
    'tileForm.columns.up': { fr: 'Monter {column}', en: 'Move {column} up' },
    'tileForm.columns.down': { fr: 'Descendre {column}', en: 'Move {column} down' },
    'tileForm.text.label': { fr: 'Texte', en: 'Text' },
    'tileForm.text.hint': { fr: 'Une ligne vide sépare les paragraphes. « # » pour un titre, « - » pour une liste, **gras**. Le HTML n’est pas interprété.', en: 'A blank line separates paragraphs. “# ” for a heading, “- ” for a list, **bold**. HTML is not interpreted.' },
    'tileForm.image.column.label': { fr: 'Image (colonne de pièces jointes)', en: 'Image (attachments column)' },
    'tileForm.image.column.hint': { fr: 'L’image est la première pièce jointe de type image des lignes affichées : un filtre posé ailleurs la change. Une table d’une seule ligne donne une image fixe.', en: 'The image is the first image attachment of the rows shown: a filter set elsewhere changes it. A one-row table gives a fixed image.' },
    'tileForm.image.column.none': { fr: 'Aucune colonne de pièces jointes dans la table de travail.', en: 'There is no attachments column in the working table.' },
    'tileForm.image.pos.label': { fr: 'Place de l’image', en: 'Image position' },
    'tileForm.image.pos.above': { fr: 'Au-dessus du texte', en: 'Above the text' },
    'tileForm.image.pos.below': { fr: 'Sous le texte', en: 'Below the text' },
    'tileForm.image.pos.left': { fr: 'À gauche du texte', en: 'Left of the text' },
    'tileForm.image.pos.right': { fr: 'À droite du texte', en: 'Right of the text' },
    'tileForm.image.fit.label': { fr: 'Cadrage', en: 'Fit' },
    'tileForm.image.fit.contain': { fr: 'Image entière', en: 'Whole image' },
    'tileForm.image.fit.cover': { fr: 'Remplir la zone (les bords sont rognés)', en: 'Fill the area (edges are cropped)' },
    'tileForm.image.alt.label': { fr: 'Description de l’image (facultatif)', en: 'Image description (optional)' },
    'tileForm.image.alt.hint': { fr: 'Lue par un lecteur d’écran. Sans description, c’est le nom du fichier.', en: 'Read by screen readers. Without a description, the file name is used.' },
    'tileForm.type.pivot': { fr: 'Tableau croisé', en: 'Pivot table' },
    'tileForm.type.waterfall': { fr: 'Cascade (waterfall)', en: 'Waterfall' },
    'tileForm.type.radar': { fr: 'Radar', en: 'Radar' },
    'tileForm.type.wordcloud': { fr: 'Nuage de mots', en: 'Word cloud' },
    'tileForm.dimension.label': { fr: 'Dimension', en: 'Dimension' },
    'tileForm.dimension.labelDate': { fr: 'Colonne de dates (une case = un jour)', en: 'Date column (one cell = one day)' },
    'tileForm.error.calendarNotDate': { fr: 'Cette colonne ne contient pas de dates (format AAAA-MM-JJ) : choisissez une colonne Date.', en: 'This column has no dates (YYYY-MM-DD format): choose a Date column.' },
    'chart.calendar.empty': { fr: 'Aucun jour avec une valeur : choisissez une colonne de dates.', en: 'No day with a value: choose a date column.' },
    'chart.calendar.dayNames': { fr: 'D,L,M,M,J,V,S', en: 'S,M,T,W,T,F,S' },
    'chart.calendar.monthNames': { fr: 'janv.,févr.,mars,avr.,mai,juin,juil.,août,sept.,oct.,nov.,déc.', en: 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec' },
    'tileForm.type.gantt': { fr: 'Gantt (planning de tâches)', en: 'Gantt (task schedule)' },
    'tileForm.dimension.labelTask': { fr: 'Tâche (libellé de la ligne)', en: 'Task (row label)' },
    'tileForm.dimension.labelRing': { fr: 'Anneau central (1er niveau)', en: 'Central ring (1st level)' },
    'tileForm.startColumn.label': { fr: 'Début (colonne de dates)', en: 'Start (date column)' },
    'tileForm.endColumn.label': { fr: 'Fin (colonne de dates)', en: 'End (date column)' },
    'tileForm.series.labelStatus': { fr: 'Couleur (statut, facultatif)', en: 'Colour (status, optional)' },
    'tileForm.error.ganttStartRequired': { fr: 'Choisissez la colonne de début des tâches.', en: 'Choose the tasks’ start column.' },
    'tileForm.error.ganttEndRequired': { fr: 'Choisissez la colonne de fin des tâches.', en: 'Choose the tasks’ end column.' },
    'tileTitle.gantt': { fr: 'Planning ({dimension})', en: 'Schedule ({dimension})' },
    'chart.gantt.empty': { fr: 'Aucune tâche à dessiner : choisissez une colonne de début et une colonne de fin (dates).', en: 'No task to draw: choose a start and an end date column.' },
    'chart.gantt.row': { fr: '{label} : du {start} au {end} ({days} {days|jour|jours})', en: '{label}: {start} to {end} ({days} {days|day|days})' },
    'chart.gantt.today': { fr: 'Aujourd’hui', en: 'Today' },
    'chart.gantt.hidden': { fr: '{shown} premières tâches sur {total} ({hidden} de plus restent dans l’export).', en: 'First {shown} of {total} tasks ({hidden} more stay in the export).' },
    'chart.gantt.ignored': { fr: '{n} {n|ligne ignorée|lignes ignorées} (début ou fin absent, ou fin avant le début).', en: '{n} {n|row|rows} skipped (missing start or end, or end before start).' },
    'advice.use.gantt': { fr: 'Voir quand chaque tâche commence et finit, et ce qui se chevauche : une barre par tâche sur une frise du temps.', en: 'See when each task starts and ends, and what overlaps: one bar per task on a timeline.' },
    'advice.fit.noTwoDates': { fr: 'Il faut deux colonnes de dates (début et fin) : un Gantt n’aurait aucune barre à dessiner.', en: 'This needs two date columns (start and end): a Gantt would have no bar to draw.' },
    'advice.gantt.noTask': { fr: 'Aucune ligne n’a de dates valides dans « {start} » et « {end} » (format AAAA-MM-JJ, fin après le début) : aucune barre ne peut être dessinée.', en: 'No row has valid dates in “{start}” and “{end}” (YYYY-MM-DD format, end after start): no bar can be drawn.' },
    'advice.gantt.manyStatuses': { fr: '{n} statuts pour {max} couleurs : certains partagent la même couleur. Regroupez les statuts ou filtrez.', en: '{n} statuses for {max} colours: some share a colour. Group the statuses or filter.' },
    'advice.gantt.ignored': { fr: '{n} {n|ligne n’est pas dessinée|lignes ne sont pas dessinées} (début ou fin absent, ou fin avant le début) ; elles restent hors de l’export.', en: '{n} {n|row is|rows are} not drawn (missing start or end, or end before start); they stay out of the export.' },
    'advice.gantt.truncated': { fr: 'Seules les {max} premières tâches sont dessinées ({hidden} de plus restent dans l’export). Filtrez une période ou un statut pour voir le reste.', en: 'Only the first {max} tasks are drawn ({hidden} more stay in the export). Filter a period or a status to see the rest.' },
    'advice.use.calendar': { fr: 'Voir quels jours sont chargés ou creux : une case par jour, la couleur suit la valeur.', en: 'See which days are busy or quiet: one cell per day, colour follows the value.' },
    'advice.fit.noDate': { fr: 'Aucune colonne de dates dans ce tableau : un calendrier n’aurait aucune case à dessiner.', en: 'No date column in this table: a calendar would have no cell to draw.' },
    'advice.calendar.notDate': { fr: 'La colonne « {dimension} » ne contient aucune date valide (format AAAA-MM-JJ) : aucune case ne peut être dessinée.', en: 'The “{dimension}” column has no valid date (YYYY-MM-DD format): no cell can be drawn.' },
    'advice.calendar.fewDays': { fr: 'Seulement {n} jours avec une valeur : un calendrier a besoin d’au moins une semaine pour dire quelque chose.', en: 'Only {n} days with a value: a calendar needs at least a week to say anything.' },
    'advice.calendar.truncated': { fr: 'Seuls les {days} derniers jours sont dessinés ({hidden} plus anciens restent dans l’export). Filtrez une période pour voir le reste.', en: 'Only the last {days} days are drawn ({hidden} older ones stay in the export). Filter a period to see the rest.' },
    'tileForm.dimension.labelRows': { fr: 'Dimension (lignes)', en: 'Dimension (rows)' },
    'tileForm.columnDimension.label': { fr: 'Dimension (colonnes)', en: 'Dimension (columns)' },
    'tileForm.dimension.labelSource': { fr: 'Source (départ du flux)', en: 'Source (where the flow starts)' },
    'tileForm.columnDimension.labelTarget': { fr: 'Cible (arrivée du flux)', en: 'Target (where the flow ends)' },
    'tileForm.error.sankeyTargetRequired': { fr: 'Choisissez la colonne cible des flux.', en: 'Choose the flows’ target column.' },
    'tileForm.error.sunburstAdditive': { fr: 'Un soleil additionne ses parts : choisissez Somme ou Comptage (une moyenne, un minimum ou un maximum n’a pas pour valeur la somme de ses sous-parts).', en: 'A sunburst adds up its parts: choose Sum or Count (an average, a minimum or a maximum is not the sum of its sub-parts).' },
    'tileForm.error.sunburstTooManyRings': { fr: 'Un soleil montre au plus 4 anneaux : l’anneau central et 3 niveaux.', en: 'A sunburst shows at most 4 rings: the central one and 3 levels.' },
    'tileForm.alert.sankeyDimsDiffer': { fr: 'La source et la cible doivent être deux colonnes différentes.', en: 'The source and the target must be two different columns.' },
    'tileForm.radarMode.label': { fr: 'Axes du radar', en: 'Radar axes' },
    'tileForm.radarMode.dimension': { fr: 'Une colonne catégorielle (classique)', en: 'A single categorical column (classic)' },
    'tileForm.radarMode.columns': { fr: 'Plusieurs colonnes numériques (compétences)', en: 'Several numeric columns (skills)' },
    'tileForm.radarAxes.label': { fr: 'Axes (colonnes numériques)', en: 'Axes (numeric columns)' },
    'tileForm.radarAxes.addAxis': { fr: '+ Axe', en: '+ Axis' },
    'tileForm.radarEntity.columnLabel': { fr: 'Comparer une valeur (colonne)', en: 'Compare a value (column)' },
    'tileForm.radarEntity.valueLabel': { fr: 'Valeur à comparer', en: 'Value to compare' },
    'tileForm.radarEntity.compareAverage': { fr: 'Comparer aussi à la moyenne du groupe filtré', en: 'Also compare to the filtered group average' },
    'tileForm.wordCloudSplit.label': { fr: 'Découper chaque cellule en plusieurs mots (ex. mots-clés séparés par des virgules)', en: 'Split each cell into several words (e.g. comma-separated keywords)' },
    'tileForm.suggestDateHierarchy': { fr: 'Détailler par Année/Trimestre/Mois/Jour', en: 'Break down by Year/Quarter/Month/Day' },
    'tileForm.drill.label': { fr: 'Drill-down', en: 'Drill-down' },
    'tileForm.drill.labelRings': { fr: 'Anneaux suivants (du centre vers l’extérieur)', en: 'Next rings (from the centre outwards)' },
    'tileForm.drill.addLevel': { fr: '+ Niveau', en: '+ Level' },
    'tileForm.drill.crossFilter': { fr: 'Filtrer aussi les autres cartes en détaillant', en: 'Also filter other tiles when drilling down' },
    'tileForm.measure.label': { fr: 'Mesure', en: 'Measure' },
    'tileForm.measureSize.label': { fr: 'Taille des bulles (facultatif)', en: 'Bubble size (optional)' },
    'tileForm.aggSize.label': { fr: 'Agrégat de la taille', en: 'Size aggregate' },
    'tileForm.series.labelColor': { fr: 'Couleur (une par valeur, facultatif)', en: 'Colour (one per value, optional)' },
    'chart.bubble.size': { fr: 'taille', en: 'size' },
    'advice.bubble.sizeSign': { fr: '{n} valeurs de taille nulles ou négatives : une bulle ne peut pas avoir une aire négative, elles ne sont pas dessinées.', en: '{n} zero or negative size values: a bubble cannot have a negative area, so they are not drawn.' },
    'advice.bubble.tooManyColors': { fr: '{n} couleurs : au-delà de {max}, les couleurs se répètent et la légende devient illisible. Filtrez ou choisissez une colonne à moins de valeurs.', en: '{n} colours: beyond {max}, colours repeat and the legend becomes unreadable. Filter, or choose a column with fewer values.' },
    'advice.bubble.sameAsDimension': { fr: 'La colonne de couleur est la même que celle des points : chaque bulle aurait sa couleur, sans rien dire de plus.', en: 'The colour column is the same as the points’ column: every bubble would get its own colour, saying nothing more.' },
    'tileForm.measure.labelX': { fr: 'Mesure X', en: 'Measure X' },
    'tileForm.measure.labelBars': { fr: 'Mesure des barres', en: 'Bar measure' },
    'tileForm.measure.labelHistogram': { fr: 'Colonne numérique', en: 'Numeric column' },
    'tileForm.bins.label': { fr: 'Nombre de classes', en: 'Number of classes' },
    'tileForm.bins.placeholder': { fr: 'Automatique', en: 'Automatic' },
    'tileForm.bins.hint': { fr: 'Vide = automatique. Indicatif : les bornes sont arrondies à des valeurs simples (2, 5, 10…).', en: 'Empty = automatic. Approximate: the bounds are rounded to simple values (2, 5, 10…).' },
    'tileForm.threshold.label': { fr: 'Seuil (ligne verticale)', en: 'Threshold (vertical line)' },
    'tileForm.threshold.placeholder': { fr: 'Aucun', en: 'None' },
    'tileForm.threshold.hint': { fr: 'Facultatif : trace un trait pointillé à cette valeur (une norme, un seuil de qualité) et l’écrit au bout. Il doit tomber dans les valeurs de la colonne.', en: 'Optional: draws a dashed line at this value (a standard, a quality threshold) and labels it. It must fall within the column’s values.' },
    'tileForm.measureY.labelLine': { fr: 'Mesure de la courbe (2e axe)', en: 'Line measure (2nd axis)' },
    'tileForm.aggY.label': { fr: 'Agrégat de la courbe', en: 'Line aggregate' },
    'tileForm.comboMode.label': { fr: 'Courbe', en: 'Line' },
    'tileForm.comboMode.measure': { fr: 'Une autre mesure (2e axe)', en: 'Another measure (2nd axis)' },
    'tileForm.comboMode.pareto': { fr: 'Pareto : part cumulée en %', en: 'Pareto: cumulative share in %' },
    'tileForm.measureY.label': { fr: 'Mesure Y', en: 'Measure Y' },
    'tileForm.agg.label': { fr: 'Agrégat', en: 'Aggregate' },
    'tileForm.agg.labelBars': { fr: 'Agrégat des barres', en: 'Bar aggregate' },
    'tileForm.agg.sum': { fr: 'Somme', en: 'Sum' },
    'tileForm.agg.avg': { fr: 'Moyenne', en: 'Average' },
    'tileForm.agg.count': { fr: 'Comptage', en: 'Count' },
    'tileForm.agg.min': { fr: 'Min', en: 'Min' },
    'tileForm.agg.max': { fr: 'Max', en: 'Max' },
    'tileForm.gaugeMin.label': { fr: 'Min', en: 'Min' },
    'tileForm.gaugeMax.label': { fr: 'Max', en: 'Max' },
    'tileForm.measureMode.label': { fr: 'Mode', en: 'Mode' },
    'tileForm.measureMode.brut': { fr: 'Brut', en: 'Raw' },
    'tileForm.measureMode.cumulative': { fr: 'Cumul', en: 'Cumulative' },
    'tileForm.measureMode.ytd': { fr: 'Cumul annuel (YTD)', en: 'Year-to-date (YTD)' },
    'tileForm.measureMode.yoy': { fr: 'Comparaison N-1', en: 'Year-over-year' },
    'tileForm.dateColumn.label': { fr: 'Colonne date', en: 'Date column' },
    'tileForm.trend.label': { fr: 'Tendance vs', en: 'Trend vs' },
    'tileForm.submit.add': { fr: 'Ajouter la visualisation', en: 'Add visualization' },
    'tileForm.submit.edit': { fr: 'Enregistrer', en: 'Save' },
    'tileForm.cancel': { fr: 'Annuler', en: 'Cancel' },
    'tileForm.none.m': { fr: '(aucun)', en: '(none)' },
    'tileForm.none.f': { fr: '(aucune)', en: '(none)' },
    'tileForm.alert.dateColumnRequired': { fr: 'Choisissez une colonne date pour ce mode de calcul.', en: 'Choose a date column for this calculation mode.' },
    'tileForm.alert.pivotDimsDiffer': {
      fr: 'Les dimensions lignes et colonnes du tableau croisé doivent être différentes.',
      en: 'The pivot table’s row and column dimensions must be different.',
    },
    'tileForm.alert.gaugeMinMax': {
      fr: 'Les valeurs Min/Max de la jauge doivent être des nombres valides, avec Max > Min.',
      en: 'The gauge’s Min/Max values must be valid numbers, with Max > Min.',
    },
    'tileForm.alert.drillDuplicate': {
      fr: 'Une même colonne ne peut pas apparaître deux fois dans le drill-down, ni reprendre la dimension racine.',
      en: 'The same column cannot appear twice in the drill-down, nor repeat the root dimension.',
    },
    'tileForm.alert.radarAxesDuplicate': {
      fr: 'Une même colonne ne peut pas apparaître deux fois parmi les axes du radar.',
      en: 'The same column cannot appear twice among the radar axes.',
    },
  };
});
