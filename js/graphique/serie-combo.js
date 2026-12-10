// Le calcul du graphique « barres + courbe » (`type: 'combo'`) : des barres sur l'axe de gauche et une courbe sur l'axe de droite, par catégorie. Deux modes, ceux de Grist BI (js/data.js, `comboSeries`) :
//  - « mesure » (défaut) : la courbe est une AUTRE mesure (`measureY`, `aggFnY`, par défaut l'agrégat des barres), alignée sur les barres PAR NOM de catégorie, jamais par position : les deux agrégations peuvent
//    ne pas couvrir les mêmes catégories. Une catégorie sans valeur pour la courbe y a `null` (un trou), jamais 0 ;
//  - « pareto » (`comboMode: 'pareto'`) : barres du plus grand au plus petit, courbe = part CUMULÉE du total en %, qui répond à « quelles catégories font 80 % du total ? ». Une valeur négative ou absente compte
//    pour 0 dans le total ; le dernier point vaut exactement 100 ; un total nul donne des parts à 0.
import { groupes, trierGroupes, trierParAbscisse } from './donnees.js';
import { genreDe } from './serie.js';

const VIDE = '\u0000';
const cle = (valeur) => (valeur === null || valeur === undefined ? VIDE : String(valeur));
const nombreOuNull = (valeur) => (typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null);

export const estPareto = (definition) => definition.comboMode === 'pareto';

// Les mesures lues : celle des barres, et celle de la courbe sauf en Pareto (la courbe se déduit des barres).
export function mesuresDuCombo(definition) {
  const agregat = definition.aggFn || 'sum';
  const barres = { colonne: definition.measure, agregat, champ: 'measure' };
  if (estPareto(definition)) return [barres];
  return [barres, { colonne: definition.measureY, agregat: definition.aggFnY || agregat, champ: 'measureY' }];
}

// La part cumulée de chaque catégorie, en % du total ; les barres sont déjà triées.
function cumul(points) {
  const part = (p) => (typeof p.value === 'number' && Number.isFinite(p.value) && p.value > 0 ? p.value : 0);
  const total = points.reduce((somme, p) => somme + part(p), 0);
  let courant = 0;
  const parts = points.map((p, i) => {
    courant += part(p);
    if (!(total > 0)) return 0;
    return i === points.length - 1 ? 100 : (courant * 100) / total;
  });
  return { parts, total };
}

// `{ mode, categories, bars, line, total? }` : `bars[i]` et `line[i]` sont ceux de la catégorie `categories[i]`.
export function calculerCombo(definition, lignes, genres) {
  const [barres, ligne] = mesuresDuCombo(definition);
  const brutes = groupes(lignes, definition.dimension, barres.colonne, barres.agregat);
  if (estPareto(definition)) {
    const tries = trierGroupes(brutes, 'value-desc');
    const { parts, total } = cumul(tries);
    return { mode: 'pareto', categories: tries.map((p) => p.dimension), bars: tries.map((p) => nombreOuNull(p.value)), line: parts, total };
  }
  const ordonnees = definition.sortMode === 'axis' ? trierParAbscisse(brutes, genreDe(definition.dimension, genres)) : trierGroupes(brutes, definition.sortMode);
  const parNom = new Map(groupes(lignes, definition.dimension, ligne.colonne, ligne.agregat).map((p) => [cle(p.dimension), nombreOuNull(p.value)]));
  return {
    mode: 'mesure',
    categories: ordonnees.map((p) => p.dimension),
    bars: ordonnees.map((p) => nombreOuNull(p.value)),
    line: ordonnees.map((p) => (parNom.has(cle(p.dimension)) ? parNom.get(cle(p.dimension)) : null)),
  };
}
