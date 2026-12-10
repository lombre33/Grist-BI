/*
 * Taguer une personne dans un commentaire (consigne GFS 031, point 3, 01/12/2026) — sans navigateur ni GFS :
 *   node dev-tests/test-comment-tags.js
 *
 *  - `js/comment-tags.js` (pur) : ce qu'on écrit (`@[Nom](adresse)`, nom d'au plus 80 signes sans `]` ni retour à la ligne, adresse sans espace ni parenthèse, rien
 *    du tout sans adresse), ce qu'on relit (aller-retour sur des noms piégés), l'affichage (tout échappé, adresse en infobulle), le « @ » en début de mot, la pose du
 *    tag dans le texte, des entrées hostiles et un texte énorme (aucun calcul qui s'emballe) ;
 *  - le câblage lu dans les sources (`js/main-dialogs.js` : seulement hébergé ET `choosePerson` connu du kit, un choix à la fois, fenêtre refermée pendant le choix,
 *    personne sans adresse DITE ; ordre des scripts ; textes fr/en ; style) ;
 *  - des fautes volontaires : chacune doit être vue par au moins un des contrôles ci-dessus.
 * Le geste réel (frappe, clic, pastille) se joue dans Chromium : `dev-tests/test-browser.js` (scénario « commentaires : taguer une personne »).
 */
'use strict';
const vm = require('vm');
const fs = require('fs');
const path = require('path');
const { read } = require('./lib/helpers.js');
const i18n = require('../js/i18n.js');

const ROOT = path.join(__dirname, '..');
const TAGS_SOURCE = fs.readFileSync(path.join(ROOT, 'js/comment-tags.js'), 'utf8');

