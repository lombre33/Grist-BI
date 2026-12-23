// La forme « radar » (`radar`) : un axe par valeur d'une dimension, ou par colonne numérique choisie, et un ou plusieurs polygones (une entité, la moyenne du groupe ; en mode « dimension », une mesure ou une valeur
// de la colonne de séries par polygone). Voir registre.js pour le contrat. Pas de modèle Office
// pour l'instant : le graphique radar d'Office n'est pas dans le modèle neutre (catégories + valeurs) ; la forme est à convenir avec Publipostage+, d'ici là `modeleOffice` rend `image-seule`.
// Grist BI n'a aucune interaction sur un radar ; ici un clic sur un polygone dit les lignes qu'il résume (celles de l'entité, ou toutes pour la moyenne du groupe).
import { avecSeries, calculerRadar, mesuresDuRadar, modeColonnes, rangsDeLEntite } from './serie-radar.js';
import { lesMesures } from './serie.js';
import { optionRadar } from './option-radar.js';
import { SEUILS_VOLUME } from './seuils.js';

// Le mode « colonnes » ne lit ni dimension, ni mesure, ni agrégat ; le mode « dimension » ne lit pas les colonnes des axes.
function restreinte(definition) {
  const { v, type, radarAxisMode, radarEntityColumn, radarEntityValue, radarCompareAverage } = definition;
  const base = { v, type, radarAxisMode, radarEntityColumn, radarEntityValue, radarCompareAverage };
  if (modeColonnes(definition)) return { ...base, radarAxes: definition.radarAxes };
  return { ...base, dimension: definition.dimension, measure: definition.measure, aggFn: definition.aggFn, measures: definition.measures, seriesColumn: definition.seriesColumn };
}

// Ce qui n'a pas de sens pour un radar : « un axe par ligne » (des centaines d'axes qui ne se comparent à rien), des séries sur des axes qui sont des colonnes, une entité mêlée à des séries (deux façons de dire
// « un polygone de plus » qui ne se combinent pas). Le refus vaut mieux qu'un graphique qui dit autre chose ; il nomme le champ en cause.
function refusDeSens(definition) {
  if (modeColonnes(definition)) return definition.measures ? 'measures' : (definition.seriesColumn ? 'seriesColumn' : null);
  if (lesMesures(definition).some((m) => m.agregat === 'none')) return definition.measures ? 'measures' : 'aggFn';
  if (avecSeries(definition) && definition.radarEntityColumn) return 'radarEntityColumn';
  return null;
}

// Les rangs des lignes d'une valeur de la colonne de séries (une cellule vide est la série « - »).
function rangsDeLaSerie(plan, cle) {
  const rangs = [];
  plan.lignes.forEach((ligne, rang) => { if ((ligne[plan.definition.seriesColumn] ?? null) === cle) rangs.push(rang); });
  return rangs;
}

// Le polygone cliqué : sa série, ses valeurs ; les lignes de l'entité ou de la valeur de la colonne de séries, ou toutes celles du plan (la moyenne du groupe, une mesure).
function marque(plan, params) {
  const serie = plan.calcul.series[params.dataIndex];
  if (!serie) return null;
  let rangs;
  if (serie.role === 'entite') rangs = rangsDeLEntite(plan.definition, plan.lignes);
  else if (serie.role === 'serie' && 'cle' in serie) rangs = rangsDeLaSerie(plan, serie.cle);
  else rangs = plan.lignes.map((ligne, rang) => rang);
  return { rangs, categorie: serie.nom, valeur: serie.valeurs };
}

export const RADAR = {
  types: ['radar'],
  sansDimension: modeColonnes,
  mesures: mesuresDuRadar,
  restreinte,
  refusDeSens,
  parLigne: () => false,
  calculer: calculerRadar,
  volume: (definition, calcul) => {
    if (calcul.axes.length > SEUILS_VOLUME.axes) return { detail: 'axes', nombre: calcul.axes.length, plafond: SEUILS_VOLUME.axes };
    return calcul.series.length > SEUILS_VOLUME.polygones ? { detail: 'series', nombre: calcul.series.length, plafond: SEUILS_VOLUME.polygones } : null;
  },
  vide: (calcul) => (calcul.axes.length ? null : 'axes'),
  sensibleALaHauteur: true,
  option: (plan, taille) => optionRadar(plan.calcul, { formateurs: plan.formateurs, palette: plan.palette, langue: plan.langue }, taille),
  marque,
};
