/*
 * « Jamais d'impasse » (règle 17 du guide des apps de GFS, consigne 039, 10/12/2026) — sans navigateur ni GFS :
 *   node dev-tests/test-dead-ends.js
 *
 * Une phrase qui envoie la personne ailleurs (créer, ouvrir, installer, activer, « faites-le dans Grist ») doit, quand l'app peut faire le geste, porter un BOUTON qui le
 * fait ; quand seul Grist le peut, dire où cliquer (« exception ») ; quand le kit n'a pas le geste, le dire à GFS (« geste manquant au kit »). Ce fichier garde trois choses :
 *  1. le câblage des boutons (nuage de mots hors / dans GFS, refus d'une extension DIT, modèle refusé sans attendre la personne, « Importer un fichier… » de l'état sans table),
 *     lu dans les sources, chacun rejoué sur une version fautive ;
 *  2. la liste « Impasses » de `GFS-ETAT.md` : chaque état inventorié ici y est écrit avec son issue (bouton, exception, geste manquant au kit), et toute NOUVELLE phrase qui
 *     renvoie ailleurs dans le dictionnaire doit être inventoriée (ou justifiée comme « pas une impasse ») avant que l'essai passe ;
 *  3. des fautes volontaires : chacune doit être vue par au moins un des contrôles ci-dessus.
 * Les gestes (vrais clics, fr et en, dans un faux GFS) se jouent dans Chromium : `dev-tests/test-browser.js` (scénarios « jamais d'impasse »).
 */
'use strict';
const fs = require('fs');
const path = require('path');
const { read, readMain, readCharts } = require('./lib/helpers.js');
const i18n = require('../js/i18n.js');

const ROOT = path.join(__dirname, '..');
const failures = [];
const fail = (label, list) => { (Array.isArray(list) ? list : [list]).filter(Boolean).forEach((m) => failures.push(label + ' : ' + m)); };

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// 1. L'inventaire : un état où la personne ne reçoit qu'une phrase qui l'envoie ailleurs. `issue` = ce que la règle 17 demande de dire dans GFS-ETAT.md.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
const BUTTON = 'bouton';
const EXCEPTION = 'exception';
const MISSING = 'geste manquant au kit';
const INVENTORY = [
  { key: 'chart.wordCloudNeedsExtension', issue: BUTTON },
  { key: 'chart.wordCloudNeedsGfs', issue: EXCEPTION },
  { key: 'ext.pending.standalone', issue: EXCEPTION },
  { key: 'ext.standalone.body', issue: EXCEPTION },
  { key: 'ext.standalone.steps', issue: EXCEPTION },
  { key: 'ext.install.failed.body', issue: BUTTON },
  { key: 'comments.tag.noAddress', issue: BUTTON },
  { key: 'comments.tag.failed', issue: BUTTON },
  { key: 'comments.tag.refused', issue: EXCEPTION },
  { key: 'status.noTables', issue: BUTTON },
  { key: 'models.noTables', issue: BUTTON },
  { key: 'models.noFit', issue: BUTTON },
  { key: 'models.unknown', issue: EXCEPTION },
  { key: 'models.failed', issue: BUTTON },
  { key: 'welcome.emptyTable', issue: MISSING },
  { key: 'opening.error.unsupported', issue: EXCEPTION },
  { key: 'keywords.noColumns.pdf', issue: MISSING },
  { key: 'keywords.noColumns.text', issue: MISSING },
  { key: 'tileTable.failed', issue: EXCEPTION },
  { key: 'configNames.reload', issue: BUTTON },
  { key: 'pbixImport.dataHint', issue: MISSING }
];

