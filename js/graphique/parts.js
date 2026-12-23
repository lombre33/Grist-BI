// Deux calculs purs que le dessin des barres et de l'aire partage : les PARTS d'une pile à 100 % et la couleur d'un texte posé sur une couleur (les étiquettes de valeur dans un segment de pile).
// Ports de `shareOfTotal`/`stackShares` (js/data.js) et de `heatTextColor` (js/data-tiles.js) de Grist BI, que l'essai compare : même règle, même arrondi, mêmes cas limites.

const nombreOuNull = (valeur) => (typeof valeur === 'number' && Number.isFinite(valeur) ? valeur : null);

// Les parts en % d'UNE catégorie (une valeur par série). Une valeur absente reste `null` (jamais un 0 % trompeur) ; une catégorie dont le total n'est pas positif n'a aucune part.
export function partsDuTotal(valeurs) {
  const nombres = (valeurs || []).map(nombreOuNull);
  const total = nombres.reduce((somme, v) => somme + (v === null ? 0 : v), 0);
  return nombres.map((v) => ((v === null || !(total > 0)) ? null : (v / total) * 100));
}

// Les parts de tout le graphique : `valeursParSerie[s][c]` -> `parts[s][c]` ; chaque catégorie qui a un total positif somme à 100.
export function partsEmpilees(valeursParSerie) {
  const liste = valeursParSerie || [];
  const categories = liste.reduce((plus, valeurs) => Math.max(plus, (valeurs || []).length), 0);
  const sortie = liste.map(() => new Array(categories).fill(null));
  for (let c = 0; c < categories; c++) {
    partsDuTotal(liste.map((valeurs) => (valeurs || [])[c])).forEach((part, s) => { sortie[s][c] = part; });
  }
  return sortie;
}

const NOIR = '#000000';
const BLANC = '#ffffff';

// `#rrggbb` -> [r, g, b] (0 à 255), ou `null` quand ce n'est pas une couleur de six chiffres.
function hexVersRvb(couleur) {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(couleur));
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : null;
}

// La luminance relative d'une couleur (WCAG), de 0 (noir) à 1 (blanc).
function luminance(couleur) {
  const rvb = hexVersRvb(couleur);
  if (!rvb) return 0;
  const [r, g, b] = rvb.map((c) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

// Noir pur ou blanc, celui qui contraste le plus avec `fond` : avec un gris doux le pire cas tombe à 4,2:1, avec le noir pur à 4,6:1.
export function couleurDeTexteSur(fond) {
  const l = luminance(fond);
  const contrasteBlanc = 1.05 / (l + 0.05);
  const contrasteNoir = (l + 0.05) / (luminance(NOIR) + 0.05);
  return contrasteNoir >= contrasteBlanc ? NOIR : BLANC;
}
