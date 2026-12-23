// L'option ECharts d'un radar, comme celle de Grist BI (js/charts.js et le radar de `finalizeOption`) : un axe par catégorie ou par colonne, une échelle commune, un ou deux polygones. Avec deux polygones une légende
// compacte et défilante prend le haut de la tuile et le polygone se place dans le reste (centre et rayon EN PIXELS : la vue reconstruit l'option quand la tuile change de taille). Les noms d'axe sont coupés par
// « … » à la place qu'a chacun (un nom de côté n'a que l'espace entre le polygone et le bord), la mesure venant d'ECharts. L'infobulle donne une ligne par axe, au format de l'axe ; noms échappés.
import { dispositionRadar, nomTronque, placeDuNomDAxe } from './geometrie-radar.js';
import { echapper } from './textes.js';

const POLICE_DES_NOMS = 12;
const LARGEUR_PAR_DEFAUT = 330;

// Les noms d'axe tels qu'on les écrit : coupés à leur place quand la taille de la tuile est connue, sinon à un tiers de la largeur (330 px si elle ne l'est pas non plus), comme Grist BI.
function nomsEcrits(axes, taille, avecLegende) {
  const { largeur, hauteur, mesurer } = taille;
  if (!largeur || !hauteur) {
    const max = Math.max(8, Math.floor((largeur || LARGEUR_PAR_DEFAUT) * 0.34 / 6.8));
    return axes.map((nom) => (nom.length > max ? `${nom.slice(0, max - 1)}…` : nom));
  }
  return axes.map((nom, i) => nomTronque(nom, placeDuNomDAxe(largeur, hauteur, avecLegende, i, axes.length), POLICE_DES_NOMS, mesurer));
}

// `calcul` : { axes, series, max, min, formatsParSerie? }. `contexte` : { formateurs (un par axe, ou un seul ; un par série quand `formatsParSerie`), palette, langue }. `taille` : { largeur, hauteur, mesurer }.
export function optionRadar(calcul, contexte, taille) {
  const avecLegende = calcul.series.length > 1;
  const format = (i, indexSerie) => (calcul.formatsParSerie ? contexte.formateurs[indexSerie] : contexte.formateurs[i]) || contexte.formateurs[0];
  const place = avecLegende && taille.largeur && taille.hauteur ? dispositionRadar(taille.largeur, taille.hauteur, true) : null;
  const noms = nomsEcrits(calcul.axes, taille, avecLegende);
  // Une mesure qui porte sa couleur (`measures[].color`) la garde ; les autres prennent celle de la palette à leur rang.
  const couleurs = calcul.series.some((s) => s.couleur) ? calcul.series.map((s, i) => s.couleur || contexte.palette[i % contexte.palette.length]) : contexte.palette;
  return {
    color: couleurs,
    tooltip: {
      trigger: 'item',
      formatter: (p) => {
        const serie = calcul.series[p.dataIndex];
        const valeurs = serie ? serie.valeurs : (Array.isArray(p.value) ? p.value : []);
        return `<b>${echapper(String(p.name == null ? '' : p.name))}</b><br/>`
          + calcul.axes.map((axe, i) => `${echapper(String(axe))} : ${valeurs[i] === null || valeurs[i] === undefined ? '–' : (format(i, p.dataIndex).format(valeurs[i]) || '–')}`).join('<br/>');
      },
    },
    legend: avecLegende ? { top: 2, type: 'scroll', itemWidth: 14, itemHeight: 8, itemGap: 14, textStyle: { fontSize: 11 }, data: calcul.series.map((s) => s.nom) } : undefined,
    radar: {
      radius: place ? place.r : '62%',
      ...(place ? { center: [place.cx, place.cy], axisNameGap: place.gap } : {}),
      indicator: calcul.axes.map((axe, i) => ({ name: noms[i], max: calcul.max || 1, min: calcul.min })),
    },
    series: [{ type: 'radar', data: calcul.series.map((s) => ({ name: s.nom, value: s.valeurs.map((v) => (v === null ? 0 : v)) })) }],
  };
}
