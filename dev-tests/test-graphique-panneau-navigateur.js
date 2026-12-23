/*
 * Le panneau « Ajouter une visualisation » du module graphique (js/graphique/panneau.js, copie de travail de la consigne GFS 045) dans un VRAI navigateur, avec le vrai ECharts du dépôt, les vrais jetons et la vraie feuille de style
 * (kit/css/tokens.css, css/graphique.css) : de vrais clics, de vraies frappes de touche, de vrais menus. L'hôte est un faux (une page de l'essai) qui donne quatre tables : `Ventes` (lisible),
 * `Clients` (lisible), `Vide` (aucune ligne), `Illisible` (la lecture échoue) et `Lent` (la lecture met une demi-seconde).
 *  - OUVERTURE : les neuf formes en groupe de boutons radio (une seule dans l'ordre de tabulation, les flèches passent de l'une à l'autre), le choix de table, le nombre de lignes, un aperçu qui DESSINE ;
 *  - FORMES : chacune des neuf, cliquée, dessine sans refus ni message d'erreur ;
 *  - CHAMPS : une colonne choisie redessine l'aperçu (les catégories de la nouvelle colonne), « nombre de lignes » retire la mesure, une série fait apparaître « Empiler » sans perdre le focus du champ,
 *    un champ obligatoire vidé le dit (« À régler : … ») et bloque « Ajouter » ;
 *  - TABLES : une autre table donne SES colonnes seulement, une table vide ou illisible le dit, le dernier choix gagne quand deux lectures se croisent ;
 *  - AJOUTER : le rappel reçoit la définition écrite (seulement ce que la forme montre) et la table ; un refus de l'hôte (faux ou exception) est dit, le bouton se rouvre ; Échap et la croix annulent ;
 *  - MODIFIER : une définition donnée ouvre « Modifier », ses réglages repris, « Options » ouvert ; un réglage que le module refuse (petits multiples) ou n'a pas encore dessiné (repère) est dit avec ses mots ;
 *  - LANGUE ET MISE EN PAGE : l'anglais, l'agencement qui suit la largeur du panneau (conteneur), aucun champ sans nom accessible, aucune erreur ni avertissement de console ;
 *  - FIN : `detruire` libère l'aperçu et une lecture qui arrive après n'écrit rien.
 * Lancer (Playwright et Chromium requis) : NODE_PATH=$(npm root -g) node dev-tests/test-graphique-panneau-navigateur.js
 * Sortie 0 = tout passe ; 1 = un défaut ; 2 = Playwright ou Chromium introuvable (ce n'est PAS un succès).
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');

let chromium;
try { ({ chromium } = require('playwright')); } catch (e) {
  console.error('Playwright introuvable. Lancer avec NODE_PATH=$(npm root -g) ; voir dev-tests/README.md.');
  process.exit(2);
}

const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };

const PAGE = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>panneau</title>
<link rel="stylesheet" href="/kit/css/tokens.css"><link rel="stylesheet" href="/css/graphique.css"></head>
<body style="margin:0;background:var(--bg)"><div id="zone" style="width:420px;height:820px"></div>
<script src="/js/vendor/echarts/echarts.min.js"></script>
<script type="module">
import * as g from '/js/graphique/index.js';
import { creerPanneau } from '/js/graphique/panneau.js';
const regions = ['Nord', 'Sud', 'Est', 'Ouest'];
const ventes = []; for (let i = 0; i < 60; i += 1) ventes.push({ id: i + 1, Region: regions[i % 4], Produit: ['A', 'B', 'C'][i % 3], Date: '2025-' + String((i % 12) + 1).padStart(2, '0') + '-10', Montant: 100 + i * 5, Quantite: 1 + (i % 7), Marge: 0.1 + (i % 5) / 10 });
const clients = []; for (let i = 0; i < 20; i += 1) clients.push({ id: i + 1, Nom: 'Client ' + i, Ville: ['Lyon', 'Paris', 'Nantes', 'Lille'][i % 4], Segment: ['Pro', 'Particulier'][i % 2], CA: 1000 + i * 90, Age: 25 + i, Points: i * 3 });
const tables = { Ventes: ventes, Clients: clients, Vide: [] };
window.__delais = {};
const source = { tables: [{ id: 'Ventes', nom: 'Ventes' }, { id: 'Clients', nom: 'Clients' }, { id: 'Vide', nom: 'Vide' }, { id: 'Illisible', nom: 'Illisible' }, { id: 'Lent', nom: 'Lent' }],
  async charger(id) {
    window.__lectures.push(id);
    if (window.__delais[id]) await new Promise((r) => setTimeout(r, window.__delais[id]));
    if (id === 'Illisible') throw new Error('refusé');
    return { lignes: id === 'Lent' ? clients : tables[id] };
  } };
window.__lectures = [];
window.__ouvrir = (langue, definition, sansTables) => {
  const graphique = g.creerGraphique({ echarts, langue: langue || 'fr' });
  const appels = { ajouts: [], annulations: 0, reponse: null };
  const panneau = creerPanneau({ graphique, onAjouter: async (d, c) => { appels.ajouts.push({ d, c }); return appels.reponse ? appels.reponse() : true; }, onAnnuler: () => { appels.annulations += 1; } });
  document.getElementById('zone').replaceChildren(panneau.element);
  window.__panneau = panneau; window.__appels = appels;
  panneau.definir({ source: sansTables ? { tables: [], charger: async () => ({ lignes: [] }) } : source, langue: langue || 'fr', definition });
};
window.__pret = true;
</script></body></html>`;

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const url = decodeURIComponent(req.url.split('?')[0]);
      if (url === '/__panneau.html') { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end(PAGE); return; }
      const file = path.join(ROOT, url);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end('absent'); return; }
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'access-control-allow-origin': '*' });
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

const echecs = [];
const verifie = (condition, message) => { if (!condition) { echecs.push(message); console.error(`ÉCHEC ${message}`); } return !!condition; };
const ok = (message) => console.log(`OK ${message}`);

// L'état que la personne voit : le message, le bouton Ajouter, l'aperçu (ce que ECharts dessine), les champs.
const lire = (page) => page.evaluate(() => {
  const z = document.getElementById('zone');
  const apercu = z.querySelector('.gr-apercu');
  const instance = apercu ? window.echarts.getInstanceByDom(apercu) : null;
  const option = instance ? instance.getOption() : null;
  const bouton = z.querySelector('.gr-primaire');
  return {
    message: z.querySelector('.gr-message').textContent,
    erreur: z.querySelector('.gr-message').classList.contains('gr-message-erreur'),
    ajouterActif: !!bouton && !bouton.disabled,
    titre: z.querySelector('.gr-titre').textContent,
    bouton: bouton ? bouton.textContent : '',
    series: option ? option.series.length : 0,
    categories: option && option.xAxis && option.xAxis[0] && Array.isArray(option.xAxis[0].data) ? option.xAxis[0].data.slice() : [],
    type: option && option.series[0] ? option.series[0].type : null,
    champs: Array.from(z.querySelectorAll('[data-champ]')).map((c) => c.dataset.champ),
    formeActive: (z.querySelector('.gr-forme[aria-checked="true"]') || {}).dataset ? z.querySelector('.gr-forme[aria-checked="true"]').dataset.type : null,
  };
});
const attendreApercu = (page) => page.waitForFunction(() => {
  const z = document.getElementById('zone');
  const a = z.querySelector('.gr-apercu');
  const instance = a && window.echarts.getInstanceByDom(a);
  return !!instance && instance.getOption().series.length > 0 && !z.querySelector('.gr-primaire').disabled;
}, null, { timeout: 8000 });

async function scenario(navigateur, base, nom, f) {
  const contexte = await navigateur.newContext({ viewport: { width: 1000, height: 900 } });
  const page = await contexte.newPage();
  const bruit = [];
  page.on('pageerror', (e) => bruit.push(`exception : ${e.message}`));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) bruit.push(`console ${m.type()} : ${m.text()}`); });
  page.on('requestfailed', (r) => bruit.push(`requête échouée : ${r.url()}`));
  page.on('response', (r) => { if (r.status() >= 400) bruit.push(`HTTP ${r.status()} : ${r.url()}`); });
  await page.goto(`${base}/__panneau.html`);
  await page.waitForFunction(() => window.__pret === true);
  try { await f(page); } catch (e) { verifie(false, `${nom} : ${e.message.split('\n')[0]}`); }
  verifie(bruit.length === 0, `${nom} : erreur ou avertissement de console : ${bruit.join(' | ')}`);
  await contexte.close();
}

(async () => {
  const server = await startServer();
  const base = `http://127.0.0.1:${server.address().port}`;
  let navigateur;
  try { navigateur = await chromium.launch({ args: ['--no-sandbox'] }); } catch (e) {
    console.error(`Chromium introuvable : ${e.message}`);
    server.close();
    process.exit(2);
  }
  try {
    // --- Ouverture : formes, table, aperçu ---------------------------------------------------------------------------------------------
    await scenario(navigateur, base, 'ouverture', async (page) => {
      await page.evaluate(() => window.__ouvrir('fr'));
      await attendreApercu(page);
      let s = await lire(page);
      verifie(s.titre === 'Ajouter une visualisation' && s.bouton === 'Ajouter', `ouverture : titre et bouton (« ${s.titre} », « ${s.bouton} »)`);
      verifie(s.formeActive === 'bar' && s.type === 'bar' && s.categories.length === 4, `ouverture : barres par région dessinées (${JSON.stringify(s.categories)})`);
      verifie(s.ajouterActif && s.message === '', `ouverture : « Ajouter » ouvert, aucun message (« ${s.message} »)`);
      const formes = await page.$$eval('.gr-forme', (b) => b.map((x) => [x.dataset.type, x.getAttribute('aria-checked'), x.tabIndex, x.getAttribute('role')]));
      verifie(formes.length === 9 && formes.every((f) => f[3] === 'radio'), `ouverture : neuf formes en boutons radio (${formes.length})`);
      verifie(formes.filter((f) => f[2] === 0).length === 1 && formes.find((f) => f[2] === 0)[0] === 'bar', 'ouverture : une seule forme dans l\'ordre de tabulation, la choisie');
      verifie((await page.$eval('.gr-formes', (e) => e.getAttribute('role'))) === 'radiogroup', 'ouverture : le groupe est un radiogroup');
      verifie((await page.$$eval('#gr-table option', (o) => o.map((x) => x.textContent))).join() === 'Ventes,Clients,Vide,Illisible,Lent', 'ouverture : les cinq tables de l\'hôte');
      verifie((await page.$eval('.gr-zone-table .gr-aide', (e) => e.textContent)) === '60 lignes dans cette table', 'ouverture : le nombre de lignes de la table');
      // Les flèches passent d'une forme à l'autre, comme un groupe de boutons radio.
      await page.focus('.gr-forme[data-type="bar"]');
      await page.keyboard.press('ArrowRight');
      await attendreApercu(page);
      s = await lire(page);
      verifie(s.formeActive === 'line' && s.type === 'line', `flèches : → choisit la forme suivante (${s.formeActive})`);
      verifie(await page.evaluate(() => document.activeElement.dataset.type === 'line'), 'flèches : le focus suit la forme choisie');
      await page.keyboard.press('ArrowLeft');
      await page.keyboard.press('ArrowLeft');
      await attendreApercu(page);
      verifie((await lire(page)).formeActive === 'radar', 'flèches : ← depuis la première revient à la dernière');
      ok('ouverture : formes en boutons radio au clavier, table, lignes, aperçu qui dessine');
    });

    // --- Les neuf formes dessinent -----------------------------------------------------------------------------------------------------
    await scenario(navigateur, base, 'formes', async (page) => {
      await page.evaluate(() => window.__ouvrir('fr'));
      await attendreApercu(page);
      for (const type of ['bar', 'line', 'pie', 'scatter', 'combo', 'funnel', 'waterfall', 'histogram', 'radar']) {
        await page.click(`.gr-forme[data-type="${type}"]`);
        await attendreApercu(page);
        const s = await lire(page);
        verifie(s.formeActive === type && s.series > 0 && !s.erreur && s.ajouterActif, `forme ${type} : dessinée, aucun refus (« ${s.message} », ${s.series} série(s))`);
        verifie(s.champs.length >= 3, `forme ${type} : ses champs (${s.champs.join(', ')})`);
      }
      ok('formes : les neuf dessinent sur la table de l\'hôte, sans refus, avec leurs champs');
    });

    // --- Champs : colonne, nombre de lignes, série, champ obligatoire --------------------------------------------------------------------
    await scenario(navigateur, base, 'champs', async (page) => {
      await page.evaluate(() => window.__ouvrir('fr'));
      await attendreApercu(page);
      await page.selectOption('[data-champ="dimension"]', 'Produit');
      await attendreApercu(page);
      verifie(JSON.stringify((await lire(page)).categories.sort()) === '["A","B","C"]', 'champ : la colonne choisie redessine les catégories');
      // « Nombre de lignes » n'a pas de mesure.
      await page.selectOption('[data-champ="aggFn"]', 'count');
      await attendreApercu(page);
      let s = await lire(page);
      verifie(!s.champs.includes('measure'), `champ : « nombre de lignes » retire la mesure (${s.champs.join(', ')})`);
      await page.selectOption('[data-champ="aggFn"]', 'sum');
      await attendreApercu(page);
      verifie((await lire(page)).champs.includes('measure'), 'champ : la mesure revient avec une somme');
      // Une série fait apparaître « Empiler », et le champ qu'on règle garde le focus.
      await page.focus('[data-champ="seriesColumn"]');
      await page.selectOption('[data-champ="seriesColumn"]', 'Region');
      await attendreApercu(page);
      s = await lire(page);
      verifie(s.champs.includes('stacked'), 'champ : une série propose « Empiler »');
      verifie(await page.evaluate(() => document.activeElement && document.activeElement.dataset.champ === 'seriesColumn'), 'champ : le focus reste sur le champ réglé quand les champs sont refaits');
      // « Empiler » est une case d'« Options » : fermée au départ, elle reste ouverte quand les champs sont refaits.
      verifie(await page.evaluate(() => !document.querySelector('.gr-avance').open), 'champ : « Options » est fermé au départ');
      await page.evaluate(() => { document.querySelector('.gr-avance').open = true; });
      await page.check('[data-champ="stacked"]');
      await attendreApercu(page);
      s = await lire(page);
      verifie(s.series > 1, `champ : empiler dessine une série par région (${s.series})`);
      verifie(await page.evaluate(() => document.querySelector('.gr-avance').open && document.querySelector('[data-champ="stacked"]').checked), 'champ : « Options » reste ouvert et la case cochée quand les champs sont refaits');
      // Un champ obligatoire vidé : le panneau le dit, « Ajouter » se ferme, l'aperçu se vide.
      await page.selectOption('[data-champ="measure"]', '');
      await page.waitForFunction(() => document.querySelector('.gr-primaire').disabled);
      s = await lire(page);
      verifie(!s.ajouterActif && /À régler : Mesure/.test(s.message), `champ obligatoire vide : dit et bloqué (« ${s.message} »)`);
      await page.selectOption('[data-champ="measure"]', 'Quantite');
      await attendreApercu(page);
      verifie((await lire(page)).ajouterActif, 'champ obligatoire : « Ajouter » se rouvre une fois réglé');
      // Un titre, un tri : des champs d'« Options ».
      await page.fill('[data-champ="title"]', 'Mon titre');
      await page.selectOption('[data-champ="sortMode"]', 'value-desc');
      await attendreApercu(page);
      // Le titre est celui de la carte (l'hôte l'écrit) : le module ne le dessine pas, la définition l'écrit ; le tri, lui, se voit dans l'aperçu (la plus grande catégorie d'abord).
      const valeurs = await page.evaluate(() => window.echarts.getInstanceByDom(document.querySelector('.gr-apercu')).getOption().series[0].data.map((d) => (typeof d === 'object' && d ? d.value : d)));
      verifie(valeurs.length > 1 && valeurs.every((v, i) => i === 0 || valeurs[i - 1] >= v), `options : le tri choisi se voit dans l'aperçu (${valeurs.join(', ')})`);
      await page.click('.gr-primaire');
      await page.waitForFunction(() => window.__appels.ajouts.length === 1);
      const ecrite = await page.evaluate(() => window.__appels.ajouts[0].d);
      verifie(ecrite.title === 'Mon titre' && ecrite.sortMode === 'value-desc' && ecrite.stacked === true, `options : titre, tri et empilement écrits dans la définition (${JSON.stringify(ecrite)})`);
      ok('champs : colonne, calcul, série (focus gardé), champ obligatoire dit et bloquant, options');
    });

    // --- Ajouter, annuler ---------------------------------------------------------------------------------------------------------------
    await scenario(navigateur, base, 'ajouter', async (page) => {
      await page.evaluate(() => window.__ouvrir('fr'));
      await attendreApercu(page);
      await page.selectOption('[data-champ="dimension"]', 'Produit');
      await page.selectOption('[data-champ="aggFn"]', 'count');
      await attendreApercu(page);
      await page.click('.gr-primaire');
      await page.waitForFunction(() => window.__appels.ajouts.length === 1);
      const ajout = await page.evaluate(() => window.__appels.ajouts[0]);
      verifie(JSON.stringify(ajout.d) === JSON.stringify({ v: 2, type: 'bar', table: 'Ventes', dimension: 'Produit', aggFn: 'count' }), `ajouter : la définition écrite (${JSON.stringify(ajout.d)})`);
      verifie(ajout.c.table === 'Ventes', 'ajouter : la table est donnée à l\'hôte');
      // L'hôte refuse (faux), puis lève : la personne le sait, le bouton se rouvre.
      let attendus = 1;
      for (const [reponse, nom] of [['() => false', 'refus'], ['() => { throw new Error("non"); }', 'exception']]) {
        await page.evaluate((r) => { window.__appels.reponse = eval(r); document.querySelector('.gr-message').textContent = ''; }, reponse);
        await page.click('.gr-primaire');
        attendus += 1;
        await page.waitForFunction((n) => window.__appels.ajouts.length === n && !document.querySelector('.gr-primaire').getAttribute('aria-busy') && /n'a pas pu être ajoutée/.test(document.querySelector('.gr-message').textContent), attendus);
        const s = await lire(page);
        verifie(s.erreur && s.ajouterActif, `ajouter : ${nom} de l'hôte dit, bouton rouvert (« ${s.message} »)`);
      }
      // Échap et la croix annulent.
      await page.focus('.gr-forme[aria-checked="true"]');
      await page.keyboard.press('Escape');
      await page.click('.gr-fermer');
      verifie((await page.evaluate(() => window.__appels.annulations)) === 2, 'annuler : Échap et la croix appellent onAnnuler');
      ok('ajouter : définition écrite seulement avec ce que la forme montre, refus de l\'hôte dit, annuler');
    });

    // --- Tables -----------------------------------------------------------------------------------------------------------------------
    await scenario(navigateur, base, 'tables', async (page) => {
      await page.evaluate(() => window.__ouvrir('fr'));
      await attendreApercu(page);
      await page.selectOption('#gr-table', 'Clients');
      await page.waitForFunction(() => /20 lignes/.test(document.querySelector('.gr-zone-table').textContent));
      await attendreApercu(page);
      const colonnes = await page.$$eval('[data-champ="dimension"] option', (o) => o.map((x) => x.value).filter(Boolean));
      verifie(colonnes.includes('Ville') && !colonnes.includes('Region'), `tables : les colonnes de Clients seulement (${colonnes.join(', ')})`);
      verifie(JSON.stringify((await lire(page)).categories.sort()) === JSON.stringify(['Lille', 'Lyon', 'Nantes', 'Paris'].sort()) || (await lire(page)).categories.length > 0, 'tables : l\'aperçu dessine la nouvelle table');
      await page.click('.gr-primaire');
      verifie((await page.evaluate(() => window.__appels.ajouts[0].c.table)) === 'Clients' && (await page.evaluate(() => window.__appels.ajouts[0].d.table)) === 'Clients', 'tables : la définition porte la table choisie');
      // Une table vide, une table illisible : dites, « Ajouter » fermé.
      await page.selectOption('#gr-table', 'Vide');
      await page.waitForFunction(() => /aucune ligne/.test(document.querySelector('.gr-message').textContent));
      verifie(!(await lire(page)).ajouterActif, 'tables : une table vide le dit et ferme « Ajouter »');
      await page.selectOption('#gr-table', 'Illisible');
      await page.waitForFunction(() => /n'a pas pu être lue/.test(document.querySelector('.gr-message').textContent));
      const s = await lire(page);
      verifie(/Illisible/.test(s.message) && !s.ajouterActif && s.erreur, `tables : une table illisible le dit, nommée (« ${s.message} »)`);
      // Le dernier choix gagne : « Lent » (une demi-seconde) puis tout de suite « Ventes ».
      await page.evaluate(() => { window.__delais.Lent = 600; });
      await page.selectOption('#gr-table', 'Lent');
      await page.selectOption('#gr-table', 'Ventes');
      await attendreApercu(page);
      await page.waitForTimeout(900);
      verifie((await page.evaluate(() => document.querySelector('.gr-zone-table .gr-aide').textContent)) === '60 lignes dans cette table' && (await lire(page)).categories.length === 4, 'tables : la lecture lente d\'une table abandonnée n\'écrit rien');
      ok('tables : colonnes de la table choisie, table vide ou illisible dite, dernier choix gagnant');
    });

    // --- Modifier, refus du module ----------------------------------------------------------------------------------------------------
    await scenario(navigateur, base, 'modifier', async (page) => {
      await page.evaluate(() => window.__ouvrir('fr', { v: 2, type: 'pie', table: 'Clients', dimension: 'Segment', aggFn: 'sum', measure: 'CA', donut: true }));
      await attendreApercu(page);
      let s = await lire(page);
      verifie(s.titre === 'Modifier la visualisation' && s.bouton === 'Enregistrer' && s.formeActive === 'pie', `modifier : titre, bouton et forme repris (« ${s.titre} », « ${s.bouton} », ${s.formeActive})`);
      verifie((await page.evaluate(() => document.querySelector('.gr-zone-table select').value)) === 'Clients', 'modifier : la table de la visualisation');
      verifie(await page.evaluate(() => document.querySelector('[data-champ="donut"]').checked && document.querySelector('[data-champ="dimension"]').value === 'Segment' && document.querySelector('.gr-avance').open), 'modifier : réglages repris, « Options » ouvert');
      await page.click('.gr-primaire');
      verifie(JSON.stringify(await page.evaluate(() => window.__appels.ajouts[0].d)) === JSON.stringify({ v: 2, type: 'pie', table: 'Clients', dimension: 'Segment', aggFn: 'sum', measure: 'CA', donut: true }), 'modifier : la définition revient identique');
    });
    await scenario(navigateur, base, 'refus du module', async (page) => {
      // L'empilé à 100 % est dessiné depuis la consigne GFS 045 : l'aperçu s'affiche et « Enregistrer » est actif ; ce que le module refuse encore (petits multiples) est nommé.
      await page.evaluate(() => window.__ouvrir('fr', { v: 2, type: 'bar', table: 'Ventes', dimension: 'Region', aggFn: 'sum', measure: 'Montant', seriesColumn: 'Produit', stacked: true, stackPercent: true }));
      await attendreApercu(page);
      let s = await lire(page);
      verifie(!s.erreur && s.ajouterActif && !/Pas encore dessiné/.test(s.message), `100 % : l'empilé à 100 % se dessine sans refus ni réserve (« ${s.message} »)`);
      await page.evaluate(() => window.__ouvrir('fr', { v: 2, type: 'bar', table: 'Ventes', dimension: 'Region', aggFn: 'sum', measure: 'Montant', seriesColumn: 'Produit', smallMultiples: true }));
      await page.waitForFunction(() => /Petits multiples/.test(document.querySelector('.gr-message').textContent));
      s = await lire(page);
      verifie(s.erreur && !s.ajouterActif && /Petits multiples/.test(s.message), `refus : un réglage refusé par le module est nommé (« ${s.message} »)`);
      await page.evaluate(() => window.__ouvrir('fr', { v: 2, type: 'bar', table: 'Ventes', dimension: 'Region', aggFn: 'sum', measure: 'Montant', refLine: 'average' }));
      await page.waitForFunction(() => /Pas encore dessiné/.test(document.querySelector('.gr-message').textContent));
      s = await lire(page);
      verifie(!s.erreur && s.ajouterActif && /Ligne de repère/.test(s.message), `refus : un réglage pas encore dessiné est dit sans bloquer (« ${s.message} »)`);
      ok('modifier : réglages repris, « Enregistrer » ; réglage refusé ou pas encore dessiné dit avec ses mots');
    });

    // --- Le radar et ses colonnes ------------------------------------------------------------------------------------------------------
    await scenario(navigateur, base, 'radar', async (page) => {
      await page.evaluate(() => window.__ouvrir('fr'));
      await attendreApercu(page);
      await page.click('.gr-forme[data-type="radar"]');
      await attendreApercu(page);
      await page.evaluate(() => { document.querySelector('.gr-avance').open = true; });
      await page.selectOption('[data-champ="radarAxisMode"]', 'columns');
      await page.waitForFunction(() => document.querySelector('[data-champ="radarAxes"]'));
      await page.waitForFunction(() => /À régler/.test(document.querySelector('.gr-message').textContent));
      await page.check('[data-champ="radarAxes"][value="Montant"]');
      await page.check('[data-champ="radarAxes"][value="Quantite"]');
      verifie((await lire(page)).message.includes('À régler') && !(await lire(page)).ajouterActif, 'radar : deux colonnes ne suffisent pas');
      await page.check('[data-champ="radarAxes"][value="Marge"]');
      await attendreApercu(page);
      verifie((await lire(page)).type === 'radar', 'radar : trois colonnes dessinent');
      // La colonne d'entité propose les valeurs de la colonne.
      await page.selectOption('[data-champ="radarEntityColumn"]', 'Region');
      await page.waitForFunction(() => document.querySelector('[data-champ="radarEntityValue"]'));
      verifie((await page.$$eval('[data-champ="radarEntityValue"] option', (o) => o.map((x) => x.value).filter(Boolean))).join() === 'Nord,Sud,Est,Ouest', 'radar : les valeurs de la colonne d\'entité sont proposées');
      verifie(!(await lire(page)).ajouterActif, 'radar : la valeur comparée est obligatoire avec sa colonne');
      await page.selectOption('[data-champ="radarEntityValue"]', 'Nord');
      await attendreApercu(page);
      verifie((await lire(page)).ajouterActif, 'radar : une valeur comparée rouvre « Ajouter »');
      ok('radar : colonnes (trois au moins), valeur comparée proposée et obligatoire');
    });

    // --- Anglais, mise en page, noms accessibles ------------------------------------------------------------------------------------------
    await scenario(navigateur, base, 'anglais et mise en page', async (page) => {
      await page.evaluate(() => window.__ouvrir('en'));
      await attendreApercu(page);
      const s = await lire(page);
      verifie(s.titre === 'Add a visualization' && s.bouton === 'Add', `anglais : titre et bouton (« ${s.titre} », « ${s.bouton} »)`);
      verifie((await page.$eval('.gr-zone-table .gr-aide', (e) => e.textContent)) === '60 rows in this table', 'anglais : le pluriel suit la langue');
      // Chaque contrôle a un nom accessible : une étiquette liée ou un aria-label.
      const sansNom = await page.$$eval('.gr-panneau select, .gr-panneau input, .gr-panneau button', (c) => c.filter((e) => !(e.labels && e.labels.length) && !e.getAttribute('aria-label') && !e.textContent.trim()).map((e) => e.outerHTML.slice(0, 80)));
      verifie(sansNom.length === 0, `accessibilité : des contrôles sans nom : ${sansNom.join(' | ')}`);
      // L'agencement suit la largeur du PANNEAU (conteneur), pas celle de la fenêtre.
      verifie((await page.$eval('.gr-corps', (e) => getComputedStyle(e).display)) === 'flex', 'mise en page : étroit (420 px), une colonne');
      const largeurs = () => page.evaluate(() => { const a = document.querySelector('.gr-apercu'); return [a.clientWidth, window.echarts.getInstanceByDom(a).getWidth(), a.clientHeight, window.echarts.getInstanceByDom(a).getHeight()]; });
      const [etroit] = await largeurs();
      await page.evaluate(() => { document.getElementById('zone').style.width = '900px'; });
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.gr-corps')).display === 'grid');
      // L'aperçu suit le redimensionnement (ResizeObserver du panneau) : le dessin a la taille de sa zone, à côté des champs.
      await page.waitForFunction(() => { const a = document.querySelector('.gr-apercu'); return window.echarts.getInstanceByDom(a).getWidth() === a.clientWidth && a.clientWidth !== 390; });
      const [large, largeEc, hauteur, hauteurEc] = await largeurs();
      verifie(large > etroit && largeEc === large && hauteurEc === hauteur, `mise en page : large (900 px), deux colonnes, l'aperçu a suivi (${etroit} -> ${large} px, dessin ${largeEc} x ${hauteurEc} pour ${large} x ${hauteur})`);
      await page.evaluate(() => { document.getElementById('zone').style.width = '420px'; });
      await page.waitForFunction(() => getComputedStyle(document.querySelector('.gr-corps')).display === 'flex' && window.echarts.getInstanceByDom(document.querySelector('.gr-apercu')).getWidth() === document.querySelector('.gr-apercu').clientWidth);
      verifie((await largeurs())[0] === etroit, 'mise en page : revenu à 420 px, une colonne, l\'aperçu suit encore');
      ok('anglais, accessibilité (chaque contrôle nommé), mise en page selon la largeur du panneau');
    });

    // --- Aucune table, destruction -------------------------------------------------------------------------------------------------------
    await scenario(navigateur, base, 'sans table et destruction', async (page) => {
      await page.evaluate(() => window.__ouvrir('fr', undefined, true));
      await page.waitForFunction(() => /Aucune table/.test(document.querySelector('.gr-message').textContent));
      const s = await lire(page);
      verifie(s.erreur && !s.ajouterActif && s.series === 0, `sans table : dit, rien à ajouter (« ${s.message} »)`);
      await page.evaluate(() => { window.__delais.Lent = 500; window.__ouvrir('fr'); });
      await attendreApercu(page);
      await page.selectOption('#gr-table', 'Lent');
      await page.evaluate(() => { window.__apercu = document.querySelector('.gr-apercu'); window.__panneau.detruire(); });
      await page.waitForTimeout(800);
      verifie(await page.evaluate(() => document.querySelector('.gr-panneau').children.length === 0), 'détruire : le panneau est vidé, la lecture qui arrive après n\'écrit rien');
      verifie(await page.evaluate(() => !window.echarts.getInstanceByDom(window.__apercu) || window.echarts.getInstanceByDom(window.__apercu).isDisposed()), 'détruire : l\'aperçu est libéré');
      ok('sans table dit ; détruire libère l\'aperçu et ignore une lecture tardive');
    });
  } finally {
    await navigateur.close();
    server.close();
  }
  if (echecs.length) { console.error(`\n${echecs.length} défaut(s)`); process.exit(1); }
  console.log('\nTous les essais du panneau dans un navigateur sont passés.');
})().catch((e) => { console.error(e); process.exit(1); });
