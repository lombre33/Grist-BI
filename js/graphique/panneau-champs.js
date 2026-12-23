// Le dessin des champs du panneau de création : un champ de champs.js -> ses éléments (étiquette, contrôle natif). Aucune règle de produit ici : ce que la personne règle est dans champs.js, l'enchaînement
// dans panneau.js. Chaque contrôle porte `data-champ` (l'id du champ) pour que le panneau lui rende le focus quand les champs sont refaits.
import { h } from './lien-kit.js';
import { colonnesPour, valeursDe, valeursDeColonne } from './champs.js';
import { libelleChamp, libelleValeur } from './textes-panneau.js';

let compteur = 0;
const nouvelId = () => { compteur += 1; return `gr-champ-${compteur}`; };
const option = (valeur, texte, choisie) => h('option', { value: valeur, selected: choisie }, texte);
const enveloppe = (champ, ...enfants) => h('div', { class: 'gr-champ', dataset: { sorte: champ.sorte } }, ...enfants);
const etiquette = (ctx, champ, id) => h('label', { class: 'gr-etiquette', for: id }, libelleChamp(ctx.t, ctx.definition.type, champ.id), champ.requis ? h('span', { class: 'gr-requis', 'aria-hidden': 'true' }, ' *') : null);

// Le texte d'une colonne dans une liste : son id, ou « Date (année) » pour une dérivée d'une colonne de dates.
function nomDeColonne(ctx, colonne) {
  return colonne.derivee ? ctx.t.t(`valeur.derivee.${colonne.derivee}`, { colonne: colonne.de }) : colonne.id;
}

function champColonne(ctx, champ) {
  const id = nouvelId();
  const courante = ctx.definition[champ.id] || '';
  const liste = colonnesPour(champ, ctx.colonnes);
  const absente = courante && !liste.some((c) => c.id === courante);
  const options = [option('', ctx.t.t('panneau.choisir'), !courante), ...liste.map((c) => option(c.id, nomDeColonne(ctx, c), c.id === courante))];
  if (absente) options.push(option(courante, courante, true));
  const controle = h('select', { id, class: 'gr-controle', dataset: { champ: champ.id }, on: { change: (e) => ctx.surChamp(champ.id, e.target.value) } }, options);
  return enveloppe(champ, etiquette(ctx, champ, id), controle, liste.length ? null : h('p', { class: 'gr-aide' }, ctx.t.t('panneau.aucuneColonne')));
}

function champColonnes(ctx, champ) {
  const choisies = Array.isArray(ctx.definition[champ.id]) ? ctx.definition[champ.id] : [];
  const liste = colonnesPour(champ, ctx.colonnes);
  const surCase = () => {
    const cochees = Array.from(ctx.racine.querySelectorAll(`input[data-champ="${champ.id}"]:checked`)).map((c) => c.value);
    ctx.surChamp(champ.id, liste.map((c) => c.id).filter((id) => cochees.includes(id)));
  };
  const cases = liste.map((c) => h('label', { class: 'gr-case' }, h('input', { type: 'checkbox', value: c.id, checked: choisies.includes(c.id), dataset: { champ: champ.id }, on: { change: surCase } }), c.id));
  return h('fieldset', { class: 'gr-champ gr-groupe', dataset: { sorte: champ.sorte } }, h('legend', { class: 'gr-etiquette' }, libelleChamp(ctx.t, ctx.definition.type, champ.id)),
    cases.length ? h('div', { class: 'gr-cases' }, cases) : h('p', { class: 'gr-aide' }, ctx.t.t('panneau.aucuneColonne')));
}

// Un choix fermé (calcul, tri, palette, mode) : sans « aucun », la 1re valeur est celle qui vaut tant que rien n'est écrit.
function champChoix(ctx, champ) {
  const id = nouvelId();
  const valeurs = valeursDe(champ, ctx.definition.type);
  const sansAucun = champ.sorte === 'agregat' || !champ.aucun;
  const courante = ctx.definition[champ.id] !== undefined ? ctx.definition[champ.id] : (sansAucun ? valeurs[0] : '');
  const toutes = sansAucun ? valeurs : ['', ...valeurs];
  const controle = h('select', { id, class: 'gr-controle', dataset: { champ: champ.id }, on: { change: (e) => ctx.surChamp(champ.id, e.target.value) } },
    toutes.map((v) => option(v, libelleValeur(ctx.t, champ.id, v), v === courante)));
  return enveloppe(champ, etiquette(ctx, champ, id), controle);
}

function champCase(ctx, champ) {
  const id = nouvelId();
  const controle = h('input', { id, type: 'checkbox', checked: !!ctx.definition[champ.id], dataset: { champ: champ.id }, on: { change: (e) => ctx.surChamp(champ.id, e.target.checked) } });
  return enveloppe(champ, h('label', { class: 'gr-case', for: id }, controle, libelleChamp(ctx.t, ctx.definition.type, champ.id)));
}

function champTexte(ctx, champ) {
  const id = nouvelId();
  const controle = h('input', { id, type: 'text', class: 'gr-controle', maxlength: 120, value: ctx.definition[champ.id] || '', dataset: { champ: champ.id }, on: { input: (e) => ctx.surChamp(champ.id, e.target.value.trim() ? e.target.value : '') } });
  return enveloppe(champ, etiquette(ctx, champ, id), controle);
}

function champEntier(ctx, champ) {
  const id = nouvelId();
  const surSaisie = (e) => {
    const n = Number(e.target.value);
    ctx.surChamp(champ.id, e.target.value !== '' && Number.isInteger(n) && n >= champ.min && n <= champ.max ? n : '');
  };
  const controle = h('input', { id, type: 'number', class: 'gr-controle', min: champ.min, max: champ.max, step: 1, value: ctx.definition[champ.id] === undefined ? '' : ctx.definition[champ.id], dataset: { champ: champ.id }, on: { change: surSaisie } });
  return enveloppe(champ, etiquette(ctx, champ, id), controle);
}

// Une valeur de la colonne d'entité (un radar la compare au groupe) : les textes que la colonne contient.
function champValeur(ctx, champ) {
  const id = nouvelId();
  const courante = ctx.definition[champ.id] || '';
  const valeurs = valeursDeColonne(ctx.lignes, ctx.definition.radarEntityColumn);
  const options = [option('', ctx.t.t('panneau.choisir'), !courante), ...valeurs.map((v) => option(v, v, v === courante))];
  if (courante && !valeurs.includes(courante)) options.push(option(courante, courante, true));
  const controle = h('select', { id, class: 'gr-controle', dataset: { champ: champ.id }, on: { change: (e) => ctx.surChamp(champ.id, e.target.value) } }, options);
  return enveloppe(champ, etiquette(ctx, champ, id), controle);
}

const DESSINS = { colonne: champColonne, colonnes: champColonnes, agregat: champChoix, choix: champChoix, case: champCase, texte: champTexte, entier: champEntier, valeur: champValeur };
export const dessinerChamp = (ctx, champ) => DESSINS[champ.sorte](ctx, champ);
