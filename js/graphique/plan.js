// Tout ce qui précède le dessin : vérifier la définition et la source, échantillonner si le volume l'exige, calculer les séries et les formateurs. Le dessin à l'écran, l'image hors écran et le modèle Office
// partent du MÊME plan : un PNG, un aperçu et un graphique PowerPoint montrent les mêmes catégories dans le même ordre. Un plan refusé rend `{ ok: false, raison, ... }` avec les codes que l'hôte grise :
// `dessin` (forme ou réglage pas encore dessiné), `invalide`, `v1`, `colonne` (avec `colonne`), `vide`, `volume`. Jamais un dessin faux à la place d'un refus.
import { lireDefinition } from './definition.js';
import { dependancesDeDefinition } from './colonnes.js';
import { jour } from './donnees.js';
import { avecDerivees, rangsDeMarque } from './serie.js';
import { couleursDePalette } from './palettes.js';
import { formateurDe } from './nombres.js';
import { formeDe, FORMES_DESSINEES } from './registre.js';
import { SEUILS_VOLUME } from './seuils.js';

export { FORMES_DESSINEES, SEUILS_VOLUME };

// Les formes qu'Office ne sait pas tracer : leur modèle rend `image-seule` (le PNG reste possible quand la forme est dessinée).
export const SANS_OFFICE = ['treemap', 'sunburst', 'sankey', 'calendar', 'gantt', 'wordcloud', 'kpi', 'gauge', 'progress', 'pivot', 'heatmap', 'table', 'text', 'box'];

const SANS_GENRE = new Set(['any']);
const refus = (raison, details) => ({ ok: false, raison, ...details });

// La raison d'un refus de lecture, dans les codes de l'hôte : `v1` et `dessin` (forme inconnue) gardent leur nom ; le reste est `invalide` avec la raison précise en `detail`.
function refusDeLecture(lue) {
  if (lue.raison === 'v1') return refus('v1');
  if (lue.raison === 'forme') return refus('dessin', { detail: 'forme' });
  return refus('invalide', { detail: lue.raison, ...(lue.champ ? { champ: lue.champ } : {}) });
}

// Ce qui change le SENS du graphique (cumul, année précédente, 100 %, petits multiples) n'est pas dessiné : le refus vaut mieux qu'un graphique qui dit autre chose.
function refusDeSens(forme, definition) {
  if (definition.measureMode && definition.measureMode !== 'brut') return 'measureMode';
  return forme.refusDeSens ? forme.refusDeSens(definition) : null;
}

// Le sous-ensemble de la définition que la forme lit, sans les champs absents.
function restreinte(forme, definition) {
  const sortie = forme.restreinte(definition);
  Object.keys(sortie).forEach((cle) => { if (sortie[cle] === undefined) delete sortie[cle]; });
  return sortie;
}

// Les colonnes que le calcul lit dans les lignes (celles de la forme : un champ d'une autre forme n'est pas lu).
function colonnesLues(forme, definition) {
  const colonnes = [definition.dimension, definition.seriesColumn, ...forme.mesures(definition).map((m) => m.colonne)];
  return colonnes.filter((id) => typeof id === 'string' && id);
}

function genreAccepte(demande, reel) {
  return !demande || SANS_GENRE.has(reel) || reel === demande;
}

// Les colonnes demandées existent-elles dans la source, avec un genre qui convient ? `source.colonnes` est facultatif : sans lui, la première ligne dit quelles colonnes existent.
function verifierColonnes(forme, definition, source) {
  const dependances = dependancesDeDefinition(restreinte(forme, definition));
  if (dependances.jointures.length) return refus('colonne', { colonne: dependances.jointures[0], detail: 'jointure' });
  const colonnes = Array.isArray(source.colonnes) && source.colonnes.length ? source.colonnes : null;
  const genres = new Map((colonnes || []).map((c) => [c.id, c.genre]));
  for (const demande of dependances.colonnes) {
    const presente = colonnes ? genres.has(demande.id) : Object.prototype.hasOwnProperty.call(source.lignes[0], demande.id);
    if (!presente) return refus('colonne', { colonne: demande.id, detail: 'absente' });
    if (colonnes && !genreAccepte(demande.genre, genres.get(demande.id))) return refus('colonne', { colonne: demande.id, detail: 'genre' });
  }
  return { ok: true, genres };
}

// La forme se passe-t-elle de dimension ? Toujours (histogramme) ou selon la définition (radar en mode « colonnes »).
function sansDimension(forme, definition) {
  return typeof forme.sansDimension === 'function' ? !!forme.sansDimension(definition) : !!forme.sansDimension;
}

// Une dimension est obligatoire ; une mesure l'est sauf pour compter des lignes.
function verifierChamps(forme, definition) {
  if (!sansDimension(forme, definition) && typeof definition.dimension !== 'string') return refus('invalide', { detail: 'champ', champ: 'dimension' });
  const manque = forme.mesures(definition).find((m) => m.agregat !== 'count' && typeof m.colonne !== 'string');
  return manque ? refus('invalide', { detail: 'champ', champ: manque.champ || 'measure' }) : null;
}

