/*
 * Audit de l'interface du 23/12/2026, lot 3 « Des mots courts » — sans navigateur :
 *   node dev-tests/test-interface-audit-3.js
 *
 * Changement 12, « des textes courts » :
 *  - aucun texte de l'interface ne dépasse 200 signes, en français ni en anglais (treize le faisaient, jusqu'à 454) ;
 *  - aucun ne cite un fichier, une adresse ou une note de développement : la console garde le détail technique ;
 *  - la fenêtre d'une fonction grisée tient en deux temps : ce que la fonction demande, puis, par « Comment faire ? », la marche à suivre
 *    (`js/gfs-gestures.js:explainStandalone`, le seul endroit : la carte de type, la tuile et les mots-clés passent par lui).
 *
 * Tout est rejoué sur des VERSIONS FAUTIVES : chacune doit être vue. Les vrais clics se jouent dans Chromium (`dev-tests/test-browser.js`, scénario
 * « jamais d'impasse », hors de GFS).
 */
'use strict';
const { assert, createChecks, loadInVm, readPages } = require('./lib/shared.js');
const { read } = require('./lib/helpers.js');

// Les objets d'un `vm` ont d'autres prototypes : on compare le contenu.
const checks = createChecks({ normalize: (value) => (value === undefined ? value : JSON.parse(JSON.stringify(value))) });
const { ok, eq } = checks;
const MAX = 200;

const FILES = {
  app: ['js', 'i18n-strings-app.js'], panels: ['js', 'i18n-strings-panels.js'], advice: ['js', 'i18n-strings-advice.js'],
  gestures: ['js', 'gfs-gestures.js'], panel: ['js', 'main-panel.js'], keywords: ['js', 'keywords-panel.js'], html: ['index.html']
};
const sources = () => Object.fromEntries(Object.entries(FILES).map(([key, parts]) => [key, read(...parts)]));

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Les textes
// ---------------------------------------------------------------------------------------------------------------------------------------------
const TECHNICAL = /https?:|\bcdn|jsdelivr|\bjs\/|\.md\b|<code|vendoris|PptxGenJS|ECharts/i;

