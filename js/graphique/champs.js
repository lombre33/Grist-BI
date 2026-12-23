// Les champs du panneau de création, forme par forme : ce que la personne règle, dans quel ordre, avec quelles colonnes possibles. Pur : ni page, ni DOM, ni Grist ; le panneau (panneau.js) les dessine.
// Un champ : { id, sorte, portee?, requis?, avance?, valeurs?, aucun?, min?, derivees? }. `sorte` : colonne (une colonne de la table), colonnes (plusieurs), agregat, choix (valeurs fermées), valeur (une
// valeur d'une colonne), case, texte, entier. `portee` : les colonnes permises (`nombre` ou `axe`). Les noms d'id sont ceux de la définition (voir definition.js) : un champ posé ici s'écrit tel quel.
import { AGREGAT_AUCUN, DERIVEES_DATE, VERSION } from './formes.js';
import { PALETTES } from './palettes.js';

export const AXES_RADAR_MIN = 3;
const PORTEES = { nombre: ['number', 'any'], axe: ['text', 'number', 'bool', 'date', 'any'] };
const TRIS = ['value-desc', 'value-asc', 'label', 'axis'];
const colonne = (id, portee, plus) => ({ id, sorte: 'colonne', portee, ...plus });
const agregat = (id, plus) => ({ id, sorte: 'agregat', ...plus });
const choix = (id, valeurs, plus) => ({ id, sorte: 'choix', valeurs, avance: true, ...plus });
const caseACocher = (id, plus) => ({ id, sorte: 'case', avance: true, ...plus });
const titre = { id: 'title', sorte: 'texte', avance: true };
const palette = choix('palette', Object.keys(PALETTES));
const tri = choix('sortMode', TRIS, { aucun: true });

// Les champs de chaque type, selon la définition en cours (un champ peut n'exister que si un autre est réglé : « empiler » demande des séries).
const CHAMPS = {
  bar: (d) => [
    colonne('dimension', 'axe', { requis: true, derivees: true }), agregat('aggFn', { aucun: true }),
    ...(d.aggFn === 'count' ? [] : [colonne('measure', 'nombre', { requis: true })]),
    colonne('seriesColumn', 'axe'), caseACocher('horizontal'), ...(d.seriesColumn ? [caseACocher('stacked')] : []), ...(d.seriesColumn && d.stacked ? [caseACocher('stackPercent')] : []),
    ...(d.seriesColumn ? [] : [caseACocher('varyColors')]), caseACocher('valueLabels'), tri, palette, titre,
  ],
  line: (d) => [
    colonne('dimension', 'axe', { requis: true, derivees: true }), agregat('aggFn', { aucun: true }),
    ...(d.aggFn === 'count' ? [] : [colonne('measure', 'nombre', { requis: true })]),
    colonne('seriesColumn', 'axe'), caseACocher('areaFill'), ...(d.areaFill && d.seriesColumn ? [caseACocher('stacked')] : []), ...(d.areaFill && d.seriesColumn && d.stacked ? [caseACocher('stackPercent')] : []),
    choix('lineShape', ['smooth', 'step'], { aucun: true }), caseACocher('valueLabels'), tri, palette, titre,
  ],
  pie: (d) => [
    colonne('dimension', 'axe', { requis: true, derivees: true }), agregat('aggFn'),
    ...(d.aggFn === 'count' ? [] : [colonne('measure', 'nombre', { requis: true })]),
    caseACocher('donut'), caseACocher('showPct'), tri, palette, titre,
  ],
  scatter: (d) => [
    colonne('dimension', 'axe', { requis: true }), agregat('aggFn', { aucun: true }),
    colonne('measure', 'nombre', { requis: true }), colonne('measureY', 'nombre', { requis: true }),
    colonne('measureSize', 'nombre'), ...(d.measureSize ? [agregat('aggFnSize', { avance: true })] : []),
    colonne('seriesColumn', 'axe'), palette, titre,
  ],
  combo: (d) => [
    colonne('dimension', 'axe', { requis: true, derivees: true }), agregat('aggFn'),
    ...(d.aggFn === 'count' ? [] : [colonne('measure', 'nombre', { requis: true })]),
    choix('comboMode', ['pareto'], { aucun: true, avance: false }),
    ...(d.comboMode === 'pareto' ? [] : [colonne('measureY', 'nombre', { requis: true }), agregat('aggFnY', { avance: true })]),
    tri, palette, titre,
  ],
  funnel: (d) => [
    colonne('dimension', 'axe', { requis: true }), agregat('aggFn'),
    ...(d.aggFn === 'count' ? [] : [colonne('measure', 'nombre', { requis: true })]), tri, palette, titre,
  ],
  waterfall: (d) => [
    colonne('dimension', 'axe', { requis: true, derivees: true }), agregat('aggFn'),
    ...(d.aggFn === 'count' ? [] : [colonne('measure', 'nombre', { requis: true })]), caseACocher('total'), palette, titre,
  ],
  histogram: () => [colonne('measure', 'nombre', { requis: true }), { id: 'bins', sorte: 'entier', min: 2, max: 60, avance: true }, palette, titre],
  radar: (d) => [
    choix('radarAxisMode', ['dimension', 'columns'], { avance: false }),
    ...(d.radarAxisMode === 'columns'
      ? [{ id: 'radarAxes', sorte: 'colonnes', portee: 'nombre', requis: true, min: AXES_RADAR_MIN }]
      : [colonne('dimension', 'axe', { requis: true }), agregat('aggFn'), ...(d.aggFn === 'count' ? [] : [colonne('measure', 'nombre', { requis: true })]),
        ...(!d.radarEntityColumn || d.seriesColumn ? [colonne('seriesColumn', 'axe', { avance: true })] : [])]),
    ...(d.radarAxisMode === 'columns' || !d.seriesColumn || d.radarEntityColumn ? [colonne('radarEntityColumn', 'axe', { avance: true })] : []),
    ...(d.radarEntityColumn ? [{ id: 'radarEntityValue', sorte: 'valeur', requis: true, avance: true }, caseACocher('radarCompareAverage')] : []),
    palette, titre,
  ],
};

