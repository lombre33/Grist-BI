<h1 align="center">Grist BI Dashboard</h1>

<p align="center">
  <strong>Des tableaux de bord interactifs dans Grist, dans un seul widget.</strong><br>
  Plusieurs graphiques et chiffres clés sur la même table, qui se filtrent entre eux d'un clic.
</p>

<p align="center">
  <img alt="Statut : alpha" src="https://img.shields.io/badge/statut-alpha-orange">
  <img alt="Licence : GPL v3" src="https://img.shields.io/badge/licence-GPL%20v3-blue">
  <img alt="Widget personnalisé Grist" src="https://img.shields.io/badge/Grist-widget%20personnalis%C3%A9-2a7de1">
</p>

<p align="center">
  <a href="#essayer-le-widget">Essayer</a> ·
  <a href="#tutoriel-pas-à-pas">Tutoriel</a> ·
  <a href="#les-22-types-de-tuiles">Types de tuiles</a> ·
  <a href="#limites-connues-de-lalpha">Limites</a> ·
  <a href="#sécurité-et-confidentialité">Sécurité</a> ·
  <a href="#english-summary">English</a>
</p>

<p align="center">
  <img src="docs/captures/01-vue-ensemble.png" alt="Un tableau de bord Grist BI : chiffres clés avec évolution et objectif, jauge, barres, aire empilée, anneaux, treemap et progression" width="880">
  <br>
  <sub>Style « Verre dépoli », disposition « Planche ». Les captures de ce document montrent des données de démonstration fictives.</sub>
</p>

## En bref

