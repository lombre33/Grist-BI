// Le calcul d'un histogramme : la distribution d'UNE colonne numérique en classes de même largeur (combien de lignes par tranche de valeurs). Port de `histogramBins` de Grist BI (`js/data-tiles.js`), que l'essai
// compare : bornes « rondes » (1, 2 ou 5 x 10^n), classes [bas ; haut[ dont la dernière est fermée à droite (le maximum y entre), valeurs vides, booléennes ou non numériques IGNORÉES (jamais comptées pour 0),
// des entiers jamais en classes plus étroites que 1, bornes arrondies UNE fois puis utilisées pour compter ET pour désigner les lignes d'une classe (la dernière classe englobe le maximum des données même
// quand le bruit de flottant le laisse 1e-19 au-delà de sa borne arrondie : Grist BI le fait aussi depuis la correction du bug réel n°71, son filtre de plage retient donc la même ligne). Pas d'agrégat ni de dimension : on compte des lignes.
// Une différence voulue : Grist BI tire la grille de TOUTES les lignes et compte celles qui restent après les filtres d'une autre tuile ; ici l'hôte filtre les lignes qu'il passe, la grille suit donc ces lignes.
export const HISTOGRAMME_AUTO_MIN = 5;
export const HISTOGRAMME_AUTO_MAX = 20;
export const HISTOGRAMME_MAX_CLASSES = 60;

// Le pas « rond » le plus proche de `brut` (> 0) : 1, 2, 5 ou 10 fois une puissance de 10.
export function pasRond(brut) {
  if (!(brut > 0) || !Number.isFinite(brut)) return 1;
  const exposant = Math.floor(Math.log10(brut));
  const base = Math.pow(10, exposant);
  const rapport = brut / base;
  return (rapport < 1.5 ? 1 : rapport < 3 ? 2 : rapport < 7 ? 5 : 10) * base;
}

const arrondi = (x, decimales) => {
  const m = Math.pow(10, decimales);
  return Math.round(x * m) / m;
};

// Le nombre d'une cellule, ou `null` : ni vide, ni booléen, ni texte non numérique (un texte d'espaces seulement n'est pas un 0 non plus).
export function nombreDeCellule(valeur) {
  if (valeur === null || valeur === undefined || valeur === '' || typeof valeur === 'boolean') return null;
  if (typeof valeur === 'string' && valeur.trim() === '') return null;
  const n = Number(valeur);
  return Number.isFinite(n) ? n : null;
}

// Les nombres de la colonne et le compte des lignes laissées de côté.
function valeursNumeriques(lignes, colonne) {
  const valeurs = [];
  let ignorees = 0;
  for (const ligne of lignes) {
    const n = nombreDeCellule(ligne[colonne]);
    if (n === null) ignorees += 1; else valeurs.push(n);
  }
  return { valeurs, ignorees };
}

// Le pas et le nombre de classes : `demande` (entier de 2 à 60) ou automatique (Sturges : log2(n) + 1, entre 5 et 20), un pas arrondi à une valeur ronde, élargi tant qu'il y aurait plus de 60 classes.
function pasEtClasses(min, max, entiers, effectif, demande) {
  const voulu = Number.isFinite(Number(demande)) && Number(demande) >= 2
    ? Math.min(HISTOGRAMME_MAX_CLASSES, Math.round(Number(demande)))
    : Math.max(HISTOGRAMME_AUTO_MIN, Math.min(HISTOGRAMME_AUTO_MAX, Math.ceil(Math.log2(effectif)) + 1));
  let pas = pasRond((max - min) / voulu);
  if (entiers && pas < 1) pas = 1;
  const nombre = (p) => Math.max(1, Math.ceil((max - Math.floor(min / p) * p) / p - 1e-9));
  let n = nombre(pas);
  while (n > HISTOGRAMME_MAX_CLASSES) { pas = pasRond(pas * 1.5); n = nombre(pas); }
  return { pas, n };
}

// Les classes d'un histogramme : `{ classes: [{ lo, hi, count, last }], pas, total, ignorees }`. `definition.bins` : le nombre de classes voulu, absent = automatique. Aucune valeur numérique : `classes` est vide.
export function calculerHistogramme(definition, lignes) {
  const colonne = definition.measure;
  const { valeurs, ignorees } = valeursNumeriques(lignes, colonne);
  if (!valeurs.length) return { classes: [], pas: 0, total: 0, ignorees, categories: [] };
  let min = Infinity;
  let max = -Infinity;
  let entiers = true;
  for (const v of valeurs) {
    if (v < min) min = v;
    if (v > max) max = v;
    if (entiers && !Number.isInteger(v)) entiers = false;
  }
  // Une seule valeur distincte : une seule classe, fermée des deux côtés.
  if (min === max) return { classes: [{ lo: min, hi: max, count: valeurs.length, last: true }], pas: 0, total: valeurs.length, ignorees, categories: [min] };
  const { pas, n } = pasEtClasses(min, max, entiers, valeurs.length, definition.bins);
  const decimales = Math.max(0, -Math.floor(Math.log10(pas)));
  const depart = arrondi(Math.floor(min / pas) * pas, decimales);
  // Bornes ARRONDIES une fois, puis utilisées pour compter ET pour désigner les lignes d'une classe : jamais un écart dû au bruit de flottant (0,1 + 0,2).
  const bornes = [];
  for (let i = 0; i <= n; i += 1) bornes.push(arrondi(depart + i * pas, decimales));
  const comptes = new Array(n).fill(0);
  for (const v of valeurs) {
    let i = Math.floor((v - depart) / pas);
    if (i < 0) i = 0;
    if (i > n - 1) i = n - 1;
    while (i > 0 && v < bornes[i]) i -= 1;
    while (i < n - 1 && v >= bornes[i + 1]) i += 1;
    comptes[i] += 1;
  }
  const classes = comptes.map((count, i) => ({ lo: bornes[i], hi: bornes[i + 1], count, last: i === n - 1 }));
  // Le maximum des données a un bruit de flottant (0,0001 + 39 x 0,00002 = 0,0008800000000000001) : la dernière borne arrondie peut le laisser à 1e-19 au-delà. La dernière classe l'englobe (son libellé ne change
  // pas), sans quoi elle compterait une ligne que son filtre ne retient pas.
  if (max > classes[n - 1].hi) classes[n - 1].hi = max;
  return { classes, pas, total: valeurs.length, ignorees, categories: classes.map((c) => c.lo) };
}

// La valeur `n` est-elle dans la classe ? [bas ; haut[, la dernière aussi fermée à droite. C'est la définition du filtre que l'hôte pose pour « les lignes de cette classe ».
export function dansLaClasse(classe, n) {
  return n >= classe.lo && (classe.last ? n <= classe.hi : n < classe.hi);
}

// Les rangs (dans `lignes`) des lignes d'une classe.
export function rangsDeLaClasse(lignes, colonne, classe) {
  const rangs = [];
  lignes.forEach((ligne, rang) => {
    const n = nombreDeCellule(ligne[colonne]);
    if (n !== null && dansLaClasse(classe, n)) rangs.push(rang);
  });
  return rangs;
}
