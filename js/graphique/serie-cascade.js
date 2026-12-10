// Le calcul d'une cascade (graphique en escalier : chaque catégorie ajoute ou retire une valeur au cumul). Même décomposition que `waterfallSeries` de Grist BI (js/data.js) : une base invisible (le cumul déjà
// atteint) et la partie visible de la marche (hausse ou baisse). Quand le cumul passe SOUS zéro, ECharts empile les valeurs positives et négatives chacune de leur côté de zéro ; la base et la marche sont
// donc réparties de chaque côté, comme le fait aussi Grist BI depuis la correction du 10/12/2026 (avant, une baisse sous zéro se dessinait au-dessus). Tant que le cumul reste positif, il n'y a que le côté haut.
import { calculerSecteurs } from './serie.js';

const fini = (valeur) => (typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null);

// Une marche de `debut` à `debut + valeur`, répartie de part et d'autre de zéro : la base et la partie visible côté positif, puis côté négatif (valeurs négatives, comme ECharts les empile).
function repartir(debut, valeur) {
  const fin = debut + valeur;
  const bas = Math.min(debut, fin);
  const haut = Math.max(debut, fin);
  return {
    fin,
    baseHaut: Math.max(0, bas),
    visibleHaut: bas >= 0 ? Math.abs(valeur) : Math.max(0, haut),
    baseBas: Math.min(0, haut),
    visibleBas: (haut <= 0 ? -Math.abs(valeur) : Math.min(0, bas)) || 0,
  };
}

// `points` : [{ dimension, value }] dans l'ordre des données (jamais retrié : l'ordre EST le sens du cumul). Rend les séries empilables :
// `base`/`hausse`/`baisse` (côté positif), `baseBas`/`hausseBas`/`baisseBas` (côté négatif, seulement quand le cumul passe sous zéro, sinon `null`), `final` (le cumul à la fin) et `debuts` (le cumul avant chaque marche).
// Une valeur absente est une marche nulle sans barre (un trou), jamais un 0 dessiné.
export function marches(points) {
  const sortie = { base: [], hausse: [], baisse: [], baseBas: [], hausseBas: [], baisseBas: [], debuts: [], final: 0 };
  let cumul = 0;
  let sousZero = false;
  for (const point of points) {
    const valeur = fini(point.value);
    const m = repartir(cumul, valeur === null ? 0 : valeur);
    const hausse = valeur === null || valeur >= 0;
    sortie.debuts.push(cumul);
    sortie.base.push(m.baseHaut);
    sortie.baseBas.push(m.baseBas);
    sortie.hausse.push(valeur === null ? null : (hausse ? m.visibleHaut : 0));
    sortie.hausseBas.push(hausse ? m.visibleBas : 0);
    sortie.baisse.push(hausse ? 0 : m.visibleHaut);
    sortie.baisseBas.push(hausse ? 0 : m.visibleBas);
    if (cumul < 0 || m.fin < 0) sousZero = true;
    cumul = m.fin;
  }
  sortie.final = cumul;
  if (!sousZero) { sortie.baseBas = null; sortie.hausseBas = null; sortie.baisseBas = null; }
  return sortie;
}

// Les marches d'une cascade : les mêmes catégories qu'un camembert (l'agrégat, « aucun » = une marche par ligne), sans tri.
export function calculerCascade(definition, lignes) {
  return calculerSecteurs({ ...definition, sortMode: undefined }, lignes);
}
