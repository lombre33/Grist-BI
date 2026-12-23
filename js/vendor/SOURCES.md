# Bibliothèques tierces embarquées

Chaque dossier de `js/vendor/` est une copie de fichiers publiés sur npm, rangée telle quelle, à une exception près (voir
« Modifications » plus bas : ECharts). DuckDB-WASM et ses dépendances (Apache Arrow, FlatBuffers, tslib) ont été retirés le 23/12/2026 : le widget n'en a plus besoin. Aucune n'est chargée depuis un CDN : voir `CLAUDE.md` §7 (pièges n°4 et n°5) pour la raison.

Les empreintes SHA-256 ci-dessous sont celles des fichiers de ce dépôt ; celles des fichiers **non modifiés** ont été comparées,
le 18/11/2026, à celles des fichiers du paquet npm de la version indiquée (`npm pack <paquet>@<version>`, registre npm). `node dev-tests/test-data.js` vérifie
que chaque fichier listé ici correspond encore à son empreinte : changer une bibliothèque oblige à mettre ce fichier à jour.

| Dossier | Paquet npm | Version | Licence | Fichier suivi | SHA-256 |
|---|---|---|---|---|---|
| `echarts/` | `echarts` | 6.1.0 | Apache-2.0 | `dist/echarts.min.js` | `7701bb6b19ad58458a1b3bc92d3a57dbe02c28b743c2589c2637859a5201a77c` (modifié) |
| `exceljs/` | `exceljs` | 4.4.0 | MIT | `dist/exceljs.min.js` | `7e49da68588e250dbb8bba190d2caa8ab3787cc0284bda1d8b2f805c4df742c9` |

## Ce qui n'est pas dans cette liste

- `PptxGenJS` n'est pas embarqué : il est chargé à la demande depuis `cdn.jsdelivr.net` (`pptxgenjs@4.0.1/dist/pptxgen.bundle.js`), version
  figée dans l'adresse, avec une empreinte SRI (`js/pptx-export.js`) — dérogation actée par Antoine le 29/09/2026, voir `CLAUDE.md` §8.
  `pdfmake` n'est plus utilisé depuis le 18/11/2026 : le PDF est écrit par `js/pdf-writer.js`, sans bibliothèque.
- `d3-cloud` et `pdfjs-dist` passent par GFS (`GFS-ETAT.md`, « Demandes à GFS »).

## Modifications

Un fichier n'est plus celui du paquet : `echarts/echarts.min.js`, pour retirer du code que l'audit `gwaudit` compte comme un point
bloquant ou majeur — code qui compile une chaîne en fonction (`new Function(...)`, C-XSS-03, CWE-95), qui écrit du HTML sans filtre (C-XSS-01),
qui écrit une page par `document.write` (C-XSS-02) ou qui ouvre un lien `javascript:` — et qu'une politique de sécurité de contenu sans
`unsafe-eval` refuserait : le code retiré n'est jamais atteint avec une donnée de ce widget.

| Fichier | SHA-256 d'origine (paquet npm) | Ce qui change | Pourquoi c'est sans effet ici |
|---|---|---|---|
| `echarts/echarts.min.js` | `b66b25aeb4df84e33199dc21694014d336d222cbd9deb0e5a7c14bd6aa0d0fd0` (`echarts@6.1.0`) | (1) le repli `"undefined"!=typeof JSON&&JSON.parse?JSON.parse(i):new Function("return ("+i+");")()` de l'analyse d'un GeoJSON devient `JSON.parse(i)` ; (2) une ligne d'en-tête (nom, version, licence, origine) ajoutée en tête, pour qu'on sache d'où vient ce fichier minifié ; (3) les sept affectations `élément.innerHTML = texte` (infobulle HTML ; SVG et boîte « données » de la barre d'outils) passent par `__gristBiSetHtml(élément, texte)`, une fonction de six lignes posée sous l'en-tête, qui confie le texte à `GristBI.safeHtml.setHtml` (`js/safe-html.js`) et, si ce module manque, l'écrit comme TEXTE ; (4) le bouton « enregistrer en image » de la barre d'outils perd ses deux branches de repli pour d'anciens navigateurs (IE, Edge d'avant 2020), qui écrivaient une page par `document.open`/`document.write` ; il ne reste que le téléchargement par un lien `download` ; (5) `windowOpen(lien, cible)` n'ouvre plus qu'une adresse `http:`/`https:` dans un NOUVEL onglet (`opener` coupé) : plus de `javascript:`/`data:`, plus de cible nommée | (1) ECharts n'emploie `new Function` que si `JSON.parse` n'existe pas (aucun navigateur actuel) et pour un GeoJSON, type de carte que ce widget n'a pas ; (3) l'infobulle affiche le même contenu : le test `dev-tests/test-safe-html.js` et le parcours au survol (22 types de tuile) comparent l'infobulle avant et après ; (4) et (5) ne touchent que la barre d'outils (`toolbox`) et les options `link` d'un titre ou d'une série, qu'aucune tuile de ce widget n'emploie (`grep toolbox js/` : rien) ; `dev-tests/test-safe-html.js` vérifie qu'il ne reste ni `document.write` ni `.open(` à arguments |

`node dev-tests/test-audit.js` vérifie qu'ECharts ne contient plus de `new Function(` ni d'affectation `.innerHTML=` hors de `__gristBiSetHtml`. Après une mise à jour d'ECharts,
`node dev-tests/patch-echarts.js` rejoue les cinq modifications (et dit si un motif a changé). Si une mise à jour corrige le problème en amont,
revenir au fichier du paquet et retirer sa ligne ici.

`exceljs/exceljs.min.js` contient encore des `Function("return this")` et un `new Function` (le remplissage de `setImmediate`) :
ils ne sont atteints qu'avec un navigateur sans `globalThis` ou un appel à `setImmediate` avec une chaîne, et le fichier
n'est chargé qu'au premier export Excel (adresse calculée) : l'audit ne le compte pas. Non modifié.

## Mettre une bibliothèque à jour

1. `npm pack <paquet>@<nouvelle version>`, extraire, copier le ou les fichiers au même endroit.
2. Mettre à jour la ligne de ce tableau (version, SHA-256 : `sha256sum <fichier>`).
3. Rejouer `node dev-tests/test-data.js` et ouvrir `dev-tests/harness.html`.
4. Une mise à jour d'ECharts change des défauts (rayons, marges, thème) : `CLAUDE.md` §7 piège n°21.
5. Dire le changement dans « Changements qui touchent GFS » de `GFS-ETAT.md`.
