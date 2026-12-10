// Le seul fichier du module qui importe le reste du kit : un lien d'une ligne par dépendance, pour que ce que le panneau prend au kit se lise ici et nulle part ailleurs. Rangé dans le kit (js/graphique/),
// les deux chemins deviennent '../dom.js' et '../i18n.js', comme ceux du calendrier.
export { h } from '../../kit/js/dom.js';
export { createI18n } from '../../kit/js/i18n.js';