// Les phrases du dictionnaire qui nomment un autre écran (Grist, « Apps et extensions », GFS) mais ne sont PAS des impasses : une explication, un indice, un nom d'écran de l'app.
const NOT_AN_IMPASSE = {
  'appearance.palette.lockGfs': 'dit pourquoi un réglage est verrouillé ; rien à faire ailleurs',
  'opening.hint': 'explique à quoi sert le réglage de l\'onglet d\'ouverture',
  'settings.credits.bioText': 'texte des Crédits',
  'warning.echarts': 'bandeau d\'erreur de chargement (le reste du widget marche)',
  'save.error.banner': 'l\'app réessaie seule et rien n\'est perdu tant que la page reste ouverte : la personne n\'a rien à faire ailleurs',
  'ext.install.failed.title': 'titre de la fenêtre dont `ext.install.failed.body` est le corps',
  'ext.standalone.steps.title': 'titre de la fenêtre dont `ext.standalone.steps` est le corps',
  'gfs.openApps': 'le NOM du bouton « Ouvrir Apps et extensions » (consigne 042), pas une phrase qui renvoie ailleurs',
  'gfs.gesture.unavailable': 'la raison dite à la place d\'un bouton qu\'on ne peut pas offrir (app seule, kit ou GFS d\'avant le geste) : elle explique, elle n\'envoie nulle part',
  'tileForm.numFormat.hint.columnEach': 'indice : « comme dans la colonne » (le réglage de Grist est seulement lu)',
  'tileForm.numFormat.hint.columnNone': 'indice : « comme dans la colonne » (le réglage de Grist est seulement lu)',
  'tileForm.numFormat.hint.columnOk': 'indice : « comme dans la colonne » (le réglage de Grist est seulement lu)'
};

// Ce qui fait d'une phrase une phrase « qui renvoie ailleurs » : elle nomme Grist (ou son panneau), l'écran « Apps et extensions » ou GFS comme l'endroit où faire quelque chose.
const SENDS_ELSEWHERE = /dans Grist|panneau de droite|panneau de Grist|Apps et extensions|dans \{nom\.(gfs|suite)\}|dans l.interface de Grist|ajoutez-en|créez-en|créez une|ouvrez «/i;

function dictionary() {
  return i18n.STRINGS;
}
function frOf(key) {
  const entry = dictionary()[key];
  return entry && (typeof entry === 'string' ? entry : entry.fr);
}

function checkInventory() {
  const bad = [];
  const seen = new Set();
  INVENTORY.forEach(({ key, issue }) => {
    if (seen.has(key)) bad.push('clé inventoriée deux fois : ' + key);
    seen.add(key);
    if (![BUTTON, EXCEPTION, MISSING].includes(issue)) bad.push(key + ' : issue inconnue « ' + issue + ' »');
    const entry = dictionary()[key];
    if (!entry || typeof entry.fr !== 'string' || typeof entry.en !== 'string' || !entry.fr || !entry.en) bad.push(key + ' : absente du dictionnaire (fr ou en)');
  });
  // Le filet : toute phrase du dictionnaire qui renvoie ailleurs est inventoriée, ou dite « pas une impasse » avec sa raison.
  Object.keys(dictionary()).forEach((key) => {
    const fr = frOf(key);
    if (typeof fr !== 'string' || !SENDS_ELSEWHERE.test(fr)) return;
    if (!seen.has(key) && !NOT_AN_IMPASSE[key]) bad.push('« ' + key + ' » renvoie ailleurs (« ' + fr.slice(0, 90) + '… ») : l\'inventorier (bouton, exception ou geste manquant au kit) ou la justifier dans NOT_AN_IMPASSE');
  });
  Object.keys(NOT_AN_IMPASSE).forEach((key) => { if (!dictionary()[key]) bad.push('NOT_AN_IMPASSE cite une clé qui n\'existe plus : ' + key); });
  return bad;
}

function impassesSection(text) {
  const start = text.indexOf('\n## Impasses');
  if (start === -1) return null;
  const rest = text.slice(start + 1);
  const next = rest.indexOf('\n## ', 3);
  return next === -1 ? rest : rest.slice(0, next);
}
function checkGfsEtat(text) {
  const bad = [];
  const section = impassesSection(text);
  if (section === null) return ['GFS-ETAT.md n\'a pas de section « ## Impasses »'];
  const lines = section.split('\n').filter((l) => /^- /.test(l));
  INVENTORY.forEach(({ key, issue }) => {
    const line = lines.find((l) => l.includes('`' + key + '`'));
    if (!line) { bad.push('« Impasses » ne cite pas `' + key + '`'); return; }
    if (!line.includes(issue)) bad.push('la ligne de `' + key + '` ne dit pas « ' + issue + ' » : ' + line.slice(0, 140));
  });
  const withoutOutcome = lines.filter((l) => !/(bouton|exception|geste manquant au kit)/.test(l));
  withoutOutcome.forEach((l) => bad.push('une ligne d\'« Impasses » sans issue (bouton, exception, geste manquant au kit) : ' + l.slice(0, 120)));
  // Chaque « geste manquant au kit » a sa ligne dans « Demandes à GFS ».
  const requests = (text.split('\n## Demandes à GFS')[1] || '').split('\n## ')[0];
  if (INVENTORY.some((e) => e.issue === MISSING) && !/geste manquant au kit/.test(requests)) bad.push('« Demandes à GFS » n\'a pas la ligne du « geste manquant au kit »');
  return bad;
}

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// 2. Le câblage, lu dans les sources.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
function sourcesNow() {
  return {
    cloud: read('js', 'charts-cloud.js'),
    panel: read('js', 'main-panel.js'),
    extensions: read('js', 'extensions.js'),
    keywords: read('js', 'keywords-panel.js'),
    session: read('js', 'main-session.js'),
    dialogs: read('js', 'main-dialogs.js'),
    render: read('js', 'main-render.js'),
    core: read('js', 'main-core.js'),
    index: read('index.html'),
    harness: read('dev-tests', 'harness.html'),
    css: read('css', 'style.css'),
    kit: read('kit', 'package.json')
  };
}

