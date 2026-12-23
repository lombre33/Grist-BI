# Protocole de test unitaire — exhaustif et vivant

## Principe

Ce document catalogue TOUS les cas de test connus pour ce widget, module par module. Il grandit à
chaque nouvelle feature — c'est voulu, pas un problème : la checklist devient plus longue avec le
temps, exactement comme le logiciel devient plus riche.

**Process** :
1. **À chaque ajout de feature** : les cas de test associés sont ajoutés à ce document (section
   correspondante, ou nouvelle section), qu'ils soient déjà automatisés ou non.
2. **Automatisation** : dès que raisonnable, chaque cas coché ✅ ci-dessous a une assertion réelle
   dans `dev-tests/test-data.js` (logique pure, Node) ou un scénario Playwright documenté (rendu
   navigateur). Un cas marqué ⬜ est documenté mais pas encore automatisé.
3. **Exécution** : `node dev-tests/test-data.js` (+ la suite Playwright quand elle existe) est
   lancé de temps en temps — pas obligatoirement à chaque feature — typiquement avant un commit qui
   touche plusieurs modules, ou après une période de développement dense.
4. **Régression** : toute case cochée [BUG RÉEL] provient d'un bug qui a vraiment existé en prod ou
   en dev — ne JAMAIS la retirer même si le code correspondant est refactoré, seulement l'adapter.

## Checklist méthodologique — à appliquer à CHAQUE nouvelle feature

Ces catégories ont directement permis de trouver les bugs réels listés plus bas. Avant de considérer
une feature "testée", vérifier qu'on s'est posé chacune de ces questions :

- [ ] **Cas nominal** : le chemin heureux fonctionne avec des données représentatives.
- [ ] **Données vides/zéro** : tableau vide, 0 ligne, mesure à 0, aucun résultat après filtrage.
- [ ] **Valeurs limites** : min/max, négatif, très grand nombre, une seule catégorie, un seul groupe.
- [ ] **Coercion de type** : une valeur numérique comparée à une chaîne (ex. clic ECharts =
  `params.name` toujours string) — utiliser `sameValue`, jamais `===` nu, sur toute nouvelle
  comparaison de valeur de donnée.
- [ ] **Ordre non trivial** : les données ne sont volontairement PAS dans l'ordre alphabétique dans
  le test, pour ne pas masquer un tri implicite par coïncidence.
- [ ] **Combinaison avec les features existantes** : la nouvelle feature interagit-elle avec le
  cross-filtering, le drill-down, les bookmarks, les tuiles KPI ? Tester au moins une combinaison
  réaliste, pas seulement la feature isolée.
- [ ] **Round-trip de persistance** : si la feature ajoute un champ sauvegardé, vérifier qu'il
  survit à un save/load (`loadConfig`/`saveConfig`), et que l'ANCIEN format (sans ce champ) reste
  lisible sans erreur (rétrocompatibilité).
- [ ] **Idempotence** : une action répétée (clic deux fois, rechargement) ne duplique/ne renvoie
  rien à Grist si l'état est déjà correct.
- [ ] **Nettoyage à la suppression/édition** : supprimer ou éditer l'élément qui a produit cet état
  (tuile, filtre, bookmark) ne laisse pas de référence fantôme ailleurs dans le store.
- [ ] **Visibilité RÉELLE, pas juste l'état JS** : tout champ conditionnellement masqué
  (`.hidden = true/false`) doit être vérifié avec `isHidden()`/`isVisible()` en Playwright, PAS
  seulement en lisant la propriété JS — une règle CSS peut silencieusement annuler le masquage
  (voir [BUG RÉEL] `.field[hidden]` ci-dessous).
- [ ] **Closure figée** : tout gestionnaire d'événement créé une seule fois (cache d'instance,
  callback enregistré au montage) doit relire l'état vivant du store à chaque déclenchement, pas
  capturer une référence au moment de sa création (voir [BUG RÉEL] closure ECharts ci-dessous).
- [ ] **Réel vs mock** : si le cas dépend du vrai `grist.docApi` (timing réseau, comportement Grist
  réel), le noter explicitement comme non vérifiable depuis le mock (`dev-tests/grist-stub.js`) et
  le lister dans `HYPOTHESES.md` plutôt que de le considérer "testé".
- [ ] **Rendu visuel réel, pas juste "ça ne plante pas"** : pour tout ce qui touche à l'affichage
  d'un graphique (nouveau type de tuile, changement de palette/format d'axe, volume de données plus
  grand), prendre une capture d'écran Playwright et la regarder — un test qui vérifie seulement
  l'absence d'erreur JS peut laisser passer un rendu visuellement cassé (voir [BUG RÉEL] libellés
  d'axe tronqués ci-dessous, détecté uniquement en regardant une capture, aucune erreur JS levée).
- [ ] **Stabilité dans le temps, pas juste un instant T** : pour tout ce qui touche à la mise en page
  d'une tuile contenant un graphique ECharts (CSS flex/grid autour de `.tile-chart`, tout ce qui
  déclenche `resizeAll()`), mesurer sa hauteur/largeur réelle à PLUSIEURS instants successifs (pas
  juste une fois après le rendu), pour détecter une boucle de rétroaction resize↔layout qui grandit
  ou rétrécit progressivement — invisible sur un seul screenshot statique OU une seule lecture d'état
  (voir [BUG RÉEL] tuiles qui s'étirent à l'infini ci-dessous, repéré uniquement en comparant la
  hauteur sur 8 échantillons dans le temps).

## Catalogue exhaustif par module

### `js/data.js` — fonctions pures (Node, `dev-tests/test-data.js`)

- [x] `groupByAggregate` — sum ✅
- [x] `groupByAggregate` — avg ✅
- [x] `groupByAggregate` — count ✅
- [x] `groupByAggregate` — min/max ⬜ (agrégateurs testés individuellement ailleurs, pas via groupByAggregate)
- [x] `groupByAggregate` — préserve l'ordre de première apparition, PAS alphabétique [BUG RÉEL : "Mois" triait Avril avant Janvier] ✅
- [x] `applyFilters` — un seul filtre ✅
- [x] `applyFilters` — AND entre plusieurs filtres (aucune ligne ne matche tous) ✅
- [x] `applyFilters` — tableau vide / null → toutes les lignes ✅
- [x] `sameValue` — nombre vs chaîne équivalente (`2025` vs `'2025'`) [BUG RÉEL : clic ECharts toujours string, filtrait tout silencieusement] ✅
- [x] `sameValue` — valeurs différentes → false ✅
- [x] `computeTrend` — delta % correct sur 2 groupes numériques ✅
- [x] `computeTrend` — dimension null → null (pas de tendance) ✅
- [x] `computeTrend` — 1 seul groupe → null (pas un delta absurde) ✅
- [x] `computeTrend` — dimension non numérique (texte) → null ✅
- [ ] `computeTrend` — plus de 2 groupes (doit comparer les 2 plus récents seulement) ⬜
- [ ] `computeTrend` — valeurs négatives (delta négatif correctement signé) ⬜
- [x] `escapeHtml` — `<script>&"'` échappé ✅
- [x] `aggregateSingle` — sum/max ✅
- [ ] `aggregateSingle` — avg/count/min ⬜
- [x] `pivotTable` — sum : ordre de 1re apparition (lignes ET colonnes, pas alphabétique), cellule sans donnée à une intersection → `null` (pas `0`), totaux ligne/colonne/général corrects ✅
- [x] `pivotTable` — avg : totaux calculés en ré-agrégeant les lignes réelles, PAS en recombinant les cellules déjà agrégées (cas construit où moyenne-des-cellules ≠ vraie moyenne) ✅
- [x] `pivotTable` — jeu de données vide → structure vide (`rowKeys`/`colKeys`/`cells` à `[]`, `grandTotal: 0`), pas de plantage ✅
- [ ] `pivotTable` — min/max (mêmes agrégateurs que `aggregateSingle`/`groupByAggregate`, mêmes chemins de code, pas de cas dédié) ⬜
- [x] `tableToRows` — format colonnaire → lignes ✅
- [x] `tableToRows` — exclut les colonnes techniques ajoutées par Grist lui-même (`manualSort`) [BUG RÉEL #19 ci-dessous] ✅
- [x] `tileDrillLevels` — nouveau format tableau ✅
- [x] `tileDrillLevels` — ancien format chaîne unique (compat) ✅
- [x] `tileDrillLevels` — tuile sans drill-down → `[]` ✅
- [x] `matchesFilter`/`applyFilters` — type `range` : bornes min/max chacune optionnelle indépendamment, valeur non numérique jamais matchée ✅
- [x] `matchesFilter`/`applyFilters` — type `dateRange` : bornes `start`/`end` inclusives des deux côtés, chacune optionnelle indépendamment ✅
- [x] `matchesFilter`/`applyFilters` — type `relativeDate` : preset connu calcule la bonne plage, preset inconnu → aucune ligne ne matche (pas d'erreur) ✅
- [x] `matchesFilter`/`applyFilters` — type `contains` : insensible à la casse, chaîne de recherche vide matche tout ✅
- [x] `matchesFilter`/`applyFilters` — un filtre "eq" (clic) et des filtres avancés typés combinés en ET dans la même liste ✅
- [x] `parseDateValue` — format ISO valide → timestamp, format non-ISO (ex. `JJ/MM/AAAA`) → `null` plutôt que mal interprété, chaîne non-date → `null` ✅
- [x] `relativeDateRange` — `now` explicite plutôt que l'horloge réelle (testable sous Node), preset inconnu → `null` ✅
- [ ] `matchesFilter` — type `range`/`dateRange` avec `min > max` ou `start > end` (bornes incohérentes) — non gardé dans `data.js` lui-même (le formulaire de `main.js` empêche de le soumettre, mais la fonction pure ne le revalide pas) ⬜
- [x] `currentDimension` — dimension racine si `drillPath` vide/`undefined`, sinon le niveau correspondant à la profondeur atteinte ✅
- [x] `rowsForTile` — la tuile SOURCE d'un filtre croisé ne le subit pas elle-même (reste cliquable sur tous ses segments), une AUTRE tuile le subit ✅
- [x] `rowsForTile` — les filtres avancés s'appliquent à TOUTES les tuiles sans exception, y compris la source d'un filtre croisé ✅
- [x] `rowsForTile` — le drill-down propre à la tuile s'applique même pour la tuile source d'un filtre croisé ✅
- [x] Drill-down hiérarchique NON temporel (Région > Produit > Année, colonnes catégorielles et
  numérique mélangées, aucune colonne dérivée de date) — `currentDimension`/`groupByAggregate` sur
  3 niveaux successifs renvoient l'agrégat attendu à chaque profondeur ✅ ; clic réel niveau 1 et
  remontée via le fil d'Ariane contre `dev-tests/harness.html` 🌐 (script ad hoc, non committé —
  voir HYPOTHESES.md, entrée du 2026-10-21)
- [x] `tileExportSheet` — bar (header/rows agrégés comme le rendu) ✅
- [x] `tileExportSheet` — kpi (repli du nom de feuille sur `aggFn(measure)` si `tile.title` absent) ✅
- [x] `tileExportSheet` — scatter (2 mesures alignées par nom de dimension, pas par index) ✅
- [x] `tileExportSheet` — tuile entièrement filtrée (0 ligne) → en-têtes présents, `rows: []` (pas planté, pas d'en-tête absent) ✅
- [x] `tileExportSheet` — pivot (grille + ligne/colonne "Total", cellule sans donnée exportée en chaîne vide plutôt que `0`) ✅
- [ ] `tileExportSheet` — gauge, treemap ⬜ (mêmes chemins de code que kpi/bar respectivement, pas de cas Playwright/Node dédié)
- [x] `sanitizeSheetName` — caractères interdits Excel (`: \ / ? * [ ]`) remplacés par des espaces ✅
- [x] `sanitizeSheetName` — troncature à 31 caractères ✅
- [x] `sanitizeSheetName` — collision de nom → suffixe `" (n)"`, jamais un nom dupliqué dans le classeur ✅
- [x] `buildWorkbookSheets` — une seule page → pas de préfixe de nom de page ✅
- [x] `buildWorkbookSheets` — plusieurs pages → préfixe `"NomPage - "` sur chaque feuille, toutes pages confondues dans le même classeur ✅

### `js/state.js` — store pub/sub (Node, `dev-tests/test-data.js`)

- [x] `toggleFilter` — activation ✅
- [x] `toggleFilter` — reclic même valeur → désactive ✅
- [x] `toggleFilter` — clic autre valeur même colonne → remplace ✅
- [x] `toggleFilter` — clic colonne différente → cumule (ET) ✅
- [x] `clearFilter(column)` — efface un seul filtre ✅
- [x] `clearFilter()` — efface tout ✅
- [x] `drillInto`/`drillUp` — empilage multi-niveaux ✅
- [x] `drillInto`/`drillUp` — remontée à une profondeur partielle ✅
- [x] `drillInto`/`drillUp` — remontée complète (sans argument) ✅
- [x] `drillUp` — no-op si déjà à la racine (pas d'erreur) ✅
- [x] `drillInto`/`drillUp` avec `drillCrossFilter: true` — filtre croisé synchronisé au chemin ✅
- [x] `drillInto`/`drillUp` avec `drillCrossFilter: false` — aucun filtre croisé posé ✅
- [x] `removeTile` — nettoie `drillIns` de la tuile supprimée ✅
- [x] `removeTile` — nettoie les filtres croisés (toggle + drill) posés par la tuile supprimée [BUG RÉEL potentiel évité] ✅
- [x] `updateTile` — édition en place, position conservée, champs non modifiés préservés ✅
- [x] `updateTile` — réinitialise le drill-down en cours quand `drillDimensions` change [BUG RÉEL potentiel évité : filtre fantôme sans fil d'Ariane pour le signaler] ✅
- [x] `addTile`/`removeTile` — pas de doublon, tuile voisine inchangée ✅
- [x] `moveTile` — déplacement réel, ordre vérifié ✅
- [x] `moveTile` — no-op en bout de liste (les deux extrémités) ✅
- [x] `moveTile` — no-op id inconnu (pas d'erreur) ✅
- [x] `saveBookmark`/`applyBookmark` — capture activeFilters+drillIns, PAS les tuiles ✅
- [x] `removeBookmark` — puis `applyBookmark` sur id supprimé → no-op ✅
- [ ] Deux bookmarks avec le même nom (doublon de libellé, pas d'id) ⬜
- [ ] `applyBookmark` pendant qu'une tuile référencée par le bookmark n'existe plus (tuile supprimée depuis) ⬜
- [x] `addTile`/`removeTile`/`updateTile`/`moveTile` n'agissent que sur `currentPage().tiles`, les autres pages restent intactes ✅
- [x] `addPage` — navigue automatiquement vers la page créée, celle-ci démarre sans tuile ✅
- [x] `setCurrentPage` — id inconnu → no-op (pas d'erreur, pas de changement de `currentPageId`) ✅
- [x] `renamePage` — renomme la bonne page, ne touche pas aux autres ✅
- [x] `removePage` — nettoie `drillIns`/`activeFilters` des tuiles de la page supprimée, bascule `currentPageId` sur une page restante si c'était la page courante ✅
- [x] `removePage` — garde-fou : jamais de tableau de pages vide (no-op sur la dernière page restante) ✅
- [x] `activeFilters`/`drillIns` restent GLOBAUX au changement de page (décision produit délibérée, voir HYPOTHESES.md) ✅
- [x] `setPages` — charge un tableau de pages complet + `currentPageId`, avec repli sur la première page si le `currentPageId` fourni ne correspond à aucune page ✅
- [x] `setPages` — un tableau de pages vide retombe sur une page par défaut (jamais zéro page) ✅
- [x] `setAdvancedFilter` — pose un filtre avec son `type` + champs spécifiques, au plus un par colonne ✅
- [x] `setAdvancedFilter` — reposer sur la MÊME colonne remplace l'ancien plutôt que de le cumuler ✅
- [x] `setAdvancedFilter` — colonnes différentes se cumulent (ET) ✅
- [x] `clearAdvancedFilter(column)` — retire seulement celui-là ✅
- [x] `clearAdvancedFilter()` — sans argument, retire tout ✅
- [x] `saveBookmark`/`applyBookmark` capturent `advancedFilters` au même titre que `activeFilters`/`drillIns` ✅
- [x] `applyBookmark` sur un bookmark sans champ `advancedFilters` (sauvegardé avant cette feature) → restaure `[]`, pas `undefined` [compat ascendante] ✅

### `js/combobox.js` (Node pour la logique pure, Playwright pour le câblage DOM — demande explicite de l'utilisateur : autocomplétion partout où l'on choisit une colonne)

- [x] `filterOptions` — sous-chaîne insensible à la casse, ordre d'origine préservé (pas alphabétique) ✅
- [x] `filterOptions` — query vide → toutes les options (état du menu à l'ouverture avant saisie) ✅
- [x] `filterOptions` — espaces superflus dans la query ignorés (`trim()`) ✅
- [x] `filterOptions` — aucune option ne matche → tableau vide ✅
- [x] `highlightMatch` — découpe correcte autour de la 1re occurrence, insensible à la casse mais la casse D'ORIGINE du texte est conservée dans `match` ✅
- [x] `highlightMatch` — query vide/sans match → `match` vide (pas de surlignage) ✅
- [x] `attach` — focus (ou clic sur un champ déjà rempli) ouvre le menu avec TOUTES les options, blank en premier si prévu 🌐
- [x] `attach` — cliquer un champ qui a DÉJÀ le focus (juste après une sélection) rouvre bien le menu [le seul écouteur `focus` ne suffit pas, `click` est nécessaire en plus — un focus déjà là ne redéclenche pas l'événement `focus`] 🌐
- [x] `attach` — taper filtre la liste ET surligne (`<mark>`) le texte tapé dans chaque suggestion 🌐
- [x] `attach` — `ArrowDown`/`ArrowUp` déplacent la sélection active, `Enter` commite et déclenche un vrai événement `'change'` (compatible `addEventListener('change', ...)` existant) 🌐
- [x] `attach` — cliquer une option (souris) commite aussi, sans perdre le clic à cause d'un `blur` prématuré (`mousedown` sur la liste en `preventDefault`) 🌐
- [x] `attach` mode strict — saisie invalide au `blur` → revient à la dernière valeur valide ✅ [ne PAS laisser une colonne inexistante comme valeur, contrairement à un texte libre] 🌐
- [x] `attach` mode strict — `Escape` revient aussi à la dernière valeur valide, sans perdre le focus 🌐
- [x] `attach` mode strict — sélectionner l'option "blank" donne une valeur `''` (chaîne vide), PAS le texte du `blankLabel` affiché (le label n'est qu'un `placeholder`, pas une vraie option textuelle) 🌐
- [x] `attach` mode texte libre (`strict:false`) — accepte une saisie absente de la liste de suggestions, aucune correction forcée au blur 🌐
- [x] `setOptions` — ne plante jamais même si la valeur courante n'existe plus dans la nouvelle liste ✅
- [ ] Plus de `MAX_VISIBLE_OPTIONS` (50) suggestions simultanément — troncature silencieuse, pas de message "+N de plus" ; à revoir si un vrai document Grist a des colonnes avec des centaines de valeurs distinctes (autocomplétion de valeurs, voir plus bas) ⬜
- [x] Taper un nom de colonne EXACT puis Entrée SANS `ArrowDown` préalable commite bien le 1er vrai résultat [BUG RÉEL trouvé en migrant le formulaire réel, absent des tests du composant isolé — voir HYPOTHESES.md] 🌐
- [x] Vider un champ (texte tapé ramené à `''`) puis Entrée commite le "blank", quand `blankLabel` existe 🌐
- [x] Ouverture PASSIVE (focus ou clic, sans frappe) sur un champ déjà rempli ne présélectionne rien — un Entrée immédiatement après ne doit JAMAIS modifier la valeur déjà là 🌐

### `js/main.js` — migration des sélecteurs de colonne vers Combobox (Roadmap Tier 1.5, Playwright)

- [x] Créer une tuile en tapant dimension + mesure via le combobox réel (clic, texte, Entrée) — pas seulement en isolation, dans le VRAI formulaire 🌐
- [x] 3 comboboxes indépendants dans le même formulaire (scatter : dimension/mesure/mesureY) ne se marchent pas dessus (état, listes déroulantes, focus) 🌐
- [x] Drill-down à 2+ niveaux via les comboboxes dynamiques ("+ Niveau"), valeurs correctement capturées dans `drillDimensions` 🌐
- [x] Édition de tuile : les comboboxes se préremplissent avec la bonne valeur ET raffichent TOUTES les options à la réouverture (pas seulement celles qui matchent la valeur déjà là) 🌐
- [x] Barre de filtres avancés : choisir la colonne via le combobox déclenche bien la bascule des champs selon le type inféré (numérique/date/texte), comme avant avec le `<select>` 🌐
- [x] `createDrillLevelSelect`/`truncateDrillLevelsAfter` retirent le wrapper `.combobox` ENTIER (`input.parentElement`), pas l'input seul — sinon un wrapper vide reste orphelin dans le DOM à chaque niveau de drill retiré ✅ (vérifié par relecture du code, pas de test dédié à l'absence d'orphelin DOM)

### `js/grist-api.js` + `js/main.js` — sélecteur de table (Roadmap Tier 1.5, Playwright contre `dev-tests/grist-stub.js`)

**Retrait de `BI_StressTest` (2026-10-21)** : le widget ne crée plus aucune table de données (voir
HYPOTHESES.md/CLAUDE.md §1/§3/§7/§8) — au démarrage, il se connecte désormais en LECTURE SIMPLE à la
1re table renvoyée par `listAvailableTables()`, jamais créée. Les 2 premiers cas ci-dessous sont
adaptés en conséquence ; les suivants (persistance par table, cas `[BUG RÉEL]`) restent inchangés,
`BI_StressTest` n'y étant qu'un exemple de table parmi d'autres.

- [x] Au démarrage, le widget se connecte à la 1re table renvoyée par `listAvailableTables()`,
  sans jamais la créer (`loadTable`, simple lecture) ; les 3 tables internes
  (`BI_Dashboard_Config`/`BI_Dashboard_Comments`/`BI_Dashboard_UserProbe`) n'apparaissent JAMAIS dans
  cette liste ni dans le sélecteur — **correctif apporté avec ce retrait** : `BI_Dashboard_Comments`
  manquait du filtre d'exclusion de `listAvailableTables()` (seules Config/UserProbe l'étaient),
  pouvant la faire apparaître dans le sélecteur et même être choisie par erreur comme 1re table au
  démarrage 🌐
- [x] Aucune table dans le document (hors tables internes) → bandeau affiche `status.noTables`
  (message explicite, pas un plantage ni une table créée) ; une table ajoutée ensuite dans Grist est
  atteignable via le sélecteur sans recharger la page (`beforeOpen: refreshTablePicker`, déjà
  existant) 🌐
- [x] `GristBI.api.listAvailableTables()` reflète TOUJOURS une table créée entre-temps (pas de cache figé), même sans repasser par le sélecteur UI 🌐
- [x] Se reconnecter à une autre table via le sélecteur recharge les lignes et démarre sur un dashboard VIDE (plus aucune table n'a de `seedTiles`, retrait du bouton "Restaurer les tuiles par défaut" ci-dessous), les tuiles de l'ancienne table disparaissent 🌐
- [x] Revenir sur une table déjà visitée restaure SA PROPRE configuration déjà sauvegardée (pages/tuiles), config par table 🌐
- [x] Une tuile ajoutée sur une table quelconque est bien persistée et retrouvée en y revenant 🌐
- [x] [BUG RÉEL #12 ci-dessous] Revenir sur une table déjà visitée après un changement de table restaure bien ses tuiles (pas une config vide à cause d'une sauvegarde perdue) 🌐
- [x] [BUG RÉEL #16 ci-dessous] Le sélecteur de table relit bien la liste à CHAQUE ouverture du menu (`beforeOpen`), pas seulement au démarrage/après un changement réussi : une table créée après le chargement du widget reste atteignable sans recharger la page 🌐

### `js/main.js` + `js/demo-data.js` — bouton "Restaurer les tuiles par défaut" (RETIRÉ 2026-10-21)

Bouton retiré avec le reste du code de création de `BI_StressTest` (demande explicite de
l'utilisateur formulée le 2026-09-19, voir HYPOTHESES.md/CLAUDE.md §1/§7/§8) : confirmé par relecture
du diff, son seul usage était de réinjecter `GristBI.demoData.defaultLargeTiles()` (les 4 tuiles de
démo de `BI_StressTest`) — `seedTiles` n'était jamais passé pour aucune autre table. Plus aucune
table n'a de jeu de tuiles par défaut connu du widget, donc plus de bouton pour les restaurer. Les
cas de test ci-dessous ont été retirés AVEC le code qu'ils testaient, pas juste désactivés (même
traitement que la table de démo "rapide" retirée le 2026-09-16, voir plus bas) :
caché tant que la page courante a des tuiles, apparition uniquement sur `BI_StressTest` une fois sa
page vidée, clic réinjectant exactement `defaultLargeTiles()` sur la page courante, jamais visible
sur une autre table, restauration persistée.

### `js/duckdb-engine.js` — fondation moteur SQL DuckDB-WASM (Roadmap Tier 2, Node pour la logique pure, Playwright pour le chargement/SQL réels)

> **Retiré le 23/12/2026 (choix d'Antoine, voir HYPOTHESES.md, point 42)** : `js/duckdb-engine.js`, `js/vendor/duckdb/`, `apache-arrow/`, `flatbuffers/` et `tslib/` n'existent plus. Les entrées ci-dessous sont gardées comme HISTOIRE (un bug réel n'est jamais retiré, seulement adapté) ; ce qui les remplace est la section « `GristBI.data.timeSeriesMeasures` » plus bas, et `dev-tests/test-time-series.js`.


Servi via un petit serveur HTTP local (`http.createServer`, sans dépendance ajoutée), PAS `file://` :
`import()` dynamique de module ES (utilisé pour charger `duckdb-browser.mjs`) est bloqué par CORS
sur une origine `file://` (`"null"`), contrairement aux scripts classiques du reste de ce projet.

- [x] `csvEscape` — virgule/guillemet/retour à la ligne échappés (guillemets internes doublés), `null`/`undefined` -> chaîne vide ✅
- [x] `assertSafeIdentifier` — rejette un nom de colonne contenant un guillemet, une chaîne vide, ou une valeur non-chaîne ✅
- [x] Chargement PARESSEUX : `isReady()` reste `false` et AUCUNE requête réseau ne part tant qu'aucun appel explicite (`init`/`groupByAggregate`/`aggregateSingle`) n'a eu lieu — vérifié en interceptant toutes les requêtes de la page 🌐
- [x] `groupByAggregate` — résultats identiques à `js/data.js:groupByAggregate` sur le jeu de test de charge réel (47 040 lignes), 8 combinaisons dimension/mesure/agrégat couvrant sum/avg/count/min/max 🌐
- [x] `aggregateSingle` — résultats identiques à `js/data.js:aggregateSingle`, mêmes 5 agrégateurs 🌐
- [x] [BUG RÉEL, voir HYPOTHESES.md] AUCUNE requête vers un domaine externe (ex. `extensions.duckdb.org`, l'extension JSON de DuckDB) même APRÈS un usage réel du moteur, pas seulement à l'état initial — régression directe du piège JSON→CSV trouvé en développant cette fondation 🌐
- [x] Garde-fou injection SQL : un nom de colonne contenant un guillemet est rejeté avant construction de la requête, pas inséré tel quel 🌐
- [ ] **[NON TESTABLE ICI]** Comportement réel depuis GitHub Pages (types MIME `.wasm`/`.mjs`, absence de blocage réseau) et à l'intérieur d'une vraie iframe de widget Grist — voir HYPOTHESES.md, point 14 des validations réelles
- [x] Consommation réelle par une feature Tier 2 : mesures façon DAX (Cumul/YTD/N-1, voir la sous-section dédiée ci-dessous) puis, depuis le 2026-10-21, TOUTE tuile au-delà d'un seuil de volume (bar/pie/treemap/scatter/kpi/gauge/pivot, voir la sous-section dédiée plus bas) — le data blending (`blendRows`) reste le seul calcul de ce widget délibérément sans dépendance à ce moteur
- [x] `pivotTable` (nouveau 2026-10-21) — résultats identiques à `js/data.js:pivotTable` sur le jeu de test de charge réel (47 040 lignes) : mêmes `rowKeys`/`colKeys` (ordre de 1re apparition), même `grandTotal`, et TOUTES les cellules identiques une par une (pas seulement les totaux) 🌐

### `js/duckdb-engine.js` + `js/data.js` + `js/charts.js` + `js/main.js` — mesures façon DAX simplifié : Cumul/YTD/Comparaison N-1 (Roadmap Tier 2, Node pour la logique pure, Playwright pour le SQL/le formulaire/le rendu réels)

> **Le SQL est remplacé depuis le 23/12/2026 par `GristBI.data.timeSeriesMeasures` (JavaScript pur)** : mêmes colonnes de sortie, mêmes cas limites, voir la nouvelle section plus bas. Les cases `duckdbEngine.timeSeriesMeasures` ci-dessous se lisent maintenant « `data.timeSeriesMeasures` » et sont rejouées par `dev-tests/test-time-series.js`.

1re feature à consommer réellement le moteur DuckDB-WASM (voir HYPOTHESES.md). Même contrainte de
service HTTP local que la section précédente (`import()` dynamique bloqué par CORS sur `file://`).

- [x] `duckdbEngine.timeSeriesMeasures` — bucket mensuel correct (2 lignes du même mois agrégées) 🌐
- [x] `duckdbEngine.timeSeriesMeasures` — `cumulative` : somme courante correcte, y compris avec une valeur NÉGATIVE (redescend, pas de plancher à 0) 🌐
- [x] `duckdbEngine.timeSeriesMeasures` — `ytd` : repart de zéro à chaque nouvelle année, `cumulative` lui continue de monter sur la même ligne 🌐
- [x] `duckdbEngine.timeSeriesMeasures` — `previousYear` : `null` pour la 1re année de la série (pas de comparaison possible) ✅ (vérifié aussi sous Node via `measureSeriesForTile`, voir plus bas)
- [x] [garde-fou vérifié, pas un bug réel] `duckdbEngine.timeSeriesMeasures` — `previousYear` retrouve le bon mois via une auto-jointure sur la période même avec un MOIS MANQUANT dans la série (contrairement à un `LAG` à distance de ligne fixe, qui déraperait silencieusement) 🌐
- [x] `duckdbEngine.timeSeriesMeasures` — une ligne dont la colonne date ne parse pas (`TRY_CAST` échoue) est ignorée silencieusement, pas une exception ni une ligne "Invalid Date" 🌐
- [x] `duckdbEngine.timeSeriesMeasures` — tableau `rows` vide -> `[]`, aucun appel SQL déclenché (même contrat que `groupByAggregate`/`aggregateSingle`) ✅
- [x] `duckdbEngine.timeSeriesMeasures` — aucune requête réseau externe pendant l'exécution (même garde que `groupByAggregate`/`aggregateSingle`) 🌐
- [x] `data.periodLabel` — `'AAAA-MM-JJ'` -> `'AAAA-MM'`, valeur inattendue -> `String(valeur)` plutôt qu'une exception ✅
- [x] `data.measureSeriesForTile` — mode `'cumulative'`/`'ytd'` : 1 série avec le bon champ sélectionné ✅
- [x] `data.measureSeriesForTile` — mode `'yoy'` : 2 séries ("Valeur"/"N-1"), les `null` de `previousYear` sont préservés (pas convertis en 0, qui laisserait croire à une vraie valeur nulle) ✅
- [x] `data.measureSeriesForTile` — résultat vide -> catégories/séries vides, pas d'exception ✅
- [x] `data.tileExportSheet` — tuile Barres en mode mesure, appelée directement (hors `buildWorkbookSheetsAsync`) -> texte explicite ("Export non disponible…") plutôt qu'une ligne "undefined" trompeuse (reste volontairement pure/synchrone, voir HYPOTHESES.md) ✅
- [x] `data.measureExportSheet(tile, state, computeMeasureSeries)` — mode `ytd` : 1 colonne de valeur ; mode `yoy` : 2 colonnes (Valeur/N-1), N-1 manquant -> chaîne vide dans la cellule Excel (pas `null`) ; `computeMeasureSeries` FACTICE sous Node (pas de vrai DuckDB, voir CLAUDE.md §5) ✅
- [x] `data.measureExportSheet` — `computeMeasureSeries` qui rejette (DuckDB indisponible/erreur SQL) -> feuille avec message explicite PAR TUILE, pas un plantage de tout le classeur ✅
- [x] `data.buildWorkbookSheetsAsync(state, computeMeasureSeries)` — seule une tuile Barres en mode mesure passe par `computeMeasureSeries` injecté, toutes les autres tuiles restent calculées via `tileExportSheet` (chemin pur/synchrone inchangé), même préfixage de page que `buildWorkbookSheets` ✅
- [x] **Export Excel réel, tuile YTD contre les 47 040 lignes de `BI_StressTest`** (2026-10-21) : classeur téléchargé relu (SheetJS côté Node), feuille de la tuile mesure contient 84 lignes (7 ans × 12 mois, comme la vérification à l'écran de la feature DAX ci-dessus), toutes les valeurs YTD sont des nombres finis, plus aucun message "non disponible" — vraies valeurs DuckDB-WASM, pas un repli 🌐
- [x] Formulaire : champ "Mode" visible uniquement pour le type "Barres" (masqué en changeant vers KPI), champ "Colonne date" visible uniquement quand le mode n'est pas "Brut" 🌐
- [x] Formulaire : passer le mode à un mode non-Brut masque Dimension/Drill-down (`formHasNoDimension`, même traitement que KPI/jauge) 🌐
- [x] Formulaire : soumission bloquée avec une alerte si un mode non-Brut est choisi sans "Colonne date" ✅ (vérifié par relecture du code, garde symétrique à `isScatter && !measureYSelect.value`, pas de cas Playwright dédié)
- [x] Création réelle d'une tuile Cumul via le formulaire (combobox "Colonne date" = `Date`, mesure = `Montant`, agrégat = somme) contre les 47 040 lignes réelles de `BI_StressTest` : 84 points (7 ans × 12 mois), série strictement croissante (`Montant` toujours positif dans ce jeu de test), dernier point = somme totale (`aggregateSingle`) 🌐
- [x] Édition de cette même tuile Cumul -> YTD : les données affichées changent bien (pas un flash de l'ancien résultat cumulatif pendant le calcul asynchrone), repart nettement plus bas au changement d'année 🌐
- [x] Édition YTD -> Comparaison N-1 : 2 séries avec légende, `previousYear` au 13e point égale exactement la valeur brute du 1er point (décalage d'un an vérifié sur le vrai jeu de données, pas seulement le jeu synthétique) 🌐
- [x] Clic sur une tuile en mode mesure : aucun filtre croisé posé (un point est un mois calculé, pas une vraie valeur de dimension) 🌐
- [x] [BUG POTENTIEL évité, repéré en écrivant ce test AVANT qu'un utilisateur ne le remonte] Édition de cette MÊME tuile de Comparaison N-1 vers "Brut" : redevient cliquable et pose bien un cross-filter — vérifie que l'instance ECharts partagée entre les deux chemins de rendu (`getOrCreateChartInstance`) n'est pas restée bloquée avec un gestionnaire de clic jamais câblé 🌐
- [x] Régression : une tuile Barres normale (jamais passée par le mode mesure) fonctionne toujours à l'identique après la factorisation de la création d'instance ECharts/le déplacement de `numericGrid` en portée module 🌐
- [x] Round-trip de persistance : `measureMode`/`dateColumn` survivent à `saveConfig`/`loadConfig` ; une tuile Barres SANS ces champs (format d'avant cette feature) reste lue correctement (compat ascendante) 🌐
- [x] `buildWorkbookSheetsAsync` + génération XLSX réelle (SheetJS) contient les vraies valeurs Cumul/YTD/N-1 pour une tuile en mode mesure dans le classeur, pas seulement sans plantage (voir l'entrée dédiée 2026-10-21 plus haut) 🌐
- [ ] **[NON TESTABLE ICI]** `tile.dateColumn` contre une vraie colonne Grist de type `Date`/`DateTime` natif (format réellement renvoyé par `fetchTable` jamais confirmé ici, voir HYPOTHESES.md point 14d) — ce POC ne teste que le format ISO `AAAA-MM-JJ` de son propre jeu de données
- [ ] Granularité jour/trimestre/année configurable, fenêtre glissante (ex. "12 derniers mois") — délibérément HORS PÉRIMÈTRE, granularité mensuelle fixée en v1 (voir HYPOTHESES.md/ROADMAP.md) ⬜

### `js/grist-api.js` + `js/main-session.js:switchTable` — lectures du démarrage en parallèle (30/11/2026, `node dev-tests/test-boot-reads.js`)

Un faux `grist.docApi` garde chaque lecture en attente ; l'essai répond à toutes celles qui attendent (un « tour ») et compte les tours — jamais l'horloge, donc rien qui dépende de la charge de la machine.
- [x] `loadTable`, `readColumnFormats`, `readLinkSchema`, `refColumnsForTable`, `readDocumentSchema` : un tour chacun (avant : 3, 3, 2, 2, 1), mêmes résultats (dates converties, types et options de colonne, réglages du document, tables liées sans colonnes d'aide ni table interne) ✅
- [x] La vague du démarrage (formats + schéma des liens + table) : un tour, UNE lecture de `_grist_Tables`, de `_grist_Tables_column`, de `_grist_DocInfo` ✅
- [x] Jamais un schéma périmé : une lecture demandée après un changement (même une micro-tâche plus tard) repart chez Grist ✅
- [x] Pannes rattrapées comme avant : `_grist_DocInfo` qui échoue ou lève tout de suite (options de colonne gardées), `_grist_Tables_column` illisible (formats vides, aucun schéma des liens, aucune clé suggérée, table chargée quand même, dates non converties), table absente des métadonnées ; aucune promesse rejetée sans écouteur ✅
- [x] Câblage de `switchTable` lu dans les sources : trois lectures lancées ensemble, attendues AVANT `store.setPages`, `formatsRead` aussi attendue quand la table ne change pas, remise à zéro de l'affichage avant la lecture de la configuration ✅
- [x] Sept fautes volontaires vues (lectures en file, table avant ses types, réglages après les colonnes, aucun partage, partage éternel, deux pannes non rattrapées) ✅
- [ ] **[NON TESTABLE ICI]** le gain réel sur un document hébergé (latence de `docApi` réelle) et l'ordre de réponse de plusieurs `fetchTable` en vol dans un vrai Grist ⬜

### `js/duckdb-engine.js` + `js/charts.js` — DuckDB-WASM pour TOUTE agrégation au-delà d'un seuil (Roadmap Tier 2, Node pour la logique pure, Playwright pour le seuil/le rendu réels)

> **Retiré le 23/12/2026** : plus de seuil (`useDuckDb`, `setDuckDbThreshold`, `DUCKDB_ROW_THRESHOLD` n'existent plus), toute agrégation est en JavaScript. Le scénario « 6 000 lignes » de `dev-tests/test-browser.js` vérifie maintenant qu'AUCUNE requête vers un moteur SQL ni un `.wasm` ne part, que `GristBI.duckdbEngine` et `GristBI.charts.setDuckDbThreshold` n'existent pas, et que les tuiles se dessinent avec les mêmes valeurs.

Même contrainte de service HTTP local que les deux sections précédentes. Seuil : `DUCKDB_ROW_THRESHOLD`
dans `js/charts-core.js` (`useDuckDb(rows)`) — **5 000 lignes du 21/10/2026 au 30/11/2026, 5 000 000
depuis** : DuckDB était 65 à 170 fois plus lent que le JS à tout volume mesuré et imposait ~2,5 s de
« Calcul… » à l'ouverture du document de démo (voir HYPOTHESES.md, « Premier affichage »). Les entrées
ci-dessous décrivent le chemin DuckDB tel qu'il a été éprouvé à 5 000 lignes : elles se rejouent en
appelant `GristBI.charts.setDuckDbThreshold(5000)` avant le rendu (`dev-tests/test-browser.js`, scénario
« 6 000 lignes », le fait). **Entrée du 30/11/2026** : à 6 000 lignes dans la vraie page, AUCUNE requête
vers `duckdb-browser`/`duckdb-eh` et `GristBI.duckdbEngine.isReady()` faux, valeurs égales à
`groupByAggregate` 🌐 ; seuil baissé à 5 000 : le moteur se charge et rend les mêmes barres 🌐.

- [x] Sous le seuil (jeu de données < 5000 lignes) : AUCUN appel à `GristBI.duckdbEngine` depuis `js/charts.js`, quel que soit le type de tuile — vérifié en patchant les 3 fonctions du moteur et en comptant les appels réels avant/après un filtre qui fait repasser une tuile sous le seuil 🌐
- [x] Au-dessus du seuil (47 040 lignes réelles de `BI_StressTest`) : `GristBI.duckdbEngine.groupByAggregate`/`aggregateSingle`/`pivotTable` RÉELLEMENT appelés (compteur instrumenté) pour les 7 types de tuile (bar/pie/treemap/scatter/kpi/gauge/pivot) 🌐
- [x] Valeurs identiques au chemin JS pur sur les mêmes lignes réelles : `groupByAggregate` (bar/pie), `aggregateSingle` (kpi/gauge), `pivotTable` cellule par cellule (pas seulement les totaux) — voir aussi l'entrée dédiée de `js/duckdb-engine.js` plus haut 🌐
- [x] KPI : valeur ET tendance (`computeTrendAsync`/`trendFromGroups`) lancées en parallèle (`Promise.all`), pas en séquence — vérifié par relecture du code (pas de test de latence dédié, le gain n'est mesurable qu'en conditions réseau réelles) ✅
- [x] Scatter : les deux agrégations (mesure X/mesure Y) lancées en parallèle, même raisonnement ✅
- [x] Instance ECharts partagée (`getOrCreateChartInstance`) reste la MÊME à travers plusieurs re-rendus asynchrones successifs d'une tuile au-dessus du seuil (pas de dispose+recréation implicite qui perdrait le gestionnaire de clic déjà câblé) — instance non disposée, `showLoading`/`hideLoading` appelés pendant le calcul 🌐
- [x] Un compteur de rendu PARTAGÉ par tuile (`renderSeq`/`bumpSeq`/`isStale`, pas un par fonction de rendu) : si une tuile change de type (ex. Barres -> KPI) pendant qu'un calcul DuckDB du type précédent est encore en vol, ce résultat périmé est bien abandonné — vérifié par relecture du code (le même mécanisme protégeait déjà `renderMeasureChart` avant cette extension, voir plus haut) ✅
- [x] Échec du calcul DuckDB (import rejeté/erreur SQL) au-dessus du seuil : repli silencieux sur le calcul JS pur (`console.warn`, pas de tuile cassée) — vérifié par relecture du code (`try`/`catch` autour de chaque appel `GristBI.duckdbEngine.*` dans `computeGroupBy`/`computeAggregateSingle`/`computePivot`), pas reproduit en conditions réelles (nécessiterait de faire échouer le chargement WASM lui-même, non simulé ici) ⬜
- [x] [BUG RÉEL ci-dessous, trouvé en relecture avant commit] `renderGauge`/`renderChart` : masque de chargement ECharts (`showLoading`/`hideLoading`) jamais bloqué même quand une tuile repasse SOUS le seuil pendant qu'un calcul DuckDB AU-DESSUS du seuil est encore en vol pour cette même tuile — `hideLoading()` rendu inconditionnel (après le contrôle `isStale`/`isDisposed()`) plutôt que gardé derrière le `usingDuckDb` de CE SEUL appel. Vérifié par relecture du code (chemin d'exécution tracé, aucun autre appel à `hideLoading()` sur cette instance ailleurs dans `js/`) ✅ — PAS reproduit par un test Playwright chronométré malgré plusieurs tentatives (délai artificiel injecté dans `GristBI.duckdbEngine.groupByAggregate`, deux rendus synchrones consécutifs pour la même tuile) : le navigateur headless n'a pas permis d'isoler de façon fiable la fenêtre de course nécessaire ⬜ — voir HYPOTHESES.md pour le détail
- [ ] **[NON TESTABLE ICI]** Gain de performance réel chiffré DuckDB vs JS pur sur un volume encore plus grand que 47 040 lignes, ou sur un réseau/matériel représentatif d'un vrai poste utilisateur — ce sandbox ne mesure que la correction des valeurs, pas le temps de calcul

### `js/data.js` + `js/combobox.js` + `js/main.js` — autocomplétion des VALEURS dans la barre de filtres avancés (Roadmap Tier 1.5, Node + Playwright)

- [x] `distinctColumnValues` — ordre de 1re apparition (pas alphabétique), conversion en chaîne, `null`/`undefined`/`''` ignorés, dédupliqué, plafonné (`max`), tableau vide en entrée ✅
- [x] Colonne texte sélectionnée dans le filtre avancé -> le champ "Recherche" propose les valeurs réellement présentes dans CETTE colonne, dans l'ordre de 1re apparition 🌐
- [x] ArrowDown puis Entrée remplit le champ avec la suggestion surlignée SANS soumettre le formulaire (l'utilisateur peut encore ajuster) 🌐
- [x] Un Entrée NU (texte déjà tapé, aucune suggestion surlignée) soumet directement le formulaire — comportement natif normal pour un champ dans ce `<form>`, cohérent avec min/max/date, pas un cas particulier pour "Recherche" 🌐
- [x] Une sous-chaîne libre qui ne correspond à AUCUNE valeur exacte (ex. "cam" pour "Webcam HD") : filtrage/surlignage des suggestions par sous-chaîne, ET survit au blur sans être corrigée (mode `strict: false`) 🌐
- [x] [BUG RÉEL #13 ci-dessous] Changer de colonne de filtre (donc rafraîchir les suggestions via `setOptions`) ne doit jamais écraser une saisie libre déjà en place, même hors-liste 🌐
- [x] Soumission réelle (bouton "+ Filtre") d'un filtre `contains` par sous-chaîne : effet réel sur les lignes visibles des tuiles 🌐
- [x] [BUG RÉEL #15 ci-dessous] Changer de TABLE rafraîchit bien les suggestions sur les lignes de la NOUVELLE table, pas un cycle de retard sur l'ancienne 🌐
- [x] [BUG RÉEL #14 ci-dessous] `updateAdvancedFilterFieldsForColumn` appelée comme callback direct d'un `addEventListener('change', ...)` ne reçoit jamais l'`Event` à la place de son paramètre `rows` optionnel ✅ (vérifié par relecture du code + absence d'erreur "rows is not iterable" sur toute la suite Playwright)
- [x] [BUG RÉEL #16 ci-dessous, partagé avec le sélecteur de table] Entrée sur une saisie combobox STRICTE sans aucune correspondance ne doit JAMAIS laisser fuiter un évènement `change` natif du navigateur avec la valeur brute invalide 🌐 (`combobox-test.js`, via un compteur `strictChangeCount`)
- [ ] Autocomplétion des valeurs pour les champs min/max (numérique) et date (plage/relative) — délibérément HORS PÉRIMÈTRE, voir HYPOTHESES.md/ROADMAP.md (native déjà meilleure UX pour ces cas) ⬜

### `js/demo-data.js` (Node, `dev-tests/test-data.js`)

Table de démo "rapide" (`buildSampleRows`/`defaultTiles`/`COLUMNS`/`ANNEES`/`SEMAINES`) retirée
(2026-09-16, demande explicite de l'utilisateur — voir HYPOTHESES.md) : `BI_StressTest` restait
alors la SEULE table que ce widget créait. **Depuis le 2026-10-21, ce widget ne crée plus AUCUNE
table de données** (`BI_StressTest` elle-même a été retirée de la production, voir plus haut/plus
bas) — `js/demo-data.js` ne reste que comme fixture de test Node pure, jamais chargée par
`index.html`/`dev-tests/harness.html`. Les cas de test ci-dessous restent valides TELS QUELS : ils
exercent les fonctions pures du fichier (`buildLargeSampleRows`/`defaultLargeTiles`/
`deriveDateColumn`), inchangées par ce retrait, seulement depuis `dev-tests/test-data.js` plutôt que
depuis le widget réel.

- [x] `buildLargeSampleRows` — volume exact (~47 040), colonnes complètes, valeurs positives ✅
- [x] `buildLargeSampleRows` — perf de génération + 3 agrégations/filtrages combinés (garde-fou généreux, pas un budget de perf précis) ✅
- [x] `defaultLargeTiles` — chaque tuile référence des colonnes qui existent réellement dans `buildLargeSampleRows`, au moins une démontre le drill-down à 2 niveaux/la tendance KPI/`drillCrossFilter` ✅
- [x] `deriveDateColumn` — cohérent avec la colonne `Date` générée directement par `buildLargeSampleRows` (pas deux implémentations divergentes) ✅

### `js/grist-api.js` (Playwright contre `dev-tests/grist-stub.js` — mock en mémoire, PAS un vrai `grist.docApi`)

- [x] `loadOrCreateTable` — première connexion crée la table + remplit (progression affichée) 🌐
- [x] `loadOrCreateTable` — deuxième connexion à une table déjà créée ne renvoie AUCUNE action `AddRecord`/`RemoveRecord` [comportement demandé explicitement par l'utilisateur] 🌐
- [x] `loadOrCreateTable` — deuxième connexion renvoie des valeurs IDENTIQUES (pas régénérées) 🌐
- [x] `applyActionsInChunks` — découpage en lots de 2000, progression appelée après chaque lot 🌐
- [x] `loadConfig`/`saveConfig` — round-trip complet (tuiles réordonnées + bookmark) via appel direct à `loadConfig()` (pas de `page.reload()`, le mock n'a pas de stockage hors mémoire JS) 🌐
- [x] `normalizeConfig` — ancien format tableau brut `[tiles]` lu correctement, reconstitué en une page unique 🌐 (écrit directement dans `BI_Dashboard_Config` puis relu via `loadConfig()`)
- [x] `normalizeConfig` — format intermédiaire `{tiles, bookmarks}` (avant les pages) lu correctement, tuiles + bookmarks conservés 🌐
- [x] `normalizeConfig` — format courant `{pages, currentPageId, bookmarks}` round-trippé sans perte via `saveConfig`/`loadConfig` 🌐
- [x] `normalizeConfig` — `currentPageId` sauvegardé ne correspondant à aucune page → repli sur la première page ✅ (Node, via `setPages` qui partage la même logique de repli)
- [ ] `saveConfig` — deux sauvegardes rapprochées (debounce 600ms) ne créent pas deux lignes `AddRecord` pour la même table ⬜
- [ ] **[NON TESTABLE ICI]** round-trip réseau réel de `applyUserActions` contre un vrai `grist.docApi` (latence, taille de payload) — voir `HYPOTHESES.md` point 10
- [ ] **[NON TESTABLE ICI]** lecture de `_grist_Tables`/`_grist_Tables_column` (types de colonnes réels) contre un vrai document — le mock ne simule pas ces tables système

### `js/grist-api.js` — évolution de schéma SANS nouvelle table (`schema-migration-test.js`, Playwright, mock étendu avec `AddColumn`/`RenameTable`)

**Historique, scénario de création/renommage RETIRÉ (2026-10-21)** : ces cas documentaient
`loadOrCreateStressData` (création fraîche de `BI_StressTest`) et `migrateLegacyTableName`
(renommage d'un ancien `BI_StressTest_v1`/`_v2` legacy) — les deux ont été retirés avec le reste du
code de création de table de données (voir plus haut). **Ne pas confondre avec `normalizeConfig`**
(section précédente, round-trip des 3 formats historiques de `BI_Dashboard_Config`) : c'est un
mécanisme totalement distinct, qui lui n'a PAS été touché par ce retrait — un document avec un
ancien format de configuration continue de se charger sans perte. Le mécanisme `ensureColumnsUpToDate`
+ `AddColumn` + backfill JS, lui, reste bien vivant : il continue de s'appliquer aux 3 tables
internes que ce widget crée encore (`BI_Dashboard_Config`/`BI_Dashboard_Comments`/
`BI_Dashboard_UserProbe`), seul le scénario "table de données versionnée" ci-dessous a disparu avec
`BI_StressTest` :
- [x] Première installation (aucune table) → création fraîche sous le nom FIXE (`BI_StressTest`, sans suffixe de version), toutes les colonnes présentes dès la génération 🌐
- [x] Rechargement avec un schéma déjà à jour → relecture simple, aucune action `AddColumn`/`UpdateRecord` déclenchée 🌐
- [x] Table déjà existante sous le nom fixe mais avec un schéma ANCIEN (colonne manquante) → `AddColumn` puis backfill exact des lignes déjà présentes via `UpdateRecord` (valeurs calculées par `deriveDateColumn`, PAS une formule Grist), aucune ligne perdue ni dupliquée, `result.created === false` 🌐
- [x] Ancien nom de table VERSIONNÉ (`BI_StressTest_v2`) existant, nom fixe absent → `RenameTable` vers le nom fixe, puis complétion du schéma comme ci-dessus ; UNE SEULE table dans le document au final (pas de doublon `_v2` + nom fixe) 🌐
- [ ] Deux anciens noms versionnés coexistant (`_v2` ET `_v1`) → seul le premier de `LEGACY_*_TABLE_NAMES` (le plus récent) est renommé, l'autre reste orphelin ⬜ (comportement voulu — un seul cas réel plausible en pratique, l'utilisateur n'aurait jamais eu qu'UNE version legacy à la fois vu le rythme de ce projet) — pas de cas Playwright dédié
- [ ] **[NON TESTABLE ICI]** `AddColumn`/`RenameTable` contre un vrai `grist.docApi` — le mock les simule de façon minimale (voir `grist-stub.js`), jamais vérifié en conditions réelles

### `js/grist-api.js` — course au démarrage entre `grist.ready()` et le 1er `docApi` (`table-race-test.js`, Playwright, mock étendu avec `__gristStubRaceCalls`/`__gristStubPreseed`/`__gristStubCollideOnAddTable`/`__gristStubCollideOnRenameTable`)

Matrice à **10 scénarios** (correctif v2, après qu'un premier correctif à délai fixe de 500ms se soit
révélé insuffisant en conditions réelles — bug remonté DEUX FOIS par l'utilisateur ; affinée ensuite
par une revue adversariale via le Workflow tool, demande explicite de l'utilisateur de croiser
davantage de scénarios — voir HYPOTHESES.md) :

**Statut après le retrait de `BI_StressTest` (2026-10-21)** — ces entrées `[BUG RÉEL]` ne sont PAS
supprimées (règle du projet, voir le process en tête de ce fichier), mais leur code sous-jacent a
en partie changé : les DEUX mécanismes de garde (`tableExistsConfirmed`, et la comparaison du
`table_id` réel après `AddTable`) sont toujours bien vivants et exercés — ils protègent désormais la
création de `BI_Dashboard_Config`/`BI_Dashboard_Comments`/`BI_Dashboard_UserProbe` plutôt que celle
de `BI_StressTest`, qui n'existe plus. Seul le scénario 7/10, qui portait spécifiquement sur le
contrôle interne de `migrateLegacyTableName`, documente un mécanisme qui n'existe plus du tout
(fonction retirée avec `BI_StressTest`) — gardé tel quel comme trace du bug réel trouvé à l'époque,
plus rejouable depuis ce retrait.

- [x] 1/10 Session sans course simulée : création normale d'une table qui n'existe pas encore, `created: true`, volume exact 🌐
- [x] 2/10 Course résolue au 1er essai de rattrapage (~300ms) sur une table qui existe DÉJÀ (préremplie via `__gristStubPreseed`) : `created: false`, AUCUNE duplication 🌐
- [x] 3/10 Course résolue à un essai INTERMÉDIAIRE (~2,1s, 3 échecs avant succès) : toujours `created: false`, AUCUNE duplication 🌐
- [x] 4/10 Budget d'attente ENTIÈREMENT épuisé (~9,3s, 6 échecs) mais la table est réellement neuve : création normale, pas de blocage infini 🌐
- [x] [BUG RÉEL — le plus significatif de ce correctif] 5/10 PIRE CAS : budget épuisé ET la table existe VRAIMENT (collision naturelle sur `AddTable`, détectée par défaut depuis la revue adversariale) → le garde-fou principal échoue, mais le filet de sécurité INDÉPENDANT (comparaison du `table_id` réellement renvoyé par `AddTable`, voir HYPOTHESES.md/`pick_table_ident`) empêche toute duplication : 47040 lignes exactement (pas 94080), table fantôme créée mais laissée VIDE, `console.error` explicite loggé, table fantôme visible mais non supprimée (`RemoveTable` jamais utilisé dans ce projet) 🌐
- [x] 6/10 Même filet de sécurité, isolé sur `BI_Dashboard_Config` (indépendamment de la table de données) : la config réelle préexistante reste lisible/correcte malgré la collision 🌐
- [x] [2e BUG RÉEL, trouvé en construisant cette matrice] 7/10 Course sur le contrôle interne (non protégé auparavant) de `migrateLegacyTableName`, avec `__gristStubRaceCalls = 6` calibré pour épuiser EXACTEMENT le budget du 1er contrôle (ni plus ni moins — la valeur qui distingue le correctif `_rawTables = null` sur épuisement, ajouté suite à la revue adversariale, d'un simple oubli) : une table sous un nom LEGACY (`BI_StressTest_v2`) doit toujours être correctement renommée 🌐
- [x] 8/10 Idempotence sur 3 rechargements successifs avec des profils de course variés (aucune course / résolue tôt / résolue tard) : le nombre de lignes ne croît JAMAIS 🌐
- [x] 9/10 Chemin normal (pas de course) : coût du garde-fou reste NUL, les deux contrôles d'existence combinés (`BI_StressTest` + `BI_Dashboard_Config`) restent sous 1000ms 🌐
- [x] [3e BUG RÉEL, trouvé par la revue adversariale, pas par l'utilisateur] 10/10 Collision `RenameTable` (le même mécanisme de suffixage silencieux que `AddTable`, mais sans retour exploitable pour le détecter aussi déterministement — voir HYPOTHESES.md) : filet de sécurité en CONSTAT (nouveau contrôle post-renommage + `console.error` explicite), pas en prévention — le déclencheur réel (vraie concurrence à deux acteurs) est assumé plutôt que reproduit (structurellement impossible à simuler dans une seule page séquentielle), via un nouveau hook `__gristStubCollideOnRenameTable` forçant directement la collision pour vérifier le mécanisme de détection 🌐
- [x] **Vérifié positivement scénario par scénario** : `git stash` isolant temporairement l'ancien `js/grist-api.js`/`grist-stub.js` (état du premier correctif, délai fixe 500ms, pas de détection de collision, `migrateLegacyTableName` non protégé) — 6 des 9 scénarios de la matrice initiale (3, 4, 5, 6, 7, 8) échouaient bien contre cet ancien code ; puis, après la revue adversariale, vérification CIBLÉE des deux mécanismes ajoutés (reversion manuelle temporaire de chaque ligne, pas un `git stash` complet) : le scénario 7/10 (calibré à `raceCalls=6`) échoue bien sans `_rawTables = null` sur épuisement, et le scénario 10/10 échoue bien sans le contrôle post-`RenameTable`
- [ ] **[NON TESTABLE ICI]** Le timing réel de la négociation d'accès Grist (postMessage asynchrone) — la simulation est déterministe (compteur d'appels), pas basée sur un vrai délai réseau à rater
- [ ] **[NON TESTABLE ICI, limite résiduelle documentée]** Une négociation d'accès dépassant même le budget renforcé de ~9,3s COMBINÉE à la présence d'une table sous un ancien nom versionné — le seul cas restant non couvert par aucun filet de sécurité (voir HYPOTHESES.md, point 13bis)
- [ ] **[HORS PÉRIMÈTRE, documenté plutôt que testé]** `AddColumn` exposé à la même classe de collision qu'`AddTable`/`RenameTable` (conséquence bien moindre : colonne orpheline, pas duplication de lignes) ; vraie concurrence à deux onglets/sessions sur `saveConfig`/`AddColumn`/`RenameTable` (classe de problème différente de la course de négociation au démarrage ciblée ici, nécessiterait une vraie synchronisation multi-session) ; `listTables()`/`fetchTable()`/`applyUserActions()` qui REJETTERAIENT plutôt que de renvoyer une liste vide (déjà sûr par construction : remonte au `try/catch` de `bootstrap()`, échec visible plutôt que duplication silencieuse) — voir HYPOTHESES.md pour le détail de chaque décision

### `js/charts.js` + `js/main.js` — rendu navigateur (Playwright contre `dev-tests/harness.html`)

- [x] Rendu initial : 3 tuiles (barres/camembert/KPI) sur les mêmes données 🌐
- [x] Cross-filtering au clic : les autres tuiles se filtrent, le KPI change de valeur 🌐
- [x] Reclic : le filtre est retiré, le KPI revient à sa valeur initiale 🌐
- [x] Réconciliation DOM incrémentale : pas de perte d'instance ECharts au changement d'état [BUG RÉEL : `innerHTML=''` détachait les instances ECharts en cache] 🌐
- [x] Drill-down 3 niveaux réels (clic niveau racine → niveau 1 → niveau 2) 🌐
- [x] Au niveau le plus profond, cliquer devient un cross-filter (pas un 4e niveau) 🌐
- [x] Remontée partielle via un segment intermédiaire du fil d'Ariane 🌐
- [x] Closure vivante : le gestionnaire de clic relit l'état du store à chaque clic, pas une référence figée à la création de l'instance [BUG RÉEL potentiel : édition de tuile ou drill-down après création de l'instance ECharts] 🌐
- [x] Édition de tuile : formulaire pré-rempli, soumission met à jour sans doublon ni changement de position 🌐
- [x] Réorganisation (◂/▸) : ordre vérifié, boutons désactivés en bout de liste 🌐
- [x] Bookmarks : sauvegarde avec filtre+drill actifs, effacement, restauration via le menu 🌐
- [x] Visibilité réelle des champs conditionnels du formulaire (`isHidden()`, pas juste `.hidden`) [BUG RÉEL : `.field[hidden]` annulé par une règle `display:flex` d'égale spécificité, 2 occurrences distinctes du même bug] 🌐
- [x] Connexion automatique au chargement (bootstrap), sans clic 🌐
- [x] Aucun bouton "Générer" dans le DOM après le retrait de l'UI 🌐
- [x] `drillCrossFilter` : KPI et tuile Région réagissent au drill d'une autre tuile 🌐
- [x] `drillCrossFilter` : badges cumulés à 2 niveaux (ex. Annee + Mois) 🌐
- [x] `drillCrossFilter` : tout disparaît en remontant à la racine 🌐
- [x] `drillCrossFilter` : case à cocher visible seulement si niveau 1 choisi, préremplie à l'édition 🌐
- [x] `drillCrossFilter` : décochée + sauvegardée → drill-down redevient purement local 🌐
- [ ] Stress dataset (~47 040 lignes) : cross-filtering reste correct à ce volume ⬜ (couvert par un script scratch non maintenu, à réintégrer si le volume redevient un point de risque)
- [x] Modale de détail (substitut du drillthrough) : bouton "Détail" visible sur chaque tuile, clic → lignes de `rowsForTile` affichées (titre avec le bon compte), tableau plafonné à 500 lignes + message de troncature au-delà, fermeture via le bouton 🌐
- [x] Modale de détail : compte de lignes correct après un cross-filtre posé sur une AUTRE tuile (fermée puis rouverte) 🌐
- [x] Modale de détail : titre retraduit après bascule de langue fr/en (pluriel correct des deux côtés) 🌐
- [ ] Modale de détail : mise à jour EN DIRECT (sans fermer/rouvrir) quand un filtre change pendant qu'elle est ouverte ⬜ — garanti par construction (même rappel systématique `render() → renderDetailModal()` que pour `renderCommentsModal()`, déjà éprouvé), tentative Playwright non concluante (flakiness du clic répété sur un camembert plein, voir HYPOTHESES.md)
- [x] Clés de jointure suggérées (data blending) : table secondaire reliée par une vraie colonne `Ref:` → les 2 comboboxes de clé se préremplissent automatiquement, jointure appliquée avec les bonnes colonnes secondaires 🌐
- [x] Clés de jointure suggérées : une clé principale déjà choisie à la main est conservée au changement de table secondaire (jamais écrasée par la suggestion) 🌐
- [x] Clés de jointure suggérées : repli sans suggestion (clés vides, `state.blend` à `null`) quand la table secondaire choisie n'a aucune relation `Ref:` connue avec la table principale 🌐
- [x] Auteur des commentaires reconnu automatiquement : table-sonde `BI_Dashboard_UserProbe` créée une seule fois (2e appel réutilise la promesse mémorisée, pas de 2e table), round-trip `AddRecord`/`fetchTable`/`RemoveRecord` sans exception 🌐
- [x] Auteur des commentaires : repli sur la saisie manuelle + mémorisation `localStorage` inchangés quand la détection échoue (systématique contre ce mock, qui ne simule pas le moteur de formules Grist) 🌐
- [x] Auteur des commentaires : `index.html` (import map distinct de `dev-tests/harness.html`, piège historique #18) continue de charger sans erreur après ce changement 🌐
- [ ] Auteur des commentaires : chemin de détection RÉUSSIE (`user.Email` réellement résolu par le moteur de formules Grist) ⬜ **[NON TESTABLE ICI]** — aucun mock de ce dépôt ne simule le moteur de formules Grist ni l'identité utilisateur côté serveur, voir HYPOTHESES.md
- [x] Tuile Waterfall : création + rendu (canvas non vide), clic sur la 1re barre pose un cross-filter identique à une tuile "bar" sur les mêmes données 🌐
- [x] Tuile Radar : création + rendu (canvas non vide), clic au centre NE pose AUCUN filtre (garde explicite, voir HYPOTHESES.md) 🌐
- [x] Radar : `#tile-drill-field` masqué dans le formulaire (`supportsDrillDown`), contrairement à bar/waterfall où il reste visible 🌐
- [x] Radar "compétences en colonnes" (`tile.radarAxisMode === 'columns'`) : `#tile-radar-mode` bascule `#tile-dimension-field`/`#tile-measure-field`/`#tile-agg-field` (mode "dimension") contre `#tile-radar-axes-field` (mode "columns") ; "+ Axe" apparaît seulement une fois le dernier axe rempli, limité à `MAX_RADAR_AXES` 🌐
- [x] Radar "compétences en colonnes" : `#tile-radar-axes` ne propose que des colonnes numériques (`numericColumns`/`inferColumnKind`) ; une même colonne choisie deux fois comme axe est bloquée à la soumission (`tileForm.alert.radarAxesDuplicate`) ✅
- [x] Radar "compétences en colonnes" : rendu d'un radar à N axes = la moyenne de chaque colonne choisie sur les lignes visibles (pas une agrégation configurable), soumis à côté d'un 2e radar en mode "dimension" classique dans la même session de formulaire sans régression sur ce dernier 🌐
- [x] `tileExportSheet` en mode "columns" : en-tête = les colonnes choisies, une seule ligne = la moyenne de chaque colonne ; mode "dimension" inchangé (même branche générique qu'avant) ✅
- [ ] Radar "compétences en colonnes" au-delà du seuil DuckDB (`DUCKDB_ROW_THRESHOLD`) ⬜ **[NON TESTABLE ICI]** — la table de démonstration du harnais n'a que 8 lignes, voir HYPOTHESES.md
- [x] Radar — comparaison élève/moyenne (`tile.radarEntityColumn`/`tile.radarEntityValue`) : les 3 nouveaux champs (`#tile-radar-entity-column`, `#tile-radar-entity-value`, `#tile-radar-compare-average`) visibles pour `type === 'radar'` dans les deux modes d'axes, masqués sinon ; la liste de valeurs de `#tile-radar-entity-value` se recalcule à chaque changement de `#tile-radar-entity-column` 🌐
- [x] Radar — comparaison élève/moyenne, mode "columns" : entité seule (1 série) et entité + case "moyenne" cochée (2 séries, légende "Eleve X" / "Moyenne du groupe"), rendu sur un jeu de données réaliste (400 lignes, 5 colonnes de compétence, préremplifié via `__gristStubPreseed`, pas le mock par défaut à 8 lignes) 🌐
- [x] Radar — comparaison élève/moyenne, mode "dimension" classique : mêmes 2 séries, l'axe list vient du GROUPE entier (jamais de l'entité) ; un axe que l'entité n'a pas est comblé à 0 ✅
- [x] Radar — comparaison élève/moyenne : une valeur d'entité orpheline (absente des lignes filtrées pour la tuile) retombe silencieusement sur le rendu SANS entité, jamais une erreur ni un polygone vide ✅
- [x] Radar — comparaison élève/moyenne : édition d'une tuile existante (`startEditTile`) préremplit correctement les 3 nouveaux champs 🌐
- [x] `tileExportSheet` radar avec entité (modes "columns" et "dimension") : 1 ligne par série, colonne "Série" en tête, même comblement à 0/repli orphelin qu'au rendu écran ✅
- [x] `index.html` vérifié séparément de `dev-tests/harness.html` après cette feature (chargement direct, hors mock) : les 7 ids de champ radar présents dans le DOM, aucune erreur structurelle de type bug #27 ci-dessous 🌐
- [ ] Redimensionnement réel du panneau Grist (ResizeObserver) ⬜ **[NON TESTABLE ICI]** — logique de coalescing vérifiée par lecture de code seulement
- [ ] `window.resize` classique (hors ResizeObserver) ⬜
- [x] [BUG RÉEL #17 ci-dessous] Aucun canvas ECharts ne déborde sous sa carte `.tile` (comparaison `getBoundingClientRect()`, pas une inspection visuelle), à l'état initial ET sur une tuile drillée avec fil d'Ariane à 2 niveaux réellement affiché (pire cas) 🌐

### `js/main.js` — formulaire de drill-down à N niveaux (Roadmap Tier 1, Playwright)

- [x] 1 seul niveau affiché au départ, bouton "+ Niveau" caché tant que le niveau 1 est vide 🌐
- [x] Remplir le niveau 1 → le bouton "+ Niveau" apparaît 🌐
- [x] Cliquer "+ Niveau" ajoute un select supplémentaire à chaque clic (testé jusqu'à 4 niveaux) 🌐
- [x] Plafond `MAX_DRILL_LEVELS` (5) atteint → le bouton "+ Niveau" disparaît 🌐
- [x] Une tuile créée avec 4 niveaux persiste bien `drillDimensions` dans cet ordre exact 🌐
- [x] Éditer cette tuile pré-remplit exactement le bon nombre de `<select>` avec les bonnes valeurs, dans l'ordre 🌐
- [x] Garde-fou : la dimension racine réutilisée comme niveau de drill déclenche une alerte, la tuile n'est PAS créée [BUG POTENTIEL évité, repéré en généralisant à N niveaux] 🌐
- [x] Vider le niveau 1 → décoche `drillCrossFilter` ET retire tous les niveaux suivants (cascade) 🌐
- [ ] Deux niveaux de drill (hors racine) avec la même colonne (ex. niveau 2 = niveau 4) → même garde-fou anti-doublon ⬜ (couvert par construction via `new Set(allDims).size !== allDims.length`, pas de cas Playwright dédié à ce sous-cas précis)
- [ ] Basculer le type de tuile vers "kpi" avec des niveaux de drill déjà configurés → `drillField` se cache, `drillDimensions` repart à `undefined` à la soumission ⬜

### `js/charts.js` + `js/main.js` — jauge, treemap, scatter (Roadmap Tier 1, Playwright)

- [x] Jauge : champs dimension/drill-down cachés (comme KPI), champs min/max visibles 🌐
- [x] Jauge : `aggregateSingle` réutilisée telle quelle, valeur agrégée positive affichée 🌐
- [x] Jauge : garde-fou min/max — `max <= min` déclenche une alerte, aucune tuile créée 🌐
- [x] Jauge : `splitNumber: 4` (5 graduations) plutôt que le défaut ECharts (11) [BUG RÉEL trouvé en capturant un screenshot : graduations qui se chevauchaient à la taille d'une tuile] 🌐
- [x] Treemap : version plate, une tuile par valeur de dimension, aucun asset externe requis 🌐
- [x] Treemap : `nodeClick: false` — le clic déclenche le gestionnaire générique (cross-filter/drill), pas le zoom natif d'ECharts pensé pour une hiérarchie multi-niveaux 🌐
- [x] Treemap : cliquer un rectangle cross-filtre bien les autres tuiles (KPI) 🌐
- [x] Scatter : libellé du champ mesure change en "Mesure X", champ "Mesure Y" apparaît 🌐
- [x] Scatter : deux `groupByAggregate` (une mesure par axe) associés par NOM de dimension (Map), pas par index 🌐
- [x] Scatter : chaque point porte un `name` explicite (contrairement à bar, l'axe est numérique des deux côtés — sans `name`, `params.name` serait `undefined` au clic) 🌐
- [x] Scatter : cliquer un point cross-filtre les autres tuiles ET pose le bon badge (`Produit = ...`) 🌐
- [ ] Jauge/treemap/scatter dans une tuile éditée (préremplissage du formulaire) ⬜ (préremplissage générique déjà couvert pour dimension/mesure/agrégat communs à tous les types ; pas de cas dédié pour measureY/gaugeMin/gaugeMax en édition)
- [ ] Treemap/scatter avec drill-down configuré (le mécanisme est générique, jamais testé explicitement sur ces 2 nouveaux types) ⬜

### `js/charts.js` + `js/main.js` — tableau croisé dynamique (pivot) (Roadmap Tier 2, Playwright)

- [x] Sélectionner le type "Tableau croisé" → libellé "Dimension (lignes)", champ "Dimension (colonnes)" visible, drill-down/tendance/mesure Y cachés (visibilité RÉELLE via `isHidden()`, pas juste l'état JS — voir la classe de bug `.field[hidden]`) 🌐
- [x] Garde-fou : dimension lignes = dimension colonnes → `alert`, AUCUNE tuile créée (nombre de tuiles inchangé après la tentative) 🌐
- [x] Création réelle d'une tuile pivot → une table HTML (`.pivot-table`) apparaît dans la tuile, avec une ligne et une colonne "Total" 🌐
- [x] Clic sur une cellule de donnée → exactement 2 filtres actifs (ligne + colonne, badges vérifiés) ; reclic sur la MÊME cellule → les 2 retirés (idempotence, comme bar/pie) 🌐
- [x] Clic sur un en-tête de ligne cross-filtre bien une AUTRE tuile (valeur du KPI vérifiée changer) 🌐
- [x] La tuile pivot source d'un filtre reste elle-même non filtrée sur son propre clic (toutes ses lignes/colonnes restent affichées, reste cliquable partout) — `rowsForTile` générique, aucun code dédié 🌐
- [x] Édition d'une tuile pivot → les deux champs de dimension (lignes/colonnes) se pré-remplissent correctement, le champ colonnes reste visible 🌐
- [x] Export Excel ne plante pas avec une tuile pivot dans le dashboard (déclenchement du téléchargement vérifié) 🌐
- [x] Stabilité dans le temps (voir la checklist méthodologique plus haut) : hauteur de la tuile pivot mesurée sur 6 échantillons successifs, aucune dérive (contrairement au bug réel #10 sur les tuiles ECharts) 🌐
- [ ] Cellule sans donnée (`.pivot-cell-empty`, "–" affiché) : vérifié uniquement sous Node (`pivotTable` → `null`) — pas encore rejoué en Playwright avec un jeu de données réellement lacunaire (le jeu de test de charge est un produit cartésien complet Region×Produit, donc aucune cellule vide n'apparaît avec les dimensions utilisées dans la validation manuelle) ⬜
- [ ] Deux tuiles pivot simultanées avec des filtres croisés qui se chevauchent (une pivot cross-filtre une autre pivot) ⬜ — comportement attendu par construction (mêmes primitives `toggleFilter`/`rowsForTile` que tout le reste), pas de cas dédié
- [ ] Script Playwright de cette validation non committé (voir `dev-tests/README.md` — convention de ce projet : seule `dev-tests/test-data.js` est un test de régression permanent, les scripts Playwright créés pendant le développement restent en scratch, comme pour `js/duckdb-engine.js`) ⬜

### `js/main.js` + `js/state.js` — dashboards multi-pages (Roadmap Tier 1, Playwright)

- [x] Démarrage : un seul onglet "Page 1", actif, aucun bouton de suppression tant qu'il n'y a qu'une page 🌐
- [x] « + Page » (prompt du nom) → nouvel onglet, navigation automatique dessus, zone de tuiles vide (`#empty-state` visible) 🌐
- [x] Ajouter une tuile sur la page 2 puis revenir sur la page 1 restaure EXACTEMENT les tuiles d'origine de la page 1, sans celle de la page 2 🌐
- [x] Filtre croisé posé sur la page 1 reste actif après bascule vers la page 2 (comportement global attendu, pas un bug) 🌐
- [x] Double-clic sur un onglet → `prompt()` de renommage → nom mis à jour dans l'onglet 🌐
- [x] Bouton `×` de suppression visible UNIQUEMENT sur l'onglet actif, et seulement s'il y a plus d'une page 🌐
- [x] Suppression d'une page (avec `confirm()` accepté) → bascule sur la page restante avec ses tuiles d'origine, `×` disparaît quand il ne reste qu'une page 🌐
- [x] Persistance : après le debounce de `scheduleSave` (600ms), `BI_Dashboard_Config` contient bien `{pages, currentPageId, bookmarks}` (nouveau format), pas l'ancien `{tiles, bookmarks}` 🌐
- [ ] Renommer/supprimer une page pendant qu'une tuile de cette page est en cours d'édition dans le formulaire ⬜ (cas non couvert : `editingTileId` n'est réinitialisé que sur `removeTile`/changement de table, pas sur `removePage`)
- [ ] Bookmarks (filtres/drill sauvegardés) restaurés après changement de page — cohérent avec le caractère global des filtres, mais jamais testé explicitement en combinant page + bookmark ⬜

### `js/main.js` — barre de filtres avancés (Roadmap Tier 1, Playwright)

- [x] Colonne numérique choisie → champ plage min/max visible, tout le reste caché 🌐
- [x] Colonne `Date` choisie → sélecteur de mode visible ("Plage de dates" par défaut) 🌐
- [x] Mode "Plage de dates" → champs Du/au visibles, "Période relative" caché 🌐
- [x] Rebasculer le mode vers "Période relative" → champ preset visible, Du/au caché 🌐
- [x] Colonne texte choisie → champ recherche visible, tout le reste caché 🌐
- [x] Poser un filtre range → badge affiché avec les bonnes bornes, formulaire vidé après ajout 🌐
- [x] Poser un filtre dateRange puis un filtre relativeDate sur la MÊME colonne → remplace (1 seul badge pour cette colonne), pas de cumul 🌐
- [x] Un filtre sur une colonne différente s'ajoute (cumul, badges multiples) 🌐
- [x] Retirer un filtre via son badge (`×`) change réellement l'agrégat affiché par les tuiles (pas seulement l'état du store) 🌐
- [x] Les filtres avancés NE sont PAS dans la config persistée (`{pages, currentPageId, bookmarks}`, pas de champ `advancedFilters`) — vérifié en lisant directement la table de config mockée 🌐
- [x] Un bookmark capture le filtre avancé courant et le restaure après un `clearAdvancedFilter()` 🌐
- [ ] Changer de TABLE (bootstrap une 2e fois) vide bien les filtres avancés (`store.clearAdvancedFilter()` dans `switchTable`) ⬜ **[NON TESTABLE ICI]** — un seul chargement de table par session dans ce POC (voir HYPOTHESES.md), jamais de vrai changement de table à tester
- [ ] Deux filtres avancés dont un devient incohérent après édition manuelle du formulaire (ex. `min`/`max` inversés sans repasser par la validation du formulaire) ⬜ — voir aussi la limite notée dans `matchesFilter` plus haut

### `js/export.js` — export Excel (Roadmap Tier 1, Playwright)

- [x] Cliquer « Exporter en Excel » déclenche un vrai téléchargement (`page.waitForEvent('download')`), nom de fichier `dashboard-bi.xlsx` 🌐
- [x] **Le fichier .xlsx réellement téléchargé est relu** (SheetJS côté Node sur le buffer, pas juste l'appel JS) et son contenu (noms de feuilles + cellules) comparé exactement à `buildWorkbookSheets` calculé côté navigateur au même instant 🌐
- [x] Le nombre de feuilles correspond au nombre de tuiles (4 tuiles pré-configurées → 4 feuilles) 🌐
- [x] Un filtre avancé actif au moment de l'export se reflète dans le fichier téléchargé (pas les données brutes) 🌐
- [x] Aucune tuile → une alerte ("Aucune tuile à exporter"), AUCUN téléchargement ne se déclenche (vérifié en garantissant l'absence de l'événement `download`, pas juste l'absence d'erreur) 🌐
- [ ] Plusieurs pages → préfixe de nom de page sur chaque feuille, feuilles de TOUTES les pages présentes dans le même classeur (couvert côté Node via `buildWorkbookSheets`, pas encore rejoué en Playwright avec de vraies pages + export combinés) ⬜
- [ ] Deux tuiles avec le même titre → noms de feuilles dédupliqués avec suffixe `" (2)"` (couvert côté Node via `sanitizeSheetName`, pas de cas Playwright dédié avec de vraies tuiles dupliquées) ⬜
- [ ] **[NON TESTABLE ICI]** Déclenchement du téléchargement depuis l'intérieur d'une VRAIE iframe de widget Grist (pas juste une page top-level Chromium headless) — voir HYPOTHESES.md, point 11

### `js/i18n.js` — bilingue fr/en, mécanisme `data-i18n` (cadrage d'identité Grist Factory, Node pour le dictionnaire/`t()`, Playwright pour le câblage DOM)

Même mécanisme que `publipostageGrist/js/i18n.js`. Voir HYPOTHESES.md pour le détail des deux
pièges trouvés (boutons de tuile mis en cache, `blankLabel` de combobox non relu) et du périmètre
délibérément laissé de côté (contenu généré par `js/data.js`/`js/demo-data.js`).

- [x] Chaque clé de `STRINGS` porte une traduction fr ET en non vide (117 clés) ✅
- [x] `t(key, vars)` — substitution de `{var}`, pluriel `{n|singulier|pluriel}` conforme à `Intl.PluralRules` en fr (0 et 1 au singulier) ET en (seul 1 au singulier) ✅
- [x] `t()`/`getLang()`/`setLang()` fonctionnent sous Node sans DOM ni `localStorage` (repli silencieux, pas d'exception) ✅
- [x] Clé inconnue → avertit en console ET renvoie la clé elle-même (pas de plantage, pas de chaîne vide silencieuse) ✅
- [x] Bascule fr/en via les radio-boutons du panneau Réglages (`input[name="settings-lang"]`) retraduit tout le formulaire statique (labels, options, placeholders) 🌐
- [x] Les radio-boutons Langue reflètent la langue courante à l'ouverture du panneau (celle persistée en `localStorage`, pas un état figé au chargement de la page) 🌐
- [x] [BUG RÉEL, voir HYPOTHESES.md] Les boutons d'action d'une tuile déjà affichée (déplacer/modifier/supprimer) se retraduisent SANS reconstruction de la tuile (mise en cache par `render()`) grâce à `data-i18n-aria`/`data-i18n-title` + `applyTranslations()` rappelé à chaque rendu 🌐
- [x] [BUG RÉEL, voir HYPOTHESES.md] Le `blankLabel` "(aucun)"/"(none)" des comboboxes optionnelles (drill-down, Tendance vs) se retraduit à la bascule de langue (`refreshColumnSelects` rappelé dans l'abonné `onChange`) 🌐
- [x] Une valeur déjà choisie dans un combobox (ex. Dimension = Region) survit à la bascule de langue, pas réinitialisée 🌐
- [x] Le `<code>` imbriqué dans le bandeau d'avertissement ECharts (`data-i18n-html`) reste un vrai élément DOM après traduction, pas juste du texte échappé 🌐
- [x] Le `<span>` de la case « Filtrer aussi les autres cartes en détaillant » se retraduit SANS supprimer la case à cocher imbriquée dans le même `<label>` 🌐
- [x] La langue choisie survit à un rechargement de page (`localStorage.gristbi_lang`) 🌐
- [x] Alerte de validation de formulaire (ex. "dimensions lignes/colonnes du tableau croisé doivent être différentes") traduite selon la langue active au moment du clic 🌐
- [x] En-têtes "Total" du tableau croisé traduits (mêmes clés que le rendu à l'écran) 🌐
- [ ] **[NON TESTABLE ICI]** Comportement réel à l'intérieur d'une vraie iframe de widget Grist (`localStorage` scindé par origine notamment) — jamais vérifié en conditions réelles Grist, voir HYPOTHESES.md

### `kit/js/ambiance.js` + `js/main.js` + `css/style.css` — ambiance de GFS (consigne GFS 004, 04/11/2026, Playwright contre le message d'exemple du kit `kit/test/ambiance-exemple.json`, jamais un vrai hébergeur GFS)

- [x] `kit/` (sous-module Git) présent après `git submodule update --init` ; `Ambiance.start()` posé par `js/main.js` avant tout rendu ✅ (lecture de code)
- [x] `index.html` seul (hors GFS) : aucun avertissement/erreur lié à `ambiance`/`kit/` en console, couleurs par défaut de ce widget inchangées 🌐
- [x] `dev-tests/harness.html` (un sous-dossier, chemin résolu différemment via `document.currentScript.src`) : même absence d'avertissement 🌐
- [x] Message d'exemple réel du kit (`kit/test/ambiance-exemple.json`, ambiance "Pop") posé directement via `kit/js/ambiance-message.js:normalizeAmbiance` + `kit/js/ambiance-pose.js:paintAmbiance` sur `index.html` : le fond de page, le fond d'une carte (`.add-tile-form`) et le fond d'un bouton plein (`#submit-tile`, qui devient le dégradé `--fill` de Pop) changent tous les trois 🌐
- [x] Retour à `null` (équivalent d'une perte de connexion GFS) : les trois reviennent EXACTEMENT aux valeurs d'avant — pas de jeton orphelin laissé posé 🌐
- [x] Même scénario en `prefers-color-scheme: dark` : aucune régression du rendu sombre existant (fond/bouton inchangés hors ambiance) 🌐
- [ ] **[NON TESTABLE ICI]** Un vrai message d'ambiance envoyé par un vrai hébergeur GFS (protocole `postMessage`/`contexte` réel, pas le fichier d'exemple statique du kit) — voir HYPOTHESES.md
- [ ] **[NON TESTABLE ICI]** Le rendu réel des 4 autres ambiances (Grist Factory, Papier, Brut, Néon) et de la couleur libre — seul le fichier d'exemple "Pop" existe dans le kit
- [ ] **[NON TESTABLE ICI]** Que GitHub Pages serve bien `kit/` (sous-module) sur le site publié de ce widget précisément — ce sandbox ne peut pas joindre `*.github.io`, voir HYPOTHESES.md

### `js/data.js` + `js/charts.js` + `js/main.js` — courbe/aire, anneau, barres horizontales, tri (18/11/2026, Node pour le tri pur, Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`)

- [x] `sortGroups` : valeur décroissante/croissante, valeurs absentes (`null`/`NaN`) toujours en dernier quel que soit le sens, tri « Libellé » naturel (« T2 » avant « T10 », nombres dans l'ordre numérique) ✅
- [x] `sortGroups` sans mode / mode vide / mode inconnu : l'agrégat revient TEL QUEL (même référence), jamais de tri en place ✅
- [x] `isSortableTile` : barres (hors mode mesure temporelle), courbe/aire, camembert seulement — cascade, treemap, radar, nuage de mots, KPI, jauge, nuage de points, tableau croisé jamais ✅
- [x] `tileExportSheet` : l'export Excel applique le même tri (barres, courbe, camembert) et ignore un `sortMode` qui traîne sur une cascade ; une courbe sans option exporte comme des barres ✅
- [x] `suggestTiles` : `donutChart` → camembert avec `donut: true`, `pieChart` sans le drapeau ✅
- [x] Visibilité des 5 nouvelles options (tri, horizontal, aire, anneau, pourcentages) pour chacun des 11 types, barres en mode mesure comprises (toutes masquées) — mesurée par `offsetParent`/`getComputedStyle`, pas seulement `.hidden` 🌐
- [x] Ajout par le vrai formulaire de 6 tuiles : options enregistrées, aucune option fantôme sur les tuiles ajoutées sans (le formulaire garde ses valeurs d'une tuile à l'autre : le test remet explicitement le tri à « Ordre des données ») 🌐
- [x] Options ECharts réellement construites : axes inversés/permutés des barres horizontales, ordre trié, `areaStyle` de l'aire, rayon `['40%','65%']` de l'anneau, étiquette « nom » + « 12,5 % » 🌐
- [x] Clic SOURIS réel sur un point de courbe et sur une barre horizontale : filtre croisé sur la bonne valeur ; re-clic le retire (coordonnées RECALCULÉES : la barre de badges de filtre décale la mise en page) 🌐
- [x] Édition : pré-remplissage des options, décocher « Anneau » l'efface sans toucher « Pourcentages » ; barres → treemap efface `horizontal`/`sortMode` 🌐
- [x] Textes anglais du type et des 5 options ; hauteur de tuile stable (10 échantillons avec redimensionnement) ; aucun canvas ne déborde 🌐
- [ ] **[NON TESTABLE ICI]** Rendu dans un vrai Grist (iframe de widget) ; courbe sur une VRAIE colonne `Date` (le test utilise une année numérique) ; import Power BI d'un `lineChart`/`areaChart` (non branché)

### `js/advice.js` — suggestions de tuiles, valeurs par défaut, avertissements (18/11/2026, Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js` pour le chargement)

- [x] Rôle des colonnes : région/produit catégories, année (2020-2026) catégorie et non mesure, date → temps, colonnes dérivées `.Annee/.Trimestre` → parties de temps, jour du mois → ordinal ✅
- [x] Identifiant (entiers consécutifs uniques, texte à 40 valeurs toutes différentes) ≠ mesure entière non consécutive (salaire) ≠ constante ≠ texte libre ✅
- [x] Type d'une colonne par VOTE : une cellule texte égarée dans 20 nombres ne change pas le type ; moitié texte → texte ✅
- [x] `suggestTiles` : tableau vide/absent → `[]` ; 3 par défaut, `limit` respecté ; trois TYPES différents sur le banc de 47 040 lignes ; vraies colonnes, dimension ≠ mesure ; courbe sur `Date.Annee` avec le même drill-down que « Détailler par Année… » ; KPI avec tendance ✅
- [x] Sans date : barres + KPI + anneau ; une valeur négative écarte l'anneau ; colonne « note »/« moyenne » → agrégat `avg` ; aucune colonne numérique → comptage de lignes ✅
- [x] Radar « compétences en colonnes » proposé pour des notes sur une échelle commune, jamais mêlé à un chiffre d'affaires ✅
- [x] Chaque suggestion s'ajoute au store et s'agrège sur les vraies données (agrégat fini, ≥ 2 groupes) ✅
- [x] Dates dans le désordre : courbe suggérée avec `sortMode: 'label'`, ordre chronologique vérifié via `sortGroups` ✅
- [x] `defaultsForType` : jamais dimension = mesure ; anneau sur ≤ 6 parts ; jauge dont le maximum est juste au-dessus de la valeur ; pivot sur deux dimensions différentes ; type inconnu / tableau vide → `null` ; une seule colonne → repli en comptage ✅
- [x] `adviceForTile` : un test PAR avertissement (anneau > 7 parts / négatif, treemap négatif, barres > 12 / libellés longs / non triées, courbe sans ordre naturel / dates en désordre / triée par valeur / 2 points, cascade non chronologique, radar > 8 axes, jauge hors échelle, mesure vide à 70 %) ET par absence d'avertissement (barres négatives, mois en texte, tri déjà posé, horizontales déjà posées, KPI) ✅
- [x] Aucun conseil sur les tuiles de démonstration du banc d'essai ; entrées gelées (`Object.freeze`) jamais mutées ✅
- [x] `adviceForType` : jamais `null` ; indisponibilité (`advice.fit.noTime`/`needTwoMeasures`/`needTwoDimensions`/`noMeasure`/`needText`) ; ligne générique pour un type inconnu ou sans données ✅
- [x] i18n : toute clé `advice.*` citée par le module existe, toute clé du dictionnaire est utilisée (pas de clé morte), mêmes variables en fr et en anglais, aucune `{variable}` orpheline une fois résolue dans les DEUX langues ✅
- [x] `GristBI.advice` réellement chargé par le vrai `index.html` (script tag) et suggestions cohérentes sur la table du faux Grist 🌐
- [ ] **[NON TESTABLE ICI]** Données d'un VRAI document Grist (colonnes `Date` en secondes, `Reference`, très larges tables) ⬜ ; seuils de lisibilité jamais confrontés à de vrais utilisateurs ⬜

### `js/welcome.js` + `advice.previewFor` — écran d'accueil à suggestions (18/11/2026, Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`)

- [x] `previewFor` : une miniature finie (aucun `NaN`/`Infinity`) pour chaque type suggéré sur le banc de 47 040 lignes ; barres horizontales normalisées (max = 1) et triées ; courbe `areaFill` → `area` ; anneau → `donut` ; parts de camembert de somme 1 ; jauge bornée à 1 ; pivot → grille ✅
- [x] `previewFor` renvoie `null` (plutôt que de dessiner faux) : tableau vide, tuile `null`, type inconnu, jauge sans étendue, radar à 2 axes, barres toutes nulles ✅
- [x] `previewSvg` : `null`/type inconnu → chaîne vide ; KPI : ▲ si hausse, ▼ si baisse, aucune flèche sans tendance ; nombre selon la langue (« 3,7 k » fr / « 3.7K » en) ✅
- [x] Accueil visible en Édition sur une table connectée sans tuile ; 3 cartes avec miniature, titre et raison ; bouton « Ajouter ces 3 visualisations » 🌐
- [x] « Ajouter » pose exactement la tuile de la carte (titre persisté résolu, id neuf) ; l'accueil disparaît ; il REVIENT après suppression de la dernière tuile 🌐
- [x] « Ajouter ces 3 » : 3 tuiles de types distincts, ids uniques, TOUTES se rendent (canvas ou valeur de KPI) ; aucune erreur JS 🌐
- [x] Mode Lecture : suggestions masquées, indication de lecture visible 🌐 ; textes anglais ; bascule de langue à chaud retraduit les cartes 🌐
- [x] « Importer un fichier Power BI… » ouvre la fenêtre d'import (test sur `hidden` + `display`, pas `offsetParent` : fenêtre `position: fixed`) 🌐
- [x] Table sans ligne : message `welcome.emptyTable`, aucune carte, pas de « Ajouter ces N », import toujours proposé, aucun bouton « Créer une visualisation » 🌐
- [x] Éléments de carte conservés tant que la table et la langue sont inchangées (pas de profilage à chaque rendu) 🌐
- [x] Captures regardées (fr, en, table vide, tuiles posées) 🌐
- [ ] **[NON TESTABLE ICI]** VRAI document Grist (dates en secondes, `Reference`, grandes tables) ⬜ ; mobile ⬜ ; lecteur d'écran réel ⬜

### `js/dialogs.js` + connexion + titres traduits (18/11/2026, Node pour `tileTitle`, Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] « + Page » ouvre une fenêtre de saisie (titre « Nouvelle page », boutons Annuler / Créer la page) et crée l'onglet ; annuler ne crée rien ✅ 🌐 (dans un cadre sans `allow-modals`)
- [x] Renommer par double-clic ; supprimer : Annuler conserve la page, confirmer la supprime ✅ 🌐
- [x] « Sauvegarder la vue actuelle » : saisie validée → vue ajoutée à la liste ; saisie annulée → aucune vue ✅ 🌐
- [x] Validation refusée (jauge Min > Max) : fenêtre de message avec le texte traduit, AUCUNE tuile ajoutée, zéro boîte native ouverte ✅ 🌐
- [x] Aucune exception ni message console pendant ces parcours ✅ 🌐
- [x] Connexion lente (2,5 s sur `listTables`) : jamais « Aucune table » pendant l'attente, « Connexion… » seulement ✅ 🌐
- [x] Document sans table : message visible, conseil masqué, pas de « Réessayer » ✅ 🌐
- [x] Échec de lecture des tables : message d'échec + « Réessayer » ; après rétablissement, le bouton disparaît, la table se connecte et le conseil est de nouveau affiché ✅ 🌐
- [x] Titre de tuile : « Montant par Region » → « Montant by Region » en anglais et retour ; infobulle (`title`) du titre ✅ 🌐
- [x] `i18n.tileTitle` : clé connue / sans clé / clé inconnue / tuile vide / `null`, fr et en ✅ (Node)
- [x] Fenêtre de saisie rendue en sombre et de message en clair, relues à l'écran ✅ 🌐
- [ ] **[NON TESTABLE ICI]** Vrai GFS (chargement de `kit/` depuis GitHub Pages, fenêtres sous une ambiance choisie) ⬜ ; vrai Grist ⬜

### `js/appbar.js` + `js/main.js` + `index.html` + `css/style.css` — barre unique, menus, pastilles de filtre, modes Lecture/Édition (18/11/2026, lot 1 de l'audit UI/UX, Node pour les fonctions pures, Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] Mode Lecture par défaut sur un tableau déjà garni : barre sur UNE ligne (≤ 56 px), 1re tuile visible sans défiler à 1000 × 600 (y ≤ 80), formulaire d'ajout, « + » des pages, croix de page, boutons déplacer/modifier/supprimer, jointure et import Power BI MASQUÉS ✅ 🌐
- [x] « Modifier » → mode Édition (libellé « Terminer », `aria-pressed`), tout ce qui précède visible ; retour en Lecture ✅ 🌐
- [x] Mode auto à chaque changement de table : Lecture si une page a des tuiles, Édition sinon (table connectée sans tuile → formulaire + conseil d'ajout ; en Lecture, le conseil de lecture remplace celui d'ajout) ✅ 🌐
- [x] Menus Données / Filtre / Vues / Exporter : `aria-expanded`, un seul ouvert à la fois, Échap le ferme ET rend le focus au bouton, clic ailleurs le ferme, panneau toujours dans la fenêtre (420 px) ✅ 🌐
- [x] Échap avec la liste d'un combobox ouverte dans un panneau : ferme d'abord la liste, pas le panneau ✅ 🌐
- [x] Pastille Données : « Connexion… » → nom de table + compteur ; « Aucune table » / « Connexion impossible » ; jamais « connectée avec 0 ligne » pendant la création de la configuration (`dashboardReady`) ✅ 🌐
- [x] Rangée de pastilles de filtre : une pastille par filtre croisé et par filtre avancé, compteur du bouton « Filtre », retrait d'une pastille, « Tout effacer » efface les deux familles ; 1re tuile à y ≈ 95 avec filtres actifs ✅ 🌐
- [x] Onglets de page : `role="tablist"`, ← → Début Fin circulaires (tabindex itinérant), défilement horizontal avec fondu quand ils débordent, double-clic (Édition seulement) renomme ✅ 🌐
- [x] Largeurs 700 et 420 : aucun défilement horizontal de la page, libellés de boutons masqués, barre ≤ 75 px, nom de table lisible (compteur de lignes masqué sous 560 px) ✅ 🌐
- [x] Aucune boîte native, aucune erreur console sur tout le parcours (dans un cadre `sandbox="allow-scripts"`) ✅ 🌐
- [x] Rendu clair ET sombre des panneaux relu à l'écran (aucune ambiance GFS choisie) ✅ 🌐
- [x] `placePopover` (cas nominal, rabattement à droite, marge à gauche, hauteur mini 120 px), `tabKeyTarget`, `menuKeyTarget` ✅ (Node)
- [x] `dev-tests/harness.html` identique à `index.html` (au badge près) — `sync-harness.isInSync()` ✅ (Node)
- [ ] **[NON TESTABLE ICI]** Clavier réel + lecteur d'écran sur les menus et les onglets ⬜ ; vrai GFS (ambiance choisie sur le chrome) ⬜ ; vrai Grist ⬜
- Piège de test : les scripts Playwright écrits AVANT ce lot cherchent des éléments désormais masqués en Lecture (« + », « Sauvegarder la vue »). Passer en Édition (`#mode-toggle`) avant, ouvrir le menu Vues avant de cliquer « Sauvegarder », et attendre `state: 'attached'` (pas « visible ») sur `#row-count`, masqué sous 560 px.

### `js/main.js` + `index.html` + `css/style.css` — panneau « Ajouter une visualisation », validation en ligne, formulaires dans GFS (18/11/2026, lot 2 de l'audit UI/UX, Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] Lecture : bouton « Ajouter » et panneau masqués ; Édition : bouton visible, panneau fermé au départ, `aria-expanded` 🌐
- [x] Ouverture : étape « Choisir » seule visible, 12 cartes (11 + l'entonnoir du lot ECharts) avec nom et ligne de conseil (`advice.adviceForType`), focus dans le panneau 🌐
- [x] « Régler » (Barres) : dimension et mesure préremplies ET différentes, options avancées repliées, champ « Type » brut non affiché, aperçu rendu (canvas ECharts), placeholder du titre = titre automatique 🌐
- [x] Un clic dans l'aperçu ne pose aucun filtre croisé 🌐
- [x] Ajouter : +1 tuile, panneau fermé, titre personnalisé conservé, tuile qui clignote, focus rendu au bouton « Ajouter » 🌐
- [x] Validation en ligne (tableau croisé avec la même colonne en lignes et colonnes ; jauge Min > Max) : aucune tuile ajoutée, message sous le champ, `aria-invalid` + `aria-describedby`, focus sur le champ fautif, aucune fenêtre de message, aperçu masqué, erreur retirée dès la correction 🌐
- [x] Échap ferme le panneau et rend le focus ; retour en Lecture ferme le panneau 🌐
- [x] Modifier une tuile : ouvre à l'étape « Régler », titre « Modifier », bouton « Enregistrer », titre personnalisé prérempli, titre automatique → champ vide ; titre vidé → retour au titre automatique ; même nombre de tuiles 🌐
- [x] EN : titre du panneau, cartes et lignes de conseil traduits 🌐
- [x] Aucune boîte native, aucune erreur console sur tout le parcours 🌐
- [x] 700 px : panneau AU-DESSUS des tuiles, aucun défilement horizontal ; 1000 px et 1300 px : panneau à droite des tuiles, sous la barre 🌐
- [x] **Formulaires dans le cadre isolé de GFS** (ajout de tuile, filtre avancé, commentaire ; clic ET Entrée ; page directe ET `<iframe sandbox="allow-scripts">`) — voir bug n°33 ✅ 🌐
- [x] Écran d'accueil (cartes de suggestion de la PR 2b) + `#welcome-add` : le bouton ouvre le panneau ; capture relue 🌐
- [ ] **[NON TESTABLE ICI]** Vrai GFS ⬜ ; vrai Grist ⬜ ; clavier réel/lecteur d'écran ⬜ ; latence de l'aperçu sur un très gros tableau ⬜
- Pièges de test : (1) un combobox STRICT ne peut pas être vidé (le blur remet la dernière valeur valide) : pour obtenir une erreur de validation, choisir deux valeurs incompatibles (même dimension en lignes/colonnes, jauge Min > Max) plutôt que vider un champ ; (2) attendre `state: 'attached'` sur `#row-count`, masqué sous 1100 px ; (3) toujours rejouer dans un cadre `sandbox="allow-scripts"` : un test en page directe ne voit ni les formulaires morts ni les boîtes natives muettes.

### `js/vendor/echarts/` + `js/charts.js` — montée d'ECharts 5.x -> 6.1.0 (18/11/2026, Playwright contre le harnais servi en HTTP + `dev-tests/grist-stub.js`)

- [x] `echarts.version` lue dans la page = `6.1.0` (la v5 vendorisée répondait 5.5.1 : ne pas s'y fier pour savoir ce qui est chargé) 🌐
- [x] Les 12 types de tuile (barres, barres horizontales triées, courbe, aire, camembert, anneau %, treemap, nuage de points, cascade, radar, jauge, KPI) rendus sur 576 lignes : aucun message `error`/`warning`/`pageerror` ; capture avant/après de CHAQUE tuile comparée à l'écran (c'est ainsi que le treemap en bandeau, les noms « Widge… » du camembert et le petit radar ont été vus) 🌐
- [x] ⚠ Attendre `GristBI.store.getState().rows.length > 0` AVANT d'ajouter les tuiles (~10 s) : sinon elles se rendent sans donnée, la comparaison ne prouve rien et le radar vide lève une exception
- [x] `getInstance(id).getDataURL({ pixelRatio: 2, backgroundColor: '#fff' })` rend un PNG (chemin des exports PDF/PPTX) 🌐
- [x] Clic souris RÉEL (coordonnées calculées avec `convertToPixel` / `getItemLayout`, valeurs DANS l'échelle réelle de l'axe) : secteur de camembert, rectangle de treemap et point de nuage de points posent le bon filtre croisé ; une barre avec `drillDimensions` descend d'un niveau 🌐
- [x] Info-bulle au survol d'une barre : « Sud 2 400 » 🌐
- [x] Radar dont un filtre vide toutes les lignes : aucune exception, instance sans série (avant : `reading 'push'`, v5 comme v6) 🌐
- [ ] **[NON TESTÉ ICI]** tuiles en mode mesure DuckDB (cumul/YTD/N-1) sous la v6 ; thème sombre ; nuage de mots ; vrai Grist / vrai GFS

### `js/charts.js` + `js/data.js` + `js/advice.js` + `js/welcome.js` + `js/pbix-layout.js` — entonnoir (18/11/2026, Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`)

- [x] `isSortableTile` : l'entonnoir est triable (`sort: 'none'` côté ECharts, c'est `sortMode` qui ordonne) ; `tileExportSheet` : valeur décroissante OU ordre des données, `tileExportKind` = image ✅
- [x] `advice.defaultsForType('funnel')` : dimension à 3-8 valeurs, tri valeur décroissante ; sur des mois, ordre des données conservé ✅
- [x] `advice.adviceForTile` : valeurs négatives et plus de 10 étapes -> avertissement (`advice.funnel.*`), un entonnoir normal -> aucun ; `adviceForType` rend toujours une ligne ✅
- [x] `previewFor('funnel')` : largeurs relatives à la plus large étape dans l'ordre affiché, `null` pour une seule étape ; `previewSvg` : une bande par étape, aucun `NaN` ✅
- [x] `pbixLayout` : le visuel `funnel` devient une tuile `funnel` ; colonne absente -> `tileData: null` ✅
- [x] Panneau : carte « Entonnoir » + ligne de conseil ; préremplissage ; champ Tri visible, Horizontal/Anneau masqués ; aperçu vivant ; ajout ; édition 🌐
- [x] Clic souris RÉEL sur une étape (coordonnées lues dans `getItemLayout(i).points`) : filtre croisé sur la bonne étape 🌐
- [x] Libellé anglais du type ; aucun message de console 🌐
- [ ] **[NON TESTABLE ICI]** un vrai fichier .pbix avec un `funnel` ; vrai Grist / GFS ; thème sombre ; étapes très inégales (`minSize` 8 %)

### `js/data.js` + `js/charts.js` + `js/advice.js` + panneau — séries multiples (18/11/2026, Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`)

- [x] `isSeriesTile` : barres brutes et courbe/aire OUI ; barres en mode mesure, camembert, entonnoir, treemap, cascade, radar, nuage de points, KPI, jauge, tableau croisé, nuage de mots NON ; colonne vide/absente NON ✅
- [x] `splitBySeries` : ordre de première apparition, cellule vide ET `null` sous « (vide) », valeur numérique -> libellé texte, aucune ligne -> aucune série ✅
- [x] `assembleSeries` : catégorie absente = `null` (pas 0) ; tri `value-desc` / `label` sur le TOTAL des séries, valeurs suivant leur catégorie ; mode inconnu = ordre d'apparition ; entrées jamais mutées ; aucune catégorie -> structure vide valide ✅
- [x] `tileExportSheet` : une colonne par série, trou = cellule vide, même ordre que l'écran ; sans série, export historique inchangé ; un filtre croisé retire la série qui n'a plus de ligne ✅
- [x] `advice.adviceForTile` : plus de 8 séries / série = dimension -> avertissement ; sans série ou avec 3 séries -> aucun avertissement de série ✅
- [x] Clés i18n `advice.series.*`, `tileForm.series.label`, `tileForm.error.seriesSameAsDimension`, `chart.series.empty`, `tileTitle.measureByDimensionSeries` définies fr/en, variables identiques ✅
- [x] Panneau : champ visible pour barres et courbe, masqué pour les 6 autres types testés ; choix par le vrai combobox ; aperçu vivant avec légende ; erreur « série = dimension » sous le champ ; ajout ; édition (valeur reprise) ; retrait de la série ; libellé anglais 🌐
- [x] Rendu : 3 séries ECharts, légende `scroll`, trou `null` pour la combinaison absente (barre absente / rupture de la courbe), courbe+aire 🌐
- [x] Clic souris RÉEL (`getItemLayout` de chaque série) : le filtre porte sur la catégorie, quelle que soit la série cliquée 🌐
- [x] ⚠ DuckDB RÉEL : table de 6 050 lignes (> `DUCKDB_ROW_THRESHOLD`), moteur chargé (`duckdbEngine.isReady()`), séries/catégories/trous/tri identiques à la référence JS pure (`tileExportSheet`) 🌐 — à rejouer si `computeSeriesGroups` change. ⚠ Le rejouer AVEC UNE DIMENSION ENTIÈRE (une année) ET une dimension texte : DuckDB rend un entier en BigInt (`2022n`), le JS pur en nombre ; un `Map`, un `===` ou un `indexOf` entre les deux ne les confond jamais, sans erreur (bug réel de la PR #65, raté par un test sur une dimension texte seule)
- [ ] **[NON TESTABLE ICI]** vrai Grist / GFS ; une requête DuckDB par série sur de très gros volumes (coût) ; plus de 8 séries ; thème sombre

### `js/data.js` + `js/charts.js` + `js/advice.js` + panneau — empilé (18/11/2026, Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`)

- [x] `isStackedTile` : barres (même horizontales) et aire (courbe + `areaFill`) avec une colonne Séries OUI ; courbe sans remplissage, sans série, `stacked` faux/absent, barres en mode mesure, pie/funnel/treemap/waterfall/radar/scatter/kpi/gauge/pivot NON ✅
- [x] `tileExportSheet` d'une tuile empilée = celle de la même tuile non empilée ✅
- [x] `advice.adviceForTile` : empilé + avg/min/max -> `advice.stacked.notAdditive` ; sum/count, non empilé, courbe sans aire -> pas cet avertissement ✅
- [x] Panneau : case masquée sans série, visible avec série (barres), masquée pour une courbe tant que « Aire » n'est pas cochée, masquée de nouveau quand la série est retirée ; aperçu vivant empilé ; ajout ; édition (case reprise) ; libellé anglais 🌐
- [x] Rendu : `stack: 'total'` sur chaque série ; barre absente = `null`, aire absente = 0 ; opacité d'aire 0,65 empilée / 0,25 sinon ; Aire décochée -> plus de pile 🌐
- [x] Info-bulle RÉELLE (souris sur une barre) : une ligne par série + `Total` = somme exacte 🌐
- [x] Clic souris RÉEL sur une barre empilée : filtre sur la catégorie 🌐
- [ ] **[NON TESTABLE ICI]** vrai Grist / GFS ; plusieurs valeurs négatives ; plus de 8 séries empilées ; thème sombre

### `js/data.js` + `js/charts.js` + `js/advice.js` + panneau — choix de palette (18/11/2026, Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`)

- [x] `PALETTES.standard` = la palette historique, octet pour octet (une tuile sans choix ne change JAMAIS) ✅
- [x] `js/welcome.js:PALETTE` (copie pour les miniatures) = `PALETTES.standard` : le test lit le source de `welcome.js` ✅
- [x] `paletteColors` : `undefined`/`null`/`''`/clé inconnue/`constructor`/`__proto__`/`toString`/nombre -> standard ✅ ; `supportsPalette` : 9 types oui, cascade/KPI/tableau croisé non ✅
- [x] Palettes : hex `#rrggbb` en minuscules, aucun doublon ; dégradés : écart de luminosité OKLab >= 0,06 entre pas voisins (du foncé au clair), pas le plus clair >= 2:1 sur `#fcfcfb` ET `#ffffff` ; Okabe-Ito : 6 teintes dans la bande 0,43-0,77 ✅
- [x] `advice` : plafond de séries = nombre de couleurs de la palette (8 / 6 Okabe / 7 dégradé), `{max}` dans le message ; camembert/entonnoir/treemap en palette trop courte -> `advice.palette.tooFewColors`, jamais sans palette choisie ✅
- [x] Panneau : liste visible pour bar/line/pie/funnel/treemap/scatter/radar/gauge, masquée pour cascade/KPI ; pastilles = couleurs de la palette ; aperçu vivant ; édition (valeur reprise) ; retour à Standard -> `tile.palette` non écrite ; libellés anglais 🌐
- [x] ⚠ Rendu RÉEL : lire les PIXELS du canvas (`getImageData`), pas seulement `getOption().color` — les 4 parts d'un anneau Okabe portent 4 des 6 couleurs ; 9 types avec un dégradé rendus sans erreur ; la cascade reste vert/rouge ; clé de palette inconnue -> couleurs Standard 🌐
- [ ] **[NON TESTABLE ICI]** vrai Grist / GFS ; impression noir et blanc réelle du dégradé gris ; plus de 8 séries

### `js/grist-api.js` + `js/main.js` + `js/appbar.js` + `js/charts.js` — retours d'Antoine, 1re série (18/11/2026 ; Node avec un faux `grist` dans un contexte `vm` ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] `getCurrentUserEmail` : adresse lue du 1er coup → rien n'est modifié, la ligne de sonde est supprimée ✅ (Node)
- [x] Table-sonde à créer : colonne `Email` en formule DÉCLENCHÉE (`isFormula: false`, `formula: 'user.Email'`) ✅ (Node)
- [x] Ancienne colonne en erreur (`['E','NameError']`) : `ModifyColumn` une fois, relecture, l'adresse sort ✅ (Node)
- [x] Erreur persistante, `ModifyColumn` refusé, valeurs vides/anonymes/non-adresses : `null`, jamais une valeur d'erreur, jamais plus d'une réparation par session, aucune réparation hors cellule en erreur ✅ (Node)
- [x] Fenêtre de commentaire dans le cadre isolé, 4 variantes de sonde (adresse, réparable, erreur, anonyme) : étiquette « Auteur » visible, jamais « E,NameError », champ verrouillé + note seulement quand l'adresse est reconnue 🌐
- [x] Menu Filtre, 1er écran : aucune liste déroulante, focus dans la recherche (pas un combobox), les 13 colonnes listées, liste contenue dans le menu sans le faire défiler, recherche « date » / sans résultat 🌐
- [x] Menu Filtre, 2e écran : plage Min/Max, focus sur « Min », erreur en ligne sans fenêtre (menu reste ouvert, erreur retirée à la saisie), « Ajouter le filtre » → menu fermé + pastille, réouverture = 1er écran 🌐
- [x] Filtre texte : valeurs cliquables (4 régions), saisie « o » filtre la liste, un clic sur « Nord » pose le filtre et ferme le menu 🌐
- [x] Clavier : « ← Colonnes », ↓ depuis la recherche, ↑ depuis la 1re colonne, Entrée dans la recherche, Échap 🌐
- [x] « Effacer les filtres » : bordure, fond, ni souligné ni lien, icône 🌐
- [x] Icône Réglages : viewBox 24, un tracé long + le cercle central (roue crantée), vue à l'écran 🌐
- [x] Infobulle du radar : tout le rectangle de la bulle DANS la tuile (mesuré), nombres au format français 🌐 (script ad hoc)
- [ ] **[NON TESTABLE ICI]** `ModifyColumn` sur une vraie colonne formule + `user.Email` réel ⬜ ; clavier réel/lecteur d'écran ⬜ ; vrai GFS/Grist ⬜
- Pièges de test : (1) le mock ne simule pas le moteur de formules — pour tester la sonde, envelopper `fetchTable`/`applyUserActions` du mock (option `stubPatch` de l'environnement de test, ajoutée en fin de `grist-stub.js` servi) ; (2) un objet créé dans un contexte `vm` n'a pas le prototype du contexte principal : comparer par `JSON.stringify`, pas `deepStrictEqual` ; (3) donner un `setTimeout` immédiat au contexte `vm` pour passer le garde de course de 9 s sans attendre ; (4) pour mesurer une bulle ECharts, chercher le `div` en `position: absolute; z-index: 9999999`, sa `visibility` bascule à `hidden` entre deux survols.

### `js/state.js` + `js/main.js` + `index.html` + `css/style.css` — suivi de la vue sauvegardée active (retours d'Antoine, 18/11/2026, point 4 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe, `<iframe sandbox="allow-scripts">`, anglais, 700 px)

- [x] `sameSnapshot` : ordre des filtres et des clés indifférent, chemin de drill-down vide = aucune entrée, `advancedFilters` absent = `[]`, valeur ou drill-down différent = autre vue ✅ (Node)
- [x] Suivi : rien au départ ; sauvegarder → vue suivie non modifiée ; filtre croisé / avancé / drill-down de plus → modifiée ; DÉFAIRE → non modifiée (dérivé, pas collant) ✅ (Node)
- [x] `updateBookmark` : même id et nom, contenu remplacé, nouvelle référence de `bookmarks` (donc sauvegarde planifiée), id inconnu = no-op ; `leaveBookmark` : filtres conservés ✅ (Node)
- [x] `applyBookmark` rend la vue active, id inconnu = no-op ; vue vide valide (modifiée dès qu'on pose un filtre) ; supprimer la vue suivie libère le suivi, une autre non ; `setBookmarks` (changement de table) le lève ; vue d'avant les filtres avancés ✅ (Node)
- [x] Menu Vues : plus de `<select>`, message « aucune vue » quand la liste est vide, liste de lignes (une seule `aria-current`), vue suivie cochée avec « vue active » puis « modifiée » 🌐
- [x] Bouton de la barre : nom de la vue, point seulement si modifiée, signet plein (`data-view-active`), nom accessible mentionnant la vue ; à 700 px nom masqué mais point et nom accessible conservés 🌐
- [x] Pastille : nom, « modifiée » + « Mettre à jour » seulement si modifiée, tient dans la rangée à 700 px, rangée visible même sans aucun filtre tant que la vue est suivie 🌐
- [x] « Mettre à jour » du menu ET de la pastille (2 filtres puis 1) ; clic sur une ligne : applique, ferme le menu, restaure la vue telle que sauvegardée ; croix de la pastille : suivi levé, filtre conservé ; « Effacer les filtres » : filtres ET suivi levés 🌐
- [x] Suppression : fenêtre de confirmation du kit (aucune boîte native), annuler conserve, confirmer supprime et libère le suivi ; Tab atteint lignes et croix 🌐
- [x] Même parcours en anglais ; démo à 4 vues (liste, appliquer « Focus canal En ligne », modifier, re-cliquer pour revenir) ; aucune erreur de console 🌐
- [ ] **[NON TESTABLE ICI]** vrai Grist / GFS ⬜ ; lecteur d'écran réel (pas de zone `aria-live` sur « modifiée ») ⬜
- Pièges de test : (1) la démo (`demo/preseed.json`) contient DÉJÀ 4 vues : un test « liste vide » doit partir d'une copie dont `bookmarks` est vidé ; (2) dans le cadre isolé la langue ne peut pas être forcée par `localStorage` (origine opaque) : tester l'anglais en page directe ; (3) le libellé du compteur de lignes dépend de la langue (`ligne`/`row`) : ne pas s'en servir comme signal de chargement en dur ; (4) cliquer dans la fenêtre de confirmation compte comme un clic hors du menu, qui se referme.

### `js/state.js` + `js/main.js` + `index.html` + `css/style.css` — agrandir une tuile sur place (retours d'Antoine, 18/11/2026, point 8 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe, `<iframe sandbox="allow-scripts">`, anglais à 1300 px, 420 px)

- [x] État : plusieurs tuiles agrandies exposées dans l'ordre d'AFFICHAGE, toggle, id inconnu = no-op, aucune nouvelle référence de `pages` (rien à persister), `clearZoom` sans effet ne notifie pas ✅ (Node)
- [x] Nettoyage : supprimer une tuile / une page / `setPages` retirent les ids disparus, une tuile recréée n'est pas agrandie ; multi-pages : agrandissement mémorisé par tuile, `getState` n'expose que la page courante ✅ (Node)
- [x] Bouton Agrandir sur chaque tuile : `aria-pressed`, nom accessible qui change (Agrandir / Réduire), une seule icône visible 🌐
- [x] Zone : masquée au départ, au-DESSUS de la grille, pleine largeur pour une tuile, côte à côte pour deux, libellé au pluriel, ordre d'affichage conservé, tuiles de la grille inchangées et dans le même ordre 🌐
- [x] MÊME instance ECharts (non détruite) déplacée et redimensionnée (largeur ×1,5 au moins), canvas contenu dans la tuile, hauteur stable sur 5 mesures espacées de 350 ms (piège n°8), retour à la taille d'origine à la réduction 🌐
- [x] Un clic sur une barre de la tuile AGRANDIE pose un filtre croisé ; carte KPI agrandie : chiffre ≥ 1,4× plus grand 🌐
- [x] « Tout réduire », réduction par le bouton de la tuile, changement de page (zone masquée puis retrouvée), Édition (déplacer masqué, modifier/supprimer disponibles, supprimer une tuile agrandie), panneau d'ajout ouvert (la zone reste dans la colonne de gauche), 420 px sans défilement horizontal, aucune erreur de console 🌐
- [ ] **[NON TESTABLE ICI]** vrai Grist / GFS ⬜ ; widget de moins de 400 px de haut ⬜
- Pièges de test : (1) `locator.evaluate(fn, arg)` passe l'ÉLÉMENT en 1er paramètre, l'argument en 2e (`(el, id) => …`) — un `(id) => …` reçoit le `<body>` et `getInstance` rend `null` sans erreur claire ; (2) la démo au-delà de 5 000 lignes passe par DuckDB : les valeurs et les catégories sont des `BigInt` (`JSON.stringify` et `convertToPixel` échouent) — viser une barre par son INDICE (`[0, v/2]`) et stringifier ; (3) `innerText` rend le texte APRÈS `text-transform` (« 1 TUILE AGRANDIE ») ; (4) la 1re version de `.tile-zoomed` perdait contre `.tile { height: 224px }` (même spécificité, `.tile` défini plus bas) : sélecteur `.tile.tile-zoomed`, attrapé par la mesure de hauteur, jamais « à l'œil ».

### `js/models.js` + `modeles/` + `js/main.js:openModelById` — modèles de « Nouveau > Depuis un modèle » (consigne GFS 016, 18/11/2026, Node ; Playwright contre le vrai `index.html` dans un `<iframe sandbox="allow-scripts">` servi par un FAUX GFS parent, avec le vrai kit 0.24.0)

- [x] `models.build` sur le jeu de test pour les 3 modèles, fr ET en : de 3 à 6 tuiles, vraies colonnes, agrégat valide par tuile, tuiles sans `id`, ajout au store ✅
- [x] Contenu : vue d'ensemble = KPI, KPI, aire, barres, anneau (aucune dimension de temps dans les barres/anneau) ; évolution = KPI avec tendance, aire, aire empilée par catégorie (même axe, même mesure, reconnue par `isStackedTile`), barres par mois ; répartition = deux barres sur deux dimensions différentes, aucune dimension de temps ✅
- [x] Cas limites : sans date -> évolution refuse (`missing: ['time']`), vue d'ensemble reste possible sans courbe ; nombres seuls -> `['category']` ; table vide/`undefined` -> `['data']` ; `id` inconnu, `__proto__`, `toString` -> `unknown` ; textes seuls -> comptage de lignes ✅
- [x] Deux appels de suite ne partagent aucun objet (un modèle ne modifie jamais les suggestions) ; sans `opts.t` aucun mot de français dans un titre ✅
- [x] Clés `models.*` citées par le code : toutes définies fr/en, mêmes variables, aucune définie sans être utilisée ✅
- [x] `modeles/modeles.json` : règles de GFS (id `[a-z0-9][a-z0-9._-]{0,63}` unique, type `rapport`, nom ≤ 60 et description ≤ 140 fr/en, étiquettes bilingues, WebP 240 × 320 ≤ 12 Ko lu dans l'en-tête du fichier, aucune vignette orpheline), ni `tables` ni `extensions`, correspondance exacte avec `models.ids()` ✅
- [x] Câblage lu dans la source : `onOpen` lit `modele` et ne retombe jamais sur le départ vierge, `bootstrap` a sa branche avant « Nouveau », `openModelById` ne mentionne pas `createTableFromRows`, `index.html` charge `js/models.js` après `js/advice.js` ✅
- [x] 🌐 Faux GFS parent (`<iframe sandbox="allow-scripts">`, contexte `{ ouverture: { raison: 'modele', modele: { id } } }`, appel `ouvrir`) : ouverture initiale -> 5 tuiles, **0 ligne** dans `BI_Dashboard_Config` ; un geste (nouvelle page) -> **1 ligne** avec les tuiles du modèle ; `ouvrir` d'un autre modèle -> `{ ouvert: true }`, pas de seconde ligne ; `id` inconnu et type `document` -> `{ ouvert: false }`, écran inchangé ; « Nouveau » sans modèle -> toujours vierge ; table de nombres seulement -> `{ ouvert: false }` + message « colonne de catégories » ; ouverture initiale d'un `id` inconnu -> démarrage ordinaire (table connectée, rien d'écrit) + message ; page anglaise ✅
- [x] ⚠ Le rendu RÉEL de l'aire empilée du modèle « Évolution » : lire les valeurs de `getOption().series` (pas seulement la légende) — c'est ce qui a révélé le bug n°34 ✅
- [ ] **[NON TESTABLE ICI]** le vrai GFS (fenêtre « Depuis un modèle », « Créer », copie du catalogue) ; un vrai Grist ; des tables réelles variées

### `js/format.js` + `js/charts.js` — format des nombres des tuiles (audit de lisibilité, 18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`)

Jeu d'audit (scratchpad, non committé) : une tuile par type et par cas limite (somme énorme, moyenne minuscule, comptage, libellés longs, 24 catégories, négatifs) sur une table de 96 lignes, puis 6 000 lignes pour DuckDB. Captures avant/après dans le dossier du projet (`audits/`).

- [x] Automatique : entiers dès 1 000, 1 décimale de 100 à 1 000, 2 décimales de 0,1 à 100, 2 chiffres significatifs sous 0,1, compact dès 10^12 ; séparateurs fr/en ✅
- [x] `-0` jamais affiché ; `null`/`NaN`/`undefined` -> chaîne vide ; chaîne numérique et `BigInt` acceptés ✅
- [x] Axes : graduations toutes distinctes (0 -> 0,3 par 0,05 ; 0 -> 0,0007 par 0,0001) ✅
- [x] Personnalisé : décimales fixes (zéros conservés), notation compacte, bruit de flottant absent, spécification invalide -> Automatique ✅
- [x] Comme dans la colonne (fonction pure seulement à ce stade) : devise, décimales min/max, %, scientifique, parenthèses, locale du document, JSON invalide, colonne absente/non numérique, comptage ✅
- [x] Chaque infobulle (barre, courbe, aire, camembert, anneau, treemap, entonnoir, cascade, radar, nuage de points, empilé) affiche le format de la langue, jamais « 1,542,980.8799999997 » 🌐
- [x] KPI : variation en % aux séparateurs de la langue (« 12,8 % » / « 12.8% ») ; valeur minuscule lisible (« 0,00056 ») 🌐
- [x] 6 000 lignes (DuckDB, `BigInt`) : KPI, infobulle de barre, libellé d'axe formatés 🌐
- [ ] Lecture des options de colonne dans un vrai Grist ⬜ **[NON TESTABLE ICI]** (réglage de tuile et lecture de `_grist_Tables_column` : voir le lot 3 ci-dessous, vérifié contre le mock seulement)

### `js/format.js` + `js/charts.js` + `css/style.css` — jauge et carte KPI (audit de lisibilité, lot 2, 18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`)

- [x] Jauge : arc, bornes, aiguille et valeur sans aucun chevauchement à 316 x 162 px (tuile normale), ~300 px (viewport de 330 px), agrandie, en thème sombre 🌐
- [x] Jauge : valeur de 20 caractères réduite pour tenir, valeur supérieure au maximum (aiguille bloquée au bout, arc plein), valeur négative, borne basse négative, comptage, ratio 0-1 🌐
- [x] Jauge : géométrie qui suit l'agrandissement de la tuile (`resizeAll` -> `__refit`) 🌐
- [x] Carte KPI : valeur courte à 30 px, valeur de 20 caractères réduite à ~20 px sans sortir de la tuile, valeur agrandie jusqu'à 84 px 🌐
- [x] `niceCeil`, `gaugeLayout` (arc, bornes et valeur dans la zone à 7 tailles), `fitFont` ✅
- [x] Échelles d'entiers : `plainScale` (années, 0-3000, 9999 oui ; 10 000, 3,27 M, bouts décimaux ou absents non), `forScale` (« 2010 » jamais « 2,01 k » ni « 2 010 », « -0 » jamais, grande échelle inchangée, un non-entier garde `axis`, devise/pourcentage/décimales choisies conservés, BigInt) ✅ ; jauge sur 1990-2030 et 0-5000, histogramme d'une colonne d'années, libellés de classes lisibles (« 1995 – 2000 ») 🌐
- [x] Jauge, graduations extérieures : `gaugeTicks` (valeurs rondes, jamais aux extrémités ni plus que demandé, sans -0 ni bruit de flottant), `gaugeLayout` avec graduations (libellés dans la zone, au-dessus de la ligne de base, hors de l'arc, sans recouvrement ; 7 tailles x 4 plages x 3 plafonds), `overflow` sur une zone minuscule, géométrie inchangée sans graduation ✅ ; rendu clair/sombre/anglais, 340 px, agrandie 🌐
- [ ] Rendu dans un vrai Grist ⬜ **[NON TESTABLE ICI]**

### `js/format.js` + `js/grist-api.js` + `js/main.js` + `index.html` — réglage « Format des nombres » et « Comme dans la colonne » (audit de lisibilité, lot 3, 18/11/2026 ; Node ; Playwright contre `dev-tests/harness.html` et le vrai `index.html` + faux Grist avec `widgetOptions`)

- [x] `supportsNumberFormat` (types concernés, type inconnu, `null`) ✅
- [x] `columnModeState` : `ok` (devise, décimales), `none` (mode « decimal » sans décimales, `widgetOptions` vide), `unknown` (colonne absente ou non numérique), `count` ✅
- [x] La même valeur dans les trois modes (Automatique entier dès 1 000, Comme dans la colonne en euros, Personnalisé 2 décimales fixes / compact 1 décimale) ✅
- [x] `readColumnFormats` : colonnes de LA bonne table seulement, colonnes d'aide exclues, réglages du document ; table inconnue, tables système illisibles (avertissement, pas d'exception), `_grist_DocInfo` illisible, `widgetOptions` absent, `documentSettings` vide/invalide ✅ (faux `grist` dans un `vm`)
- [x] Panneau : ajouter une carte en « Comme dans la colonne » (KPI « 2 748 150,84 € »), la rouvrir (le formulaire relit le mode), passer en Personnalisé 0 décimale compact (« 3 M »), revenir en Automatique (la clé disparaît de la configuration) 🌐
- [x] Infobulles de barres dans les trois modes (« 581 482 » / « 581 482,16 € » / « 581 482,2 »), KPI pourcentage (« 17,15 % »), entier (« 186 »), comptage jamais formaté comme la colonne (« 12 ») 🌐
- [x] Langue anglaise : Automatique aux séparateurs anglais (« 2,748,151 »), mode colonne aux séparateurs de la locale du document 🌐
- [x] Le vrai `index.html` charge sans erreur (champ présent, aucune erreur de console) 🌐
- [x] Table plate : le champ apparaît, « Comme dans la colonne » donne « 100 000,23 € » / « 10 » / « 10,0 % » à trois colonnes de formats différents, ligne d'explication « chaque colonne numérique… » 🌐
- [x] Champ « Format des nombres » dans `<iframe sandbox="allow-scripts">` (serveur avec CORS, sinon le kit est bloqué) : bloc Personnalisé affiché, ajout d'une carte, `numberFormat` écrit, KPI « 9 350,000 » 🌐 (sans préremplissage `widgetOptions` : seul le réglage Personnalisé y est rejoué)
- [ ] Lecture de `_grist_Tables_column.widgetOptions` / `_grist_DocInfo.documentSettings` dans un vrai Grist ⬜ **[NON TESTABLE ICI]**

### `js/data.js` + `js/charts.js` + `js/advice.js` + panneau — tuile Texte (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] `renderTextHtml` : `<script>`, `<img onerror>`, `&`, guillemets échappés ; seules `h3 h4 p ul li strong br` apparaissent ✅
- [x] Repères : `# ` / `## ` / `- ` / `* ` / `**gras**`, ligne vide = paragraphe, retour à la ligne simple = `<br>` ; texte vide/`null`/non-chaîne -> chaîne vide ✅
- [x] Plafond `TEXT_TILE_MAX` (2 000 signes) ✅ ; `plainTextOf` sans repères ✅
- [x] Exports : `tileExportKind` = `text`, absente du classeur Excel (sync et async), feuille d'une cellule si demandée ✅
- [x] i18n fr/en (type, champ, aide, erreur, titre auto), ligne d'usage du type, aucun conseil de tuile ✅
- [x] Panneau : champs de données masqués, texte vide -> erreur sous le champ sans tuile ajoutée, HTML hostile jamais exécuté (aperçu et tuile), bouton Détail masqué, édition recharge le texte, titre anglais « Text » 🌐
- [x] `<iframe sandbox="allow-scripts">` : parcours au clic (Ajouter > carte Texte > saisie > bouton), aucune erreur ni boîte de dialogue 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**

### `js/export.js` + `js/vendor/exceljs/` + `sanitizeSheetName` — export Excel avec ExcelJS 4.4.0 (consigne GFS 017, 18/11/2026 ; Node avec le VRAI paquet vendorisé, Playwright contre `index.html`)

- [x] Empreinte SHA-384 de `js/vendor/exceljs/exceljs.min.js` = celle du catalogue de GFS (`Pqp51FUN2/…`) ; `LICENSE` à côté ; `js/vendor/xlsx/` absent ; aucun `XLSX.` dans `js/export.js` ; aucune balise `<script>` d'ExcelJS ou de SheetJS dans `index.html` ✅
- [x] `cellValue` : nombre (0 compris), texte (vide compris), booléen, `null`/`undefined` -> vide, `NaN`/`±Infinity` -> cellule d'erreur, BigInt sûr -> nombre, BigInt > 2^53 -> texte, tableau -> texte (jamais l'objet), date invalide -> vide, texte > 32 767 -> plafonné ✅
- [x] Classeur écrit puis relu par ExcelJS : noms de feuille, en-tête, types de cellule (`ValueType`), date, feuille vide (en-tête seul) ; **XML inspecté** (lecteur de zip par le répertoire central) : 0 `<f>`, `t="e"` pour NaN, aucun `NaN`/`Infinity` en clair, texte `=SUM(A1)` en chaîne partagée ✅
- [x] `sanitizeSheetName` : unicité SANS tenir compte de la casse (« Ventes »/« ventes »/« VENTES » -> `Ventes`, `ventes (2)`, `VENTES (3)`), apostrophe en début/fin (y compris laissée par la coupe à 31), « History »/« history », nom vide ou d'espaces, caractères interdits ; tous acceptés par `addWorksheet` ✅ (mutation vérifiée : la comparaison sensible à la casse fait échouer le test)
- [x] Chaîne complète sans DOM : état réel -> `buildWorkbookSheetsAsync` -> `buildWorkbook` -> `writeBuffer` -> relecture (valeurs d'une barre agrégée, d'un KPI ; tuile Texte exclue ; préfixe de page) ✅
- [x] 🌐 Navigateur (`index.html` + faux Grist, 5 760 lignes) : aucune requête vers ExcelJS avant le clic, une après ; téléchargement `dashboard-bi.xlsx` ; relu : une feuille par tuile (aire, séries, barres par mois, KPI), tuile en mode mesure YTD avec ses 60 valeurs DuckDB, tuile Texte exclue ; aucune erreur de page ✅
- [x] 🌐 `<iframe sandbox="allow-scripts">` : AUCUN téléchargement (comme avec SheetJS sur `origin/main`) ; `sandbox="allow-scripts allow-downloads"` : téléchargement reçu ✅ — constat, pas un défaut de l'app ; le cadre de GFS déclare `allow-downloads` (lu)
- [ ] **[NON TESTABLE ICI]** le vrai GFS (le téléchargement dans son cadre), un vrai Grist, l'ouverture du `.xlsx` dans Excel/LibreOffice, les exports PDF/PPTX dans un cadre sans `allow-downloads`

### `js/data.js` + `js/format.js` + `js/charts.js` + panneau — table plate (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] Colonnes : celles de `tile.columns` qui existent encore, dans l'ordre choisi ; sans ligne, la liste choisie telle quelle ✅
- [x] Tri : nombres numériques, texte « naturel » (Lot 2 avant Lot 10) sans casse, dates, vides TOUJOURS à la fin, stable, `BigInt`, copie (le tableau partagé n'est jamais trié) ✅
- [x] Cycle d'en-tête croissant -> décroissant -> origine (`aria-sort`, focus gardé sur l'en-tête), tri non enregistré dans la configuration 🌐
- [x] Nombres Automatique = donnée (2024, 1542980,88 / 1542980.88, `-0`, `BigInt`), format choisi respecté ✅
- [x] Formulaire : champs de données masqués, tout décoché -> erreur sous la liste sans tuile ajoutée, flèches ▲▼ (focus gardé, bornes désactivées), aperçu vivant, édition recharge l'ordre et les cases 🌐
- [x] Filtre croisé d'une autre tuile : les lignes suivent ; 1 200 lignes -> 500 affichées + message de troncature ; retour à 8 lignes 🌐
- [x] Exports : feuille Excel avec les colonnes dans l'ordre, `maxRows`/`truncated` pour la table plate ✅ (PDF et PPTX refaits le 18/11/2026 : photographie de la page, voir la section « exports PDF et PPTX » plus haut)
- [x] **[BUG RÉEL n°41]** Barres -> Table -> Barres par « Changer de type » : l'élément est recréé, la table s'affiche, le graphique revient avec un canvas non vide 🌐
- [x] `<iframe sandbox="allow-scripts">` : parcours au clic, aucune erreur ni boîte de dialogue 🌐
- [ ] Rendu avec de vrais types Grist (ChoiceList, Reference, Attachments) ⬜ **[NON TESTABLE ICI]**

### `js/charts.js` + `js/main.js` + `js/advice.js` + `css/style.css` — thème sombre, infobulles, libellés, nuage de mots (audit de lisibilité, lot 4, 18/11/2026 ; Node ; Playwright contre `dev-tests/harness.html` et le vrai `index.html`)

- [x] Thème sombre : quadrillage et traits d'axe aux jetons (plus de blanc éclatant), infobulle sombre, étiquettes de camembert/entonnoir sans contour, bandes du radar supprimées, traits d'entonnoir aux jetons — 12 types de tuile, avant/après 🌐
- [x] Infobulle : « Tablette Graphique Professionnelle 12 pouces » se replie au lieu d'occuper toute la tuile ; 12 px ; radar, entonnoir, camembert, barres 🌐
- [x] Barres de 6 catégories à libellés longs : six libellés tronqués (« Tab… », « Cla… »), plus un seul libellé coupé à gauche ; 24 catégories : un libellé sur k ; barres horizontales : graduations « 0, 300 k, 600 k, 900 k, 1,2 M » (« 200 k400 k600 k » collés avant) 🌐
- [x] Entonnoir : nom tronqué + valeur sur la 2e ligne, plus de libellé coupé à droite ; radar à noms de 44 caractères : noms tronqués, aucun coupé par le bord de la tuile 🌐
- [x] Nuage de mots sans d3-cloud : le message « indisponible » est lisible au centre de la tuile ✅🌐
- [x] Nuage de mots sans d3-cloud : aucune carte « Nuage de mots » dans « Ajouter une visualisation » (15 cartes) ; avec une entrée `d3-cloud` dans l'importmap, la carte revient (16) ; en modifiant une tuile Nuage de mots enregistrée, « Changer de type » la montre ; `importMapHas` rend `false` sur un JSON illisible, vide ou sans `imports` ✅🌐 — **remplacé le 18/11/2026 par les lignes « Extensions de GFS » ci-dessous (la carte est grisée, plus retirée)**
- [x] Extensions de GFS : `js/extensions.js` — état seule / hébergée sans l'extension / avec elle, source sans empreinte ou extension inconnue = jamais « active » ✅
- [x] Extensions de GFS : `load` n'ajoute AUCUNE balise sans l'extension ; avec elle, une seule `<script type="module" integrity crossorigin="anonymous">` ; extension retirée en cours de route = null même fichier déjà chargé ✅
- [x] Extensions de GFS : `requestInstall` appelle `GfsLink.install` (annulation sans exception), seule rend `standalone` ✅
- [x] « Nuage de mots » grisé dans l'app seule : carte `aria-disabled`, « Pas encore : disponible dans Grist Factory Suite », clic = fenêtre du grisé, l'étape « Choisir » reste ; aucun autre type grisé 🌐
- [x] « Nuage de mots » dans un faux GFS (`<iframe sandbox="allow-scripts">`, kit 0.24.0, vrai d3-cloud 2.0.0) : grisé « extension à ajouter », clic = appel `installer`, extension ajoutée sans rechargement -> carte dégrisée + tuile enregistrée repeinte, retrait -> message de retour 🌐
- [x] Rendu repris au changement de thème : `emulateMedia({colorScheme: 'dark'})` puis jeton `--surface` posé par le CSSOM -> quadrillage, fond d'infobulle et texte changent ; réécrire `--chrome-h` ne relance AUCUN rendu (compteur de `setOption`) 🌐
- [x] Avertissement radar « colonnes » : Quantité 19 / Marge 0,2 / Montant 65 000 -> `advice.radar.mixedScales` (colonnes citées) ; compétences sur 20, un seul axe, colonne vide : rien ✅
- [x] Le vrai `index.html` charge sans erreur ; 6 000 lignes (DuckDB, `BigInt`) : KPI, infobulle et axe inchangés 🌐
- [ ] Ambiance réelle de GFS (jetons posés par le kit) ⬜ **[NON TESTABLE ICI]**
- [ ] Rendu dans un vrai Grist ⬜ **[NON TESTABLE ICI]**

### `js/data.js` + `js/charts.js` + panneau — KPI avec objectif et courbe, tuile Progression (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] Niveaux : seuil lui-même atteint, 59,9 -> rouge, dépassement (104 %) avec barre plafonnée, valeur négative -> barre vide, seuils réglables ✅
- [x] Objectif nul / négatif / absent / valeur vide -> rien (jamais de division par zéro) ; `58/100*100` sans bruit de flottant ; `BigInt` ✅
- [x] Lignes de Progression : objectif commun, colonne agrégée par catégorie, catégorie sans objectif sans barre ✅
- [x] Courbe : années triées, texte dans l'ordre des données, nulls ignorés, moins de 2 points -> rien, série plate au milieu, tracé exact ✅
- [x] Exports : Progression et KPI avec objectif en tables (Objectif, % de l'objectif), KPI sans objectif inchangée ✅
- [x] Formulaire : champs d'objectif sur KPI et Progression seulement, case courbe visible seulement avec une dimension de tendance, objectif <= 0 refusé, objectif obligatoire pour la Progression, seuil orange >= vert refusé, seuils par défaut non écrits 🌐
- [x] Rendu : 80 % orange / 100 % vert, texte « 80 % de l'objectif » + « objectif 11 688 », courbe à 2 tracés + point final, clic et clavier = filtre croisé, re-clic le retire, anglais 🌐
- [x] 6 000 lignes (DuckDB, `BigInt`) dans un cadre isolé : valeur 60 000, 600 % partout, aucune erreur 🌐 (le serveur de test doit envoyer les en-têtes CORS : un module ES chargé depuis une origine `null` est refusé sans eux)
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**

### `js/data.js` + `js/charts.js` + panneau — combo barres + courbe, Pareto (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] Pareto : tri décroissant sans toucher aux groupes d'origine, parts cumulées, 3 × 1/3 -> dernier point exactement 100, négatif/absent compté pour 0, total nul -> 0 (jamais NaN), liste vide/null ✅
- [x] Alignement de la courbe PAR NOM (catégorie absente -> `null`, catégorie `BigInt` face à un nombre), sans 2e agrégation -> courbe vide sans exception ✅
- [x] Tri réglable seulement hors Pareto ; palette et format des nombres oui ; colonne Séries non ✅
- [x] Export Excel : mêmes valeurs et même ordre que l'écran (2e mesure alignée / `% cumulé`), Pareto trié quoi que dise `sortMode` ✅ ; PDF/PPTX = image du graphique ⬜ (CDN non joignable ici)
- [x] Valeurs par défaut : 2 vraies mesures -> courbe sur la 2e ; une seule -> Pareto en Somme ; conseils (Pareto sur une moyenne, négatifs, courbe identique aux barres) ✅
- [x] Formulaire : champs (mode, mesure de la courbe, agrégat de la courbe) visibles selon le mode, ordre barres > agrégat > courbe > agrégat de la courbe, ordre historique du nuage de points et des barres retrouvé en changeant de type, libellés en anglais, erreur sous le champ si la courbe n'a pas de mesure 🌐
- [x] Rendu : 2 axes Y, 2 séries, légende, clic sur une barre = filtre croisé (autres catégories à 0,3), Pareto : axe droit 0-100, cumul croissant terminé à 100, repère à 80 %, retour en mode mesure 🌐
- [x] 6 000 lignes (DuckDB) dans un cadre isolé : barres et courbe alignées, aucun trou, aucune erreur 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**

### `js/data.js` + `js/state.js` + `js/charts.js` + panneau — histogramme, filtre par plage (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] Pas ronds (1, 2, 5 x 10^n) ; 10 notes sur 20 -> [0;5[ [5;10[ [10;15[ [15;20] avec 5 et 20 aux bons endroits ; chaque ligne dans une seule classe ✅
- [x] Vides, texte, booléens ignorés (jamais 0), `BigInt` accepté, texte numérique « 6 » accepté ; aucune valeur numérique -> aucune classe ; une seule valeur distincte -> une classe fermée ✅
- [x] Entiers : pas plus étroit que 1 ; décimales : bornes 0 / 0,2 / … / 1 sans bruit de flottant ; nombre de classes demandé indicatif, 1 ou texte -> automatique, plafond 60 ✅
- [x] Grille tirée de toutes les lignes, comptes sur les lignes visibles ✅
- [x] **Cohérence classe <-> filtre** : pour 4 jeux pseudo-aléatoires (décimaux, entiers, grands nombres, négatifs), le filtre de chaque classe retient exactement son compte ✅
- [x] `matchesFilter('range')` : cellule vide jamais prise pour 0, `maxExclusive` ; `filterSelects` (égalité à types mêlés, plage) ✅
- [x] Store : clic de classe = filtre `range` croisé, même classe = retrait, autre classe = remplacement, égalité <-> plage, tuile source affichée en entier, suppression de la tuile lève son filtre ✅
- [x] Export Excel : mêmes classes et comptes que l'écran, filtres des autres tuiles appliqués, grille inchangée ✅
- [x] Formulaire : dimension et agrégat masqués, classes visibles, colonne préremplie, valeur < 2 refusée avec message sous le champ, relecture à l'édition, champ vidé -> automatique 🌐
- [x] Rendu : classe cliquée en couleur / autres à 0,3 ; pastille « de 80 à moins de 100 » ; tuile Barres filtrée sur les seules lignes de la classe (somme vérifiée) ; re-clic le retire ; filtre d'une autre tuile : axe stable, comptes en baisse 🌐
- [x] 6 000 lignes dans un cadre isolé : somme des classes = lignes non vides, aucune erreur 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**

### `js/data.js` + `js/charts.js` + panneau — carte de chaleur et tableau croisé coloré (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] Rampes : 4 arrêts hex, luminance strictement décroissante, arrêts 2-4 = crans de `PALETTES` ; `standard`/`okabe`/inconnue/`constructor`/`__proto__` -> bleu ✅
- [x] `heatColor` : bornes exactes, interpolation, hors bornes et NaN ramenés dans [0 ; 1], luminance monotone sur 41 points de chaque rampe ✅
- [x] **Contraste du texte** : sur 101 couleurs de chacune des 4 rampes, noir ou blanc, jamais sous 4,5:1, toujours le meilleur des deux ✅ (le pire cas a fait passer `#1a1a1a` à `#000000`)
- [x] Grille : bornes (null, vide, booléen, texte ignorés), cellule sans valeur -> `null`, valeurs toutes égales -> milieu, négatifs, `BigInt` sans erreur ✅
- [x] `cellFilterToggles` : rien posé, case déjà sélectionnée, autre case de la même ligne, autre ligne, filtre de plage ; rejoué contre le vrai store (3 clics) ✅
- [x] Export Excel = la grille du tableau croisé (cases vides vides, Total) ; `tileExportKind` carte = `image`, tableau croisé coloré = `table` ✅
- [x] Formulaire : libellé « Dimension (lignes) », 2 dimensions + mesure + agrégat + palette + format visibles, tri/séries/classes masqués, dégradé de 4 pastilles + indice sous la palette, défauts remplis (deux catégories différentes) 🌐
- [x] Rendu : série `heatmap`, 46 cases pour 48 intersections (2 sans donnée absentes), légende aux bornes, **pixel de chaque case lu dans le graphique = couleur calculée (écart 0)** 🌐
- [x] Clic : filtre ligne + colonne, une seule case en couleur pleine (les autres à 0,3), autre case de la même ligne = la ligne reste, même case = les deux filtres retirés 🌐
- [x] Tableau croisé coloré : case à cocher visible, palette cachée tant qu'elle est décochée, une cellule colorée par case de données, 0 sur les cases vides et les totaux, texte noir/blanc, contour de la cellule active, décocher -> plus aucun `style` 🌐
- [x] Édition d'une carte : formulaire relu (type, dimensions, palette) ; thème sombre : légende, axes et cases lisibles 🌐
- [x] 6 000 lignes (DuckDB) dans un cadre isolé : mêmes cases, aucune erreur 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**

### `js/data.js` + `js/charts.js` + panneau — ligne de repère (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] Types : barres (brut ou sans mode) et courbe oui ; mode mesure temporelle, camembert, KPI, combo, histogramme, carte de chaleur, tableau croisé, radar non ✅
- [x] Genre tracé : moyenne (sans `refValue`), valeur (0 valide, chaîne numérique), refus de `NaN`/`Infinity`/booléen/texte/vide, clés piégées (`constructor`, `__proto__`) ✅
- [x] Moyenne des valeurs affichées : vides jamais comptés comme 0, vrai 0 compté, négatifs, `BigInt`, aucune valeur -> pas de ligne ✅
- [x] Store : champs gardés puis effacés ; export Excel identique avec ou sans repère ✅
- [x] Formulaire : champ « Valeur de la ligne » seulement pour « Valeur fixe », erreur sous le champ sans nombre (le champ s'ouvre dans « Options avancées »), relecture à l'édition 🌐
- [x] Rendu : objectif 9 000 dans une tuile de barres (ligne dans le cadre) ; **objectif hors plage = axe élargi** ; barres horizontales (trait vertical, libellé en haut) ; courbe ; pile ; repère négatif ; objectif invalide et camembert sans ligne ; moyenne qui change après un filtre croisé 🌐
- [x] Libellé d'un trait horizontal hors de la zone de tracé (18/11/2026) : Node `refLabelLayout` (5 largeurs x 5 libellés : marge <= 22 % de la tuile, texte contenu, police 11 -> 9 px, troncature en dernier recours, entrées vides) ✅ ; 🌐 courbe qui monte (la fin reste visible, avant : cachée par le fond du libellé), barres verticales (valeur de la dernière barre lisible), tuiles de 270/300/350 px, clair et sombre, 4 styles ; contrepartie : noms de catégorie plus tronqués à 270 px ✅ ; ⬜ jamais dans un vrai Grist
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**

### `js/data.js` + `js/charts.js` + panneau — étiquettes de valeur, courbe lissée, 100 % empilé (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)

- [x] `lineShapeOf` : `smooth`/`step` seulement pour une courbe ; `straight`, `constructor`, `__proto__`, nombre, `null` -> droit ✅
- [x] `supportsValueLabels` = barres hors mode mesure + courbe ; `isStackedPercentTile` : pile barres/aire seulement, ignoré sans « Empiler », sans Séries, en mode mesure ✅
- [x] `shareOfTotal`/`stackShares` : somme 100 (flottants compris), absent reste absent, total nul ou négatif -> aucune part, `BigInt`, texte numérique, longueurs inégales, vide/`undefined` ✅
- [x] Export Excel identique avec ou sans les trois options ✅ ; conseil `stackedPercent.negative` (et `stacked.notAdditive` qui prime) ✅
- [x] Formulaire : « En 100 % » seulement une fois « Empiler » coché, tracé de la courbe seulement pour une courbe, étiquettes pour barres et courbe, **ligne de repère masquée en 100 %**, édition qui relit les trois options, décocher « Empiler » efface le 100 % 🌐
- [x] Rendu : pile à 100 sur chaque catégorie, axe 0-100, valeurs brutes dans `data.raw`, infobulle « 25 % (1 000) » + total, aire 100 %, étiquettes dans les segments / au-dessus / à droite, lissé, escalier, camembert et forme inconnue sans effet 🌐
- [x] 6 000 lignes (DuckDB) dans un cadre isolé : mêmes réglages, aucune erreur 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**

### `js/data.js` + `js/charts.js` + panneau — boîte à moustaches (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`, 220 et 6 000 lignes)

- [x] `quantileSorted` : vide, une valeur, effectif pair (médiane = moyenne des deux du milieu), impair, `p` hors [0 ; 1] borné ✅
- [x] `boxStatsByGroup` : quartiles contre des valeurs calculées à la main (`[2,4,4,4,5,5,7,9,100]` -> 4 / 5 / 7, 100 aberrante) ET contre un second calcul indépendant sur 300 lignes pseudo-aléatoires (3 groupes) ✅
- [x] Moustache = la valeur extrême qui reste dans les barrières (pas la barrière) ; aberrantes basses ET hautes ; valeurs identiques ; une seule valeur ; EIQ nul = toute autre valeur aberrante ✅
- [x] Ignorés sans devenir 0 : `null`, texte, chaîne vide, booléen, `NaN` ; `BigInt` et chaîne numérique acceptés ; groupe sans valeur numérique sans boîte ; ordre de première apparition ; `undefined`/vide sans exception ✅
- [x] Plafond de points tracés : les plus éloignées gardées, ordre croissant, `outlierCount` exact, plafond par défaut, plafond 0 ✅
- [x] Store : clic = filtre d'égalité du groupe, tuile source entière, autres tuiles filtrées, même groupe = retiré, suppression de la tuile = filtre levé ✅
- [x] Export Excel : une ligne par groupe, filtre d'une autre tuile appliqué, aucune ligne = en-têtes seuls ; `tileExportKind` = `image` ✅
- [x] Types : palette et format oui ; tri, séries, ligne de repère, étiquettes non ✅ ; défauts (vraie mesure, catégorie de peu de groupes, pas d'agrégat), `noMeasure`, conseils `tooManyGroups` / `fewValues`, jamais à l'accueil, i18n fr/en (pluriels) ✅
- [x] Formulaire : champ Agrégat masqué, libellé « Colonne numérique », préremplissage distinct, tuile enregistrée sans `aggFn` ni drill-down, titre `tileTitle.box` 🌐
- [x] Rendu : séries `boxplot` + `scatter`, valeurs = calcul pur, **pixel de la médiane = couleur de palette**, intérieur teinté, fond au-dessus de la moustache 🌐 ; thème sombre lisible 🌐
- [x] Clic réel : boîte = filtre + autres groupes à 0,3 + tuile source entière ; 2e clic (position relue : la rangée de pastilles décale la tuile) = filtre retiré ; **clic sur une valeur aberrante = filtre du bon groupe** (rang `value[0]`, pas `dataIndex`) 🌐
- [x] Filtre d'une autre tuile : boîtes recalculées ; barres -> boîte -> barres sans reliquat (`dataset.tileType`) ; tuile sans valeur numérique = message ; aucune erreur console 🌐
- [x] 6 000 lignes, page directe ET cadre isolé : mêmes vérifications, 157 aberrantes tracées (plafond 60 par groupe) 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**

### `js/styles.js` + `css/dash-styles.css` + `js/state.js` + `js/grist-api.js` + `js/main.js` — style global des tuiles (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)
- [x] ✅ Registre : cinq ids, clés `style.<id>.name/desc` présentes en fr ET en anglais ; id inconnu, vide, non chaîne ou clé de prototype (`constructor`, `__proto__`) -> Standard ; `configValue` n'écrit rien pour Standard
- [x] ✅ Passe ECharts : Standard rend le MÊME objet, rien de touché ; barres (rayon, pilule horizontale, valeurs au bout avec le formateur d'axe de la tuile, jamais au-delà de 14 barres, jamais avec plusieurs séries/empilé/combo/histogramme) ; courbes (lissage, repères gardés, aire non empilée seulement) ; parts (couleur de la carte, jamais du blanc en dur) ; palette de la tuile jamais remplacée ; options vides ou sans axe sans erreur
- [x] ✅ Couleurs : lecture `#rgb`/`#rrggbb`/`rgb()`, `var()` gardé tel quel, teinte douce lisible sur carte sombre pour 4 couleurs de départ dont un bleu marine
- [x] ✅ CSS : pour chaque style, tous les jetons de couleur en clair ET en sombre (un jeton oublié en sombre resterait clair), textes >= 4,5:1 sur les 3 fonds, (les jetons de `factory` identiques au kit : retirés avec ce style) pastille Standard identique à `css/style.css`, aucune règle sur la page pour Standard, aucune hauteur de tuile ni `min-height`
- [x] ✅ Store/configuration : `setDashStyle` (valeur identique : aucune notification donc aucune sauvegarde), valeurs mal formées -> Standard, id inconnu bien formé conservé ; aller-retour par le vrai `grist-api.js` ; anciens formats lus en Standard ; style hostile d'une ligne éditée à la main -> Standard
- [x] 🌐 Cinq styles x clair/sombre sur les types de tuile (barres, horizontales, courbe, aire, camembert, anneau, KPI, jauge, treemap, entonnoir, radar, table), tuile agrandie ; menu Réglages (cartes, `aria-checked`, rien en Lecture) ; persistance après rechargement avec la ligne `BI_Dashboard_Config` préremplie ; changement de style = rendu des graphiques ET sauvegarde, dans un cadre `sandbox="allow-scripts"`
- [x] ✅ (2e lot, Console/Verre/options) Registre : `factory` et `dense` retirés (inconnus -> Standard, id conservé à la sauvegarde) ; dégradés (couleur de la série, sens, plusieurs séries, jamais sur pile ni sur couleur illisible ni sur un dégradé déjà posé, éclaircissement sur carte sombre seulement) ; halo et aire en dégradé (jamais sur une pile) ; `console` = UN bloc de jetons + `color-scheme: dark` + jetons « sombres seulement » de `style.css` ; verre : `--surface` opaque et textes AA contre la PIRE carte translucide, aucun `backdrop-filter` sur `.chrome`, pastille qui remet à zéro les jetons hérités ; options : attributs de `<html>`, valeurs héritées/mal typées ignorées, trait seulement transparent, marge négative compensée, `styleOptions` écrit seulement s'il en faut un, store (référence neuve seulement si changement)
- [x] 🌐 (2e lot) Console et Verre x clair/sombre sur 4 pages de tuiles ; options seules et combinées sur les 5 styles ; tuile agrandie et panneau d'ajout en « uni » ; menu Réglages en clair et en sombre (pastilles propres, cases, persistance, retour au Standard efface les clés) ; cadre `sandbox="allow-scripts"` (choix d'un style ET case cochée)
- [ ] ⬜ Jamais rejoué : interaction avec une VRAIE ambiance GFS, exports PDF/PPTX avec le CDN, rendu dans un vrai Grist, `backdrop-filter` sur un vieux navigateur
- **Piège de test** : le mode Édition (qui montre le réglage) n'est posé qu'après le chargement de la configuration (~9 s, garde `tableExistsConfirmed`) ; un test qui bascule trop tôt voit le réglage disparaître. Attendre `document.body.dataset.mode === 'edit'`.

### `js/layouts.js` + `css/layouts.css` + `js/state.js` + `js/grist-api.js` + `js/main.js` — disposition de la page, réglée par page (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)
- [x] ✅ Registre : cinq ids, seuils 0/640/900/900/1040, clés `layout.<id>.name/desc` + `layout.title/hint` en fr ET en anglais ; id inconnu, vide, non chaîne ou clé de prototype -> grille ; `configValue` n'écrit rien pour la grille, garde un id futur bien formé
- [x] ✅ `spansFor` / `figuresPerRow` / `startsFor` : toute ligne pleine pour 0 à 14 éléments et 1 à 4 par ligne, la dernière se partage la largeur, jamais une case vide
- [x] ✅ Plan : démonstration (11 tuiles) pour les quatre dispositions ; toutes les combinaisons 0-13 chiffres x 0-14 graphiques sans trou ; vedette seule / à deux / absente ; Rail avec et sans colonne de gauche ; hauteur d'un chiffre avec objectif ; entrées bizarres sans exception ; 1 000 tuiles
- [x] ✅ Ordre affiché (copie, jamais un tri en place, mêmes objets) ; cible des flèches (même groupe, voisine en grille) ; miniatures dans la boîte 60 x 40 et sans recouvrement
- [x] ✅ Store : réglage par page (l'autre page intacte), la grille retire le champ (JSON identique octet pour octet à l'ancien), id mal formé / page inconnue refusés, id futur gardé et affiché en grille, aucune nouvelle référence si rien ne change ; `moveTile` avec cible ; `setPages` assainit un `layout` hostile (9 valeurs) sans toucher l'original
- [x] ✅ Configuration : aller-retour par le vrai `grist-api.js` (faux `grist`) ; ancien format sans champ ; chemin `loadConfig` -> `setPages` -> `pageLayout` par page
- [x] ✅ CSS : trois seuils `@container` = `minWidthOf` ; `--lu` = 28 px ; rangées fixes ; aucun `min-height` ; règles communes 640 / 900 identiques ; règle de base de chaque bloc sans ombre ni verre ; boutons par-dessus le titre seulement en lecture au survol ; contrastes AA (`--text-muted` sur `--surface-sunken`) clair et sombre ; `dash-styles.css` ignore `data-layout`
- [x] 🌐 Quatre dispositions x clair/sombre (Standard) ; Console, Éditorial, Fluide, Verre dépoli ; fenêtre de 560 / 700 / 880 / 960 / 1 100 / 1 280 px (colonnes lues : grille aux petites largeurs, 12 ou 13 colonnes ensuite, aucun défilement horizontal) ; **hauteurs stables dans le temps** (8 échantillons sur 3 s) ; panneau « Ajouter » ouvert (zone rétrécie : repli sur la grille)
- [x] 🌐 **[BUG RÉEL] Réglages en Lecture** (retour d'Antoine, 18/11/2026) : en mode Lecture la fenêtre Réglages ne montrait que Langue et Crédits (Style et Disposition étaient `.edit-only`) et les réglages paraissaient absents ; le menu est maintenant identique dans les deux modes — Lecture : sections Style et Disposition visibles, un clic sur une carte change la disposition de la page et le champ `layout` est enregistré ; Node : aucune section de la fenêtre n'est `edit-only`
- [x] 🌐 **[BUG RÉEL] Fenêtre Réglages trop étroite** (retour d'Antoine, 18/11/2026 : « super étroit, plutôt un rectangle à l'horizontale ») : 420 px de large, tout en colonne ; maintenant 960 px au plus, cartes de style et de disposition en ligne (5 dès 900 px, 3 dès 600 px, 2, puis 1 dès 440 px), options de la Grille côte à côte, Langue et Crédits sur deux colonnes ; mesuré à 1 200 / 760 / 500 / 380 px de large, clair et sombre, cadre isolé : cartes comptées par rangée, aucun défilement horizontal, un clic sur une carte de disposition et de style en Lecture, une langue changée
- [x] 🌐 **[BUG RÉEL] « Uni » + « sans bordure » gardait une ombre** (retour d'Antoine, 18/11/2026) : les règles d'ombre de « sans bordure » (plus spécifiques) battaient « uni » ; Node : cascade rejouée sur le CSS (règle gagnante = `none` au repos / survol / agrandie pour Standard et chaque style ; « sans bordure » seul garde son ombre) ; navigateur : `box-shadow` calculé `none` pour les cinq styles, clair et sombre, trait transparent, coins à 0
- [x] 🌐 Mode Édition : boutons en flux, flèches ◀ ▶ désactivées au bon endroit et échange dans le groupe ; survol en lecture (boutons par-dessus le titre) ; tuile agrandie ; une disposition par page retrouvée en changeant de page ; champ `layout` présent dans `BI_Dashboard_Config` ; cadre `sandbox="allow-scripts"` (clic réel sur une carte) ; aucune erreur console
- [ ] ⬜ Jamais rejoué : rendu dans un vrai Grist / GFS, largeur réelle d'une zone de widget, écran tactile (`@media (hover: none)`), `:has()` sur un vieux navigateur, vraie ambiance GFS
- **Piège de test** : le harnais (`dev-tests/harness.html`) a son propre jeu de données (« Ventes », 8 lignes) : pour un cadre isolé avec les données de démonstration, servir `index.html` avec la route du faux `grist` (comme `lib.js` du scratchpad). La feuille `css/layouts.css` de l'en-tête du harnais s'ajoute à la main : `sync-harness.js` ne régénère que le corps. Attendre ~2,5 s après un changement de thème avant une capture (rendu des graphiques refait).

### `js/data.js` + `js/charts.js` + panneau — flux (Sankey) (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`, 220 et 6 000 lignes)

- [x] `sankeyFlows` : une valeur par paire dans l'ordre de première apparition, somme / comptage / agrégat inconnu = somme ; flux nuls ou négatifs écartés du tracé mais comptés (`dropped`) et gardés dans `pairs` ; lignes sans source ou sans cible ignorées ✅
- [x] Une même valeur des deux côtés (`A -> B`, `B -> A`, `A -> A`) = deux ensembles distincts, jamais de cycle ; `1` et `"1"` = même source ; `BigInt` et chaîne numérique acceptés ; entrées vides sans exception ✅
- [x] `topFlows` : sous le plafond = la même liste, sinon les plus gros dans l'ordre d'origine (égalités : les premiers), plafond 0, plafond par défaut ✅
- [x] Store : nœud = filtre de sa colonne, lien = source ET cible, même lien = les deux retirés, tuile source entière, suppression de la tuile = filtres levés ✅
- [x] Export Excel : une ligne par paire (négatives comprises), filtre d'une autre tuile appliqué, aucune ligne = en-têtes seuls ; `tileExportKind` = `image` ✅
- [x] Types : palette et format oui ; tri, séries, ligne de repère, étiquettes non ✅ ; défauts (deux catégories distinctes, Somme jamais Moyenne, Comptage sans mesure), `needTwoDimensions`, conseils `notAdditive` / `tooManyNodes` / `dropped`, jamais à l'accueil, i18n fr/en ✅
- [x] Formulaire : libellés « Source » / « Cible », 2e dimension obligatoire et différente avec messages propres au flux, titre `tileTitle.sankey`, pas de drill-down 🌐
- [x] Rendu : option ECharts `sankey` = calcul pur, marges des libellés qui suivent l'agrandissement de la tuile 🌐 ; thème sombre lisible 🌐 ; infobulle (nœud et lien, noms échappés, valeur au format de la mesure + part) vérifiée par la lecture des sources seulement ✅, jamais survolée dans un navigateur ⬜
- [x] Clic réel de souris : nœud = filtre de sa colonne ; lien = filtre source ET cible (mise en page lue dans `getItemLayout`, décalages `sy`/`ty` relatifs au nœud) ; 2e clic = filtre retiré ; autres éléments à 0,3 ; tuile source entière 🌐
- [x] Filtre d'une autre tuile : flux recalculés ; barres -> flux -> barres sans reliquat (`dataset.tileType`) ; flux sans valeur positive = message ; plafond de liens tracés + mention ; aucune erreur console 🌐
- [x] 6 000 lignes, page directe ET cadre isolé : mêmes vérifications 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**
- **Piège de test** : l'animation d'entrée du Sankey dure plus d'une seconde, les libellés paraissent rognés tant qu'elle n'est pas finie ; attendre ≥ 2,5 s avant une capture.

### `js/data.js` + `js/charts.js` + panneau — bulles (nuage de points + taille + couleur, 18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`, 480 et 6 000 lignes)

- [x] `bubbleDiameters` : l'aire (pas le diamètre) suit la valeur, plancher, maximum invalide, plancher au-dessus du maximum, taille nulle / négative / absente / `BigInt` ✅
- [x] `bubblePoints` : alignement par NOM (`2n` et `2`), mesure absente = `null` jamais 0, point sans X ou Y écarté et compté, sans taille = pas de champ `size`, entrées vides ✅
- [x] `isBubbleTile` / `isColorSplitTile` ; `isSeriesTile` et `isStackedTile` restent faux pour un nuage de points ✅
- [x] Export Excel : nuage simple inchangé ; + taille (agrégat propre) ; + couleur (colonne « série », un jeu de points par couleur) ; aucune ligne = en-têtes seuls ✅
- [x] Conseils : colonne de couleur = colonne des points, trop de couleurs, tailles sans aire, rien pour un graphique sain, colonnes absentes sans exception ✅ ; i18n fr/en ✅
- [x] Formulaire : champ de taille, agrégat de la taille visible seulement avec une taille, libellé « Couleur », tuile enregistrée avec `measureSize`/`aggFnSize`/`seriesColumn` et le titre `tileTitle.bubble` 🌐
- [x] Rendu : une série par couleur = calcul pur, **aire ~ taille**, diamètre maximal attendu, légende ; infobulle survolée (taille nommée, noms échappés) 🌐
- [x] **Clic réel de souris sur une bulle libre** = filtre ; autres bulles à 0,3 ; 2e clic = filtre retiré 🌐 ; agrandissement = bulle maximale plus grosse (`__refit`) 🌐
- [x] Filtre d'une autre tuile : tailles recalculées ; taille négative = bulle absente + conseil ; nuage de points simple inchangé ; nuage de points -> barres -> bulles sans reliquat ; aucune erreur console 🌐
- [x] 6 000 lignes (DuckDB), page directe ET cadre isolé : mêmes vérifications 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]** ; thème sombre non rejoué pour cette tuile ⬜
- **Piège de test** : les grosses bulles se chevauchent ; viser le centre d'une bulle recouverte par une autre clique sur la voisine. Choisir une bulle dont le centre est libre.

### `js/data.js` + `js/charts.js` + panneau — calendrier (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`, 400 et 6 000 lignes, clair et sombre)

- [x] `isoDayShift` : fins de mois, année bissextile, décalage nul, entrée invalide ✅
- [x] `calendarDays` : valeur par jour pour les 5 agrégats (+ inconnu = somme), jours triés, plusieurs lignes le même jour, dates invalides / nulles / nombres ignorées et comptées, aucune date = aucun jour, entrées vides ✅
- [x] Fenêtre d'un an : 366 jours dessinés, `hidden`/`total` exacts, plafond réglé / invalide / `Infinity` ; un trou n'est pas un jour à 0 ✅
- [x] Store : clic = filtre d'égalité du jour, tuile source entière, autres tuiles filtrées, même jour = retiré, suppression de la tuile = filtre levé ✅
- [x] Export Excel : un jour par ligne, tous les jours (au-delà de l'année aussi), filtre d'une autre tuile appliqué, aucune ligne = en-têtes seuls ; `tileExportKind` = `image` ✅
- [x] Types : palette et format oui ; tri, séries, repère, étiquettes non ✅ ; défauts (vraie colonne de dates, Somme ou Comptage), `noDate`, conseils `notDate` / `fewDays` / `truncated`, jamais à l'accueil, i18n fr/en (7 jours, 12 mois) ✅
- [x] Formulaire : libellé « Colonne de dates », colonne de regroupement / drill-down / tri / séries masqués, colonne qui n'est pas de dates refusée avec son message, préremplissage, tuile enregistrée sans drill-down 🌐
- [x] Rendu : série `heatmap` en `calendar` = calcul pur, plage = mois entiers, lundi en premier, légende = min / max ; **pixel de la case du maximum = dernier arrêt de la rampe, pixel d'un jour sans ligne hors rampe** 🌐 ; thème sombre 🌐
- [x] Infobulle survolée (« mercredi 9 avril 2025 » + valeur) ; **clic réel de souris** sur un jour = filtre, autres jours à 0,3, tuile source entière, 2e clic = retiré, clic sur un jour sans ligne = aucun filtre 🌐
- [x] Filtre d'une autre tuile : jours recalculés ; agrandissement = cases plus larges ; 500 jours = 366 dessinés + 500 exportés + conseil ; aucune date valide = message (sans exception ECharts) ; calendrier -> barres -> calendrier ; valeurs toutes égales ; aucune erreur console 🌐
- [x] 6 000 lignes, page directe ET cadre isolé : mêmes vérifications 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**
- **Piège de test** : un `setOption` avec `calendar` mais sans `range` lève dans ECharts ; l'état vide ne doit pas écrire de composant `calendar`.

### `js/keywords.js` + `js/pdf-text.js` + `js/publications.js` + `js/keywords-panel.js` + `js/grist-api.js` — mots-clés des publications (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`, vrai `pdfjs.js` de GFS, vrais PDF)

- [x] `extractKeywords` : textes français et anglais réalistes (les expressions qui reviennent passent devant les rares), composé à trait d'union gardé, élision et possessif retirés, ligne vide = coupure, unité contenue non répétée, ex-aequo par ordre d'apparition (jamais alphabétique), texte vide / sans mot utile = aucun mot-clé ; texte court plafonné à un mot-clé pour cinq mots utiles (3 au moins, `maxKeywords` au plus), texte long inchangé ; `rakeKeywords` garde son comportement (découpage des phrases trop longues) ✅
- [x] `publications` : `attachmentIds` (`['L', 1, 2]`, liste nue, nombre seul, texte JSON, doublons, non-entiers), `columnChoices` (source PDF = colonnes de pièces jointes, source texte, sortie = colonnes de texte, mots saisis = texte / choix), `freshColumnName` (casse ignorée, `_2`…), `planRows` (cellule de sortie remplie jamais touchée, ligne sans source écartée, trois pièces jointes au plus) ✅
- [x] `keywordsForTask` : PDF lu, image ignorée (pas un PDF), PDF scanné = `noText`, mots saisis à la main exclus, aucun mot utile = `noKeywords` ✅ ; `runJob` : lots, erreur par ligne sans arrêt, refus d'écriture = arrêt, annulation écrit ce qui est prêt, source texte ✅
- [x] `pdfText.readPdf` : page par page, plafonds de pages et de signes, annulation, document libéré à la fin ET en cas d'erreur, `isPdfBytes` ✅
- [x] `grist-api` (faux `grist` et `fetch` dans un `vm`) : jeton en lecture seule mis en cache, adresse de téléchargement, 404, trop lourde, jeton expiré (une reprise), `addTextColumn` (jamais de formule, colId réellement rendu), `writeColumnValues` (un `UpdateRecord` par ligne, un seul `applyUserActions`), refus clair sans `jeton` ✅
- [x] Câblage : chaque id cherché par le panneau existe dans `index.html`, ordre des scripts (`extensions.js` avant le panneau), aucun `<form>` dans la fenêtre (piège n°20), aucune boîte native, textes fr/en, bouton réservé à l'Édition, aucune bibliothèque PDF dans la page, le panneau ne parle pas directement à GFS ✅
- [x] **Grisé, jamais masqué** : app seule (option PDF grisée, « Comment l'avoir » ouvre la fenêtre du grisé, la colonne de texte marche sans extension) ; hébergé sans l'extension (« Ajouter l'extension » appelle l'installation, la fenêtre se dégrise SANS rouvrir quand l'extension arrive, se regrise quand elle est retirée) 🌐
- [x] Travail réel avec le vrai pdf.js de GFS : trois lignes remplies, un scan « sans texte lisible », une ligne « sans PDF », mots saisis à la main inchangés, plus long gel de la page 88 ms, relecture de la table de travail (le tableau de bord voit la colonne) 🌐 ; **page directe ET cadre isolé** 🌐
- [x] GFS sans la capacité `jeton` : refus clair AVANT toute écriture, aucune colonne créée 🌐 ; anglais 🌐
- [ ] Un vrai Grist (réponse de `getAccessToken`, adresse de téléchargement d'une pièce jointe, `AddColumn`), un vrai GFS (capacités `jeton` et `ecrit` déclarées), de vrais PDF de chercheurs, 100 000 lignes ⬜ **[NON TESTABLE ICI]**
- **Piège de test** : le faux GFS doit rendre un `integrite` égal au `sha384` du vrai fichier (le navigateur refuse sinon le `<script type="module">`) ; la fenêtre ne se repeint qu'à l'événement `extensions` (`GristBI.extensions.onChange`), jamais en relisant le lien.

### `js/data.js` + `js/charts.js` + panneau — Gantt (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`, 14 et 6 014 lignes, clair et sombre)

- [x] `ganttTasks` : tri par début (stable à début égal), fin avant début / fin absente / date illisible / nombre / date non ISO écartées et comptées, tâche d'un jour valide, libellé et statut vides, statuts dans l'ordre de la table et sur TOUTES les tâches valides, plafond (réglé, invalide, `Infinity`), `min`/`max`, entrées vides ✅
- [x] `ganttTicks` : mois / lundis / jours selon la durée, au plus 8, budget réglé (invalide = défaut), graduation de début seulement si la 1re est loin du bord, croissantes dans [0, 1) ✅ ; `ganttLayout` : `left`/`width` en fraction de l'axe, tâche d'un jour = une case, aujourd'hui dans l'axe (milieu de la case) / hors axe / NaN / jours limites ✅
- [x] Store : clic = filtre d'égalité du libellé, tuile source entière, autres tuiles filtrées, même valeur = retiré, suppression de la tuile = filtre levé ✅
- [x] Export Excel : une ligne par tâche dessinable, TOUTES (au-delà du plafond), triées, colonne de couleur seulement si choisie, filtre d'une autre tuile appliqué, aucune ligne = en-têtes seuls ; `tileExportKind` = `table` ✅
- [x] Types : palette oui, format de nombre non ; tri, séries de barres, repère, étiquettes non ✅ ; défauts (colonnes de dates dans l'ordre inverse de la table, libellé, statut), `noTwoDates`, conseils `noTask` / `manyStatuses` / `ignored` / `truncated`, jamais à l'accueil, i18n fr/en avec pluriels ✅
- [x] Câblage lu dans les sources : carte / option / icône, pas de drill-down, deux champs de colonne comboboxes, validation début et fin, ni mesure exigée ni écrite, dispatch, **chaque chaîne saisie échappée** (libellé, statut, infobulle), couleurs en ligne = palette seulement ✅
- [x] Formulaire : libellés, champs masqués (mesure, agrégat, drill-down, tri, 2e dimension), préremplissage, fin vide / colonne non date refusées avec leur message, tuile enregistrée sans mesure ni agrégat, édition qui recharge début / fin / statut 🌐
- [x] Rendu : lignes dans l'ordre du calcul pur, **géométrie des barres mesurée contre `ganttLayout`** (gauche, largeur), couleur par statut = palette, pastilles = statuts de la table, note des lignes écartées, graduations sans recouvrement, légende visible dans la tuile, année dans le coin de l'axe 🌐 ; thème sombre (axe collant = fond de la tuile) 🌐
- [x] **Clic réel de souris** sur une tâche = filtre (autres lignes estompées, tuile entière, 2e clic = retiré), Entrée sur une ligne focalisée, clic sur une pastille = filtre du statut (autres pastilles estompées) 🌐 ; filtre d'une autre tuile = seules les tâches retenues 🌐
- [x] Repère « aujourd'hui » à la position du calcul pur ; agrandissement = lignes plus hautes ; 260 tâches = 200 lignes + note + conseil + 260 exportées ; libellé et statut hostiles (`<img onerror>`) = texte, jamais du balisage, clic = filtre du texte exact ; aucune tâche = message + conseil ; gantt -> barres -> gantt (plus de balisage Gantt sur des barres) ; aucune erreur console 🌐
- [x] 6 014 lignes (au-delà du plafond), page directe ET cadre isolé : mêmes vérifications 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**
- **Piège de test** : les comboboxes du formulaire n'offrent que les colonnes du harnais au moment du chargement (Region, Produit, Mois, Quantite, Montant) : un essai qui remplace les lignes par d'autres noms de colonnes ne peut pas les choisir en tapant (le mode strict les refuse). Réutiliser ces noms, `Mois` et `Quantite` portant des dates ISO.

### `js/data.js` + `js/charts.js` + panneau — Petits multiples (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`, 60 et 6 060 lignes, clair et sombre)

- [x] `isSmallMultiplesTile` : barres brutes ou courbe + colonne Séries + `true` exact ; faux sans Séries, en mode mesure, sur un autre type, pour `'true'` ✅
- [x] Empilé / 100 % / repère / étiquettes ignorés quand la case est cochée, et BIEN restitués en la décochant (rien n'est effacé de la tuile) ✅ ; `refLineValue` = null
- [x] `smallMultiplesPanels` : 12 au plus, les premières, le reste compté ✅ ; `smallMultiplesRange` : 0 au plus haut, négatifs, 2 à 4 intervalles entiers et la plus haute valeur ≥ 50 % de l'échelle pour 19 maxima, vides/texte/BigInt ignorés, rien = 0 à 1 ✅ ; `smallMultiplesGrid` : colonnes selon la forme de la tuile, dans la tuile, sans recouvrement (titres compris), marges réservées, zone nulle sans exception
- [x] Export Excel identique à celui des mêmes séries superposées ✅ ; conseils (> 12 séries remplace celui des couleurs, une série, > 24 catégories, cas sain = rien, colonnes absentes sans exception) ✅ ; i18n fr/en ✅ ; câblage lu dans les sources (case, champs masqués, `readTileForm`, chaîne de `renderChart`, `__refit`, aucun HTML dans le nom de série) ✅
- [x] Formulaire : case absente sans Séries, présente avec ; cochée = pile / barres horizontales / étiquettes / repère masqués ; tuile enregistrée avec `smallMultiples: true` et SANS `stacked`/`horizontal` bien qu'ils aient été cochés ; édition relit la case 🌐
- [x] Option ECharts = calcul pur : un panneau, un titre, un jeu d'axes et une couleur par région, valeurs exactes dans l'ordre des catégories de la tuile, MÊMES `min`/`max`/`interval` partout, graduations des valeurs en 1re colonne seulement, catégories sous le dernier panneau de chaque colonne, aucune légende 🌐
- [x] Géométrie : chaque panneau dans la tuile, assez grand pour se lire, aucun recouvrement 🌐 ; agrandir = panneaux plus larges (`__refit`) et retour exact à la taille d'origine 🌐
- [x] **Clic réel de souris** sur une barre du 4e panneau (pixel par `convertToPixel`) : filtre de la catégorie, TOUS les panneaux estompent les autres catégories, tuile source entière, 2e clic = retiré 🌐 ; infobulle = catégorie + série survolée seulement, jamais les autres régions 🌐
- [x] Courbe en aire lissée : 4 séries `line` avec `smooth` et `areaStyle` 🌐 ; décocher : 1 grille, 4 séries, `__refit` indéfini, pile restituée ; recocher avec `stacked` resté dans la tuile : aucune pile 🌐
- [x] 14 séries = 12 panneaux + note « Les 12 premières séries sur 14 » + conseil `tooMany` 🌐 ; nom de série hostile (`<img onerror>`) : aucune balise injectée dans l'infobulle, rien exécuté 🌐
- [x] Quatre styles globaux (fluide, éditorial, console, verre) : toujours 4 panneaux, sans erreur ; captures relues 🌐 ; 6 060 lignes (DuckDB), page directe ET cadre isolé : mêmes vérifications 🌐
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**
- **Piège de test** : l'ordre des catégories suit le tri de la tuile, pas l'ordre d'apparition des lignes : un essai qui compare les valeurs lit les catégories de l'option. Un clic réel vise `instance.convertToPixel({ xAxisIndex: i, yAxisIndex: i }, [catégorie, valeur])` du bon panneau (rangés par colonne puis rangée).

### `js/data.js` + `js/charts.js` + panneau — Soleil (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`, 20 et 6 020 lignes, clair et sombre)

- [x] `sunburstLevels` : dimension + liste, sans doublon ni vide, 4 au plus ✅ ; `sunburstTree` : valeur d'une part = part propre + enfants, vide honnête d'un parent plus grand que ses enfants, ligne sans 1er anneau ignorée, part négative/absente non dessinée (comptée) ✅
- [x] La somme de l'export (`paths`) = la somme des lignes retenues, négatives comprises, sans rien plafonner ✅ ; comptage (négatives comprises), moyenne/min/max d'une ancienne configuration lus comme une somme, `BigInt` et chaînes numériques, cellules vides/texte pour 0 ✅
- [x] Plafond de 15 parts par part parente (les plus grandes restent, le parent GARDE sa taille) ✅ ; tri (valeur croissante/décroissante, nom), ordre d'apparition par défaut ✅ ; valeurs de niveau comparées en `String()` ✅
- [x] `sunburstFilterToggles` : pose chaque anneau, 2e clic = tout retiré, voisin de la même branche = seul l'anneau qui change bouge (jamais le filtre commun levé), remonter retire les anneaux plus profonds, filtre d'une AUTRE tuile jamais touché, filtre de plage non confondu ✅ ; enchaînement de 9 clics sur le vrai store ✅
- [x] `sunburstNodeSelected` : un filtre sur un anneau plus profond ne concerne pas les parents ✅ ; export Excel (une ligne par part où des lignes s'arrêtent, anneaux vides complétés, filtres d'une autre tuile appliqués, aucune ligne = en-têtes seuls) ✅
- [x] Valeurs par défaut : vraie hiérarchie jugée sur les valeurs (jamais le nom), sinon deux premières catégories, Somme/Comptage ✅ ; conseils (moyenne/min/max, négatives, > 4 anneaux, couleurs, petites parts écartées, cas sain = rien, colonnes absentes sans exception) ✅ ; i18n fr/en et pluriels ✅
- [x] Formulaire : libellés « Anneau central » / « Anneaux suivants », drill-down et case croisée masqués, tri/palette/format visibles, **moyenne refusée sous le champ Agrégat**, **colonne en double refusée**, tuile enregistrée avec ses anneaux, titre `Mesure : A › B › C` 🌐 ; édition relit la liste ✅ 🌐
- [x] Option ECharts = calcul pur : mêmes chemins et valeurs à tous les anneaux, `nodeClick: false`, `emphasis.focus: 'none'` 🌐 ; pas de fil d'Ariane de drill-down 🌐
- [x] **Clics réels de souris** (angle et rayon moyens de `getItemLayout`) : anneau central → filtre `Region` ; anneau 2 → `Region` + `Produit` ; voisin de la même branche → `Produit` remplacé, `Region` gardé ; remonter → anneau profond retiré ; 2e clic → tout retiré ; anneau 3 → trois filtres ; estompage exact de chaque part 🌐
- [x] Infobulle (chemin, valeur, part du total) ; agrandir = rayon x3 et retour ; changer de type (treemap) puis revenir : l'élément est recréé et le soleil se redessine 🌐 ; tri et comptage 🌐
- [x] 20 produits sous une région : 15 + note « 5 petites parts non dessinées » + conseil ; noms hostiles (`<img onerror>`, `"><b id=pwn>`) : infobulle en texte, aucune balise injectée, rien exécuté 🌐 ; quatre styles globaux sans erreur, captures relues 🌐 ; 6 020 lignes (DuckDB), page directe ET cadre isolé 🌐
- [ ] Plafond de « + Niveau » à 3 anneaux supplémentaires et message `sunburstTooManyRings` ⬜ (câblage lu dans les sources par le test Node, jamais joué dans le navigateur)
- [ ] Rendu dans un vrai Grist / un vrai GFS ⬜ **[NON TESTABLE ICI]**
- **Piège de test** : `getData().getRawDataItem(i)` rend aussi la racine virtuelle, sans `path` : chercher une part par son chemin en tolérant l'absence. Un test d'estompage lit `itemStyle.opacity` de l'option (1 ou 0,3), pas un pixel.

### `js/export.js` + `js/data.js:buildExportPagesAsync` — export Excel, une feuille par page (18/11/2026 ; Node ; Playwright contre `dev-tests/harness.html` avec la démo vendeur v3 préchargée, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`, clair et sombre ; LibreOffice)

> **Remplacée le même jour** par la 2e version (section suivante : feuille « tableau de bord » + feuille de données en tableaux Excel). Les cases ci-dessous qui parlent de « bloc par tuile », d'« image réservée » et de lignes recouvertes décrivent la 1re structure ; `buildExportPagesAsync`, les cellules, les noms de feuille et les mesures y valent toujours.

- [x] `buildExportPagesAsync` : une page sans tuile n'a pas de feuille, noms de feuille uniques sans tenir compte de la casse (`Ventes`, `ventes (2)`), blocs dans l'ordre enregistré, note comprise, seul le mode mesure passe par le calcul injecté, filtre croisé : la tuile source reste entière ✅
- [x] `buildWorkbook` : feuille par page, bandeau de titre, en-tête en gras, types de cellule (nombre, 0, texte `=SUM`, NaN = erreur, grand entier = texte, date, liste, bruit de flottant), formats (`#,##0`, `#,##0.00`, `0.00##`), 1re colonne = libellés (année sans séparateur, alignée à gauche), deux lignes d'air entre blocs ✅
- [x] Image : PNG dans le classeur tel quel, ancre sur la ligne sous le titre, 560 px de large, les données commencent sous les 15 lignes recouvertes ; tuile graphique sans image = mention + données ; note étalée et à la ligne ; en-tête à retour à la ligne = hauteur explicite ; lignes laissées de côté dites ; feuille pleine = mention puis arrêt ✅
- [x] Photographie lue dans les sources (copie `__xl_`, jamais l'instance affichée, `finally` qui libère, dessin attendu, animation attendue, lots, nuage de mots masqué) ✅ ; `stateForClone` (filtre de la tuile remappé, drill-down copié, état vivant intact) ✅
- [x] **Démo v3 dans le navigateur** : 3 feuilles, 22 images pour 22 tuiles graphiques, filtres croisés suivis (KPI = Nord seul, tuile source entière), sous-titre avec le nombre de filtres, chiffres arrondis, ouvert dans LibreOffice : aucun titre recouvert, aucun message de réparation 🌐
- [x] **17 types de tuile** dans un même tableau de bord (défauts de `advice.defaultsForType`) : toutes les images présentes et lisibles, sauf le nuage de mots (extension absente : pas d'image, mention) 🌐
- [x] Après l'export : aucun `[data-tile-id^="__xl_"]` dans le DOM, bouton Excel rendu (`dataset.busy` levé), bandeau vidé ; second clic pendant l'export ignoré ✅ (sources) 🌐 (état final) ; clic réel dans le menu Exporter, cadre isolé à origine nulle, thème sombre 🌐
- [ ] Téléchargement et ouverture dans un vrai Grist / un vrai GFS, dans un vrai Excel ⬜ **[NON TESTABLE ICI]** (LibreOffice seulement) ; durée sur un très grand tableau de bord (> 60 tuiles) ⬜
- **Piège de test** : ExcelJS relit un classeur dont les images se recouvrent sans broncher — seul un rendu dans un tableur (LibreOffice → PDF → image) montre qu'une image couvre le titre du bloc suivant. Une feuille « cassée » à l'écran peut être un classeur parfaitement lisible par ExcelJS.

### `js/export.js` + `js/layouts.js:slots` — export Excel, 2e version : tableau de bord + données (18/11/2026 ; Node ; Playwright contre `dev-tests/harness.html` avec la démo v3, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`, clair et sombre, 5 dispositions x styles ; LibreOffice)

- [x] `layouts.slots` : constantes = feuilles de style (`.tiles` 270 px / 14 px, `.tile` 224 px, écarts 56/0/44/36, colonne de 252 px) ; grille `auto-fill` à 1, 269, 270, 553, 554, 837, 838, 839, 1200, 1500 px ; repli sur la grille sous le seuil de chaque disposition ; id inconnu ou hostile = grille ✅
- [x] `layouts.slots` : 4 dispositions x 3 largeurs x 0-13 chiffres x 0-14 graphiques : jamais de recouvrement, tout dans la zone, ligne pleine (sauf un Rail qui n'a que des chiffres), hauteur = celle du plan, ordre = ordre affiché ✅ ; `minGap` rogne la Planche de 12 px et laisse la grille intacte ✅ ; `placeOnGrid` (trou comblé, départ imposé, bornes) ✅ ; entrées bizarres sans exception ✅
- [x] `buildWorkbook` : feuille de données par page (`... - données`), tableau Excel par tuile à lignes (plage exacte, noms de colonne, boutons de filtre, nom `T01_…`), tuile sans ligne = en-tête et mention, noms de colonne uniques sans tenir compte de la casse, noms de feuille jamais refusés par ExcelJS, noms de tableau uniques dans TOUT le classeur ✅
- [x] Tableau de bord : une image par tuile ancrée par ses deux coins (ancres lues dans le XML du dessin), **aucune paire d'images qui se touche, pour les 5 dispositions**, taille et position à une case près de la place, 120 colonnes de 10 px, bandeau 26/16/16/8 pt puis lignes de 7,5 pt, case fusionnée avec titre + mention pour la tuile sans image ✅
- [x] Liens : formule `HYPERLINK` seule formule du classeur (aucune autre `<f>` dans aucune feuille), apostrophes et guillemets du nom de page doublés, pas de lien vers une feuille absente (page de notes seules) ✅
- [x] Trois rangements (`perPage` défaut, `perTile`, `single`) : noms de feuille, ordre (le tableau de bord de chaque page puis ses données), noms uniques (`Tuile d0 (2)`), titre préfixé de la page dans la feuille unique, rangement inconnu = une feuille par page ✅
- [x] **Démo v3 dans le navigateur** (cadre isolé, clic réel dans le menu Exporter) : 6 feuilles (3 pages x tableau de bord + données), 29 images, 28 tableaux ; converti par LibreOffice (PDF -> image) : tableau de bord identique à l'écran sur les 3 pages, aucune carte recouverte, tableaux nommés lisibles ; thème sombre (2 pages relues) ; Planche + verre dépoli, Rail + Console, Rapport + Éditorial, Vedette + Fluide (1re page relue) 🌐
- [ ] Ouverture dans un **vrai Excel** (liens `HYPERLINK`, tableaux, ancres `twoCell`), vrai Grist, vrai GFS, Firefox/Safari ⬜ **[NON TESTABLE ICI]**

### Alpha : export Excel grisé, PDF et PPTX ouverts (19/11/2026 ; Node ; Playwright contre `dev-tests/harness.html`)

> **Remplacé le 10/12/2026 par l'entrée « Bêta : export Excel rouvert » ci-dessus** : le bouton, le drapeau et la mention décrits ici n'existent plus.

- [x] `index.html` : `#export-excel` est `disabled` + `aria-disabled="true"` et porte `<span class="menu-item-soon" data-i18n="export.soon">` ; `#export-pdf` et `#export-pptx` n'ont ni l'un ni l'autre ; les trois gardent leur libellé et `data-close-popover` ✅ (Node, bloc « Exports » de `test-data.js`)
- [x] `export.soon` : « bientôt disponible » / « coming soon » ; `.menu-item-soon` défini dans `css/style.css` ✅
- [x] `EXCEL_EXPORT_AVAILABLE = false` ; `setTableDependentControlsEnabled` ne rouvre pas Excel mais rouvre PDF/PPTX ; l'écouteur Excel sort d'abord si le drapeau est faux, et le code de l'export (`exportDashboardToExcel`) y est toujours ✅ (Node, lu dans les sources)
- [x] Aucun `EXPORTS_AVAILABLE` nulle part (le drapeau des trois exports a disparu) ✅
- [x] **Navigateur** (harnais, fr puis en) : après connexion d'une table, Excel grisé avec la mention, PDF et PPTX ouverts, un clic sur Excel n'appelle pas l'export, 0 erreur de page, capture du menu relue ✅ 🌐
- [ ] Menu Exporter dans le vrai Grist / le vrai GFS ⬜ **[NON TESTABLE ICI]**
- **Pour la bêta** : remettre le drapeau à `true`, retirer `disabled aria-disabled` + la mention, et retourner l'assertion du bloc « Exports » ; rouvrir le classeur dans un vrai Excel.

### Bêta : export Excel rouvert (10/12/2026 ; Node ; Playwright contre le vrai `index.html`, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`)

- [x] `index.html` et `harness.html` : `#export-excel`, `#export-pdf` et `#export-pptx` sont ouverts (ni `disabled`, ni `aria-disabled`, ni mention), gardent leur libellé et `data-close-popover` ✅ (Node, bloc « Exports » de `test-data.js`)
- [x] Plus de `EXCEL_EXPORT_AVAILABLE` ni de `EXPORTS_AVAILABLE`, ni de clé `export.soon`, ni de style `.menu-item-soon` ; `setTableDependentControlsEnabled` ouvre les trois ✅
- [x] **Navigateur** (`excelScenario`) : un vrai clic sur Exporter > Excel, `dashboard-bi.xlsx` téléchargé (page directe ET cadre isolé), relu avec le vrai ExcelJS : 4 feuilles (deux onglets), une image PNG par tuile (4 + 1, plus de 2 000 octets), 4 tableaux `T01_…`, liens `HYPERLINK`, 0 erreur de console, 0 requête hors site 🌐 ; **vu échouer** avec le bouton regrisé ✅
- [x] Classeur ouvert dans LibreOffice (`soffice --headless --convert-to pdf`, pages relues à l'œil) : cartes côte à côte comme à l'écran, données en tableaux ✅ **[à la main, 10/12/2026]**
- [ ] Ouverture dans un **vrai Excel**, téléchargement depuis un vrai Grist et le vrai GFS ⬜ **[NON TESTABLE ICI]**

### `js/snapshot.js` + `js/pdf-writer.js` + `js/pdf-export.js` + `js/pptx-export.js` + `js/charts.js` — exports PDF et PPTX (18/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js` préremplie avec la démo v3, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`)

- [x] `pageSizeFor` : largeur A4 paysage, hauteur au rapport, plafond de 14 400 pt, jamais NaN ✅ ; `rgbaToRgb`, `pdfTextString` (UTF-16BE) ✅
- [x] `buildPdf` : 2 pages, table des références exacte (chaque entrée sur son « N 0 obj », `startxref` sur « xref »), longueur de flux exacte, pixels décompressés = pixels d'origine, JPEG déclaré DCT ✅ ; poppler (`pdfinfo`, `pdftoppm`) relit le fichier réel 🌐
- [x] `pickScale` (échelle réduite pour une page très haute, aire ≤ 30 Mpx), `cleanXmlText` (caractères interdits en XML, demi-couple de substitution) ✅
- [x] PPTX : adresse jsDelivr + SRI exacts, aucune trace de cdnjs/pdfmake ✅ ; `fitInSlide` (dans les marges, centré, rapport gardé, jamais > 3 x, jamais NaN) ✅ ; erreur de chargement distinguée des autres ✅
- [x] **La vraie PptxGenJS 4.0.1** (paquet npm, SRI vérifié) servie à la place de l'adresse du CDN : 11/12 diapositives (page + une par tuile), image centrée, relues par python-pptx et LibreOffice 🌐
- [x] Photographie de la page : 5 styles x 5 dispositions x 3 pages x clair/sombre sans erreur, écart moyen à l'écran de 3 à 6 sur 765 🌐 ; thème sombre, anglais, cadre isolé 🌐
- [x] **[BUG RÉEL n°55]** Aucune tuile photographiée avec « Calcul… » ni un KPI à « – » : `whenSettled` attend les instances ECharts (jauge comprise) ET les rendus en vol ✅ (câblage) 🌐 (pages `page_vue_ensemble` et `page_analyse`, captures de ~400 ms)
- [x] Boutons du menu Exporter : les trois ouverts, ni drapeau ni mention « bientôt disponible » ✅ ; vrais clics sur PDF et PPTX, téléchargement reçu, bouton rendu après l'export (`dataset.busy` levé) 🌐
- [ ] Safari et Firefox (`foreignObject`, `CompressionStream`) ⬜
- [ ] Chargement de PptxGenJS depuis jsDelivr et téléchargement depuis un vrai GFS ⬜ **[NON TESTABLE ICI]**
- **Piège de test** : servir la vraie bibliothèque par `context.route()` AVEC `access-control-allow-origin: *` (sinon l'empreinte SRI refuse la réponse) ; dans un cadre isolé, un serveur d'essai sans CORS fait échouer les tuiles DAX (à l'écran comme dans l'export).

### `js/table-graph.js` + `js/data.js:applyJoins` + `js/main-session.js` + `js/advice-join.js` — tables liées par une colonne Référence, plusieurs jointures (lot 1a de « Colonnes de toutes les tables », 26/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`)

- [x] Routes : un et deux sauts dans l'ordre des colonnes ; jamais `RefList:`, table absente du document, retour à la table de travail, cycle (`Pays.Capitale` -> `Clients`) ni 3e saut ; plafond de 40 ✅ (Node)
- [x] Alias : le nom de la table quand une seule route y mène, `Personnes (Livreur)` / `Personnes (Vendeur)` sinon ; une jointure posée garde son nom quand une 2e Référence apparaît ; alias pris = numérotés ✅
- [x] Colonnes virtuelles : ni `id`, `manualSort`, `gristHelper_*`, ni Référence, liste ou pièce jointe ; celles déjà dans les lignes ne reviennent pas ; choisir une colonne du 2e saut pose les DEUX jointures dans l'ordre ✅
- [x] Ajout (jamais deux fois la même, le réglage manuel équivalent compte, plafond de 12), retrait en cascade (`Clients` emporte `Pays`, un alias est un nom entier), usage (tuiles de toutes les pages, filtres croisés, filtres avancés, vues) ✅
- [x] Configuration hostile : `joins` qui n'est pas une liste, entrées `null`/nombres/textes, noms vides, trop longs, à caractères de contrôle, doublons, alias réservé, `__proto__`, champ en plus ✅ ; objets NEUFS rendus
- [x] `applyJoins` : 5 lignes -> 5 lignes, mêmes totaux, Référence vide ou orpheline = vide ; 2e saut ; table illisible sautée (et celle qui en dépend) sans retirer les autres ; table SANS ligne = ses colonnes, vides ✅
- [x] Configuration : `joins` absent d'un rapport sans jointure (clés identiques à celles d'avant), écrit puis relu, côte à côte avec `blend`, ancien format sans jointure ✅ ; `readLinkSchema` sans tables internes ni colonnes d'aide, échec = aucun schéma ✅
- [x] `advice-join` : une jointure vers une AUTRE table ou depuis une AUTRE colonne ne bloque plus ; la même colonne vers la même table n'est plus reproposée ; 12 jointures = `reason: 'full'` ✅
- [x] **24 versions fautives de `js/table-graph.js` vues sur 24** (liste suivie, cycle, 3 sauts, alias nu à deux routes, jointure existante ignorée, 2e saut sans sa colonne de départ, retrait sans dépendantes, alias en double, objet de la configuration gardé…) ✅
- [x] **Navigateur** (document où `Ventes.Client` = `Ref:Clients` et `Ventes.Vendeur` = `Ref:Personnes`) : deux cartes ; un VRAI clic sur « Relier Clients » = une jointure (mêmes lignes, `Clients.*`), réglage manuel intact, enregistrée avec le rapport (`"joins":[…]`), listée dans « Tables liées », focus dans le panneau ; un 2e clic ajoute Personnes sans défaire Clients ; rien reproposé à la réouverture ; retirer Clients refusé tant qu'une tuile la lit (la note le dit) ; retirer Personnes retire ses colonnes ✅ 🌐
- [ ] Un vrai Grist (types `Ref:Table` réels de `_grist_Tables_column`, document à beaucoup de tables) et le vrai GFS (le courtier peut refuser de lire `_grist_*`) ⬜ **[NON TESTABLE ICI]**

### `js/table-graph.js` (résumés) + `js/data.js:aggregateChildren` + `js/main-session.js:joinColumn` — le sens inverse d'une Référence (lot 4a, 10/12/2026)

- [x] `node dev-tests/test-child-summaries.js` : routes inverses (une table, elle-même, deux Références vers la même table, plafond de 40 sur 60 tables), mesures par type de colonne (texte, Référence, liste, pièce jointe, colonne du lien, `id` jamais proposés), alias, `planChoice`/`undoChoice`/`removeMeasure` (plafonds de 12 jointures et de 24 mesures), `sanitizeJoins` sur des entrées hostiles, `usageOf`.
- [x] `aggregateChildren`/`applyJoins` recomptés par une boucle indépendante pour chaque parent et chaque mesure : aucune ligne multipliée, aucune valeur comptée deux fois, clés vides et orphelines ignorées, chaînes/booléens/`NaN` jamais comptés, `SUM` = 0 et `AVERAGE`/`MIN`/`MAX` = `null` sans valeur, dates `MIN`/`MAX`, cumul avec une jointure vers l'avant dans les deux ordres, table enfant illisible ou colonne renommée = jointure sautée, `COUNT` sans colonne `*` à chercher.
- [x] Aller-retour de la configuration par le vrai `js/grist-api.js` et du store (`kind`, `measures` jamais perdus, même référence quand rien ne change).
- [x] **53 versions fautives vues sur 53** (32 de `js/table-graph.js`, 21 de `js/data.js`). Piège d'essai : `String.replace` ne remplace que la PREMIÈRE occurrence ; une version fautive doit citer un contexte unique (`have.has(id) || ids.has(id)` et `const merged = Object.assign({}, row);` existent en double).
- [x] 🌐 `dev-tests/test-browser.js` pas 13 (page directe ET cadre isolé, `TEST_BROWSER_ONLY=children`) : liste (intitulés `Clients | Ventes`, libellés « Montant (somme) » et « nombre de lignes » à relier, jamais un identifiant technique, jamais une colonne de texte, de Référence ni un numéro), VRAI choix au clavier = UNE jointure `children` AVANT l'événement `change`, six lignes pour six clients, somme de chaque client et total exacts, second résumé dans la même jointure, une vraie tuile, enregistrement avec le rapport, « Tables liées », retrait refusé puis accepté ; vu échouer avec une somme comptée deux fois (client 1 : 9 984 au lieu de 8 862) et avec l'identifiant affiché à la place du nom.
- [x] Pas de bug réel trouvé dans ce lot : les deux premiers échecs du scénario étaient des erreurs de l'essai (il croyait qu'une liste de mesures exclut le texte, et le formulaire propose « Comptage » par défaut).
- [ ] ⬜ Un vrai Grist (point 25 de `HYPOTHESES.md`).

### `js/table-graph.js` (listes) + `js/data-joins.js:aggregateListed`/`listedRowIds` + `js/main-session.js:joinColumn` — les listes de références (lot 4b, 10/12/2026)

- [x] `node dev-tests/test-list-summaries.js` : `refListTarget`, routes de listes (la table désignée doit exister ; plafond de 40), `childColumns` (routes inverses PUIS listes, alias `Produits (Options)` quand deux liens mènent à la même table, liste vers la table de travail), colonnes proposées de la table désignée (aucune colonne exclue : la colonne du même nom que la liste reste proposée), `planChoice`/`undoChoice`/`removeMeasure`/`measureIndex`, `sanitizeJoins` sur des entrées hostiles (`list` sans `id` ou sans mesure écartée), `sameJoins` qui compare `kind`, `usageOf`, `removeJoin`.
- [x] `aggregateListed`/`applyJoins` recomptés par une boucle indépendante sur 16 commandes aux cellules anormales (liste vide ou `null`, identifiant orphelin, répété, chaîne, `NaN`, liste sans `'L'`, cellule qui n'est pas une liste) : une ligne du parent reste une ligne, un identifiant répété compté une fois, `SUM` 0 et `AVERAGE`/`MIN`/`MAX` `null` sans valeur ; la MÊME relation lue par les Références inverses et par la liste donne la même sortie (données tirées au hasard, graine fixe) ; cumul liste + avant + inverse dans les trois ordres ; table illisible, colonne renommée, `id` absent, mesure perdue, `COUNT` seul, table vide.
- [x] Aller-retour de la configuration par le vrai `js/grist-api.js` (`kind: 'list'` et `measures` jamais perdus) ; câblage lu dans les sources (`joins.pick.hintList`, `joins.pick.doneList`, `joins.viaList`) et clés fr/en sans variable orpheline.
- [x] **37 versions fautives vues sur 37** (23 de `js/table-graph.js`, 14 de `js/data.js`). Trois versions équivalentes dans la pratique ont été retirées (jointure ordinaire prise pour la liste posée, liste lue par `id` en texte, résumé de liste pris pour une étape vers l'avant : ce dernier cas est remplacé par une vérification directe `findJoin(...) === null`).
- [x] 🌐 `dev-tests/test-browser.js` pas 14 (page directe ET cadre isolé, `TEST_BROWSER_ONLY=lists`) : intitulés `Commandes | Produits`, libellés « nombre de lignes » et « Prix (somme) » à relier (infobulle `joins.pick.hintList`), moyenne / minimum / maximum présents, VRAI choix au clavier = UNE jointure `list` AVANT l'événement `change`, cinq lignes pour cinq commandes (comptes 2, 1, 0, 2, 0 ; sommes 7, 5, 0, 42, 0 ; total 54), aucune autre colonne de `Produits` dans les lignes ; **vu échouer avec le dédoublonnage de `listedRowIds` retiré** (commande 4 : 44 au lieu de 42, total 56 au lieu de 54).
- [x] Pas de bug réel trouvé dans ce lot : les échecs rencontrés étaient des écarts de l'essai (une attente `aggregate.list` oubliée dans le lot 4a, `listedRowIds` non exporté pour l'essai) et un trou de couverture (la colonne de la table désignée portant le même nom que la liste n'était pas vérifiée : le cas a été ajouté).
- [ ] ⬜ Un vrai Grist (point 29 de `HYPOTHESES.md`).

### `js/advice-join.js` (comptage) + `js/main-suggest.js:renderJoin` — « Compter les lignes liées » (lot 4c, 10/12/2026)

- [x] `node dev-tests/test-advice-join-counts.js` : candidats (seulement `COUNT`, une par route, rien au plafond de 12 jointures, `opts.blend` compté, la table elle-même permise), portes aux valeurs limites (4/5 parents, 9/10 liens, 0,7/0,8 de couverture, nombre constant, jamais plus d'un), branche liste (identifiants répétés comptés une fois, orphelins ignorés), propositions (deux au plus, ordre, accord avec `applyJoins`), robustesse (entrées hostiles, phrases fr/en, 100 000 lignes), câblage lu dans les sources.
- [x] **21 versions fautives de `js/advice-join.js` et 21 du câblage vues sur 42.** Écarts d'essai corrigés en route, pas des défauts du produit : fixtures sous un seuil (9 liens au lieu de 10, 8 lignes enfants), couverture comptée sur des identifiants non dédoublonnés dans l'essai, entrées déjà modifiées par un appel précédent, un mutant qui tombait sur la 1re de DEUX occurrences.
- [x] 🌐 `dev-tests/test-browser.js` pas 15 (page directe ET cadre isolé, `TEST_BROWSER_ONLY=counts`) : deux cartes (Commandes de 0 à 4, liste Favoris de 0 à 4), `Retours` (toujours 2) jamais proposé, le bloc « Analyser par nom » reste masqué, nom accessible du bouton, un VRAI clic sur chacune pose une jointure `children` puis `list` avec leurs valeurs recomptées dans l'essai (dix lignes, jamais une par commande), la phrase de confirmation prend la place de la carte, le focus reste dans le panneau, enregistré avec le rapport, rien reproposé à la réouverture, la croix de « Tables liées » rend la proposition ; **vu échouer avec la porte `flat` retirée (`Retours` proposé), la confirmation jamais posée et le bloc non masqué à la fermeture**.
- [x] Pas de bug réel trouvé dans ce lot.
- [ ] ⬜ Un vrai Grist (point 31 de `HYPOTHESES.md`).

### `js/data-cards.js` + `js/data-export.js` + `js/charts-cards.js` + `js/main-form.js` — objectifs et cibles, lot 1 : agrégation, sens, écart (10/12/2026)

- [x] `node dev-tests/test-targets.js` : `targetProgress` des deux sens aux bornes exactes (90, 60 ; 100, 110 ; seuils donnés), `fill` plafonné, objectif nul/négatif/absent = `null`, `targetGap`/`signedGap` (côtés, 6 décimales sans bruit de flottant, cellule vide sans objectif exploitable), `progressRows` avec `side`/`gap`, `targetAggOf`/`targetDirOf` (liste fermée, valeur à venir gardée à la relecture et lue avec le défaut, `count` refusé) ✅ (Node)
- [x] Un objectif recopié sur chaque ligne : Somme = cible multipliée par le nombre de lignes, Max et Moyenne = la cible ; sans `targetAgg` l'agrégat est celui de la mesure (comportement d'avant) ✅
- [x] Export : colonne « Écart à l'objectif » signée pour la Progression et la carte KPI (avec objectif saisi ET colonne d'objectifs agrégée par `targetAggOf`) ; sans objectif aucune colonne de plus ✅
- [x] Phrases `chart.gap.<sens>.<côté>` et `chart.progress.legendMax`, fr et en, sans variable orpheline ✅
- [x] Câblage lu dans les sources : champs `#tile-target-agg` / `#tile-target-dir`, libellés « jusqu'à », `readTileForm` (écrit seulement ce qui diffère du défaut, seuils comparés aux défauts DU SENS, refus `thresholdsMax`), `fillEditForm`, réinitialisation du panneau, `renderKpi`/`renderProgress`, style `.goal-gap`, champs connus de `js/graphique/formes.js` et `champs.js` ✅
- [x] **34 versions fautives vues sur 34** (19 du calcul et de l'export, 16 des sources — dont une agrégation ignorée, `count` accepté, niveaux non inversés, borne de la limite exclue, côtés de l'écart inversés, signe exporté inversé, seuils d'un sens écrits pour l'autre). Piège d'essai : depuis la coupe de `js/data.js` en fichiers frères, un texte fautif doit être cherché dans CHACUN (`loadData(fichier, transformation)` recharge tous les frères à chaque essai, sinon `require` rend le texte fautif d'un essai précédent)
- [x] 🌐 `dev-tests/test-browser.js` (`TEST_BROWSER_ONLY=targets`, page directe ET cadre isolé) : Progression « Ventes par région » à cible recopiée (Somme puis Max), « ne pas dépasser » (niveaux, légende, infobulles), seuils qui suivent le sens sans écraser ceux modifiés, refus de seuils incohérents, « Modifier » qui relit les champs, ligne d'écart de la carte KPI sans débordement dans les cinq dispositions ; **vu échouer** sans `line-height: 1.05` (18, 22 et 10 px de débordement) et avec `targetAggOf` qui ignorait le choix
- [x] **[BUG RÉEL, trouvé par l'essai Chromium avant la livraison]** la ligne d'écart ajoutée à la carte KPI faisait déborder la tuile de 10 à 22 px sous Rapport, Planche et Vedette : le chiffre phare (56 px) gardait l'interligne normal (84 px) ; corrigé par `line-height: 1.05`, mesuré dans les cinq dispositions (Rail : 3 px de marge au plus serré)
- [ ] ⬜ Un vrai Grist (point 32 de `HYPOTHESES.md`).

### `js/data-cards.js` + `js/data-export.js` + `js/charts-targets.js` + `js/main-fields.js` + `js/main-form.js` — objectifs et cibles, lot 2 : un trait par catégorie, barres colorées (10/12/2026)

- [x] `node dev-tests/test-targets-bars.js` : `refLineKind` (`'column'` seulement avec une colonne choisie, jamais pour un type qui n'a pas de repère), `supportsTargetColor`/`targetColorOn` (barres brutes à série unique, valeur fixe ou colonne, jamais la moyenne, 100 % ni petits multiples), `targetMarkRows` (objectif vide, nul, négatif ou non fini = pas d'objectif ; niveaux aux bornes exactes des deux sens ; pourcentage et écart) ✅
- [x] Dessin de `js/charts-targets.js` joué dans un `vm` sur des options fabriquées : un trait par barre (vertical en horizontal), escalier pointillé sur une courbe avec trou `null`, couleurs de niveau des jetons d'état, barre sans objectif intacte, infobulle (nom ÉCHAPPÉ, réel / objectif / %), légende « Objectif » seule pour une série unique, grille avec de la place, opacité 0,3 des catégories estompées gardée sur barres ET traits, plusieurs séries = traits seulement, `computeTargetGroups` agrège avec `targetAggOf` ✅
- [x] Export Excel : Objectif, % de l'objectif et Écart signé pour une série, colonne « Objectif » en plusieurs séries, rien sans objectif tracé, la moyenne et la valeur fixe jamais exportées ✅
- [x] Câblage lu dans les sources (`index.html` + harnais régénéré, `charts-targets.js` chargé avant `charts.js`, champs déplacés dans `#tile-target-slot`, `readTileForm` : `colorByTarget` seulement pour des barres brutes sans série, `targetColumn` seulement avec `refLine: 'column'`, validation `refColumnRequired`/`targetPositive`, `fillEditForm`), clés fr/en sans variable orpheline, module graphique (`refLine` 3 valeurs, `colorByTarget` hors panneau), configuration d'avant ce lot identique octet pour octet ✅
- [x] **45 versions fautives vues sur 45** (du calcul, du dessin et des sources — dont : objectif vide pris pour 0, niveaux inversés, estompage perdu, agrégation ignorée, infobulle non échappée, couleur en plusieurs séries, légende absente, trait non vertical en horizontal). Piège d'essai : une version fautive « garde redondante » (barres colorées avec plusieurs séries) était ÉQUIVALENTE parce que `targetColorOn` est déjà faux en multi-séries : retirée plutôt que laissée passer.
- [x] 🌐 `dev-tests/test-browser.js` (`TEST_BROWSER_ONLY=targetbars`, page directe ET cadre isolé) : vrai clic sur « Ajouter » (tuile avec `refLine: 'column'`, `targetAgg: 'max'`, `colorByTarget`, aucun seuil écrit), couleurs lues dans l'option, infobulle, **pixel sombre au point (catégorie, cible)** de l'image du graphique (barres verticales puis horizontales), cible sommée 9 x sans `targetAgg`, axe des valeurs étendu jusqu'à une cible 9 x au-dessus, VRAI clic sur une barre (traits et barres estompés, la tuile voisine lit la cible des lignes filtrées), courbe, « Modifier » (et une tuile d'avant ce lot) ✅ ; vu échouer avec le trait de largeur 0, les niveaux inversés, l'estompage retiré et `targetAgg` ignoré.
- [x] **Pièges d'essai Chromium** : `getOption()` rend les données d'une série `custom` en tableaux `[rang, cible, opacité]` mais celles d'une courbe en objets `{value, itemStyle}` ; l'infobulle d'ECharts se lit dans le texte de `.tile-chart` après `dispatchAction({ type: 'showTip' })` ; un clic réel sur une barre vise `convertToPixel(['Sud', valeur / 2])` (une valeur proche de 0 tombe sous l'axe) ; `visible('tile-good-pct-label')` lit `hidden` du LABEL, jamais de son champ (`#tile-thresholds-field`).
- [ ] ⬜ Un vrai Grist, le thème sombre réel et un vrai Excel (point 33 de `HYPOTHESES.md`).

### `js/data-cards.js` + `js/data-export.js` + `js/format.js` + `js/charts-cards.js` + `js/charts-targets.js` + `js/charts-extra.js` + `js/advice-tile.js` + `js/main-form.js` — objectifs et cibles, lot 3 : jauge avec objectif, seuil d'histogramme (10/12/2026)

- [x] `node dev-tests/test-targets-gauge.js` : `gaugeGoal` (niveau et pourcentage de la carte pour les deux sens et les seuils de la tuile ; place sur le cadran aux bornes exactes, hors échelle, échelle à l'envers ou de largeur nulle jamais 0 / 0 ; objectif en texte numérique ou `BigInt` rendu en nombre ; nul, négatif, `NaN`, infini ou absent = aucun repère ; valeur absente = rien à comparer) ✅
- [x] `histogramThresholdOf` : un VRAI nombre seulement (texte, `NaN`, infini, liste, booléen, `null` = rien), bornes basse et haute acceptées, hors classes = rien, classes qui ne commencent pas à 0 (la place se compte depuis la borne basse), un autre type de tuile, classes absentes ou vides, une classe de largeur nulle ✅
- [x] `gaugeLayout(…, goalRoom)` : sans place (absente, nulle, négative, `NaN`) exactement la mise en page d'avant ; avec `GAUGE_GOAL_ROOM` la place sous le cadran grandit de 18 px, l'arc ne grandit jamais, la phrase tient dans la hauteur ✅
- [x] Dessin joué dans un `vm` : `gaugeGoalGraphic` (halo 6 px puis trait 3 px, angle pour cinq places, trait de sous l'arc à 2 px au-delà, rien de tracé sans place mais la phrase reste, phrase entière / courte selon la place, police entre 9 et 13 px, fr et en, objectif au format de la colonne) ; `addHistogramThreshold` (second axe `value` masqué aux bornes des classes, série vide sur `xAxisIndex: 1`, trait pointillé de la couleur d'état, libellé aligné selon la place, `grid.top` d'au moins 28 sans réduire une marge plus haute, le reste de la grille gardé, option intacte dans onze cas sans seuil exploitable) ✅
- [x] Conseils (`advice.histogram.thresholdOutside`, `advice.gauge.targetOutside` : objectif nul ou négatif jamais signalé, colonne d'objectifs agrégée par `targetAggOf`), export Excel de la jauge (Objectif / % / Écart, sans objectif exactement l'export d'avant), câblage lu dans les sources (champ `#tile-threshold` masqué par défaut, `readTileForm`, `fillEditForm`, rendu, module graphique : `threshold` connu et gardé à l'ouverture), clés fr/en, configuration d'avant ce lot identique octet pour octet ✅
- [x] **69 versions fautives vues sur 69.** Pièges d'essai : une version fautive faite par `String.replace` ne touche que la 1re occurrence — `option.grid = { ...grid, top:` et `stroke: th.text, lineWidth: 3,` existent aussi au lot 2 et la faute tombait sur le mauvais code ; l'essai exige maintenant un texte UNIQUE ; `hi !== lo` n'est pas la faute de `hi > lo` quand les deux sont égaux (faute équivalente : il faut `hi >= lo`) ; `finiteNumber(true)` vaut 1 (comportement du lot 1, gardé : un objectif n'est jamais un booléen dans la configuration).
- [x] 🌐 `dev-tests/test-browser.js` (`TEST_BROWSER_ONLY=gaugehist`, page directe ET cadre isolé) : champs du formulaire d'une jauge (objectif, colonne, agrégation, sens, seuils visibles ; « Seuil » masqué), vrai clic sur « Ajouter » (tuile sans clé superflue), arc coloré par niveau (55 % rouge, 75 % orange, 95 % vert ; « ne pas dépasser » : 55 % vert, 105 % orange, 130 % rouge), angle du repère lu dans l'option et pixel sombre au milieu du trait dans l'image, phrase « … % de l'objectif (…) » dans la tuile de 224 px, objectif hors échelle (aucun trait, conseil), colonne d'objectifs Max qui suit un filtre, tuile agrandie, « Modifier », export Excel de la jauge ; histogramme : champ « Seuil », « Modifier » puis vrai clic, deux axes, trait pointillé « Seuil … », **trait pile sur la frontière de deux classes** (axe masqué contre la mise en page des barres), pixels rouges le long du trait, vrai clic sur une barre = filtre `range` posé et seuil gardé, seuil hors classes ou texte = pas de trait + conseil ✅
- [x] **Pièges d'essai Chromium** : le formulaire écrit toujours `gaugeMin`/`gaugeMax` (0 et 100) — un essai qui veut voir le repère remplit `#tile-gauge-max` ; une phrase écrite sous la valeur se lit dans le TEXTE de `.tile-chart` (texte `graphic` d'ECharts), pas dans le DOM de la tuile ; le premier passage a échoué parce que la phrase était coupée à la version courte (la place de la phrase était celle de la valeur, pas de la tuile) : bug réel n°72 ci-dessous.
- [ ] ⬜ Un vrai Grist, le thème sombre réel et un vrai Excel (point 34 de `HYPOTHESES.md`).

### `js/combobox.js` (options-objets, `group`, `pending`, `prepare`) + `js/table-graph.js:groupColumns` + `js/main-fields.js:columnOptions` + `js/main-session.js:ensureColumnJoined` — colonnes des tables liées dans les listes de choix (lot 1b de « Colonnes de toutes les tables », 26/11/2026 ; Node avec faux DOM ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`)

- [x] Une liste de chaînes (ou d'objets sans groupe) donne EXACTEMENT le balisage d'avant : pas d'intitulé, pas de retrait, 50 options au plus, option « (aucun) » en tête ✅ (Node)
- [x] Avec des groupes : un intitulé par groupe (jamais répété, `role="presentation"`, ni valeur ni option), la colonne seule dessous, nom accessible et infobulle = la valeur entière ; la navigation au clavier saute les intitulés (flèche bas x3 = la 3e OPTION) ; jusqu'à 200 options ✅
- [x] Recherche : par valeur, par libellé (surlignage) ET par intitulé — « ventes » montre les colonnes de la table de travail dont la valeur ne porte pas le nom de la table ; un groupe sans résultat n'a pas d'intitulé ; aucune correspondance = liste fermée ✅
- [x] Mode strict : une valeur d'option groupée reste valide au `blur` et au rechargement des options ; une valeur qui n'existe plus = la 1re option ✅
- [x] `prepare` : une option « en attente » écrit la valeur et émet `change` APRÈS la préparation (champ `aria-busy`, liste fermée) ; `false`, erreur (console) ou exception immédiate = valeur d'avant, aucun `change`, y compris après un `blur` pendant l'attente ; un choix plus récent l'emporte sur une préparation en retard ; une colonne déjà dans les lignes n'appelle jamais `prepare` ✅
- [x] `groupColumns` / `kindOfType` (dans `test-table-graph.js`) : une seule section = la liste d'avant ; ordre table de travail, tables jointes, tables à relier ; préfixe le plus long gagne (`Clients (Client).Ville`) ; `Int`/`Numeric` = nombre, `Date`/`DateTime` = date ✅
- [x] Câblage lu dans les sources : `prepare` sur les champs du formulaire, les niveaux de drill-down et les axes du radar ; `columnOptions` partout où une liste de colonnes est remplie (jamais la liste brute) ; les listes de nombres filtrées par type ; `ensureColumnJoined` AJOUTE les jointures (jamais ne remplace), plafond de 12 dit, retrait des jointures posées pour ce choix quand la colonne n'arrive pas, phrase de confirmation, retirée à l'ouverture et à la fermeture du panneau ; clés fr/en résolues sans variable orpheline ✅
- [x] **17 versions fautives de `js/combobox.js` vues sur 17** (préparation ignorée, `change` avant la fin, refus ou erreur sans retour du champ, préparation en retard qui écrit, intitulé absent / répété / compté comme option / non cherchable, 50 options au lieu de 200, validité cherchée dans les options brutes, champ resté « occupé », valeur entière écrite sous l'intitulé, colonne à relier non marquée, nom accessible absent, retrait sur une liste simple) ✅ — deux d'entre elles n'étaient pas vues au premier essai (recherche par intitulé quand la valeur porte déjà le nom de la table ; options-objets sans groupe) : les cas ont été ajoutés
- [x] **Navigateur** (document où `Ventes.Client` = `Ref:Clients` déjà jointe et `Ventes.Vendeur` = `Ref:Personnes` à relier) : la liste s'ouvre au clic, intitulés `Ventes | Clients | Personnes`, `Clients.Ville` sans repère, `Personnes.Equipe` avec, aucun `id`/`manualSort` proposé ; table illisible = Entrée sur `personnes.prenom` n'émet aucun `change`, le champ revient, plus « occupé », jointure retirée, phrase absente, échec dit dans une fenêtre ; table lisible = Entrée sur `personnes.eq` émet UN `change` avec la jointure déjà posée (2 jointures, `Personnes.Equipe` dans les lignes), phrase affichée, graphique dessiné par `Personnes.Equipe` (Alpha, Beta, Gamma) ✅ — deux fautes volontaires (`prepare` contourné ; retrait de la jointure supprimé) vues échouer puis retirées
- [ ] Un vrai Grist (types `Ref:Table` réels, document à beaucoup de tables, lecture d'une grosse table jointe au moment du choix), le vrai GFS (le courtier peut refuser de lire `_grist_*`) et un lecteur d'écran sur la liste rangée ⬜ **[NON TESTABLE ICI]**

### `js/main-filters.js` + `js/main-fields.js` + `js/main-form.js` + `js/main-session.js:joinColumn` — colonnes des tables liées dans le menu Filtre, « Que faire avec cette colonne ? » et la table plate (lot 1c de « Colonnes de toutes les tables », 26/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`, chaque sous-pas depuis une page neuve)

- [x] Menu Filtre : liste rangée par table (`Ventes | Clients | Personnes`), colonne à relier marquée (`data-pending`, genre d'après son type Grist, nom accessible « relie la table… », infobulle), aucun `id`/`manualSort`, recherche par colonne ET par table (« personnes » = sa table seule) ✅ (Chromium)
- [x] Menu Filtre, table illisible : un VRAI clic ne passe pas à l'étape 2, la jointure posée pour ce choix est retirée, la phrase n'est pas affichée, plus rien « occupé », l'échec est dit ✅
- [x] Menu Filtre, table lisible : jointure posée AVANT l'étape 2, colonne du réglage = `Personnes.Equipe`, phrase qui nomme la table, valeurs cliquables `Alpha,Beta,Gamma`, un clic sur `Alpha` pose le filtre (les lignes retenues sont toutes `Alpha`, moins que le total), phrase retirée au menu rouvert ✅
- [x] « Que faire avec cette colonne ? » : les colonnes à relier sont dans la liste (intitulés), `clients.vil` + Entrée = jointure, phrase du rôle qui nomme `Clients.Ville`, 1 à 3 cartes, phrase « table reliée », « Ajouter » pose UNE tuile qui lit `Clients.Ville`, la jointure reste ✅
- [x] Table plate : une section par table liée (`Clients | Personnes`), cinq colonnes à relier dans l'ordre, jamais comptées comme colonnes de la liste (`readColumnsPicker` n'en lit aucune) ; table illisible = case décochée, rien joint ; **schéma qui ne connaît plus la table = case décochée par le gestionnaire seul** (aucune liste refaite) ; cocher `Clients.Ville` = colonne cochée à sa place, focus sur elle, phrase, jointure, tuile enregistrée qui affiche `Clients.Ville` et ses villes ✅
- [x] **Trois fautes volontaires vues échouer** : menu Filtre sans jointure, liste de « Que faire… » sans les colonnes à relier, case de la table plate gardée cochée après l'échec — cette dernière passait d'abord (une liste refaite par `applyBlend` décochait la case à sa place) : le cas « schéma sans la table » a été ajouté ✅
- [x] Câblage lu dans les sources (`dev-tests/test-linked-columns.js`) : `pickFilterColumn` par le clic ET Entrée, l'étape 2 seulement si la colonne est dans les lignes, un seul choix à la fois, phrase retirée à l'ouverture, `columnRows`, gestionnaire de `change` de la table plate, `#filter-link-note` (index.html et harnais), styles, clés fr/en ✅
- [ ] Un vrai Grist (types `Ref:Table` réels), le vrai GFS (le courtier peut refuser de lire `_grist_*`), un lecteur d'écran sur les intitulés de table ⬜ **[NON TESTABLE ICI]**

### `js/state.js` + `js/data.js:stateForTile` + `js/main-session.js:ensureTableRows` + `js/main-panel.js` (champ « Table ») — une visualisation garde sa table (lot 2 de « Colonnes de toutes les tables », 26/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`)

- [x] Store : `tile.table` jamais écrit pour la table de travail, `sanitizePages` retire un `table` mal formé (même référence quand rien ne change), `tableRows` sans prototype (`__proto__` ne pollue rien), filtres identifiés par colonne + table, `updateTile` qui change de table retire le drill-down et les filtres de la tuile ✅ (Node, `dev-tests/test-tile-tables.js`)
- [x] Vue d'une tuile : identique à l'état de départ quand rien ne change (même référence), lignes de SA table, filtres de SA table seulement, table en cours (aucune ligne, pas d'erreur) / illisible (aucune ligne) ✅ ; Détail et exports passent par `rowsForTile` ✅
- [x] **31 versions fautives vues** : filtres d'une tuile gardés après un changement de table, filtre sans table, `__proto__`, table interne ou `_grist_*` lue, état partagé entre tuiles, réponse périmée écrite… ✅
- [x] Formulaire : champ « Table » masqué sous deux tables et sur une note, trois tables sans aucune table interne, colonnes de l'autre table seules (pas d'intitulé de table), phrase qui nomme la table, `tile.table` écrit, badge, graphique `Lille,Lyon,Nantes` à 2 clients ✅ (Chromium, pas 11)
- [x] Filtres isolés par table : clic réel sur « Lyon » (filtre de `Clients`, ventes à 36 lignes, une autre tuile de Clients à 2 lignes, pastille `Clients ›`), clic réel sur « Nord » (les clients ne bougent pas), croix de la pastille `Clients` qui laisse le filtre des ventes ✅
- [x] Modifier une tuile : table, colonnes et agrégat repris ; revenir à la table de travail vide le champ `table` ✅ ; table illisible : badge ⚠, 0 ligne, 36 pour les ventes, aucun nouvel essai à un rendu de plus, message sous le champ « Table », envoi refusé ✅
- [x] **[BUG RÉEL]** Une erreur sur le champ « Table » FERMAIT le panneau (la liste du combobox s'ouvrait après une attente, l'Échap synthétique de `showFormErrors` arrivait trop tôt et le gestionnaire d'Échap du panneau le prenait) : trouvé par le scénario « table illisible » de Chromium, corrigé (liste ouverte tout de suite), figé par un essai de sources ✅
- [x] Menu Filtre, table du filtre (lot 2, suite, 26/11/2026) — Node (`test-tile-tables.js`, section 4 : 15 vérifications du câblage rejouées sur 15 versions fautives) + 🌐 Chromium (`test-browser.js` pas 12, page directe ET cadre isolé) : boutons de table masqués sous deux tables, aucune liste déroulante ; un VRAI clic sur « Clients » = ses colonnes seules (pas de jointure ni d'intitulé), phrase de la table, étape 2 « Clients › Ville », valeurs des villes de Clients ; filtre « contient Lyon » qui porte `table: 'Clients'`, ne retient pas de ligne de ventes (36 inchangées), retient 2 clients pour les deux visualisations de Clients, pastille « Clients › … » ; menu rouvert = table de travail ; table illisible = phrase « n'a pas pu être lue », aucune colonne, « aucune colonne ne correspond » masqué, réouverture sur la table de travail. Vu ÉCHOUER (5 constats) quand `filter.table` n'est plus écrit.
- [ ] Un vrai Grist (lecture d'une grosse table à la demande, droits de lecture par table), le vrai GFS (courtier), une ancienne version du widget qui rouvre le rapport ⬜ **[NON TESTABLE ICI]**

### `js/advice-tables.js` + `js/main-panel.js` (`suggestAcrossDocument`) + `js/main-session.js` (`suggestionTable`) — « Pour compléter » sur tout le document (lot 3A de « Colonnes de toutes les tables », 26/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`)

- [x] `pickTables` : tables lues par des tuiles d'abord, puis tables visées par une Référence, puis ordre du document ; jamais la table de travail, un doublon, une table inconnue, une entrée qui n'est pas un nom ; huit en tout ; une table lue par une tuile reste dans les huit ✅ (Node)
- [x] `tilesOf` : la table de travail lit les tuiles sans table ET celles qui la nomment, une autre table les siennes seulement ✅ (Node)
- [x] `completeTable` : la table de travail = `complete` à l'identique (`table: ''`, jamais de champ `table` dans la tuile) ; une autre table porte `table` et `tileData.table` ✅ (Node)
- [x] Types Grist propres à chaque table : une colonne `Client` d'une autre table n'est pas une Référence parce que celle de la table de travail l'est ; types illisibles = `{}`, jamais le registre de la table de travail ✅ (Node)
- [x] Une tuile d'une table ne masque rien dans une autre (mêmes noms de colonnes des deux côtés), dans les deux sens ✅ (Node)
- [x] Une table aux lignes inutilisables (`[null, 3]`) ne propose rien, dit `failed`, et ne retire rien aux autres ✅ (Node)
- [x] `merge` : files respectées, meilleure tête, à égalité la table de travail devant (quel que soit l'ordre des tables), malus d'un type déjà retenu ailleurs mais jamais dans la même table, deux propositions au plus d'une autre table (la table de travail non plafonnée), jamais sous `MIN_SCORE` (au seuil : gardée), limite, entrées intactes (gelées), entrées sans note ou hostiles écartées ✅ (Node)
- [x] Propriétés sur 80 documents (20 tables en table de travail x 3 autres tables x 4 tableaux de départ, dont un avec une tuile d'une autre table) : colonnes qui existent dans LA table de la proposition, aucune question déjà posée sur sa table, aucun doublon dans sa table, au plus deux propositions par autre table, file de chaque table respectée, une proposition de la table de travail est celle de `complete`, déterminisme ✅ (Node)
- [x] Extinction : à force d'ajouter la première proposition (avec sa table) la liste se vide (14 ajouts sur quatre tables) sans reposer une question ✅ (Node)
- [x] 29 versions fautives de `js/advice-tables.js` vues (tuiles sans table ignorées, toutes les tuiles passées à `complete`, registre de la table de travail prêté aux autres, table non nommée, tuile posée sans sa table, plafond par autre table absent, pas de seuil, pas de malus, malus dans la même table, file reclassée, entrées modifiées, une table qui lève retire tout…) ✅ (Node)
- [x] Câblage : une seule liste, autres tables regardées seulement si le rapport a des tuiles, 8 s par table, aperçu avec SES lignes, badge « Recommandé » jamais d'une autre table, « Que faire avec cette colonne ? » et « Ajouter une page entière » sur les seules tuiles de la table de travail, lecture silencieuse jamais dans le store, vidée au rechargement et au changement de table, textes fr/en ✅ (Node)
- [x] Chromium (pas « suggestions sur tout le document », page directe ET cadre isolé) : questions de la table de travail épuisées, 1 à 3 cartes d'`Activite` (table dite sous le titre, nom dans le bouton, aperçu dessiné, aucun badge « Recommandé »), la lecture n'entre pas dans le store, un VRAI clic sur « Ajouter » pose UNE tuile qui lit les 60 lignes d'`Activite` (UNE seule lecture en tout), badge de table, annonce, focus dans le panneau, la tuile posée n'est pas reproposée, fermeture ; table illisible = aucune carte de cette table, les propositions de `Ventes` restent, avertissement en console ✅ (Playwright ; vu échouer avec les autres tables jamais choisies et avec une lecture qui écrit dans le store)
- [ ] Dans un vrai Grist : le coût de plusieurs lectures à l'ouverture du panneau, une table non lisible par la personne, le courtier de GFS ⬜

### `js/welcome.js` + `js/main-panel.js` (`welcomeOtherTables`, `profileOtherTables`) — l'écran d'accueil sur tout le document (lot 3B de « Colonnes de toutes les tables », 26/11/2026 ; Node sous un faux DOM ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`)

- [x] Les suggestions de la table de travail se dessinent tout de suite (rangs, trois d'emblée, le reste replié, « Ajouter ces 3 »), la demande des autres tables part une fois avec l'état, la langue et un test de péremption ✅ (Node)
- [x] Les autres tables arrivent plus tard et s'ajoutent À LA SUITE : les cartes déjà dessinées sont les MÊMES nœuds, les rangs continuent, repliées, table dite (carte et bouton), aperçu avec SES lignes, « Ajouter ces N » inchangé ✅ (Node)
- [x] Un clic sur une carte d'une autre table = une tuile qui porte `table` (et c'est la tuile de CETTE carte) ; une carte de la table de travail = une tuile sans champ `table` ✅ (Node)
- [x] Mêmes lignes : rien ne se redemande ni ne se redessine ; autre langue : tout se refait ; autres lignes : la réponse d'avant est périmée et n'écrit rien ✅ (Node)
- [x] Une tuile posée (ou une table non connectée) rend la demande périmée ; l'accueil qui revient avec les mêmes lignes la refait ✅ (Node)
- [x] Table sans ligne : aucune demande ; échec, vide et `null` : cartes intactes, avertissement en console, pas de redemande à chaque rendu ✅ (Node)
- [x] Moins de trois suggestions (les autres tables remplissent le premier niveau, « Ajouter ces 3 » apparaît), trois suggestions (« Voir d'autres suggestions » naît de l'arrivée), aucune (le bloc se montre), sans rappel (comme avant) ✅ (Node)
- [x] 15 versions fautives de `js/welcome.js` vues (rangs repartant de zéro, réponse périmée écrite, accueil masqué qui n'annule pas, demande annulée jamais refaite, demande reçue redemandée, boutons qui ne suivent pas, table non dite, aperçu avec les lignes de la table de travail, cartes refaites, « Ajouter ces N » sur tout, table sans ligne qui demande, échec redemandé, autres tables devant, langue qui ne redemande rien…) ✅ (Node)
- [x] Chromium (« accueil sur tout le document », page directe ET cadre isolé) : 9 cartes de la table de travail identiques à `advice.suggestTiles`, 2 cartes d'`Activite` à la suite, repliées (invisibles avant « Voir d'autres suggestions »), table dite, nom dans le bouton, aperçu dessiné, lecture hors du store et unique (`window.__gristStubFetches`), un VRAI clic = une tuile qui lit les 60 lignes d'`Activite` avec son badge, accueil masqué ; table illisible = pas proposée, avertissement ✅ (🌐) — vu échouer avec le rappel de l'accueil non branché et avec des rangs qui repartent de zéro
- [x] **Contrôle du lot 3A** : son scénario compte désormais les lectures depuis le chargement (l'accueil lit déjà `Activite` au démarrage) et pose la table illisible AVANT le chargement ✅ (🌐)
- [ ] Dans un vrai Grist : le coût des lectures silencieuses d'un rapport vide, une table non lisible par la personne, le courtier de GFS ⬜

### `js/advice-column.js` (`opts.table`) + `js/main-panel.js` / `js/main-session.js` / `js/main-fields.js` / `js/combobox.js` (`keepEmpty`) — « Que faire avec cette colonne ? » choisit sa table (lot 3C de « Colonnes de toutes les tables », 26/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/harness.html`)

- [x] La table de travail garde ses propositions à l'identique (aucun champ `table`) ; une autre table rend des propositions qui portent `table` et `tileData.table` ✅ (Node)
- [x] Les types Grist de la table de travail ne sont jamais prêtés à une autre table (une colonne `Client` y est une Référence ; ailleurs ses valeurs en jugent) ; `columnInfo` absent = `{}` ✅ (Node)
- [x] Un `table` qui n'est pas un nom (objet, nombre, `__proto__`) est ignoré ; les tuiles passées ne sont pas modifiées ✅ (Node)
- [x] 7 versions fautives de `js/advice-column.js` vues ✅ (Node)
- [x] Câblage : boutons de table (masqués avec une seule table), lecture silencieuse (`suggestionTable`, 8 s), tuiles de la table choisie seulement (`adviceTables.tilesOf`), aperçu avec SES lignes, choix oublié à l'ouverture / à la fermeture / au changement de table de travail / au rechargement, `columnResultsAreFresh` qui compare la table, un dernier choix qui gagne, phrases fr/en ✅ (Node, **23 versions fautives vues**)
- [x] Combobox `keepEmpty` : un champ vide reste vide, la perte du focus ne lui rend pas la 1re option, un choix valide est gardé, un choix qui n'existe plus passe à la 1re option comme avant, sans `keepEmpty` rien ne change ✅ (Node, 18 versions fautives de `js/combobox.js` vues)
- [x] Chromium (page directe ET cadre isolé) : deux boutons (table de travail enfoncée), un VRAI clic sur « Activite » (champ et résultats vidés, phrase de la table, colonnes d'`Activite` seules, focus sur le bouton), « Region » lue par une tuile de `Ventes` mais pas dans `Activite`, `Equipe` choisie (frappe + Entrée), cartes qui disent leur table avec leur aperçu, aucune lecture dans le store avant l'ajout, un VRAI clic sur « Ajouter » = UNE tuile qui lit `Activite` (60 lignes, badge de table, UNE seule lecture en tout, annonce, focus dans le panneau), retour à `Ventes`, choix oublié à la réouverture, table illisible (phrase, aucune colonne, avertissement en console, aucune erreur) ✅ (🌐 ; vu échouer avec les tuiles de la table de travail comptées pour une autre table, le champ sans `keepEmpty` et le clic de bouton retiré)
- [ ] Dans un vrai Grist : le coût de la lecture d'une table choisie dans un document volumineux, une table non lisible par la personne, le courtier de GFS ⬜

### `js/widget-sections.js` + `js/state.js` (réglage de vue) + `js/grist-api.js` (`readViewDefault`, `writeViewDefault`) + `js/main.js` (Réglages › Ouverture de cette vue) — la page d'ouverture d'une vue de Grist (30/11/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts allow-downloads">`)
- ✅ Node (`dev-tests/test-view-default.js`, 422 vérifications, 41 versions fautives vues) : réglages purs de `state.js` ; poignée de main de `widget-sections.js` sur un faux document (autre vue et autre widget jamais écrits, aucun jeton, jeton étranger, pas d'écho, droits refusés, plus de 24 vues, cellule illisible intacte, retrait de jetons raté) ; `update` ; le vrai `grist-api.js` dans un `vm` ; câblage et textes fr/en.
- 🌐 Playwright (`dev-tests/test-browser.js`, scénarios « page d'ouverture d'une vue », `TEST_BROWSER_ONLY=opening` pour les rejouer seuls) : sans réglage ; `onEditOptions` ouvre les Réglages ; un VRAI clic enregistre dans la section de cette vue seule ; onglet marqué ; page rechargée ouverte sur le réglage malgré une mémoire de table, un rapport récent et une dernière page vue qui disent autre chose (premier envoi d'options retardé de 600 ms) ; ne vaut qu'à l'ouverture ; « Retirer » ; droits refusés (message, rien d'écrit) ; faux GFS (section masquée).
- ⬜ Non testable d'ici : un vrai Grist (écho de `onOptions` après une écriture directe dans `_grist_Views_section`, droit d'un éditeur non propriétaire, deux vues sur une même page, deux personnes à la fois) et le vrai GFS — voir `HYPOTHESES.md` point 21.
- Leçons : un essai qui attend une promesse jamais résolue fait QUITTER Node avec le code 0 en silence (montre + `setInterval`) ; le faux Grist doit retarder son premier envoi, sinon retirer l'attente des options ne fait échouer aucun essai ; le préremplissage d'une page rechargée reprend les sections lues à la page d'avant (le faux Grist ne garde rien).

### `js/grist-api.js` (`BI_Dashboard_Comments.ReportId`) + `js/main-session.js:commentReportId` + `js/comment-tags.js` + `js/main-dialogs.js` — chaque commentaire dit son rapport et peut taguer une personne (consignes GFS 031 et 032, 01/12/2026 ; Node ; Playwright)
- ✅ Node (`dev-tests/test-comments.js`, 13 fautes volontaires vues) : document d'avant / neuf / à jour contre un faux document STRICT (refuse une colonne inconnue), `AddColumn` refusé, numéros invalides jamais écrits, `reportRowId`, `commentReportId` (sauvegarde en attente d'abord, rapport vierge, trois origines du numéro), câblage et textes fr/en.
- ✅ Node (`dev-tests/test-comment-tags.js`, 42 fautes volontaires vues) : écrit / relu / affiché, `@` en début de mot, pose du tag, texte énorme, pureté du fichier, câblage de `js/main-dialogs.js`, ordre des scripts, textes, style.
- 🌐 Playwright (`dev-tests/test-browser.js`, scénario « commentaires : taguer une personne », `TEST_BROWSER_ONLY=comments` pour le rejouer seul) : vraie frappe du « @ », faux `GfsLink` (pour un GFS dont le kit n'a pas `choosePerson`), app seule et kit sans `choosePerson`, tag écrit et frappe qui continue, vrai clic sur « Ajouter », pastille (nom + adresse en infobulle), annulé / sans adresse / « a@ » / refus du kit, nom qui est du balisage ; vu échouer avec le déclencheur, la pastille et la garde du début de mot retirés.
- 🌐 Playwright, **avec le VRAI kit 0.32.0** (consigne GFS 032 ; scénario `gfsPersonScenario`, même `TEST_BROWSER_ONLY=comments`) face à `/__gfs.html`, un faux GFS qui répond au contexte (`role.proprietaire`) et à `choisirPersonne` et note chaque appel : lien hébergé avec `choosePerson` et le rôle lus, « @ » = un vrai appel `choisirPersonne({ titre })` sans autre argument, la réponse (avec ses champs en plus : titre, téléphone, annuaire, ligne) devient `@[Nom](adresse)` (le `]` du nom retiré, rien d'autre de la fiche écrit), vrai clic sur « Ajouter » et pastille, annulation (`null`), personne sans adresse (`email` vide : la vraie fenêtre du kit le dit, aucun tag), refus `GFS_REFUSE` (le « @ » reste, avertissement console), « a@ » n'ouvre rien, **deux « @ » pendant que la fenêtre de GFS est ouverte** (un appel, un tag : sans `personPickInFlight` le kit rend la même promesse aux deux et le tag est posé deux fois), l'app seule avec le même kit (`choosePerson` existe, lien non hébergé, « @ » reste). **Vu échouer** avec le kit d'avant (`d061fbf`, 12 constats) et avec la garde `personPickInFlight` retirée.
- 🌐 Playwright, fenêtre de mise à jour des noms dans GFS (`namesScenario`, modes `hostedOwner` / `hostedGuest`, `TEST_BROWSER_ONLY=names`) : le faux GFS dit `role.proprietaire` vrai -> le widget le lit dans `context().role`, la fenêtre s'ouvre, renomme en un lot, « Terminé », le rapport s'ouvre sous les noms anglais, **aucun appel `/webhooks`** ; faux -> aucune fenêtre, anciens noms, aucun appel. Vu échouer avec le kit `d061fbf` (le rôle n'y est pas gardé : « absent »). La remarque `focus-without-user-activation` (Chromium refuse la prise de focus automatique de la fenêtre du kit dans un cadre d'une autre origine) y est une REMARQUE, jamais une erreur de plus, et seulement quand la fenêtre doit s'ouvrir ; elle ne masque plus l'échec préexistant du scénario « propriétaire (cadre isolé) ».
- ⬜ Non testable d'ici : un vrai Grist (`AddColumn` sur un document rempli, droits d'un éditeur), le vrai GFS (l'annuaire et sa fenêtre « Choisir une personne », la valeur de `role.proprietaire` pour un propriétaire, la cloche qui relit `@[Nom](adresse)`) — voir `HYPOTHESES.md` point 22.
- Leçons : le faux Grist du harnais crée en silence une colonne inconnue, donc ne voit pas qu'un `AddRecord` portant `ReportId` serait refusé par le vrai : un faux document strict est écrit dans l'essai ; un outil d'écriture de fichiers peut transformer `\u2028` en caractère littéral qui casse une expression régulière : relire avec `od -c` ; l'échec « mise à jour des noms, propriétaire (cadre isolé) » (« Permissions policy violation: focus-without-user-activation ») était PRÉEXISTANT sur `main` dans les sessions cloud, mesuré sur un `origin/main` intact : il est désormais une remarque dans les modes où la fenêtre s'ouvre (consigne 032) ; un faux GFS qui ne RÉPOND pas (`/__host.html`) retient l'app 5 secondes et ne peut pas porter `role` : pour tout ce qui lit le contexte, utiliser `/__gfs.html`.

### `js/grist-api.js` (`loadConfig`, `loadConfigById`, `saveConfig`, `probeConfigTable`) — la table de configuration ne naît qu'au premier geste (consigne GFS 033, 01/12/2026 ; Node ; Playwright contre le vrai `index.html` + `dev-tests/grist-stub.js`, page directe ET `<iframe sandbox="allow-scripts">`)
- ✅ Node (`dev-tests/test-config-birth.js`, 12 scénarios, 11 fautes volontaires vues, vu échouer sur le `js/grist-api.js` d'avant) contre un faux document STRICT écrit dans l'essai (note chaque action, chaque lecture et chaque liste de tables ; `AddTable` suffixe un nom pris comme Grist ; lire une table absente lève) : lire (`loadConfig`, `loadConfigById`, `latestReportTableId`, lecture du schéma) n'écrit RIEN et ne crée pas la table ; le premier `saveConfig` la crée UNE fois (plusieurs lectures puis des enregistrements simultanés = une seule naissance) ; la garde contre la course avec `grist.ready()` est gardée pour la lecture (faux négatifs `raceCalls` 2 et 3 : le rapport enregistré est quand même lu) ; lecture et premier enregistrement simultanés partagent UN contrôle ; une table née entre la lecture et le premier enregistrement n'est pas recréée ; une table née entre deux lectures est vue ; lecture seule = aucune tentative d'écriture ; `afterNamesUpdate` remet le contrôle à zéro ; une table de configuration existante, vide ou aux colonnes d'avant la 007, n'a jamais de LIGNE écrite par une lecture (les `AddColumn` d'une table existante restent faits, documentés) ; câblage lu dans les sources (un seul `AddTable`, `loadConfig`/`loadConfigById`/`latestReportTableId` n'appellent pas `ensureConfigTableExists(`, un seul appelant de `saveConfig` dans `js/main*.js`, `openBlankReport` n'écrit ni ne lit).
- 🌐 Playwright (`dev-tests/test-browser.js`, scénario « table de configuration née au premier geste », `TEST_BROWSER_ONLY=birth` pour le rejouer seul, jamais pour fusionner) : un document qui n'a que `Ventes`, le tableau de bord posé (1 onglet, 0 tuile) ; après 2,5 s puis après un rechargement : aucune table `BI_Dashboard_Config`, aucune écriture sur elle ; UN VRAI geste (Réglages › style « Éditorial ») : au bout de 7,5 s au plus exactement un `AddTable BI_Dashboard_Config`, une ligne pour `Ventes` portant `"style":"editorial"`, les six colonnes anglaises. **Vu échouer** (5 constats) avec le `js/grist-api.js` d'avant dans les deux modes.
- ⬜ Non testable d'ici : le vrai GFS (`run-bi` de GFS : la table n'existe pas avant le premier geste), un vrai Grist (durée réelle de la garde de ~9,3 s sur un document sans table de configuration), une table de configuration née d'une session d'avant cette version.
- Leçons : (1) **mesurer l'ancien code avant de le corriger** : sur `0d39c4b` comme sur `8bf7cd8` la table naissait à l'ouverture dans le faux Grist (après la garde de ~9,3 s) ; la différence que GFS a vue n'a pas d'explication certaine ici, elle est dite telle quelle dans `GFS-ETAT.md`. (2) Un essai qui attendait la création par `loadConfig` (`test-internal-pages.js`) a dû écrire par `saveConfig` : ce n'est pas une régression, c'est l'effet voulu. (3) Une faute volontaire qu'aucun scénario de comportement ne distingue (la lecture du schéma qui reprend un contrôle gardé) se voit dans le câblage lu des sources : la boucle des fautes rejoue aussi `wiring(source modifiée)`. (4) Chaque scénario Chromium « birth » coûte ~25 s (la garde de ~9,3 s s'applique à chaque ouverture d'un document sans la table) : c'est aussi le coût réel que paie une personne qui regarde sans rien faire.

### `js/` coupé en fichiers de moins de 600 lignes de code — lot 3 de la bêta, A-TAILLE-01 (10/12/2026 ; Node ; Chromium contre le vrai `index.html`)
- ✅ Node (`dev-tests/test-file-split.js`, 10 fautes volontaires vues sur 10) : aucun fichier de `js/` (hors `js/vendor/`) au-dessus de 600 lignes de code, avec le comptage de l'outil `gwaudit` (le compteur est lui-même vérifié : 600 lignes passent, 601 non) ; chaque famille lue bout à bout par les essais (`readApi`, `readMain`, `readCharts`, `readI18n`, `readPanel`) est dans l'ordre exact de `index.html` ET `dev-tests/harness.html` ; le pont vers Grist en trois fichiers expose les 36 noms d'avant la coupure et chaque voisin refuse de se charger sans le cœur ; chaque liaison tardive `const f = (...args) => parts.f(...args)` vise un nom que l'un des fichiers dépose, aucun nom n'est déposé deux fois.
- ✅ Node (`dev-tests/test-data.js`) : `js/data.js` en cinq fichiers (`data`, `data-tiles`, `data-cards`, `data-export`, `data-joins`) : mêmes clés sous Node et sous `vm`, chacun sous 600 lignes de code, `applyJoins` avec une jointure `children` donne le même résultat dans les deux mondes (`[[2,15],[1,7],[0,0]]`) ; chaque clé i18n n'est que dans un fichier, fr ET en côte à côte. (Que le dictionnaire réuni soit identique à celui de `main`, clé par clé et langue par langue, a été vérifié à la main au moment de la fusion : 0 écart ; ce n'est pas un essai du dépôt.)
- ✅ Node (`dev-tests/test-child-summaries.js`) : ses 21 versions fautives de `data` sont maintenant appliquées à `js/data-joins.js` (`loadData(transform)` échange le fichier dans `require.cache` pendant le chargement de `data.js`) : vues sur 21.
- 🌐 Comparaison à `main` (script jetable, pas committé : sert chaque dépôt en HTTP avec CORS, charge `dev-tests/harness.html` avec une table fixe de 3 000 lignes, dessine 33 définitions de tuile par `GristBI.buildTileElement` + `GristBI.charts.renderTile`, compare les PNG d'ECharts (`getDataURL`) et le balisage normalisé) : page directe et `<iframe sandbox="allow-scripts allow-downloads">`, avec et sans DuckDB (`setDuckDbThreshold(5000)`) : 33/33 identiques dans les quatre modes. **Piège de l'outil de comparaison** : le balisage d'ECharts porte des identifiants propres à chaque instance (`_echarts_instance_="ec_…"`, `zr_<n>`), à normaliser, sinon chaque tuile paraît différente alors que les images sont identiques ; le nuage de mots n'est pas une instance ECharts (`getZr` absent).
- 🌐 Playwright (`sh dev-tests/run-all.sh`, y compris `test-browser.js` contre le vrai `index.html` avec sa politique de sécurité) : sortie 0.
- ⬜ Non testable d'ici : un vrai Grist, le vrai GFS (une copie de GFS qui oublierait un des nouveaux fichiers ferait échouer le chargement des scripts qui suivent ; voir `HYPOTHESES.md`, point 28).
- Leçons : (1) un essai qui lit « le code de X » doit passer par un lecteur qui connaît l'ordre des fichiers, sinon la coupure d'un fichier le fait échouer par un « texte à remplacer introuvable » trompeur ; (2) l'essai de versions fautives doit pouvoir remplacer LE fichier où le code a bougé, pas seulement lire son texte ; (3) fusionner `main` dans une branche qui vient de couper un fichier : reporter à la main les lignes de `main` dans le nouveau fichier (ici 18 clés de dictionnaire et le bloc `aggregateChildren`), puis REPRENDRE la comparaison à `main` (dictionnaires égaux, mêmes clés d'API). (4) **La garde a servi dès la 2e fusion de `main`** : la file d'écriture de la consigne GFS 036 a fait passer `js/main-session.js` à 611 lignes de code ; `test-file-split` l'a vu, la lecture des autres tables en est sortie (`js/main-tables.js`) et les quatre essais qui lisaient ce code (`test-tile-tables`, `test-advice-tables`, `test-column-tables`, `test-save-queue` pour le dictionnaire) ont été rendus à leur nouvelle place.

### Doublons entre fichiers — lot 5 de la bêta, A-DUP-01 (10/12/2026 ; Node ; Chromium contre le vrai `index.html`)
- ✅ Node (`dev-tests/test-file-split.js`, 10 fautes volontaires vues sur 10) : `parts.late` est défini dans `js/main-core.js` ; chaque fichier `js/main-*.js` lie ses noms tardifs par `const { … } = parts.late(…)` (les noms destructurés et les noms demandés sont les mêmes, dans le même ordre, 48 liaisons toutes résolues) ; un relais `(...args) => parts.f(...args)` écrit à la main est refusé ; aucun nom déposé dans `parts` par deux fichiers.
- ✅ Node (`dev-tests/test-tile-tables.js`) : la note d'une table illisible/en cours/hors table de travail passe par `writeTableNote` (formulaire ET menu Filtre) ; trois versions fautives de `js/main-fields.js:writeTableNote` (une table illisible dite comme une lecture réussie, une table en cours de lecture dite comme une réussie, la phrase toujours visible) vues sur trois ; ses 15 + 31 versions fautives existantes sont toujours toutes vues.
- ✅ Node : les essais qui lisaient le TEXTE d'un relais (`test-linked-columns`, `test-advice-tables`, `test-comments`, `test-appearance`, `test-tile-tables`) passent par `lateBound(source, nom)` de `dev-tests/lib/shared.js` ; leurs versions fautives (17 pour `test-linked-columns`, 29 pour `test-advice-tables`, 13 pour `test-comments`, 39 pour `test-appearance`, 3 + 15 + 31 pour `test-tile-tables`) sont toujours toutes vues. `dev-tests/lib/shared.js` et `dev-tests/lib/advice-helpers.js` n'ont pas d'essai propre : ils sont exercés par la vingtaine d'essais qui s'en servent. Les deux essais jumeaux des résumés (`test-child-summaries.js`, `test-list-summaries.js`, lots 4a et 4b) prennent `loadWithReplaced` (une suite de `js/` remplacée par une version fautive le temps de charger `js/data.js`), `runMutants(…, load)` (boucle des versions fautives, chargeur au choix), `summaryOracle` (l'oracle de chaque case de résumé) et `loadInVm` : leurs 32 + 21 et 23 + 14 versions fautives sont toujours toutes vues.
- 🌐 Playwright (`sh dev-tests/run-all.sh`, 38 essais Node + `test-browser.js` + `test-graphique-navigateur.js`) : sortie 0 sur `e862a4d` avec `main` (`f160b3a`) déjà fusionné.
- ⬜ Non testable d'ici : un vrai Grist, le vrai GFS (voir `HYPOTHESES.md`, point 29) ; l'export Excel depuis le cadre de GFS (téléchargement unique `GristBI.snapshot.downloadBlob`).
- Leçons : (1) **un détecteur de clones qui ne tolère aucune marge pénalise les essais autant que le code** : le préambule de 8 lignes d'un essai recopié de l'un à l'autre compte ; la seule sortie est un assistant commun, jamais un « on s'en moque ». (2) **Changer la forme d'un relais fait échouer les essais qui lisent son texte** : aucun essai ne lit plus un relais écrit à la main, tous passent par `lateBound`. (3) Le dernier clone entre deux essais (`test-advice-column.js` ↔ `test-advice-complete.js`) venait de l'ordre de deux lignes de `require` : le `require` du module testé se pose APRÈS `setup(advice)`. (4) Un doublon voulu (module graphique à garder sans dépendance) ne se « corrige » pas : il se dit dans `AUDIT-GW.md`, avec son seuil. (5) **Un gain mesuré un jour peut disparaître par une fusion de `main` le lendemain** : le kit passé de 0.32.0 à 0.44.0 (consigne GFS 038) a apporté six groupes de code dupliqué dans le sous-module, que l'outil compte comme les nôtres : la règle est repassée « majeure » (A 25, global 62 sur `main` comme sur le lot). Toute mesure d'audit se refait après la DERNIÈRE fusion de `main`, jamais sur une base d'avant.

### `js/pptx-export.js` (source de PptxGenJS) + `js/gfs-gestures.js` + `js/main-session.js` / `js/main-panel.js` / `js/keywords-panel.js` — consignes GFS 041, 042 et 043 (22/12/2026 ; Node ; Chromium contre le vrai `index.html` et le VRAI kit 0.50.0)
- ✅ Node (`dev-tests/test-pptx-source.js`, 62 vérifications, 25 versions fautives vues sur 25) : l'ordre des sources (copie figée de GFS si c'est la version 4.0.1 et la forme `script`, puis jsDelivr, puis la copie de secours après 8 s ou un échec), `native`/`secours` qui rendent `null`, qui LÈVENT ou une forme étrangère, aucune adresse de GFS écrite chez moi, `attach` attend `GfsLink.ready`, `loadedFrom()`.
- ✅ Node (`dev-tests/test-gfs-gestures.js`, 172 vérifications, 41 versions fautives vues sur 41) : `canTry`/`run`/`offer` sur un faux kit (dans GFS, hors de GFS, `GFS_INCONNU`, échec, refus), fenêtre avec bouton + « Fermer » ou la phrase de raison à la place du bouton, le câblage lu dans les sources (appelants, `offerReload` jamais attendu, `closeAfterFlush`, rapport retenu pour la seule raison `rechargement`, mémoire effacée dès qu'elle est lue, entier positif seulement).
- ✅ Node (`dev-tests/test-dead-ends.js`, 44 fautes volontaires vues) : les trois états `ext.install.failed.body`, `models.failed` et `configNames.reload` sont « bouton » dans l'inventaire et dans la liste « Impasses » de `GFS-ETAT.md` ; le kit est à la 0.50.0.
- ✅ Node (`dev-tests/test-graphique*.js`, `test-file-split.js`, `test-data.js`) : les essais du module graphique lisent `kit/js/graphique/` et `kit/css/graphique.css` ; `js/graphique/` et `css/graphique.css` n'existent plus dans ce dépôt.
- 🌐 Playwright (`TEST_BROWSER_ONLY=pptxsource`, page directe) : le VRAI PptxGenJS 4.0.1 servi par `context.route()`, quatre cas (copie de GFS choisie, rien de choisi, copie à fausse empreinte refusée par le navigateur puis jsDelivr, jsDelivr en 503 puis la copie de secours), un vrai clic sur Exporter > PowerPoint, le `.pptx` téléchargé et relu (3 diapositives).
- 🌐 Playwright (`TEST_BROWSER_ONLY=gestures`, quatre modes `apps`, `reload`, `reopen`, `standalone`) : un faux GFS (`/__gfs.html`) répond à `ouvrirApps` et `recharger` d'après une file et envoie `fermer` avec une raison ; vrais clics, UN appel par clic, refus et `GFS_INCONNU` dits, hors de GFS la phrase de raison à la place du bouton, la fermeture écrit d'abord, retient le rapport AVANT de répondre `true` (ordre des appels noté par le faux GFS), puis la réouverture le retrouve.
- ⬜ Non testable d'ici : le vrai GFS (la forme de `GfsLink.native('pptxgenjs')`, ce que GFS met dans `fichier` pour une ouverture de raison `rechargement`, `ouverture.rechargement` à déclarer chez lui), un vrai Grist (voir `HYPOTHESES.md`, points 35 et 36).
- Leçons : (1) **la fenêtre du kit est UN SEUL voile `#pp-dialog-modal` fermé par `style.display = 'none'`, jamais par `hidden`** : un essai qui attend `state: 'hidden'` ou lit `:not([hidden])` croit la fenêtre toujours ouverte (c'était l'échec « dialog still open », un défaut de l'essai, pas du produit) ; la visibilité se lit sur le style calculé. (2) **Quand GFS refuse le geste, la même fenêtre se rouvre avec la raison** (un second `ask` remplace le premier) : l'essai ne l'attend pas fermée. (3) **Un script de versions fautives qui lit seulement la sortie standard ne voit rien** : l'essai écrit ses échecs sur la sortie d'erreur (`console.error`), les deux flux se lisent ensemble.

### `js/appbar.js` + `js/main-render.js` + `js/main-panel.js` + `js/main-suggest.js` + `index.html` + `css/style.css` — audit de l'interface, lot 1 « Place au contenu » (23/12/2026 ; Node ; Chromium contre le vrai `index.html`, 700 × 400)
- ✅ Node (`dev-tests/test-interface-audit.js`, 1 652 vérifications, 81 versions fautives vues sur 81) : la barre (`fitTabsLevel` : palier 3 seulement avec `canStack`, seulement après les paliers 1 et 2 ; seuil de `NARROW_BAR` = celui du `@media` ; règles `:not(.bar-tabs-below)` / `.bar-tabs-below`), la vue et les filtres (plus de « Mettre à jour » dans la pastille : ni bouton, ni clé, ni écouteur ; « Effacer » avec les mots entiers en infobulle et en nom accessible), l'onglet vide (`is-connected`, bloc de la Lecture, ordre « Édition, focus, panneau » du bouton joué dans un `vm`, « Comment ça marche ? », trois cartes dans 668 px), les types d'abord (ordre des sections dans `index.html` et le harnais, jamais plus de quatre par rangée, conseil rogné mais présent, point « Recommandé » et son mot `.sr-only` sous un faux DOM, légende, fenêtre basse).
- 🌐 Playwright (`TEST_BROWSER_ONLY=audit1`, page directe ET cadre isolé, 700 × 400, rapport de trois onglets) : barre de 49 px en Lecture (trois onglets entiers), rangée d'onglets quand ils ne tiennent plus (73 px), jamais au-dessus de 760 px, retour sur une ligne ; vue + deux filtres sur une ligne (83 px avec la barre) ; onglet vide en Lecture (un VRAI clic sur le bouton) et en Édition (trois suggestions entières) ; panneau d'ajout (23 types entiers sans défiler, suggestions dessous, points, légende) ; contraste 4,5:1 en clair et en sombre ; aucune erreur de console. Vu échouer sur dix fautes volontaires.
- ⬜ Non testable d'ici : un vrai Grist et GFS (largeur réelle du cadre, barre flottante de GFS), un lecteur d'écran, le clavier réel, Firefox et Safari (voir `HYPOTHESES.md`, point 37).
- Leçons : (1) **le harnais ne mesure pas la vraie page** : son rapport n'a qu'un onglet, sa barre d'Édition tient sur une ligne ; avec trois onglets elle en prend deux et la dernière rangée de types dépassait de 9 px (20 entiers sur 23) — une mesure de place se prend sur `index.html`, avec plusieurs onglets, dans les deux modes. (2) **Un texte « caché » par `font-size: 0; color: transparent` est lu comme visible à 1:1 par l'audit de contraste** : un mot réservé au lecteur d'écran va dans un enfant `.sr-only`, et l'audit saute ce qui n'est pas peint. (3) **Une faute volontaire peut être équivalente** : retirer `setMode('edit')` de l'écouteur du bouton de l'onglet vide ne change rien (le panneau passe lui-même en Édition) ; la faute utile est « le bouton n'ouvre pas le panneau ». (4) Le seuil de la barre étroite est écrit dans la feuille ET dans le script : un essai compare les deux.

### `js/main-tile-menu.js` + `js/app-windows.js` + `js/appbar.js` + `js/main-render.js` + `js/main-dialogs.js` + `js/keywords-panel.js` + `css/style.css` — audit de l'interface, lot 2 « Un seul jeu de composants » (23/12/2026 ; Node ; Chromium contre le vrai `index.html`, 700 × 400)
- ✅ Node (`dev-tests/test-interface-audit-2.js`, 187 vérifications, 91 versions fautives vues sur 91) : l'en-tête (quatre boutons en Édition, trois en Lecture, 26 × 26 px, 30 px de haut avec ou sans boutons, titre pleine largeur au repos), le menu « ⋯ » joué sous un faux DOM (tuile relue à l'ouverture et au clic, entrée grisée qui ne fait rien, tuile agrandie sans déplacement, focus après un déplacement et après une suppression), `placePopover` (au-dessus seulement s'il ne tient pas dessous ET qu'il y a plus de place au-dessus), les fenêtres sous un faux DOM (`tabTarget`, Échap, clic à côté, appui commencé dans la fenêtre, `keep`, fenêtre du kit par-dessus, focus rendu), trois largeurs, zones de clic lues dans la feuille, clés fr/en.
- 🌐 Playwright (`TEST_BROWSER_ONLY=audit2`, page directe ET cadre isolé, 700 × 400) : le menu d'une tuile et les cinq fenêtres d'un bout à l'autre au VRAI clavier et à la VRAIE souris, 788 zones de clic sur 16 écrans (24 px au moins), largeurs à 1 200 px, fr et en, contraste 4,5:1 en clair et en sombre, aucune erreur de console. Vu échouer sur douze fautes volontaires.
- ⬜ Non testable d'ici : un vrai Grist et GFS (Échap dans un cadre dont l'hôte écoute aussi le clavier), un lecteur d'écran, un écran tactile, Firefox et Safari (voir `HYPOTHESES.md`, point 38).
- Leçons : (1) **un bouton unique pour toutes les tuiles garde la tuile du dernier clic** : le menu relit la tuile à l'ouverture ET au clic, et se ferme si elle a disparu. (2) **`position: sticky` se compte à l'intérieur du remplissage de son cadre** : `top: 0` laissait 16 px où le contenu passait au-dessus de l'en-tête, d'où `top: -16px`. (3) **Un clic à côté se juge sur l'appui ET le relâchement** : sélectionner un texte en débordant de la fenêtre la fermait. (4) **Une zone de clic s'agrandit sans prendre de place** par un remplissage que des marges négatives rendent. (5) **Une garde qu'aucune version fautive ne distingue est une garde inutile** : celle du focus rendu a été retirée.

### `js/i18n-strings-*.js` + `js/gfs-gestures.js` + `index.html` — audit de l'interface, lot 3 « Des mots courts », changement 12 (23/12/2026 ; Node ; Chromium)
- ✅ Node (`dev-tests/test-interface-audit-3.js`, 49 vérifications, 17 versions fautives vues sur 17) : 200 signes au plus en fr et en, ni fichier, ni adresse, ni bibliothèque dans un texte lu, ce que chaque texte raccourci doit encore dire, la page qui porte le texte du dictionnaire, la fenêtre du grisé en deux temps et ses trois appelants.
- 🌐 Playwright (`TEST_BROWSER_ONLY=deadends`, scénario `standalone`) : un VRAI clic sur le bouton grisé, les deux boutons, « Comment faire ? » / “Show me how” puis la marche à suivre, « Fermer » qui s'arrête là, Entrée au clavier, fr et en ; la marque blanche (`TEST_BROWSER_ONLY=brand`) reste verte.
- ⬜ Non testable d'ici : un vrai Grist (les mots de son panneau de droite), GFS, un lecteur d'écran.
- Leçons : (1) **une information du kit garde le bouton « Valider » dans la page, caché** : un essai qui prend « le dernier bouton de la fenêtre » attend un bouton invisible ; citer le bouton par son nom. (2) **Un texte écrit deux fois (dictionnaire et page) se raccourcit deux fois** : l'essai compare les deux. (3) **Raccourcir, c'est risquer de retirer la mise en garde** : l'essai dit, texte par texte, ce qui doit rester (la galerie qui efface les réglages, « rien n'est supprimé », « les filtres ne s'y appliquent pas »).

### `index.html` + `js/main.js` + `js/main-session.js` + `js/main-render.js` + `js/main-dialogs.js` + `js/main-tile-menu.js` + `js/dialogs.js` + `js/app-windows.js` + `css/style.css` — audit de l'interface, lot 4 « Les parcours » (23/12/2026 ; Node ; Chromium contre le vrai `index.html`, 700 × 400)
- ✅ Node (`dev-tests/test-interface-audit-4.js`, 276 vérifications, 46 versions fautives vues sur 46) : l'ordre et la forme des Réglages (deux groupes, chaque réglage replié avec sa valeur, la licence et la langue visibles), le menu Données (jointure et tables liées repliées, deux lignes pour les imports), `prompt` rouvert sur un nom vide (kit et repli du navigateur), `null` d'une annulation jamais pris pour un vide, l'erreur d'un commentaire sous son champ, la minuterie d'une connexion lente jouée avec une fausse horloge, aucun `data-i18n` sur un élément dont le code écrit le texte, l'ordre des boutons (« Annuler » d'abord), clés fr/en.
- ✅ Node (`dev-tests/test-interface-audit-2.js`, 187 vérifications, 91 versions fautives vues sur 91) : supprimer une tuile demande d'abord, « Annuler » ne touche à rien et rend le focus au « ⋯ », la tuile est relue après la réponse.
- 🌐 Playwright (`TEST_BROWSER_ONLY=audit4`, page directe ET cadre isolé) : les cinq parcours au VRAI clavier et à la VRAIE souris, fr et en, une ouverture lente, contraste 4,5:1 en clair et en sombre, aucune erreur de console. Vu échouer sur neuf fautes volontaires. `TEST_BROWSER_ONLY=audit2` supprime une tuile par la question.
- ⬜ Non testable d'ici : un vrai Grist et GFS (la vraie durée d'une ouverture), un lecteur d'écran sur les lignes repliées, un écran tactile, Firefox et Safari (voir `HYPOTHESES.md`, point 39).
- Leçons : (1) **un libellé écrit par le code ET porté par `data-i18n` ne dure que jusqu'au prochain dessin** : la traduction de la page le remet (bug réel n°73) ; un essai qui lit le texte juste après l'avoir écrit ne le voit pas, il faut relire après un `render()`. (2) **Replier un réglage cache ses contrôles aux essais comme aux personnes** : les scénarios d'avant qui cliquaient « Sombre » ou « Joindre » attendaient un contrôle invisible ; un assistant déplie, jamais un clic forcé. (3) **Un radio masqué ne se clique pas** : c'est sa carte (`label`) qu'une personne touche. (4) **Un cadre rechargé est un AUTRE cadre** : relire la référence avant d'attendre.

### `js/i18n-strings-*.js` + `index.html` + `js/data.js` + `js/charts-extra.js` + `js/data-export.js` + `js/pbix-layout.js` + `modeles/` + `vitrine/` — audit de l'interface, lot 3 « Des mots courts », changement 11 (23/12/2026 ; Node ; Chromium contre le vrai `index.html`, 700 × 400)
- ✅ Node (`dev-tests/test-interface-audit-5.js`, 51 vérifications, 23 versions fautives vues sur 23) : les quinze mots de la liste validée, fr et en ; aucun mot retiré dans un texte lu (dictionnaire, page, modèles, vitrine, en-têtes d'export, notes de l'import Power BI) ; exceptions écrites une à une ; légende d'un calcul dans le temps par une clé.
- 🌐 Playwright (`TEST_BROWSER_ONLY=audit5`, page directe ET cadre isolé) : tous les textes de la page, infobulles et noms accessibles compris, sur le tableau de bord, le choix du type et le réglage de quatre types ; les noms de champ un à un ; la légende d'une vraie tuile « Comparé à l'année d'avant » et « Cumul depuis janvier », fr puis en ; types et champs entiers à 700 × 400 ; aucune erreur de console. Vu échouer avec la légende figée en français et avec « Dimension » remis dans un champ.
- ⬜ Non testable d'ici : une personne qui découvre l'outil comprend-elle ces mots ; un anglophone les trouve-t-il naturels ; GFS qui recopie `vitrine/` et `modeles/` (voir `HYPOTHESES.md`, point 41).
- Leçons : (1) **un texte rendu par un calcul échappe à la traduction** : il faut lire la légende dans l'AUTRE langue, pas seulement chercher le mot. (2) **Un filet de mots retirés a de faux amis** (des points « joined » par une courbe, l'onglet « Trend ») : l'exception s'écrit avec sa raison, le motif ne s'affaiblit pas. (3) **Une exception se retire de la phrase avant la recherche** : un nom gardé apparaît aussi au milieu d'un autre texte (« Add the “Trend” tab »).

### CSS — classe de bug à systématiquement re-vérifier

- [x] `.field[hidden]` masque réellement l'élément (pas seulement `display:flex` de `.field` qui gagne à spécificité égale) [BUG RÉEL, trouvé 2 fois sur des champs différents] ✅ (règle en place)
- [ ] `.demo-banner[hidden]` — obsolète depuis le retrait du bandeau démo, à retirer de cette checklist si le sélecteur est un jour supprimé du CSS
- [ ] **Règle générale à vérifier pour tout NOUVEAU sélecteur avec `hidden`** : si le sélecteur porte `display: <autre chose que none>` sans variante `[hidden]`, il faut la règle `[hidden]{display:none}` explicite — ajouter un test Playwright `isHidden()` pour tout nouveau champ conditionnel
- [x] `.tile` a une hauteur FIXE (`height`, pas `min-height`) tant qu'un descendant a `flex:1` géré par `resizeAll()`/ECharts [BUG RÉEL : boucle resize↔layout, tuiles qui grandissaient à l'infini] ✅ (règle en place, testée sur 8 cycles de resize consécutifs)
- [ ] **Règle générale pour tout NOUVEAU conteneur de graphique ECharts** : si son parent utilise `flex:1`/`fr` (grid) sans hauteur explicite sur un ancêtre, mesurer sa hauteur sur plusieurs cycles de resize avant de considérer la mise en page correcte — pas seulement au premier rendu

## Bugs réels déjà trouvés (liste de non-régression — ne jamais retirer une entrée)

1. **Instances ECharts détachées** — `innerHTML=''` puis reconstruction totale à chaque rendu détachait les instances ECharts en cache d'un `<canvas>` retiré du DOM (rendu invisible, aucune erreur JS). Corrigé par réconciliation DOM incrémentale.
2. **`.demo-banner[hidden]`** — `display:flex` d'une règle auteur l'emportait sur `[hidden]{display:none}` de la feuille navigateur, à spécificité égale, car chargée après. Corrigé par une règle plus spécifique.
3. **Filtre croisé orphelin après changement de table** — un filtre actif référençant une colonne/valeur du dataset précédent restait affiché après bascule démo ↔ table liée (obsolète depuis le passage à une table de travail unique, mais le principe — nettoyer l'état lié à un contexte qui change — reste valable pour toute future feature de changement de contexte).
4. **`sameValue` / coercion de type** — `groupByAggregate`/`applyFilters` comparaient avec `===` ; `params.name` d'ECharts est toujours une chaîne, donc un clic sur une dimension numérique (`Annee`) filtrait silencieusement toutes les lignes. Corrigé par une comparaison `String(a) === String(b)`.
5. **`KeyError 'Annee'`** [remonté par l'utilisateur en réel] — la table de démo n'était créée QUE si son nom n'existait pas encore ; un ancien schéma sans la colonne `Annee` faisait échouer `AddRecord`. Corrigé par un versionnage du nom de table (`*_SCHEMA_VERSION`).
6. **`.field[hidden]`** — même famille de bug que #2, retrouvé sur un NOUVEAU champ (`tile-drill-crossfilter-field`) alors que le bug #2 avait déjà été "corrigé" ailleurs — preuve que ce type de bug CSS doit être vérifié à chaque nouveau champ conditionnel, pas juste corrigé une fois.
7. **Filtres croisés/état de drill orphelins** — `removeTile`/`updateTile` ne nettoyaient pas les filtres croisés (`toggleFilter` ou `drillCrossFilter`) posés par la tuile supprimée/éditée. Corrigé en même temps que l'ajout de `drillCrossFilter`, avant qu'un utilisateur ne le rencontre en réel.
8. **Libellés d'axe Y tronqués sur de grandes valeurs** [BUG RÉEL trouvé en capturant un screenshot pendant la passe de design] — sur le jeu de test de charge (valeurs ~2,7M), ECharts réservait une marge gauche estimée AVANT de connaître la largeur réelle du texte produit par un `axisLabel.formatter` personnalisé (format compact) ; l'estimation était trop courte, une partie du texte se dessinait hors du canvas et disparaissait silencieusement (aucune erreur JS, juste des libellés du type "000" au lieu de "2,7 M"). Corrigé par `grid: { containLabel: true }`, qui force ECharts à recalculer la marge à partir du texte réellement rendu plutôt que d'une estimation.
9. **Graduations de jauge chevauchées** [BUG RÉEL trouvé en capturant un screenshot en ajoutant le type "gauge"] — le `splitNumber` par défaut d'ECharts (10, donc 11 libellés) produisait des graduations illisibles, superposées, à la taille d'une tuile normale. Corrigé par `splitNumber: 4` (5 libellés espacés). Même famille que le bug #8 : un réglage ECharts par défaut, pensé pour un espace plus grand qu'une tuile de dashboard, doit être revu explicitement pour CHAQUE nouveau type de série ECharts introduit, pas seulement testé "ça s'affiche sans erreur".
10. **Tuiles qui s'étirent à l'infini vers le bas** [BUG RÉEL remonté par l'utilisateur en réel] — `.tile` n'avait qu'un `min-height` (pas de hauteur fixe) alors que `.tile-chart` en dessous a `flex:1` : le `ResizeObserver` sur `document.body` (voir `main.js`) redéclenchait `resizeAll()` en boucle, chaque cycle mesurant un conteneur dont la taille dépendait CIRCULAIREMENT du graphique ECharts qu'il contient (`flex:1` sans base de calcul stable) — croissance monotone d'environ 20-25px par cycle, sans jamais se stabiliser, et sans la moindre erreur JS. Repéré en mesurant la hauteur réelle des tuiles sur plusieurs cycles de resize consécutifs (jamais visible via une simple absence d'erreur, ni même sur un seul screenshot statique — il fallait comparer plusieurs instants). Corrigé par une hauteur FIXE sur `.tile` (`height: 224px` plutôt que `min-height: 224px`), qui casse la dépendance circulaire. Même famille de leçon que les bugs #8/#9 : un réglage de layout qui semble correct sur un rendu statique unique peut cacher une boucle de rétroaction qui ne se révèle qu'en observant plusieurs instants dans le temps.
11. **Combobox : taper puis Entrée sans `ArrowDown` préalable ne commitait rien** [BUG RÉEL trouvé en migrant le formulaire réel vers Combobox, absent des tests du composant isolé] — après une frappe, aucune option n'était présélectionnée (`activeIndex` restait à `-1`), donc la condition de commit sur `Enter` (`activeIndex >= 0`) échouait silencieusement alors que c'est l'usage le PLUS courant (taper un nom de colonne, valider). Les tests du composant en isolation testaient la frappe ET la navigation clavier séparément, jamais les deux combinées dans cet ordre précis. Corrigé en distinguant une ouverture PASSIVE (focus/clic, rien présélectionné) d'une ouverture ACTIVE (frappe réelle, 1er résultat présélectionné). Seul un test d'INTÉGRATION dans le vrai formulaire l'a révélé — leçon reconduite du bug #6 (closure figée) : tester un composant isolément, aussi rigoureusement soit-il, ne remplace pas un test dans son contexte réel d'usage.
12. **Revenir sur une table déjà visitée perdait sa configuration (tuiles envolées)** [BUG RÉEL trouvé en testant le sélecteur de table] — `scheduleSave` (`main.js`) utilise un seul timer partagé (`saveTimer`, débounce 600ms) et relisait `currentTableId` — une variable de fermeture — au moment où le timer se déclenche, pas au moment où il est programmé. Or `switchTable` déclenche elle-même un rendu (chargement de la config de la table suivante), donc un nouvel appel à `scheduleSave` qui annule (`clearTimeout`) la sauvegarde encore en attente de l'ANCIENNE table avant qu'elle ait jamais été écrite dans Grist. Invisible tant qu'une seule table existait par session — le bug ne pouvait se manifester qu'en changeant RÉELLEMENT de table, ce que ce widget ne faisait pas avant le sélecteur de table. Corrigé par `flushPendingSave()` : la sauvegarde en attente capture désormais son `tableId` dans un objet dédié (pas juste la closure), et `switchTable` l'écrit IMMÉDIATEMENT en tout premier, avant de toucher `currentTableId`, plutôt que de risquer qu'elle soit annulée par le débounce. Même famille de leçon que le bug #10 : une race condition qui ne se révèle qu'en exerçant un scénario multi-étapes dans le temps, jamais visible sur un seul appel isolé.
13. **`combobox.js:setOptions()` écrasait une saisie libre hors-liste même en mode `strict: false`** [BUG RÉEL trouvé en développant l'autocomplétion des valeurs de filtre] — `setOptions()` revenait systématiquement au blank/à la 1re option quand la valeur courante n'était pas dans la nouvelle liste d'options, SANS jamais vérifier le mode `strict`. Invisible jusque-là car aucun champ `strict: false` n'existait encore en production ; rafraîchir les suggestions d'un champ de recherche texte libre (ex. changer de colonne de filtre) aurait donc effacé une recherche déjà tapée par l'utilisateur, à l'encontre même de la définition de "texte libre". Corrigé : la correction automatique ne s'applique qu'en mode strict.
14. **Un `addEventListener('change', fn)` passe l'`Event` en argument, qui satisfaisait silencieusement un nouveau paramètre optionnel** [BUG RÉEL trouvé en développant l'autocomplétion des valeurs de filtre] — `updateAdvancedFilterFieldsForColumn(rows)` a été rendue capable de recevoir `rows` explicitement (pour corriger le bug #15 ci-dessous), mais restait câblée directement comme callback de deux `addEventListener('change', ...)`. Le navigateur passe l'`Event` en 1er argument à tout callback d'évènement, qui a satisfait silencieusement le paramètre `rows` (`rows = rows || store.getState().rows` ne retombe jamais sur le repli face à un objet "truthy") — `distinctColumnValues(event, column)` plantait alors avec "rows is not iterable". Corrigé en enveloppant les deux `addEventListener` dans une flèche sans argument. Leçon générale : donner un paramètre optionnel à une fonction déjà utilisée telle quelle comme callback d'évènement DOM est un piège classique, à vérifier systématiquement.
15. **Staleness d'un cycle des lignes lors d'un changement de table (type de colonne + suggestions de valeurs calculés sur l'ANCIENNE table)** [BUG RÉEL trouvé en développant l'autocomplétion des valeurs de filtre] — `inferColumnKind`/`updateAdvancedFilterFieldsForColumn` lisaient `store.getState().rows`, mais `switchTable` appelle `refreshColumnSelects(rows)` AVANT `store.setRows(rows)` : pendant un cycle, le type de colonne inféré et les valeurs suggérées portaient sur les lignes de l'ancienne table, pas la nouvelle. Corrigé en faisant transiter `rows` explicitement depuis `refreshColumnSelects(rows)` (qui les reçoit déjà fraîches en paramètre) plutôt que de les relire dans le store à un moment où elles ne le sont pas encore.
16. **[Le plus significatif de cette feature, pas spécifique à elle] Entrée sur une saisie combobox STRICTE sans AUCUNE correspondance laissait fuiter l'évènement `change` NATIF du navigateur avec le texte brut non validé** — la branche "rien à faire" du `keydown` Entrée (mode strict, aucune option ne matche) ne faisait qu'un simple retour sans jamais appeler `e.preventDefault()`, contrairement à la branche `commit()`. Le navigateur, constatant que la valeur a changé depuis le focus et qu'Entrée a été pressée, déclenche alors LUI-MÊME un évènement `change` natif portant la valeur brute/invalide — qui remonte et atteint tout listener `change` externe exactement comme une vraie sélection validée, contournant complètement `commit()`/toute la validation stricte. Trouvé en tapant le nom d'une table inexistante dans le sélecteur de table puis Entrée : ça déclenchait quand même une tentative de connexion à cette table (`switchTable` appelé avec 0 ligne). Corrigé en ajoutant `e.preventDefault()` dans ce cas aussi. **Conséquence directe, révélée par ce fix** : `table-picker-test.js` (déjà committé pour la Task #9) s'est mis à échouer — sa capacité à switcher vers une table fraîchement créée ne fonctionnait EN RÉALITÉ que grâce à cette fuite d'évènement, `refreshTablePicker()` ne se relançant qu'au démarrage/après un changement réussi, jamais à l'ouverture du menu. Une table créée après le démarrage du widget était donc VRAIMENT inatteignable via le sélecteur sans recharger la page — un vrai défaut produit, pas un détail de test. Corrigé proprement par un hook `beforeOpen` sur `Combobox.attach()` (attendu avant l'ouverture passive), câblé sur `#table-select` avec `refreshTablePicker`. Leçon : corriger un bug de validation peut légitimement révéler qu'une autre feature, déjà "verte", ne fonctionnait que PARCE QUE ce bug existait — la reconfirmer entièrement après le fix n'est pas optionnel.
17. **Les éléments graphiques débordaient sous les cartes** [BUG RÉEL remonté par l'utilisateur en réel] — `.tile-chart { flex: 1; min-height: 180px; }` : ce `min-height` datait d'avant le passage de `.tile` à une hauteur FIXE (224px, voir bug #10) et n'avait jamais été retiré. Une fois `.tile` fixée, l'espace RÉELLEMENT disponible pour `.tile-chart` (224px moins padding/en-tête/fil d'Ariane) pouvait descendre sous 180px — le `min-height` forçait alors `.tile-chart` (et le canvas ECharts dedans) à dépasser le bas de la carte, jusqu'à ~22px de débordement mesuré sur une tuile drillée (fil d'Ariane à 2 niveaux, moins d'espace vertical restant). Invisible sur les captures d'écran précédentes du design system (débordement discret, ~6px sur les tuiles non drillées) mais bien réel. Repéré en mesurant `canvas.getBoundingClientRect().bottom` contre `tile.getBoundingClientRect().bottom` plutôt qu'en jugeant "ça a l'air correct" visuellement. Corrigé en retirant simplement le `min-height` : `flex: 1` seul suffit à occuper tout l'espace restant dans un conteneur flex à hauteur FIXE, sans jamais déborder (flex-shrink par défaut). Même famille de leçon que le bug #10 : un réglage de layout qui datait d'avant un changement structurel (ici le passage à une hauteur fixe) doit être ré-audité à ce moment-là, pas seulement testé isolément.
18. **[Le plus grave trouvé à ce jour, risque de perte/duplication de données réelles] Une table pouvait être recréée/remplie une 2e fois à chaque réouverture du widget, alors qu'elle existait déjà dans le document réel** [BUG RÉEL remonté par l'utilisateur : "le widget regénère encore une table"] — `grist.ready()` ne renvoie PAS de promesse ; la vraie négociation d'accès avec l'hôte Grist se termine de façon ASYNCHRONE, après que `ready()` a déjà rendu la main à l'appelant (confirmé contre le code source de `grist-plugin-api.ts`). `bootstrap()` (`main.js`) enchaînait pourtant IMMÉDIATEMENT sur `grist.docApi.listTables()` sans le moindre délai — un appel parti avant la fin de cette négociation pouvait renvoyer une liste incomplète/vide, faisant croire à tort qu'une table n'existait pas encore. Un faux négatif ici déclenchait `AddTable` + le remplissage complet (`fillTable`) sur une table DÉJÀ existante. Jamais reproduit dans ce sandbox avant ce fix (le mock `grist-stub.js` est synchrone, sans vraie négociation réseau à rater — la seule raison pour laquelle ce bug n'avait jamais été détecté par les tests précédents malgré une couverture Playwright déjà large). Corrigé par `tableExistsConfirmed()` (`js/grist-api.js`) : avant de conclure qu'une table n'existe VRAIMENT pas, on revérifie une seconde fois après un court délai (500ms) avec une lecture fraîche — mais seulement pour le TOUT PREMIER contrôle d'existence de la session (`_raceGuardArmed`), pas à chaque appel, sinon chaque réouverture du widget payait inutilement ~1000ms de plus (2 contrôles : `BI_StressTest` puis `BI_Dashboard_Config`) même hors de toute course réelle — un 1er coût de mise au point : une version antérieure de ce correctif appliquait la revérification à CHAQUE contrôle et cassait plusieurs tests à cause du délai cumulé (voir la note "fragilité de test" plus bas si ça se reproduit). Simulé de façon déterministe via `window.__gristStubRaceCalls`/`window.__gristStubPreseed` (`dev-tests/grist-stub.js`, ajoutés spécifiquement pour ce bug) plutôt qu'un vrai timing réseau à rater dans les tests (source de flakiness). **Leçon indépendante trouvée en même temps** : `grist.docApi.listTables()` renvoie en réalité un tableau de CHAÎNES (`string[]`, vérifié contre le code source réel), pas des objets `{id}` — le mock renvoyait des objets depuis le début du projet, donc AUCUN test précédent n'a jamais exercé la branche `typeof t === 'string'` du code défensif qui gère les deux formes ; corrigé dans le mock pour refléter la vraie forme.
19. **`manualSort` (colonne technique Grist) fuitait dans les sélecteurs Dimension/Mesure/Filtre du
    formulaire d'ajout de tuile** [BUG RÉEL remonté en conditions réelles Grist, absent de ce
    sandbox jusqu'ici] — Grist ajoute lui-même une colonne `manualSort` (position flottante pour le
    glisser-déposer manuel des lignes) à TOUTE table, sans qu'elle soit jamais demandée via
    `AddColumn` côté widget ; `grist.docApi.fetchTable()` la renvoie mêlée aux vraies colonnes du
    document. `GristBI.data.tableToRows()` (utilisée pour charger la table de travail) n'excluait
    que `id`, pas cette colonne technique, qui se retrouvait donc listée — et même pré-sélectionnée
    par défaut (1re colonne) — dans les sélecteurs Dimension/Mesure/Filtre avancé du formulaire.
    Invisible dans ce sandbox car `dev-tests/grist-stub.js` ne simulait pas cette colonne. Corrigé
    par un filtre explicite (`GRIST_TECHNICAL_COLUMNS`) dans `tableToRows()`, et le mock étendu pour
    simuler `manualSort` sur `AddTable`/`AddRecord` afin que le correctif soit réellement exercé par
    les tests (`node dev-tests/test-data.js`). Même famille de leçon que le bug #15 (forme réelle de
    l'API mal reflétée par le mock) : une colonne/un format que Grist ajoute lui-même, jamais demandé
    explicitement par ce widget, ne peut être découvert qu'en conditions réelles tant que le mock ne
    le simule pas.
20. **`.advanced-filter-chip-remove` (bouton de suppression d'un badge de filtre avancé) n'avait
    AUCUNE règle CSS propre** [BUG RÉEL, trouvé en passant en revue le formulaire de filtres pour la
    passe de sobriété/intuitivité] — contrairement à `.filter-chip-remove` (filtres croisés), ce
    bouton s'affichait avec le style par défaut du navigateur à l'intérieur d'un `.filter-chip`
    sinon entièrement stylé. Invisible tant qu'aucun filtre avancé n'avait jamais été posé lors d'une
    revue visuelle. Corrigé en partageant les styles de `.filter-chip-remove`.
21. **Les boutons d'action d'une tuile déjà affichée ne se seraient jamais retraduits à un
    changement de langue** [BUG RÉEL, trouvé en développant le bilingue fr/en (`js/i18n.js`)] —
    `js/main.js:buildTileElement` construit les boutons déplacer/modifier/supprimer d'une tuile
    UNE SEULE FOIS via `innerHTML`, avec leur `title`/`aria-label` figés au moment de la création ;
    `render()` réutilise ensuite cet élément mis en cache tant que la tuile existe (voir le bug #1,
    même mécanisme de cache), sans jamais rappeler `buildTileElement`. Un changement de langue
    (`GristBI.i18n.setLang`) n'exécute PAS ce chemin de construction — seule une nouvelle tuile
    l'aurait fait passer par la bonne langue, laissant les tuiles déjà affichées bloquées dans la
    langue du chargement de la page. Corrigé en donnant à ces boutons À LA FOIS le texte déjà
    traduit à la création ET les attributs `data-i18n-aria`/`data-i18n-title` correspondants, puis
    en appelant `GristBI.i18n.applyTranslations()` (qui retrouve tout élément portant ces attributs,
    sans reconstruction) à CHAQUE `render()`, pas seulement à la création. Vérifié en Playwright :
    créer une tuile, changer de langue, relire le `title` du bouton "déplacer" sans avoir retiré ni
    recréé la tuile entre-temps.
22. **Le texte de substitution "(aucun)"/"(none)" d'un combobox optionnel restait figé dans
    l'ancienne langue après un changement de langue** [BUG RÉEL, trouvé en développant le bilingue
    fr/en (`js/i18n.js`)] — `Combobox.setOptions(options, {blankLabel})` (`js/combobox.js`) écrit
    `blankLabel` dans `inputEl.placeholder` uniquement AU MOMENT de l'appel ; les champs Drill-down
    et Tendance vs ne rappellent `setOptions` qu'à des moments qui n'ont rien à voir avec la langue
    (changement de table, ajout d'un niveau de drill). `GristBI.i18n.setLang` seul ne les aurait
    donc jamais retouchés, contrairement au reste du formulaire (labels/options via `data-i18n`).
    Corrigé en rappelant `refreshColumnSelects(store.getState().rows)` dans l'abonné
    `GristBI.i18n.onChange` de `js/main.js` — `setOptions` en mode strict préserve la valeur déjà
    choisie si elle reste valide (voir `js/combobox.js`), donc sans effet de bord sur une tuile en
    cours d'édition. Vérifié en Playwright : choisir une dimension de drill-down, changer de langue,
    vérifier à la fois que le placeholder a changé ET que la valeur choisie est intacte.
23. **Masque de chargement ECharts potentiellement bloqué indéfiniment** [BUG RÉEL trouvé en
    relecture de code, AVANT tout commit, pendant l'extension de DuckDB-WASM à toutes les
    agrégations (Roadmap Tier 2)] — `renderGauge`/`renderChart` (`js/charts.js`) ne levaient
    `hideLoading()` que `if (usingDuckDb)`, où `usingDuckDb` est réévalué à CHAQUE appel à partir du
    nombre de lignes de CET appel précis, pas de l'appel qui a réellement affiché le masque. Scénario
    concret : un 1er rendu d'une tuile AU-DESSUS du seuil (`DUCKDB_ROW_THRESHOLD`) affiche le masque
    puis attend un calcul SQL réel ; AVANT qu'il ne se termine, un filtre fait retomber cette MÊME
    tuile SOUS le seuil — le 2e rendu (le gagnant, via le contrôle `isStale`) a alors son PROPRE
    `usingDuckDb` à `false` et ne lève donc pas le masque, tandis que le 1er rendu, devenu périmé,
    retourne via son contrôle `isStale` AVANT même d'atteindre sa propre ligne `hideLoading()`. Aucun
    des deux appels ne lève donc jamais le masque, qui reste affiché indéfiniment au-dessus d'un
    graphique pourtant à jour. Corrigé en rendant `hideLoading()` INCONDITIONNEL (après le contrôle
    `isStale`/`isDisposed()`) dans les deux fonctions — ECharts documente `hideLoading()` comme sans
    effet si aucun masque n'est affiché, et `renderMeasureChart` (seul chemin de rendu async
    préexistant à cette feature) le faisait déjà ainsi sans condition, ce qui a servi de référence
    pour corriger les deux nouveaux chemins. **PAS reproduit par un test Playwright chronométré**
    malgré plusieurs tentatives (deux rendus synchrones consécutifs pour la même tuile avec des
    volumes de part et d'autre du seuil, y compris avec un délai artificiel injecté directement dans
    `GristBI.duckdbEngine.groupByAggregate`) — la preuve retenue est la relecture du code (chemin
    d'exécution tracé ligne à ligne, recherche confirmant qu'aucune autre ligne de `js/` n'appelle
    `hideLoading()` sur cette instance), pas une capture d'un masque réellement bloqué. Leçon : un
    garde conditionné sur une variable recalculée à CHAQUE appel («  `usingDuckDb` de CE rendu ») ne
    protège que CE rendu, jamais l'état laissé par un rendu précédent devenu périmé entre-temps — pour
    une ressource à deux états (afficher/masquer), le nettoyage doit être inconditionnel, pas
    symétrique à la condition qui a déclenché l'affichage.

24. **`.tile-comments`/`.tile-detail` affichés avec le style par défaut du navigateur (bordure
    carrée, fond blanc) au lieu des icônes sobres du reste de la rangée d'actions** [BUG RÉEL, trouvé
    lors de l'audit UX/UI du 21/10/2026, en capturant un screenshot d'une tuile] — le sélecteur CSS de
    base (`.tile-move-left, .tile-move-right, .tile-edit, .tile-remove { background:none; border:none;
    padding:4px 5px; border-radius:var(--radius-sm); ... }`) n'avait jamais été étendu aux boutons
    "Commentaires" (PR #15, 2026-09-30) ni "Détail" (PR #22, 2026-10-21) au moment de leur ajout — tous
    deux ne portaient QUE des règles `:hover`/accessoires (`.tile-comments { position: relative; }`
    pour le badge de compte), jamais le reset de base. Invisible sans capture d'écran : ces deux
    boutons restaient entièrement cliquables/fonctionnels, seul leur HABILLAGE différait visuellement
    du reste de la rangée (bordure carrée du navigateur au lieu d'un bouton plat arrondi). Corrigé en
    ajoutant `.tile-comments, .tile-detail` au sélecteur de base et à la règle `:hover` partagée.
25. **Formulaire d'ajout de tuile et barres dépendantes (filtre avancé, data blending, vues
    sauvegardées/exports, +Page) pleinement interactifs mais totalement inopérants sur un document
    SANS AUCUNE table utilisateur** [BUG RÉEL, trouvé lors de l'audit UX/UI du 21/10/2026, en testant
    un document réellement vide après le retrait de la création automatique de `BI_StressTest`
    (2026-10-21, voir l'entrée "bouton Restaurer les tuiles par défaut" ci-dessus)] — dans cet état,
    `currentTableId` reste `null` et le bouton "+ Ajouter la tuile" (bleu, premier plan) ne fait RIEN
    au clic (`addTileForm` submit : `if (!measure...) return;`), sans le moindre retour pour
    l'utilisateur ; seul le message `status.noTables`, discret dans le badge du bandeau du haut,
    expliquait pourquoi. Plus subtil : `store.subscribe(render)` seul ne peint RIEN tant qu'aucune
    mutation d'état n'a eu lieu, or un document sans table ne déclenche jamais `switchTable()` (la
    seule mutation qui ferait tourner `render()` ailleurs) — sans un premier rendu explicite, le DOM
    restait figé sur le HTML statique de départ indéfiniment, pas seulement un court instant. Corrigé
    par `setTableDependentControlsEnabled(enabled)` (désactive formulaire d'ajout de tuile + filtre
    avancé + data blending + vues sauvegardées/exports + "+Page", rappelée à chaque `render()`), un
    message centré reprenant `status.noTables` à la place du conseil habituel "Ajoutez-en une
    ci-dessus" (trompeur ici), et un appel explicite `render(store.getState())` juste après
    `store.subscribe(render)` pour peindre cet état dès le chargement, avant même que `bootstrap()`
    (jamais attendu à cet endroit) n'ait pu résoudre quoi que ce soit. Complété par
    `.btn-primary:disabled`/`.btn-tiny:disabled { opacity: 0.5; ... }` (manquants : seul
    `.btn-secondary:disabled` existait), sans quoi le bouton "+ Ajouter la tuile" désactivé restait
    visuellement aussi vif qu'actif (`opacity:1`, `cursor:pointer`) malgré son inertie réelle.
26. **[Même famille que le bug #18, nouvelle variante] `_rawTables.push(...)` sur `null` pouvait faire
    planter la création de `BI_Dashboard_Config`/`BI_Dashboard_Comments` au tout premier contrôle
    d'existence RÉEL de la session, ET deux appels concurrents à `ensureConfigTableExists()` pouvaient
    chacun lancer leur propre `AddTable` pour la même table** [BUG RÉEL, trouvé lors de l'audit UX/UI
    du 21/10/2026, en testant un document réellement vide de bout en bout avec `node_modules/playwright`
    contre `dev-tests/harness.html`] — deux défauts distincts, découverts l'un après l'autre sur le
    même chemin de code :
    (a) `tableExistsConfirmed()` (`js/grist-api.js`) remet délibérément `_rawTables` à `null` quand son
    budget de nouvelles tentatives s'épuise sans jamais avoir trouvé la table (pour forcer une lecture
    fraîche au contrôle SUIVANT, voir le bug #18) — mais `loadOrCreateTable`/`ensureConfigTableExists`
    faisaient `_rawTables.push(tableId)` SANS GARDE juste après une création réussie, supposant à tort
    que `_rawTables` était toujours un tableau à ce stade. Sur un document VRAIMENT neuf, le tout
    premier contrôle d'existence de la session (`_raceGuardArmed` encore `true`) épuise justement ce
    budget avant de conclure que la table n'existe pas — `BI_Dashboard_Config` (`ensureConfigTableExists`,
    appelée par `loadConfig`/`switchTable`) et `BI_Dashboard_Comments` (`loadOrCreateComments`, appelée
    par `bootstrap()` quand aucune table utilisateur n'existe, le seul cas où `BI_Dashboard_Config`
    n'est PAS déjà chargée avant et n'a donc pas pu "amorcer" `_rawTables`) tombaient toutes les deux
    dans ce cas. Résultat observé : `TypeError: Cannot read properties of null (reading 'push')`,
    rattrapée par le `try/catch` de `loadConfig`/`bootstrap()` (jamais bloquant pour le tableau de bord
    lui-même) mais empêchant `fillTable()`/la mise à jour locale du cache de s'exécuter. Corrigé par
    `if (_rawTables) _rawTables.push(tableId)` aux deux sites d'appel — une prochaine lecture
    (`listAllTablesCached`) refera de toute façon un appel réseau frais qui trouvera la table tout
    juste créée ; reconstruire un tableau tronqué ici aurait remplacé ce futur appel réseau par un
    cache incomplet, pire que ne rien faire.
    (b) Repéré en creusant POURQUOI ce crash n'apparaissait que de façon non déterministe d'un run à
    l'autre : `main.js:switchTable` appelle `store.clearFilter()`/`store.clearAdvancedFilter()` AVANT
    `loadConfig(tableId)`, alors que `currentTableId` est déjà posé — ces deux mutations déclenchent
    déjà un `render()` (abonné via `store.subscribe`) qui peut programmer une sauvegarde
    (`scheduleSave`, le filtre est vide donc en général un no-op, SAUF si une référence d'état a déjà
    changé entre temps). Son debounce (600ms) peut retomber PENDANT que le tout premier
    `tableExistsConfirmed('BI_Dashboard_Config')` de `loadConfig` est encore en train de réessayer
    (budget ~9,3s) : `saveConfig` appelle alors elle aussi `ensureConfigTableExists()`, un DEUXIÈME
    appel CONCURRENT pour la MÊME table pendant que le premier est encore en cours, chacun pouvant
    lancer son propre `AddTable('BI_Dashboard_Config', ...)` en parallèle — un risque de table orpheline
    dupliquée (le filet anti-collision de `AddTable` détecte bien la 2e tentative après coup, mais le
    principe même de deux créations concurrentes pour une table censée être unique par session est le
    vrai défaut). Corrigé en reprenant EXACTEMENT le mécanisme déjà utilisé par `getCurrentUserEmail()`
    (promesse mémorisée pour toute la session, `_currentUserEmailPromise`) : `ensureConfigTableExists()`
    mémorise désormais `_configTableExistsPromise` et la renvoie telle quelle à tout appel
    concurrent/suivant plutôt que de relancer son propre `AddTable`. Vérifié en Playwright contre
    `dev-tests/harness.html` (préremplissage d'une seule table utilisateur, document sans
    `BI_Dashboard_Config` préexistant) : avant le correctif, le crash et le double `AddTable` étaient
    reproductibles selon le timing exact (non déterministe d'un run à l'autre) ; après le correctif,
    le tableau de bord se stabilise de façon fiable, sans erreur console, après le budget de nouvelles
    tentatives (~9,3s, comportement attendu et déjà documenté par le bug #18 — pas quelque chose à
    "accélérer", seulement à sécuriser). Script Playwright ad hoc, non committé (voir §5 de CLAUDE.md).
27. **`dev-tests/harness.html` duplique entièrement le DOM du formulaire d'ajout de tuile plutôt que de
    charger `index.html`** [BUG RÉEL, trouvé en testant le radar "compétences en colonnes" du
    2026-11-02 dans le harnais] — CLAUDE.md §4 décrit le harnais comme chargeant "exactement les
    mêmes fichiers applicatifs" qu'`index.html` ("même DOM, même CSS, même chaîne de scripts JS"),
    une formulation qui laisse penser à un DOM PARTAGÉ alors qu'il s'agit en réalité d'une copie
    manuelle maintenue en parallèle. 3 champs ajoutés à `index.html` seul pour cette feature
    (`#tile-radar-mode-field`, `#tile-radar-axes-field`, les id `#tile-measure-field`/
    `#tile-agg-field` posés sur des `<div class="field">` jusque-là anonymes) étaient absents du
    harnais — `js/main.js` faisait alors `document.getElementById('tile-radar-axes-add')
    .addEventListener(...)` sur `null`, un `TypeError` qui interrompait l'exécution de TOUT le reste
    du script d'initialisation (aucun champ du formulaire ne répondait plus du tout, pas seulement
    les nouveaux). Corrigé en répliquant les 3 mêmes modifications dans `dev-tests/harness.html`.
    Leçon directement actionnable, déjà présente en mémoire de projet mais reconfirmée ici : toute
    modification de `index.html` qui touche à un id référencé par `js/main.js` doit être répliquée
    dans `dev-tests/harness.html` dans le MÊME changement, et vérifiée en ouvrant RÉELLEMENT le
    harnais (pas seulement `index.html`) — un test Node (`test-data.js`) ne peut pas détecter ce
    genre de désynchronisation puisqu'il ne charge aucun DOM.

28. **`prompt`/`confirm`/`alert` muets dans le cadre isolé de GFS : « + Page » et « Sauvegarder la vue » ne faisaient rien, les messages de validation/d'erreur étaient invisibles** [BUG RÉEL, trouvé lors de l'audit UI/UX du 18/11/2026 en chargeant `index.html` dans un `<iframe sandbox="allow-scripts">`] — sans `allow-modals`, `prompt()` rend `null` (le `|| ''` suivant donnait un nom vide, ignoré), `confirm()` rend `false` et `alert()` n'affiche rien, sans exception (au mieux un avertissement dans la console). Un test dans une page directe (harnais, Playwright par défaut) les voit pourtant fonctionner. Corrigé par `js/dialogs.js` (fenêtres du kit) ; test : parcours complet dans un cadre `sandbox="allow-scripts"`. Leçon : tout test d'une interaction qui passe par une API du navigateur soumise à permission doit aussi tourner dans un cadre sandboxé comme celui de l'hôte.
29. **Une tuile modifiée gardait l'ancien titre dans son en-tête, et un 2e clic sur « Modifier » rechargeait les anciennes valeurs** [BUG RÉEL, trouvé en testant les titres traduits ; reproduit contre `main` avant correction] — `buildTileElement(tile)` capturait l'objet `tile` de sa création dans les écouteurs, et l'élément est mis en cache (voir piège n°6 de CLAUDE.md) donc jamais reconstruit : après `store.updateTile`, l'en-tête n'était jamais réécrit et `startEditTile(tile)` rechargeait la version d'origine dans le formulaire. Même famille que le bug #12 (état figé dans une closure). Corrigé : les écouteurs relisent la tuile vive (`store.getState().tiles`) et `render()` réécrit le titre à chaque passage. Test : modifier une mesure, relire l'en-tête, rouvrir « Modifier » et relire le champ.
30. **« Aucune table dans ce document » affiché pendant tout le chargement, puis conseil de l'état vide perdu à vie** [BUG RÉEL, trouvé lors de l'audit UI/UX du 18/11/2026] — `render()` écrivait `status.noTables` dès que `currentTableId` était `null`, c'est-à-dire AVANT que `bootstrap()` ait fini de lire les tables ; et il le faisait par `emptyState.textContent = …`, qui supprimait le `<span data-i18n-html>` du conseil (même famille que le piège n°6 : reconstruire un DOM plutôt que le masquer). Corrigé par un état de connexion explicite et deux éléments distincts (conseil / statut) dont un seul est visible. Test : connexion ralentie, document sans table, échec puis « Réessayer ».
31. **Pastille « connectée » avec « 0 ligne » pendant que la configuration se crée** [BUG RÉEL, trouvé en écrivant le test de la pastille Données, lot 1 du 18/11/2026] — la table était déclarée connectée dès la lecture de ses lignes ; or sur un document neuf, créer `BI_Dashboard_Config` peut durer ~9 s (garde de course `tableExistsConfirmed`, voir CLAUDE.md §3) et pendant ce temps l'écran affichait la pastille et le conseil d'une table vide. Corrigé par `dashboardReady` : la table n'est « prête » qu'une fois sa configuration chargée. Test : `preseed-blank` (table sans configuration), attendre le compteur de lignes.
32. **Échap devait être pressé deux fois pour fermer le panneau « Données »** [BUG RÉEL, trouvé au 1er essai du menu, lot 1 du 18/11/2026] — l'ouverture donnait le focus au 1er champ, le sélecteur de table, dont le combobox ouvre sa liste au focus : le 1er Échap fermait la liste, le 2e le panneau. Corrigé : le focus va au panneau (ou à l'élément `data-autofocus`, ou au 1er `menuitem` d'un `role="menu"`), jamais d'office dans un combobox ; l'écouteur d'Échap est en phase de CAPTURE pour lire l'état de la liste avant que le combobox ne la ferme. Même famille que le piège n°11 de CLAUDE.md (clavier + combobox).
33. **« Ajouter la tuile », filtres avancés et commentaires ne faisaient RIEN dans le cadre isolé de GFS** [BUG RÉEL, trouvé en testant le panneau du lot 2 dans un `<iframe sandbox="allow-scripts">`, 18/11/2026] — le cadre n'a pas `allow-forms` : le navigateur journalise « Blocked form submission » et n'émet aucun événement `submit`, donc tout code branché sur `submit` est mort (même famille que le n°28 : `prompt`/`confirm` muets sans `allow-modals`). Les tests en page directe passaient. Reproduit sur le code fusionné du lot 1 via un worktree (9 tuiles avant, 9 après). Corrigé par `js/main.js:bindFormSubmit` (bouton `type="button"` + Entrée dans un champ texte) appliqué aux trois formulaires. Test : `t7-panel.js` / `t8-forms-frame.js` du scratchpad (non committés, voir ci-dessus), clic ET Entrée, page directe ET cadre isolé. Règle : tout nouveau formulaire passe par `bindFormSubmit`, tout nouveau test d'interface se rejoue dans un cadre isolé.
34. **Une aire empilée par année restait plate à 0 au-delà de 5 000 lignes** [BUG RÉEL, trouvé en ouvrant le modèle « Évolution » sur 5 760 lignes, consigne GFS 016, 18/11/2026] — `assembleSeries` (`js/data.js`) rangeait les séries dans un `Map` par dimension, puis cherchait chaque catégorie : or les catégories viennent du groupement de TOUTES les lignes (au-dessus de `DUCKDB_ROW_THRESHOLD`, donc par DuckDB-WASM, qui rend une dimension entière en BigInt, `2022n`) et chaque série de celui de SES lignes (sous le seuil, donc en JS pur, `2022`) ; `Map` ne confond jamais `2022n` et `2022`, toutes les séries tombaient à « pas de valeur » (légende juste, aucune erreur en console, aire à plat sur 0). Les tests Node d'origine n'avaient que des clés texte ; seul le rendu d'une table de plus de 5 000 lignes mélange les deux moteurs. Corrigé (PR #65) : clés comparées en texte, `null` gardant sa propre clé ; test Node `assembleSeries` avec catégories BigInt, séries en nombre, cas inverse, chaîne `'2022'` et `null` contre `'null'`. À re-vérifier à chaque nouvel endroit qui compare des dimensions venues des DEUX moteurs (`Map`, `===`, `indexOf`) : `String(a) === String(b)` (`sameValue`).

35. **« E,NameError » affiché comme auteur d'un commentaire** [BUG RÉEL, remonté par Antoine dans un vrai Grist, 18/11/2026] — la colonne de la table-sonde `BI_Dashboard_UserProbe` était une formule ordinaire ; `user` n'existe que dans une formule déclenchée, la cellule valait `NameError` et `fetchTable` la rend `['E','NameError']`, affiché tel quel dans un champ verrouillé (donc impossible à corriger à la main). Le mock ne simule pas le moteur de formules : invisible jusque-là. Corrigé : colonne déclenchée, validation de l'adresse, réparation des anciens documents (`ModifyColumn`). Test : `test-data.js` (faux `grist` dans un `vm`, 6 scénarios, mutation vérifiée : le test échoue sur l'ancien code).
36. **Infobulle du radar posée hors de la carte, jusque hors de l'écran** [BUG RÉEL, remonté par Antoine, 18/11/2026] — sans `confine`, ECharts place la bulle à côté du point survolé ; pour un radar de 224 px de haut elle sortait à x = −66 px et 72 px au-dessus de la tuile, avec des nombres bruts (« 8.504166666666666 »). Corrigé : `confineTooltip` sur toutes les options + formateur de radar. Test : survol de 5 points d'un radar, rectangle de la bulle comparé à celui de la tuile.
37. **Boutons Filtre / Vues / Exporter sans aucun nom accessible sous 900 px** [BUG RÉEL, trouvé en réécrivant le bouton Vues, 18/11/2026] — sous 900 px le libellé (`.bar-label`) passe en `display: none` et l'icône est décorative (`aria-hidden`) : le bouton n'avait ni nom ni infobulle pour un lecteur d'écran. Corrigé : `aria-label` (traduit) sur les trois ; le bouton Vues y met en plus la vue suivie et son état. Test : `t10-views.js` (nom accessible lu à 700 px).
38. **Infobulles en format anglais avec le bruit de flottant, langue de l'interface ignorée** [BUG RÉEL, remonté par Antoine sur un treemap, « 600,688.2299999992 », puis confirmé sur barres/courbe/camembert/cascade par l'audit de lisibilité du 18/11/2026] — `js/charts.js` ne formatait que KPI/radar/entonnoir/empilé/nuage de points (`fr-FR` figé, quelle que soit la langue), les infobulles par défaut d'ECharts affichaient la valeur brute (« 1,542,980.8799999997 », « 0.20472679998130852 »). Corrigé par `js/format.js` : un formateur par tuile, séparateurs de la langue, `valueFormatter` sur toutes les infobulles, Cascade avec une seule ligne signée (« Hausse : 172 597 » au lieu de « Baisse 0 » en plus). Test : `test-data.js` (module de format, absence de `Intl.NumberFormat`/`toFixed` dans `js/charts.js`) + survol de chaque type de tuile dans le vrai `index.html` (clair, sombre, fr/en, 6 000 lignes pour DuckDB/BigInt).
39. **Une valeur minuscule s'affichait « 0 » et des graduations d'axe se répétaient** [BUG RÉEL, audit de lisibilité du 18/11/2026] — la moyenne de 0,0006 d'une carte KPI valait « 0 » (2 décimales maximum, quelle que soit la valeur) ; l'axe d'une barre de 0,0001 à 0,0007 affichait sept fois « 0 », et 0,05 d'écart donnait « 0,1 » « 0,1 » (compact à 1 décimale). Corrigé : Automatique = 2 chiffres significatifs sous 0,1, `axis` à 3 chiffres significatifs. Test : `test-data.js` (graduations 0 -> 0,3 par 0,05 et 0 -> 0,0007 par 0,0001 toutes distinctes ; 0,000618 -> « 0,00062 »).
40. **Jauge illisible : libellés superposés, aiguille sur les libellés, valeur qui déborde** [BUG RÉEL, remonté par Antoine avec une capture, 18/11/2026] — arc de 270° d'environ 60 px de rayon portant 5 libellés et 5 traits, aiguille de 75 % du rayon par-dessus, valeur de 18 px fixes sous l'arc (« 3 266 234,27 » plus large que la jauge, coupée à gauche pour « -725 150,73 »). Reproduit à l'identique sur le jeu d'audit (clair, sombre, anglais). Corrigé : demi-cercle à géométrie calculée (`gaugeLayout`), bornes sous l'arc, valeur ajustée, `__refit` au redimensionnement. Test : `test-data.js` (invariants de géométrie sur 7 tailles de tuile, `niceCeil`, `fitFont`, câblage) + rendu aux tailles normale, étroite (330 px), agrandie, thème sombre, valeur de 20 caractères.
41. **Une tuile dont le type change en édition gardait l'élément (balisage, classe, instance ECharts) de l'ancien type** [BUG RÉEL, trouvé en testant la table plate dans un `<iframe sandbox="allow-scripts">`, 18/11/2026] — Modifier > Changer de type > Table sur une tuile Barres affichait bien la table, mais l'élément restait `tile-bar` et son instance ECharts restait attachée au conteneur dont le contenu venait d'être remplacé : le retour à un graphique se rattachait à un canvas détaché (vide, sans erreur) ; une tuile Texte devenue graphique n'avait plus de `.tile-chart`. Corrigé : `render()` compare `el.dataset.tileType` à `tile.type` et recrée l'élément. Test : bloc « tuile Table » de `dev-tests/test-data.js` (garde lue dans la source) + Playwright (Barres -> Table -> Barres, canvas non vide).
42. **Graphiques illisibles en thème sombre : quadrillage blanc, infobulle blanche, contour blanc autour des étiquettes** [BUG RÉEL, trouvé par l'audit de lisibilité du 18/11/2026] — `js/charts.js` ne fixait que les couleurs de série ; tout le reste venait du thème clair d'ECharts (quadrillage #E0E6F1, traits d'axe, fond d'infobulle, contour de texte blanc des étiquettes de camembert/entonnoir, bandes claires du radar). Corrigé par `finalizeOption` (jetons CSS) et `watchChartTheme` (rendu repris au changement de thème). Test : `test-data.js` (câblage) + captures des 12 types en sombre + changement de thème à chaud.
43. **Libellés d'axe coupés ou masqués, infobulle de la largeur d'une tuile** [BUG RÉEL, trouvé par l'audit de lisibilité du 18/11/2026] — le 1er libellé de « Tablette Graphique Professionnelle 12 pouces » sortait de la tuile à gauche et les 5 autres disparaissaient (intervalle automatique), « 200 k400 k600 k » se collaient sur une barre horizontale, un libellé d'entonnoir était coupé à droite, une infobulle d'un seul bloc de 300 px couvrait tout le graphique. Corrigé : libellés tronqués à la largeur d'une catégorie, graduations bornées, entonnoir en deux lignes, infobulle repliée. Test : captures avant/après à 330 px de large.
44. **Tuile Nuage de mots vide, sans explication, quand d3-cloud manque** [BUG RÉEL, trouvé par l'audit de lisibilité du 18/11/2026] — le message « indisponible » était ajouté sous un `<canvas>` de 150 px de haut dans une tuile de 224 px qui défile : invisible. Corrigé : le canvas est masqué tant que le message s'affiche. Test : tuile sans module `d3-cloud`.
45. **Une ligne de `BI_Dashboard_Config` pouvait exécuter du script dans le widget par l'identifiant d'une tuile** [BUG RÉEL, trouvé par la revue C-XSS-01 de l'audit `gwaudit`, 18/11/2026 ; prouvé dans Chromium avant correction] — `buildTileElement` (`js/main.js`) écrivait `data-tile-id="${tile.id}"` sans échappement et `js/charts.js` pose le même id dans ~14 sélecteurs CSS ; l'id d'une tuile vient de la configuration, qu'une autre personne du document peut avoir écrite (consigne GFS 005). Un id `x"><img src=x onerror=…>` exécutait le script (accès `full` : lecture et écriture de tout le document) et faisait lever « is not a valid selector » à chaque rendu. Le relevé de la consigne 005 ne couvrait que les valeurs de cellule : une chaîne qui vient de la configuration est une entrée tout aussi peu fiable. Corrigé à deux endroits : `store.setPages` (`js/state.js:sanitizePages`) ramène tout id relu à `[A-Za-z0-9_-]`, unique dans le rapport (même référence rendue quand rien ne change, donc aucune sauvegarde au chargement), et le balisage échappe (`escapeHtml(tile.id)`, valeurs du pivot comprises). Tests : Node (`dev-tests/test-data.js`, blocs « ids de tuile relus » et « défense en profondeur ») ; Playwright contre `dev-tests/harness.html` avec une VRAIE ligne `BI_Dashboard_Config` hostile préremplie (`__gristStubPreseed`) : **avant** `window.__xss = 1`, 2 nœuds injectés, 7 erreurs de page ; **après** 0, 0, aucune, les trois tuiles se dessinent. À rejouer pour tout nouvel endroit où une chaîne de la configuration (id, titre, nom de page ou de vue) est posée dans `innerHTML`, un attribut ou un sélecteur.
46. **Piste grise vide sous toute carte KPI sans objectif** [BUG RÉEL, vu en préparant les captures de l'annonce forum, 18/11/2026] — `.tile-kpi-goal { display: flex }` (css/style.css) bat l'attribut `[hidden]` (piège n°10 de CLAUDE.md), alors que `renderKpi` pose `goalEl.hidden = true` quand la carte n'a ni `target` ni `targetColumn` : la barre `.goal-bar` (fond gris) restait dessinée sous la valeur, sans texte. Quatrième cas du piège n°10. Corrigé par `.tile-kpi-goal[hidden] { display: none; }`. Test : `dev-tests/test-data.js` (bloc « Carte KPI sans objectif » : la règle existe, la piste naît cachée, `renderKpi` la cache/montre) + Playwright contre le vrai `index.html` SANS correctif injecté (KPI sans objectif : `display: none`, hauteur 0 ; KPI avec objectif : `display: flex`, 28 px).
47. **L'assistant de démarrage proposait PrixUnitaire (additionné) plutôt que Montant** [BUG RÉEL, vu en préparant les captures de l'annonce forum, 18/11/2026] — `js/advice.js:analyzeColumns` classait les mesures par score de valeurs puis par ordre des colonnes : sur la table de démo (`Quantite`, `PrixUnitaire`, `Montant`, `Objectif`), toutes les cartes d'accueil, le préremplissage « Barres » et le KPI prenaient `PrixUnitaire` en SOMME (la somme des prix de 5 760 lignes n'est rien). Les valeurs seules ne distinguent pas un prix d'un montant : indice tiré du nom (`isUnitPriceName`, mots coupés en camelCase/`_`/espaces/accents ; « Prix total », « Montant » ne sont pas des prix) -> pénalité de classement (3 points : derrière un montant à retours ou cases vides, pas derrière un petit entier ambigu) ET moyenne plutôt que somme (`aggFor`). Un prix reste mesure : seul, il est proposé, moyenné. Test : `dev-tests/test-data.js` (bloc « Assistant de démarrage », 4 ordres de colonnes, montant à négatifs, à cases vides, « Prix total », prix seul) + Playwright sur la démo v3 (avant : `PrixUnitaire` somme x3 ; après : `Montant` somme x3).
48. **Jauge : plus aucune graduation intermédiaire** [retour d'Antoine sur les captures du lot 2, 18/11/2026] — pour éviter le chevauchement DANS l'arc, le lot 2 n'avait gardé que les bornes ; l'échelle devenait illisible (aucun repère entre « 0 » et « 3,27 M »). Corrigé : graduations rondes à l'EXTÉRIEUR de l'arc, place réservée avant de dimensionner l'arc, retirées plutôt que de faire trop rétrécir l'arc ou de sortir de la tuile. Test : `test-data.js` (voir « Jauge, graduations extérieures ») + captures à 4 conditions. Leçon : un correctif qui supprime une information pour régler un chevauchement doit être relu comme une perte, pas seulement comme un succès visuel.
49. **Années compactées sur une jauge et un histogramme (« 2 k, 2,01 k », « 199… »)** [BUG RÉEL, relevé en revoyant les captures de la jauge, 18/11/2026] — `axis` compact dès 1 000 écrivait des bornes de 1990 à 2030 « 1,99 k, 2 k, 2,01 k, 2,02 k, 2,03 k » ; les classes d'un histogramme d'années étaient en plus tronquées à la largeur d'une barre (« 199… »). Corrigé : une échelle d'entiers de moins de 5 chiffres s'écrit en toutes lettres (`plainScale`/`forScale`), libellés de classes de largeur fixée. Test : `test-data.js` + captures (jauge années, jauge entiers, histogramme d'années et de montants). Leçon : une décision de format se prend sur l'échelle entière, jamais valeur par valeur.
50. **Radar avec légende : la légende « Élève / Moyenne du groupe » recouvrait le nom de l'axe du haut** [BUG RÉEL, vu en préparant les captures de l'annonce forum, 18/11/2026] — dans une tuile normale (zone de dessin 283 x 162 px) le radar de comparaison élève/moyenne gardait son centre à 50 % et son rayon à 62 % : le nom de l'axe du haut (« Lecture ») tombait sous la légende, posée en haut sur deux entrées de 25 px de symbole, et le polygone restait minuscule ; la capture du forum passait par la tuile agrandie pour s'en cacher. `GristBI.format.radarLayout(w, h, hasLegend)` (pure) réserve la bande de la légende (24 px), centre le polygone dans la place restante et borne le rayon pour que le nom de l'axe du haut commence sous la légende et celui du bas finisse dans la zone ; `finalizeOption` pose centre/rayon/`axisNameGap` en pixels quand il y a une légende (`instance.__refit` les recalcule au redimensionnement : tuile agrandie puis réduite) ; la légende est compacte (symboles 14 x 8, police 11) et défilante (`type: 'scroll'` : « Élève 042 — Dupont-Martin Jean-Baptiste » se parcourt par flèches au lieu de passer à la ligne sur le polygone). Correction annexe : `finalizeOption` remplaçait `legend.textStyle` entière au lieu de la fusionner (une légende qui règle sa police perdait la couleur du thème). Sans légende (une seule série) : réglage d'origine inchangé. Test : `dev-tests/test-data.js` (bloc « radar avec légende » : 9 tailles de zone, nom de l'axe du haut sous la bande de la légende, nom du bas dans la zone, rayon jamais au-dessus de 62 %, ancienne géométrie qui se chevauchait, câblage) + Playwright sur le radar d'orientation de démo (400 élèves) : tuile normale, agrandie, réduite, tuile de 298 px avec un nom d'élève de 38 signes.
51. **Onglets de page rognés quand le bouton Vues porte le nom de la vue suivie** [BUG RÉEL, vu en préparant les captures de l'annonce forum, 18/11/2026] — suivre une vue (« Focus En ligne ») écrit son nom dans le bouton Vues (186 px au lieu de 52) : les onglets, seul élément de la barre qui rétrécit, perdaient jusqu'à 70 px et « Segments » était coupé à 1100 et 1200 px ; avec 4 pages il restait une lettre. Deuxième défaut : le fondu de bord (`.overflows`) qui signale des onglets cachés restait FAUX, parce que `renderPageTabs` le mesurait AVANT `renderBookmarks` (qui pose le nom de la vue) — onglet coupé net, rien pour dire qu'il y en a d'autres ; même chose au passage en mode Édition (boutons en plus). `GristBI.appbar.fitTabsLevel` (pure) choisit de combien alléger la barre, à partir de la barre complète : palier 1 = sans le nom de la vue dans le bouton (la pastille « Vue » de la rangée des filtres et le nom accessible du bouton le disent aussi), palier 2 = sans les libellés des boutons (comme au-dessous de 900 px), GARDÉ seulement si les onglets tiennent alors (beaucoup de pages : les boutons gardent leur texte, les onglets défilent avec le fondu, désormais juste). `js/main.js:fitPageTabs` l'applique à la fin de `render()`, au changement de mode, au redimensionnement et par un ResizeObserver différé d'une image (jamais dans son propre rappel : « loop completed with undelivered notifications »). Test : `dev-tests/test-data.js` (bloc « Onglets de page rognés » : 5 scénarios de largeur, palier jamais gardé en vain, état final = palier rendu sur 2 x 41 besoins, ordre dans `render()`, câblage ; échoue sans le correctif) + Playwright sur la démo v3 (3 et 4 pages, fr/en, vue suivie) à 900, 1000, 1100, 1200, 1400 px, redimensionnement en direct, bascule Lecture/Édition : onglets entiers partout sauf 4 pages en Édition à 1200 px (231 px pour 431), où le fondu le dit.
52. **Un redimensionnement de la fenêtre faisait défiler la page (`scrollIntoView` de l'onglet actif)** [BUG RÉEL, introduit par la correction n°51 et vu par moi en reprenant les captures de l'annonce forum, 18/11/2026] — `fitPageTabs` rappelait `activeTab.scrollIntoView()` à chaque redimensionnement ; `scrollIntoView` fait aussi défiler le document et la barre est collante : une capture pleine page (qui redimensionne la fenêtre) laissait la page 232 px plus bas, la barre au milieu de l'image. Corrigé par `revealActiveTab` (défilement de la LISTE d'onglets seulement : `scrollLeft`). Test : `dev-tests/test-data.js` (`fitPageTabs` sans `scrollIntoView`, `revealActiveTab`) + Playwright : défilement de la page avant/après une capture pleine page (avant : 0 -> 232, après : 0 -> 0), onglet actif toujours entier en réduisant la fenêtre de 1400 à 800 px avec 4 pages en Édition. Leçon : un test de mise en page qui ne regarde que la largeur des onglets ne voit pas un effet de bord sur la page ; mesurer aussi `window.scrollY`.

53. **Le nom de l'axe de gauche d'un radar sortait de la tuile (première lettre coupée)** [BUG RÉEL, vu en reprenant les captures du forum et de la vitrine avec les nouveaux styles, 18/11/2026] — `finalizeOption` tronquait chaque nom d'axe à un tiers de la largeur de la tuile, sans regarder la place réelle entre le polygone et le bord : sur une tuile de 330 x 190 à 8 axes, « Montre Connectée » (axe de gauche) commençait à -15 px et perdait son « M », avec le style Standard comme avec Console. Corrigé par `GristBI.format.radarNameRoom` (place par axe : centré en haut et en bas, entre le polygone et le bord sur les côtés) et une coupe mesurée en pixels dans `js/charts.js`. Test : `dev-tests/test-data.js` (bloc « radarNameRoom ») + Playwright (radar de l'onglet « Analyse avancée » en Console, radar d'orientation à deux séries). Leçon : une capture déjà « validée » peut porter un défaut que seule une relecture de zones précises (les bords de chaque tuile) montre ; en reprenant des captures, regarder les bords et les coins de CHAQUE tuile, pas seulement l'ensemble.

54. **L'export Excel ne contenait aucun graphique** [BUG RÉEL, retour d'Antoine sur un vrai Grist, 18/11/2026 : « complètement cassé, pas de graphique »] — l'export écrivait UNE FEUILLE DE CHIFFRES BRUTS PAR TUILE (33 sur la démo v3, noms coupés à 31 signes, sommes en `3266234.2699999986`) : aucune image, aucune trace de la page. Corrigé par un classeur qui reflète le tableau de bord : une feuille par page, par tuile le graphique en image puis ses données. Test : `dev-tests/test-data.js` (feuilles par page, images et lignes réservées, bout en bout, sources de la photographie) + Playwright/LibreOffice sur la démo v3 (22 images, 17 types de tuile, filtre croisé). **Trouvé en route par le rendu LibreOffice, pas par ExcelJS** : un en-tête à retour à la ligne décalait les lignes sous les images déjà posées, et chaque image recouvrait le titre du bloc suivant (hauteurs de ligne désormais explicites, piège n°45 de CLAUDE.md). Leçon : un test qui relit le classeur avec la même bibliothèque que celle qui l'a écrit ne voit ni une image mal placée ni un texte rogné ; ouvrir le fichier dans un vrai tableur.

55. **L'export photographiait « Calcul… » et des cartes KPI à « – »** [BUG RÉEL, trouvé en refaisant les exports PDF/PPTX, 18/11/2026] — `whenSettled` ne suivait que les instances ECharts créées par `getOrCreateChartInstance` ; la jauge créait la sienne (`echarts.init` à part, sans `trackLoading`), et une carte KPI ou un tableau croisé n'ont pas d'instance : ils écrivent « – » tant que DuckDB calcule. Dans certains cas (première prise après un changement de page, tableaux de plus de 5 000 lignes) le fichier gardait le masque de chargement. Corrigé : chaque `echarts.init` passe par `trackLoading` et `renderTile` suit les rendus en vol (`trackPending`), un test Node compte les deux ; vérifié sur les pages de la démo (plus aucun « Calcul… », prise en ~400 ms au lieu de 4 à 5 s d'attente).

56. **L'export Excel empilait les tuiles et noyait les chiffres** [BUG RÉEL, 2e retour d'Antoine sur un vrai Grist, 18/11/2026 : « les tuiles sont en dessous les unes des autres… possible de garder la mise en page et d'avoir les données regroupées et plus utilisables ? »] — la 1re version de l'export (n°54) écrivait, par page, des blocs « titre + image + données » les uns sous les autres : ni la disposition ni le style de l'écran, des données éparpillées entre les images. Corrigé : une feuille « tableau de bord » par page (une image par tuile à la place que lui donne `layouts.slots`) + une feuille de données en tableaux Excel nommés. Test : `dev-tests/test-data.js` (ancres lues dans le XML, 5 dispositions, sans recouvrement ; tableaux ; liens) + `dev-tests/test-layouts.js` (`slots` contre les feuilles de style) + Playwright/LibreOffice sur la démo v3. **Trouvé en route** : le `hyperlink` d'ExcelJS est mal relu pour un lien interne (relation externe + `location` avec « # » : LibreOffice ouvre « fichier + fragment doublé ») — la formule `HYPERLINK` est la seule formule du classeur. Piège n°47 de CLAUDE.md.
57. **La politique de sécurité du contenu empêchait le widget de démarrer dans un vrai Grist** [BUG RÉEL, trouvé par Antoine dans un vrai Grist, 19/11/2026 : `EvalError: call to eval() blocked by CSP` dans `grist-plugin-api.js`, `grist` indéfini] — la balise `<meta http-equiv="Content-Security-Policy">` ajoutée le 18/11 (PR #133) n'avait pas `'unsafe-eval'`, et le fichier que Grist sert s'exécute par `eval`. Aucun essai ne l'a vu : `test-csp.js` lisait le texte de la politique (et exigeait l'absence de `'unsafe-eval'`), les passes navigateur posaient un faux `grist` sans `eval` et n'étaient pas dans le dépôt, et le vrai fichier n'est pas téléchargeable depuis l'environnement de développement. Corrigé (`'unsafe-eval'`) ; essai de non-régression : `dev-tests/test-browser.js` (le vrai `index.html`, un `grist-plugin-api.js` qui passe par `eval`, page directe + cadre isolé, échec sur toute erreur de console / violation de politique / requête hors site / `grist` indéfini, contrôle négatif sans `'unsafe-eval'`), lancé avec les autres par `sh dev-tests/run-all.sh` avant toute fusion et tout envoi vers un dépôt publié. Voir `CLAUDE.md` §7 piège n°51.
58. **Une page de table interne rangée sous la mauvaise page, par une course avec `AddTable`** [BUG RÉEL, trouvé en jouant le rangement des pages des tables internes dans un vrai Grist construit depuis les sources, 19/11/2026, avant fusion ; les essais de texte et le faux Grist ne le voyaient pas] — le widget crée ses trois tables d'affilée sur un document neuf ; le plan qui range `BI_Dashboard_Comments` avait été calculé sur un arbre lu AVANT que `AddTable` ajoute la page de `BI_Dashboard_UserProbe`, et ses positions « à la fin » (`null`) étaient résolues par le moteur APRÈS : la page de Comments passait sous UserProbe (indentation 2), la page du widget n'avait plus que Config pour enfant. Corrigé : positions explicites dans l'intervalle entre la fin du sous-arbre du parent et la page suivante, appels sérialisés (`_organizeChain`). Essais : `dev-tests/test-internal-pages.js` rejoue l'ordre fautif (lire, laisser `AddTable` ajouter une page, appliquer) ; une mutation « positions à `null` » le fait échouer. Voir `CLAUDE.md` §7 piège n°52.
59. **L'essai du navigateur comptait une annulation du `.wasm` de DuckDB comme une panne** [FAUX POSITIF DE L'ESSAI, relevé sur le PC d'Antoine (Windows, Chromium 1243, Playwright 1.63) le 19/11/2026 : « requête échouée : /js/vendor/duckdb/duckdb-eh.wasm -> net::ERR_ABORTED », en page directe et en cadre isolé, alors que DuckDB répondait] — `dev-tests/test-browser.js` rangeait tout `requestfailed` parmi les défauts. DuckDB-WASM lit son binaire par `fetch` -> `pipeThrough` -> `WebAssembly.instantiateStreaming` : la page ferme le flux avant son marqueur de fin, Chromium rapporte `net::ERR_ABORTED` AVEC une réponse reçue, ce qui arrive selon la machine (jamais sous Linux, d'où un essai vert dans le nuage). Reproduit à coup sûr en lisant le premier bloc du `.wasm` puis en annulant le lecteur. Corrigé : `isPageCancel` tolère seulement « annulée par la page, réponse reçue » (une remarque est écrite), l'essai rejoue cette annulation à chaque lancement et fige six cas de tri (refus de connexion, coupure, `ERR_BLOCKED_BY_CSP`, réponse jamais arrivée, restent des défauts) ; vu échouer sans la tolérance avant d'être accepté. **Trouvé en route** : `core.autocrlf=true` (Windows) convertit tout en CRLF, ce qui fait échouer `test-data.js` (`harness.html`) et `test-audit.js` (empreintes de `js/vendor/`) : `.gitattributes` (`eol=lf`, `js/vendor/** -text`). Voir `CLAUDE.md` §7 piège n°51 (f) et (g).

## Fragilité de test connue (PAS un bug produit — investiguée en profondeur, à ne pas re-diagnostiquer)

En rejouant la suite Playwright existante pendant le développement des filtres avancés, le script
`new-tile-types.js` (scratch, hors `dev-tests/`) a échoué de façon intermittente (~50% des essais)
sur SA propre assertion "cliquer un point du scatter doit cross-filtrer le KPI", alors qu'il passait
de façon fiable sur les commits précédents. Diagnostic complet (bissection par `git worktree` sur 3
commits, comparaison des positions pixel exactes, appel direct de `store.toggleFilter` en
contournant le clic physique) :

- Le store/rendu ne sont PAS en cause : appeler `store.toggleFilter` directement (sans passer par un
  clic Playwright) produit toujours le bon résultat, à 100%.
- La taille/position du conteneur `.tile-chart` et les positions pixel calculées par
  `convertToPixel` sont QUASI IDENTIQUES avant/après le travail sur les filtres avancés — pas un
  problème de mise en page causé par la nouvelle barre de filtres.
- La cause réelle : "Casque audio" et "Webcam HD" (2 des 5 produits de démo) ont des `Montant`
  agrégés proches (~1,2-1,4M, contre 0,8M/2,1M/5,2M pour les 3 autres) — sur un axe Y compressé dans
  une tuile de ~140px de haut, leurs points ne sont séparés que d'environ 5px, alors que le rayon par
  défaut d'un symbole ECharts (`symbolSize` par défaut, ~10px de diamètre) dépasse largement cet
  écart. Cliquer au centre EXACT du point "Casque audio" tombe alors à la limite du disque de
  "Webcam HD" (dessiné par-dessus, donc gagnant du hit-test) — un cas limite au pixel près, sensible
  à l'anti-aliasing/l'arrondi flottant du moteur de rendu, donc non déterministe d'une exécution à
  l'autre.
- **Ce n'est pas une régression de ce POC** : les données sont générées aléatoirement à chaque
  chargement (pas de seed), donc CE cas limite existait déjà avant les filtres avancés — il n'a
  simplement pas été tiré par le hasard lors des exécutions précédentes. Un vrai utilisateur cliquant
  sur un point qu'il voit clairement à l'écran ne rencontre pas ce problème ; deux points qui se
  chevauchent visuellement à l'écran sont de toute façon ambigus au clic, quel que soit l'outil BI.
- **Aucun changement de code applicatif fait suite à ce diagnostic** — noté ici pour ne pas
  re-invalider une session future à re-diagnostiquer le même faux signal. Si ce script scratch est
  un jour promu dans `dev-tests/`, son assertion scatter devrait cliquer sur un point choisi pour
  être géométriquement isolé (ex. le point avec le Montant le plus extrême), pas sur l'index 0 fixe.

## Design system (`css/style.css`, passe du 2026-09-15)

Pas des "tests" au sens classique (rien à automatiser côté assertions), mais une checklist de
vérification visuelle à refaire à chaque évolution notable du CSS ou d'un nouveau type de tuile :

- [x] Palette catégorielle validée colorblind-safe (skill `dataviz`, `references/palette.md`) —
  vérifiée via `scripts/validate_palette.js` avant intégration (worst adjacent CVD ΔE 9.1 clair,
  cible ≥8), pas choisie à l'œil. Utilisée à la fois dans `css/style.css` (tokens `--accent`, etc.)
  et `js/charts.js` (`CATEGORICAL_PALETTE`, camembert coloré par part, barres en une seule teinte
  cohérente avec l'accent puisque l'axe porte déjà l'identité des catégories).
- [x] Mode clair ET sombre passés en revue par capture d'écran (pas juste `prefers-color-scheme`
  déclaré dans le CSS sans jamais être regardé) 🌐
- [x] Formulaire en mode édition capturé (pas seulement l'état par défaut) — vérifie que les boutons
  "Modifier la tuile"/"Annuler" et les états actifs restent lisibles 🌐
- [x] Aucun sélecteur fonctionnel (id/classe lu par `js/*.js` ou les scripts Playwright) renommé —
  uniquement des valeurs de style affinées ; vérifié en rejouant toute la suite Playwright existante
  après la refonte (0 régression) 🌐
- [ ] Redimensionnement réel du panneau Grist avec le nouveau CSS ⬜ **[NON TESTABLE ICI]**, même
  limite que pour `ResizeObserver` plus haut.

### Icônes SVG (passe sobriété/intuitivité, 2026-09-29)

Remplacement des glyphes texte/emoji (◂ ▸ ✎ ✓ &times; ⚠️) par des icônes SVG en trait dessinées à la
main (`js/main.js:ICON_PATHS`, `stroke="currentColor"`) — mêmes contraintes que le reste du projet :
zéro dépendance tierce, rien à vendoriser.

- [x] Icônes visibles et correctement centrées en thème clair ET sombre (captures d'écran Playwright
  contre `dev-tests/harness.html`) 🌐
- [x] La couleur dynamique existante (survol, tuile en cours d'édition) continue de s'appliquer sans
  changement JS — `currentColor` hérite automatiquement de la couleur du bouton parent 🌐
- [x] `manualSort` absent des listes Dimension/Mesure/Filtre avancé après le correctif du bug #19,
  vérifié en ouvrant réellement chaque combobox (pas seulement le test Node) 🌐
- [x] Aucun sélecteur fonctionnel renommé (mêmes id/classes qu'avant, seul le contenu HTML des
  boutons change) — vérifié en rejouant `node dev-tests/test-data.js` (aucune assertion ne dépend du
  contenu de ces boutons) ✅

### Panneau Réglages / Crédits / logo / licence GPL v3 (2026-09-29)

Bouton « Réglages » (`#open-settings`) + logo Grist Factory dans `.topbar-info`, ouvrant un panneau
« Crédits » (`#settings-modal`, Auteur/Site/Licence/Bio) — voir HYPOTHESES.md pour le détail des 3
décisions d'Antoine (logo/Crédits/GPL accepté, Manrope refusé, bilingue déplacé vers un fil dédié).

- [x] Logo et bouton Réglages visibles, en dernier dans `.topbar-info` (aucun contrôle existant
  déplacé) 🌐
- [x] Clic sur Réglages ouvre le panneau (`hidden` retiré, `display:flex` effectif) 🌐
- [x] Clic sur Fermer masque le panneau (`hidden` réappliqué) 🌐
- [x] Clic sur le fond de l'overlay NE ferme PAS le panneau (même convention que
  `publipostageGrist`, vérifié explicitement plutôt que supposé) 🌐
- [x] Lien Licence pointe vers `github.com/lombre33/Grist-BI/blob/main/LICENSE` et affiche
  « GNU GPL v3.0 » 🌐
- [x] Couleurs correctes en thème sombre (`prefers-color-scheme: dark`) — vérifié par lecture des
  styles calculés ET échantillonnage de pixels sur la capture d'écran (fond de carte `#1a1a19`,
  texte quasi blanc `rgb(222,222,222)`), pas seulement à l'œil sur la vignette : une première lecture
  visuelle de la capture avait semblé montrer une carte claire, contredite par les valeurs réelles —
  piège méthodologique à garder en tête (juger une image sombre par un aperçu compressé peut tromper
  l'œil, revérifier par les pixels/valeurs calculées en cas de doute) 🌐
- [x] `node dev-tests/test-data.js` toujours vert après ce lot (aucune fonction pure touchée) ✅
- [ ] Rendu dans une vraie iframe Grist ⬜ **[NON TESTABLE ICI]**

59. **Des suggestions de tuiles absurdes sur des tables réalistes** [BUG RÉEL, trouvé en faisant tourner `suggestTiles` sur dix tables de référence, 25/11/2026, demande d'Antoine : « beaucoup plus intelligent »] — (a) une colonne Référence (numéro de ligne) devenait « Somme de Client », courbe « Client par Date », KPI « Client total » ; (b) une liste de choix donnait un anneau de parts `L,cadeau,bio` ; (c) des notes sur 20 étaient additionnées, proposées en axe (« Maths par Français », « Maths par Maths ») et en anneau de sommes, et le radar n'était jamais proposé (colonnes rangées en « petit entier ») ; (d) sur 300 000 lignes triées par date, le profil ne lisait que les 20 000 premières (2 canaux sur 3, une année sur six) ; (e) une année de dates donnait une courbe au jour (300 points). Corrigés dans `js/advice.js` (type Grist réel, notes reconnues par leurs sœurs ou leur nom, échantillon réparti, courbe par mois) ; essai : `dev-tests/test-advice.js` (propriétés « jamais absurde » sur le corpus `dev-tests/lib/advice-corpus.js`, chaque bloc vu échouer sur le code d'avant). **Non vu dans un vrai Grist** : la forme réelle de `type`/`widgetOptions` dans `_grist_Tables_column` (piège n°26).
60. **Des suggestions du niveau 2c fausses ou muettes, trouvées par leurs propres essais avant fusion** [BUG RÉEL, 25/11/2026, niveau 2c de l'intelligence des suggestions ; aucun n'a été livré] — (a) un calendrier proposé sur du **hasard** parce que le tirage de 20 000 lignes retirait des jours (un jour que l'échantillon n'a pas touché passait pour un jour sans activité : « semaine à jours vides ») — le calendrier se calcule maintenant sur TOUTES les lignes (`ctx.allRows`) ET exige un rapport de corrélation `eta2` d'au moins 0,05 ; l'essai joue 28 000 jours d'une ligne dont un pas de 1,4 retire toujours les mêmes jours de la semaine ; (b) une carte de chaleur (et un soleil) **jamais proposés** sur une table sans colonne d'identifiant : quand on COMPTE les lignes, la « colonne » de comptage est la première colonne de la table (`countColumn`), que le filtre `d.id !== m.column` écartait des axes — une table de deux catégories n'avait plus qu'un axe, et les essais d'éligibilité NÉGATIFS (deux colonnes sans lien) passaient pour rien ; les corpus d'avant avaient une colonne identifiant qui masquait le défaut ; (c) la **mesure d'une cible** était la première vraie mesure venue : un numéro de mois qui précédait le réalisé donnait une atteinte de 0,6 % et plus aucune progression — la mesure est maintenant celle dont l'atteinte globale est plausible (20 % à 500 %) ET la plus proche de 100 % ; (d) la miniature du calendrier était normalisée sur le plus gros jour de TOUT l'historique : un pic ancien pâlissait les douze semaines affichées (« le plus gros jour est plein » échouait) — normalisée sur le plus gros jour AFFICHÉ ; (e) « Realise atteint 100 % de la cible » pour 99,6 % : un objectif manqué est plafonné à 99 %. Chacun a son essai dans `dev-tests/test-advice-types-time-grid.js` ; les dix-huit fautes volontaires de la liste de `CLAUDE.md` §5 y sont vues. Leçon : **un essai négatif doit d'abord être vu RÉUSSIR dans le cas positif voisin** (la même table avec un lien net doit sortir une carte de chaleur), sinon il passe pour de mauvaises raisons.

61. **« Compléter ce tableau de bord » : un doublon à sens unique et un focus perdu, trouvés par leurs propres essais avant fusion** [BUG RÉEL, 25/11/2026, niveau 3a de l'intelligence des suggestions ; aucun n'a été livré] — (a) les clés de question étaient SYMÉTRIQUES : un chiffre clé nu et un chiffre avec objectif de la même mesure partageaient une clé, donc le chiffre nu déjà posé faisait écarter le chiffre avec objectif (« doublon ») alors qu'il apporte l'objectif ; seule la PREMIÈRE clé d'une suggestion est la question qu'elle pose, les suivantes sont ce qu'une tuile posée dit en plus (`isAsked`) ; trouvé par l'essai « un chiffre nu ne couvre pas le chiffre avec objectif », avant tout rendu ; (b) après « Ajouter », le focus restait sur `<body>` : la demande de focus partait avant que la liste soit recalculée, vers un bouton de la liste d'avant (cachée) — `renderCompletion(afterPaint)` donne le focus une fois la liste dessinée ; trouvé en jouant le panneau dans Chromium, aucun essai de texte ne le voit. Chacun a son essai dans `dev-tests/test-advice-complete.js` ; les seize fautes volontaires de la liste de `CLAUDE.md` §5 y sont vues — la 16e, « bonus de manque à 0 », n'était vue par aucun essai avant l'ajout d'un cas où un manque réel doit passer devant une tuile plus forte qui n'en comble aucun. Leçon : **un seuil ou un bonus ne se teste pas en relisant la constante du module** (une faute pourrait l'abaisser) : l'essai écrit le nombre qu'il exige, ou un classement qui ne tient que si le bonus existe.

62. **« Que faire avec cette colonne ? » : un clic de souris perdu, trouvé par un VRAI clic avant fusion** [BUG RÉEL, 25/11/2026, niveau 3c de l'intelligence des suggestions ; non livré] — la personne choisit une colonne dans le champ à autocomplétion, des cartes apparaissent ; un clic sur « Ajouter » ne posait RIEN. Cause : un champ à autocomplétion déclenche un 1er événement `change` (le choix du combobox) et le navigateur en déclenche un 2e à la PERTE DU FOCUS, quand l'appui de souris sur le bouton déplace le focus ; le 2e `change` refaisait la liste, donc retirait le bouton entre l'appui (`mousedown`) et le relâchement (`mouseup`) : le `click` n'avait plus de cible. Aucun essai de texte ni de Node ne le voit : seul un clic de souris réel de Playwright (`page.click`, appui puis relâchement) l'a montré. Corrigé par `columnResultsAreFresh` (colonne, lignes, langue et tuiles posées identiques = un `change` ne refait rien) ; l'essai de câblage de `dev-tests/test-advice-column.js` vérifie que la garde existe (fonction `columnResultsAreFresh`, test à l'entrée de l'écouteur) et `dev-tests/test-browser.js` rejoue le geste réel dans la page directe ET dans le cadre isolé, sous la politique de sécurité. Trois autres défauts du même lot, trouvés avant fusion : « note sur 1 » dit d'un pourcentage, aucune réponse sur des données ternes (garde : tuiles ternes gardées quand une colonne est choisie, seuil à 2), champ non vidé à la fermeture du panneau. Leçon : **tout ce qui reconstruit une liste en réaction à un `change` doit comparer d'abord à ce qui est AFFICHÉ**, et un geste de souris se teste avec un vrai clic du navigateur.
63. **Une erreur de saisie sur le champ « Table » fermait le panneau « Ajouter une visualisation » et vidait le formulaire** [BUG RÉEL, 26/11/2026, lot 2 de « Colonnes de toutes les tables » ; trouvé par le scénario « table illisible » de Chromium avant fusion, non livré] — choisir une table illisible puis cliquer « Ajouter » : le message sous le champ n'apparaissait pas, le panneau se fermait et le champ revenait à la table de travail. Cause : `showFormErrors` donne le focus au premier champ fautif puis envoie un Échap synthétique pour refermer la liste du combobox qui s'ouvre au focus ; la liste du champ « Table » s'ouvrait APRÈS une attente (`beforeOpen` asynchrone qui relisait les tables), l'Échap arrivait donc sur une liste pas encore ouverte, et le gestionnaire du panneau (« Échap ferme le panneau, sauf si une liste de combobox est ouverte ») fermait le panneau. Aucun essai de texte ne le voit : seul un VRAI envoi du formulaire dans Chromium l'a montré (trois pistes écartées avant : dialogue d'erreur encore ouvert, `hidden` du kit, ordre des appels). Corrigé : la liste s'ouvre tout de suite (aucun `beforeOpen`), elle se relit à l'ouverture du panneau et à la prise de focus (sans rien reposer quand elle est identique : un champ strict efface un texte en cours de frappe quand on lui repose des options) ; `dev-tests/test-tile-tables.js` fige les deux points dans les sources et `dev-tests/test-browser.js` pas 11 rejoue le geste (page directe ET cadre isolé). Leçon : **tout champ qui ouvre une liste après une attente échappe aux mécanismes qui supposent une liste ouverte tout de suite** (Échap synthétique, focus d'erreur) ; et un message d'erreur « sous le champ » se vérifie dans le DOM après un vrai clic, pas dans `readTileForm`.

64. **Une tuile d'une autre table masquait les propositions de la table de travail** [BUG RÉEL LATENT, trouvé en préparant le lot 3 de « Colonnes de toutes les tables », 26/11/2026 ; jamais signalé par une personne, corrigé avant d'être vu] — depuis le lot 2 (une visualisation garde sa table), « Pour compléter », « Que faire avec cette colonne ? » et « Ajouter une page entière » recevaient les tuiles de TOUTES les pages sans distinguer leur table : une tuile « Montant par Région » posée sur `Clients` faisait croire que la même question était déjà posée sur `Ventes` (les propositions de `Ventes` disparaissaient), et comptait comme « lisant déjà » une colonne `Nom` de `Ventes`. Aucun essai ne le voyait : aucun document d'essai n'avait deux tables aux colonnes de même nom. Corrigé : `js/advice-tables.js:tilesOf` donne à chaque table SES tuiles et `js/main-panel.js:tilesOfWorkingTable` ne compte que celles de la table de travail pour « Que faire avec cette colonne ? » et « Ajouter une page entière » ; `dev-tests/test-advice-tables.js` fige les deux sens (une tuile d'une autre table ne masque rien ici, une tuile d'ici ne masque rien ailleurs, 4 versions fautives vues) et le câblage dans les sources. Leçon : **tout calcul qui compare des colonnes par leur nom doit savoir de quelle table elles viennent** ; un jeu d'essai à deux tables dont les colonnes portent les mêmes noms est le seul qui le montre.
65. **Un champ strict vidé prenait sa 1re colonne d'office, et une frappe s'y ajoutait** [BUG RÉEL, trouvé par le scénario Chromium du lot 3C avant fusion, 26/11/2026 ; non livré] — en passant d'une table à l'autre dans « Que faire avec cette colonne ? », le champ « Colonne » (combobox strict sans « aucun ») recevait de `setOptions` la 1re option de la nouvelle liste : il affichait « Equipe » SANS aucun résultat dessous, une frappe s'y AJOUTAIT (« EquipeRegi », aucune correspondance, Entrée sans effet) et sortir du champ vide le lui rendait (`lastValidValue`). Un défaut de l'état initial du champ (déjà vrai à la première ouverture du panneau) que le changement de table rendait visible à chaque clic. Corrigé par `setOptions(…, { keepEmpty: true })` (un champ vide le reste), demandé par ce seul champ. Gardé par `dev-tests/test-linked-columns.js` (combobox) et le scénario « une autre table pour « Que faire avec cette colonne ? » » de `dev-tests/test-browser.js`.

66. **La table de configuration naissait à l'ouverture, avant tout geste** [BUG RÉEL, signalé par GFS (consigne 033, 01/12/2026) après avoir rejoué l'app dans un vrai Grist ; corrigé le 01/12/2026] — `loadConfig`/`loadConfigById` appelaient `ensureConfigTableExists`, donc un document sans `BI_Dashboard_Config` la recevait (vide : six colonnes, zéro ligne) dès l'ouverture, à l'insu de la personne ; la règle de GFS (création d'une table seulement avec le geste de la personne ; « Nouveau n'écrit plus rien ») n'était pas tenue. Aucun essai ne le voyait : ils lisaient la table APRÈS un geste, ou la créaient eux-mêmes. Corrigé : lire ne crée plus (`configTableExistsForRead`), seul `saveConfig` crée, le contrôle d'existence gardé contre la course (`tableExistsConfirmed`) est fait une fois et partagé (`probeConfigTable`). **Test qui compte** : `dev-tests/test-config-birth.js` + le scénario Chromium « birth ». Voir `HYPOTHESES.md` (« La table de configuration ne naît qu'au premier geste ») et `CLAUDE.md` §7 piège n°59. Non expliqué : sur `0d39c4b` la table naissait aussi à l'ouverture dans le faux Grist du dépôt.

67. **Deux modes dans une même page : l'ambiance suivait Grist, la feuille de style suivait le système** [BUG RÉEL, signalé par GFS (consigne 035, 03/12/2026) après avoir rejoué l'app dans un vrai Grist ; corrigé le 03/12/2026, `be8c5b8`] — avec une ambiance de GFS (Pop, Papier, Brut, Comme Grist), le kit pose les dix-neuf jetons du mode de Grist (`Theme.isDark()`), mais `css/style.css`, `css/dash-styles.css` et l'observateur de `js/main.js` ne lisaient que `prefers-color-scheme` : Grist en sombre sur un système en clair (ou l'inverse) donnait un fond d'ambiance sombre et des textes de la feuille pensés pour le clair (1,75:1 à 2,04:1 : la phrase « Quelle question voulez-vous poser à vos données ? », les aides des cartes de type, les titres des Réglages). **Pourquoi aucun essai ne le voyait** : `dev-tests/test-styles.js` lisait les blocs `@media (prefers-color-scheme: dark)` et les exigeait (il verrouillait le défaut), et les essais navigateur jouaient toujours un système et un Grist du même mode. **Garde** : `dev-tests/test-styles.js` (aucune règle ne lit la requête média sans écarter `data-theme` et `data-grist-appearance`, chaque bloc sombre a un jumeau de mêmes valeurs ; trois mutations vues : valeur différente, garde retirée, observateur sans `data-grist-appearance`) et `dev-tests/test-browser.js` « un seul mode de couleur » (18 cas de mode, graphique redessiné, contraste de chaque texte du panneau et des Réglages dans les deux sens, avec et sans les jetons de Pop ; vu échouer sur `fa92426` : 31 textes sous 4,5:1 avec Pop). **Le même essai a trouvé un second défaut, sans rapport avec le mode** : le bouton de table enfoncé de « Que faire avec cette colonne ? » posait `--on-accent` sur `--accent` (4,42:1 en clair, 3,06:1 avec Pop en sombre), visible seulement avec deux tables ; il prend `--fill` comme les autres boutons pleins. Piège d'essai : `getComputedStyle(...).backgroundColor` rend `color(srgb 0.16 0.47 0.84)` pour un `color-mix()`, pas `rgb(…)` : un mesureur de contraste qui ne lit que `rgb()` ignore ces fonds et trouve des boutons « à 1:1 ». Voir `HYPOTHESES.md` (« Un seul mode de couleur ») et `CLAUDE.md` §7 piège n°60.

68. **La tuile « Table plate » devenue une pilule : le badge de table portait le nom de classe d'un type de tuile** [BUG RÉEL, vu sur les captures « avant » du chantier d'habillage (03/12/2026), présent depuis le lot 2 de « Colonnes de toutes les tables » (26/11/2026) ; corrigé dans le Lot 1 de l'habillage]. `main-render.js` pose `tile tile-${tile.type}` sur chaque tuile, donc `tile tile-table` sur une Table plate ; le badge « Table lue par la tuile » s'appelait `.tile-table` (`max-width: 45 %`, `border-radius: 999px`, `white-space: nowrap`, fond et trait de pastille) : la tuile entière prenait ses règles et s'affichait en pilule de 156 px, titre rogné, sans erreur. Aucun essai ne la voyait : ils posaient le badge sur des tuiles de barres, jamais une Table plate à côté d'une autre tuile. **Corrigé** : le badge est `.tile-source-table` ; `dev-tests/test-tile-tables.js` refuse un badge qui porte le nom de classe d'un type de `TYPE_CARDS` et une règle `.tile-table` de `css/style.css` ; `dev-tests/test-browser.js` (pas 2) mesure la largeur et le rayon de la tuile `t-table` face à `t-bar` (mesuré dans Chromium : 156 px et `999px` avant, 347 px et `8px` après ; le contrôle Node a été vu échouer sur le nom d'avant, le contrôle navigateur n'a été rejoué que sur le code corrigé).
69. **Un rapport vierge recevait une ligne de plus par geste fait pendant sa première écriture** [BUG RÉEL, trouvé en jouant la règle 16 « toujours enregistré » (consigne GFS 036, 10/12/2026), présent depuis la consigne 007 (rapport vierge, jeton `'new'`) ; corrigé par la file d'écriture `js/save-queue.js`]. `scheduleSave` capturait `reportId: currentReportId` au geste ; tant que la première écriture d'un rapport vierge n'avait pas fini (elle peut attendre ~9,3 s la garde contre la course, ou un serveur lent), `currentReportId` valait encore `'new'` et chaque geste espacé de plus de 600 ms lançait sa propre écriture : `saveConfig(..., 'new')` = un `AddRecord` de plus, donc une ligne de plus dans `BI_Dashboard_Config` par geste (trois gestes = trois rapports « Rapport N » identiques à l'ouverture suivante), et deux écritures couraient en même temps. Test : Chromium, page directe ET cadre isolé (`savedScenario`), faux Grist à écritures lentes (`__gristStubWriteDelayMs = 1500`), `openBlankReport()` puis trois vrais clics de style espacés de 0,8 s : UNE ligne de plus, `AddRecord` vu une fois, jamais deux écritures en même temps ; **vu échouer sur l'ancien code** (quatre lignes au lieu de deux, deux écritures simultanées). `node dev-tests/test-save-queue.js` en fige la cause (une file, une écriture à la fois, numéro de série d'un rapport vierge, ligne adoptée). Un essai qui espace ses gestes de MOINS de 600 ms ne voit pas ce défaut (l'ancienne minuterie les fusionnait) : la 1re version du scénario ne le voyait pas, c'est en la rejouant sur l'ancien code qu'on l'a su.
70. **Une cascade dont le cumul passait sous zéro dessinait ses marches du mauvais côté** [BUG RÉEL, trouvé en écrivant la cascade du module graphique commun (10/12/2026), présent depuis la tuile « Cascade » ; corrigé dans `js/data.js:waterfallSeries` et `js/charts.js`]. ECharts empile les valeurs positives et négatives chacune de leur côté de zéro ; `waterfallSeries` donnait une base négative et une marche positive, donc sur +10, −25, −5, +30 les trois marches du milieu partaient toutes de zéro vers le haut (capture). Corrigé en répartissant base et marche de part et d'autre de zéro (`below`, `null` tant que le cumul reste positif). Tests : `dev-tests/test-data.js` (7 jeux, l'intervalle visible de chaque marche couvre exactement celui du cumul des deux côtés), `dev-tests/test-graphique-formes.js` (le module et Grist BI donnent les mêmes séries sous zéro) et `dev-tests/test-graphique-navigateur.js` (deux tuiles dont le cumul passe sous zéro, 0 pixel de différence, JS et DuckDB). Vu échouer avec l'ancienne `waterfallSeries`.
71. **Une classe d'histogramme comptait une ligne que son filtre de plage ne retenait pas, et un booléen passait ce filtre** [BUG RÉEL, trouvé en comparant l'histogramme du module à celui de Grist BI (10/12/2026) ; corrigé dans `js/data-tiles.js:histogramBins` et `js/data.js:matchesFilter`]. (a) Sur une colonne comme 0,0001 + i x 0,00002 le maximum (0,0008800000000000001) dépasse de 1e-19 la dernière borne arrondie (0,00088) : la classe comptait la ligne, son filtre de plage `[min ; max]` ne la retenait pas, et cliquer la classe filtrait une ligne de moins que son compte. La dernière classe est maintenant étendue au maximum des données. (b) `matchesFilter('range')` laissait passer les booléens (`Number(true)` = 1) alors que l'histogramme les ignore ; ils sont refusés comme une cellule vide. Tests : `dev-tests/test-data.js` (jeu bruité à 60 classes demandées, quatre autres jeux décimaux, booléens ; le nombre de classes demandé compte : sans lui la grille s'arrête avant le maximum et le bug ne se voit pas) et `dev-tests/test-graphique-formes.js` (130 comparaisons, maintenant `deepStrictEqual` au lieu de « au bruit de flottant près »). Vu échouer sans la correction (« classe [0.00086 ; 0.00088] : le filtre retient autant de lignes que le compte », 1 !== 2).
72. **La phrase « 55 % de l'objectif (74 258) » d'une jauge était coupée à « 55 % de l'objectif » dans toute tuile de 224 px** [BUG RÉEL, trouvé par le scénario Chromium en écrivant le lot 3 de « Objectifs et cibles » (10/12/2026), jamais publié ; corrigé dans `js/charts-targets.js:gaugeGoalGraphic`]. La place de la phrase était celle de la valeur (`valueMaxWidth` = 1,4 x le rayon de l'arc, ~150 px), alors que la phrase se pose SOUS la valeur et peut occuper la largeur de la tuile ; la version courte (sans l'objectif) s'affichait donc partout, et la personne ne voyait jamais l'objectif écrit. Les essais Node n'avaient aucun moyen de le voir : ils jouaient le dessin avec une mise en page choisie à la main. Place = `max(valueMaxWidth, 2 x cx - 16)`. Tests : `dev-tests/test-targets-gauge.js` (tuile de 300 px : phrase entière ; tuile de 130 px : phrase courte ; tuile de 60 px : police à 9 px ; version fautive « place limitée à l'anneau » vue) et `dev-tests/test-browser.js` (`TEST_BROWSER_ONLY=gaugehist` : le texte de la tuile contient « % de l'objectif (74 258) »).
73. **Des libellés remis à leur texte de départ par la traduction de la page : le bouton du mode disait « Modifier » en plein mode Édition** [BUG RÉEL, mesuré par l'audit de l'interface (23/12/2026), corrigé le même jour] ✅ `js/i18n.js:applyTranslations` réécrit le texte de tout élément qui porte `data-i18n`, à chaque appel (changement de langue, mais aussi chaque dessin d'un bloc traduit). Quatorze libellés portaient cet attribut alors que le code écrit AUSSI leur texte selon l'état : le bouton du mode (« Modifier » / « Terminer »), les libellés de champ qui changent avec le type de tuile (« Dimension » / « Lignes »…), le bouton d'ajout de l'extension PDF. Selon l'ordre des appels, l'un effaçait l'autre. **Correctif** : l'attribut est retiré de ces éléments ; le code qui connaît l'état est le seul à écrire leur texte, dans la langue courante, et il est rappelé au changement de langue. **Essais** : `dev-tests/test-interface-audit-4.js` refuse un `data-i18n` sur ces éléments, et le scénario `audit4` relit chaque libellé après un nouveau dessin, pour les 23 types de tuile, fr et en.
74. **Les flèches ▲ ▼ d'une colonne de table plate redevenaient cliquables au rendu suivant** [BUG RÉEL, trouvé en rejouant le scénario Chromium du lot 4 de l'audit de l'interface après sa fusion avec les composants communs du kit (23/12/2026), corrigé le même jour] ✅ `js/main-render.js:setTableDependentControlsEnabled` grisait ou dégrisait TOUS les boutons du formulaire à chaque `render()` (raison vide quand une table est connectée), y compris les flèches que `renderColumnsPicker` grise pour LEUR raison (« Déjà en première position. », « Déjà en dernière position. ») : le même nœud perdait `gf-greyed`, `aria-disabled` et `title` au rendu suivant, un texte du panneau changeait d'un rendu à l'autre et la flèche du haut de la première colonne devenait cliquable sans rien faire. Le grisé « pas de table » ne touche plus `.col-move`. ✅ `dev-tests/test-composants.js` (le câblage + une version fautive de plus : 44 vues sur 44) ; `dev-tests/test-browser.js` `auditLot4Scenario` (« un rendu ne change aucun texte du panneau », page directe ET cadre isolé). **Même passage, pas un défaut du produit** : le scénario de l'ouverture lente lisait `#empty-state-status`, alors que depuis l'écran vide du kit la forme courte « Connexion… » est le titre et la phrase qui explique le texte ; l'essai note maintenant chaque phrase visible dans l'ordre où elle apparaît.
75. **La légende d'un calcul dans le temps restait en français dans l'interface anglaise** [BUG RÉEL, trouvé en changeant les mots de l'interface (audit de l'interface, changement 11, 23/12/2026), présent depuis la livraison des calculs dans le temps, corrigé le même jour] ✅ `js/data.js:measureSeriesForTile` rendait les noms de série écrits en français (« Cumul », « Cumul annuel (YTD) », « Valeur », « N-1 ») et `js/charts-extra.js:renderMeasureChart` les posait tels quels dans la légende et l'infobulle, quelle que soit la langue. Le calcul rend maintenant aussi la CLÉ du texte (`labelKey`), que l'écran traduit ; les fichiers exportés gardent le français, comme tous leurs en-têtes. Tests : `dev-tests/test-interface-audit-5.js` (la clé existe pour chaque série, la légende passe par elle) et `TEST_BROWSER_ONLY=audit5` (légende d'une vraie tuile lue en fr puis en) ; tous deux vus échouer avec la légende figée.

70. **Un refus de GFS à « Ajouter l'extension » ne se disait nulle part, et une personne qui n'avait pas la bonne extension restait sans issue** [BUG RÉEL, trouvé en lisant la consigne GFS 039 « jamais d'impasse » puis en jouant le geste, 10/12/2026] : `GristBI.extensions.requestInstall` avalait toute erreur du kit (`GFS_REFUSE` d'un GFS qui ne permet pas l'appel, `GFS_INCONNU` d'un GFS plus ancien, pas de réponse) et rendait `'inactive'`, comme si la demande avait été prise : la carte de type grisée et le bouton de la tuile ne faisaient alors RIEN d'écrit ni de visible (une phrase « l'extension n'est pas encore ajoutée » restait là, sans autre issue). Même défaut pour le choix d'une personne à taguer qui échoue (écrit en console seulement). Corrigé : `requestInstall` rend `'refused'` pour tout échec autre que l'annulation de la personne (`GFS_ANNULE`, rien à dire), et l'app ouvre la fenêtre `ext.install.failed.*` qui envoie vers « Apps et extensions » ; `choosePerson` en échec propose « Réessayer ». Test : `dev-tests/test-browser.js`, scénario « jamais d'impasse : hosted » (faux GFS qui répond à `installer` d'après une file : succès = aucune fenêtre, `GFS_ANNULE` = aucune fenêtre, `GFS_REFUSE` en français et en anglais, `GFS_INCONNU` = la fenêtre qui nomme « Apps et extensions »), plus `node dev-tests/test-dead-ends.js` (`requestInstall` : seule l'annulation ne se dit pas ; la carte de type, le bouton de la tuile et la fenêtre des mots-clés disent un refus) et `node dev-tests/test-data.js` (`'refused'` après un rejet simple, `'inactive'` après `GFS_ANNULE`). **Jamais vu avec le vrai GFS** : ce qu'il répond à `installer` n'est pas relevé (`HYPOTHESES.md` point 30).

### `js/data-tiles.js` — `GristBI.data.timeSeriesMeasures` (23/12/2026 : les mesures de temps sans moteur SQL, Node pour tout, Playwright pour la page)

Remplace le SQL de `js/duckdb-engine.js:timeSeriesMeasures` (retiré). Essai : `node dev-tests/test-time-series.js` (269 vérifications, **21 versions fautives vues sur 21**), comparé à un calcul INDÉPENDANT écrit dans l'essai (boucles et `Map`, jamais le code testé).

- [x] Période mensuelle `AAAA-MM-01` : deux lignes du même mois s'additionnent ; ordre des périodes = ordre chronologique, pas d'apparition ✅
- [x] `cumulative` : somme courante, valeur NÉGATIVE comprise ; `ytd` : repart de zéro à chaque nouvelle année pendant que `cumulative` continue ✅
- [x] `previousYear` : retrouvé PAR CLÉ (même mois, année précédente), jamais par position ; `null` quand le mois n'existe pas, `0` quand il vaut vraiment 0 ✅
- [x] Agrégats : `sum`, `avg` (= somme / nombre de lignes, pas de valeurs lues), `count` (toutes les lignes datées, même sans nombre), `min`/`max` (numériques seulement), agrégat inconnu = somme ✅
- [x] Dates : une chaîne ISO `AAAA-MM-JJ` compte, ainsi qu'une date-heure ISO sans fuseau (`AAAA-MM-JJ HH:MM:SS`, `T`, secondes et fraction facultatives) lue à son jour ; fuseau (`Z`, `+02:00`), `JJ/MM/AAAA`, `AAAA/MM/JJ`, `AAAA-M-J`, heure impossible, espace de fin : ignorés, jamais lus comme une autre date ✅
- [x] Cellule de mesure vide, texte ou `NaN` : ignorée, jamais lue comme 0 ; une chaîne numérique (`'12'`) ne compte pas ✅
- [x] Entrées : tableau vide -> `[]` ; un nom de colonne vide ou qui n'est pas un texte LÈVE (comme l'ancien garde-fou d'identifiant SQL) ✅
- [x] 120 000 lignes en moins de deux secondes ✅
- [x] Plus aucun appel au moteur dans le code (`useDuckDb`, `setDuckDbThreshold`, `VENDOR_BASE_URL`, `duckdbEngine`) : l'essai lit chaque fichier de `js/` ✅
- [x] 🌐 Vrai `index.html`, page directe ET cadre isolé : aucune requête `duckdb`/`.wasm`/`arrow`, une tuile en mode mesure (Cumul) se dessine et son résultat est lu, 0 erreur de console, 6 000 lignes calculées dans la page ✅
- [x] **Comparée à l'ancien moteur (DuckDB, commit `6994088`) le 23/12/2026, une fois, à la main** : 14 jeux fabriqués x 6 agrégats = 84 cas, 74 égaux (60 au bit près), 10 écarts expliqués (un `NaN` dans une mesure ; dates en texte de formats mélangés : dates-heures ISO corrigées, `JJ/MM/AAAA` et autres non lus) ✅
- [ ] **[NON TESTABLE ICI]** comparaison avec les valeurs que DuckDB rendait sur un vrai document de plusieurs centaines de milliers de lignes (DuckDB n'est plus dans le dépôt : la référence est le calcul indépendant de l'essai) ⬜
- [ ] **[NON TESTABLE ICI]** ce que `worker-src 'self' blob:` (gardé volontairement) permet ou refuse chez GFS, avec et sans l'extension pdf.js ⬜

## Cas explicitement NON testables depuis ce sandbox (voir `HYPOTHESES.md`)

- Round-trip réseau réel `applyUserActions`/`fetchTable` contre un vrai `grist.docApi` (latence, taille de payload, limites de débit).
- Lecture de `_grist_Tables`/`_grist_Tables_column` (types de colonnes réels) — le mock `grist-stub.js` ne simule pas les tables système de Grist.
- `getCurrentUserEmail()` (`js/grist-api.js`, table-sonde `BI_Dashboard_UserProbe` + formule Grist déclenchée `user.Email`, implémentée le 2026-10-21 pour l'attribution automatique des commentaires) — le chemin de détection RÉUSSIE nécessite le moteur de formules Grist côté serveur et une vraie identité utilisateur, absents du mock ; seul le repli (détection échouée → saisie manuelle) est vérifiable ici.
- Redimensionnement réel du panneau/iframe Grist dans la mise en page du document.
- Comportement mobile réel (responsive du widget dans le Grist mobile).
- La fenêtre de mise à jour des noms (consigne GFS 030) dans un vrai Grist et dans le vrai GFS : la réponse réelle de `GET /webhooks` (200 propriétaire, 403 autre), le rôle donné par GFS (`contexte.role`, que le lien du kit ne garde pas encore), le texte d'une erreur « colonne introuvable », une vraie table de Sync+ ; `dev-tests/test-config-names.js` (§8) et `dev-tests/test-browser.js` (quatre scénarios) jouent le VRAI kit contre le faux Grist du dépôt, ce qui ne prouve pas ces points. Piège d'essai : `page.waitForFunction(async …)` de Playwright se résout tout de suite (promesse non attendue) — sonder depuis Node.
