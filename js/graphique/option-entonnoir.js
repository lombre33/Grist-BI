// L'option ECharts d'un entonnoir, comme celle de Grist BI (js/charts.js) : une série `funnel` en `sort: 'none'` (l'ordre des étapes est celui des données ou du tri choisi : le tri par défaut d'ECharts remettrait
// à plat un parcours que la table range déjà dans l'ordre), cadre explicite (ECharts 6 a changé ses marges par défaut), libellés à DROITE de l'entonnoir sur deux lignes (nom puis valeur compacte, la place à
// droite comme largeur, nom tronqué par « … » plutôt qu'une ligne qui sort de la tuile). L'infobulle dit la part de la 1re étape. Les noms d'étape sont des données de la table : échappés dans l'infobulle.
import { echapper, nomDeCategorie, texte } from './textes.js';

const LIBELLE_MIN = 48;

// `points` : [{ dimension, value }] déjà triés. `contexte` : { formateurs, palette, langue }, `largeur` : celle du graphique en pixels (0 si inconnue).
export function optionEntonnoir(points, contexte, largeur) {
  const formateur = contexte.formateurs[0];
  const premiere = points.length ? Number(points[0].value) : 0;
  const place = Math.max(LIBELLE_MIN, Math.floor((largeur - 16) * 0.45 - 22));
  return {
    color: contexte.palette,
    tooltip: {
      trigger: 'item',
      formatter: (p) => {
        const part = premiere > 0 && Number.isFinite(p.value) ? `<br/>${echapper(`${formateur.percent((p.value / premiere) * 100)} ${texte(contexte.langue, 'partPremiere')}`)}` : '';
        return `${echapper(String(p.name))}<br/>${formateur.format(p.value)}${part}`;
      },
    },
    series: [{
      type: 'funnel',
      sort: 'none',
      left: 8, right: 8, top: 8, bottom: 8,
      width: '55%',
      minSize: '8%',
      gap: 2,
      label: { show: true, position: 'right', width: place, overflow: 'truncate', fontSize: 11, lineHeight: 13, formatter: (p) => `${p.name}\n${formateur.axis(p.value)}` },
      labelLine: { show: true, length: 12 },
      data: points.map((p) => ({ name: nomDeCategorie(p.dimension, contexte.langue), value: p.value })),
    }],
  };
}
