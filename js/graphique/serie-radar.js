// Le calcul d'un radar : les axes et les valeurs de une ou deux séries (un polygone par série). Port de la branche `radar` de `renderChart` (js/charts.js) et de ses calculs (js/data.js), que l'essai compare. Deux façons
// d'obtenir les axes (`radarAxisMode`) : `dimension` (par défaut) = un axe par valeur de la dimension, valeur = la mesure agrégée ; `columns` = un axe par colonne numérique choisie (`radarAxes`), valeur = la moyenne
// de la colonne. Une entité (`radarEntityColumn` + `radarEntityValue`) ajoute le polygone des lignes qui la portent, seul ou comparé à la moyenne du groupe (`radarCompareAverage`).
// Trois écarts voulus avec Grist BI : une cellule vide n'est jamais 0 (une moyenne de cellules vides, un axe que l'entité n'a pas valent `null`, l'infobulle dit « – » ; le polygone, lui, a besoin d'un point :
// il le pose à 0), le nom d'une dimension vide est « - », et l'agrégat « aucun » (un axe par ligne) est refusé.
import { agreger, groupes } from './donnees.js';
import { nomDeCategorie, texte } from './textes.js';

export const modeColonnes = (definition) => definition.radarAxisMode === 'columns';

// Les colonnes des axes du mode « colonnes » : des noms, dans l'ordre choisi.
export function colonnesDesAxes(definition) {
  return (definition.radarAxes || []).filter((colonne) => typeof colonne === 'string' && colonne);
}

// Les mesures lues, dans l'ordre des axes : une moyenne par colonne (mode « colonnes »), ou la mesure et son agrégat. `champ` dit quel champ de la définition porte une colonne manquante.
export function mesuresDuRadar(definition) {
  if (modeColonnes(definition)) return colonnesDesAxes(definition).map((colonne) => ({ colonne, agregat: 'avg', champ: 'radarAxes' }));
  return [{ colonne: definition.measure, agregat: definition.aggFn || 'sum' }];
}

// Les rangs (dans `lignes`) des lignes qui portent l'entité choisie : même valeur une fois écrites comme du texte (un 2024 de la table et un « 2024 » de la définition sont la même entité).
export function rangsDeLEntite(definition, lignes) {
  const colonne = definition.radarEntityColumn;
  if (!colonne || !definition.radarEntityValue) return [];
  const voulue = String(definition.radarEntityValue);
  const rangs = [];
  lignes.forEach((ligne, rang) => { if (String(ligne[colonne]) === voulue) rangs.push(rang); });
  return rangs;
}

const moyennes = (lignes, colonnes) => colonnes.map((colonne) => agreger(lignes.map((ligne) => ligne[colonne]), 'avg'));
const pointsDeLaDimension = (definition, lignes) => groupes(lignes, definition.dimension, definition.measure, definition.aggFn || 'sum');

// Les axes et les valeurs du GROUPE (toutes les lignes) : les noms des catégories ou les colonnes choisies.
function axesDuGroupe(definition, lignes, langue) {
  if (modeColonnes(definition)) {
    const axes = colonnesDesAxes(definition);
    return { axes, valeurs: moyennes(lignes, axes) };
  }
  const points = pointsDeLaDimension(definition, lignes);
  return { axes: points.map((p) => nomDeCategorie(p.dimension, langue)), valeurs: points.map((p) => p.value) };
}

// Les valeurs de l'ENTITÉ sur les axes du groupe, alignées par NOM (jamais par position : elle peut ne pas couvrir toutes les catégories) ; un axe qu'elle n'a pas vaut `null`.
function valeursDeLEntite(definition, lignes, axes, langue) {
  if (modeColonnes(definition)) return moyennes(lignes, axes);
  const parNom = new Map(pointsDeLaDimension(definition, lignes).map((p) => [nomDeCategorie(p.dimension, langue), p.value]));
  return axes.map((nom) => (parNom.has(nom) ? parNom.get(nom) : null));
}

// Le nom du polygone du groupe : la mesure en mode « dimension » ; en mode « colonnes » le titre de la tuile, ou « Moyenne du groupe » dès qu'une entité est comparée (il faut le distinguer d'elle).
function nomDuGroupe(definition, langue, avecEntite) {
  if (!modeColonnes(definition)) return String(definition.measure == null ? texte(langue, 'lignes') : definition.measure);
  const titre = typeof definition.title === 'string' && definition.title ? definition.title : null;
  return !avecEntite && titre ? titre : texte(langue, 'moyenneDuGroupe');
}

// `{ axes, series: [{ nom, role: 'groupe' | 'entite', valeurs }], max, min }`. `max` et `min` sont COMMUNS à tous les axes et toutes les séries (un maximum par axe ramènerait chaque axe à 100 % et rendrait toute
// comparaison de hauteur trompeuse), et incluent 0.
export function calculerRadar(definition, lignes, genres, langue) {
  const { axes, valeurs } = axesDuGroupe(definition, lignes, langue);
  const rangs = rangsDeLEntite(definition, lignes);
  const avecEntite = rangs.length > 0;
  const groupe = { nom: nomDuGroupe(definition, langue, avecEntite), role: 'groupe', valeurs };
  let series = [groupe];
  if (avecEntite) {
    const entite = { nom: String(definition.radarEntityValue), role: 'entite', valeurs: valeursDeLEntite(definition, rangs.map((rang) => lignes[rang]), axes, langue) };
    series = definition.radarCompareAverage ? [entite, groupe] : [entite];
  }
  let max = 0;
  let min = 0;
  for (const serie of series) {
    for (const valeur of serie.valeurs) {
      if (valeur === null || !Number.isFinite(valeur)) continue;
      if (valeur > max) max = valeur;
      if (valeur < min) min = valeur;
    }
  }
  return { axes, series, max, min };
}
