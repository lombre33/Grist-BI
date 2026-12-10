// L'option ECharts complète d'un plan : la forme (barres, courbe, aire, secteurs, nuage de points) puis l'habillage du thème. L'écran et l'image hors écran appellent la même fonction : seule `animer`
// les distingue (une image ne s'anime pas : elle serait prise à mi-course).
import { formeDe } from './registre.js';
import { habiller } from './habillage.js';

// `options` : { theme, largeur, hauteur (pixels, 0 si inconnues), animer }.
export function construireOption(plan, options) {
  const option = formeDe(plan.definition.type).option(plan, { largeur: options.largeur || 0, hauteur: options.hauteur || 0 });
  if (!options.animer) option.animation = false;
  return habiller(option, options.theme, options.largeur || 0);
}
