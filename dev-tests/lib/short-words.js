/*
 * Les mots retirés de l'interface (audit du 23/12/2026, changement 11, liste validée par Antoine) et ce qui a le droit de les garder.
 * Lu par `dev-tests/test-interface-audit-5.js` (dictionnaire, page, modèles, vitrine, README) et par `dev-tests/test-browser.js` (l'écran affiché).
 */
'use strict';

const RETIRED = {
  fr: /\bdimensions?\b|\bmesures?\b|\bagr[ée]g|\bdrill|\bKPI\b|\bYTD\b|\bN-1\b|\btendances?\b|\bvisualisations?\b|\brapports?\b|\bdashboards?\b|boîtes? à moustaches|nuages? de points|\bjoindre\b|\bjointures?\b/i,
  en: /\bdimensions?\b|\bmeasures?\b|\baggregat|\bKPIs?\b|\bYTD\b|\byear-to-date\b|\bvisuali[sz]ations?\b|\breports?\b|\bjoin(?:s|ed|ing)?\b|\btrends?\b/i
};
const KEPT = {
  'layout.report.name': 'la disposition « Rapport » garde son nom',
  'style.editorial.desc': 'compare à un rapport imprimé',
  'gfs.newReportName': 'le nom du fichier dans GFS, déjà enregistré chez les personnes',
  'pbixImport.noLayout': 'le nom d\'un fichier à l\'intérieur d\'un fichier Power BI',
  'advice.reason.lineTime': 'la tendance que montre une courbe (le mot courant)',
  'advice.use.line': 'une courbe relie des points (« points are joined »), pas des tables',
  'advice.line.notTime': 'une courbe relierait des valeurs (« a line would join »), pas des tables',
  'models.page.evolution': '« Trend », le nom d\'un onglet',
  'advice.intent.trend': '« Trend », la question à laquelle répond une courbe'
};
// Une variable n'est pas un mot lu ({measure}, {dimension}) ; « par rapport à » n'est pas un rapport.
const readable = (text) => String(text).replace(/\{[^}]*\}/g, '…').replace(/par rapport (?=à|au)/g, '');
const retiredIn = (text, lang) => (readable(text).match(RETIRED[lang]) || [''])[0];

module.exports = { RETIRED, KEPT, readable, retiredIn };
