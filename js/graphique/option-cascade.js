// L'option ECharts d'une cascade, même construction que la branche `waterfall` de `renderChart` (js/charts.js) : une pile de barres dont la base est invisible, hausses en vert, baisses en rouge (les couleurs
// fixes de la palette standard, jamais celles de la palette choisie), une ligne d'infobulle par catégorie (sa variation signée sous la bonne légende). `total` ajoute une dernière marche qui va de zéro au cumul final.
import { echapper, nomDeCategorie, texte } from './textes.js';
import { GRILLE } from './option-cartesien.js';
import { PALETTES } from './palettes.js';
import { marches } from './serie-cascade.js';

const HAUSSE = PALETTES.standard[2];
const BAISSE = PALETTES.standard[7];
const PILE = 'cascade';

const invisible = { color: 'transparent' };

// Les séries empilées : la base (invisible), la hausse, la baisse ; les séries du côté négatif ne sont ajoutées que si le cumul passe sous zéro ; puis le total (une barre seule, de zéro au cumul final).
function lesSeries(m, noms, couleurTotal, nombre, avecTotal) {
  const serie = (name, data, style, extra = {}) => ({ name, type: 'bar', stack: PILE, itemStyle: style, data, ...extra });
  const series = [serie(noms.base, m.base, invisible, { tooltip: { show: false } })];
  if (m.baseBas) series.push(serie(noms.base, m.baseBas, invisible, { tooltip: { show: false } }));
  series.push(serie(noms.hausse, m.hausse, { color: HAUSSE }));
  if (m.hausseBas) series.push(serie(noms.hausse, m.hausseBas, { color: HAUSSE }));
  series.push(serie(noms.baisse, m.baisse, { color: BAISSE }));
  if (m.baisseBas) series.push(serie(noms.baisse, m.baisseBas, { color: BAISSE }));
  if (avecTotal) series.push(serie(noms.total, Array.from({ length: nombre + 1 }, (_, i) => (i === nombre ? m.final : null)), { color: couleurTotal }));
  return series;
}

// L'infobulle : le nom de la catégorie, puis UNE ligne — sa variation signée sous la légende « Hausse » ou « Baisse » (la base invisible et l'autre série à 0 n'y paraissent pas). Les noms sont échappés.
function infobulle(points, noms, formateur, nomsDeCategories, avecTotal, final) {
  return {
    trigger: 'axis',
    formatter: (parametres) => {
      const liste = Array.isArray(parametres) ? parametres : [parametres];
      const rang = liste.length ? liste[0].dataIndex : -1;
      if (rang < 0) return '';
      const total = avecTotal && rang === points.length;
      if (!total && !points[rang]) return '';
      const valeur = total ? final : points[rang].value;
      const nom = total ? noms.total : (valeur < 0 ? noms.baisse : noms.hausse);
      const touche = liste.find((p) => p.seriesName === nom);
      return `${echapper(nomsDeCategories[rang])}<br/>${touche ? touche.marker : ''}${echapper(nom)} : ${formateur.format(valeur) || '–'}`;
    },
  };
}

// `calcul` : { points: [{ dimension, value }] } ; `contexte` : { formateurs: [mesure], palette, langue }.
export function optionCascade(definition, calcul, contexte) {
  const formateur = contexte.formateurs[0];
  const avecTotal = !!definition.total;
  const m = marches(calcul.points);
  const noms = { base: texte(contexte.langue, 'base'), hausse: texte(contexte.langue, 'hausse'), baisse: texte(contexte.langue, 'baisse'), total: texte(contexte.langue, 'total') };
  const categories = calcul.points.map((p) => nomDeCategorie(p.dimension, contexte.langue));
  const axe = avecTotal ? [...categories, noms.total] : categories;
  return {
    color: contexte.palette,
    grid: { ...GRILLE, top: 40 },
    legend: { top: 0, data: avecTotal ? [noms.hausse, noms.baisse, noms.total] : [noms.hausse, noms.baisse] },
    tooltip: infobulle(calcul.points, noms, formateur, axe, avecTotal, m.final),
    xAxis: { type: 'category', data: axe },
    yAxis: { type: 'value', axisLabel: { formatter: formateur.axis } },
    series: lesSeries(m, noms, contexte.palette[0], calcul.points.length, avecTotal),
  };
}
