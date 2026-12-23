// La forme « entonnoir » (`funnel`) : le MÊME agrégat « une dimension + une mesure » que le camembert (une étape par valeur, dans l'ordre des données ou du tri choisi), dessiné en entonnoir. Voir registre.js
// pour le contrat. Pas de modèle Office pour l'instant : le graphique en entonnoir d'Office n'est pas dans le modèle neutre (catégories + valeurs) ; la forme est à convenir avec Publipostage+, d'ici là
// `modeleOffice` rend `image-seule`.
import { calculerSecteurs, lesMesures } from './serie.js';
import { optionEntonnoir } from './option-entonnoir.js';
import { SEUILS_VOLUME } from './seuils.js';

function restreinte(definition) {
  const { v, type, dimension, measure, aggFn, sortMode } = definition;
  return { v, type, dimension, measure, aggFn, sortMode };
}

export const ENTONNOIR = {
  types: ['funnel'],
  mesures: lesMesures,
  restreinte,
  parLigne: (definition) => lesMesures(definition)[0].agregat === 'none',
  calculer: (definition, lignes) => calculerSecteurs(definition, lignes),
  volume: (definition, calcul) => (calcul.categories.length > SEUILS_VOLUME.secteurs ? { detail: 'etapes', nombre: calcul.categories.length, plafond: SEUILS_VOLUME.secteurs } : null),
  option: (plan, taille) => optionEntonnoir(plan.calcul.points, { formateurs: plan.formateurs, palette: plan.palette, langue: plan.langue }, taille.largeur || 0),
};
