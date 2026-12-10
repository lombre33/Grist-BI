// L'option ECharts du graphique barres + courbe à double axe, même construction que la branche `combo` de `renderChart` (js/charts.js) : barres sur l'axe de gauche, courbe sur celui de droite, chaque série
// formate SA colonne (infobulle par série), légende défilante, infobulle d'axe. En Pareto l'axe de droite est fixe de 0 à 100 % et un repère pointillé marque 80 %.
// Les noms de la légende sont les noms de colonnes seuls ; l'agrégat n'y est ajouté que si les deux séries portent la même colonne (elles ne se distingueraient plus).
import { nomDeCategorie, texte } from './textes.js';
import { GRILLE } from './option-cartesien.js';

function nomsDesSeries(definition, calcul, langue) {
  const colonneBarres = definition.measure === undefined ? texte(langue, 'lignes') : String(definition.measure);
  if (calcul.mode === 'pareto') return { barres: colonneBarres, courbe: texte(langue, 'cumul') };
  const agregatBarres = definition.aggFn || 'sum';
  const agregatCourbe = definition.aggFnY || agregatBarres;
  const memeColonne = definition.measure === definition.measureY;
  const courbe = definition.measureY === undefined ? texte(langue, 'lignes') : String(definition.measureY);
  return {
    barres: memeColonne ? `${colonneBarres} (${texte(langue, agregatBarres)})` : colonneBarres,
    courbe: memeColonne ? `${courbe} (${texte(langue, agregatCourbe)})` : courbe,
  };
}

const MARQUE_80 = { silent: true, symbol: 'none', data: [{ yAxis: 80 }], lineStyle: { type: 'dashed', width: 1 }, label: { show: false } };

// `contexte` : { formateurs: [barres, courbe?], palette, langue }.
export function optionCombo(definition, calcul, contexte) {
  const pareto = calcul.mode === 'pareto';
  const [fBarres, fCourbe] = contexte.formateurs;
  const noms = nomsDesSeries(definition, calcul, contexte.langue);
  const valeurCourbe = pareto
    ? (v) => (Number.isFinite(Number(v)) ? fBarres.percent(Number(v)) : '–')
    : (v) => fCourbe.format(v) || '–';
  return {
    color: contexte.palette,
    grid: { ...GRILLE, top: 40 },
    legend: { top: 0, type: 'scroll' },
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', data: calcul.categories.map((c) => nomDeCategorie(c, contexte.langue)) },
    yAxis: [
      { type: 'value', axisLabel: { formatter: fBarres.axis } },
      {
        type: 'value',
        position: 'right',
        splitLine: { show: false },
        axisLabel: { formatter: pareto ? (v) => fBarres.percent(v) : fCourbe.axis },
        ...(pareto ? { min: 0, max: 100 } : {}),
      },
    ],
    series: [
      { type: 'bar', name: noms.barres, yAxisIndex: 0, tooltip: { valueFormatter: (v) => fBarres.format(v) || '–' }, data: calcul.bars },
      {
        type: 'line', name: noms.courbe, yAxisIndex: 1, symbolSize: 8, z: 3,
        tooltip: { valueFormatter: valeurCourbe }, data: calcul.line,
        ...(pareto ? { markLine: MARQUE_80 } : {}),
      },
    ],
  };
}
