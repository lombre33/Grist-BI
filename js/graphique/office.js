// Le modèle neutre qu'un hôte transforme en graphique Word, PowerPoint ou Excel : les catégories, les séries et leur couleur, sans rien d'ECharts. Il sort du MÊME plan que le dessin (mêmes catégories, même
// ordre, mêmes séries) : le graphique Office et l'aperçu ne peuvent pas se contredire. `format.nombre` est le code de format d'Excel écrit tel quel (jamais tronqué), absent quand le réglage n'a pas
// d'équivalent (Automatique, compact, scientifique) : l'hôte garde alors le sien.
import { SANS_OFFICE, preparer } from './plan.js';
import { formeDe } from './registre.js';
import { formatOffice } from './nombres.js';
import { nomDeCategorie } from './textes.js';

const SANS_CATEGORIES = new Set(['pie', 'donut']);

// Le modèle Office d'une définition et d'une source. `{ ok: true, modele, nonDessines?, echantillon? }` ou le refus du plan ; `image-seule` quand la forme n'a pas d'équivalent Office.
export function modeleOffice(definition, source, langue) {
  const plan = preparer(definition, source, langue);
  if (!plan.ok) {
    const type = definition && definition.type;
    return plan.raison === 'dessin' && SANS_OFFICE.includes(type) ? { ok: false, raison: 'image-seule' } : plan;
  }
  const forme = formeDe(plan.definition.type);
  if (!forme.office) return { ok: false, raison: 'image-seule' };
  const dessin = forme.office(plan);
  const modele = { type: dessin.type, categories: dessin.categories || plan.calcul.categories.map((c) => nomDeCategorie(c, langue)), series: dessin.series };
  if (plan.definition.title) modele.titre = plan.definition.title;
  if (!SANS_CATEGORIES.has(dessin.type) && dessin.empile) modele.empile = true;
  if (dessin.pourcent) modele.pourcent = true;
  if (dessin.etiquettes) modele.etiquettes = true;
  if (dessin.horizontal) modele.horizontal = true;
  const code = formatOffice(plan.formateurs[0].style);
  if (code) modele.format = { nombre: code };
  const sortie = { ok: true, modele, nonDessines: plan.nonDessines };
  if (plan.echantillon) sortie.echantillon = plan.echantillon;
  return sortie;
}
