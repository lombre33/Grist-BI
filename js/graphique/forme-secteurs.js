// La forme « secteurs » (camembert et anneau) : ce que le dessin sait d'elle — ses mesures, son calcul, son plafond de parts, son option et son modèle Office. Voir registre.js pour le contrat.
import { calculerSecteurs, lesMesures } from './serie.js';
import { optionSecteurs } from './option-secteurs.js';
import { SEUILS_VOLUME } from './seuils.js';

function restreinte(definition) {
  const { v, type, dimension, measure, aggFn } = definition;
  return { v, type, dimension, measure, aggFn };
}

// Un secteur par catégorie : une seule série, une couleur par secteur (dans l'ordre des catégories).
function office(plan) {
  const valeurs = plan.calcul.points.map((p) => p.value);
  const couleurs = plan.palette;
  return {
    type: plan.definition.donut ? 'donut' : 'pie',
    series: [{ nom: plan.definition.measure || '', valeurs, couleur: couleurs[0], couleurs: valeurs.map((_, i) => couleurs[i % couleurs.length]) }],
  };
}

export const SECTEURS = {
  types: ['pie'],
  mesures: lesMesures,
  restreinte,
  parLigne: (definition) => lesMesures(definition)[0].agregat === 'none',
  calculer: (definition, lignes) => calculerSecteurs(definition, lignes),
  volume: (definition, calcul) => (calcul.categories.length > SEUILS_VOLUME.secteurs ? { detail: 'secteurs', nombre: calcul.categories.length, plafond: SEUILS_VOLUME.secteurs } : null),
  option: (plan) => optionSecteurs(plan.definition, plan.calcul.points, { formateurs: plan.formateurs, palette: plan.palette, langue: plan.langue }),
  office,
};