**Grist BI Dashboard** est un widget personnalisé pour [Grist](https://www.getgrist.com/). Il transforme une table de votre document en tableau de bord : des graphiques et des cartes de chiffres clés côte à côte, qui réagissent les uns aux autres, avec un détail au clic niveau par niveau, vues sauvegardées et exports PDF et PowerPoint.

Il reprend des mécaniques de **Power BI** et de **DigDash** que Grist n'a pas nativement. Comme un widget Grist ne peut pas en piloter un autre sur la même page, tout vit dans un seul widget, avec ses propres tuiles.

- **Aucun serveur, aucun compte, aucune installation.** Une page web statique : vos données restent dans votre document Grist.
- **Pas besoin de savoir coder.** On choisit un type de graphique, deux colonnes, et l'aperçu se met à jour en direct.
- **Libre** (licence GPL v3), en français et en anglais.

> [!NOTE]
> **Version alpha.** Le widget est utilisable, mais il a surtout été essayé sur des données de démonstration. Un essai dans un vrai document Grist (47 000 lignes, filtrage croisé, détail au clic) s'est bien passé ; les fonctions plus récentes n'ont pas encore été éprouvées dans beaucoup de vrais documents. Testez-le sur une copie de vos données et dites-nous ce qui casse : voir [Limites connues](#limites-connues-de-lalpha) et [Donner un retour](#donner-un-retour).

## Ce qu'il sait faire

- **Filtrage croisé au clic**, comme un slicer Power BI : cliquer une barre ou une part filtre toutes les autres tuiles. Les filtres se cumulent et se retirent d'un clic.
- **Détail au clic** (« drill-down ») : une tuile descend d'un niveau à chaque clic, avec un fil d'Ariane pour remonter ; sur une colonne date, année, trimestre et mois sont proposés automatiquement.
- **22 types de tuiles** : barres, courbes, anneaux, treemap, soleil, flux (Sankey), calendrier, Gantt, histogramme, moustaches, radar, carte de chaleur, tableau croisé… ([liste complète](#les-22-types-de-tuiles)).
- **Chiffres clés** avec évolution (par rapport à la période précédente), courbe, objectif et seuils de couleur.
- **Calculs dans le temps** : cumul, cumul depuis janvier et comparaison à l'année d'avant.
- **Cinq styles d'affichage** (Standard, Fluide, Éditorial, Console, Verre dépoli) et **cinq dispositions d'onglet** (Grille, Rapport, Planche, Vedette, Rail), réglables onglet par onglet.
- **Filtres avancés** : plage de valeurs, plage de dates, dates relatives (30 derniers jours, ce mois-ci…), recherche dans le texte.
- **Plusieurs onglets** par tableau de bord et **vues sauvegardées** : on mémorise un état de filtres et de niveaux de détail, on le retrouve en un clic.
- **Assistant de démarrage** : sur un tableau de bord vide, des tuiles sont suggérées d'après vos colonnes.
- **Colonnes des tables liées** : une colonne Référence ouvre les colonnes de l'autre table dans tous les sélecteurs, sans changer de table de travail ; le sens inverse (« combien de commandes par client ») et les listes de références se choisissent comme un résumé ; relier une deuxième table par des clés au choix reste possible, dans le même document.
- **Commentaires par tuile**, stockés dans une table du document.
- **Mots-clés des publications** (menu de la table, en mode édition) : remplit une colonne de mots-clés à partir d'une colonne de texte (titre, résumé…), après confirmation.
- **Exports PDF, PowerPoint et Excel** : PDF et PowerPoint fidèles à l'écran ; Excel avec, pour chaque onglet, un tableau de bord en images et les données en tableaux Excel nommés.
- **Gros volumes** : les agrégations se calculent directement dans la page, sans serveur et sans téléchargement (de l'ordre de 30 ms pour 500 000 lignes sur un poste récent).
- **Import d'un fichier Power BI** (`.pbix` ou `.pbit`) : reprend les graphiques (type, colonnes, titre) comme tuiles de départ. Les données et les mesures DAX ne sont pas reprises ; un CSV exporté de Power BI peut être importé pour les données.

<p align="center">
  <img src="docs/captures/02-filtre-croise-drill.png" alt="Style Éditorial : après un clic sur Nord puis sur 2025, toutes les tuiles se recalculent et la tuile des années descend en trimestres" width="880">
  <br>
  <sub>Un clic sur « Nord » puis sur « 2025 » : toutes les tuiles se recalculent, la tuile des années descend en trimestres, et les filtres actifs s'affichent en pastilles. Style « Éditorial », disposition « Vedette ».</sub>
</p>

## Essayer le widget

L'adresse du widget, à coller dans Grist (voir le tutoriel ci-dessous) :

```text
https://grist-factory.github.io/grist-widget-grist-BI/
```

Il faut un document Grist que vous pouvez modifier, et le niveau d'accès « accès complet » (voir [Sécurité et confidentialité](#sécurité-et-confidentialité) pour savoir pourquoi, et ce que le widget en fait). Le widget ne crée ni ne modifie vos tables de données.

## Tutoriel pas à pas

### 1. Ajouter le widget dans votre document

1. Dans votre document Grist, ouvrez une page et ajoutez un widget : **Ajouter** → **Ajouter un widget à la page** (*Add widget to page*).
2. Choisissez le widget **Personnalisé** (*Custom*). Grist demande une table à lier : prenez n'importe laquelle, même vide. Le widget n'en tient pas compte, il se connecte lui-même à sa table de travail (étape 2).
3. Dans le panneau de droite, choisissez **URL personnalisée** (*Custom URL*) et collez l'adresse du widget (voir ci-dessus).
4. Réglez le niveau d'accès sur **Accès complet au document** (*Full document access*) et acceptez la demande de Grist.

Astuce : donnez-lui une page entière, un tableau de bord a besoin de place.

### 2. Choisir la table de travail

Au chargement, le widget rouvre tout seul la **dernière table que vous avez utilisée** ; à défaut, la table du tableau de bord enregistré le plus récemment, puis la première table du document. Pour en choisir une autre, cliquez sur le bouton en haut à gauche (il porte le nom de la table), puis sur **Table de travail**. Chaque table garde sa propre configuration : revenir sur une table déjà visitée restaure ses tuiles.

Si le document ne contient encore aucune table, le widget le dit et attend : créez une table dans Grist, puis choisissez-la.

En mode édition, ce même menu permet de **relier une autre table** du document : vous indiquez la colonne clé de chaque table, et les colonnes de la seconde apparaissent (préfixées de son nom) dans tous les sélecteurs.

**Les colonnes des autres tables.** Quand une colonne de votre table est une *Référence* vers une autre table (par exemple `Client` qui désigne une ligne de `Clients`), il n'y a pas besoin de changer de table de travail : dans toutes les listes de colonnes (« Regrouper par », « Valeur », séries, filtre, « Que faire avec cette colonne ? », colonnes d'une table plate), les colonnes des tables liées suivent celles de la vôtre, rangées sous le nom de leur table (« Clients » : Nom, Ville…). Il suffit de choisir l'une d'elles : le widget relie la table tout seul, refait les lignes, puis applique votre choix, et une phrase dit quelle table vient d'être reliée. Si la table ne peut pas être lue, rien n'est choisi ni relié. En mode édition, ce même menu liste les **Tables liées** et permet d'en retirer une, tant qu'aucune tuile, aucun filtre ni aucune vue ne s'en sert. Le widget suit les Références simples vers l'avant (une ligne pour une ligne), sur deux niveaux au plus et douze liaisons au plus. **Dans l'autre sens**, quand une autre table désigne la vôtre (les `Commandes` ont une colonne `Client` qui vise `Clients`), les listes de colonnes de `Clients` proposent aussi des **résumés** de ces lignes : « nombre de lignes », « Montant (somme) », « Montant (moyenne) », « Montant (min) » et « Montant (max) » (le minimum et le maximum aussi pour une date). Choisir l'un d'eux relie la table comme une colonne ordinaire : il reste UNE ligne par client, avec le nombre de commandes ou la somme de leurs montants, jamais une ligne par commande, donc aucun total n'est compté deux fois. Un client sans commande a 0 commande et une somme de 0 ; sa moyenne, son minimum et son maximum sont vides. **Le résumé porte sur toutes les lignes liées : les filtres du tableau de bord ne s'y appliquent pas** (un filtre sur les commandes ne change pas le nombre de commandes d'un client). Les **listes de références** (une colonne de votre table qui désigne plusieurs lignes d'une autre, par exemple les produits favoris d'un client) se résument de la même façon, sous le nom de la table désignée : une ligne désignée deux fois par la même liste compte une fois, un numéro qui ne désigne aucune ligne est ignoré. **Compter les lignes liées** : dans le panneau « Ajouter une tuile », quand d'autres lignes visent celles de votre table (ou qu'une de vos listes les désigne) et que leur nombre varie d'une ligne à l'autre, une carte propose d'ajouter ce nombre en une fois (« Nombre de lignes de « Commandes » par ligne », de 0 à 4). Elle ne propose rien quand le nombre est toujours le même, quand moins de dix lignes ont des liens ou quand les liens retrouvent moins de huit lignes sur dix.

**Une tuile sur une autre table.** Dès que le document compte au moins deux tables, le formulaire d'une tuile propose un champ **Table** : par défaut la table de travail, mais on peut y choisir n'importe quelle autre table du document (hors tables internes du widget). Les listes de colonnes du formulaire montrent alors les colonnes de cette table, la tuile lit ses lignes (un petit badge porte le nom de la table) et ses filtres ne touchent que les tuiles de la même table : filtrer les villes d'une table `Clients` ne change pas les ventes, et inversement. Les pastilles de filtre disent leur table (« Clients › Ville : Lyon ») et leur croix retire le filtre de cette table. Si une table ne peut pas être lue, la tuile reste vide avec un avertissement et le formulaire refuse de l'enregistrer. Le menu **Filtre** fait de même : quand le document compte au moins deux tables, une rangée de boutons en tête de la liste des colonnes permet de choisir la table du filtre ; le filtre posé ne touche alors que les tuiles de cette table (« Clients › Ville contient « Lyon » »), et le menu repart de la table de travail à chaque ouverture.

**Des suggestions sur tout le document.** Dans le panneau « Ajouter une tuile », la liste « Pour compléter ce tableau de bord » regarde aussi les autres tables du document (huit au plus, celles que vos tuiles lisent déjà d'abord) : une carte peut proposer une tuile d'une autre table, elle le dit (« Dans la table « Clients » ») et « Ajouter » pose une tuile qui lit cette table. Chaque table est jugée avec ses propres tuiles : une tuile posée sur `Clients` ne cache jamais une proposition pour `Ventes`, même si les deux ont une colonne `Nom`. Une table qui ne peut pas être lue est simplement laissée de côté. L'écran d'accueil d'un tableau de bord vide fait de même : après les suggestions de la table de travail (les trois premières ne bougent pas), « Voir d'autres suggestions » déplie aussi quelques propositions des autres tables, chacune avec sa table. Le bloc « Que faire avec cette colonne ? » aussi : avec au moins deux tables, des boutons en tête du bloc permettent de choisir la table de la colonne ; la liste des colonnes devient celle de cette table, le widget dit combien de tuiles de cette table lisent déjà la colonne, et les propositions (avec leur table et leur aperçu) posent une tuile qui lit cette table. Le choix de table repart de la table de travail à chaque ouverture du panneau.

### 3. Construire le tableau de bord

Cliquez sur **Modifier** (en haut à droite) pour passer en mode édition (sur un onglet vide, le bouton **Ajouter une tuile** le fait pour vous). Sur un tableau de bord vide, le widget propose des tuiles d'après vos colonnes : un clic sur **Ajouter** suffit, vous pourrez les modifier ensuite.

<p align="center">
  <img src="docs/captures/07-accueil-suggestions.png" alt="Premier lancement : trois tuiles suggérées d'après les colonnes de la table, et un bouton pour importer un fichier Power BI" width="880">
  <br>
  <sub>Premier lancement : des tuiles suggérées, ou l'import d'un fichier Power BI.</sub>
</p>

Pour composer vous-même, cliquez sur **Ajouter** dans la barre du haut. Le panneau « Ajouter une tuile » s'ouvre à droite, en deux étapes :

1. **Choisir** : une carte par type de tuile (laissez la souris dessus pour lire à quoi il sert) ; un point bleu marque les types recommandés pour vos données. Sous les types, le widget propose aussi des tuiles toutes prêtes.
2. **Régler** : **Regrouper par** (une barre, une part ou un point par valeur de cette colonne), **Valeur** (la colonne qu'on calcule), **Calcul** (somme, moyenne, comptage, minimum, maximum) et un titre facultatif. L'**aperçu** se met à jour en direct. Les *Options avancées* ouvrent le reste : séries, empilage, palette, format des nombres, ligne de repère, étiquettes de valeur, niveaux de « Détailler par »…

<p align="center">
  <img src="docs/captures/05-ajouter-choisir.png" alt="Le panneau « Ajouter une tuile », étape Choisir : une carte par type de tuile, un point bleu sur les types recommandés, et des tuiles toutes prêtes en dessous" width="880">
</p>

<p align="center">
  <img src="docs/captures/06-ajouter-regler.png" alt="Le panneau « Ajouter une tuile », étape Régler : regrouper par Produit, valeur Montant, calcul Somme, avec l'aperçu en direct" width="880">
  <br>
  <sub>On choisit un type, deux colonnes, et l'aperçu se met à jour en direct.</sub>
</p>

En mode édition, chaque tuile porte ses boutons : crayon pour la modifier, agrandir, commentaire, et un menu « ⋯ » pour la déplacer, voir ses données (les lignes brutes) ou la supprimer (une question est posée avant). En lecture, les boutons agrandir, commentaire et détail (les lignes brutes) apparaissent au survol. Cliquez sur **Terminer** pour revenir en lecture : c'est le mode des personnes qui consultent le tableau de bord.

### 4. Explorer : filtres croisés, détail, filtres avancés

- **Cliquez sur une barre, une part d'anneau, une case…** : les autres tuiles se filtrent. Les valeurs non retenues s'estompent dans la tuile cliquée. Cliquer sur une autre colonne cumule les filtres ; cliquer à nouveau sur la même valeur, ou sur la croix de sa pastille, retire juste ce filtre. **Effacer** les retire tous. Sur un histogramme, un clic sur une classe filtre par plage de valeurs.
- **Détailler** : sur une tuile qui a des niveaux de détail, la mention « cliquer pour détailler par… » sous le titre annonce le niveau suivant. Un clic descend d'un niveau (par exemple année → trimestre → mois), le fil d'Ariane permet de remonter. Au niveau le plus profond, un clic redevient un filtre croisé.
- **Filtrer sans cliquer sur une tuile** : le bouton **Filtre** de la barre liste vos colonnes ; selon la colonne, on règle une plage de valeurs, une plage de dates, une période relative ou une recherche dans le texte.
- **Agrandir** une tuile pour la lire en grand, ou ouvrir son **détail** pour voir les lignes brutes qui la composent.
- **Commenter** : chaque tuile peut porter des commentaires, visibles de toutes les personnes qui ouvrent le document.

### 5. Mémoriser : vues sauvegardées et onglets

<p align="center">
  <img src="docs/captures/08-vues-sauvegardees.png" alt="Le menu Vues : quatre vues sauvegardées, la vue active est cochée et signalée" width="880">
  <br>
  <sub>Le menu Vues : un état de filtres se retrouve en un clic ; la vue active est suivie, et signalée quand vos filtres s'en écartent.</sub>
</p>

- **Vues** : une vue mémorise l'état des filtres croisés, des filtres avancés et des niveaux de détail sous un nom. Le menu **Vues** permet de la réappliquer, de la mettre à jour ou de la supprimer.
- **Onglets** : en mode édition, le bouton **+** de la barre ajoute un onglet, un double-clic sur un onglet le renomme. Chaque onglet a ses propres tuiles ; les filtres, eux, restent communs à tous les onglets.
- **Onglet d'ouverture d'une vue Grist.** Une même page de Grist peut porter le widget plusieurs fois, et chaque emplacement est une « vue ». Sur l'une d'elles, ouvrez l'onglet du tableau de bord voulu, puis **Réglages › Ouverture de cette vue › Ouvrir cette vue sur « … »** : toute personne qui arrive sur le widget depuis cette vue tombe alors sur cet onglet (et sur sa table), avant la dernière table et le dernier onglet vus. Le widget l'enregistre **lui-même** dans le document : pas de bouton « Enregistrer » à chercher dans Grist. L'onglet d'ouverture est repéré d'un petit point ; « Retirer » rend la vue à son comportement habituel. Ce réglage ne vaut qu'à l'ouverture du widget : changer d'onglet ou de table ensuite se fait comme d'habitude. Il est aussi proposé par le bouton « Ouvrir la configuration » du panneau de droite de Grist. Il n'existe pas dans la Grist Factory Suite, où la section reste masquée.

### 6. Mettre en forme : style et disposition

Le bouton **Réglages** (la roue dentée) range les réglages en deux groupes, **Pour moi** et **Pour ce document**. Chaque ligne dit ce qui est choisi ; cliquez dessus pour la déplier. On y trouve le choix du **style** (comment s'habillent les tuiles : Standard, Fluide, Éditorial, Console, Verre dépoli) et de la **disposition de l'onglet** (où elles se posent : Grille, Rapport, Planche, Vedette, Rail). Le style vaut pour tout le tableau de bord, la disposition se choisit onglet par onglet, et les deux sont enregistrés avec le tableau de bord. C'est aussi là qu'on change la langue (français ou anglais) et l'**apparence de l'interface** : le thème (Automatique, qui reprend celui de Grist puis celui de votre système, Clair ou Sombre) et les couleurs (« Grist Factory », les nôtres, ou « Grist », qui suit au plus près votre instance de Grist : ses gris, son vert, l'angle de ses boutons et sa police). Ce choix est le vôtre : il n'est pas enregistré avec le tableau de bord, et les graphiques gardent la palette du tableau de bord. Les couleurs « Grist » sont grisées sous un style de tuiles autre que Standard, et dans la Grist Factory Suite (qui pose ses propres ambiances).

<p align="center">
  <img src="docs/captures/11-reglages-style-disposition.png" alt="La fenêtre Réglages : cinq styles de tuiles, cinq dispositions d'onglet, deux options pour la grille ; les autres réglages restent repliés sur leur ligne" width="880">
</p>

<p align="center">
  <img src="docs/captures/03-analyse-avancee.png" alt="Style Console, toujours sombre : courbes, barres empilées, cascade, radar, tableau croisé, points, cumul et comparaison à l'année d'avant" width="430">
  <img src="docs/captures/04-segments-canaux.png" alt="Style Fluide, disposition Rapport : entonnoir, anneau, barres empilées, courbes, tableau croisé, treemap, radar et table plate" width="430">
  <br>
  <sub>À gauche, le style « Console » (toujours sombre) : analyses avancées. À droite, « Fluide » en disposition « Rapport » : segments et canaux.</sub>
</p>

### 7. Exporter

Le menu **Exporter** propose trois formats. Dans les trois cas, le fichier reprend ce que vous voyez : mêmes filtres, mêmes niveaux de détail, même style.

| Format | Contenu |
|---|---|
| **PDF** | L'onglet affiché, en une seule page à la largeur d'un A4 paysage, avec un bandeau (nom de l'onglet, jeu de données, date, vue suivie, filtres actifs). |
| **PowerPoint** (`.pptx`) | L'onglet affiché en première diapositive, puis une diapositive par tuile. |
| **Excel** (`.xlsx`) | Un classeur avec, pour chaque onglet, une feuille « tableau de bord » (une image par tuile, posée comme à l'écran) et une feuille de données (un tableau Excel nommé par tuile, avec des liens dans les deux sens). Tous les onglets sont exportés. Les images ne sont pas des graphiques Excel modifiables. Vérifié avec LibreOffice ; pas encore essayé dans Microsoft Excel. |

Dans les trois fichiers, les tuiles sont des **images**, pas des graphiques modifiables : c'est ce qui garantit le même visuel qu'à l'écran. Voir les [limites](#limites-connues-de-lalpha).

<p align="center">
  <img src="docs/captures/10-repartition.png" alt="Barres et courbe à double axe (Pareto) et histogramme : un clic sur une classe de l'histogramme filtre les autres tuiles" width="880">
  <br>
  <sub>Barres + courbe (Pareto et double axe) et histogramme : un clic sur une classe filtre toutes les autres tuiles.</sub>
</p>

## Les 22 types de tuiles

Tous se choisissent dans « Ajouter une tuile ». Chacun est proposé avec une ligne d'aide, et l'assistant avertit quand le choix se prête mal à vos données (un anneau de vingt parts, par exemple).

| Pour… | Types de tuiles |
|---|---|
| **Comparer et classer** | Barres (verticales ou horizontales, triées, en séries, empilées ou en 100 %, en petits multiples) · Barres + courbe (double axe, ou diagramme de Pareto) · Cascade · Entonnoir · Progression (une barre par catégorie, en % d'un objectif) |
| **Suivre dans le temps** | Courbe / aire (lissée ou en escalier) · Calendrier (une case par jour) · Gantt (une barre par tâche, couleur par statut, repère « aujourd'hui ») |
| **Montrer des parts d'un tout** | Camembert / anneau · Treemap · Soleil (anneaux hiérarchiques) · Flux / Sankey (d'une catégorie à une autre) |
| **Étudier une répartition** | Histogramme (avec un seuil vertical au choix) · Moustaches (médiane, quartiles, valeurs aberrantes) · Points / bulles (un nuage de points, avec taille et couleur en plus) · Radar |
| **Afficher un chiffre** | Chiffre clé (évolution, courbe, objectif, seuils de couleur) · Jauge (avec un objectif : repère sur le cadran, arc coloré selon le niveau atteint) |
| **Lire des valeurs** | Tableau croisé (cellules colorables) · Carte de chaleur · Table plate (colonnes au choix, tri d'un clic) |
| **Expliquer** | Texte : une note sans données (titre, liste, gras) |

Un vingt-troisième type, le **nuage de mots**, apparaît grisé dans la version autonome (voir les [limites](#limites-connues-de-lalpha)).

## Limites connues de l'alpha

Voici ce qu'il vaut mieux savoir avant de l'adopter.

- **Peu éprouvé en conditions réelles.** Les essais en vrai Grist ont porté sur une table de 47 000 lignes (filtrage croisé, détail au clic, dates, colonnes Référence, calculs dans le temps, commentaires), puis sur un document de démonstration (commentaires, exports PDF et PowerPoint). Le reste (les nouveaux types de tuiles, les styles et dispositions, le format des nombres « comme dans la colonne », l'import Power BI, les mots-clés) n'a été vérifié que sur des données de démonstration, avec un faux Grist. Attendez-vous à des défauts, surtout avec beaucoup de colonnes, des colonnes Référence, des dates et heures, ou de très grosses tables.
- **Accès complet demandé.** Grist n'offre pas de palier intermédiaire à un widget qui enregistre sa propre configuration. Le widget crée trois tables internes, visibles dans les Données brutes (`BI_Dashboard_Config`, `BI_Dashboard_Comments`, `BI_Dashboard_UserProbe`). Pour restreindre ce qu'il peut lire, utilisez les règles d'accès natives de Grist.
- **Les exports sont des images.** Les tuiles exportées en PDF et PowerPoint sont des photos de l'écran : pas de graphiques PowerPoint modifiables, texte non sélectionnable dans le PDF, et une tuile rognée à l'écran (un tableau croisé très large) l'est aussi dans le fichier : agrandissez-la avant d'exporter.
- **L'export Excel n'a pas encore été essayé dans Microsoft Excel.** Il est vérifié par relecture du fichier et dans LibreOffice ; si un lien ou une image y paraît de travers, dites-le.
- **L'export PowerPoint demande une connexion** : sa bibliothèque est chargée à la demande depuis un CDN (version figée, empreinte vérifiée). L'export PDF n'appelle aucun service extérieur.
- **Le premier calcul dans le temps est un peu lent.** Le cumul, le cumul depuis janvier et la comparaison à l'année d'avant passent par un moteur SQL (environ 34 Mo) qui se télécharge la première fois qu'un de ces calculs sert ; les autres tuiles n'en ont pas besoin. Si ce moteur ne peut pas se charger, ces calculs affichent une erreur.
- **Nuage de mots et lecture de PDF : pas dans cette version.** Ces deux fonctions demandent des extensions fournies par l'hôte Grist Factory Suite : elles sont grisées dans l'interface quand le widget tourne seul, et un clic l'explique. Les mots-clés calculés à partir d'une colonne de texte, eux, ne dépendent d'aucune extension.
- **Calculs dans le temps simplifiés.** Le cumul, le cumul depuis janvier et la comparaison à l'année d'avant se règlent sur une tuile en barres, par mois uniquement : ce n'est pas un langage de mesures complet façon DAX.
- **Quelques choix de conception.** La tuile « Points / bulles » regroupe (un point par catégorie, pas par ligne) ; le radar ne filtre pas les autres tuiles ; une table plate affiche 500 lignes au plus ; les filtres croisés et les niveaux de détail sont communs à tous les onglets.
- **Tables liées : un périmètre volontairement simple.** Seules les Références simples sont suivies (une ligne de votre table pour une ligne de l'autre), sur deux niveaux et douze liaisons au plus ; pas en suivant leurs lignes une à une. Le sens inverse (« les commandes d'un client ») et les listes de références (une colonne qui désigne plusieurs lignes d'une autre table) passent par des résumés d'une seule étape (nombre, somme, moyenne, minimum, maximum), qui ignorent les filtres du tableau de bord ; une ligne désignée deux fois par la même liste compte une fois. Une tuile lit par défaut la table de travail de l'onglet, avec les colonnes qu'on lui a jointes, et peut lire une autre table du document (champ « Table » du formulaire) ; les filtres d'une tuile ne touchent que les tuiles de la même table. Une ancienne version du widget qui rouvre un tableau de bord enregistré avec des tables liées ne connaît pas ces liaisons et les perd à sa prochaine sauvegarde.
- **Onglet d'ouverture d'une vue : jamais essayé dans un vrai Grist.** Elle a été écrite d'après les sources de Grist et jouée contre un faux Grist : ni la réponse de Grist à l'écriture des options d'une section, ni le droit de la faire pour une personne qui n'est pas propriétaire du document, ni l'effet d'une vue partagée entre plusieurs personnes n'ont été vérifiés. Elle n'existe pas dans la Grist Factory Suite.
- **Textes tirés de vos données non traduits.** Seule l'interface est bilingue : les titres de tuile composés à partir de noms de colonnes et les en-têtes des exports gardent le nom de vos colonnes.
- **Pas encore essayé** : le widget avec un compte en lecture seule (on s'attend à ce que les clics de filtrage fonctionnent dans le navigateur, mais que l'enregistrement des vues, des commentaires et de la configuration soit refusé), la reconnaissance automatique de l'auteur d'un commentaire (sinon, le nom se saisit à la main), et l'usage sur téléphone.
- **Navigateurs.** Le widget a surtout été essayé sous Chromium (Chrome, Edge). Firefox et Safari n'ont pas été vérifiés.

## Sécurité et confidentialité

**Vos données ne quittent pas votre navigateur, hors de Grist.** Le widget n'a pas de serveur et n'envoie aucune donnée ailleurs : les seules adresses qu'il contacte sont celles du tableau ci-dessous. Tout se calcule dans la page, y compris les gros volumes et les exports.

### Ce que le widget lit et écrit avec l'accès complet

- Il **lit** la table de travail que vous choisissez (la première du document au démarrage), les métadonnées de ses colonnes (type, format) et, à la demande, les pièces jointes d'une colonne.
- Il **écrit** dans trois tables internes, jamais dans vos données : `BI_Dashboard_Config` (le tableau de bord ; elle n'est créée qu'à votre première modification, pas à l'ouverture), `BI_Dashboard_Comments` (les commentaires) et `BI_Dashboard_UserProbe` (une ligne éphémère pour connaître l'adresse de la personne qui commente).
- **Mise à jour des noms de colonnes.** Les documents créés par une version antérieure ont des colonnes aux noms français dans `BI_Dashboard_Config` (`Nom`, `TypeRapport`, `DateModif`, `ModifiePar`). Le widget lit les deux jeux de noms, ancien et nouveau. Quand vous ouvrez un tel document **en tant que propriétaire**, une fenêtre propose de les renommer en anglais (`Name`, `ReportType`, `ModifiedAt`, `ModifiedBy`) : quelques secondes, **vos données ne changent pas**, aucune table n'est ajoutée ni renommée. Les autres personnes du document ne voient pas cette fenêtre et continuent sur les noms d'avant.
- Il ne modifie vos tables que sur un **geste explicite, après une fenêtre de confirmation** : la création d'une table à l'import d'un CSV exporté de Power BI, et l'ajout d'une colonne de mots-clés puis l'écriture de ses cellules vides.
- **(Bêta)** Il **lit** `_grist_Pages` et `_grist_Views_section` et **range** les pages de ses trois tables internes : Grist ajoute une page par table au bout de la liste de gauche, le widget les met en sous-pages de la page qui le porte, repliées par défaut (Grist 1.7.0 et suivants), une seule fois par page (une page que vous déplacez ensuite n'est plus touchée). Rien n'est supprimé ni renommé ; si Grist ou l'hôte refuse, un avertissement dans la console et les pages restent où Grist les a mises.
- **(Onglet d'ouverture d'une vue)** Quand vous réglez ou retirez l'onglet d'ouverture d'une vue, le widget écrit les options de **sa propre section** dans `_grist_Views_section` (une écriture `UpdateRecord`, le reste de la ligne est recopié tel quel). Grist ne lui dit pas laquelle est la sienne : il pose d'abord, une seule fois par session, un marqueur éphémère dans les options de chaque section qui porte ce widget (24 au plus), reconnaît la sienne à celui que Grist lui renvoie, puis retire tous les marqueurs. Une section d'un autre widget n'est jamais écrite. Si Grist refuse (droits insuffisants), un message le dit et rien ne change.
- Il n'utilise jamais `RemoveTable`, `RemoveColumn` ni `BulkRemoveRecord`.
- Il garde jusqu'à cinq choix dans le **`localStorage`** de votre navigateur : la langue de l'interface (`gristbi_lang`), le nom que vous donnez à vos commentaires (`gristbi_comment_author`), le nom de la dernière table ouverte (`gristbi_last_table`, pour rouvrir le widget sur la même table) et, si vous les réglez, le thème clair ou sombre (`gristbi_theme`) et les couleurs « Grist » (`gristbi_palette`) ; le kit des apps Grist Factory qu'il embarque peut y garder, lui aussi, des choix d'affichage (thème, langue). Aucune donnée de votre document n'y est écrite (seulement le nom d'une table), et le code du widget n'écrit ni cookie, ni `sessionStorage`, ni IndexedDB. Lancé dans la Grist Factory Suite, ces choix sont gardés chez elle plutôt que dans le navigateur.

### Ce que le widget charge, et quand

| Quoi | D'où | Quand |
|---|---|---|
| API de widget de Grist (`grist-plugin-api.js`) | `docs.getgrist.com` | au démarrage |
| La page du widget, ses scripts, ECharts 6.1.0 | le site qui héberge le widget | au démarrage |
| DuckDB-WASM 1.32.0 (et ses dépendances Apache Arrow, FlatBuffers, tslib) | copies dans `js/vendor/`, même site | la première fois qu'un calcul dans le temps (cumul, cumul depuis janvier, comparaison à l'année d'avant) sert |
| ExcelJS 4.4.0 | copie dans `js/vendor/`, même site | au premier export Excel |
| Kit des apps Grist Factory (`kit/`) : fenêtres de confirmation, ambiance, mise à jour des noms de colonnes | même site | au démarrage, puis à la première fenêtre de confirmation ; la mise à jour des noms seulement si un document aux noms d'avant doit être renommé |
| PptxGenJS 4.0.1 | `cdn.jsdelivr.net`, version figée, empreinte d'intégrité (SRI, sha384) | au premier export PowerPoint |
| Extensions de l'hôte Grist Factory Suite (`d3-cloud`, `pdf.js`) | l'adresse et l'empreinte que l'hôte donne | seulement si le widget est lancé dans cet hôte et que l'extension est ajoutée : jamais en version autonome |
| Preuve que vous êtes propriétaire du document | l'API du document, à l'adresse que Grist donne, avec un jeton d'écriture : une seule requête de lecture dont la réponse (accordée ou refusée) est la seule chose retenue ; jamais dans l'hôte Grist Factory Suite | une fois, seulement quand un document aux noms de colonnes d'avant doit être renommé |
| Pièces jointes d'une publication | l'API du document, à l'adresse que Grist donne avec un jeton en lecture seule (refusée si elle n'est pas en https) | à chaque PDF d'un lot de mots-clés, avec l'extension seulement |

Chaque dossier de `js/vendor/` contient la licence de la bibliothèque qu'il embarque.

### Comment c'est verrouillé

- **Un seul chargeur de code.** Tout code chargé à l'exécution passe par `js/loader.js` : https obligatoire hors du site lui-même, empreinte d'intégrité exigée pour tout autre site, aucun identifiant dans l'adresse. Les modules ES se demandent par nom, depuis une liste fermée (`js/modules.js`).
- **Un seul chemin pour écrire du HTML.** Tout balisage écrit dans la page passe par `js/safe-html.js` (liste blanche de balises, d'attributs et de styles), jamais par `innerHTML`. Les valeurs de vos cellules et la configuration lue dans le document sont traitées comme des entrées non fiables et échappées.
- **Une politique de sécurité du contenu** (balise `<meta>` en tête d'`index.html`) refuse tout par défaut, puis n'ouvre que le nécessaire : les scripts du site lui-même, deux adresses entières d'un autre site (l'API de Grist et PptxGenJS chez jsDelivr, jamais « n'importe quel script https »), un seul script en ligne vérifié par empreinte, aucun formulaire qui part. `'unsafe-eval'` y est permis, car le script d'API que Grist sert (`grist-plugin-api.js`) s'exécute par `eval` et le widget ne démarrerait pas dans Grist sans cela ; aucun code de ce dépôt n'appelle `eval` ni `new Function`. Les styles en ligne restent permis, car la photographie des tuiles pour les exports et ECharts en posent.

Une faille se signale **sans ouvrir d'issue publique** : onglet « Security » du dépôt GitHub, puis « Report a vulnerability » (signalement privé).

## Héberger votre propre copie

Le widget est une **page statique** : pas de `package.json`, pas d'étape de build, pas de serveur applicatif. Pour l'héberger vous-même, copiez le dépôt sur n'importe quel hébergement statique en https (GitHub Pages, un serveur web, un stockage objet…) et collez son adresse dans Grist à la place de celle ci-dessus.

Deux points d'attention : selon la façon dont Grist cadre le widget, ses modules ES se chargent en mode CORS, donc le serveur doit envoyer l'en-tête `Access-Control-Allow-Origin` (GitHub Pages le fait) ; sans lui, le moteur SQL et les fenêtres de confirmation ne se chargent pas et le widget retombe sur ses solutions de repli (calcul en JavaScript, boîtes de dialogue du navigateur). Et ouvert directement dans un navigateur, hors de Grist, il n'affiche rien d'utile : il a besoin de l'API de Grist pour lire une table.

## Sous le capot

JavaScript sans framework ni étape de build ; la configuration du tableau de bord est stockée dans la table Grist interne `BI_Dashboard_Config`. Graphiques : [Apache ECharts](https://echarts.apache.org/) 6.1.0. Calculs dans le temps : [DuckDB-WASM](https://github.com/duckdb/duckdb-wasm) 1.32.0. Export Excel : [ExcelJS](https://github.com/exceljs/exceljs) 4.4.0. Export PowerPoint : [PptxGenJS](https://gitbrent.github.io/PptxGenJS/) 4.0.1. L'export PDF est écrit sans bibliothèque. Les bibliothèques embarquées sont des copies locales dans `js/vendor/`, jamais chargées depuis un CDN (un réseau d'entreprise qui filtre un CDN laisserait sinon les graphiques vides, sans erreur), à l'exception de PptxGenJS.

## Donner un retour

Les retours sont ce qui manque le plus à cette alpha. Ouvrez une *issue* sur ce dépôt en disant : ce que vous attendiez, ce qui s'est passé, le navigateur utilisé, la taille approximative de la table (lignes et colonnes) et, si vous le pouvez, une capture d'écran. Évitez d'y coller des données sensibles. Cherchés en priorité : de vraies tables avec beaucoup de colonnes, des colonnes Référence, des dates et heures, de gros volumes, et tout ce qui est confus dans l'interface.

## Licence

Le code de ce dépôt est publié sous **GNU GPL v3.0** : voir [LICENSE](./LICENSE). Les bibliothèques embarquées gardent leur propre licence, incluse dans chaque dossier de `js/vendor/` :

| Bibliothèque | Licence |
|---|---|
| Apache ECharts, Apache Arrow, FlatBuffers | Apache-2.0 |
| DuckDB-WASM, ExcelJS | MIT |
| tslib | 0BSD |

## Crédits

Conçu et développé par **[Grist Factory](https://grist-factory.fr)**, qui réalise des widgets libres pour Grist. Merci à l'équipe de [Grist](https://www.getgrist.com/) pour la plateforme et son API de widgets, et aux auteurs des bibliothèques libres citées plus haut.

---

## English summary

**Grist BI Dashboard** is a custom [Grist](https://www.getgrist.com/) widget that turns a table of your document into an interactive dashboard, borrowing mechanics from Power BI and DigDash: several charts and key figures on the same table that **filter each other on click** (cross-filtering), **drill-down** with a breadcrumb, saved views, multiple tabs, and **PDF and PowerPoint exports**. It is a static web page: no server, no build step, and your data stays in your Grist document.

> [!NOTE]
> **Alpha.** Usable, but mostly tested on demo data (one real-document trial on a 47,000-row table). Try it on a copy of your data, and please report what breaks.

**Try it:** in a Grist page, add a *Custom* widget, choose *Custom URL*, paste the address below and grant *Full document access*.

```text
https://grist-factory.github.io/grist-widget-grist-BI/
```

**Quick start**

1. The widget reopens the **last table you used** (otherwise the table of the most recently saved dashboard, then the first table of your document); use the button at the top left to pick another one. When a column is a *Reference* to another table, that table's columns appear in every column list under its name, and picking one links the table automatically (you can also link another table on keys you choose).
2. Click **Edit**. On an empty dashboard it suggests tiles based on your columns; or click **Add**, pick a tile type, choose columns and watch the live preview.
3. Click a bar or a slice to filter every other tile; click again to clear. Click a year to drill down to quarters and months. Use **Filter** for ranges, dates and text search.
4. Save a **view** to come back to a filtered state in one click; add **tabs** for more tiles.
5. In **Settings › Opening of this view**, choose the dashboard tab that a given Grist view opens on, for everyone who arrives from that view (the widget saves it in the document itself; not tried in a real Grist yet, and not available inside Grist Factory Suite).
6. In **Settings** (gear icon), pick one of five tile **styles**, one of five tab **layouts**, the interface language (French or English) and the interface appearance (theme: automatic, light or dark; colours: Grist Factory or Grist, which follows your Grist instance closely; a personal choice, not saved with the dashboard).
7. **Export** to PDF or PowerPoint (the tab as drawn on screen), or to Excel (every tab: a dashboard sheet of images laid out as on screen, plus a data sheet of named Excel tables).

**What it offers:** 22 tile types (bars, lines and areas, combo with Pareto, pies and donuts, treemap, sunburst, Sankey, calendar, Gantt, histogram, box plot, scatter and bubbles, radar, waterfall, funnel, gauge, key figure, progress, pivot table, heatmap, flat table, text note); key figures with change, sparkline and target; running total, total since January and comparison with last year; advanced filters; comments per tile; import of a Power BI file's layout (`.pbix`/`.pbit`); aggregations computed directly in the page (about 30 ms for 500,000 rows); an in-browser SQL engine (DuckDB-WASM) is loaded only for the time-based measures.

**Known limits of the alpha**

- Few real-world trials so far: expect rough edges with wide tables, Reference columns, date-times and very large tables.
- Full document access is required (Grist has no intermediate level for a widget that saves its own configuration). The widget creates three internal tables (`BI_Dashboard_Config`, `BI_Dashboard_Comments`, `BI_Dashboard_UserProbe`; the first one only at your first change, not when you open the document) and never creates or edits your data tables without an explicit confirmation.
- Documents created by an earlier version have French column names in `BI_Dashboard_Config`. The widget reads both the old and the new names; when the document **owner** opens such a document, a window offers to rename those four columns to English (a few seconds, your data does not change, no table is added or renamed). Other people continue on the old names without seeing the window.
- The widget keeps up to five preferences in your browser's `localStorage` (the interface language, the name you give your comments, the name of the last table it opened, so it reopens on the same table, and, if you set them, the light/dark theme and the Grist colours; the Grist Factory kit it embeds may keep display choices there too), never the data of your document (only a table name), and writes no cookie, `sessionStorage` or IndexedDB. Inside Grist Factory Suite, those choices are kept by the suite instead.
- PDF and PowerPoint exports are **images** of the tiles, not editable charts; the PowerPoint export needs an internet connection to load its library. The Excel export has been checked in LibreOffice but not yet in Microsoft Excel.
- The first calculation over time (running total, total since January, comparison with last year) downloads the SQL engine (about 34 MB).
- The word cloud and PDF reading need extensions that are not part of this standalone version; they appear greyed out.
- Mostly tried in Chromium-based browsers; read-only accounts and phones have not been tried.
- Linked tables are deliberately simple: only single Reference columns are followed (one row of your table for one row of the other), up to two levels and twelve links; no reference lists yet, and not the reverse direction ("the orders of a customer"). A tile always reads the tab's working table with the columns joined to it. An older version of the widget that reopens a dashboard saved with linked tables does not know those links and loses them on its next save.
- Only the interface is bilingual; titles and export headers built from your column names are not translated.

**License:** GNU GPL v3.0, see [LICENSE](./LICENSE). Bundled libraries keep their own licenses (Apache-2.0, MIT, 0BSD), included in each `js/vendor/` folder. Made by [Grist Factory](https://grist-factory.fr).
