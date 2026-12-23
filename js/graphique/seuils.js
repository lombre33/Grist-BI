// Les seuils de volume du dessin, fixés par les mesures de dev-tests/test-graphique-navigateur.js (MESURES=1, Chromium, voir HYPOTHESES.md), pas par intuition :
//  - `echantillon` : un graphique « un point par ligne » (agrégat « aucun ») ne trace qu'un point sur k au-delà (dit dans la réponse). 5 000 points : image en 86 ms ; 20 000 : 616 ms.
//  - `categories` : barres, courbe, aire. Le coût suit les catégories : 5 000 en 80 ms, 50 000 en 590 ms. Au-delà, le dessin est refusé (`volume`) au lieu de figer l'éditeur.
//  - `secteurs` : un camembert se dessine en temps QUADRATIQUE (placement des étiquettes) : 5 000 parts en 0,46 s, 20 000 en 8 s, 50 000 en 49 s ; 2 000 parts en ~0,1 s.
//  - `points` : un nuage de points ou de bulles (un point par catégorie ; avec « aucun », un point par ligne, échantillonné au-delà de `echantillon`). Le coût est linéaire : 20 000 points en 73 ms, 50 000 en 147 ms,
//    100 000 en 287 ms ; le plafond est celui des catégories (50 000), au-delà de quoi un nuage n'est plus lisible non plus.
//  - `axes` : un radar (un axe par catégorie ou par colonne) : plafond de LISIBILITÉ, pas de coût (cent noms d'axe ne se lisent plus) ; la définition elle-même n'accepte que 24 colonnes d'axes.
//  - `polygones` : un radar à plusieurs séries (une par mesure ou par valeur de la colonne de séries) : plafond de LISIBILITÉ comme `axes` ; 24, le nombre de mesures que la définition accepte.
//  - `plafond` : le nombre de lignes de la source (1 000 000, le double du pire cas annoncé de 500 000) ; 500 000 lignes agrégées : 75 à 500 ms selon la forme.
// Un objet exporté et modifiable : les essais le resserrent pour montrer les refus.
export const SEUILS_VOLUME = { echantillon: 5000, categories: 50000, secteurs: 2000, points: 50000, axes: 100, polygones: 24, plafond: 1000000 };