function checkWiring(src) {
  const bad = [];
  const ok = (label, cond) => { if (!cond) bad.push(label); };
  const noComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  const cloud = noComments(src.cloud);
  const session = noComments(src.session);
  const sessionModel = (session.match(/async function openModelById[\s\S]*?\n  }\n/) || [''])[0];

  // Le kit épinglé est celui qui a la règle.
  ok('le kit est à la 0.52.0 au moins (les gestes « Ouvrir Apps et extensions » et « Recharger », consigne 042 ; les composants communs, consigne 047 ; 0.55.0 depuis la 051)', (() => { const m = /"version":\s*"0\.(\d+)\.\d+"/.exec(src.kit); return !!m && Number(m[1]) >= 52; })());

  // Le nuage de mots : trois états, jamais un bouton faux.
  ok('`unavailableFor` existe', /function unavailableFor\(state\)/.test(cloud));
  ok('dans GFS, extension pas ajoutée : « Ajouter l\'extension » actif', /state === 'inactive'\) return \[t\('chart\.wordCloudNeedsExtension'\), \{ label: t\('ext\.add'\), onClick \}\]/.test(cloud));
  ok('extension donnée mais fichier refusé : la phrase seule (un bouton « Ajouter » serait faux)', /state === 'active'\) return \[t\('chart\.wordCloudNeedsGfs'\)\]/.test(cloud));
  ok('hors de GFS : le même bouton GRISÉ avec sa raison', /return \[t\('chart\.wordCloudNeedsGfs'\), \{ label: t\('ext\.add'\), title: t\('ext\.pending\.standalone'\), disabled: true, onClick \}\]/.test(cloud));
  ok('le clic passe par la même demande que la carte de type', /GristBI\.requestExtension\('nuage-de-mots', 'wordcloud'\)/.test(cloud) && /GristBI\.requestExtension = requestExtension;/.test(noComments(src.panel)));
  ok('le grisé est `aria-disabled` et la classe du kit, jamais `disabled` (le clic et le focus restent)', /setAttribute\('aria-disabled', 'true'\)/.test(cloud) && /classList\.add\('gf-greyed'\)/.test(cloud) && !/button\.disabled\s*=/.test(cloud));
  ok('le bouton est relié à sa phrase (`aria-describedby`)', /setAttribute\('aria-describedby', msg\.id\)/.test(cloud));
  ok('le bouton ne part pas dans les exports', /setAttribute\('data-export-skip', ''\)/.test(cloud));
  ok('un clic sur le bouton ne passe pas à la tuile', /ev\.stopPropagation\(\);\s*action\.onClick\(\);/.test(cloud));
  ok('la phrase ET son bouton se retirent ensemble au dessin suivant', /querySelectorAll\('\.tile-wordcloud-unavailable, \.tile-wordcloud-message'\)\.forEach/.test(cloud) && /render\(words[\s\S]*?removeUnavailable\(\);/.test(cloud));
  ok('le rendu passe l\'état de l\'extension à `unavailableFor`', /showUnavailable\(\.\.\.unavailableFor\(GristBI\.extensions && GristBI\.extensions\.stateOf\('nuage-de-mots'\)\)\)/.test(cloud));

  // Un clic qui n'aboutit pas est DIT (carte de type, bouton de la tuile, fenêtre des mots-clés).
  ok('`requestInstall` : seule l\'annulation de la personne ne se dit pas', /if \(!\(e && e\.code === 'GFS_ANNULE'\)\) return 'refused';/.test(noComments(src.extensions)));
  // Consigne 042 : le refus d'ajouter une extension a son bouton « Ouvrir Apps et extensions » (`GfsLink.openApps()`), ou, quand GFS ne sait pas le faire, la même fenêtre dit pourquoi.
  ok('la carte de type et le bouton de la tuile : un refus offre « Ouvrir Apps et extensions »', /state === 'refused'\) \{\s*await GristBI\.gfsGestures\.offer\(\{\s*title: t\('ext\.install\.failed\.title'\),[\s\S]*?gesture: 'openApps'/.test(noComments(src.panel)));
  ok('la fenêtre des mots-clés : un refus offre « Ouvrir Apps et extensions »', /result === 'refused'\) \{\s*await GristBI\.gfsGestures\.offer\(\{\s*title: t\('ext\.install\.failed\.title'\),[\s\S]*?gesture: 'openApps'/.test(noComments(src.keywords)));
  ok('plus de fenêtre sans bouton pour un refus d\'extension', !/dialogs\.notice\(\{\s*title: t\('ext\.install\.failed\.title'\)/.test(noComments(src.panel) + noComments(src.keywords)));
  // « Recharger » : le bandeau « noms changés » et le modèle non ouvert ; ni l'un ni l'autre n'attend la personne.
  ok('« noms changés » : « Recharger » (une fois), jamais attendu par la file d\'écriture', /if \(!reloadAsked\) \{ reloadAsked = true; offerReload\(t\('dialog\.error\.title'\), t\('configNames\.reload'\)\); \}/.test(session));
  ok('modèle non ouvert : « Recharger », puis `return false` tout de suite', /offerReload\(t\('models\.notOpened\.title'\), t\('models\.failed'\)\);[^\n]*\s*return false;/.test(session));
  ok('`offerReload` ne lève jamais et n\'est jamais attendue', /function offerReload\(title, message\) \{\s*GristBI\.gfsGestures\.offer\(\{ title, message, gesture: 'reload' \}\)\.catch\(/.test(session) && !/await offerReload/.test(session));
  ok('les deux anciennes fenêtres sans bouton ont disparu', !/showError\(t\('configNames\.reload'\)\)|showNotice\(t\('models\.failed'\)\)/.test(session));
  ok('les gestes sont chargés (`js/gfs-gestures.js`) et branchés sur le lien', /<script src="js\/gfs-gestures\.js"><\/script>/.test(src.index) && /<script src="\.\.\/js\/gfs-gestures\.js"><\/script>/.test(src.harness) && /GristBI\.gfsGestures\.attach\(S\.gfsLinkReady\);/.test(noComments(src.core)));

  // Un modèle refusé : une phrase qui dit quoi faire, jamais attendue par GFS, jamais une table créée sans la personne.
  ok('`explainModelRefusal` existe, avec « Importer un fichier… » et « Fermer »', /function explainModelRefusal\(message\)[\s\S]*?confirmLabel: t\('models\.importFile'\), cancelLabel: t\('dialog\.close'\)/.test(session));
  ok('« Importer un fichier… » ouvre la fenêtre d\'import (seulement si la personne le choisit)', /\.then\(\(wantsImport\) => \{ if \(wantsImport\) parts\.openFileImport\(\); \}\)/.test(session));
  ok('aucune table : la phrase puis `return false` tout de suite', /explainModelRefusal\(t\('models\.noTables'\)\); return false;/.test(sessionModel));
  ok('aucune table qui convient : la phrase puis `return false` tout de suite', /explainModelRefusal\(t\('models\.noFit', \{ needs \}\)\);\s*return false;/.test(sessionModel));
  ok('la réponse à GFS n\'attend pas la fenêtre (aucun `await` sur une fenêtre dans `openModelById`)', !/await GristBI\.dialogs/.test(sessionModel) && !/await explainModelRefusal/.test(sessionModel));
  ok('aucune table n\'est créée par le refus d\'un modèle', !/AddTable|createTable|addTable|createSample|importCsv|deposit\(|fabriquer\(/.test(sessionModel + (session.match(/function explainModelRefusal[\s\S]*?\n  }\n/) || [''])[0]));

  // L'état « aucune table » : « Importer un fichier… ».
  ok('`openFileImport` est une fonction de la fenêtre d\'import, rangée dans `parts`', /function openFileImport\(\)/.test(noComments(src.dialogs)) && /openFileImport, renderCommentsModal/.test(src.dialogs));
  ok('le bouton d\'import de l\'état « aucune table » et celui des Données font le même geste', /openPbixImportBtn\.addEventListener\('click', openFileImport\)/.test(src.dialogs) && /importFileConnectBtn\) importFileConnectBtn\.addEventListener\('click', openFileImport\)/.test(src.dialogs));
  ok('le bouton ne se montre que dans l\'état « aucune table » et sans connexion', /importFileConnectBtn\.hidden = connected \|\| S\.connectionState !== 'noTables';/.test(src.render));
  ok('`importFileConnectBtn` est lu dans le DOM et déposé', /const importFileConnectBtn = document\.getElementById\('import-file-connect'\);/.test(src.core) && /retryConnectBtn, importFileConnectBtn, rowCountEl/.test(src.core));
  [['index.html', src.index], ['harness', src.harness]].forEach(([name, html]) => {
    ok(name + ' : le bouton `#import-file-connect` existe, caché au départ, traduit', /<button id="import-file-connect" type="button" class="gf-btn" data-i18n="status\.importFile" hidden>Importer un fichier…<\/button>/.test(html));
    ok(name + ' : le bouton suit « Réessayer » dans l\'état vide', html.indexOf('id="retry-connect"') > 0 && html.indexOf('id="retry-connect"') < html.indexOf('id="import-file-connect"'));
  });
  ok('style : le bouton d\'import est centré par l\'écran vide du kit (aucune règle à lui) et se cache avec `[hidden]` (piège n°10)', !/#retry-connect, #import-file-connect \{/.test(src.css) && /#import-file-connect\[hidden\]/.test(src.css));
  ok('style : la phrase + le bouton du nuage de mots, et le grisé', /\.tile-wordcloud-unavailable \{ display: flex; flex-direction: column;/.test(src.css) && !/\.tile-wordcloud-action\[aria-disabled="true"\]/.test(src.css) && /\.tile-wordcloud-unavailable \.tile-wordcloud-message \{ padding: 0; \}/.test(src.css));
  return bad;
}

function checkTexts() {
  const bad = [];
  ['ext.add', 'ext.install.failed.title', 'ext.install.failed.body', 'models.notOpened.title', 'models.importFile', 'status.importFile', 'comments.tag.chooseAnother', 'comments.tag.failed', 'comments.tag.refused']
    .forEach((key) => {
      const entry = dictionary()[key];
      if (!entry || !entry.fr || !entry.en) bad.push('texte manquant : ' + key);
    });
  const t = (key, vars) => { i18n.setLang('fr'); return i18n.t(key, vars); };
  const expectFr = {
    'ext.add': 'Ajouter l’extension',
    'models.importFile': 'Importer un fichier…',
    'status.importFile': 'Importer un fichier…',
    'comments.tag.chooseAnother': 'Choisir une autre personne',
    'models.notOpened.title': 'Modèle non ouvert'
  };
  Object.entries(expectFr).forEach(([key, text]) => { if (t(key) !== text) bad.push(key + ' (fr) : « ' + t(key) + ' » au lieu de « ' + text + ' »'); });
  // Chaque phrase d'impasse donne quelque chose à faire (un verbe d'action), jamais seulement un constat.
  const action = /(importez|import a file|créez|create|ouvrez|open|rechargez|reload|ajoutez|add|remplacez|replace|choisissez|choose|écrivez|write|demandez|ask|exportez|export|réessayez|retry|attendez|wait)/i;
  // (Les états à bouton laissent le bouton dire le geste ; les autres, dont la phrase est tout ce que la personne reçoit, le disent eux-mêmes.)
  const SAYS_WHAT_TO_DO = ['ext.standalone.steps', 'ext.install.failed.body', 'status.noTables', 'models.noTables', 'models.noFit', 'models.failed', 'welcome.emptyTable', 'configNames.reload', 'pbixImport.dataHint'];
  SAYS_WHAT_TO_DO.forEach((key) => {
    ['fr', 'en'].forEach((lang) => {
      i18n.setLang(lang);
      const text = i18n.t(key, { needs: 'x', extension: 'x', table: 'x', column: 'x', feature: 'x', max: 1, message: 'x', n: 1 });
      if (!action.test(text)) bad.push(key + ' (' + lang + ') ne dit pas quoi faire : « ' + text.slice(0, 100) + ' »');
    });
  });
  i18n.setLang('fr');
  // Ce que dit « Importer un fichier… » d'un modèle refusé ne promet jamais une table créée seule.
  ['models.noTables', 'models.noFit'].forEach((key) => {
    ['fr', 'en'].forEach((lang) => {
      i18n.setLang(lang);
      const text = i18n.t(key, { needs: 'x' });
      if (!/(rouvrez|reopen|open the template again)/i.test(text)) bad.push(key + ' (' + lang + ') ne dit pas de rouvrir le modèle : « ' + text.slice(0, 100) + ' »');
    });
  });
  i18n.setLang('fr');
  return bad;
}

fail('inventaire', checkInventory());
const gfsEtat = fs.readFileSync(path.join(ROOT, 'GFS-ETAT.md'), 'utf8');
fail('GFS-ETAT.md', checkGfsEtat(gfsEtat));
const sources = sourcesNow();
fail('câblage', checkWiring(sources));
fail('textes', checkTexts());

// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
// 3. Fautes volontaires : chacune doit être vue.
// ---------------------------------------------------------------------------------------------------------------------------------------------------------------
function mutate(source, from, to) {
  if (!source.includes(from)) throw new Error('faute impossible à poser : « ' + from.slice(0, 70) + ' »');
  return source.replace(from, to);
}
const withSource = (name, text) => Object.assign({}, sources, { [name]: text });
const wiringFaults = {
  'le kit n\'est plus à la 0.52.0 au moins': withSource('kit', mutate(sources.kit, '"version": "0.55.0"', '"version": "0.47.0"')),
  'dans GFS, plus de bouton « Ajouter l\'extension »': withSource('cloud', mutate(sources.cloud, "return [t('chart.wordCloudNeedsExtension'), { label: t('ext.add'), onClick }];", "return [t('chart.wordCloudNeedsExtension')];")),
  'extension donnée mais fichier refusé : un bouton « Ajouter » faux': withSource('cloud', mutate(sources.cloud, "if (state === 'active') return [t('chart.wordCloudNeedsGfs')];", "if (state === 'active') return [t('chart.wordCloudNeedsGfs'), { label: t('ext.add'), onClick }];")),
  'hors de GFS : le bouton n\'est plus grisé': withSource('cloud', mutate(sources.cloud, 'title: t(\'ext.pending.standalone\'), disabled: true, onClick', 'title: t(\'ext.pending.standalone\'), onClick')),
  'le grisé devient un vrai `disabled`': withSource('cloud', mutate(sources.cloud, "if (action.disabled) { button.setAttribute('aria-disabled', 'true'); button.classList.add('gf-greyed'); }", 'if (action.disabled) button.disabled = true;')),
  'le bouton n\'a plus sa phrase en `aria-describedby`': withSource('cloud', mutate(sources.cloud, "button.setAttribute('aria-describedby', msg.id);", '')),
  'le bouton part dans les exports': withSource('cloud', mutate(sources.cloud, "button.setAttribute('data-export-skip', '');", '')),
  'le clic du bouton remonte à la tuile': withSource('cloud', mutate(sources.cloud, 'ev.stopPropagation();\n          action.onClick();', 'action.onClick();')),
  'le bouton reste après un dessin réussi': withSource('cloud', mutate(sources.cloud, "el.querySelectorAll('.tile-wordcloud-unavailable, .tile-wordcloud-message').forEach((node) => node.remove());", "el.querySelectorAll('.tile-wordcloud-message').forEach((node) => node.remove());")),
  'le rendu ignore l\'état de l\'extension': withSource('cloud', mutate(sources.cloud, "instance.showUnavailable(...unavailableFor(GristBI.extensions && GristBI.extensions.stateOf('nuage-de-mots')));", "instance.showUnavailable(t('chart.wordCloudNeedsGfs'));")),
  'le bouton de la tuile ne passe plus par la demande d\'extension': withSource('cloud', mutate(sources.cloud, "GristBI.requestExtension('nuage-de-mots', 'wordcloud')", "void 0")),
  'la demande d\'extension n\'est plus exposée': withSource('panel', mutate(sources.panel, 'GristBI.requestExtension = requestExtension;', '')),
  'un refus de GFS ne se dit plus (carte de type)': withSource('panel', mutate(sources.panel, "if (state === 'refused') {", "if (state === 'refused-never') {")),
  'un refus d\'extension redevient une fenêtre sans bouton (carte de type)': withSource('panel', mutate(sources.panel, "await GristBI.gfsGestures.offer({\n        title: t('ext.install.failed.title'),", "await GristBI.dialogs.notice({\n        title: t('ext.install.failed.title'),")),
  'un refus d\'extension redevient une fenêtre sans bouton (mots-clés)': withSource('keywords', mutate(sources.keywords, "await GristBI.gfsGestures.offer({\n        title: t('ext.install.failed.title'),", "await GristBI.dialogs.notice({\n        title: t('ext.install.failed.title'),")),
  'le refus d\'extension offre « Recharger » au lieu d\'« Ouvrir Apps et extensions »': withSource('panel', mutate(sources.panel, "gesture: 'openApps'\n      });\n      return;", "gesture: 'reload'\n      });\n      return;")),
  '« noms changés » n\'a plus son bouton « Recharger »': withSource('session', mutate(sources.session, "offerReload(t('dialog.error.title'), t('configNames.reload'));", "showError(t('configNames.reload'));")),
  'le modèle non ouvert n\'a plus son bouton « Recharger »': withSource('session', mutate(sources.session, "offerReload(t('models.notOpened.title'), t('models.failed'));", "showNotice(t('models.failed'));")),
  'le modèle non ouvert attend la fenêtre « Recharger »': withSource('session', mutate(sources.session, "offerReload(t('models.notOpened.title'), t('models.failed'));", "await offerReload(t('models.notOpened.title'), t('models.failed'));")),
  '`offerReload` ne rattrape plus un échec': withSource('session', mutate(sources.session, "gesture: 'reload' }).catch(", "gesture: 'reload' }).then(")),
  'le lien n\'est pas branché sur les gestes': withSource('core', mutate(sources.core, 'GristBI.gfsGestures.attach(S.gfsLinkReady);', '')),
  'index.html ne charge pas `js/gfs-gestures.js`': withSource('index', mutate(sources.index, '<script src="js/gfs-gestures.js"></script>', '')),
  'une annulation de la personne est dite comme un refus': withSource('extensions', mutate(sources.extensions, "if (!(e && e.code === 'GFS_ANNULE')) return 'refused';", "return 'refused';")),
  'un échec de GFS ne se dit plus (`requestInstall`)': withSource('extensions', mutate(sources.extensions, "if (!(e && e.code === 'GFS_ANNULE')) return 'refused';", '')),
  'la fenêtre des mots-clés ne dit plus un refus': withSource('keywords', mutate(sources.keywords, "if (result === 'refused') {", "if (result === 'refused-never') {")),
  'un modèle refusé sans « Importer un fichier… »': withSource('session', mutate(sources.session, "confirmLabel: t('models.importFile'), ", '')),
  'un modèle refusé n\'ouvre plus l\'import': withSource('session', mutate(sources.session, 'if (wantsImport) parts.openFileImport();', '')),
  'le refus d\'un modèle attend la fenêtre (GFS attendrait la personne)': withSource('session', mutate(sources.session, "if (!names.length) { explainModelRefusal(t('models.noTables')); return false; }", "if (!names.length) { await GristBI.dialogs.confirm({ title: 'x', message: t('models.noTables') }); return false; }")),
  'aucune table qui convient : la phrase d\'avant (sans quoi faire) revient': withSource('session', mutate(sources.session, "explainModelRefusal(t('models.noFit', { needs }));", "showNotice(t('models.noFit', { needs }));")),
  'le refus d\'un modèle crée une table': withSource('session', mutate(sources.session, "if (!names.length) { explainModelRefusal(t('models.noTables')); return false; }", "if (!names.length) { await GristBI.api.createTable('Exemple'); explainModelRefusal(t('models.noTables')); return false; }")),
  '`openFileImport` n\'est plus rangée dans `parts`': withSource('dialogs', mutate(sources.dialogs, 'openDetailModal, openFileImport, renderCommentsModal', 'openDetailModal, renderCommentsModal')),
  'le bouton d\'import de l\'état « aucune table » ne fait rien': withSource('dialogs', mutate(sources.dialogs, "if (importFileConnectBtn) importFileConnectBtn.addEventListener('click', openFileImport);", '')),
  'le bouton d\'import est toujours montré': withSource('render', mutate(sources.render, "importFileConnectBtn.hidden = connected || S.connectionState !== 'noTables';", 'importFileConnectBtn.hidden = false;')),
  'le bouton d\'import n\'est pas lu dans le DOM': withSource('core', mutate(sources.core, "const importFileConnectBtn = document.getElementById('import-file-connect');", 'const importFileConnectBtn = null;')),
  'index.html : le bouton d\'import a disparu': withSource('index', mutate(sources.index, '<button id="import-file-connect"', '<button id="import-file-connect-x"')),
  'le harnais : le bouton d\'import est visible au départ': withSource('harness', mutate(sources.harness, 'data-i18n="status.importFile" hidden>', 'data-i18n="status.importFile">')),
  'style : le bouton d\'import caché par `[hidden]` n\'est plus caché': withSource('css', mutate(sources.css, '#retry-connect[hidden], #import-file-connect[hidden], ', '#retry-connect[hidden], ')),
  'le grisé du bouton n\'a plus la classe du kit': withSource('cloud', mutate(sources.cloud, "button.classList.add('gf-greyed'); }", '}'))
};
for (const [name, mutated] of Object.entries(wiringFaults)) {
  if (!checkWiring(mutated).length) failures.push('faute volontaire non vue : ' + name);
}
const etatFaults = {
  'GFS-ETAT.md : plus de section « Impasses »': gfsEtat.replace('\n## Impasses', '\n## Autre chose'),
  'GFS-ETAT.md : un état oublié': gfsEtat.replace(/`status\.noTables`/g, '`status.autre`'),
  'GFS-ETAT.md : une issue qui change (bouton -> exception)': (() => {
    const section = impassesSection(gfsEtat);
    if (!section) return gfsEtat;
    const line = section.split('\n').find((l) => l.includes('`comments.tag.noAddress`'));
    return line ? gfsEtat.replace(line, line.replace(/bouton/g, 'mmm')) : gfsEtat;
  })(),
  'GFS-ETAT.md : plus de ligne « geste manquant au kit » dans les demandes': (() => {
    const [head, tail] = gfsEtat.split('\n## Demandes à GFS');
    return head + '\n## Demandes à GFS' + (tail || '').replace(/geste manquant au kit/g, 'rien');
  })()
};
for (const [name, text] of Object.entries(etatFaults)) {
  // La dernière faute ne touche que « Demandes à GFS » : la section « Impasses » garde ses mots, le contrôle du lien avec les demandes doit le voir.
  const seen = checkGfsEtat(text).length > 0;
  if (!seen) failures.push('faute volontaire non vue : ' + name);
}
// Une phrase de plus qui renvoie ailleurs, sans inventaire : le filet doit la voir.
{
  const key = 'zzz.test.impasse';
  i18n.STRINGS[key] = { fr: 'Ouvrez « Réglages » dans Grist puis revenez.', en: 'Open “Settings” in Grist, then come back.' };
  if (!checkInventory().some((m) => m.includes(key))) failures.push('faute volontaire non vue : une phrase qui renvoie ailleurs sans inventaire');
  delete i18n.STRINGS[key];
}
// Une clé inventoriée qui disparaît du dictionnaire.
{
  const saved = i18n.STRINGS['models.importFile'];
  delete i18n.STRINGS['status.noTables'];
  const seen = checkInventory().some((m) => m.includes('status.noTables'));
  i18n.STRINGS['status.noTables'] = i18n.STRINGS['status.noTables'] || saved;
  void saved;
  if (!seen) failures.push('faute volontaire non vue : une clé inventoriée a disparu du dictionnaire');
}

void readMain;
void readCharts;
if (failures.length) {
  console.error('ÉCHEC : « jamais d\'impasse »');
  failures.forEach((f) => console.error(' - ' + f));
  process.exit(1);
}
console.log('OK jamais d\'impasse — ' + INVENTORY.length + ' états inventoriés (bouton / exception / geste manquant au kit) et écrits dans GFS-ETAT.md, filet sur le dictionnaire, câblage des boutons, ' + (Object.keys(wiringFaults).length + Object.keys(etatFaults).length + 2) + ' fautes volontaires, toutes vues');
