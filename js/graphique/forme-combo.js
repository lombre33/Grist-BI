// La forme « barres + courbe à double axe » (`combo`) et son mode Pareto : ce que le dessin sait d'elle. Voir registre.js pour le contrat. Pas de modèle Office pour l'instant : un graphique à axe secondaire
// de PowerPoint ou d'Excel veut une série « sur l'axe de droite », que le modèle neutre ne dit pas — la forme est à convenir avec Publipostage+ ; d'ici là `modeleOffice` rend `image-seule`.
import { calculerCombo, estPareto, mesuresDuCombo } from './serie-combo.js';
import { optionCombo } from './option-combo.js';
import { CARTESIEN } from './forme-cartesien.js';

function restreinte(definition) {
  const { v, type, dimension, measure, aggFn, measureY, aggFnY, comboMode, sortMode } = definition;
  return { v, type, dimension, measure, aggFn, measureY: estPareto(definition) ? undefined : measureY, aggFnY: estPareto(definition) ? undefined : aggFnY, comboMode, sortMode };
}

// Barres et courbe se comparent catégorie par catégorie : « aucun » (un point par ligne) n'a pas de sens ici, le refus vaut mieux qu'un graphique qui dit autre chose.
function refusDeSens(definition) {
  return (definition.aggFn === 'none' || definition.aggFnY === 'none') ? 'aggFn' : null;
}

export const COMBO = {
  types: ['combo'],
  mesures: mesuresDuCombo,
  restreinte,
  refusDeSens,
  parLigne: () => false,
  calculer: calculerCombo,
  volume: CARTESIEN.volume,
  option: (plan) => optionCombo(plan.definition, plan.calcul, { formateurs: plan.formateurs, palette: plan.palette, langue: plan.langue }),
};
