// Les textes du panneau de création, en français et en anglais ensemble. Une instance de traduction à lui : la langue vient de l'hôte (`definir({ langue })`), jamais d'un réglage du module.
// Les noms de champ et de valeur sont lus par `libelle` : `champ.<type>.<id>` d'abord (un champ qui se dit autrement pour un type), puis `champ.<id>`.
import { createI18n } from './lien-kit.js';

const FORMES = {
  bar: ['Barres', 'Bars', 'Compare des valeurs entre catégories.', 'Compare values across categories.'],
  line: ['Courbe ou aire', 'Line or area', 'Suit une valeur dans le temps ou sur un axe ordonné.', 'Follows a value over time or along an ordered axis.'],
  pie: ['Camembert ou anneau', 'Pie or donut', 'Montre la part de chaque catégorie dans le total.', 'Shows each category\'s share of the total.'],
  scatter: ['Nuage de points ou bulles', 'Scatter or bubbles', 'Met deux mesures face à face, avec une taille et une couleur en option.', 'Puts two measures side by side, with optional size and colour.'],
  combo: ['Barres + courbe', 'Bars + line', 'Deux mesures sur deux axes, ou la concentration d\'un Pareto.', 'Two measures on two axes, or the concentration of a Pareto chart.'],
  funnel: ['Entonnoir', 'Funnel', 'Des étapes qui se rétrécissent.', 'Steps that narrow down.'],
  waterfall: ['Cascade', 'Waterfall', 'Ce qui fait passer d\'un total à un autre : hausses et baisses.', 'What takes you from one total to another: rises and falls.'],
  histogram: ['Histogramme', 'Histogram', 'La répartition des valeurs d\'une colonne en classes.', 'How the values of a column spread over classes.'],
  radar: ['Radar', 'Radar', 'Compare plusieurs mesures sur des axes en étoile.', 'Compares several measures on star-shaped axes.'],
};
const CHAMPS = {
  'dimension': ['Catégories', 'Categories'], 'aggFn': ['Calcul', 'Calculation'], 'measure': ['Mesure', 'Measure'], 'seriesColumn': ['Une série par…', 'One series per…'],
  'horizontal': ['Barres horizontales', 'Horizontal bars'], 'stacked': ['Empiler les séries', 'Stack the series'], 'areaFill': ['Remplir sous la courbe (aire)', 'Fill under the line (area)'],
  'lineShape': ['Forme de la courbe', 'Line shape'], 'sortMode': ['Tri', 'Sort'], 'palette': ['Palette', 'Palette'], 'title': ['Titre', 'Title'],
  'donut': ['En anneau', 'As a donut'], 'showPct': ['Afficher les parts en %', 'Show shares in %'], 'measureY': ['Mesure en Y', 'Y measure'],
  'measureSize': ['Taille des bulles (facultatif)', 'Bubble size (optional)'], 'aggFnSize': ['Calcul de la taille', 'Size calculation'], 'aggFnY': ['Calcul de la courbe', 'Line calculation'],
  'comboMode': ['La courbe montre', 'The line shows'], 'total': ['Ajouter une marche « Total »', 'Add a "Total" step'], 'bins': ['Nombre de classes (automatique si vide)', 'Number of classes (automatic if empty)'],
  'radarAxisMode': ['Axes du radar', 'Radar axes'], 'radarAxes': ['Colonnes numériques (3 au moins)', 'Numeric columns (at least 3)'],
  'radarEntityColumn': ['Comparer une valeur : colonne (facultatif)', 'Compare one value: column (optional)'], 'radarEntityValue': ['Valeur à comparer', 'Value to compare'],
  'radarCompareAverage': ['Comparer aussi à la moyenne du groupe', 'Also compare to the group average'],
  'stackPercent': ['Empilé à 100 %', 'Stacked to 100 %'], 'valueLabels': ['Étiquettes de valeur', 'Value labels'], 'varyColors': ['Une couleur par barre', 'One color per bar'],
  // Des réglages qu'une visualisation déjà enregistrée peut porter et que le panneau ne propose pas (le module les refuse ou ne les dessine pas encore) : ils se disent quand même.
  'smallMultiples': ['Petits multiples', 'Small multiples'], 'refLine': ['Ligne de repère', 'Reference line'], 'refValue': ['Valeur du repère', 'Reference value'],
  'measures': ['Plusieurs mesures', 'Several measures'], 'colors': ['Couleurs libres', 'Free colors'],
  'colorByTarget': ['Barres colorées selon l’objectif', 'Bars colored by target'], 'threshold': ['Seuil vertical', 'Vertical threshold'],
  // Les champs qui se disent autrement selon la forme.
  'scatter.dimension': ['Un point par…', 'One point per…'], 'scatter.measure': ['Mesure en X', 'X measure'], 'scatter.aggFn': ['Calcul des mesures', 'Measures calculation'],
  'pie.dimension': ['Une part par…', 'One slice per…'], 'funnel.dimension': ['Étapes', 'Steps'], 'waterfall.dimension': ['Une marche par…', 'One step per…'],
  'combo.measure': ['Mesure en barres', 'Bars measure'], 'combo.measureY': ['Mesure en courbe', 'Line measure'], 'combo.aggFn': ['Calcul des barres', 'Bars calculation'],
  'histogram.measure': ['Colonne à répartir', 'Column to spread'], 'radar.dimension': ['Un axe par…', 'One axis per…'],
  'radar.seriesColumn': ['Un polygone par… (facultatif)', 'One polygon per… (optional)'],
};
const VALEURS = {
  'agregat.sum': ['Somme', 'Sum'], 'agregat.avg': ['Moyenne', 'Average'], 'agregat.count': ['Nombre de lignes', 'Row count'], 'agregat.min': ['Minimum', 'Minimum'], 'agregat.max': ['Maximum', 'Maximum'],
  'agregat.none': ['Aucun : un point par ligne', 'None: one point per row'],
  'sortMode.': ['Ordre des lignes', 'Row order'], 'sortMode.value-desc': ['Valeur, du plus grand au plus petit', 'Value, largest first'], 'sortMode.value-asc': ['Valeur, du plus petit au plus grand', 'Value, smallest first'],
  'sortMode.label': ['Nom de la catégorie', 'Category name'], 'sortMode.axis': ['Ordre naturel (nombres, dates)', 'Natural order (numbers, dates)'],
  'lineShape.': ['Droite', 'Straight'], 'lineShape.smooth': ['Lissée', 'Smooth'], 'lineShape.step': ['En escalier', 'Stepped'],
  'comboMode.': ['Une autre mesure', 'Another measure'], 'comboMode.pareto': ['La part cumulée (Pareto)', 'The cumulative share (Pareto)'],
  'radarAxisMode.dimension': ['Une colonne de catégories', 'One column of categories'], 'radarAxisMode.columns': ['Plusieurs colonnes numériques', 'Several numeric columns'],
  'palette.standard': ['Standard', 'Standard'], 'palette.okabe': ['Daltonisme (Okabe-Ito)', 'Colour-blind safe (Okabe-Ito)'], 'palette.blue': ['Bleu', 'Blue'], 'palette.orange': ['Orange', 'Orange'],
  'palette.green': ['Vert', 'Green'], 'palette.gray': ['Gris', 'Gray'],
  'derivee.Annee': ['{colonne} (année)', '{colonne} (year)'], 'derivee.Trimestre': ['{colonne} (trimestre)', '{colonne} (quarter)'], 'derivee.Mois': ['{colonne} (mois)', '{colonne} (month)'],
};
const PANNEAU = {
  'panneau.titre': ['Ajouter une visualisation', 'Add a visualization'], 'panneau.modifier': ['Modifier la visualisation', 'Edit the visualization'], 'panneau.fermer': ['Fermer', 'Close'],
  'panneau.table': ['Table', 'Table'], 'panneau.formes': ['Type de visualisation', 'Type of visualization'], 'panneau.options': ['Options', 'Options'], 'panneau.apercu': ['Aperçu', 'Preview'],
  'panneau.ajouter': ['Ajouter', 'Add'], 'panneau.enregistrer': ['Enregistrer', 'Save'], 'panneau.annuler': ['Annuler', 'Cancel'], 'panneau.choisir': ['Choisir…', 'Choose…'],
  'panneau.chargement': ['Chargement de la table…', 'Loading the table…'], 'panneau.aucuneTable': ['Aucune table à visualiser.', 'No table to visualize.'],
  'panneau.tableIllisible': ['La table « {table} » n\'a pas pu être lue.', 'The table "{table}" could not be read.'], 'panneau.tableVide': ['Cette table n\'a aucune ligne.', 'This table has no row.'],
  'panneau.nLignes': ['{n|Une ligne|{n} lignes} dans cette table', '{n|One row|{n} rows} in this table'], 'panneau.echec': ['La visualisation n\'a pas pu être ajoutée.', 'The visualization could not be added.'],
  'panneau.manque': ['À régler : {champs}', 'To set: {champs}'], 'panneau.echantillon': ['Aperçu sur un échantillon de {sur} lignes.', 'Preview on a sample of {sur} rows.'],
  'panneau.nonDessines': ['Pas encore dessiné dans cet aperçu : {champs}', 'Not drawn in this preview yet: {champs}'], 'panneau.aucuneColonne': ['Aucune colonne ne convient', 'No suitable column'],
  'refus.dessin': ['Cette visualisation n\'est pas encore dessinée.', 'This visualization is not drawn yet.'], 'refus.reglage': ['Ce réglage n\'est pas encore dessiné : {champ}.', 'This setting is not drawn yet: {champ}.'],
  'refus.invalide': ['Des réglages sont incomplets ou invalides.', 'Some settings are incomplete or invalid.'], 'refus.colonne.absente': ['La colonne « {colonne} » n\'existe pas dans cette table.', 'The column "{colonne}" does not exist in this table.'],
  'refus.colonne.genre': ['La colonne « {colonne} » ne convient pas à ce réglage.', 'The column "{colonne}" does not suit this setting.'], 'refus.colonne.jointure': ['La colonne « {colonne} » vient d\'une autre table.', 'The column "{colonne}" comes from another table.'],
  'refus.vide': ['Rien à dessiner avec ces réglages.', 'Nothing to draw with these settings.'], 'refus.volume': ['Trop de données pour dessiner ces réglages.', 'Too much data to draw these settings.'],
  'refus.moteur': ['Le moteur de graphiques n\'est pas disponible.', 'The chart engine is not available.'], 'refus.v1': ['Cette définition est trop ancienne.', 'This definition is too old.'],
  'refus.element': ['Il n\'y a pas où dessiner l\'aperçu.', 'There is nowhere to draw the preview.'],
};