// Les types que le panneau sait régler : ceux du catalogue ci-dessus.
export const TYPES = Object.keys(CHAMPS);
export const champsDe = (definition) => (CHAMPS[definition && definition.type] ? CHAMPS[definition.type](definition) : []);

// Les valeurs permises d'un champ à choix (« aucun » en plus pour ceux qui peuvent rester vides), les agrégats compris.
export function valeursDe(champ, type) {
  if (champ.sorte !== 'agregat') return champ.valeurs;
  const base = ['sum', 'avg', 'count', 'min', 'max'];
  return champ.aucun && ['bar', 'line', 'scatter'].includes(type) ? [...base, AGREGAT_AUCUN] : base;
}

// Le genre d'une colonne que l'hôte n'a pas décrite : lu sur ses valeurs (200 au plus), `any` si elles se contredisent.
export function genreInfere(lignes, id) {
  let genre = null;
  let vus = 0;
  for (let i = 0; i < lignes.length && vus < 200; i += 1) {
    const valeur = lignes[i] ? lignes[i][id] : undefined;
    if (valeur === null || valeur === undefined || valeur === '') continue;
    vus += 1;
    let lu = 'text';
    if (typeof valeur === 'number') lu = 'number';
    else if (typeof valeur === 'boolean') lu = 'bool';
    else if (typeof valeur === 'string' && /^\d{4}-\d{2}-\d{2}/.test(valeur)) lu = 'date';
    if (genre !== null && genre !== lu) return 'any';
    genre = lu;
  }
  return genre || 'any';
}

// Les colonnes de la table avec leur genre : celui que l'hôte donne, sinon celui que les valeurs disent. Une colonne `id` de Grist (numéro de ligne) n'est jamais proposée.
export function colonnesDe(source) {
  const lignes = Array.isArray(source && source.lignes) ? source.lignes : [];
  const donnees = Array.isArray(source && source.colonnes) && source.colonnes.length ? source.colonnes : null;
  const ids = donnees ? donnees.map((c) => c.id) : Object.keys(lignes[0] || {});
  return ids.filter((id) => id !== 'id').map((id) => ({ id, genre: donnees ? (donnees.find((c) => c.id === id).genre || 'any') : genreInfere(lignes, id) }));
}

// Les colonnes qu'un champ propose : celles de sa portée, plus, pour une dimension, les dérivées d'une colonne de dates (`Date.Annee`).
export function colonnesPour(champ, colonnes) {
  const permis = PORTEES[champ.portee] || PORTEES.axe;
  const liste = colonnes.filter((c) => permis.includes(c.genre));
  if (!champ.derivees) return liste;
  const derivees = colonnes.filter((c) => c.genre === 'date').flatMap((c) => DERIVEES_DATE.map((d) => ({ id: `${c.id}.${d}`, genre: 'number', derivee: d, de: c.id })));
  return [...liste, ...derivees];
}

// Les valeurs distinctes d'une colonne (des textes, 200 au plus, dans l'ordre d'apparition) : celles qu'un radar peut comparer.
export function valeursDeColonne(lignes, id) {
  const vues = new Set();
  for (const ligne of lignes) {
    const valeur = ligne ? ligne[id] : undefined;
    if (typeof valeur === 'string' && valeur !== '') vues.add(valeur);
    if (vues.size >= 200) break;
  }
  return Array.from(vues);
}

