/*
 * Taguer une personne dans un commentaire (consigne GFS 031, point 3, 01/12/2026) : le texte d'un commentaire porte `@[Nom](adresse)` ; la cloche de GFS
 * cherche l'adresse de la personne dans ces tags (contrats 11.18, point 7) et la prévient. Pur JS, sans DOM ni Grist, testable sous Node
 * (dev-tests/test-comment-tags.js) ; le branchement sur le formulaire des commentaires est dans js/main-dialogs.js.
 *
 * Ce que ce module garantit :
 *   - on n'ÉCRIT que ce que GFS sait relire : `Nom` d'au plus 80 signes, sans `]` ni retour à la ligne (l'adresse à défaut) ; `adresse` = une adresse e-mail sans
 *     espace ni parenthèse. Une réponse sans adresse utilisable ne donne AUCUN tag (`format` rend `ok: false`) : on le dit à la personne, on n'écrit rien ;
 *   - la valeur stockée reste CE TEXTE ; le tag ne se montre en pastille qu'à l'affichage (`toHtml`) : tout ce qui vient du texte passe par la fonction
 *     d'échappement de l'appelant, l'adresse est donnée en infobulle (un tag tapé à la main, dont le nom ne dirait pas l'adresse, ne cache jamais qui est prévenu) ;
 *   - on ne lit jamais l'annuaire et on n'en garde aucune liste (contrats 5.4, point 16) : la personne vient de `GfsLink.choosePerson`, qu'appelle js/main-dialogs.js.
 *
 * AUCUN TEXTE EN DUR : les phrases (`comments.tag.*`) sont dans js/i18n.js, traduites par l'appelant.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else {
    root.GristBI = root.GristBI || {};
    root.GristBI.commentTags = api;
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const NAME_MAX = 80; // signes du `Nom` d'un tag (consigne 031, point 3b)
  const ADDRESS_MAX = 254;
  // Écrit : une adresse e-mail sans espace, parenthèse, chevron ni crochet, avec UN seul « @ » et quelque chose de chaque côté.
  const ADDRESS_WRITE = /^[^\s()<>[\]@]+@[^\s()<>[\]@]+$/;
  // Lu : ce que GFS lit (`adresse` sans espace ni parenthèse) ; on y exige un « @ » : une chose entre parenthèses qui n'est pas une adresse n'est pas un tag.
  const TAG = /@\[([^\]\r\n]{1,80})\]\(([^\s()]{3,254})\)/g;

  const isString = (x) => typeof x === 'string';
  const hasAt = (s) => s.indexOf('@') > 0 && s.indexOf('@') < s.length - 1;
  // Au plus `max` signes entiers : jamais une paire de substitution coupée en deux.
  const clip = (s, max) => { const chars = Array.from(s); return chars.length <= max ? s : chars.slice(0, max).join(''); };

  // L'adresse d'une réponse de l'annuaire, ou `null` quand on ne peut pas l'écrire dans un tag.
  function cleanAddress(raw) {
    if (!isString(raw)) return null;
    const address = raw.trim();
    return address.length <= ADDRESS_MAX && ADDRESS_WRITE.test(address) ? address : null;
  }

  // Le nom qu'on écrit : jamais de `]` (il fermerait le tag), jamais de retour à la ligne ni de caractère de contrôle, 80 signes au plus ; l'adresse à défaut.
  function cleanName(raw, address) {
    const name = isString(raw)
      ? raw.replace(/\]/g, '').replace(/[\u0000-\u001f\u007f\u0085\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim()
      : '';
    return clip(name || address, NAME_MAX).trim();
  }

  // La réponse de GfsLink.choosePerson (`{ nom, email }`, ou `null` quand la personne annule) -> le texte du tag, ou la raison de n'en écrire aucun.
  //   { ok: true, text: '@[Anne Martin](anne@exemple.test)', name, address }
  //   { ok: false, why: 'person' }   // annulé, ou pas une personne : rien à dire à personne
  //   { ok: false, why: 'address' }  // une personne sans adresse utilisable : pas de tag, la personne qui écrit doit le savoir
  function format(person) {
    if (!person || typeof person !== 'object') return { ok: false, why: 'person' };
    const address = cleanAddress(person.email);
    if (!address) return { ok: false, why: 'address' };
    const name = cleanName(person.nom, address);
    return { ok: true, text: `@[${name}](${address})`, name, address };
  }

  // Le texte coupé en morceaux : `{ type: 'text', text }` et `{ type: 'tag', name, address, source }` (`source` = le tag tel qu'il est écrit). Rien n'est perdu :
  // recoller les `text` et les `source` redonne le texte d'origine.
  function parse(text) {
    const source = isString(text) ? text : '';
    const out = [];
    let last = 0;
    TAG.lastIndex = 0;
    let m;
    while ((m = TAG.exec(source)) !== null) {
      if (!hasAt(m[2])) continue; // `@[x](pas une adresse)` reste du texte
      if (m.index > last) out.push({ type: 'text', text: source.slice(last, m.index) });
      out.push({ type: 'tag', name: m[1], address: m[2], source: m[0] });
      last = m.index + m[0].length;
    }
    if (last < source.length) out.push({ type: 'text', text: source.slice(last) });
    return out;
  }

  // Le texte d'un commentaire prêt à écrire dans la page : le texte échappé par `escape` (la fonction de l'appelant), chaque tag en pastille. `title` = l'adresse.
  function toHtml(text, escape) {
    return parse(text).map((part) => (part.type === 'tag'
      ? `<span class="comment-tag" title="${escape(part.address)}">${escape(part.name)}</span>`
      : escape(part.text))).join('');
  }

  // Les adresses citées, sans doublon, dans l'ordre (pour les essais et pour dire « 2 personnes ») ; GFS les compare sans tenir compte des majuscules.
  function addressesOf(text) {
    const seen = new Set();
    return parse(text).filter((p) => p.type === 'tag').map((p) => p.address).filter((a) => {
      const key = a.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  // « @ » tapé EN DÉBUT DE MOT : au début du texte ou après un espace/retour à la ligne. « a@b » (au milieu d'une adresse) n'est pas un appel à l'annuaire.
  function atWordStart(text, index) {
    return isString(text) && Number.isInteger(index) && index >= 0 && text.charAt(index) === '@' && (index === 0 || /\s/.test(text.charAt(index - 1)));
  }

  // Remplace le « @ » tapé (à `atIndex`) par le tag suivi d'une espace (sauf si le texte continue déjà par une espace) ; `caret` = juste après. Si ce « @ » n'est plus
  // là (la personne a continué à taper pendant le choix), le tag est posé au curseur `fallbackCaret`.
  function insertTag(text, atIndex, tagText, fallbackCaret) {
    const value = isString(text) ? text : '';
    const stillThere = atWordStart(value, atIndex);
    const at = stillThere ? atIndex : Math.max(0, Math.min(Number.isInteger(fallbackCaret) ? fallbackCaret : value.length, value.length));
    const from = at;
    const to = stillThere ? at + 1 : at;
    const after = value.slice(to);
    const gap = after.length === 0 || !/^\s/.test(after) ? ' ' : '';
    const before = value.slice(0, from);
    // Un tag collé à un mot qui le précède (cas du repli au curseur) prend une espace devant.
    const lead = before.length && !/\s$/.test(before) ? ' ' : '';
    const next = `${before}${lead}${tagText}${gap}${after}`;
    // Le curseur se place après l'espace qui suit le tag (celle qu'on vient d'écrire, ou celle qui était déjà là).
    return { text: next, caret: before.length + lead.length + tagText.length + 1 };
  }

  return { NAME_MAX, ADDRESS_MAX, cleanAddress, cleanName, format, parse, toHtml, addressesOf, atWordStart, insertTag };
});