function load(source) {
  const sandbox = { module: { exports: {} } };
  vm.runInNewContext(source, sandbox, { filename: 'comment-tags.js' });
  return sandbox.module.exports;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
const J = (x) => JSON.stringify(x);

// Les contrôles du module : rend la liste des défauts (vide = tout va bien).
function checkModule(tags) {
  const bad = [];
  const eq = (label, got, want) => { if (J(got) !== J(want)) bad.push(label + ' : ' + J(got) + ', attendu ' + J(want)); };
  const ok = (label, cond) => { if (!cond) bad.push(label); };
  const person = (nom, email) => ({ nom, email });

  // --- Ce qu'on écrit
  eq('format simple', tags.format(person('Anne Martin', 'anne@exemple.test')), { ok: true, text: '@[Anne Martin](anne@exemple.test)', name: 'Anne Martin', address: 'anne@exemple.test' });
  eq('nom avec ]', tags.format(person('Anne ] Martin', 'anne@exemple.test')).text, '@[Anne Martin](anne@exemple.test)');
  eq('nom avec plusieurs ]]', tags.format(person('A]]B', 'a@b.fr')).text, '@[AB](a@b.fr)');
  eq('retour à la ligne et tabulation', tags.format(person('Anne\nMartin\t(RH)', 'anne@exemple.test')).text, '@[Anne Martin (RH)](anne@exemple.test)');
  eq('séparateur de ligne Unicode', tags.format(person('Anne\u2028Martin\u2029', 'a@b.fr')).text, '@[Anne Martin](a@b.fr)');
  eq('caractères de contrôle', tags.format(person('Anne\u0007Martin\u007fX\u0085Y\u0000', 'a@b.fr')).text, '@[Anne Martin X Y](a@b.fr)');
  eq('espaces de bord', tags.format(person('  Anne  ', ' a@b.fr ')).text, '@[Anne](a@b.fr)');
  eq('nom vide : l\'adresse à défaut', tags.format(person('', 'a@b.fr')).text, '@[a@b.fr](a@b.fr)');
  eq('nom seulement fait de ]', tags.format(person(']]', 'a@b.fr')).text, '@[a@b.fr](a@b.fr)');
  eq('nom absent : l\'adresse à défaut', tags.format({ email: 'a@b.fr' }).text, '@[a@b.fr](a@b.fr)');
  eq('nom qui n\'est pas un texte', tags.format(person(42, 'a@b.fr')).text, '@[a@b.fr](a@b.fr)');
  const long = tags.format(person('é'.repeat(100), 'a@b.fr'));
  eq('nom coupé à 80 signes', Array.from(long.name).length, 80);
  eq('nom de 80 signes gardé entier', Array.from(tags.format(person('x'.repeat(80), 'a@b.fr')).name).length, 80);
  const emoji = tags.format(person('😀'.repeat(79) + '😀😀', 'a@b.fr'));
  ok('une paire de substitution n\'est jamais coupée en deux', Array.from(emoji.name).length === 80 && !/[\ud800-\udbff]$/.test(emoji.name) && emoji.name.indexOf('�') === -1);
  eq('adresse avec espace', tags.format(person('Anne', 'a b@c.fr')), { ok: false, why: 'address' });
  eq('adresse avec parenthèse', tags.format(person('Anne', 'a(b)@c.fr')), { ok: false, why: 'address' });
  eq('adresse sans @', tags.format(person('Anne', 'anne')), { ok: false, why: 'address' });
  eq('adresse avec deux @', tags.format(person('Anne', 'a@b@c.fr')), { ok: false, why: 'address' });
  eq('adresse en chevrons', tags.format(person('Anne', '<a@b.fr>')), { ok: false, why: 'address' });
  eq('adresse absente', tags.format({ nom: 'Anne' }), { ok: false, why: 'address' });
  eq('adresse vide', tags.format(person('Anne', '')), { ok: false, why: 'address' });
  eq('adresse qui n\'est pas un texte', tags.format(person('Anne', 12)), { ok: false, why: 'address' });
  eq('adresse trop longue', tags.format(person('Anne', 'a'.repeat(250) + '@b.fr')), { ok: false, why: 'address' });
  eq('annulé (null)', tags.format(null), { ok: false, why: 'person' });
  eq('rien', tags.format(undefined), { ok: false, why: 'person' });
  eq('une chaîne n\'est pas une personne', tags.format('anne@b.fr'), { ok: false, why: 'person' });

  // --- Aller-retour : ce qu'on écrit se relit tel quel
  ['Anne Martin', 'Dupont (RH)', 'O\'Neil', 'Zoë Müller', 'a@b', '<b>gras</b>', '"guillemets"', '[crochet', '😀 Anne', 'x'.repeat(80), '@[faux](x@y.fr)', 'a]b'].forEach((nom) => {
    const written = tags.format(person(nom, 'p.q+r@exemple.test'));
    const parts = tags.parse('avant ' + written.text + ' après');
    const found = parts.filter((p) => p.type === 'tag');
    ok('aller-retour « ' + nom + ' » : un seul tag relu', found.length === 1);
    ok('aller-retour « ' + nom + ' » : même nom, même adresse', found.length === 1 && found[0].name === written.name && found[0].address === 'p.q+r@exemple.test');
    ok('aller-retour « ' + nom + ' » : rien de perdu', parts.map((p) => (p.type === 'tag' ? p.source : p.text)).join('') === 'avant ' + written.text + ' après');
  });

  // --- Ce qu'on relit
  eq('texte sans tag', tags.parse('Bonjour'), [{ type: 'text', text: 'Bonjour' }]);
  eq('texte vide', tags.parse(''), []);
  eq('deux tags collés', tags.parse('@[A](a@b.fr)@[B](c@d.fr)').map((p) => p.type), ['tag', 'tag']);
  eq('une adresse tapée seule reste du texte', tags.parse('écrire à a@b.fr').map((p) => p.type), ['text']);
  eq('entre parenthèses mais pas une adresse : du texte', tags.parse('@[Anne](pas-une-adresse)').map((p) => p.type), ['text']);
  eq('nom avec retour à la ligne : du texte', tags.parse('@[An\nne](a@b.fr)').map((p) => p.type), ['text']);
  eq('nom trop long : du texte', tags.parse('@[' + 'x'.repeat(81) + '](a@b.fr)').map((p) => p.type), ['text']);
  eq('adresse avec espace : du texte', tags.parse('@[Anne](a b@c.fr)').map((p) => p.type), ['text']);
  eq('entrées qui ne sont pas du texte', [tags.parse(null), tags.parse(undefined), tags.parse(5), tags.parse({})], [[], [], [], []]);
  eq('adresses citées, sans doublon ni casse', tags.addressesOf('@[A](A@b.fr) et @[Z](a@B.fr) puis @[C](c@d.fr)'), ['A@b.fr', 'c@d.fr']);

  // --- L'affichage : tout est échappé, l'adresse est en infobulle
  eq('texte et tag', tags.toHtml('Salut @[Anne](a@b.fr) !', esc), 'Salut <span class="comment-tag" title="a@b.fr">Anne</span> !');
  eq('balisage dans le texte', tags.toHtml('<img src=x onerror=1> @[A](a@b.fr)', esc), '&lt;img src=x onerror=1&gt; <span class="comment-tag" title="a@b.fr">A</span>');
  eq('balisage dans le nom', tags.toHtml('@[<b>x</b>](a@b.fr)', esc), '<span class="comment-tag" title="a@b.fr">&lt;b&gt;x&lt;/b&gt;</span>');
  eq('guillemet dans l\'adresse (tag tapé à la main)', tags.toHtml('@[A](a"onmouseover=1@b.fr)', esc), '<span class="comment-tag" title="a&quot;onmouseover=1@b.fr">A</span>');
  eq('rien', [tags.toHtml(undefined, esc), tags.toHtml(null, esc), tags.toHtml('', esc)], ['', '', '']);
  eq('un tag mal formé est montré comme du texte', tags.toHtml('@[A](x)', esc), '@[A](x)');

  // --- Le « @ » en début de mot
  eq('@ au tout début', tags.atWordStart('@', 0), true);
  eq('@ après une espace', tags.atWordStart('Salut @', 6), true);
  eq('@ après un retour à la ligne', tags.atWordStart('Salut\n@', 6), true);
  eq('@ au milieu d\'un mot', tags.atWordStart('anne@', 4), false);
  eq('@ collé à la ponctuation', tags.atWordStart('(@', 1), false);
  eq('pas un @', tags.atWordStart('abc', 1), false);
  eq('hors du texte', [tags.atWordStart('@', 5), tags.atWordStart('@', -1), tags.atWordStart('@', 1.5), tags.atWordStart(null, 0), tags.atWordStart('@', undefined)], [false, false, false, false, false]);

  // --- Poser le tag dans le texte
  const T = '@[A](a@b.fr)';
  eq('à la fin du texte', tags.insertTag('Salut @', 6, T, 7), { text: 'Salut ' + T + ' ', caret: 6 + T.length + 1 });
  eq('au milieu du texte, une espace suit déjà', tags.insertTag('Salut @ ok', 6, T, 7), { text: 'Salut ' + T + ' ok', caret: 6 + T.length + 1 });
  eq('au milieu du texte, collé à la suite', tags.insertTag('Salut @ok', 6, T, 7), { text: 'Salut ' + T + ' ok', caret: 6 + T.length + 1 });
  eq('au tout début', tags.insertTag('@', 0, T, 1), { text: T + ' ', caret: T.length + 1 });
  eq('le « @ » a disparu pendant le choix : au curseur', tags.insertTag('Salutation', 6, T, 5), { text: 'Salut ' + T + ' ation', caret: 5 + 1 + T.length + 1 });
  eq('le « @ » a disparu : au curseur, collé à un mot', tags.insertTag('Salut', 6, T, 5), { text: 'Salut ' + T + ' ', caret: 5 + 1 + T.length + 1 });
  eq('le « @ » a été déplacé : jamais effacé ailleurs', tags.insertTag('x@ y', 0, T, 4), { text: 'x@ y ' + T + ' ', caret: 4 + 1 + T.length + 1 });
  eq('curseur hors du texte', tags.insertTag('ab ', 9, T, 99).text, 'ab ' + T + ' ');
  eq('texte qui n\'en est pas un', tags.insertTag(null, 0, T, 0).text, T + ' ');

  // --- Rien ne s'emballe
  const t0 = Date.now();
  tags.parse('@['.repeat(60000));
  tags.parse('@[' + 'a'.repeat(200000));
  tags.parse('@[a](' + 'b'.repeat(200000));
  tags.parse(('@[a](b@c.fr) ').repeat(20000));
  tags.toHtml(('Salut @[Anne](a@b.fr) ').repeat(10000), esc);
  ok('un texte énorme se lit vite (' + (Date.now() - t0) + ' ms)', Date.now() - t0 < 1500);
  return bad;
}

const failures = [];
const fail = (label, list) => list.forEach((m) => failures.push(label + ' : ' + m));

// 1. Le vrai module
fail('module', checkModule(load(TAGS_SOURCE)));

// 2. Le fichier est pur
{
  const code = TAGS_SOURCE.split('\n').filter((l) => !/^\s*(\/\/|\/\*|\*)/.test(l)).join('\n');
  [[/\bdocument\b/, 'document'], [/\bwindow\b/, 'window'], [/\bgrist\b/, 'grist'], [/\bfetch\b/, 'fetch'], [/\beval\b/, 'eval'], [/new Function/, 'new Function'], [/\binnerHTML\b/, 'innerHTML'],
    [/\brequire\(/, 'require'], [/\bimport\b/, 'import'], [/\blocalStorage\b/, 'localStorage'], [/\bconsole\b/, 'console'], [/Date\.now|new Date/, 'horloge']]
    .forEach(([re, name]) => { if (re.test(code)) failures.push('js/comment-tags.js n\'est plus pur : ' + name); });
  if (/[\u2028\u2029]/.test(TAGS_SOURCE)) failures.push('js/comment-tags.js : un séparateur de ligne Unicode littéral casserait une expression régulière');
}

// 3. Le câblage
const dialogs = read('js/main-dialogs.js');
const indexHtml = read('index.html');
const harnessHtml = read('dev-tests/harness.html');
const css = read('css/style.css');
function checkWiring(dlg, idx, harness) {
  const bad = [];
  const ok = (label, cond) => { if (!cond) bad.push(label); };
  const pos = (html, file) => html.indexOf('src="' + file + '"');
  ['js/comment-tags.js'].forEach((f) => {
    ok('index.html charge ' + f, pos(idx, f) > 0);
    ok('le harnais charge ../' + f, pos(harness, '../' + f) > 0);
    ok(f + ' est chargé avant js/main-dialogs.js (index.html)', pos(idx, f) > 0 && pos(idx, f) < pos(idx, 'js/main-dialogs.js'));
    ok(f + ' est chargé avant js/main-dialogs.js (harnais)', pos(harness, '../' + f) > 0 && pos(harness, '../' + f) < pos(harness, '../js/main-dialogs.js'));
  });
  ok('la liste affiche les tags par `commentTags.toHtml` avec la fonction d\'échappement', /GristBI\.commentTags\.toHtml\(c\.Text, escapeHtml\)/.test(dlg));
  ok('le texte d\'un commentaire n\'est plus écrit sans passer par le tag', !/\$\{escapeHtml\(c\.Text\)\}/.test(dlg));
  ok('un « @ » tapé : seulement un vrai caractère inséré', /event\.inputType !== 'insertText' \|\| event\.data !== '@'/.test(dlg));
  ok('seulement hébergé par GFS ET quand le kit sait `choosePerson`', /S\.gfsLink && S\.gfsLink\.hosted && typeof S\.gfsLink\.choosePerson === 'function'/.test(dlg));
  ok('le « @ » doit être en début de mot', /GristBI\.commentTags\.atWordStart\(commentTextInput\.value, atIndex\)/.test(dlg));
  ok('choosePerson reçoit le titre traduit', /choosePerson\(\{ titre: t\('comments\.tag\.title'\) \}\)/.test(dlg));
  ok('un seul choix à la fois', /if \(personPickInFlight \|\| !canTagPeople\(\)\) return;/.test(dlg) && /finally \{\s*personPickInFlight = false;/.test(dlg));
  ok('une fenêtre refermée pendant le choix n\'écrit rien', /const stillHere = \(\) => commentsModalTileId === tileId;/.test(dlg) && /if \(!stillHere\(\)\) return;\s*const tag = /.test(dlg));
  ok('la réponse passe par `commentTags.format`', /GristBI\.commentTags\.format\(person\)/.test(dlg));
  // Jamais d'impasse (règle 17 du guide des apps de GFS, consigne 039) : une personne sans adresse est DITE avec « Choisir une autre personne » (un second
  // `choosePerson`), un échec du choix est DIT (un refus : une phrase ; autre échec : « Réessayer »), rien de tout cela seulement dans la console.
  ok('une personne sans adresse est DITE, avec « Choisir une autre personne »', /why === 'address'\) again = await ask\(t\('comments\.tag\.noAddress'\), t\('comments\.tag\.chooseAnother'\)\)/.test(dlg));
  ok('le bouton « Choisir une autre personne » relance un second choix (boucle)', /while \(again && stillHere\(\)\) \{\s*again = false;/.test(dlg));
  ok('la question est une fenêtre à deux boutons (valider = l\'autre geste, Fermer)', /GristBI\.dialogs\.confirm\(\{ title: t\('comments\.tag\.title'\), message, confirmLabel, cancelLabel: t\('dialog\.close'\) \}\)/.test(dlg));
  ok('un refus du kit (GFS_REFUSE / GFS_INCONNU) est DIT', /e\.code === 'GFS_REFUSE' \|\| e\.code === 'GFS_INCONNU'\)\) await GristBI\.dialogs\.notice\(\{ title: t\('comments\.tag\.title'\), message: t\('comments\.tag\.refused'\) \}\)/.test(dlg));
  ok('un autre échec est DIT, avec « Réessayer »', /else again = await ask\(t\('comments\.tag\.failed'\), t\('status\.retry'\)\)/.test(dlg));
  ok('rien n\'est écrit quand il n\'y a pas de tag', /if \(!tag\.ok\) \{[^}]*continue;/.test(dlg));
  ok('l\'annulation de la personne ne dit rien et ne boucle pas', !/why === 'person'/.test(dlg));
  ok('le tag est posé par `insertTag`', /GristBI\.commentTags\.insertTag\(commentTextInput\.value, atIndex, tag\.text, commentTextInput\.selectionStart\)/.test(dlg));
  ok('un refus du kit laisse le « @ » (avertissement, pas d\'erreur)', /catch \(e\) \{\s*console\.warn\(/.test(dlg));
  ok('aucune lecture de l\'annuaire ni liste gardée', !/directory|annuaire|listPeople|people\s*=\s*\[/.test(dlg.replace(/\/\/.*$/gm, '')));
  return bad;
}
fail('câblage', checkWiring(dialogs, indexHtml, harnessHtml));
{
  const strings = i18n.STRINGS || null;
  ['comments.tag.title', 'comments.tag.noAddress', 'comments.tag.chooseAnother', 'comments.tag.failed', 'comments.tag.refused'].forEach((key) => {
    ['fr', 'en'].forEach((lang) => {
      i18n.setLang(lang);
      const text = i18n.t(key);
      if (!text || text === key) failures.push('texte manquant : ' + key + ' (' + lang + ')');
    });
  });
  i18n.setLang('fr');
  if (i18n.t('comments.tag.title') !== 'Taguer une personne') failures.push('titre fr : « ' + i18n.t('comments.tag.title') + ' »');
  i18n.setLang('en');
  if (i18n.t('comments.tag.title') !== 'Tag a person') failures.push('titre en : « ' + i18n.t('comments.tag.title') + ' »');
  i18n.setLang('fr');
  void strings;
  if (!/\.comment-tag\s*\{/.test(css)) failures.push('css/style.css n\'a pas de style `.comment-tag`');
}

// 4. Fautes volontaires : chacune doit être vue
function mutate(source, from, to) {
  if (!source.includes(from)) throw new Error('faute impossible à poser : « ' + from.slice(0, 60) + ' »');
  return source.replace(from, to);
}
const moduleFaults = {
  'le ] du nom n\'est plus retiré': mutate(TAGS_SOURCE, "raw.replace(/\\]/g, '').replace(", 'raw.replace('),
  'le retour à la ligne du nom reste': mutate(TAGS_SOURCE, ".replace(/[\\u0000-\\u001f\\u007f\\u0085\\u2028\\u2029]+/g, ' ')", ''),
  'le nom n\'est plus coupé': mutate(TAGS_SOURCE, 'return clip(name || address, NAME_MAX).trim();', 'return (name || address).trim();'),
  'nom coupé à 79': mutate(TAGS_SOURCE, 'const NAME_MAX = 80;', 'const NAME_MAX = 79;'),
  'le nom coupé au milieu d\'une paire de substitution': mutate(TAGS_SOURCE, 'const chars = Array.from(s); return chars.length <= max ? s : chars.slice(0, max).join(\'\');', 'return s.length <= max ? s : s.slice(0, max);'),
  'une adresse avec espace est acceptée': mutate(TAGS_SOURCE, 'const ADDRESS_WRITE = /^[^\\s()<>[\\]@]+@[^\\s()<>[\\]@]+$/;', 'const ADDRESS_WRITE = /^[^()<>[\\]@]+@[^()<>[\\]@]+$/;'),
  'une adresse sans @ est acceptée': mutate(TAGS_SOURCE, 'const ADDRESS_WRITE = /^[^\\s()<>[\\]@]+@[^\\s()<>[\\]@]+$/;', 'const ADDRESS_WRITE = /^[^\\s()<>[\\]]+$/;'),
  'une adresse trop longue est acceptée': mutate(TAGS_SOURCE, 'address.length <= ADDRESS_MAX && ', ''),
  'l\'adresse n\'est plus nettoyée des espaces de bord': mutate(TAGS_SOURCE, 'const address = raw.trim();', 'const address = raw;'),
  'sans nom, un nom vide au lieu de l\'adresse': mutate(TAGS_SOURCE, 'return clip(name || address, NAME_MAX).trim();', 'return clip(name, NAME_MAX).trim();'),
  'sans adresse, un tag est écrit quand même': mutate(TAGS_SOURCE, "if (!address) return { ok: false, why: 'address' };", ''),
  'annulé = « adresse manquante »': mutate(TAGS_SOURCE, "if (!person || typeof person !== 'object') return { ok: false, why: 'person' };", "if (!person || typeof person !== 'object') return { ok: false, why: 'address' };"),
  'le nom n\'est plus échappé dans la pastille': mutate(TAGS_SOURCE, '${escape(part.name)}</span>', '${part.name}</span>'),
  'l\'adresse n\'est plus échappée dans l\'infobulle': mutate(TAGS_SOURCE, 'title="${escape(part.address)}"', 'title="${part.address}"'),
  'l\'infobulle dit le nom, pas l\'adresse': mutate(TAGS_SOURCE, 'title="${escape(part.address)}"', 'title="${escape(part.name)}"'),
  'le texte autour n\'est plus échappé': mutate(TAGS_SOURCE, ': escape(part.text))).join', ': part.text)).join'),
  'un tag sans vraie adresse est relu': mutate(TAGS_SOURCE, "if (!hasAt(m[2])) continue;", ''),
  'le texte entre deux tags est perdu': mutate(TAGS_SOURCE, "if (m.index > last) out.push({ type: 'text', text: source.slice(last, m.index) });", ''),
  'le texte après le dernier tag est perdu': mutate(TAGS_SOURCE, "if (last < source.length) out.push({ type: 'text', text: source.slice(last) });", ''),
  'un nom de 81 signes est relu': mutate(TAGS_SOURCE, '{1,80})\\]', '{1,200})\\]'),
  'un @ au milieu d\'un mot compte': mutate(TAGS_SOURCE, '(index === 0 || /\\s/.test(text.charAt(index - 1)))', 'true'),
  'un @ ailleurs qu\'à l\'index compte': mutate(TAGS_SOURCE, "text.charAt(index) === '@' && ", ''),
  'pas d\'espace après le tag': mutate(TAGS_SOURCE, "const gap = after.length === 0 || !/^\\s/.test(after) ? ' ' : '';", "const gap = '';"),
  'deux espaces quand il y en a déjà une': mutate(TAGS_SOURCE, "const gap = after.length === 0 || !/^\\s/.test(after) ? ' ' : '';", "const gap = ' ';"),
  'le « @ » reste dans le texte': mutate(TAGS_SOURCE, 'const to = stillThere ? at + 1 : at;', 'const to = at;'),
  'repli à la fin du texte au lieu du curseur': mutate(TAGS_SOURCE, 'Math.min(Number.isInteger(fallbackCaret) ? fallbackCaret : value.length, value.length)', 'value.length'),
  'les adresses citées comptées deux fois selon la casse': mutate(TAGS_SOURCE, 'const key = a.toLowerCase();', 'const key = a;'),
};
for (const [name, source] of Object.entries(moduleFaults)) {
  let seen;
  try { seen = checkModule(load(source)).length > 0; } catch (e) { seen = true; }
  if (!seen) failures.push('FAUTE NON VUE (module) : ' + name);
}
const wiringFaults = {
  'la pastille n\'est plus posée': mutate(dialogs, 'GristBI.commentTags.toHtml(c.Text, escapeHtml)', 'escapeHtml(c.Text)'),
  'le « @ » ouvre le choix même au milieu d\'un mot': mutate(dialogs, 'if (GristBI.commentTags.atWordStart(commentTextInput.value, atIndex)) offerPersonTag(atIndex);', 'offerPersonTag(atIndex);'),
  'le « @ » collé ou copié ouvre le choix': mutate(dialogs, "event.inputType !== 'insertText' || event.data !== '@' || !canTagPeople()", '!canTagPeople()'),
  'hors de GFS le choix s\'ouvre quand même': mutate(dialogs, 'S.gfsLink && S.gfsLink.hosted && typeof', 'S.gfsLink && typeof'),
  'un kit sans choosePerson plante au lieu de laisser le « @ »': mutate(dialogs, " && typeof S.gfsLink.choosePerson === 'function'", ''),
  'plusieurs choix à la fois': mutate(dialogs, 'if (personPickInFlight || !canTagPeople()) return;', 'if (!canTagPeople()) return;'),
  'le choix reste « en cours » après une erreur': mutate(dialogs, '      personPickInFlight = false;\n', ''),
  'la fenêtre refermée reçoit quand même le tag': mutate(dialogs, 'if (!stillHere()) return;\n        const tag', 'const tag'),
  'une personne sans adresse n\'est pas dite': mutate(dialogs, "if (tag.why === 'address') again = await ask(t('comments.tag.noAddress'), t('comments.tag.chooseAnother'));", ''),
  'une personne sans adresse : plus de « Choisir une autre personne »': mutate(dialogs, "if (tag.why === 'address') again = await ask(t('comments.tag.noAddress'), t('comments.tag.chooseAnother'));", "if (tag.why === 'address') await ask(t('comments.tag.noAddress'), t('dialog.close'));"),
  'le second choix n\'est pas relancé': mutate(dialogs, 'while (again && stillHere()) {', 'while (false) {'),
  'un échec du choix reste dans la console': mutate(dialogs, "else again = await ask(t('comments.tag.failed'), t('status.retry'));", ''),
  'un refus du kit reste dans la console': mutate(dialogs, "await GristBI.dialogs.notice({ title: t('comments.tag.title'), message: t('comments.tag.refused') });", ';'),
  'le « Réessayer » n\'offre plus d\'essai': mutate(dialogs, "else again = await ask(t('comments.tag.failed'), t('status.retry'));", "else await ask(t('comments.tag.failed'), t('status.retry'));"),
  'un tag sans adresse est écrit': mutate(dialogs, 'if (!tag.ok) {', 'if (false) {'),
  'le titre n\'est pas passé': mutate(dialogs, "choosePerson({ titre: t('comments.tag.title') })", 'choosePerson({})'),
  'le tag est écrit sans passer par `format`': mutate(dialogs, 'GristBI.commentTags.format(person)', '{ ok: true, text: String(person && person.nom) }'),
  'un refus du kit casse la saisie': mutate(dialogs, "console.warn('[GristBI] choix d\\'une personne à taguer impossible', e);", 'throw e;'),
};
for (const [name, source] of Object.entries(wiringFaults)) {
  if (checkWiring(source, indexHtml, harnessHtml).length === 0) failures.push('FAUTE NON VUE (câblage) : ' + name);
}
{
  const noScript = indexHtml.replace('  <script src="js/comment-tags.js"></script>\n', '');
  if (checkWiring(dialogs, noScript, harnessHtml).length === 0) failures.push('FAUTE NON VUE (câblage) : index.html sans le script');
  const late = indexHtml.replace('  <script src="js/comment-tags.js"></script>\n', '').replace('  <script src="js/main-dialogs.js"></script>\n', '  <script src="js/main-dialogs.js"></script>\n  <script src="js/comment-tags.js"></script>\n');
  if (checkWiring(dialogs, late, harnessHtml).length === 0) failures.push('FAUTE NON VUE (câblage) : script chargé après js/main-dialogs.js');
}

if (failures.length) {
  console.error('ÉCHEC commentaires tagués :\n  - ' + failures.join('\n  - '));
  process.exit(1);
}
console.log('OK commentaires tagués — module (écrit, relu, affiché, @ en début de mot, pose du tag, texte énorme), câblage, textes, ' + (Object.keys(moduleFaults).length + Object.keys(wiringFaults).length + 2) + ' fautes volontaires, toutes vues');