// La colonne qui donne le mieux une catégorie (2 à 12 valeurs distinctes de texte, sinon une date, sinon la première du genre) et la première mesure qui n'est pas un numéro.
function premiere(colonnes, genres, lignes, apte) {
  const dans = colonnes.filter((c) => genres.includes(c.genre));
  return dans.find((c) => apte(c, lignes)) || dans[0] || null;
}
const peuDeValeurs = (c, lignes) => {
  const vues = new Set();
  for (const ligne of lignes) { if (ligne && ligne[c.id] !== null && ligne[c.id] !== undefined) vues.add(ligne[c.id]); if (vues.size > 12) return false; }
  return vues.size >= 2;
};

// Une définition de départ pour un type, d'après les colonnes : de quoi voir tout de suite un dessin (somme de la première mesure par la première catégorie), jamais plus.
export function defautsDe(type, colonnes, lignes) {
  const sortie = { v: VERSION, type };
  const axe = premiere(colonnes, ['text', 'bool'], lignes, peuDeValeurs) || premiere(colonnes, ['date'], lignes, () => true);
  const nombres = colonnes.filter((c) => c.genre === 'number');
  const mesure = nombres[0] || null;
  if (type === 'histogram') return mesure ? { ...sortie, measure: mesure.id } : sortie;
  if (type === 'radar') return axe ? { ...sortie, radarAxisMode: 'dimension', dimension: axe.id, ...(mesure ? { aggFn: 'sum', measure: mesure.id } : { aggFn: 'count' }) } : sortie;
  if (axe) sortie.dimension = axe.id;
  sortie.aggFn = mesure ? 'sum' : 'count';
  if (mesure) sortie.measure = mesure.id;
  if (type === 'scatter' && nombres[1]) sortie.measureY = nombres[1].id;
  if (type === 'combo' && nombres[1]) sortie.measureY = nombres[1].id;
  if (type === 'combo') sortie.aggFnY = 'sum';
  return sortie;
}

// Pose (ou retire, quand la valeur est vide) un champ : une définition NEUVE, l'ancienne n'est jamais modifiée.
export function poser(definition, id, valeur) {
  const sortie = { ...definition };
  const vide = valeur === '' || valeur === undefined || valeur === null || valeur === false || (Array.isArray(valeur) && !valeur.length) || (typeof valeur === 'number' && Number.isNaN(valeur));
  if (vide) delete sortie[id]; else sortie[id] = valeur;
  // Changer de colonne d'entité efface la valeur comparée (elle appartenait à l'autre colonne).
  if (id === 'radarEntityColumn') { delete sortie.radarEntityValue; delete sortie.radarCompareAverage; }
  return sortie;
}

// Les réglages que la définition connaît (`CHAMPS_CONNUS`) et que le panneau ne propose pas : ils ne viennent que d'une définition qu'on OUVRE pour la modifier (une tuile de Grist BI) et se gardent
// tels quels, jamais effacés en silence ; le module les dessine, les refuse ou dit qu'il ne les dessine pas encore, et le panneau le répète (`refus.*`). Un essai vérifie que cette liste et le
// catalogue de chaque forme couvrent EXACTEMENT les champs connus : un champ ajouté à la définition oblige à choisir (le proposer, ou le garder tel quel).
export const HORS_PANNEAU = ['colorByTarget', 'colors', 'columnDimension', 'columns', 'dateColumn', 'drillCrossFilter', 'drillDimension', 'drillDimensions', 'endColumn', 'gaugeMax', 'gaugeMin', 'goodPct', 'kpiSparkline', 'measureMode',
  'measures', 'numberFormat', 'pivotHeat', 'refLine', 'refValue', 'smallMultiples', 'startColumn', 'target', 'targetAgg', 'targetColumn', 'targetDir', 'text', 'threshold', 'titleKey', 'titleVars', 'trendDimension',
  'warnPct', 'wordCloudSplit'];

// La définition à rendre : le type, la version, la table, les champs que la forme montre (un « donut » laissé sur des barres n'est jamais écrit) et les réglages hors panneau d'une définition ouverte.
export function nettoyer(definition) {
  const sortie = { v: VERSION, type: definition.type };
  if (typeof definition.table === 'string' && definition.table) sortie.table = definition.table;
  for (const champ of champsDe(definition)) if (definition[champ.id] !== undefined) sortie[champ.id] = definition[champ.id];
  for (const id of HORS_PANNEAU) if (Object.prototype.hasOwnProperty.call(definition, id) && definition[id] !== undefined) sortie[id] = definition[id];
  return sortie;
}

// Ce qui manque pour dessiner : les champs obligatoires vides (et, pour un radar en colonnes, moins de `AXES_RADAR_MIN` colonnes). Rend la liste des ids.
export function manquants(definition) {
  return champsDe(definition).filter((c) => {
    if (!c.requis) return false;
    const v = definition[c.id];
    return c.sorte === 'colonnes' ? !Array.isArray(v) || v.length < (c.min || 1) : v === undefined || v === '';
  }).map((c) => c.id);
}
