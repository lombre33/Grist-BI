// Le texte d'un refus du module graphique pour la personne : les codes de `monter` et de `mettre` (dessin, invalide, colonne, vide, volume, moteur…) ont chacun une phrase, jamais le code brut.
// Le module ne rédige aucun message (voir vue.js) ; c'est ici que se lit la correspondance.
import { libelleChamp } from './textes-panneau.js';

export function texteDeRefus(traduction, refus) {
  const t = (cle, vars) => traduction.t(cle, vars);
  switch (refus.raison) {
    case 'dessin': return refus.detail === 'reglage' ? t('refus.reglage', { champ: libelleChamp(traduction, '', refus.champ || '') }) : t('refus.dessin');
    case 'colonne': return t(`refus.colonne.${['absente', 'genre', 'jointure'].includes(refus.detail) ? refus.detail : 'absente'}`, { colonne: refus.colonne || '' });
    case 'vide': return t('refus.vide');
    case 'volume': return t('refus.volume');
    case 'moteur': return t('refus.moteur');
    case 'v1': return t('refus.v1');
    case 'element': return t('refus.element');
    default: return t('refus.invalide');
  }
}
