// Le dessin du panneau de création : chaque zone (en-tête, table, formes, champs, actions) se refait à partir de l'état de `p`. Rien ne se décide ici : un geste de la personne appelle `p.agir.<geste>`
// (panneau-gestes.js). `p` = { options, etat, el, agir, t }, assemblé par panneau.js.
import { h } from './lien-kit.js';
import { champsDe, manquants, TYPES } from './champs.js';
import { dessinerChamp } from './panneau-champs.js';

// Ce qui fait refaire les champs : la liste de leurs ids (un champ peut apparaître ou disparaître selon un autre) et la colonne d'entité d'un radar.
export const signatureDe = (definition) => JSON.stringify([champsDe(definition).map((c) => c.id), definition.radarEntityColumn || '']);

export function dire(p, texte, erreur) {
  p.etat.message = texte;
  p.el.message.textContent = texte || '';
  p.el.message.className = erreur ? 'gr-message gr-message-erreur' : 'gr-message';
}

export function rendreEntete(p) {
  const { onAnnuler } = p.options;
  const fermer = onAnnuler ? h('button', { type: 'button', class: 'gr-fermer', 'aria-label': p.t('panneau.fermer'), on: { click: () => onAnnuler() } }, '×') : null;
  p.el.entete.replaceChildren(h('h2', { class: 'gr-titre' }, p.t(p.etat.modification ? 'panneau.modifier' : 'panneau.titre')), fermer);
  p.el.apercu.setAttribute('aria-label', p.t('panneau.apercu'));
}

export function rendreTable(p) {
  const { etat } = p;
  const tables = (etat.source && etat.source.tables) || [];
  const enfants = [];
  if (tables.length > 1) {
    enfants.push(h('label', { class: 'gr-etiquette', for: 'gr-table' }, p.t('panneau.table')),
      h('select', { id: 'gr-table', class: 'gr-controle', on: { change: (e) => p.agir.changerDeTable(e.target.value) } }, tables.map((x) => h('option', { value: x.id, selected: x.id === etat.table }, x.nom || x.id))));
  }
  if (etat.table && !etat.chargement && etat.lignes.length) enfants.push(h('p', { class: 'gr-aide' }, p.t('panneau.nLignes', { n: etat.lignes.length })));
  p.el.zoneTable.replaceChildren(...enfants);
}

// Une forme se choisit comme un groupe de boutons radio : un seul est dans l'ordre de tabulation, les flèches passent de l'un à l'autre.
function deplacerForme(p, e, types, type) {
  const pas = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
  if (!pas) return;
  e.preventDefault();
  const suivant = types[(types.indexOf(type) + pas + types.length) % types.length];
  p.agir.choisirForme(suivant);
  const bouton = p.el.racine.querySelector(`.gr-forme[data-type="${suivant}"]`);
  if (bouton) bouton.focus();
}

export function rendreFormes(p) {
  const { graphique } = p.options;
  const types = (graphique && graphique.formes ? graphique.formes : TYPES).filter((x) => TYPES.includes(x));
  const courant = p.etat.definition && p.etat.definition.type;
  const bouton = (type) => h('button', {
    type: 'button', role: 'radio', class: 'gr-forme', 'aria-checked': type === courant ? 'true' : 'false', tabindex: type === courant ? 0 : -1, dataset: { type }, title: p.t(`forme.${type}.aide`),
    on: { click: () => p.agir.choisirForme(type), keydown: (e) => deplacerForme(p, e, types, type) },
  }, p.t(`forme.${type}`));
  p.el.zoneFormes.replaceChildren(h('div', { class: 'gr-etiquette', id: 'gr-formes-nom' }, p.t('panneau.formes')),
    h('div', { class: 'gr-formes', role: 'radiogroup', 'aria-labelledby': 'gr-formes-nom' }, types.map(bouton)), courant ? h('p', { class: 'gr-aide' }, p.t(`forme.${courant}.aide`)) : null);
}

// Les champs de la forme choisie ; ceux d'`avance` sont dans « Options », fermé tant que la personne n'y a pas touché. `focus` rend le focus au champ qu'on vient de régler.
export function rendreChamps(p, focus) {
  const { etat } = p;
  if (!etat.definition || etat.chargement || !etat.colonnes.length) { p.el.zoneChamps.replaceChildren(); return; }
  const ctx = { t: etat.traduction, definition: etat.definition, colonnes: etat.colonnes, lignes: etat.lignes, racine: p.el.racine, surChamp: p.agir.surChamp };
  const champs = champsDe(etat.definition);
  const principaux = champs.filter((c) => !c.avance).map((c) => dessinerChamp(ctx, c));
  const avances = champs.filter((c) => c.avance).map((c) => dessinerChamp(ctx, c));
  const details = avances.length ? h('details', { class: 'gr-avance', open: etat.optionsOuvertes, on: { toggle: (e) => { etat.optionsOuvertes = e.target.open; } } }, h('summary', { class: 'gr-resume' }, p.t('panneau.options')), avances) : null;
  p.el.zoneChamps.replaceChildren(...principaux, details);
  etat.signature = signatureDe(etat.definition);
  const cible = focus ? p.el.zoneChamps.querySelector(`[data-champ="${focus}"]`) : null;
  if (cible) cible.focus();
}

// « Ajouter » (ou « Enregistrer ») n'est possible que quand l'aperçu dessine : champs obligatoires réglés, aucun refus du module, rien en cours.
export function rendreActions(p) {
  const { etat } = p;
  const { onAnnuler } = p.options;
  const manque = !etat.definition || manquants(etat.definition).length > 0;
  const bloque = etat.chargement || manque || !etat.apercuOk || etat.enAjout;
  p.el.actions.replaceChildren(
    onAnnuler ? h('button', { type: 'button', class: 'gr-bouton', on: { click: () => onAnnuler() } }, p.t('panneau.annuler')) : null,
    h('button', { type: 'button', class: 'gr-bouton gr-primaire', disabled: bloque, 'aria-busy': etat.enAjout ? 'true' : null, on: { click: () => p.agir.ajouter() } }, p.t(etat.modification ? 'panneau.enregistrer' : 'panneau.ajouter')),
  );
}
