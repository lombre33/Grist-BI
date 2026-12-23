/*
 * Essai de NON-RÉGRESSION dans un vrai navigateur : le VRAI `index.html`, avec sa politique de sécurité du contenu, démarre-t-il ?
 *
 * Pourquoi cet essai existe (19/11/2026) : la politique ajoutée le 18/11 (`'unsafe-eval'` absent) a empêché `grist-plugin-api.js` de
 * s'exécuter (le fichier que Grist sert utilise `eval`) : `grist` restait indéfini et le widget ne démarrait pas dans un vrai Grist.
 * Aucun essai ne le voyait : les essais Node lisent le TEXTE de la politique (celui-ci exigeait même l'absence de `'unsafe-eval'`), et
 * les passes navigateur d'alors posaient un faux `grist` qui n'utilise pas `eval`. Cet essai charge `index.html` (pas le harnais), sert
 * à sa place du `grist-plugin-api.js` qui passe par `eval` (ou le vrai fichier, voir plus bas), et échoue sur :
 *  - toute violation de la politique (`securitypolicyviolation`), toute erreur de console (`EvalError` comprise), toute exception de page ;
 *  - toute requête qui échoue (sauf une réponse que la PAGE annule en cours de route, voir `isPageCancel`), toute réponse 4xx/5xx (un sous-module `kit/` vide en donne trois) ;
 *  - toute requête vers un autre site que `docs.getgrist.com` (l'API Grist) : rien d'autre ne doit sortir ;
 *  - `grist` indéfini, aucune ligne chargée, une tuile qui ne se dessine pas, ExcelJS ou les fenêtres du kit qui ne se chargent pas.
 * Il joue deux fois : en page directe puis dans un `<iframe sandbox="allow-scripts allow-downloads">` (le cadre de Grist et de GFS).
 * Il se prouve aussi capable d'échouer : une copie d'`index.html` SANS `'unsafe-eval'` doit être refusée par la même vérification.
 *
 * Lancer (Playwright et Chromium requis ; aucune dépendance ajoutée au dépôt) :
 *     NODE_PATH=$(npm root -g) node dev-tests/test-browser.js
 * Pour jouer le VRAI fichier de Grist : l'enregistrer (curl https://docs.getgrist.com/grist-plugin-api.js) puis
 *     GRIST_PLUGIN_API_FILE=/chemin/grist-plugin-api.js NODE_PATH=$(npm root -g) node dev-tests/test-browser.js
 * (le vrai fichier ne pose pas `window.grist` de lui-même sans hôte : il est chargé AVANT le faux `grist` qui le remplace, voir `gristApiBody`).
 * Sortie 0 = tout passe ; 1 = un défaut ; 2 = Playwright ou Chromium introuvable (ce n'est PAS un succès).
 */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const { KEPT, retiredIn } = require('./lib/short-words.js');
const os = require('os');

let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (e) {
  console.error('Playwright introuvable. Lancer avec NODE_PATH=$(npm root -g) (Playwright global) ; voir dev-tests/README.md.');
  process.exit(2);
}

const ROOT = path.join(__dirname, '..');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.wasm': 'application/wasm', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.md': 'text/plain',
};
const STUB = fs.readFileSync(path.join(__dirname, 'grist-stub.js'), 'utf8');
const INDEX = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');

/**
 * Ce que le navigateur reçoit pour `https://docs.getgrist.com/grist-plugin-api.js`. Le vrai fichier est un bundle webpack qui passe par
 * `eval` (c'est ce qui a cassé le 18/11) : on en imite la forme, le faux `grist` (dev-tests/grist-stub.js) étant lui-même exécuté PAR
 * `eval` et `Function`. Avec GRIST_PLUGIN_API_FILE, le vrai fichier est servi d'abord, puis le faux `grist` pose la table de démonstration
 * (hors d'un hôte Grist le vrai fichier n'a personne à qui parler).
 */
function gristApiBody() {
  const real = process.env.GRIST_PLUGIN_API_FILE ? fs.readFileSync(process.env.GRIST_PLUGIN_API_FILE, 'utf8') : '';
  return real + '\n;(function () {\n'
    + '  var root = Function("return this")();\n'
    + '  (0, eval)(' + JSON.stringify(STUB) + ');\n'
    + '  if (!root.grist) throw new Error("grist-plugin-api factice : grist absent");\n'
    + '})();\n';
}

/** Une table `Ventes` (4 régions x 3 produits x 3 mois) au format colonnaire de `fetchTable`. */
function salesTable() {
  const table = { id: [], Region: [], Produit: [], Mois: [], Quantite: [], Montant: [] };
  let n = 0;
  for (const region of ['Nord', 'Sud', 'Est', 'Ouest']) {
    for (const produit of ['Widget A', 'Widget B', 'Widget C']) {
      for (const mois of ['Janvier', 'Février', 'Mars']) {
        n += 1;
        table.id.push(n);
        table.Region.push(region);
        table.Produit.push(produit);
        table.Mois.push(mois);
        table.Quantite.push(2 + (n * 7) % 19);
        table.Montant.push(300 + (n * 137) % 1700);
      }
    }
  }
  return table;
}

/**
 * `Ventes` avec une colonne Référence `Client` (type Grist `Ref:Clients` : un numéro de ligne de `Clients`) et la table `Clients` qu'elle vise, avec les
 * métadonnées de leurs colonnes (`_grist_Tables`, `_grist_Tables_column`) : c'est par elles que le widget connaît le VRAI type d'une colonne.
 */
/** `Ventes` en grand : `n` lignes (4 régions x 3 produits x 3 mois en rotation), assez pour passer l'ancien seuil de 5 000 lignes où DuckDB prenait le relais. */
function bigSalesTable(n) {
  const regions = ['Nord', 'Sud', 'Est', 'Ouest'];
  const produits = ['Widget A', 'Widget B', 'Widget C'];
  const mois = ['Janvier', 'Février', 'Mars'];
  const table = { id: [], Region: [], Produit: [], Mois: [], Quantite: [], Montant: [] };
  for (let i = 0; i < n; i++) {
    table.id.push(i + 1);
    table.Region.push(regions[i % 4]);
    table.Produit.push(produits[(i * 7) % 3]);
    table.Mois.push(mois[(i * 5) % 3]);
    table.Quantite.push(2 + (i * 7) % 19);
    table.Montant.push(300 + (i * 137) % 1700);
  }
  return table;
}

/**
 * Le calcul d'un tableau de plus de 5 000 lignes (30/11/2026, retour d'Antoine : « plusieurs secondes de « Calcul… » sur les tuiles quand
 * j'arrive sur le document de démo », 5 760 lignes) : DuckDB-WASM n'a plus servi aux agrégations ordinaires dès ce jour, puis a été retiré
 * entièrement le 23/12/2026 (ses trois mesures de temps sont calculées en JS). Dans la vraie page, sur 6 000 lignes :
 *  - les tuiles (barres, camembert, chiffre, tableau croisé, carte de chaleur) se dessinent SANS aucune requête vers un moteur (ni `.wasm`, ni
 *    worker, ni module, ni dossier `vendor/duckdb`) et sans jamais passer par « Calcul… » (`loadingInstances` reste vide) ;
 *  - les valeurs sont celles du calcul de référence (`GristBI.data.groupByAggregate`) ;
 *  - `GristBI.duckdbEngine` n'existe plus et `GristBI.charts.setDuckDbThreshold` non plus (garde-fou : un retour du moteur serait vu).
 */
async function volumeScenario(browser, origin) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((table) => { window.__gristStubPreseed = { Ventes: table }; }, bigSalesTable(6000));
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  const engineRequests = [];
  page.on('request', (r) => { if (/duckdb|\.wasm(\?|$)|\.worker\.js/i.test(r.url())) engineRequests.push(r.url().replace(origin, '')); });
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  try {
    await page.goto(origin + '/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.store && GristBI.store.getState().rows.length >= 6000, null, { timeout: 30000 });
    await page.evaluate(() => {
      const tile = (id, type, extra) => Object.assign({ id, type, title: id, dimension: 'Region', measure: 'Montant', aggFn: 'sum' }, extra);
      [tile('v-bar', 'bar'), tile('v-pie', 'pie', { dimension: 'Produit' }), tile('v-kpi', 'kpi', { dimension: undefined }),
        tile('v-pivot', 'pivot', { columnDimension: 'Produit' }), tile('v-heat', 'heatmap', { columnDimension: 'Mois' })]
        .forEach((t) => GristBI.store.addTile(t));
    });
    await page.evaluate(() => GristBI.charts.whenSettled(20000));
    await page.waitForTimeout(500);
    const bars = () => page.evaluate(() => {
      const inst = GristBI.charts.getInstance('v-bar');
      const opt = inst && inst.getOption();
      return opt ? { names: opt.xAxis[0].data.map(String), values: opt.series[0].data.map((d) => Number(d && typeof d === 'object' ? d.value : d)) } : null;
    });
    const reference = await page.evaluate(() => {
      const groups = GristBI.data.groupByAggregate(GristBI.store.getState().rows, 'Region', 'Montant', 'sum');
      return { names: groups.map((g) => String(g.dimension)), values: groups.map((g) => Number(g.value)) };
    });
    const shown = await bars();
    if (!shown || JSON.stringify(shown) !== JSON.stringify(reference)) problems.push('barres : ' + JSON.stringify(shown) + ' au lieu de la référence ' + JSON.stringify(reference));
    const drawn = await page.evaluate(() => ({
      tiles: document.querySelectorAll('.tile').length,
      canvases: document.querySelectorAll('.tile canvas').length,
      loading: GristBI.charts.getInstance('v-bar') && document.body.textContent.includes('Calcul'),
      kpi: (document.querySelector('.tile[data-tile-id="v-kpi"]') || {}).textContent || '',
      pivotCells: document.querySelectorAll('.tile[data-tile-id="v-pivot"] td').length
    }));
    if (drawn.tiles !== 5) problems.push('tuiles posées : ' + drawn.tiles + ' au lieu de 5');
    if (drawn.canvases < 3) problems.push('graphiques dessinés : ' + drawn.canvases + ' au lieu de 3 (barres, camembert, carte de chaleur)');
    if (!/\d/.test(drawn.kpi)) problems.push('le chiffre clé est vide : ' + JSON.stringify(drawn.kpi.slice(0, 60)));
    if (drawn.pivotCells < 4) problems.push('tableau croisé sans cellule : ' + drawn.pivotCells);
    const engine = await page.evaluate(() => ({ engine: typeof GristBI.duckdbEngine, threshold: typeof GristBI.charts.setDuckDbThreshold, series: typeof GristBI.data.timeSeriesMeasures }));
    if (engine.engine !== 'undefined' || engine.threshold !== 'undefined') problems.push('le moteur DuckDB est revenu : GristBI.duckdbEngine ' + engine.engine + ', setDuckDbThreshold ' + engine.threshold);
    if (engine.series !== 'function') problems.push('GristBI.data.timeSeriesMeasures manque (mesures Cumul/YTD/N-1 en JS)');
    if (engineRequests.length) problems.push('un moteur ou un binaire a été demandé pour 6 000 lignes : ' + JSON.stringify(engineRequests));
    else verified.push('6 000 lignes : barres, camembert, chiffre clé, tableau croisé et carte de chaleur dessinés, valeurs de référence, aucune requête vers un moteur SQL ni un binaire wasm');

  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 240));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

function joinFixture() {
  const ventes = salesTable();
  ventes.Client = ventes.id.map((id) => 1 + (id % 6));
  ventes.Vendeur = ventes.id.map((id) => 1 + ((id * 5) % 6)); // une 2e Référence, vers une 2e table : plusieurs tables peuvent être liées
  const clients = {
    id: [1, 2, 3, 4, 5, 6],
    Nom: ['Atelier Nord', 'Boutique Sud', 'Cave Est', 'Dépôt Ouest', 'Epicerie Lac', 'Ferme Haute'],
    Ville: ['Lyon', 'Nantes', 'Lille', 'Lyon', 'Nantes', 'Lille'],
    Segment: ['Pro', 'Particulier', 'Pro', 'Public', 'Particulier', 'Public']
  };
  const personnes = {
    id: [1, 2, 3, 4, 5, 6],
    Prenom: ['Ada', 'Bruno', 'Chloé', 'Dario', 'Eva', 'Farid'],
    Equipe: ['Alpha', 'Beta', 'Gamma', 'Alpha', 'Beta', 'Gamma']
  };
  const meta = { id: [1, 2, 3], tableId: ['Ventes', 'Clients', 'Personnes'] };
  const columns = { id: [], parentId: [], colId: [], type: [], widgetOptions: [] };
  const add = (parent, list) => list.forEach(([colId, type]) => { columns.id.push(columns.id.length + 1); columns.parentId.push(parent); columns.colId.push(colId); columns.type.push(type); columns.widgetOptions.push(''); });
  add(1, [['Region', 'Text'], ['Produit', 'Text'], ['Mois', 'Text'], ['Quantite', 'Numeric'], ['Montant', 'Numeric'], ['Client', 'Ref:Clients'], ['Vendeur', 'Ref:Personnes']]);
  add(2, [['Nom', 'Text'], ['Ville', 'Text'], ['Segment', 'Text']]);
  add(3, [['Prenom', 'Text'], ['Equipe', 'Text']]);
  return { Ventes: ventes, Clients: clients, Personnes: personnes, _grist_Tables: meta, _grist_Tables_column: columns };
}

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const pathname = decodeURIComponent(req.url.split('?')[0]);
      const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
      if (pathname === '/__frame.html') { // `?marque=0` : le cadre reçoit `marque=0` dans SA adresse (c'est là que l'app le lit, jamais dans celle de la page parente)
        const asked = new URL(req.url, 'http://x').searchParams;
        const white = asked.get('marque') === '0';
        // `?w=700&h=400` : la taille du cadre (audit de l'interface : la place d'un widget dans une page de Grist) ; des chiffres seulement, 1280 × 900 sinon.
        const side = (name, fallback) => (/^\d{2,4}$/.test(asked.get(name) || '') ? asked.get(name) : fallback);
        res.writeHead(200, Object.assign({ 'content-type': TYPES['.html'] }, headers));
        res.end('<!doctype html><meta charset="utf-8"><body style="margin:0"><iframe id="app" sandbox="allow-scripts allow-downloads" src="/index.html' + (white ? '?marque=0' : '') + '" style="width:' + side('w', '1280') + 'px;height:' + side('h', '900') + 'px;border:0"></iframe>');
        return;
      }
      if (pathname === '/__host.html') { // un faux GFS : une page parente qui écoute les messages de son cadre ; `?gfs=0` dans l'adresse du cadre = « GFS héberge l'app » (kit/js/host.js)
        const query = new URL(req.url, 'http://x').searchParams;
        const app = /^\/[A-Za-z0-9_./-]+\.html$/.test(query.get('app') || '') ? query.get('app') : '/index.html';
        res.writeHead(200, Object.assign({ 'content-type': TYPES['.html'] }, headers));
        res.end('<!doctype html><meta charset="utf-8"><body style="margin:0"><script>window.__messages = [];'
          + 'addEventListener("message", function (e) { window.__messages.push({ fromApp: e.source === document.getElementById("app").contentWindow, data: e.data }); });</script>'
          + '<iframe id="app" sandbox="allow-scripts allow-downloads" src="' + app + (query.has('gfs') ? '?gfs=' + encodeURIComponent(query.get('gfs')) : '') + '" style="width:1280px;height:900px;border:0"></iframe>');
        return;
      }
      if (pathname === '/__gfs.html') { // un faux GFS qui RÉPOND (consigne 032) : il donne le contexte (le rôle d'après `role=true|false|none`), répond à `choisirPersonne` par ce que l'essai pose dans `window.__personAnswers`, note tout appel
        const query = new URL(req.url, 'http://x').searchParams;
        const role = query.get('role');
        const context = { contrat: 0, hote: 'GFS', instance: 'http://127.0.0.1', document: 'stub', page: 1, section: 1, adresseWidget: 'http://127.0.0.1/', culture: 'fr-FR', lectureSeule: false, acces: 'full', langue: 'fr', stockage: {} };
        try { const seed = JSON.parse(query.get('storage') || '{}'); if (seed && typeof seed === 'object') context.stockage = seed; } catch (e) { /* `storage=` mal formé : espace vide */ }
        if (role === 'true' || role === 'false') context.role = { proprietaire: role === 'true', responsableDe: [] };
        try { const given = JSON.parse(query.get('ouverture') || 'null'); if (given && typeof given === 'object') context.ouverture = given; } catch (e) { /* `ouverture=` mal formé : GFS n'a rien demandé */ }
        try { const given = JSON.parse(query.get('barre') || 'null'); if (given && typeof given === 'object') context.barre = given; } catch (e) { /* `barre=` mal formé : rien ne recouvre le cadre */ } // consigne GFS 046 : la zone que la barre flottante recouvre, en pixels du cadre
        const side = (name, fallback) => { const n = Number(query.get(name)); return Number.isInteger(n) && n >= 100 && n <= 4000 ? n : fallback; }; // `w=` et `h=` : la taille du cadre de l'app (1280 x 900 par défaut)
        for (const key of ['natives', 'secours']) { // consigne GFS 041 : la copie figée choisie (`natives`) et la copie de secours (`secours`), `{ id: { version, src, integrite, forme } }`
          try { const given = JSON.parse(query.get(key) || 'null'); if (given && typeof given === 'object') context[key] = given; } catch (e) { /* mal formé : rien donné */ }
        }
        res.writeHead(200, Object.assign({ 'content-type': TYPES['.html'] }, headers));
        res.end('<!doctype html><meta charset="utf-8"><body style="margin:0"><script>var CONTEXT = ' + JSON.stringify(context) + '; window.__calls = []; window.__replies = []; window.__seq = 0; window.__personAnswers = []; window.__installAnswers = []; window.__appsAnswers = []; window.__reloadAnswers = [];'
          // consigne GFS 046 : GFS change la zone de la barre flottante (`barre`, ou `null` quand elle ne recouvre plus rien), l'événement du contrat 5.2 point 7
          + 'window.__sendBar = function (barre) { document.getElementById("app").contentWindow.postMessage({ gfs: 0, type: "evenement", nom: "barre", data: { barre: barre } }, "*"); };'
          // consigne GFS 042 : GFS demande à l'app de se fermer (`fermer`, `args.raison`) ; la réponse du kit (`{ ferme }`) est notée avec le rang des appels de l'app, pour dire ce qui précède quoi
          + 'window.__askClose = function (raison) { var id = 9000 + window.__replies.length; document.getElementById("app").contentWindow.postMessage({ gfs: 0, type: "appel", nom: "fermer", id: id, args: { raison: raison } }, "*"); return id; };'
          + 'addEventListener("message", function (e) {'
          + ' var frame = document.getElementById("app"); var m = e.data;'
          + ' if (e.source !== frame.contentWindow || !m || m.gfs !== 0) return;'
          + ' if (m.type === "reponse" || m.type === "erreur") { window.__replies.push({ id: m.id, type: m.type, data: m.data === undefined ? null : m.data, code: m.code || null, seq: ++window.__seq }); return; }'
          + ' if (m.type !== "appel") return;'
          + ' window.__calls.push({ nom: m.nom, args: m.args === undefined ? null : m.args, id: m.id === undefined ? null : m.id, seq: ++window.__seq });'
          + ' if (m.id === undefined) return;'
          + ' var send = function (msg) { frame.contentWindow.postMessage(Object.assign({ gfs: 0, id: m.id }, msg), "*"); };'
          + ' if (m.nom === "contexte") send({ type: "reponse", data: CONTEXT });'
          + ' else if (m.nom === "choisirPersonne") {'
          + '  var answer = window.__personAnswers.shift();'
          + '  var done = function () { if (answer && answer.erreur) send({ type: "erreur", code: answer.erreur.code, message: answer.erreur.message }); else send({ type: "reponse", data: answer === undefined ? null : (answer && answer.personne !== undefined ? answer.personne : answer) }); };'
          + '  if (answer && answer.delai) setTimeout(done, answer.delai); else done();'
          + ' } else if (m.nom === "installer") {'
          + '  var asked = window.__installAnswers.shift();'
          + '  var finish = function () { if (asked && asked.erreur) send({ type: "erreur", code: asked.erreur.code, message: asked.erreur.message }); else send({ type: "reponse", data: { actives: asked && asked.actives ? asked.actives : [] } }); };'
          + '  if (asked && asked.delai) setTimeout(finish, asked.delai); else finish();'
          + ' } else if (m.nom === "ouvrirApps" || m.nom === "recharger") {' // consigne GFS 042 : les deux gestes ; `{ ferme: true }` / `{ recharge: true }` par défaut, ou ce que l'essai pose dans la file
          + '  var gesture = (m.nom === "ouvrirApps" ? window.__appsAnswers : window.__reloadAnswers).shift();'
          + '  var reply = function () { if (gesture && gesture.erreur) send({ type: "erreur", code: gesture.erreur.code, message: gesture.erreur.message }); else send({ type: "reponse", data: gesture && gesture.data !== undefined ? gesture.data : (m.nom === "ouvrirApps" ? { ferme: true } : { recharge: true }) }); };'
          + '  if (gesture && gesture.delai) setTimeout(reply, gesture.delai); else reply();'
          + ' } else send({ type: "erreur", code: "GFS_INCONNU", message: "Appel inconnu : " + m.nom });'
          + '});</script>'
          + '<iframe id="app" sandbox="allow-scripts allow-downloads" src="/index.html?gfs=0' + (query.get('marque') === '0' ? '&marque=0' : '') + '" style="width:' + side('w', 1280) + 'px;height:' + side('h', 900) + 'px;border:0"></iframe>');
        return;
      }
      if (pathname === '/__norelay.html') { // index.html SANS la ligne du relais S8 : prouve que la vérification du relais sait échouer
        res.writeHead(200, Object.assign({ 'content-type': TYPES['.html'] }, headers));
        res.end(INDEX.replace('<script type="module" src="js/relais-securite.js"></script>', ''));
        return;
      }
      if (pathname === '/__strict.html') { // index.html SANS 'unsafe-eval' : sert à prouver que la vérification sait échouer
        res.writeHead(200, Object.assign({ 'content-type': TYPES['.html'] }, headers));
        res.end(INDEX.replace("'unsafe-eval' ", ''));
        return;
      }
      const file = path.join(ROOT, pathname === '/' ? 'index.html' : pathname);
      if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
        res.writeHead(404, headers);
        res.end('not found');
        return;
      }
      res.writeHead(200, Object.assign({ 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }, headers));
      fs.createReadStream(file).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

/**
 * Une requête qui « échoue » n'est pas toujours une panne. `net::ERR_ABORTED` avec une réponse déjà reçue veut dire que la PAGE a fermé
 * le flux avant sa fin (lecteur annulé) : DuckDB-WASM (retiré le 23/12/2026) lisait son binaire (34 Mo) par `fetch` -> `pipeThrough` ->
 * `WebAssembly.instantiateStreaming` et V8 pouvait lâcher le flux dès que le module était compilé, avant d'avoir lu le marqueur de fin. Selon la
 * machine (vu sur Windows, Chromium 1243 : un seul GET de `duckdb-eh.wasm`, annulé ~0,4 s plus tard, alors que DuckDB répondait) l'annulation
 * tombait avant ou après la fin du flux : un faux défaut une fois sur deux. Le moteur a disparu, le gestionnaire reste (toute lecture en flux
 * d'un gros fichier, bibliothèque à la demande comprise, peut être annulée de même) et il est rejoué à coup sûr sur un fichier de l'app. Une vraie panne reste un défaut : réponse jamais arrivée (connexion refusée, coupée), blocage par la politique
 * (`net::ERR_BLOCKED_BY_CSP`, et la violation est relevée à part), 4xx/5xx (relevés par l'événement `response`). Et si la ressource manque
 * vraiment, les vérifications de ce qu'elle porte (ExcelJS, kit, tuiles) échouent à leur tour.
 */
function isPageCancel(errorText, wasAnswered) {
  return errorText === 'net::ERR_ABORTED' && wasAnswered === true;
}

/** Joue une page et rend la liste des défauts (vide = tout va bien) et un résumé de ce qui a été vérifié. */
/* Les Réglages sont repliés, une ligne par réglage : une personne clique la ligne (un vrai clic) avant de toucher ce qu'elle contient. */
async function unfoldSetting(frame, name) {
  const id = 'settings-' + name + '-section';
  if (!(await frame.evaluate((i) => document.getElementById(i).open, id))) await frame.click('#' + id + ' > summary');
}

/* Tout déplier d'un coup, pour MESURER chaque texte ou chaque zone de clic des Réglages (jamais pour jouer un geste). */
async function unfoldAllSettings(frame) {
  await frame.evaluate(() => { document.querySelectorAll('#settings-modal details').forEach((d) => { d.open = true; }); });
}

/* « Tables liées » (menu Données) est repliée, avec leur nombre sur la ligne : un vrai clic la déplie. */
async function unfoldJoins(frame) {
  await frame.waitForSelector('#joins-bar > summary', { state: 'visible', timeout: 5000 }).catch(() => {});
  if (!(await frame.evaluate(() => document.getElementById('joins-bar').open))) await frame.click('#joins-bar > summary');
}

async function scenario(browser, origin, { name, url, framed }) {
  const problems = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // Le widget ne crée aucune table de données : il se connecte à la 1re table du document, qu'il faut donc poser (faux `grist`, préremplissage).
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, joinFixture());
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      console.error('[CSP] ' + e.violatedDirective + ' bloqué : ' + (e.blockedURI || e.sample || ''));
    });
  });
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') {
      route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    } else {
      problems.push('requête vers un autre site : ' + u.origin + u.pathname);
      route.abort();
    }
  });
  const page = await context.newPage();
  const tolerated = []; // erreurs de console ATTENDUES (une table illisible provoquée par l'essai), posées par l'étape qui les provoque
  page.on('console', (m) => { if (m.type() === 'error' && !tolerated.some((re) => re.test(m.text()))) problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  const answered = new WeakSet(); // requêtes dont la réponse est arrivée (l'événement `response` précède toujours `requestfailed`)
  const notes = []; // réponses annulées par la page : relevées, jamais comptées comme un défaut (voir `isPageCancel`)
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    const where = r.url().replace(origin, '');
    if (isPageCancel(text, answered.has(r))) notes.push('réponse annulée par la page : ' + where);
    else problems.push('requête échouée : ' + where + ' (' + text + ')');
  });
  page.on('response', (r) => {
    answered.add(r.request());
    if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, ''));
  });
  const verified = [];
  try {
    await page.goto(origin + url, { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) {
      await page.waitForSelector('#app');
      frame = await (await page.$('#app')).contentFrame();
    }
    // 1. L'API de Grist s'est exécutée et le widget s'est connecté à la table de démonstration.
    const started = await frame.waitForFunction(
      () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0,
      null, { timeout: 25000 }
    ).then(() => true, () => false);
    if (!started) {
      const state = await frame.evaluate(() => ({
        grist: typeof window.grist,
        gristbi: typeof window.GristBI,
        rows: window.GristBI && GristBI.store ? GristBI.store.getState().rows.length : null,
      }));
      problems.push('le widget ne démarre pas : ' + JSON.stringify(state));
      return { problems, verified };
    }
    verified.push('démarrage (grist défini, table connectée)');

    // 2. Quatre types de tuile se dessinent (ECharts, HTML, table) sous la politique.
    await frame.evaluate(async () => {
      const tile = (id, type, extra) => Object.assign({ id, type, title: id, dimension: 'Region', measure: 'Montant', aggFn: 'sum' }, extra);
      [tile('t-bar', 'bar'), tile('t-pie', 'pie'), tile('t-kpi', 'kpi', { dimension: undefined }), tile('t-table', 'table', { columns: ['Region', 'Produit', 'Montant'] })]
        .forEach((t) => GristBI.store.addTile(t));
      await new Promise((r) => setTimeout(r, 300));
      await GristBI.charts.whenSettled();
    });
    await frame.waitForTimeout(800);
    const drawn = await frame.evaluate(() => ({
      tiles: document.querySelectorAll('.tile').length,
      canvases: document.querySelectorAll('.tile canvas').length,
      tableRows: document.querySelectorAll('.tile table tr').length,
      // Bug réel n°68 : la tuile Table plate portait `tile-table`, la classe du badge de table (pilule de 156 px, `border-radius: 999px`).
      tableTile: (() => {
        const el = document.querySelector('.tile[data-tile-id="t-table"]'); const bar = document.querySelector('.tile[data-tile-id="t-bar"]');
        return el && bar ? { width: el.getBoundingClientRect().width, barWidth: bar.getBoundingClientRect().width, radius: getComputedStyle(el).borderRadius } : null;
      })(),
    }));
    if (!drawn.tableTile || drawn.tableTile.width < drawn.tableTile.barWidth * 0.9 || /999px/.test(drawn.tableTile.radius)) problems.push('tuile Table plate déformée (largeur/rayon) : ' + JSON.stringify(drawn.tableTile));
    if (drawn.tiles < 4) problems.push('tuiles posées : ' + drawn.tiles + ' au lieu de 4');
    if (drawn.canvases < 2) problems.push('graphiques dessinés : ' + drawn.canvases + ' au lieu de 2 (barres et camembert)');
    if (drawn.tableRows < 2) problems.push('table plate sans ligne');
    verified.push(drawn.tiles + ' tuiles, ' + drawn.canvases + ' graphiques');

    // 3. Ce que la politique pourrait refuser sans bruit : ExcelJS (chargeur), fenêtres du kit.
    const loaded = await frame.evaluate(async () => {
      const out = {};
      // Les trois mesures de temps (Cumul / YTD / N-1) se calculent en JS dans la page, sous la même politique (ni `wasm-unsafe-eval` ni worker).
      try {
        const monthly = [['2024-01-15', 10], ['2024-02-20', 5], ['2025-01-10', 7]].map(([d, v]) => ({ Date: d, Montant: v }));
        const series = GristBI.data.timeSeriesMeasures(monthly, 'Date', 'Montant', 'sum');
        out.timeSeries = series.map((p) => p.period + ':' + p.cumulative + ':' + p.ytd + ':' + p.previousYear).join('|');
      } catch (e) { out.timeSeriesError = String((e && e.message) || e).slice(0, 200); }
      try {
        await GristBI.loader.script({ src: 'js/vendor/exceljs/exceljs.min.js' });
        out.exceljs = typeof window.ExcelJS;
      } catch (e) { out.exceljsError = String((e && e.message) || e).slice(0, 200); }
      try {
        out.kit = typeof (await GristBI.loader.module('kit-dialogs'));
      } catch (e) { out.kitError = String((e && e.message) || e).slice(0, 200); }
      return out;
    });
    if (loaded.timeSeries !== '2024-01-01:10:10:null|2024-02-01:15:15:null|2025-01-01:22:7:10') problems.push('mesures de temps en JS : ' + (loaded.timeSeriesError || loaded.timeSeries));
    else verified.push('mesures de temps en JS');
    if (loaded.exceljs !== 'object') problems.push('ExcelJS : ' + (loaded.exceljsError || loaded.exceljs));
    else verified.push('ExcelJS');
    if (loaded.kit !== 'object') problems.push('kit/ (fenêtres, `git submodule update --init`) : ' + (loaded.kitError || loaded.kit));
    else verified.push('kit');

    // 4. Le cas qui a donné un faux défaut sur Windows : une réponse que la page annule en cours de route. Rejoué ici à coup sûr, sur toute
    // machine, pour prouver que le gestionnaire la relève (note) sans la compter comme une panne.
    const notesBefore = notes.length;
    await frame.evaluate(async () => {
      const reader = (await fetch('js/vendor/exceljs/exceljs.min.js')).body.getReader();
      await reader.read();
      await reader.cancel();
    });
    await frame.waitForTimeout(300);
    if (notes.length === notesBefore) problems.push('contrôle de l\'annulation : une réponse annulée par la page n\'a pas été relevée comme telle');
    else verified.push('réponse annulée tolérée');
    await frame.waitForTimeout(200);

    // 5. « Que faire avec cette colonne ? » (niveau 3 des suggestions), dans la vraie page, sous sa politique, avec de VRAIS gestes : le bloc se
    // déplie, la colonne se choisit dans le champ à autocomplétion (frappe + Entrée), la phrase du rôle et des cartes apparaissent, un clic de souris
    // sur « Ajouter » pose UNE tuile (le navigateur déclenche un 2e `change` à la perte du focus : refaire la liste à ce moment retirait le bouton
    // entre le bouton enfoncé et relâché, le clic se perdait — défaut trouvé par ce pas), la liste se recalcule, le focus reste dans le panneau.
    // `Mois` n'est lue par aucune des quatre tuiles posées plus haut : des propositions existent.
    await frame.evaluate(() => {
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
      GristBI.openTilePanel({ step: 'choose' });
    });
    await frame.click('#tile-column > summary');
    await frame.click('#tile-column-pick');
    await page.keyboard.type('Moi');
    await page.keyboard.press('Enter');
    const picked = await frame.waitForSelector('#tile-column-list button[data-column-add]', { state: 'visible', timeout: 8000 }).then(() => true, () => false);
    if (!picked) problems.push('« Que faire avec cette colonne ? » : aucune carte après le choix de « Mois »');
    else {
      const first = await frame.evaluate(() => ({
        value: document.getElementById('tile-column-pick').value,
        profile: document.getElementById('tile-column-profile').textContent,
        cards: document.querySelectorAll('#tile-column-list .complete-card').length,
        live: document.getElementById('tile-column-live').textContent,
        tiles: GristBI.store.getState().tiles.length,
      }));
      if (first.value !== 'Mois') problems.push('« Que faire avec cette colonne ? » : le champ vaut « ' + first.value + ' » au lieu de « Mois »');
      if (!/Mois/.test(first.profile)) problems.push('« Que faire avec cette colonne ? » : la phrase du rôle ne nomme pas la colonne : « ' + first.profile + ' »');
      if (first.cards < 1 || first.cards > 3) problems.push('« Que faire avec cette colonne ? » : ' + first.cards + ' cartes (1 à 3 attendues)');
      if (!first.live) problems.push('« Que faire avec cette colonne ? » : aucune annonce écrite');
      await frame.click('#tile-column-list button[data-column-add="0"]');
      await frame.waitForFunction((n) => GristBI.store.getState().tiles.length === n + 1, first.tiles, { timeout: 5000 }).catch(() => {});
      await frame.waitForTimeout(700);
      const second = await frame.evaluate(() => {
        const active = document.activeElement;
        return {
          tiles: GristBI.store.getState().tiles.length,
          used: document.getElementById('tile-column-used').textContent,
          cards: document.querySelectorAll('#tile-column-list .complete-card').length,
          focusInPanel: !!(active && active.closest && active.closest('#tile-panel')),
          focusTag: active ? active.tagName : '',
        };
      });
      if (second.tiles !== first.tiles + 1) problems.push('« Que faire avec cette colonne ? » : « Ajouter » ' + first.tiles + ' -> ' + second.tiles + ' tuiles (une seule attendue ; un clic perdu ?)');
      if (!/1/.test(second.used)) problems.push('« Que faire avec cette colonne ? » : la tuile posée n\'est pas comptée (« ' + second.used + ' »)');
      if (!second.focusInPanel || second.focusTag === 'BODY') problems.push('« Que faire avec cette colonne ? » : le focus a quitté le panneau (' + second.focusTag + ')');
      await frame.evaluate(() => GristBI.closeTilePanel(false));
      const closed = await frame.evaluate(() => ({ value: document.getElementById('tile-column-pick').value, cards: document.querySelectorAll('#tile-column-list .complete-card').length, profile: document.getElementById('tile-column-profile').textContent }));
      if (closed.value || closed.cards || closed.profile) problems.push('panneau fermé : le choix de colonne et ses résultats restent (' + JSON.stringify(closed) + ')');
      if (!problems.some((p) => /Que faire|panneau fermé/.test(p))) verified.push('« Que faire avec cette colonne ? » : choix, phrase, ' + first.cards + ' cartes, un clic réel = une tuile, focus, fermeture');
    }

    // 6. Le panneau « Ajouter une tuile » (niveau 3 des suggestions) dans la vraie page, sous sa politique, avec de vrais clics : la liste
    // « Pour compléter ce tableau de bord » apparaît après le calcul différé, les types qu'elle utilise portent le badge « Recommandé » (jamais une
    // carte grisée), « Ajouter » pose UNE tuile, la liste se recalcule et le focus reste dans le panneau, l'annonce est écrite.
    await frame.evaluate(() => {
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
      GristBI.openTilePanel({ step: 'choose' });
    });
    const listed = await frame.waitForSelector('#tile-complete-list button[data-complete]', { state: 'visible', timeout: 8000 }).then(() => true, () => false);
    if (!listed) problems.push('« Pour compléter » : aucune carte affichée après l\'ouverture du panneau');
    else {
      const before = await frame.evaluate(() => ({
        tiles: GristBI.store.getState().tiles.length,
        cards: document.querySelectorAll('#tile-complete-list .complete-card').length,
        badges: Array.from(document.querySelectorAll('.type-card-badge')).map((b) => ({ type: b.parentElement.dataset.type, text: b.textContent, disabled: b.parentElement.getAttribute('aria-disabled') === 'true', title: b.parentElement.title })),
        offList: Array.from(document.querySelectorAll('.type-card-recommended')).filter((c) => !c.querySelector('.type-card-badge')).length,
      }));
      if (before.cards < 1 || before.cards > 3) problems.push('« Pour compléter » : ' + before.cards + ' cartes (1 à 3 attendues)');
      if (!before.badges.length) problems.push('badge « Recommandé » : aucun type recommandé alors que la liste propose des tuiles');
      if (before.badges.some((b) => !b.text || b.disabled || !b.title)) problems.push('badge « Recommandé » : texte, raison en infobulle ou carte grisée : ' + JSON.stringify(before.badges));
      if (before.offList) problems.push('badge « Recommandé » : une carte porte la classe sans la pastille');
      await frame.click('#tile-complete-list button[data-complete="0"]');
      await frame.waitForFunction((n) => GristBI.store.getState().tiles.length === n + 1, before.tiles, { timeout: 5000 }).catch(() => {});
      await frame.waitForTimeout(600);
      const after = await frame.evaluate(() => {
        const active = document.activeElement;
        return {
          tiles: GristBI.store.getState().tiles.length,
          live: document.getElementById('tile-complete-live').textContent,
          focusInPanel: !!(active && active.closest && active.closest('#tile-panel')),
          focusTag: active ? active.tagName : '',
        };
      });
      if (after.tiles !== before.tiles + 1) problems.push('« Ajouter » : ' + before.tiles + ' -> ' + after.tiles + ' tuiles (une seule attendue)');
      if (!after.live) problems.push('« Ajouter » : aucune annonce écrite');
      if (!after.focusInPanel || after.focusTag === 'BODY') problems.push('« Ajouter » : le focus a quitté le panneau (' + after.focusTag + ')');
      await frame.evaluate(() => GristBI.closeTilePanel(false));
      const closed = await frame.evaluate(() => ({ hidden: document.getElementById('tile-complete').hidden, badges: document.querySelectorAll('.type-card-badge').length }));
      if (!closed.hidden || closed.badges) problems.push('panneau fermé : la liste ou des badges restent (' + JSON.stringify(closed) + ')');
      if (!problems.some((p) => /Pour compléter|Recommandé|Ajouter|panneau fermé/.test(p))) verified.push('panneau « Compléter » : liste, ' + before.badges.length + ' badges, un ajout, focus, fermeture');
    }

    // 7. « Analyser par nom plutôt que par numéro » (niveau 3d, puis lot 1 « colonnes de toutes les tables ») : `Ventes.Client` (`Ref:Clients`) et
    // `Ventes.Vendeur` (`Ref:Personnes`) sont des colonnes Référence ; le panneau propose de relier `Clients` ET `Personnes` (il lit les autres tables, d'où
    // l'attente), un VRAI clic sur « Relier » pose une jointure qui S'AJOUTE aux autres (store.joins, colonnes `Clients.*` dans les lignes, mêmes lignes), la
    // phrase de confirmation prend la place de la carte posée, le focus reste dans le panneau, la jointure est ENREGISTRÉE avec le rapport et listée dans
    // « Tables liées » du menu Données ; une 2e jointure s'ajoute sans défaire la 1re ; retirer une jointure que des tuiles lisent est REFUSÉ (rien ne
    // change, la raison est dite), retirer une jointure inutilisée marche et retire ses colonnes ; à la réouverture il n'y a plus rien à proposer.
    await frame.evaluate(() => {
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
      GristBI.openTilePanel({ step: 'choose' });
    });
    const offered = await frame.waitForSelector('#tile-join-list button[data-join]', { state: 'visible', timeout: 8000 }).then(() => true, () => false);
    if (!offered) problems.push('« Analyser par nom » : aucune proposition de jointure après l\'ouverture du panneau');
    else {
      await frame.waitForTimeout(500); // les deux tables sont lues : les deux cartes sont posées d'un coup
      const first = await frame.evaluate(() => {
        const cards = Array.from(document.querySelectorAll('#tile-join-list .complete-card'));
        return {
          title: document.getElementById('tile-join-title').textContent,
          cards: cards.length,
          buttons: cards.map((c) => c.querySelector('button[data-join]').textContent),
          index: cards.findIndex((c) => /Clients/.test(c.querySelector('button[data-join]').textContent)),
          reason: (cards.find((c) => /Clients/.test(c.querySelector('button[data-join]').textContent)) || cards[0]).querySelector('.complete-card-reason').textContent,
          joins: GristBI.store.getState().joins.length,
          blend: GristBI.store.getState().blend,
          joined: 'Clients.Ville' in (GristBI.store.getState().rows[0] || {}),
          rows: GristBI.store.getState().rows.length,
        };
      });
      if (first.cards !== 2) problems.push('« Analyser par nom » : ' + first.cards + ' cartes au lieu de deux (Clients et Personnes) : ' + first.buttons.join(' / '));
      if (first.index < 0 || !/Ville/.test(first.reason) || !/Client/.test(first.reason)) problems.push('« Analyser par nom » : la carte ne nomme pas la table, la colonne et les axes : « ' + first.buttons.join(' / ') + ' » / « ' + first.reason + ' »');
      if (first.blend || first.joins || first.joined) problems.push('« Analyser par nom » : une jointure existe avant le clic');
      await frame.click('#tile-join-list button[data-join="' + Math.max(0, first.index) + '"]');
      const linked = await frame.waitForFunction(() => GristBI.store.getState().joins.length === 1 && 'Clients.Ville' in (GristBI.store.getState().rows[0] || {}), null, { timeout: 8000 }).then(() => true, () => false);
      if (!linked) problems.push('« Analyser par nom » : un clic sur « Relier » n\'a pas posé la jointure (un clic perdu ?)');
      await frame.waitForTimeout(700);
      const second = await frame.evaluate(() => {
        const active = document.activeElement;
        const done = document.getElementById('tile-join-done');
        const state = GristBI.store.getState();
        return {
          blend: state.blend,
          joins: state.joins,
          rows: state.rows.length,
          keys: Object.keys(state.rows[0] || {}).filter((k) => k.indexOf('Clients.') === 0),
          cards: Array.from(document.querySelectorAll('#tile-join-list .complete-card button[data-join]')).map((b) => b.textContent),
          sectionHidden: document.getElementById('tile-join').hidden,
          done: done.textContent,
          doneHidden: done.hidden,
          listed: Array.from(document.querySelectorAll('#joins-list .joins-item')).map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
          barHidden: document.getElementById('joins-bar').hidden,
          focusInPanel: !!(active && active.closest && active.closest('#tile-panel')),
          focusTag: active ? active.tagName : '',
        };
      });
      const wanted = JSON.stringify([{ alias: 'Clients', table: 'Clients', primaryColumn: 'Client', secondaryColumn: 'id' }]);
      if (JSON.stringify(second.joins) !== wanted) problems.push('« Analyser par nom » : jointures posées ' + JSON.stringify(second.joins) + ' au lieu de ' + wanted);
      if (second.blend) problems.push('« Analyser par nom » : le réglage manuel « Relier une autre table » a été écrasé/rempli (' + JSON.stringify(second.blend) + ')');
      if (second.rows !== first.rows) problems.push('« Analyser par nom » : ' + first.rows + ' lignes avant, ' + second.rows + ' après (une jointure ne multiplie rien)');
      if (['Clients.Nom', 'Clients.Ville', 'Clients.Segment'].some((k) => second.keys.indexOf(k) === -1)) problems.push('« Analyser par nom » : colonnes jointes manquantes : ' + second.keys.join(', '));
      if (second.cards.length !== 1 || !/Personnes/.test(second.cards[0]) || second.sectionHidden || second.doneHidden || !/Clients/.test(second.done)) problems.push('« Analyser par nom » : la confirmation (Clients) et la carte restante (Personnes) ne sont pas là : ' + JSON.stringify({ cards: second.cards, sectionHidden: second.sectionHidden, done: second.done }));
      if (second.barHidden || second.listed.length !== 1 || !/Clients/.test(second.listed[0]) || !/Client/.test(second.listed[0])) problems.push('« Analyser par nom » : « Tables liées » du menu Données ne liste pas la jointure : ' + JSON.stringify(second.listed));
      if (!second.focusInPanel || second.focusTag === 'BODY') problems.push('« Analyser par nom » : le focus a quitté le panneau (' + second.focusTag + ')');
      // Enregistrée avec le rapport (écriture différée de 600 ms) : on relit la table de configuration jusqu'à y trouver la jointure.
      let saved = false;
      for (let i = 0; i < 20 && !saved; i++) {
        saved = await frame.evaluate(async () => {
          const t = await grist.docApi.fetchTable('BI_Dashboard_Config');
          return (t.ConfigJSON || []).some((j) => /"joins":\[\{"alias":"Clients","table":"Clients","primaryColumn":"Client","secondaryColumn":"id"\}\]/.test(j));
        }).catch(() => false);
        if (!saved) await frame.waitForTimeout(300);
      }
      if (!saved) problems.push('« Analyser par nom » : la jointure n\'est pas enregistrée avec le rapport (champ joins)');
      // Une 2e jointure s'AJOUTE : Personnes, sans défaire Clients.
      await frame.click('#tile-join-list button[data-join="0"]');
      const both = await frame.waitForFunction(() => GristBI.store.getState().joins.length === 2 && 'Personnes.Equipe' in (GristBI.store.getState().rows[0] || {}) && 'Clients.Ville' in (GristBI.store.getState().rows[0] || {}), null, { timeout: 8000 }).then(() => true, () => false);
      if (!both) problems.push('« Analyser par nom » : la 2e jointure (Personnes) n\'a pas été ajoutée à la 1re');
      await frame.waitForTimeout(700);
      const third = await frame.evaluate(() => ({
        rows: GristBI.store.getState().rows.length,
        cards: document.querySelectorAll('#tile-join-list .complete-card').length,
        done: document.getElementById('tile-join-done').textContent,
        listed: document.querySelectorAll('#joins-list .joins-item').length,
        focusInPanel: !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('#tile-panel')),
      }));
      if (third.rows !== first.rows) problems.push('« Analyser par nom » : ' + third.rows + ' lignes après la 2e jointure au lieu de ' + first.rows);
      if (third.cards || !/Personnes/.test(third.done) || third.listed !== 2) problems.push('« Analyser par nom » : après la 2e jointure : ' + JSON.stringify(third));
      if (!third.focusInPanel) problems.push('« Analyser par nom » : le focus a quitté le panneau après la 2e jointure');
      await frame.evaluate(() => GristBI.closeTilePanel(false));
      const closed = await frame.evaluate(() => ({ hidden: document.getElementById('tile-join').hidden, done: document.getElementById('tile-join-done').textContent, cards: document.querySelectorAll('#tile-join-list .complete-card').length }));
      if (!closed.hidden || closed.done || closed.cards) problems.push('panneau fermé : les cartes de jointure ou leur confirmation restent (' + JSON.stringify(closed) + ')');
      await frame.evaluate(() => GristBI.openTilePanel({ step: 'choose' }));
      await frame.waitForTimeout(500);
      const reopened = await frame.evaluate(() => ({ hidden: document.getElementById('tile-join').hidden, cards: document.querySelectorAll('#tile-join-list .complete-card').length }));
      if (!reopened.hidden || reopened.cards) problems.push('panneau rouvert : les deux tables sont déjà jointes, rien ne doit être reproposé (' + JSON.stringify(reopened) + ')');
      await frame.evaluate(() => GristBI.closeTilePanel(false));
      // Retirer une jointure : refusé tant qu'une tuile la lit, accepté sinon. Un VRAI clic sur la croix, dans le menu Données.
      await frame.evaluate(() => {
        GristBI.store.addTile({ id: 'seed-join', type: 'bar', title: 'Par ville', dimension: 'Clients.Ville', measure: 'Montant', aggFn: 'sum' });
        document.getElementById('data-pill').click();
      });
      await unfoldJoins(frame);
      await frame.waitForSelector('#joins-list .views-item-delete[data-alias="Clients"]', { state: 'visible', timeout: 5000 }).catch(() => {});
      await frame.click('#joins-list .views-item-delete[data-alias="Clients"]');
      await frame.waitForTimeout(500);
      const refused = await frame.evaluate(() => ({ joins: GristBI.store.getState().joins.map((j) => j.alias), note: document.getElementById('joins-note').textContent, joined: 'Clients.Ville' in (GristBI.store.getState().rows[0] || {}) }));
      if (refused.joins.join() !== 'Clients,Personnes' || !refused.joined) problems.push('« Tables liées » : retirer Clients, que la tuile « Par ville » lit, n\'a pas été refusé (' + JSON.stringify(refused) + ')');
      if (!/Clients/.test(refused.note) || !/1 tuile/.test(refused.note)) problems.push('« Tables liées » : le refus ne dit pas ce qui lit la jointure : « ' + refused.note + ' »');
      await frame.click('#joins-list .views-item-delete[data-alias="Personnes"]');
      const removed = await frame.waitForFunction(() => GristBI.store.getState().joins.length === 1 && !('Personnes.Equipe' in (GristBI.store.getState().rows[0] || {})), null, { timeout: 8000 }).then(() => true, () => false);
      if (!removed) problems.push('« Tables liées » : retirer Personnes (lue par personne) n\'a pas retiré la jointure et ses colonnes');
      const after = await frame.evaluate(() => ({ joins: GristBI.store.getState().joins.map((j) => j.alias), note: document.getElementById('joins-note').textContent, ville: 'Clients.Ville' in (GristBI.store.getState().rows[0] || {}), listed: document.querySelectorAll('#joins-list .joins-item').length }));
      if (after.joins.join() !== 'Clients' || !after.ville || after.listed !== 1 || after.note) problems.push('« Tables liées » : après le retrait de Personnes : ' + JSON.stringify(after));
      await frame.evaluate(() => {
        GristBI.store.removeTile('seed-join');
        document.getElementById('data-pill').click();
      });
      if (!problems.some((p) => /Analyser par nom|panneau rouvert|jointure|Tables liées/.test(p))) verified.push('« Analyser par nom » + « Tables liées » : deux propositions, un clic réel = une jointure qui s\'ajoute (lignes ' + first.rows + ', colonnes Clients.*), enregistrée, listée, retrait refusé quand une tuile la lit, accepté sinon, focus, rien de reproposé');
    }

    // 8. « Ajouter une page entière » (niveau 3d-2) : à partir d'UNE seule tuile posée (un histogramme de `Quantite`, qui ne répond à aucune question
    // des modèles), le panneau propose des pages de modèle ; un VRAI clic sur « Ajouter la page » crée la page ET ses visualisations (au moins trois,
    // sans doublon), la personne arrive sur la nouvelle page, l'annonce est écrite, le focus reste dans le panneau, et la page posée n'est pas reproposée.
    await frame.evaluate(() => {
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
      GristBI.closeTilePanel(false);
      const store = GristBI.store;
      store.getState().tiles.slice().forEach((tile) => store.removeTile(tile.id));
      store.addTile({ id: 'seed-hist', type: 'histogram', title: 'Quantités', measure: 'Quantite' });
      GristBI.openTilePanel({ step: 'choose' });
    });
    const pageOffered = await frame.waitForSelector('#tile-pages-list button[data-page]', { state: 'visible', timeout: 8000 }).then(() => true, () => false);
    if (!pageOffered) problems.push('« Ajouter une page entière » : aucune page proposée à partir d\'une seule tuile posée');
    else {
      const first = await frame.evaluate(() => ({
        pages: GristBI.store.getState().pages.length,
        names: Array.from(document.querySelectorAll('#tile-pages-list .complete-card-title')).map((el) => el.textContent),
        cards: document.querySelectorAll('#tile-pages-list .page-card').length,
        reason: document.querySelector('#tile-pages-list .complete-card-reason').textContent,
        button: document.querySelector('#tile-pages-list button[data-page]').textContent,
        glyphs: document.querySelectorAll('#tile-pages-list .page-card')[0].querySelectorAll('.page-card-type').length,
      }));
      if (first.cards < 1 || first.cards > 2) problems.push('« Ajouter une page entière » : ' + first.cards + ' cartes (1 ou 2 attendues)');
      if (first.glyphs < 3) problems.push('« Ajouter une page entière » : ' + first.glyphs + ' pictogrammes de visualisation (3 au moins attendus)');
      if (!first.reason || /\{|\}|undefined|NaN/.test(first.reason)) problems.push('« Ajouter une page entière » : phrase absente ou mal résolue : « ' + first.reason + ' »');
      await frame.click('#tile-pages-list button[data-page="0"]');
      const created = await frame.waitForFunction((n) => GristBI.store.getState().pages.length === n + 1, first.pages, { timeout: 5000 }).then(() => true, () => false);
      if (!created) problems.push('« Ajouter une page entière » : un clic sur « Ajouter la page » n\'a pas créé la page (un clic perdu ?)');
      await frame.waitForTimeout(700);
      const second = await frame.evaluate(() => {
        const state = GristBI.store.getState();
        const active = document.activeElement;
        return {
          pages: state.pages.length,
          current: (state.pages.find((p) => p.id === state.currentPageId) || {}).name,
          tiles: state.tiles.length,
          types: state.tiles.map((tile) => tile.type),
          ids: state.tiles.map((tile) => tile.id),
          live: document.getElementById('tile-pages-live').textContent,
          names: Array.from(document.querySelectorAll('#tile-pages-list .complete-card-title')).map((el) => el.textContent),
          focusInPanel: !!(active && active.closest && active.closest('#tile-panel')),
          focusTag: active ? active.tagName : '',
        };
      });
      if (second.pages !== first.pages + 1) problems.push('« Ajouter une page entière » : ' + first.pages + ' -> ' + second.pages + ' pages (une seule attendue)');
      if (second.tiles < 3) problems.push('« Ajouter une page entière » : ' + second.tiles + ' visualisations sur la nouvelle page (3 au moins attendues)');
      if (new Set(second.ids).size !== second.ids.length) problems.push('« Ajouter une page entière » : identifiants de tuile en double : ' + second.ids.join(', '));
      if (second.types.indexOf('text') !== -1) problems.push('« Ajouter une page entière » : une note s\'est glissée dans la page');
      if (!second.live || !second.live.includes(second.current || '?')) problems.push('« Ajouter une page entière » : annonce absente ou sans le nom de la page (« ' + second.live + ' » / page « ' + second.current + ' »)');
      if (!second.focusInPanel || second.focusTag === 'BODY') problems.push('« Ajouter une page entière » : le focus a quitté le panneau (' + second.focusTag + ')');
      if (second.names.some((name) => name === first.names[0])) problems.push('« Ajouter une page entière » : la page posée est reproposée (« ' + first.names[0] + ' »)');
      await frame.evaluate(() => GristBI.closeTilePanel(false));
      const closed = await frame.evaluate(() => ({ hidden: document.getElementById('tile-pages').hidden, cards: document.querySelectorAll('#tile-pages-list .page-card').length }));
      if (!closed.hidden || closed.cards) problems.push('panneau fermé : les cartes de pages restent (' + JSON.stringify(closed) + ')');
      if (!problems.some((p) => /page entière|panneau fermé/.test(p))) verified.push('« Ajouter une page entière » : ' + first.cards + ' propositions, un clic réel = page « ' + second.current + ' » + ' + second.tiles + ' visualisations, annonce, focus, fermeture');
    }

    // 9. Lot 1b « colonnes de toutes les tables » : les listes de colonnes du formulaire portent aussi celles des tables LIÉES, rangées par table.
    // Après l'étape 7, `Clients` est jointe (ses colonnes sont dans les lignes) et `Personnes` ne l'est pas (`Ventes.Vendeur` est une Référence vers elle).
    // 9a. Les intitulés : la table de travail, puis `Clients` (colonnes sans « en attente »), puis `Personnes` (colonnes à relier d'abord).
    // 9b. Une table illisible : choisir sa colonne (frappe + Entrée, VRAIS gestes) dit l'échec, retire la jointure posée pour ce choix, rend au champ sa
    //     valeur d'avant et n'émet AUCUN `change`. 9c. La table lisible : même geste = la jointure est posée, les lignes refaites, et le `change` ne part
    //     qu'ENSUITE (la colonne est déjà dans les lignes) ; la phrase le dit ; la liste ne la propose plus « à relier » ; la tuile enregistrée se dessine.
    {
    await frame.evaluate(() => {
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
      GristBI.closeTilePanel(false);
      GristBI.openTilePanel({ type: 'bar' });
      window.__picks = [];
      const input = document.getElementById('tile-dimension');
      input.addEventListener('change', () => window.__picks.push({
        value: input.value, has: 'Personnes.Equipe' in (GristBI.store.getState().rows[0] || {}) || 'Personnes.Prenom' in (GristBI.store.getState().rows[0] || {}), joins: GristBI.store.getState().joins.length
      }));
    });
    const listOf = () => frame.evaluate(() => {
      const ul = document.getElementById('tile-dimension').nextElementSibling;
      return {
        hidden: ul.hidden,
        groups: Array.from(ul.querySelectorAll('.combobox-group')).map((li) => li.textContent),
        options: Array.from(ul.querySelectorAll('.combobox-option')).map((li) => ({ value: li.dataset.value, text: li.textContent, pending: li.classList.contains('combobox-option-pending') }))
      };
    });
    await frame.click('#tile-dimension');
    const listed = await listOf();
    const optionOf = (list, value) => list.options.find((o) => o.value === value);
    if (listed.hidden) problems.push('colonnes liées : la liste ne s\'ouvre pas au clic');
    if (listed.groups.join('|') !== 'Ventes|Clients|Personnes') problems.push('colonnes liées : intitulés « ' + listed.groups.join(' | ') + ' » au lieu de « Ventes | Clients | Personnes »');
    const ville = optionOf(listed, 'Clients.Ville');
    const equipe = optionOf(listed, 'Personnes.Equipe');
    if (!ville || ville.text !== 'Ville' || ville.pending) problems.push('colonnes liées : « Clients.Ville » (table déjà jointe) : ' + JSON.stringify(ville));
    if (!equipe || equipe.text !== 'Equipe' || !equipe.pending) problems.push('colonnes liées : « Personnes.Equipe » (table à relier) : ' + JSON.stringify(equipe));
    if (!optionOf(listed, 'Region') || optionOf(listed, 'Region').pending) problems.push('colonnes liées : la colonne de la table de travail « Region » manque ou attend une jointure');
    if (listed.options.some((o) => /\.(id|manualSort)$/.test(o.value))) problems.push('colonnes liées : un numéro de ligne est proposé comme colonne');

    // 9b. Table illisible.
    tolerated.push(/table jointe "Personnes" illisible/, /échec de la jointure/);
    // Les lignes d'une table jointe sont gardées en mémoire (étape 7 : Personnes l'a été) : on vide cette mémoire, puis on rend la table illisible.
    await frame.evaluate(async () => { await GristBI.mainParts.reloadWorkingTable(); window.__gristStubFailTables = ['Personnes']; });
    const before = await frame.evaluate(() => ({ value: document.getElementById('tile-dimension').value, joins: GristBI.store.getState().joins.map((j) => j.alias) }));
    await frame.press('#tile-dimension', 'Control+A');
    await frame.type('#tile-dimension', 'personnes.prenom');
    await frame.press('#tile-dimension', 'Enter');
    await frame.waitForSelector('#pp-dialog-modal', { state: 'visible', timeout: 8000 }).catch(() => {});
    await frame.waitForFunction(() => !document.getElementById('tile-dimension').hasAttribute('aria-busy'), null, { timeout: 8000 }).catch(() => {});
    const failed = await frame.evaluate(() => ({
      value: document.getElementById('tile-dimension').value,
      busy: document.getElementById('tile-dimension').hasAttribute('aria-busy'),
      joins: GristBI.store.getState().joins.map((j) => j.alias),
      linked: 'Personnes.Prenom' in (GristBI.store.getState().rows[0] || {}),
      picks: window.__picks.length,
      note: document.getElementById('tile-link-note').hidden,
      dialog: !!document.getElementById('pp-dialog-modal') && !document.getElementById('pp-dialog-modal').hidden
    }));
    if (failed.picks !== 0) problems.push('colonnes liées : une table illisible a quand même émis ' + failed.picks + ' « change »');
    if (failed.value !== before.value) problems.push('colonnes liées : après l\'échec le champ vaut « ' + failed.value + ' » au lieu de « ' + before.value + ' »');
    if (failed.busy) problems.push('colonnes liées : le champ reste « occupé » après l\'échec');
    if (failed.joins.join() !== before.joins.join() || failed.linked) problems.push('colonnes liées : la jointure posée pour ce choix n\'a pas été retirée (' + failed.joins.join() + ')');
    if (!failed.note) problems.push('colonnes liées : la phrase « table reliée » est affichée alors que rien n\'a été relié');
    if (!failed.dialog) problems.push('colonnes liées : l\'échec de la jointure n\'est pas dit à la personne');
    await frame.press('body', 'Escape').catch(() => {});
    await frame.evaluate(() => { window.__gristStubFailTables = []; });

    // 9c. Table lisible : la jointure est posée AVANT le `change`.
    await frame.click('#tile-dimension');
    await frame.press('#tile-dimension', 'Control+A');
    await frame.type('#tile-dimension', 'personnes.eq');
    await frame.press('#tile-dimension', 'Enter');
    const picked = await frame.waitForFunction(() => window.__picks.length === 1 && 'Personnes.Equipe' in (GristBI.store.getState().rows[0] || {}), null, { timeout: 8000 }).then(() => true, () => false);
    if (!picked) problems.push('colonnes liées : choisir « Personnes.Equipe » n\'a pas posé la jointure ni émis de « change »');
    await frame.waitForTimeout(300);
    const done = await frame.evaluate(() => ({
      picks: window.__picks,
      value: document.getElementById('tile-dimension').value,
      busy: document.getElementById('tile-dimension').hasAttribute('aria-busy'),
      joins: GristBI.store.getState().joins.map((j) => j.alias),
      note: document.getElementById('tile-link-note').hidden ? '' : document.getElementById('tile-link-note').textContent,
      rows: GristBI.store.getState().rows.length
    }));
    if (done.picks.length !== 1 || done.picks[0].value !== 'Personnes.Equipe' || !done.picks[0].has || done.picks[0].joins !== 2) problems.push('colonnes liées : « change » = ' + JSON.stringify(done.picks) + ' (un seul attendu, après la jointure)');
    if (done.value !== 'Personnes.Equipe' || done.busy) problems.push('colonnes liées : le champ vaut « ' + done.value + ' »' + (done.busy ? ' et reste occupé' : ''));
    if (done.joins.join() !== 'Clients,Personnes') problems.push('colonnes liées : jointures « ' + done.joins.join() + ' » au lieu de « Clients,Personnes »');
    if (!/Personnes/.test(done.note)) problems.push('colonnes liées : la phrase « table reliée » est absente ou ne nomme pas la table : « ' + done.note + ' »');
    await frame.click('#tile-dimension'); // rouvre la liste : elle est refaite d'après les options d'AUJOURD'HUI (la jointure posée), jamais celle de la frappe d'avant
    const again = await listOf();
    if (again.options.some((o) => o.pending && /^Personnes\./.test(o.value)) || !optionOf(again, 'Personnes.Prenom')) problems.push('colonnes liées : une fois reliée, Personnes est encore proposée « à relier » ou a disparu : ' + JSON.stringify(again.options.filter((o) => /^Personnes\./.test(o.value))));
    await frame.press('#tile-dimension', 'Escape');
    await frame.click('#submit-tile');
    const drawnTile = await frame.waitForFunction(() => GristBI.store.getState().tiles.some((tile) => tile.dimension === 'Personnes.Equipe'), null, { timeout: 8000 }).then(() => true, () => false);
    if (!drawnTile) problems.push('colonnes liées : la tuile par « Personnes.Equipe » n\'a pas été ajoutée');
    else {
      await frame.waitForTimeout(900);
      const chart = await frame.evaluate(async () => {
        await GristBI.charts.whenSettled();
        const tile = GristBI.store.getState().tiles.find((tl) => tl.dimension === 'Personnes.Equipe');
        const el = document.querySelector('.tile[data-tile-id="' + tile.id + '"] .tile-chart');
        const inst = el && window.echarts ? echarts.getInstanceByDom(el) : null;
        const opt = inst ? inst.getOption() : null;
        const names = opt ? [].concat((opt.xAxis && opt.xAxis[0] && opt.xAxis[0].data) || [], (opt.yAxis && opt.yAxis[0] && opt.yAxis[0].data) || []).map(String).sort() : null;
        return { names };
      });
      if (!chart.names || chart.names.join() !== 'Alpha,Beta,Gamma') problems.push('colonnes liées : la tuile ne montre pas les équipes de Personnes : ' + JSON.stringify(chart.names));
    }
    if (!problems.some((p) => /colonnes liées/.test(p))) verified.push('colonnes liées : listes rangées par table, table illisible = choix annulé sans « change » ni jointure, table lisible = jointure posée AVANT le « change », tuile par « Personnes.Equipe » dessinée');
    }

    // 10. Lot 1c « colonnes de toutes les tables » : le menu Filtre, « Que faire avec cette colonne ? » et les cases de la table plate portent aussi les
    // colonnes des tables LIÉES. Chaque sous-pas repart d'une page neuve (aucune jointure : `Clients` et `Personnes` sont toutes deux « à relier »).
    {
    const restart = async () => {
      await page.reload({ waitUntil: 'load' });
      frame = page.mainFrame();
      if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
      await frame.waitForFunction(
        () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts && GristBI.mainParts.S.linkSchema instanceof Map,
        null, { timeout: 25000 }
      );
      await frame.evaluate(() => { if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); });
    };
    const joinsOf = () => frame.evaluate(() => GristBI.store.getState().joins.map((j) => j.alias));
    const closeDialog = async () => {
      await frame.waitForSelector('#pp-dialog-modal', { state: 'visible', timeout: 8000 }).catch(() => {});
      await frame.press('body', 'Escape').catch(() => {});
      await frame.waitForFunction(() => { const d = document.getElementById('pp-dialog-modal'); return !d || d.hidden; }, null, { timeout: 4000 }).catch(() => {});
    };

    // 10a à 10d. Le menu Filtre.
    await restart();
    const filterState = () => frame.evaluate(() => ({
      groups: Array.from(document.querySelectorAll('#filter-column-list .filter-column-group')).map((li) => li.textContent),
      items: Array.from(document.querySelectorAll('#filter-column-list .filter-column-item')).map((b) => ({
        column: b.dataset.column, label: b.querySelector('.filter-column-label').textContent, pending: b.dataset.pending === '1', kind: b.querySelector('.kind-badge').textContent, aria: b.getAttribute('aria-label') || '', busy: b.hasAttribute('aria-busy')
      })),
      form: !document.getElementById('advanced-filter-form').hidden,
      name: document.getElementById('filter-column-name').textContent,
      note: document.getElementById('filter-link-note').hidden ? '' : document.getElementById('filter-link-note').textContent,
      popover: !document.getElementById('filter-popover').hidden
    }));
    await frame.click('#filter-toggle');
    await frame.waitForSelector('#filter-column-list .filter-column-item', { state: 'visible', timeout: 8000 });
    const f0 = await filterState();
    const itemOf = (st, column) => st.items.find((i) => i.column === column);
    if (f0.groups.join('|') !== 'Ventes|Clients|Personnes') problems.push('menu Filtre : intitulés « ' + f0.groups.join(' | ') + ' » au lieu de « Ventes | Clients | Personnes »');
    const nom = itemOf(f0, 'Clients.Nom');
    const equipe0 = itemOf(f0, 'Personnes.Equipe');
    if (!nom || nom.label !== 'Nom' || !nom.pending || nom.kind !== 'Aa' || !/Clients/.test(nom.aria)) problems.push('menu Filtre : « Clients.Nom » : ' + JSON.stringify(nom));
    if (!equipe0 || equipe0.label !== 'Equipe' || !equipe0.pending) problems.push('menu Filtre : « Personnes.Equipe » : ' + JSON.stringify(equipe0));
    if (!itemOf(f0, 'Region') || itemOf(f0, 'Region').pending || itemOf(f0, 'Region').label !== 'Region') problems.push('menu Filtre : « Region » (table de travail) : ' + JSON.stringify(itemOf(f0, 'Region')));
    if (f0.items.some((i) => /\.(id|manualSort)$/.test(i.column))) problems.push('menu Filtre : un numéro de ligne est proposé comme colonne');
    // La recherche porte aussi sur le nom de la table.
    await frame.fill('#filter-column-search', 'personnes');
    const f1 = await filterState();
    if (f1.groups.join('|') !== 'Personnes' || !f1.items.length || f1.items.some((i) => i.column.indexOf('Personnes.') !== 0)) problems.push('menu Filtre : la recherche « personnes » montre ' + JSON.stringify(f1.groups) + ' / ' + f1.items.map((i) => i.column).join(','));
    // 10b. Table illisible : un VRAI clic ne passe pas à l'étape 2, ne joint rien, dit l'échec ; la liste reste là.
    await frame.evaluate(async () => { await GristBI.mainParts.reloadWorkingTable(); window.__gristStubFailTables = ['Personnes']; });
    await frame.click('#filter-column-list [data-column="Personnes.Prenom"]');
    await closeDialog();
    const f2 = await frame.evaluate(() => ({
      form: !document.getElementById('advanced-filter-form').hidden,
      note: document.getElementById('filter-link-note').hidden,
      busy: !!document.querySelector('#filter-column-list [aria-busy]'),
      linked: 'Personnes.Prenom' in (GristBI.store.getState().rows[0] || {}),
      joins: GristBI.store.getState().joins.length
    }));
    if (f2.form) problems.push('menu Filtre : une table illisible a quand même ouvert le réglage du filtre');
    if (!f2.note) problems.push('menu Filtre : la phrase « table reliée » est affichée alors que rien n\'a été relié');
    if (f2.busy) problems.push('menu Filtre : une colonne reste « occupée » après l\'échec');
    if (f2.linked || f2.joins) problems.push('menu Filtre : la jointure posée pour ce choix n\'a pas été retirée (' + f2.joins + ')');
    await frame.evaluate(() => { window.__gristStubFailTables = []; });
    // 10c. Table lisible : le même clic pose la jointure, passe à l'étape 2 sur les lignes jointes, dit la table reliée, propose les valeurs.
    if (await frame.evaluate(() => document.getElementById('filter-popover').hidden)) await frame.click('#filter-toggle');
    await frame.fill('#filter-column-search', 'personnes.eq');
    await frame.click('#filter-column-list [data-column="Personnes.Equipe"]');
    const stepTwo = await frame.waitForFunction(() => !document.getElementById('advanced-filter-form').hidden && GristBI.store.getState().joins.length === 1, null, { timeout: 8000 }).then(() => true, () => false);
    if (!stepTwo) problems.push('menu Filtre : choisir « Personnes.Equipe » n\'a pas posé la jointure ni ouvert le réglage du filtre');
    const f3 = await frame.evaluate(() => ({
      name: document.getElementById('filter-column-name').textContent,
      note: document.getElementById('filter-link-note').hidden ? '' : document.getElementById('filter-link-note').textContent,
      values: Array.from(document.querySelectorAll('#filter-value-list .filter-value-item')).map((b) => b.textContent).sort(),
      joins: GristBI.store.getState().joins.map((j) => j.alias),
      rows: GristBI.store.getState().rows.length
    }));
    if (f3.name !== 'Personnes.Equipe') problems.push('menu Filtre : colonne du réglage « ' + f3.name + ' »');
    if (!/Personnes/.test(f3.note)) problems.push('menu Filtre : la phrase « table reliée » est absente ou ne nomme pas la table : « ' + f3.note + ' »');
    if (f3.values.join() !== 'Alpha,Beta,Gamma') problems.push('menu Filtre : valeurs proposées « ' + f3.values.join() + ' » au lieu de « Alpha,Beta,Gamma »');
    if (f3.joins.join() !== 'Personnes') problems.push('menu Filtre : jointures « ' + f3.joins.join() + ' »');
    await frame.click('#filter-value-list [data-value="Alpha"]');
    const f4 = await frame.evaluate(() => {
      const state = GristBI.store.getState();
      const kept = GristBI.data.applyFilters(state.rows, state.advancedFilters);
      return { filters: state.advancedFilters.map((f) => f.column), total: state.rows.length, kept: kept.length, allAlpha: kept.every((r) => r['Personnes.Equipe'] === 'Alpha') };
    });
    if (f4.filters.join() !== 'Personnes.Equipe') problems.push('menu Filtre : filtres posés « ' + f4.filters.join() + ' »');
    if (!f4.kept || f4.kept >= f4.total || !f4.allAlpha) problems.push('menu Filtre : le filtre sur « Personnes.Equipe » retient ' + f4.kept + ' lignes sur ' + f4.total + (f4.allAlpha ? '' : ' (pas toutes Alpha)'));
    // Rouvert, le menu repart de son 1er écran : plus de phrase.
    await frame.evaluate(() => { document.getElementById('filter-toggle').click(); document.getElementById('filter-toggle').click(); });
    const f5 = await filterState();
    if (f5.note) problems.push('menu Filtre : la phrase « table reliée » reste au menu rouvert : « ' + f5.note + ' »');
    if (!problems.some((p) => /menu Filtre/.test(p))) verified.push('menu Filtre : colonnes rangées par table (recherche par table comprise), table illisible = rien choisi ni joint, table lisible = jointure posée puis réglage sur les lignes jointes, valeurs proposées, filtre posé (' + f4.kept + ' lignes sur ' + f4.total + ')');

    // 10d. « Que faire avec cette colonne ? » : une colonne d'une table liée se choisit comme les autres ; la jointure est posée avant la question.
    await restart();
    await frame.evaluate(() => { GristBI.closeTilePanel(false); GristBI.openTilePanel({ step: 'choose' }); });
    await frame.click('#tile-column > summary');
    await frame.click('#tile-column-pick');
    const colList = await frame.evaluate(() => {
      const ul = document.getElementById('tile-column-pick').nextElementSibling;
      return { groups: Array.from(ul.querySelectorAll('.combobox-group')).map((li) => li.textContent), pending: Array.from(ul.querySelectorAll('.combobox-option-pending')).map((li) => li.dataset.value) };
    });
    if (colList.groups.join('|') !== 'Ventes|Clients|Personnes') problems.push('« Que faire avec cette colonne ? » : intitulés « ' + colList.groups.join(' | ') + ' »');
    if (colList.pending.indexOf('Clients.Ville') === -1) problems.push('« Que faire avec cette colonne ? » : « Clients.Ville » n\'est pas proposée (' + colList.pending.join(',') + ')');
    await page.keyboard.type('clients.vil');
    await page.keyboard.press('Enter');
    const asked = await frame.waitForSelector('#tile-column-list button[data-column-add]', { state: 'visible', timeout: 10000 }).then(() => true, () => false);
    if (!asked) problems.push('« Que faire avec cette colonne ? » : aucune carte après le choix de « Clients.Ville »');
    else {
      const c1 = await frame.evaluate(() => ({
        value: document.getElementById('tile-column-pick').value,
        profile: document.getElementById('tile-column-profile').textContent,
        cards: document.querySelectorAll('#tile-column-list .complete-card').length,
        joins: GristBI.store.getState().joins.map((j) => j.alias),
        note: document.getElementById('tile-link-note').hidden ? '' : document.getElementById('tile-link-note').textContent,
        tiles: GristBI.store.getState().tiles.length
      }));
      if (c1.value !== 'Clients.Ville') problems.push('« Que faire avec cette colonne ? » : le champ vaut « ' + c1.value + ' »');
      if (c1.joins.join() !== 'Clients') problems.push('« Que faire avec cette colonne ? » : jointures « ' + c1.joins.join() + ' » au lieu de « Clients »');
      if (!/Clients\.Ville/.test(c1.profile)) problems.push('« Que faire avec cette colonne ? » : la phrase du rôle ne nomme pas la colonne : « ' + c1.profile + ' »');
      if (c1.cards < 1 || c1.cards > 3) problems.push('« Que faire avec cette colonne ? » : ' + c1.cards + ' cartes (1 à 3 attendues)');
      if (!/Clients/.test(c1.note)) problems.push('« Que faire avec cette colonne ? » : la phrase « table reliée » est absente : « ' + c1.note + ' »');
      await frame.click('#tile-column-list button[data-column-add="0"]');
      await frame.waitForFunction((n) => GristBI.store.getState().tiles.length === n + 1, c1.tiles, { timeout: 5000 }).catch(() => {});
      const c2 = await frame.evaluate(() => {
        const state = GristBI.store.getState();
        return { tiles: state.tiles.length, reads: state.tiles.length ? JSON.stringify(state.tiles[state.tiles.length - 1]).indexOf('Clients.Ville') !== -1 : false, joins: state.joins.length };
      });
      if (c2.tiles !== c1.tiles + 1) problems.push('« Que faire avec cette colonne ? » : « Ajouter » ' + c1.tiles + ' -> ' + c2.tiles + ' tuiles');
      else if (!c2.reads || c2.joins !== 1) problems.push('« Que faire avec cette colonne ? » : la tuile posée ne lit pas « Clients.Ville » ou la jointure a disparu (' + JSON.stringify(c2) + ')');
      if (!problems.some((p) => /Que faire/.test(p))) verified.push('« Que faire avec cette colonne ? » sur une table liée : intitulés, jointure posée au choix, phrase du rôle, ' + c1.cards + ' cartes, la tuile posée lit « Clients.Ville »');
    }

    // 10e. Table plate : les colonnes des tables liées se cochent à la suite de la liste ; cocher pose la jointure, la colonne prend sa place, cochée.
    await restart();
    await frame.evaluate(() => { GristBI.closeTilePanel(false); GristBI.openTilePanel({ type: 'table' }); });
    const plate = () => frame.evaluate(() => ({
      groups: Array.from(document.querySelectorAll('#tile-columns li.col-group')).map((li) => li.textContent),
      pending: Array.from(document.querySelectorAll('#tile-columns li[data-pending]')).map((li) => li.dataset.col),
      checkedReal: Array.from(document.querySelectorAll('#tile-columns li[data-col]:not([data-pending])')).filter((li) => li.querySelector('input').checked).map((li) => li.dataset.col),
      all: Array.from(document.querySelectorAll('#tile-columns li[data-col]:not([data-pending])')).map((li) => li.dataset.col),
      pickerRead: GristBI.mainParts.readColumnsPicker(),
      joins: GristBI.store.getState().joins.map((j) => j.alias),
      note: document.getElementById('tile-link-note').hidden ? '' : document.getElementById('tile-link-note').textContent
    }));
    const p0 = await plate();
    if (p0.groups.join('|') !== 'Clients|Personnes') problems.push('table plate : intitulés « ' + p0.groups.join(' | ') + ' » au lieu de « Clients | Personnes »');
    if (p0.pending.join() !== 'Clients.Nom,Clients.Ville,Clients.Segment,Personnes.Prenom,Personnes.Equipe') problems.push('table plate : colonnes à relier « ' + p0.pending.join() + ' »');
    if (p0.pickerRead.some((c) => /\./.test(c)) || p0.all.some((c) => /^(Clients|Personnes)\./.test(c))) problems.push('table plate : une colonne à relier a été prise pour une colonne de la table : ' + JSON.stringify(p0.pickerRead));
    // Table illisible : la case se décoche, rien n'est joint.
    await frame.evaluate(async () => { await GristBI.mainParts.reloadWorkingTable(); window.__gristStubFailTables = ['Personnes']; });
    await frame.click('#tile-columns li[data-col="Personnes.Prenom"] input');
    await closeDialog();
    await frame.waitForFunction(() => !document.querySelector('#tile-columns [aria-busy]'), null, { timeout: 8000 }).catch(() => {});
    const p1 = await frame.evaluate(() => {
      const li = document.querySelector('#tile-columns li[data-col="Personnes.Prenom"]');
      return { exists: !!li, pending: li ? li.hasAttribute('data-pending') : null, checked: li ? li.querySelector('input').checked : null, joins: GristBI.store.getState().joins.length };
    });
    if (!p1.exists || !p1.pending || p1.checked || p1.joins) problems.push('table plate : une table illisible laisse la case cochée ou une jointure : ' + JSON.stringify(p1));
    await frame.evaluate(() => { window.__gristStubFailTables = []; });
    // Un schéma qui ne connaît plus la table (changé entre l'ouverture de la liste et la case) : aucune jointure n'est tentée, donc AUCUNE liste refaite —
    // c'est le gestionnaire de la case qui doit la décocher.
    await frame.evaluate(() => { window.__savedSchema = GristBI.mainParts.S.linkSchema; GristBI.mainParts.S.linkSchema = new Map(); });
    await frame.click('#tile-columns li[data-col="Personnes.Equipe"] input');
    await frame.waitForFunction(() => !document.querySelector('#tile-columns [aria-busy]'), null, { timeout: 8000 }).catch(() => {});
    const p1b = await frame.evaluate(() => {
      const li = document.querySelector('#tile-columns li[data-col="Personnes.Equipe"]');
      GristBI.mainParts.S.linkSchema = window.__savedSchema;
      return { exists: !!li, pending: li ? li.hasAttribute('data-pending') : null, checked: li ? li.querySelector('input').checked : null, busy: li ? li.hasAttribute('aria-busy') : null, joins: GristBI.store.getState().joins.length };
    });
    if (!p1b.exists || !p1b.pending || p1b.checked || p1b.busy || p1b.joins) problems.push('table plate : un schéma qui ne connaît plus la table laisse la case cochée, occupée ou une jointure : ' + JSON.stringify(p1b));
    // Table lisible : la case cochée devient la colonne de la liste, cochée, avec le focus ; la jointure est posée ; la phrase le dit.
    await frame.click('#tile-columns li[data-col="Clients.Ville"] input');
    const placed = await frame.waitForSelector('#tile-columns li[data-col="Clients.Ville"]:not([data-pending]) input:checked', { timeout: 8000 }).then(() => true, () => false);
    if (!placed) problems.push('table plate : cocher « Clients.Ville » ne l\'a pas placée dans la liste, cochée');
    else {
      const p2 = await plate();
      const focus = await frame.evaluate(() => { const a = document.activeElement; return a && a.closest && a.closest('li') ? a.closest('li').dataset.col : (a ? a.tagName : ''); });
      if (p2.joins.join() !== 'Clients') problems.push('table plate : jointures « ' + p2.joins.join() + ' » au lieu de « Clients »');
      if (p2.checkedReal.indexOf('Clients.Ville') === -1 || p2.pickerRead.indexOf('Clients.Ville') === -1) problems.push('table plate : « Clients.Ville » n\'est pas lue comme colonne cochée : ' + JSON.stringify(p2.pickerRead));
      if (p2.pending.some((c) => /^Clients\./.test(c)) || p2.pending.join() !== 'Personnes.Prenom,Personnes.Equipe') problems.push('table plate : encore à relier « ' + p2.pending.join() + ' »');
      if (!/Clients/.test(p2.note)) problems.push('table plate : la phrase « table reliée » est absente : « ' + p2.note + ' »');
      if (focus !== 'Clients.Ville') problems.push('table plate : le focus est sur « ' + focus + ' » au lieu de la case « Clients.Ville »');
      await frame.click('#submit-tile');
      const made = await frame.waitForFunction(() => GristBI.store.getState().tiles.some((tl) => tl.type === 'table' && (tl.columns || []).indexOf('Clients.Ville') !== -1), null, { timeout: 8000 }).then(() => true, () => false);
      if (!made) problems.push('table plate : la tuile ajoutée ne porte pas « Clients.Ville » parmi ses colonnes');
      else {
        await frame.waitForTimeout(500);
        const header = await frame.evaluate(async () => {
          await GristBI.charts.whenSettled();
          const tile = GristBI.store.getState().tiles.find((tl) => tl.type === 'table');
          const el = document.querySelector('.tile[data-tile-id="' + tile.id + '"]');
          return el ? el.textContent.indexOf('Clients.Ville') !== -1 && /Lyon|Nantes|Lille/.test(el.textContent) : false;
        });
        if (!header) problems.push('table plate : la tuile n\'affiche pas la colonne « Clients.Ville » et ses villes');
      }
    }
    if (!problems.some((p) => /table plate/.test(p))) verified.push('table plate : colonnes liées à la suite de la liste, table illisible = case décochée sans jointure, table lisible = jointure posée et colonne cochée à sa place (focus, phrase), tuile qui affiche les villes');
    }

    // 11. Lot 2 « colonnes de toutes les tables » : une visualisation garde sa table. Le champ « Table » du formulaire, les colonnes de l'autre table (et
    // elles seules), la tuile qui lit `Clients` (badge, graphique), un filtre qui ne sort pas de sa table, une table illisible.
    {
    const restartFresh = async () => {
      await page.reload({ waitUntil: 'load' });
      frame = page.mainFrame();
      if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
      await frame.waitForFunction(
        () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts && GristBI.mainParts.S.linkSchema instanceof Map,
        null, { timeout: 25000 }
      );
      await frame.evaluate(() => { if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); });
    };
    const closeDialogLater = async () => {
      await frame.waitForSelector('#pp-dialog-modal', { state: 'visible', timeout: 8000 }).catch(() => {});
      await frame.click('#pp-dialog-modal button:has-text("Fermer")', { timeout: 3000 }).catch(() => frame.press('body', 'Escape').catch(() => {}));
      await frame.waitForFunction(() => { const d = document.getElementById('pp-dialog-modal'); return !d || d.hidden; }, null, { timeout: 4000 }).catch(() => {});
    };
    await restartFresh();
    await frame.evaluate(() => {
      GristBI.store.addTile({ id: 'v1', type: 'bar', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.closeTilePanel(false);
      GristBI.openTilePanel({ type: 'bar' });
    });
    const fieldShown = await frame.waitForFunction(() => !document.getElementById('tile-table-field').hidden, null, { timeout: 8000 }).then(() => true, () => false);
    if (!fieldShown) problems.push('une tuile, sa table : le champ « Table » ne se montre pas alors que le document compte trois tables');
    const tf0 = await frame.evaluate(() => ({
      value: document.getElementById('tile-table').value,
      note: document.getElementById('tile-table-note').hidden,
      formTable: GristBI.mainParts.S.formTable
    }));
    if (tf0.value !== 'Ventes' || !tf0.note || tf0.formTable !== '') problems.push('une tuile, sa table : au départ le champ vaut « ' + tf0.value + ' » (attendu Ventes), note ' + (tf0.note ? 'masquée' : 'visible') + ', table du formulaire « ' + tf0.formTable + ' »');
    await frame.click('#tile-table');
    const tableList = await frame.evaluate(() => Array.from(document.getElementById('tile-table').nextElementSibling.querySelectorAll('.combobox-option')).map((li) => li.dataset.value).sort());
    if (tableList.join() !== 'Clients,Personnes,Ventes') problems.push('une tuile, sa table : les tables proposées sont « ' + tableList.join() + ' » au lieu de « Clients,Personnes,Ventes » (jamais une table interne ni système)');
    await frame.press('#tile-table', 'Control+A');
    await frame.type('#tile-table', 'clients');
    await frame.press('#tile-table', 'Enter');
    const switched = await frame.waitForFunction(() => GristBI.mainParts.S.formTable === 'Clients' && Array.isArray(GristBI.store.getState().tableRows.Clients), null, { timeout: 8000 }).then(() => true, () => false);
    if (!switched) problems.push('une tuile, sa table : choisir « Clients » n\'a pas lu cette table ni changé celle du formulaire');
    await frame.waitForTimeout(300);
    await frame.click('#tile-dimension');
    const dimOptions = await frame.evaluate(() => {
      const ul = document.getElementById('tile-dimension').nextElementSibling;
      return { values: Array.from(ul.querySelectorAll('.combobox-option')).map((li) => li.dataset.value), groups: ul.querySelectorAll('.combobox-group').length, note: document.getElementById('tile-table-note').hidden ? '' : document.getElementById('tile-table-note').textContent };
    });
    if (dimOptions.values.join() !== 'Nom,Ville,Segment') problems.push('une tuile, sa table : les colonnes proposées sont « ' + dimOptions.values.join() + ' » au lieu de celles de Clients (Nom,Ville,Segment)');
    if (dimOptions.groups) problems.push('une tuile, sa table : une autre table n\'a pas de jointures, aucun intitulé de table n\'est attendu dans la liste');
    if (!/Clients/.test(dimOptions.note)) problems.push('une tuile, sa table : la phrase sous le champ ne nomme pas la table : « ' + dimOptions.note + ' »');
    await frame.press('#tile-dimension', 'Control+A');
    await frame.type('#tile-dimension', 'ville');
    await frame.press('#tile-dimension', 'Enter');
    await frame.click('#tile-measure');
    await frame.press('#tile-measure', 'Control+A');
    await frame.type('#tile-measure', 'nom');
    await frame.press('#tile-measure', 'Enter');
    await frame.selectOption('#tile-agg', 'count');
    await frame.click('#submit-tile');
    const added = await frame.waitForFunction(() => GristBI.store.getState().tiles.some((tl) => tl.table === 'Clients' && tl.dimension === 'Ville'), null, { timeout: 8000 }).then(() => true, () => false);
    if (!added) problems.push('une tuile, sa table : la tuile par « Ville » n\'a pas été ajoutée avec `table: "Clients"`');
    else {
      await frame.waitForTimeout(900);
      const clientsTile = await frame.evaluate(async () => {
        await GristBI.charts.whenSettled();
        const tile = GristBI.store.getState().tiles.find((tl) => tl.table === 'Clients');
        const el = document.querySelector('.tile[data-tile-id="' + tile.id + '"]');
        const badge = el.querySelector('.tile-source-table');
        const chartEl = el.querySelector('.tile-chart');
        const inst = chartEl && window.echarts ? echarts.getInstanceByDom(chartEl) : null;
        const opt = inst ? inst.getOption() : null;
        const names = opt ? [].concat((opt.xAxis && opt.xAxis[0] && opt.xAxis[0].data) || []).map(String).sort() : null;
        const values = opt && opt.series && opt.series[0] ? opt.series[0].data.map((d) => (d && typeof d === 'object' ? d.value : d)) : null;
        const other = document.querySelector('.tile[data-tile-id="v1"] .tile-source-table');
        return { id: tile.id, badge: badge && !badge.hidden ? badge.textContent : '', otherBadge: other ? !other.hidden : null, names, values, formTable: GristBI.mainParts.S.formTable, panel: document.getElementById('tile-panel').hidden };
      });
      if (clientsTile.badge !== 'Clients') problems.push('une tuile, sa table : le badge de la tuile vaut « ' + clientsTile.badge + ' » au lieu de « Clients »');
      if (clientsTile.otherBadge) problems.push('une tuile, sa table : la tuile de la table de travail porte un badge de table');
      if (!clientsTile.names || clientsTile.names.join() !== 'Lille,Lyon,Nantes') problems.push('une tuile, sa table : le graphique montre « ' + JSON.stringify(clientsTile.names) + ' » au lieu des villes de Clients');
      if (!clientsTile.values || clientsTile.values.join() !== '2,2,2') problems.push('une tuile, sa table : les valeurs sont « ' + JSON.stringify(clientsTile.values) + ' » (attendu 2 clients par ville)');
      if (!clientsTile.panel || clientsTile.formTable !== '') problems.push('une tuile, sa table : après l\'ajout le panneau est ' + (clientsTile.panel ? 'fermé' : 'ouvert') + ' et la table du formulaire « ' + clientsTile.formTable + ' »');

      await frame.evaluate(() => GristBI.store.addTile({ id: 'c2', type: 'bar', dimension: 'Segment', measure: 'Nom', aggFn: 'count', table: 'Clients' }));
      // Un filtre croisé posé sur Clients ne sort pas de Clients, et celui des ventes ne vide pas Clients (qui n'a pas de colonne « Region »).
      const barPoint = (tileId, category, value) => frame.evaluate(({ tileId: id, category: cat, value: val }) => {
        const el = document.querySelector('.tile[data-tile-id="' + id + '"] .tile-chart');
        const inst = echarts.getInstanceByDom(el);
        const [x, y] = inst.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, [cat, val]);
        return { x, y };
      }, { tileId, category, value });
      const lyon = await barPoint(clientsTile.id, 'Lyon', 1);
      await frame.click('.tile[data-tile-id="' + clientsTile.id + '"] .tile-chart', { position: lyon });
      const f1 = await frame.waitForFunction(() => GristBI.store.getState().activeFilters.length === 1, null, { timeout: 5000 }).then(() => true, () => false);
      const afterClients = await frame.evaluate(() => {
        const st = GristBI.store.getState();
        const v1 = st.tiles.find((tl) => tl.id === 'v1');
        const clients = st.tiles.find((tl) => tl.id === 'c2');
        return {
          filters: st.activeFilters,
          ventesRows: GristBI.data.rowsForTile(v1, st).length,
          clientsRows: GristBI.data.rowsForTile(clients, st).length,
          chip: (document.getElementById('chips-row') || document.body).textContent
        };
      });
      if (!f1 || afterClients.filters[0].column !== 'Ville' || afterClients.filters[0].value !== 'Lyon' || afterClients.filters[0].table !== 'Clients') problems.push('une tuile, sa table : un clic sur « Lyon » pose ' + JSON.stringify(afterClients.filters) + ' (attendu un filtre de la table Clients)');
      if (afterClients.ventesRows !== 36) problems.push('une tuile, sa table : un filtre posé sur Clients touche les ventes (' + afterClients.ventesRows + ' lignes au lieu de 36)');
      if (!/Clients ›/.test(afterClients.chip)) problems.push('une tuile, sa table : la pastille du filtre ne nomme pas sa table : « ' + afterClients.chip.replace(/\s+/g, ' ').slice(0, 120) + ' »');
      const nord = await barPoint('v1', 'Nord', 100);
      await frame.click('.tile[data-tile-id="v1"] .tile-chart', { position: nord });
      const f2 = await frame.waitForFunction(() => GristBI.store.getState().activeFilters.length === 2, null, { timeout: 5000 }).then(() => true, () => false);
      const afterVentes = await frame.evaluate(async () => {
        await GristBI.charts.whenSettled();
        const st = GristBI.store.getState();
        const clients = st.tiles.find((tl) => tl.id === 'c2');
        return { filters: st.activeFilters.map((f) => f.column + '=' + f.value + (f.table ? '@' + f.table : '')), clientsRows: GristBI.data.rowsForTile(clients, st).length, ventesRows: GristBI.data.rowsForTile(st.tiles.find((tl) => tl.id === 'v1'), st).length };
      });
      if (!f2 || afterVentes.filters.join() !== 'Ville=Lyon@Clients,Region=Nord') problems.push('une tuile, sa table : les deux filtres attendus (Clients puis ventes) sont « ' + afterVentes.filters.join() + ' »');
      if (afterClients.clientsRows !== 2) problems.push('une tuile, sa table : le filtre « Ville = Lyon » ne retient pas 2 clients pour une autre tuile de Clients (' + afterClients.clientsRows + ' lignes)');
      if (afterVentes.clientsRows !== 2) problems.push('une tuile, sa table : le filtre « Region = Nord » des ventes a changé les lignes de Clients (' + afterVentes.clientsRows + ' au lieu de 2 : Lyon seulement)');
      // La croix de la pastille retire le filtre de SA table, pas celui du même nom d'une autre.
      await frame.click('.filter-chip-remove[data-table="Clients"]');
      const afterRemove = await frame.evaluate(() => GristBI.store.getState().activeFilters.map((f) => f.column + (f.table ? '@' + f.table : '')));
      if (afterRemove.join() !== 'Region') problems.push('une tuile, sa table : la croix de la pastille « Clients » laisse « ' + afterRemove.join() + ' » (attendu Region seul)');
      await frame.evaluate(() => GristBI.store.clearFilter());

      // Modifier la tuile : le formulaire reprend sa table et ses colonnes.
      await frame.evaluate((id) => { document.querySelector('.tile[data-tile-id="' + id + '"] .tile-edit').click(); }, clientsTile.id);
      await frame.waitForFunction(() => !document.getElementById('tile-panel').hidden && GristBI.mainParts.S.editingTileId, null, { timeout: 8000 }).catch(() => {});
      await frame.waitForTimeout(400);
      const edit = await frame.evaluate(() => ({
        formTable: GristBI.mainParts.S.formTable, tableValue: document.getElementById('tile-table').value, dimension: document.getElementById('tile-dimension').value,
        measure: document.getElementById('tile-measure').value, agg: document.getElementById('tile-agg').value
      }));
      if (edit.formTable !== 'Clients' || edit.tableValue !== 'Clients' || edit.dimension !== 'Ville' || edit.measure !== 'Nom' || edit.agg !== 'count') problems.push('une tuile, sa table : modifier la tuile ouvre ' + JSON.stringify(edit) + ' (attendu Clients / Ville / Nom / count)');
      // Revenir à la table de travail : la tuile ne porte plus de `table`, ses colonnes sont à refaire.
      await frame.click('#tile-table');
      await frame.press('#tile-table', 'Control+A');
      await frame.type('#tile-table', 'ventes');
      await frame.press('#tile-table', 'Enter');
      await frame.waitForFunction(() => GristBI.mainParts.S.formTable === '', null, { timeout: 5000 }).catch(() => {});
      await frame.waitForTimeout(300);
      const back = await frame.evaluate(() => ({ editing: GristBI.mainParts.S.editingTileId, formTable: GristBI.mainParts.S.formTable, dimension: document.getElementById('tile-dimension').value, note: document.getElementById('tile-table-note').hidden }));
      if (back.formTable !== '' || back.dimension !== 'Region' || !back.note) problems.push('une tuile, sa table : revenir à la table de travail laisse ' + JSON.stringify(back));
      await frame.evaluate(() => GristBI.closeTilePanel(false));
    }

    // 11b. Une table illisible : la tuile dit « illisible » (badge ⚠, message, zéro ligne) sans toucher aux autres ni relire en boucle.
    tolerated.push(/illisible pour une tuile/, /Table illisible|n'est pas lue/);
    await restartFresh();
    // Un rapport vide lit déjà les autres tables en silence au démarrage (l'accueil, lot 3B) et garde leurs lignes : la table est donc rendue
    // illisible AVANT de vider cette mémoire (`reloadWorkingTable`), sinon la tuile reprendrait les lignes lues quand elle l'était encore.
    await frame.evaluate(async () => { window.__gristStubFailTables = ['Clients']; await GristBI.mainParts.reloadWorkingTable(); });
    await frame.evaluate(() => {
      GristBI.store.addTile({ id: 'v1', type: 'bar', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.store.addTile({ id: 'c1', type: 'bar', dimension: 'Ville', measure: 'Nom', aggFn: 'count', table: 'Clients' });
    });
    await frame.waitForFunction(() => GristBI.store.getState().tableRows.Clients === null, null, { timeout: 8000 }).catch(() => {});
    await frame.waitForTimeout(500);
    const bad = await frame.evaluate(async () => {
      await GristBI.charts.whenSettled();
      const st = GristBI.store.getState();
      const badge = document.querySelector('.tile[data-tile-id="c1"] .tile-source-table');
      const dialog = document.getElementById('pp-dialog-modal');
      return {
        status: GristBI.data.tableRowsStatus(st, 'Clients'),
        badge: badge && !badge.hidden ? badge.textContent : '',
        state: badge ? badge.dataset.state : '',
        rows: GristBI.data.rowsForTile(st.tiles.find((tl) => tl.id === 'c1'), st).length,
        ventesRows: GristBI.data.rowsForTile(st.tiles.find((tl) => tl.id === 'v1'), st).length
      };
    });
    if (bad.status !== 'failed' || !/Clients/.test(bad.badge) || !/⚠/.test(bad.badge) || bad.state !== 'failed') problems.push('table illisible : état « ' + bad.status + ' », badge « ' + bad.badge + ' » (' + bad.state + ')');
    if (bad.rows !== 0 || bad.ventesRows !== 36) problems.push('table illisible : ' + bad.rows + ' ligne(s) pour la tuile (attendu 0), ' + bad.ventesRows + ' pour les ventes (attendu 36)');
    await closeDialogLater();
    // Aucun nouvel essai tant qu'on ne recharge pas : un rendu de plus ne relit pas la table.
    await frame.evaluate(() => GristBI.store.updateTile('v1', { title: 'autre' }));
    await frame.waitForTimeout(400);
    const stillFailed = await frame.evaluate(() => GristBI.store.getState().tableRows.Clients === null);
    if (!stillFailed) problems.push('table illisible : un rendu de plus a relu la table');
    // Le formulaire refuse d'écrire une tuile sur une table qu'il ne peut pas lire.
    await frame.evaluate(() => { GristBI.closeTilePanel(false); GristBI.openTilePanel({ type: 'bar' }); });
    await frame.waitForFunction(() => !document.getElementById('tile-table-field').hidden, null, { timeout: 8000 }).catch(() => {});
    await frame.click('#tile-table');
    await frame.press('#tile-table', 'Control+A');
    await frame.type('#tile-table', 'clients');
    await frame.press('#tile-table', 'Enter');
    await frame.waitForTimeout(500);
    await frame.click('#submit-tile');
    await frame.waitForTimeout(300);
    const refused = await frame.evaluate(() => ({ tiles: GristBI.store.getState().tiles.length, error: Array.from(document.querySelectorAll('#add-tile-form .field-error')).map((n) => n.textContent).join('|'), note: document.getElementById('tile-table-note').textContent }));
    if (refused.tiles !== 2) problems.push('table illisible : le formulaire a ajouté une tuile sur une table qu\'il ne lit pas (' + refused.tiles + ' tuiles)');
    if (!/Clients/.test(refused.error)) problems.push('table illisible : aucun message sous le champ « Table » : ' + JSON.stringify(refused));
    if (!/Clients/.test(refused.note)) problems.push('table illisible : la phrase sous le champ ne dit pas que la table est illisible : ' + JSON.stringify(refused));
    await frame.evaluate(() => { window.__gristStubFailTables = []; GristBI.closeTilePanel(false); });
    if (!problems.some((p) => /une tuile, sa table|table illisible/.test(p))) verified.push('une tuile, sa table : champ « Table » (trois tables, aucune interne), colonnes de Clients seules, badge, graphique des villes, filtres qui ne sortent pas de leur table (pastille, croix), modification, retour à la table de travail ; table illisible = badge ⚠, zéro ligne, aucun nouvel essai, formulaire refusé');
    }

    // 12. Lot 2 (suite) : le menu Filtre choisit la TABLE du filtre par des boutons (jamais une liste déroulante). Un VRAI clic sur « Clients » donne ses colonnes et
    // elles seules, le filtre posé porte `table`, ne touche que les visualisations de Clients, et le menu repart de la table de travail à chaque ouverture.
    {
    const restartMenu = async () => {
      await page.reload({ waitUntil: 'load' });
      frame = page.mainFrame();
      if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
      await frame.waitForFunction(
        () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts && GristBI.mainParts.S.linkSchema instanceof Map,
        null, { timeout: 25000 }
      );
      await frame.evaluate(() => { if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); });
    };
    const closeNotice = async () => {
      await frame.waitForSelector('#pp-dialog-modal', { state: 'visible', timeout: 8000 }).catch(() => {});
      await frame.click('#pp-dialog-modal button:has-text("Fermer")', { timeout: 3000 }).catch(() => frame.press('body', 'Escape').catch(() => {}));
      await frame.waitForFunction(() => { const d = document.getElementById('pp-dialog-modal'); return !d || d.hidden; }, null, { timeout: 4000 }).catch(() => {});
    };
    const menuState = () => frame.evaluate(() => ({
      field: !document.getElementById('filter-table-field').hidden,
      pills: Array.from(document.querySelectorAll('#filter-tables .filter-table-btn')).map((b) => b.dataset.table + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')),
      note: document.getElementById('filter-table-note').hidden ? '' : document.getElementById('filter-table-note').textContent,
      groups: Array.from(document.querySelectorAll('#filter-column-list .filter-column-group')).map((li) => li.textContent),
      columns: Array.from(document.querySelectorAll('#filter-column-list .filter-column-item')).map((b) => b.dataset.column),
      pending: document.querySelectorAll('#filter-column-list [data-pending]').length,
      empty: !document.getElementById('filter-column-empty').hidden,
      combobox: document.querySelectorAll('#filter-popover .combobox-list').length,
      form: !document.getElementById('advanced-filter-form').hidden,
      name: document.getElementById('filter-column-name').textContent,
      filterTable: GristBI.mainParts.S.filterTable
    }));
    // Ouvre le menu Filtre s'il est fermé (un second clic le refermerait).
    const openFilterMenu = async () => {
      if (await frame.evaluate(() => document.getElementById('filter-popover').hidden)) await frame.click('#filter-toggle');
      await frame.waitForFunction(() => !document.getElementById('filter-popover').hidden, null, { timeout: 5000 }).catch(() => {});
    };
    // Ferme puis rouvre le menu : c'est l'ouverture qui le remet sur son premier écran.
    const reopenFilterMenu = async () => {
      if (!(await frame.evaluate(() => document.getElementById('filter-popover').hidden))) await frame.click('#filter-toggle');
      await frame.waitForFunction(() => document.getElementById('filter-popover').hidden, null, { timeout: 5000 }).catch(() => {});
      await openFilterMenu();
    };

    await restartMenu();
    await frame.evaluate(() => {
      GristBI.store.addTile({ id: 'v1', type: 'bar', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.store.addTile({ id: 'c2', type: 'bar', dimension: 'Ville', measure: 'Nom', aggFn: 'count', table: 'Clients' });
      GristBI.store.addTile({ id: 'c3', type: 'bar', dimension: 'Segment', measure: 'Nom', aggFn: 'count', table: 'Clients' });
    });
    await frame.waitForFunction(() => Array.isArray(GristBI.store.getState().tableRows.Clients), null, { timeout: 8000 }).catch(() => {});
    await openFilterMenu();
    await frame.waitForFunction(() => !document.getElementById('filter-table-field').hidden && document.querySelectorAll('#filter-tables .filter-table-btn').length === 3, null, { timeout: 8000 }).catch(() => {});
    const m0 = await menuState();
    if (!m0.field || m0.pills.join() !== 'Ventes*,Clients,Personnes') problems.push('menu Filtre, tables : boutons « ' + m0.pills.join() + ' » (attendu Ventes*,Clients,Personnes, l\'ordre du document : trois tables, la table de travail choisie)');
    if (m0.note) problems.push('menu Filtre, tables : une phrase de table s\'affiche pour la table de travail : « ' + m0.note + ' »');
    if (m0.combobox) problems.push('menu Filtre, tables : une liste déroulante (' + m0.combobox + ') dans le menu Filtre');
    if (m0.groups.join('|') !== 'Ventes|Clients|Personnes') problems.push('menu Filtre, tables : la table de travail garde ses intitulés de tables liées (« ' + m0.groups.join(' | ') + ' »)');
    // Un VRAI clic sur le bouton « Clients ».
    await frame.click('#filter-tables [data-table="Clients"]');
    await frame.waitForFunction(() => GristBI.mainParts.S.filterTable === 'Clients' && document.querySelectorAll('#filter-column-list .filter-column-item').length === 3, null, { timeout: 8000 }).catch(() => {});
    const m1 = await menuState();
    if (m1.pills.join() !== 'Ventes,Clients*,Personnes') problems.push('menu Filtre, tables : après le clic les boutons sont « ' + m1.pills.join() + ' »');
    if (m1.columns.join() !== 'Nom,Ville,Segment') problems.push('menu Filtre, tables : colonnes de Clients « ' + m1.columns.join() + ' » au lieu de Nom,Ville,Segment');
    if (m1.pending || m1.groups.length) problems.push('menu Filtre, tables : une autre table n\'a pas de jointure ni d\'intitulé (' + m1.pending + ' à relier, ' + m1.groups.length + ' intitulé(s))');
    if (!/Clients/.test(m1.note)) problems.push('menu Filtre, tables : la phrase de la table ne la nomme pas : « ' + m1.note + ' »');
    // Un clic sur la colonne : l'étape 2 dit « Clients › Ville » et propose les villes de Clients (pas celles d'un autre jeu de lignes).
    await frame.click('#filter-column-list [data-column="Ville"]');
    const opened = await frame.waitForFunction(() => !document.getElementById('advanced-filter-form').hidden, null, { timeout: 5000 }).then(() => true, () => false);
    if (!opened) problems.push('menu Filtre, tables : le clic sur « Ville » n\'a pas ouvert le réglage du filtre');
    const step2 = await frame.evaluate(() => ({
      name: document.getElementById('filter-column-name').textContent,
      values: Array.from(document.querySelectorAll('#filter-value-list .filter-value-item')).map((b) => b.textContent).sort()
    }));
    if (step2.name !== 'Clients › Ville') problems.push('menu Filtre, tables : l\'étape 2 s\'intitule « ' + step2.name + ' » (attendu « Clients › Ville »)');
    if (step2.values.join() !== 'Lille,Lyon,Nantes') problems.push('menu Filtre, tables : valeurs proposées « ' + step2.values.join() + ' » au lieu des villes de Clients');
    await frame.click('#filter-value-list [data-value="Lyon"]');
    await frame.waitForFunction(() => GristBI.store.getState().advancedFilters.length === 1, null, { timeout: 5000 }).catch(() => {});
    await frame.waitForTimeout(300);
    const posed = await frame.evaluate(async () => {
      await GristBI.charts.whenSettled();
      const st = GristBI.store.getState();
      const rowsOf = (id) => GristBI.data.rowsForTile(st.tiles.find((tl) => tl.id === id), st).length;
      return {
        filters: st.advancedFilters.map((f) => f.column + ':' + f.type + ':' + (f.query || '') + (f.table ? '@' + f.table : '')),
        ventes: rowsOf('v1'), villes: rowsOf('c2'), segments: rowsOf('c3'),
        chip: document.getElementById('advanced-filter-badges').textContent.replace(/\s+/g, ' ').trim()
      };
    });
    if (posed.filters.join() !== 'Ville:contains:Lyon@Clients') problems.push('menu Filtre, tables : le filtre posé est « ' + posed.filters.join() + ' » (attendu un filtre « contient Lyon » de la table Clients)');
    if (posed.ventes !== 36) problems.push('menu Filtre, tables : un filtre de Clients touche les ventes (' + posed.ventes + ' lignes au lieu de 36)');
    if (posed.villes !== 2 || posed.segments !== 2) problems.push('menu Filtre, tables : le filtre ne retient pas 2 clients pour les deux visualisations de Clients (' + posed.villes + ' et ' + posed.segments + ')');
    if (!/Clients ›/.test(posed.chip)) problems.push('menu Filtre, tables : la pastille ne nomme pas la table : « ' + posed.chip + ' »');
    // Rouvert, le menu repart de la table de travail.
    await reopenFilterMenu();
    await frame.waitForFunction(() => GristBI.mainParts.S.filterTable === '' && document.querySelectorAll('#filter-tables .filter-table-btn').length === 3, null, { timeout: 5000 }).catch(() => {});
    const m3 = await menuState();
    if (m3.filterTable !== '' || m3.pills.join() !== 'Ventes*,Clients,Personnes' || m3.note || m3.form) problems.push('menu Filtre, tables : le menu rouvert garde le choix précédent : ' + JSON.stringify({ filterTable: m3.filterTable, pills: m3.pills, note: m3.note, form: m3.form }));
    // La croix de la pastille retire le filtre de Clients.
    await frame.evaluate(() => GristBI.store.clearAdvancedFilter('Ville', 'Clients'));
    if (await frame.evaluate(() => GristBI.store.getState().advancedFilters.length)) problems.push('menu Filtre, tables : le filtre de Clients n\'a pas été retiré par `clearAdvancedFilter(colonne, table)`');

    // 12b. Une table illisible : le bouton reste, la phrase le dit, aucune colonne n'est proposée, la table de travail revient à la réouverture.
    tolerated.push(/illisible pour une tuile/, /Table illisible|n'est pas lue/, /illisible \(menu Filtre\)/);
    await restartMenu();
    // Même raison qu'en 11b : l'accueil a déjà lu `Personnes` en silence, on vide cette mémoire une fois la table rendue illisible.
    await frame.evaluate(async () => { window.__gristStubFailTables = ['Personnes']; await GristBI.mainParts.reloadWorkingTable(); });
    await openFilterMenu();
    await frame.waitForFunction(() => document.querySelectorAll('#filter-tables .filter-table-btn').length === 3, null, { timeout: 8000 }).catch(() => {});
    await frame.click('#filter-tables [data-table="Personnes"]');
    await frame.waitForFunction(() => GristBI.store.getState().tableRows.Personnes === null, null, { timeout: 8000 }).catch(() => {});
    await closeNotice();
    const m4 = await menuState();
    if (m4.pills.join() !== 'Ventes,Clients,Personnes*') problems.push('menu Filtre, table illisible : boutons « ' + m4.pills.join() + ' »');
    if (m4.columns.length || m4.empty) problems.push('menu Filtre, table illisible : ' + m4.columns.length + ' colonne(s) proposée(s) et « aucune colonne ne correspond » ' + (m4.empty ? 'affiché' : 'masqué') + ' (attendu 0 colonne, la phrase de la table à la place)');
    if (!/Personnes/.test(m4.note)) problems.push('menu Filtre, table illisible : la phrase ne nomme pas la table : « ' + m4.note + ' »');
    await frame.evaluate(() => { window.__gristStubFailTables = []; });
    await reopenFilterMenu();
    await frame.waitForFunction(() => GristBI.mainParts.S.filterTable === '' && document.querySelectorAll('#filter-column-list .filter-column-item').length > 3, null, { timeout: 5000 }).catch(() => {});
    const m5 = await menuState();
    if (m5.filterTable !== '' || m5.pills.join() !== 'Ventes*,Clients,Personnes' || m5.columns.indexOf('Region') === -1 || m5.note) problems.push('menu Filtre, table illisible : la réouverture ne revient pas à la table de travail : ' + JSON.stringify({ filterTable: m5.filterTable, pills: m5.pills, note: m5.note, columns: m5.columns.length }));
    if (!problems.some((p) => /menu Filtre, (tables|table illisible)/.test(p))) verified.push('menu Filtre, table du filtre : boutons (jamais une liste déroulante), un clic donne les colonnes de Clients seules, « Clients › Ville », valeurs des villes de Clients, filtre « contient Lyon » de la table Clients qui ne touche que ses visualisations (ventes inchangées), pastille, réouverture sur la table de travail ; table illisible = phrase, aucune colonne, retour à la table de travail');
    }
  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 240));
  } finally {
    await context.close();
  }
  return { problems, verified, notes };
}

/**
 * Le relais S8 (consigne GFS 026) dans la vraie page, sous sa vraie politique, dans le cadre isolé : une page parente fait le faux GFS et
 * écoute. `hosted` = `?gfs=0` dans l'adresse du cadre. Rend ce que le parent a reçu du cadre ; l'appelant juge. Ce qui est provoqué : un
 * `fetch` et une image vers `http://exemple.test/…?secret=…`, que `connect-src` et `img-src` refusent (`https:` n'est ouvert que pour
 * `connect-src`, d'où `http:`) ; la requête ne sort jamais de la page, et l'adresse complète ne doit JAMAIS arriver au parent.
 */
async function relayScenario(browser, origin, { app, hosted, expectRelay }) {
  const problems = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((table) => { window.__gristStubPreseed = { Ventes: table }; }, salesTable());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') {
      route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    } else {
      problems.push('une requête vers ' + u.hostname + ' est sortie de la page : la politique devait la bloquer');
      route.abort();
    }
  });
  const page = await context.newPage();
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  let messages = [];
  try {
    await page.goto(origin + '/__host.html?app=' + encodeURIComponent(app) + (hosted ? '&gfs=0' : ''), { waitUntil: 'load' });
    const frame = await (await page.$('#app')).contentFrame();
    await frame.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.loader, null, { timeout: 25000 });
    const relayed = await page.waitForFunction(
      () => window.__messages.some((m) => m.data && m.data.nom === 'securite' && m.data.args && m.data.args.quoi === 'relais'),
      null, { timeout: expectRelay ? 15000 : 2500 }
    ).then(() => true, () => false);
    if (relayed !== expectRelay) problems.push('relais « actif » ' + (relayed ? 'reçu' : 'absent') + ', attendu ' + (expectRelay ? 'reçu' : 'absent'));
    await frame.evaluate(() => {
      fetch('http://exemple.test/x?secret=1').catch(() => {});
      const img = new Image();
      img.src = 'http://exemple.test/i.png?secret=2';
    });
    await page.waitForTimeout(expectRelay ? 1500 : 800);
    messages = await page.evaluate(() => window.__messages.filter((m) => m.fromApp).map((m) => m.data));
  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 240));
  } finally {
    await context.close();
  }
  return { problems, messages };
}

/**
 * La fenêtre commune de mise à jour des noms (consigne GFS 030) dans la vraie page, sous sa vraie politique, avec le vrai kit : un document aux
 * noms d'AVANT (`Nom`, `TypeRapport`, `DateModif`, `ModifiePar`) et un rapport enregistré. `mode` :
 *  - `owner`  : Grist répond 200 à `GET /webhooks` (la preuve du propriétaire) -> la fenêtre s'ouvre, on la joue (Mettre à jour, Continuer) ; ensuite les
 *               noms sont anglais, le rapport s'ouvre, une modification s'écrit sous les noms anglais ;
 *  - `guest`  : 403 -> aucune fenêtre, le document n'est pas touché, le rapport s'ouvre sur les anciens noms, une modification s'écrit sous les anciens noms
 *               et AUCUNE colonne anglaise n'apparaît ;
 *  - `hosted` : hébergé par un faux GFS (`?gfs=0`) qui ne dit pas le rôle -> aucune fenêtre, et AUCUN appel à `/webhooks` (jamais de jeton d'écriture dans GFS) ;
 *  - `hostedOwner` / `hostedGuest` (consigne 032, kit 0.32.0) : un faux GFS qui RÉPOND (`/__gfs.html`) et dit `role.proprietaire` vrai / faux : propriétaire prouvé = la
 *               fenêtre s'ouvre et renomme (avant la 0.32.0 le kit ne gardait pas `role` : elle ne s'ouvrait jamais dans GFS) ; faux = aucune fenêtre ; dans les deux cas
 *               AUCUN appel à `/webhooks`.
 * `framed` : dans un `<iframe sandbox="allow-scripts allow-downloads">`.
 */
async function namesScenario(browser, origin, { mode, framed }) {
  const problems = [];
  const verified = [];
  const notes = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((table) => {
    const report = { pages: [{ id: 'p1', name: 'Page', tiles: [{ id: 't1', type: 'bar', title: 'Montant par région', dimension: 'Region', measure: 'Montant', aggFn: 'sum' }] }], currentPageId: 'p1' };
    const config = ['TableId', 'ConfigJSON', 'Nom', 'TypeRapport', 'DateModif', 'ModifiePar'];
    const meta = { id: [1, 2], tableId: ['Ventes', 'BI_Dashboard_Config'] };
    const columns = { id: [], parentId: [], colId: [], type: [], widgetOptions: [] };
    const add = (parent, ids) => ids.forEach((colId) => { columns.id.push(columns.id.length + 1); columns.parentId.push(parent); columns.colId.push(colId); columns.type.push('Text'); columns.widgetOptions.push(''); });
    add(1, ['Region', 'Produit', 'Mois', 'Quantite', 'Montant']);
    add(2, config);
    window.__gristStubPreseed = {
      Ventes: table,
      BI_Dashboard_Config: { id: [1], TableId: ['Ventes'], ConfigJSON: [JSON.stringify(report)], Nom: ['Rapport d\'avant'], TypeRapport: ['rapport'], DateModif: [1700000000], ModifiePar: ['ancien@exemple.fr'] },
      _grist_Tables: meta, _grist_Tables_column: columns
    };
  }, salesTable());
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => { console.error('[CSP] ' + e.violatedDirective + ' bloqué : ' + (e.blockedURI || e.sample || '')); });
  });
  let probes = 0;
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  // La preuve du moteur de partage : 200 pour un propriétaire, 403 pour tout autre.
  await context.route('**/_stub/api/docs/stub/webhooks**', (route) => {
    probes++;
    route.fulfill({ status: mode === 'owner' ? 200 : 403, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: mode === 'owner' ? '{"webhooks":[]}' : '{"error":"No owner access"}' });
  });
  const page = await context.newPage();
  const hostedMode = mode === 'hosted' || mode === 'hostedOwner' || mode === 'hostedGuest';
  const opens = mode === 'owner' || mode === 'hostedOwner';
  const expected403 = (text) => mode === 'guest' && /webhooks|403/.test(text); // le navigateur journalise lui-même un 403 comme une erreur de console
  // Chromium (145 et au-delà) journalise « Permissions policy violation: focus-without-user-activation » quand la fenêtre du kit prend le focus SANS geste de la personne dans un cadre d'une
  // autre origine (le cadre isolé de Grist et de GFS) : la fenêtre s'ouvre et marche, seule la prise de focus automatique est refusée par le navigateur. Constaté sur `main` intact le 01/12/2026
  // (propriétaire, cadre isolé), donc pas lié à une modification de ce widget. Toléré ICI SEULEMENT, quand la fenêtre doit s'ouvrir, et dit comme remarque ; toute autre erreur reste un défaut.
  const focusPolicy = (text) => opens && /focus-without-user-activation/.test(text);
  page.on('console', (m) => {
    if (m.type() !== 'error' || expected403(m.text())) return;
    if (focusPolicy(m.text())) { notes.push('Chromium refuse la prise de focus automatique de la fenêtre du kit (focus-without-user-activation, cadre d\'une autre origine) : la fenêtre s\'ouvre et marche'); return; }
    problems.push('console : ' + m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400 && !(r.url().includes('/webhooks') && r.status() === 403)) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  try {
    const url = mode === 'hosted' ? '/__host.html?app=%2Findex.html&gfs=0' : hostedMode ? '/__gfs.html?role=' + (mode === 'hostedOwner' ? 'true' : 'false') : framed ? '/__frame.html' : '/index.html';
    await page.goto(origin + url, { waitUntil: 'load' });
    const frame = framed || hostedMode ? await (await page.waitForSelector('#app')).contentFrame() : page.mainFrame();
    const columnsNow = () => frame.evaluate(async () => Array.from(Object.keys(await grist.docApi.fetchTable('BI_Dashboard_Config'))).filter((k) => k !== 'id' && k !== 'manualSort'));
    const FRENCH = ['TableId', 'ConfigJSON', 'Nom', 'TypeRapport', 'DateModif', 'ModifiePar'];
    const ENGLISH = ['TableId', 'ConfigJSON', 'Name', 'ReportType', 'ModifiedAt', 'ModifiedBy'];
    const sameList = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    await frame.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.api && typeof window.grist === 'object', null, { timeout: 25000 });

    if (hostedMode && mode !== 'hosted') {
      // Le vrai kit (0.32.0) garde `role` : le widget le lit dans le contexte que le faux GFS a donné.
      const seen = await frame.evaluate(() => { const c = GristBI.mainParts.S.gfsLink && GristBI.mainParts.S.gfsLink.context && GristBI.mainParts.S.gfsLink.context(); return c && c.role ? c.role.proprietaire : 'absent'; });
      if (seen !== opens) problems.push('le rôle lu par le widget dans le contexte vaut ' + JSON.stringify(seen) + ', attendu ' + opens);
    }
    if (opens) {
      const modal = await frame.waitForSelector('#nu-modal', { state: 'visible', timeout: 25000 }).catch(() => null);
      if (!modal) { problems.push('propriétaire prouvé : la fenêtre de mise à jour des noms ne s\'est pas ouverte'); return { problems, verified }; }
      const text = await modal.innerText();
      if (!/quelques secondes/.test(text) || !/Mettre à jour/.test(text)) problems.push('la fenêtre ne dit pas « quelques secondes » / « Mettre à jour » : ' + text.slice(0, 200));
      const rowsBefore = await frame.evaluate(() => GristBI.store.getState().rows.length);
      if (rowsBefore) problems.push('le tableau de bord a lu une table avant la fin de la fenêtre (bloquante)');
      if (!sameList(await columnsNow(), FRENCH)) problems.push('les colonnes ont changé AVANT le clic : ' + JSON.stringify(await columnsNow()));
      await frame.click('#nu-modal button:has-text("Mettre à jour")');
      await frame.waitForSelector('#nu-modal :text("Terminé")', { timeout: 15000 });
      await frame.click('#nu-modal button:has-text("Continuer")');
      await frame.waitForSelector('#nu-modal', { state: 'detached', timeout: 5000 }).catch(() => problems.push('la fenêtre ne se ferme pas après « Continuer »'));
      verified.push('fenêtre ouverte (propriétaire prouvé par ' + (mode === 'owner' ? '200' : '`role.proprietaire` de GFS') + '), quatre colonnes renommées en un lot, « Terminé », fermée');
    } else {
      await frame.waitForTimeout(mode === 'hosted' ? 6500 : 1500); // hébergé : le faux GFS ne répond pas au contexte, le lien attend ses 5 secondes
    }

    await frame.waitForFunction(() => GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 30000 });
    if (await frame.$('#nu-modal')) problems.push(mode + ' : une fenêtre de mise à jour est ouverte alors qu\'elle ne devait pas l\'être');
    await frame.waitForFunction(() => GristBI.store.getState().tiles.some((t) => t.id === 't1'), null, { timeout: 15000 }).catch(() => problems.push('le rapport enregistré ne s\'est pas ouvert (tuile t1 absente)'));
    await frame.evaluate(async () => { await GristBI.charts.whenSettled(); });
    verified.push('rapport enregistré ouvert');

    // Une modification s'écrit sous les noms que le document a, sans jamais recréer l'autre jeu.
    await frame.evaluate(() => GristBI.store.updateTile('t1', { title: 'Montant par région (modifié)' }));
    // L'enregistrement est différé (600 ms) : on relit la table jusqu'à ce que la modification y soit, ou on le dit.
    let saved = false;
    for (let i = 0; i < 40 && !saved; i++) {
      await frame.waitForTimeout(250);
      saved = await frame.evaluate(async () => (await grist.docApi.fetchTable('BI_Dashboard_Config')).ConfigJSON[0].includes('(modifié)'));
    }
    if (!saved) problems.push('la modification n\'a pas été enregistrée');
    const after = await columnsNow();
    const expectedColumns = opens ? ENGLISH : FRENCH;
    if (!sameList(after, expectedColumns)) problems.push(mode + ' : colonnes ' + JSON.stringify(after) + ', attendu ' + JSON.stringify(expectedColumns));
    const row = await frame.evaluate(async () => { const t = await grist.docApi.fetchTable('BI_Dashboard_Config'); return { rows: t.id.length, name: t.Name ? t.Name[0] : t.Nom[0], type: t.ReportType ? t.ReportType[0] : t.TypeRapport[0], at: t.ModifiedAt ? t.ModifiedAt[0] : t.DateModif[0] }; });
    if (row.rows !== 1) problems.push(mode + ' : ' + row.rows + ' lignes de configuration, attendu 1 (aucune ligne perdue ni dupliquée)');
    if (row.name !== 'Rapport d\'avant' || row.type !== 'rapport') problems.push(mode + ' : nom ou type du rapport changé : ' + JSON.stringify(row));
    if (!(row.at > 1700000000)) problems.push(mode + ' : la date de modification n\'a pas été écrite : ' + row.at);
    verified.push(opens ? 'une modification s\'écrit sous Name/ModifiedAt, nom et type du rapport intacts' : 'une modification s\'écrit sous les anciens noms, aucune colonne anglaise');
    if (hostedMode && probes) problems.push('hébergé : ' + probes + ' appel(s) à /webhooks — dans GFS, jamais de jeton d\'écriture');
    if (mode === 'owner' && probes !== 1) problems.push('propriétaire : ' + probes + ' appel(s) à /webhooks, attendu 1');
    if (mode === 'guest' && probes !== 1) problems.push('autre personne : ' + probes + ' appel(s) à /webhooks, attendu 1');
  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 240));
  } finally {
    await context.close();
  }
  return { problems, verified, notes };
}

/**
 * Un document à trois tables (`Alpha`, `Beta`, `Gamma`, dans cet ordre) dont `reports` = [[table, date de modification]] ont un rapport enregistré dans
 * BI_Dashboard_Config (noms anglais, rien à renommer) : chaque rapport porte une tuile `t_<table>`, ce qui dit lequel s'est ouvert.
 */
function startFixture(reports) {
  const meta = { id: [1, 2, 3, 4], tableId: ['Alpha', 'Beta', 'Gamma', 'BI_Dashboard_Config'] };
  const columns = { id: [], parentId: [], colId: [], type: [], widgetOptions: [] };
  const add = (parent, ids) => ids.forEach((colId) => { columns.id.push(columns.id.length + 1); columns.parentId.push(parent); columns.colId.push(colId); columns.type.push('Text'); columns.widgetOptions.push(''); });
  [1, 2, 3].forEach((parent) => add(parent, ['Region', 'Produit', 'Mois', 'Quantite', 'Montant']));
  add(4, ['TableId', 'ConfigJSON', 'Name', 'ReportType', 'ModifiedAt', 'ModifiedBy']);
  const config = { id: [], TableId: [], ConfigJSON: [], Name: [], ReportType: [], ModifiedAt: [], ModifiedBy: [] };
  reports.forEach(([table, at], i) => {
    const report = { pages: [{ id: 'p_' + table, name: 'Page ' + table, tiles: [{ id: 't_' + table, type: 'bar', title: 'Montant par région ' + table, dimension: 'Region', measure: 'Montant', aggFn: 'sum' }] }], currentPageId: 'p_' + table };
    config.id.push(i + 1); config.TableId.push(table); config.ConfigJSON.push(JSON.stringify(report)); config.Name.push('Rapport ' + table);
    config.ReportType.push('rapport'); config.ModifiedAt.push(at); config.ModifiedBy.push('');
  });
  return { Alpha: salesTable(), Beta: salesTable(), Gamma: salesTable(), BI_Dashboard_Config: config, _grist_Tables: meta, _grist_Tables_column: columns };
}

/**
 * La table de départ (26/11/2026, retour d'un utilisateur : « je suis obligé de changer de table pour accéder aux tableaux de bord
 * pertinents ») dans la vraie page : le widget s'ouvre sur la dernière table ouverte, sinon sur celle du rapport enregistré le plus récemment,
 * sinon sur la 1re. Le document : Alpha (aucun rapport), Beta (rapport de 2023), Gamma (rapport de 2024, le plus récent).
 *  - `direct` : (1) rien en mémoire -> Gamma (rapport le plus récent, sa tuile est là) ; (2) choisir Alpha dans le sélecteur de la barre (vrais gestes),
 *    la table est mémorisée, une page rechargée s'ouvre sur Alpha ; (3) une mémoire d'une table inconnue du document est ignorée -> Gamma ;
 *  - `framed` : dans un `<iframe sandbox="allow-scripts allow-downloads">` (cadre de Grist et de GFS) où `localStorage` LÈVE : aucune erreur, le rapport
 *    le plus récent prend le relais, avant comme après un changement de table ;
 *  - `empty` : aucun rapport enregistré, aucune mémoire -> la 1re table, comme avant ce réglage.
 */
async function startScenario(browser, origin, { mode }) {
  const problems = [];
  const verified = [];
  const reports = mode === 'empty' ? [] : [['Beta', 1700000000], ['Gamma', 1750000000]];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, startFixture(reports));
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  const frameOf = async () => (mode === 'framed' ? (await (await page.waitForSelector('#app')).contentFrame()) : page.mainFrame());
  // La table ouverte : le sélecteur de la barre, une fois le rapport chargé et les lignes là ; les tuiles dites par leur id.
  const opened = async (frame) => {
    await frame.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.store && GristBI.store.getState().rows.length > 0
      && document.getElementById('table-select').value !== '', null, { timeout: 30000 });
    await frame.waitForTimeout(400); // le rapport de la table est posé juste avant les lignes : on laisse le rendu se stabiliser
    return frame.evaluate(() => ({ table: document.getElementById('table-select').value, tiles: GristBI.store.getState().tiles.map((t) => t.id) }));
  };
  const expectOpened = (got, table, label) => {
    if (got.table !== table) problems.push(label + ' : table ouverte « ' + got.table + ' », attendu « ' + table + ' »');
    const wantTiles = reports.some(([t]) => t === table) ? ['t_' + table] : [];
    if (JSON.stringify(got.tiles) !== JSON.stringify(wantTiles)) problems.push(label + ' : tuiles ' + JSON.stringify(got.tiles) + ', attendu ' + JSON.stringify(wantTiles) + ' (le rapport de cette table)');
  };
  // Choisir une autre table comme une personne : menu Données, champ « Table de travail », frappe, Entrée.
  const pickTable = async (frame, name) => {
    await frame.click('#data-pill');
    await frame.click('#table-select');
    await frame.fill('#table-select', name);
    await frame.press('#table-select', 'Enter');
    await frame.waitForFunction((n) => document.getElementById('table-select').value === n && GristBI.store.getState().rows.length > 0, name, { timeout: 15000 });
    await frame.waitForTimeout(600);
  };
  const memory = (frame) => frame.evaluate(() => { try { return localStorage.getItem('gristbi_last_table'); } catch (e) { return 'LÈVE'; } });
  try {
    await page.goto(origin + (mode === 'framed' ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = await frameOf();
    if (mode === 'empty') {
      expectOpened(await opened(frame), 'Alpha', 'sans rapport ni mémoire');
      verified.push('aucun rapport, aucune mémoire : la 1re table (Alpha), comme avant');
    } else if (mode === 'direct') {
      expectOpened(await opened(frame), 'Gamma', 'rien en mémoire');
      verified.push('rien en mémoire : Gamma, la table du rapport enregistré le plus récemment (sa tuile est là)');
      await pickTable(frame, 'Alpha');
      expectOpened(await opened(frame), 'Alpha', 'après le choix de la table');
      const kept = await memory(frame);
      if (kept !== 'Alpha') problems.push('la table choisie n\'est pas mémorisée : gristbi_last_table = ' + JSON.stringify(kept));
      await page.reload({ waitUntil: 'load' });
      frame = await frameOf();
      expectOpened(await opened(frame), 'Alpha', 'page rechargée après le choix d\'Alpha');
      verified.push('Alpha choisie dans le sélecteur, mémorisée ; la page rechargée s\'ouvre sur Alpha (pas sur Gamma, malgré son rapport plus récent)');
      await frame.evaluate(() => localStorage.setItem('gristbi_last_table', 'Zèbre'));
      await page.reload({ waitUntil: 'load' });
      frame = await frameOf();
      expectOpened(await opened(frame), 'Gamma', 'mémoire d\'une table inconnue du document');
      verified.push('une mémoire d\'une table inconnue de ce document est ignorée (retour au rapport le plus récent)');
    } else {
      const throws = await frame.evaluate(() => { try { localStorage.getItem('x'); return false; } catch (e) { return true; } });
      if (!throws) problems.push('le cadre isolé laisse lire localStorage : l\'essai ne prouve plus rien sur le repli');
      expectOpened(await opened(frame), 'Gamma', 'cadre isolé, rien en mémoire');
      await pickTable(frame, 'Alpha');
      expectOpened(await opened(frame), 'Alpha', 'cadre isolé, après le choix de la table');
      await page.reload({ waitUntil: 'load' });
      frame = await frameOf();
      expectOpened(await opened(frame), 'Gamma', 'cadre isolé, page rechargée (aucune mémoire possible)');
      verified.push('localStorage lève dans le cadre : aucune erreur, Gamma (rapport le plus récent) avant comme après le choix d\'Alpha');
    }
  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 240));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * La table de configuration ne naît qu'au premier geste (consigne GFS 033, 01/12/2026) : un document qui n'a que ses tables à lui, le widget ouvert, le rapport chargé, rien
 * d'autre — `BI_Dashboard_Config` n'existe pas, n'a reçu aucune écriture et n'a pas même été lue. Rouvrir le widget n'y change rien. Un VRAI geste (un style choisi dans les Réglages,
 * un clic sur sa carte) la fait naître UNE fois, avec UNE ligne, une fraction de seconde plus tard.
 */
async function birthScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((table) => { window.__gristStubPreseed = { Ventes: table }; }, salesTable());
  // Chaque écriture que le widget envoie à Grist, notée dans la page (le faux `grist` est posé après ce script : on garde l'objet au moment où il arrive).
  await context.addInitScript(() => {
    let g;
    Object.defineProperty(window, 'grist', {
      configurable: true,
      get() { return g; },
      set(value) {
        g = value;
        if (value && value.docApi && !value.docApi.__noted) {
          const original = value.docApi.applyUserActions.bind(value.docApi);
          value.docApi.applyUserActions = (actions) => {
            (window.__acts = window.__acts || []).push(actions.map((a) => a[0] + ':' + a[1]));
            return original(actions);
          };
          value.docApi.__noted = true;
        }
      }
    });
  });
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') { if (/GristBI/.test(m.text()) && !/ambiance|lien GFS|kit/.test(m.text())) problems.push('console (' + m.type() + ') : ' + m.text().slice(0, 240)); else if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); } });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  const frameOf = async () => (framed ? (await (await page.waitForSelector('#app')).contentFrame()) : page.mainFrame());
  const ready = (frame) => frame.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.store && GristBI.store.getState().rows.length > 0
    && GristBI.mainParts && GristBI.mainParts.S.dashboardReady && document.getElementById('table-select').value === 'Ventes', null, { timeout: 40000 });
  // Ce que la page a envoyé / lu / listé touchant BI_Dashboard_Config.
  const seen = (frame) => frame.evaluate(async () => ({
    writes: (window.__acts || []).filter((a) => a.some((x) => /:BI_Dashboard_Config$/.test(x))),
    tables: await grist.docApi.listTables(),
    reads: (window.__gristStubFetches || {}).BI_Dashboard_Config || 0
  }));
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = await frameOf();
    await ready(frame);
    await frame.waitForTimeout(2500); // bien plus que l'écriture différée de 600 ms : si une sauvegarde partait à l'ouverture, elle serait déjà là
    let now = await seen(frame);
    if (now.tables.indexOf('BI_Dashboard_Config') !== -1) problems.push('ouvert, rien fait : BI_Dashboard_Config existe déjà (tables : ' + now.tables.join(', ') + ')');
    if (now.writes.length) problems.push('ouvert, rien fait : écritures sur BI_Dashboard_Config : ' + JSON.stringify(now.writes));
    if (now.reads) problems.push('ouvert, rien fait : BI_Dashboard_Config lue ' + now.reads + ' fois alors qu\'elle n\'existe pas');
    const vierge = await frame.evaluate(() => ({ pages: GristBI.store.getState().pages.length, tiles: GristBI.store.getState().tiles.length }));
    if (vierge.pages !== 1 || vierge.tiles !== 0) problems.push('sans rapport enregistré, le tableau de bord devrait être vierge (1 onglet, 0 tuile) : ' + JSON.stringify(vierge));
    verified.push('ouvert sur une table de la personne, rien fait : BI_Dashboard_Config n\'existe pas, n\'a reçu aucune écriture et n\'a pas été lue ; tableau de bord vierge');

    await page.reload({ waitUntil: 'load' });
    frame = await frameOf();
    await ready(frame);
    await frame.waitForTimeout(1500);
    now = await seen(frame);
    if (now.tables.indexOf('BI_Dashboard_Config') !== -1 || now.writes.length) problems.push('rouvert, rien fait : la table de configuration est née (' + JSON.stringify(now) + ')');
    verified.push('rouvert, toujours rien fait : toujours pas de table de configuration');

    // Un VRAI geste : le menu Réglages, un style choisi par un clic sur sa carte (le rapport change, donc s'enregistre).
    await frame.click('#open-settings');
    await unfoldSetting(frame, 'style');
    await frame.waitForSelector('label.style-option[data-style-id="editorial"]', { state: 'visible', timeout: 8000 });
    const beforeGesture = await seen(frame);
    if (beforeGesture.writes.length) problems.push('un menu ouvert n\'est pas un geste : écritures sur BI_Dashboard_Config : ' + JSON.stringify(beforeGesture.writes));
    await frame.click('label.style-option[data-style-id="editorial"]');
    let born = null;
    for (let i = 0; i < 30 && !born; i++) {
      await frame.waitForTimeout(250);
      const s = await seen(frame);
      if (s.tables.indexOf('BI_Dashboard_Config') !== -1) born = s;
    }
    if (!born) problems.push('un style choisi : la table de configuration n\'est pas née dans les 7 secondes');
    else {
      await frame.waitForTimeout(1200); // laisse passer une éventuelle seconde écriture
      const after = await seen(frame);
      const adds = after.writes.filter((a) => a.indexOf('AddTable:BI_Dashboard_Config') !== -1);
      if (adds.length !== 1) problems.push('la table doit naître UNE fois, AddTable vu ' + adds.length + ' fois : ' + JSON.stringify(after.writes));
      const rows = await frame.evaluate(async () => { const t = await grist.docApi.fetchTable('BI_Dashboard_Config'); return { n: t.id.length, table: t.TableId[0], style: /"style":"editorial"/.test(t.ConfigJSON[0] || ''), cols: Object.keys(t).filter((k) => k !== 'id' && k !== 'manualSort').sort() }; });
      if (rows.n !== 1 || rows.table !== 'Ventes' || !rows.style) problems.push('la ligne du rapport devrait être unique, sur Ventes, avec le style choisi : ' + JSON.stringify(rows));
      if (rows.cols.join() !== 'ConfigJSON,ModifiedAt,ModifiedBy,Name,ReportType,TableId') problems.push('colonnes de la table née : ' + rows.cols.join());
      verified.push('un style choisi dans les Réglages (vrai clic) : la table naît UNE fois, avec UNE ligne (Ventes, style enregistré) et ses six colonnes anglaises');
    }
  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 240));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * Toujours enregistré (règle 16 du guide des apps de GFS, consigne GFS 036, 10/12/2026) dans la vraie page, sous sa politique, avec de VRAIS clics, face à un faux Grist dont les écritures de
 * BI_Dashboard_Config sont lentes ou refusées (`dev-tests/grist-stub.js`) :
 *  1. un rapport VIERGE (« Nouveau ») dont la première écriture est lente : deux gestes faits pendant qu'elle court n'ajoutent AUCUNE ligne (une seule ligne, jamais deux écritures à la
 *     fois, la dernière valeur écrite sur la ligne de départ) — avant, chaque geste fait pendant l'écriture créait sa propre ligne ;
 *  2. une écriture refusée : le bandeau « non enregistré » le dit, elle est réessayée (1 s puis 3 s), un geste fait pendant le refus remplace l'écriture refusée (jamais l'ancien état écrit
 *     après), le bandeau disparaît quand ça passe ;
 *  3. la fermeture (GFS remplace l'app) : tout est écrit d'abord ; si Grist refuse encore, la personne choisit Rester / Abandonner.
 */
async function savedScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const refusalLogs = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, startFixture([['Alpha', 1700000000]]));
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => {
    if (m.type() !== 'error' && m.type() !== 'warning') return;
    if (/échec de sauvegarde de la config/.test(m.text())) { refusalLogs.push(m.text().slice(0, 160)); return; } // les refus voulus de ce scénario sont dits en console, comme le fait le widget
    if (/Failed to load resource/.test(m.text())) return;
    if (/GristBI/.test(m.text()) && !/ambiance|lien GFS|kit/.test(m.text())) problems.push('console (' + m.type() + ') : ' + m.text().slice(0, 240));
    else if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  const frameOf = async () => (framed ? (await (await page.waitForSelector('#app')).contentFrame()) : page.mainFrame());
  const ready = (frame) => frame.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.store && GristBI.store.getState().rows.length > 0
    && GristBI.mainParts && GristBI.mainParts.S.dashboardReady && document.getElementById('table-select').value === 'Alpha', null, { timeout: 40000 });
  const rowsOf = (frame) => frame.evaluate(async () => {
    const t = await grist.docApi.fetchTable('BI_Dashboard_Config');
    return t.id.map((id, i) => ({ id, table: t.TableId[i], style: (/"style":"([a-z-]+)"/.exec(t.ConfigJSON[i] || '') || [, 'standard'])[1] }));
  });
  const writesOf = (frame) => frame.evaluate(() => ({ writes: (window.__gristStubConfigWrites || []).map((w) => ({ kind: w.kind, start: w.start, end: w.end, refused: w.refused, style: w.style })), concurrentMax: window.__gristStubConfigConcurrentMax || 0 }));
  const pickStyle = async (frame, id) => {
    if (await frame.evaluate(() => document.getElementById('settings-modal').hidden)) await frame.click('#open-settings'); // la fenêtre des Réglages reste ouverte d'un geste à l'autre
    await unfoldSetting(frame, 'style');
    await frame.waitForSelector('label.style-option[data-style-id="' + id + '"]', { state: 'visible', timeout: 8000 });
    await frame.click('label.style-option[data-style-id="' + id + '"]');
  };
  const closeSettings = async (frame) => { await frame.evaluate(() => { const b = document.getElementById('settings-close'); if (b) b.click(); }); };
  const bannerVisible = (frame) => frame.evaluate(() => { const b = document.getElementById('save-error-warning'); return Boolean(b) && !b.hidden && b.getClientRects().length > 0; });
  const waitFor = async (frame, label, test, ms) => {
    const end = Date.now() + ms;
    for (;;) {
      const got = await test();
      if (got) return got;
      if (Date.now() > end) { problems.push(label + ' : pas atteint dans les ' + Math.round(ms / 1000) + ' s'); return null; }
      await frame.waitForTimeout(150);
    }
  };
  const open = async (init) => {
    await page.addInitScript(init);
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    const frame = await frameOf();
    await ready(frame);
    return frame;
  };
  try {
    // --- 1. Un rapport vierge, première écriture lente : deux gestes pendant qu'elle court
    let frame = await open(() => { window.__gristStubWriteDelayMs = 1500; });
    const before = await rowsOf(frame);
    await frame.evaluate(() => GristBI.mainParts.openBlankReport());
    await frame.waitForTimeout(400);
    await pickStyle(frame, 'editorial'); // geste 1 : le rapport vierge s'écrit tout de suite (écriture lente : 1,5 s)
    await frame.waitForTimeout(800); // plus que le délai de 600 ms d'avant : l'ancienne minuterie aurait lancé une 2e écriture PENDANT la première
    await pickStyle(frame, 'fluid'); // geste 2, pendant l'écriture
    await frame.waitForTimeout(800);
    await pickStyle(frame, 'glass'); // geste 3 : l'ancien code avait alors lancé la 2e écriture, portant encore le jeton « rapport vierge » (une ligne de plus)
    const first = await waitFor(frame, 'rapport vierge : la dernière valeur écrite', async () => (await rowsOf(frame)).some((r) => r.style === 'glass') && (await writesOf(frame)).writes.every((w) => w.end), 15000);
    await frame.waitForTimeout(1800); // une éventuelle écriture de trop aurait eu le temps de partir
    const rows1 = await rowsOf(frame);
    const log1 = await writesOf(frame);
    const added = rows1.filter((r) => !before.some((b) => b.id === r.id));
    if (!first) problems.push('rapport vierge : états des lignes à la fin : ' + JSON.stringify(rows1));
    if (added.length !== 1) problems.push('rapport vierge : UNE ligne de plus attendue, ' + added.length + ' : ' + JSON.stringify(rows1));
    else if (added[0].style !== 'glass' || added[0].table !== 'Alpha') problems.push('rapport vierge : la ligne devrait porter le dernier réglage (glass, Alpha) : ' + JSON.stringify(added[0]));
    if (rows1.length !== before.length + 1) problems.push('rapport vierge : ' + before.length + ' ligne(s) avant, ' + rows1.length + ' après (une de plus attendue)');
    if (log1.concurrentMax !== 1) problems.push('jamais deux écritures à la fois : ' + log1.concurrentMax + ' en même temps');
    const adds1 = log1.writes.filter((w) => w.kind === 'AddRecord').length;
    if (adds1 !== 1) problems.push('rapport vierge : AddRecord vu ' + adds1 + ' fois (une seule attendue), écritures : ' + JSON.stringify(log1.writes.map((w) => w.kind + ':' + w.style)));
    if (log1.writes.length < 2) problems.push('rapport vierge : les gestes faits pendant la première écriture auraient dû partir ensuite (' + log1.writes.length + ' écriture(s))');
    for (let i = 1; i < log1.writes.length; i++) if (log1.writes[i].start < log1.writes[i - 1].end) problems.push('rapport vierge : l\'écriture ' + i + ' a commencé avant la fin de la précédente');
    if (log1.writes[0] && log1.writes[0].style !== 'editorial') problems.push('rapport vierge : la première écriture part tout de suite avec le premier geste (editorial) : ' + log1.writes[0].style);
    verified.push('rapport vierge, première écriture lente (1,5 s) : trois vrais gestes en 1,6 s = UNE ligne de plus, jamais deux écritures à la fois (' + log1.writes.length + ' écritures, AddRecord ' + adds1 + ' fois), la dernière valeur (glass) sur la ligne de départ');
    await closeSettings(frame);
    await page.close().catch(() => {});

    // --- 2. Une écriture refusée : dite, réessayée, jamais perdue ; un geste fait pendant le refus remplace l'écriture refusée
    const page2 = await context.newPage();
    page2.on('console', (m) => { if (/échec de sauvegarde de la config/.test(m.text())) refusalLogs.push(m.text().slice(0, 160)); else if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push('console : ' + m.text().slice(0, 240)); });
    page2.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
    await page2.addInitScript(() => { window.__gristStubRefuseConfigWrites = 2; });
    await page2.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    frame = framed ? (await (await page2.waitForSelector('#app')).contentFrame()) : page2.mainFrame();
    await ready(frame);
    if (await bannerVisible(frame)) problems.push('refus : le bandeau « non enregistré » est visible avant tout geste');
    await pickStyle(frame, 'editorial');
    const banner = await waitFor(frame, 'refus : le bandeau « non enregistré » apparaît', () => bannerVisible(frame), 5000);
    if (banner) {
      const shown = await frame.evaluate(() => { const b = document.getElementById('save-error-warning'); return { text: b.textContent.replace(/\s+/g, ' ').trim(), expected: GristBI.i18n.t('save.error.banner'), role: b.getAttribute('role') }; });
      if (!shown.text || shown.text.indexOf(shown.expected.slice(0, 20)) === -1) problems.push('refus : le texte du bandeau est « ' + shown.text + ' », attendu « ' + shown.expected + ' »');
      if (shown.role !== 'status') problems.push('refus : le bandeau devrait être annoncé (role="status")');
      await pickStyle(frame, 'fluid'); // un geste fait pendant le refus : c'est LUI qui part au nouvel essai, jamais l'ancien (editorial)
    }
    const passed = await waitFor(frame, 'refus : l\'écriture finit par passer (nouveaux essais à 1 s puis 3 s)', async () => !(await bannerVisible(frame)) && (await rowsOf(frame)).some((r) => r.style === 'fluid'), 15000);
    await frame.waitForTimeout(1200);
    const rows2 = await rowsOf(frame);
    const log2 = await writesOf(frame);
    if (passed) {
      const alpha = rows2.filter((r) => r.table === 'Alpha');
      if (rows2.length !== 1 || alpha.length !== 1 || alpha[0].style !== 'fluid') problems.push('refus : une seule ligne (Alpha), avec le dernier réglage (fluid) : ' + JSON.stringify(rows2));
      const refused = log2.writes.filter((w) => w.refused);
      const accepted = log2.writes.filter((w) => !w.refused);
      if (refused.length !== 2) problems.push('refus : deux écritures refusées attendues, ' + refused.length + ' : ' + JSON.stringify(log2.writes));
      if (accepted.length !== 1 || (accepted[0] && accepted[0].style !== 'fluid')) problems.push('refus : une seule écriture acceptée, avec le dernier réglage (fluid), jamais l\'ancien (editorial) : ' + JSON.stringify(accepted));
      if (log2.writes.length >= 3) {
        const gap1 = log2.writes[1].start - log2.writes[0].end;
        const gap2 = log2.writes[2].start - log2.writes[1].end;
        if (gap1 < 850 || gap1 > 2500) problems.push('refus : le 2e essai devrait partir ~1 s après le refus, ' + gap1 + ' ms');
        if (gap2 < 2700 || gap2 > 6000) problems.push('refus : le 3e essai devrait partir ~3 s après le refus, ' + gap2 + ' ms');
      }
      if (log2.concurrentMax !== 1) problems.push('refus : jamais deux écritures à la fois : ' + log2.concurrentMax);
      if (refusalLogs.length < 2) problems.push('refus : chaque refus est dit en console (' + refusalLogs.length + ')');
    }
    verified.push('écriture refusée deux fois : bandeau « non enregistré » (role=status) dit puis retiré, nouveaux essais à ~1 s puis ~3 s, le geste fait pendant le refus remplace l\'écriture refusée (jamais l\'ancien réglage écrit), une seule ligne');
    await closeSettings(frame);
    await page2.close().catch(() => {});

    // --- 3. La fermeture : tout est écrit d'abord ; si Grist refuse encore, Rester / Abandonner
    const page3 = await context.newPage();
    page3.on('console', (m) => { if (/échec de sauvegarde de la config/.test(m.text())) refusalLogs.push(m.text().slice(0, 160)); else if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) problems.push('console : ' + m.text().slice(0, 240)); });
    page3.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
    await page3.addInitScript(() => { window.__gristStubRefuseConfigWrites = true; });
    await page3.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    frame = framed ? (await (await page3.waitForSelector('#app')).contentFrame()) : page3.mainFrame();
    await ready(frame);
    await pickStyle(frame, 'editorial');
    await waitFor(frame, 'fermeture : le bandeau apparaît', () => bannerVisible(frame), 5000);
    const stay = await frame.evaluate(() => { window.__closeAnswer = 'attente'; GristBI.mainParts.closeAfterFlush().then((v) => { window.__closeAnswer = v; }); return true; });
    // Depuis le kit 0.55.0 (consigne GFS 051) le bouton d'une confirmation `danger: true` (« Abandonner ») n'est plus `pp-modal-primary` : il porte `pp-modal-confirm-danger`.
    const stayButton = await frame.waitForSelector('button.pp-modal-confirm-danger', { state: 'visible', timeout: 6000 }).catch(() => null);
    if (!stayButton) problems.push('fermeture : Grist refuse encore, la question n\'est pas posée');
    else {
      const labels = await frame.evaluate(() => ({ buttons: Array.from(document.querySelectorAll('.pp-modal-actions button')).map((b) => b.textContent.trim()), expect: [GristBI.i18n.t('save.close.stay'), GristBI.i18n.t('save.close.abandon')], title: (document.querySelector('.pp-modal-box') || {}).textContent || '' }));
      if (labels.buttons.indexOf(labels.expect[0]) === -1 || labels.buttons.indexOf(labels.expect[1]) === -1) problems.push('fermeture : boutons attendus ' + JSON.stringify(labels.expect) + ', vus ' + JSON.stringify(labels.buttons));
      await frame.evaluate((stayLabel) => { const b = Array.from(document.querySelectorAll('.pp-modal-actions button')).find((x) => x.textContent.trim() === stayLabel); b.click(); }, labels.expect[0]);
      const answer = await waitFor(frame, 'fermeture : « Rester » répond', async () => (await frame.evaluate(() => window.__closeAnswer)) !== 'attente', 4000);
      const stayed = await frame.evaluate(() => window.__closeAnswer);
      if (answer && stayed !== false) problems.push('fermeture : « Rester » devrait garder l\'app (faux), reçu ' + JSON.stringify(stayed));
      if (!(await bannerVisible(frame))) problems.push('fermeture : après « Rester » le bandeau « non enregistré » doit rester');
      await frame.evaluate(() => { window.__closeAnswer = 'attente'; GristBI.mainParts.closeAfterFlush().then((v) => { window.__closeAnswer = v; }); });
      await frame.waitForSelector('.pp-modal-actions button', { state: 'visible', timeout: 6000 });
      await frame.evaluate((abandonLabel) => { const b = Array.from(document.querySelectorAll('.pp-modal-actions button')).find((x) => x.textContent.trim() === abandonLabel); b.click(); }, labels.expect[1]);
      await waitFor(frame, 'fermeture : « Abandonner » répond', async () => (await frame.evaluate(() => window.__closeAnswer)) !== 'attente', 4000);
      const left = await frame.evaluate(() => window.__closeAnswer);
      if (left !== true) problems.push('fermeture : « Abandonner » devrait laisser partir l\'app (vrai), reçu ' + JSON.stringify(left));
    }
    void stay;
    // Quand Grist accepte, la fermeture écrit d'abord et part sans rien demander
    await frame.evaluate(() => { window.__gristStubRefuseConfigWrites = 0; });
    await waitFor(frame, 'fermeture : l\'écriture en attente passe quand Grist accepte', async () => !(await bannerVisible(frame)), 40000);
    await pickStyle(frame, 'fluid');
    const closed = await frame.evaluate(async () => { const t0 = Date.now(); const v = await GristBI.mainParts.closeAfterFlush(); const rows = await grist.docApi.fetchTable('BI_Dashboard_Config'); return { v, ms: Date.now() - t0, dialog: Array.from(document.querySelectorAll('.pp-modal-actions button')).some((b) => b.getClientRects().length > 0), styles: rows.ConfigJSON.map((j) => (/"style":"([a-z-]+)"/.exec(j || '') || [, 'standard'])[1]) }; });
    if (closed.v !== true) problems.push('fermeture sans refus : l\'app devrait pouvoir partir (vrai), reçu ' + JSON.stringify(closed.v));
    if (closed.dialog) problems.push('fermeture sans refus : aucune question attendue');
    if (closed.ms > 550) problems.push('fermeture sans refus : écrit tout de suite, pas après le délai de 600 ms (' + closed.ms + ' ms)');
    if (closed.styles.indexOf('fluid') === -1) problems.push('fermeture sans refus : le dernier geste (fluid) n\'est pas écrit à la fermeture : ' + JSON.stringify(closed.styles));
    verified.push('fermeture : Grist refuse encore = la question Rester / Abandonner (Rester garde l\'app et le bandeau, Abandonner la laisse partir) ; Grist accepte = écrit d\'abord (' + closed.ms + ' ms), part sans question');
    await closeSettings(frame);
  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 300));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/** Le document du lot 3 (suggestions sur tout le document) : `Ventes` (36 lignes) et `Activite` (60 lignes : équipe, statut, durée, coût), avec les types Grist de leurs colonnes. */
function suggestFixture() {
  const activite = { id: [], Equipe: [], Statut: [], Duree_h: [], Cout: [] };
  const equipes = ['Alpha', 'Beta', 'Gamma', 'Delta'];
  const statuts = ['Terminé', 'En cours', 'À faire'];
  for (let i = 1; i <= 60; i++) {
    activite.id.push(i);
    activite.Equipe.push(equipes[i % 4]);
    activite.Statut.push(statuts[(i * 7) % 3]);
    activite.Duree_h.push(1 + ((i * 13) % 17) + (i % 4) * 3);
    activite.Cout.push(100 + ((i * 37) % 400) + (i % 4) * 150);
  }
  const meta = { id: [1, 2], tableId: ['Ventes', 'Activite'] };
  const columns = { id: [], parentId: [], colId: [], type: [], widgetOptions: [] };
  const add = (parent, list) => list.forEach(([colId, type]) => { columns.id.push(columns.id.length + 1); columns.parentId.push(parent); columns.colId.push(colId); columns.type.push(type); columns.widgetOptions.push(''); });
  add(1, [['Region', 'Text'], ['Produit', 'Text'], ['Mois', 'Text'], ['Quantite', 'Numeric'], ['Montant', 'Numeric']]);
  add(2, [['Equipe', 'Text'], ['Statut', 'Text'], ['Duree_h', 'Numeric'], ['Cout', 'Numeric']]);
  return { Ventes: salesTable(), Activite: activite, _grist_Tables: meta, _grist_Tables_column: columns };
}

/**
 * Les suggestions sur TOUT le document (lot 3A, 26/11/2026) dans la vraie page, sous sa politique, avec de VRAIS gestes. Le document : `Ventes` (table de
 * travail) et `Activite`. Les questions de `Ventes` sont d'abord épuisées par des tuiles (la boucle d'extinction de `js/advice-complete.js`), de sorte que
 * toute proposition affichée vienne d'une AUTRE table :
 *  - « Pour compléter » propose des tuiles d'`Activite`, chacune dit sa table (carte et bouton), aperçu dessiné avec les lignes d'`Activite` ;
 *  - cette lecture est SILENCIEUSE : `Activite` n'entre pas dans le store (aucun redessin de toutes les tuiles) tant que rien ne la demande à l'écran ;
 *  - aucun badge « Recommandé » (il dit « ce type convient à CETTE table ») ;
 *  - un VRAI clic sur « Ajouter » pose UNE tuile qui porte `table: 'Activite'`, lit les lignes déjà lues (UNE seule lecture de la table en tout), son badge
 *    de table s'affiche, la liste se recalcule, le focus reste dans le panneau ;
 *  - une table illisible n'est pas proposée et ne bloque rien (avertissement en console, jamais d'erreur).
 */
async function suggestScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, suggestFixture());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  const warnings = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240));
    if (m.type() === 'warning') warnings.push(m.text());
  });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  let frame;
  const start = async (failTables) => {
    if (failTables) await context.addInitScript((names) => { window.__gristStubFailTables = names; }, failTables);
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(
      () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts && GristBI.mainParts.S.linkSchema instanceof Map,
      null, { timeout: 25000 }
    );
    await frame.evaluate(() => { if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); });
  };
  const cardsOf = () => frame.evaluate(() => Array.from(document.querySelectorAll('#tile-complete-list .complete-card')).map((li) => ({
    table: (li.querySelector('.complete-card-table') || {}).textContent || '',
    title: li.querySelector('.complete-card-title').textContent,
    aria: li.querySelector('button').getAttribute('aria-label') || '',
    preview: !!li.querySelector('.complete-preview svg') && li.querySelector('.complete-preview svg').children.length > 0
  })));
  try {
    await start();
    // Les questions de `Ventes` épuisées : la même boucle que l'essai Node d'extinction, avec la vraie page.
    const saturated = await frame.evaluate(() => {
      const t = GristBI.i18n.t;
      const lang = GristBI.i18n.getLang();
      let guard = 0;
      for (;;) {
        const st = GristBI.store.getState();
        const res = GristBI.adviceComplete.complete(st.rows, st.tiles, { t, lang, limit: 3 });
        if (!res.items.length || guard >= 40) return { left: res.items.length, tiles: st.tiles.length };
        guard += 1;
        GristBI.store.addTile(Object.assign({ id: 'sat' + guard }, res.items[0].tileData));
      }
    });
    if (saturated.left !== 0 || saturated.tiles < 3) problems.push('préparation : les questions de Ventes ne sont pas épuisées (' + JSON.stringify(saturated) + ')');
    await frame.waitForTimeout(500);
    // Les lectures sont comptées par le faux Grist (`window.__gristStubFetches`) depuis le chargement : l'accueil (rapport vide au départ) lit déjà les autres tables en silence.
    await frame.evaluate(() => GristBI.openTilePanel({ step: 'choose' }));
    const listed = await frame.waitForSelector('#tile-complete-list button[data-complete]', { state: 'visible', timeout: 15000 }).then(() => true, () => false);
    if (!listed) problems.push('autres tables : aucune carte après l\'ouverture du panneau alors que `Activite` a des questions à poser');
    else {
      const cards = await cardsOf();
      const side = await frame.evaluate(() => ({
        badges: document.querySelectorAll('.type-card-badge').length,
        read: Array.isArray(GristBI.store.getState().tableRows.Activite),
        loads: (window.__gristStubFetches || {}).Activite || 0,
        tiles: GristBI.store.getState().tiles.length
      }));
      if (cards.length < 1 || cards.length > 3) problems.push('autres tables : ' + cards.length + ' cartes (1 à 3 attendues)');
      cards.forEach((c) => {
        if (!/Activite/.test(c.table)) problems.push('autres tables : une carte ne dit pas sa table : ' + JSON.stringify(c));
        if (!/Activite/.test(c.aria)) problems.push('autres tables : le bouton « Ajouter » ne dit pas la table : « ' + c.aria + ' »');
        if (!c.preview) problems.push('autres tables : l\'aperçu d\'une carte est vide : « ' + c.title + ' »');
      });
      if (side.badges) problems.push('autres tables : ' + side.badges + ' badge(s) « Recommandé » alors que toutes les propositions viennent d\'une autre table');
      if (side.read) problems.push('autres tables : la lecture silencieuse d\'`Activite` est entrée dans le store (elle redessinerait toutes les tuiles)');
      if (side.loads !== 1) problems.push('autres tables : `Activite` lue ' + side.loads + ' fois pour les propositions (une seule attendue)');
      const firstTitle = cards.length ? cards[0].title : '';
      // Un VRAI clic sur « Ajouter ».
      await frame.click('#tile-complete-list button[data-complete="0"]');
      await frame.waitForFunction((n) => GristBI.store.getState().tiles.length === n + 1, side.tiles, { timeout: 5000 }).catch(() => {});
      await frame.waitForFunction(() => Array.isArray(GristBI.store.getState().tableRows.Activite), null, { timeout: 8000 }).catch(() => {});
      await frame.waitForTimeout(700);
      const after = await frame.evaluate(() => {
        const st = GristBI.store.getState();
        const added = st.tiles.filter((tl) => tl.table === 'Activite');
        const active = document.activeElement;
        const el = added[0] ? document.querySelector('.tile[data-tile-id="' + added[0].id + '"]') : null;
        const badge = el && el.querySelector('.tile-source-table');
        return {
          tiles: st.tiles.length, added: added.length, read: Array.isArray(st.tableRows.Activite), loads: (window.__gristStubFetches || {}).Activite || 0,
          badge: badge && !badge.hidden ? badge.textContent : '', rows: added[0] ? GristBI.data.rowsForTile(added[0], st).length : -1,
          live: document.getElementById('tile-complete-live').textContent,
          focusInPanel: !!(active && active.closest && active.closest('#tile-panel')), focusTag: active ? active.tagName : ''
        };
      });
      if (after.tiles !== side.tiles + 1 || after.added !== 1) problems.push('autres tables : « Ajouter » ' + side.tiles + ' -> ' + after.tiles + ' tuiles, ' + after.added + ' lisant Activite (une seule attendue)');
      if (!after.read || after.rows !== 60) problems.push('autres tables : la tuile posée ne lit pas les 60 lignes d\'Activite (lues : ' + after.read + ', lignes : ' + after.rows + ')');
      if (after.loads !== 1) problems.push('autres tables : `Activite` lue ' + after.loads + ' fois en tout (la tuile devait réutiliser les lignes déjà lues)');
      if (!/Activite/.test(after.badge)) problems.push('autres tables : le badge de table de la tuile posée est « ' + after.badge + ' »');
      if (!after.live) problems.push('autres tables : aucune annonce écrite');
      if (!after.focusInPanel || after.focusTag === 'BODY') problems.push('autres tables : le focus a quitté le panneau (' + after.focusTag + ')');
      const again = await cardsOf();
      if (again.some((c) => c.title === firstTitle && /Activite/.test(c.table))) problems.push('autres tables : la tuile posée est reproposée (« ' + firstTitle + ' »)');
      await frame.evaluate(() => GristBI.closeTilePanel(false));
      const closed = await frame.evaluate(() => ({ hidden: document.getElementById('tile-complete').hidden, cards: document.querySelectorAll('#tile-complete-list .complete-card').length }));
      if (!closed.hidden || closed.cards) problems.push('panneau fermé : la liste reste (' + JSON.stringify(closed) + ')');
      if (!problems.length) verified.push('« Pour compléter » sur tout le document : ' + cards.length + ' cartes d\'Activite (table dite, aperçu, aucun badge), lecture silencieuse (hors du store, 1 lecture), un clic réel = une tuile qui lit Activite, badge de table, focus, fermeture');
    }

    // Une table illisible : elle n'est pas proposée, le panneau marche comme avant, un avertissement (jamais une erreur) le dit.
    await start(['Activite']);
    await frame.evaluate(() => {
      GristBI.store.addTile({ id: 'v1', type: 'bar', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.openTilePanel({ step: 'choose' });
    });
    const listed2 = await frame.waitForSelector('#tile-complete-list button[data-complete]', { state: 'visible', timeout: 15000 }).then(() => true, () => false);
    if (!listed2) problems.push('table illisible : plus aucune carte (les propositions de Ventes devaient rester)');
    else {
      const cards2 = await cardsOf();
      if (cards2.some((c) => c.table)) problems.push('table illisible : une carte vient d\'une autre table : ' + JSON.stringify(cards2.filter((c) => c.table)));
      await frame.waitForTimeout(300);
      if (!warnings.some((w) => /illisible pour les suggestions/.test(w))) problems.push('table illisible : aucun avertissement « illisible pour les suggestions » en console');
      if (!problems.some((p) => /table illisible/.test(p))) verified.push('table illisible : pas proposée, les propositions de Ventes restent (' + cards2.length + '), un avertissement en console');
    }
  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 240));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * L'écran d'accueil sur TOUT le document (lot 3B, 26/11/2026), dans la vraie page, sous sa politique, avec de VRAIS gestes. Le document est celui du lot 3A
 * (`Ventes`, table de travail, et `Activite`) ; le rapport est VIDE, donc l'accueil se montre :
 *  - les trois premières cartes sont celles de la table de travail, inchangées (ce que `advice.suggestTiles` rend), sans nom de table ;
 *  - les suggestions d'`Activite` s'ajoutent À LA SUITE, repliées avec les autres suggestions (invisibles tant qu'on ne déplie pas), chacune dit sa table
 *    (carte et bouton) et dessine son aperçu avec les lignes d'`Activite` ;
 *  - la lecture est SILENCIEUSE (`Activite` n'entre pas dans le store) et unique ;
 *  - « Voir d'autres suggestions » les montre ; un VRAI clic sur « Ajouter » d'une carte d'`Activite` pose UNE tuile qui lit `Activite` (60 lignes, badge de
 *    table), l'accueil se masque, la table n'est toujours lue qu'une fois ;
 *  - une table illisible n'est pas proposée et ne retire rien (avertissement en console, jamais une erreur).
 */
async function welcomeScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, suggestFixture());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  const warnings = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240));
    if (m.type() === 'warning') warnings.push(m.text());
  });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  let frame;
  const start = async (failTables) => {
    if (failTables) await context.addInitScript((names) => { window.__gristStubFailTables = names; }, failTables);
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(
      () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts && GristBI.mainParts.S.dashboardReady,
      null, { timeout: 25000 }
    );
    await frame.evaluate(() => { if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); });
  };
  const cardsOf = () => frame.evaluate(() => Array.from(document.querySelectorAll('#welcome-cards .welcome-card')).map((li, i) => ({
    i,
    extra: li.classList.contains('welcome-card-extra'),
    shown: li.getClientRects().length > 0,
    table: (li.querySelector('.welcome-card-table') || {}).textContent || '',
    title: li.querySelector('.welcome-card-title').textContent,
    aria: li.querySelector('button').getAttribute('aria-label') || '',
    preview: !!li.querySelector('.welcome-preview svg') && li.querySelector('.welcome-preview svg').children.length > 0
  })));
  try {
    await start();
    const arrived = await frame.waitForSelector('#welcome-cards .welcome-card-table', { state: 'attached', timeout: 20000 }).then(() => true, () => false);
    if (!arrived) problems.push('accueil : aucune carte d\'une autre table après le chargement (Activite a des suggestions)');
    else {
      const cards = await cardsOf();
      const expected = await frame.evaluate(() => {
        const st = GristBI.store.getState();
        return GristBI.advice.suggestTiles(st.rows, undefined, { t: GristBI.i18n.t, lang: GristBI.i18n.getLang(), limit: 9 })
          .map((s) => GristBI.i18n.t(s.titleKey, s.titleVars));
      });
      const working = cards.filter((c) => !c.table);
      const others = cards.filter((c) => c.table);
      if (working.length !== expected.length || working.some((c, i) => c.title !== expected[i])) problems.push('accueil : les cartes de la table de travail ont changé : ' + JSON.stringify(working.map((c) => c.title)) + ' au lieu de ' + JSON.stringify(expected));
      if (cards.slice(0, working.length).some((c) => c.table)) problems.push('accueil : une carte d\'une autre table passe devant celles de la table de travail');
      if (working.slice(0, 3).some((c) => c.extra || !c.shown)) problems.push('accueil : les trois premières cartes ne sont pas visibles d\'emblée');
      if (!others.length || others.length > 4) problems.push('accueil : ' + others.length + ' cartes d\'une autre table (1 à 4 attendues)');
      others.forEach((c) => {
        if (!/Activite/.test(c.table)) problems.push('accueil : une carte ne dit pas sa table : ' + JSON.stringify(c));
        if (!/Activite/.test(c.aria)) problems.push('accueil : le bouton « Ajouter » ne dit pas la table : « ' + c.aria + ' »');
        if (!c.preview) problems.push('accueil : l\'aperçu d\'une carte d\'Activite est vide : « ' + c.title + ' »');
        if (!c.extra || c.shown) problems.push('accueil : une carte d\'une autre table est visible avant le dépli (' + JSON.stringify({ extra: c.extra, shown: c.shown }) + ')');
      });
      const side = await frame.evaluate(() => ({
        read: Array.isArray(GristBI.store.getState().tableRows.Activite),
        loads: (window.__gristStubFetches || {}).Activite || 0,
        tiles: GristBI.store.getState().tiles.length,
        more: !document.getElementById('welcome-more').hidden
      }));
      if (side.read) problems.push('accueil : la lecture silencieuse d\'Activite est entrée dans le store (elle redessinerait toutes les tuiles)');
      if (side.loads !== 1) problems.push('accueil : Activite lue ' + side.loads + ' fois pour l\'accueil (une seule attendue)');
      if (side.tiles) problems.push('accueil : une tuile posée sans geste (' + side.tiles + ')');
      if (!side.more) problems.push('accueil : « Voir d\'autres suggestions » absent');
      // Déplier, puis un VRAI clic sur « Ajouter » d'une carte d'Activite.
      await frame.click('#welcome-more');
      const unfolded = await cardsOf();
      if (unfolded.filter((c) => c.table).some((c) => !c.shown)) problems.push('accueil : une carte d\'Activite reste invisible après « Voir d\'autres suggestions »');
      const target = unfolded.find((c) => c.table);
      await frame.click('#welcome-cards button[data-suggestion="' + target.i + '"]');
      await frame.waitForFunction(() => GristBI.store.getState().tiles.length === 1, null, { timeout: 5000 }).catch(() => {});
      await frame.waitForFunction(() => Array.isArray(GristBI.store.getState().tableRows.Activite), null, { timeout: 8000 }).catch(() => {});
      await frame.waitForTimeout(700);
      const after = await frame.evaluate(() => {
        const st = GristBI.store.getState();
        const el = st.tiles[0] ? document.querySelector('.tile[data-tile-id="' + st.tiles[0].id + '"]') : null;
        const badge = el && el.querySelector('.tile-source-table');
        return {
          tiles: st.tiles.length, table: st.tiles[0] ? st.tiles[0].table : null, read: Array.isArray(st.tableRows.Activite),
          rows: st.tiles[0] ? GristBI.data.rowsForTile(st.tiles[0], st).length : -1,
          loads: (window.__gristStubFetches || {}).Activite || 0,
          badge: badge && !badge.hidden ? badge.textContent : '', welcomeHidden: document.getElementById('welcome').hidden
        };
      });
      if (after.tiles !== 1 || after.table !== 'Activite') problems.push('accueil : un clic sur « Ajouter » a posé ' + after.tiles + ' tuile(s), table « ' + after.table + ' » (une tuile qui lit Activite attendue)');
      if (!after.read || after.rows !== 60) problems.push('accueil : la tuile posée ne lit pas les 60 lignes d\'Activite (lues : ' + after.read + ', lignes : ' + after.rows + ')');
      if (after.loads !== 1) problems.push('accueil : Activite lue ' + after.loads + ' fois en tout (la tuile devait réutiliser les lignes déjà lues)');
      if (!/Activite/.test(after.badge)) problems.push('accueil : le badge de table de la tuile posée est « ' + after.badge + ' »');
      if (!after.welcomeHidden) problems.push('accueil : toujours affiché une fois une tuile posée');
      if (!problems.length) verified.push('accueil sur tout le document : ' + working.length + ' cartes de la table de travail inchangées, ' + others.length + ' d\'Activite à la suite (repliées, table dite, aperçu), lecture silencieuse (hors du store, 1 lecture), un clic réel = une tuile qui lit Activite, accueil masqué');
    }

    // Une table illisible : elle n'est pas proposée, l'accueil marche comme avant, un avertissement (jamais une erreur) le dit.
    const warnedBefore = warnings.length;
    await start(['Activite']);
    await frame.waitForSelector('#welcome-cards .welcome-card', { state: 'attached', timeout: 15000 });
    await frame.waitForTimeout(1500);
    const cards2 = await cardsOf();
    if (!cards2.length) problems.push('table illisible : plus aucune carte (celles de la table de travail devaient rester)');
    if (cards2.some((c) => c.table)) problems.push('table illisible : une carte vient d\'une autre table : ' + JSON.stringify(cards2.filter((c) => c.table)));
    if (!warnings.slice(warnedBefore).some((w) => /illisible pour les suggestions/.test(w))) problems.push('table illisible : aucun avertissement « illisible pour les suggestions » en console');
    if (!problems.some((p) => /table illisible/.test(p))) verified.push('table illisible : pas proposée, les ' + cards2.length + ' cartes de la table de travail restent, un avertissement en console');
  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 240));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * « Que faire avec cette colonne ? » choisit sa table (lot 3C, 26/11/2026), dans la vraie page, sous sa politique, avec de VRAIS gestes. Le document : `Ventes`
 * (table de travail) et `Activite`, qui ont toutes deux une colonne `Region` ; une tuile de `Ventes` lit `Region` :
 *  - deux boutons de table dans le bloc (la table de travail enfoncée) ; la liste des colonnes est celle de la table de travail ;
 *  - un VRAI clic sur « Activite » : champ et résultats vidés, la phrase de la table, les colonnes d'`Activite` (jamais celles de `Ventes`), le focus reste
 *    sur le bouton ;
 *  - `Region` dans `Ventes` est lue par une tuile, dans `Activite` par aucune (une tuile d'une autre table ne répond pas à la question) ;
 *  - choisir `Equipe` (frappe + Entrée) : la phrase du rôle, des cartes qui disent leur table, un VRAI clic sur « Ajouter » pose UNE tuile qui porte
 *    `table: 'Activite'` (60 lignes, badge de table, UNE seule lecture d'`Activite` en tout), la liste se recalcule, le focus reste dans le panneau ;
 *  - revenir à `Ventes` rend ses colonnes ; fermer puis rouvrir le panneau oublie le choix de table ;
 *  - une table illisible : la phrase le dit, aucune colonne, rien ne casse (avertissement en console, jamais une erreur).
 */
async function columnTableScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const fixture = suggestFixture();
  // `Region` existe dans les deux tables : la même colonne, deux tables, une seule lue par une tuile.
  fixture.Activite.Region = fixture.Activite.Equipe.slice();
  fixture._grist_Tables_column.id.push(fixture._grist_Tables_column.id.length + 1);
  fixture._grist_Tables_column.parentId.push(2);
  fixture._grist_Tables_column.colId.push('Region');
  fixture._grist_Tables_column.type.push('Text');
  fixture._grist_Tables_column.widgetOptions.push('');
  await context.addInitScript((fx) => { window.__gristStubPreseed = fx; }, fixture);
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  const warnings = [];
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240));
    if (m.type() === 'warning') warnings.push(m.text());
  });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  let frame;
  const start = async (failTables) => {
    if (failTables) await context.addInitScript((names) => { window.__gristStubFailTables = names; }, failTables);
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(
      () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts && GristBI.mainParts.S.linkSchema instanceof Map,
      null, { timeout: 25000 }
    );
    await frame.evaluate(() => {
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
      GristBI.store.addTile({ id: 'v1', type: 'bar', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.openTilePanel({ step: 'choose' });
    });
    await frame.click('#tile-column > summary');
    await frame.waitForFunction(() => document.querySelectorAll('#tile-column-tables .filter-table-btn').length === 2, null, { timeout: 8000 }).catch(() => {});
  };
  const state = () => frame.evaluate(() => {
    const note = document.getElementById('tile-column-table-note');
    const active = document.activeElement;
    return {
      field: !document.getElementById('tile-column-table-field').hidden,
      pills: Array.from(document.querySelectorAll('#tile-column-tables .filter-table-btn')).map((b) => b.dataset.table + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(','),
      note: note.hidden ? '' : note.textContent,
      value: document.getElementById('tile-column-pick').value,
      cards: document.querySelectorAll('#tile-column-list .complete-card').length,
      profile: document.getElementById('tile-column-profile').textContent,
      used: document.getElementById('tile-column-used').textContent,
      focus: active && active.dataset && active.dataset.table ? 'bouton ' + active.dataset.table : (active ? active.tagName : '')
    };
  });
  const optionsOf = async () => {
    await frame.click('#tile-column-pick');
    const names = await frame.evaluate(() => Array.from(document.getElementById('tile-column-pick').nextElementSibling.querySelectorAll('.combobox-option')).map((li) => li.textContent.trim()));
    // Referme la liste (une liste ouverte reçoit l'Échap avant le panneau) ; sans liste ouverte (aucune colonne), Échap fermerait le panneau : on n'y touche pas.
    if (await frame.evaluate(() => !document.getElementById('tile-column-pick').nextElementSibling.hidden)) await page.keyboard.press('Escape');
    return names;
  };
  const pick = async (text) => {
    await frame.click('#tile-column-pick');
    await page.keyboard.type(text);
    await page.keyboard.press('Enter');
  };
  const sameSet = (a, b) => a.length === b.length && a.every((x) => b.indexOf(x) !== -1);
  let step = 'démarrage';
  try {
    await start();
    // 1. Deux boutons, la table de travail enfoncée ; ses colonnes.
    const s0 = await state();
    if (!s0.field || s0.pills !== 'Ventes*,Activite') problems.push('boutons de table : « ' + s0.pills + ' » (champ visible : ' + s0.field + ')');
    if (s0.note) problems.push('boutons de table : une phrase sur la table de travail : « ' + s0.note + ' »');
    const working = await optionsOf();
    if (working.indexOf('Region') === -1 || working.indexOf('Montant') === -1 || working.indexOf('Equipe') !== -1) problems.push('table de travail : colonnes « ' + working.join(',') + ' »');
    // `Region` : lue par la tuile v1 de Ventes.
    await pick('Regi');
    await frame.waitForFunction(() => /\d/.test(document.getElementById('tile-column-used').textContent), null, { timeout: 8000 }).catch(() => {});
    const w = await state();
    if (w.value !== 'Region' || !/1/.test(w.used)) problems.push('table de travail : « Region » est lue par une tuile, le bloc dit « ' + w.used + ' »');

    step = 'clic sur Activite';
    // 2. Un VRAI clic sur « Activite ».
    await frame.click('#tile-column-tables [data-table="Activite"]');
    await frame.waitForFunction(() => GristBI.mainParts.S.columnTableRows !== null, null, { timeout: 8000 }).catch(() => {});
    const a = await state();
    if (a.pills !== 'Ventes,Activite*') problems.push('Activite choisie : boutons « ' + a.pills + ' »');
    if (a.value || a.cards || a.profile || a.used) problems.push('Activite choisie : le champ ou les résultats de la table d\'avant restent : ' + JSON.stringify(a));
    if (!/Activite/.test(a.note)) problems.push('Activite choisie : la phrase ne dit pas la table : « ' + a.note + ' »');
    if (a.focus !== 'bouton Activite') problems.push('Activite choisie : le focus a quitté le bouton cliqué (' + a.focus + ')');
    const cols = await optionsOf();
    if (!sameSet(cols, ['Equipe', 'Statut', 'Duree_h', 'Cout', 'Region'])) problems.push('Activite choisie : colonnes « ' + cols.join(',') + ' » (celles d\'Activite seulement attendues)');
    // `Region` d'Activite : aucune tuile d'Activite ne la lit (celle de Ventes ne compte pas).
    await pick('Regi');
    await frame.waitForSelector('#tile-column-list button[data-column-add]', { state: 'attached', timeout: 8000 }).catch(() => {});
    await frame.waitForTimeout(300);
    const r = await state();
    if (r.value !== 'Region' || r.used) problems.push('Activite : « Region » ne doit pas compter la tuile de Ventes (« ' + r.used + ' »)');

    step = 'Equipe et Ajouter';
    // 3. `Equipe` : cartes qui disent leur table, un VRAI clic sur « Ajouter ».
    await pick('Equi');
    const picked = await frame.waitForFunction(() => document.getElementById('tile-column-pick').value === 'Equipe' && document.querySelectorAll('#tile-column-list .complete-card').length > 0, null, { timeout: 8000 }).then(() => true, () => false);
    if (!picked) problems.push('Activite : aucune carte après le choix d\'« Equipe »');
    else {
      const first = await frame.evaluate(() => ({
        profile: document.getElementById('tile-column-profile').textContent,
        cards: Array.from(document.querySelectorAll('#tile-column-list .complete-card')).map((li) => ({
          table: (li.querySelector('.complete-card-table') || {}).textContent || '',
          aria: li.querySelector('button').getAttribute('aria-label') || '',
          preview: !!li.querySelector('.complete-preview svg') && li.querySelector('.complete-preview svg').children.length > 0
        })),
        tiles: GristBI.store.getState().tiles.length,
        loads: (window.__gristStubFetches || {}).Activite || 0,
        inStore: Array.isArray(GristBI.store.getState().tableRows.Activite)
      }));
      if (!/Equipe/.test(first.profile)) problems.push('Equipe : la phrase du rôle ne nomme pas la colonne : « ' + first.profile + ' »');
      if (first.cards.length < 1 || first.cards.length > 3) problems.push('Equipe : ' + first.cards.length + ' cartes (1 à 3 attendues)');
      first.cards.forEach((c) => {
        if (!/Activite/.test(c.table) || !/Activite/.test(c.aria)) problems.push('Equipe : une carte ne dit pas sa table : ' + JSON.stringify(c));
        if (!c.preview) problems.push('Equipe : l\'aperçu d\'une carte est vide');
      });
      if (first.inStore) problems.push('Equipe : la lecture d\'Activite est entrée dans le store avant qu\'une tuile la demande');
      await frame.click('#tile-column-list button[data-column-add="0"]');
      await frame.waitForFunction((n) => GristBI.store.getState().tiles.length === n + 1, first.tiles, { timeout: 5000 }).catch(() => {});
      await frame.waitForFunction(() => Array.isArray(GristBI.store.getState().tableRows.Activite), null, { timeout: 8000 }).catch(() => {});
      await frame.waitForTimeout(700);
      const after = await frame.evaluate(() => {
        const st = GristBI.store.getState();
        const added = st.tiles.filter((tl) => tl.table === 'Activite');
        const active = document.activeElement;
        const el = added[0] ? document.querySelector('.tile[data-tile-id="' + added[0].id + '"]') : null;
        const badge = el && el.querySelector('.tile-source-table');
        return {
          tiles: st.tiles.length, added: added.length, reads: added[0] ? JSON.stringify(added[0]).indexOf('Equipe') !== -1 : false,
          rows: added[0] ? GristBI.data.rowsForTile(added[0], st).length : -1, loads: (window.__gristStubFetches || {}).Activite || 0,
          badge: badge && !badge.hidden ? badge.textContent : '', live: document.getElementById('tile-column-live').textContent,
          used: document.getElementById('tile-column-used').textContent,
          pills: Array.from(document.querySelectorAll('#tile-column-tables .filter-table-btn')).map((b) => b.dataset.table + (b.getAttribute('aria-pressed') === 'true' ? '*' : '')).join(','),
          focusInPanel: !!(active && active.closest && active.closest('#tile-panel')), focusTag: active ? active.tagName : ''
        };
      });
      if (after.tiles !== first.tiles + 1 || after.added !== 1) problems.push('Equipe : « Ajouter » ' + first.tiles + ' -> ' + after.tiles + ' tuiles, ' + after.added + ' lisant Activite (une seule attendue ; un clic perdu ?)');
      if (!after.reads) problems.push('Equipe : la tuile posée ne lit pas « Equipe »');
      if (after.rows !== 60) problems.push('Equipe : la tuile posée lit ' + after.rows + ' lignes (60 attendues)');
      if (after.loads !== 1) problems.push('Equipe : Activite lue ' + after.loads + ' fois en tout (une seule attendue)');
      if (!/Activite/.test(after.badge)) problems.push('Equipe : le badge de table de la tuile posée est « ' + after.badge + ' »');
      if (!/1/.test(after.used)) problems.push('Equipe : la tuile posée n\'est pas comptée (« ' + after.used + ' »)');
      if (!after.live) problems.push('Equipe : aucune annonce écrite');
      if (after.pills !== 'Ventes,Activite*') problems.push('Equipe : le choix de table a changé après l\'ajout (« ' + after.pills + ' »)');
      if (!after.focusInPanel || after.focusTag === 'BODY') problems.push('Equipe : le focus a quitté le panneau (' + after.focusTag + ')');
    }

    step = 'retour à Ventes';
    // 4. Retour à Ventes : ses colonnes, plus de phrase de table.
    await frame.click('#tile-column-tables [data-table="Ventes"]');
    await frame.waitForTimeout(300);
    const back = await state();
    const backCols = await optionsOf();
    if (back.pills !== 'Ventes*,Activite' || back.note || back.value || back.cards) problems.push('retour à Ventes : ' + JSON.stringify(back));
    if (backCols.indexOf('Montant') === -1 || backCols.indexOf('Equipe') !== -1) problems.push('retour à Ventes : colonnes « ' + backCols.join(',') + ' »');

    step = 'réouverture';
    // 5. Le choix de table est oublié à la fermeture du panneau.
    await frame.click('#tile-column-tables [data-table="Activite"]');
    await frame.waitForFunction(() => GristBI.mainParts.S.columnTableRows !== null, null, { timeout: 8000 }).catch(() => {});
    await frame.evaluate(() => { GristBI.closeTilePanel(false); GristBI.openTilePanel({ step: 'choose' }); });
    // Le bloc dépliable garde son état d'une ouverture à l'autre : on le déplie par le geste seulement s'il est replié.
    if (await frame.evaluate(() => !document.getElementById('tile-column').open)) await frame.click('#tile-column > summary');
    await frame.waitForFunction(() => document.querySelectorAll('#tile-column-tables .filter-table-btn').length === 2, null, { timeout: 8000 }).catch(() => {});
    const reopened = await state();
    if (reopened.pills !== 'Ventes*,Activite' || reopened.note || reopened.value || reopened.cards) problems.push('réouverture du panneau : le choix de table est resté : ' + JSON.stringify(reopened));
    const reopenedCols = await optionsOf();
    if (reopenedCols.indexOf('Montant') === -1 || reopenedCols.indexOf('Equipe') !== -1) problems.push('réouverture du panneau : colonnes « ' + reopenedCols.join(',') + ' »');
    if (!problems.length) verified.push('« Que faire avec cette colonne ? » choisit sa table : deux boutons, colonnes d\'Activite seules, « Region » comptée dans Ventes et pas dans Activite, cartes qui disent leur table, un clic réel = une tuile qui lit Activite (1 lecture), retour à Ventes, choix oublié à la réouverture');

    step = 'table illisible';
    // 6. Une table illisible : la phrase le dit, aucune colonne, rien ne casse.
    await start(['Activite']);
    await frame.click('#tile-column-tables [data-table="Activite"]');
    await frame.waitForFunction(() => /Activite/.test(document.getElementById('tile-column-table-note').textContent) && !/Lecture/.test(document.getElementById('tile-column-table-note').textContent), null, { timeout: 12000 }).catch(() => {});
    const bad = await state();
    const badCols = await optionsOf();
    if (bad.pills !== 'Ventes,Activite*' || !/Activite/.test(bad.note) || !/lue/.test(bad.note)) problems.push('table illisible : la phrase ne le dit pas : ' + JSON.stringify(bad));
    if (badCols.length || bad.cards) problems.push('table illisible : ' + badCols.length + ' colonne(s) proposée(s), ' + bad.cards + ' carte(s)');
    await frame.click('#tile-column-tables [data-table="Ventes"]');
    await frame.waitForTimeout(300);
    const okAgain = await optionsOf();
    if (okAgain.indexOf('Montant') === -1) problems.push('table illisible : revenir à Ventes ne rend pas ses colonnes (« ' + okAgain.join(',') + ' »)');
    await frame.waitForTimeout(300);
    if (!warnings.some((w) => /illisible pour les suggestions/.test(w))) problems.push('table illisible : aucun avertissement « illisible pour les suggestions » en console');
    if (!problems.some((p) => /table illisible/.test(p))) verified.push('table illisible : la phrase le dit, aucune colonne, revenir à Ventes rend ses colonnes, un avertissement en console');
  } catch (e) {
    problems.push('essai interrompu (' + step + ') : ' + String((e && e.message) || e).slice(0, 300));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * Lot 4a « colonnes de toutes les tables » (10/12/2026) : le SENS INVERSE d'une Référence. `Clients` est la table de travail, `Ventes.Client` la vise :
 * choisir « Montant (somme) » ou « nombre de lignes » dans une liste de colonnes pose une jointure RÉSUMÉ (`kind: 'children'`) — une ligne par client,
 * jamais une ligne par vente. Vrais gestes : frappe + Entrée dans le champ, clic sur « Ajouter », clic sur la croix de « Tables liées ».
 */
async function childSummaryScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const base = joinFixture();
  // `Clients` d'abord : le widget s'ouvre sur la 1re table du document, et `Ventes.Client` (Ref:Clients) la vise.
  const fixture = { Clients: base.Clients, Ventes: base.Ventes, Personnes: base.Personnes, _grist_Tables: base._grist_Tables, _grist_Tables_column: base._grist_Tables_column };
  const want = { count: {}, sum: {}, total: 0 };
  base.Ventes.id.forEach((_, i) => {
    const c = base.Ventes.Client[i];
    want.count[c] = (want.count[c] || 0) + 1;
    want.sum[c] = (want.sum[c] || 0) + base.Ventes.Montant[i];
    want.total += base.Ventes.Montant[i];
  });
  await context.addInitScript((fx) => { window.__gristStubPreseed = fx; }, fixture);
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  let step = 'démarrage';
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(
      () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts && GristBI.mainParts.S.linkSchema instanceof Map,
      null, { timeout: 25000 }
    );
    const start = await frame.evaluate(() => ({ table: GristBI.mainParts.S.currentTableId, rows: GristBI.store.getState().rows.length, keys: Object.keys(GristBI.store.getState().rows[0]) }));
    if (start.table !== 'Clients' || start.rows !== 6) problems.push('départ : table « ' + start.table + ' », ' + start.rows + ' ligne(s) au lieu de Clients et 6');

    step = 'liste des colonnes';
    await frame.evaluate(() => {
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
      GristBI.closeTilePanel(false);
      GristBI.openTilePanel({ type: 'bar' });
      window.__picks = [];
      const input = document.getElementById('tile-measure');
      input.addEventListener('change', () => window.__picks.push({
        value: input.value, has: 'Ventes.SUM(Montant)' in (GristBI.store.getState().rows[0] || {}), joins: GristBI.store.getState().joins.length
      }));
    });
    const listOf = (id) => frame.evaluate((inputId) => {
      const ul = document.getElementById(inputId).nextElementSibling;
      return {
        hidden: ul.hidden,
        groups: Array.from(ul.querySelectorAll('.combobox-group')).map((li) => li.textContent),
        options: Array.from(ul.querySelectorAll('.combobox-option')).map((li) => ({ value: li.dataset.value, text: li.textContent.trim(), pending: li.classList.contains('combobox-option-pending'), title: li.title || '' }))
      };
    }, id);
    await frame.click('#tile-measure');
    const listed = await listOf('tile-measure');
    const optionOf = (list, value) => list.options.find((o) => o.value === value);
    const labels = await frame.evaluate(() => ({
      count: GristBI.i18n.t('joins.agg.count', { column: '*' }), sum: GristBI.i18n.t('joins.agg.sum', { column: 'Montant' }),
      hint: GristBI.i18n.t('joins.pick.hintChildren', { table: 'Ventes' }),
      done: GristBI.i18n.t('joins.pick.doneChildren', { tables: 'Ventes' }), via: GristBI.i18n.t('joins.viaChildren', { column: 'Client' })
    }));
    if (listed.hidden) problems.push('résumés : la liste ne s\'ouvre pas au clic');
    if (listed.groups.join('|') !== 'Clients|Ventes') problems.push('résumés : intitulés « ' + listed.groups.join(' | ') + ' » au lieu de « Clients | Ventes »');
    const sum = optionOf(listed, 'Ventes.SUM(Montant)');
    const cnt = optionOf(listed, 'Ventes.COUNT(*)');
    if (!sum || sum.text !== labels.sum || !sum.pending || sum.title !== labels.hint) problems.push('résumés : « Ventes.SUM(Montant) » : ' + JSON.stringify(sum) + ' (attendu « ' + labels.sum + ' », à relier, « ' + labels.hint + ' »)');
    if (!cnt || cnt.text !== labels.count || !cnt.pending) problems.push('résumés : « Ventes.COUNT(*) » : ' + JSON.stringify(cnt));
    if (['Ventes.AVERAGE(Montant)', 'Ventes.MIN(Quantite)', 'Ventes.MAX(Montant)'].some((v) => !optionOf(listed, v))) problems.push('résumés : moyenne, minimum ou maximum manquent');
    const bad = listed.options.filter((o) => /^Ventes\./.test(o.value) && /\((Region|Produit|Mois|Client|Vendeur|id|manualSort)\)/.test(o.value));
    if (bad.length) problems.push('résumés : colonnes proposées à tort : ' + bad.map((o) => o.value).join(', '));
    if (listed.options.some((o) => /SUM\(|COUNT\(|AVERAGE\(/.test(o.text))) problems.push('résumés : un identifiant technique est affiché au lieu du nom (« ' + listed.options.find((o) => /SUM\(|COUNT\(|AVERAGE\(/.test(o.text)).text + ' »)');

    step = 'choisir un résumé';
    await frame.press('#tile-measure', 'Control+A');
    await frame.type('#tile-measure', 'ventes.sum(montant');
    await frame.press('#tile-measure', 'Enter');
    const picked = await frame.waitForFunction(() => window.__picks.length === 1 && 'Ventes.SUM(Montant)' in (GristBI.store.getState().rows[0] || {}), null, { timeout: 8000 }).then(() => true, () => false);
    if (!picked) problems.push('résumés : le choix de « Montant (somme) » n\'a pas posé la colonne');
    const after = await frame.evaluate(() => {
      const st = GristBI.store.getState();
      const note = document.getElementById('tile-link-note');
      return {
        picks: window.__picks, rows: st.rows.length, joins: JSON.parse(JSON.stringify(st.joins)),
        byId: Object.fromEntries(st.rows.map((r) => [r.id, [r['Ventes.SUM(Montant)'], r.Nom]])),
        keys: Object.keys(st.rows[0]), note: note.hidden ? '' : note.textContent, value: document.getElementById('tile-measure').value,
        busy: document.getElementById('tile-measure').hasAttribute('aria-busy')
      };
    });
    if (after.picks.length !== 1 || !after.picks[0].has || after.picks[0].value !== 'Ventes.SUM(Montant)') problems.push('résumés : le « change » est parti avant que la colonne soit dans les lignes : ' + JSON.stringify(after.picks));
    const wantJoin = JSON.stringify([{ alias: 'Ventes', table: 'Ventes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'SUM', column: 'Montant' }] }]);
    if (JSON.stringify(after.joins) !== wantJoin) problems.push('résumés : jointures posées ' + JSON.stringify(after.joins) + ' au lieu de ' + wantJoin);
    if (after.rows !== 6) problems.push('résumés : ' + after.rows + ' lignes après le résumé au lieu de 6 (une ligne par client, jamais une par vente)');
    Object.keys(want.sum).forEach((id) => { if (!after.byId[id] || after.byId[id][0] !== want.sum[id]) problems.push('résumés : client ' + id + ' : somme ' + (after.byId[id] && after.byId[id][0]) + ' au lieu de ' + want.sum[id]); });
    if (after.keys.some((k) => /^Ventes\.(?!SUM\(Montant\))/.test(k))) problems.push('résumés : d\'autres colonnes de Ventes sont entrées dans les lignes : ' + after.keys.filter((k) => /^Ventes\./.test(k)).join(', '));
    if (after.note !== labels.done) problems.push('résumés : la phrase est « ' + after.note + ' » au lieu de « ' + labels.done + ' »');
    if (after.value !== 'Ventes.SUM(Montant)' || after.busy) problems.push('résumés : le champ vaut « ' + after.value + ' » (occupé : ' + after.busy + ')');
    // La liste, maintenant : le résumé posé n'est plus « à relier », et se nomme toujours « Montant (somme) » ; les autres restent à relier.
    await frame.click('#tile-measure');
    const relisted = await listOf('tile-measure');
    const sum2 = optionOf(relisted, 'Ventes.SUM(Montant)');
    const cnt2 = optionOf(relisted, 'Ventes.COUNT(*)');
    if (!sum2 || sum2.pending || sum2.text !== labels.sum) problems.push('résumés : après le choix « Ventes.SUM(Montant) » : ' + JSON.stringify(sum2));
    if (!cnt2 || !cnt2.pending) problems.push('résumés : un autre résumé de la même table n\'est plus proposé à relier : ' + JSON.stringify(cnt2));
    await page.keyboard.press('Escape');

    step = 'un second résumé';
    // Un second résumé de la même table s'AJOUTE à la même jointure.
    await frame.press('#tile-measure', 'Control+A');
    await frame.type('#tile-measure', 'ventes.count');
    await frame.press('#tile-measure', 'Enter');
    const two = await frame.waitForFunction(() => 'Ventes.COUNT(*)' in (GristBI.store.getState().rows[0] || {}), null, { timeout: 8000 }).then(() => true, () => false);
    if (!two) problems.push('résumés : le nombre de lignes n\'a pas été posé');
    const merged = await frame.evaluate(() => ({ joins: JSON.parse(JSON.stringify(GristBI.store.getState().joins)), counts: Object.fromEntries(GristBI.store.getState().rows.map((r) => [r.id, r['Ventes.COUNT(*)']])) }));
    if (merged.joins.length !== 1 || merged.joins[0].measures.length !== 2) problems.push('résumés : le second résumé n\'a pas rejoint la même jointure : ' + JSON.stringify(merged.joins));
    Object.keys(want.count).forEach((id) => { if (merged.counts[id] !== want.count[id]) problems.push('résumés : client ' + id + ' : ' + merged.counts[id] + ' vente(s) au lieu de ' + want.count[id]); });

    step = 'une tuile';
    // Une VRAIE tuile : « Somme de Montant par Nom », envoyée par le bouton du formulaire.
    await frame.press('#tile-measure', 'Control+A');
    await frame.type('#tile-measure', 'ventes.sum(montant');
    await frame.press('#tile-measure', 'Enter');
    await frame.selectOption('#tile-agg', 'sum');
    await frame.click('#tile-dimension');
    await frame.press('#tile-dimension', 'Control+A');
    await frame.type('#tile-dimension', 'nom');
    await frame.press('#tile-dimension', 'Enter');
    await frame.click('#submit-tile');
    const added = await frame.waitForFunction(() => GristBI.store.getState().tiles.some((t) => t.measure === 'Ventes.SUM(Montant)'), null, { timeout: 8000 }).then(() => true, () => false);
    if (!added) problems.push('résumés : le formulaire n\'a pas ajouté la tuile sur « Ventes.SUM(Montant) »');
    const tile = await frame.evaluate(async () => {
      await GristBI.charts.whenSettled();
      const st = GristBI.store.getState();
      const t = st.tiles.find((x) => x.measure === 'Ventes.SUM(Montant)');
      const rows = t ? GristBI.data.rowsForTile(t, st) : [];
      return { dimension: t && t.dimension, aggFn: t && t.aggFn, rows: rows.length, total: rows.reduce((s, r) => s + r['Ventes.SUM(Montant)'], 0), table: t && t.table };
    });
    if (tile.dimension !== 'Nom' || tile.aggFn !== 'sum' || tile.table) problems.push('résumés : la tuile ajoutée est ' + JSON.stringify(tile));
    if (tile.rows !== 6) problems.push('résumés : la tuile lit ' + tile.rows + ' ligne(s) au lieu de 6');
    if (tile.total !== want.total) problems.push('résumés : le total des sommes par client est ' + tile.total + ' au lieu de ' + want.total + ' (une vente compte deux fois, ou pas du tout)');

    step = 'enregistrement';
    let saved = false;
    for (let i = 0; i < 100 && !saved; i++) {
      saved = await frame.evaluate(async () => {
        const t = await grist.docApi.fetchTable('BI_Dashboard_Config');
        return (t.ConfigJSON || []).some((j) => /"joins":\[\{"alias":"Ventes","table":"Ventes","kind":"children","primaryColumn":"id","secondaryColumn":"Client","measures":\[\{"fn":"SUM","column":"Montant"\},\{"fn":"COUNT","column":"\*"\}\]\}\]/.test(j) || /"kind":"children"/.test(j));
      }).catch(() => false);
      if (!saved) await frame.waitForTimeout(400);
    }
    if (!saved) problems.push('résumés : la jointure résumé n\'est pas enregistrée avec le rapport (champ joins)');

    step = 'Tables liées';
    // « Tables liées » : la ligne dit la colonne qui lie les lignes ; retirer le résumé que la tuile lit est REFUSÉ, puis accepté sans elle.
    await frame.evaluate(() => { GristBI.closeTilePanel(false); document.getElementById('data-pill').click(); });
    await unfoldJoins(frame);
    await frame.waitForSelector('#joins-list .views-item-delete[data-alias="Ventes"]', { state: 'visible', timeout: 5000 }).catch(() => {});
    const listedJoins = await frame.evaluate(() => Array.from(document.querySelectorAll('#joins-list .joins-item')).map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
    if (listedJoins.length !== 1 || listedJoins[0].indexOf('Ventes') !== 0 || listedJoins[0].indexOf(labels.via) === -1) problems.push('« Tables liées » : « ' + listedJoins.join(' | ') + ' » (attendu « Ventes … ' + labels.via + ' »)');
    await frame.click('#joins-list .views-item-delete[data-alias="Ventes"]');
    await frame.waitForTimeout(500);
    const refused = await frame.evaluate(() => ({ joins: GristBI.store.getState().joins.length, note: document.getElementById('joins-note').textContent, has: 'Ventes.SUM(Montant)' in GristBI.store.getState().rows[0] }));
    if (refused.joins !== 1 || !refused.has) problems.push('« Tables liées » : retirer le résumé que la tuile lit n\'a pas été refusé (' + JSON.stringify(refused) + ')');
    if (!/Ventes/.test(refused.note) || !/1 tuile/.test(refused.note)) problems.push('« Tables liées » : le refus ne dit pas ce qui lit le résumé : « ' + refused.note + ' »');
    await frame.evaluate(() => { GristBI.store.removeTile(GristBI.store.getState().tiles.find((t) => t.measure === 'Ventes.SUM(Montant)').id); });
    await frame.click('#joins-list .views-item-delete[data-alias="Ventes"]');
    const gone = await frame.waitForFunction(() => GristBI.store.getState().joins.length === 0 && !('Ventes.SUM(Montant)' in GristBI.store.getState().rows[0]) && !('Ventes.COUNT(*)' in GristBI.store.getState().rows[0]), null, { timeout: 8000 }).then(() => true, () => false);
    if (!gone) problems.push('« Tables liées » : retirer le résumé (plus lu par personne) n\'a pas retiré la jointure et ses colonnes');
    const final = await frame.evaluate(() => ({ rows: GristBI.store.getState().rows.length, barHidden: document.getElementById('joins-bar').hidden }));
    if (final.rows !== 6 || !final.barHidden) problems.push('« Tables liées » : après le retrait : ' + JSON.stringify(final));
    if (!problems.length) verified.push('résumés des lignes liées : Clients en table de travail, « Montant (somme) » et « nombre de lignes » proposés à relier (jamais une colonne de texte, de Référence ni un numéro), un VRAI choix pose UNE jointure `children` AVANT le « change », six lignes pour six clients, la somme de chaque client exacte et le total des sommes égal au total des ventes, un second résumé rejoint la même jointure, une vraie tuile, enregistrée avec le rapport, « Tables liées » dit la colonne du lien, le retrait est refusé tant qu\'une tuile le lit puis accepté');
  } catch (e) {
    problems.push('essai interrompu (' + step + ') : ' + String((e && e.message) || e).slice(0, 300));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

// Un document pour les listes de références : `Commandes` (la table de travail) porte `Produits`, une liste (`RefList:Produits`, cellule `['L', 1, 2]`, vide =
// `null`) ; un numéro répété et un numéro de produit qui n'existe pas y figurent aussi, comme dans un document réel un peu abîmé.
function listFixture() {
  const commandes = {
    id: [1, 2, 3, 4, 5], Reference: ['A', 'B', 'C', 'D', 'E'], Montant: [100, 200, 300, 400, 500],
    Produits: [['L', 1, 2], ['L', 2], null, ['L', 1, 1, 3], ['L', 9]]
  };
  const produits = { id: [1, 2, 3], Libelle: ['Stylo', 'Cahier', 'Sac'], Prix: [2, 5, 40], Stock: [10, 0, 3] };
  const meta = { id: [1, 2], tableId: ['Commandes', 'Produits'] };
  const columns = { id: [], parentId: [], colId: [], type: [], widgetOptions: [] };
  const add = (parent, list) => list.forEach(([colId, type]) => { columns.id.push(columns.id.length + 1); columns.parentId.push(parent); columns.colId.push(colId); columns.type.push(type); columns.widgetOptions.push(''); });
  add(1, [['Reference', 'Text'], ['Montant', 'Numeric'], ['Produits', 'RefList:Produits']]);
  add(2, [['Libelle', 'Text'], ['Prix', 'Numeric'], ['Stock', 'Int']]);
  return { Commandes: commandes, Produits: produits, _grist_Tables: meta, _grist_Tables_column: columns };
}

/**
 * Lot 4b « colonnes de toutes les tables » (10/12/2026) : les LISTES de références. `Commandes.Produits` est une liste de produits : choisir « Prix (somme) »
 * ou « nombre de lignes » dans une liste de colonnes pose une jointure RÉSUMÉ (`kind: 'list'`) — une ligne par commande, les produits de SA liste résumés
 * (un numéro répété compté une fois, un produit qui n'existe plus ignoré). Vrais gestes : frappe + Entrée dans le champ, clic sur « Ajouter », clic sur la croix
 * de « Tables liées ».
 */
async function listSummaryScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  // Ce que doivent valoir les résumés : produits DISTINCTS et EXISTANTS de chaque liste (recomptés ici, pas lus du widget).
  const want = { count: { 1: 2, 2: 1, 3: 0, 4: 2, 5: 0 }, sum: { 1: 7, 2: 5, 3: 0, 4: 42, 5: 0 }, total: 54 };
  await context.addInitScript((fx) => { window.__gristStubPreseed = fx; }, listFixture());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  let step = 'démarrage';
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(
      () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts && GristBI.mainParts.S.linkSchema instanceof Map,
      null, { timeout: 25000 }
    );
    const start = await frame.evaluate(() => ({ table: GristBI.mainParts.S.currentTableId, rows: GristBI.store.getState().rows.length }));
    if (start.table !== 'Commandes' || start.rows !== 5) problems.push('départ : table « ' + start.table + ' », ' + start.rows + ' ligne(s) au lieu de Commandes et 5');

    step = 'liste des colonnes';
    await frame.evaluate(() => {
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
      GristBI.closeTilePanel(false);
      GristBI.openTilePanel({ type: 'bar' });
      window.__picks = [];
      const input = document.getElementById('tile-measure');
      input.addEventListener('change', () => window.__picks.push({
        value: input.value, has: 'Produits.SUM(Prix)' in (GristBI.store.getState().rows[0] || {}), joins: GristBI.store.getState().joins.length
      }));
    });
    const listOf = (id) => frame.evaluate((inputId) => {
      const ul = document.getElementById(inputId).nextElementSibling;
      return {
        hidden: ul.hidden,
        groups: Array.from(ul.querySelectorAll('.combobox-group')).map((li) => li.textContent),
        options: Array.from(ul.querySelectorAll('.combobox-option')).map((li) => ({ value: li.dataset.value, text: li.textContent.trim(), pending: li.classList.contains('combobox-option-pending'), title: li.title || '' }))
      };
    }, id);
    await frame.click('#tile-measure');
    const listed = await listOf('tile-measure');
    const optionOf = (list, value) => list.options.find((o) => o.value === value);
    const labels = await frame.evaluate(() => ({
      count: GristBI.i18n.t('joins.agg.count', { column: '*' }), sum: GristBI.i18n.t('joins.agg.sum', { column: 'Prix' }),
      hint: GristBI.i18n.t('joins.pick.hintList', { table: 'Produits' }),
      done: GristBI.i18n.t('joins.pick.doneList', { tables: 'Produits' }), via: GristBI.i18n.t('joins.viaList', { column: 'Produits' })
    }));
    if (listed.hidden) problems.push('listes : la liste ne s\'ouvre pas au clic');
    if (listed.groups.join('|') !== 'Commandes|Produits') problems.push('listes : intitulés « ' + listed.groups.join(' | ') + ' » au lieu de « Commandes | Produits »');
    const sum = optionOf(listed, 'Produits.SUM(Prix)');
    const cnt = optionOf(listed, 'Produits.COUNT(*)');
    if (!sum || sum.text !== labels.sum || !sum.pending || sum.title !== labels.hint) problems.push('listes : « Produits.SUM(Prix) » : ' + JSON.stringify(sum) + ' (attendu « ' + labels.sum + ' », à relier, « ' + labels.hint + ' »)');
    if (!cnt || cnt.text !== labels.count || !cnt.pending) problems.push('listes : « Produits.COUNT(*) » : ' + JSON.stringify(cnt));
    if (['Produits.AVERAGE(Prix)', 'Produits.MIN(Stock)', 'Produits.MAX(Prix)'].some((v) => !optionOf(listed, v))) problems.push('listes : moyenne, minimum ou maximum manquent');
    const bad = listed.options.filter((o) => /^Produits\./.test(o.value) && /\((Libelle|id|manualSort)\)/.test(o.value));
    if (bad.length) problems.push('listes : colonnes proposées à tort : ' + bad.map((o) => o.value).join(', '));
    if (listed.options.some((o) => /SUM\(|COUNT\(|AVERAGE\(/.test(o.text))) problems.push('listes : un identifiant technique est affiché au lieu du nom');

    step = 'choisir un résumé';
    await frame.press('#tile-measure', 'Control+A');
    await frame.type('#tile-measure', 'produits.sum(prix');
    await frame.press('#tile-measure', 'Enter');
    const picked = await frame.waitForFunction(() => window.__picks.length === 1 && 'Produits.SUM(Prix)' in (GristBI.store.getState().rows[0] || {}), null, { timeout: 8000 }).then(() => true, () => false);
    if (!picked) problems.push('listes : le choix de « Prix (somme) » n\'a pas posé la colonne');
    const after = await frame.evaluate(() => {
      const st = GristBI.store.getState();
      const note = document.getElementById('tile-link-note');
      return {
        picks: window.__picks, rows: st.rows.length, joins: JSON.parse(JSON.stringify(st.joins)),
        byId: Object.fromEntries(st.rows.map((r) => [r.id, r['Produits.SUM(Prix)']])), keys: Object.keys(st.rows[0]),
        note: note.hidden ? '' : note.textContent, value: document.getElementById('tile-measure').value, busy: document.getElementById('tile-measure').hasAttribute('aria-busy')
      };
    });
    if (after.picks.length !== 1 || !after.picks[0].has || after.picks[0].value !== 'Produits.SUM(Prix)') problems.push('listes : le « change » est parti avant que la colonne soit dans les lignes : ' + JSON.stringify(after.picks));
    const wantJoin = JSON.stringify([{ alias: 'Produits', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: [{ fn: 'SUM', column: 'Prix' }] }]);
    if (JSON.stringify(after.joins) !== wantJoin) problems.push('listes : jointures posées ' + JSON.stringify(after.joins) + ' au lieu de ' + wantJoin);
    if (after.rows !== 5) problems.push('listes : ' + after.rows + ' lignes après le résumé au lieu de 5 (une ligne par commande, jamais une par produit)');
    Object.keys(want.sum).forEach((id) => { if (after.byId[id] !== want.sum[id]) problems.push('listes : commande ' + id + ' : somme ' + after.byId[id] + ' au lieu de ' + want.sum[id]); });
    if (after.keys.some((k) => /^Produits\.(?!SUM\(Prix\))/.test(k))) problems.push('listes : d\'autres colonnes de Produits sont entrées dans les lignes : ' + after.keys.filter((k) => /^Produits\./.test(k)).join(', '));
    if (after.note !== labels.done) problems.push('listes : la phrase est « ' + after.note + ' » au lieu de « ' + labels.done + ' »');
    if (after.value !== 'Produits.SUM(Prix)' || after.busy) problems.push('listes : le champ vaut « ' + after.value + ' » (occupé : ' + after.busy + ')');

    step = 'un second résumé';
    await frame.press('#tile-measure', 'Control+A');
    await frame.type('#tile-measure', 'produits.count');
    await frame.press('#tile-measure', 'Enter');
    const two = await frame.waitForFunction(() => 'Produits.COUNT(*)' in (GristBI.store.getState().rows[0] || {}), null, { timeout: 8000 }).then(() => true, () => false);
    if (!two) problems.push('listes : le nombre de lignes n\'a pas été posé');
    const merged = await frame.evaluate(() => ({ joins: JSON.parse(JSON.stringify(GristBI.store.getState().joins)), counts: Object.fromEntries(GristBI.store.getState().rows.map((r) => [r.id, r['Produits.COUNT(*)']])) }));
    if (merged.joins.length !== 1 || merged.joins[0].measures.length !== 2) problems.push('listes : le second résumé n\'a pas rejoint la même jointure : ' + JSON.stringify(merged.joins));
    Object.keys(want.count).forEach((id) => { if (merged.counts[id] !== want.count[id]) problems.push('listes : commande ' + id + ' : ' + merged.counts[id] + ' produit(s) au lieu de ' + want.count[id]); });

    step = 'une tuile';
    // Une VRAIE tuile : « Somme de Prix par Reference », envoyée par le bouton du formulaire.
    await frame.press('#tile-measure', 'Control+A');
    await frame.type('#tile-measure', 'produits.sum(prix');
    await frame.press('#tile-measure', 'Enter');
    await frame.selectOption('#tile-agg', 'sum');
    await frame.click('#tile-dimension');
    await frame.press('#tile-dimension', 'Control+A');
    await frame.type('#tile-dimension', 'reference');
    await frame.press('#tile-dimension', 'Enter');
    await frame.click('#submit-tile');
    const added = await frame.waitForFunction(() => GristBI.store.getState().tiles.some((t) => t.measure === 'Produits.SUM(Prix)'), null, { timeout: 8000 }).then(() => true, () => false);
    if (!added) problems.push('listes : le formulaire n\'a pas ajouté la tuile sur « Produits.SUM(Prix) »');
    const tile = await frame.evaluate(async () => {
      await GristBI.charts.whenSettled();
      const st = GristBI.store.getState();
      const t = st.tiles.find((x) => x.measure === 'Produits.SUM(Prix)');
      const rows = t ? GristBI.data.rowsForTile(t, st) : [];
      return { dimension: t && t.dimension, aggFn: t && t.aggFn, rows: rows.length, total: rows.reduce((s, r) => s + r['Produits.SUM(Prix)'], 0), table: t && t.table };
    });
    if (tile.dimension !== 'Reference' || tile.aggFn !== 'sum' || tile.table) problems.push('listes : la tuile ajoutée est ' + JSON.stringify(tile));
    if (tile.rows !== 5) problems.push('listes : la tuile lit ' + tile.rows + ' ligne(s) au lieu de 5');
    if (tile.total !== want.total) problems.push('listes : le total des sommes par commande est ' + tile.total + ' au lieu de ' + want.total);

    step = 'enregistrement';
    let saved = null;
    for (let i = 0; i < 100 && !saved; i++) {
      saved = await frame.evaluate(async () => {
        const t = await grist.docApi.fetchTable('BI_Dashboard_Config');
        const found = (t.ConfigJSON || []).map((j) => { try { return JSON.parse(j); } catch (e) { return null; } }).find((c) => c && Array.isArray(c.joins) && c.joins.some((j) => j.kind === 'list'));
        return found ? found.joins : null;
      }).catch(() => null);
      if (!saved) await frame.waitForTimeout(400);
    }
    if (!saved) problems.push('listes : la jointure de liste n\'est pas enregistrée avec le rapport (champ joins)');
    else if (JSON.stringify(saved) !== JSON.stringify([{ alias: 'Produits', table: 'Produits', kind: 'list', primaryColumn: 'Produits', secondaryColumn: 'id', measures: [{ fn: 'SUM', column: 'Prix' }, { fn: 'COUNT', column: '*' }] }])) {
      problems.push('listes : jointure enregistrée ' + JSON.stringify(saved));
    }

    step = 'Tables liées';
    await frame.evaluate(() => { GristBI.closeTilePanel(false); document.getElementById('data-pill').click(); });
    await unfoldJoins(frame);
    await frame.waitForSelector('#joins-list .views-item-delete[data-alias="Produits"]', { state: 'visible', timeout: 5000 }).catch(() => {});
    const listedJoins = await frame.evaluate(() => Array.from(document.querySelectorAll('#joins-list .joins-item')).map((li) => li.textContent.replace(/\s+/g, ' ').trim()));
    if (listedJoins.length !== 1 || listedJoins[0].indexOf('Produits') !== 0 || listedJoins[0].indexOf(labels.via) === -1) problems.push('« Tables liées » : « ' + listedJoins.join(' | ') + ' » (attendu « Produits … ' + labels.via + ' »)');
    await frame.click('#joins-list .views-item-delete[data-alias="Produits"]');
    await frame.waitForTimeout(500);
    const refused = await frame.evaluate(() => ({ joins: GristBI.store.getState().joins.length, note: document.getElementById('joins-note').textContent, has: 'Produits.SUM(Prix)' in GristBI.store.getState().rows[0] }));
    if (refused.joins !== 1 || !refused.has) problems.push('« Tables liées » : retirer le résumé que la tuile lit n\'a pas été refusé (' + JSON.stringify(refused) + ')');
    if (!/Produits/.test(refused.note) || !/1 tuile/.test(refused.note)) problems.push('« Tables liées » : le refus ne dit pas ce qui lit le résumé : « ' + refused.note + ' »');
    await frame.evaluate(() => { GristBI.store.removeTile(GristBI.store.getState().tiles.find((t) => t.measure === 'Produits.SUM(Prix)').id); });
    await frame.click('#joins-list .views-item-delete[data-alias="Produits"]');
    const gone = await frame.waitForFunction(() => GristBI.store.getState().joins.length === 0 && !('Produits.SUM(Prix)' in GristBI.store.getState().rows[0]) && !('Produits.COUNT(*)' in GristBI.store.getState().rows[0]), null, { timeout: 8000 }).then(() => true, () => false);
    if (!gone) problems.push('« Tables liées » : retirer le résumé (plus lu par personne) n\'a pas retiré la jointure et ses colonnes');
    const final = await frame.evaluate(() => ({ rows: GristBI.store.getState().rows.length, barHidden: document.getElementById('joins-bar').hidden }));
    if (final.rows !== 5 || !final.barHidden) problems.push('« Tables liées » : après le retrait : ' + JSON.stringify(final));
    if (!problems.length) verified.push('résumés des listes de références : Commandes en table de travail, « Prix (somme) » et « nombre de lignes » proposés à relier (jamais une colonne de texte ni un numéro), un VRAI choix (frappe + Entrée) pose UNE jointure `list` AVANT l\'événement change, cinq lignes pour cinq commandes, chaque somme égale à celle recomptée ici (un numéro répété compté une fois, un produit absent ignoré), un second résumé rejoint la même jointure, une vraie tuile, enregistrée avec le rapport, « Tables liées » dit la liste, retrait refusé tant qu\'une tuile le lit puis accepté');
  } catch (e) {
    problems.push('essai interrompu (' + step + ') : ' + String((e && e.message) || e).slice(0, 300));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

// Un document pour « Compter les lignes liées » (lot 4c) : `Clients` (la table de travail, 10 lignes) est visée par `Commandes.Client` (de 0 à 4 commandes par
// client) et par `Retours.Client` (exactement 2 par client : un nombre qui ne varie pas, jamais proposé) ; sa colonne `Favoris` est une liste de produits
// (de 0 à 4 par client : un numéro répété compté une fois, un numéro qui n'existe pas ignoré).
function countFixture() {
  const clients = {
    id: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], Nom: ['Ada', 'Bruno', 'Chloé', 'Dario', 'Eva', 'Farid', 'Gaia', 'Hugo', 'Iris', 'Jules'],
    Favoris: [null, ['L', 1], ['L', 1, 2], ['L', 1, 2, 3], ['L', 2], ['L', 3, 3], ['L', 99], ['L', 1, 2, 3, 4], ['L', 2, 4], ['L', 4]]
  };
  const produits = { id: [1, 2, 3, 4, 5], Libelle: ['Stylo', 'Cahier', 'Sac', 'Règle', 'Gomme'] };
  const perClient = [2, 0, 3, 1, 4, 2, 2, 3, 1, 0];
  const commandes = { id: [], Client: [], Montant: [] };
  perClient.forEach((n, i) => { for (let k = 0; k < n; k++) { commandes.id.push(commandes.id.length + 1); commandes.Client.push(i + 1); commandes.Montant.push(10 * (commandes.id.length)); } });
  const retours = { id: [], Client: [], Motif: [] };
  for (let i = 1; i <= 10; i++) for (let k = 0; k < 2; k++) { retours.id.push(retours.id.length + 1); retours.Client.push(i); retours.Motif.push(k ? 'Défaut' : 'Taille'); }
  const meta = { id: [1, 2, 3, 4], tableId: ['Clients', 'Produits', 'Commandes', 'Retours'] };
  const columns = { id: [], parentId: [], colId: [], type: [], widgetOptions: [] };
  const add = (parent, list) => list.forEach(([colId, type]) => { columns.id.push(columns.id.length + 1); columns.parentId.push(parent); columns.colId.push(colId); columns.type.push(type); columns.widgetOptions.push(''); });
  add(1, [['Nom', 'Text'], ['Favoris', 'RefList:Produits']]);
  add(2, [['Libelle', 'Text']]);
  add(3, [['Client', 'Ref:Clients'], ['Montant', 'Numeric']]);
  add(4, [['Client', 'Ref:Clients'], ['Motif', 'Text']]);
  return {
    fixture: { Clients: clients, Produits: produits, Commandes: commandes, Retours: retours, _grist_Tables: meta, _grist_Tables_column: columns },
    // Ce que doivent valoir les colonnes posées (recomptées ici, pas lues du widget) : commandes par client ; produits DISTINCTS et EXISTANTS de chaque liste.
    want: { orders: Object.fromEntries(perClient.map((n, i) => [i + 1, n])), listed: { 1: 0, 2: 1, 3: 2, 4: 3, 5: 1, 6: 1, 7: 0, 8: 4, 9: 2, 10: 1 } }
  };
}

/**
 * Lot 4c « colonnes de toutes les tables » (10/12/2026) : « Compter les lignes liées ». Dans le panneau « Ajouter une tuile », quand d'autres lignes
 * visent celles de la table de travail (une Référence qui les vise, ou une liste qui les désigne) et que leur nombre VARIE, une carte propose d'ajouter ce
 * nombre comme colonne. `Clients` est visée par `Commandes` (de 0 à 4 par client) et par `Retours` (toujours 2 : jamais proposé) ; sa liste `Favoris` désigne de 0
 * à 4 produits. Vrais gestes : un clic sur chaque carte, clic sur la croix de « Tables liées ».
 */
async function countCardScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const { fixture, want } = countFixture();
  await context.addInitScript((fx) => { window.__gristStubPreseed = fx; }, fixture);
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  let step = 'démarrage';
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(
      () => typeof window.grist === 'object' && window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts && GristBI.mainParts.S.linkSchema instanceof Map,
      null, { timeout: 25000 }
    );
    const start = await frame.evaluate(() => ({ table: GristBI.mainParts.S.currentTableId, rows: GristBI.store.getState().rows.length }));
    if (start.table !== 'Clients' || start.rows !== 10) problems.push('départ : table « ' + start.table + ' », ' + start.rows + ' ligne(s) au lieu de Clients et 10');

    step = 'les cartes';
    await frame.evaluate(() => {
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
      GristBI.closeTilePanel(false);
      GristBI.openTilePanel({ step: 'choose' });
    });
    const offered = await frame.waitForSelector('#tile-count-list button[data-count]', { state: 'visible', timeout: 15000 }).then(() => true, () => false);
    if (!offered) problems.push('comptage : aucune carte après l\'ouverture du panneau');
    await frame.waitForTimeout(500); // les tables sont lues : les deux cartes sont posées d'un coup
    const labels = await frame.evaluate(() => ({
      title: GristBI.i18n.t('tilePanel.count.title'),
      done: GristBI.i18n.t('joins.pick.doneChildren', { tables: 'Commandes' }), doneList: GristBI.i18n.t('joins.pick.doneList', { tables: 'Produits' })
    }));
    const cards = () => frame.evaluate(() => Array.from(document.querySelectorAll('#tile-count-list .complete-card')).map((c) => ({
      title: c.querySelector('.complete-card-title').textContent, reason: c.querySelector('.complete-card-reason').textContent, button: c.querySelector('button[data-count]').textContent,
      aria: c.querySelector('button[data-count]').getAttribute('aria-label'), index: Number(c.querySelector('button[data-count]').dataset.count)
    })));
    const first = await cards();
    const state0 = await frame.evaluate(() => ({
      heading: document.getElementById('tile-count-title').textContent, sectionHidden: document.getElementById('tile-count').hidden, joinHidden: document.getElementById('tile-join').hidden,
      joins: GristBI.store.getState().joins.length, keys: Object.keys(GristBI.store.getState().rows[0]), rows: GristBI.store.getState().rows.length
    }));
    if (state0.sectionHidden || state0.heading !== labels.title) problems.push('comptage : le bloc n\'est pas affiché ou son titre est « ' + state0.heading + ' »');
    if (!state0.joinHidden) problems.push('comptage : le bloc « Analyser par nom » s\'affiche alors qu\'aucune Référence n\'est à relier');
    if (state0.joins || state0.keys.some((k) => /COUNT/.test(k))) problems.push('comptage : une jointure ou une colonne existe avant le clic');
    if (first.length !== 2) problems.push('comptage : ' + first.length + ' carte(s) au lieu de deux (Commandes et Produits ; Retours est toujours 2, jamais proposé) : ' + first.map((c) => c.title).join(' / '));
    const orders = first.find((c) => /Commandes/.test(c.title));
    const listed = first.find((c) => /Produits/.test(c.title));
    if (first.some((c) => /Retours/.test(c.title + c.reason + c.button))) problems.push('comptage : « Retours » est proposé alors que chaque client en a exactement 2');
    if (!orders || !/0/.test(orders.reason) || !/4/.test(orders.reason) || !/Client/.test(orders.reason) || !/Commandes/.test(orders.button)) problems.push('comptage : la carte des commandes ne dit pas la table, la colonne, le minimum (0) et le maximum (4) : ' + JSON.stringify(orders));
    if (!listed || !/Favoris/.test(listed.reason) || !/0/.test(listed.reason) || !/4/.test(listed.reason) || !/liste/.test(listed.title + listed.reason)) problems.push('comptage : la carte de la liste ne dit pas la liste, le minimum et le maximum : ' + JSON.stringify(listed));
    if (orders && (!orders.aria || !/Commandes/.test(orders.aria) || !/Client/.test(orders.aria))) problems.push('comptage : nom accessible du bouton : « ' + (orders && orders.aria) + ' »');

    step = 'un clic sur les commandes';
    await frame.click('#tile-count-list button[data-count="' + (orders ? orders.index : 0) + '"]');
    const linked = await frame.waitForFunction(() => 'Commandes.COUNT(*)' in (GristBI.store.getState().rows[0] || {}), null, { timeout: 8000 }).then(() => true, () => false);
    if (!linked) problems.push('comptage : un clic sur « Commandes » n\'a pas posé la colonne (un clic perdu ?)');
    await frame.waitForTimeout(700);
    const second = await frame.evaluate(() => {
      const active = document.activeElement;
      const done = document.getElementById('tile-count-done');
      const st = GristBI.store.getState();
      return {
        joins: JSON.parse(JSON.stringify(st.joins)), rows: st.rows.length, counts: Object.fromEntries(st.rows.map((r) => [r.id, r['Commandes.COUNT(*)']])),
        extra: Object.keys(st.rows[0]).filter((k) => /^Commandes\./.test(k)),
        cards: Array.from(document.querySelectorAll('#tile-count-list .complete-card button[data-count]')).map((b) => b.textContent),
        done: done.hidden ? '' : done.textContent, sectionHidden: document.getElementById('tile-count').hidden,
        listed: Array.from(document.querySelectorAll('#joins-list .joins-item')).map((li) => li.textContent.replace(/\s+/g, ' ').trim()),
        focusInPanel: !!(active && active.closest && active.closest('#tile-panel')), focusTag: active ? active.tagName : ''
      };
    });
    const wantJoin = JSON.stringify([{ alias: 'Commandes', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }] }]);
    if (JSON.stringify(second.joins) !== wantJoin) problems.push('comptage : jointures posées ' + JSON.stringify(second.joins) + ' au lieu de ' + wantJoin);
    if (second.rows !== 10) problems.push('comptage : ' + second.rows + ' lignes après le clic au lieu de 10 (une ligne par client, jamais une par commande)');
    Object.keys(want.orders).forEach((id) => { if (second.counts[id] !== want.orders[id]) problems.push('comptage : client ' + id + ' : ' + second.counts[id] + ' commande(s) au lieu de ' + want.orders[id]); });
    if (second.extra.join() !== 'Commandes.COUNT(*)') problems.push('comptage : d\'autres colonnes de Commandes sont entrées dans les lignes : ' + second.extra.join(', '));
    if (second.cards.length !== 1 || !/Produits/.test(second.cards[0])) problems.push('comptage : après le clic il reste ' + JSON.stringify(second.cards) + ' (la carte de Produits seule était attendue)');
    if (second.done !== labels.done || second.sectionHidden) problems.push('comptage : la confirmation est « ' + second.done + ' » au lieu de « ' + labels.done + ' »');
    if (second.listed.length !== 1 || second.listed[0].indexOf('Commandes') !== 0) problems.push('comptage : « Tables liées » : ' + JSON.stringify(second.listed));
    if (!second.focusInPanel || second.focusTag === 'BODY') problems.push('comptage : le focus a quitté le panneau (' + second.focusTag + ')');

    step = 'un clic sur la liste';
    await frame.click('#tile-count-list button[data-count]');
    const both = await frame.waitForFunction(() => 'Produits.COUNT(*)' in (GristBI.store.getState().rows[0] || {}) && 'Commandes.COUNT(*)' in (GristBI.store.getState().rows[0] || {}), null, { timeout: 8000 }).then(() => true, () => false);
    if (!both) problems.push('comptage : le clic sur « Produits » n\'a pas posé la colonne, ou a défait celle des commandes');
    await frame.waitForTimeout(700);
    const third = await frame.evaluate(() => {
      const st = GristBI.store.getState();
      const done = document.getElementById('tile-count-done');
      return {
        joins: JSON.parse(JSON.stringify(st.joins)), rows: st.rows.length, counts: Object.fromEntries(st.rows.map((r) => [r.id, r['Produits.COUNT(*)']])),
        orders: Object.fromEntries(st.rows.map((r) => [r.id, r['Commandes.COUNT(*)']])), cards: document.querySelectorAll('#tile-count-list .complete-card').length,
        done: done.hidden ? '' : done.textContent, sectionHidden: document.getElementById('tile-count').hidden,
        focusInPanel: !!(document.activeElement && document.activeElement.closest && document.activeElement.closest('#tile-panel'))
      };
    });
    const wantBoth = JSON.stringify([{ alias: 'Commandes', table: 'Commandes', kind: 'children', primaryColumn: 'id', secondaryColumn: 'Client', measures: [{ fn: 'COUNT', column: '*' }] },
      { alias: 'Produits', table: 'Produits', kind: 'list', primaryColumn: 'Favoris', secondaryColumn: 'id', measures: [{ fn: 'COUNT', column: '*' }] }]);
    if (JSON.stringify(third.joins) !== wantBoth) problems.push('comptage : jointures après les deux clics ' + JSON.stringify(third.joins) + ' au lieu de ' + wantBoth);
    if (third.rows !== 10) problems.push('comptage : ' + third.rows + ' lignes après le 2e clic au lieu de 10');
    Object.keys(want.listed).forEach((id) => { if (third.counts[id] !== want.listed[id]) problems.push('comptage : client ' + id + ' : ' + third.counts[id] + ' produit(s) en favori au lieu de ' + want.listed[id] + ' (répété compté une fois, numéro inconnu ignoré)'); });
    Object.keys(want.orders).forEach((id) => { if (third.orders[id] !== want.orders[id]) problems.push('comptage : client ' + id + ' : les commandes valent ' + third.orders[id] + ' après le 2e clic'); });
    if (third.cards || third.done !== labels.doneList || third.sectionHidden) problems.push('comptage : après le 2e clic : ' + JSON.stringify({ cards: third.cards, done: third.done, sectionHidden: third.sectionHidden }));
    if (!third.focusInPanel) problems.push('comptage : le focus a quitté le panneau après le 2e clic');

    step = 'enregistrement';
    let saved = null;
    for (let i = 0; i < 100 && !saved; i++) {
      saved = await frame.evaluate(async () => {
        const t = await grist.docApi.fetchTable('BI_Dashboard_Config');
        const found = (t.ConfigJSON || []).map((j) => { try { return JSON.parse(j); } catch (e) { return null; } }).find((c) => c && Array.isArray(c.joins) && c.joins.length === 2);
        return found ? found.joins : null;
      }).catch(() => null);
      if (!saved) await frame.waitForTimeout(400);
    }
    if (!saved || JSON.stringify(saved) !== wantBoth) problems.push('comptage : les deux comptages ne sont pas enregistrés avec le rapport : ' + JSON.stringify(saved));

    step = 'fermeture et réouverture';
    await frame.evaluate(() => GristBI.closeTilePanel(false));
    const closed = await frame.evaluate(() => ({ hidden: document.getElementById('tile-count').hidden, done: document.getElementById('tile-count-done').textContent, cards: document.querySelectorAll('#tile-count-list .complete-card').length }));
    if (!closed.hidden || closed.done || closed.cards) problems.push('panneau fermé : le bloc ou sa confirmation restent (' + JSON.stringify(closed) + ')');
    await frame.evaluate(() => GristBI.openTilePanel({ step: 'choose' }));
    await frame.waitForTimeout(1500);
    const reopened = await frame.evaluate(() => ({ hidden: document.getElementById('tile-count').hidden, cards: document.querySelectorAll('#tile-count-list .complete-card').length }));
    if (!reopened.hidden || reopened.cards) problems.push('panneau rouvert : les deux comptages sont posés, rien ne doit être reproposé (' + JSON.stringify(reopened) + ')');

    step = 'retrait';
    // Retirer un comptage (la croix de « Tables liées », rien ne le lit) le rend à la liste des propositions.
    await frame.evaluate(() => { GristBI.closeTilePanel(false); document.getElementById('data-pill').click(); });
    await unfoldJoins(frame);
    await frame.waitForSelector('#joins-list .views-item-delete[data-alias="Commandes"]', { state: 'visible', timeout: 5000 }).catch(() => {});
    await frame.click('#joins-list .views-item-delete[data-alias="Commandes"]');
    const gone = await frame.waitForFunction(() => GristBI.store.getState().joins.length === 1 && !('Commandes.COUNT(*)' in GristBI.store.getState().rows[0]) && 'Produits.COUNT(*)' in GristBI.store.getState().rows[0], null, { timeout: 8000 }).then(() => true, () => false);
    if (!gone) problems.push('comptage : retirer le comptage des commandes n\'a retiré que lui');
    await frame.evaluate(() => { document.getElementById('data-pill').click(); GristBI.openTilePanel({ step: 'choose' }); });
    const back = await frame.waitForSelector('#tile-count-list button[data-count]', { state: 'visible', timeout: 15000 }).then(() => true, () => false);
    const backCards = back ? await cards() : [];
    if (!back || backCards.length !== 1 || !/Commandes/.test(backCards[0].title)) problems.push('comptage : le comptage retiré n\'est pas reproposé (' + JSON.stringify(backCards.map((c) => c.title)) + ')');
    if (!problems.length) verified.push('« Compter les lignes liées » : Clients en table de travail, deux cartes (Commandes de 0 à 4 par client, la liste Favoris de 0 à 4 produits ; Retours, toujours 2, jamais proposé), un VRAI clic sur chacune pose son comptage (une ligne par client, commandes ' + Object.values(want.orders).join(',') + ', produits ' + Object.values(want.listed).join(',') + '), la confirmation prend la place de la carte, le focus reste dans le panneau, enregistré avec le rapport, rien reproposé à la réouverture, la croix de « Tables liées » rend la proposition');
  } catch (e) {
    problems.push('essai interrompu (' + step + ') : ' + String((e && e.message) || e).slice(0, 300));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * Un document dont le rapport d'`Alpha` a deux pages (« Vue générale », « Analyse »), celui de `Beta` une seule (le plus récent), et trois sections de
 * `_grist_Views_section` : la nôtre (7, aucun réglage), une AUTRE vue du même widget (8, avec ses propres réglages) et un autre widget (9).
 */
function openingFixture(origin) {
  const base = startFixture([]);
  const tile = (id, title) => ({ id, type: 'bar', title, dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
  const report = (pages, current) => JSON.stringify({ pages, currentPageId: current });
  base.BI_Dashboard_Config = {
    id: [1, 2], TableId: ['Alpha', 'Beta'], Name: ['Rapport Alpha', 'Rapport Beta'], ReportType: ['rapport', 'rapport'], ModifiedAt: [1700000000, 1750000000], ModifiedBy: ['', ''],
    ConfigJSON: [
      report([{ id: 'p_a1', name: 'Vue générale', tiles: [tile('t_a1', 'Montant par région')] }, { id: 'p_a2', name: 'Analyse', tiles: [tile('t_a2', 'Montant par région, analyse')] }], 'p_a1'),
      report([{ id: 'p_b1', name: 'Bêta', tiles: [tile('t_b1', 'Montant par région, bêta')] }], 'p_b1')
    ]
  };
  const view = (widgetOptions, address) => JSON.stringify({ customView: JSON.stringify(Object.assign({ mode: 'url', url: address || (origin + '/index.html'), access: 'full' }, widgetOptions ? { widgetOptions } : {})), numFrozen: 0 });
  base._grist_Views_section = {
    id: [7, 8, 9], parentId: [1, 2, 3], parentKey: ['custom', 'custom', 'custom'],
    options: [view(null), view({ defaultView: { table: 'Beta', page: 'p_b1', pageName: 'Bêta' }, autre: 'à garder' }), view({ note: 'intacte' }, origin + '/autre-widget/')]
  };
  return base;
}

/**
 * La page d'ouverture d'une vue de Grist (30/11/2026) dans la vraie page : Réglages › « Ouverture de cette vue ». Le widget enregistre LUI-MÊME le
 * réglage dans les options de sa section (jamais le bouton « Enregistrer » de Grist), pour tous ceux qui y arrivent. Le faux Grist (dev-tests/grist-stub.js)
 * rejoue ce que Grist fait des options d'une section (lu dans ses sources, jamais rejoué dans un vrai Grist) : l'écho `onOptions` de SA section seulement.
 *  - `direct` / `framed` : (1) sans réglage, le widget s'ouvre sur le rapport le plus récent (Beta), l'onglet n'est pas marqué ; Grist peut ouvrir les
 *    Réglages par `onEditOptions` ; (2) Alpha, onglet « Analyse », « Ouvrir cette vue sur « Analyse » » (un VRAI clic) : le réglage est écrit dans la
 *    section 7 SEULE (la section d'une autre vue et celle d'un autre widget restent octet pour octet, aucun jeton ne reste), l'onglet est marqué ;
 *    (3) page rechargée (mémoire de table qui dit Beta, rapport le plus récent Beta, dernière page vue « Vue générale ») : le réglage gagne — Alpha, « Analyse » ;
 *    il ne vaut qu'à l'ouverture (revenir sur Alpha après un détour par Beta rend la dernière page vue) ; (4) « Retirer » : plus d'onglet marqué, option retirée
 *    de la section (le reste intact), la page rechargée n'ouvre plus « Analyse » ;
 *  - `denied` : Grist refuse l'écriture (droits) : le message le dit, rien n'est écrit, aucun jeton ne reste ;
 *  - `hosted` : hébergé par un faux GFS : la section des Réglages reste masquée.
 */
async function openingScenario(browser, origin, { mode }) {
  const problems = [];
  const verified = [];
  const framed = mode === 'framed';
  const fixture = openingFixture(origin);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((f) => { window.__gristStubPreseed = f; window.__gristStubSelfSection = 7; }, fixture);
  // Un vrai Grist met un aller-retour à envoyer les options : le widget doit les attendre avant de choisir sa table et sa page.
  await context.addInitScript(() => { window.__gristStubOptionsFirstDelay = 600; window.__gristStubOptionsDelay = 30; });
  if (mode === 'denied') await context.addInitScript(() => { window.__gristStubDenySections = true; });
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => { console.error('[CSP] ' + e.violatedDirective + ' bloqué : ' + (e.blockedURI || e.sample || '')); });
  });
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  const frameOf = async () => (framed || mode === 'hosted' ? (await (await page.waitForSelector('#app')).contentFrame()) : page.mainFrame());
  const opened = async (frame) => {
    await frame.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.store && GristBI.store.getState().rows.length > 0
      && document.getElementById('table-select').value !== '' && document.querySelector('.page-tab.active'), null, { timeout: 30000 });
    await frame.waitForTimeout(500);
    return frame.evaluate(() => ({
      table: document.getElementById('table-select').value,
      page: document.querySelector('.page-tab.active').dataset.pageId,
      marked: Array.from(document.querySelectorAll('.page-tab[data-opening]')).map((b) => b.dataset.pageId),
      sectionHidden: document.getElementById('settings-opening-section').hidden,
      status: document.getElementById('opening-status').textContent,
      note: document.getElementById('opening-note').textContent,
      clearHidden: document.getElementById('opening-clear').hidden
    }));
  };
  const expectState = (got, want, label) => {
    for (const k of Object.keys(want)) if (JSON.stringify(got[k]) !== JSON.stringify(want[k])) problems.push(label + ' : ' + k + ' = ' + JSON.stringify(got[k]) + ', attendu ' + JSON.stringify(want[k]));
  };
  const sectionRows = (frame) => frame.evaluate(async () => {
    const t = await grist.docApi.fetchTable('_grist_Views_section');
    return t.id.map((id, i) => ({ id, parentId: t.parentId[i], parentKey: t.parentKey[i], options: t.options[i] }));
  });
  const widgetOptionsOf = (row) => { const v = JSON.parse(JSON.parse(row.options).customView); return v.widgetOptions; };
  const pickTable = async (frame, name) => {
    await frame.click('#data-pill');
    await frame.click('#table-select');
    await frame.fill('#table-select', name);
    await frame.press('#table-select', 'Enter');
    await frame.waitForFunction((n) => document.getElementById('table-select').value === n && GristBI.store.getState().rows.length > 0, name, { timeout: 15000 });
    await frame.waitForTimeout(600);
  };
  const openSettings = async (frame) => {
    await frame.click('#open-settings');
    await frame.waitForSelector('#settings-modal', { state: 'visible', timeout: 5000 });
  };
  const closeSettings = async (frame) => {
    await frame.click('#settings-close');
    await frame.waitForSelector('#settings-modal', { state: 'hidden', timeout: 5000 });
  };
  // Une page rechargée « voit » les sections telles que le document les a : le faux Grist ne garde rien d'une page à l'autre, on lui rend celles de la page d'avant.
  const carry = async (sections) => {
    const table = { id: sections.map((r) => r.id), parentId: sections.map((r) => r.parentId), parentKey: sections.map((r) => r.parentKey), options: sections.map((r) => r.options) };
    await context.addInitScript((s) => { window.__gristStubPreseed = Object.assign({}, window.__gristStubPreseed, { _grist_Views_section: s }); }, table);
  };
  const noProbe = (rows, label) => { if (rows.some((r) => /gristBiProbe/.test(r.options))) problems.push(label + ' : un jeton de la poignée de main est resté dans le document'); };
  try {
    if (mode === 'hosted') {
      await page.goto(origin + '/__host.html?app=%2Findex.html&gfs=0', { waitUntil: 'load' });
      const frame = await frameOf();
      await frame.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.api, null, { timeout: 25000 });
      await frame.waitForTimeout(6500); // le faux GFS ne répond pas au contexte : le lien attend ses 5 secondes
      await frame.waitForFunction(() => GristBI.store.getState().rows.length > 0, null, { timeout: 30000 });
      const hidden = await frame.evaluate(() => document.getElementById('settings-opening-section').hidden);
      if (!hidden) problems.push('hébergé par GFS : la section « Ouverture de cette vue » est visible (le cadre n\'a pas l\'adresse que Grist connaît)');
      verified.push('hébergé par un faux GFS : la section des Réglages reste masquée, le rapport s\'ouvre');
      return { problems, verified };
    }

    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = await frameOf();
    const first = await opened(frame);
    expectState(first, { table: 'Beta', page: 'p_b1', marked: [], sectionHidden: false, clearHidden: true }, 'sans réglage');
    if (!first.status) problems.push('sans réglage : le statut de la section est vide');
    verified.push('sans réglage : le rapport le plus récent (Beta), aucun onglet marqué, la section des Réglages est proposée');
    const edit = await frame.evaluate(() => typeof window.__gristStubReadySettings === 'object' && typeof window.__gristStubReadySettings.onEditOptions === 'function');
    if (!edit) problems.push('le widget ne déclare pas onEditOptions à grist.ready (le bouton « Ouvrir la configuration » de Grist)');
    else {
      await frame.evaluate(() => window.__gristStubReadySettings.onEditOptions());
      const shown = await frame.evaluate(() => ({ open: !document.getElementById('settings-modal').hidden, unfolded: document.getElementById('settings-opening-section').open }));
      if (!shown.open || !shown.unfolded) problems.push('onEditOptions n\'ouvre pas les Réglages sur « Ouverture de cette vue » dépliée : ' + JSON.stringify(shown));
      else { verified.push('onEditOptions ouvre les Réglages'); await closeSettings(frame); }
    }
    const before = await sectionRows(frame);

    if (mode === 'denied') {
      await openSettings(frame);
      await unfoldSetting(frame, 'opening');
      await frame.click('#opening-set');
      await frame.waitForFunction(() => /./.test(document.getElementById('opening-note').textContent) && !/Recherche|Looking/.test(document.getElementById('opening-note').textContent), null, { timeout: 15000 });
      const note = await frame.evaluate(() => ({ text: document.getElementById('opening-note').textContent, want: GristBI.i18n.t('opening.error.denied'), status: document.getElementById('opening-status').textContent }));
      if (note.text !== note.want) problems.push('refus de Grist : message « ' + note.text + ' », attendu « ' + note.want + ' »');
      const after = await sectionRows(frame);
      if (JSON.stringify(after) !== JSON.stringify(before)) problems.push('refus de Grist : le document a changé');
      noProbe(after, 'refus de Grist');
      const marked = await frame.evaluate(() => document.querySelectorAll('.page-tab[data-opening]').length);
      if (marked) problems.push('refus de Grist : un onglet est marqué');
      verified.push('droits refusés : le message le dit, rien n\'est écrit, aucun onglet marqué, aucun jeton');
      return { problems, verified };
    }

    // (2) Alpha, onglet « Analyse », un vrai clic sur « Ouvrir cette vue sur « Analyse » ».
    await pickTable(frame, 'Alpha');
    await frame.click('.page-tab[data-page-id="p_a2"]');
    await frame.waitForTimeout(300);
    await openSettings(frame);
    const label = await frame.evaluate(() => document.getElementById('opening-set').textContent);
    if (!/Analyse/.test(label)) problems.push('le bouton ne dit pas la page : « ' + label + ' »');
    await unfoldSetting(frame, 'opening');
    await frame.click('#opening-set');
    await frame.waitForFunction(() => /Analyse/.test(document.getElementById('opening-status').textContent) && document.querySelector('.page-tab[data-opening]'), null, { timeout: 20000 });
    const set = await opened(frame);
    expectState(set, { table: 'Alpha', page: 'p_a2', marked: ['p_a2'], clearHidden: false }, 'réglage posé');
    if (!/Analyse/.test(set.note)) problems.push('réglage posé : la note ne nomme pas la page : « ' + set.note + ' »');
    const disabled = await frame.evaluate(() => document.getElementById('opening-set').getAttribute('aria-disabled') === 'true');
    if (!disabled) problems.push('réglage posé : le bouton reste actif alors que cette page est déjà la page d\'ouverture');
    const written = await sectionRows(frame);
    const mine = widgetOptionsOf(written.find((r) => r.id === 7));
    if (JSON.stringify(mine) !== JSON.stringify({ defaultView: { table: 'Alpha', page: 'p_a2', pageName: 'Analyse' } })) problems.push('section 7 : options ' + JSON.stringify(mine));
    for (const id of [8, 9]) {
      if (written.find((r) => r.id === id).options !== before.find((r) => r.id === id).options) problems.push('la section ' + id + ' (autre vue / autre widget) a été modifiée');
    }
    if (JSON.parse(written.find((r) => r.id === 7).options).numFrozen !== 0) problems.push('section 7 : les autres options de la ligne ont été perdues');
    noProbe(written, 'après l\'écriture');
    const echoes = await frame.evaluate(() => window.__gristStubOptionsEchoes || 0);
    if (echoes < 2) problems.push('Grist n\'a pas renvoyé les options après l\'écriture (' + echoes + ' message(s))');
    verified.push('un vrai clic enregistre « Analyse » dans la section de cette vue seule (autre vue et autre widget intacts, aucun jeton), l\'onglet est marqué');
    await closeSettings(frame);

    // (3) Page rechargée : le réglage passe avant la mémoire de table (Beta), le rapport le plus récent (Beta) et la dernière page vue (« Vue générale »).
    await carry(written);
    if (!framed) await frame.evaluate(() => localStorage.setItem('gristbi_last_table', 'Beta'));
    await page.reload({ waitUntil: 'load' });
    frame = await frameOf();
    const reopened = await opened(frame);
    expectState(reopened, { table: 'Alpha', page: 'p_a2', marked: ['p_a2'] }, 'page rechargée');
    verified.push('page rechargée : ouverte sur Alpha, « Analyse » (avant la mémoire de table, le rapport le plus récent et la dernière page vue)');
    // Il ne vaut qu'à l'ouverture : après un détour par Beta, Alpha rend sa dernière page vue.
    await frame.click('.page-tab[data-page-id="p_a1"]');
    await frame.waitForTimeout(300);
    await pickTable(frame, 'Beta');
    await pickTable(frame, 'Alpha');
    const back = await opened(frame);
    if (back.page !== 'p_a1') problems.push('revenir sur Alpha après un détour : page « ' + back.page + ' », attendu la dernière page vue (p_a1) : le réglage ne vaut qu\'à l\'ouverture');
    else verified.push('le réglage ne vaut qu\'à l\'ouverture (revenir sur Alpha rend la dernière page vue)');

    // (4) « Retirer ».
    await openSettings(frame);
    await unfoldSetting(frame, 'opening');
    await frame.click('#opening-clear');
    await frame.waitForFunction(() => !document.querySelector('.page-tab[data-opening]') && document.getElementById('opening-clear').hidden, null, { timeout: 20000 });
    const cleared = await sectionRows(frame);
    const left = widgetOptionsOf(cleared.find((r) => r.id === 7));
    if (left !== undefined) problems.push('« Retirer » : la section 7 garde des options : ' + JSON.stringify(left));
    for (const id of [8, 9]) {
      if (cleared.find((r) => r.id === id).options !== before.find((r) => r.id === id).options) problems.push('« Retirer » : la section ' + id + ' a été modifiée');
    }
    noProbe(cleared, 'après « Retirer »');
    await closeSettings(frame);
    await carry(cleared);
    await page.reload({ waitUntil: 'load' });
    frame = await frameOf();
    const plain = await opened(frame);
    if (plain.marked.length || plain.page === 'p_a2' && plain.table === 'Alpha' && false) problems.push('après « Retirer » : un onglet reste marqué : ' + JSON.stringify(plain.marked));
    if (plain.page === 'p_a2') problems.push('après « Retirer » : la page rechargée s\'ouvre encore sur « Analyse »');
    verified.push('« Retirer » : option retirée de la section (le reste intact), onglet démarqué, la page rechargée n\'ouvre plus « Analyse »');
  } catch (e) {
    problems.push('essai interrompu : ' + String((e && e.message) || e).slice(0, 300));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

// Consigne GFS 031 (01/12/2026) : taguer une personne dans un commentaire. Vrais gestes (frappe, clic) dans la page directe ; le choix de la personne est un FAUX
// `GfsLink` posé sur l'état de l'app : on joue ce que l'app en fait (y compris face à un GFS dont le kit n'a pas `choosePerson`), pas l'annuaire de GFS. Le même geste avec
// le VRAI kit (0.32.0) face à un faux GFS qui répond : `gfsPersonScenario` plus bas.
async function commentTagScenario(browser, origin) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, joinFixture());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (!isPageCancel(text, true)) problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  try {
    await page.goto(origin + '/index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 30000 });
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      window.__notices = [];
      window.__picks = [];
      GristBI.dialogs.notice = (o) => { window.__notices.push(String(o && o.message)); return Promise.resolve(); };
      // Les questions à deux boutons (consigne 039) : notées, réponse posée par l'essai (`false` = « Fermer »).
      window.__confirms = [];
      window.__confirmAnswer = false;
      GristBI.dialogs.confirm = (o) => { window.__confirms.push({ message: String(o && o.message), confirmLabel: String(o && o.confirmLabel), cancelLabel: String(o && o.cancelLabel) }); return Promise.resolve(window.__confirmAnswer); };
      GristBI.store.addTile({ id: 't-comment', type: 'bar', title: 't-comment', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.mainParts.openCommentsModal(GristBI.store.getState().tiles.find((t) => t.id === 't-comment'));
    });
    await page.waitForSelector('#comments-modal:not([hidden])');
    const author = await page.$('#comment-author');
    if (!(await author.evaluate((el) => el.readOnly))) await author.fill('Test');
    const value = () => page.$eval('#comment-text', (el) => el.value);
    const clear = async () => { await page.fill('#comment-text', ''); await page.click('#comment-text'); };
    const hostLink = (extra) => page.evaluate((withPick) => {
      const link = { hosted: true, storageGet: () => '', storageSet: () => {} };
      if (withPick) link.choosePerson = (o) => { window.__picks.push(o); return window.__nextPick(); };
      GristBI.mainParts.S.gfsLink = link;
    }, extra);
    const setNext = (code) => page.evaluate((c) => { window.__nextPick = new Function('return (' + c + ')'); }, code);

    // 1. L'app seule (aucun GFS) puis hébergée par un GFS dont le kit ne sait pas `choosePerson` : le « @ » reste du texte, rien ne s'ouvre.
    await page.evaluate(() => { GristBI.mainParts.S.gfsLink = null; });
    await clear();
    await page.keyboard.type('Bonjour @');
    if ((await value()) !== 'Bonjour @') problems.push('app seule : le « @ » a été remplacé (« ' + (await value()) + ' »)');
    await hostLink(false);
    await clear();
    await page.keyboard.type('Bonjour @');
    if ((await value()) !== 'Bonjour @') problems.push('kit sans choosePerson : le « @ » a été remplacé (« ' + (await value()) + ' »)');
    if ((await page.evaluate(() => window.__picks.length)) !== 0) problems.push('un choix de personne a été demandé sans GFS ou sans choosePerson');
    verified.push('app seule et kit sans choosePerson : le « @ » reste du texte');

    // 2. Hébergée : un « @ » en début de mot ouvre le choix, et devient `@[Nom](adresse)` (le `]` du nom est retiré), la frappe continue après.
    await hostLink(true);
    await setNext("Promise.resolve({ nom: 'Anne ] Martin', email: 'anne@exemple.test' })");
    await clear();
    await page.keyboard.type('Salut @');
    await page.waitForFunction(() => document.getElementById('comment-text').value.includes('@['), null, { timeout: 5000 }).catch(() => {});
    const expected = 'Salut @[Anne Martin](anne@exemple.test) ';
    if ((await value()) !== expected) problems.push('tag mal écrit : « ' + (await value()) + ' », attendu « ' + expected + ' »');
    const picks = await page.evaluate(() => window.__picks.slice());
    if (picks.length !== 1 || !/^(Taguer une personne|Tag a person)$/.test(String(picks[0] && picks[0].titre))) problems.push('choosePerson mal appelé : ' + JSON.stringify(picks));
    await page.keyboard.type('merci');
    if ((await value()) !== expected + 'merci') problems.push('la frappe ne continue pas après le tag : « ' + (await value()) + ' »');
    verified.push('« @ » en début de mot : choosePerson({ titre }) puis @[Nom](adresse), le `]` du nom retiré, la frappe continue');

    // 3. Un VRAI clic sur « Ajouter » : la valeur stockée est le texte, la liste montre une pastille (nom en texte, adresse en infobulle).
    await page.click('#comment-form .gf-btn-primary');
    await page.waitForFunction((t) => GristBI.store.getState().comments.some((c) => c.Text === t), expected + 'merci', { timeout: 8000 })
      .catch(() => problems.push('le commentaire tagué n\'est pas dans le store'));
    const shown = await page.evaluate(() => ({
      tags: [...document.querySelectorAll('#comments-list .comment-tag')].map((el) => ({ text: el.textContent, title: el.getAttribute('title') })),
      text: (document.querySelector('#comments-list .comment-text') || {}).textContent || '',
    }));
    if (JSON.stringify(shown.tags) !== JSON.stringify([{ text: 'Anne Martin', title: 'anne@exemple.test' }])) problems.push('pastille attendue « Anne Martin » / anne@exemple.test, vu ' + JSON.stringify(shown.tags));
    if (/@\[|\]\(/.test(shown.text) || !/Salut/.test(shown.text) || !/merci/.test(shown.text)) problems.push('texte affiché : « ' + shown.text + ' »');
    verified.push('un vrai clic enregistre le texte, la liste le montre en pastille (nom + adresse en infobulle)');

    // 4. Annulé (null) : le « @ » reste du texte ; la frappe continue.
    await setNext('Promise.resolve(null)');
    await clear();
    await page.keyboard.type('Ok @');
    await page.waitForTimeout(300);
    await page.keyboard.type('x');
    if ((await value()) !== 'Ok @x') problems.push('choix annulé : « ' + (await value()) + ' », attendu « Ok @x »');
    // 5. Une personne sans adresse : aucun tag, la personne est prévenue.
    await setNext("Promise.resolve({ nom: 'Bob' })");
    await clear();
    await page.keyboard.type('@');
    await page.waitForFunction(() => window.__confirms.length > 0, null, { timeout: 5000 }).catch(() => problems.push('personne sans adresse : aucune question à la personne'));
    if ((await value()) !== '@') problems.push('personne sans adresse : un tag a été écrit (« ' + (await value()) + ' »)');
    const asked = await page.evaluate(() => window.__confirms.slice());
    if (!asked.length || !/adresse|address/i.test(asked[0].message)) problems.push('message de la personne sans adresse : ' + JSON.stringify(asked));
    else if (!/^(Choisir une autre personne|Choose another person)$/.test(asked[0].confirmLabel) || !/^(Fermer|Close)$/.test(asked[0].cancelLabel)) problems.push('boutons de la personne sans adresse : ' + JSON.stringify(asked[0]));
    if ((await page.evaluate(() => window.__picks.length)) !== 3) problems.push('« Fermer » : le choix ne doit pas se rouvrir (' + (await page.evaluate(() => window.__picks.length)) + ' appels)');
    // 5b. « Choisir une autre personne » : le second choix part tout de suite, la personne suivante est taguée (une boucle, jamais un second « @ » à retaper).
    await page.evaluate(() => { window.__confirmAnswer = true; window.__confirms.length = 0; window.__queue = [{ nom: 'Bob' }, { nom: 'Dana', email: 'dana@exemple.test' }]; window.__nextPick = () => Promise.resolve(window.__queue.shift()); });
    await clear();
    await page.keyboard.type('@');
    await page.waitForFunction(() => document.getElementById('comment-text').value.includes('@['), null, { timeout: 5000 }).catch(() => problems.push('« Choisir une autre personne » : la personne suivante n\'a pas été taguée'));
    if ((await value()) !== '@[Dana](dana@exemple.test) ') problems.push('« Choisir une autre personne » : « ' + (await value()) + ' »');
    await page.evaluate(() => { window.__confirmAnswer = false; window.__confirms.length = 0; });
    // 6. Un « @ » au milieu d'un mot (adresse e-mail tapée à la main) n'ouvre rien ; un refus du kit laisse le « @ ».
    const before = await page.evaluate(() => window.__picks.length);
    await clear();
    await page.keyboard.type('a@');
    if ((await page.evaluate(() => window.__picks.length)) !== before) problems.push('« a@ » au milieu d\'un mot a ouvert le choix');
    await setNext("Promise.reject(new Error('GFS absent'))");
    await clear();
    await page.keyboard.type('@');
    await page.waitForFunction(() => window.__confirms.length > 0, null, { timeout: 5000 }).catch(() => problems.push('choix en échec : rien n\'est dit à la personne'));
    if ((await value()) !== '@') problems.push('choix refusé : « ' + (await value()) + ' »');
    const failedAsk = await page.evaluate(() => window.__confirms.slice());
    if (!failedAsk.length || !/^(Réessayer|Retry)$/.test(failedAsk[0].confirmLabel)) problems.push('échec du choix : « Réessayer » attendu, vu ' + JSON.stringify(failedAsk));
    verified.push('annulé, sans adresse (question à deux boutons, puis « Choisir une autre personne »), « a@ » au milieu d\'un mot, échec du choix dit avec « Réessayer » : jamais de tag écrit à tort');

    // 7. Un nom qui est du balisage : montré comme TEXTE dans la pastille, jamais exécuté.
    await setNext("Promise.resolve({ nom: '<img src=x onerror=\"window.__pwn=1\">', email: 'e@x.fr' })");
    await clear();
    await page.keyboard.type('@');
    await page.waitForFunction(() => document.getElementById('comment-text').value.includes('@['), null, { timeout: 5000 }).catch(() => {});
    await page.click('#comment-form .gf-btn-primary');
    await page.waitForFunction(() => GristBI.store.getState().comments.filter((c) => /<img/.test(c.Text)).length === 1, null, { timeout: 8000 }).catch(() => problems.push('le commentaire à nom hostile n\'est pas enregistré'));
    const hostile = await page.evaluate(() => ({ imgs: document.querySelectorAll('#comments-list img').length, pwn: window.__pwn === 1, tags: [...document.querySelectorAll('#comments-list .comment-tag')].map((el) => el.textContent) }));
    if (hostile.imgs || hostile.pwn) problems.push('un nom de personne a été exécuté comme du balisage : ' + JSON.stringify(hostile));
    if (!hostile.tags.some((t) => t.indexOf('<img') === 0)) problems.push('la pastille du nom hostile n\'affiche pas le texte : ' + JSON.stringify(hostile.tags));
    verified.push('un nom qui est du balisage reste du texte (aucune image, aucun script)');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}

// Consigne GFS 032 (01/12/2026) : le même geste, mais avec le VRAI kit (0.32.0, `kit/js/gfs-link.js`) face à un faux GFS qui répond (`/__gfs.html` : il donne le contexte
// avec `role.proprietaire` et répond à `choisirPersonne` comme GFS). Rien n'est simulé côté app : `GfsLink` est celui que le kit construit, `choosePerson` fait un vrai appel
// `postMessage`, la réponse passe par `normalizePerson`. Ce que le faux GFS ne prouve pas : l'annuaire réel et la fenêtre de GFS.
async function gfsPersonScenario(browser, origin) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, joinFixture());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  const warnings = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); else if (m.type() === 'warning') warnings.push(m.text()); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (!isPageCancel(text, true)) problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  try {
    await page.goto(origin + '/__gfs.html?role=true', { waitUntil: 'load' });
    const frame = await (await page.waitForSelector('#app')).contentFrame();
    await frame.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 30000 });
    await frame.waitForTimeout(400);

    // 1. Le lien est celui du kit épinglé : hébergé, `choosePerson` connu, le rôle lu dans le contexte.
    const link = await frame.evaluate(() => {
      const l = GristBI.mainParts.S.gfsLink;
      return { hosted: l && l.hosted, choose: typeof (l && l.choosePerson), role: l && l.context() && l.context().role };
    });
    if (!link.hosted || link.choose !== 'function') problems.push('le lien du kit : hosted=' + link.hosted + ', choosePerson=' + link.choose + ' (le kit épinglé devrait être celui de la 0.32.0)');
    if (!link.role || link.role.proprietaire !== true) problems.push('le rôle du contexte : ' + JSON.stringify(link.role) + ', attendu proprietaire = true');
    verified.push('vrai kit : hébergé, choosePerson est une fonction, role.proprietaire = true lu dans le contexte');

    await frame.evaluate(() => {
      window.__notices = [];
      GristBI.store.addTile({ id: 't-comment', type: 'bar', title: 't-comment', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.mainParts.openCommentsModal(GristBI.store.getState().tiles.find((t) => t.id === 't-comment'));
    });
    await frame.waitForSelector('#comments-modal:not([hidden])');
    const author = await frame.$('#comment-author');
    if (!(await author.evaluate((el) => el.readOnly))) await author.fill('Test');
    const value = () => frame.$eval('#comment-text', (el) => el.value);
    const clear = async () => { await frame.fill('#comment-text', ''); await frame.click('#comment-text'); };
    const answers = (list) => page.evaluate((l) => { window.__personAnswers.push(...l); }, list);
    const picks = () => page.evaluate(() => window.__calls.filter((c) => c.nom === 'choisirPersonne'));

    // 2. Un « @ » en début de mot : un vrai appel `choisirPersonne` { titre }, la réponse de GFS (avec ses champs en plus) devient @[Nom](adresse), la frappe continue.
    await answers([{ nom: ' Anne ] Martin ', email: 'anne@exemple.test', titre: 'Cheffe de service', telephone: '01 02 03', annuaire: 'Siège', ligne: 12 }]);
    await clear();
    await page.keyboard.type('Salut @');
    await frame.waitForFunction(() => document.getElementById('comment-text').value.includes('@['), null, { timeout: 5000 }).catch(() => {});
    const expected = 'Salut @[Anne Martin](anne@exemple.test) ';
    if ((await value()) !== expected) problems.push('tag mal écrit : « ' + (await value()) + ' », attendu « ' + expected + ' »');
    const first = await picks();
    if (first.length !== 1 || !first[0].args || !/^(Taguer une personne|Tag a person)$/.test(String(first[0].args.titre)) || Object.keys(first[0].args).join() !== 'titre') problems.push('appel à GFS : ' + JSON.stringify(first));
    await page.keyboard.type('merci');
    if ((await value()) !== expected + 'merci') problems.push('la frappe ne continue pas après le tag : « ' + (await value()) + ' »');
    verified.push('« @ » : un vrai appel choisirPersonne({ titre }), la réponse de GFS devient @[Nom](adresse) (le `]` retiré, aucun autre champ de la fiche écrit), la frappe continue');

    // 3. Un VRAI clic sur « Ajouter » : le texte est enregistré, la liste montre la pastille.
    await frame.click('#comment-form .gf-btn-primary');
    await frame.waitForFunction((t) => GristBI.store.getState().comments.some((c) => c.Text === t), expected + 'merci', { timeout: 8000 }).catch(() => problems.push('le commentaire tagué n\'est pas dans le store'));
    const shown = await frame.evaluate(() => [...document.querySelectorAll('#comments-list .comment-tag')].map((el) => ({ text: el.textContent, title: el.getAttribute('title') })));
    if (JSON.stringify(shown) !== JSON.stringify([{ text: 'Anne Martin', title: 'anne@exemple.test' }])) problems.push('pastille attendue « Anne Martin » / anne@exemple.test, vu ' + JSON.stringify(shown));
    verified.push('un vrai clic enregistre le texte, pastille « Anne Martin » (adresse en infobulle)');

    // 4. Annulé (GFS rend null) : le « @ » reste du texte.
    await answers([null]);
    await clear();
    await page.keyboard.type('Ok @');
    await frame.waitForTimeout(400);
    await page.keyboard.type('x');
    if ((await value()) !== 'Ok @x') problems.push('choix annulé : « ' + (await value()) + ' », attendu « Ok @x »');
    if ((await picks()).length !== 2) problems.push('le choix annulé n\'a pas fait un appel à GFS : ' + (await picks()).length + ' appel(s) en tout');

    // 5. Une personne sans adresse : GFS la rend avec un `email` vide -> aucun tag. Une vraie fenêtre du kit le dit ET propose « Choisir une autre personne » (règle 17 du
    //    guide des apps de GFS, « jamais d'impasse », consigne 039) : « Fermer » ne rouvre rien, un VRAI clic sur le bouton fait un second `choisirPersonne`.
    const dialogButtons = () => frame.$$eval('#pp-dialog-modal:not([hidden]) button', (els) => els.map((el) => el.textContent.trim()));
    const closeDialog = async (label) => {
      await frame.click('#pp-dialog-modal button:has-text("' + label + '")');
      await frame.waitForSelector('#pp-dialog-modal', { state: 'hidden', timeout: 3000 }).catch(() => problems.push('la fenêtre ne se ferme pas après « ' + label + ' »'));
    };
    const ANOTHER = /^(Choisir une autre personne|Choose another person)$/;
    const CLOSE = /^(Fermer|Close)$/;
    await answers([{ nom: 'Bob', email: '', titre: 'Chef', telephone: '', annuaire: 'Siège' }]);
    await clear();
    const callsBeforeNoAddress = (await picks()).length;
    await page.keyboard.type('@');
    const notice = await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => null);
    if (!notice) problems.push('personne sans adresse : aucune fenêtre ne le dit');
    else {
      const text = await notice.innerText();
      if (!/adresse|address/i.test(text)) problems.push('la fenêtre de la personne sans adresse ne parle pas d\'adresse : « ' + text.slice(0, 160) + ' »');
      const buttons = await dialogButtons();
      if (!buttons.some((b) => ANOTHER.test(b)) || !buttons.some((b) => CLOSE.test(b))) problems.push('personne sans adresse : la fenêtre doit proposer « Choisir une autre personne » et « Fermer », vu ' + JSON.stringify(buttons));
      await closeDialog(buttons.find((b) => CLOSE.test(b)) || 'Fermer');
    }
    if ((await value()) !== '@') problems.push('personne sans adresse : un tag a été écrit (« ' + (await value()) + ' »)');
    if ((await picks()).length - callsBeforeNoAddress !== 1) problems.push('« Fermer » ne devait pas rouvrir le choix : ' + ((await picks()).length - callsBeforeNoAddress) + ' appel(s)');
    verified.push('annulé, personne sans adresse (fenêtre du kit à deux boutons, « Fermer » ne rouvre rien) : jamais de tag écrit');

    // 5b. Le même cas, puis « Choisir une autre personne » : un VRAI clic, un second appel à GFS, la personne suivante est taguée.
    await answers([{ nom: 'Bob', email: '', titre: '', telephone: '', annuaire: '' }, { nom: 'Dana', email: 'dana@exemple.test', titre: '', telephone: '', annuaire: '' }]);
    await clear();
    const callsBeforeAnother = (await picks()).length;
    await page.keyboard.type('Cc @');
    await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('Bob sans adresse : la fenêtre ne s\'ouvre pas'));
    const buttonsB = await dialogButtons();
    const anotherLabel = buttonsB.find((b) => ANOTHER.test(b));
    if (!anotherLabel) problems.push('« Choisir une autre personne » absent : ' + JSON.stringify(buttonsB));
    else {
      await frame.click('#pp-dialog-modal button:has-text("' + anotherLabel + '")');
      await frame.waitForFunction(() => document.getElementById('comment-text').value.includes('@['), null, { timeout: 5000 }).catch(() => problems.push('la personne suivante n\'a pas été taguée'));
    }
    if ((await value()) !== 'Cc @[Dana](dana@exemple.test) ') problems.push('« Choisir une autre personne » : « ' + (await value()) + ' », attendu « Cc @[Dana](dana@exemple.test) »');
    if ((await picks()).length - callsBeforeAnother !== 2) problems.push('« Choisir une autre personne » : ' + ((await picks()).length - callsBeforeAnother) + ' appel(s) à GFS, attendu 2 (Bob, puis Dana)');
    verified.push('personne sans adresse puis « Choisir une autre personne » (vrai clic) : un second appel choisirPersonne, la suivante est taguée');

    // 6. GFS refuse (l'app n'a pas `actions.personnes.choisir`, ou autre) : le « @ » reste du texte, un avertissement en console ET une phrase à la personne (jamais seulement la console).
    const warnsBefore = warnings.length;
    await answers([{ erreur: { code: 'GFS_REFUSE', message: 'Cette app ne déclare pas actions.personnes.choisir' } }]);
    await clear();
    await page.keyboard.type('@');
    const refusedBox = await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => null);
    if (!refusedBox) problems.push('choix refusé par GFS : aucune phrase ne le dit à la personne');
    else {
      const text = await refusedBox.innerText();
      if (!/pas disponible|not available/i.test(text) || /actions\.personnes/.test(text)) problems.push('phrase du refus de GFS : « ' + text.slice(0, 200) + ' »');
      await closeDialog((await dialogButtons()).find((b) => !ANOTHER.test(b)) || 'Fermer');
    }
    if ((await value()) !== '@') problems.push('choix refusé par GFS : « ' + (await value()) + ' »');
    if (!warnings.slice(warnsBefore).some((w) => /choix d'une personne à taguer impossible/.test(w))) problems.push('le refus de GFS n\'est pas dit en console (avertissement)');
    // 6b. Un autre échec (GFS n'a pas répondu, erreur) : « Réessayer » = un second appel, qui aboutit ; « Fermer » = rien de plus.
    await answers([{ erreur: { code: 'GFS_ECHEC', message: 'panne' } }, { nom: 'Eli', email: 'eli@exemple.test', titre: '', telephone: '', annuaire: '' }]);
    await clear();
    const callsBeforeRetry = (await picks()).length;
    await page.keyboard.type('@');
    await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('échec du choix : aucune phrase ne le dit'));
    const buttonsF = await dialogButtons();
    const retryLabel = buttonsF.find((b) => /^(Réessayer|Retry)$/.test(b));
    if (!retryLabel || !buttonsF.some((b) => CLOSE.test(b))) problems.push('échec du choix : « Réessayer » et « Fermer » attendus, vu ' + JSON.stringify(buttonsF));
    else {
      await frame.click('#pp-dialog-modal button:has-text("' + retryLabel + '")');
      await frame.waitForFunction(() => document.getElementById('comment-text').value.includes('@['), null, { timeout: 5000 }).catch(() => problems.push('« Réessayer » n\'a pas abouti'));
    }
    if ((await value()) !== '@[Eli](eli@exemple.test) ') problems.push('« Réessayer » : « ' + (await value()) + ' »');
    if ((await picks()).length - callsBeforeRetry !== 2) problems.push('« Réessayer » : ' + ((await picks()).length - callsBeforeRetry) + ' appel(s), attendu 2');
    await answers([{ erreur: { code: 'GFS_ECHEC', message: 'panne' } }]);
    await clear();
    const callsBeforeGiveUp = (await picks()).length;
    await page.keyboard.type('@');
    await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('2e échec : aucune phrase'));
    await closeDialog((await dialogButtons()).find((b) => CLOSE.test(b)) || 'Fermer');
    await frame.waitForTimeout(300);
    if ((await picks()).length - callsBeforeGiveUp !== 1 || (await value()) !== '@') problems.push('« Fermer » après un échec : ' + ((await picks()).length - callsBeforeGiveUp) + ' appel(s), texte « ' + (await value()) + ' »');
    // 7. Un « @ » au milieu d'un mot (adresse tapée à la main) n'ouvre rien.
    const callsBefore = (await picks()).length;
    await clear();
    await page.keyboard.type('a@');
    await frame.waitForTimeout(300);
    if ((await picks()).length !== callsBefore) problems.push('« a@ » au milieu d\'un mot a ouvert le choix');
    verified.push('refus de GFS (GFS_REFUSE) : le « @ » reste, une phrase à la personne (plus seulement la console) ; autre échec : « Réessayer » (un second appel qui aboutit) ou « Fermer » ; « a@ » n\'ouvre rien');

    // 8. Deux « @ » pendant que la fenêtre de GFS est ouverte : UN seul appel (le kit refuserait le second), un seul tag.
    await answers([{ delai: 900, personne: { nom: 'Carl', email: 'carl@exemple.test', titre: '', telephone: '', annuaire: '' } }]);
    await clear();
    const callsBeforeTwo = (await picks()).length;
    await page.keyboard.type('@');
    await page.keyboard.type(' @');
    await frame.waitForFunction(() => document.getElementById('comment-text').value.includes('@['), null, { timeout: 5000 }).catch(() => problems.push('le tag de Carl n\'a pas été écrit'));
    await frame.waitForTimeout(300);
    const twoCalls = (await picks()).length - callsBeforeTwo;
    const twoTags = ((await value()).match(/@\[/g) || []).length;
    if (twoCalls !== 1 || twoTags !== 1) problems.push('deux « @ » pendant le choix : ' + twoCalls + ' appel(s), ' + twoTags + ' tag(s) (« ' + (await value()) + ' »)');
    verified.push('deux « @ » pendant que la fenêtre de GFS est ouverte : un seul appel, un seul tag');

    // 9. L'app SEULE avec le même vrai kit (aucun `gfs=` dans l'adresse) : `choosePerson` existe mais le lien n'est pas hébergé -> le « @ » reste du texte, rien n'est demandé à personne.
    const alone = await context.newPage();
    alone.on('console', (m) => { if (m.type() === 'error') problems.push('app seule, console : ' + m.text().slice(0, 240)); });
    alone.on('pageerror', (e) => problems.push('app seule, exception de page : ' + String(e.message || e).slice(0, 240)));
    await alone.goto(origin + '/index.html', { waitUntil: 'load' });
    await alone.waitForFunction(() => typeof window.GristBI === 'object' && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 30000 });
    await alone.waitForTimeout(400);
    const solo = await alone.evaluate(() => { const l = GristBI.mainParts.S.gfsLink; return { hosted: l && l.hosted, choose: typeof (l && l.choosePerson), role: l && l.context() }; });
    if (solo.hosted || solo.choose !== 'function' || solo.role !== null) problems.push('app seule : le lien du kit vaut ' + JSON.stringify(solo) + ', attendu hosted faux, choosePerson une fonction, contexte null');
    await alone.evaluate(() => {
      GristBI.store.addTile({ id: 't-solo', type: 'bar', title: 't-solo', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.mainParts.openCommentsModal(GristBI.store.getState().tiles.find((t) => t.id === 't-solo'));
    });
    await alone.waitForSelector('#comments-modal:not([hidden])');
    await alone.click('#comment-text');
    await alone.keyboard.type('Salut @');
    await alone.waitForTimeout(400);
    if ((await alone.$eval('#comment-text', (el) => el.value)) !== 'Salut @') problems.push('app seule : le « @ » a été remplacé');
    if (await alone.$('#pp-dialog-modal:not([hidden])')) problems.push('app seule : une fenêtre s\'est ouverte');
    verified.push('app seule (même vrai kit) : choosePerson existe, le lien n\'est pas hébergé, le « @ » reste du texte, aucune fenêtre');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}


/**
 * Consigne GFS 039 (règle 17 du guide des apps de GFS, « jamais d'impasse ») : un état où l'app ne fait que dire « allez ailleurs » donne un BOUTON qui fait le geste,
 * ou, quand seul Grist peut le faire, une phrase qui dit où cliquer. Quatre états joués avec de VRAIS clics de souris, en français puis en anglais :
 *  - `hosted` : le nuage de mots dans GFS, extension pas ajoutée (un faux GFS qui répond, `/__gfs.html`) : « Ajouter l'extension » = un vrai appel `installer` (kit 0.47.0) ;
 *    un refus de GFS est DIT (fenêtre du kit), une annulation de la personne ne l'est pas ;
 *  - `standalone` : le même nuage de mots hors de GFS : le bouton est GRISÉ (`aria-disabled`, sa raison en infobulle et dans `aria-describedby`), sa couleur tient 4,5:1,
 *    un clic (souris ou Entrée) explique comment passer à GFS ;
 *  - `noTables` : un document sans table : « Importer un fichier… » ouvre la fenêtre d'import ; un modèle demandé par GFS (`ouvrir`) y est REFUSÉ par une fenêtre qui dit quoi faire
 *    (« Importer un fichier… » / « Fermer »), sans retenir la réponse à GFS (qui attend `false`) ;
 *  - `noFit` : une table qui ne convient pas au modèle : même fenêtre, avec ce qui manque.
 * Ce que ce scénario ne prouve pas : la fenêtre « Apps et extensions » réelle de GFS (le faux GFS répond seulement à l'appel `installer`).
 */
async function deadEndScenario(browser, origin, { mode }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  if (mode === 'hosted' || mode === 'standalone') await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, joinFixture());
  if (mode === 'noFit') await context.addInitScript(() => { window.__gristStubPreseed = { Notes: { id: [1, 2, 3], Texte: ['a', 'b', 'c'] } }; });
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  const warnings = [];
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); else if (m.type() === 'warning') warnings.push(m.text()); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  try {
    await page.goto(origin + (mode === 'hosted' ? '/__gfs.html?role=true' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (mode === 'hosted') { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    if (mode !== 'noTables') await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 30000 });
    else await frame.waitForFunction(() => window.GristBI && GristBI.mainParts && GristBI.mainParts.S.connectionState !== 'connecting', null, { timeout: 30000 });
    await frame.waitForTimeout(500);
    const dialogOpen = () => frame.$('#pp-dialog-modal:not([hidden])');
    const dialogText = async () => (await dialogOpen()) ? frame.$eval('#pp-dialog-modal', (el) => el.innerText.replace(/\s+/g, ' ').trim()) : null;
    const dialogButtons = () => frame.$$eval('#pp-dialog-modal:not([hidden]) button', (els) => els.map((el) => el.textContent.trim()));
    const closeDialog = async (label) => {
      await frame.click('#pp-dialog-modal button:has-text("' + label + '")');
      await frame.waitForSelector('#pp-dialog-modal', { state: 'hidden', timeout: 3000 }).catch(() => problems.push('la fenêtre ne se ferme pas après « ' + label + ' »'));
    };
    const lowContrast = async (needle) => (await frame.evaluate(auditContrastInPage)).low.filter((l) => l.includes(needle));
    const T = {
      fr: { how: 'Comment faire ?', stepsTitle: 'Ouvrir Grist BI dans Grist Factory Suite', wordCloud: /Nuage de mots/, add: 'Ajouter l’extension', importFile: 'Importer un fichier…', close: 'Fermer', failedTitle: 'L’extension n’a pas pu être ajoutée', standalone: /panneau de droite de Grist/, noTable: /aucune table à analyser/, noFit: /aucune table de ce document n’en a/, notOpened: 'Modèle non ouvert' },
      en: { how: 'Show me how', stepsTitle: 'Open Grist BI in Grist Factory Suite', wordCloud: /[Ww]ord cloud/, add: 'Add the extension', importFile: 'Import a file…', close: 'Close', failedTitle: 'The extension could not be added', standalone: /Grist(?:’|')s right panel|right-hand panel of Grist|right panel of Grist/, noTable: /no table to analy[sz]e/, noFit: /no table in this document has/, notOpened: 'Template not opened' }
    };
    const setLang = async (lang) => { await frame.evaluate((l) => GristBI.i18n.setLang(l), lang); await frame.waitForTimeout(400); };

    if (mode === 'hosted' || mode === 'standalone') {
      await frame.evaluate(() => { GristBI.store.addTile({ id: 't-wc', type: 'wordcloud', title: 't-wc', dimension: 'Produit', measure: 'Montant', aggFn: 'sum' }); });
      await frame.waitForSelector('.tile-wordcloud-unavailable .tile-wordcloud-action', { timeout: 10000 });
      for (const lang of ['fr', 'en']) {
        if (lang === 'en') await setLang('en');
        await frame.waitForSelector('.tile-wordcloud-unavailable .tile-wordcloud-action', { timeout: 5000 });
        const info = await frame.evaluate(() => {
          const btn = document.querySelector('.tile-wordcloud-action');
          const msg = btn && document.getElementById(btn.getAttribute('aria-describedby') || '');
          return { label: btn && btn.textContent.trim(), disabled: btn && btn.getAttribute('aria-disabled'), nativeDisabled: btn && btn.disabled, title: btn && btn.title, message: msg ? msg.textContent.trim() : null, tag: btn && btn.tagName };
        });
        if (info.label !== T[lang].add) problems.push('(' + lang + ') libellé du bouton : « ' + info.label + ' », attendu « ' + T[lang].add + ' »');
        if (info.nativeDisabled) problems.push('(' + lang + ') le bouton est `disabled` : il ne prendrait plus ni le clic ni le focus');
        if (!info.message) problems.push('(' + lang + ') `aria-describedby` ne mène à aucune phrase');
        if (mode === 'hosted') {
          if (info.disabled) problems.push('(' + lang + ') dans GFS le bouton ne doit pas être grisé');
          if (!/Nuage de mots|Word cloud/.test(info.message || '') || !/Apps et extensions|Apps and extensions/.test(info.message || '')) problems.push('(' + lang + ') phrase de la tuile : « ' + info.message + ' »');
        } else {
          if (info.disabled !== 'true') problems.push('(' + lang + ') hors de GFS le bouton doit porter aria-disabled="true" : ' + info.disabled);
          if (!/Pas encore|Not yet/.test(info.title || '') || !/Grist Factory Suite/.test(info.title || '')) problems.push('(' + lang + ') la raison du grisé (infobulle) : « ' + info.title + ' »');
          if (!/disponible quand Grist BI tourne|available when Grist BI runs/.test(info.message || '')) problems.push('(' + lang + ') phrase de la tuile hors de GFS : « ' + info.message + ' »');
        }
        const bad = await lowContrast(T[lang].add);
        if (bad.length) problems.push('(' + lang + ') contraste du bouton sous 4,5:1 : ' + bad.join(' ; '));
        const badMsg = (await lowContrast('Nuage de mots')).concat(await lowContrast('Word cloud'));
        if (badMsg.length) problems.push('(' + lang + ') contraste de la phrase de la tuile sous 4,5:1 : ' + badMsg.join(' ; '));
      }
      verified.push('tuile du nuage de mots : phrase + bouton « Ajouter l’extension » / “Add the extension”, `aria-describedby` vers la phrase, jamais `disabled`, ' + (mode === 'hosted' ? 'actif dans GFS' : 'grisé hors de GFS avec sa raison en infobulle') + ', contrastes ≥ 4,5:1 (fr et en)');
      await setLang('fr');
    }

    if (mode === 'hosted') {
      const installs = () => page.evaluate(() => window.__calls.filter((c) => c.nom === 'installer'));
      const queue = (list) => page.evaluate((l) => { window.__installAnswers.push(...l); }, list);
      if ((await installs()).length !== 0) problems.push('un appel `installer` est parti sans geste de la personne');
      // 1. Un vrai clic de souris : un vrai appel `installer` { extension } ; GFS répond « rien d'actif » : aucune fenêtre.
      await frame.click('.tile-wordcloud-action');
      await frame.waitForTimeout(500);
      const first = await installs();
      if (first.length !== 1 || JSON.stringify(first[0].args) !== JSON.stringify({ extension: 'nuage-de-mots' })) problems.push('le clic n\'a pas fait UN appel installer({ extension: "nuage-de-mots" }) : ' + JSON.stringify(first));
      if (await dialogOpen()) problems.push('GFS a répondu sans erreur : aucune fenêtre ne devait s\'ouvrir : « ' + (await dialogText()) + ' »');
      verified.push('un vrai clic sur « Ajouter l’extension » : un seul appel installer({ extension: "nuage-de-mots" }) à GFS, aucune fenêtre quand GFS répond');
      // 2. La personne annule la fenêtre de GFS (GFS_ANNULE) : rien ne se dit (c'est son choix).
      await queue([{ erreur: { code: 'GFS_ANNULE', message: 'annulé' } }]);
      await frame.click('.tile-wordcloud-action');
      await frame.waitForTimeout(600);
      if (await dialogOpen()) problems.push('annulation par la personne : une fenêtre s\'est ouverte (« ' + (await dialogText()) + ' »)');
      if ((await installs()).length !== 2) problems.push('annulation : ' + (await installs()).length + ' appel(s) installer au total, attendu 2');
      verified.push('annulation de la personne (GFS_ANNULE) : le clic reste sans fenêtre');
      // 3. GFS refuse (ou ne répond pas à `installer`) : une fenêtre le DIT et envoie vers « Apps et extensions » (jamais un clic muet).
      for (const lang of ['fr', 'en']) {
        if (lang === 'en') await setLang('en');
        await queue([{ erreur: { code: 'GFS_REFUSE', message: 'refusé' } }]);
        await frame.click('.tile-wordcloud-action');
        await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('(' + lang + ') refus de GFS : aucune phrase ne le dit'));
        const text = await dialogText();
        if (text && !text.includes(T[lang].failedTitle)) problems.push('(' + lang + ') titre de la phrase du refus : « ' + text.slice(0, 160) + ' »');
        if (text && !/Apps et extensions|Apps and extensions/.test(text)) problems.push('(' + lang + ') la phrase du refus n\'envoie pas vers « Apps et extensions » : « ' + text.slice(0, 200) + ' »');
        if (text && /\{|undefined|NaN/.test(text)) problems.push('(' + lang + ') variable restée dans la phrase du refus : « ' + text.slice(0, 200) + ' »');
        const buttons = await dialogButtons();
        await closeDialog(buttons.find((b) => b === T[lang].close) || buttons[0] || 'Fermer');
      }
      // 4. Un faux GFS qui ne connaît pas `installer` (ancienne version : GFS_INCONNU) : même phrase.
      await setLang('fr');
      await queue([{ erreur: { code: 'GFS_INCONNU', message: 'Appel inconnu : installer' } }]);
      await frame.click('.tile-wordcloud-action');
      await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('GFS ancien (GFS_INCONNU) : aucune phrase'));
      await closeDialog('Fermer');
      verified.push('refus de GFS (GFS_REFUSE, en fr et en) ou GFS ancien (GFS_INCONNU) : une fenêtre dit que l’extension n’a pas pu être ajoutée et envoie vers « Apps et extensions »');
    }

    if (mode === 'standalone') {
      // Un vrai clic sur le bouton grisé : la fenêtre du grisé dit d'abord ce que la fonction demande ; « Comment faire ? » ouvre la marche à suivre du guide (section 5),
      // avec les mots du panneau de Grist (audit de l'interface, changement 12 : d'un seul tenant elle faisait 454 signes).
      const openGreyed = async (lang, how) => {
        if (how === 'Enter') { await frame.focus('.tile-wordcloud-action'); await page.keyboard.press('Enter'); } else await frame.click('.tile-wordcloud-action', { force: true });
        await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('(' + lang + ') hors de GFS : ' + (how || 'le clic') + ' sur le bouton grisé n\'ouvre aucune fenêtre'));
        return (await dialogText()) || '';
      };
      for (const lang of ['fr', 'en']) {
        if (lang === 'en') await setLang('en');
        const first = await openGreyed(lang);
        if (!/Grist Factory Suite/.test(first) || !T[lang].wordCloud.test(first)) problems.push('(' + lang + ') la 1re fenêtre ne dit pas ce que la fonction demande : « ' + first.slice(0, 260) + ' »');
        if (T[lang].standalone.test(first)) problems.push('(' + lang + ') la marche à suivre est déjà dans la 1re fenêtre : « ' + first.slice(0, 260) + ' »');
        const shown = (await dialogButtons()).filter((b) => b.length > 1).sort();
        if (JSON.stringify(shown) !== JSON.stringify([T[lang].how, T[lang].close].sort())) problems.push('(' + lang + ') boutons de la 1re fenêtre : ' + JSON.stringify(shown));
        await frame.click('#pp-dialog-modal button:has-text("' + T[lang].how + '")');
        await frame.waitForFunction((title) => { const m = document.querySelector('#pp-dialog-modal'); return m && m.innerText.includes(title); }, T[lang].stepsTitle, { timeout: 5000 })
          .catch(() => problems.push('(' + lang + ') « ' + T[lang].how + ' » n\'ouvre pas la marche à suivre'));
        const second = (await dialogText()) || '';
        if (!T[lang].standalone.test(second) || !/Grist Factory Suite/.test(second)) problems.push('(' + lang + ') la marche à suivre ne dit pas comment passer à GFS : « ' + second.slice(0, 260) + ' »');
        if (/\{|undefined|NaN/.test(first + second)) problems.push('(' + lang + ') variable restée dans la fenêtre du grisé');
        await closeDialog(T[lang].close);
      }
      await setLang('fr');
      // Au clavier : le bouton reçoit le focus (il n'est jamais `disabled`), Entrée fait le même geste, et « Fermer » n'ouvre rien d'autre.
      await openGreyed('fr', 'Enter');
      await closeDialog('Fermer');
      await frame.waitForTimeout(300);
      if (await frame.evaluate(() => { const m = document.querySelector('#pp-dialog-modal'); return !!m && getComputedStyle(m).display !== 'none'; })) problems.push('« Fermer » a ouvert une autre fenêtre : « ' + (await dialogText()) + ' »');
      verified.push('hors de GFS : un vrai clic (et Entrée) sur le bouton grisé dit ce que la fonction demande ; « Comment faire ? » / “Show me how” ouvre la marche à suivre (« dans le panneau de droite de Grist, remplacez l’adresse du widget par celle de GFS »), « Fermer » s\'arrête là (fr et en)');
    }

    if (mode === 'noTables') {
      const state = await frame.evaluate(() => GristBI.mainParts.S.connectionState);
      if (state !== 'noTables') problems.push('l\'état de connexion est « ' + state + ' », attendu « noTables »');
      for (const lang of ['fr', 'en']) {
        if (lang === 'en') await setLang('en');
        const info = await frame.evaluate(() => { const b = document.getElementById('import-file-connect'); return { hidden: b.hidden, shown: b.getBoundingClientRect().width > 0, label: b.textContent.trim() }; });
        if (info.hidden || !info.shown) problems.push('(' + lang + ') « Importer un fichier… » ne se voit pas dans l\'état « aucune table »');
        if (info.label !== T[lang].importFile) problems.push('(' + lang + ') libellé : « ' + info.label + ' »');
        const bad = await lowContrast(T[lang].importFile);
        if (bad.length) problems.push('(' + lang + ') contraste du bouton : ' + bad.join(' ; '));
        const sentence = await frame.evaluate(() => (document.getElementById('empty-state-status') || document.body).innerText.replace(/\s+/g, ' '));
        if (!/importez un fichier|import a file/i.test(sentence)) problems.push('(' + lang + ') la phrase « aucune table » ne parle pas de l\'import : « ' + sentence.slice(0, 200) + ' »');
      }
      await setLang('fr');
      await frame.click('#import-file-connect');
      await frame.waitForSelector('#pbix-import-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('« Importer un fichier… » n\'ouvre pas la fenêtre d\'import'));
      await frame.click('#pbix-import-close');
      await frame.waitForSelector('#pbix-import-modal', { state: 'hidden', timeout: 3000 }).catch(() => problems.push('la fenêtre d\'import ne se ferme pas'));
      verified.push('document sans table : « Importer un fichier… » visible (fr et en, contraste ≥ 4,5:1), un vrai clic ouvre la fenêtre d\'import, la croix la ferme');
    }

    if (mode === 'noTables' || mode === 'noFit') {
      for (const lang of ['fr', 'en']) {
        if (lang === 'en') await setLang('en');
        // GFS attend la réponse de `ouvrir` : elle doit arriver (false) PENDANT que la fenêtre est encore ouverte, jamais après elle.
        const answer = await frame.evaluate(() => Promise.race([GristBI.openModel('vue-d-ensemble'), new Promise((r) => setTimeout(() => r('attente'), 8000))]));
        if (answer !== false) problems.push('(' + lang + ') le modèle refusé doit rendre false tout de suite, sans attendre la personne : ' + JSON.stringify(answer));
        await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('(' + lang + ') modèle refusé : aucune fenêtre ne le dit'));
        const text = await dialogText();
        const buttons = await dialogButtons();
        if (text) {
          if (!text.includes(T[lang].notOpened)) problems.push('(' + lang + ') titre de la fenêtre : « ' + text.slice(0, 120) + ' »');
          if (!(mode === 'noTables' ? T[lang].noTable : T[lang].noFit).test(text)) problems.push('(' + lang + ') la fenêtre ne dit pas pourquoi : « ' + text.slice(0, 260) + ' »');
          if (!/CSV|fichier|file/i.test(text)) problems.push('(' + lang + ') la fenêtre ne dit pas quoi faire : « ' + text.slice(0, 260) + ' »');
          if (/\{|undefined|NaN/.test(text)) problems.push('(' + lang + ') variable restée dans la fenêtre : « ' + text.slice(0, 260) + ' »');
        }
        if (!buttons.includes(T[lang].importFile) || !buttons.includes(T[lang].close)) problems.push('(' + lang + ') boutons : ' + JSON.stringify(buttons) + ', attendu « ' + T[lang].importFile + ' » et « ' + T[lang].close + ' »');
        // « Fermer » ne rouvre rien.
        await closeDialog(T[lang].close);
        if (await frame.$('#pbix-import-modal:not([hidden])')) problems.push('(' + lang + ') « ' + T[lang].close + ' » a ouvert la fenêtre d\'import');
        // « Importer un fichier… » : un vrai clic ouvre la fenêtre d'import (la création d'une table viendra de la personne, jamais d'ici).
        await frame.evaluate(() => { window.__openModelDone = GristBI.openModel('vue-d-ensemble'); });
        await frame.waitForSelector('#pp-dialog-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('(' + lang + ') 2e refus : aucune fenêtre'));
        await frame.click('#pp-dialog-modal button:has-text("' + T[lang].importFile + '")');
        await frame.waitForSelector('#pbix-import-modal:not([hidden])', { timeout: 5000 }).catch(() => problems.push('(' + lang + ') « Importer un fichier… » de la fenêtre n\'ouvre pas l\'import'));
        await frame.click('#pbix-import-close');
        await frame.waitForSelector('#pbix-import-modal', { state: 'hidden', timeout: 3000 }).catch(() => problems.push('(' + lang + ') l\'import ne se ferme pas'));
      }
      await setLang('fr');
      const tables = await frame.evaluate(() => GristBI.api.listAvailableTables());
      if (mode === 'noTables' && tables.length !== 0) problems.push('une table est apparue sans l\'accord de la personne : ' + JSON.stringify(tables));
      if (mode === 'noFit' && JSON.stringify(tables) !== JSON.stringify(['Notes'])) problems.push('les tables du document ont changé sans l\'accord de la personne : ' + JSON.stringify(tables));
      verified.push('modèle refusé (' + (mode === 'noTables' ? 'aucune table' : 'aucune table qui convient') + ') : `openModel` rend false tout de suite, la fenêtre dit pourquoi et quoi faire (fr et en), « Fermer » ne rouvre rien, « Importer un fichier… » ouvre l\'import, aucune table créée');
    }
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * Consigne GFS 042 (règle 17 du guide des apps de GFS) : « Apps et extensions » et « Recharger » ont leur BOUTON. Quatre modes, de VRAIS clics de souris, en français puis en anglais,
 * contre un faux GFS qui répond (`/__gfs.html`) :
 *  - `apps` : une extension refusée par GFS (`installer` -> GFS_REFUSE) ouvre la fenêtre du kit avec « Ouvrir Apps et extensions » : un clic = UN appel `ouvrirApps`, « Fermer » n'en fait aucun,
 *    GFS qui refuse le geste ou qui ne le connaît pas (GFS_INCONNU) est DIT ;
 *  - `reload` : « Modèle non ouvert » (`openModel` rend `false` TOUT DE SUITE : GFS attend cette réponse, pas la personne) et « les noms ont changé dans un autre onglet » (une seule fois par
 *    ouverture) ont « Recharger » : un clic = UN appel `recharger` ; GFS qui demande `fermer` (raison `rechargement`) obtient `{ ferme: true }` APRÈS que le rapport ouvert a été retenu chez GFS
 *    (`stockage.ecrire` de `gristbi_last_report`), une autre raison ne retient rien ;
 *  - `reopen` : l'app rouverte par GFS (`ouverture.raison === 'rechargement'`) rouvre le rapport retenu (pas la table la plus récente, jamais un rapport vierge), une mémoire absente, vide,
 *    périmée ou hostile retombe sur la dernière table, un « Nouveau » ordinaire ignore la mémoire ;
 *  - `standalone` : l'app seule (et un GFS d'avant les gestes) : pas de bouton, la même fenêtre dit pourquoi (« n'est disponible que dans GFS »), aucun appel à GFS.
 * Ce que ce scénario ne prouve pas : la fenêtre « Apps et extensions » et le rechargement RÉELS de GFS (le faux GFS répond seulement aux appels), ni que le vrai GFS remplit `ouverture` au retour.
 */
async function gesturesScenario(browser, origin, { mode }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, startFixture([['Beta', 1700000000], ['Gamma', 1750000000]]));
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  let allowed = []; // les erreurs de console que l'étape provoque exprès (une lecture qui échoue, un rapport disparu…) : jamais une autre
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (allowed.some((re) => re.test(m.text()))) return;
    problems.push('console : ' + m.text().slice(0, 240));
  });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  const T = {
    fr: { apps: 'Ouvrir Apps et extensions', reload: 'Recharger', close: 'Fermer', extTitle: 'L’extension n’a pas pu être ajoutée', modelTitle: 'Modèle non ouvert', namesBody: /noms des colonnes de ce document ont changé/, unavailable: /n’est disponible que dans GFS/, failed: /GFS n’a pas pu faire/ },
    en: { apps: 'Open Apps and extensions', reload: 'Reload', close: 'Close', extTitle: 'The extension could not be added', modelTitle: 'Template not opened', namesBody: /column names of this document were changed/, unavailable: /is only available in GFS/, failed: /GFS could not do/ }
  };
  try {
    let frame = page.mainFrame();
    const open = async (url, { hosted }) => {
      await page.goto(origin + url, { waitUntil: 'load' });
      if (hosted) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); } else frame = page.mainFrame();
      await frame.waitForFunction(() => window.GristBI && GristBI.mainParts && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts.S.dashboardReady, null, { timeout: 30000 });
      await frame.waitForTimeout(500);
    };
    const calls = (name) => page.evaluate((n) => window.__calls.filter((c) => c.nom === n), name);
    const queue = (list, name) => page.evaluate(([l, n]) => { window[n].push(...l); }, [list, name]);
    // La fenêtre du kit est UN voile qui reste dans la page : il se ferme par `display: none` (jamais l'attribut `hidden`), donc « ouverte » se lit sur le style calculé.
    const dialogOpen = () => frame.evaluate(() => { const el = document.getElementById('pp-dialog-modal'); return !!el && getComputedStyle(el).display !== 'none'; });
    const waitDialog = (label) => frame.waitForSelector('#pp-dialog-modal', { state: 'visible', timeout: 6000 }).catch(() => { problems.push(label + ' : aucune fenêtre'); return null; });
    const dialogText = async () => ((await dialogOpen()) ? frame.$eval('#pp-dialog-modal', (el) => el.innerText.replace(/\s+/g, ' ').trim()) : '');
    const dialogButtons = () => frame.$$eval('#pp-dialog-modal button', (els) => els.filter((el) => el.offsetParent !== null).map((el) => el.textContent.trim()));
    const clickDialog = async (label) => {
      await frame.click('#pp-dialog-modal button:has-text("' + label + '")');
      await frame.waitForSelector('#pp-dialog-modal', { state: 'hidden', timeout: 3000 }).catch(() => problems.push('la fenêtre ne se ferme pas après « ' + label + ' »'));
    };
    const closeAnyDialog = async (label) => {
      const buttons = await dialogButtons();
      await clickDialog(buttons.find((b) => b === T.fr.close || b === T.en.close) || buttons[0] || 'OK');
    };
    const setLang = async (lang) => { await frame.evaluate((l) => GristBI.i18n.setLang(l), lang); await frame.waitForTimeout(400); };
    const lowContrast = async (needle) => (await frame.evaluate(auditContrastInPage)).low.filter((l) => l.includes(needle));
    const waitCalls = async (name, count, label) => {
      try { await page.waitForFunction(([n, c]) => window.__calls.filter((x) => x.nom === n).length >= c, [name, count], { timeout: 5000 }); } catch (e) { problems.push(label + ' : ' + name + ' attendu ' + count + ' fois, vu ' + (await calls(name)).length); }
      await page.waitForTimeout(150);
      const seen = (await calls(name)).length;
      if (seen !== count) problems.push(label + ' : ' + seen + ' appel(s) ' + name + ', attendu ' + count);
    };
    const failModel = () => frame.evaluate(() => { GristBI.api.listAvailableTables = async () => { throw new Error('lecture impossible (essai)'); }; });
    // `openModel` doit rendre `false` sans attendre la personne (GFS attend cette réponse) : une course avec un délai dit si elle a attendu.
    const openModelFails = () => frame.evaluate(() => Promise.race([GristBI.openModel('vue-d-ensemble', 'rapport'), new Promise((resolve) => setTimeout(() => resolve('a attendu la personne'), 4000))]));
    const noButton = (buttons, label, where) => { if (buttons.includes(label)) problems.push(where + ' : le bouton « ' + label + ' » est offert alors que le geste est impossible : ' + JSON.stringify(buttons)); };
    // Hors de GFS le geste est offert GRISÉ, par le grisé du kit (`confirmReason`) : le bouton reste visible, `aria-disabled` (jamais `disabled`), ses pointillés ;
    // un vrai clic ne ferme pas la fenêtre et écrit la raison dans un paragraphe `role="status"` ; le texte grisé et la raison tiennent 4,5:1.
    const checkGreyedGesture = async (lang, label, where) => {
      const info = await frame.evaluate((name) => {
        const modal = document.getElementById('pp-dialog-modal');
        const btn = Array.from(modal.querySelectorAll('button')).find((b) => b.textContent.trim() === name && b.offsetParent !== null);
        if (!btn) return null;
        return { aria: btn.getAttribute('aria-disabled'), native: btn.disabled, grey: btn.classList.contains('gf-greyed'), dashed: getComputedStyle(btn).borderTopStyle };
      }, label);
      if (!info) { problems.push(where + ' : le bouton « ' + label + ' » doit rester visible, grisé : ' + JSON.stringify(await dialogButtons())); return; }
      if (info.aria !== 'true' || info.native || !info.grey || info.dashed !== 'dashed') problems.push(where + ' : le bouton « ' + label + ' » n\'est pas grisé par le kit : ' + JSON.stringify(info));
      if (T[lang].unavailable.test(await dialogText())) problems.push(where + ' : la raison est écrite avant tout clic');
      await frame.click('#pp-dialog-modal button:has-text("' + label + '")', { force: true });
      await frame.waitForTimeout(300);
      if (!(await dialogOpen())) { problems.push(where + ' : un clic sur le bouton grisé ferme la fenêtre'); return; }
      const reason = await frame.evaluate(() => { const p = document.querySelector('#pp-dialog-modal [role="status"]'); return p ? p.textContent.trim() : null; });
      if (!reason || !T[lang].unavailable.test(reason) || !reason.includes(label)) problems.push(where + ' : la raison n\'est pas dite dans la fenêtre (role="status") : « ' + reason + ' »');
      if (/\{|undefined|NaN/.test(reason || '')) problems.push(where + ' : variable restée dans la raison : « ' + reason + ' »');
      const bad = await lowContrast(label);
      if (bad.length) problems.push(where + ' : contraste du bouton grisé « ' + label + ' » sous 4,5:1 : ' + bad.join(' ; '));
      const badReason = await lowContrast(T[lang].unavailable.source.slice(0, 6) === 'n’est ' ? 'disponible' : 'available');
      if (badReason.length) problems.push(where + ' : contraste de la raison sous 4,5:1 : ' + badReason.join(' ; '));
    };

    if (mode === 'apps') {
      await open('/__gfs.html?role=true', { hosted: true });
      await frame.evaluate(() => { GristBI.store.addTile({ id: 't-wc', type: 'wordcloud', title: 't-wc', dimension: 'Produit', measure: 'Montant', aggFn: 'sum' }); });
      await frame.waitForSelector('.tile-wordcloud-action', { timeout: 10000 });
      let expectedCalls = 0;
      for (const lang of ['fr', 'en']) {
        await setLang(lang);
        // Un vrai clic sur « Ajouter l'extension », GFS refuse : la fenêtre du refus a SON bouton.
        await queue([{ erreur: { code: 'GFS_REFUSE', message: 'refusé' } }], '__installAnswers');
        await frame.click('.tile-wordcloud-action');
        await waitDialog('(' + lang + ') refus de l\'extension');
        const text = await dialogText();
        const buttons = await dialogButtons();
        if (!text.includes(T[lang].extTitle)) problems.push('(' + lang + ') titre de la fenêtre du refus : « ' + text.slice(0, 160) + ' »');
        if (!buttons.includes(T[lang].apps) || !buttons.includes(T[lang].close)) problems.push('(' + lang + ') boutons de la fenêtre du refus : ' + JSON.stringify(buttons) + ', attendu « ' + T[lang].apps + ' » et « ' + T[lang].close + ' »');
        if (/\{|undefined|NaN/.test(text)) problems.push('(' + lang + ') variable restée dans la fenêtre du refus : « ' + text.slice(0, 200) + ' »');
        const bad = await lowContrast(T[lang].apps);
        if (bad.length) problems.push('(' + lang + ') contraste du bouton « ' + T[lang].apps + ' » sous 4,5:1 : ' + bad.join(' ; '));
        // « Fermer » : aucun appel `ouvrirApps`.
        await clickDialog(T[lang].close);
        await waitCalls('ouvrirApps', expectedCalls, '(' + lang + ') « ' + T[lang].close + ' »');
        // Un vrai clic sur « Ouvrir Apps et extensions » : UN appel `ouvrirApps` avec des arguments vides, la fenêtre se ferme, rien de plus.
        await queue([{ erreur: { code: 'GFS_REFUSE', message: 'refusé' } }], '__installAnswers');
        await frame.click('.tile-wordcloud-action');
        await waitDialog('(' + lang + ') refus de l\'extension, 2e fois');
        await clickDialog(T[lang].apps);
        expectedCalls += 1;
        await waitCalls('ouvrirApps', expectedCalls, '(' + lang + ') clic sur « ' + T[lang].apps + ' »');
        const sent = await calls('ouvrirApps');
        if (sent.length && JSON.stringify(sent[sent.length - 1].args) !== '{}') problems.push('(' + lang + ') arguments de ouvrirApps : ' + JSON.stringify(sent[sent.length - 1].args));
        if (await dialogOpen()) problems.push('(' + lang + ') GFS a répondu : aucune autre fenêtre ne devait s\'ouvrir : « ' + (await dialogText()) + ' »');
      }
      verified.push('refus d\'une extension par GFS : la fenêtre porte « Ouvrir Apps et extensions » (fr et en, contraste 4,5:1), « Fermer » ne fait aucun appel, un vrai clic fait UN appel `ouvrirApps` à GFS et rien d\'autre');
      await setLang('fr');
      // GFS refuse le geste, puis un GFS d'avant les gestes (GFS_INCONNU) : c'est DIT, jamais un clic muet.
      for (const [answer, expectation, label] of [[{ erreur: { code: 'GFS_REFUSE', message: 'refusé' } }, T.fr.failed, 'GFS refuse le geste'], [{ erreur: { code: 'GFS_INCONNU', message: 'Appel inconnu : ouvrirApps' } }, T.fr.unavailable, 'GFS d\'avant les gestes']]) {
        await queue([{ erreur: { code: 'GFS_REFUSE', message: 'refusé' } }], '__installAnswers');
        await queue([answer], '__appsAnswers');
        await frame.click('.tile-wordcloud-action');
        await waitDialog(label + ' (fenêtre du refus)');
        await frame.click('#pp-dialog-modal button:has-text("' + T.fr.apps + '")'); // la même fenêtre se rouvre avec la raison : on n'attend pas qu'elle se ferme
        expectedCalls += 1;
        await waitDialog(label);
        const text = await dialogText();
        if (!expectation.test(text)) problems.push(label + ' : la phrase ne le dit pas : « ' + text.slice(0, 220) + ' »');
        if (!text.includes(T.fr.apps)) problems.push(label + ' : la phrase ne nomme pas le geste : « ' + text.slice(0, 220) + ' »');
        await closeAnyDialog();
      }
      await waitCalls('ouvrirApps', expectedCalls, 'gestes refusés');
      verified.push('GFS qui refuse « Ouvrir Apps et extensions » (« GFS n’a pas pu faire… ») ou qui ne le connaît pas (GFS_INCONNU : « n’est disponible que dans GFS ») : une fenêtre le dit');
    }

    if (mode === 'reload') {
      await open('/__gfs.html?role=true', { hosted: true });
      // A. « Modèle non ouvert » : `openModel` rend `false` TOUT DE SUITE, la fenêtre a « Recharger ».
      allowed = [/échec de l'ouverture du modèle/];
      await failModel();
      let expectedCalls = 0;
      for (const lang of ['fr', 'en']) {
        await setLang(lang);
        const outcome = await openModelFails();
        if (outcome !== false) problems.push('(' + lang + ') openModel doit rendre false tout de suite (GFS attend cette réponse) : ' + JSON.stringify(outcome));
        await waitDialog('(' + lang + ') modèle non ouvert');
        const text = await dialogText();
        const buttons = await dialogButtons();
        if (!text.includes(T[lang].modelTitle)) problems.push('(' + lang + ') titre de la fenêtre du modèle : « ' + text.slice(0, 160) + ' »');
        if (!buttons.includes(T[lang].reload) || !buttons.includes(T[lang].close)) problems.push('(' + lang + ') boutons : ' + JSON.stringify(buttons));
        const bad = await lowContrast(T[lang].reload);
        if (bad.length) problems.push('(' + lang + ') contraste du bouton « ' + T[lang].reload + ' » sous 4,5:1 : ' + bad.join(' ; '));
        await clickDialog(T[lang].close);
        await waitCalls('recharger', expectedCalls, '(' + lang + ') « ' + T[lang].close + ' » du modèle');
        await openModelFails();
        await waitDialog('(' + lang + ') modèle non ouvert, 2e fois');
        await clickDialog(T[lang].reload);
        expectedCalls += 1;
        await waitCalls('recharger', expectedCalls, '(' + lang + ') clic sur « ' + T[lang].reload + ' »');
        if (await dialogOpen()) problems.push('(' + lang + ') GFS a répondu : aucune autre fenêtre ne devait s\'ouvrir');
      }
      await setLang('fr');
      // La personne reste (`{ recharge: false }` : elle a gardé une modification que l'app ne peut pas écrire) : elle vient de choisir, rien à lui dire.
      await queue([{ data: { recharge: false } }], '__reloadAnswers');
      await openModelFails();
      await waitDialog('modèle non ouvert (la personne reste)');
      await clickDialog(T.fr.reload);
      expectedCalls += 1;
      await waitCalls('recharger', expectedCalls, 'la personne reste');
      await frame.waitForTimeout(500);
      if (await dialogOpen()) problems.push('GFS a dit « la personne reste » : aucune fenêtre ne devait s\'ouvrir : « ' + (await dialogText()) + ' »');
      // GFS refuse le rechargement : c'est dit.
      await queue([{ erreur: { code: 'GFS_REFUSE', message: 'refusé' } }], '__reloadAnswers');
      await openModelFails();
      await waitDialog('modèle non ouvert (GFS refuse)');
      await frame.click('#pp-dialog-modal button:has-text("' + T.fr.reload + '")'); // la même fenêtre se rouvre avec la raison
      expectedCalls += 1;
      await waitDialog('GFS refuse « Recharger »');
      if (!T.fr.failed.test(await dialogText())) problems.push('GFS refuse « Recharger » : la phrase ne le dit pas : « ' + (await dialogText()).slice(0, 200) + ' »');
      await closeAnyDialog();
      await waitCalls('recharger', expectedCalls, 'GFS refuse');
      verified.push('« Modèle non ouvert » : `openModel` rend false sans attendre la personne, la fenêtre porte « Recharger » (fr et en, contraste 4,5:1), « Fermer » ne fait aucun appel, un clic fait UN appel `recharger` ; la personne qui reste n\'a rien à lire, GFS qui refuse est DIT');

      // B. Les noms de colonnes ont changé dans un autre onglet : la fenêtre ne s'ouvre qu'UNE fois par ouverture.
      allowed = [/échec de sauvegarde de la config/];
      await frame.evaluate(() => { GristBI.api.saveConfig = async () => { throw new Error('Column "Name" not found'); }; });
      await frame.evaluate(() => { GristBI.store.addTile({ id: 't-names-1', type: 'kpi', title: 't1', measure: 'Montant', aggFn: 'sum' }); });
      await waitDialog('noms de colonnes changés');
      const namesText = await dialogText();
      const namesButtons = await dialogButtons();
      if (!T.fr.namesBody.test(namesText)) problems.push('la fenêtre des noms ne dit pas ce qui s\'est passé : « ' + namesText.slice(0, 200) + ' »');
      if (!namesButtons.includes(T.fr.reload)) problems.push('boutons de la fenêtre des noms : ' + JSON.stringify(namesButtons));
      await clickDialog(T.fr.reload);
      expectedCalls += 1;
      await waitCalls('recharger', expectedCalls, 'noms de colonnes changés');
      await frame.evaluate(() => { GristBI.store.addTile({ id: 't-names-2', type: 'kpi', title: 't2', measure: 'Quantite', aggFn: 'sum' }); });
      await frame.waitForTimeout(1800);
      if (await dialogOpen()) problems.push('la fenêtre des noms s\'ouvre une 2e fois dans la même ouverture : « ' + (await dialogText()).slice(0, 160) + ' »');
      verified.push('noms de colonnes changés dans un autre onglet : la fenêtre porte « Recharger » (un clic = UN appel `recharger`), elle ne s\'ouvre qu\'une fois par ouverture, l\'écriture suivante ne la rouvre pas');

      // C. GFS demande `fermer` pour recharger : le rapport ouvert est retenu AVANT la réponse « oui » ; une autre raison ne retient rien.
      allowed = [];
      await open('/__gfs.html?role=true&ouverture=' + encodeURIComponent(JSON.stringify({ fichier: { id: '1', type: 'rapport' }, type: 'rapport', dossier: '', raison: 'ouverture' })), { hosted: true });
      const opened = await frame.evaluate(() => ({ table: GristBI.mainParts.S.currentTableId, tiles: GristBI.store.getState().tiles.map((t) => t.id) }));
      if (opened.table !== 'Beta' || !opened.tiles.includes('t_Beta')) problems.push('GFS ouvre le rapport 1 : l\'app a ouvert ' + JSON.stringify(opened) + ', attendu Beta et t_Beta');
      await page.evaluate(() => window.__askClose('autre'));
      await page.waitForFunction(() => window.__replies.length >= 1, null, { timeout: 5000 }).catch(() => problems.push('`fermer` (autre raison) : aucune réponse'));
      let replies = await page.evaluate(() => window.__replies);
      if (!replies[0] || !replies[0].data || replies[0].data.ferme !== true) problems.push('`fermer` (autre raison) : réponse ' + JSON.stringify(replies[0]) + ', attendu { ferme: true }');
      let writes = (await calls('stockage.ecrire')).filter((c) => c.args && c.args.cle === 'gristbi_last_report');
      if (writes.length) problems.push('une fermeture qui n\'est pas un rechargement a retenu un rapport : ' + JSON.stringify(writes));
      await page.evaluate(() => window.__askClose('rechargement'));
      await page.waitForFunction(() => window.__replies.length >= 2, null, { timeout: 5000 }).catch(() => problems.push('`fermer` (rechargement) : aucune réponse'));
      replies = await page.evaluate(() => window.__replies);
      writes = (await calls('stockage.ecrire')).filter((c) => c.args && c.args.cle === 'gristbi_last_report');
      if (!replies[1] || !replies[1].data || replies[1].data.ferme !== true) problems.push('`fermer` (rechargement) : réponse ' + JSON.stringify(replies[1]) + ', attendu { ferme: true }');
      if (writes.length !== 1 || writes[0].args.valeur !== '1') problems.push('`fermer` (rechargement) : le rapport ouvert n\'est pas retenu (rapport 1) : ' + JSON.stringify(writes));
      else if (replies[1] && writes[0].seq > replies[1].seq) problems.push('le rapport est retenu APRÈS la réponse « oui » à GFS (GFS refait le cadre dès qu\'il l\'a reçue)');
      verified.push('`fermer` pour un rechargement : le rapport ouvert (ligne 1) est écrit chez GFS (`stockage.ecrire` de `gristbi_last_report`) AVANT la réponse { ferme: true } ; une autre raison répond de même sans rien retenir');
    }

    if (mode === 'reopen') {
      const KEY = 'gristbi_last_report';
      const reopening = { fichier: null, type: 'rapport', dossier: '', raison: 'rechargement' };
      const startUp = async (storage, opening, label) => {
        await open('/__gfs.html?role=true&storage=' + encodeURIComponent(JSON.stringify(storage)) + '&ouverture=' + encodeURIComponent(JSON.stringify(opening)), { hosted: true });
        const state = await frame.evaluate(() => ({ table: GristBI.mainParts.S.currentTableId, tiles: GristBI.store.getState().tiles.map((t) => t.id) }));
        const writes = (await calls('stockage.ecrire')).filter((c) => c.args && c.args.cle === KEY);
        if (/\{|undefined/.test(JSON.stringify(state.tiles))) problems.push(label + ' : tuiles : ' + JSON.stringify(state.tiles));
        return { state, writes };
      };
      // 1. La mémoire dit le rapport 1 (Beta) : il se rouvre, pas la table la plus récente (Gamma), et la mémoire est effacée (elle ne vaut qu'une fois).
      let r = await startUp({ [KEY]: '1' }, reopening, 'rechargement avec mémoire');
      if (r.state.table !== 'Beta' || !r.state.tiles.includes('t_Beta')) problems.push('rechargement avec mémoire : ' + JSON.stringify(r.state) + ', attendu le rapport de Beta');
      if (r.writes.length !== 1 || r.writes[0].args.valeur !== null) problems.push('la mémoire n\'est pas effacée après la réouverture : ' + JSON.stringify(r.writes));
      verified.push('rechargement avec le rapport retenu (ligne 1) : la table Beta et sa tuile reviennent (pas Gamma, la plus récente), la mémoire est effacée');
      // 2. Rien de retenu, mémoire vide, périmée ou hostile : la dernière table, jamais un rapport vierge ni une erreur.
      for (const [storage, label, error] of [[{}, 'aucune mémoire', null], [{ [KEY]: '' }, 'mémoire vide', null], [{ [KEY]: 'abc' }, 'mémoire hostile « abc »', null], [{ [KEY]: '0' }, 'mémoire « 0 »', null],
        [{ [KEY]: '-1' }, 'mémoire « -1 »', null], [{ [KEY]: '1.5' }, 'mémoire « 1.5 »', null], [{ [KEY]: '1e3' }, 'mémoire « 1e3 »', null], [{ [KEY]: '<img src=x>' }, 'mémoire en balisage', null],
        [{ [KEY]: '99' }, 'rapport disparu (ligne 99)', /introuvable|échec de la réouverture/]]) {
        allowed = error ? [error] : [];
        r = await startUp(storage, reopening, 'rechargement, ' + label);
        if (r.state.table !== 'Gamma' || !r.state.tiles.includes('t_Gamma')) problems.push('rechargement, ' + label + ' : ' + JSON.stringify(r.state) + ', attendu la dernière table (Gamma) et son rapport');
        if (r.state.tiles.length !== 1) problems.push('rechargement, ' + label + ' : ' + r.state.tiles.length + ' tuile(s), attendu le rapport de Gamma tel qu\'il est enregistré');
      }
      allowed = [];
      verified.push('rechargement sans rapport retenu (aucune mémoire, vide, « abc », « 0 », « -1 », « 1.5 », « 1e3 », balisage, ligne disparue) : la dernière table (Gamma) et son rapport enregistré, jamais un rapport vierge, aucune erreur hors la ligne disparue');
      // 3. Un « Nouveau » ordinaire ignore la mémoire et ne l'efface pas.
      r = await startUp({ [KEY]: '1' }, { fichier: null, type: 'rapport', dossier: '', raison: 'ouverture' }, 'Nouveau');
      if (r.state.tiles.length !== 0) problems.push('« Nouveau » avec une mémoire : ' + JSON.stringify(r.state) + ', attendu un rapport vierge');
      if (r.writes.length) problems.push('« Nouveau » a touché la mémoire du rechargement : ' + JSON.stringify(r.writes));
      // 4. Pas d'ouverture du tout (GFS d'avant, ou ouverture ordinaire) : le démarrage habituel, la mémoire reste.
      r = await startUp({ [KEY]: '1' }, null, 'sans ouverture');
      if (r.state.table !== 'Gamma' || r.writes.length) problems.push('sans ouverture : ' + JSON.stringify(r) + ', attendu Gamma et aucune écriture');
      verified.push('« Nouveau » (raison « ouverture ») et l\'absence d\'ouverture ignorent la mémoire du rechargement et ne l\'effacent pas');
    }

    if (mode === 'standalone') {
      await open('/index.html', { hosted: false });
      allowed = [/échec de l'ouverture du modèle/];
      await failModel();
      for (const lang of ['fr', 'en']) {
        await setLang(lang);
        // « Recharger » : l'app seule n'a aucun GFS à qui le demander : le bouton est là, GRISÉ (le grisé du kit), et un clic dit pourquoi dans la même fenêtre.
        const outcome = await openModelFails();
        if (outcome !== false) problems.push('(' + lang + ') openModel hors de GFS doit rendre false tout de suite : ' + JSON.stringify(outcome));
        await waitDialog('(' + lang + ') modèle non ouvert hors de GFS');
        await checkGreyedGesture(lang, T[lang].reload, '(' + lang + ') modèle non ouvert');
        const text = await dialogText();
        if (!text.includes(T[lang].modelTitle)) problems.push('(' + lang + ') titre : « ' + text.slice(0, 160) + ' »');
        await closeAnyDialog();
        // « Ouvrir Apps et extensions » : même chose.
        await frame.evaluate(() => { window.__offered = GristBI.gfsGestures.offer({ title: 'Titre', message: 'Message.', gesture: 'openApps' }); });
        await waitDialog('(' + lang + ') geste « Ouvrir Apps et extensions » hors de GFS');
        await checkGreyedGesture(lang, T[lang].apps, '(' + lang + ') Ouvrir Apps et extensions');
        await closeAnyDialog();
        const shown = await frame.evaluate(() => window.__offered);
        if (!shown || shown.shown !== 'unavailable') problems.push('(' + lang + ') offer() devait rendre { shown: \'unavailable\' } : ' + JSON.stringify(shown));
      }
      const parentMessages = await frame.evaluate(() => (window.parent === window ? 'seul' : 'cadré'));
      if (parentMessages !== 'seul') problems.push('le mode « seul » a un parent : ' + parentMessages);
      verified.push('l\'app seule : « Recharger » et « Ouvrir Apps et extensions » sont offerts GRISÉS par le kit (`aria-disabled`, pointillés, jamais `disabled`), un vrai clic ne ferme pas la fenêtre et dit pourquoi (« n’est disponible que dans GFS », fr et en, 4,5:1), `offer` rend { shown: \'unavailable\' }, aucun appel à GFS possible');
    }
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}

// Le contraste (4,5:1) de chaque texte visible de la page, lu sur le style CALCULÉ (fond cumulé des ancêtres translucides compris ; `color-mix` rendu en `color(srgb …)`). Passée à `frame.evaluate`.
function auditContrastInPage() {
  const parse = (c) => {
    let m = c.match(/rgba?\(([^)]+)\)/);
    if (m) { const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; }
    m = c.match(/color\(srgb ([^)]+)\)/);
    if (m) { const p = m[1].split(/[ /]+/).filter(Boolean).map(Number); return { r: p[0] * 255, g: p[1] * 255, b: p[2] * 255, a: p.length > 3 ? p[3] : 1 }; }
    return null;
  };
  const over = (t, b) => ({ r: t.r * t.a + b.r * (1 - t.a), g: t.g * t.a + b.g * (1 - t.a), b: t.b * t.a + b.b * (1 - t.a), a: 1 });
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
  const bgOf = (el) => {
    const layers = [];
    for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } }
    let acc = { r: 255, g: 255, b: 255, a: 1 };
    const root = parse(getComputedStyle(document.documentElement).backgroundColor);
    if (root && root.a > 0) acc = over(root, acc);
    for (let i = layers.length - 1; i >= 0; i--) acc = over(layers[i], acc);
    return acc;
  };
  const out = { total: 0, low: [] };
  const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  while (w.nextNode()) {
    const txt = (w.currentNode.textContent || '').trim(); if (!txt) continue;
    const el = w.currentNode.parentElement; if (!el || seen.has(el)) continue; seen.add(el);
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    if (cs.visibility === 'hidden' || parseFloat(cs.opacity) === 0 || r.width < 1 || r.height < 1) continue;
    // Un texte réservé aux lecteurs d'écran (`.sr-only`, le conseil d'une carte de type : rogné à rien par `clip`) n'est pas peint : il n'a
    // pas de contraste à tenir, et le mesurer contre le fond de son parent (le point « Recommandé ») donnerait un défaut qui n'existe pas.
    let hidden = false; for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (e.hidden || s.display === 'none' || (s.position === 'absolute' && s.clip === 'rect(0px, 0px, 0px, 0px)')) { hidden = true; break; } }
    if (hidden) continue;
    const fg = parse(cs.color); if (!fg) continue;
    const bg = bgOf(el);
    const cr = ratio(fg.a < 1 ? over(fg, bg) : fg, bg);
    out.total++;
    if (cr < 4.5) out.low.push(cr.toFixed(2) + ' « ' + txt.slice(0, 40) + ' »');
  }
  return out;
}

/**
 * UN SEUL mode de couleur (consigne GFS 035, 03/12/2026) : le choix de la personne (`data-theme` sur <html>), puis le mode de Grist
 * (`data-grist-appearance`, posé par le script d'API de Grist), puis le système (`prefers-color-scheme`). Avant, la feuille de style et le
 * rendu des graphiques ne lisaient que le système : avec une ambiance de GFS, dont les jetons suivent le mode de Grist, un Grist en sombre
 * sur un système en clair (ou l'inverse) mêlait les deux — 25 textes sur 74 sous 4,5:1 dans le panneau « Ajouter une tuile ».
 * Ce scénario rejoue les douze cas (Grist x système x choix), dans les deux sens, avec et sans les jetons d'une ambiance (ceux de Pop, que
 * GFS pose sur <html> d'après le mode de Grist), et mesure le contraste de chaque texte du panneau et des Réglages.
 */
const POP = {
  clair: { '--bg': '#ece8ff', '--surface': '#ffffff', '--surface-sunken': '#f4f3fe', '--border': '#e0dcf4', '--border-strong': '#c9c1ec', '--text': '#221b38', '--text-muted': '#645e80', '--accent': '#7549d2', '--accent-hover': '#5f37af', '--accent-solid': '#7549d2', '--accent-solid-hover': '#6239b4', '--on-accent': '#ffffff', '--accent-ink': '#653fb7', '--accent-soft': '#f0edff', '--accent-soft-border': '#dad2ff' },
  sombre: { '--bg': '#181427', '--surface': '#241f35', '--surface-sunken': '#2d2842', '--border': '#3e3758', '--border-strong': '#574d7a', '--text': '#eeedf7', '--text-muted': '#ada7c8', '--accent': '#9e80f6', '--accent-hover': '#ab96f5', '--accent-solid': '#7549d2', '--accent-solid-hover': '#6239b4', '--on-accent': '#ffffff', '--accent-ink': '#ab96f5', '--accent-soft': '#352a55', '--accent-soft-border': '#554684' },
};
async function modeScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, joinFixture());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else route.abort();
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 25000 });
    await frame.evaluate(async () => {
      GristBI.store.setDashStyle('fluid');
      GristBI.store.addTile({ id: 't-bar', type: 'bar', title: 't-bar', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      await new Promise((r) => setTimeout(r, 300));
      await GristBI.charts.whenSettled();
    });
    const setMode = (attrs) => frame.evaluate((a) => {
      const root = document.documentElement;
      for (const k of ['data-theme', 'data-grist-appearance']) { if (a[k]) root.setAttribute(k, a[k]); else root.removeAttribute(k); }
    }, attrs);
    const read = () => frame.evaluate(() => {
      const cs = getComputedStyle(document.documentElement);
      const sw = document.querySelector('.style-swatch[data-dash-style="fluid"]');
      return { bg: cs.getPropertyValue('--bg').trim(), surface: cs.getPropertyValue('--surface').trim(), scheme: cs.colorScheme, swatch: sw ? getComputedStyle(sw).getPropertyValue('--surface').trim() : null };
    });
    // 1. Les douze cas : Grist (rien, clair, sombre) x système (clair, sombre) x choix de la personne (rien, clair, sombre) = 18, jamais deux réponses pour un même mode.
    await page.emulateMedia({ colorScheme: 'light' });
    await setMode({ 'data-grist-appearance': 'light' });
    const light = await read();
    await setMode({ 'data-grist-appearance': 'dark' });
    const dark = await read();
    if (light.bg === dark.bg || light.surface === dark.surface) problems.push('les modes clair et sombre ont les mêmes jetons : ' + JSON.stringify({ light, dark }));
    if (light.scheme !== 'light' || dark.scheme !== 'dark') problems.push('color-scheme : clair « ' + light.scheme + ' », sombre « ' + dark.scheme + ' »');
    let cases = 0;
    for (const system of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: system });
      for (const grist of [null, 'light', 'dark']) {
        for (const theme of [null, 'light', 'dark']) {
          await setMode({ 'data-theme': theme, 'data-grist-appearance': grist });
          const expectDark = (theme || grist || system) === 'dark';
          const got = await read();
          const want = expectDark ? dark : light;
          const label = `système ${system}, Grist ${grist || 'muet'}, choix ${theme || 'aucun'}`;
          if (got.bg !== want.bg || got.surface !== want.surface || got.scheme !== want.scheme || got.swatch !== (expectDark ? dark.swatch : light.swatch)) {
            problems.push(label + ' : attendu le mode ' + (expectDark ? 'sombre' : 'clair') + ', lu ' + JSON.stringify(got));
          }
          cases++;
        }
      }
    }
    verified.push(cases + ' cas (choix, puis Grist, puis système), jetons et pastilles d\'un style');

    // 2. Les graphiques relisent leur thème quand le mode de Grist change (l'observateur de js/main.js), sans que le système bouge.
    await page.emulateMedia({ colorScheme: 'light' });
    await setMode({ 'data-grist-appearance': 'light' });
    await frame.waitForTimeout(500);
    const axisColor = () => frame.evaluate(() => {
      const holder = document.querySelector('.tile canvas').parentElement.parentElement;
      const inst = echarts.getInstanceByDom(holder) || echarts.getInstanceByDom(holder.parentElement) || echarts.getInstanceByDom(holder.querySelector('div'));
      if (!inst) return null;
      const o = inst.getOption();
      const x = Array.isArray(o.xAxis) ? o.xAxis[0] : o.xAxis;
      return x && x.axisLabel && x.axisLabel.color;
    });
    const before = await axisColor();
    await setMode({ 'data-grist-appearance': 'dark' });
    await frame.waitForFunction(() => true);
    await frame.waitForTimeout(900);
    const after = await axisColor();
    if (before === null || after === null) problems.push('graphique : instance ECharts introuvable pour lire sa couleur d\'axe');
    else if (before === after) problems.push('graphique : la couleur des axes ne change pas quand Grist passe en sombre (« ' + before + ' »)');
    else verified.push('graphique redessiné quand Grist change de mode (axes ' + before + ' -> ' + after + ')');

    // 3. Contraste (4,5:1) de chaque texte du panneau « Ajouter une tuile » et des Réglages, Grist et système en désaccord, avec et sans ambiance.
    const audit = () => frame.evaluate(auditContrastInPage);
    const paint = (tokens) => frame.evaluate((t) => {
      const root = document.documentElement;
      for (const k of Object.keys(t)) root.style.setProperty(k, t[k]);
    }, tokens);
    const clear = () => frame.evaluate((names) => { names.forEach((k) => document.documentElement.style.removeProperty(k)); }, Object.keys(POP.clair));
    await frame.evaluate(() => {
      GristBI.store.setDashStyle('standard');
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
    });
    for (const [ambiance, grist, system] of [['sans ambiance', 'dark', 'light'], ['sans ambiance', 'light', 'dark'], ['Pop', 'dark', 'light'], ['Pop', 'light', 'dark']]) {
      await page.emulateMedia({ colorScheme: system });
      await setMode({ 'data-grist-appearance': grist });
      await clear();
      if (ambiance === 'Pop') await paint(grist === 'dark' ? POP.sombre : POP.clair); // le kit pose les jetons du mode de Grist (`Theme.isDark()`)
      await frame.evaluate(() => { GristBI.openTilePanel({ step: 'choose' }); });
      await frame.waitForTimeout(1200);
      const panel = await audit();
      await frame.evaluate(() => { GristBI.closeTilePanel(false); });
      await frame.click('#open-settings');
      await unfoldAllSettings(frame);
      await frame.waitForTimeout(700);
      const settings = await audit();
      await frame.click('#settings-close');
      await frame.waitForTimeout(300);
      for (const [where, res] of [['panneau « Ajouter une tuile »', panel], ['Réglages', settings]]) {
        if (res.total < 20) problems.push(`${where} (${ambiance}, Grist ${grist}, système ${system}) : ${res.total} textes seulement, la mesure ne voit rien`);
        if (res.low.length) problems.push(`${where} (${ambiance}, Grist ${grist}, système ${system}) : ${res.low.length} texte(s) sous 4,5:1 : ${res.low.slice(0, 3).join(' ; ')}`);
      }
    }
    verified.push('panneau et Réglages à 4,5:1 minimum, Grist et système en désaccord dans les deux sens, avec et sans les jetons de Pop');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}

// Les formes d'une ambiance de GFS sur les fenêtres et le panneau (Lot 2 de « Aligner l'habillage sur GFS », 03/12/2026) : le filet (`--stripe`), la police
// des titres, le bouton plein (`--fill`) et les arrondis (`--radius-lg`, `--radius-panel`, `--radius-btn`). Sans ambiance, rien ne change (les valeurs d'avant) ;
// avec les jetons posés comme le fait le kit (en ligne sur <html>), les trois surfaces — Réglages (ce widget), fenêtre du kit (confirmation) et panneau
// « Ajouter une tuile » — les suivent. Ce que la feuille du kit (chargée APRÈS la nôtre) pourrait reprendre se lit ici sur le style CALCULÉ.
const SHAPE = {
  '--radius-lg': '18px', '--radius-panel': '16px', '--radius-btn': '999px',
  '--stripe': 'linear-gradient(90deg, #7549d2, #e0409a)', '--stripe-h': '3px',
  '--font-head': 'Georgia, serif', '--fw-head': '800', '--ls-head': '0.02em', '--tt-head': 'uppercase',
  '--fill': 'linear-gradient(135deg, #7549d2, #c0267e)', '--fill-hover': 'linear-gradient(135deg, #5f37af, #a01c68)', '--fill-line': 'transparent',
};
async function shapeScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, joinFixture());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else route.abort();
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 25000 });
    await frame.evaluate(() => { if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); });
    const paint = (tokens) => frame.evaluate((t) => { const root = document.documentElement; for (const k of Object.keys(t)) root.style.setProperty(k, t[k]); }, tokens);
    const unpaint = () => frame.evaluate((names) => { names.forEach((k) => document.documentElement.style.removeProperty(k)); }, Object.keys(SHAPE));
    // Ce que chaque surface montre, lu sur le style calculé.
    const readStyles = (box, title, primary, secondary) => frame.evaluate(({ box, title, primary, secondary }) => {
      const q = (sel) => (sel ? document.querySelector(sel) : null);
      const cs = (el) => (el ? getComputedStyle(el) : null);
      const b = cs(q(box)); const t = cs(q(title)); const p = cs(q(primary)); const sec = cs(q(secondary));
      return {
        box: b && { radius: b.borderTopLeftRadius, image: b.backgroundImage, size: b.backgroundSize, shown: !!q(box).getBoundingClientRect().width },
        title: t && { family: t.fontFamily, weight: t.fontWeight, transform: t.textTransform, spacing: t.letterSpacing },
        primary: p && { image: p.backgroundImage, radius: p.borderTopLeftRadius },
        secondary: sec && { radius: sec.borderTopLeftRadius },
      };
    }, { box, title, primary, secondary });
    const surfaces = {
      'Réglages': { open: async () => { await frame.click('#open-settings'); await frame.waitForSelector('#settings-modal .settings-modal-content', { state: 'visible' }); }, close: async () => { await frame.click('#settings-close'); }, args: ['#settings-modal .settings-modal-content', '#settings-modal .settings-modal-header h3', null, null] },
      'fenêtre du kit': {
        open: async () => { await frame.evaluate(() => { GristBI.dialogs.confirm({ title: 'Supprimer cette vue ?', message: 'Définitif.', confirmLabel: 'Supprimer' }); }); await frame.waitForSelector('.pp-modal-box', { state: 'visible', timeout: 8000 }); await frame.waitForTimeout(250); },
        close: async () => { await frame.click('.pp-modal-actions button:not(.pp-modal-primary)'); await frame.waitForTimeout(250); },
        args: ['.pp-modal-box', '.pp-modal-header h2', '.pp-modal-actions button.pp-modal-primary', '.pp-modal-actions button:not(.pp-modal-primary)'],
      },
      'panneau « Ajouter une tuile »': { open: async () => { await frame.evaluate(() => { GristBI.openTilePanel({ step: 'choose' }); }); await frame.waitForTimeout(700); }, close: async () => { await frame.evaluate(() => { GristBI.closeTilePanel(false); }); }, args: ['.tile-panel', '.tile-panel-header h2', null, null] },
    };
    const read = {};
    for (const phase of ['sans ambiance', 'avec ambiance']) {
      if (phase === 'avec ambiance') await paint(SHAPE); else await unpaint();
      read[phase] = {};
      for (const [name, surface] of Object.entries(surfaces)) {
        try {
          await surface.open();
          read[phase][name] = await readStyles(...surface.args);
          await surface.close();
        } catch (e) { problems.push(`${name} (${phase}) : ${String(e && e.message || e).split('\n')[0]}`); }
      }
    }
    const has = (v, what) => typeof v === 'string' && v.includes(what);
    for (const name of Object.keys(surfaces)) {
      const off = read['sans ambiance'][name]; const on = read['avec ambiance'][name];
      if (!off || !on || !off.box || !on.box) { problems.push(`${name} : rien lu`); continue; }
      // Sans ambiance : le filet n'existe pas (image « none »), le titre garde son poids d'origine, rien ne dépend des jetons d'ambiance.
      if (off.box.image !== 'none') problems.push(`${name}, sans ambiance : un fond d'image « ${off.box.image.slice(0, 50)} » alors qu'aucun filet n'est posé`);
      if (has(off.title.family, 'Georgia') || off.title.transform === 'uppercase') problems.push(`${name}, sans ambiance : le titre prend la police ou la casse d'une ambiance absente`);
      if (off.box.radius === on.box.radius) problems.push(`${name} : l'arrondi ne suit pas l'ambiance (${off.box.radius} avec et sans)`);
      // Avec ambiance : le filet, l'arrondi voulu, la police, le poids, la casse et l'espacement des titres.
      // Le filet est celui des FENÊTRES (comme chez Publipostage+) : le panneau latéral, une surface de la page, n'en pose pas.
      const isPanel = name.startsWith('panneau');
      if (isPanel) { if (on.box.image !== 'none') problems.push(`${name}, avec ambiance : le panneau porte un filet de fenêtre (« ${on.box.image.slice(0, 40)} »)`); }
      else if (!has(on.box.image, 'linear-gradient') || on.box.size !== '100% 3px') problems.push(`${name}, avec ambiance : filet absent (image « ${on.box.image.slice(0, 40)} », taille « ${on.box.size} »)`);
      const wantRadius = isPanel ? '16px' : '18px';
      if (on.box.radius !== wantRadius) problems.push(`${name}, avec ambiance : arrondi « ${on.box.radius} » au lieu de ${wantRadius}`);
      if (!has(on.title.family, 'Georgia') || on.title.weight !== '800' || on.title.transform !== 'uppercase' || on.title.spacing === 'normal') problems.push(`${name}, avec ambiance : titre ${JSON.stringify(on.title)}`);
    }
    // Le bouton plein du kit prend le `--fill` de l'ambiance (un dégradé), les deux boutons les arrondis des boutons ; sans ambiance, plein et carré comme avant.
    const kitOff = read['sans ambiance']['fenêtre du kit']; const kitOn = read['avec ambiance']['fenêtre du kit'];
    if (kitOff && kitOn && kitOff.primary && kitOn.primary) {
      if (has(kitOff.primary.image, 'gradient')) problems.push('fenêtre du kit, sans ambiance : le bouton plein est un dégradé');
      if (!has(kitOn.primary.image, 'linear-gradient')) problems.push(`fenêtre du kit, avec ambiance : le bouton plein ne prend pas --fill (image « ${kitOn.primary.image.slice(0, 40)} »)`);
      if (kitOn.primary.radius !== '999px' || kitOn.secondary.radius !== '999px') problems.push(`fenêtre du kit, avec ambiance : arrondis des boutons « ${kitOn.primary.radius} » / « ${kitOn.secondary.radius} » au lieu de 999px`);
      if (kitOff.primary.radius === '999px') problems.push('fenêtre du kit, sans ambiance : boutons ronds sans ambiance');
    }
    if (!problems.length) verified.push('Réglages, fenêtre du kit et panneau : filet, arrondis, police et casse des titres suivent l\'ambiance ; bouton plein du kit = --fill ; sans ambiance, valeurs d\'avant');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * Objectifs et cibles, lot 1 (10/12/2026) dans la vraie page, sous sa politique, avec de VRAIS gestes : une Progression « Ventes par région » dont la colonne
 * d'objectifs `Cible` est RECOPIÉE sur chaque ligne (le piège mesuré de l'étude : 9 lignes par région, donc 9 x la cible en Somme).
 *  - le formulaire : l'agrégation de l'objectif n'apparaît qu'avec une colonne d'objectifs, le sens se choisit, les seuils par défaut suivent le sens
 *    (90 / 60 pour atteindre, 100 / 110 pour ne pas dépasser) sans écraser des seuils que la personne a modifiés, les libellés disent « jusqu'à » ;
 *  - la tuile posée par un VRAI clic porte `targetAgg: 'max'` et `targetDir: 'atMost'` et RIEN d'autre de nouveau (pas de seuils écrits quand ce sont les défauts) ;
 *  - la Progression lit la cible une fois (pourcentages = ventes / cible de la région), colore selon le sens (90 % vert, 105 % orange, 130 % rouge, 50 % vert), dit
 *    l'écart en toutes lettres dans l'infobulle de la ligne, et sa légende dit « Vert ≤ 100 % » ; une 2e Progression laissée à la Somme garde le résultat d'avant (1/9) ;
 *  - la carte KPI (cible agrégée par Max, courbe, tendance, sens) écrit sa ligne d'écart et ne déborde de sa tuile dans AUCUNE disposition ;
 *  - « Modifier » relit l'agrégation, le sens et les seuils du sens.
 */
function targetsFixture() {
  const table = salesTable();
  const sums = {};
  table.Region.forEach((r, i) => { sums[r] = (sums[r] || 0) + table.Montant[i]; });
  const wanted = { Nord: 90, Sud: 105, Est: 130, Ouest: 50 }; // % de la limite consommée voulus : vert, orange, rouge, vert
  const cible = {};
  Object.keys(wanted).forEach((r) => { cible[r] = Math.round(sums[r] * 100 / wanted[r]); });
  table.Cible = table.Region.map((r) => cible[r]); // la cible de la région, RECOPIÉE sur chacune de ses 9 lignes
  table.Annee = table.id.map((id) => 2023 + (id % 3));
  return { fixture: { Ventes: table }, sums, cible, wanted };
}

async function targetsScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const { fixture, sums, cible, wanted } = targetsFixture();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((f) => { window.__gristStubPreseed = f; }, fixture);
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => { console.error('[CSP] ' + e.violatedDirective + ' bloqué : ' + (e.blockedURI || e.sample || '')); });
  });
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 25000 });
    await frame.evaluate(() => { GristBI.i18n.setLang('fr'); if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); });
    const visible = (id) => frame.evaluate((i) => !document.getElementById(i).hidden, id);
    const pickColumn = async (id, text) => { await frame.click('#' + id); await frame.press('#' + id, 'Control+A'); await frame.type('#' + id, text); await frame.press('#' + id, 'Enter'); };
    const readForm = () => frame.evaluate(() => ({
      agg: document.getElementById('tile-target-agg').value, dir: document.getElementById('tile-target-dir').value,
      good: document.getElementById('tile-good-pct').value, warn: document.getElementById('tile-warn-pct').value,
      goodLabel: document.getElementById('tile-good-pct-label').textContent, warnLabel: document.getElementById('tile-warn-pct-label').textContent
    }));

    // ---- Le formulaire --------------------------------------------------------------------------------------------------------------------------
    await frame.evaluate(() => { GristBI.openTilePanel({ type: 'progress' }); });
    await frame.waitForSelector('#tile-dimension', { state: 'visible', timeout: 8000 });
    await pickColumn('tile-dimension', 'region');
    await pickColumn('tile-measure', 'montant');
    await frame.selectOption('#tile-agg', 'sum');
    if (await visible('tile-target-agg-field')) problems.push('formulaire : l\'agrégation de l\'objectif est visible sans colonne d\'objectifs (une valeur saisie n\'est pas agrégée)');
    if (!(await visible('tile-target-dir-field'))) problems.push('formulaire : le sens de l\'objectif est absent pour une Progression');
    await pickColumn('tile-target-column', 'cible');
    if (!(await visible('tile-target-agg-field'))) problems.push('formulaire : choisir une colonne d\'objectifs ne montre pas son agrégation');
    let f = await readForm();
    if (f.agg !== '' || f.dir !== 'atLeast' || f.good !== '90' || f.warn !== '60') problems.push('formulaire : valeurs de départ ' + JSON.stringify(f));
    await frame.selectOption('#tile-target-agg', 'max');
    await frame.selectOption('#tile-target-dir', 'atMost');
    f = await readForm();
    if (f.good !== '100' || f.warn !== '110') problems.push('formulaire : « ne pas dépasser » ne ramène pas les seuils par défaut à 100 / 110 : ' + JSON.stringify(f));
    if (!/jusqu/.test(f.goodLabel) || !/jusqu/.test(f.warnLabel)) problems.push('formulaire : les libellés des seuils ne disent pas « jusqu\'à » : ' + JSON.stringify([f.goodLabel, f.warnLabel]));
    await frame.selectOption('#tile-target-dir', 'atLeast');
    f = await readForm();
    if (f.good !== '90' || f.warn !== '60' || /jusqu/.test(f.goodLabel)) problems.push('formulaire : le retour à « atteindre » ne rend pas 90 / 60 et « à partir de » : ' + JSON.stringify(f));
    // Un seuil que la personne a modifié n'est jamais écrasé par un changement de sens.
    await frame.fill('#tile-good-pct', '95');
    await frame.selectOption('#tile-target-dir', 'atMost');
    f = await readForm();
    if (f.good !== '95') problems.push('formulaire : un seuil modifié (95) est écrasé par le changement de sens : ' + JSON.stringify(f));
    await frame.fill('#tile-good-pct', '100');
    await frame.fill('#tile-warn-pct', '110');
    // Seuils incohérents pour une limite : refusés, la tuile n'est pas posée.
    await frame.fill('#tile-warn-pct', '90');
    await frame.click('#submit-tile');
    await frame.waitForTimeout(300);
    const refused = await frame.evaluate(() => ({ tiles: GristBI.store.getState().tiles.length, error: (document.getElementById('tile-good-pct').closest('.field').querySelector('.field-error') || {}).textContent || '' }));
    if (refused.tiles !== 0) problems.push('formulaire : des seuils incohérents (vert 100 > orange 90) ont posé une tuile');
    await frame.fill('#tile-warn-pct', '110');
    verified.push('formulaire : agrégation visible avec la colonne d\'objectifs seulement, seuils 100 / 110 pour une limite sans écraser un seuil modifié, seuils incohérents refusés');

    // ---- Un VRAI clic pose la tuile --------------------------------------------------------------------------------------------------------------
    await frame.click('#submit-tile');
    const added = await frame.waitForFunction(() => GristBI.store.getState().tiles.some((tl) => tl.type === 'progress'), null, { timeout: 8000 }).then(() => true, () => false);
    if (!added) { problems.push('la Progression n\'a pas été ajoutée'); return { problems, verified }; }
    const saved = await frame.evaluate(() => JSON.parse(JSON.stringify(GristBI.store.getState().tiles.find((tl) => tl.type === 'progress'))));
    const novel = Object.keys(saved).filter((k) => ['targetAgg', 'targetDir', 'goodPct', 'warnPct', 'target'].includes(k)).sort();
    if (saved.targetAgg !== 'max' || saved.targetDir !== 'atMost' || saved.targetColumn !== 'Cible') problems.push('tuile posée : ' + JSON.stringify(saved));
    if (novel.join() !== 'targetAgg,targetDir') problems.push('tuile posée : champs d\'objectif écrits « ' + novel.join() + ' » (seuls targetAgg et targetDir, jamais les seuils par défaut)');
    verified.push('un vrai clic pose la tuile avec targetAgg « max » et targetDir « atMost », sans seuil écrit');

    // ---- La Progression -------------------------------------------------------------------------------------------------------------------------------
    await frame.evaluate(() => GristBI.store.addTile({ id: 'prog-somme', type: 'progress', title: 'Somme', dimension: 'Region', measure: 'Montant', aggFn: 'sum', targetColumn: 'Cible' }));
    await frame.evaluate(async () => { await GristBI.charts.whenSettled(); });
    await frame.waitForTimeout(500);
    const readRows = (tileId) => frame.evaluate((id) => Array.from(document.querySelectorAll('.tile[data-tile-id="' + id + '"] .prog-row')).map((row) => ({
      label: row.querySelector('.prog-label').textContent,
      pct: parseFloat(row.querySelector('.prog-pct').textContent.replace(/[^\d,.-]/g, '').replace(',', '.')),
      level: (row.querySelector('.prog-fill').className.match(/goal-(good|warn|bad)/) || [])[1] || null,
      title: row.title
    })), tileId);
    const maxId = saved.id;
    const maxRows = await readRows(maxId);
    const levels = { Nord: 'good', Sud: 'warn', Est: 'bad', Ouest: 'good' };
    if (maxRows.length !== 4) problems.push('Progression (Max) : ' + maxRows.length + ' lignes au lieu de 4');
    maxRows.forEach((r) => {
      if (!(r.label in wanted)) { problems.push('Progression (Max) : région inattendue « ' + r.label + ' »'); return; }
      if (Math.abs(r.pct - wanted[r.label]) > 1) problems.push('Progression (Max) : ' + r.label + ' à ' + r.pct + ' % au lieu de ~' + wanted[r.label] + ' % (cible lue ' + (sums[r.label] * 100 / r.pct).toFixed(0) + ' pour ' + cible[r.label] + ')');
      if (r.level !== levels[r.label]) problems.push('Progression (Max, ne pas dépasser) : ' + r.label + ' à ' + r.pct + ' % est « ' + r.level + ' » au lieu de « ' + levels[r.label] + ' »');
    });
    const byLabel = Object.fromEntries(maxRows.map((r) => [r.label, r]));
    if (byLabel.Nord && !/de marge/.test(byLabel.Nord.title)) problems.push('Progression : l\'infobulle de Nord (sous la limite) ne dit pas la marge : « ' + byLabel.Nord.title + ' »');
    if (byLabel.Est && !/limite dépassée de/.test(byLabel.Est.title)) problems.push('Progression : l\'infobulle d\'Est (au-dessus de la limite) ne dit pas le dépassement : « ' + byLabel.Est.title + ' »');
    if (byLabel.Est) {
      const gapDigits = String(Math.round(cible.Est ? Math.abs(sums.Est - cible.Est) : 0));
      if (byLabel.Est.title.replace(/[^\d]/g, '').indexOf(gapDigits) === -1) problems.push('Progression : l\'écart d\'Est ne vaut pas ' + gapDigits + ' : « ' + byLabel.Est.title + ' »');
    }
    const legend = await frame.evaluate((id) => document.querySelector('.tile[data-tile-id="' + id + '"] .prog-legend').textContent, maxId);
    if (!/≤\s*100\s*%/.test(legend)) problems.push('Progression : la légende d\'une limite ne dit pas « ≤ 100 % » : « ' + legend + ' »');
    const sumRows = await readRows('prog-somme');
    sumRows.forEach((r) => {
      if (r.label in wanted && Math.abs(r.pct * 9 - wanted[r.label]) > 2) problems.push('Progression (Somme, comme avant) : ' + r.label + ' à ' + r.pct + ' % : la cible recopiée 9 fois devait donner ~' + (wanted[r.label] / 9).toFixed(1) + ' %');
    });
    verified.push('Progression : cible lue UNE fois avec Max (pourcentages attendus, vert / orange / rouge selon le sens), écart dit dans l\'infobulle, légende « ≤ 100 % » ; la Somme garde son résultat d\'avant (cible x 9)');

    // ---- La carte KPI : l'écart, et la place dans chaque disposition -----------------------------------------------------------------------------------
    const totals = Object.values(sums).reduce((a, b) => a + b, 0);
    const maxTarget = Math.max(...Object.values(cible));
    await frame.evaluate(() => GristBI.store.addTile({ id: 'kpi-limite', type: 'kpi', title: 'Total des ventes', measure: 'Montant', aggFn: 'sum', targetColumn: 'Cible', targetAgg: 'max', targetDir: 'atMost', trendDimension: 'Annee', kpiSparkline: true }));
    await frame.evaluate(async () => { await GristBI.charts.whenSettled(); });
    await frame.waitForTimeout(500);
    const wantSide = totals > maxTarget ? 'over' : 'under';
    const wantGap = String(Math.round(Math.abs(totals - maxTarget)));
    const fit = async (layout) => {
      await frame.evaluate((id) => { const st = GristBI.store.getState(); GristBI.store.setPageLayout(st.currentPageId, id); }, layout);
      await frame.waitForTimeout(700);
      await frame.evaluate(async () => { await GristBI.charts.whenSettled(); });
      return frame.evaluate((id) => {
        const el = document.querySelector('.tile[data-tile-id="kpi-limite"]');
        const gap = el.querySelector('.goal-gap');
        const tile = el.getBoundingClientRect(); const line = gap.getBoundingClientRect();
        return { layout: document.getElementById('tiles').dataset.layout || 'grid', hidden: gap.hidden, text: gap.textContent, title: gap.title, overflow: el.scrollHeight - el.clientHeight, gapBelow: Math.round(line.bottom - tile.bottom), height: Math.round(tile.height), wide: line.width > 0 };
      }, layout);
    };
    const results = [];
    for (const layout of ['grid', 'report', 'board', 'spotlight', 'rail']) results.push(await fit(layout));
    results.forEach((r, i) => {
      const asked = ['grid', 'report', 'board', 'spotlight', 'rail'][i];
      if (asked !== 'grid' && r.layout !== asked) problems.push('carte KPI : la disposition « ' + asked + ' » n\'est pas appliquée (data-layout « ' + r.layout + ' ») : la place n\'est pas vérifiée');
      if (r.hidden || !r.text) problems.push('carte KPI (' + asked + ') : la ligne d\'écart est vide ou masquée');
      if (r.overflow > 0 || r.gapBelow > 0) problems.push('carte KPI (' + asked + ') : la ligne d\'écart déborde de la tuile (débordement ' + r.overflow + ' px, ligne ' + r.gapBelow + ' px sous le bord, tuile de ' + r.height + ' px)');
    });
    const first = results[0];
    if (wantSide === 'over' ? !/limite dépassée de/.test(first.text) : !/de marge/.test(first.text)) problems.push('carte KPI : la phrase attendue est « ' + wantSide + ' » (total ' + totals + ', limite ' + maxTarget + ') : « ' + first.text + ' »');
    if (first.text.replace(/[^\d]/g, '') !== wantGap) problems.push('carte KPI : l\'écart vaut « ' + first.text + ' » au lieu de ' + wantGap);
    if (first.title !== first.text) problems.push('carte KPI : l\'infobulle de la ligne d\'écart ne reprend pas le texte entier');
    verified.push('carte KPI (Max, ne pas dépasser, courbe, tendance) : ligne d\'écart « ' + first.text + ' », sans débordement dans les 5 dispositions');
    await frame.evaluate((id) => { GristBI.store.setPageLayout(GristBI.store.getState().currentPageId, 'grid'); }, 'grid');

    // ---- « Modifier » relit les nouveaux champs --------------------------------------------------------------------------------------------------------
    await frame.evaluate((id) => { GristBI.mainParts.startEditTile(GristBI.store.getState().tiles.find((tl) => tl.id === id)); }, maxId);
    await frame.waitForSelector('#tile-target-dir', { state: 'visible', timeout: 8000 });
    await frame.waitForTimeout(300);
    f = await readForm();
    if (f.agg !== 'max' || f.dir !== 'atMost' || f.good !== '100' || f.warn !== '110' || !/jusqu/.test(f.goodLabel)) problems.push('Modifier : le formulaire relit ' + JSON.stringify(f));
    if (!(await visible('tile-target-agg-field'))) problems.push('Modifier : l\'agrégation de l\'objectif est masquée alors que la tuile a une colonne d\'objectifs');
    await frame.evaluate(() => { GristBI.closeTilePanel(false); });
    // Une tuile d'avant ce lot (ni agrégation ni sens) s'ouvre sur les valeurs d'origine.
    await frame.evaluate(() => { GristBI.mainParts.startEditTile(GristBI.store.getState().tiles.find((tl) => tl.id === 'prog-somme')); });
    await frame.waitForSelector('#tile-target-dir', { state: 'visible', timeout: 8000 });
    await frame.waitForTimeout(300);
    f = await readForm();
    if (f.agg !== '' || f.dir !== 'atLeast' || f.good !== '90' || f.warn !== '60') problems.push('Modifier (tuile d\'avant ce lot) : le formulaire relit ' + JSON.stringify(f));
    await frame.evaluate(() => { GristBI.closeTilePanel(false); });
    verified.push('« Modifier » relit agrégation, sens et seuils du sens ; une tuile d\'avant ce lot s\'ouvre sur les valeurs d\'origine');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * Objectifs et cibles, lot 2 (10/12/2026) : « Colonne d'objectifs » dans la ligne de repère d'un graphique (un trait par catégorie, agrégé par catégorie avec
 * l'agrégation de l'objectif) et « Colorer les barres selon l'objectif ». Joué comme une personne : formulaire, VRAI clic sur « Ajouter », VRAI clic sur une barre.
 *  - le formulaire : « Colonne d'objectifs » dans Ligne de repère, colonne et agrégation dans les Options avancées, case de couleur seulement avec UNE série
 *    (pas avec une colonne de séries), sens et seuils seulement quand la case est cochée ;
 *  - la tuile posée porte `refLine: 'column'`, `targetColumn`, `targetAgg: 'max'`, `colorByTarget: true` et AUCUN seuil écrit (ce sont les défauts) ;
 *  - le graphique : série « Objectif » (un trait par barre, au bon endroit : un pixel lu dans l'image), barres colorées par niveau (jetons `--good` / `--caution` /
 *    `--critical`), la catégorie sans objectif (cible vide) sans trait ni couleur, infobulle « Réel · Objectif · % de l'objectif » ;
 *  - l'agrégation : sans `targetAgg` la cible recopiée sur 9 lignes est SOMMÉE (9 x), avec `max` elle est lue une fois ;
 *  - un VRAI clic sur une barre pose le filtre croisé : les traits des autres catégories s'estompent, et une AUTRE tuile lit la cible des lignes filtrées ;
 *  - barres horizontales (trait vertical) et courbe (escalier pointillé, trou là où il n'y a pas d'objectif, jamais de couleur) ;
 *  - « Modifier » relit tous les champs.
 */
function targetBarsFixture() {
  const table = salesTable();
  const sums = {};
  table.Region.forEach((r, i) => { sums[r] = (sums[r] || 0) + table.Montant[i]; });
  const wanted = { Nord: 120, Sud: 75, Est: 40 }; // % de l'objectif voulus : vert, orange, rouge ; Ouest n'a PAS d'objectif (cellule vide)
  const cible = {};
  Object.keys(wanted).forEach((r) => { cible[r] = Math.round(sums[r] * 100 / wanted[r]); });
  table.Cible = table.Region.map((r) => (r in cible ? cible[r] : null)); // la cible de la région, RECOPIÉE sur chacune de ses 9 lignes
  return { fixture: { Ventes: table }, sums, cible, wanted };
}

async function targetBarsScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const { fixture, sums, cible, wanted } = targetBarsFixture();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((f) => { window.__gristStubPreseed = f; }, fixture);
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => { console.error('[CSP] ' + e.violatedDirective + ' bloqué : ' + (e.blockedURI || e.sample || '')); });
  });
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 25000 });
    await frame.evaluate(() => { GristBI.i18n.setLang('fr'); if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); });
    const visible = (id) => frame.evaluate((i) => !document.getElementById(i).hidden, id);
    const pickColumn = async (id, text) => { await frame.click('#' + id); await frame.press('#' + id, 'Control+A'); await frame.type('#' + id, text); await frame.press('#' + id, 'Enter'); };
    const settle = async () => { await frame.evaluate(async () => { await GristBI.charts.whenSettled(); }); await frame.waitForTimeout(1300); };
    // Ce que dessine une tuile : séries, couleurs des barres, objectifs, estompage, légende, lus dans l'option ECharts vivante.
    const readChart = (id) => frame.evaluate((tileId) => {
      const el = document.querySelector('.tile[data-tile-id="' + tileId + '"] .tile-chart');
      const inst = el && echarts.getInstanceByDom(el);
      if (!inst) return null;
      const opt = inst.getOption();
      const horizontal = !!(opt.yAxis && opt.yAxis[0] && opt.yAxis[0].type === 'category');
      const axis = (horizontal ? opt.yAxis : opt.xAxis)[0];
      const colorOf = (d) => (d && typeof d === 'object' && d.itemStyle && d.itemStyle.color) || null;
      const opacityOf = (d) => (d && typeof d === 'object' && d.itemStyle && d.itemStyle.opacity != null ? d.itemStyle.opacity : 1);
      const bars = opt.series[0];
      const mark = opt.series.find((s) => s.name === 'Objectif') || null;
      return {
        categories: (axis.data || []).map(String), horizontal,
        types: opt.series.map((s) => s.type + (s.step ? ':' + s.step : '')),
        barColors: Array.isArray(bars.data) ? bars.data.map(colorOf) : [],
        barOpacity: Array.isArray(bars.data) ? bars.data.map(opacityOf) : [],
        markData: mark && Array.isArray(mark.data) ? mark.data.map((d) => (d && typeof d === 'object' && !Array.isArray(d) ? d.value : d)) : null,
        markDashed: !!(mark && mark.lineStyle && mark.lineStyle.type === 'dashed'),
        legend: (opt.legend && opt.legend[0] && opt.legend[0].data) || null,
        tokens: ['--good', '--caution', '--critical'].map((k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim().toLowerCase())
      };
    }, id);
    const sameColor = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
    const readForm = () => frame.evaluate(() => ({
      refLine: document.getElementById('tile-refline').value,
      column: document.getElementById('tile-target-column').value,
      agg: document.getElementById('tile-target-agg').value,
      color: document.getElementById('tile-color-target').checked,
      dir: document.getElementById('tile-target-dir').value,
      good: document.getElementById('tile-good-pct').value, warn: document.getElementById('tile-warn-pct').value
    }));

    // ---- Le formulaire --------------------------------------------------------------------------------------------------------------------------
    await frame.evaluate(() => { GristBI.openTilePanel({ type: 'bar' }); });
    await frame.waitForSelector('#tile-dimension', { state: 'visible', timeout: 8000 });
    await pickColumn('tile-dimension', 'region');
    await pickColumn('tile-measure', 'montant');
    await frame.selectOption('#tile-agg', 'sum');
    await frame.evaluate(() => { document.getElementById('tile-advanced').open = true; });
    if (!(await visible('tile-refline-field'))) problems.push('formulaire : la ligne de repère est absente d\'un graphique en barres');
    const options = await frame.evaluate(() => Array.from(document.getElementById('tile-refline').options).map((o) => o.value));
    if (!options.includes('column')) problems.push('formulaire : « Colonne d\'objectifs » manque à la ligne de repère (' + options.join(',') + ')');
    if (await visible('tile-target-column-field') || await visible('tile-color-target-field')) problems.push('formulaire : colonne d\'objectifs ou case de couleur visibles sans repère');
    await frame.selectOption('#tile-refline', 'column');
    if (!(await visible('tile-target-column-field'))) problems.push('formulaire : « Colonne d\'objectifs » ne montre pas le champ de la colonne');
    if (await visible('tile-target-agg-field')) problems.push('formulaire : l\'agrégation de l\'objectif est visible avant le choix d\'une colonne');
    if (!(await visible('tile-color-target-field'))) problems.push('formulaire : la case « Colorer les barres selon l\'objectif » est absente avec une seule série');
    if (await visible('tile-target-dir-field') || await visible('tile-thresholds-field')) problems.push('formulaire : sens et seuils visibles alors que la case de couleur n\'est pas cochée');
    await pickColumn('tile-target-column', 'cible');
    if (!(await visible('tile-target-agg-field'))) problems.push('formulaire : l\'agrégation de l\'objectif reste masquée avec une colonne d\'objectifs');
    await frame.selectOption('#tile-target-agg', 'max');
    await frame.check('#tile-color-target');
    if (!(await visible('tile-target-dir-field')) || !(await visible('tile-thresholds-field'))) problems.push('formulaire : cocher la couleur ne montre pas le sens et les seuils de l\'objectif');
    const inSlot = await frame.evaluate(() => document.getElementById('tile-target-slot').contains(document.getElementById('tile-target-column')));
    if (!inSlot) problems.push('formulaire : les champs d\'objectif ne sont pas déplacés dans les Options avancées pour un graphique');
    // Avec une colonne de séries, la case de couleur disparaît (un graphique à plusieurs séries n'a pas de couleur de niveau).
    await pickColumn('tile-series', 'produit');
    if (await visible('tile-color-target-field')) problems.push('formulaire : la case de couleur reste visible avec une colonne de séries');
    await frame.evaluate(() => { const s = document.getElementById('tile-series'); s.value = ''; s.dispatchEvent(new Event('change', { bubbles: true })); });
    if (!(await visible('tile-color-target-field'))) problems.push('formulaire : la case de couleur ne revient pas quand la colonne de séries est vidée');
    await frame.check('#tile-color-target');
    verified.push('formulaire : « Colonne d\'objectifs » dans la ligne de repère, colonne et agrégation dans les Options avancées, case de couleur seulement avec une série unique, sens et seuils seulement une fois la case cochée');

    // ---- Un VRAI clic pose la tuile ---------------------------------------------------------------------------------------------------------------
    await frame.click('#submit-tile');
    const added = await frame.waitForFunction(() => GristBI.store.getState().tiles.some((tl) => tl.type === 'bar'), null, { timeout: 8000 }).then(() => true, () => false);
    if (!added) { problems.push('le graphique en barres n\'a pas été ajouté'); return { problems, verified }; }
    const saved = await frame.evaluate(() => JSON.parse(JSON.stringify(GristBI.store.getState().tiles.find((tl) => tl.type === 'bar'))));
    if (saved.refLine !== 'column' || saved.targetColumn !== 'Cible' || saved.targetAgg !== 'max' || saved.colorByTarget !== true) problems.push('tuile posée : ' + JSON.stringify(saved));
    const extra = Object.keys(saved).filter((k) => ['goodPct', 'warnPct', 'targetDir', 'target', 'refValue'].includes(k));
    if (extra.length) problems.push('tuile posée : champs écrits en trop « ' + extra.join() + ' » (seuils, sens et valeur ne s\'écrivent que s\'ils diffèrent du défaut)');
    verified.push('un vrai clic pose la tuile avec refLine « column », targetColumn, targetAgg « max » et colorByTarget, sans seuil écrit');
    await settle();

    // ---- Le graphique : traits, couleurs, infobulle, pixel ---------------------------------------------------------------------------------------------
    const first = await readChart(saved.id);
    if (!first) { problems.push('graphique : aucune instance ECharts pour la tuile posée'); return { problems, verified }; }
    if (first.types.join() !== 'bar,custom') problems.push('graphique : séries « ' + first.types.join() + ' » au lieu de « bar,custom »');
    const index = Object.fromEntries(first.categories.map((c, i) => [c, i]));
    const [good, caution, critical] = first.tokens;
    const wantColor = { Nord: good, Sud: caution, Est: critical };
    Object.keys(wantColor).forEach((r) => { if (!sameColor(first.barColors[index[r]], wantColor[r])) problems.push('couleurs : ' + r + ' à ~' + wanted[r] + ' % est « ' + first.barColors[index[r]] + ' » au lieu de « ' + wantColor[r] + ' »'); });
    if (first.barColors[index.Ouest] && [good, caution, critical].some((c) => sameColor(first.barColors[index.Ouest], c))) problems.push('couleurs : Ouest (sans objectif) porte la couleur d\'un niveau : « ' + first.barColors[index.Ouest] + ' »');
    if (!first.legend || first.legend.join() !== 'Objectif') problems.push('graphique : la légende d\'une série unique devrait dire « Objectif » : ' + JSON.stringify(first.legend));
    const markFor = (chart) => chart.categories.map((c, i) => chart.markData && chart.markData.find((d) => Array.isArray(d) && d[0] === i));
    const marks = markFor(first);
    Object.keys(cible).forEach((r) => { const m = marks[index[r]]; if (!m || Math.abs(m[1] - cible[r]) > 0.5) problems.push('traits : ' + r + ' vaut ' + (m ? m[1] : 'absent') + ' au lieu de ' + cible[r] + ' (Max : la cible recopiée est lue UNE fois)'); });
    if (marks[index.Ouest]) problems.push('traits : Ouest (cible vide) porte un trait à ' + marks[index.Ouest][1]);
    verified.push('graphique : un trait par catégorie à la cible lue une fois (Max), barres vert / orange / rouge selon le niveau, aucune couleur ni trait pour la catégorie sans objectif, légende « Objectif »');

    // L'infobulle dit le réel, l'objectif et le pourcentage : la couleur n'est jamais seule.
    const tipText = async (category) => {
      await frame.evaluate(({ id, i }) => {
        const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + id + '"] .tile-chart'));
        inst.dispatchAction({ type: 'showTip', seriesIndex: 0, dataIndex: i });
      }, { id: saved.id, i: index[category] });
      await frame.waitForTimeout(400);
      return frame.evaluate((id) => document.querySelector('.tile[data-tile-id="' + id + '"] .tile-chart').innerText.replace(/\s+/g, ' '), saved.id);
    };
    for (const r of ['Nord', 'Sud', 'Est']) {
      const text = await tipText(r);
      const pct = (text.match(/(\d+(?:[.,]\d+)?)\s*%\s*de l/) || [])[1];
      if (!/Réel/.test(text) || !/Objectif/.test(text) || pct == null || Math.abs(parseFloat(pct.replace(',', '.')) - wanted[r]) > 1.5) problems.push('infobulle : ' + r + ' devrait dire « Réel », « Objectif » et ~' + wanted[r] + ' % de l\'objectif : « ' + text.slice(0, 160) + ' »');
    }
    const ouestTip = await tipText('Ouest');
    if (/Objectif/.test(ouestTip.replace('Objectif', '')) && /% de l/.test(ouestTip)) problems.push('infobulle : Ouest (sans objectif) affiche un pourcentage : « ' + ouestTip.slice(0, 160) + ' »');
    await frame.evaluate((id) => { echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + id + '"] .tile-chart')).dispatchAction({ type: 'hideTip' }); }, saved.id);
    verified.push('infobulle : « Réel », « Objectif » et le pourcentage de l\'objectif pour chaque catégorie qui en a un');

    // Le trait est vraiment DESSINÉ à la hauteur de la cible : un pixel foncé de l'image du graphique à (catégorie, cible), clair juste à côté.
    const strokeAt = (id, category, target, horizontal) => frame.evaluate(async ({ id: tileId, category: cat, target: val, horizontal: h }) => {
      const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + tileId + '"] .tile-chart'));
      const [x, y] = inst.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, h ? [val, cat] : [cat, val]);
      const url = inst.getDataURL({ pixelRatio: 1, backgroundColor: '#ffffff' });
      const img = new Image(); img.src = url; await img.decode();
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
      const lum = (px, py) => { const d = ctx.getImageData(Math.round(px), Math.round(py), 1, 1).data; return 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2]; };
      let darkest = 255;
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) darkest = Math.min(darkest, lum(x + dx, y + dy));
      // Un point 9 px plus loin le long de la direction de la valeur (au-dessus de la cible pour des barres verticales) est ou le fond de la barre ou le fond blanc, jamais le trait.
      const aside = h ? lum(x + 9, y) : lum(x, y - 9);
      return { x: Math.round(x), y: Math.round(y), darkest: Math.round(darkest), aside: Math.round(aside) };
    }, { id, category, target, horizontal });
    const stroke = await strokeAt(saved.id, 'Nord', cible.Nord, false);
    if (stroke.darkest > 90) problems.push('pixel : aucun trait sombre au point (Nord, ' + cible.Nord + ') = (' + stroke.x + ', ' + stroke.y + ') : le plus sombre vaut ' + stroke.darkest);
    verified.push('pixel : le trait de Nord est dessiné au point (catégorie, cible) du graphique (luminance ' + stroke.darkest + ')');

    // ---- L'agrégation : sans `targetAgg` la cible recopiée est sommée ----------------------------------------------------------------------------------
    await frame.evaluate(() => GristBI.store.addTile({ id: 'bars-somme', type: 'bar', title: 'Sans agrégation', dimension: 'Region', measure: 'Montant', aggFn: 'sum', refLine: 'column', targetColumn: 'Cible' }));
    await settle();
    const sumChart = await readChart('bars-somme');
    const sumMarks = markFor(sumChart);
    if (!sumMarks[index.Nord] || Math.abs(sumMarks[index.Nord][1] - cible.Nord * 9) > 1) problems.push('agrégation : sans targetAgg le trait de Nord vaut ' + (sumMarks[index.Nord] ? sumMarks[index.Nord][1] : 'absent') + ' au lieu de ' + (cible.Nord * 9) + ' (9 lignes sommées, comme avant ce lot)');
    if (sumChart.barColors.some((c) => c)) problems.push('couleurs : une tuile sans colorByTarget a des barres colorées par niveau');
    // Un objectif très au-dessus des barres reste DANS le cadre : l'axe des valeurs s'étend jusqu'à lui.
    const axisTop = await frame.evaluate(() => {
      const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="bars-somme"] .tile-chart'));
      return inst.getModel().getComponent('yAxis', 0).axis.scale.getExtent()[1];
    });
    if (!(axisTop >= cible.Est * 9)) problems.push('cadre : l\'axe des valeurs s\'arrête à ' + axisTop + ' alors que le trait d\'Est est à ' + (cible.Est * 9) + ' (hors cadre)');
    verified.push('agrégation : sans targetAgg la cible recopiée est sommée (9 x), avec Max elle est lue une fois ; sans colorByTarget aucune barre n\'est colorée');

    // ---- Un VRAI clic sur une barre : filtre croisé, traits estompés, autre tuile qui lit les lignes filtrées -------------------------------------------
    await frame.evaluate(() => GristBI.store.addTile({ id: 'bars-produit', type: 'bar', title: 'Par produit', dimension: 'Produit', measure: 'Montant', aggFn: 'sum', refLine: 'column', targetColumn: 'Cible', targetAgg: 'max' }));
    await settle();
    const before = markFor(await readChart('bars-produit')).map((m) => m && m[1]);
    const maxCible = Math.max(...Object.values(cible));
    if (before.some((v) => v == null || Math.abs(v - maxCible) > 0.5)) problems.push('suit les filtres : sans filtre, la cible par produit devrait être le max de toutes les régions (' + maxCible + ') : ' + JSON.stringify(before));
    const sudPoint = await frame.evaluate(({ id, value }) => {
      const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + id + '"] .tile-chart'));
      const [x, y] = inst.convertToPixel({ xAxisIndex: 0, yAxisIndex: 0 }, ['Sud', value]);
      return { x, y };
    }, { id: saved.id, value: sums.Sud / 2 });
    await frame.click('.tile[data-tile-id="' + saved.id + '"] .tile-chart', { position: sudPoint });
    const filtered = await frame.waitForFunction(() => GristBI.store.getState().activeFilters.some((f) => f.column === 'Region' && f.value === 'Sud'), null, { timeout: 5000 }).then(() => true, () => false);
    if (!filtered) problems.push('clic : un vrai clic sur la barre de Sud n\'a pas posé le filtre croisé');
    await settle();
    const dimmed = await readChart(saved.id);
    const markOpacity = await frame.evaluate((id) => {
      const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + id + '"] .tile-chart'));
      const mark = inst.getOption().series.find((s) => s.name === 'Objectif');
      return mark.data.map((d) => (Array.isArray(d) ? [d[0], d[2]] : null)).filter(Boolean);
    }, saved.id);
    markOpacity.forEach(([i, o]) => {
      const want = i === index.Sud ? 1 : 0.3;
      if (Math.abs(o - want) > 0.01) problems.push('estompage : le trait de ' + dimmed.categories[i] + ' a l\'opacité ' + o + ' au lieu de ' + want + ' après le filtre sur Sud');
    });
    dimmed.barOpacity.forEach((o, i) => { const want = i === index.Sud ? 1 : 0.3; if (Math.abs(o - want) > 0.01) problems.push('estompage : la barre de ' + dimmed.categories[i] + ' a l\'opacité ' + o + ' au lieu de ' + want); });
    const after = markFor(await readChart('bars-produit')).map((m) => m && m[1]);
    if (after.some((v) => v == null || Math.abs(v - cible.Sud) > 0.5)) problems.push('suit les filtres : après le filtre sur Sud la cible par produit devrait valoir ' + cible.Sud + ' : ' + JSON.stringify(after));
    verified.push('un vrai clic sur Sud pose le filtre croisé : barres et traits des autres catégories estompés, la tuile voisine lit la cible des seules lignes de Sud');
    await frame.evaluate(() => GristBI.store.clearFilter());

    // ---- Barres horizontales : le trait devient vertical -----------------------------------------------------------------------------------------------
    await frame.evaluate((id) => GristBI.store.updateTile(id, { horizontal: true }), saved.id);
    await settle();
    const horiz = await readChart(saved.id);
    const nordIdx = horiz.categories.indexOf('Nord');
    if (!horiz.horizontal || horiz.types.join() !== 'bar,custom') problems.push('horizontal : séries « ' + horiz.types.join() + ' », horizontal ' + horiz.horizontal);
    const hStroke = await strokeAt(saved.id, 'Nord', cible.Nord, true);
    if (hStroke.darkest > 90) problems.push('horizontal : aucun trait sombre au point (cible ' + cible.Nord + ', Nord) = (' + hStroke.x + ', ' + hStroke.y + ') : luminance ' + hStroke.darkest);
    if (nordIdx < 0) problems.push('horizontal : Nord absent des catégories');
    await frame.evaluate((id) => GristBI.store.updateTile(id, { horizontal: undefined }), saved.id);
    await settle();
    verified.push('barres horizontales : le trait d\'objectif est vertical, à la cible, au bon endroit');

    // ---- Courbe : escalier pointillé, trou sans objectif, jamais de couleur ----------------------------------------------------------------------------
    await frame.evaluate(() => GristBI.store.addTile({ id: 'ligne-cible', type: 'line', title: 'Courbe', dimension: 'Region', measure: 'Montant', aggFn: 'sum', refLine: 'column', targetColumn: 'Cible', targetAgg: 'max' }));
    await settle();
    const line = await readChart('ligne-cible');
    if (line.types.join() !== 'line,line:middle') problems.push('courbe : séries « ' + line.types.join() + ' » au lieu de « line,line:middle »');
    if (!line.markDashed) problems.push('courbe : l\'escalier d\'objectif n\'est pas pointillé');
    const lineMarks = line.categories.map((c, i) => line.markData && line.markData[i]);
    Object.keys(cible).forEach((r) => { const v = lineMarks[line.categories.indexOf(r)]; if (v == null || Math.abs(v - cible[r]) > 0.5) problems.push('courbe : le palier de ' + r + ' vaut ' + v + ' au lieu de ' + cible[r]); });
    if (lineMarks[line.categories.indexOf('Ouest')] != null) problems.push('courbe : Ouest (sans objectif) a un palier : ' + lineMarks[line.categories.indexOf('Ouest')]);
    if (line.barColors.some((c) => c)) problems.push('courbe : des points sont colorés par niveau (la couleur est réservée aux barres)');
    verified.push('courbe : escalier pointillé aux cibles de chaque catégorie, trou (jamais 0) là où il n\'y en a pas, aucune couleur de niveau');

    // ---- « Modifier » relit les champs -----------------------------------------------------------------------------------------------------------------
    await frame.evaluate((id) => { GristBI.mainParts.startEditTile(GristBI.store.getState().tiles.find((tl) => tl.id === id)); }, saved.id);
    await frame.waitForSelector('#tile-target-column', { state: 'attached', timeout: 8000 });
    await frame.waitForTimeout(400);
    await frame.evaluate(() => { document.getElementById('tile-advanced').open = true; });
    const reread = await readForm();
    if (reread.refLine !== 'column' || reread.column !== 'Cible' || reread.agg !== 'max' || !reread.color || reread.dir !== 'atLeast' || reread.good !== '90' || reread.warn !== '60') problems.push('Modifier : le formulaire relit ' + JSON.stringify(reread));
    if (!(await visible('tile-target-dir-field'))) problems.push('Modifier : le sens de l\'objectif est masqué alors que la tuile est colorée');
    await frame.evaluate(() => { GristBI.closeTilePanel(false); });
    // Une tuile d'avant ce lot (barres à valeur fixe) s'ouvre sans colonne d'objectifs ni couleur.
    await frame.evaluate(() => GristBI.store.addTile({ id: 'ancienne', type: 'bar', dimension: 'Region', measure: 'Montant', aggFn: 'sum', refLine: 'value', refValue: 5000 }));
    await frame.evaluate(() => { GristBI.mainParts.startEditTile(GristBI.store.getState().tiles.find((tl) => tl.id === 'ancienne')); });
    await frame.waitForSelector('#tile-refline', { state: 'attached', timeout: 8000 });
    await frame.waitForTimeout(400);
    const old = await readForm();
    if (old.refLine !== 'value' || old.column !== '' || old.color) problems.push('Modifier (tuile d\'avant ce lot) : le formulaire relit ' + JSON.stringify(old));
    await frame.evaluate(() => { GristBI.closeTilePanel(false); });
    verified.push('« Modifier » relit repère, colonne, agrégation, couleur, sens et seuils ; une tuile d\'avant ce lot s\'ouvre sans objectif');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * Thème et couleurs (lot 3 de « Aligner l'habillage sur GFS », 03/12/2026) : les deux choix PERSONNELS de Réglages (Automatique / Clair / Sombre ; Grist Factory / Grist),
 * rejoués avec de vrais clics sur les vrais radios, puis la MATRICE des priorités face aux trois thèmes de Grist (`dev-tests/fixtures/grist-themes.json`, relevés dans
 * grist-static 0.1.6 ; ce que grist-plugin-api.js pose sur <html> est posé À LA MAIN comme il le fait : le faux Grist du dépôt ne le fait pas), et le contraste (4,5:1)
 * de chaque texte du panneau « Ajouter une tuile », des Réglages, de l'écran principal et d'une fenêtre du kit dans chacun des thèmes.
 * Hébergé par GFS (`hosted`), les couleurs « Grist » sont grisées et ne posent rien ; le thème, lui, vaut, et passe par le stockage de GFS.
 */
const GRIST_THEMES = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'grist-themes.json'), 'utf8'));
const GRIST_THEME_NAMES = Object.keys(GRIST_THEMES).filter((key) => !key.startsWith('_'));
const hexRgb = (text) => { const h = String(text).trim().replace('#', ''); return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); };
// Le navigateur rend `rgb(r, g, b)` pour une couleur simple et `color(srgb r g b)` (0 à 1) pour le résultat d'un `color-mix`.
const rgbOfText = (text) => {
  const m = String(text).match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)/);
  if (m) return [+m[1], +m[2], +m[3]];
  const c = String(text).match(/color\(srgb\s+([\d.]+)\s+([\d.]+)\s+([\d.]+)/);
  return c ? [+c[1] * 255, +c[2] * 255, +c[3] * 255] : null;
};
const mixRgb = (a, b, pa) => a.map((v, i) => v * pa / 100 + b[i] * (100 - pa) / 100);
const sameRgb = (a, b, tol = 2) => !!a && !!b && a.every((v, i) => Math.abs(v - b[i]) <= tol);
// La valeur d'une variable de Grist, ses renvois `var(--grist-theme-x)` suivis.
const gristVar = (name, key, depth = 0) => {
  const raw = GRIST_THEMES[name].vars[key];
  const ref = /^var\(--grist-theme-([a-z0-9-]+)\)$/.exec(String(raw).trim());
  return ref && depth < 10 ? gristVar(name, ref[1], depth + 1) : String(raw).trim();
};
// Les valeurs de l'app dans chaque mode (css/style.css) pour les jetons que le thème « Grist » remplace.
const OURS_NEUTRALS = {
  light: { '--bg': '#f4f6fa', '--surface': '#ffffff', '--surface-sunken': '#eef1f6', '--border': '#dde2ea', '--border-strong': '#c3cad6', '--text': '#1b2430', '--text-secondary': '#4f5b6f', '--text-muted': '#5f6b7e' },
  dark: { '--bg': '#171b23', '--surface': '#1e2430', '--surface-sunken': '#262e3c', '--border': '#323b4b', '--border-strong': '#465166', '--text': '#e7ecf5', '--text-secondary': '#b0bacb', '--text-muted': '#9aa6bb' },
};
const NEUTRAL_TOKENS = Object.keys(OURS_NEUTRALS.light);
const ACCENT_TOKENS = ['--accent', '--accent-solid', '--accent-solid-hover', '--accent-ink', '--accent-soft', '--accent-soft-border'];
// Le vert de Grist en dur, quand Grist ne dit rien (hors de Grist, ou son mode n'est pas celui qu'on affiche).
const GRIST_GREEN = {
  light: ['#007548', '#007548', '#005c39', '#007548', '#dcf4eb', '#aee4d0'],
  dark: ['#13d78d', '#157a54', '#106243', '#13d78d', '#2f4748', '#276656'],
};
const toLinear = (v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
const toSrgb = (l) => 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055);
// Le bouton principal de l'instance, dont la luminance relative est plafonnée (teinte gardée ; une couleur déjà plus sombre ne bouge pas) : 0,18 pour le bouton plein, 0,15 pour l'encre.
const capped = (rgb, cap) => { const lin = rgb.map(toLinear); const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2]; const k = Math.min(1, cap / y); return lin.map((l) => toSrgb(l * k)); };
const neutralsFromGrist = (name) => {
  const surface = hexRgb(gristVar(name, 'bg-default'));
  const body = hexRgb(gristVar(name, 'body'));
  return {
    '--bg': hexRgb(gristVar(name, 'page-bg')), '--surface': surface, '--surface-sunken': mixRgb(hexRgb(gristVar(name, 'control-secondary-hover-bg')), surface, 40),
    '--border': hexRgb(gristVar(name, 'decoration-secondary')), '--border-strong': hexRgb(gristVar(name, 'decoration')), '--text': body,
    '--text-secondary': mixRgb(body, surface, 85), '--text-muted': mixRgb(body, surface, 75),
  };
};
const accentFromGrist = (name) => {
  const dark = GRIST_THEMES[name].appearance === 'dark';
  const black = [0, 0, 0];
  const native = hexRgb(gristVar(name, 'control-primary-bg'));
  const fill = capped(native, 0.18);
  const ink = capped(native, 0.15);
  const emphasis = hexRgb(gristVar(name, 'primary-emphasis'));
  const primary = hexRgb(gristVar(name, 'primary'));
  const surface = hexRgb(gristVar(name, 'bg-default'));
  const soft = hexRgb(gristVar(name, 'token-selection-opaque'));
  return dark
    ? { '--accent': emphasis, '--accent-solid': fill, '--accent-solid-hover': mixRgb(fill, black, 80), '--accent-ink': emphasis, '--accent-soft': soft, '--accent-soft-border': mixRgb(primary, surface, 40) }
    : { '--accent': ink, '--accent-solid': fill, '--accent-solid-hover': mixRgb(fill, black, 80), '--accent-ink': ink, '--accent-soft': soft, '--accent-soft-border': mixRgb(primary, surface, 35) };
};
const toRgbMap = (tokens, list) => Object.fromEntries(tokens.map((k, i) => [k, hexRgb(list[i])]));
const showRgb = (values) => Object.fromEntries(Object.entries(values).map(([k, v]) => [k, v && v.map((x) => Math.round(x)).join(',')]));

// Objectifs et cibles, lot 3 (10/12/2026, étude du 19/11/2026) : la JAUGE avec objectif (repère sur le cadran, arc coloré selon le niveau, phrase
// « 55 % de l'objectif (…) ») et le SEUIL VERTICAL d'un histogramme. Vrais gestes (formulaire, « Ajouter », « Modifier », clic sur une barre), lus dans
// l'option ECharts vivante ET dans l'image du graphique. Ce que ça ne prouve pas : un vrai Grist ni un vrai GFS.
async function gaugeHistScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const { fixture, sums, cible, wanted } = targetBarsFixture();
  const total = Object.values(sums).reduce((a, b) => a + b, 0);
  const targetFor = (pct) => Math.round(total * 100 / pct);
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((f) => { window.__gristStubPreseed = f; }, fixture);
  await context.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => { console.error('[CSP] ' + e.violatedDirective + ' bloqué : ' + (e.blockedURI || e.sample || '')); });
  });
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  page.on('requestfailed', (r) => {
    if (new URL(r.url()).hostname !== '127.0.0.1') return;
    const text = (r.failure() && r.failure().errorText) || 'cause inconnue';
    if (text !== 'net::ERR_ABORTED') problems.push('requête échouée : ' + r.url().replace(origin, '') + ' (' + text + ')');
  });
  page.on('response', (r) => { if (r.status() >= 400) problems.push('réponse ' + r.status() + ' : ' + r.url().replace(origin, '')); });
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 25000 });
    await frame.evaluate(() => { GristBI.i18n.setLang('fr'); if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); });
    const visible = (id) => frame.evaluate((i) => !document.getElementById(i).hidden, id);
    const pickColumn = async (id, text) => { await frame.click('#' + id); await frame.press('#' + id, 'Control+A'); await frame.type('#' + id, text); await frame.press('#' + id, 'Enter'); };
    const settle = async () => { await frame.evaluate(async () => { await GristBI.charts.whenSettled(); }); await frame.waitForTimeout(1300); };
    const shoot = async (name) => { if (process.env.GAUGEHIST_SHOT) await page.screenshot({ path: process.env.GAUGEHIST_SHOT + '/' + (framed ? 'framed-' : 'direct-') + name + '.png' }); };

    // Ce que dessine la jauge : couleur de l'arc, échelle, repère (trait de 3 px posé par `gaugeGoalGraphic`) et textes, lus dans l'option vivante.
    const readGauge = (id) => frame.evaluate((tileId) => {
      const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + tileId + '"] .tile-chart'));
      const opt = inst.getOption();
      const s = opt.series[0];
      const els = [].concat(...(opt.graphic || []).map((g) => g.elements || []));
      const css = (k) => getComputedStyle(document.documentElement).getPropertyValue(k).trim().toLowerCase();
      return {
        color: String(s.itemStyle && s.itemStyle.color || '').toLowerCase(), min: s.min, max: s.max, center: s.center, width: inst.getWidth(), height: inst.getHeight(),
        mark: els.filter((e) => e.type === 'line' && e.style && e.style.lineWidth === 3).map((e) => e.shape),
        texts: els.filter((e) => e.type === 'text').map((e) => ({ text: e.style.text, y: e.y, size: parseFloat(e.style.font) })),
        tokens: [css('--good'), css('--caution'), css('--critical')]
      };
    }, id);
    const phrasePct = (g) => {
      const t = g.texts.find((x) => /objectif|target/i.test(x.text));
      const m = t && t.text.match(/(\d+(?:[.,]\d+)?)\s*%/);
      return m ? parseFloat(m[1].replace(',', '.')) : null;
    };
    const sameColor = (a, b) => !!a && !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

    // ---- Le formulaire d'une jauge ----------------------------------------------------------------------------------------------------------------
    await frame.evaluate(() => { GristBI.openTilePanel({ type: 'gauge' }); });
    await frame.waitForSelector('#tile-measure', { state: 'visible', timeout: 8000 });
    if (!(await visible('tile-target-field'))) problems.push('formulaire : l\'objectif est absent d\'une jauge');
    if (!(await visible('tile-target-dir-field')) || !(await visible('tile-thresholds-field'))) problems.push('formulaire : le sens et les seuils sont absents d\'une jauge');
    if (await visible('tile-threshold-field')) problems.push('formulaire : le seuil d\'histogramme est visible sur une jauge');
    await pickColumn('tile-measure', 'montant');
    await frame.selectOption('#tile-agg', 'sum');
    await frame.fill('#tile-target', String(targetFor(55)));
    await frame.fill('#tile-gauge-max', '100000');
    await frame.click('#submit-tile');
    const added = await frame.waitForFunction(() => GristBI.store.getState().tiles.some((tl) => tl.type === 'gauge'), null, { timeout: 8000 }).then(() => true, () => false);
    if (!added) { problems.push('la jauge n\'a pas été ajoutée'); return { problems, verified }; }
    const saved = await frame.evaluate(() => JSON.parse(JSON.stringify(GristBI.store.getState().tiles.find((tl) => tl.type === 'gauge'))));
    if (saved.target !== targetFor(55)) problems.push('tuile posée : objectif ' + saved.target + ' au lieu de ' + targetFor(55));
    const extra = Object.keys(saved).filter((k) => ['goodPct', 'warnPct', 'targetDir', 'targetColumn', 'targetAgg', 'threshold'].includes(k));
    if (extra.length) problems.push('tuile posée : champs écrits en trop « ' + extra.join() + ' » (sens, seuils et agrégation ne s\'écrivent que s\'ils diffèrent du défaut)');
    verified.push('un vrai clic pose la jauge avec son objectif, sans sens ni seuil écrits');
    await settle();
    await shoot('gauge-bad');

    // ---- Le repère, la couleur du niveau et la phrase ---------------------------------------------------------------------------------------------
    const markAngle = (g) => { const m = g.mark[0]; return m ? 1 - Math.atan2(g.center[1] - m.y2, m.x2 - g.center[0]) / Math.PI : null; };
    const checkGauge = async (label, wantPct, wantLevel, extraCheck) => {
      await settle();
      const g = await readGauge(saved.id);
      const levelColor = g.tokens[{ good: 0, warn: 1, bad: 2 }[wantLevel]];
      if (!sameColor(g.color, levelColor)) problems.push(label + ' : arc « ' + g.color + ' » au lieu du niveau « ' + wantLevel + ' » (' + levelColor + ')');
      const pct = phrasePct(g);
      if (pct == null || Math.abs(pct - wantPct) > 1.5) problems.push(label + ' : la phrase dit ' + pct + ' % au lieu de ~' + wantPct + ' % (' + JSON.stringify(g.texts.map((x) => x.text)) + ')');
      if (extraCheck) extraCheck(g);
      return g;
    };
    let g = await checkGauge('jauge à 55 %', 55, 'bad', (gg) => {
      if (gg.mark.length !== 1) problems.push('repère : ' + gg.mark.length + ' trait(s) au lieu de 1');
      const want = targetFor(55) / (gg.max - gg.min);
      const got = markAngle(gg);
      if (got == null || Math.abs(got - want) > 0.01) problems.push('repère : l\'angle place l\'objectif à ' + got + ' de l\'échelle au lieu de ' + want.toFixed(3));
    });
    const phrase = g.texts.find((x) => /objectif/.test(x.text));
    if (!phrase || !/\(/.test(phrase.text)) problems.push('phrase : « de l\'objectif (valeur) » attendu : ' + JSON.stringify(g.texts.map((x) => x.text)));
    if (phrase && phrase.y + phrase.size * 1.2 > g.height + 1) problems.push('phrase : sort du bas de la jauge (y ' + phrase.y + ', police ' + phrase.size + ', hauteur ' + g.height + ')');
    // Le repère est vraiment DESSINÉ : un pixel sombre au milieu du trait, dans l'image du graphique.
    const mid = g.mark[0] ? { x: (g.mark[0].x1 + g.mark[0].x2) / 2, y: (g.mark[0].y1 + g.mark[0].y2) / 2 } : null;
    if (mid) {
      const lum = await frame.evaluate(async ({ id, x, y }) => {
        const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + id + '"] .tile-chart'));
        const img = new Image(); img.src = inst.getDataURL({ pixelRatio: 1, backgroundColor: '#ffffff' }); await img.decode();
        const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
        let darkest = 255;
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const d = ctx.getImageData(Math.round(x) + dx, Math.round(y) + dy, 1, 1).data; darkest = Math.min(darkest, 0.2126 * d[0] + 0.7152 * d[1] + 0.0722 * d[2]); }
        return Math.round(darkest);
      }, { id: saved.id, x: mid.x, y: mid.y });
      if (lum > 110) problems.push('pixel : aucun repère sombre au milieu du trait (' + Math.round(mid.x) + ', ' + Math.round(mid.y) + ') : luminance ' + lum);
    }
    verified.push('jauge à 55 % : arc rouge, un trait de repère à la place de l\'objectif (angle lu et pixel sombre dans l\'image), phrase « 55 % de l\'objectif (valeur) » sous la valeur et dans la tuile');

    // Les trois niveaux, et le sens « ne pas dépasser ».
    await frame.evaluate(({ id, t }) => GristBI.store.updateTile(id, { target: t }), { id: saved.id, t: targetFor(75) });
    await checkGauge('jauge à 75 %', 75, 'warn');
    await frame.evaluate(({ id, t }) => GristBI.store.updateTile(id, { target: t }), { id: saved.id, t: targetFor(95) });
    await checkGauge('jauge à 95 %', 95, 'good');
    await shoot('gauge-good');
    await frame.evaluate(({ id, t }) => GristBI.store.updateTile(id, { target: t, targetDir: 'atMost' }), { id: saved.id, t: targetFor(55) });
    await checkGauge('limite à 55 %', 55, 'good');
    await frame.evaluate(({ id, t }) => GristBI.store.updateTile(id, { target: t }), { id: saved.id, t: targetFor(105) });
    await checkGauge('limite à 105 %', 105, 'warn');
    await frame.evaluate(({ id, t }) => GristBI.store.updateTile(id, { target: t }), { id: saved.id, t: targetFor(130) });
    await checkGauge('limite à 130 %', 130, 'bad');
    verified.push('niveaux de l\'arc : 55 % rouge, 75 % orange, 95 % vert ; en « ne pas dépasser » 55 % vert, 105 % orange, 130 % rouge ; la phrase écrit toujours le pourcentage');

    // Un objectif hors de l'échelle : pas de trait (il n'a nulle part où se poser), la phrase et l'arc restent, le conseil le dit.
    await frame.evaluate(({ id, t }) => GristBI.store.updateTile(id, { target: t, targetDir: undefined, gaugeMax: 50000 }), { id: saved.id, t: targetFor(55) });
    g = await checkGauge('objectif hors de l\'échelle', 55, 'bad', (gg) => { if (gg.mark.length) problems.push('hors échelle : un trait de repère est dessiné quand même'); });
    const advice = await frame.evaluate((id) => {
      const tile = GristBI.store.getState().tiles.find((tl) => tl.id === id);
      const a = GristBI.advice.adviceForTile(tile, GristBI.store.getState().rows);
      return a && a.key;
    }, saved.id);
    if (advice !== 'advice.gauge.targetOutside') problems.push('conseil : un objectif hors de l\'échelle devrait dire advice.gauge.targetOutside : ' + advice);
    verified.push('objectif hors de l\'échelle : aucun trait, la phrase et l\'arc gardés, le conseil le dit');
    await frame.evaluate((id) => GristBI.store.updateTile(id, { gaugeMax: 100000 }), saved.id);

    // Colonne d'objectifs agrégée (Max) : elle suit les filtres ; un objectif saisi, lui, ne les suit pas.
    await frame.evaluate(() => GristBI.store.addTile({ id: 'gauge-col', type: 'gauge', title: 'Avec colonne', measure: 'Montant', aggFn: 'sum', gaugeMin: 0, gaugeMax: 100000, targetColumn: 'Cible', targetAgg: 'max' }));
    await settle();
    let gc = await readGauge('gauge-col');
    const maxCible = Math.max(...Object.values(cible));
    if (Math.abs((phrasePct(gc) || 0) - total * 100 / maxCible) > 1.5) problems.push('colonne d\'objectifs : ' + phrasePct(gc) + ' % au lieu de ~' + (total * 100 / maxCible).toFixed(1) + ' % (cible lue UNE fois, Max)');
    await frame.evaluate(() => GristBI.store.toggleFilter('Region', 'Sud', 'ailleurs'));
    await settle();
    gc = await readGauge('gauge-col');
    const gFixed = await readGauge(saved.id);
    if (Math.abs((phrasePct(gc) || 0) - wanted.Sud) > 1.5) problems.push('filtre sur Sud : la jauge à colonne d\'objectifs dit ' + phrasePct(gc) + ' % au lieu de ~' + wanted.Sud + ' %');
    if (Math.abs((phrasePct(gFixed) || 0) - sums.Sud * 100 / targetFor(55)) > 1.5) problems.push('filtre sur Sud : la jauge à objectif saisi dit ' + phrasePct(gFixed) + ' % au lieu de ~' + (sums.Sud * 100 / targetFor(55)).toFixed(1) + ' % (la valeur suit le filtre, l\'objectif saisi non)');
    await frame.evaluate(() => GristBI.store.clearFilter());
    verified.push('colonne d\'objectifs (Max) : lue une fois, suit les filtres (Sud : ~' + wanted.Sud + ' %) ; l\'objectif saisi ne suit pas les filtres, la valeur oui');

    // Tuile agrandie : la géométrie est refaite, le repère et la phrase restent dans la tuile.
    await frame.evaluate((id) => GristBI.store.toggleZoom(id), saved.id);
    await settle();
    g = await readGauge(saved.id);
    const zphrase = g.texts.find((x) => /objectif/.test(x.text));
    if (!g.mark.length) problems.push('tuile agrandie : le repère a disparu');
    if (!zphrase || zphrase.y + zphrase.size * 1.2 > g.height + 1) problems.push('tuile agrandie : la phrase sort de la tuile (' + JSON.stringify(zphrase) + ', hauteur ' + g.height + ')');
    await shoot('gauge-zoomed');
    await frame.evaluate((id) => GristBI.store.toggleZoom(id), saved.id);
    verified.push('tuile agrandie : géométrie refaite, repère et phrase dans la tuile');

    // « Modifier » relit l'objectif ; l'export Excel de la jauge dit l'objectif, le pourcentage et l'écart.
    await frame.evaluate((id) => { GristBI.mainParts.startEditTile(GristBI.store.getState().tiles.find((tl) => tl.id === id)); }, saved.id);
    await frame.waitForSelector('#tile-target', { state: 'visible', timeout: 8000 });
    await frame.waitForTimeout(300);
    const reread = await frame.evaluate(() => ({ target: document.getElementById('tile-target').value, max: document.getElementById('tile-gauge-max').value }));
    if (reread.target !== String(targetFor(55)) || reread.max !== '100000') problems.push('Modifier : le formulaire relit ' + JSON.stringify(reread));
    await frame.evaluate(() => { GristBI.closeTilePanel(false); });
    const sheet = await frame.evaluate((id) => GristBI.data.tileExportSheet(GristBI.store.getState().tiles.find((tl) => tl.id === id), GristBI.store.getState()), saved.id);
    if (sheet.header.join('|') !== 'Calcul|Valeur|Objectif|% de l’objectif|Écart à l’objectif') problems.push('export Excel : en-têtes de la jauge « ' + sheet.header.join('|') + ' »');
    verified.push('« Modifier » relit objectif et bornes ; l\'export de la jauge ajoute Objectif, % de l\'objectif et Écart');

    // ---- L'histogramme et son seuil vertical -----------------------------------------------------------------------------------------------------------
    await frame.evaluate(() => { GristBI.openTilePanel({ type: 'histogram' }); });
    await frame.waitForSelector('#tile-measure', { state: 'visible', timeout: 8000 });
    if (!(await visible('tile-threshold-field'))) problems.push('formulaire : le seuil est absent d\'un histogramme');
    if (await visible('tile-target-field')) problems.push('formulaire : l\'objectif d\'une carte est visible sur un histogramme');
    await pickColumn('tile-measure', 'montant');
    await frame.click('#submit-tile');
    const addedH = await frame.waitForFunction(() => GristBI.store.getState().tiles.some((tl) => tl.type === 'histogram'), null, { timeout: 8000 }).then(() => true, () => false);
    if (!addedH) { problems.push('l\'histogramme n\'a pas été ajouté'); return { problems, verified }; }
    const hist = await frame.evaluate(() => JSON.parse(JSON.stringify(GristBI.store.getState().tiles.find((tl) => tl.type === 'histogram'))));
    if ('threshold' in hist) problems.push('histogramme sans seuil : la clé `threshold` est écrite quand même');
    await settle();
    const readHist = (id) => frame.evaluate((tileId) => {
      const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + tileId + '"] .tile-chart'));
      const opt = inst.getOption();
      const withMark = opt.series.find((s) => s.markLine && s.markLine.data && s.markLine.data.length);
      const rect = inst.getModel().getComponent('grid', 0).coordinateSystem.getRect();
      const layout = (i) => inst.getModel().getSeriesByIndex(0).getData().getItemLayout(i);
      return {
        bins: (inst.__bins || []).map((b) => ({ lo: b.lo, hi: b.hi, count: b.count })), axes: opt.xAxis.length, series: opt.series.length,
        mark: withMark ? { value: withMark.markLine.data[0].xAxis, label: withMark.markLine.label && withMark.markLine.label.formatter, dashed: withMark.markLine.lineStyle.type === 'dashed' } : null,
        axisMin: opt.xAxis[1] && opt.xAxis[1].min, axisMax: opt.xAxis[1] && opt.xAxis[1].max, rect: { x: rect.x, y: rect.y, w: rect.width, h: rect.height },
        bars: opt.series[0].data.length, layouts: opt.series[0].data.map((_, i) => { const l = layout(i); return { x: l.x, y: l.y, w: l.width, h: l.height }; }),
        px: (v) => null
      };
    }, id);
    const h0 = await readHist(hist.id);
    if (h0.axes !== 1 || h0.mark) problems.push('histogramme sans seuil : ' + h0.axes + ' axe(s), repère ' + JSON.stringify(h0.mark) + ' (aucun changement attendu)');
    if (h0.bins.length < 3) { problems.push('histogramme : moins de 3 classes (' + h0.bins.length + ')'); return { problems, verified }; }
    // Un seuil à la frontière de deux classes : « Modifier », le champ, un vrai clic.
    const edge = h0.bins[2].lo;
    await frame.evaluate((tile) => { GristBI.mainParts.startEditTile(tile); }, hist);
    await frame.waitForSelector('#tile-threshold', { state: 'visible', timeout: 8000 });
    await frame.fill('#tile-threshold', String(edge));
    await frame.click('#submit-tile');
    await frame.waitForFunction((v) => GristBI.store.getState().tiles.some((tl) => tl.type === 'histogram' && tl.threshold === v), edge, { timeout: 8000 });
    await settle();
    await shoot('histogram-threshold');
    const h1 = await readHist(hist.id);
    if (h1.axes !== 2) problems.push('histogramme avec seuil : ' + h1.axes + ' axes au lieu de 2 (l\'axe numérique masqué)');
    if (!h1.mark || h1.mark.value !== edge || !h1.mark.dashed) problems.push('histogramme avec seuil : repère ' + JSON.stringify(h1.mark));
    if (!h1.mark || !/Seuil/.test(String(h1.mark.label))) problems.push('histogramme avec seuil : libellé « ' + (h1.mark && h1.mark.label) + ' » sans « Seuil »');
    if (h1.axisMin !== h0.bins[0].lo || h1.axisMax !== h0.bins[h0.bins.length - 1].hi) problems.push('histogramme avec seuil : l\'axe masqué va de ' + h1.axisMin + ' à ' + h1.axisMax + ' au lieu des bornes des classes');
    // Le trait tombe PILE sur la frontière de deux classes (un markLine sur l'axe des classes aurait arrondi au milieu de la barre voisine).
    const pos = await frame.evaluate(({ id, v }) => {
      const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + id + '"] .tile-chart'));
      return inst.convertToPixel({ xAxisIndex: 1 }, v);
    }, { id: hist.id, v: edge });
    const barRight = h1.layouts[1].x + h1.layouts[1].w;
    const barLeft = h1.layouts[2].x;
    if (Math.abs(pos - barLeft) > 1.5 && Math.abs(pos - barRight) > 1.5) problems.push('histogramme : le seuil (x ' + Math.round(pos) + ') n\'est pas à la frontière des classes 2 et 3 (' + Math.round(barRight) + ' / ' + Math.round(barLeft) + ')');
    const red = await frame.evaluate(async ({ id, x, top, h }) => {
      const inst = echarts.getInstanceByDom(document.querySelector('.tile[data-tile-id="' + id + '"] .tile-chart'));
      const img = new Image(); img.src = inst.getDataURL({ pixelRatio: 1, backgroundColor: '#ffffff' }); await img.decode();
      const canvas = document.createElement('canvas'); canvas.width = img.width; canvas.height = img.height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
      let n = 0;
      for (let dx = -1; dx <= 1; dx++) { const col = ctx.getImageData(Math.round(x) + dx, Math.round(top), 1, Math.round(h)).data; for (let i = 0; i < col.length; i += 4) if (col[i] > 150 && col[i + 1] < 110 && col[i + 2] < 110) n += 1; }
      return n;
    }, { id: hist.id, x: pos, top: h1.rect.y, h: h1.rect.h });
    if (red < 8) problems.push('pixel : le trait rouge pointillé du seuil n\'est pas dessiné (' + red + ' pixel(s) rouges autour de x ' + Math.round(pos) + ')');
    verified.push('histogramme : « Modifier » + champ « Seuil » = un second axe masqué, un repère pointillé rouge « Seuil … » posé pile sur la frontière de deux classes (pixel et mise en page lus), aucune clé écrite sans seuil');

    // Un vrai clic sur une barre filtre toujours (le repère est silencieux).
    const barPoint = { x: h1.layouts[3].x + h1.layouts[3].w / 2, y: h1.layouts[3].y + h1.layouts[3].h / 2 };
    await frame.click('.tile[data-tile-id="' + hist.id + '"] .tile-chart', { position: barPoint });
    const ranged = await frame.waitForFunction(() => GristBI.store.getState().activeFilters.some((f) => f.column === 'Montant' && f.type === 'range'), null, { timeout: 5000 }).then(() => true, () => false);
    if (!ranged) problems.push('clic : un vrai clic sur une barre de l\'histogramme n\'a pas posé le filtre de plage (le second axe gêne ?)');
    await settle();
    const h2 = await readHist(hist.id);
    if (!h2.mark || h2.mark.value !== edge) problems.push('clic : le seuil a disparu après le filtre de plage');
    await frame.evaluate(() => GristBI.store.clearFilter());
    verified.push('un vrai clic sur une barre pose le filtre de plage, le seuil reste');

    // Un seuil hors des classes : pas de trait, le conseil le dit ; texte relu d'une configuration : jamais un trait.
    await frame.evaluate((id) => GristBI.store.updateTile(id, { threshold: 1e9 }), hist.id);
    await settle();
    const h3 = await readHist(hist.id);
    if (h3.axes !== 1 || h3.mark) problems.push('seuil hors des classes : ' + h3.axes + ' axe(s) et repère ' + JSON.stringify(h3.mark) + ' au lieu d\'aucun trait');
    const adviceH = await frame.evaluate((id) => { const tile = GristBI.store.getState().tiles.find((tl) => tl.id === id); const a = GristBI.advice.adviceForTile(tile, GristBI.store.getState().rows); return a && a.key; }, hist.id);
    if (adviceH !== 'advice.histogram.thresholdOutside') problems.push('conseil : un seuil hors des classes devrait dire advice.histogram.thresholdOutside : ' + adviceH);
    await frame.evaluate((id) => GristBI.store.updateTile(id, { threshold: String(1) }), hist.id);
    await settle();
    const h4 = await readHist(hist.id);
    if (h4.axes !== 1 || h4.mark) problems.push('seuil texte : une chaîne relue d\'une configuration ne doit jamais tracer de repère');
    verified.push('seuil hors des classes ou texte : aucun trait, le conseil le dit');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).slice(0, 300));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

// D'où vient PptxGenJS (consigne GFS 041, 22/12/2026) : un VRAI clic sur Exporter > PowerPoint dans le cadre isolé d'un faux GFS qui donne `natives` (la copie figée choisie)
// et `secours`, avec la VRAIE bibliothèque (le fichier du paquet npm pptxgenjs@4.0.1, même empreinte que celle de jsDelivr) servie à la place de chaque adresse, puis le .pptx
// relu (diapositives présentes). Quatre cas : `gfs` (copie figée choisie : jsDelivr n'est JAMAIS appelé), `cdn` (rien de choisi : comme avant), `badGfs` (la copie choisie
// n'a pas la bonne empreinte : le navigateur la refuse, mon CDN prend le relais), `spare` (rien de choisi, mon CDN échoue : la copie de secours de GFS).
// Depuis la consigne 049 (23/12/2026) la politique ne nomme plus `https:` : la copie de GFS est servie SUR LA MÊME ORIGINE que l'app (`/__gfs-copie/…`, couverte par `'self'`), comme GFS le dit,
// et un script d'un site non nommé est REFUSÉ par la politique (sonde du cas `cdn`). Ce que ça ne prouve pas : le vrai GFS (qui sert la copie, avec ses en-têtes, et dont l'origine réelle n'est pas
// vérifiée ici) ni un vrai Grist ; le chemin `/__gfs-copie/` est inventé.
const PPTX_CDN_SRC = 'https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js';
const PPTX_CDN_INTEGRITY = 'sha384-qb0Xhi7LLYpvW1HCK6oMrmDLSY9sy7vwm6ZlV6KjtrlL9yg30+YN4neTwnmX+Kp8';
function realPptxLibrary() {
  const cached = path.join(os.tmpdir(), 'gristbi-pptxgenjs-4.0.1.bundle.js');
  const verify = (buf) => 'sha384-' + require('crypto').createHash('sha384').update(buf).digest('base64') === PPTX_CDN_INTEGRITY;
  const candidates = [process.env.PPTXGENJS_FILE, cached].filter(Boolean);
  for (const file of candidates) { try { const buf = fs.readFileSync(file); if (verify(buf)) return buf; } catch (e) { /* suivant */ } }
  // Le paquet npm officiel (le fichier de jsDelivr en est la copie exacte : la même empreinte le prouve).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gristbi-pptxgenjs-'));
  require('child_process').execFileSync('npm', ['pack', 'pptxgenjs@4.0.1', '--silent'], { cwd: dir, stdio: 'ignore', timeout: 120000 });
  const tgz = fs.readdirSync(dir).find((f) => f.endsWith('.tgz'));
  require('child_process').execFileSync('tar', ['-xzf', tgz, 'package/dist/pptxgen.bundle.js'], { cwd: dir, stdio: 'ignore' });
  const buf = fs.readFileSync(path.join(dir, 'package', 'dist', 'pptxgen.bundle.js'));
  if (!verify(buf)) throw new Error('PptxGenJS 4.0.1 : l\'empreinte du paquet npm n\'est pas celle de jsDelivr');
  fs.writeFileSync(cached, buf);
  return buf;
}
async function pptxSourceScenario(browser, origin, { mode }) {
  const problems = [];
  const verified = [];
  let library;
  try { library = realPptxLibrary(); } catch (e) { return { problems: ['PptxGenJS 4.0.1 introuvable (PPTXGENJS_FILE=<fichier> ou accès à npm) : ' + String(e.message || e).slice(0, 200)], verified }; }
  const GFS_SRC = origin + '/__gfs-copie/vendor/pptxgenjs/4.0.1/pptxgen.bundle.js';
  const SPARE_SRC = origin + '/__gfs-copie/secours/pptxgenjs/4.0.1/pptxgen.bundle.js';
  const copy = (src, integrite) => ({ version: '4.0.1', src, integrite, forme: 'script' });
  const natives = (mode === 'gfs' || mode === 'badGfs') ? { pptxgenjs: copy(GFS_SRC, mode === 'gfs' ? PPTX_CDN_INTEGRITY : 'sha384-' + 'A'.repeat(64)) } : null;
  const secours = mode === 'spare' ? { pptxgenjs: copy(SPARE_SRC, PPTX_CDN_INTEGRITY) } : null;
  const cdnWorks = mode !== 'spare';
  const wantFrom = { gfs: 'gfs', cdn: 'cdn', badGfs: 'cdn', spare: 'secours' }[mode];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, joinFixture());
  const asked = [];
  await context.route((u) => u.hostname !== '127.0.0.1' || u.pathname.startsWith('/__gfs-copie/'), (route) => {
    const u = new URL(route.request().url());
    const href = u.origin + u.pathname;
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    asked.push(href);
    const lib = () => route.fulfill({ status: 200, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: library });
    if (href === PPTX_CDN_SRC) return cdnWorks ? lib() : route.fulfill({ status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'indisponible' });
    if (href === GFS_SRC || href === SPARE_SRC) return lib();
    problems.push('requête vers un autre site : ' + href);
    return route.abort();
  });
  const page = await context.newPage();
  // Les erreurs que CE cas provoque exprès sont dites « remarques », jamais des défauts : un CDN qui répond 503, une copie à l'empreinte fausse.
  const expected = [];
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    const where = (m.location() && m.location().url) || '';
    const text = m.text();
    const deliberate = (mode === 'spare' && where === PPTX_CDN_SRC) || (mode === 'badGfs' && (where === GFS_SRC || /integrity|digest/i.test(text)))
      || (mode === 'cdn' && /Content Security Policy/i.test(text) && text.includes('autre-site.example'));
    if (deliberate) expected.push(text.slice(0, 120)); else problems.push('console : ' + text.slice(0, 240));
  });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  try {
    const query = '?role=true' + (natives ? '&natives=' + encodeURIComponent(JSON.stringify(natives)) : '') + (secours ? '&secours=' + encodeURIComponent(JSON.stringify(secours)) : '');
    await page.goto(origin + '/__gfs.html' + query, { waitUntil: 'load' });
    await page.waitForSelector('#app');
    const frame = await (await page.$('#app')).contentFrame();
    await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.exportPptx, null, { timeout: 30000 });
    await frame.evaluate(async () => {
      GristBI.store.addTile({ id: 'p-bar', type: 'bar', title: 'Montant par région', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.store.addTile({ id: 'p-kpi', type: 'kpi', title: 'Total', measure: 'Montant', aggFn: 'sum' });
      await new Promise((r) => setTimeout(r, 400));
      await GristBI.charts.whenSettled();
    });
    // La copie qu'une personne a choisie est lue par `GfsLink.native` : le vrai kit doit la rendre telle que le faux GFS l'a donnée (version, forme).
    const seen = await frame.evaluate(async () => { const link = await GristBI.mainParts.S.gfsLinkReady; await link.ready; return { native: link.native('pptxgenjs'), spare: link.secours('pptxgenjs', '4.0.1'), hosted: link.hosted }; });
    if (!seen.hosted) problems.push('le lien du kit ne se croit pas hébergé');
    if (natives && (!seen.native || seen.native.src !== GFS_SRC || seen.native.version !== '4.0.1')) problems.push('GfsLink.native(pptxgenjs) : ' + JSON.stringify(seen.native));
    if (!natives && seen.native) problems.push('rien n\'est choisi et GfsLink.native rend pourtant : ' + JSON.stringify(seen.native));
    if (secours && (!seen.spare || seen.spare.src !== SPARE_SRC)) problems.push('GfsLink.secours(pptxgenjs, 4.0.1) : ' + JSON.stringify(seen.spare));
    await frame.click('#export-toggle');
    const downloadPromise = page.waitForEvent('download', { timeout: 90000 });
    downloadPromise.catch(() => { /* un clic sans téléchargement est dit plus bas */ });
    await frame.click('#export-pptx');
    const download = await downloadPromise;
    if (download.suggestedFilename() !== 'dashboard-bi.pptx') problems.push('nom du fichier : ' + download.suggestedFilename());
    const file = path.join(os.tmpdir(), 'gristbi-pptx-' + process.pid + '-' + mode + '.pptx');
    await download.saveAs(file);
    const bytes = fs.readFileSync(file);
    const names = bytes.toString('latin1').match(/ppt\/slides\/slide\d+\.xml/g) || [];
    const slides = new Set(names);
    if (bytes.length < 5000 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) problems.push('le fichier n\'est pas un classeur zip lisible : ' + bytes.length + ' octets');
    else if (slides.size !== 3) problems.push('3 diapositives attendues (la page + deux tuiles), trouvé : ' + [...slides].join(', '));
    else verified.push('dashboard-bi.pptx téléchargé : 3 diapositives');
    const from = await frame.evaluate(() => GristBI.exportPptx.loadedFrom());
    if (from !== wantFrom) problems.push('le fichier de la bibliothèque vient de « ' + from + ' », attendu « ' + wantFrom + ' »');
    else verified.push('PptxGenJS chargé depuis « ' + from + ' »');
    const touched = (url) => asked.includes(url);
    if (mode === 'gfs') {
      if (!touched(GFS_SRC)) problems.push('la copie figée choisie n\'a pas été demandée');
      if (touched(PPTX_CDN_SRC)) problems.push('jsDelivr a été appelé alors que la copie figée de GFS était choisie');
      else verified.push('la copie figée choisie : jsDelivr n\'est jamais appelé');
    }
    if (mode === 'cdn') {
      if (!touched(PPTX_CDN_SRC)) problems.push('mon CDN n\'a pas été demandé');
      if (asked.some((u) => u.includes('/__gfs-copie/'))) problems.push('GFS a été appelé alors que rien n\'était choisi ni donné en secours : ' + asked.join(', '));
      else verified.push('rien de choisi : mon CDN seul, comme avant');
      // Règle S4 (consigne 049) : un script d'un site que la politique ne nomme pas est refusé AVANT toute requête, même avec une empreinte.
      const probe = await frame.evaluate(() => new Promise((resolve) => {
        const timer = setTimeout(() => resolve({ violated: false }), 4000);
        document.addEventListener('securitypolicyviolation', (e) => { clearTimeout(timer); resolve({ violated: true, directive: e.effectiveDirective, blocked: e.blockedURI }); }, { once: true });
        const el = document.createElement('script');
        el.src = 'https://autre-site.example/x.js';
        el.integrity = 'sha384-' + 'A'.repeat(64);
        el.crossOrigin = 'anonymous';
        document.head.appendChild(el);
      }));
      if (!probe.violated || !/script-src/.test(probe.directive || '')) problems.push('un script d\'un site non nommé n\'a pas été refusé par script-src : ' + JSON.stringify(probe));
      else if (asked.some((u) => u.includes('autre-site.example'))) problems.push('la requête vers un site non nommé est partie malgré la politique');
      else verified.push('un script d\'un site non nommé est refusé par script-src (' + probe.blocked + '), sans requête');
    }
    if (mode === 'badGfs') {
      if (!touched(GFS_SRC) || !touched(PPTX_CDN_SRC)) problems.push('la copie à fausse empreinte puis mon CDN auraient dû être demandés : ' + asked.join(', '));
      else verified.push('une copie choisie à l\'empreinte fausse est refusée par le navigateur, mon CDN prend le relais (' + expected.length + ' remarque de console attendue)');
      if (!expected.length) problems.push('le navigateur aurait dû signaler l\'empreinte refusée');
    }
    if (mode === 'spare') {
      if (!touched(PPTX_CDN_SRC) || !touched(SPARE_SRC)) problems.push('mon CDN (en échec) puis la copie de secours auraient dû être demandés : ' + asked.join(', '));
      else verified.push('mon CDN en échec (503) : la copie de secours de GFS prend le relais');
    }
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).slice(0, 300));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

// L'export Excel de bout en bout (rouvert pour la bêta, 10/12/2026) : un VRAI clic sur Exporter > Excel, le fichier arrive par un vrai téléchargement
// (dans le cadre isolé : `sandbox="allow-scripts allow-downloads"`), puis il est relu avec le vrai ExcelJS : deux onglets du tableau de bord, donc deux
// feuilles « tableau de bord » avec une image PNG par tuile et deux feuilles de données en tableaux Excel nommés. Aucune erreur de console. Ce que ça ne
// prouve pas : un VRAI Excel (liens HYPERLINK, ancres twoCell) ni un vrai Grist/GFS ; la mise en page se vérifie à part dans LibreOffice.
async function excelScenario(browser, origin, { framed, saveTo }) {
  const problems = [];
  const verified = [];
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, joinFixture());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else route.abort();
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  try {
    await page.goto(origin + (framed ? '/__frame.html' : '/index.html'), { waitUntil: 'load' });
    let frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 25000 });
    // Deux onglets : le premier avec quatre sortes de tuiles, le second avec une seule.
    await frame.evaluate(async () => {
      const store = GristBI.store;
      store.addTile({ id: 'x-bar', type: 'bar', title: 'Montant par région', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      store.addTile({ id: 'x-kpi', type: 'kpi', title: 'Total', measure: 'Montant', aggFn: 'sum' });
      store.addTile({ id: 'x-text', type: 'text', title: 'Note', text: '# Lire\n- source : ERP' });
      store.addTile({ id: 'x-table', type: 'table', title: 'Lignes', columns: ['Region', 'Produit', 'Montant'] });
      store.addPage('Détail');
      store.addTile({ id: 'x-pie', type: 'pie', title: 'Montant par produit', dimension: 'Produit', measure: 'Montant', aggFn: 'sum' });
      await new Promise((r) => setTimeout(r, 400));
      await GristBI.charts.whenSettled();
    });
    const btn = await frame.$('#export-excel');
    if (!btn) problems.push('le bouton « Exporter en Excel » n\'existe pas');
    else if (await btn.evaluate((el) => el.disabled || el.getAttribute('aria-disabled') === 'true')) problems.push('le bouton « Exporter en Excel » est encore grisé');
    else verified.push('bouton ouvert');
    // Un vrai clic : le menu Exporter, puis l'entrée Excel.
    await frame.click('#export-toggle');
    const downloadPromise = page.waitForEvent('download', { timeout: 60000 });
    downloadPromise.catch(() => { /* le clic qui échoue est dit plus bas ; sinon un rejet sans écouteur ferait tomber l'essai sans message */ });
    await frame.click('#export-excel');
    const download = await downloadPromise;
    if (download.suggestedFilename() !== 'dashboard-bi.xlsx') problems.push('nom du fichier : ' + download.suggestedFilename());
    else verified.push('téléchargement dashboard-bi.xlsx');
    const file = path.join(os.tmpdir(), 'gristbi-excel-' + process.pid + '-' + (framed ? 'cadre' : 'direct') + '.xlsx');
    await download.saveAs(file);
    if (saveTo) fs.copyFileSync(file, saveTo);
    // Relecture avec le vrai ExcelJS : c'est le fichier qu'on ouvrirait.
    const ExcelJS = require('../js/vendor/exceljs/exceljs.min.js');
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(fs.readFileSync(file)); // le paquet navigateur n'a pas de `readFile`
    const sheets = wb.worksheets.map((ws) => ws.name);
    const dashboards = wb.worksheets.filter((ws) => ws.getImages().length > 0);
    if (wb.worksheets.length !== 4) problems.push('4 feuilles attendues (tableau de bord + données, deux onglets), trouvé : ' + JSON.stringify(sheets));
    else verified.push('4 feuilles (' + sheets.join(' / ') + ')');
    if (dashboards.length !== 2) problems.push('2 feuilles « tableau de bord » avec images attendues, trouvé ' + dashboards.length);
    // Quatre tuiles sur le premier onglet (une note comprise : elle n'a pas de données, mais une image), une sur le second.
    const imageCounts = dashboards.map((ws) => ws.getImages().length);
    if (imageCounts.join(',') !== '4,1') problems.push('images par feuille « tableau de bord » : ' + imageCounts.join(',') + ' (attendu 4,1)');
    else verified.push('une image par tuile (4 + 1)');
    const png = [0x89, 0x50, 0x4e, 0x47];
    const badImages = [];
    for (const ws of dashboards) for (const img of ws.getImages()) {
      const media = wb.model.media.find((m) => m.index === img.imageId) || wb.model.media[img.imageId];
      const buf = media && media.buffer;
      if (!buf || buf.length < 2000 || !png.every((b, i) => buf[i] === b)) badImages.push(ws.name + ' #' + img.imageId + ' (' + (buf ? buf.length : 0) + ' octets)');
    }
    if (badImages.length) problems.push('images absentes, trop petites ou qui ne sont pas des PNG : ' + badImages.join(', '));
    else verified.push('images PNG');
    // Les données : un tableau Excel nommé par tuile qui a des lignes (la note n'en a pas).
    const tableNames = [];
    for (const ws of wb.worksheets) for (const t of Object.values(ws.tables || {})) tableNames.push(t.name);
    if (tableNames.length !== 4 || !tableNames.every((n) => /^T\d\d_/.test(n))) problems.push('4 tableaux Excel T01_… attendus, trouvé : ' + JSON.stringify(tableNames));
    else verified.push('4 tableaux Excel nommés');
    const withFormulas = [];
    for (const ws of wb.worksheets) ws.eachRow((row) => row.eachCell((cell) => { if (cell.formula || (cell.value && cell.value.formula)) withFormulas.push(ws.name); }));
    if (!withFormulas.length) problems.push('aucun lien HYPERLINK entre le tableau de bord et ses données');
    else verified.push('liens vers les données');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.stack || e).slice(0, 600));
  }
  await context.close();
  return { problems, verified };
}

// Ouvre l'app (page directe, cadre isolé du faux Grist, ou faux GFS) avec la table de démonstration et le contexte réseau du faux hôte.
async function openAppearancePage(browser, origin, { url, framed, withLog, problems }) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, joinFixture());
  if (withLog) {
    // Quand chaque attribut d'apparence est posé, et si le <body> existait déjà (faux : posé par le script de l'en-tête, avant tout dessin).
    await context.addInitScript(() => {
      window.__attrLog = [];
      try {
        new MutationObserver((records) => {
          for (const r of records) window.__attrLog.push({ name: r.attributeName, value: r.target.getAttribute(r.attributeName), body: !!document.body });
        }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-theme', 'data-palette'] });
      } catch (e) { /* sans observateur : le contrôle de l'ordre est sauté */ }
    });
  }
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else route.abort();
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  await page.goto(origin + url, { waitUntil: 'load' });
  let frame = page.mainFrame();
  if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
  await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 25000 });
  return { context, page, frame };
}

async function appearanceScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  let app;
  try {
    app = await openAppearancePage(browser, origin, { url: framed ? '/__frame.html' : '/index.html', framed, withLog: !framed, problems });
    const { page, frame } = app;
    const attrs = () => frame.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), palette: document.documentElement.getAttribute('data-palette') }));
    const stored = () => frame.evaluate(() => { try { return { theme: localStorage.getItem('gristbi_theme'), palette: localStorage.getItem('gristbi_palette') }; } catch (e) { return null; } });
    const checkedValues = () => frame.evaluate(() => ({
      theme: (document.querySelector('input[name="settings-theme"]:checked') || {}).value || null,
      palette: (document.querySelector('input[name="settings-palette"]:checked') || {}).value || null,
    }));
    const readColors = (tokens) => frame.evaluate((names) => {
      const probe = document.createElement('div');
      probe.style.cssText = 'position:absolute;visibility:hidden';
      document.body.append(probe);
      const out = {};
      for (const name of names) { probe.style.color = ''; probe.style.color = 'var(' + name + ')'; out[name] = getComputedStyle(probe).color; }
      probe.remove();
      return out;
    }, tokens);
    const readTokens = (names) => frame.evaluate((list) => { const cs = getComputedStyle(document.documentElement); return Object.fromEntries(list.map((k) => [k, cs.getPropertyValue(k).trim()])); }, names);
    const axisColor = () => frame.evaluate(() => {
      const canvas = document.querySelector('.tile canvas');
      if (!canvas) return null;
      let holder = canvas.parentElement;
      let inst = null;
      for (let i = 0; i < 4 && holder && !inst; i++, holder = holder.parentElement) inst = echarts.getInstanceByDom(holder);
      if (!inst) return null;
      const o = inst.getOption();
      const x = Array.isArray(o.xAxis) ? o.xAxis[0] : o.xAxis;
      return x && x.axisLabel && x.axisLabel.color;
    });
    const clickLabel = (name, value) => frame.click('label:has(input[name="' + name + '"][value="' + value + '"])');
    const unsavedShown = () => frame.evaluate(() => { const el = document.getElementById('settings-appearance-unsaved'); return !!el && !el.hidden; });

    // Une tuile pour voir les graphiques suivre, puis le mode Édition (le panneau « Ajouter » en a besoin).
    await frame.evaluate(async () => {
      GristBI.store.addTile({ id: 't-bar', type: 'bar', title: 'Montant par Region', dimension: 'Region', measure: 'Montant', aggFn: 'sum' });
      GristBI.store.addTile({ id: 't-kpi', type: 'kpi', title: 'Total', measure: 'Montant', aggFn: 'sum' });
      await new Promise((r) => setTimeout(r, 300));
      await GristBI.charts.whenSettled();
      if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click();
    });
    await page.emulateMedia({ colorScheme: 'light' });

    // 1. Au départ : Automatique, Grist Factory, rien de posé, rien de gardé.
    let state = await attrs();
    if (state.theme !== null || state.palette !== null) problems.push('au départ, des attributs sont posés : ' + JSON.stringify(state));
    await frame.click('#open-settings');
    await frame.waitForSelector('#settings-modal .settings-modal-content', { state: 'visible' });
    const section = await frame.evaluate(() => {
      const el = document.getElementById('settings-appearance-section');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { shown: r.width > 0 && r.height > 0, title: (document.getElementById('settings-appearance-title') || {}).textContent, radios: el.querySelectorAll('input[type="radio"]').length };
    });
    await unfoldSetting(frame, 'appearance');
    if (!section || !section.shown || section.radios !== 5) problems.push('la section d\'apparence n\'est pas affichée avec ses 5 radios : ' + JSON.stringify(section));
    let checked = await checkedValues();
    if (checked.theme !== 'system' || checked.palette !== 'factory') problems.push('au départ, les radios cochés sont ' + JSON.stringify(checked) + ' au lieu d\'Automatique / Grist Factory');
    if (await unsavedShown()) problems.push('au départ, la phrase « ne survivra pas au rechargement » est affichée');
    verified.push('Réglages : section affichée, 5 radios, Automatique et Grist Factory cochés, rien de posé');

    // 2. Un vrai clic sur « Sombre » : l'attribut, le mode, les graphiques, le stockage.
    await page.emulateMedia({ colorScheme: 'light' });
    const before = await axisColor();
    const lightSurface = (await readColors(['--surface']))['--surface'];
    await clickLabel('settings-theme', 'dark');
    await frame.waitForTimeout(900);
    state = await attrs();
    if (state.theme !== 'dark') problems.push('clic sur « Sombre » : data-theme = ' + JSON.stringify(state.theme));
    const darkSurface = (await readColors(['--surface']))['--surface'];
    if (!sameRgb(rgbOfText(darkSurface), hexRgb('#1e2430'))) problems.push('clic sur « Sombre » : --surface = ' + darkSurface + ' au lieu de #1e2430 (sur un système clair)');
    if (lightSurface === darkSurface) problems.push('clic sur « Sombre » : --surface ne change pas');
    const after = await axisColor();
    if (before === null || after === null) problems.push('graphique : instance ECharts introuvable pour lire sa couleur d\'axe');
    else if (before === after) problems.push('clic sur « Sombre » : les graphiques n\'ont pas été redessinés (axes « ' + before + ' » avant et après)');
    const keptTheme = await stored();
    if (framed) {
      if (keptTheme !== null) problems.push('cadre isolé : le stockage du navigateur devrait être fermé, lu ' + JSON.stringify(keptTheme));
      if (!(await unsavedShown())) problems.push('cadre isolé : le stockage est fermé mais la phrase « ne survivra pas » n\'est pas affichée');
    } else {
      if (!keptTheme || keptTheme.theme !== 'dark') problems.push('clic sur « Sombre » : gristbi_theme = ' + JSON.stringify(keptTheme));
      if (await unsavedShown()) problems.push('clic sur « Sombre » : la phrase « ne survivra pas » est affichée alors que le choix est gardé');
    }
    checked = await checkedValues();
    if (checked.theme !== 'dark') problems.push('clic sur « Sombre » : radio coché = ' + checked.theme);

    // 3. Un vrai clic sur « Grist » : `data-palette`, le vert en dur de Grist (aucun Grist ici), l'accent change.
    const factoryAccent = (await readColors(['--accent-solid']))['--accent-solid'];
    await clickLabel('settings-palette', 'grist');
    await frame.waitForTimeout(400);
    state = await attrs();
    if (state.palette !== 'grist') problems.push('clic sur « Grist » : data-palette = ' + JSON.stringify(state.palette));
    const gristAccent = await readColors(ACCENT_TOKENS);
    ACCENT_TOKENS.forEach((k, i) => { if (!sameRgb(rgbOfText(gristAccent[k]), hexRgb(GRIST_GREEN.dark[i]))) problems.push('« Grist », sombre, sans Grist : ' + k + ' = ' + gristAccent[k] + ' au lieu de ' + GRIST_GREEN.dark[i]); });
    if (rgbOfText(factoryAccent) && sameRgb(rgbOfText(factoryAccent), rgbOfText(gristAccent['--accent-solid']), 4)) problems.push('« Grist » : le bouton plein garde la couleur de Grist Factory (' + factoryAccent + ')');
    if (!framed) {
      const kept = await stored();
      if (!kept || kept.palette !== 'grist') problems.push('clic sur « Grist » : gristbi_palette = ' + JSON.stringify(kept));
    }
    verified.push('vrais clics sur « Sombre » puis « Grist » : attributs, jetons (surface #1e2430, vert de Grist), graphiques redessinés, ' + (framed ? 'stockage fermé dit' : 'choix gardés'));

    // 4. Le rechargement relit les choix ET les pose avant le premier dessin (page directe seulement : le cadre isolé n'a pas de stockage).
    if (!framed) {
      await frame.click('#settings-close');
      await page.reload({ waitUntil: 'load' });
      await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0, null, { timeout: 25000 });
      state = await attrs();
      if (state.theme !== 'dark' || state.palette !== 'grist') problems.push('après le rechargement : ' + JSON.stringify(state));
      const log = await frame.evaluate(() => window.__attrLog || []);
      const first = (name) => log.find((entry) => entry.name === name && entry.value);
      ['data-theme', 'data-palette'].forEach((name) => {
        const entry = first(name);
        if (!entry) problems.push('rechargement : aucun relevé de ' + name + ' (observateur absent ?)');
        else if (entry.body) problems.push('rechargement : ' + name + ' n\'est posé qu\'après la création du <body> (le premier dessin se ferait dans l\'autre apparence)');
      });
      await frame.click('#open-settings');
      await frame.waitForSelector('#settings-modal .settings-modal-content', { state: 'visible' });
      await unfoldSetting(frame, 'appearance');
      checked = await checkedValues();
      if (checked.theme !== 'dark' || checked.palette !== 'grist') problems.push('après le rechargement, les radios cochés sont ' + JSON.stringify(checked));
      verified.push('rechargement : les deux choix sont relus et posés par le script de l\'en-tête, avant le <body>');
    }

    // 5. Automatique et Grist Factory retirent les attributs ET les clés.
    await clickLabel('settings-theme', 'system');
    await clickLabel('settings-palette', 'factory');
    await frame.waitForTimeout(300);
    state = await attrs();
    if (state.theme !== null || state.palette !== null) problems.push('Automatique + Grist Factory : attributs restants ' + JSON.stringify(state));
    if (!framed) {
      const kept = await stored();
      if (!kept || kept.theme !== null || kept.palette !== null) problems.push('Automatique + Grist Factory : clés restantes ' + JSON.stringify(kept));
    }
    verified.push('Automatique et Grist Factory retirent les attributs' + (framed ? '' : ' et les clés du navigateur'));

    // 6. La matrice : (choix de la personne) x (thème de Grist) x (système) x (couleurs), jetons lus comme le navigateur les peint.
    const setGrist = (theme, withSheet) => frame.evaluate(({ theme, withSheet }) => {
      const root = document.documentElement;
      let style = document.getElementById('grist-theme');
      if (!theme) { if (style) style.remove(); root.removeAttribute('data-grist-appearance'); root.removeAttribute('data-grist-theme'); root.style.removeProperty('color-scheme'); return; }
      if (!style) { style = document.createElement('style'); style.id = 'grist-theme'; document.head.append(style); }
      style.textContent = withSheet ? '@layer grist-theme {\n  :root {\n' + Object.entries(theme.vars).map(([k, v]) => '--grist-theme-' + k + ': ' + v + ';').join('\n') + '\n  }\n}\n' : '';
      root.setAttribute('data-grist-theme', theme.name);
      root.setAttribute('data-grist-appearance', theme.appearance);
      root.style.setProperty('color-scheme', theme.appearance);
    }, { theme, withSheet });
    const choose = (theme, palette) => frame.evaluate(({ theme, palette }) => { GristBI.appearance.ctl.setTheme(theme || 'system'); GristBI.appearance.ctl.setPalette(palette); }, { theme, palette });
    await frame.click('#settings-close');
    let cases = 0;
    const factoryByMode = {};
    for (const system of ['light', 'dark']) {
      await page.emulateMedia({ colorScheme: system });
      // « Grist Factory » sans Grist : le point de repère de chaque mode.
      for (const mode of ['light', 'dark']) {
        await setGrist(null);
        await choose(mode, 'factory');
        const got = await readColors(NEUTRAL_TOKENS.concat(ACCENT_TOKENS));
        factoryByMode[mode] = got;
        NEUTRAL_TOKENS.forEach((k) => { if (!sameRgb(rgbOfText(got[k]), hexRgb(OURS_NEUTRALS[mode][k]))) problems.push('Grist Factory, ' + mode + ' : ' + k + ' = ' + got[k] + ' au lieu de ' + OURS_NEUTRALS[mode][k]); });
      }
      const scenarios = [{ label: 'sans Grist', theme: null }]
        .concat(GRIST_THEME_NAMES.map((name) => ({ label: name, theme: Object.assign({ name }, GRIST_THEMES[name]), name })))
        .concat(['GristLight', 'GristDark'].map((name) => ({ label: name + ' sans feuille de variables', theme: Object.assign({ name }, GRIST_THEMES[name]), name, withSheet: false })));
      for (const sc of scenarios) {
        for (const choice of [null, 'light', 'dark']) {
          for (const palette of ['factory', 'grist']) {
            await setGrist(sc.theme, sc.withSheet !== false);
            await choose(choice, palette);
            const gristMode = sc.theme ? sc.theme.appearance : null;
            const mode = choice || gristMode || system;
            const label = 'système ' + system + ', ' + sc.label + ', choix ' + (choice || 'aucun') + ', couleurs ' + palette;
            const got = await readColors(NEUTRAL_TOKENS.concat(ACCENT_TOKENS));
            let wantNeutrals;
            let wantAccent;
            if (palette === 'factory') {
              wantNeutrals = toRgbMap(NEUTRAL_TOKENS, NEUTRAL_TOKENS.map((k) => OURS_NEUTRALS[mode][k]));
              wantAccent = Object.fromEntries(ACCENT_TOKENS.map((k) => [k, rgbOfText(factoryByMode[mode][k])]));
            } else if (sc.theme && sc.withSheet !== false && gristMode === mode) {
              wantNeutrals = neutralsFromGrist(sc.name);
              wantAccent = accentFromGrist(sc.name);
            } else {
              wantNeutrals = toRgbMap(NEUTRAL_TOKENS, NEUTRAL_TOKENS.map((k) => OURS_NEUTRALS[mode][k]));
              wantAccent = toRgbMap(ACCENT_TOKENS, GRIST_GREEN[mode]);
            }
            const bad = [];
            NEUTRAL_TOKENS.forEach((k) => { if (!sameRgb(rgbOfText(got[k]), wantNeutrals[k])) bad.push(k + ' ' + got[k] + ' (attendu ' + wantNeutrals[k].map(Math.round).join(',') + ')'); });
            ACCENT_TOKENS.forEach((k) => { if (!sameRgb(rgbOfText(got[k]), wantAccent[k], 3)) bad.push(k + ' ' + got[k] + ' (attendu ' + wantAccent[k].map(Math.round).join(',') + ')'); });
            if (bad.length) problems.push(label + ' : ' + bad.slice(0, 4).join(' ; ') + (bad.length > 4 ? ' … (' + bad.length + ' écarts)' : ''));
            cases++;
          }
        }
      }
    }
    verified.push(cases + ' cas de la matrice (choix x Grist x système x couleurs) : « Grist Factory » garde ses couleurs, « Grist » lit Grist seulement quand son mode est affiché');

    // 7. L'angle des boutons et la police : ceux de Grist sous « Grist », rien sous « Grist Factory ».
    await page.emulateMedia({ colorScheme: 'light' });
    const gl = Object.assign({ name: 'GristLight' }, GRIST_THEMES.GristLight);
    await setGrist(gl, true);
    await choose(null, 'grist');
    let shape = await readTokens(['--radius-btn', '--radius-input', '--font-ui']);
    const wantRadius = gristVar('GristLight', 'control-border-radius');
    const wantFont = gristVar('GristLight', 'font-family');
    if (shape['--radius-btn'] !== wantRadius || shape['--radius-input'] !== wantRadius) problems.push('« Grist » : angles ' + shape['--radius-btn'] + ' / ' + shape['--radius-input'] + ' au lieu de ' + wantRadius);
    if (shape['--font-ui'] !== wantFont) problems.push('« Grist » : police « ' + shape['--font-ui'].slice(0, 50) + ' » au lieu de celle de Grist');
    const bodyFont = await frame.evaluate(() => getComputedStyle(document.body).fontFamily);
    if (!bodyFont.includes(wantFont.split(',')[0].replace(/['"]/g, '').trim())) problems.push('« Grist » : la police de la page est « ' + bodyFont.slice(0, 50) + ' »');
    await choose(null, 'factory');
    shape = await readTokens(['--radius-btn', '--font-ui']);
    if (shape['--radius-btn'] !== '' || !shape['--font-ui'].startsWith('system-ui')) problems.push('« Grist Factory » : angles/police changés ' + JSON.stringify(shape));
    verified.push('« Grist » : angle des boutons (' + wantRadius + ') et police de Grist ; « Grist Factory » : rien ne change');

    // 8. Le contraste (4,5:1) de chaque texte : panneau, Réglages, écran principal et fenêtre du kit, dans chaque thème de Grist, dans son mode et dans l'autre.
    const surfaces = {
      'écran principal': { min: 8, open: async () => { await frame.evaluate(async () => { await GristBI.charts.whenSettled(); }); await frame.waitForTimeout(500); }, close: async () => {} },
      'panneau « Ajouter une tuile »': { min: 20, open: async () => { await frame.evaluate(() => { GristBI.openTilePanel({ step: 'choose' }); }); await frame.waitForTimeout(1000); }, close: async () => { await frame.evaluate(() => { GristBI.closeTilePanel(false); }); await frame.waitForTimeout(150); } },
      'Réglages': { min: 20, open: async () => { await frame.click('#open-settings'); await frame.waitForSelector('#settings-modal .settings-modal-content', { state: 'visible' }); await unfoldAllSettings(frame); await frame.waitForTimeout(400); }, close: async () => { await frame.click('#settings-close'); await frame.waitForTimeout(150); } },
      'fenêtre du kit': { min: 3, open: async () => { await frame.evaluate(() => { GristBI.dialogs.confirm({ title: 'Supprimer cette vue ?', message: 'Cette action est définitive.', confirmLabel: 'Supprimer' }); }); await frame.waitForSelector('.pp-modal-box', { state: 'visible', timeout: 8000 }); await frame.waitForTimeout(300); }, close: async () => { await frame.click('.pp-modal-actions button:not(.pp-modal-primary)'); await frame.waitForTimeout(250); } },
    };
    const contrastCases = [];
    const everyTheme = !framed; // le cadre isolé n'a pas une autre feuille de style : un échantillon suffit
    for (const name of GRIST_THEME_NAMES) {
      if (!everyTheme && name !== 'GristDark' && name !== 'GristLight') continue;
      const own = GRIST_THEMES[name].appearance;
      const other = own === 'dark' ? 'light' : 'dark';
      for (const palette of ['grist', 'factory']) {
        contrastCases.push({ name, palette, choice: null, system: other, label: 'mode de Grist (' + own + '), système ' + other });
        if (everyTheme || palette === 'grist') contrastCases.push({ name, palette, choice: other, system: own, label: 'choix ' + other + ' contre Grist (' + own + ')' });
      }
    }
    for (const c of contrastCases) {
      await page.emulateMedia({ colorScheme: c.system });
      await setGrist(Object.assign({ name: c.name }, GRIST_THEMES[c.name]), true);
      await choose(c.choice, c.palette);
      await frame.waitForTimeout(500);
      for (const [where, surface] of Object.entries(surfaces)) {
        let res;
        try { await surface.open(); res = await frame.evaluate(auditContrastInPage); await surface.close(); } catch (e) { problems.push(where + ' (' + c.name + ', ' + c.palette + ', ' + c.label + ') : ' + String(e && e.message || e).split('\n')[0]); continue; }
        if (res.total < surface.min) problems.push(where + ' (' + c.name + ', ' + c.palette + ', ' + c.label + ') : ' + res.total + ' textes seulement, la mesure ne voit rien');
        if (res.low.length) problems.push(where + ' (' + c.name + ', ' + c.palette + ', ' + c.label + ') : ' + res.low.length + ' texte(s) sous 4,5:1 : ' + res.low.slice(0, 3).join(' ; '));
      }
    }
    verified.push(contrastCases.length + ' combinaisons (thème de Grist x couleurs x mode), écran, panneau, Réglages et fenêtre du kit à 4,5:1 minimum');

    // 9. Un style de tableau de bord verrouille les couleurs « Grist » : le choix est gardé, rien n'est posé, la phrase dit lequel.
    await setGrist(null);
    await page.emulateMedia({ colorScheme: 'light' });
    await choose(null, 'grist');
    await frame.evaluate(() => { GristBI.store.setDashStyle('editorial'); });
    await frame.waitForTimeout(500);
    await frame.click('#open-settings');
    await frame.waitForSelector('#settings-modal .settings-modal-content', { state: 'visible' });
    const locked = await frame.evaluate(() => ({
      palette: document.documentElement.getAttribute('data-palette'),
      disabled: Array.from(document.querySelectorAll('input[name="settings-palette"]')).map((r) => r.disabled),
      checked: (document.querySelector('input[name="settings-palette"]:checked') || {}).value || null,
      note: (() => { const el = document.getElementById('settings-palette-lock'); return el && !el.hidden ? el.textContent : null; })(),
      kept: GristBI.appearance.ctl.palette(),
    }));
    if (locked.palette !== null) problems.push('sous le style Éditorial, data-palette est posé (« ' + locked.palette + ' »)');
    if (!locked.disabled.every(Boolean) || locked.disabled.length !== 2) problems.push('sous le style Éditorial, les radios des couleurs ne sont pas grisés : ' + JSON.stringify(locked.disabled));
    if (locked.checked !== 'grist' || locked.kept !== 'grist') problems.push('sous un style, le choix « Grist » n\'est plus gardé : ' + JSON.stringify(locked));
    if (!locked.note || !/ditorial/i.test(locked.note)) problems.push('la phrase du verrou ne dit pas quel style : ' + JSON.stringify(locked.note));
    await frame.evaluate(() => { GristBI.store.setDashStyle('standard'); });
    await frame.waitForTimeout(500);
    const unlocked = await frame.evaluate(() => ({
      palette: document.documentElement.getAttribute('data-palette'),
      disabled: Array.from(document.querySelectorAll('input[name="settings-palette"]')).map((r) => r.disabled),
      note: (() => { const el = document.getElementById('settings-palette-lock'); return el && !el.hidden ? el.textContent : null; })(),
    }));
    if (unlocked.palette !== 'grist' || unlocked.disabled.some(Boolean) || unlocked.note) problems.push('style retiré (Standard) : les couleurs « Grist » ne reviennent pas : ' + JSON.stringify(unlocked));
    verified.push('un style de tableau de bord grise « Grist » (choix gardé, phrase qui nomme le style) ; le retrait du style le rend');
    await frame.click('#settings-close');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    if (app) await app.context.close();
  }
  return { problems, verified };
}

/**
 * La marque blanche (consigne GFS 038, 10/12/2026) dans la vraie page : `marque=0` dans l'adresse de L'APP (jamais celle de la page parente).
 *  - `white: true` : `data-marque="blanche"` sur `<html>`, plus aucun élément `data-sans-marque` (le kit les retire : `Marque.start()`), plus de logo, les Crédits
 *    ne gardent que la licence, la palette « Grist Factory » devient « Par défaut » (« Default »), le bouton garde sa valeur `factory`, et AUCUN texte de la page
 *    (texte, `title`, `aria-label`, `alt`, `placeholder`, titre de l'onglet), ouverte ou cachée, n'écrit « GFS » ni « Grist Factory » : l'hôte s'appelle « Explorateur+ »
 *    (« Explorer+ ») dans la fenêtre du grisé des extensions et dans la note des mots-clés ; la ligne « Licence » reste ;
 *  - `white: false` (sans le paramètre) : exactement comme avant — attribut absent, logo là, quatre lignes de Crédits, « Grist Factory », « GFS » dans les phrases d'extension.
 * `mode` : `direct` (page directe), `framed` (cadre isolé de Grist), `hosted` (faux GFS, `?gfs=0` et `marque=0` dans l'adresse du cadre).
 */
async function marqueScenario(browser, origin, { mode, white }) {
  const problems = [];
  const verified = [];
  let app = null;
  const NAME = /\bGFS\b(?![_\w])|Grist Factory/;
  try {
    const query = white ? 'marque=0' : '';
    const url = mode === 'framed' ? '/__frame.html' + (query ? '?' + query : '')
      : mode === 'hosted' ? '/__gfs.html' + (query ? '?' + query : '')
      : '/index.html' + (query ? '?' + query : '');
    app = await openAppearancePage(browser, origin, { url, framed: mode !== 'direct', withLog: false, problems });
    const { frame } = app;
    // `Marque.start()` est un module du kit : on attend qu'il ait fait son travail (les lignes retirées) quand la marque est blanche.
    if (white) {
      const done = await frame.waitForFunction(() => document.querySelectorAll('[data-sans-marque]').length === 0, null, { timeout: 15000 }).then(() => true, () => false);
      if (!done) problems.push('le kit n\'a pas retiré les éléments « data-sans-marque » (Marque.start() jamais joué ?) : ' + await frame.evaluate(() => document.querySelectorAll('[data-sans-marque]').length));
    }
    const readAll = () => frame.evaluate(() => {
      const texts = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const parent = n.parentElement;
        if (parent && /^(SCRIPT|STYLE|NOSCRIPT)$/.test(parent.tagName)) continue;
        const text = n.nodeValue.replace(/\s+/g, ' ').trim();
        if (text) texts.push(text);
      }
      document.querySelectorAll('[title],[aria-label],[alt],[placeholder]').forEach((el) => {
        ['title', 'aria-label', 'alt', 'placeholder'].forEach((a) => { const v = el.getAttribute(a); if (v) texts.push('[' + a + '] ' + v); });
      });
      texts.push('[titre] ' + document.title);
      return texts;
    });
    const scan = async (where) => {
      const texts = await readAll();
      const hits = texts.filter((t) => NAME.test(t));
      if (white && hits.length) problems.push(where + ' : un nom de la suite ou de la marque reste écrit : ' + JSON.stringify(hits.slice(0, 4)));
      if (white && texts.some((t) => /\{nom\./.test(t))) problems.push(where + ' : un « {nom.…} » est resté tel quel dans la page');
      return texts;
    };
    const state = await frame.evaluate(() => ({
      attribute: document.documentElement.getAttribute('data-marque'),
      logo: !!document.querySelector('.brand-logo'),
      logoShown: (() => { const el = document.querySelector('.brand-logo'); return !!el && el.getBoundingClientRect().width > 0 && getComputedStyle(el).display !== 'none'; })(),
      sans: document.querySelectorAll('[data-sans-marque]').length,
    }));
    if (white) {
      if (state.attribute !== 'blanche') problems.push('`data-marque` vaut « ' + state.attribute + ' » au lieu de « blanche »');
      if (state.logo || state.logoShown) problems.push('le logo « Grist Factory » est encore dans la page');
      verified.push('data-marque="blanche", logo et lignes « sans marque » retirés');
    } else {
      if (state.attribute !== null) problems.push('sans `marque=0`, `data-marque` est posé (« ' + state.attribute + ' »)');
      if (!state.logo || !state.logoShown) problems.push('sans `marque=0`, le logo n\'est plus affiché');
      if (state.sans !== 7) problems.push('sans `marque=0`, il manque des lignes « sans marque » (' + state.sans + ' sur 7)');
      verified.push('sans `marque=0` : pas d\'attribut, le logo est là, les 7 éléments « sans marque » aussi');
    }
    // Réglages : Crédits et couleurs, en français puis en anglais.
    await frame.click('#open-settings');
    await frame.waitForSelector('#settings-modal:not([hidden])', { timeout: 5000 });
    const readSettings = () => frame.evaluate(() => {
      const dts = Array.from(document.querySelectorAll('#settings-modal .settings-credits-list dt')).map((el) => el.textContent.trim());
      const dds = Array.from(document.querySelectorAll('#settings-modal .settings-credits-list dd')).map((el) => el.textContent.replace(/\s+/g, ' ').trim());
      const radio = document.querySelector('input[name="settings-palette"][value="factory"]');
      const hints = Array.from(document.querySelectorAll('#settings-modal .settings-hint')).map((el) => el.textContent.replace(/\s+/g, ' ').trim());
      const licenseLink = document.querySelector('#settings-modal .settings-credits-list a[href*="LICENSE"]');
      const shown = (el) => !!el && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().height > 0;
      return {
        dts, dds, hints,
        palette: radio ? radio.parentElement.textContent.trim() : null,
        paletteValue: radio ? radio.value : null,
        licenseLink: licenseLink ? licenseLink.textContent.trim() : null,
        licenseShown: shown(licenseLink),
        creditsTitle: (() => { const h = Array.from(document.querySelectorAll('#settings-modal h4')).find((el) => el.getAttribute('data-i18n') === 'settings.credits.title'); return h ? h.textContent.trim() : null; })(),
      };
    });
    for (const lang of ['fr', 'en']) {
      if (lang === 'en') { await frame.click('#settings-lang-en'); await frame.waitForTimeout(300); }
      const s = await readSettings();
      const expectDt = white ? [lang === 'fr' ? 'Licence' : 'License'] : (lang === 'fr' ? ['Auteur', 'Site', 'Licence', 'Bio'] : ['Author', 'Website', 'License', 'Bio']);
      if (JSON.stringify(s.dts) !== JSON.stringify(expectDt)) problems.push('(' + lang + ') lignes des Crédits : ' + JSON.stringify(s.dts) + ' au lieu de ' + JSON.stringify(expectDt));
      if (s.licenseLink !== 'GNU GPL v3.0' || !s.licenseShown) problems.push('(' + lang + ') la ligne « Licence » (GNU GPL v3.0) ne se voit plus : ' + JSON.stringify(s.licenseLink));
      if (!s.creditsTitle) problems.push('(' + lang + ') le titre de la section Crédits a disparu');
      const expectPalette = white ? (lang === 'fr' ? 'Par défaut' : 'Default') : 'Grist Factory';
      if (s.palette !== expectPalette) problems.push('(' + lang + ') nom de la palette : « ' + s.palette + ' » au lieu de « ' + expectPalette + ' »');
      if (s.paletteValue !== 'factory') problems.push('(' + lang + ') la valeur du bouton de palette a changé : « ' + s.paletteValue + ' »');
      const hint = s.hints.find((h) => /Grist/.test(h) && /garde|keeps/.test(h)) || '';
      if (white && !(lang === 'fr' ? /^« Par défaut » garde nos couleurs/ : /^“Default” keeps our colours|^“Default” keeps our colors/).test(hint)) problems.push('(' + lang + ') l\'indice des couleurs ne parle pas de « Par défaut » : « ' + hint.slice(0, 80) + ' »');
      if (!white && !(lang === 'fr' ? /^« Grist Factory » garde nos couleurs/ : /^“Grist Factory” keeps/).test(hint)) problems.push('(' + lang + ') sans `marque=0`, l\'indice des couleurs a changé : « ' + hint.slice(0, 80) + ' »');
      await scan('Réglages (' + lang + ')');
    }
    verified.push(white ? 'Crédits : seule la licence reste (fr et en), palette « Par défaut » / « Default » (valeur `factory` inchangée), indice sans le nom' : 'Crédits à quatre lignes et palette « Grist Factory » comme avant (fr et en)');
    await frame.click('#settings-close');
    // Retour en français (le reste du scénario lit les phrases françaises).
    await frame.evaluate(() => { GristBI.i18n.setLang('fr'); });
    // Mode Édition : panneau « Ajouter une tuile », fenêtre du grisé du nuage de mots, note des mots-clés.
    await frame.evaluate(() => { if (document.body.dataset.mode !== 'edit') document.getElementById('mode-toggle').click(); GristBI.openTilePanel({ step: 'choose' }); });
    await frame.waitForSelector('#tile-type-grid [data-type="wordcloud"]', { timeout: 5000 });
    await scan('panneau « Ajouter une tuile »');
    // Dans un faux GFS la demande d'extension part au courtier (pas de fenêtre du grisé) : le clic n'est joué que hors de GFS.
    let notice = null;
    if (mode !== 'hosted') {
      await frame.click('#tile-type-grid [data-type="wordcloud"]', { force: true });
      notice = await frame.waitForSelector('.pp-modal-box', { timeout: 5000 }).then(() => frame.evaluate(() => document.querySelector('.pp-modal-box').textContent.replace(/\s+/g, ' ').trim()), () => null);
    }
    if (mode === 'hosted') { /* pas de fenêtre du grisé dans GFS */ } else if (notice === null) problems.push('le clic sur « Nuage de mots » (extension absente) n\'ouvre aucune fenêtre');
    else {
      const expectName = white ? /Explorateur\+/ : /Grist Factory Suite/;
      if (!expectName.test(notice)) problems.push('la fenêtre du grisé ne nomme pas l\'hôte comme attendu : « ' + notice.slice(0, 160) + ' »');
      if (white && NAME.test(notice)) problems.push('la fenêtre du grisé écrit encore un nom : « ' + notice.slice(0, 160) + ' »');
      verified.push('fenêtre du grisé du nuage de mots : « ' + (white ? 'Explorateur+' : 'Grist Factory Suite') + ' »');
      await frame.evaluate(() => { const b = document.querySelector('.pp-modal-box button'); if (b) b.click(); });
      await frame.waitForTimeout(300);
    }
    const kw = await frame.evaluate(() => { const el = document.querySelector('[data-i18n="keywords.needsGfs.note"]'); return el ? el.textContent.replace(/\s+/g, ' ').trim() : null; });
    const expectKw = white ? 'Demande l’extension « Mots-clés des PDF » d’Explorateur+.' : 'Demande l’extension « Mots-clés des PDF » de Grist Factory Suite.';
    if (kw !== expectKw) problems.push('note des mots-clés : « ' + kw + ' » au lieu de « ' + expectKw + ' »');
    else verified.push('note des mots-clés : « ' + (white ? 'd’Explorateur+' : 'de Grist Factory Suite') + ' »');
    await scan('mode Édition');
    const title = await frame.evaluate(() => document.title);
    if (/Grist Factory/.test(title)) problems.push('le titre de l\'onglet porte encore « Grist Factory » : « ' + title + ' »');
    if (white) verified.push('aucun « GFS » ni « Grist Factory » dans le texte, les titres, les noms accessibles et le titre de l\'onglet (Réglages, panneau, mode Édition)');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    if (app) await app.context.close();
  }
  return { problems, verified };
}

// Hébergé par un faux GFS qui donne un espace de stockage (`stockage: {}` du contexte) : les couleurs « Grist » sont grisées et ne posent rien, le thème vaut et passe par `stockage.ecrire`.
async function appearanceHostedScenario(browser, origin) {
  const problems = [];
  const verified = [];
  let app;
  try {
    const seed = JSON.stringify({ gristbi_theme: 'dark', gristbi_palette: 'grist' });
    app = await openAppearancePage(browser, origin, { url: '/__gfs.html?storage=' + encodeURIComponent(seed), framed: true, withLog: false, problems });
    const { page, frame } = app;
    // Le contexte de GFS rend le stockage : les choix gardés chez lui sont relus (thème sombre posé ; couleurs « Grist » choisies mais sans effet).
    await frame.waitForFunction(() => document.documentElement.getAttribute('data-theme') === 'dark', null, { timeout: 15000 }).catch(() => {});
    const state = await frame.evaluate(() => ({ theme: document.documentElement.getAttribute('data-theme'), palette: document.documentElement.getAttribute('data-palette'), kept: GristBI.appearance.ctl.palette(), lock: GristBI.appearance.ctl.lock() }));
    if (state.theme !== 'dark') problems.push('hébergé : le thème gardé chez GFS n\'est pas relu (data-theme = ' + JSON.stringify(state.theme) + ')');
    if (state.palette !== null) problems.push('hébergé : data-palette est posé alors que GFS pose l\'ambiance (« ' + state.palette + ' »)');
    if (state.kept !== 'grist' || state.lock !== 'gfs') problems.push('hébergé : choix « Grist » non gardé ou verrou absent : ' + JSON.stringify(state));
    await frame.click('#open-settings');
    await frame.waitForSelector('#settings-modal .settings-modal-content', { state: 'visible' });
    const ui = await frame.evaluate(() => ({
      disabled: Array.from(document.querySelectorAll('input[name="settings-palette"]')).map((r) => r.disabled),
      note: (() => { const el = document.getElementById('settings-palette-lock'); return el && !el.hidden ? el.textContent : null; })(),
      theme: (document.querySelector('input[name="settings-theme"]:checked') || {}).value || null,
      unsaved: (() => { const el = document.getElementById('settings-appearance-unsaved'); return !!el && !el.hidden; })(),
    }));
    if (!ui.disabled.every(Boolean) || ui.disabled.length !== 2) problems.push('hébergé : les radios des couleurs ne sont pas grisés : ' + JSON.stringify(ui.disabled));
    if (!ui.note || !/GFS/.test(ui.note)) problems.push('hébergé : la phrase du verrou ne nomme pas GFS : ' + JSON.stringify(ui.note));
    await unfoldSetting(frame, 'appearance');
    if (ui.theme !== 'dark') problems.push('hébergé : le radio du thème n\'est pas sur « Sombre » : ' + ui.theme);
    // Le thème, lui, vaut : « Clair » part chez GFS (`stockage.ecrire`), « Automatique » retire la clé (valeur null).
    await frame.click('label:has(input[name="settings-theme"][value="light"])');
    await frame.waitForTimeout(300);
    await frame.click('label:has(input[name="settings-theme"][value="system"])');
    await frame.waitForTimeout(300);
    const calls = await page.evaluate(() => window.__calls.filter((c) => c.nom === 'stockage.ecrire'));
    const writes = calls.map((c) => c.args);
    if (!writes.some((w) => w && w.cle === 'gristbi_theme' && w.valeur === 'light')) problems.push('hébergé : « Clair » n\'est pas écrit chez GFS : ' + JSON.stringify(writes));
    if (!writes.some((w) => w && w.cle === 'gristbi_theme' && w.valeur === null)) problems.push('hébergé : « Automatique » ne retire pas la clé chez GFS : ' + JSON.stringify(writes));
    if (writes.some((w) => w && w.cle === 'gristbi_palette')) problems.push('hébergé : une écriture des couleurs est partie sans que la personne les ait choisies : ' + JSON.stringify(writes));
    const attrAfter = await frame.evaluate(() => document.documentElement.getAttribute('data-theme'));
    if (attrAfter !== null) problems.push('hébergé : « Automatique » laisse data-theme = ' + attrAfter);
    if (await frame.evaluate(() => { const el = document.getElementById('settings-appearance-unsaved'); return !!el && !el.hidden; })) problems.push('hébergé : la phrase « ne survivra pas » est affichée alors que GFS garde le choix');
    verified.push('hébergé par un faux GFS : thème relu de son espace, « Grist » grisé avec la phrase (GFS), choix gardé sans effet, « Clair » puis « Automatique » écrits par `stockage.ecrire` (valeur null pour la clé retirée)');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    if (app) await app.context.close();
  }
  return { problems, verified };
}

/**
 * Audit de l'interface, lot 1 « Place au contenu » (23/12/2026), à 700 × 400 — la place d'un widget dans une page de Grist — avec de VRAIS gestes :
 *  1. la barre du haut tient sur UNE ligne tant que les onglets restent entiers à côté des boutons ; sinon les onglets passent sur leur propre
 *     rangée (jamais rognés sans rangée) ; au-dessus de 760 px rien ne s'empile ;
 *  2. la vue suivie, les filtres et « Effacer » tiennent sur une ligne ; « Mettre à jour » n'est plus sur la pastille mais reste dans le menu Vues ;
 *  3. un onglet vide : en Lecture une phrase et un bouton (qui passe en Édition et ouvre le panneau), en Édition trois suggestions entières ;
 *  4. le panneau « Ajouter une tuile » montre d'abord les types (quatre par rangée, tous dans la fenêtre), puis les suggestions ; un type
 *     recommandé porte un point et la raison en infobulle, la légende dit ce que veut dire le point.
 * Le document : une table `Ventes` et un rapport enregistré de trois onglets (le premier a deux tuiles, les deux autres sont vides).
 */
function auditFixture() {
  const meta = { id: [1, 2], tableId: ['Ventes', 'BI_Dashboard_Config'] };
  const columns = { id: [], parentId: [], colId: [], type: [], widgetOptions: [] };
  const add = (parent, cols) => cols.forEach(([colId, type]) => { columns.id.push(columns.id.length + 1); columns.parentId.push(parent); columns.colId.push(colId); columns.type.push(type); columns.widgetOptions.push(''); });
  add(1, [['Region', 'Text'], ['Produit', 'Text'], ['Mois', 'Text'], ['Quantite', 'Int'], ['Montant', 'Numeric']]);
  add(2, ['TableId', 'ConfigJSON', 'Name', 'ReportType', 'ModifiedAt', 'ModifiedBy'].map((colId) => [colId, 'Text']));
  const report = {
    pages: [
      { id: 'p_ventes', name: 'Ventes', tiles: [
        { id: 't1', type: 'bar', title: 'Montant par région', dimension: 'Region', measure: 'Montant', aggFn: 'sum' },
        { id: 't2', type: 'bar', title: 'Montant par produit', dimension: 'Produit', measure: 'Montant', aggFn: 'sum' },
      ] },
      { id: 'p_analyse', name: 'Analyse', tiles: [] },
      { id: 'p_suivi', name: 'Suivi', tiles: [] },
    ],
    currentPageId: 'p_ventes',
  };
  const config = { id: [1], TableId: ['Ventes'], ConfigJSON: [JSON.stringify(report)], Name: ['Rapport Ventes'], ReportType: ['rapport'], ModifiedAt: [1700000000], ModifiedBy: [''] };
  return { Ventes: salesTable(), BI_Dashboard_Config: config, _grist_Tables: meta, _grist_Tables_column: columns };
}

/**
 * Ouvre l'app sur `auditFixture` dans une fenêtre de 700 × 400 (page directe ou cadre isolé), en français, une fois le rapport affiché. Toute erreur de
 * console ou exception de page va dans `problems`. Rend de quoi jouer un scénario : `{ context, page, frame, settle, setMode, resize, say, contrast }`.
 */
const AUDIT_W = 700;
const AUDIT_H = 400;
async function openAuditPage(browser, origin, framed, problems) {
  const context = await browser.newContext({ viewport: { width: AUDIT_W, height: AUDIT_H } });
  await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, auditFixture());
  await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
    else route.abort();
  });
  const page = await context.newPage();
  page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
  page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
  const kit = { context, page, frame: null };
  kit.settle = (ms) => kit.frame.waitForTimeout(ms || 350);
  kit.start = async () => {
    await page.goto(origin + (framed ? '/__frame.html?w=' + AUDIT_W + '&h=' + AUDIT_H : '/index.html'), { waitUntil: 'load' });
    kit.frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); kit.frame = await (await page.$('#app')).contentFrame(); }
    await kit.frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.store.getState().pages.length === 3 && GristBI.mainParts.S.dashboardReady, null, { timeout: 25000 });
    await kit.frame.evaluate(() => { GristBI.i18n.setLang('fr'); });
    return kit.frame;
  };
  kit.setMode = async (mode) => { await kit.frame.evaluate((m) => { if (document.body.dataset.mode !== m) document.getElementById('mode-toggle').click(); }, mode); await kit.settle(); };
  kit.resize = async (w, h) => {
    await page.setViewportSize({ width: w, height: h });
    if (framed) await page.evaluate((size) => { const f = document.getElementById('app'); f.style.width = size.w + 'px'; f.style.height = size.h + 'px'; }, { w, h });
    await kit.settle(450);
  };
  kit.say = (label, value) => label + ' : ' + JSON.stringify(value);
  // Chaque texte visible tient 4,5:1, en clair puis en sombre (le choix de la personne, `data-theme`).
  kit.contrast = async (where) => {
    for (const theme of ['clair', 'sombre']) {
      await kit.frame.evaluate((dark) => { if (dark) document.documentElement.setAttribute('data-theme', 'dark'); else document.documentElement.removeAttribute('data-theme'); }, theme === 'sombre');
      await kit.settle(300);
      const res = await kit.frame.evaluate(auditContrastInPage);
      if (res.low.length) problems.push(where + ' (' + theme + ') : ' + res.low.length + ' texte(s) sous 4,5:1 : ' + res.low.slice(0, 6).join(' | '));
      if (!res.total) problems.push(where + ' (' + theme + ') : aucun texte mesuré');
    }
    await kit.frame.evaluate(() => { document.documentElement.removeAttribute('data-theme'); });
    await kit.settle(300);
  };
  return kit;
}

async function auditLot1Scenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const W = AUDIT_W; const H = AUDIT_H;
  const kit = await openAuditPage(browser, origin, framed, problems);
  const { context, settle, setMode, resize, say, contrast } = kit;
  try {
    const frame = await kit.start();

    // --- 1. La barre du haut ---------------------------------------------------------------------------------------------------------------
    const bar = () => frame.evaluate(() => {
      const appbar = document.querySelector('.appbar'); const tabsEl = document.getElementById('page-tabs');
      const box = (el) => { const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, mid: (r.top + r.bottom) / 2 }; };
      const tabs = Array.from(tabsEl.querySelectorAll('.page-tab')).map(box);
      const filter = box(document.getElementById('filter-toggle'));
      const strip = box(tabsEl);
      return {
        width: window.innerWidth, count: tabs.length,
        below: appbar.classList.contains('bar-tabs-below'),
        chrome: Math.round(document.getElementById('chrome').getBoundingClientRect().height),
        tabsClipped: tabsEl.scrollWidth > tabsEl.clientWidth + 1,
        barClipped: appbar.scrollWidth > appbar.clientWidth + 1,
        sameRow: tabs.every((t) => Math.abs(t.mid - filter.mid) <= 8),
        under: tabs.every((t) => t.top >= filter.bottom - 1),
        whole: tabs.every((t) => t.left >= strip.left - 1 && t.right <= strip.right + 1),
      };
    });
    await setMode('read');
    const a1 = await bar();
    if (a1.width !== W) problems.push('la zone de l\'app ne fait pas ' + W + ' px de large : ' + a1.width);
    if (a1.count !== 3) problems.push('le rapport devait montrer trois onglets : ' + a1.count);
    if (a1.below || !a1.sameRow || a1.tabsClipped || a1.barClipped || !a1.whole) problems.push(say('Lecture, 700 px, trois onglets courts : la barre devait tenir sur UNE ligne, onglets entiers', a1));
    if (a1.chrome > 52) problems.push('Lecture, 700 px : la barre fait ' + a1.chrome + ' px de haut (une ligne = 49 px)');
    // Deux onglets au nom long : ils ne tiennent plus à côté des boutons, ils passent sur leur rangée.
    const longIds = await frame.evaluate(() => { const s = GristBI.store; const a = s.addPage('Comparaison annuelle des régions'); const b = s.addPage('Prévisions et objectifs du trimestre'); s.setCurrentPage('p_ventes'); return [a, b]; });
    await settle(450);
    const a2 = await bar();
    if (!a2.below || !a2.under || a2.barClipped) problems.push(say('cinq onglets dont deux longs, 700 px : les onglets devaient passer sur leur propre rangée, sans rien rogner de la barre', a2));
    // Au-dessus de 760 px, rien ne s'empile : les onglets défilent dans leur bande, comme avant.
    await resize(900, H);
    const a3 = await bar();
    if (a3.width !== 900) problems.push('la zone de l\'app ne fait pas 900 px après l\'agrandissement : ' + a3.width);
    if (a3.below || !a3.sameRow) problems.push(say('900 px : la barre ne devait pas s\'empiler', a3));
    await resize(W, H);
    const a4 = await bar();
    if (!a4.below || !a4.under) problems.push(say('retour à 700 px : les onglets devaient reprendre leur rangée', a4));
    await frame.evaluate((ids) => { ids.forEach((id) => GristBI.store.removePage(id)); }, longIds);
    await settle(450);
    const a5 = await bar();
    if (a5.below || !a5.sameRow || a5.tabsClipped || a5.chrome > 52) problems.push(say('les deux onglets longs retirés : la barre devait revenir sur une ligne', a5));
    // En Édition la barre porte plus de boutons : jamais des onglets rognés sans leur rangée, jamais une barre qui déborde.
    await setMode('edit');
    const a6 = await bar();
    if (a6.barClipped || (a6.tabsClipped && !a6.below)) problems.push(say('Édition, 700 px : des onglets rognés sans leur rangée, ou une barre qui déborde', a6));
    await setMode('read');
    verified.push('barre : une ligne de ' + a1.chrome + ' px en Lecture à 700 px (trois onglets entiers), rangée d\'onglets quand ils ne tiennent plus (' + a2.chrome + ' px), jamais au-dessus de 760 px, retour sur une ligne, Édition sans rognage (' + a6.chrome + ' px)');

    // --- 2. La vue suivie et les filtres ---------------------------------------------------------------------------------------------------
    const chips = () => frame.evaluate(() => {
      const shown = (el) => { if (!el) return false; for (let e = el; e; e = e.parentElement) { if (e.hidden || getComputedStyle(e).display === 'none') return false; } return el.getBoundingClientRect().width > 0; };
      const mid = (el) => { const r = el.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
      const $ = (id) => document.getElementById(id);
      const row = $('chips-row'); const clear = $('clear-filter'); const chip = $('view-chip');
      const items = [chip, clear].concat(Array.from(row.querySelectorAll('.filter-chip'))).filter(shown);
      const mids = items.map(mid);
      const st = GristBI.store.getState();
      return {
        row: shown(row), view: shown(chip), viewName: ($('view-chip-name').textContent || '').trim(), modified: shown($('view-chip-modified')),
        clear: shown(clear), clearText: (clear.textContent || '').trim(), clearAria: clear.getAttribute('aria-label'), clearTitle: clear.title,
        chipUpdate: !!$('view-chip-update'), items: items.length,
        oneLine: mids.length > 0 && Math.max(...mids) - Math.min(...mids) <= 6,
        inside: items.every((el) => { const r = el.getBoundingClientRect(); return r.left >= 0 && r.right <= window.innerWidth + 1; }),
        chrome: Math.round($('chrome').getBoundingClientRect().height),
        filters: st.activeFilters.length, advanced: st.advancedFilters.length, active: st.activeBookmarkId || '', activeModified: !!st.activeBookmarkModified,
      };
    });
    await frame.evaluate(() => { const s = GristBI.store; s.toggleFilter('Region', 'Nord', 't1'); s.setAdvancedFilter('Quantite', { type: 'range', min: 1, max: 1000 }); s.saveBookmark('bm_audit', 'Nord récent'); });
    await settle(450);
    const b1 = await chips();
    if (!b1.row || !b1.view || b1.viewName !== 'Nord récent' || b1.active !== 'bm_audit') problems.push(say('une vue et deux filtres : la pastille de la vue devait s\'afficher', b1));
    if (!b1.clear || b1.clearText !== 'Effacer' || b1.clearAria !== 'Effacer les filtres' || b1.clearTitle !== 'Effacer les filtres') problems.push(say('le bouton devait dire « Effacer » et garder son nom entier (« Effacer les filtres ») pour l\'infobulle et le lecteur d\'écran', b1));
    if (b1.chipUpdate) problems.push('« Mettre à jour » est revenu sur la pastille de la vue');
    if (b1.items < 4 || !b1.oneLine || !b1.inside) problems.push(say('la vue, deux filtres et « Effacer » devaient tenir sur une ligne, dans la fenêtre', b1));
    if (b1.chrome > 90) problems.push('une vue et deux filtres à 700 px : ' + b1.chrome + ' px de haut (attendu : 83 px, deux lignes)');
    if (b1.modified) problems.push('la vue vient d\'être enregistrée : elle ne devait pas être dite « modifiée »');
    await contrast('barre, vue et filtres');
    await frame.evaluate(() => { GristBI.i18n.setLang('en'); });
    await settle();
    const bEn = await chips();
    if (bEn.clearText !== 'Clear' || bEn.clearAria !== 'Clear filters' || bEn.clearTitle !== 'Clear filters' || !bEn.oneLine) problems.push(say('en anglais : « Clear », nom entier « Clear filters », une ligne', bEn));
    await frame.evaluate(() => { GristBI.i18n.setLang('fr'); });
    await settle();
    // La vue s'écarte : c'est dit sur la pastille, et « Mettre à jour » se trouve dans le menu Vues.
    await frame.evaluate(() => { GristBI.store.toggleFilter('Produit', 'Widget A', 't2'); });
    await settle();
    const b2 = await chips();
    if (!b2.modified || !b2.activeModified) problems.push(say('un filtre de plus : la pastille devait dire « modifiée »', b2));
    await frame.click('#views-toggle');
    await frame.waitForSelector('#views-popover', { state: 'visible', timeout: 5000 });
    const updateLabel = await frame.evaluate(() => { const b = document.getElementById('update-bookmark'); return !b.hidden && b.getBoundingClientRect().width > 0 ? (b.textContent || '').trim() : ''; });
    if (!updateLabel.includes('Nord récent')) problems.push('menu Vues : « Mettre à jour « Nord récent » » devait y être proposé : « ' + updateLabel + ' »');
    else {
      await frame.click('#update-bookmark');
      await settle();
      const b3 = await chips();
      if (b3.modified || b3.activeModified || b3.active !== 'bm_audit') problems.push(say('« Mettre à jour » du menu Vues : la vue ne devait plus être « modifiée »', b3));
    }
    await frame.click('#clear-filter');
    await settle();
    const b4 = await chips();
    if (b4.filters || b4.advanced || b4.active || b4.row) problems.push(say('un vrai clic sur « Effacer » : plus de filtre, plus de vue suivie, plus de rangée', b4));
    verified.push('vue et filtres : une ligne (' + b1.chrome + ' px avec la barre), « Effacer » / « Clear » au nom entier pour l\'infobulle, « Mettre à jour » dans le menu Vues seulement, un vrai clic efface tout');

    // --- 3. Un onglet vide ------------------------------------------------------------------------------------------------------------------
    const empty = () => frame.evaluate(() => {
      const shown = (el) => { if (!el) return false; for (let e = el; e; e = e.parentElement) { if (e.hidden || getComputedStyle(e).display === 'none') return false; } return el.getBoundingClientRect().width > 0; };
      const box = (el) => { const r = el.getBoundingClientRect(); return { top: Math.round(r.top), bottom: Math.round(r.bottom), left: Math.round(r.left), right: Math.round(r.right) }; };
      const $ = (id) => document.getElementById(id);
      const help = $('welcome-help'); const panel = $('tile-panel'); const read = $('empty-state-readhint'); const add = $('empty-state-add');
      return {
        mode: document.body.dataset.mode, w: window.innerWidth, h: window.innerHeight,
        frame: shown($('empty-state')), read: shown(read), readTitle: shown(read) ? (read.querySelector('.gf-empty-title').textContent || '').trim() : '',
        readText: shown(read) ? (read.querySelector('.gf-empty-text').textContent || '').trim() : '',
        addBox: shown(add) ? box(add) : null, addText: (add.textContent || '').trim(),
        suggestions: shown($('welcome-suggestions')), cards: Array.from(document.querySelectorAll('#welcome-cards .welcome-card')).filter(shown).map(box),
        bigAdd: shown($('welcome-add')), help: shown(help), helpOpen: !!help.open,
        helpTexts: Array.from(help.querySelectorAll('p')).filter(shown).map((p) => (p.textContent || '').trim().length),
        panel: !panel.hidden && shown(panel), focusInPanel: panel.contains(document.activeElement), focusId: document.activeElement ? document.activeElement.id : '',
      };
    });
    await frame.evaluate(() => { GristBI.store.setCurrentPage('p_analyse'); window.scrollTo(0, 0); });
    await settle(450);
    const c1 = await empty();
    if (c1.mode !== 'read') problems.push('l\'onglet vide devait d\'abord être vu en Lecture : ' + c1.mode);
    if (!c1.read || c1.readTitle !== 'Cet onglet est vide' || !c1.readText) problems.push(say('onglet vide en Lecture : la phrase « Cet onglet est vide » devait s\'afficher', c1));
    if (!c1.addBox || c1.addText !== 'Ajouter une tuile' || c1.addBox.bottom > c1.h || c1.addBox.right > c1.w || c1.addBox.left < 0) problems.push(say('onglet vide en Lecture : le bouton « Ajouter une tuile » devait être entier dans la fenêtre', c1));
    if (c1.suggestions || c1.help || c1.bigAdd) problems.push(say('onglet vide en Lecture : ni suggestions, ni aide, ni second bouton', c1));
    await contrast('onglet vide, Lecture');
    await frame.click('#empty-state-add');
    await settle(700);
    const c2 = await empty();
    if (c2.mode !== 'edit' || !c2.panel || !c2.focusInPanel) problems.push(say('un vrai clic sur « Ajouter une tuile » : passage en Édition, panneau ouvert, focus dans le panneau', c2));
    await frame.click('#tile-panel-close');
    await settle(450);
    await frame.evaluate(() => { window.scrollTo(0, 0); });
    await settle(200);
    const c3 = await empty();
    if (c3.panel || c3.focusId !== 'add-tile-open') problems.push(say('panneau refermé : le focus devait revenir au bouton d\'ajout de la barre', c3));
    if (c3.frame || c3.read) problems.push(say('onglet vide en Édition : le cadre pointillé ne devait plus s\'afficher', c3));
    if (c3.cards.length < 3) problems.push(say('onglet vide en Édition : trois suggestions attendues', c3.cards));
    else {
      const first = c3.cards.slice(0, 3);
      if (!first.every((b) => b.top === first[0].top)) problems.push(say('les trois premières suggestions devaient être sur une même rangée', first));
      if (!first.every((b) => b.left >= 0 && b.right <= c3.w && b.top >= 0 && b.bottom <= c3.h)) problems.push(say('les trois premières suggestions devaient être entières dans la fenêtre de ' + c3.w + ' × ' + c3.h, first));
    }
    if (c3.bigAdd) problems.push('onglet vide en Édition : le grand bouton d\'ajout double les suggestions');
    if (!c3.help || c3.helpOpen) problems.push(say('onglet vide en Édition : « Comment ça marche ? » devait être proposé, replié', c3));
    await frame.click('#welcome-help > summary');
    await settle(250);
    const c4 = await empty();
    if (!c4.helpOpen || c4.helpTexts.length < 2 || c4.helpTexts.some((n) => n < 20)) problems.push(say('« Comment ça marche ? » déplié : deux paragraphes attendus', c4.helpTexts));
    await contrast('onglet vide, Édition, aide dépliée');
    verified.push('onglet vide : en Lecture une phrase et un bouton entier dans la fenêtre, un vrai clic passe en Édition et ouvre le panneau (focus dedans, rendu au bouton de la barre à la fermeture) ; en Édition ' + c3.cards.length + ' suggestions dont trois entières sur une rangée, plus de cadre pointillé, aide repliée puis dépliée');

    // --- 4. Le panneau d'ajout : les types d'abord ---------------------------------------------------------------------------------------
    const panel = () => frame.evaluate(() => {
      const shown = (el) => { if (!el) return false; for (let e = el; e; e = e.parentElement) { if (e.hidden || getComputedStyle(e).display === 'none') return false; } return el.getBoundingClientRect().width > 0; };
      const $ = (id) => document.getElementById(id);
      const grid = $('tile-type-grid'); const complete = $('tile-complete'); const legend = $('tile-type-legend');
      const cards = Array.from(grid.querySelectorAll('.type-card'));
      const rects = cards.map((c) => c.getBoundingClientRect());
      const firstTop = rects.length ? Math.round(rects[0].top) : 0;
      const locked = (c) => c.getAttribute('aria-disabled') === 'true';
      return {
        h: window.innerHeight, count: cards.length,
        geo: { scrollY: Math.round(window.scrollY), chrome: Math.round($('chrome').getBoundingClientRect().height), panelTop: Math.round($('tile-panel').getBoundingClientRect().top), gridTop: Math.round(grid.getBoundingClientRect().top), gridBottom: Math.round(grid.getBoundingClientRect().bottom), card: rects.length ? Math.round(rects[0].height) : 0 },
        perRow: rects.filter((r) => Math.round(r.top) === firstTop).length,
        whole: rects.filter((r) => r.top >= 0 && r.bottom <= window.innerHeight && r.left >= 0 && r.right <= window.innerWidth + 1).length,
        gridFirst: !!(grid.compareDocumentPosition(complete) & Node.DOCUMENT_POSITION_FOLLOWING),
        completeShown: shown(complete), completeBelow: shown(complete) && complete.getBoundingClientRect().top >= grid.getBoundingClientRect().bottom - 1,
        completeCards: complete.querySelectorAll('.complete-card').length,
        noAdvice: cards.filter((c) => !c.querySelector('.type-card-advice')).map((c) => c.dataset.type),
        adviceSeen: cards.map((c) => c.querySelector('.type-card-advice')).filter(Boolean).filter((a) => { const r = a.getBoundingClientRect(); return r.width > 1.5 || r.height > 1.5; }).length,
        adviceRead: cards.filter((c) => (c.querySelector('.type-card-advice').textContent || '').trim()).length,
        tallNames: cards.filter((c) => c.querySelector('.type-card-name').getBoundingClientRect().height > 22).map((c) => c.dataset.type),
        noTitle: cards.filter((c) => !c.title || !c.title.startsWith((c.querySelector('.type-card-name').textContent || '').trim())).map((c) => c.dataset.type),
        legend: shown(legend), legendText: (legend.textContent || '').trim(),
        recommended: cards.filter((c) => c.querySelector('.type-card-badge')).map((c) => { const b = c.querySelector('.type-card-badge'); const r = b.getBoundingClientRect(); return { type: c.dataset.type, text: (b.textContent || '').trim(), w: Math.round(r.width), h: Math.round(r.height), title: c.title, locked: locked(c) }; }),
        lockedCount: cards.filter(locked).length,
        choose: shown($('tile-panel-choose')), configure: shown($('tile-panel-configure')),
      };
    });
    await frame.evaluate(() => { GristBI.store.setCurrentPage('p_ventes'); window.scrollTo(0, 0); });
    await settle(450);
    await frame.click('#add-tile-open');
    await frame.waitForFunction(() => document.querySelectorAll('#tile-type-grid .type-card').length > 0, null, { timeout: 8000 });
    await frame.waitForFunction(() => !!document.querySelector('#tile-type-grid .type-card-badge'), null, { timeout: 12000 }).catch(() => {});
    await settle(500);
    const d1 = await panel();
    if (d1.count !== 23) problems.push('le panneau devait proposer 23 types : ' + d1.count);
    if (d1.perRow !== 4) problems.push('à 700 px les types devaient se ranger par quatre : ' + d1.perRow + ' par rangée');
    if (d1.whole !== d1.count) problems.push('seuls ' + d1.whole + ' types sur ' + d1.count + ' sont entiers dans la fenêtre de ' + d1.h + ' px de haut, sans défiler (' + JSON.stringify(d1.geo) + ')');
    if (!d1.gridFirst || !d1.completeShown || !d1.completeBelow || !d1.completeCards) problems.push(say('les types d\'abord, « Pour compléter » ensuite (et proposé : le rapport a des tuiles)', { gridFirst: d1.gridFirst, completeShown: d1.completeShown, completeBelow: d1.completeBelow, completeCards: d1.completeCards }));
    if (d1.noAdvice.length || d1.adviceSeen || !d1.adviceRead) problems.push(say('le conseil d\'un type reste dans la page pour un lecteur d\'écran, sans prendre de place', { noAdvice: d1.noAdvice, adviceSeen: d1.adviceSeen, adviceRead: d1.adviceRead }));
    if (d1.tallNames.length) problems.push('un nom de type passe à la ligne : ' + d1.tallNames.join(', '));
    if (d1.noTitle.length) problems.push('un type sans infobulle qui commence par son nom : ' + d1.noTitle.join(', '));
    if (!d1.recommended.length) problems.push('aucun type ne porte le repère « Recommandé »');
    else {
      if (!d1.legend || d1.legendText !== 'Recommandé pour vos données') problems.push(say('la légende du repère devait s\'afficher', { legend: d1.legend, text: d1.legendText }));
      for (const r of d1.recommended) {
        if (r.text !== 'Recommandé' || r.w !== 8 || r.h !== 8) problems.push(say('le repère est un point de 8 px qui garde son texte pour un lecteur d\'écran', r));
        if (r.locked) problems.push('un type grisé est recommandé : ' + r.type);
        if (!r.title.includes('Recommandé pour vos données')) problems.push('l\'infobulle du type recommandé « ' + r.type + ' » ne dit pas pourquoi : ' + JSON.stringify(r.title));
      }
    }
    await contrast('panneau d\'ajout, étape « Choisir »');
    await frame.click('#tile-type-grid .type-card[data-type="pie"]');
    await settle(500);
    const d2 = await panel();
    if (d2.choose || !d2.configure) problems.push(say('un vrai clic sur un type : l\'étape « Régler » devait s\'ouvrir', { choose: d2.choose, configure: d2.configure }));
    await frame.click('#tile-panel-close');
    await settle(450);
    const d3 = await frame.evaluate(() => ({ badges: document.querySelectorAll('#tile-type-grid .type-card-badge').length, legend: !document.getElementById('tile-type-legend').hidden, panel: !document.getElementById('tile-panel').hidden }));
    if (d3.badges || d3.legend || d3.panel) problems.push(say('panneau refermé : plus de repère ni de légende', d3));
    verified.push('panneau d\'ajout : ' + d1.count + ' types par quatre, tous entiers dans ' + d1.h + ' px sans défiler, « Pour compléter » dessous (' + d1.completeCards + ' proposition(s)), ' + d1.recommended.length + ' type(s) recommandé(s) (point de 8 px, raison en infobulle, légende), conseils gardés pour le lecteur d\'écran, un vrai clic ouvre « Régler », tout est retiré à la fermeture');
    verified.push('contraste 4,5:1 en clair et en sombre sur les quatre écrans');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}

// Consigne GFS 046 (23/12/2026) : la marge près de la barre flottante de GFS. GFS ne réserve aucune place : le cadre de l'app va jusqu'au bord et la barre flotte par-dessus ; le kit rend la ZONE à laisser
// libre (`GfsLink.bar()`, `onBar`). Ici un faux GFS donne cette zone (au contexte, puis par l'événement `barre`), aux quatre bords, et l'essai regarde ce que la page montre vraiment : les variables posées,
// la place de chaque bouton, onglet et tuile (aucun ne doit rester sous la zone, au haut comme au bas du défilement) — après avoir vu, SANS marge, que la zone recouvrirait bien quelque chose.
async function barMarginScenario(browser, origin, { mode }) {
  const problems = [];
  const verified = [];
  const sizes = mode === 'hosted' ? [{ w: 700, h: 400 }, { w: 1280, h: 900 }] : [{ w: 700, h: 400 }];
  for (const { w: W, h: H } of sizes) {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, auditFixture());
    await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
      else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
    });
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
    page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
    const tag = W + ' × ' + H;
    const zones = {
      gauche: { bord: 'gauche', epaisseur: 33, zone: { x: 0, y: 20, largeur: 37, hauteur: H - 40 } },
      droite: { bord: 'droite', epaisseur: 33, zone: { x: W - 38, y: 20, largeur: 38, hauteur: H - 40 } },
      haut: { bord: 'haut', epaisseur: 33, zone: { x: 100, y: 0, largeur: W - 200, hauteur: 37 } },
      bas: { bord: 'bas', epaisseur: 33, zone: { x: 100, y: H - 37, largeur: W - 200, hauteur: 37 } },
    };
    const expected = { // la marge que le plan doit poser pour chaque bord (gouttière de 16 px sur les côtés, de 24 px en bas)
      gauche: { '--bar-left': '21px', '--bar-chrome-left': '21px' },
      droite: { '--bar-right': '22px', '--bar-chrome-right': '22px' },
      haut: { '--bar-chrome-top': '37px' },
      bas: { '--bar-bottom': '13px' },
    };
    try {
      const query = mode === 'hosted' ? '/__gfs.html?w=' + W + '&h=' + H : mode === 'framed' ? '/__frame.html?w=' + W + '&h=' + H : '/index.html';
      if (mode === 'direct') await page.setViewportSize({ width: W, height: H });
      await page.goto(origin + query, { waitUntil: 'load' });
      let frame = page.mainFrame();
      if (mode !== 'direct') { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
      await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.store.getState().rows.length > 0 && GristBI.mainParts.S.dashboardReady, null, { timeout: 25000 });
      await frame.evaluate(() => {
        GristBI.i18n.setLang('fr');
        for (let i = 0; i < 24; i += 1) GristBI.store.addTile({ id: 'bm' + i, type: 'kpi', title: 'Chiffre ' + (i + 1), measure: 'Montant', aggFn: 'sum' });
      });
      const settle = (ms) => frame.waitForTimeout(ms || 400);
      const setMode = async (m) => { await frame.evaluate((x) => { if (document.body.dataset.mode !== x) document.getElementById('mode-toggle').click(); }, m); await settle(); };
      await settle(700);
      const inner = await frame.evaluate(() => ({ w: window.innerWidth, h: window.innerHeight }));
      if (inner.w !== W || inner.h !== H) problems.push(tag + ' : la zone de l\'app fait ' + inner.w + ' × ' + inner.h);
      // Ce que la page porte : les variables et l'attribut posés sur <html>, la barre du haut, et les éléments qui recouvriraient la zone (seulement ce qu'on voit : un élément caché derrière la barre collante ne compte pas).
      const probe = (zone, where) => frame.evaluate(({ z, bottom }) => {
        window.scrollTo(0, bottom ? document.documentElement.scrollHeight : 0);
        const root = document.documentElement;
        const vars = {};
        ['--bar-left', '--bar-right', '--bar-bottom', '--bar-chrome-top', '--bar-chrome-left', '--bar-chrome-right'].forEach((name) => { const v = root.style.getPropertyValue(name); if (v) vars[name] = v; });
        const label = (el) => (el.id ? '#' + el.id : '') + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : '') + ' ' + el.tagName.toLowerCase();
        const under = [];
        document.querySelectorAll('button, [role="tab"], .page-tab, input:not([type="hidden"]), select, a[href], .tile').forEach((el) => {
          const r = el.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) return;
          const left = Math.max(r.left, z.x); const right = Math.min(r.right, z.x + z.w); const top = Math.max(r.top, z.y); const bot = Math.min(r.bottom, z.y + z.h);
          if (right - left <= 0.5 || bot - top <= 0.5) return;
          let seen = false;
          for (let i = 1; i <= 3 && !seen; i += 1) for (let j = 1; j <= 3 && !seen; j += 1) {
            const hit = document.elementFromPoint(left + ((right - left) * i) / 4, top + ((bot - top) * j) / 4);
            if (hit && el.contains(hit)) seen = true;
          }
          if (seen) under.push(label(el) + ' [' + Math.round(r.left) + ',' + Math.round(r.top) + ' ' + Math.round(r.width) + '×' + Math.round(r.height) + ']');
        });
        const chrome = document.getElementById('chrome').getBoundingClientRect();
        const appbar = document.querySelector('.appbar');
        const firstTab = document.querySelector('.page-tab');
        const tab = firstTab ? firstTab.getBoundingClientRect() : null;
        return {
          attribute: root.hasAttribute('data-bar-inset'), vars, under,
          chromeLeft: Math.round(chrome.left), chromeRight: Math.round(chrome.right), chromeHeight: Math.round(chrome.height), width: window.innerWidth,
          tabLeft: tab ? Math.round(tab.left) : null,
          scrollsSideways: document.documentElement.scrollWidth > window.innerWidth + 1,
          barClipped: appbar.scrollWidth > appbar.clientWidth + 1,
          bodyPadding: [getComputedStyle(document.body).paddingLeft, getComputedStyle(document.body).paddingRight, getComputedStyle(document.body).paddingBottom],
        };
      }, { z: { x: zone.x, y: zone.y, w: zone.largeur, h: zone.hauteur }, bottom: where === 'bottom' });
      const say = (label, value) => label + ' : ' + JSON.stringify(value);
      const sendBar = async (bar) => { await page.evaluate((b) => window.__sendBar(b), bar); await settle(500); };
      // Le défilement où la zone de ce bord est à l'écart d'un chargement qui défile : en bas pour la barre du bas (le contenu passe dessous en route), en haut et en bas pour les autres.
      const places = (edge) => (edge === 'bas' ? ['bottom'] : ['top', 'bottom']);

      await setMode('read');
      // --- 1. Sans zone (rien ne recouvre le cadre, ou hors de GFS) : rien n'est posé, et la zone de chaque bord recouvrirait bien quelque chose (le contrôle sait voir) ---
      const base = {};
      for (const edge of Object.keys(zones)) {
        for (const where of places(edge)) {
          const p = await probe(zones[edge].zone, where);
          base[edge + where] = p;
          if (p.attribute || Object.keys(p.vars).length) problems.push(tag + ' (' + mode + ', sans zone, ' + edge + ') : une marge est posée sans zone : ' + JSON.stringify(p.vars));
          if (p.bodyPadding.join() !== '16px,16px,24px') problems.push(say(tag + ' (' + mode + ', sans zone) : le remplissage de la page a changé', p.bodyPadding));
          if (mode === 'hosted' && !p.under.length) problems.push(tag + ' (sans marge, ' + edge + ', ' + where + ') : la zone ne recouvre rien, le contrôle ne verrait aucun défaut');
        }
      }
      if (mode !== 'hosted') {
        verified.push(tag + ' : sans GFS aucune marge, aucun attribut, remplissage de la page inchangé (16, 16, 24 px)');
        continue;
      }
      verified.push(tag + ' : sans marge la zone de chaque bord recouvre bien des éléments (' + ['gauche', 'droite', 'haut', 'bas'].map((e) => e + ' ' + base[e + places(e)[0]].under.length).join(', ') + ')');

      // --- 2. Les quatre bords, par l'événement `barre` : la marge attendue, plus rien sous la zone, la barre du haut pleine largeur, pas de défilement de côté ---
      for (const edge of ['gauche', 'droite', 'haut', 'bas']) {
        await sendBar(zones[edge]);
        for (const where of places(edge)) {
          const p = await probe(zones[edge].zone, where);
          const label = tag + ' (' + edge + ', ' + where + ')';
          if (!p.attribute) problems.push(label + ' : l\'attribut data-bar-inset manque');
          if (JSON.stringify(p.vars) !== JSON.stringify(expected[edge])) problems.push(say(label + ' : variables posées (attendu ' + JSON.stringify(expected[edge]) + ')', p.vars));
          if (p.under.length) problems.push(say(label + ' : des éléments restent sous la zone de la barre', p.under.slice(0, 6)));
          if (p.chromeLeft < -1 || p.chromeRight > p.width + 1 || p.chromeLeft > 1 || p.chromeRight < p.width - 1) problems.push(label + ' : la barre du haut n\'est plus pleine largeur : ' + p.chromeLeft + ' à ' + p.chromeRight + ' sur ' + p.width);
          if (p.scrollsSideways) problems.push(label + ' : la page défile de côté');
          if (p.barClipped) problems.push(label + ' : la barre du haut est rognée');
        }
        // La marge ne se pose qu'au bord de la barre : les autres côtés gardent le remplissage d'origine.
        const pad = (await probe(zones[edge].zone, 'top')).bodyPadding;
        const wantPad = edge === 'gauche' ? ['37px', '16px', '24px'] : edge === 'droite' ? ['16px', '38px', '24px'] : edge === 'bas' ? ['16px', '16px', '37px'] : ['16px', '16px', '24px'];
        if (pad.join() !== wantPad.join()) problems.push(say(tag + ' (' + edge + ') : remplissage de la page (attendu ' + wantPad.join(' ') + ')', pad));
      }
      verified.push(tag + ' : les quatre bords, ' + Object.keys(expected).map((e) => e + ' ' + Object.values(expected[e])[0]).join(', ') + ', plus rien sous la zone en haut ni en bas du défilement');

      // --- 3. Un vrai clic de souris sur un onglet, avec la barre à gauche : la page marche toujours, et c'est bien l'onglet qui reçoit le clic ---
      await sendBar(zones.gauche);
      await probe(zones.gauche.zone, 'top');
      const second = await frame.evaluate(() => { const r = document.querySelectorAll('.page-tab')[1].getBoundingClientRect(); const f = document.getElementById('app'); return { x: r.left + r.width / 2, y: r.top + r.height / 2, hit: document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest('.page-tab') !== null }; });
      const offset = await page.evaluate(() => { const r = document.getElementById('app').getBoundingClientRect(); return { x: r.left, y: r.top }; });
      if (!second.hit) problems.push(tag + ' : le centre du 2e onglet n\'est pas un onglet après la marge');
      await page.mouse.click(offset.x + second.x, offset.y + second.y);
      await settle(450);
      const cur = await frame.evaluate(() => GristBI.store.getState().currentPageId);
      if (cur !== 'p_analyse') problems.push(tag + ' : un vrai clic sur le 2e onglet n\'a pas ouvert « Analyse » : ' + cur);
      await frame.evaluate(() => GristBI.store.setCurrentPage('p_ventes'));
      verified.push(tag + ' : un vrai clic sur le 2e onglet, barre à gauche, ouvre « Analyse »');

      // --- 4. L'Édition (plus de boutons) : la barre à gauche et à droite laisse toujours la zone libre ---
      await setMode('edit');
      for (const edge of ['gauche', 'droite']) {
        await sendBar(zones[edge]);
        const p = await probe(zones[edge].zone, 'top');
        if (p.under.length) problems.push(say(tag + ' (Édition, ' + edge + ') : des éléments restent sous la zone', p.under.slice(0, 6)));
        if (p.barClipped || p.scrollsSideways) problems.push(tag + ' (Édition, ' + edge + ') : barre rognée ou page qui défile de côté');
      }
      verified.push(tag + ' : en Édition, à gauche et à droite, plus rien sous la zone');
      await setMode('read');

      // --- 5. La zone change, puis disparaît : la marge suit, et la page revient EXACTEMENT à sa mise en page d'origine ---
      await sendBar(zones.gauche);
      await sendBar({ bord: 'gauche', epaisseur: 8, zone: { x: 0, y: 20, largeur: 12, hauteur: H - 40 } }); // tombe dans la gouttière de 16 px que la page laisse déjà
      const gutter = await probe(zones.gauche.zone, 'top');
      if (gutter.attribute || Object.keys(gutter.vars).length) problems.push(say(tag + ' : une zone dans la gouttière ne devait rien poser', gutter.vars));
      await sendBar(zones.droite);
      const right = await probe(zones.droite.zone, 'top');
      if (right.vars['--bar-right'] !== '22px' || right.vars['--bar-left']) problems.push(say(tag + ' : de la gauche à la droite, la marge devait suivre', right.vars));
      await sendBar({ bord: 'ailleurs', epaisseur: 33, zone: { x: 0, y: 0, largeur: 40, hauteur: 40 } }); // forme hors contrat : le kit rend null, rien n'est posé
      await sendBar(null);
      const none = await probe(zones.gauche.zone, 'top');
      if (none.attribute || Object.keys(none.vars).length) problems.push(say(tag + ' : barre disparue, la marge devait partir', none.vars));
      const b0 = base['gauchetop'];
      if (none.tabLeft !== b0.tabLeft || none.chromeHeight !== b0.chromeHeight) problems.push(say(tag + ' : barre disparue, la page n\'est pas revenue à sa mise en page (onglet ' + none.tabLeft + ' contre ' + b0.tabLeft + ', barre ' + none.chromeHeight + ' contre ' + b0.chromeHeight + ')', none.bodyPadding));
      verified.push(tag + ' : zone dans la gouttière = rien, changement de bord suivi, forme hors contrat = rien, barre disparue = page identique à l\'origine');
    } catch (e) {
      problems.push('exception du scénario (' + tag + ') : ' + String(e && e.message || e).split('\n')[0]);
    } finally {
      await context.close();
    }
  }
  // --- 6. Au démarrage : la zone donnée par le CONTEXTE de GFS (et non par un événement) est posée avant que la personne agisse ---
  if (mode === 'hosted') {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    await context.addInitScript((fixture) => { window.__gristStubPreseed = fixture; }, auditFixture());
    await context.route((u) => u.hostname !== '127.0.0.1', (route) => {
      const u = new URL(route.request().url());
      if (u.hostname === 'docs.getgrist.com' && u.pathname === '/grist-plugin-api.js') route.fulfill({ status: 200, contentType: 'text/javascript', body: gristApiBody() });
      else { problems.push('requête vers un autre site : ' + u.origin + u.pathname); route.abort(); }
    });
    const page = await context.newPage();
    page.on('console', (m) => { if (m.type() === 'error') problems.push('console : ' + m.text().slice(0, 240)); });
    page.on('pageerror', (e) => problems.push('exception de page : ' + String(e.message || e).slice(0, 240)));
    try {
      const bar = { bord: 'bas', epaisseur: 33, zone: { x: 100, y: 363, largeur: 500, hauteur: 37 } };
      await page.goto(origin + '/__gfs.html?w=700&h=400&barre=' + encodeURIComponent(JSON.stringify(bar)), { waitUntil: 'load' });
      await page.waitForSelector('#app');
      const frame = await (await page.$('#app')).contentFrame();
      await frame.waitForFunction(() => window.GristBI && GristBI.store && GristBI.mainParts.S.dashboardReady, null, { timeout: 25000 });
      await frame.waitForTimeout(700);
      const start = await frame.evaluate(() => ({ attribute: document.documentElement.hasAttribute('data-bar-inset'), bottom: document.documentElement.style.getPropertyValue('--bar-bottom'), pad: getComputedStyle(document.body).paddingBottom }));
      if (!start.attribute || start.bottom !== '13px' || start.pad !== '37px') problems.push('au démarrage, la zone du contexte de GFS devait poser 13 px en bas : ' + JSON.stringify(start));
      verified.push('au démarrage la zone du contexte de GFS (barre en bas) pose déjà 13 px en bas');
    } catch (e) {
      problems.push('exception du scénario (démarrage) : ' + String(e && e.message || e).split('\n')[0]);
    } finally {
      await context.close();
    }
  }
  return { problems, verified };
}

/**
 * Audit de l'interface, lot 2 « Un seul jeu de composants » (23/12/2026), à 700 × 400, au VRAI clavier et à la vraie souris :
 *  1. l'en-tête d'une tuile : quatre boutons de 26 px en Édition, trois en Lecture, et le menu « ⋯ » joué sans souris (ouvrir, parcourir, déplacer, voir les
 *     données, supprimer) : le focus n'est jamais perdu, une entrée sans effet est grisée et dit pourquoi, le menu tient dans la fenêtre ;
 *  2. les cinq fenêtres : trois largeurs, une croix de 26 px toujours visible, Tab reste dedans, Échap et un clic à côté ferment, le focus revient ; une fenêtre qui a
 *     quelque chose à perdre (commentaire commencé, fichier lu) reste et le dit ; une fenêtre du kit par-dessus prend Échap pour elle ;
 *  3. aucune zone de clic sous 24 px, écran par écran (les marques de données — lignes d'un planning, marques d'un graphique, cases d'un tableau — à part).
 */
async function auditLot2Scenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const kit = await openAuditPage(browser, origin, framed, problems);
  const { context, page, settle, setMode, resize, say, contrast } = kit;
  const key = async (...names) => { for (const n of names) { await page.keyboard.press(n); await settle(60); } };
  try {
    const frame = await kit.start();
    const setLang = async (lang) => { await frame.evaluate((l) => GristBI.i18n.setLang(l), lang); await settle(); };
    // Ce qui a le focus, dit par ce qu'on y voit : le bouton « ⋯ » de telle tuile, telle entrée du menu, tel champ.
    const focus = () => frame.evaluate(() => {
      const el = document.activeElement; if (!el || el === document.body) return 'rien';
      const tile = el.closest('.tile');
      return (tile ? tile.dataset.tileId + ' ' : '') + (el.id || Array.from(el.classList).filter((c) => !c.startsWith('gf-')).join('.') || el.tagName.toLowerCase());
    });
    const expectFocus = async (wanted, where) => { const seen = await focus(); if (seen !== wanted) problems.push(where + ' : le focus devait être sur « ' + wanted + ' », il est sur « ' + seen + ' »'); };

    // --- 1. L'en-tête d'une tuile et son menu ------------------------------------------------------------------------------------------------
    const header = (id) => frame.evaluate((tileId) => {
      const tile = document.querySelector('.tile[data-tile-id="' + tileId + '"]');
      const r = tile.querySelector('.tile-header').getBoundingClientRect();
      return {
        height: Math.round(r.height), order: Array.from(document.querySelectorAll('.tile[data-tile-id]')).map((x) => x.dataset.tileId),
        buttons: Array.from(tile.querySelectorAll('.tile-actions button')).filter((b) => b.getClientRects().length).map((b) => { const x = b.getBoundingClientRect(); return { cls: b.className.split(' ').find((c) => c.startsWith('tile-')), w: x.width, h: x.height, aria: b.getAttribute('aria-label') || '', title: b.title }; }),
      };
    }, id);
    const menu = () => frame.evaluate(() => {
      const el = document.getElementById('tile-menu'); const r = el.getBoundingClientRect();
      return {
        open: !el.hidden && r.width > 0, name: el.getAttribute('aria-label') || '', inside: r.top >= 0 && r.left >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, top: Math.round(r.top), bottom: Math.round(r.bottom),
        items: Array.from(el.querySelectorAll('[role="menuitem"]')).filter((b) => b.getClientRects().length).map((b) => ({ id: b.id.replace('tile-menu-', ''), text: (b.textContent || '').trim(), off: b.getAttribute('aria-disabled') === 'true', title: b.title, h: Math.round(b.getBoundingClientRect().height) })),
      };
    });
    await setMode('read');
    await frame.hover('.tile[data-tile-id="t1"]');
    await settle(250);
    const h1 = await header('t1');
    if (h1.buttons.map((b) => b.cls).join(' ') !== 'tile-zoom tile-comments tile-detail') problems.push(say('Lecture : agrandir, commentaires et détail attendus dans l\'en-tête', h1.buttons.map((b) => b.cls)));
    await setMode('edit');
    const h2 = await header('t1');
    if (h2.buttons.map((b) => b.cls).join(' ') !== 'tile-edit tile-zoom tile-comments tile-more') problems.push(say('Édition : modifier, agrandir, commentaires et « ⋯ » attendus dans l\'en-tête', h2.buttons.map((b) => b.cls)));
    for (const b of h1.buttons.concat(h2.buttons)) {
      if (b.w !== 26 || b.h !== 26) problems.push(say('un bouton d\'en-tête de tuile fait 26 × 26 px', b));
      if (!b.aria || !b.title) problems.push(say('un bouton d\'en-tête de tuile a un nom et une infobulle', b));
    }
    // Sans souris : du bouton « Modifier » au « ⋯ » par Tab, puis Entrée.
    await frame.focus('.tile[data-tile-id="t1"] .tile-edit');
    await key('Tab', 'Tab', 'Tab');
    await expectFocus('t1 tile-more.edit-only', 'trois Tab depuis « Modifier »');
    await key('Enter');
    const m1 = await menu();
    if (!m1.open || !m1.inside) problems.push(say('Entrée sur « ⋯ » : le menu devait s\'ouvrir, entier dans la fenêtre', m1));
    if (m1.items.map((i) => i.text).join(' | ') !== 'Déplacer vers la gauche | Déplacer vers la droite | Voir les données | Supprimer') problems.push(say('les entrées du menu', m1.items.map((i) => i.text)));
    if (!m1.name.includes('Montant par région')) problems.push('le menu devait dire de quelle tuile il parle : « ' + m1.name + ' »');
    if (m1.items.some((i) => i.h < 24)) problems.push(say('une entrée du menu sous 24 px', m1.items));
    if (!m1.items[0].off || m1.items[0].title !== 'Cette tuile ne peut pas aller plus à gauche.' || m1.items[1].off || m1.items[1].title) problems.push(say('la première tuile : « Déplacer vers la gauche » grisé, avec sa raison ; « vers la droite » non', m1.items.slice(0, 2)));
    await expectFocus('tile-menu-right', 'ouverture du menu (la première entrée est grisée)');
    await key('ArrowDown'); await expectFocus('tile-menu-data', 'flèche du bas');
    await key('End'); await expectFocus('tile-menu-remove', 'touche Fin');
    await key('ArrowDown'); await expectFocus('tile-menu-left', 'flèche du bas depuis la dernière entrée');
    await key('Enter');
    const m2 = await menu();
    if (!m2.open || (await header('t1')).order.join() !== 't1,t2') problems.push(say('une entrée grisée : rien ne bouge, le menu reste ouvert', m2.open));
    await contrast('menu d\'une tuile');
    await key('Escape');
    if ((await menu()).open) problems.push('Échap : le menu devait se fermer');
    await expectFocus('t1 tile-more.edit-only', 'menu refermé par Échap');
    // Déplacer : la tuile change de place, le focus la suit.
    await key('Enter', 'Enter');
    await settle();
    if ((await header('t1')).order.join() !== 't2,t1') problems.push('« Déplacer vers la droite » au clavier : t2 puis t1 attendus, vu ' + (await header('t1')).order.join());
    await expectFocus('t1 tile-more.edit-only', 'après un déplacement');
    await key('Enter');
    const m3 = await menu();
    if (m3.items[0].off || !m3.items[1].off || m3.items[1].title !== 'Cette tuile ne peut pas aller plus à droite.') problems.push(say('la dernière tuile : « vers la droite » grisé avec sa raison, « vers la gauche » non', m3.items.slice(0, 2)));
    await key('Enter');
    await settle();
    if ((await header('t1')).order.join() !== 't1,t2') problems.push('« Déplacer vers la gauche » au clavier devait remettre la tuile à sa place');
    // Voir les données : la fenêtre s'ouvre, Échap la ferme et rend le focus au « ⋯ ».
    await key('Enter', 'ArrowDown', 'Enter');
    await settle();
    const detail = await frame.evaluate(() => ({ open: !document.getElementById('detail-modal').hidden, menu: !document.getElementById('tile-menu').hidden, inside: document.getElementById('detail-modal').contains(document.activeElement) }));
    if (!detail.open || detail.menu || !detail.inside) problems.push(say('« Voir les données » : la fenêtre ouverte, le menu fermé, le focus dedans', detail));
    await key('Escape');
    if (!(await frame.evaluate(() => document.getElementById('detail-modal').hidden))) problems.push('Échap devait fermer la fenêtre des données');
    await expectFocus('t1 tile-more.edit-only', 'fenêtre des données refermée');
    // Le menu d'une tuile collée au bas de la fenêtre s'ouvre au-dessus : jamais coupé.
    await frame.evaluate(() => { const more = document.querySelector('.tile[data-tile-id="t1"] .tile-more'); document.body.style.paddingTop = '240px'; document.body.style.minHeight = '1200px'; window.scrollTo(0, 0); window.scrollBy(0, more.getBoundingClientRect().bottom - window.innerHeight + 12); });
    await settle(200);
    await frame.click('.tile[data-tile-id="t1"] .tile-more');
    await settle(200);
    const low = await menu();
    const moreTop = await frame.evaluate(() => Math.round(document.querySelector('.tile[data-tile-id="t1"] .tile-more').getBoundingClientRect().top));
    if (!low.open || !low.inside || low.bottom > moreTop) problems.push(say('« ⋯ » au bas de la fenêtre : le menu devait s\'ouvrir au-dessus, entier', { low, moreTop }));
    await key('Escape');
    await frame.evaluate(() => { document.body.style.paddingTop = ''; document.body.style.minHeight = ''; window.scrollTo(0, 0); });
    await setLang('en');
    await frame.click('.tile[data-tile-id="t2"] .tile-more');
    const mEn = await menu();
    if (mEn.items.map((i) => i.text).join(' | ') !== 'Move left | Move right | View the data | Delete' || !mEn.name.startsWith('More actions')) problems.push(say('le menu en anglais', mEn));
    await key('Escape');
    await setLang('fr');
    // Supprimer (la dernière entrée) : le focus va à la tuile qui reste, puis au bouton « Ajouter » quand il n'y en a plus.
    // La question d'abord : « Annuler » a le focus (un Entrée distrait ne supprime rien), Tab va à « Supprimer ».
    const question = () => frame.evaluate(() => {
      const box = document.getElementById('pp-dialog-modal');
      const shown = !!box && getComputedStyle(box).display !== 'none';
      return { shown, text: shown ? box.textContent.replace(/\s+/g, ' ').trim() : '', focus: (document.activeElement.textContent || '').trim() };
    });
    const askRemove = async (id) => {
      await frame.focus('.tile[data-tile-id="' + id + '"] .tile-more');
      await key('Enter', 'End', 'Enter');
      for (let i = 0; i < 30 && !(await question()).shown; i += 1) await settle(100);
      const q = await question();
      const title = await frame.evaluate((tileId) => document.querySelector('.tile[data-tile-id="' + tileId + '"] .tile-title').textContent.trim(), id);
      if (!q.shown || !q.text.includes('Supprimer la tuile « ' + title + ' » ? Ses réglages seront perdus. Vos données ne changent pas.') || q.focus !== 'Annuler') problems.push(say('supprimer ' + id + ' : la question et « Annuler » en premier', { q, title }));
    };
    const remove = async (id) => { await askRemove(id); await key('Tab', 'Enter'); await settle(); if ((await question()).shown) problems.push('supprimer ' + id + ' : la question est restée ouverte'); };
    await askRemove('t1');
    await contrast('question avant de supprimer');
    // Kit 0.55.0 (consigne 051) : le bouton d'une action qui détruit n'est jamais en bleu plein (liseré et texte de danger) ; « Annuler » garde le style neutre.
    const dangerLook = await frame.evaluate(() => {
      const box = document.getElementById('pp-dialog-modal');
      const ok = [...box.querySelectorAll('.pp-modal-actions button')].find((b) => !b.hidden && b.textContent.trim() === 'Supprimer');
      if (!ok) return null;
      const style = getComputedStyle(ok); const probe = document.createElement('i'); document.body.append(probe);
      const colorOf = (token) => { probe.style.color = 'var(' + token + ')'; return getComputedStyle(probe).color; };
      const out = { danger: ok.classList.contains('pp-modal-confirm-danger'), primary: ok.classList.contains('pp-modal-primary'), color: style.color, border: style.borderTopColor, wantText: colorOf('--danger-ink'), wantBorder: colorOf('--danger'), fill: colorOf('--accent-solid'), bg: style.backgroundColor, bgImage: style.backgroundImage };
      probe.remove();
      return out;
    });
    if (!dangerLook || !dangerLook.danger || dangerLook.primary || dangerLook.color !== dangerLook.wantText || dangerLook.border !== dangerLook.wantBorder || dangerLook.bg === dangerLook.fill || /gradient/.test(dangerLook.bgImage)) problems.push(say('supprimer t1 : le bouton « Supprimer » doit avoir le rendu danger du kit, jamais le bleu plein', dangerLook));
    await key('Enter');
    await settle();
    if ((await question()).shown || (await header('t1')).order.join() !== 't1,t2') problems.push('supprimer puis « Annuler » : la question fermée et les deux tuiles gardées');
    await expectFocus('t1 tile-more.edit-only', 'suppression annulée');
    const kept = await frame.evaluate(() => JSON.parse(JSON.stringify(GristBI.store.getState().tiles)));
    await remove('t1');
    if ((await header('t2')).order.join() !== 't2') problems.push('« Supprimer » au clavier : il ne devait rester que t2');
    await expectFocus('t2 tile-more.edit-only', 'une tuile supprimée');
    await remove('t2');
    await expectFocus('add-tile-open', 'dernière tuile supprimée');
    await frame.evaluate((tiles) => { tiles.forEach((tile) => GristBI.store.addTile(tile)); }, kept);
    await settle();
    verified.push('en-tête d\'une tuile : 3 boutons de 26 px en Lecture, 4 en Édition ; menu « ⋯ » au clavier (ouvrir, flèches, déplacer dans les deux sens, données, supprimer), focus jamais perdu, entrée grisée avec sa raison, ouvert au-dessus en bas de fenêtre, fr et en');

    // --- 2. Les fenêtres ----------------------------------------------------------------------------------------------------------------------
    const win = (id) => frame.evaluate((modalId) => {
      const modal = document.getElementById(modalId); const box = modal.querySelector('.settings-modal-content'); const cross = box.querySelector('.settings-close');
      const r = box.getBoundingClientRect(); const c = cross.getBoundingClientRect();
      const mid = document.elementFromPoint((c.left + c.right) / 2, (c.top + c.bottom) / 2);
      return {
        open: !modal.hidden, width: Math.round(r.width), top: Math.round(r.top), bottom: Math.round(r.bottom), scrolls: box.scrollHeight > box.clientHeight + 1,
        cross: { w: c.width, h: c.height, seen: !!mid && cross.contains(mid) }, inside: box.contains(document.activeElement), note: (box.querySelector('.window-note').textContent || '').trim(),
        noteSeen: box.querySelector('.window-note').getClientRects().length > 0, h: window.innerHeight,
      };
    }, id);
    const data = async (button) => { await frame.click('#data-pill'); await frame.waitForSelector(button, { state: 'visible', timeout: 5000 }); await frame.click(button); await settle(); };
    const WINDOWS = [
      { id: 'settings-modal', name: 'Réglages', width: 668, open: () => frame.click('#open-settings'), back: 'open-settings' },
      { id: 'comments-modal', name: 'Commentaires', width: 480, open: () => frame.click('.tile[data-tile-id="t1"] .tile-comments'), back: 't1 tile-comments' },
      { id: 'keywords-modal', name: 'Mots-clés', width: 480, open: () => data('#open-keywords'), back: 'data-pill' },
      { id: 'pbix-import-modal', name: 'Import', width: 480, open: () => data('#open-pbix-import'), back: 'data-pill' },
    ];
    for (const w of WINDOWS) {
      await w.open();
      await settle();
      const a = await win(w.id);
      if (!a.open || !a.inside) problems.push(say(w.name + ' : la fenêtre ouverte, le focus dedans', a));
      if (a.width !== w.width) problems.push(w.name + ' : ' + a.width + ' px de large, attendu ' + w.width);
      if (a.top < 0 || a.bottom > a.h) problems.push(say(w.name + ' : la fenêtre devait tenir dans la page', a));
      if (a.cross.w !== 26 || a.cross.h !== 26) problems.push(say(w.name + ' : la croix fait 26 × 26 px', a.cross));
      // En bas du contenu, la croix se voit et se clique toujours.
      await frame.evaluate((id) => { const box = document.querySelector('#' + id + ' .settings-modal-content'); box.scrollTop = box.scrollHeight; }, w.id);
      await settle(120);
      if (!(await win(w.id)).cross.seen) problems.push(w.name + ' : contenu défilé jusqu\'en bas, la croix n\'est plus visible');
      if (w.id === 'settings-modal') await unfoldAllSettings(frame);
      await contrast('fenêtre ' + w.name);
      // Tab fait le tour de la fenêtre sans jamais en sortir, dans les deux sens.
      const seen = new Set();
      for (let i = 0; i < 40; i += 1) { await page.keyboard.press(i < 32 ? 'Tab' : 'Shift+Tab'); seen.add(await focus()); if (!(await win(w.id)).inside) { problems.push(w.name + ' : Tab est sorti de la fenêtre (« ' + await focus() + ' »)'); break; } }
      if (seen.size < 3) problems.push(w.name + ' : Tab n\'atteint que ' + seen.size + ' élément(s)');
      await key('Escape');
      if ((await win(w.id)).open) problems.push(w.name + ' : Échap devait la fermer');
      await expectFocus(w.back, w.name + ' refermée par Échap');
      await w.open();
      await settle(200);
      await frame.click('#' + w.id, { position: { x: 6, y: 200 } });
      await settle(200);
      if ((await win(w.id)).open) problems.push(w.name + ' : un clic à côté devait la fermer');
    }
    // Dans une grande fenêtre, trois largeurs et pas une de plus : un choix (480), des données (720), les Réglages (960).
    await resize(1200, 700);
    const widths = {};
    for (const w of WINDOWS) { await w.open(); await settle(200); widths[w.name] = (await win(w.id)).width; await key('Escape'); }
    await frame.click('.tile[data-tile-id="t1"] .tile-more');
    await frame.click('#tile-menu-data');
    await settle(200);
    widths.Données = (await win('detail-modal')).width;
    await key('Escape');
    if (JSON.stringify(widths) !== JSON.stringify({ Réglages: 960, Commentaires: 480, 'Mots-clés': 480, Import: 480, Données: 720 })) problems.push(say('à 1 200 px, trois largeurs de fenêtre : 480, 720 et 960', widths));
    await resize(AUDIT_W, AUDIT_H);
    // Un commentaire commencé : Échap et un clic à côté gardent la fenêtre, la phrase le dit ; la croix ferme.
    await frame.click('.tile[data-tile-id="t1"] .tile-comments');
    await settle();
    await frame.click('#comment-text');
    await page.keyboard.type('Les ventes du Nord');
    for (const [how, act] of [['Échap', () => key('Escape')], ['un clic à côté', () => frame.click('#comments-modal', { position: { x: 6, y: 200 } })]]) {
      await act();
      await settle(200);
      const k = await win('comments-modal');
      if (!k.open || !k.noteSeen || k.note !== 'Ce commentaire n’est pas encore ajouté. La croix ferme sans le garder.') problems.push(say('un commentaire commencé, ' + how + ' : la fenêtre devait rester et le dire', k));
      await expectFocus('comment-text', 'un commentaire commencé, ' + how);
    }
    await contrast('commentaire commencé');
    await page.keyboard.type(' !');
    if ((await win('comments-modal')).note) problems.push('la phrase devait partir dès qu\'on reprend la frappe');
    if ((await frame.evaluate(() => document.getElementById('comment-text').value)) !== 'Les ventes du Nord !') problems.push('le commentaire commencé n\'a pas été gardé');
    await frame.click('#comments-close');
    if ((await win('comments-modal')).open) problems.push('la croix devait fermer la fenêtre des commentaires');
    // Un fichier lu mais pas importé, puis une fenêtre du kit par-dessus : Échap ferme la SIENNE d'abord.
    await data('#open-pbix-import');
    await frame.setInputFiles('#csv-import-file', { name: 'ventes.csv', mimeType: 'text/csv', buffer: Buffer.from('Region,Montant\nNord,12\nSud,30\n') });
    await frame.waitForSelector('#csv-import-preview', { state: 'visible', timeout: 5000 });
    await key('Escape');
    const im = await win('pbix-import-modal');
    if (!im.open || im.note !== 'Ce fichier n’est pas encore importé. La croix ferme sans l’importer.') problems.push(say('un fichier lu, Échap : la fenêtre devait rester et le dire', im));
    await expectFocus('csv-import-table-name', 'un fichier lu, Échap');
    await frame.fill('#csv-import-table-name', '');
    await frame.click('#csv-import-create');
    const kitShown = () => frame.evaluate(() => Array.from(document.querySelectorAll('.pp-modal')).some((el) => getComputedStyle(el).display !== 'none'));
    for (let i = 0; i < 30 && !(await kitShown()); i += 1) await settle(100);
    if (!(await kitShown())) problems.push('un nom de table vide devait ouvrir un message');
    await key('Escape');
    await settle(200);
    if (await kitShown()) problems.push('Échap devait fermer le message');
    const after = await win('pbix-import-modal');
    if (!after.open || after.note) problems.push(say('Échap sur le message : la fenêtre du dessous ne devait rien recevoir', after));
    await frame.click('#pbix-import-close');
    if ((await win('pbix-import-modal')).open) problems.push('la croix devait fermer la fenêtre d\'import');
    verified.push('fenêtres : ' + WINDOWS.map((w) => w.name + ' ' + w.width + ' px').join(', ') + ' (à 1 200 px : 480, 720 et 960), croix de 26 px visible en bas du contenu, Tab reste dedans, Échap et un clic à côté ferment, focus rendu ; un commentaire commencé et un fichier lu gardent la fenêtre et le disent ; Échap ferme d\'abord le message du dessus');

    // --- 3. Les zones de clic ------------------------------------------------------------------------------------------------------------------
    const zones = (where) => frame.evaluate(() => {
      const seen = (el) => { const cs = getComputedStyle(el); return el.getClientRects().length && cs.visibility !== 'hidden' && cs.display !== 'none'; };
      const small = [];
      let count = 0;
      document.querySelectorAll('button, a[href], select, summary, input:not([type=hidden]), textarea, [role=button], [role=option], [role=tab], [role=menuitem], [role=radio]').forEach((el) => {
        if (el.matches('.gantt-row')) return; // une ligne du planning est une marque de donnée, comme une barre
        const box = /^(checkbox|radio)$/.test(el.type) ? (el.closest('label') || document.querySelector('label[for="' + el.id + '"]') || el) : el;
        if (!seen(box)) return;
        const r = box.getBoundingClientRect();
        count += 1;
        if (r.width < 23.9 || r.height < 23.9) small.push((el.id || String(el.className).split(' ')[0] || el.tagName) + ' ' + r.width.toFixed(1) + ' × ' + r.height.toFixed(1));
      });
      return { count, small: Array.from(new Set(small)) };
    }).then((z) => {
      if (z.small.length) problems.push(where + ' : ' + z.small.length + ' zone(s) de clic sous 24 px : ' + z.small.slice(0, 6).join(', '));
      if (z.count < 5) problems.push(where + ' : seulement ' + z.count + ' zones mesurées');
      return z.count;
    });
    await frame.evaluate(() => {
      const s = GristBI.store;
      s.addTile({ id: 't3', type: 'table', title: 'Table', columns: ['Region', 'Montant'] });
      s.addTile({ id: 't4', type: 'progress', title: 'Progression', dimension: 'Region', measure: 'Montant', aggFn: 'sum', target: 3000 });
      s.addTile({ id: 't5', type: 'line', title: 'Mois', dimension: 'Region', drillDimensions: ['Produit'], measure: 'Montant', aggFn: 'sum' });
      s.toggleFilter('Region', 'Nord', 't1'); s.setAdvancedFilter('Quantite', { type: 'range', min: 1, max: 1000 }); s.saveBookmark('bm_zones', 'Nord récent');
    });
    await settle(500);
    let measured = 0;
    for (const mode of ['read', 'edit']) { await setMode(mode); measured += await zones('rapport, ' + (mode === 'read' ? 'Lecture' : 'Édition')); }
    for (const toggle of ['filter-toggle', 'views-toggle', 'export-toggle', 'data-pill']) {
      if (!(await frame.evaluate((id) => { const b = document.getElementById(id); return !!b && b.getClientRects().length > 0; }, toggle))) { problems.push('le bouton « ' + toggle + ' » n\'est pas dans la barre'); continue; }
      await frame.click('#' + toggle);
      await settle(200);
      measured += await zones('menu « ' + toggle + ' »');
      if (toggle === 'filter-toggle') { await frame.click('#filter-column-list button'); await settle(200); measured += await zones('menu Filtre, réglage'); }
      await key('Escape');
      await frame.evaluate(() => GristBI.appbar.closePopovers());
    }
    for (const w of WINDOWS) { await w.open(); await settle(200); measured += await zones('fenêtre ' + w.name); await key('Escape'); }
    await frame.evaluate(() => { window.scrollTo(0, 0); });
    await frame.click('#add-tile-open');
    await settle(700);
    measured += await zones('panneau, « Choisir »');
    for (const type of ['bar', 'table', 'kpi', 'radar']) {
      await frame.evaluate((x) => { GristBI.openTilePanel({ step: 'configure', type: x }); document.querySelectorAll('#tile-panel details').forEach((d) => { d.open = true; }); }, type);
      await settle(250);
      measured += await zones('panneau, « Régler » (' + type + ')');
    }
    verified.push('zones de clic : ' + measured + ' mesurées sur 16 écrans, aucune sous 24 px');
    verified.push('contraste 4,5:1 en clair et en sombre (menu, fenêtres, phrase)');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e && e.message || e).split('\n')[0]);
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * Consigne GFS 047 (kit 0.52.0), à 700 × 400, au vrai clic : les composants communs sont VRAIMENT ceux du kit et le bleu plein est unique.
 *  - UN seul bouton à fond bleu plein par couche de l'écran (la page, ou le menu / la fenêtre ouverts par-dessus), en clair et en sombre ;
 *  - un bouton plein, une grande action de fenêtre, un onglet, un titre de section et un bouton d'en-tête de tuile ont les MESURES d'un élément neuf du kit
 *    (fond, couleur, arrondi, police, hauteur) : aucune feuille du widget ne les redessine ;
 *  - un élément grisé porte `.gf-greyed` + `aria-disabled` (jamais `disabled`) et se lit à 4,5:1 (`auditContrastInPage`).
 * `TEST_BROWSER_ONLY=composants` le joue seul (jamais pour fusionner).
 */
async function composantsScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const kit = await openAuditPage(browser, origin, framed, problems);
  const { context, page, settle, setMode, say, contrast } = kit;
  try {
    const frame = await kit.start();
    const key = async (name) => { await page.keyboard.press(name); await settle(250); };
    const fills = (layer) => frame.evaluate((sel) => {
      const root = sel ? document.querySelector(sel) : document.body;
      const shown = (el) => { for (let e = el; e; e = e.parentElement) { const cs = getComputedStyle(e); if (e.hidden || cs.display === 'none' || cs.visibility === 'hidden') return false; } const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
      const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/) || c.match(/color\(srgb ([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); const k = /color\(/.test(c) ? 255 : 1; return { r: p[0] * k, g: p[1] * k, b: p[2] * k, a: p.length > 3 ? p[3] : 1 }; };
      const out = [];
      if (!root) return ['(couche absente)'];
      root.querySelectorAll('button, a, [role="button"], summary, .bar-count').forEach((el) => {
        if (!shown(el)) return;
        const c = parse(getComputedStyle(el).backgroundColor);
        if (c && c.a >= 0.95 && c.b - c.r > 60 && c.b > 120) out.push(el.id || (el.className || el.tagName).toString().split(' ').slice(0, 3).join('.'));
      });
      return out;
    }, layer || '');
    // Un seul bleu plein par couche, dans les deux thèmes ; `expect` = les identifiants attendus.
    const oneFill = async (where, layer, expect) => {
      for (const theme of ['clair', 'sombre']) {
        await frame.evaluate((dark) => { if (dark) document.documentElement.setAttribute('data-theme', 'dark'); else document.documentElement.removeAttribute('data-theme'); }, theme === 'sombre');
        await settle(200);
        const got = await fills(layer);
        if (got.length > 1 || got.join() !== expect.join()) problems.push(say(where + ' (' + theme + ') : bleu plein attendu ' + JSON.stringify(expect) + ', vu', got));
      }
      await frame.evaluate(() => { document.documentElement.removeAttribute('data-theme'); });
      await settle(150);
    };

    const play = async (lang) => {
    await frame.evaluate((l) => { GristBI.i18n.setLang(l); }, lang);
    await settle(300);
    // --- 1. Les pages, sans rien d'ouvert -----------------------------------------------------------------------------------------------------
    await setMode('read');
    await frame.evaluate(() => { GristBI.store.setCurrentPage('p_ventes'); window.scrollTo(0, 0); });
    await settle(400);
    await oneFill('Lecture, tableau de bord', '', []);
    await contrast('Lecture, tableau de bord');
    await frame.evaluate(() => { GristBI.store.setCurrentPage('p_analyse'); window.scrollTo(0, 0); });
    await settle(450);
    await oneFill('Lecture, onglet vide', '', ['empty-state-add']);
    await contrast('Lecture, onglet vide');
    await frame.evaluate(() => { GristBI.store.setCurrentPage('p_ventes'); window.scrollTo(0, 0); });
    await setMode('edit');
    await settle(400);
    await oneFill('Édition, tableau de bord', '', ['add-tile-open']);
    await contrast('Édition, tableau de bord');
    await frame.evaluate(() => { GristBI.store.setCurrentPage('p_analyse'); window.scrollTo(0, 0); });
    await settle(700);
    await oneFill('Édition, onglet vide et ses suggestions', '', ['welcome-add-all']);
    await contrast('Édition, onglet vide');
    if (lang === 'fr') verified.push('un seul bleu plein sur la page (Lecture : l\'action de l\'onglet vide ; Édition : « Ajouter » de la barre, puis « Ajouter ces tuiles » quand l\'accueil est là), en clair et en sombre');

    // --- 2. Le panneau d'ajout, au vrai clic ----------------------------------------------------------------------------------------------------
    await frame.evaluate(() => { GristBI.store.setCurrentPage('p_ventes'); window.scrollTo(0, 0); });
    await settle(400);
    await frame.click('#add-tile-open');
    await frame.waitForSelector('#tile-panel:not([hidden]) #tile-type-grid .type-card', { timeout: 8000 });
    await settle(500);
    await oneFill('panneau d\'ajout, étape « Choisir »', '', []);
    await frame.evaluate(() => { GristBI.closeTilePanel(false); GristBI.openTilePanel({ type: 'bar' }); });
    await settle(700);
    await oneFill('panneau d\'ajout, étape « Régler »', '', ['submit-tile']);
    await contrast('panneau d\'ajout, étape « Régler »');
    await frame.evaluate(() => { GristBI.closeTilePanel(false); });
    await settle(400);
    if (lang === 'fr') verified.push('panneau d\'ajout : aucun bleu à l\'étape « Choisir », UN seul (« Ajouter la tuile ») à l\'étape « Régler », « Ajouter » de la barre en teinte douce');

    // --- 3. Un menu et des fenêtres : une couche chacun -------------------------------------------------------------------------------------------
    await frame.click('#filter-toggle');
    await frame.waitForSelector('#filter-column-list .filter-column-item', { state: 'visible', timeout: 8000 });
    await frame.click('#filter-column-list .filter-column-item');
    await frame.waitForSelector('#apply-advanced-filter', { state: 'visible', timeout: 8000 });
    await settle(300);
    await oneFill('menu Filtre, étape 2', '#filter-popover', ['apply-advanced-filter']);
    await key('Escape');
    const WINDOWS = [
      { id: 'settings-modal', name: 'Réglages', fills: [], open: () => frame.click('#open-settings') },
      { id: 'comments-modal', name: 'Commentaires', fills: ['gf-btn.gf-btn-lg.gf-btn-primary'], open: () => frame.click('.tile[data-tile-id="t1"] .tile-comments') },
      { id: 'keywords-modal', name: 'Mots-clés', fills: [], open: async () => { await frame.click('#data-pill'); await frame.waitForSelector('#open-keywords', { state: 'visible', timeout: 5000 }); await frame.click('#open-keywords'); } },
      { id: 'pbix-import-modal', name: 'Import', fills: null, open: async () => { await frame.click('#data-pill'); await frame.waitForSelector('#open-pbix-import', { state: 'visible', timeout: 5000 }); await frame.click('#open-pbix-import'); } },
    ];
    for (const w of WINDOWS) {
      await w.open();
      await frame.waitForFunction((id) => !document.getElementById(id).hidden, w.id, { timeout: 5000 });
      await settle(300);
      const got = await fills('#' + w.id);
      if (got.length > 1) problems.push(say(w.name + ' : plus d\'un bleu plein dans la fenêtre', got));
      if (w.fills && got.join() !== w.fills.join()) problems.push(say(w.name + ' : bleu plein attendu ' + JSON.stringify(w.fills) + ', vu', got));
      if (!w.fills && got.some((id) => !/pbix-import|csv-import/.test(id))) problems.push(say(w.name + ' : un bleu plein qui n\'est pas l\'action de l\'import', got));
      // Une action de fenêtre est la grande taille du kit ; la croix est un bouton discret.
      const sizes = await frame.evaluate((id) => Array.from(document.querySelectorAll('#' + id + ' .gf-btn-primary')).filter((b) => b.getBoundingClientRect().width > 0).map((b) => Math.round(b.getBoundingClientRect().height)), w.id);
      if (sizes.some((h) => h < 30)) problems.push(say(w.name + ' : l\'action de la fenêtre devait être un grand bouton du kit (30 px au moins)', sizes));
      await contrast('fenêtre ' + w.name);
      await key('Escape');
    }
    if (lang === 'fr') verified.push('menu Filtre et quatre fenêtres : chacun sa couche, UN seul bleu plein (ou aucun), grandes actions de 30 px au moins, contraste 4,5:1');

    // --- 4. Mesures : un élément du widget = un élément neuf du kit ----------------------------------------------------------------------------
    await frame.evaluate(() => { GristBI.store.setCurrentPage('p_analyse'); window.scrollTo(0, 0); });
    await settle(700);
    const reference = await frame.evaluate(() => {
      const holder = document.createElement('div');
      holder.style.cssText = 'position:absolute;left:-9999px;top:0;';
      holder.innerHTML = '<button id="ref-primary" class="gf-btn gf-btn-primary">x</button><button id="ref-lg" class="gf-btn gf-btn-lg gf-btn-primary">x</button><button id="ref-quiet" class="gf-btn gf-btn-quiet">x</button><h2 id="ref-title" class="gf-section-title">x</h2><div class="gf-tabs"><button id="ref-tab" class="gf-tab">x</button></div>';
      document.body.appendChild(holder);
      const take = (el, props) => { const cs = getComputedStyle(el); const o = {}; props.forEach((p) => { o[p] = cs[p]; }); return o; };
      const BTN = ['backgroundColor', 'color', 'borderRadius', 'fontSize', 'fontWeight', 'height'];
      const out = {
        primary: take(holder.querySelector('#ref-primary'), BTN), lg: take(holder.querySelector('#ref-lg'), BTN), quiet: take(holder.querySelector('#ref-quiet'), BTN),
        title: take(holder.querySelector('#ref-title'), ['fontSize', 'fontWeight', 'textTransform', 'letterSpacing', 'color']),
        tab: take(holder.querySelector('#ref-tab'), ['fontSize', 'fontWeight', 'color', 'paddingLeft', 'paddingRight', 'borderBottomWidth']),
      };
      holder.remove();
      return out;
    });
    const actual = (sel, props) => frame.evaluate(([s, ps]) => { const el = document.querySelector(s); if (!el) return null; const cs = getComputedStyle(el); const o = {}; ps.forEach((p) => { o[p] = cs[p]; }); return o; }, [sel, props]);
    const BTN = ['backgroundColor', 'color', 'borderRadius', 'fontSize', 'fontWeight', 'height'];
    const same = (what, a, b) => { if (!a) { problems.push(what + ' : élément introuvable'); return; } const diff = Object.keys(b).filter((k) => a[k] !== b[k]); if (diff.length) problems.push(say(what + ' : devait avoir les mesures d\'un élément neuf du kit (écart sur ' + diff.join(', ') + ')', diff.map((k) => [k, a[k], b[k]]))); };
    same('bouton plein « Ajouter ces tuiles »', await actual('#welcome-add-all', BTN), reference.primary);
    same('titre de section « Pour commencer »', await actual('#welcome-suggestions-body .welcome-title', ['fontSize', 'fontWeight', 'textTransform', 'letterSpacing', 'color']), reference.title);
    same('un onglet de page (inactif)', await actual('#page-tabs .page-tab:not(.active)', ['fontSize', 'fontWeight', 'color', 'paddingLeft', 'paddingRight', 'borderBottomWidth']), reference.tab);
    await frame.evaluate(() => { GristBI.store.setCurrentPage('p_ventes'); window.scrollTo(0, 0); });
    await settle(500);
    const header = await frame.evaluate(() => Array.from(document.querySelectorAll('.tile[data-tile-id="t1"] .tile-actions .gf-btn')).filter((b) => b.getBoundingClientRect().width > 0).map((b) => Math.round(b.getBoundingClientRect().height)));
    if (header.length !== 4 || header.some((h) => h !== 26)) problems.push(say('en-tête d\'une tuile en Édition : quatre boutons discrets du kit de 26 px de haut', header));
    // Un élément grisé du menu d'une tuile : la classe du kit, `aria-disabled`, jamais `disabled`.
    await frame.click('.tile[data-tile-id="t1"] .tile-more');
    await frame.waitForSelector('#tile-menu', { state: 'visible', timeout: 5000 });
    await settle(250);
    const greyed = await frame.evaluate(() => Array.from(document.querySelectorAll('#tile-menu .gf-greyed')).map((el) => ({ id: el.id, aria: el.getAttribute('aria-disabled'), disabled: el.disabled, title: !!el.getAttribute('title'), cursor: getComputedStyle(el).cursor })));
    if (!greyed.length) problems.push('menu « ⋯ » de la première tuile : « Déplacer à gauche » devait être grisé (classe .gf-greyed)');
    greyed.forEach((g) => { if (g.aria !== 'true' || g.disabled || !g.title) problems.push(say('un élément grisé : aria-disabled="true", jamais disabled, la raison en infobulle', g)); });
    await contrast('menu « ⋯ » d\'une tuile');
    await key('Escape');
    if (lang === 'fr') verified.push('mesures : bouton plein, titre de section, onglet, en-tête de tuile (4 x 26 px) = un élément neuf du kit ; un grisé = .gf-greyed + aria-disabled + infobulle, 4,5:1');
    };
    for (const lang of ['fr', 'en']) {
      const before = problems.length;
      await play(lang);
      for (let i = before; i < problems.length; i++) problems[i] += ' [' + lang + ']';
    }
    verified.push('les deux langues (fr, en) rejouées à l\'identique');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e.message || e).split('\n')[0]);
  }
  await context.close();
  return { problems, verified };
}

/**
 * Audit de l'interface, lot 4 « Les parcours » (23/12/2026), à 700 × 400, vraie souris et vrai clavier :
 *  1. les Réglages : deux groupes, une ligne par réglage qui dit ce qui est choisi, tout sur un écran ; une ligne se déplie au clavier, sa valeur suit le choix ;
 *  2. le menu Données : fermé, il tient sans défiler ; « Relier une autre table » s'ouvre à la demande ; les lignes de menu ont la même hauteur partout ;
 *  3. un nom vide (onglet, vue) rouvre la question avec sa raison, un commentaire vide se dit sous le champ ; « Annuler » est avant le bouton qui fait l'action ;
 *  4. aucun texte écrit par le code ne change au rendu suivant (le bouton de mode, les champs d'une tuile), en français et en anglais ;
 *  5. une ouverture lente s'explique au bout de trois secondes.
 * La question avant de supprimer une tuile (changement 15) se joue avec le menu de la tuile, dans le scénario du lot 2.
 */
async function auditLot4Scenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const kit = await openAuditPage(browser, origin, framed, problems);
  const { context, page, settle, setMode, say, contrast } = kit;
  const key = async (...names) => { for (const n of names) { await page.keyboard.press(n); await settle(60); } };
  const same = (seen, wanted, label) => { if (JSON.stringify(seen) !== JSON.stringify(wanted)) problems.push(label + ' : attendu ' + JSON.stringify(wanted) + ', vu ' + JSON.stringify(seen)); };
  try {
    let frame = await kit.start();
    const setLang = async (lang) => { await frame.evaluate((l) => GristBI.i18n.setLang(l), lang); await settle(); };

    // --- 1. Les Réglages ---------------------------------------------------------------------------------------------------------------------
    const settings = () => frame.evaluate(() => {
      const box = document.querySelector('#settings-modal .settings-modal-content'); const seen = (el) => el.getClientRects().length > 0; const view = box.getBoundingClientRect();
      return {
        groups: Array.from(box.querySelectorAll('.settings-group-title > span')).map((el) => el.textContent.trim()),
        lines: Array.from(box.querySelectorAll('.fold-head, .settings-row')).filter(seen).map((el) => {
          const r = el.getBoundingClientRect(); const value = el.querySelector('.fold-value');
          return { name: (el.querySelector('.fold-title, #settings-lang-title') || el).textContent.trim(), value: value ? value.textContent.trim() : null, h: Math.round(r.height), inside: r.top >= view.top && r.bottom <= Math.min(view.bottom, window.innerHeight) + 1 };
        }),
        open: Array.from(box.querySelectorAll('details')).filter((d) => d.open).map((d) => d.id),
        wide: box.scrollWidth > box.clientWidth + 1,
      };
    });
    const SETTINGS = {
      fr: { groups: ['Pour moi', 'Pour ce document'], lines: [['Apparence de l’interface', 'Automatique, Grist Factory'], ['Langue', null], ['Style des tuiles', 'Standard'], ['Disposition de l’onglet', 'Grille']] },
      en: { groups: ['For me', 'For this document'], lines: [['Interface appearance', 'Automatic, Grist Factory'], ['Language', null], ['Tile style', 'Standard'], ['Tab layout', 'Grid']] },
    };
    for (const lang of ['fr', 'en']) {
      await setLang(lang);
      await frame.click('#open-settings');
      await settle(200);
      const s = await settings();
      same(s.groups, SETTINGS[lang].groups, 'Réglages (' + lang + '), les deux groupes');
      same(s.lines.slice(0, 4).map((l) => [l.name.replace(/'/g, '’'), l.value]), SETTINGS[lang].lines, 'Réglages (' + lang + '), une ligne par réglage et ce qui est choisi');
      if (s.lines.length < 4 || s.lines.some((l) => !l.inside || l.h > 40)) problems.push(say('Réglages (' + lang + ') : toutes les lignes tiennent sur le premier écran, à 40 px au plus', s.lines));
      same(s.open, [], 'Réglages (' + lang + '), rien n\'est déplié à l\'ouverture');
      if (s.wide) problems.push('Réglages (' + lang + ') : la fenêtre défile en largeur');
      await key('Escape');
    }
    await setLang('fr');
    await frame.click('#open-settings');
    await settle(200);
    await contrast('Réglages');
    // Au clavier : Tab jusqu'à « Style des tuiles », Entrée déplie, un vrai clic choisit, la ligne dit le nouveau style.
    let steps = 0;
    while (steps < 12 && !(await frame.evaluate(() => { const el = document.activeElement; return el && el.localName === 'summary' && el.parentElement.id === 'settings-style-section'; }))) { await key('Tab'); steps += 1; }
    if (steps >= 12) problems.push('Réglages : « Style des tuiles » ne s\'atteint pas à la touche Tab');
    await key('Enter');
    same((await settings()).open, ['settings-style-section'], 'Réglages, Entrée déplie la ligne');
    await frame.click('#settings-style-section label:has(input[value="editorial"])');
    await settle(300);
    same((await settings()).lines[2].value, await frame.evaluate(() => GristBI.i18n.t('style.editorial.name')), 'Réglages, la ligne suit le style choisi');
    same(await frame.evaluate(() => GristBI.store.getState().dashStyle), 'editorial', 'Réglages, le style choisi');
    await frame.evaluate(() => GristBI.store.setDashStyle('standard'));
    await key('Escape');
    verified.push('Réglages en deux groupes, sur un écran, dépliés au clavier');

    // --- 2. Le menu Données ------------------------------------------------------------------------------------------------------------------
    await setMode('edit');
    const menu = (id, lines) => frame.evaluate(([popover, selector]) => {
      const el = document.getElementById(popover); const r = el.getBoundingClientRect();
      return { scrolls: el.scrollHeight > el.clientHeight + 1, inside: r.top >= 0 && r.bottom <= window.innerHeight && r.right <= window.innerWidth, h: Math.round(r.height), heights: Array.from(el.querySelectorAll(selector)).filter((x) => x.getClientRects().length).map((x) => Math.round(x.getBoundingClientRect().height)) };
    }, [id, lines]);
    await frame.click('#data-pill');
    await settle(250);
    const closed = await menu('data-popover', '.fold-head, button.menu-item');
    if (closed.scrolls || !closed.inside) problems.push(say('le menu Données tient dans la fenêtre sans défiler', closed));
    if (closed.heights.length !== 3 || closed.heights.some((h) => h < 31 || h > 33)) problems.push(say('le menu Données a trois lignes de 31 à 33 px', closed.heights));
    await contrast('menu Données');
    await frame.click('#blend-bar > summary');
    await settle(250);
    same(await frame.evaluate(() => ['blend-secondary-table', 'blend-primary-column', 'blend-secondary-column'].map((id) => document.getElementById(id).getClientRects().length > 0)), [true, true, true], '« Relier une autre table », un clic montre ses champs');
    if (!(await menu('data-popover', '.fold-head')).inside) problems.push('« Relier une autre table » déplié sort de la fenêtre');
    await frame.click('#blend-bar > summary');
    await key('Escape');
    await setMode('read');
    await frame.click('#data-pill');
    await settle(250);
    same((await menu('data-popover', '.fold-head, button.menu-item')).heights, [], 'en Lecture le menu Données ne montre que la table');
    await key('Escape');
    await setMode('edit');
    verified.push('menu Données sans défilement');

    // --- 3. Un nom vide, un commentaire vide, l'ordre des boutons ------------------------------------------------------------------------------
    const dialog = () => frame.evaluate(() => {
      const el = document.getElementById('pp-dialog-modal'); const open = !!el && getComputedStyle(el).display !== 'none'; const message = document.getElementById('pp-dialog-message');
      return { open, message: open && message && message.getClientRects().length ? message.textContent.trim() : '', focus: document.activeElement ? document.activeElement.id : '' };
    });
    const emptyName = async (what, act, reason, count, name) => {
      const before = await frame.evaluate(count);
      await act();
      await settle(300);
      same(await dialog(), { open: true, message: '', focus: 'pp-dialog-input' }, what + ', la question');
      await frame.fill('#pp-dialog-input', '   ');
      await key('Enter');
      await settle(250);
      same(await dialog(), { open: true, message: reason, focus: 'pp-dialog-input' }, what + ', un nom vide');
      same(await frame.evaluate(count), before, what + ', un nom vide n\'écrit rien');
      await contrast(what + ', un nom vide');
      await frame.fill('#pp-dialog-input', name);
      await key('Enter');
      await settle(300);
      same([(await dialog()).open, await frame.evaluate(count)], [false, before + 1], what + ', un nom écrit ferme la question et crée');
    };
    const tabs = () => GristBI.store.getState().pages.length;
    await emptyName('un nouvel onglet', () => frame.click('#add-page'), 'Le nom est vide : écrivez un nom pour cet onglet.', tabs, 'Prévisions');
    await emptyName('une nouvelle vue', async () => { await frame.click('#views-toggle'); await settle(200); await frame.click('#save-bookmark'); }, 'Le nom est vide : écrivez un nom pour cette vue.', () => GristBI.store.getState().bookmarks.length, 'Nord');
    await frame.click('#add-page');
    await settle(300);
    await key('Escape');
    same([(await dialog()).open, await frame.evaluate(tabs)], [false, 4], 'annuler ne crée rien et ne reproche rien');
    await frame.evaluate(() => GristBI.store.setCurrentPage('p_ventes'));
    await settle(400);

    await frame.click('.tile[data-tile-id="t1"] .tile-comments');
    await settle(300);
    const comment = () => frame.evaluate(() => ({
      shown: ['comment-author-error', 'comment-text-error'].map((id) => { const el = document.getElementById(id); return el.getClientRects().length ? el.textContent.trim() : ''; }),
      invalid: ['comment-author', 'comment-text'].map((id) => document.getElementById(id).getAttribute('aria-invalid') === 'true'), focus: document.activeElement.id, items: document.querySelectorAll('#comments-list > li').length,
    }));
    await frame.fill('#comment-author', '');
    await frame.click('#comment-form [data-i18n="comments.submit"]');
    await settle(200);
    same(await comment(), { shown: ['Écrivez votre nom : il est affiché avec le commentaire.', 'Le commentaire est vide : écrivez-le avant de l’ajouter.'], invalid: [true, true], focus: 'comment-author', items: 0 }, 'un commentaire vide');
    await contrast('un commentaire vide');
    await page.keyboard.type('Anne');
    same((await comment()).shown, ['', 'Le commentaire est vide : écrivez-le avant de l’ajouter.'], 'écrire son nom retire le premier reproche');
    await frame.click('#comment-text');
    await page.keyboard.type('Le Nord monte');
    same((await comment()).shown, ['', ''], 'écrire le commentaire retire le second');
    await frame.click('#comment-form [data-i18n="comments.submit"]');
    await settle(500);
    same((await comment()).items, 1, 'le commentaire complet est ajouté');
    await frame.click('#comments-close');
    await settle(200);

    await frame.click('#filter-toggle');
    await settle(250);
    const columns = await menu('filter-popover', '.filter-column-btn, #filter-column-list button');
    if (!columns.heights.length || columns.heights.some((h) => h < 31 || h > 33)) problems.push(say('les colonnes du menu Filtre sont des lignes de 31 à 33 px', columns.heights));
    await frame.click('#filter-column-list button >> nth=0');
    await settle(250);
    same(await frame.evaluate(() => { const a = document.getElementById('filter-cancel').getBoundingClientRect(); const b = document.getElementById('apply-advanced-filter').getBoundingClientRect(); const box = document.getElementById('filter-popover').getBoundingClientRect(); return [a.width > 0, a.right <= b.left, box.right - b.right < 24]; }), [true, true, true], 'menu Filtre, « Annuler » puis « Ajouter le filtre », à droite');
    await key('Escape');
    verified.push('noms et commentaires vides expliqués, « Annuler » d\'abord');

    // --- 4. Les textes écrits par le code restent en place au rendu suivant ----------------------------------------------------------------------
    for (const lang of ['fr', 'en']) {
      await setLang(lang);
      const moved = await frame.evaluate(async () => {
        const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)); const out = []; let types = 0;
        const read = () => Array.from(document.querySelectorAll('#tile-panel label, #tile-panel legend, #tile-panel button, #tile-panel p, #mode-toggle-label, #data-popover summary')).map((el) => (el.id || el.htmlFor || el.className) + ' | ' + el.textContent.trim());
        const rerender = () => { GristBI.store.toggleFilter('Region', 'Nord', null); };
        GristBI.openTilePanel({ step: 'choose' }); await wait(300);
        for (const type of Array.from(document.querySelectorAll('.type-card:not([aria-disabled="true"])')).map((card) => card.dataset.type)) {
          GristBI.openTilePanel({ step: 'configure', type }); await wait(60);
          const before = read(); rerender(); await wait(30); const after = read(); rerender(); await wait(30); types += 1;
          before.forEach((text, i) => { if (after[i] !== text) out.push(type + ' : ' + text + ' -> ' + after[i]); });
        }
        GristBI.closeTilePanel();
        return { out, types };
      });
      if (moved.types < 20 || moved.out.length) problems.push(say('un rendu ne change aucun texte du panneau (' + lang + ')', { types: moved.types, changés: moved.out.slice(0, 6) }));
      const modeLabel = () => frame.evaluate(() => document.getElementById('mode-toggle-label').textContent.trim());
      const words = [];
      for (const mode of ['read', 'edit']) { await setMode(mode); const first = await modeLabel(); await frame.evaluate(() => GristBI.i18n.applyTranslations()); words.push(first, await modeLabel()); }
      if (words[0] !== words[1] || words[2] !== words[3] || words[0] === words[2]) problems.push(say('le bouton de mode dit le bon mot, et le garde (' + lang + ')', words));
    }
    verified.push('textes stables d\'un rendu à l\'autre, fr et en');

    // --- 5. Une ouverture lente ----------------------------------------------------------------------------------------------------------------
    // Les cinq premières lectures de la liste des tables ne rendent rien : le widget attend et recommence (sa garde contre les listes incomplètes), ~4,5 s.
    await context.addInitScript(() => { window.__gristStubRaceCalls = 5; });
    await page.goto(origin + (framed ? '/__frame.html?w=' + AUDIT_W + '&h=' + AUDIT_H : '/index.html'), { waitUntil: 'load' });
    frame = page.mainFrame();
    if (framed) { await page.waitForSelector('#app'); frame = await (await page.$('#app')).contentFrame(); }
    kit.frame = frame; // `settle` attend dans le cadre d'après le rechargement
    await frame.waitForFunction(() => window.GristBI && GristBI.mainParts && document.getElementById('empty-state-title').textContent.trim(), null, { timeout: 8000 });
    await frame.evaluate(() => {
      GristBI.i18n.setLang('fr'); window.__sentences = [];
      // L'écran de connexion est un écran vide du kit : sa forme courte est le titre, la phrase qui explique est le texte (audit de l'interface, consigne GFS 047).
      // On note chaque phrase VISIBLE dans l'ordre où elle apparaît pour la première fois.
      const els = ['empty-state-title', 'empty-state-status'].map((id) => document.getElementById(id));
      const note = () => els.forEach((el) => { const text = el.getClientRects().length ? el.textContent.trim() : ''; if (text && !window.__sentences.includes(text)) window.__sentences.push(text); });
      note(); els.forEach((el) => new MutationObserver(note).observe(el, { childList: true, characterData: true, subtree: true, attributes: true }));
    });
    await frame.waitForFunction(() => GristBI.mainParts.S.dashboardReady, null, { timeout: 20000 });
    await settle(300);
    const sentences = (await frame.evaluate(() => window.__sentences)).filter(Boolean);
    same(sentences, await frame.evaluate(() => ['status.connecting', 'status.connecting.slow'].map((k) => GristBI.i18n.t(k))), 'une ouverture lente : « Connexion… », puis ce qui se passe');
    same(await frame.evaluate(() => document.getElementById('empty-state-status').hidden), true, 'une fois connecté la phrase part');
    verified.push('ouverture lente expliquée');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e.message || e).slice(0, 400));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

/**
 * Audit de l'interface, mots courts (23/12/2026, changement 11) : ce que la personne lit à 700 × 400, en français ET en anglais. Les noms des types et des
 * champs tiennent entiers, les champs portent les mots de la liste, aucun écran (texte, infobulle, nom accessible) ne reprend un mot retiré, et la légende
 * d'un calcul dans le temps suit la langue (elle restait en français).
 */
const SHORT_LABELS = {
  fr: {
    bar: ['Regrouper par', 'Valeur', 'Calcul', 'Titre (facultatif)'],
    pivot: ['Lignes', 'Colonnes', 'Valeur', 'Calcul', 'Titre (facultatif)'],
    scatter: ['Regrouper par', 'Valeur X', 'Valeur Y', 'Calcul', 'Taille des bulles (facultatif)', 'Titre (facultatif)'],
    combo: ['Courbe', 'Regrouper par', 'Valeur des barres', 'Calcul des barres', 'Valeur de la courbe (2e axe)', 'Calcul de la courbe', 'Titre (facultatif)'],
  },
  en: {
    bar: ['Group by', 'Value', 'Calculation', 'Title (optional)'],
    pivot: ['Rows', 'Columns', 'Value', 'Calculation', 'Title (optional)'],
    scatter: ['Group by', 'X value', 'Y value', 'Calculation', 'Bubble size (optional)', 'Title (optional)'],
    combo: ['Line', 'Group by', 'Bar value', 'Bar calculation', 'Line value (2nd axis)', 'Line calculation', 'Title (optional)'],
  },
};
const SHORT_LEGENDS = { fr: { yoy: ['Valeur', 'Année d’avant'], ytd: ['Cumul depuis janvier'] }, en: { yoy: ['Value', 'Last year'], ytd: ['Total since January'] } };

async function shortWordsScenario(browser, origin, { framed }) {
  const problems = [];
  const verified = [];
  const kit = await openAuditPage(browser, origin, framed, problems);
  const { context, settle, setMode, say } = kit;
  const same = (seen, wanted, label) => { if (JSON.stringify(seen) !== JSON.stringify(wanted)) problems.push(label + ' : attendu ' + JSON.stringify(wanted) + ', vu ' + JSON.stringify(seen)); };
  try {
    const frame = await kit.start();
    await setMode('edit');
    // Tout ce que la page peut dire, caché compris : une phrase cachée se montrera un jour. Les textes gardés exprès (disposition « Rapport »…) sont retirés des phrases avant la recherche.
    const spoken = (lang) => frame.evaluate(([keys]) => {
      const kept = keys.map((k) => GristBI.i18n.t(k));
      const texts = [];
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      while (walk.nextNode()) { const parent = walk.currentNode.parentElement; if (parent && !/^(SCRIPT|STYLE)$/.test(parent.tagName)) texts.push(walk.currentNode.nodeValue); }
      document.querySelectorAll('body *').forEach((el) => ['title', 'aria-label', 'placeholder', 'alt'].forEach((name) => { if (el.hasAttribute(name)) texts.push(el.getAttribute(name)); }));
      return { texts: Array.from(new Set(texts.map((x) => x.replace(/\s+/g, ' ').trim()).filter(Boolean))), kept };
    }, [Object.keys(KEPT)]).then((heard) => ({ total: heard.texts.length, found: heard.texts.filter((x) => retiredIn(heard.kept.reduce((left, one) => left.split(one).join('…'), x), lang)) }));
    const listen = async (lang, where) => {
      const heard = await spoken(lang);
      if (heard.total < 200) problems.push(where + ' (' + lang + ') : trop peu de textes lus (' + heard.total + ')');
      if (heard.found.length) problems.push(say(where + ' (' + lang + ') : mots retirés', heard.found.slice(0, 6)));
    };

    for (const lang of ['fr', 'en']) {
      await frame.evaluate((l) => GristBI.i18n.setLang(l), lang);
      await settle();
      await listen(lang, 'tableau de bord');

      // --- Les types : tous entiers -----------------------------------------------------------------------------------------------------------
      await frame.click('#add-tile-open');
      await frame.waitForFunction(() => document.querySelectorAll('#tile-type-grid .type-card').length > 0, null, { timeout: 8000 });
      const cut = await frame.evaluate(() => {
        const names = Array.from(document.querySelectorAll('#tile-type-grid .type-card-name'));
        return { count: names.length, cut: names.filter((n) => n.scrollWidth > n.clientWidth + 1 || n.getBoundingClientRect().height > 22).map((n) => n.textContent.trim()) };
      });
      if (cut.count !== 23) problems.push(lang + ' : 23 types attendus, ' + cut.count + ' vus');
      same(cut.cut, [], lang + ', noms de type coupés');
      await listen(lang, 'choix du type');

      // --- Les champs : les mots de la liste, entiers ------------------------------------------------------------------------------------------
      for (const type of Object.keys(SHORT_LABELS[lang])) {
        await frame.evaluate((x) => GristBI.openTilePanel({ step: 'configure', type: x }), type);
        await settle(250);
        const labels = await frame.evaluate(() => {
          const advanced = document.getElementById('tile-advanced');
          const seen = Array.from(document.querySelectorAll('#add-tile-form .field > label')).filter((el) => el.getClientRects().length && !(advanced && advanced.contains(el)));
          return { names: seen.map((el) => (el.querySelector('span') || el).textContent.replace(/\s+/g, ' ').trim()), cut: seen.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent.trim()) };
        });
        same(labels.names, SHORT_LABELS[lang][type], lang + ', champs de « ' + type + ' »');
        same(labels.cut, [], lang + ', ' + type + ', libellés coupés');
        await listen(lang, 'réglage de « ' + type + ' »');
      }
      await frame.evaluate(() => GristBI.closeTilePanel(false));
      await settle(200);
    }
    verified.push('types et champs entiers, mots de la liste, aucun mot retiré, fr et en');

    // --- La légende d'un calcul dans le temps -----------------------------------------------------------------------------------------------------
    await frame.evaluate(() => {
      const { store } = GristBI;
      const months = { Janvier: '01', 'Février': '02', Mars: '03' };
      store.setRows(store.getState().rows.map((row, i) => ({ ...row, Jour: (2024 + (i % 2)) + '-' + months[row.Mois] + '-05' })));
      ['yoy', 'ytd'].forEach((mode) => store.addTile({ id: 'time_' + mode, type: 'bar', title: 'Montant ' + mode, measure: 'Montant', aggFn: 'sum', measureMode: mode, dateColumn: 'Jour' }));
    });
    const drawn = () => frame.evaluate(() => Object.fromEntries(['yoy', 'ytd'].map((mode) => {
      const instance = echarts.getInstanceByDom(document.querySelector('[data-tile-id="time_' + mode + '"] .tile-chart'));
      const option = (instance && instance.getOption()) || {};
      return [mode, (option.series || []).map((s) => s.name)];
    })));
    for (const lang of ['en', 'fr']) {
      await frame.evaluate((l) => GristBI.i18n.setLang(l), lang);
      const limit = Date.now() + 25000;
      while (Date.now() < limit && JSON.stringify(await drawn()) !== JSON.stringify(SHORT_LEGENDS[lang])) await settle(300);
      same(await drawn(), SHORT_LEGENDS[lang], lang + ', légende d\'un calcul dans le temps');
    }
    verified.push('légende d\'un calcul dans le temps dans la langue choisie');
  } catch (e) {
    problems.push('exception du scénario : ' + String(e.message || e).split('\n')[0].slice(0, 300));
  } finally {
    await context.close();
  }
  return { problems, verified };
}

(async () => {
  const server = await startServer();
  const origin = 'http://127.0.0.1:' + server.address().port;
  let browser;
  try {
    browser = await chromium.launch({ args: ['--no-sandbox'] });
  } catch (e) {
    console.error('Chromium introuvable : ' + e.message.split('\n')[0]);
    server.close();
    process.exit(2);
  }
  let failed = false;
  const report = (label, result, options) => {
    if (result.problems.length) {
      failed = true;
      console.error('ÉCHEC : ' + label);
      for (const p of [...new Set(result.problems)]) console.error('   - ' + p);
    } else {
      console.log('OK : ' + label + ' : ' + result.verified.join(', ') + (options && options.violations ? ' ; ' + options.violations + ' ; 0 requête hors site' : ' ; 0 erreur, 0 violation, 0 requête hors site'));
      const notes = [...new Set(result.notes || [])];
      if (notes.length) console.log('   remarque (pas un défaut) : ' + notes.join(' ; '));
    }
  };
  // Le tri des requêtes échouées sait-il encore voir une vraie panne ? Seule une annulation PAR LA PAGE, réponse reçue, est tolérée.
  const runBrandScenarios = async () => {
    report('marque blanche (page directe, `marque=0`) : ni logo, ni auteur, ni site, ni bio, « Par défaut », aucun « GFS » ni « Grist Factory »', await marqueScenario(browser, origin, { mode: 'direct', white: true }), { violations: 'aucune erreur de console' });
    report('marque blanche (cadre isolé, `marque=0`)', await marqueScenario(browser, origin, { mode: 'framed', white: true }), { violations: 'aucune erreur de console' });
    report('marque blanche, hébergée par un faux GFS (`?gfs=0&marque=0`)', await marqueScenario(browser, origin, { mode: 'hosted', white: true }), { violations: 'aucune erreur de console' });
    report('sans `marque=0` (page directe) : exactement comme avant, logo, quatre lignes de Crédits, « Grist Factory »', await marqueScenario(browser, origin, { mode: 'direct', white: false }), { violations: 'aucune erreur de console' });
    report('sans `marque=0` (cadre isolé)', await marqueScenario(browser, origin, { mode: 'framed', white: false }), { violations: 'aucune erreur de console' });
  };
  const tri = [
    ['net::ERR_ABORTED', true, true], ['net::ERR_ABORTED', false, false], ['net::ERR_BLOCKED_BY_CSP', true, false],
    ['net::ERR_CONNECTION_REFUSED', false, false], ['net::ERR_CONNECTION_RESET', true, false], ['net::ERR_FILE_NOT_FOUND', false, false],
  ];
  const mauvais = tri.filter(([text, answered, expected]) => isPageCancel(text, answered) !== expected);
  if (mauvais.length) { failed = true; console.error('ÉCHEC : tri des requêtes échouées : ' + JSON.stringify(mauvais)); }
  else console.log('OK : tri des requêtes échouées : seule une annulation par la page, réponse reçue, est tolérée (' + tri.length + ' cas)');
  try {
    // `TEST_BROWSER_ONLY=excel` : seulement l'export Excel de bout en bout, pour travailler son étape (`EXCEL_SAVE_DIR=<dossier>` garde les classeurs
    // pour les ouvrir dans LibreOffice). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'excel') {
      const keep = (name) => (process.env.EXCEL_SAVE_DIR ? path.join(process.env.EXCEL_SAVE_DIR, name) : null);
      report('export Excel (page directe)', await excelScenario(browser, origin, { framed: false, saveTo: keep('direct.xlsx') }), { violations: 'aucune erreur de console' });
      report('export Excel (cadre isolé)', await excelScenario(browser, origin, { framed: true, saveTo: keep('cadre.xlsx') }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=pptxsource` : seulement d'où vient PptxGenJS (consigne GFS 041). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'pptxsource') {
      for (const mode of ['gfs', 'cdn', 'badGfs', 'spare']) report('source de PptxGenJS : ' + mode, await pptxSourceScenario(browser, origin, { mode }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=brand` : seulement la marque blanche (consigne GFS 038), pour travailler son étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'brand') {
      await runBrandScenarios();
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=targets` : seulement les objectifs et cibles (lot 1 de l'étude du 19/11/2026), pour travailler leur étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'targets') {
      report('objectifs et cibles (page directe)', await targetsScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('objectifs et cibles (cadre isolé)', await targetsScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=targetbars` : seulement les traits et barres colorées d'objectif (lot 2 de l'étude du 19/11/2026). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'targetbars') {
      report('objectifs sur les graphiques (page directe)', await targetBarsScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('objectifs sur les graphiques (cadre isolé)', await targetBarsScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=gaugehist` : seulement la jauge avec objectif et le seuil d'histogramme (lot 3 de l'étude du 19/11/2026). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'gaugehist') {
      report('jauge avec objectif et seuil d\'histogramme (page directe)', await gaugeHistScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('jauge avec objectif et seuil d\'histogramme (cadre isolé)', await gaugeHistScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=mode` : seulement le mode de couleur unique (consigne GFS 035), pour travailler son étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'mode') {
      report('un seul mode de couleur (page directe)', await modeScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('un seul mode de couleur (cadre isolé)', await modeScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=composants` : seulement les composants communs du kit (consigne GFS 047) : un seul bleu plein, mesures du kit, grisé unique. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'composants') {
      report('composants du kit (page directe, 700 × 400)', await composantsScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('composants du kit (cadre isolé, 700 × 400)', await composantsScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=audit5` : seulement les mots courts de l'audit de l'interface (types, champs, légendes, fr et en). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'audit5') {
      report('audit de l\'interface, mots courts (page directe, 700 × 400)', await shortWordsScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('audit de l\'interface, mots courts (cadre isolé, 700 × 400)', await shortWordsScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=audit4` : seulement le lot 4 de l'audit de l'interface (Réglages, menu Données, noms vides, ouverture lente). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'audit4') {
      report('audit de l\'interface, lot 4 (page directe, 700 × 400)', await auditLot4Scenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('audit de l\'interface, lot 4 (cadre isolé, 700 × 400)', await auditLot4Scenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=audit2` : seulement le lot 2 de l'audit de l'interface (en-tête et menu d'une tuile, fenêtres, zones de clic). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'audit2') {
      report('audit de l\'interface, lot 2 (page directe, 700 × 400)', await auditLot2Scenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('audit de l\'interface, lot 2 (cadre isolé, 700 × 400)', await auditLot2Scenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=audit1` : seulement le lot 1 de l'audit de l'interface (barre, vue et filtres, onglet vide, types d'abord). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'audit1') {
      report('audit de l\'interface, lot 1 (page directe, 700 × 400)', await auditLot1Scenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('audit de l\'interface, lot 1 (cadre isolé, 700 × 400)', await auditLot1Scenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=bar` : seulement la marge près de la barre flottante de GFS (consigne 046). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'bar') {
      for (const mode of ['hosted', 'direct', 'framed']) report('marge près de la barre flottante de GFS : ' + mode, await barMarginScenario(browser, origin, { mode }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=windows` : seulement les formes d'ambiance des fenêtres et du panneau (Lot 2 de l'habillage GFS). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'windows') {
      report('formes d\'ambiance des fenêtres et du panneau (page directe)', await shapeScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('formes d\'ambiance des fenêtres et du panneau (cadre isolé)', await shapeScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=appearance` : seulement Réglages > Thème et couleurs (lot 3 de l'habillage GFS). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'appearance') {
      report('thème et couleurs (page directe)', await appearanceScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('thème et couleurs (cadre isolé)', await appearanceScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      report('thème et couleurs, hébergé par un faux GFS', await appearanceHostedScenario(browser, origin), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=suggest` : seulement les scénarios des suggestions sur tout le document, pour travailler leur étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'suggest') {
      report('suggestions sur tout le document (page directe)', await suggestScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('suggestions sur tout le document (cadre isolé)', await suggestScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      report('accueil sur tout le document (page directe)', await welcomeScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('accueil sur tout le document (cadre isolé)', await welcomeScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      report('une autre table pour « Que faire avec cette colonne ? » (page directe)', await columnTableScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('une autre table pour « Que faire avec cette colonne ? » (cadre isolé)', await columnTableScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=children` : seulement les résumés des lignes liées (lot 4a), pour travailler leur étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'children') {
      report('résumés des lignes liées (page directe)', await childSummaryScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('résumés des lignes liées (cadre isolé)', await childSummaryScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=lists` : seulement les résumés des listes de références (lot 4b), pour travailler leur étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'lists') {
      report('résumés des listes de références (page directe)', await listSummaryScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('résumés des listes de références (cadre isolé)', await listSummaryScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=counts` : seulement « Compter les lignes liées » (lot 4c), pour travailler son étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'counts') {
      report('compter les lignes liées (page directe)', await countCardScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('compter les lignes liées (cadre isolé)', await countCardScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=birth` : seulement la naissance de la table de configuration (consigne GFS 033), pour travailler son étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'birth') {
      report('table de configuration (page directe)', await birthScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('table de configuration (cadre isolé)', await birthScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=saved` : seulement « toujours enregistré » (consigne GFS 036), pour travailler son étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'saved') {
      report('toujours enregistré (page directe)', await savedScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
      report('toujours enregistré (cadre isolé)', await savedScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=opening` : seulement la page d'ouverture d'une vue de Grist, pour travailler son étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'opening') {
      for (const [label, mode] of [['page directe', 'direct'], ['cadre isolé', 'framed'], ['droits refusés', 'denied'], ['hébergé par un faux GFS', 'hosted']]) {
        report('page d\'ouverture d\'une vue (' + label + ')', await openingScenario(browser, origin, { mode }), { violations: 'aucune erreur de console' });
      }
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=names` : seulement la fenêtre de mise à jour des noms dans GFS (rôle donné par le kit 0.32.0). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'names') {
      report('mise à jour des noms, hébergé par un faux GFS qui dit « propriétaire » (kit 0.32.0)', await namesScenario(browser, origin, { mode: 'hostedOwner', framed: true }), { violations: '0 appel /webhooks' });
      report('mise à jour des noms, hébergé par un faux GFS qui dit « pas propriétaire »', await namesScenario(browser, origin, { mode: 'hostedGuest', framed: true }), { violations: '0 appel /webhooks' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=deadends` : seulement les impasses de la consigne GFS 039 (nuage de mots, modèle refusé, document sans table). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'deadends') {
      for (const mode of ['hosted', 'standalone', 'noTables', 'noFit']) report('jamais d\'impasse : ' + mode, await deadEndScenario(browser, origin, { mode }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=gestures` : seulement les deux boutons « jamais d'impasse » de la consigne GFS 042 (« Apps et extensions », « Recharger »). Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'gestures') {
      for (const mode of ['apps', 'reload', 'reopen', 'standalone']) report('boutons « Apps et extensions » et « Recharger » : ' + mode, await gesturesScenario(browser, origin, { mode }), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    // `TEST_BROWSER_ONLY=comments` : seulement le scénario des commentaires tagués, pour travailler son étape. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_ONLY === 'comments') {
      report('commentaires : taguer une personne (page directe)', await commentTagScenario(browser, origin), { violations: 'aucune erreur de console' });
      report('commentaires : taguer une personne, vrai kit 0.32.0 face à un faux GFS qui répond', await gfsPersonScenario(browser, origin), { violations: 'aucune erreur de console' });
      await browser.close(); server.close(); process.exit(failed ? 1 : 0);
    }
    report('page directe', await scenario(browser, origin, { name: 'direct', url: '/index.html', framed: false }));
    report('cadre isolé (sandbox="allow-scripts allow-downloads")', await scenario(browser, origin, { name: 'cadre', url: '/__frame.html', framed: true }));
    // La marque blanche (consigne GFS 038) : `marque=0` dans l'adresse de l'app, avec et sans.
    await runBrandScenarios();
    // Un seul mode de couleur (consigne GFS 035) : le choix de la personne, puis Grist, puis le système.
    report('un seul mode de couleur (page directe)', await modeScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('un seul mode de couleur (cadre isolé)', await modeScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    // Les formes d'une ambiance de GFS sur les fenêtres (Réglages, kit) et le panneau latéral (Lot 2 de « Aligner l'habillage sur GFS », 03/12/2026).
    report('formes d\'ambiance des fenêtres et du panneau (page directe)', await shapeScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('formes d\'ambiance des fenêtres et du panneau (cadre isolé)', await shapeScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    // Audit de l'interface, lot 1 « Place au contenu » (23/12/2026) : la barre sur une ligne, la vue et les filtres, l'onglet vide, les types d'abord, à 700 × 400.
    report('audit de l\'interface, lot 1 (page directe, 700 × 400) : vrais gestes, barre, vue et filtres, onglet vide, types d\'abord', await auditLot1Scenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('audit de l\'interface, lot 1 (cadre isolé, 700 × 400)', await auditLot1Scenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    // Consigne GFS 046 (23/12/2026) : la marge près de la barre flottante de GFS, aux quatre bords, par le contexte puis par l'événement `barre` d'un faux GFS ; hors de GFS rien ne change.
    report('marge près de la barre flottante de GFS (faux GFS, 700 × 400 puis 1280 × 900) : quatre bords, vrai clic, Édition, zone qui change, retour à l\'origine, zone du contexte', await barMarginScenario(browser, origin, { mode: 'hosted' }), { violations: 'aucune erreur de console' });
    report('marge près de la barre flottante de GFS (page directe) : aucune marge', await barMarginScenario(browser, origin, { mode: 'direct' }), { violations: 'aucune erreur de console' });
    report('marge près de la barre flottante de GFS (cadre isolé sans GFS) : aucune marge', await barMarginScenario(browser, origin, { mode: 'framed' }), { violations: 'aucune erreur de console' });
    report('audit de l\'interface, lot 2 (page directe, 700 × 400) : vrai clavier, en-tête et menu d\'une tuile, fenêtres, zones de clic', await auditLot2Scenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('audit de l\'interface, lot 2 (cadre isolé, 700 × 400)', await auditLot2Scenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    // Consigne GFS 047 (kit 0.52.0) : les composants communs du kit sont vraiment ceux de l'écran, un seul bleu plein par couche, un seul grisé, à 700 × 400.
    report('composants du kit (page directe, 700 × 400) : un seul bleu plein par couche, mesures du kit, grisé unique', await composantsScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('composants du kit (cadre isolé, 700 × 400)', await composantsScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    report('audit de l\'interface, lot 4 (page directe, 700 × 400) : Réglages sur un écran, menu Données sans défilement, noms et commentaires vides, ouverture lente', await auditLot4Scenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('audit de l\'interface, lot 4 (cadre isolé, 700 × 400)', await auditLot4Scenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    report('audit de l\'interface, mots courts (page directe, 700 × 400) : types et champs entiers, aucun mot retiré, légendes dans la langue choisie', await shortWordsScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('audit de l\'interface, mots courts (cadre isolé, 700 × 400)', await shortWordsScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    // Réglages > Thème et couleurs (lot 3 de « Aligner l'habillage sur GFS », 03/12/2026) : vrais clics, matrice des priorités face aux thèmes de Grist, contrastes, verrous.
    report('thème et couleurs (page directe) : vrais clics, rechargement, matrice des priorités, contrastes, verrou par un style', await appearanceScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('thème et couleurs (cadre isolé) : stockage fermé dit, mêmes jetons et contrastes', await appearanceScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    report('thème et couleurs, hébergé par un faux GFS : « Grist » grisé, thème écrit chez GFS', await appearanceHostedScenario(browser, origin), { violations: 'aucune erreur de console' });
    // Objectifs et cibles (lot 1 de l'étude du 19/11/2026) : agrégation de la cible, sens, écart, place dans les cinq dispositions.
    report('objectifs et cibles (page directe) : vrais gestes, Max et « ne pas dépasser », écart, cinq dispositions', await targetsScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('objectifs et cibles (cadre isolé)', await targetsScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    // Objectifs et cibles, lot 2 : un trait d'objectif par catégorie et des barres colorées selon leur niveau, de la saisie au clic sur une barre.
    report('objectifs sur les graphiques (page directe) : vrais gestes, traits, couleurs, infobulle, pixel, filtre croisé, horizontal, courbe', await targetBarsScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('objectifs sur les graphiques (cadre isolé)', await targetBarsScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    // Objectifs et cibles, lot 3 : la jauge avec objectif (repère, niveau, phrase) et le seuil vertical d'un histogramme.
    report('jauge avec objectif et seuil d\'histogramme (page directe) : vrais gestes, repère, niveaux, phrase, filtres, pixel, clic', await gaugeHistScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('jauge avec objectif et seuil d\'histogramme (cadre isolé)', await gaugeHistScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    // L'export Excel, rouvert pour la bêta (10/12/2026) : vrai clic, vrai téléchargement, classeur relu avec le vrai ExcelJS.
    for (const mode of ['gfs', 'cdn', 'badGfs', 'spare']) report('source de PptxGenJS (consigne GFS 041, faux GFS) : ' + mode, await pptxSourceScenario(browser, origin, { mode }), { violations: 'aucune erreur de console' });
    report('export Excel (page directe) : vrai clic, téléchargement, 2 onglets, images, tableaux nommés', await excelScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('export Excel (cadre isolé, allow-downloads) : même classeur', await excelScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });
    // `TEST_BROWSER_QUICK=1` : seulement les deux scénarios ci-dessus (page directe, cadre isolé), pour travailler une étape sans rejouer le reste. Jamais pour fusionner.
    if (process.env.TEST_BROWSER_QUICK) { await browser.close(); server.close(); process.exit(failed ? 1 : 0); }

    // Le calcul d'un tableau de plus de 5 000 lignes : en JS, DuckDB retiré (30/11/2026 pour les agrégations, 23/12/2026 pour tout).
    report('6 000 lignes : calcul dans la page, sans moteur SQL ni binaire wasm', await volumeScenario(browser, origin), { violations: 'aucune erreur de console' });

    // Règle S8 : le relais des appels bloqués. Hébergée : « relais actif » puis, pour ce que la politique bloque, l'HÔTE seul. Seule : rien. Sans la ligne : rien.
    const relayText = (r) => JSON.stringify(r.messages);
    const hostedRun = await relayScenario(browser, origin, { app: '/index.html', hosted: true, expectRelay: true });
    const blocked = hostedRun.messages.filter((m) => m.nom === 'securite' && m.args && m.args.quoi === 'bloque');
    const connect = blocked.find((m) => m.args.directive === 'connect-src' && m.args.cible === 'exemple.test');
    const image = blocked.find((m) => m.args.directive === 'img-src' && m.args.cible === 'exemple.test');
    if (!connect) hostedRun.problems.push('aucun « bloqué » connect-src / exemple.test reçu : ' + relayText(hostedRun).slice(0, 400));
    if (!image) hostedRun.problems.push('aucun « bloqué » img-src / exemple.test reçu : ' + relayText(hostedRun).slice(0, 400));
    if (/secret|\/x\b|i\.png|http:/.test(relayText(hostedRun))) hostedRun.problems.push('le chemin, les paramètres ou l\'adresse entière sont partis : ' + relayText(hostedRun).slice(0, 400));
    report('relais S8, hébergée par un faux GFS (`?gfs=0`, cadre isolé)', Object.assign(hostedRun, { verified: ['« relais actif » reçu', 'connect-src et img-src bloqués relayés avec « exemple.test » seul (ni chemin, ni paramètre)'] }), { violations: 'les deux appels provoqués sont bloqués' });
    const aloneRun = await relayScenario(browser, origin, { app: '/index.html', hosted: false, expectRelay: false });
    if (aloneRun.messages.length) aloneRun.problems.push('seule (sans `gfs=`), la page a écrit à son parent : ' + relayText(aloneRun).slice(0, 300));
    report('relais S8, app seule', Object.assign(aloneRun, { verified: ['aucun message au parent'] }), { violations: 'bloquées sans rien dire' });
    const noRelayRun = await relayScenario(browser, origin, { app: '/__norelay.html', hosted: true, expectRelay: false });
    if (noRelayRun.messages.some((m) => m.nom === 'securite')) noRelayRun.problems.push('sans la ligne du relais, un message `securite` est parti : ' + relayText(noRelayRun).slice(0, 300));
    report('contrôle négatif : sans la ligne du relais, hébergée, GFS ne reçoit rien', Object.assign(noRelayRun, { verified: ['aucun « relais actif », aucun « bloqué »'] }), { violations: 'bloquées sans rien dire' });

    // Consigne GFS 030 : la fenêtre commune de mise à jour des noms (vrai kit), propriétaire / autre personne / hébergé par un faux GFS.
    report('mise à jour des noms, propriétaire (page directe)', await namesScenario(browser, origin, { mode: 'owner', framed: false }), { violations: '1 preuve /webhooks' });
    report('mise à jour des noms, propriétaire (cadre isolé)', await namesScenario(browser, origin, { mode: 'owner', framed: true }), { violations: '1 preuve /webhooks' });
    report('mise à jour des noms, autre personne (403, cadre isolé) : aucune fenêtre', await namesScenario(browser, origin, { mode: 'guest', framed: true }), { violations: '1 preuve /webhooks refusée' });
    report('mise à jour des noms, hébergé par un faux GFS qui ne dit pas le rôle : aucune fenêtre, aucun jeton', await namesScenario(browser, origin, { mode: 'hosted', framed: true }), { violations: '0 appel /webhooks' });
    report('mise à jour des noms, hébergé par un faux GFS qui dit « propriétaire » (kit 0.32.0) : la fenêtre s\'ouvre, aucun jeton', await namesScenario(browser, origin, { mode: 'hostedOwner', framed: true }), { violations: '0 appel /webhooks' });
    report('mise à jour des noms, hébergé par un faux GFS qui dit « pas propriétaire » : aucune fenêtre, aucun jeton', await namesScenario(browser, origin, { mode: 'hostedGuest', framed: true }), { violations: '0 appel /webhooks' });

    // La table de départ (26/11/2026) : dernière table ouverte, sinon rapport le plus récent, sinon la 1re.
    report('table de départ (page directe) : rapport le plus récent, choix mémorisé, mémoire inconnue ignorée', await startScenario(browser, origin, { mode: 'direct' }), { violations: 'aucune erreur de console' });
    report('table de départ (cadre isolé, localStorage interdit) : le rapport le plus récent prend le relais', await startScenario(browser, origin, { mode: 'framed' }), { violations: 'aucune erreur de console' });
    report('table de départ (aucun rapport) : la 1re table, comme avant', await startScenario(browser, origin, { mode: 'empty' }), { violations: 'aucune erreur de console' });

    // Consigne GFS 033 : la table de configuration ne naît qu'au premier geste, jamais à l'ouverture.
    report('table de configuration (page directe) : ni créée ni lue à l\'ouverture, née UNE fois au premier geste', await birthScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('table de configuration (cadre isolé) : ni créée ni lue à l\'ouverture, née UNE fois au premier geste', await birthScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });

    // Consigne GFS 036 (règle 16) : toujours enregistré — gestes pendant une écriture lente, écriture refusée puis réessayée, fermeture.
    report('toujours enregistré (page directe) : un rapport vierge reste UNE ligne, une écriture refusée est dite et réessayée, la fermeture écrit d\'abord', await savedScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('toujours enregistré (cadre isolé)', await savedScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });

    // Les suggestions sur tout le document (lot 3A, 26/11/2026) : « Pour compléter » propose aussi les tuiles des autres tables.
    report('suggestions sur tout le document (page directe) : cartes d\'une autre table, lecture silencieuse, un clic réel', await suggestScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('suggestions sur tout le document (cadre isolé)', await suggestScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });

    // L'accueil sur tout le document (lot 3B, 26/11/2026) : les suggestions des autres tables s'ajoutent à la suite de celles de la table de travail.
    report('accueil sur tout le document (page directe) : cartes d\'une autre table repliées, lecture silencieuse, un clic réel', await welcomeScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('accueil sur tout le document (cadre isolé)', await welcomeScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });

    // « Que faire avec cette colonne ? » choisit sa table (lot 3C, 26/11/2026) : les colonnes et les propositions d'une autre table.
    report('une autre table pour « Que faire avec cette colonne ? » (page directe) : boutons de table, colonnes d\'Activite, un clic réel', await columnTableScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('une autre table pour « Que faire avec cette colonne ? » (cadre isolé)', await columnTableScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });

    // Les résumés des lignes qui visent la table de travail (lot 4a, 10/12/2026) : le sens inverse d'une Référence.
    report('résumés des lignes liées (page directe) : une jointure résumé, une ligne par client, aucune vente comptée deux fois, un vrai clic', await childSummaryScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('résumés des lignes liées (cadre isolé)', await childSummaryScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });

    // Les résumés des listes de références (lot 4b, 10/12/2026) : `Commandes.Produits` désigne plusieurs produits, résumés commande par commande.
    report('résumés des listes de références (page directe) : une jointure `list`, une ligne par commande, un numéro répété compté une fois, un vrai choix', await listSummaryScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('résumés des listes de références (cadre isolé)', await listSummaryScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });

    // « Compter les lignes liées » (lot 4c, 10/12/2026) : le nombre de lignes qui visent chaque ligne de la table de travail, proposé quand il varie.
    report('compter les lignes liées (page directe) : deux cartes (Référence et liste), un nombre qui ne varie pas jamais proposé, un vrai clic sur chacune', await countCardScenario(browser, origin, { framed: false }), { violations: 'aucune erreur de console' });
    report('compter les lignes liées (cadre isolé)', await countCardScenario(browser, origin, { framed: true }), { violations: 'aucune erreur de console' });

    // La page d'ouverture d'une vue de Grist (30/11/2026) : réglée depuis les Réglages, enregistrée par le widget lui-même, pour tous.
    report('page d\'ouverture d\'une vue (page directe) : un vrai clic enregistre, la page rechargée s\'ouvre dessus, « Retirer »', await openingScenario(browser, origin, { mode: 'direct' }), { violations: 'aucune erreur de console' });
    report('page d\'ouverture d\'une vue (cadre isolé)', await openingScenario(browser, origin, { mode: 'framed' }), { violations: 'aucune erreur de console' });
    report('page d\'ouverture d\'une vue, droits refusés : le message le dit, rien n\'est écrit', await openingScenario(browser, origin, { mode: 'denied' }), { violations: 'aucune erreur de console' });
    report('page d\'ouverture d\'une vue, hébergée par un faux GFS : section masquée', await openingScenario(browser, origin, { mode: 'hosted' }), { violations: 'aucune erreur de console' });

    // Consigne GFS 031 (01/12/2026) : taguer une personne dans un commentaire (faux GfsLink, vrais gestes).
    report('commentaires : taguer une personne (page directe) : @[Nom](adresse), pastille, annulation, sans adresse, nom hostile', await commentTagScenario(browser, origin), { violations: 'aucune erreur de console' });
    report('commentaires : taguer une personne, vrai kit 0.32.0 face à un faux GFS qui répond : appel, tag, annulation, sans adresse, refus', await gfsPersonScenario(browser, origin), { violations: 'aucune erreur de console' });

    // Consigne GFS 039 (10/12/2026) : jamais d'impasse. Le nuage de mots a son bouton sur la tuile (dans GFS, puis hors de GFS grisé avec sa raison), un document sans table a son bouton d'import, un modèle refusé dit quoi faire.
    for (const mode of ['hosted', 'standalone', 'noTables', 'noFit']) report('jamais d\'impasse : ' + mode, await deadEndScenario(browser, origin, { mode }), { violations: 'aucune erreur de console' });
    for (const mode of ['apps', 'reload', 'reopen', 'standalone']) report('boutons « Apps et extensions » et « Recharger » (consigne GFS 042, faux GFS) : ' + mode, await gesturesScenario(browser, origin, { mode }), { violations: 'aucune erreur de console' });

    // La vérification sait-elle échouer ? Sans 'unsafe-eval', l'API de Grist ne s'exécute pas : elle DOIT le dire.
    const strict = await scenario(browser, origin, { name: 'strict', url: '/__strict.html', framed: false });
    const sees = strict.problems.some((p) => /EvalError|eval|unsafe-eval|script-src/i.test(p)) && strict.problems.some((p) => /ne démarre pas|grist/.test(p));
    if (sees) console.log('OK : contrôle négatif : sans \'unsafe-eval\' la vérification échoue bien (' + strict.problems.length + ' défauts relevés)');
    else { failed = true; console.error('ÉCHEC : contrôle négatif : une page sans \'unsafe-eval\' n\'a pas été refusée, la vérification ne voit plus rien :\n   - ' + strict.problems.join('\n   - ')); }
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(failed ? 1 : 0);
})();
