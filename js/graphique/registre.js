// Le registre des formes dessinées : un type de définition (`bar`, `line`, `pie`, `scatter`…) -> le descripteur de sa forme. Le plan, l'option, le modèle Office et la vue ne connaissent que ce registre : une
// forme de plus est un fichier `forme-<nom>.js` et une ligne ici, pas un `if (type === …)` de plus dans cinq fichiers.
// Un descripteur dit, pour les types qu'il couvre (`types`) :
//  - `mesures(definition)` -> [{ colonne, agregat, champ? }] : les colonnes de mesure qu'il lit (`champ` = le champ de la définition qui la porte, `measure` par défaut) ; la 1re dit si c'est « un point par ligne » ;
//  - `restreinte(definition)` : le sous-ensemble de la définition qu'il lit (les colonnes demandées sont celles-là) ;
//  - `refusDeSens?(definition)` -> nom du réglage, quand un réglage change le SENS du graphique et n'est pas dessiné (refus `dessin`) ; `nonDessines?(definition)` -> les réglages d'aspect ignorés, dits à l'hôte ;
//  - `sansDimension?` : la forme n'a ni dimension ni agrégat (un histogramme compte les lignes d'UNE colonne) : la définition n'a pas à porter de `dimension` ; ou une FONCTION de la définition (un radar en mode « colonnes ») ;
//  - `parLigne(definition)` : « aucun », un point par ligne (échantillonné au-delà du seuil) ;
//  - `calculer(definition, lignes, genres, langue)` : les points ; `volume(definition, calcul)` -> `{ detail, nombre, plafond }` quand il y en a trop pour dessiner, sinon `null` ;
//    `vide?(calcul)` -> `detail` (texte court) quand le calcul n'a rien à dessiner (aucune valeur numérique dans la colonne d'un histogramme), sinon `null` : refus `vide`, jamais un cadre vide sans explication ;
//  - `option(plan, taille)` : l'option ECharts (`taille` = { largeur, hauteur, mesurer } : pixels, 0 si inconnus, et la largeur d'un texte en pixels) ; `sensibleALaHauteur?` : la hauteur entre dans l'option (bulles), un redimensionnement la reconstruit ;
//  - `office?(plan)` -> { type, series, empile?, horizontal? } : le modèle Office ; absent = rien d'équivalent connu, la forme rend `image-seule` ;
//  - `marque?(plan, params)` -> { rangs (dans les lignes du plan), categorie, valeur, serie? } : ce qu'un clic dit ; absent = la marque par catégorie (indice de catégorie + indice de série).
import { CARTESIEN } from './forme-cartesien.js';
import { SECTEURS } from './forme-secteurs.js';
import { NUAGE } from './forme-nuage.js';
import { COMBO } from './forme-combo.js';
import { ENTONNOIR } from './forme-entonnoir.js';
import { CASCADE } from './forme-cascade.js';
import { HISTOGRAMME } from './forme-histogramme.js';
import { RADAR } from './forme-radar.js';

const FORMES = [CARTESIEN, SECTEURS, NUAGE, COMBO, ENTONNOIR, CASCADE, HISTOGRAMME, RADAR];
const PAR_TYPE = new Map();
for (const forme of FORMES) for (const type of forme.types) PAR_TYPE.set(type, forme);

// Les types dessinés, dans l'ordre : barres, courbe, camembert, nuage de points, barres + courbe, entonnoir, cascade, histogramme, radar.
export const FORMES_DESSINEES = ['bar', 'line', 'pie', 'scatter', 'combo', 'funnel', 'waterfall', 'histogram', 'radar'];

// Le descripteur d'un type, ou `null` quand le type n'est pas encore dessiné.
export function formeDe(type) {
  return PAR_TYPE.get(type) || null;
}
