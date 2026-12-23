// L'option ECharts des barres, de la courbe et de l'aire, à partir des séries calculées (serie.js). Même construction que `renderChart` de Grist BI (js/charts.js) pour ces trois formes, que l'essai compare
// pixel par pixel : axe de catégories, axe de valeurs au libellé compact, infobulle d'axe au format complet, légende défilante dès qu'il y a plusieurs séries, barres horizontales (catégories de haut en bas),
// empilé (infobulle avec le total), empilé à 100 % (parts de chaque catégorie, axe de 0 à 100 %), courbe lissée ou en escalier, aire (plus opaque quand elle est empilée), étiquettes de valeur (au-dessus,
// dans le segment d'une pile) et une couleur par point d'une série unique.
import { echapper, nomDeCategorie, texte } from './textes.js';
import { couleurDeTexteSur, partsEmpilees } from './parts.js';
import { lesMesures } from './serie.js';

export const GRILLE = { containLabel: true, left: 8, right: 16, top: 24, bottom: 8 };

// Empilé : seulement avec plusieurs séries, et pour les barres ou l'AIRE (une courbe sans remplissage empilée serait une courbe cumulée, un autre graphique).
export function estEmpile(definition, calcul) {
  if (!definition.stacked || calcul.series.length < 2) return false;
  return definition.type === 'bar' || (definition.type === 'line' && !!definition.areaFill);
}

// 100 % : chaque catégorie ramenée à ses parts, pour comparer la COMPOSITION plutôt que la hauteur. Seulement quand la pile est dessinée ; sans pile le réglage n'a rien à dire.
export function estEnPourcent(definition, calcul) {
  return !!definition.stackPercent && estEmpile(definition, calcul);
}

// Une couleur par POINT (`varyColors`) : seulement pour les barres d'une série unique (une seule mesure, pas de colonne de séries), les couleurs de la palette dans l'ordre des catégories. Elle passe avant la
// couleur de la mesure : une couleur par point est un choix plus fin qu'une couleur par série.
export function variesCouleurs(definition) {
  return !!definition.varyColors && definition.type === 'bar' && !definition.seriesColumn && lesMesures(definition).length === 1;
}

// Les couleurs de séries : celles de la palette dans l'ordre ; la couleur d'une mesure (`measures[].color`) prend la place de sa série.
function couleurs(calcul, palette) {
  if (!calcul.series.some((s) => s.couleur)) return palette;
  return calcul.series.map((s, i) => s.couleur || palette[i % palette.length]);
}

// Une ligne de l'infobulle d'une pile ordinaire : la valeur de la série, et ce qu'elle ajoute au total (une valeur qui n'est pas un nombre n'ajoute rien).
function ligneDePile(p, formateur) {
  const v = Number(p.value);
  const fini = Number.isFinite(v);
  return { ligne: `${p.marker}${echapper(p.seriesName)} : ${fini ? formateur.format(v) : '–'}`, ajout: fini ? v : 0 };
}

// Une ligne de l'infobulle d'une pile à 100 % : la part (la valeur dessinée) puis la valeur brute entre parenthèses, gardée dans `data.raw` ; le total est celui des valeurs brutes.
function ligneDeParts(p, formateur) {
  const brute = p.data && p.data.raw;
  const fini = Number.isFinite(Number(brute));
  const detail = brute != null ? ` (${formateur.format(brute) || '–'})` : '';
  return { ligne: `${p.marker}${echapper(p.seriesName)} : ${formateur.percent(Number(p.value))}${detail}`, ajout: fini ? Number(brute) : 0 };
}

// L'infobulle d'une pile : une ligne par série puis le TOTAL de la catégorie, la seule chose qu'on ne lit pas sur la hauteur d'une pile. Les noms sont des données de la table : échappés.
function infobulleEmpilee(formateur, langue, enPourcent) {
  const une = enPourcent ? ligneDeParts : ligneDePile;
  return {
    trigger: 'axis',
    formatter: (parametres) => {
      const liste = Array.isArray(parametres) ? parametres : [parametres];
      if (!liste.length) return '';
      const lues = liste.map((p) => une(p, formateur));
      const somme = lues.reduce((total, l) => total + l.ajout, 0);
      const tete = echapper(liste[0].axisValueLabel != null ? liste[0].axisValueLabel : liste[0].name);
      return `${tete}<br/>${lues.map((l) => l.ligne).join('<br/>')}<br/><b>${echapper(texte(langue, 'total'))} : ${formateur.format(somme)}</b>`;
    },
  };
}

function formeDeCourbe(definition) {
  if (definition.type !== 'line') return {};
  if (definition.lineShape === 'smooth') return { smooth: 0.35 };
  return definition.lineShape === 'step' ? { step: 'middle' } : {};
}