// « Un point par ligne » au-delà du seuil : un point sur k, régulièrement, premier et dernier compris ; rend les rangs gardés (dans la source) ou `null` sans échantillon.
function rangsEchantillon(nombre) {
  if (nombre <= SEUILS_VOLUME.echantillon) return null;
  const garde = SEUILS_VOLUME.echantillon;
  const rangs = [];
  for (let i = 0; i < garde; i += 1) rangs.push(Math.round((i * (nombre - 1)) / (garde - 1)));
  return rangs;
}

// Sans `source.colonnes`, le genre de la dimension se lit sur ses valeurs (200 au plus) : des nombres se trient comme des nombres, des dates `AAAA-MM-JJ` comme des dates, le reste garde l'ordre des lignes.
function genreInfere(lignes, id) {
  let genre = null;
  let vus = 0;
  for (let i = 0; i < lignes.length && vus < 200; i += 1) {
    const valeur = lignes[i][id];
    if (valeur === null || valeur === undefined) continue;
    vus += 1;
    const lu = typeof valeur === 'number' ? 'number' : (jour(valeur) !== null && /^\d{4}-\d{2}-\d{2}/.test(valeur) ? 'date' : 'text');
    if (genre !== null && genre !== lu) return 'any';
    genre = lu;
  }
  return genre || 'any';
}

// Les contrôles de la définition et de la source avant tout calcul : forme dessinée, réglages, champs obligatoires, source, colonnes. Rend le refus, ou `{ ok: true, forme, definition, genres }`.
function verifier(lue, source) {
  const definition = lue.definition;
  const forme = FORMES_DESSINEES.includes(definition.type) ? formeDe(definition.type) : null;
  if (!forme) return refus('dessin', { detail: 'forme', forme: definition.type });
  const sens = refusDeSens(forme, definition);
  if (sens) return refus('dessin', { detail: 'reglage', champ: sens });
  const champs = verifierChamps(forme, definition);
  if (champs) return champs;
  if (!source || !Array.isArray(source.lignes)) return refus('invalide', { detail: 'source' });
  if (!source.lignes.length) return refus('vide');
  if (source.lignes.length > SEUILS_VOLUME.plafond) return refus('volume', { detail: 'lignes', nombre: source.lignes.length, plafond: SEUILS_VOLUME.plafond });
  const verifiees = verifierColonnes(forme, definition, source);
  return verifiees.ok ? { ok: true, forme, definition, genres: verifiees.genres } : verifiees;
}

// Le plan d'un dessin. `source` : { lignes, colonnes?, reglages? } ; `langue` : 'fr' | 'en'.
export function preparer(brute, source, langue) {
  const lue = lireDefinition(brute);
  if (!lue.ok) return refusDeLecture(lue);
  const controle = verifier(lue, source);
  if (!controle.ok) return controle;
  const { forme, definition } = controle;
  const mesures = forme.mesures(definition);
  const ordre = forme.parLigne(definition) ? rangsEchantillon(source.lignes.length) : null;
  const lignes = avecDerivees(ordre ? ordre.map((rang) => source.lignes[rang]) : source.lignes, colonnesLues(forme, definition));
  const genres = controle.genres.size || sansDimension(forme, definition) ? controle.genres : new Map([[definition.dimension, genreInfere(lignes, definition.dimension)]]);
  const calcul = forme.calculer(definition, lignes, genres, langue);
  const trop = forme.volume(definition, calcul);
  if (trop) return refus('volume', trop);
  const rien = forme.vide ? forme.vide(calcul) : null;
  if (rien) return refus('vide', { detail: rien });
  const sortie = {
    ok: true, definition, langue, calcul, lignes, ordre,
    formateurs: mesures.map((m) => formateurDe({ ...definition, aggFn: m.agregat }, m.colonne, source, langue)),
    palette: definition.colors || couleursDePalette(definition.palette),
    nonDessines: forme.nonDessines ? forme.nonDessines(definition) : [],
    ignores: lue.ignores,
  };
  if (ordre) sortie.echantillon = { sur: source.lignes.length, tires: ordre.length };
  return sortie;
}

// Les rangs d'une liste de rangs du plan ramenés à la source : avec un échantillon, les rangs de l'échantillon deviennent ceux de `source.lignes`.
export function versLaSource(plan, rangs) {
  return plan.ordre ? rangs.map((rang) => plan.ordre[rang]) : rangs;
}

// Les rangs (dans `source.lignes`) des lignes qu'une marque couvre : la catégorie `indexCategorie` et, quand une colonne découpe en séries, la série `indexSerie`.
export function rangsDeLaMarque(plan, indexCategorie, indexSerie) {
  return versLaSource(plan, rangsDeMarque(plan.definition, plan.lignes, plan.calcul, indexCategorie, indexSerie, plan.langue));
}
