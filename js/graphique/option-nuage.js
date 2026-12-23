// L'option ECharts d'un nuage de points ou de bulles, comme celle de Grist BI (js/charts.js) : deux axes de valeurs (le format de CHAQUE colonne), un point rond de 14 px, ou une bulle dont l'AIRE suit la
// valeur de la taille (diamètre ~ racine carrée, plancher 6 px, échelle commune à toutes les couleurs, taille nulle, négative ou absente = pas de bulle), une couleur et une entrée de légende par valeur de la
// colonne « Séries », une infobulle qui nomme chaque mesure. Le diamètre maximal suit la plus petite côté de la graphique : il dépend de la taille, que l'hôte donne.
import { echapper, nomDeCategorie, texte } from './textes.js';
import { GRILLE } from './option-cartesien.js';

const DIAMETRE_POINT = 14;
const DIAMETRE_MIN = 6;

// Les diamètres en pixels de valeurs de taille : l'AIRE est proportionnelle à la valeur, la plus grande prend `maximum`, avec un plancher `DIAMETRE_MIN`. Une taille qui n'est pas un nombre positif n'a pas
// d'aire : `null` (pas de bulle) plutôt qu'un petit disque qui affirmerait « un peu ».
export function diametres(tailles, maximum) {
  const liste = tailles.map((v) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null));
  const haut = liste.reduce((m, v) => (v !== null && v > m ? v : m), 0);
  const max = Number.isFinite(maximum) && maximum > 0 ? maximum : 40;
  const min = Math.min(max, DIAMETRE_MIN);
  return liste.map((v) => (v === null || !(haut > 0) ? null : Math.max(min, max * Math.sqrt(v / haut))));
}

// Le diamètre maximal d'une bulle : une fraction de la plus petite côté (18 à 56 px). Sans taille connue (0), 300 x 220.
export function diametreMaximal(largeur, hauteur) {
  return Math.max(18, Math.min(56, Math.round(Math.min(largeur || 300, hauteur || 220) * 0.18)));
}

function infobulle(definition, calcul, formateurs, langue, legende) {
  const [fx, fy, ft] = formateurs;
  return {
    trigger: 'item',
    formatter: (params) => {
      const v = params.value || [];
      const lignes = [echapper(params.name)];
      if (legende && params.seriesName) lignes.push(`${params.marker || ''}${echapper(definition.seriesColumn)} : ${echapper(params.seriesName)}`);
      lignes.push(`${echapper(definition.measure ?? '')} : ${fx.format(v[0])}`);
      lignes.push(`${echapper(definition.measureY ?? '')} : ${fy.format(v[1])}`);
      if (calcul.bulles) lignes.push(`${echapper(definition.measureSize)} (${echapper(texte(langue, 'taille'))}) : ${ft.format(v[2]) || '–'}`);
      return lignes.join('<br/>');
    },
  };
}

// Les séries : un jeu de points par couleur ; les diamètres se calculent sur TOUTES les tailles (une échelle commune).
function series(calcul, diametreMax, langue) {
  const tailles = [].concat(...calcul.jeux.map((jeu) => jeu.points.map((p) => p.taille)));
  const ronds = calcul.bulles ? diametres(tailles, diametreMax) : null;
  let k = 0;
  return calcul.jeux.map((jeu) => {
    const data = [];
    jeu.points.forEach((point, rang) => {
      const diametre = ronds ? ronds[k] : DIAMETRE_POINT;
      k += 1;
      if (diametre === null) return;
      data.push({
        name: nomDeCategorie(point.dimension, langue),
        value: calcul.bulles ? [point.x, point.y, point.taille] : [point.x, point.y],
        symbolSize: diametre,
        point: rang,
        ...(calcul.bulles ? { itemStyle: { opacity: 0.8 } } : {}),
      });
    });
    return { type: 'scatter', name: jeu.nom || undefined, symbolSize: DIAMETRE_POINT, data };
  });
}

// `taille` : { largeur, hauteur } du graphique en pixels (0 si inconnues).
export function optionNuage(definition, calcul, contexte, taille) {
  const legende = calcul.jeux.length > 1;
  return {
    color: contexte.palette,
    grid: legende ? { ...GRILLE, top: 40 } : GRILLE,
    legend: legende ? { top: 0, type: 'scroll' } : undefined,
    tooltip: infobulle(definition, calcul, contexte.formateurs, contexte.langue, legende),
    xAxis: { type: 'value', axisLabel: { formatter: contexte.formateurs[0].axis } },
    yAxis: { type: 'value', axisLabel: { formatter: contexte.formateurs[1].axis } },
    series: series(calcul, diametreMaximal(taille.largeur, taille.hauteur), contexte.langue),
  };
}
