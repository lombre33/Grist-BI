// La géométrie d'un radar en pixels, port de `radarLayout` et `radarNameRoom` de Grist BI (js/format.js, que l'essai compare) : où se place le polygone et de quelle place dispose le nom de chaque axe, pour qu'aucun
// nom ne sorte de la tuile. Les axes se répartissent dans le sens horaire, le 1er en haut. Avec une légende (deux séries : une entité et la moyenne du groupe) elle prend une bande en haut, le polygone se centre
// dans la place restante ; sans légende c'est le réglage d'ECharts (rayon de 62 % du demi-côté, écart de 15 px entre le bout d'un axe et son nom). Le nom d'un axe du haut ou du bas est CENTRÉ sur son sommet (il a
// presque toute la largeur), celui d'un axe de côté est posé à côté du sommet, du côté du bord : il n'a que la place entre le polygone et le bord.
const LEGENDE_H = 24;
const ECART_NOM = 8;
const NOM_H = 16;
const PART_DU_RAYON = 0.62;
const ECART_PAR_DEFAUT = 15;
const MARGE_BORD = 3;
const PLACE_MIN = 24;

// Le polygone dans une zone de `largeur` x `hauteur` pixels : centre, rayon, écart du nom, hauteur de la légende. Le rayon ne dépasse jamais 62 % du demi-côté.
export function dispositionRadar(largeur, hauteur, avecLegende) {
  const legende = avecLegende ? LEGENDE_H : 0;
  const libre = Math.max(0, hauteur - legende);
  const place = libre / 2 - ECART_NOM - NOM_H;
  const rayon = Math.max(20, Math.min(PART_DU_RAYON * Math.min(largeur, hauteur) / 2, place));
  return { cx: largeur / 2, cy: legende + libre / 2, r: rayon, gap: ECART_NOM, nameH: NOM_H, legendH: legende };
}

// La place (pixels) du nom du `index`-ième axe d'un radar de `nombre` axes.
export function placeDuNomDAxe(largeur, hauteur, avecLegende, index, nombre) {
  const n = Math.max(1, Math.floor(nombre) || 1);
  const i = Math.max(0, Math.floor(index) || 0);
  let rayon;
  let ecart;
  if (avecLegende) {
    const d = dispositionRadar(largeur, hauteur, true);
    rayon = d.r;
    ecart = d.gap;
  } else {
    rayon = PART_DU_RAYON * Math.min(largeur, hauteur) / 2;
    ecart = ECART_PAR_DEFAUT;
  }
  const s = Math.abs(Math.sin((2 * Math.PI * i) / n));
  if (s < 0.1) return Math.max(PLACE_MIN, Math.floor(largeur - 2 * MARGE_BORD - 2 * rayon * s));
  return Math.max(PLACE_MIN, Math.floor(largeur / 2 - s * (rayon + ecart) - MARGE_BORD));
}

// Un nom coupé par « … » pour tenir en `place` pixels, `mesurer(texte, taille)` rendant la largeur d'un texte. Un nom qui tient reste tel quel ; au moins un signe est gardé.
export function nomTronque(nom, place, taille, mesurer) {
  const texte = String(nom == null ? '' : nom);
  if (mesurer(texte, taille) <= place) return texte;
  let k = texte.length - 1;
  while (k > 1 && mesurer(`${texte.slice(0, k)}…`, taille) > place) k -= 1;
  return `${texte.slice(0, Math.max(1, k))}…`;
}
