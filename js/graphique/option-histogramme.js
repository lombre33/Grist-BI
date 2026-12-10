// L'option ECharts d'un histogramme, comme celle de Grist BI (`renderHistogram`, js/charts-extra.js) : une barre par classe, classes contiguës (un trait d'espace seulement), libellés « bas – haut » écrits
// en toutes lettres pour une échelle d'entiers (une année n'est jamais « 2,01 k »), axe des comptes en entiers. Deux formats de nombres : les BORNES ont celui de la colonne, les COMPTES celui d'un
// comptage (jamais la devise de la colonne sur « 12 lignes »). Les bornes sont des nombres formatés, jamais du texte saisi : rien à échapper de plus dans l'infobulle.
import { GRILLE } from './option-cartesien.js';
import { echapper } from './textes.js';

// Les libellés des classes : `court` sur l'axe, `long` dans l'infobulle. Une seule échelle pour toutes les bornes.
export function etiquettesDeClasses(classes, formateur) {
  if (!classes.length) return [];
  const echelle = formateur.forScale(classes[0].lo, classes[classes.length - 1].hi);
  const court = (v) => echelle.axis(v) || String(v);
  const long = (v) => echelle.format(v) || String(v);
  return classes.map((c) => (c.lo === c.hi ? { court: court(c.lo), long: long(c.lo) } : { court: `${court(c.lo)} – ${court(c.hi)}`, long: `${long(c.lo)} – ${long(c.hi)}` }));
}

// « 12 lignes » : le pluriel suit la règle de la langue (en français 0 et 1 sont au singulier, en anglais seul 1).
export function ecrireLignes(n, comptage, langue) {
  const un = new Intl.PluralRules(langue).select(Number(n)) === 'one';
  const mot = langue === 'en' ? (un ? 'row' : 'rows') : (un ? 'ligne' : 'lignes');
  return `${comptage.format(n) || n} ${mot}`;
}

// `calcul` : { classes, total } ; `contexte` : { formateurs: [comptage, colonne], palette, langue }.
export function optionHistogramme(calcul, contexte) {
  const [comptage, colonne] = contexte.formateurs;
  const etiquettes = etiquettesDeClasses(calcul.classes, colonne);
  return {
    color: contexte.palette,
    grid: { ...GRILLE },
    tooltip: {
      trigger: 'axis',
      axisPointer: { type: 'shadow' },
      formatter: (params) => {
        const p = Array.isArray(params) ? params[0] : params;
        const classe = calcul.classes[p.dataIndex];
        if (!classe) return '';
        const part = calcul.total > 0 ? ` (${colonne.percent((classe.count * 100) / calcul.total)})` : '';
        return `${echapper(etiquettes[p.dataIndex].long)}<br/>${ecrireLignes(classe.count, comptage, contexte.langue)}${part}`;
      },
    },
    // Largeur de libellé FIXÉE : un libellé de classe (« 1998 – 2003 ») est deux nombres, bien plus large que la barre ; sans cela l'habillage le tronquerait à la largeur d'une barre (« 199… »). Les libellés
    // qui se touchent sont omis par ECharts (intervalle automatique), chacun s'écrit en entier.
    xAxis: { type: 'category', data: etiquettes.map((e) => e.court), axisLabel: { interval: 'auto', width: 84, overflow: 'truncate', ellipsis: '…' } },
    yAxis: { type: 'value', minInterval: 1, axisLabel: { formatter: comptage.axis } },
    series: [{ type: 'bar', barCategoryGap: '8%', data: calcul.classes.map((c) => c.count) }],
  };
}
