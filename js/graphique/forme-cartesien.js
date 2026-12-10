// Les formes à catégories sur deux axes (barres, courbe, aire) : ce que le dessin sait d'elles — leurs mesures, leur calcul, leur plafond de catégories, leur option et leur modèle Office. Voir registre.js
// pour le contrat.
import { AGREGAT_AUCUN } from './formes.js';
import { calculerCartesien, lesMesures } from './serie.js';
import { estEmpile, optionCartesienne } from './option-cartesien.js';
import { SEUILS_VOLUME } from './seuils.js';

// Les réglages d'aspect que ce lot ne dessine pas encore (ils ne changent pas ce que les barres disent, seulement ce qu'on y ajoute) : dits dans `nonDessines`.
const ASPECT_NON_DESSINE = ['refLine', 'refValue', 'valueLabels', 'colorByTarget'];

// Ce qui change le SENS du graphique (100 %, petits multiples) n'est pas dessiné par ce lot : le refus vaut mieux qu'un graphique qui dit autre chose.
function refusDeSens(definition) {
  if (definition.stacked && definition.stackPercent) return 'stackPercent';
  if (definition.smallMultiples && definition.seriesColumn) return 'smallMultiples';
  return null;
}

function nonDessines(definition) {
  const liste = ASPECT_NON_DESSINE.filter((champ) => definition[champ] !== undefined && definition[champ] !== false);
  if (lesMesures(definition)[0].agregat === AGREGAT_AUCUN && definition.seriesColumn) liste.push('seriesColumn');
  return liste;
}

// Le sous-ensemble de la définition que le dessin lit : les colonnes demandées sont celles-là, pas celles d'un champ oublié d'une forme précédente.
function restreinte(definition) {
  const { v, type, dimension, seriesColumn, measure, aggFn, measures } = definition;
  return { v, type, dimension, seriesColumn, measure, aggFn, measures };
}

function typeOffice(definition) {
  if (definition.type === 'line') return definition.areaFill ? 'area' : 'line';
  return 'bar';
}

function office(plan) {
  const type = typeOffice(plan.definition);
  const base = plan.definition.type === 'line' ? 'line' : 'bar';
  const series = plan.calcul.series.map((serie, i) => {
    const sortie = { nom: serie.name, valeurs: serie.values, couleur: serie.couleur || plan.palette[i % plan.palette.length] };
    if (serie.type && serie.type !== base) sortie.trace = serie.type;
    return sortie;
  });
  const sortie = { type, series };
  if (estEmpile(plan.definition, plan.calcul)) sortie.empile = true;
  if (plan.definition.type === 'bar' && plan.definition.horizontal) sortie.horizontal = true;
  return sortie;
}

export const CARTESIEN = {
  types: ['bar', 'line'],
  mesures: lesMesures,
  restreinte,
  refusDeSens,
  nonDessines,
  parLigne: (definition) => lesMesures(definition)[0].agregat === AGREGAT_AUCUN,
  calculer: calculerCartesien,
  volume: (definition, calcul) => (calcul.categories.length > SEUILS_VOLUME.categories ? { detail: 'categories', nombre: calcul.categories.length, plafond: SEUILS_VOLUME.categories } : null),
  option: (plan) => optionCartesienne(plan.definition, plan.calcul, { formateurs: plan.formateurs, palette: plan.palette, langue: plan.langue }),
  office,
};
