# Tests locaux (hors Grist)

## Logique pure (Node, aucune dépendance)

```
node dev-tests/test-data.js
```

Teste `js/data.js` (agrégations, filtrage, tendance, échappement HTML), `js/state.js` (store :
filtres croisés cumulables, drill-down, réorganisation, bookmarks, ajout/suppression/édition de
tuile), `js/demo-data.js` (jeu de données de test de charge, cohérence avec les tuiles par défaut —
fixture de test Node pure, plus chargée par `index.html`/`dev-tests/harness.html`, voir plus bas),
et `js/combobox.js` (filtrage/surlignage) sans navigateur ni API Grist. Les trois mesures de temps
(Cumul, YTD, N-1 : `js/data-tiles.js:timeSeriesMeasures`, en JS pur depuis le retrait de DuckDB-WASM,
23/12/2026) ont leur essai à part : `node dev-tests/test-time-series.js` (269 vérifications recomptées
par une boucle indépendante, 21 versions fautives vues sur 21).

## Rangement des pages des tables internes (Node, aucune dépendance)

```
node dev-tests/test-internal-pages.js
```

`js/internal-pages.js` (le plan) puis le vrai `js/grist-api.js` sur le faux Grist de `grist-stub.js` : un petit moteur écrit dans l'essai
applique les actions comme Grist et relit l'arbre des pages comme le client (capture d'Antoine, document neuf, course avec `AddTable`,
geste de la personne respecté, choix du parent, options hostiles). Ce que le faux Grist ne prouve pas : le comportement d'un vrai Grist
(`HYPOTHESES.md` point 18).

## Garde-fous de l'audit `gwaudit` (Node, aucune dépendance)

```
node dev-tests/test-audit.js
```

Ce que l'outil d'audit mesure et qu'une modification peut défaire sans bruit (voir `AUDIT-GW.md`) : chaque champ de
`index.html` a une étiquette, aucun bouton n'est vide, un seul `<main>`, `SECURITY.md` existe, et `js/vendor/SOURCES.md` dit
vrai (empreintes SHA-256 des bibliothèques embarquées).

## Écriture de HTML dans le DOM (`js/safe-html.js`)

```
node dev-tests/test-safe-html.js
```

La politique de la liste blanche (balises, attributs, style en ligne ; pure, sans DOM), plus les garde-fous des sources : aucun
`innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write` dynamique dans `js/` ni dans `echarts.min.js` (ses sept affectations
passent par `__gristBiSetHtml`, voir `dev-tests/patch-echarts.js`). La RECONSTRUCTION de l'arbre touche le DOM : elle se vérifie dans un
navigateur en ouvrant **`dev-tests/safe-html-test.html`** (double-clic, aucun serveur) qui rejoue la batterie de
`dev-tests/safe-html-cases.js` (charges hostiles : `onerror`, `script`, `svg onload`, `foreignObject`, `javascript:`, mutation par
`math`/`noscript`, `url()` dans un style, `position: fixed`, `id`/`name`… ; gabarits légitimes du widget, qui doivent survivre) et dit
OK ou ÉCHEC dans le titre de l'onglet. Pour ajouter une balise ou un attribut à un gabarit : la liste de `js/safe-html.js` ET un cas
dans `safe-html-cases.js`.

## Chargeur de code (`js/loader.js`, `js/modules.js`)

```
node dev-tests/test-loader.js
```