function checkTexts(dictionary) {
  const texts = Object.entries(dictionary);
  ok(texts.length > 900, 'le dictionnaire entier est lu (' + texts.length + ' textes)');
  const long = [];
  const technical = [];
  texts.forEach(([key, entry]) => ['fr', 'en'].forEach((lang) => {
    if (Array.from(entry[lang]).length > MAX) long.push(`${key} (${lang}, ${Array.from(entry[lang]).length})`);
    if (TECHNICAL.test(entry[lang])) technical.push(`${key} (${lang})`);
  }));
  eq(long, [], `aucun texte de plus de ${MAX} signes`);
  eq(technical, [], 'aucun texte ne cite un fichier, une adresse ni une bibliothèque');

  // Ce que chaque texte raccourci doit encore dire : une phrase courte qui a perdu son sens ne vaut pas mieux.
  const says = (key, fr, en) => {
    ok(fr.test(dictionary[key].fr), key + ' (fr) : « ' + dictionary[key].fr + ' »');
    ok(en.test(dictionary[key].en), key + ' (en) : « ' + dictionary[key].en + ' »');
  };
  says('ext.standalone.body', /^« \{feature\} » .*« \{extension\} ».*\{nom\.suite\}.*tableaux de bord ne changent pas/, /^“\{feature\}” .*“\{extension\}”.*\{nom\.suite\}.*dashboards do not change/);
  says('ext.standalone.steps', /panneau de droite de Grist, remplacez l’adresse.*\{nom\.suite\}.*galerie.*efface les réglages/, /Grist’s right panel, replace the widget’s address.*\{nom\.suite\}.*gallery.*erases/);
  says('ext.install.failed.body', /\{extension\}.*Apps et extensions.*revenez ici/, /\{extension\}.*Apps and extensions.*come back here/);
  says('export.pptx.networkError', /connexion.*réessayez.*réseau bloque/, /connection.*try again.*network.*blocking/);
  says('warning.echarts', /graphiques n'ont pas pu être chargés.*Rechargez la page.*prévenez/, /charts could not be loaded.*Reload the page.*tell/);
  says('comments.noReport', /pas encore enregistré.*prochains commentaires/, /isn't saved yet.*next comments/);
  says('namesMerge.message', /seulement là où il n'y a rien.*Rien n'est supprimé/, /only where nothing is there.*Nothing is deleted/);
  says('pbixImport.intro', /\.pbix.*\.pbit.*données du fichier ne sont pas importées/, /\.pbix.*\.pbit.*data is not imported/);
  says('pbixImport.csvIntro', /Exporter les données.*aperçu.*qu’après votre accord/, /Export data.*preview.*once you agree/);
  ['joins.pick.doneChildren', 'joins.pick.doneList'].forEach((key) => says(key, /\{tables\}.*filtres du tableau de bord ne s'y appliquent pas.*Tables liées/, /\{tables\}.*dashboard filters do not apply.*Linked tables/));
}

// Le texte écrit dans la page (lu avant la traduction, ou si le dictionnaire manque) est celui du dictionnaire : jamais l'ancien, plus long.
function checkFallbacks(html, dictionary) {
  ['warning.echarts', 'settings.credits.bioText', 'pbixImport.intro', 'pbixImport.dataHint', 'pbixImport.csvIntro', 'emptyState.hint'].forEach((key) => {
    const written = html.match(new RegExp('data-i18n(?:-html)?="' + key.replace(/\./g, '\\.') + '"[^>]*>([^<]*)</'));
    ok(written, key + ' est écrit dans la page');
    eq(written && written[1].replace(/\s+/g, ' ').trim(), dictionary[key].fr, key + ' : la page porte le texte du dictionnaire');
  });
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// La fenêtre d'une fonction grisée, en deux temps
// ---------------------------------------------------------------------------------------------------------------------------------------------
async function checkWindow(gestures) {
  for (const answer of [true, false]) {
    const log = [];
    const dialogs = {
      confirm: (opts) => { log.push(['confirm', opts]); return Promise.resolve(answer); },
      notice: (opts) => { log.push(['notice', opts]); return Promise.resolve(); }
    };
    const t = (key, vars) => key + (vars ? JSON.stringify(vars) : '');
    const result = await gestures.create({ dialogs: () => dialogs, t }).explainStandalone('Nuage', 'Extension');
    eq(log[0], ['confirm', {
      title: 'ext.standalone.title', message: 'ext.standalone.body{"feature":"Nuage","extension":"Extension"}', confirmLabel: 'ext.standalone.how', cancelLabel: 'dialog.close'
    }], 'd\'abord ce que la fonction demande, avec « Comment faire ? » et « Fermer »');
    if (answer) eq(log.slice(1), [['notice', { title: 'ext.standalone.steps.title', message: 'ext.standalone.steps' }]], '« Comment faire ? » ouvre la marche à suivre');
    else eq(log.length, 1, '« Fermer » n\'ouvre rien d\'autre');
    eq(result, answer, 'le résultat dit si la marche à suivre a été demandée');
  }
}

function checkWiring(src) {
  ok(src.panel.includes("GristBI.gfsGestures.explainStandalone(t('tileForm.type.' + type), t('ext.name.' + extensionId))"), 'la carte de type et la tuile passent par la même fenêtre');
  ok(src.keywords.includes("if (result === 'standalone') await GristBI.gfsGestures.explainStandalone(t('keywords.source.pdf'), t('ext.name.' + EXTENSION_ID))"), 'les mots-clés aussi');
  [src.panel, src.keywords].forEach((source) => ok(!/ext\.standalone\./.test(source), 'aucune copie de cette fenêtre ailleurs'));
}

async function verify(src) {
  const dictionary = {};
  ['app', 'panels', 'advice'].forEach((name) => Object.assign(dictionary, loadInVm(src[name], name + '.js')));
  checkTexts(dictionary);
  checkFallbacks(src.html, dictionary);
  await checkWindow(loadInVm(src.gestures, 'gfs-gestures.js'));
  checkWiring(src);
}

// ---------------------------------------------------------------------------------------------------------------------------------------------
// Versions fautives
// ---------------------------------------------------------------------------------------------------------------------------------------------
const MUTANTS = [
  ['un texte français redevient long', 'panels', 'Vos tableaux de bord ne changent pas.', 'Vos tableaux de bord ne changent pas. Pour l’ajouter sans rien perdre : dans le panneau de droite de Grist, remplacez l’adresse du widget.'],
  ['un texte anglais redevient long', 'panels', 'Your dashboards do not change.', 'Your dashboards do not change. To add it without losing anything: in Grist’s right panel, replace the widget’s address with the other one.'],
  ['un message cite une adresse', 'app', 'Vérifiez votre connexion, puis réessayez. Si', 'Vérifiez votre connexion à cdn.jsdelivr.net, puis réessayez. Si'],
  ['un message cite un fichier', 'app', 'Les graphiques n\\\'ont pas pu être chargés', 'Les graphiques (js/vendor/echarts) n\\\'ont pas pu être chargés'],
  ['un message cite la bibliothèque', 'advice', 'Graphique indisponible : voir', 'ECharts indisponible : voir'],
  ['la marche à suivre oublie la galerie', 'panels', 'Ne passez pas par la galerie des widgets : elle efface les réglages de cette vue. ', ''],
  ['la fusion des noms ne dit plus que rien n\'est supprimé', 'panels', ' Rien n\\\'est supprimé.', ''],
  ['l\'import ne dit plus que les données restent dehors', 'panels', ' Les données du fichier ne sont pas importées.', ''],
  ['le résumé ne dit plus que les filtres ne s\'appliquent pas', 'app', 'Il compte toutes les lignes : les filtres du tableau de bord ne s\\\'y appliquent pas.', 'Il compte toutes les lignes.'],
  ['la page garde l\'ancien texte', 'html', 'Lit les graphiques d\'un fichier .pbix', 'Lit les visuels d\'un fichier .pbix'],
  ['la fenêtre du grisé n\'a plus de bouton', 'gestures', 'const wantsSteps = await dialogs().confirm({', 'const wantsSteps = await dialogs().notice({'],
  ['« Annuler » au lieu de « Fermer »', 'gestures', "        confirmLabel: t('ext.standalone.how'),\n        cancelLabel: t('dialog.close')", "        confirmLabel: t('ext.standalone.how')"],
  ['« Comment faire ? » n\'ouvre rien', 'gestures', 'if (wantsSteps === true) await dialogs().notice({', 'if (false) await dialogs().notice({'],
  ['la marche à suivre s\'ouvre aussi après « Fermer »', 'gestures', 'if (wantsSteps === true) await dialogs().notice({', 'await dialogs().notice({'],
  ['la fonction n\'est plus nommée', 'gestures', "t('ext.standalone.body', { feature, extension })", "t('ext.standalone.body')"],
  ['la carte de type n\'explique plus rien', 'panel', "await GristBI.gfsGestures.explainStandalone(t('tileForm.type.' + type), t('ext.name.' + extensionId));", ''],
  ['les mots-clés n\'expliquent plus rien', 'keywords', "if (result === 'standalone') await GristBI.gfsGestures.explainStandalone(", "if (result === 'jamais') await GristBI.gfsGestures.explainStandalone("]
];

(async () => {
  await verify(sources());
  const pages = readPages();
  Object.values(pages).forEach((page) => ok(!/js\/vendor\/echarts\/echarts\.min\.js<\/code>/.test(page), 'plus de chemin de fichier dans un bandeau, page et harnais'));
  const passed = checks.count;
  const missed = [];
  for (const [label, key, cited, replacement] of MUTANTS) {
    const base = sources();
    assert.strictEqual(base[key].split(cited).length - 1, 1, `version fautive « ${label} » : le texte cité doit figurer une fois, et une seule, dans ${FILES[key].join('/')}`);
    const faulty = Object.assign({}, base, { [key]: base[key].replace(cited, () => replacement) });
    let seen = false;
    try { await verify(faulty); } catch (e) { seen = true; }
    if (!seen) missed.push(label);
  }
  assert.deepStrictEqual(missed, [], `versions fautives non vues : ${missed.join(' ; ')}`);
  console.log(`OK audit de l'interface, lot 3 — ${passed} vérifications (textes de ${MAX} signes au plus, fenêtre du grisé en deux temps), ${MUTANTS.length} versions fautives vues sur ${MUTANTS.length}`);
})().catch((e) => { console.error(String(e.message || e).slice(0, 1500)); process.exitCode = 1; });
