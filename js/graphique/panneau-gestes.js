// Ce que la personne fait dans le panneau de création : régler un champ, choisir une forme ou une table, ajouter. Chaque geste lit et écrit l'état de `p` (assemblé par panneau.js) et fait refaire
// les zones qui changent (panneau-vues.js). L'aperçu est celui du module graphique, monté sur les VRAIES lignes de la table choisie.
import { colonnesDe, defautsDe, manquants, nettoyer, poser } from './champs.js';
import { libelleChamp } from './textes-panneau.js';
import { texteDeRefus } from './panneau-refus.js';
import { dire, rendreActions, rendreChamps, rendreEntete, rendreFormes, rendreTable, signatureDe } from './panneau-vues.js';

const libelles = (p, ids) => ids.map((id) => libelleChamp(p.etat.traduction, p.etat.definition.type, id)).join(', ');
const parametresApercu = (etat) => ({ definition: nettoyer(etat.definition), source: { lignes: etat.lignes, colonnes: etat.colonnes }, langue: etat.langue, theme: etat.theme });

// Redessine l'aperçu : les champs obligatoires d'abord (le panneau dit lesquels), puis le dessin du module, dont un refus est dit avec ses mots. Sans vue (premier essai, ou refus au premier
// montage), `monter` en crée une ; une fois créée, `mettre` la met à jour.
export function majApercu(p) {
  const { etat } = p;
  etat.apercuOk = false;
  if (!etat.definition || etat.chargement || !etat.lignes.length) { rendreActions(p); return; }
  const manque = manquants(etat.definition);
  let reponse = null;
  if (!manque.length) {
    if (etat.vue) reponse = etat.vue.mettre(parametresApercu(etat));
    else { reponse = p.options.graphique.monter(p.el.apercu, parametresApercu(etat)); if (reponse.ok) etat.vue = reponse.vue; }
  } else if (etat.vue) etat.vue.mettre({ definition: { v: 2, type: 'none' }, source: { lignes: [] } });
  if (manque.length) dire(p, p.t('panneau.manque', { champs: libelles(p, manque) }), false);
  else if (!reponse.ok) dire(p, texteDeRefus(etat.traduction, reponse), true);
  else {
    etat.apercuOk = true;
    const notes = [];
    if (reponse.echantillon) notes.push(p.t('panneau.echantillon', { sur: reponse.echantillon.tires }));
    if (reponse.nonDessines && reponse.nonDessines.length) notes.push(p.t('panneau.nonDessines', { champs: libelles(p, reponse.nonDessines) }));
    dire(p, notes.join(' '), false);
  }
  rendreActions(p);
}

export function surChamp(p, id, valeur) {
  p.etat.definition = poser(p.etat.definition, id, valeur);
  if (signatureDe(p.etat.definition) !== p.etat.signature) rendreChamps(p, id);
  majApercu(p);
}

// Changer de forme garde le titre, la palette et la table, et repart des réglages par défaut de la nouvelle forme sur les colonnes de la table.
export function choisirForme(p, type) {
  const { etat } = p;
  if (etat.definition && etat.definition.type === type) return;
  const garde = {};
  for (const id of ['table', 'title', 'palette']) if (etat.definition && etat.definition[id] !== undefined) garde[id] = etat.definition[id];
  etat.definition = { ...defautsDe(type, etat.colonnes, etat.lignes), ...garde };
  rendreFormes(p);
  rendreChamps(p);
  majApercu(p);
}

// Lit la table choisie (le dernier choix compte : une réponse d'une table abandonnée n'écrit rien), puis pose la définition de départ ou, pour une modification, garde celle qu'on a ouverte.
export async function chargerTable(p, id) {
  const { etat } = p;
  etat.jeton += 1;
  const jeton = etat.jeton;
  Object.assign(etat, { table: id, chargement: true, lignes: [], colonnes: [] });
  dire(p, p.t('panneau.chargement'), false);
  rendreTable(p);
  rendreChamps(p);
  rendreActions(p);
  let lu = null;
  try { lu = await etat.source.charger(id); } catch (erreur) { lu = null; }
  if (jeton !== etat.jeton || !etat.source) return;
  etat.chargement = false;
  const nom = ((etat.source.tables || []).find((x) => x.id === id) || {}).nom || id;
  if (!lu || !Array.isArray(lu.lignes)) { dire(p, p.t('panneau.tableIllisible', { table: nom }), true); rendreActions(p); return; }
  Object.assign(etat, { lignes: lu.lignes, colonnes: colonnesDe(lu) });
  if (!etat.modification) {
    const type = (etat.definition && etat.definition.type) || (p.options.graphique && p.options.graphique.formes && p.options.graphique.formes[0]) || 'bar';
    etat.definition = { ...defautsDe(type, etat.colonnes, etat.lignes), ...(etat.definition && etat.definition.title ? { title: etat.definition.title } : {}) };
  }
  etat.definition.table = id;
  rendreTable(p);
  rendreFormes(p);
  rendreChamps(p);
  majApercu(p);
  if (!lu.lignes.length) dire(p, p.t('panneau.tableVide'), true);
}

export function changerDeTable(p, id) {
  if (id === p.etat.table) return;
  p.etat.modification = false;
  chargerTable(p, id);
}

export async function ajouter(p) {
  const { etat } = p;
  if (etat.enAjout || !etat.definition || manquants(etat.definition).length || !etat.apercuOk) return;
  etat.enAjout = true;
  rendreActions(p);
  let fait = false;
  try { fait = p.options.onAjouter ? (await p.options.onAjouter(nettoyer(etat.definition), { table: etat.table })) !== false : true; } catch (erreur) { fait = false; }
  etat.enAjout = false;
  if (!fait) dire(p, p.t('panneau.echec'), true);
  rendreActions(p);
}

// (Re)ouvre le panneau : la langue, le thème, les tables de l'hôte et, pour une modification, la définition à reprendre. Le dernier choix de table de l'hôte (`tableInitiale`) ou celui de la
// définition ouvre la bonne table ; sinon la première.
export function definir(p, reglages) {
  const { etat } = p;
  const r = reglages && typeof reglages === 'object' ? reglages : {};
  p.regler(r.langue === 'en' ? 'en' : 'fr');
  if (r.theme !== undefined) etat.theme = r.theme;
  etat.source = r.source || null;
  etat.modification = !!(r.definition && r.definition.type);
  etat.definition = etat.modification ? { ...r.definition } : null;
  etat.optionsOuvertes = etat.modification;
  etat.jeton += 1;
  if (etat.vue) { etat.vue.detruire(); etat.vue = null; }
  rendreEntete(p);
  rendreFormes(p);
  const tables = (etat.source && etat.source.tables) || [];
  if (!tables.length) {
    Object.assign(etat, { table: '', chargement: false, lignes: [], colonnes: [] });
    rendreTable(p); rendreChamps(p); dire(p, p.t('panneau.aucuneTable'), true); rendreActions(p);
    return;
  }
  const voulue = (etat.definition && etat.definition.table) || etat.source.tableInitiale;
  chargerTable(p, tables.some((x) => x.id === voulue) ? voulue : tables[0].id);
}
