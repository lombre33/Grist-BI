// La forme « cascade » (`waterfall`) : le MÊME agrégat « une dimension + une mesure » que le camembert, mais dans l'ordre des données (l'ordre EST le sens du cumul : aucun tri), dessiné en marches. Voir
// registre.js pour le contrat. Pas de modèle Office pour l'instant : le modèle neutre (catégories + valeurs) ne dit pas « une marche flottante » — la forme est à convenir avec Publipostage+ ; d'ici là
// `modeleOffice` rend `image-seule`.
import { lesMesures, rangsDeMarque } from './serie.js';
import { calculerCascade } from './serie-cascade.js';
import { optionCascade } from './option-cascade.js';
import { CARTESIEN } from './forme-cartesien.js';
import { texte } from './textes.js';

function restreinte(definition) {
  const { v, type, dimension, measure, aggFn, total } = definition;
  return { v, type, dimension, measure, aggFn, total };
}

// Le clic sur une marche : les lignes de la catégorie et sa variation (signée), pas la hauteur de la barre ; sur la marche « Total » : toutes les lignes et le cumul final.
function marque(plan, params) {
  const { points } = plan.calcul;
  if (plan.definition.total && params.dataIndex === points.length) {
    const final = points.reduce((somme, p) => somme + (Number.isFinite(p.value) ? p.value : 0), 0);
    return { rangs: plan.lignes.map((_, rang) => rang), categorie: texte(plan.langue, 'total'), valeur: final };
  }
  const point = points[params.dataIndex];
  if (!point) return null;
  return { rangs: rangsDeMarque(plan.definition, plan.lignes, plan.calcul, params.dataIndex, undefined, plan.langue), categorie: point.dimension, valeur: point.value };
}

export const CASCADE = {
  types: ['waterfall'],
  mesures: lesMesures,
  restreinte,
  parLigne: (definition) => lesMesures(definition)[0].agregat === 'none',
  calculer: (definition, lignes) => calculerCascade(definition, lignes),
  volume: CARTESIEN.volume,
  option: (plan) => optionCascade(plan.definition, plan.calcul, { formateurs: plan.formateurs, palette: plan.palette, langue: plan.langue }),
  marque,
};
