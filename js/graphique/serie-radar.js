// Le calcul d'un radar : les axes et les valeurs d'une ou plusieurs séries (un polygone par série). Port de la branche `radar` de `renderChart` (js/charts.js) et de ses calculs (js/data.js), que l'essai compare. Deux façons
// d'obtenir les axes (`radarAxisMode`) : `dimension` (par défaut) = un axe par valeur de la dimension, valeur = la mesure agrégée ; `columns` = un axe par colonne numérique choisie (`radarAxes`), valeur = la moyenne
// de la colonne. Une entité (`radarEntityColumn` + `radarEntityValue`) ajoute le polygone des lignes qui la portent, seul ou comparé à la moyenne du groupe (`radarCompareAverage`). En mode « dimension »,
// plusieurs mesures (`measures`) ou une colonne de séries (`seriesColumn`) donnent UN polygone par mesure ou par valeur de la colonne, sur les mêmes axes ; une entité ne s'y ajoute pas (refusé, forme-radar.js).
// Trois écarts voulus avec Grist BI : une cellule vide n'est jamais 0 (une moyenne de cellules vides, un axe que l'entité n'a pas valent `null`, l'infobulle dit « – » ; le polygone, lui, a besoin d'un point :
// il le pose à 0), le nom d'une dimension vide est « - », et l'agrégat « aucun » (un axe par ligne) est refusé.
import { agreger, groupes } from './donnees.js';
import { lesMesures } from './serie.js';
import { nomDeCategorie, nomDeSerie, texte } from './textes.js';

export const modeColonnes = (definition) => definition.radarAxisMode === 'columns';

// Les colonnes des axes du mode « colonnes » : des noms, dans l'ordre choisi.
export function colonnesDesAxes(definition) {
  return (definition.radarAxes || []).filter((colonne) => typeof colonne === 'string' && colonne);
}

// Les mesures lues, dans l'ordre des axes : une moyenne par colonne (mode « colonnes »), ou la mesure et son agrégat. `champ` dit quel champ de la définition porte une colonne manquante.
export function mesuresDuRadar(definition) {
  if (modeColonnes(definition)) return colonnesDesAxes(definition).map((colonne) => ({ colonne, agregat: 'avg', champ: 'radarAxes' }));
  return lesMesures(definition).map(({ colonne, agregat }) => ({ colonne, agregat }));
}

// Plusieurs polygones demandés en mode « dimension » : plusieurs mesures, ou une colonne de séries.
export const avecSeries = (definition) => !modeColonnes(definition) && !!(definition.seriesColumn || (definition.measures && definition.measures.length));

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

// Les valeurs d'une liste de points rangées sur les axes, PAR NOM (jamais par position : une série peut ne pas couvrir toutes les catégories) ; un axe qu'elle n'a pas vaut `null`.
function surLesAxes(points, axes, langue) {
  const parNom = new Map(points.map((p) => [nomDeCategorie(p.dimension, langue), p.value]));
  return axes.map((nom) => (parNom.has(nom) ? parNom.get(nom) : null));
}

// Un polygone par mesure, ou par valeur de la colonne de séries (ordre de première apparition, une cellule vide est la série « - »). `cle` est la valeur brute de la série : le clic en retrouve les lignes.
function seriesDeLaDimension(definition, lignes, langue) {
  const mesures = lesMesures(definition);
  const toutes = groupes(lignes, definition.dimension, mesures[0].colonne, mesures[0].agregat);
  const axes = toutes.map((p) => nomDeCategorie(p.dimension, langue));
  if (!definition.seriesColumn) {
    const series = mesures.map((m) => ({ nom: m.colonne, role: 'serie', ...(m.couleur ? { couleur: m.couleur } : {}), valeurs: surLesAxes(groupes(lignes, definition.dimension, m.colonne, m.agregat), axes, langue) }));
    return { axes, series };
  }
  const parValeur = new Map();
  for (const ligne of lignes) {
    const cle = ligne[definition.seriesColumn] ?? null;
    if (!parValeur.has(cle)) parValeur.set(cle, []);
    parValeur.get(cle).push(ligne);
  }
  const series = Array.from(parValeur, ([cle, sesLignes]) => ({
    nom: nomDeSerie(cle, langue), role: 'serie', cle,
    valeurs: surLesAxes(groupes(sesLignes, definition.dimension, mesures[0].colonne, mesures[0].agregat), axes, langue),
  }));
  return { axes, series };
}

// Le plus grand et le plus petit des valeurs de toutes les séries, 0 compris : l'échelle est la même pour tous les axes et toutes les séries.
function echelle(series) {
  let max = 0;
  let min = 0;
  for (const serie of series) {
    for (const valeur of serie.valeurs) {
      if (valeur === null || !Number.isFinite(valeur)) continue;
      if (valeur > max) max = valeur;
      if (valeur < min) min = valeur;
    }
  }
  return { max, min };
}

// `{ axes, series: [{ nom, role: 'groupe' | 'entite' | 'serie', valeurs }], max, min, formatsParSerie? }`. `max` et `min` sont COMMUNS à tous les axes et toutes les séries (un maximum par axe ramènerait chaque axe à 100 % et rendrait toute
// comparaison de hauteur trompeuse), et incluent 0.
export function calculerRadar(definition, lignes, genres, langue) {
  if (avecSeries(definition)) {
    const { axes, series } = seriesDeLaDimension(definition, lignes, langue);
    return { axes, series, ...echelle(series), formatsParSerie: !definition.seriesColumn && series.length > 1 };
  }
  const { axes, valeurs } = axesDuGroupe(definition, lignes, langue);
  const rangs = rangsDeLEntite(definition, lignes);
  const avecEntite = rangs.length > 0;
  const groupe = { nom: nomDuGroupe(definition, langue, avecEntite), role: 'groupe', valeurs };
  let series = [groupe];
  if (avecEntite) {
    const entite = { nom: String(definition.radarEntityValue), role: 'entite', valeurs: valeursDeLEntite(definition, rangs.map((rang) => lignes[rang]), axes, langue) };
    series = definition.radarCompareAverage ? [entite, groupe] : [entite];
  }
  return { axes, series, ...echelle(series) };
}
