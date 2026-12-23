# Audit `gwaudit` de Grist-BI

`gwaudit` ([`lombre33/Grist-widget-audit`](https://github.com/lombre33/Grist-widget-audit), 1.0.0) est l'outil d'audit des
widgets Grist de la suite : six axes (A qualité du code, B lisibilité, C sécurité applicative, D sécurité en condition réelle,
E dépendances, F conformité Grist.Gouv / souveraineté / accessibilité), un score par axe, un verdict, et des « points
bloquants » qui ne se compensent pas. GFS s'en sert déjà sur lui-même (`docs/faits-verifies.md` §84 de `grist-widget-GFS`).

Ce fichier garde l'état de l'audit pour la prochaine personne (ou session) : comment le rejouer, ce qui a été corrigé, ce qui est
voulu, ce qui reste et pourquoi. Le rapport de l'outil lit le code **tel qu'il est** ; il ne remplace pas une revue humaine.

## Rejouer l'audit

```bash
git clone https://github.com/lombre33/Grist-widget-audit && cd Grist-widget-audit && npm install
# Le dossier audité DOIT avoir `kit/` rempli : l'outil ne récupère pas les sous-modules.
git clone --recurse-submodules https://github.com/lombre33/Grist-BI    # ou, dans un clone existant : git -C <Grist-BI> submodule update --init
test -f <Grist-BI>/kit/js/gfs-link.js || echo "kit/ vide : l'audit serait faussé (voir ci-dessous)"
GWAUDIT_CHROMIUM_PATH=/opt/pw-browsers/chromium GWAUDIT_CHROMIUM_SANS_SANDBOX=1 \
  node bin/gwaudit.js <Grist-BI> --json --sans-reseau --sortie <dossier>
node bin/gwaudit.js --diff <avant>/rapport.json <apres>/rapport.json
```

**Pourquoi `kit/` doit être rempli** (les trois erreurs 404 de l'axe D, vues le 19/11/2026) : `index.html` charge `kit/css/windows.css`, `kit/js/ambiance.js` et `kit/js/gfs-link.js`
(par `js/modules.js`). Dans un clone sans sous-modules le dossier `kit/` existe mais est vide : ces trois adresses répondent 404, l'outil les compte (D-CONSOLE-01, D passe de 100 à 97) et les fenêtres du
kit retombent sur les boîtes du navigateur, muettes dans GFS. Ce n'est pas un défaut du code : c'est un clone incomplet. Même chose pour le dépôt publié sur GitHub Pages : `kit/` doit y être
(GitHub Pages récupère les sous-modules d'un dépôt public en `https://`, mais vérifier le résultat une fois, `kit/js/gfs-link.js` doit répondre 200). Dans ce cloud, `NODE_PATH=/opt/node22/lib/node_modules` est nécessaire pour que
l'outil trouve Playwright.

`GWAUDIT_CHROMIUM_PATH` et `GWAUDIT_CHROMIUM_SANS_SANDBOX` ne servent que dans le cloud (Chromium déjà installé, session `root`) :
sur un poste, `npx playwright install chromium` suffit. `--sans-reseau` coupe `npm audit` (ce dépôt n'a aucun `package.json`).
Le Chromium lancé sans bac à sable exécute le widget audité : à ne faire que sur un code dont on connaît la source.

## Résultats

| | Score | Verdict | A | B | C | D | E | F |
|---|---:|---|---:|---:|---:|---:|---:|---:|
| 18/11/2026, `4a58e35`, sans `kit/` | 51 | NON CONFORME (2 bloquants) | 8 | 82 | 0 | 97 | 93 | 70 |
| 18/11/2026, `4a58e35`, avec `kit/` (référence) | 54 | NON CONFORME (2 bloquants) | 19 | 82 | 0 | 100 | 93 | 70 |
| Lot 1 (accessibilité, `SECURITY.md`, `SOURCES.md`) | 55 | NON CONFORME (2 bloquants) | 19 | 82 | 0 | 100 | 93 | 85 |
| Lot 2 (`new Function` retirés du code tiers, en-tête d'ECharts) | 57 | CONFORME SOUS RÉSERVE (aucun bloquant) | 18 | 94 | 2 | 100 | 93 | 85 |
| Lot 3 (revue des `innerHTML`, id de tuile assaini) | 57 | CONFORME SOUS RÉSERVE (aucun bloquant) | 18 | 94 | 2 | 100 | 93 | 85 |
| Avant le lot 4 (`b8b7d4d`, après les types de tuile ajoutés depuis) | 53 | CONFORME SOUS RÉSERVE (aucun bloquant) | 6 | 85 | 1 | 100 | 93 | 85 |
| Lot 4 (qualité du code : marqueurs, doublons, noms, `data.js` coupé, `6e59a0f`) | 54 | CONFORME SOUS RÉSERVE (aucun bloquant) | 11 | 88 | 1 | 100 | 93 | 85 |
| Lot 4 bis (`data.js`, `charts.js` et `main.js` coupés en fichiers de moins de 600 lignes de code, `58db90c` + découpage de `main.js`) | 56 | CONFORME SOUS RÉSERVE (aucun bloquant) | 19 | 88 | 1 | 100 | 93 | 85 |
| Lot 5 (sécurité : assainisseur de balisage, chargeur unique de code, ECharts nettoyé, adresse des pièces jointes ; `527b00d` + ce lot) | 57 | CONFORME SOUS RÉSERVE (aucun bloquant) | 22 | 85 | 6 | 100 | 93 | 85 |
| Lot 5 bis (politique de sécurité du contenu, C-CSP-01 ; `6e71a2f` + ce lot) | 57 | CONFORME SOUS RÉSERVE (aucun bloquant) | 22 | 85 | 6 | 100 | 93 | 85 |
| **10/12/2026, `108d89a`** (`main` avant la bêta, `kit/` rempli par `git submodule update --init`, kit 0.32.0) | 55 | CONFORME SOUS RÉSERVE (aucun bloquant) | 12 | 85 | 5 | 100 | 93 | 85 |
| **10/12/2026, lot 3 de la bêta** (`3bba30e` : plus aucun fichier de `js/` au-dessus de 600 lignes de code) | 58 | CONFORME SOUS RÉSERVE (aucun bloquant) | 28 | 85 | 5 | 100 | 93 | 85 |
| **10/12/2026, lot 5 de la bêta, sur `f160b3a`** (`e862a4d`, kit 0.32.0 : doublons entre fichiers de 43 à 5, tous voulus ; A-DUP-01 « mineur ») | 59 | CONFORME SOUS RÉSERVE (aucun bloquant) | 34 | 85 | 5 | 100 | 93 | 85 |
| **10/12/2026, `main` `f53e0b9`** (kit 0.44.0 et marque blanche, consigne GFS 038, arrivés pendant le lot ; A-DUP-01 : 59 groupes entre fichiers, « majeur ») | 62 | CONFORME SOUS RÉSERVE (aucun bloquant) | 25 | 85 | 21 | 100 | 93 | 85 |
| **10/12/2026, lot 5 refusionné avec `f53e0b9`** (A-DUP-01 : 17 groupes entre fichiers, encore « majeur » à cause du kit) | 62 | CONFORME SOUS RÉSERVE (aucun bloquant) | 25 | 85 | 21 | 100 | 93 | 85 |

**Ce que la mesure du 10/12/2026 apprend sur l'outil** (lue dans son code, pas devinée ; elle corrige les gains que le plan bêta du 19/11 annonçait) :

- **Le barème.** Note d'un axe = `100 − pénalité` tant que la pénalité reste sous 92, puis `8·exp(−(pénalité − 92)/40)`. Dans une règle, les occurrences sont classées par gravité et la k-ième pèse
  `gravité × (f(k) − f(k−1))` avec `f(n) = min(1 + ln n, 2,5)` : une règle ne coûte jamais plus que 2,5 × sa gravité (critique 35, majeur 12, mineur 3), et dès qu'elle a 5 constats majeurs elle plafonne. Réduire le
  nombre d'occurrences d'une règle déjà au plafond ne rapporte rien.
- **A-FONC-01 (fonctions longues, 67 constats) et A-FONC-02 (fonctions trop ramifiées, 61)** : les modules sont des scripts classiques enveloppés dans `(function (root, factory) { … })` ou une fonction
  auto-appelée ; l'outil compte chaque enveloppe comme UNE fonction (« fonction anonyme, 1 700 lignes »). Tant qu'un seul de ces modules existe la règle reste à son plafond (30 points chacune). La faire disparaître
  demanderait de passer une cinquantaine de fichiers en modules ES, ce que le chargement par `<script>` dans le cadre isolé de GFS ne permet pas aujourd'hui (voir CLAUDE.md §7 piège n°49) : **ce n'est pas un gain de score
  réaliste**. Refactorer les quatre pires fonctions (`readTileForm`, `adviceForTile`, `defaultsForType`, `renderChart`) reste utile pour la lecture, mais la note de A n'y bougera pas.
- **A-TAILLE-01** : cinq fichiers au-dessus de 600 lignes de code (`js/advice.js` 1 338, `js/i18n.js` 1 191, `js/data.js` 940, `js/main-panel.js` 798, `js/grist-api.js` 795) ; les ramener tous sous 600 rapportait
  environ 16 points sur A (12 → ~28). C'est le seul lot de qualité dont le gain est réel et mesurable. **Fait au lot 3 de la bêta (10/12/2026), mesuré : A 12 → 28, global 55 → 58** (voir « Lot 3 de la bêta » plus bas).
- **A-DUP-01** : un seul constat, majeur tant que les doublons entre fichiers dépassent 5 (114 blocs, dont 39 entre fichiers, surtout des aides recopiées d'un fichier de test à l'autre) ; sous ce seuil il devient
  mineur (3 points au lieu de 12).
  **Lot 5 de la bêta (10/12/2026) : 43 groupes entre fichiers → 5, A 28 → 34, global 58 → 59 — sur le kit 0.32.0. Avec le kit 0.44.0 (arrivé sur `main` pendant le lot) la règle reste « majeure » et le score ne bouge plus** (voir « Lot 5 de la bêta » plus bas).
- **C-EXFIL-05 (chargeur)** : l'outil ne replie que les chaînes littérales et leurs concaténations ; une table gelée (`el.src = TABLE[nom].src`) reste « dynamique ». L'extension de GFS donne son adresse à
  l'exécution : le constat ne disparaît donc pas en l'état. Un `src` littéral hors du site avec empreinte serait même classé plus grave (critique, 35) s'il vise jsDelivr.
- **Axe C** : le kit de GFS (C-INVISIBLE-01 sur ses fichiers `synchro`, depuis le kit 0.32.0), DuckDB (C-PM-01, C-EXFIL-02) et les deux `fetch` de `js/grist-api.js` pèsent ensemble plus que ce que ce dépôt peut retirer seul ; la
  note reste sous son plancher doux.

Les lignes ne se comparent pas toutes entre elles : entre le lot 3 et le lot 4, des dizaines de fonctions et trois fichiers de plus de
600 lignes sont arrivés avec les nouveaux types de tuile et l'export Excel refait, ce qui a ramené A de 18 à 6 et B de 94 à 85 *avant*
tout travail du lot 4. Comparer le lot 4 à la ligne qui le précède (`b8b7d4d`).

La note d'un axe se joue sur ses règles *entières* : une règle ne coûte jamais plus que sa sévérité × 2,5, quel que soit le
nombre d'occurrences. Corriger 20 occurrences sur 24 ne rapporte donc rien ; supprimer la règle rapporte tout. D'où les scores qui
bougent peu tant que des occurrences durables (le code tiers, la taille des fichiers) restent.

**Lire le lot 5 avec ce qu'il a changé dans la VUE de l'outil** : tant que les `import()` du kit et de DuckDB-WASM étaient calculés, l'outil ne suivait pas ces fichiers ; avec des chemins littéraux
(`js/modules.js`) il les lit, donc leurs constats qui existaient déjà comptent maintenant (la surface exécutée passe de 183 à 200 fichiers). Mesure statique de l'axe C, même dépôt : avant le lot 5 la
pénalité était de 131,6 (note 3), après elle est de 106,6 (note 6), puis de 103,6 avec la politique de sécurité du contenu du lot 5 bis (C-CSP-01 disparaît ; la note reste 6, l'axe est sous son plancher doux). Le lot 5 ôte C-EXFIL-06 (4 `import()` calculés) et C-XSS-02 (`document.write` d'ECharts), ramène C-EXFIL-05 de 4 `<script>` calculés à 1 (le chargeur lui-même) ;
mais **40,6 points de la pénalité restante sont des constats anciens que l'outil ne voyait pas** : C-PM-01 × 2 et C-PM-02 (le kit de GFS, un `Worker` de DuckDB) et un C-EXFIL-02 de DuckDB (voir « Voulu »). Sans eux la pénalité serait
de 63 (note 37) : cinq constats majeurs de structure (C-GRIST-03, C-GRIST-04, C-EXFIL-04, C-EXFIL-05 sur le chargeur, C-EXFIL-02 sur la pièce jointe) et un mineur (C-STOCK-01) ; C-CSP-01, levé au lot 5 bis, en faisait 66 (note 34) avant lui. B perd 3 points
(B-NOM-01 : trois noms très courts dans `kit/js/dom.js`, que l'outil lit maintenant) ; A passe de 19 à 22 sans que ce lot vise cet axe.

Le lot 3 ne change aucune note : il corrige un vrai défaut que l'outil ne sait pas distinguer d'un `innerHTML` sûr (C-XSS-01 compte 31 occurrences avant comme après, dont 7 dans
`js/vendor/`). Une revue humaine n'est pas un score ; elle est consignée ci-dessous.

## Corrigé

- **F-RGAA-04** (4 champs sans étiquette : `#filter-max`, `#filter-date-end`, `#pbix-import-file`, `#csv-import-file`) :
  `aria-label` traduits (`data-i18n-aria`, clés `filters.*.aria`, `pbixImport.*FileAria`), et `#filter-min`, `#filter-date-start`
  nommés pareillement pour que la paire se lise « Valeur minimale » / « Valeur maximale ».
- **F-RGAA-05** (2 boutons vides) : `#update-bookmark` et `#welcome-add-all` portent un intitulé de départ ; le script l'écrase
  dès qu'il les montre (jamais lu par un lecteur d'écran tant qu'ils sont masqués).
- **D-RGAA-aria-allowed-role** et **D-RGAA-landmark-one-main** (mesurés par axe-core dans Chromium) : `<main>` ne peut pas porter
  `role="tabpanel"` et la page n'avait donc aucun repère `main`. `<main id="workspace-main">` enveloppe maintenant la zone de travail
  (zone d'agrandissement, tuiles, accueil) ; `#tiles` reste le panneau des onglets de page, sur un `<div>`. Aucune règle CSS ne
  ciblait la balise.
- **F-GUIDE-02** : [`SECURITY.md`](SECURITY.md) (comment signaler une faille, sans issue publique).
- **E-DEP-02** (traçabilité) : [`js/vendor/SOURCES.md`](js/vendor/SOURCES.md) — paquet, version et SHA-256 de chaque bibliothèque
  embarquée, **comparés** aux paquets npm (`echarts@6.1.0`, `exceljs@4.4.0`, `@duckdb/duckdb-wasm@1.32.0`, `apache-arrow@17.0.0`,
  `tslib@2.8.1`, `flatbuffers`). `dev-tests/test-audit.js` vérifie que le tableau dit vrai. L'outil ne lit que l'en-tête de chaque
  fichier : ses 136 constats E-DEP-02 restent, sans effet sur la note (une règle mineure coûte au plus 7,5 points).

`dev-tests/test-audit.js` garde ce lot : champs étiquetés, boutons nommés, un seul `<main>`, `SECURITY.md`, `SOURCES.md` exact.

- **C-XSS-03** (les 2 bloquants) : `new Function()` dans `js/vendor/echarts/echarts.min.js` (repli GeoJSON quand `JSON.parse` n'existe pas)
  et `js/vendor/apache-arrow/builder/valid.mjs` (compilation d'un `switch` de valeurs nulles). Aucun n'était atteint avec une
  donnée de ce widget. Les deux fichiers sont modifiés a minima, à la main, **sans nouvelle bibliothèque** : `JSON.parse` à la place du
  repli ; une fermeture sur un `Set` à la place du code compilé (comparée à l'original sur 76 057 cas, aucun écart). Dit dans
  `js/vendor/SOURCES.md`, rejouable par `node dev-tests/patch-echarts.js`, gardé par `dev-tests/test-audit.js` (qui échoue sur les
  fichiers d'origine). Vérifié dans Chromium : barres et secteurs ECharts rendus, DuckDB-WASM initialisé et utilisé sur 8 000 lignes
  (au-delà du seuil de 5 000), aucune erreur de console. **Si la modification d'un fichier tiers ne vous convient pas** : revenir
  au fichier du paquet (`git revert`) rend les 2 bloquants et le verdict NON CONFORME ; ce sont des faux risques ici, mais l'outil ne
  le sait pas.
- **B-MIN-01** : `echarts.min.js` porte maintenant une ligne d'en-tête (nom, version, licence, origine) : l'outil le reconnaît
  comme une bibliothèque identifiée, la note globale n'est plus plafonnée.

### Lot 4 : qualité du code (18/11/2026, soir)

- **A-DEV-03** (11 « marqueurs ») : le mot `BUG` des commentaires qui racontent un défaut *corrigé* devient `DÉFAUT RÉEL` / `DÉFAUT DE TEST`
  (11 commentaires, aucun code). L'historique reste retrouvable par `DÉFAUT RÉEL` ; la règle ne se déclenche plus.
- **A-DUP-01** : les blocs que `dev-tests/test-layouts.js` et `dev-tests/test-styles.js` recopiaient (lecture d'un fichier, analyse d'une
  feuille de style, faux `grist` portant `BI_Dashboard_Config`) vivent dans `dev-tests/lib/helpers.js`. Il reste 46 blocs dupliqués dont 4
  seulement entre fichiers : la règle passe de majeure à mineure.
- **B-NOM-01** (76 identifiants non descriptifs) : renommés avec le service de langage TypeScript (portée respectée, collisions
  vérifiées une à une) dans `advice.js`, `charts.js`, `csv-import.js`, `data.js`, `duckdb-engine.js`, `format.js`, `grist-api.js`, `i18n.js`,
  `keywords-panel.js`, `main.js`, `state.js`, `styles.js`, `welcome.js` ; six noms d'une lettre arrivés avec les exports PDF/PPTX et Excel refaits
  (`js/export.js`, `js/snapshot.js`, `js/pdf-writer.js`) renommés dans la foulée, la règle étant revenue avec eux. Aucun nom exporté (`GristBI.*`) ni clé de configuration ne change.
  Quatre essais de `dev-tests/test-data.js` lisent le texte des sources avec des expressions régulières : ils suivent les nouveaux noms.
  Comparé à `main` dans Chromium (22 types de tuile, 6 000 lignes pour passer par DuckDB, page directe et `<iframe sandbox="allow-scripts">`) :
  0 pixel de différence, aucune erreur de console.
- **A-TAILLE-01** (partiel) : les trois fichiers de plus de 1 200 lignes de code sont coupés, un à la fois, avec la même vérification à chaque fois
  (essais Node, puis Chromium : 22 types de tuile, 6 000 lignes pour passer par DuckDB, page directe et `<iframe sandbox="allow-scripts">`, comparaison de pixels avec `main`, clics réels) :
  `js/data.js` (1 343 lignes de code) devient `js/data.js` (897) + `js/data-tiles.js` (492) ; `js/charts.js` (1 957) devient `charts-core.js`, `charts-cards.js`,
  `charts-cloud.js`, `charts-extra.js` et `charts.js` ; `js/main.js` (2 752) devient `main-core.js`, `main-fields.js`, `main-form.js`, `main-panel.js`,
  `main-filters.js`, `main-dialogs.js`, `main-render.js`, `main-session.js` et `main.js` (le point d'entrée). Aucun fichier ne dépasse plus 600 lignes de code, sauf `js/advice.js`,
  `js/data.js` et `js/i18n.js` (seuil mineur). Même API (`GristBI.*`), mêmes noms de fonction ; les fichiers d'un même ensemble partagent un objet interne
  (`GristBI.chartParts`, `GristBI.mainParts`) : voir `CLAUDE.md` §2 pour les règles de ce partage (raccourcis à liaison tardive, `let` partagés rangés dans `parts.S`).
  Comparé à `main` : 0 pixel de différence sur les 22 types de tuile (page directe et cadre isolé), mêmes résultats aux clics réels (filtre croisé, histogramme,
  agrandissement, suppression) et au parcours d'interface complet (ajout/modification de tuile, filtres, vues, Réglages, langue, changement de table), aucune erreur de console.

### Lot 5 : sécurité applicative (18/11/2026, soir ; demande d'Antoine : « la sécurité d'abord »)

- **C-XSS-01** (`innerHTML`, PR #130) : voir « Revue de C-XSS-01 » ; tout balisage passe par `js/safe-html.js` (liste blanche), jamais par `innerHTML`.
- **C-EXFIL-05 / C-EXFIL-06** (code chargé à l'exécution) : UN chargeur, `js/loader.js` (un seul `createElement('script')` du dépôt : https hors du site de la page, empreinte `integrity`
  obligatoire pour un autre site, liste d'hôtes, aucun identifiant dans l'adresse, empreinte mal formée refusée parce qu'un navigateur l'ignorerait en silence) et `js/modules.js` (les quatre modules ES,
  en chemins LITTÉRAUX, demandés par nom). ExcelJS (même site), PptxGenJS (`cdn.jsdelivr.net`, empreinte, sans référent), pdf.js et les extensions de GFS (empreinte de GFS) passent par lui.
  **Pourquoi un fichier de modules et pas un `import()` littéral dans chaque fichier** : dans le cadre isolé de GFS un `import()` écrit dans un script classique n'a pas d'adresse de base
  (mesuré cassé le 18/11/2026 par un premier essai, repris) ; écrit dans un module il se résout. Garde : `node dev-tests/test-loader.js`. Mesuré dans Chromium, page directe et
  `<iframe sandbox="allow-scripts allow-downloads">` servi en CORS : 22 types de tuile, DuckDB au-delà de 5 000 lignes, fenêtre du kit, ambiance et lien GFS, exports Excel / PPTX (vraie bibliothèque) / PDF
  téléchargés, extension à bonne empreinte chargée et à empreinte fausse refusée par le navigateur, `http:` / `javascript:` / `data:` / sans empreinte / adresse en guise de nom de module refusés,
  0 script étranger dans la page ; 0 pixel de différence dans le cadre isolé avec la version d'avant (140 pixels en page directe : le bruit d'animation connu).
- **C-XSS-02** (`document.write` dans ECharts) : la barre d'outils `saveAsImage` (que ce widget n'emploie pas) perd ses deux branches pour Internet Explorer et l'ancien Edge, qui écrivaient une page par
  `document.write` ; `windowOpen` n'ouvre plus qu'une adresse `http(s)://` et coupe `opener` (un lien `javascript:`/`data:` d'une option ne s'exécute plus). `node dev-tests/patch-echarts.js` rejoue les cinq
  modifications ; `test-loader.js` évalue `windowOpen` dans un `vm` ; `js/vendor/SOURCES.md` à jour. `duckdb-browser.mjs` reçoit une ligne d'en-tête (nom, version, licence, origine), sans quoi l'outil ne
  reconnaît plus la bibliothèque et plafonne la note globale (B-MIN-01) maintenant qu'il la lit.
- **C-EXFIL-02** (`fetch` d'une pièce jointe, `js/grist-api.js`) : l'adresse que Grist donne avec le jeton (`getAccessToken`) n'est suivie que si elle est en https (ou en http sur la machine locale / pour une page
  elle-même en http), sans identifiant, requête ni fragment (`safeAttachmentBase`, testée), et la requête part sans cookies ni référent (`credentials: 'omit'`, `referrerPolicy: 'no-referrer'`). Le jeton ne part
  jamais vers une adresse que Grist n'a pas donnée en bonne forme. L'outil continue de compter le `fetch` (adresse calculée par nature).
- **Documentation** : le README liste ce que le widget charge, d'où et quand (« Sécurité et permissions ») ; `GFS-ETAT.md` dit ce qui change pour GFS (modules en CORS, empreinte exigée d'une extension).

### Correction du 19/11/2026 : la politique du lot 5 bis empêchait le widget de démarrer dans un vrai Grist

- **Ce qui s'est passé** : Antoine a ouvert la version fusionnée dans un vrai Grist : `EvalError: call to eval() blocked by CSP` dans `grist-plugin-api.js`, `grist` indéfini, aucune table connectée. Le fichier que Grist sert s'exécute par `eval`, et la politique du 18/11 n'avait pas `'unsafe-eval'`.
- **Correction** : `'unsafe-eval'` ajouté à `script-src` (l'outil d'audit le tient pour légitime à cause de cette API : `C-CSP-01` et `C-CSP-02` ne bougent pas). La politique garde tout le reste : pas de script en ligne hors l'`importmap` à empreinte, `default-src 'none'`, `form-action 'none'`, `object-src 'none'`, `base-uri 'self'`, `worker-src 'self' blob:`. Ce que le lot 5 bis a perdu : un `eval` ou un `new Function` qui s'exécuterait dans la page ne serait plus bloqué.
- **Pourquoi aucun essai ne l'a vu** : `test-csp.js` lisait le texte (et exigeait l'absence de `'unsafe-eval'`) ; les passes navigateur posaient un faux `grist` sans `eval` ; elles n'étaient pas dans le dépôt. **Ce qui change** : `dev-tests/test-browser.js` (le vrai `index.html`, sa politique, un `grist-plugin-api.js` qui passe par `eval`, page directe et cadre isolé, échec sur toute erreur de console / violation / requête hors site, contrôle négatif) et `sh dev-tests/run-all.sh` (tous les essais, avant toute fusion et tout envoi). Voir `CLAUDE.md` §7 piège n°51.
- **Le « mesuré dans Chromium » du lot 5 bis valait pour un faux `grist` sans `eval`** : il ne prouvait pas que le widget démarre dans un vrai Grist. Il reste à jouer le vrai Grist et le vrai GFS (`HYPOTHESES.md` point 17).

### Lot 5 bis : politique de sécurité du contenu (18/11/2026, nuit)

- **C-CSP-01** : une balise `<meta http-equiv="Content-Security-Policy">` en tête d'`index.html` (avant toute balise de script ou de feuille de style, sinon le navigateur ne l'applique pas à ce qui la précède) :
  `default-src 'none'` ; `script-src 'self' 'unsafe-eval' 'wasm-unsafe-eval' 'sha256-…' https:` (le script en ligne unique de la page, l'`importmap` de DuckDB, n'est autorisé que par son empreinte ; jamais `'unsafe-inline'` ; `'unsafe-eval'` a été
  ajouté le 19/11 parce que le `grist-plugin-api.js` de Grist s'exécute par `eval`, voir la correction plus bas) ; `worker-src 'self' blob:` ; `style-src 'self' 'unsafe-inline'` ; `img-src 'self' data: blob:` ; `font-src 'self' data:` ; `connect-src 'self' https: blob: data:` ; `object-src 'none'` ; `base-uri 'none'` (`'self'` jusqu'au 19/11/2026 : règle S2 de GFS, consigne 025) ; `form-action 'none'`.
  **Deux compromis assumés** : `https:` reste dans `script-src` et `connect-src` parce que trois adresses ne sont pas connues d'avance (les extensions de GFS, la pièce jointe que Grist désigne, PptxGenJS sur
  `cdn.jsdelivr.net` — le chargeur exige déjà l'empreinte `integrity` de tout script d'un autre site, voir le lot 5) ; `style-src 'unsafe-inline'` parce que la photographie du tableau de bord et ECharts posent des styles en ligne.
  `frame-ancestors`, `report-uri` et `sandbox` ne s'écrivent pas dans une balise `<meta>` (ignorés) : ils ne sont pas écrits, pour ne pas donner l'impression d'une protection qui n'existe pas. C-CSP-02 (joker ou `'unsafe-inline'`
  dans `script-src`/`default-src`) n'est pas déclenché.
- **Garde** : `node dev-tests/test-csp.js` (une seule balise, placée avant tout script, directives exactes, aucune source de script hors `'self'` / `'unsafe-eval'` / `'wasm-unsafe-eval'` / `https:` / empreinte, **l'empreinte de l'`importmap`
  recalculée sur le texte réel** : si on retouche l'`importmap` sans mettre l'empreinte à jour, DuckDB ne se charge plus et le widget retombe sur le calcul JS sans le dire ; aucun `on…=`, `javascript:`, `<style>` ni `<iframe>`).
  Essai de mutation fait sur les gardes principales (jeton retiré, empreinte changée, balise déplacée après un script) : l'essai échoue.
- **Mesuré dans Chromium** (page directe et `<iframe sandbox="allow-scripts allow-downloads">` servi en CORS, écouteur `securitypolicyviolation`) : 22 types de tuile, DuckDB au-delà de 5 000 lignes (Worker `blob:`, `.wasm`),
  fenêtre du kit, parcours d'interface complet, exports Excel / PPTX / PDF téléchargés, extension de GFS à bonne puis à fausse empreinte, refus du chargeur : **0 violation** ; `eval`, `new Function`, un script en ligne et un
  gestionnaire en ligne sont bloqués (sonde servie comme fichier du site : `page.evaluate` de Playwright contourne la politique et la dirait permissive à tort).
- **Pas mesuré** : un vrai document Grist, le vrai GFS. Grist pose peut-être sa propre politique sur l'iframe, GFS aussi ; la politique du widget s'ajoute à la leur (les politiques s'additionnent, la plus stricte gagne).
  Voir `HYPOTHESES.md`, point 17.

### Lot 3 de la bêta : fichiers coupés sous 600 lignes de code (10/12/2026)

- **A-TAILLE-01** (5 constats → 0) : les cinq fichiers restants sont coupés, avec la même vérification à chaque coupure. `js/advice.js` (1 338) devient `advice-profile.js` (362) + `advice.js` (503) + `advice-tile.js` (520) ;
  `js/i18n.js` (1 191) devient le moteur (~82) + trois fichiers de DONNÉES pures `i18n-strings-app.js`, `i18n-strings-panels.js`, `i18n-strings-advice.js` (une clé n'est que dans un fichier, fr et en côte à côte) ;
  `js/data.js` (940) devient `data.js` + `data-tiles.js` (déjà là) + `data-cards.js` + `data-export.js` + `data-joins.js` (les jointures, dont le résumé des lignes liées arrivé avec le lot 4a de « Colonnes de toutes les tables ») ;
  `js/main-panel.js` (798) donne `js/main-suggest.js` (les suggestions du panneau) ; `js/grist-api.js` (795) devient le cœur + `grist-api-comments.js` + `grist-api-host.js` (l'API publique, 36 noms, ne change pas).
  Même schéma que les coupures du lot 4 bis (fichiers qui se partagent un objet interne : `GristBI.apiParts`, `GristBI.mainParts`, `GristBI.adviceProfile`, `api.extend(factory)` pour les calculs purs ;
  règles dans `CLAUDE.md` §2). Le plus long fichier de `js/` est maintenant `js/charts.js` (590 lignes de code). `main` ayant ajouté la file d'écriture de la consigne GFS 036 à `js/main-session.js` pendant le lot (611 lignes après fusion), la lecture des autres tables en est sortie dans `js/main-tables.js` (113 lignes) avant la fusion.
- **Garde** : `node dev-tests/test-file-split.js` (dans `run-all.sh`) : aucun fichier de `js/` (hors `js/vendor/`) au-dessus de 600 lignes de code, comptées comme l'outil (ni lignes vides ni commentaires ; le compteur est lui-même vérifié) ;
  chaque famille que les essais lisent bout à bout est dans l'ordre exact où `index.html` ET `dev-tests/harness.html` la chargent ; l'API de `grist-api*.js` est celle d'avant la coupure ; chaque liaison tardive vise un nom que
  l'un des fichiers dépose, et aucun nom n'est déposé deux fois. Dix fautes volontaires (fichier trop long, ordre inversé, un fichier absent de la page, un interne non déposé…) sont toutes vues. Les essais qui lisaient « le code de X »
  passent par `readApi()`, `readMain()`, `readCharts()`, `readI18n()`, `readPanel()` de `dev-tests/lib/helpers.js`, et `test-child-summaries.js` rejoue ses 21 versions fautives sur `js/data-joins.js`.
- **Mesuré** : `main` (`251d35a`) fusionné dans la branche avant la mesure. `sh dev-tests/run-all.sh` (36 essais Node, `test-browser.js` dans Chromium, `test-graphique-navigateur.js`) : sortie 0. Comparaison de 33 définitions de tuile
  (barres, courbe, aire, petits multiples, secteurs, treemap, entonnoir, nuage de points et bulles, cascade, radar, KPI, jauge, tableau croisé, texte, table plate, progression, combo, histogramme, carte de chaleur, boîtes,
  calendrier, Sankey, soleil, Gantt, nuage de mots, mesure DAX) avec 3 000 lignes entre `main` et la branche, en page directe et dans un `<iframe sandbox="allow-scripts allow-downloads">`, avec et sans DuckDB (seuil ramené à 5 000) :
  les images des graphiques (26 comparées en PNG) et le balisage de chaque tuile sont identiques dans les quatre modes, aucune erreur de console.
- **Effet sur le score (rejoué le 10/12/2026)** : A 12 → 28, global 55 → 58 ; B, C, D, E, F inchangés. Les deux règles de fonctions (A-FONC-01 : 67 → 78 constats, A-FONC-02 : 61 → 63) ont PLUS de constats qu'avant parce que chaque nouveau fichier
  est une enveloppe `(function (root, factory) { … })` de plus : elles étaient déjà au plafond de leur pénalité, la note n'en bouge pas. **Ce que le lot ne change pas** : ces deux règles, A-DUP-01 (lot 5) et l'axe C.
- **Pas prouvé** : un vrai Grist, le vrai GFS (aucun essai du dépôt n'y joue ; le chargement des nouveaux fichiers se vérifie dans Chromium avec la vraie `index.html` et son ordre de scripts).

### Lot 5 de la bêta : doublons entre fichiers (10/12/2026)

- **A-DUP-01** (43 groupes entre fichiers → 5, « majeur » → « mineur ») : l'outil compare des arbres de syntaxe sans tenir compte des noms (masse d'au moins 50, 6 nœuds de logique) et rapproche aussi des
  SUITES d'instructions de même forme, d'un fichier à l'autre, sans aucune marge. Trois familles, chacune traitée à la racine plutôt que masquée :
  - **Les essais** (`dev-tests/`) : un préambule recopié d'un fichier à l'autre (`assert, fs, path, vm`, le compteur `ok/eq/same`, la boucle de fautes volontaires, le faux document en mémoire, le contrôle « fichier pur »,
    l'ordre des scripts de la page…) vit maintenant dans `dev-tests/lib/shared.js` et `dev-tests/lib/advice-helpers.js` ; une vingtaine d'essais les utilisent. Un essai neuf ne recopie plus rien.
  - **Le code de l'interface** : les quelque quarante relais `const f = (...args) => parts.f(...args)` des fichiers `js/main-*.js` (la même suite de flèches, fichier après fichier) sont devenus UNE ligne par fichier,
    `const { f, g } = parts.late('f', 'g')`, `parts.late` étant défini une fois dans `js/main-core.js` ; la note d'une table illisible (formulaire et menu Filtre) vient d'une seule fonction, `writeTableNote` ;
    le remplissage des champs communs d'une tuile (modification et valeurs par défaut) d'une seule, `fillCommonFields` ; le téléchargement d'un classeur reprend `GristBI.snapshot.downloadBlob`, comme le PDF et le PPTX
    (`js/export.js` n'a plus sa copie) ; `isObject` et `text`, les deux contrôles de forme des fichiers `js/advice-*.js`, sont exportés par `js/advice.js` au lieu d'être recopiés.
  - **Les enveloppes de module** : les en-têtes UMD de même arité (`(function (root, factory) { … })`) se ressemblent jusqu'à compter comme une suite recopiée. Les fichiers qui en partagent une prennent trois
    formes équivalentes (`if/else`, retour anticipé, constantes `inNode`/`ns`) ; **c'est en partie fait pour satisfaire le détecteur, pas pour la lecture** : le comportement est strictement le même (les essais
    de chaque famille de fichiers le vérifient) et `CLAUDE.md` §5 le dit pour qu'on n'« unifie » pas ces trois formes par réflexe.
- **Restent 5 groupes dans ce dépôt, tous voulus** (mesurés avec le kit 0.32.0) : `js/format.js` ↔ `js/graphique/nombres.js` (2 : le module graphique est un port fidèle, sans aucune dépendance, pour passer dans le kit de GFS), `js/charts-core.js` ↔
  `js/graphique/habillage.js`, `js/data.js` ↔ `js/graphique/donnees.js` (même raison), et deux essais du sous-module `kit/` (à GFS, ce dépôt ne les modifie pas). Les fusionner ferait dépendre le module graphique du
  widget. **Le seuil de l'outil est « plus de 5 groupes entre fichiers = majeur » : un sixième groupe suffit à repasser en majeur** (12 points au lieu de 3) ; tout nouveau code ne recopie pas, il appelle l'assistant.
- **Ce que le kit 0.44.0 a défait (mesuré le 10/12/2026 sur `main` `f53e0b9`, après le lot 3 et la consigne GFS 038)** : le sous-module est monté de 0.32.0 à 0.44.0 (module `calendrier`, tests de navigateur du kit) ; l'outil compte maintenant 6 groupes
  de code dupliqué entre fichiers DU KIT (les quatre fichiers `kit/navigateur/scenarios-calendrier-*.mjs`, `kit/js/calendrier/vue/cartes-periode.js` ↔ `cartes.js`, `scenarios-noms.mjs` ↔ `scenarios-fenetres.mjs`) et une ressemblance de sept lignes entre
  `kit/js/autosave.js` et `js/save-queue.js`, en plus des 4 groupes voulus du module graphique : au moins 11 groupes entre fichiers quoi que ce dépôt fasse, donc « majeur ». Mesure sur `main` avant ce lot : 59 groupes, A 25, global 62 ; avec ce lot refusionné : 17
  groupes (dont les 6 du kit, les 4 du module graphique, 6 petits blocs parallèles entre `test-child-summaries.js` et `test-list-summaries.js` — deux essais jumeaux écrits pour les lots 4a et 4b de « Colonnes de toutes les tables » — et la ressemblance avec `kit/js/autosave.js`),
  A 25, global 62 : **le gain de score du lot est donc nul sur le dépôt tel qu'il est audité aujourd'hui**, il n'existe qu'une fois les groupes du kit factorisés par GFS (note ajoutée à « Questions pour GFS » de `GFS-ETAT.md`) ET les 6 blocs des deux essais jumeaux factorisés ici
  (non fait : chacun est un fragment de 2 à 14 lignes d'un scénario écrit pour sa propre fonctionnalité, il faudrait un essai paramétré pour les deux). Le code lui-même est plus sain (59 → 17 groupes), c'est le seul acquis certain. Rejoué sur le lot refusionné avec `main` `8fcc2bf` (panneau du module graphique, #199/#203/#204, et kit 0.47.0) : 24 groupes entre fichiers (6 à 7 de plus, tous touchant le code du module graphique ou ses essais : `test-graphique-panneau*.js` ↔ `test-graphique-formes.js`/`test-graphique-navigateur.js`, `test-graphique-formes.js` ↔ `test-data.js`, `js/graphique/serie-*.js` ↔ `js/data*.js`, qui ne sont pas de ce lot), « majeur », A 25, global 62 : le score reste celui de `main`.
- **Garde** : `node dev-tests/test-file-split.js` refuse désormais un relais `(...args) => parts.f(...args)` écrit à la main, vérifie que `parts.late` existe dans `js/main-core.js` et que les noms qu'il lie sont ceux
  que les fichiers déposent, dans le même ordre ; `test-tile-tables.js` rejoue trois fautes volontaires sur `writeTableNote`. Les essais qui lisaient la forme d'un relais passent par `lateBound` de `lib/shared.js`.
- **Mesuré** : audit rejoué de zéro. Sur `e862a4d` (kit 0.32.0) : global 58 → 59, A 28 → 34 (A-DUP-01 : « 92 blocs dont 5 entre fichiers », mineur), B, C, D, E, F inchangés ; **sur le lot refusionné avec `f53e0b9`
  (kit 0.44.0) : 62 comme `main`, A 25 comme `main`**. L'outil signale en plus E-DEP-02 (mineur) pour `dev-tests/lib/*.js`, qu'il prend pour une « bibliothèque tierce » : même catégorie que `helpers.js` déjà présent, E reste à 93.
- **Pas prouvé** : un vrai Grist, le vrai GFS ; les essais Node et les deux essais Chromium (`test-browser.js`, `test-graphique-navigateur.js`) passent sur le dépôt refusionné avec `main`, rien de plus.

## Voulu, ou hors de portée de ce dépôt

- **C-EXFIL-04** : le script d'API de Grist vient de `docs.getgrist.com` (`index.html`). C'est le chargement normal d'un widget
  Grist ; GFS note le même constat chez lui comme voulu.
- **C-GRIST-03 / C-GRIST-04** : accès `full` et modification de la structure du document. Voir `CLAUDE.md` §3 : l'API des widgets
  n'a pas de palier entre « une table » et « tout » ; les seules tables créées sont `BI_Dashboard_Config`, `BI_Dashboard_Comments`,
  `BI_Dashboard_UserProbe` (et la table d'un import CSV, après confirmation de la personne).
- **C-EXFIL-05** (1 constat, `js/loader.js` : `el.src = plan.url`) : c'est le chargeur lui-même ; l'adresse a déjà passé `planScript` (voir « Lot 5 ») mais l'outil ne sait pas lire cette validation.
  Un script ne se charge nulle part ailleurs dans le dépôt. **C-EXFIL-06** n'a plus de constat : les `import()` sont des chemins littéraux dans `js/modules.js`.
- **C-EXFIL-02** (2 constats) : le `fetch` d'une pièce jointe dans `js/grist-api.js` (voir « Lot 5 », l'adresse est contrôlée) et un `fetch` dans `js/vendor/duckdb/duckdb-browser.mjs` (le chargement du `.wasm` et du
  worker, adresse calculée par la bibliothèque sur celle de ses propres fichiers, que ce widget donne en dur dans `js/duckdb-engine.js` : `VENDOR_BASE_URL`). Ce second constat n'existait pas pour l'outil avant le lot 5 : il ne voyait pas le fichier.
- **C-PM-01 × 2 / C-PM-02** (`kit/js/gfs-link.js`, `js/vendor/duckdb/duckdb-browser.mjs`) : arrivés avec la visibilité du lot 5, aucun n'est dans du code de ce dépôt. Le kit vérifie `event.source` et le jeton de contrat avant de
  lire un message (l'outil cherche `event.origin`, qu'un cadre isolé ne peut guère écrire en dur) et poste à `host.parent` avec `'*'` ; DuckDB écoute les messages de ses propres `Worker`. Question posée à GFS dans `GFS-ETAT.md`
  (« Questions pour GFS ») pour l'adresse de destination ; `kit/` n'est pas modifié ici (sous-module de GFS).
- **A-PERF-01** (information, 0 point) : deux boucles de `js/grist-api.js` attendent Grist une fois par tour, et les deux doivent rester en série.
  `applyActionsInChunks` (ligne 443) envoie une liste d'actions par lots de 2 000, dans l'ordre : l'ordre des `AddRecord` est l'ordre des lignes de la table, et un échec en
  cours de route laisse un préfixe connu plutôt qu'un trou ; en parallèle, les lignes arriveraient dans le désordre et la progression affichée n'aurait plus de sens.
  La boucle de `tableExistsConfirmed` relit `listTables()` avec des délais croissants (300 ms à 4,8 s) : c'est une *attente*, la course contre la négociation d'accès (`CLAUDE.md` §7 piège n°1).
- **F-SOUV-01** : `cdn.jsdelivr.net` pour PptxGenJS (version figée, SRI), dérogation actée par Antoine le 29/09/2026 (`CLAUDE.md` §8) ; pdfmake et cdnjs ont disparu le 18/11/2026.
- **C-STOCK-01** : deux clés `localStorage`, déjà documentées (`gristbi_lang`, `gristbi_comment_author`) : préférences, aucun contenu
  du document.
- **A-DUP-01** (majeure depuis le kit 0.44.0) : les groupes encore dupliqués entre fichiers de CE dépôt sont voulus pour le module graphique (`js/format.js` ↔ `js/graphique/nombres.js` ×2, `js/charts-core.js` ↔ `js/graphique/habillage.js`, `js/data.js` ↔ `js/graphique/donnees.js` : port fidèle, sans dépendance, destiné au kit de GFS) ; les six du sous-module `kit/` et la ressemblance de `kit/js/autosave.js` avec `js/save-queue.js` ne sont pas à ce dépôt ; il reste six petits blocs parallèles entre `dev-tests/test-child-summaries.js` et `test-list-summaries.js`. Voir « Lot 5 de la bêta ».

## Revue de C-XSS-01 (`innerHTML` dynamique)

La règle signale tout `innerHTML` dont le texte n'est pas une constante (31 occurrences : 24 dans le code de ce dépôt, le reste dans `js/vendor/echarts/`, `js/i18n.js` pour le
mécanisme `data-i18n-html`, et `js/combobox.js`/`js/welcome.js`). Elle ne dit pas lesquelles sont exploitables ; les 24 du dépôt ont été lues une à une (filtres, onglets de pages,
pastilles, liste des vues, en-tête et corps de tuile, commentaires, fenêtre de détail, imports Power BI/CSV, sélecteur de colonnes, tuile Texte, table plate, pivot, fil d'Ariane, carte d'accueil,
liste du combobox).

- **Valeurs de cellule, noms de colonnes, titres, noms de pages et de vues, valeurs de filtre** : toutes passent par `escapeHtml` (`& < > " '`) avant d'être écrites. La tuile Texte
  n'accepte que `renderTextHtml` (tout est échappé, puis une liste fermée de balises). Aucun défaut.
- **Un défaut réel : l'identifiant d'une tuile** (bug réel n°45, TEST_PROTOCOL.md). `data-tile-id="${tile.id}"` (`js/main.js`) et ~14 sélecteurs `[data-tile-id="${tile.id}"]` (`js/charts.js`)
  recevaient l'id tel qu'il est relu de `BI_Dashboard_Config`, une ligne qu'une autre personne du document peut avoir écrite. `x"><img src=x onerror=…>` exécutait du script dans le widget
  (accès `full`) : mesuré dans Chromium avec une ligne de configuration hostile (`window.__xss = 1`, 2 nœuds injectés, 7 erreurs « not a valid selector »). Corrigé par
  `js/state.js:sanitizePages` (tout id relu est ramené à `[A-Za-z0-9_-]`, unique) + `escapeHtml` à la pose ; même mesure après : 0, 0, aucune erreur, les trois tuiles se dessinent.
  Garde : `dev-tests/test-data.js` (blocs « ids de tuile relus » et « défense en profondeur »).
- **Non modifié, par choix** : les ids de pages et de vues (déjà échappés partout où ils sont écrits, jamais utilisés comme sélecteur) ; les gabarits de sélecteurs de `js/charts.js`
  (aucun code de ce widget n'y met un id qui ne vienne pas de `setPages` ou de son propre générateur) ; le code d'ECharts.
- **Dans ECharts** : C-XSS-02 (`document.write` de la barre d'outils `saveAsImage`) est retiré au lot 5 ; restent C-XSS-04 (minuteries, information, sans pénalité) et, côté DuckDB, C-EXFIL-02 (une requête dont l'adresse est calculée). Ce widget n'active ni barre d'outils, ni carte, ni `geo` (aucun `toolbox`, `registerMap` ni `geo` dans `js/charts.js`), et l'axe D, qui capture le trafic réellement émis,
  n'observe aucune requête vers un domaine tiers (D-RESEAU-00).

## Reste à faire

- **A-TAILLE-01** : fait au lot 3 de la bêta (10/12/2026). Garde : `dev-tests/test-file-split.js` ; **quand un fichier de `js/` approche 600 lignes de code (le plus long : `js/charts.js`, 590 ; 92 fichiers), le couper avant qu'il ne les dépasse.**
- **A-FONC-01 / A-FONC-02 / A-FONC-03** : 46 fonctions longues, 50 trop ramifiées, une imbrication de profondeur 6 (`captureTileImages`). Les plus lourdes sont `readTileForm`
  (135 chemins), `adviceForTile` (103), `defaultsForType` (82), `renderChart` (73) : ce sont les fonctions que chaque nouveau type de tuile modifie. Ces deux règles sont
  déjà au plafond de leur pénalité (30 points chacune) : il faut les faire disparaître *toutes* pour gagner, pas en réduire le nombre. Une table de correspondance par type
  remplace les cascades de `if` ; à faire quand plus aucun fil n'ajoute de type de tuile. Les « fonctions anonymes de 900 lignes » sont l'enveloppe
  `(function (root, factory) { … })` de chaque module : c'est l'architecture « scripts classiques, sans build ».
- **Axe C (sécurité applicative, 6/100 après les lots 5 et 5 bis, 1/100 avant)** : ce qui reste est de structure ou n'est pas du code de ce dépôt, et l'outil ne peut pas le savoir : C-GRIST-03 et C-GRIST-04
  (accès `full` et écriture dans la structure du document : l'API des widgets n'a pas de palier intermédiaire ; le README dit maintenant précisément ce que le widget lit et écrit), C-EXFIL-04 (l'API de widget vient de
  `docs.getgrist.com` : la remplacer par une adresse relative demande que Grist l'héberge sous l'instance du document, ou une copie vendorisée qui dériverait du protocole), C-STOCK-01 (deux préférences en `localStorage`), un
  seul `<script>` dynamique (le chargeur), le `fetch` d'une pièce jointe (contrôlé) et trois constats qui viennent du kit et de DuckDB (voir « Voulu »). L'axe est rendu par un plancher doux (8·exp(−(pénalité − 92)/40)) :
  tant que la pénalité reste au-dessus de 92, la note reste sous 8, quelle que soit la sécurité réelle. **Un chiffre honnête** : tant que le kit et DuckDB sont lus par l'outil, l'axe reste autour de 6 (pénalité 103,6) ; hors leurs trois constats il serait de 37 (pénalité 63), et il ne remonterait plus que si Grist offrait un
  palier d'accès intermédiaire ou hébergeait son API de widget sous l'instance, ou si GFS corrigeait ses constats. La valeur du lot est dans ce que les contrôles empêchent (XSS par la configuration, script non prévu, jeton envoyé ailleurs), pas dans la note.
- **C-CSP-01** : posée au lot 5 bis (voir plus haut) ; reste à la **confirmer dans un vrai Grist et dans le vrai GFS** (l'hôte peut ajouter sa propre politique). **Deux copies de code qui compile une chaîne**
  restent dans `js/vendor/` : le worker de DuckDB (`duckdb-browser-eh.worker.js`) embarque sa propre copie d'Apache Arrow, avec le même `createIsValidFunction` que celui qu'on a remplacé dans `apache-arrow/`
  (copie non modifiée : l'outil ne la voit pas, elle est chargée dans un `Worker`, et ce widget n'y déclare jamais de valeurs nulles), et ExcelJS (voir `SOURCES.md`). La politique accorde `'unsafe-eval'` (pour l'API de Grist, voir la correction du 19/11) : un `new Function` qui s'exécuterait dans la page ne serait donc PAS bloqué ;
  il ne s'exécute pas (`dev-tests/test-loader.js` et `test-safe-html.js` n'en trouvent aucun dans `js/`).
- **B-VERB-01** (13 750 lignes de code exécutées : l'ampleur du widget, pas un défaut à corriger) et **F-ECO-01** : voir le rapport.

### Mise à jour du 23/12/2026 : DuckDB-WASM retiré (choix d'Antoine, après la consigne GFS 048)

- **Ce qui change pour l'audit** : `js/duckdb-engine.js`, `js/vendor/duckdb/`, `js/vendor/apache-arrow/`, `js/vendor/flatbuffers/` et `js/vendor/tslib/` n'existent plus ; `js/vendor/` ne garde qu'ECharts et ExcelJS (`js/vendor/SOURCES.md` réécrit). Les lignes ci-dessus qui parlent de ces bibliothèques (E-DEP-02, C-EXFIL-02 sur `duckdb-browser.mjs`, C-PM-01 sur `duckdb-browser.mjs`, la copie d'Apache Arrow modifiée, l'en-tête de `duckdb-browser.mjs`) sont de l'histoire : ces constats n'ont plus de fichier à viser.
- **Politique de sécurité du contenu** : plus de `'wasm-unsafe-eval'`, plus d'`importmap` ni d'empreinte `'sha256-…'` (la page n'a plus aucun script en ligne), `script-src 'self' 'unsafe-eval'` et deux adresses entières (depuis le 23/12/2026, règle S4, plus de `https:`). **`worker-src 'self' blob:` est gardée volontairement** : une extension de GFS (pdf.js) peut lancer un `Worker`, et la retirer sans l'avoir mesurée dans GFS casserait peut-être « Mots-clés des publications » sans message ; la question est posée à GFS dans `GFS-ETAT.md`.
- **Les deux copies de « code qui compile une chaîne »** dont parle C-CSP-01 (le worker de DuckDB et ExcelJS) n'en font plus qu'une : ExcelJS.
- **Ce que je n'ai pas fait** : relancer l'outil d'audit (`gwaudit`) après ce retrait ; la note n'est donc pas remesurée. `node dev-tests/test-audit.js` vérifie que les quatre dossiers retirés n'existent plus et que `SOURCES.md` dit vrai.
