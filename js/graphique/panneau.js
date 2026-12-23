// Le panneau « Ajouter une visualisation » : un panneau de création que l'hôte monte dans une zone à lui. Ce module ne parle ni à Grist ni à la fenêtre : l'hôte donne les tables (et de quoi lire
// leurs lignes), le panneau rend une définition (voir definition.js) par un rappel, que l'hôte enregistre.
//   const panneau = creerPanneau({ graphique, onAjouter, onAnnuler });
//   zone.append(panneau.element);
//   panneau.definir({ source: { tables: [{ id, nom }], charger(idTable) -> Promise<{ colonnes?, lignes }>, tableInitiale? }, langue, theme, definition? });
// `graphique` est celui de creerGraphique : le panneau y monte son aperçu, sur les vraies lignes de la table. `definition` ouvre le panneau pour MODIFIER une visualisation.
//   onAjouter(definition, { table }) -> promesse (refusée ou `false` : la personne en est prévenue, le panneau reste ouvert) · onAnnuler() · Échap annule aussi.
// Rend { element, definir, focaliser, redimensionner, detruire }. Les champs réglables sont dans champs.js, leur dessin dans panneau-champs.js, les zones dans panneau-vues.js, les gestes dans panneau-gestes.js.
import { h } from './lien-kit.js';
import { creerTraduction } from './textes-panneau.js';
import { changerDeTable, ajouter, chargerTable, choisirForme, definir, majApercu, surChamp } from './panneau-gestes.js';
import { rendreActions, rendreEntete } from './panneau-vues.js';

const ETAT_DE_DEPART = () => ({
  langue: 'fr', theme: undefined, traduction: creerTraduction('fr'), source: null, table: '', colonnes: [], lignes: [], definition: null, modification: false, optionsOuvertes: false,
  chargement: false, jeton: 0, vue: null, apercuOk: false, enAjout: false, message: null, signature: '', observateur: null,
});

function assembler(options) {
  const el = {
    apercu: h('div', { class: 'gr-apercu', role: 'img' }),
    message: h('p', { class: 'gr-message', role: 'status', 'aria-live': 'polite' }),
    entete: h('header', { class: 'gr-entete' }),
    zoneTable: h('div', { class: 'gr-zone gr-zone-table' }),
    zoneFormes: h('div', { class: 'gr-zone gr-zone-formes' }),
    zoneChamps: h('div', { class: 'gr-zone gr-zone-champs' }),
    actions: h('footer', { class: 'gr-actions' }),
  };
  const surTouche = (e) => { if (e.key === 'Escape' && options.onAnnuler) { e.preventDefault(); options.onAnnuler(); } };
  el.racine = h('section', { class: 'gr-panneau', on: { keydown: surTouche } }, el.entete,
    h('div', { class: 'gr-corps' }, el.zoneTable, el.zoneFormes, el.zoneChamps, h('div', { class: 'gr-zone gr-zone-apercu' }, el.apercu, el.message)), el.actions);
  return el;
}

export function creerPanneau({ graphique, onAjouter, onAnnuler } = {}) {
  const p = { options: { graphique, onAjouter, onAnnuler }, etat: ETAT_DE_DEPART(), el: assembler({ onAnnuler }), agir: {} };
  p.t = (cle, vars) => p.etat.traduction.t(cle, vars);
  p.regler = (langue) => { p.etat.langue = langue; p.etat.traduction = creerTraduction(langue); };
  Object.assign(p.agir, {
    surChamp: (id, valeur) => surChamp(p, id, valeur), choisirForme: (type) => choisirForme(p, type), changerDeTable: (id) => changerDeTable(p, id),
    ajouter: () => ajouter(p), chargerTable: (id) => chargerTable(p, id), majApercu: () => majApercu(p),
  });
  const redimensionner = () => { if (p.etat.vue) p.etat.vue.redimensionner(); };
  if (typeof ResizeObserver !== 'undefined') { p.etat.observateur = new ResizeObserver(redimensionner); p.etat.observateur.observe(p.el.apercu); }
  rendreEntete(p);
  rendreActions(p);
  return {
    element: p.el.racine,
    definir: (reglages) => definir(p, reglages),
    redimensionner,
    focaliser() { const premier = p.el.racine.querySelector('.gr-forme[aria-checked="true"]') || p.el.racine.querySelector('button, select, input'); if (premier) premier.focus(); },
    detruire() {
      p.etat.jeton += 1;
      p.etat.source = null;
      if (p.etat.observateur) p.etat.observateur.disconnect();
      if (p.etat.vue) p.etat.vue.detruire();
      p.etat.vue = null;
      p.el.racine.replaceChildren();
    },
  };
}