function entrees() {
  const sortie = {};
  const ajouter = (cle, [fr, en]) => { sortie[cle] = { fr, en }; };
  for (const [type, [fr, en, aideFr, aideEn]] of Object.entries(FORMES)) {
    ajouter(`forme.${type}`, [fr, en]);
    ajouter(`forme.${type}.aide`, [aideFr, aideEn]);
  }
  for (const [cle, valeur] of Object.entries(CHAMPS)) ajouter(`champ.${cle}`, valeur);
  for (const [cle, valeur] of Object.entries(VALEURS)) ajouter(`valeur.${cle}`, valeur);
  for (const [cle, valeur] of Object.entries(PANNEAU)) ajouter(cle, valeur);
  return sortie;
}

export const TEXTES = entrees();

export function creerTraduction(langue) {
  return createI18n({ strings: TEXTES, language: langue === 'en' ? 'en' : 'fr' });
}

// Le nom d'un champ pour un type (`champ.<type>.<id>` s'il existe, sinon `champ.<id>`) et le nom d'une valeur (`valeur.<champ>.<valeur>`, la valeur vide pour « aucun »).
export function libelleChamp(traduction, type, id) {
  const cle = [`champ.${type}.${id}`, `champ.${id}`].find((c) => traduction.has(c));
  return cle ? traduction.t(cle) : String(id);
}
export function libelleValeur(traduction, champ, valeur) {
  const cle = champ === 'aggFn' || champ === 'aggFnY' || champ === 'aggFnSize' ? `valeur.agregat.${valeur}` : `valeur.${champ}.${valeur}`;
  return traduction.has(cle) ? traduction.t(cle) : String(valeur);
}
