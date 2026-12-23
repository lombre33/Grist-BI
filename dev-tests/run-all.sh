#!/bin/sh
# Tous les essais du dépôt, dans l'ordre : les cinquante-sept essais Node (dont test-time-series, test-composants, test-bar-margin, test-interface-audit, test-interface-audit-2, test-interface-audit-3, test-interface-audit-4, test-interface-audit-5, test-gfs-gestures, test-pptx-source, test-targets, test-targets-bars, test-targets-gauge, test-dead-ends, test-advice-join-counts, test-marque-blanche, test-file-split, la taille des fichiers de js/ et l'ordre de leur chargement, test-save-queue, test-list-summaries, test-child-summaries, test-config-birth, test-comments, test-comment-tags, test-view-default, test-boot-reads, test-column-tables, test-welcome-tables, test-advice-tables, test-start-table, test-table-graph, test-linked-columns, test-tile-tables, test-advice, test-advice-names, test-advice-insights, test-advice-types, test-advice-types-time-grid, test-advice-complete, test-advice-column, test-advice-join, test-advice-pages, test-advice-quality, test-graphique, test-graphique-dessin, test-graphique-formes, test-graphique-045 et test-graphique-panneau, le module graphique : sa copie de travail est js/graphique/ tant que GFS n'a pas rangé la consigne 045 au kit, kit/js/graphique/ depuis la 043), puis les trois essais dans un vrai navigateur (dev-tests/test-browser.js, dev-tests/test-graphique-navigateur.js, dev-tests/test-graphique-panneau-navigateur.js).
# À LANCER AVANT TOUTE FUSION ET AVANT TOUT ENVOI VERS UN DÉPÔT PUBLIÉ (GitHub Pages) : sh dev-tests/run-all.sh
# Sortie 0 = tout passe ; au premier échec, le script s'arrête et le dit. Playwright + Chromium sont requis pour le dernier essai
# (NODE_PATH est pris sur `npm root -g` s'il n'est pas déjà posé) ; leur absence est un ÉCHEC, jamais un essai « sauté ».
set -e
cd "$(dirname "$0")/.."
for t in test-data test-time-series test-styles test-layouts test-safe-html test-loader test-csp test-audit test-internal-pages test-config-names test-config-birth test-start-table test-view-default test-table-graph test-child-summaries test-list-summaries test-boot-reads test-linked-columns test-tile-tables test-targets test-targets-bars test-targets-gauge test-advice test-advice-names test-advice-insights test-advice-types test-advice-types-time-grid test-advice-complete test-advice-column test-advice-join test-advice-join-counts test-advice-tables test-welcome-tables test-column-tables test-advice-pages test-advice-quality test-graphique test-graphique-dessin test-graphique-formes test-graphique-045 test-graphique-panneau test-comments test-comment-tags test-appearance test-file-split test-save-queue test-marque-blanche test-dead-ends test-gfs-gestures test-pptx-source test-interface-audit test-interface-audit-2 test-interface-audit-3 test-interface-audit-4 test-interface-audit-5 test-composants test-bar-margin; do
  echo "== $t"
  node "dev-tests/$t.js"
done
echo "== test-browser (Chromium : le vrai index.html, sa politique de sécurité, un grist-plugin-api qui passe par eval)"
NODE_PATH="${NODE_PATH:-$(npm root -g)}" node dev-tests/test-browser.js
echo "== test-graphique-navigateur (Chromium : le dessin du module graphique face à celui de Grist BI, 500 images de suite)"
NODE_PATH="${NODE_PATH:-$(npm root -g)}" node dev-tests/test-graphique-navigateur.js
echo "== test-graphique-panneau-navigateur (Chromium : le panneau « Ajouter une visualisation » du module graphique, de vrais clics et de vraies touches)"
NODE_PATH="${NODE_PATH:-$(npm root -g)}" node dev-tests/test-graphique-panneau-navigateur.js
echo
echo "TOUT PASSE : on peut fusionner / envoyer."
