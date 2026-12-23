// La largeur d'un texte en pixels, pour couper un nom qui ne tiendrait pas (les noms d'axe d'un radar). Le module ne touche ni au document ni à un canvas : il demande la mesure à ECharts, que l'hôte lui donne
// (`echarts.format.getTextRect`, la même mesure que celle qui dessine le texte). Sans cette fonction, une estimation (un signe vaut 0,57 fois la taille de la police, la mesure de Grist BI quand il n'a pas encore de largeur).
const LARGEUR_D_UN_SIGNE = 0.57;

export function estimerTexte(texte, taille) {
  return String(texte).length * taille * LARGEUR_D_UN_SIGNE;
}

// La mesure d'un texte écrit en `taille` pixels dans la police `police` (celle du thème de l'hôte, `sans-serif` à défaut). Une mesure qui échoue ou qui n'est pas un nombre retombe sur l'estimation.
export function mesureur(echarts, police) {
  const mesure = echarts && echarts.format && typeof echarts.format.getTextRect === 'function' ? echarts.format.getTextRect : null;
  if (!mesure) return estimerTexte;
  const famille = police || 'sans-serif';
  return (texte, taille) => {
    try {
      const largeur = mesure(String(texte), `${taille}px ${famille}`).width;
      return Number.isFinite(largeur) ? largeur : estimerTexte(texte, taille);
    } catch (erreur) {
      return estimerTexte(texte, taille);
    }
  };
}