La politique de `planScript` (pure : https seulement hors du site de la page, empreinte `integrity` obligatoire pour un autre site, liste d'hôtes,
identifiants refusés, empreinte mal formée refusée — un navigateur l'ignorerait en silence —, `blob:`/`data:`/`javascript:` jamais une source de code),
l'élément `<script>` qu'il pose (sur un faux document), le registre de modules (nom inconnu refusé, une seule inscription), les garde-fous des sources
(UN `createElement('script')` dans `js/`, UN fichier avec `import()`, l'ordre des balises d'`index.html` et de `harness.html`) et, dans `echarts.min.js`, ni
`document.write` ni `.open(` à argument (`windowOpen` est évalué dans un `vm` : `javascript:`, `data:`, `file:` n'ouvrent rien). Le chargement RÉEL
se vérifie dans un navigateur, dans un `<iframe sandbox="allow-scripts allow-downloads">` servi AVEC `Access-Control-Allow-Origin` (les modules
sont chargés en CORS depuis l'origine opaque du cadre ; `http-server` sans `--cors` fait échouer `js/modules.js`) : trois exports, une extension à
bonne et à fausse empreinte, les refus, 6 000 lignes calculées dans la page (aucun moteur ni binaire demandé), la fenêtre du kit. **Pourquoi `js/modules.js` existe** : un `import()` écrit
dans un script CLASSIQUE n'a pas d'adresse de base dans ce cadre (« The base URL is about:blank »), alors qu'écrit dans un module il se résout ;
un essai fait seulement dans une page directe ne voit pas ce défaut (`CLAUDE.md` §7 piège n°49).

## Non-régression dans un vrai navigateur, à lancer avant toute fusion et tout envoi

```
sh dev-tests/run-all.sh          # les cinquante-sept essais Node (dont test-graphique-045, test-interface-audit, test-interface-audit-2, test-interface-audit-3, test-interface-audit-4, test-interface-audit-5, test-gfs-gestures, test-pptx-source, test-dead-ends, test-advice-join-counts, test-graphique-panneau, test-file-split, test-marque-blanche, test-child-summaries, test-boot-reads, test-column-tables, test-welcome-tables, test-advice-tables, test-table-graph, test-linked-columns, test-tile-tables, test-advice, test-advice-names, test-advice-insights, test-advice-types, test-advice-types-time-grid, test-advice-complete, test-advice-column, test-advice-join, test-advice-pages, test-advice-quality, test-graphique et test-graphique-dessin), puis les deux essais du navigateur (≈ 2 min) ; sortie 0 = on peut fusionner / envoyer
NODE_PATH=$(npm root -g) node dev-tests/test-browser.js     # le seul essai du navigateur
TEST_BROWSER_QUICK=1 NODE_PATH=$(npm root -g) node dev-tests/test-browser.js     # seulement page directe + cadre isolé (une étape en travail) ; JAMAIS pour fusionner
```

**Le dessin du module `js/graphique/`** (rangé au kit 0.50.0 par GFS, consigne 043, 22/12/2026 ; **copie de travail revenue dans ce dépôt le 23/12/2026 pour la consigne 045** : les essais lisent `js/graphique/` et `css/graphique.css` tant que GFS n'a pas rangé la suite au kit ; `CLAUDE.md` §2) a trois essais : `node dev-tests/test-graphique-045.js` (Node : les cinq points de la consigne 045 — empilé à 100 %, jusqu'à 24 séries, couleurs libres, radar à plusieurs séries, étiquettes de valeur —, 34 versions fautives vues sur 34), `node dev-tests/test-graphique-dessin.js` (Node, faux ECharts : formats comparés à `js/format.js` sur 23 520 combinaisons, options, refus, `image()`, vue, modèle Office) et `NODE_PATH=$(npm root -g) node dev-tests/test-graphique-navigateur.js` (Chromium : le module est comparé PIXEL À PIXEL au dessin de Grist BI pour 38 tuiles (dont sept de la consigne 045 : 100 %, étiquettes de valeur), puis 500 images de suite avec contrôle du tas JS et de la mémoire des processus de rendu). Mesures de volume du second : `MESURES=1 TAILLES=5000,20000,50000,500000 NODE_PATH=$(npm root -g) node dev-tests/test-graphique-navigateur.js` ; sans `MESURES`, seuls la parité et la charge sont jouées. La charge sans libération des toiles monte à 2,9 Go : l'essai la voit.

**Le panneau « Ajouter une visualisation » du module `js/graphique/`** (consigne GFS 040) a deux essais : `node dev-tests/test-graphique-panneau.js` (Node, sans navigateur : les champs de chaque forme sont tous connus de `lireDefinition`, la définition de départ de chaque forme se dessine, écrire une définition ne modifie jamais l'ancienne, chaque texte est en français et en anglais, chaque refus du module a sa phrase) et `NODE_PATH=$(npm root -g) node dev-tests/test-graphique-panneau-navigateur.js` (Chromium, vrai ECharts, vrais jetons du kit et vraie feuille `css/graphique.css` : les neuf formes au clavier, les champs, les tables — vide, illisible, lecture lente —, ajouter, modifier, l'anglais, la largeur du panneau). La feuille de style a ses règles dans `dev-tests/test-graphique.js` (espace de noms `.gr-`, ni couleur ni `z-index` en dur, jetons connus du kit).

`dev-tests/test-browser.js` charge le **vrai `index.html`** (pas `harness.html`), avec sa politique de sécurité du contenu, servi par un petit serveur local avec `Access-Control-Allow-Origin: *`. Il remplace
`https://docs.getgrist.com/grist-plugin-api.js` par un fichier qui s'exécute **par `eval` et `Function`** comme le bundle de Grist, et qui pose le faux `grist` de `dev-tests/grist-stub.js` ; une table de démonstration (`Ventes`) est préremplie
(le widget ne crée aucune table de données : sans elle il affiche « aucune table »). Pour jouer le VRAI fichier de Grist : `curl -o /tmp/api.js https://docs.getgrist.com/grist-plugin-api.js` puis `GRIST_PLUGIN_API_FILE=/tmp/api.js` (le
proxy de l'environnement de développement le refuse, 403 : à faire depuis un poste qui y accède). Il joue deux fois, en page directe puis dans un `<iframe sandbox="allow-scripts allow-downloads">`, et **échoue** sur :

- une erreur de console (`EvalError` comprise), une exception de page, une violation de politique (`securitypolicyviolation`) ;
- une requête échouée ou une réponse 4xx/5xx (un dossier `kit/` vide, c'est-à-dire un sous-module non récupéré, en donne trois : `git submodule update --init`). **Seule exception** : une réponse que la PAGE annule en cours de route (`net::ERR_ABORTED` avec une réponse déjà reçue : DuckDB-WASM, retiré le 23/12/2026, lâchait le flux de son `.wasm` après compilation, selon la machine ; le tri reste, rejoué sur un fichier de l'app) est relevée (« remarque ») mais n'est pas un défaut ; l'essai la rejoue lui-même à chaque lancement pour prouver que le tri la voit, et six cas de tri sont figés (refus de connexion, `ERR_BLOCKED_BY_CSP`, réponse jamais arrivée… restent des défauts) ;
- une requête vers un autre site que `docs.getgrist.com` ;
- `grist` indéfini, aucune ligne chargée, une tuile qui ne se dessine pas (barres, camembert, chiffre, table plate), les mesures de temps en JS, ExcelJS ou les fenêtres du kit qui ne se chargent pas.

**Windows** : `.gitattributes` force LF (sinon `core.autocrlf=true` fait échouer `test-data.js` sur `harness.html` et `test-audit.js` sur les empreintes de `js/vendor/`). Dans un clone fait avant : `git rm --cached -r . && git reset --hard` (efface les modifications non committées), ou le recloner.

**Relais des appels bloqués à GFS (règle S8, consigne 026)** : trois scénarios supplémentaires avec une page parente qui fait le faux GFS (`/__host.html`, `?gfs=0` dans l'adresse du cadre, cadre `sandbox="allow-scripts allow-downloads"`). Hébergée, la page dit « relais actif » puis, pour un `fetch` et une image vers `http://exemple.test/…?secret=…` (bloqués par `connect-src` et `img-src`), `exemple.test` SEUL arrive au parent ; seule, elle n'écrit rien ; sans la ligne du relais (`/__norelay.html`), rien n'arrive. L'essai est en `http:` parce que `connect-src https:` (exception de la règle S3 pour la pièce jointe désignée par Grist) laisse passer tout `https:`.

**Mise à jour des noms de `BI_Dashboard_Config` (consigne GFS 030)** : quatre scénarios avec le VRAI kit (`kit/js/names-update/`, d'où `git submodule update --init`) sur un document préempli aux noms d'avant (`Nom`, `TypeRapport`, `DateModif`, `ModifiePar`, plus les tables système `_grist_Tables`/`_grist_Tables_column` que le widget lit) : propriétaire (la route `**/_stub/api/docs/stub/webhooks**` répond 200), autre personne (403, tolérée dans la console), et faux GFS qui ne dit pas le rôle (aucun appel `/webhooks` permis). Le scénario propriétaire clique la vraie fenêtre (`#nu-modal`, boutons « Mettre à jour » puis « Continuer ») et vérifie les colonnes relues dans le faux Grist.

**D'où vient PptxGenJS (consigne GFS 041, 22/12/2026)** : `node dev-tests/test-pptx-source.js` (Node : le choix entre la copie de GFS, jsDelivr et la copie de secours, rejoué sur 25 versions fautives) et, dans Chromium avec le VRAI fichier de PptxGenJS 4.0.1 (celui du paquet npm, `PPTXGENJS_FILE=<fichier>` sinon) servi par `context.route()`, `TEST_BROWSER_ONLY=pptxsource` (jamais pour fusionner) : quatre cas — GFS donne sa copie (`GfsLink.native`) et c'est elle qui sert sans que jsDelivr soit appelé, GFS ne donne rien (jsDelivr), la copie de GFS a une fausse empreinte (le navigateur la refuse, jsDelivr prend le relais), jsDelivr répond 503 (la copie de secours de GFS prend le relais) ; vrai clic sur Exporter > PowerPoint, vrai téléchargement, diapositives comptées.

**Les boutons « Ouvrir Apps et extensions » et « Recharger » (consigne GFS 042, 22/12/2026)** : `node dev-tests/test-gfs-gestures.js` (Node, 172 vérifications, 41 versions fautives vues) et, dans Chromium face au faux GFS de `/__gfs.html` (qui répond à `ouvrirApps` et `recharger` d'après une file, et envoie `fermer` avec une raison), `TEST_BROWSER_ONLY=gestures` (jamais pour fusionner) : `apps` (un ajout d'extension refusé : la fenêtre porte le bouton, « Fermer » ne fait aucun appel, un vrai clic fait UN appel `ouvrirApps` ; GFS qui refuse : la fenêtre le dit), `reload` (un modèle qui ne peut pas s'ouvrir : `openModel` rend `false` sans attendre la personne, un clic = UN appel `recharger` ; la fenêtre des noms n'est offerte qu'une fois ; `fermer` avec la raison `rechargement` retient le rapport AVANT la réponse, une autre raison ne retient rien), `reopen` (un démarrage avec `ouverture.raison = rechargement` rouvre le rapport retenu et efface la mémoire ; une mémoire absente ou hostile retombe sur la dernière table), `standalone` (l'app seule : pas de bouton, la même fenêtre dit pourquoi). Fr et en, contraste 4,5:1.

**Audit de l'interface, lot 1 « Place au contenu » (23/12/2026)** : `node dev-tests/test-interface-audit.js` (Node, 1 652 vérifications, 81 versions fautives vues sur 81 : la barre sur une ligne, la vue et les filtres, l'onglet vide, les types d'abord) et, dans Chromium, `TEST_BROWSER_ONLY=audit1` (jamais pour fusionner ; page directe ET cadre isolé, fenêtre de **700 × 400** : `/__frame.html` accepte `?w=<px>&h=<px>`, 1280 × 900 par défaut) sur un rapport de trois onglets (`auditFixture`) : (1) la barre mesure 49 px en Lecture avec les trois onglets entiers, passe à une rangée d'onglets quand ils ne tiennent plus (onglets renommés en long, ou mode Édition : 73 px), ne s'empile jamais au-dessus de 760 px (fenêtre portée à 900 px) et revient sur une ligne ; (2) une vue suivie et deux filtres tiennent sur une ligne (83 px avec la barre), le bouton dit « Effacer » / « Clear » avec les mots entiers en infobulle et en nom accessible, plus de « Mettre à jour » dans la pastille ; (3) un onglet vide : en Lecture le titre, la phrase et un VRAI clic sur « Ajouter une tuile » (mode Édition, panneau ouvert, focus dans le panneau), en Édition trois suggestions entières sur une rangée, « Comment ça marche ? » replié, plus de cadre pointillé ; (4) le panneau d'ajout : 23 types par quatre, tous entiers dans 400 px sans défiler, « Pour compléter » dessous, les types recommandés en point de 8 px avec la raison en infobulle et la légende ; contraste 4,5:1 en clair et en sombre sur les quatre écrans, aucune erreur de console. `auditContrastInPage` saute désormais un texte qui n'est pas peint (un ancêtre `position: absolute` rogné par `clip: rect(0, 0, 0, 0)` : `.sr-only`, le conseil d'une carte de type). Vu échouer sur dix fautes volontaires ; une onzième (l'écouteur du bouton sans `setMode('edit')`) ne change rien au comportement et n'est gardée que par l'essai Node.

**Audit de l'interface, lot 2 « Un seul jeu de composants » (23/12/2026)** : `node dev-tests/test-interface-audit-2.js` (Node, 187 vérifications, 91 versions fautives vues sur 91 : l'en-tête et le menu « ⋯ » d'une tuile, les zones de clic, les fenêtres) et, dans Chromium, `TEST_BROWSER_ONLY=audit2` (jamais pour fusionner ; page directe ET cadre isolé de 700 × 400, le même rapport de trois onglets que `audit1`, ouvert par `openAuditPage`), au VRAI clavier et à la VRAIE souris : (1) quatre boutons de 26 px en Édition, trois en Lecture, le titre qui a toute la largeur au repos, le menu ouvert au clavier (flèches, Échap, Entrée), une entrée grisée qui ne fait rien et dit pourquoi, une tuile déplacée dont le bouton garde le focus, « Voir les données », « Supprimer » (focus sur la tuile suivante), le menu qui s'ouvre au-dessus quand la tuile est au bas de la fenêtre, fr et en ; (2) les fenêtres Réglages, Commentaires, Mots-clés, Import et Détail : le focus y entre, Tab et Maj+Tab y restent, Échap et un clic à côté ferment, le focus revient au bouton, un commentaire commencé ou un fichier lu mais pas importé RETIENT la fenêtre (la phrase le dit), un message du kit par-dessus garde le clavier, la croix reste visible quand on défile, largeurs 480 / 720 / 960 px à 1 200 px de large ; (3) toute zone de clic de 16 écrans mesure 24 px au moins (788 lues, marques de données exemptées et nommées) ; contraste 4,5:1 en clair et en sombre.

**Audit de l'interface, lot 3 « Des mots courts », changement 12 (23/12/2026)** : `node dev-tests/test-interface-audit-3.js` (Node, 49 vérifications, 17 versions fautives vues sur 17 : aucun texte de plus de 200 signes en fr ni en, aucun ne cite un fichier, une adresse ou une bibliothèque, ce que chaque texte raccourci doit encore dire, la page qui porte le texte du dictionnaire, la fenêtre du grisé en deux temps). Le geste se joue dans Chromium avec `TEST_BROWSER_ONLY=deadends` (scénario `standalone` : un VRAI clic sur le bouton grisé puis sur « Comment faire ? », fr et en, et Entrée au clavier).

**Audit de l'interface, lot 4 « Les parcours » (23/12/2026)** : `node dev-tests/test-interface-audit-4.js` (Node, 276 vérifications, 46 versions fautives vues sur 46 : les Réglages en deux groupes, le menu Données replié, les noms et les commentaires vides, la connexion lente, les textes que le code écrit) et, dans Chromium, `TEST_BROWSER_ONLY=audit4` (jamais pour fusionner ; page directe ET cadre isolé de 700 × 400) : (1) Réglages, deux groupes (« Pour moi », « Pour ce document »), une ligne de 40 px au plus par réglage avec ce qui est choisi, toutes sur le premier écran, fr et en, une ligne qui se déplie au clavier (Tab, Entrée) et dont la valeur suit un VRAI choix de style ; (2) menu Données sans défilement, lignes de 31 à 33 px, « Relier une autre table » qui déplie ses trois champs, en Lecture le seul choix de la table ; (3) un nom d'onglet ou de vue validé vide rouvre la question avec sa raison, « Annuler » ne crée rien, un commentaire vide dit sous le champ ce qui manque ; (4) « Annuler » avant l'action dans le menu Filtre ; (5) les libellés écrits par le code restent les mêmes après un nouveau dessin, pour les 23 types de tuile et le bouton du mode ; (6) une ouverture lente (`window.__gristStubRaceCalls = 5` : la garde contre la course attend) dit « Connexion… » puis, après 3 s, ce qui se passe, et se tait une fois la table connectée ; contraste 4,5:1 en clair et en sombre. Trois assistants servent aux autres scénarios : `unfoldSetting(frame, nom)`, `unfoldAllSettings(frame)`, `unfoldJoins(frame)` (un réglage replié n'a pas de contrôle visible à cliquer). Vu échouer sur neuf fautes volontaires.

**Audit de l'interface, lot 3 « Des mots courts », changement 11 (23/12/2026)** : `node dev-tests/test-interface-audit-5.js` (Node, 51 vérifications, 23 versions fautives vues sur 23 : les quinze mots de la liste validée par Antoine, fr et en ; aucun mot retiré dans le dictionnaire, la page, les modèles, la vitrine ni les en-têtes d'export ; la légende d'un calcul dans le temps traduite). La liste des mots retirés et de leurs exceptions est dans `dev-tests/lib/short-words.js`, lue par les deux essais. Dans Chromium, `TEST_BROWSER_ONLY=audit5` (jamais pour fusionner ; page directe ET cadre isolé de 700 × 400) lit TOUS les textes de la page (visibles ou non, infobulles et noms accessibles compris) du tableau de bord, du choix du type et du réglage de quatre types, fr et en, vérifie les noms de champ un à un et la légende d'une vraie tuile calculée par DuckDB ; vu échouer avec la légende figée en français et avec « Dimension » remis dans un champ.

**Contrôle négatif** : une copie d'`index.html` sans `'unsafe-eval'` doit être refusée par la même vérification (sinon l'essai ne voit plus rien). Sortie 2 = Playwright ou Chromium introuvable : ce n'est pas un succès.
**Ce que l'essai ne prouve pas** : le comportement du VRAI Grist et du vrai GFS (leur propre politique sur le cadre, l'accès réel). Avant de publier : ouvrir le widget dans un vrai Grist, console ouverte, et chercher « Content Security Policy » /
« Refused to ». Historique : `CLAUDE.md` §7 piège n°51 et `TEST_PROTOCOL.md` bug réel n°57.

## Politique de sécurité du contenu (`index.html`)

```
node dev-tests/test-csp.js
```

La balise `<meta http-equiv="Content-Security-Policy">` d'`index.html` : une seule, dans `<head>`, avant toute balise de script, de feuille ou de style ; les directives exactes
(`default-src 'none'`, `script-src` = `'self'` + `'unsafe-eval'` (REQUIS : `grist-plugin-api.js` de Grist s'exécute par `eval`) + deux adresses entières (l'API de Grist, PptxGenJS chez jsDelivr), jamais `'unsafe-inline'`/`'wasm-unsafe-eval'`/`https:` ouvert/joker/`data:`/`blob:`/`http:`, `form-action 'none'`, `worker-src 'self' blob:` gardé : pdf.js, l'extension de GFS, peut lancer un Worker) ;
**aucun script en ligne** (l'`importmap` de DuckDB, seul script en ligne, a disparu avec lui le 23/12/2026, et son empreinte avec) ; aucun
`on…=`, `javascript:`, `<style>` ni `<iframe>` ; `frame-ancestors`/`report-uri`/`sandbox` absents (ignorés dans une balise `<meta>`). Ce que la politique laisse passer ou bloque se mesure dans un navigateur :

- **Servir avec `Access-Control-Allow-Origin: *`** et ouvrir `index.html` (faux `grist` posé par la route, comme pour le chargeur) en page directe puis dans un
  `<iframe sandbox="allow-scripts allow-downloads">` ; écouter `securitypolicyviolation` (`document.addEventListener`, ajouté par `page.addInitScript`) et attendre 0 violation sur le parcours : 22 types de tuile,
  6 000 lignes calculées dans la page, fenêtre du kit, menus, exports Excel / PPTX (vraie bibliothèque servie à la place de jsDelivr, `context.route()`) / PDF, extension à bonne puis à fausse empreinte.
- **Prouver que la politique bloque** : `page.evaluate` de Playwright CONTOURNE la politique (`eval` y paraît permis) — la sonde doit être un fichier SERVI par le site (`/__probe.js`, `<script src>`) qui tente `eval`, `new Function`,
  un script et un gestionnaire en ligne, et lit `securitypolicyviolation`. Mesuré le 18/11 : `eval`/`new Function` bloqués, depuis le 19/11 permis exprès (`'unsafe-eval'`, voir plus haut) ; script et gestionnaire en ligne toujours bloqués.
- Piège : une extension de GFS d'essai se sert par `context.route('https://gfs.test/…')` avec `access-control-allow-origin: *` (sinon l'empreinte `integrity` refuse la réponse).

Voir `CLAUDE.md` §7 piège n°50.

## Aides communes aux essais (`dev-tests/lib/helpers.js`)

`test-layouts.js` et `test-styles.js` en tirent ce qu'ils recopiaient à l'identique : lecture d'un fichier du dépôt (`read`), lecteur de
règles CSS (`parseCssRules`) et le vrai `js/grist-api.js` branché sur un faux `grist` qui tient `BI_Dashboard_Config` en mémoire
(`loadApiWithFakeConfigTable`). `readCharts()` lit les six fichiers du rendu des tuiles (`js/charts-core.js`, `charts-cards.js`, `charts-cloud.js`, `charts-extra.js`, `charts-targets.js`, `charts.js`) bout à bout : `test-data.js` et `test-styles.js` s'en servent pour tout contrôle fait sur le texte du rendu. `readMain()` fait de même pour les neuf fichiers de `js/main*.js` (`main-core.js` … `main-session.js`, puis `main.js`) : `test-data.js`, `test-styles.js` et `test-layouts.js` s'en servent pour tout contrôle fait sur le texte du démarrage de l'interface. Un nouvel essai qui a besoin de l'un d'eux l'importe d'ici plutôt que de le recopier (l'audit `gwaudit`
compte les blocs dupliqués, A-DUP-01).

## Style global des tuiles (Node, aucune dépendance)

```
node dev-tests/test-styles.js
```

`js/styles.js` (registre, passe sur les options ECharts de chaque style, dégradés, couleurs, options d'affichage), `css/dash-styles.css`
(jetons complets en clair et en sombre — un seul bloc pour `console`, toujours sombre —, contrastes, le verre contre sa pire carte
translucide, règles des deux options), le réglage du store (style et options), l'aller-retour de la configuration par le vrai
`js/grist-api.js` (faux `grist`) et le câblage d'`index.html`/`harness.html`. Le rendu à l'écran (cartes, graphiques,
menu Réglages, cadre isolé) se rejoue dans un navigateur : voir `HYPOTHESES.md`.

## Dispositions de page (Node, aucune dépendance)

```
node dev-tests/test-layouts.js
```

`js/layouts.js` (registre et seuils de largeur, largeurs qui remplissent toujours la ligne, plan de chaque disposition pour 0 à 13 chiffres et
0 à 14 graphiques, vedette, Rail avec ou sans colonne de gauche, ordre affiché, cible des flèches ◀ ▶, miniatures), le réglage PAR PAGE du store
(`setPageLayout`, configuration hostile assainie par `setPages`), l'aller-retour de la configuration par le vrai `js/grist-api.js` (faux `grist`),
`css/layouts.css` (trois seuils `@container` égaux à `minWidthOf`, `--lu` = 28 px, règles communes de 640 et de 900 px identiques, jamais de
`min-height`, contrastes AA) et le câblage d'`index.html`/`harness.html`. Le rendu à l'écran (les quatre dispositions en clair et en sombre, avec
chaque style, les seuils de largeur, la stabilité des hauteurs, le mode Édition, la tuile agrandie, le cadre isolé) se rejoue dans un navigateur :
voir `HYPOTHESES.md`. Une feuille `harness.html` à jour demande aussi son `<link>` dans l'en-tête (`sync-harness.js` ne régénère que le corps).

## Harness visuelle (navigateur, sans document Grist)

`dev-tests/harness.html` charge les mêmes fichiers `index.html`/`css`/`js` que le widget réel
(y compris `js/vendor/echarts/echarts.min.js` — ECharts est embarqué dans le repo, plus de CDN
externe), mais remplace `grist-plugin-api.js` par `grist-stub.js` : un faux `window.grist` qui
simule `docApi.listTables` / `fetchTable` / `applyUserActions`
(`AddTable`/`AddRecord`/`UpdateRecord`/`RemoveRecord`/`AddColumn`/`RenameTable`) en mémoire, sans
persister sur disque — un `page.reload()` y perd donc tout, contrairement à un vrai document Grist.
Le widget se connecte automatiquement à la 1re table du document au démarrage (voir
`js/grist-api.js:listAvailableTables`/`js/main.js:bootstrap`) — il ne crée plus lui-même aucune
table de données (retrait de `BI_StressTest`, 2026-10-21, voir CLAUDE.md §1/§3/§7/§8), pas de
"table liée" figée. Ce harnais préremplit le mock avec une petite table `Ventes` de démonstration
(`window.__gristStubPreseed` en tête de `harness.html`) pour qu'un simple double-clic affiche un
dashboard non vide ; pour un volume réaliste (~47 000 lignes), préremplir soi-même via
`js/demo-data.js` dans un script Playwright ad hoc (voir plus bas).

Deux ajouts du faux Grist pour « Mots-clés des publications » (18/11/2026) : `getAccessToken(options)` rend
`{token, baseUrl: <origine de la page>/_stub/api/docs/stub, ttlMsecs, readOnly}` (ou lève une erreur si
`window.__gristStubNoToken` est posé, pour jouer « GFS sans la capacité `jeton` »), et `AddColumn` rend `{colRef, colId}`.
Rien de cela ne prouve la forme réelle de la réponse de Grist (HYPOTHESES.md). L'essai navigateur de cette fenêtre
(scripts Playwright non committés, comme les autres) sert le dépôt par un petit serveur HTTP qui répond aussi aux
téléchargements `/_stub/api/docs/stub/attachments/<id>/download` avec de vrais PDF (reportlab) et au fichier
`prototype/vendor/pdfjs/1.0.0/pdfjs.js` de GFS (son `integrity` sert à `attach` d'un faux lien :
`GristBI.extensions.attach(Promise.resolve({ hosted: true, ready, library, onExtensions, install }))`) ; pour que le cadre
`sandbox="allow-scripts"` (origine `null`) joigne `127.0.0.1`, lancer Chromium avec
`--disable-features=PrivateNetworkAccessForNavigations,PrivateNetworkAccessForWorkers,PrivateNetworkAccessSendPreflights,PrivateNetworkAccessRespectPreflightResults,BlockInsecurePrivateNetworkRequests,LocalNetworkAccessChecks`.

Ouvrir `dev-tests/harness.html` directement dans un navigateur (double-clic) : pas de build, pas de
serveur requis pour l'essentiel des tests. **Exception : `js/modules.js`** (le kit : ambiance,
fenêtres, lien avec GFS) est un module ES, bloqué par CORS sur `file://` (origine `"null"`) : le
chargeur le dit (`LOADER_FAILED`) et chaque appelant prend son repli ; un essai qui l'exerce
réellement sert le dépôt par un petit serveur HTTP local (`http.createServer` de Node, sans
dépendance) plutôt que `file://`, comme `test-browser.js`.

**Ce que ce mock NE prouve PAS** : le comportement réel de `grist.docApi` dans un vrai document
Grist (voir `HYPOTHESES.md` à la racine, section "Points à valider en conditions réelles").