// Les étiquettes de valeur d'une série (`valueLabels`) : au-dessus de la barre ou du point, à droite d'une barre horizontale, DANS le segment d'une pile avec le texte noir ou blanc qui contraste avec la
// couleur de la série ; compactes (le format d'axe) ou en % sur une pile à 100 %. Une valeur absente, et un zéro dans une pile, n'écrivent rien ; celles qui se recouvrent sont masquées. Sans pile la couleur
// du texte est celle du thème (habillage.js).
function etiquettes(type, formateur, ctx) {
  const dedans = ctx.empile;
  const label = {
    show: true,
    position: dedans ? 'inside' : (type === 'bar' && ctx.horizontal ? 'right' : 'top'),
    fontSize: 10,
    formatter: (p) => {
      const v = Number(p.value);
      if (p.value == null || !Number.isFinite(v) || (dedans && v === 0)) return '';
      return ctx.enPourcent ? formateur.percent(v) : (formateur.axis(v) || '');
    },
  };
  if (dedans) label.color = couleurDeTexteSur(ctx.couleur);
  return { label, labelLayout: { hideOverlap: true } };
}

// Les parts de chaque série d'une pile à 100 % : celles des séries EMPILÉES seulement (une courbe d'un graphique en barres reste en valeurs, elle n'est pas dans la pile).
function partsParSerie(definition, calcul) {
  const base = definition.type === 'line' ? 'line' : 'bar';
  const rangs = calcul.series.map((s, i) => i).filter((i) => (calcul.series[i].type || base) === base);
  const parts = partsEmpilees(rangs.map((i) => calcul.series[i].values));
  const sortie = calcul.series.map(() => null);
  rangs.forEach((i, k) => { sortie[i] = parts[k]; });
  return sortie;
}

// Les points d'une série : leurs valeurs, ou, sur une pile à 100 %, leur part (0 pour une valeur absente, qu'une pile ne supporte pas à `null`) avec la valeur brute gardée pour l'infobulle.
function pointsDeSerie(serie, parts, empile) {
  if (parts) return serie.values.map((v, i) => ({ value: parts[i] === null ? 0 : parts[i], raw: v }));
  return serie.values.map((v) => (empile && v === null ? 0 : v));
}

// Une série ECharts. Une courbe d'un graphique en barres (mesure de type « courbe ») n'est ni empilée ni remplie. Une valeur absente d'une pile vaut 0 : ECharts empile sur la valeur de la série du dessous,
// et un `null` y romprait la bande de TOUTES les séries au-dessus.
function serieEcharts(definition, serie, ctx) {
  const base = definition.type === 'line' ? 'line' : 'bar';
  const type = serie.type || base;
  const sortie = { type, name: serie.name, data: pointsDeSerie(serie, ctx.parts, ctx.empile) };
  if (ctx.formateurSerie) sortie.tooltip = { valueFormatter: (v) => ctx.formateurSerie.format(v) || '–' };
  if (type === 'line') {
    Object.assign(sortie, { symbolSize: 8 }, definition.type === 'line' ? formeDeCourbe(definition) : {});
    if (definition.type === 'line' && definition.areaFill) sortie.areaStyle = { opacity: ctx.empile ? 0.65 : 0.25 };
  }
  if (ctx.empile && type === base) sortie.stack = 'total';
  if (ctx.parCouleur && type === 'bar') sortie.colorBy = 'data';
  if (definition.valueLabels) Object.assign(sortie, etiquettes(type, ctx.formateurSerie || ctx.formateur, ctx));
  return sortie;
}

// `contexte` : { formateurs: [un par mesure], palette, langue }. Rend l'option, pas encore habillée du thème (habillage.js).
export function optionCartesienne(definition, calcul, contexte) {
  const formateur = contexte.formateurs[0];
  const plusieurs = calcul.series.length > 1;
  const empile = estEmpile(definition, calcul);
  const enPourcent = estEnPourcent(definition, calcul);
  const noms = calcul.categories.map((c) => nomDeCategorie(c, contexte.langue));
  const valeurs = enPourcent
    ? { type: 'value', min: 0, max: 100, axisLabel: { formatter: (v) => formateur.percent(v) } }
    : { type: 'value', axisLabel: { formatter: formateur.axis } };
  const horizontal = definition.type === 'bar' && !!definition.horizontal;
  const categories = horizontal
    ? { type: 'category', inverse: true, data: noms, axisLabel: { width: 110, overflow: 'truncate' } }
    : { type: 'category', data: noms };
  const parMesure = contexte.formateurs.length > 1;
  const couleursDeSeries = couleurs(calcul, contexte.palette);
  const parts = enPourcent ? partsParSerie(definition, calcul) : null;
  return {
    color: variesCouleurs(definition) ? contexte.palette : couleursDeSeries,
    grid: plusieurs ? { ...GRILLE, top: 40 } : GRILLE,
    legend: plusieurs ? { top: 0, type: 'scroll' } : undefined,
    tooltip: empile ? infobulleEmpilee(formateur, contexte.langue, enPourcent) : { trigger: 'axis', valueFormatter: (v) => formateur.format(v) || '–' },
    ...(horizontal ? { xAxis: valeurs, yAxis: categories } : { xAxis: categories, yAxis: valeurs }),
    series: calcul.series.map((serie, i) => serieEcharts(definition, serie, {
      empile, enPourcent, horizontal, formateur, parCouleur: variesCouleurs(definition),
      parts: parts && parts[i],
      formateurSerie: parMesure ? contexte.formateurs[i] : null,
      couleur: couleursDeSeries[i % couleursDeSeries.length],
    })),
  };
}
