// La forme « radar » (`radar`) : un axe par valeur d'une dimension, ou par colonne numérique choisie, et un ou deux polygones (une entité, la moyenne du groupe). Voir registre.js pour le contrat. Pas de modèle Office
// pour l'instant : le graphique radar d'Office n'est pas dans le modèle neutre (catégories + valeurs) ; la forme est à convenir avec Publipostage+, d'ici là `modeleOffice` rend `image-seule`.
// Grist BI n'a aucune interaction sur un radar ; ici un clic sur un polygone dit les lignes qu'il résume (celles de l'entité, ou toutes pour la moyenne du groupe).
import { calculerRadar, mesuresDuRadar, modeColonnes, rangsDeLEntite } from './serie-radar.js';
import { optionRadar } from './option-radar.js';
import { SEUILS_VOLUME } from './seuils.js';

// Le mode « colonnes » ne lit ni dimension, ni mesure, ni agrégat ; le mode « dimension » ne lit pas les colonnes des axes.
function restreinte(definition) {
  const { v, type, radarAxisMode, radarEntityColumn, radarEntityValue, radarCompareAverage } = definition;
  const base = { v, type, radarAxisMode, radarEntityColumn, radarEntityValue, radarCompareAverage };
  if (modeColonnes(definition)) return { ...base, radarAxes: definition.radarAxes };
  return { ...base, dimension: definition.dimension, measure: definition.measure, aggFn: definition.aggFn };
}

// « Un axe par ligne » n'a pas de sens pour un radar (des centaines d'axes qui ne se comparent à rien) : le refus vaut mieux qu'un graphique qui dit autre chose.
function refusDeSens(definition) {
  return !modeColonnes(definition) && definition.aggFn === 'none' ? 'aggFn' : null;
}

// Le polygone cliqué : sa série, ses valeurs ; les lignes de l'entité, ou toutes celles du plan pour la moyenne du groupe.
function marque(plan, params) {
  const serie = plan.calcul.series[params.dataIndex];
  if (!serie) return null;
  const rangs = serie.role === 'entite' ? rangsDeLEntite(plan.definition, plan.lignes) : plan.lignes.map((ligne, rang) => rang);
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
  volume: (definition, calcul) => (calcul.axes.length > SEUILS_VOLUME.axes ? { detail: 'axes', nombre: calcul.axes.length, plafond: SEUILS_VOLUME.axes } : null),
  vide: (calcul) => (calcul.axes.length ? null : 'axes'),
  sensibleALaHauteur: true,
  option: (plan, taille) => optionRadar(plan.calcul, { formateurs: plan.formateurs, palette: plan.palette, langue: plan.langue }, taille),
  marque,
};
