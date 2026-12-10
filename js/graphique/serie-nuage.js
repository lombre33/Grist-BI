// Le calcul d'un nuage de points ou de bulles : un point par catégorie (X = `measure`, Y = `measureY`, même agrégat `aggFn`, taille = `measureSize` avec `aggFnSize`), ou un point par ligne avec « aucun ».
// Une colonne `seriesColumn` donne une COULEUR (et une entrée de légende) par valeur : chaque jeu de points est calculé sur ses seules lignes. Comme dans Grist BI, un point sans X ou sans Y ne peut pas se
// placer et est écarté (compté dans `saute`) ; une taille absente est `null` (pas de bulle), jamais 0. Chaque point garde les rangs (dans les lignes du plan) de ses lignes : de quoi relier un clic aux lignes.
import { agreger } from './donnees.js';
import { AGREGAT_AUCUN } from './formes.js';
import { nomDeSerie } from './textes.js';

const fini = (valeur) => (typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null);

// Les mesures d'un nuage, dans l'ordre : X, Y, puis la taille quand la tuile en a une. Chacune dit le champ de la définition qui la porte.
export function mesuresDuNuage(definition) {
  const base = definition.aggFn || 'sum';
  const liste = [{ colonne: definition.measure, agregat: base, champ: 'measure' }, { colonne: definition.measureY, agregat: base, champ: 'measureY' }];
  if (definition.measureSize) liste.push({ colonne: definition.measureSize, agregat: definition.aggFnSize || base, champ: 'measureSize' });
  return liste;
}

// Un point par ligne : les valeurs de la ligne telles quelles (une cellule qui n'est pas un nombre vaut `null`).
function pointsParLigne(lignes, rangs, definition, mesures) {
  return rangs.map((rang) => {
    const ligne = lignes[rang];
    const point = { dimension: ligne[definition.dimension] ?? null, x: fini(ligne[mesures[0].colonne]), y: fini(ligne[mesures[1].colonne]), rangs: [rang] };
    if (mesures[2]) point.taille = fini(ligne[mesures[2].colonne]);
    return point;
  });
}

// Un point par valeur de la dimension (ordre de première apparition) : chaque mesure est agrégée sur les lignes du groupe.
function pointsAgreges(lignes, rangs, definition, mesures) {
  const groupes = new Map();
  for (const rang of rangs) {
    const cle = lignes[rang][definition.dimension] ?? null;
    if (!groupes.has(cle)) groupes.set(cle, []);
    groupes.get(cle).push(rang);
  }
  return Array.from(groupes, ([dimension, rangsDuGroupe]) => {
    const lire = (m) => agreger(rangsDuGroupe.map((rang) => lignes[rang][m.colonne]), m.agregat);
    const point = { dimension, x: lire(mesures[0]), y: lire(mesures[1]), rangs: rangsDuGroupe };
    if (mesures[2]) point.taille = fini(lire(mesures[2]));
    return point;
  });
}

// Les jeux de points : un seul sans colonne de couleur, sinon un par valeur de la colonne (ordre de première apparition ; une valeur vide s'appelle « (vide) »).
function jeuxDeRangs(definition, lignes, langue) {
  const tous = lignes.map((_, rang) => rang);
  if (!definition.seriesColumn) return [{ nom: '', rangs: tous }];
  const parValeur = new Map();
  tous.forEach((rang) => {
    const valeur = lignes[rang][definition.seriesColumn] ?? null;
    if (!parValeur.has(valeur)) parValeur.set(valeur, []);
    parValeur.get(valeur).push(rang);
  });
  return Array.from(parValeur, ([valeur, rangs]) => ({ nom: nomDeSerie(valeur, langue), rangs }));
}

// `{ jeux: [{ nom, points: [{ dimension, x, y, taille?, rangs }] }], nombre, saute, bulles }`. `lignes` est déjà passé par `avecDerivees`.
export function calculerNuage(definition, lignes, langue) {
  const mesures = mesuresDuNuage(definition);
  const parLigne = mesures[0].agregat === AGREGAT_AUCUN;
  let nombre = 0;
  let saute = 0;
  const jeux = jeuxDeRangs(definition, lignes, langue).map(({ nom, rangs }) => {
    const points = parLigne ? pointsParLigne(lignes, rangs, definition, mesures) : pointsAgreges(lignes, rangs, definition, mesures);
    const places = points.filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
    saute += points.length - places.length;
    nombre += places.length;
    return { nom, points: places };
  });
  return { jeux, nombre, saute, bulles: mesures.length === 3 };
}
