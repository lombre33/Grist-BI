// La forme « nuage de points » (et bulles) : ce que le dessin sait d'elle. Voir registre.js pour le contrat. Pas de modèle Office pour l'instant : un graphique à bulles de PowerPoint attend deux listes de
// nombres par série, que le modèle neutre (catégories + valeurs) ne dit pas — la forme du modèle est à convenir avec Publipostage+ ; d'ici là `modeleOffice` rend `image-seule` et le PNG reste possible.
import { calculerNuage, mesuresDuNuage } from './serie-nuage.js';
import { optionNuage } from './option-nuage.js';
import { SEUILS_VOLUME } from './seuils.js';

function restreinte(definition) {
  const { v, type, dimension, seriesColumn, measure, measureY, measureSize, aggFn, aggFnSize } = definition;
  return { v, type, dimension, seriesColumn, measure, measureY, measureSize, aggFn, aggFnSize };
}

// Le clic sur un point : les lignes du point (dans les lignes du plan), son nom, ses valeurs et, quand une colonne donne la couleur, le nom de la série.
function marque(plan, params) {
  const jeu = plan.calcul.jeux[params.seriesIndex];
  const point = jeu && params.data ? jeu.points[params.data.point] : null;
  if (!point) return null;
  const sortie = { rangs: point.rangs, categorie: point.dimension, valeur: params.value };
  if (plan.definition.seriesColumn) sortie.serie = jeu.nom;
  return sortie;
}

export const NUAGE = {
  types: ['scatter'],
  mesures: mesuresDuNuage,
  restreinte,
  parLigne: (definition) => mesuresDuNuage(definition)[0].agregat === 'none',
  calculer: (definition, lignes, genres, langue) => calculerNuage(definition, lignes, langue),
  volume: (definition, calcul) => (calcul.nombre > SEUILS_VOLUME.points ? { detail: 'points', nombre: calcul.nombre, plafond: SEUILS_VOLUME.points } : null),
  option: (plan, taille) => optionNuage(plan.definition, plan.calcul, { formateurs: plan.formateurs, palette: plan.palette, langue: plan.langue }, taille),
  sensibleALaHauteur: true,
  marque,
};
