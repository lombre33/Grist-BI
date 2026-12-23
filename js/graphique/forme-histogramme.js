// La forme « histogramme » (`histogram`) : la distribution d'UNE colonne numérique, une barre par classe de valeurs. Pas de dimension ni d'agrégat : la définition ne porte que `measure` (la colonne), `bins`
// (le nombre de classes voulu, facultatif) et l'aspect. Voir registre.js pour le contrat. Deux formats : `formateurs[0]` = celui d'un COMPTAGE (l'axe et l'infobulle), `formateurs[1]` = celui de la colonne
// (les bornes des classes).
import { calculerHistogramme, rangsDeLaClasse } from './serie-histogramme.js';
import { etiquettesDeClasses, optionHistogramme } from './option-histogramme.js';
import { texte } from './textes.js';

function restreinte(definition) {
  const { v, type, measure, bins } = definition;
  return { v, type, measure, bins };
}

// Le seuil vertical (`threshold`, Grist BI, 10/12/2026) n'est pas dessiné par ce lot : il ne change pas ce que les barres disent, il s'y ajoute. Dit dans `nonDessines`.
function nonDessines(definition) {
  return definition.threshold !== undefined ? ['threshold'] : [];
}

// Deux formats sur la même colonne : le comptage (jamais le format de la colonne) puis la colonne elle-même.
function mesures(definition) {
  return [{ colonne: definition.measure, agregat: 'count' }, { colonne: definition.measure, agregat: 'sum' }];
}

// Le graphique d'Office : une série « Lignes » (le compte de chaque classe) sous les libellés des classes.
function office(plan) {
  const etiquettes = etiquettesDeClasses(plan.calcul.classes, plan.formateurs[1]);
  return { type: 'bar', categories: etiquettes.map((e) => e.court), series: [{ nom: texte(plan.langue, 'lignes'), valeurs: plan.calcul.classes.map((c) => c.count), couleur: plan.palette[0] }] };
}

// Le clic sur une barre : les lignes de la classe (dans les lignes du plan), son libellé, son compte et la PLAGE que l'hôte pose en filtre (`maxExclusif` sauf pour la dernière classe).
function marque(plan, params) {
  const classe = plan.calcul.classes[params.dataIndex];
  if (!classe) return null;
  const etiquette = etiquettesDeClasses(plan.calcul.classes, plan.formateurs[1])[params.dataIndex];
  return {
    rangs: rangsDeLaClasse(plan.lignes, plan.definition.measure, classe),
    categorie: etiquette.long,
    valeur: classe.count,
    plage: { min: classe.lo, max: classe.hi, maxExclusif: !classe.last },
  };
}

export const HISTOGRAMME = {
  types: ['histogram'],
  sansDimension: true,
  mesures,
  restreinte,
  nonDessines,
  parLigne: () => false,
  calculer: (definition, lignes) => calculerHistogramme(definition, lignes),
  vide: (calcul) => (calcul.classes.length ? null : 'valeurs'),
  volume: () => null,
  option: (plan) => optionHistogramme(plan.calcul, { formateurs: plan.formateurs, palette: plan.palette, langue: plan.langue }),
  office,
  marque,
};
