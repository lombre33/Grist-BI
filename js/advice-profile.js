/*
 * Profil des colonnes pour les suggestions de tuiles (js/advice.js, js/advice-tile.js) : ce que contient chaque colonne,
 * jugé sur les VALEURS (jamais sur le nom seul), son rôle (mesure, catégorie, date, note, identifiant, référence, liste…), l'axe du
 * temps et les mesures d'un tableau. Pur JS, sans DOM ni Grist, testable sous Node (dev-tests/test-advice.js).
 *
 * Ce fichier est la première part de js/advice.js (coupé en trois le 10/12/2026 pour que chacun se lise d'une traite, audit `gwaudit`
 * A-TAILLE-01) : le profil, puis js/advice.js (les tuiles suggérées : candidats, notes, choix), puis js/advice-tile.js (valeurs par
 * défaut, avertissements de lisibilité, miniatures). Rien n'a changé de nom : `GristBI.advice` rend la même API qu'avant. Il se charge
 * AVANT js/advice.js (index.html) et n'expose rien d'autre que ses fonctions à ces deux fichiers (`GristBI.adviceProfile`, interne).
 *
 * AUCUN TEXTE EN DUR : ce fichier ne renvoie aucune phrase ; les clés i18n sont celles de js/advice.js et js/advice-tile.js.
 * Les noms de colonnes (« montant », « taux », « âge »…) ne sont qu'un INDICE de plus, lu par js/advice-names.js : les valeurs décident d'abord.
 */
(function (root, factory) {
  const inNode = typeof module === 'object' && module.exports;
  const ns = inNode ? null : (root.GristBI = root.GristBI || {});
  const api = inNode ? factory(require('./data.js'), require('./advice-names.js')) : factory(root.GristBI.data, root.GristBI.adviceNames);
  if (inNode) module.exports = api; else ns.adviceProfile = api;
})(typeof self !== 'undefined' ? self : this, function (data, names) {
  'use strict';

  // Lignes lues au plus pour profiler une colonne, et plafond du nombre de valeurs distinctes
  // retenues : un tableau de 47 000 lignes se profile en quelques millisecondes, mais rien ne sert
  // de construire un Set de plusieurs dizaines de milliers de chaînes pour apprendre qu'une colonne
  // est « presque unique ».
  const SCAN_LIMIT = 20000;
  // Échelles bornées qu'une colonne de « notes » peut avoir : un taux 0-1, un Likert 1-5 ou 1-7, une note sur 10 ou sur 20, un pourcentage.
  const SCORE_TOPS = [1, 5, 7, 10, 20, 100];
  const DISTINCT_CAP = 1000;
  const KIND_SAMPLE = 200;
  // Au-delà, une colonne texte n'est plus une « catégorie » raisonnable pour un graphique à barres.
  const MAX_CATEGORIES = 30;

  // Partagés par js/advice.js (radar, libellés) et js/advice-tile.js (avertissements de lisibilité) : définis une fois ici.
  const RADAR_MAX_AXES = 8;
  const LONG_LABEL = 14;

  // Même liste que js/data.js (GRIST_TECHNICAL_COLUMNS) : `manualSort` n'est jamais une donnée.
  const TECHNICAL_COLUMNS = ['id', 'manualSort'];
  const HIERARCHY_RE = /^(.+)\.(Annee|Trimestre|Mois)$/;

  // ---------------------------------------------------------------------------------------------
  // Profil des colonnes
  // ---------------------------------------------------------------------------------------------

  function isEmpty(v) { return v === null || v === undefined || v === ''; }

  // Les lignes à profiler : toutes jusqu'à SCAN_LIMIT, sinon un échantillon RÉPARTI sur toute la table (une ligne tous les
  // N), jamais les premières : une table triée par date n'a, dans ses 20 000 premières lignes, ni les dernières années ni les
  // catégories apparues plus tard (mesuré sur 300 000 lignes : 2 canaux vus sur 3, une seule année de dates sur six).
  function sampleOf(rows) {
    if (rows.length <= SCAN_LIMIT) return rows;
    const step = rows.length / SCAN_LIMIT;
    const out = new Array(SCAN_LIMIT);
    for (let i = 0; i < SCAN_LIMIT; i++) out[i] = rows[Math.floor(i * step)];
    return out;
  }

  // Type Grist RÉEL de chaque colonne de la table de travail, `{ colId: { type: 'Ref:Clients', widgetOptions: '<JSON>' } }`
  // (lu par js/main-session.js:refreshColumnFormats, la même lecture que le format des nombres, puis posé ici). Vide hors Grist ou
  // avant cette lecture : tout se déduit alors des seules valeurs, comme avant. Un `info` passé en argument prime sur ce registre
  // (les essais). Les valeurs seules ne distinguent pas une colonne Référence (un numéro de ligne) d'une colonne de nombres, ni
  // un code postal (texte) d'une quantité : le type Grist, lui, le dit.
  let columnInfoRegistry = {};
  function setColumnInfo(columns) { columnInfoRegistry = (columns && typeof columns === 'object') ? columns : {}; }
  function columnEntry(id, info) {
    const source = info || columnInfoRegistry;
    return (source && Object.prototype.hasOwnProperty.call(source, id) && source[id] && typeof source[id] === 'object') ? source[id] : null;
  }
  function gristTypeOf(id, info) {
    const entry = columnEntry(id, info);
    return entry && typeof entry.type === 'string' ? entry.type : '';
  }
  // Options d'affichage de la colonne (`widgetOptions` est un TEXTE JSON dans Grist), `{}` si illisible.
  function widgetOptionsOf(id, info) {
    const entry = columnEntry(id, info);
    if (!entry || typeof entry.widgetOptions !== 'string' || !entry.widgetOptions) return {};
    try {
      const parsed = JSON.parse(entry.widgetOptions);
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch (e) { return {}; }
  }

  // Nombre représenté par `v` (nombre, ou chaîne numérique que Grist renvoie parfois), sinon null.
  function numericValue(v) {
    if (typeof v === 'number') return Number.isFinite(v) ? v : null;
    if (typeof v === 'string' && v.trim() !== '') {
      const n = Number(v);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  }

  // Colonne qu'on MOYENNE d'ordinaire plutôt qu'on ne l'additionne (note, taux, pourcentage, âge…).
  // Simple indice tiré du nom, en français ou en anglais : la somme reste le choix par défaut, et la
  // personne garde la main sur l'agrégat dans le formulaire.
  // `SCORE_NAME_RE` = les mots d'une grandeur bornée (note, taux, avancement, probabilité…) ; `AVERAGE_NAME_RE` y ajoute ceux qu'on moyenne
  // sans qu'elle soit bornée (âge, moyenne) : jamais une « échelle » à reporter sur un radar, un âge de 77 ans n'est pas une note sur 100.
  const SCORE_WORDS = 'notes?|score|taux|rate|ratio|pct|percent|percentage|pourcentage|satisfaction|avancement|progress|progression|completion|probabilite|probabilité|probability|rating';
  const wordRe = (words) => new RegExp('(^|[^a-zà-ÿ])(' + words + ')([^a-zà-ÿ]|$)|%', 'i');
  const SCORE_NAME_RE = wordRe(SCORE_WORDS);
  const AVERAGE_NAME_RE = wordRe(SCORE_WORDS + '|moyenne|average|avg|age|âge');

  // Prix unitaire (Prix, PrixUnitaire, unit_price, Tarif, PU…) : un montant PAR unité, qu'on ne somme jamais (la somme des prix de
  // 5 000 lignes n'est rien) et qu'on ne choisit pas comme mesure vedette quand la table a aussi un vrai montant (Montant, Total, CA…).
  // Indice tiré du nom comme AVERAGE_NAME_RE (les valeurs seules ne distinguent pas un prix d'un montant) : le nom est coupé en mots
  // (camelCase, `_`, espaces) et un mot de montant (« Prix total ») annule l'indice. Seul le CLASSEMENT change : un prix reste mesure,
  // et s'il est la seule colonne numérique c'est lui qui est proposé (moyenne).
  const PRICE_WORDS = new Set(['prix', 'price', 'prices', 'tarif', 'tarifs', 'pu', 'puht', 'puttc']);
  const UNIT_WORDS = new Set(['unit', 'unite', 'unitaire', 'unitary']);
  const COST_WORDS = new Set(['cout', 'cost']);
  const AMOUNT_WORDS = new Set(['total', 'montant', 'amount', 'revenue', 'revenu', 'ca', 'chiffre', 'somme', 'sum', 'subtotal']);
  function nameWords(name) {
    return String(name == null ? '' : name)
      .replace(/([a-zà-ÿ])([A-ZÀ-Þ])/g, '$1 $2')
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .split(/[^a-z]+/)
      .filter(Boolean);
  }
  function isUnitPriceName(name) {
    const words = nameWords(name);
    if (words.some((w) => AMOUNT_WORDS.has(w))) return false;
    if (words.some((w) => PRICE_WORDS.has(w))) return true;
    if (words.some((w) => UNIT_WORDS.has(w)) && words.some((w) => COST_WORDS.has(w))) return true;
    // Le dictionnaire de noms (js/advice-names.js) lit aussi les fautes et les mots collés : « Prx unitaire », « PrixUnitare », « tarif ».
    return names.kindOf(name) === 'unitPrice';
  }
  // Ce que le nom ajoute au classement : un montant (« Montant », « CA », « Salaire ») passe devant une quantité, elle-même devant une grandeur sans nom
  // d'argent ; un statut ou une entité (« Statut », « Région », « Produit ») passe devant un axe sans nom, et un nom propre devant plus rien.
  const MEASURE_NAME_BONUS = { amount: 1.5, rate: 1.5, quantity: 0.5 };
  // Une note reconnue (par ses sœurs, son format ou son nom) est ce qu'une enquête ou un tableau de notes veut mesurer : elle passe devant une grandeur
  // sans nom d'argent (l'âge des répondants), à égalité avec un taux nommé.
  const SCORE_RANK_BONUS = 1.5;
  const CATEGORY_NAME_BONUS = { status: 0.4, category: 0.3, categoryMod: 0.3, level: 0.2, label: -0.8, text: -1, contact: -1 };
  // Pénalité de classement d'un prix unitaire parmi les mesures : assez forte pour passer derrière un montant qui aurait des
  // négatifs (retours, avoirs : -1 point) ou quelques cases vides, pas assez pour passer derrière une colonne ambiguë (petit entier).
  const UNIT_PRICE_RANK_PENALTY = 3;
  // Une note, un taux, un pourcentage (par le nom, par le format de la colonne Grist ou parce que plusieurs colonnes partagent la même
  // échelle bornée, voir markScores) se MOYENNE : la somme des notes de 90 élèves n'est pas une note.
  // Un nom qui dit « taux », « note », « âge », « délai » (fautes comprises) se moyenne : `sem` est ce que le dictionnaire de noms y a lu.
  function aggFor(p) { return (p.score || p.percent || AVERAGE_NAME_RE.test(p.id) || isUnitPriceName(p.id) || p.sem === 'rate' || p.sem === 'avgMeasure') ? 'avg' : 'sum'; }
  // Un agrégat dont les parts s'additionnent : un anneau, un treemap ou un soleil de moyennes n'est pas « un tout ».
  function additive(m) { return m.count || m.aggFn === 'sum'; }

  function looksLikeIdName(name) {
    return /(^|[^A-Za-z])(id|uuid|ref)([^A-Za-z]|$)/i.test(name) || /[a-z](Id|ID)$/.test(name);
  }

  // Valeurs qui se rangent d'elles-mêmes dans l'ordre du temps (mois, jours, trimestres, années,
  // dates ISO) : une colonne texte de ce genre se prête à une courbe, une colonne « Région » non.
  const MONTH_RE = /^(jan|janv|janvier|fév|fev|févr|fevr|février|fevrier|mar|mars|avr|avril|mai|juin|juil|juillet|aoû|aou|août|aout|sep|sept|septembre|oct|octobre|nov|novembre|déc|dec|décembre|decembre|january|february|march|april|may|june|july|august|september|october|november|december|feb|apr|jun|jul|aug)\.?$/i;
  const WEEKDAY_RE = /^(lun|lundi|mar|mardi|mer|mercredi|jeu|jeudi|ven|vendredi|sam|samedi|dim|dimanche|mon|monday|tue|tuesday|wed|wednesday|thu|thursday|fri|friday|sat|saturday|sun|sunday)\.?$/i;
  const PERIOD_RE = /^(\d{4}([-/]\d{1,2}([-/]\d{1,2})?)?|[TQS][1-4]([ -]\d{4})?|\d{1,2})$/i;

  function timeLikeRatio(values) {
    let total = 0;
    let matching = 0;
    for (const v of values) {
      if (isEmpty(v)) continue;
      total++;
      const s = String(v).trim();
      if (MONTH_RE.test(s) || WEEKDAY_RE.test(s) || PERIOD_RE.test(s)) matching++;
    }
    return total ? matching / total : 0;
  }

  // Toutes les valeurs sont des nombres, années, dates ISO, « T1 »… : le tri par libellé de
  // js/data.js (nombres comparés comme nombres, le reste en ordre naturel) les range alors dans l'ordre
  // du temps. Faux pour des noms de mois (« Avril » < « Janvier ») : jamais proposé pour eux.
  function sortableByLabel(values) {
    let seen = 0;
    for (const v of values) {
      if (isEmpty(v)) continue;
      seen++;
      if (numericValue(v) === null && !PERIOD_RE.test(String(v).trim())) return false;
    }
    return seen > 0;
  }

  // 'date' | 'number' | 'text' d'après un VOTE sur les premières valeurs non vides (une colonne
  // numérique qui contient une cellule texte égarée reste « nombre » ; une colonne mixte à parts
  // égales devient « texte », le choix le plus sûr pour un graphique).
  function columnKind(sampleValues) {
    let sampled = 0;
    let dates = 0;
    let numbers = 0;
    for (const v of sampleValues) {
      sampled++;
      if (data.parseDateValue(v) != null) dates++;
      else if (numericValue(v) !== null) numbers++;
    }
    if (!sampled) return 'text';
    if (dates / sampled >= 0.9) return 'date';
    if (numbers / sampled >= 0.9) return 'number';
    return 'text';
  }

  function profileOne(rows, id, scanned, info) {
    const sample = [];
    const seen = new Set();
    let distinctCapped = false;
    let filled = 0;
    let listCells = 0;
    let min = Infinity;
    let max = -Infinity;
    let negatives = 0;
    let allInteger = true;
    let totalLen = 0;
    let maxLen = 0;
    for (let i = 0; i < scanned; i++) {
      const v = rows[i][id];
      if (isEmpty(v)) continue;
      filled++;
      if (Array.isArray(v)) listCells++; // liste de choix, de références, pièces jointes : `['L', …]`
      if (sample.length < KIND_SAMPLE) sample.push(v);
      if (!distinctCapped) {
        seen.add(String(v));
        if (seen.size >= DISTINCT_CAP) distinctCapped = true;
      }
      const n = numericValue(v);
      if (n !== null && data.parseDateValue(v) == null) {
        if (n < min) min = n;
        if (n > max) max = n;
        if (n < 0) negatives++;
        if (!Number.isInteger(n)) allInteger = false;
      }
      const len = String(v).length;
      totalLen += len;
      if (len > maxLen) maxLen = len;
    }
    const gristType = gristTypeOf(id, info);
    let kind = columnKind(sample);
    // Une colonne Texte ou Choix dont les valeurs ressemblent à des nombres (code postal, « 10 », « 20 ») n'est pas une mesure.
    if (kind === 'number' && (gristType === 'Text' || gristType === 'Choice')) kind = 'text';
    const options = widgetOptionsOf(id, info);
    const named = names.classify(id);
    return {
      id,
      kind,
      // Ce que dit le NOM de la colonne (js/advice-names.js) : une sorte (`amount`, `quantity`, `status`, `contact`… ou ''), ses étiquettes
      // (`target`, `month`…) et le nombre de mots que le dictionnaire ne connaît pas. Un indice : jamais plus fort que les valeurs.
      sem: named.kind,
      semTags: named.tags,
      semExtra: named.extra,
      gristType,
      // Colonne de listes (`['L', …]`) : jamais une catégorie, chaque combinaison deviendrait une « valeur » (voir assignRole).
      listLike: filled > 0 && listCells / filled >= 0.5,
      // Format d'affichage que la personne a choisi dans Grist : un pourcentage se moyenne, une devise s'additionne.
      percent: options.numMode === 'percent',
      money: options.numMode === 'currency',
      role: null,
      // Texte dont les valeurs distinctes sont des mois, jours, trimestres… (voir timeLikeRatio).
      timeLike: kind === 'text' && seen.size >= 3 && timeLikeRatio(Array.from(seen)) >= 0.7,
      filled,
      total: scanned,
      emptyRatio: scanned ? 1 - filled / scanned : 0,
      distinct: seen.size,
      distinctCapped,
      min: kind === 'number' ? min : null,
      max: kind === 'number' ? max : null,
      negatives: kind === 'number' ? negatives : 0,
      allInteger: kind === 'number' ? allInteger : false,
      avgLen: filled ? totalLen / filled : 0,
      maxLen,
      yearLike: false,
      lowCardinality: false,
      ordinal: false
    };
  }

  // Ce que le NOM d'une colonne de nombres décide, quand il est sans équivoque (js/advice-names.js : montant, quantité, téléphone, code postal, semaine,
  // statut… avec leurs fautes). Rend vrai quand le rôle est posé. Le nom ne fait jamais d'une colonne ce que ses valeurs interdisent : une « Semaine » de 1 à
  // 200 reste une mesure (ce n'est pas une semaine), un « Jours de congé » (un mot inconnu de plus) aussi.
  const PERIOD_BOUNDS = { month: [1, 12], week: [1, 53], day: [1, 31], quarter: [1, 4], semester: [1, 2] };
  function numericRoleByName(p) {
    const sem = p.sem;
    if (!sem) return false;
    // Un identifiant, un téléphone, un code postal, une date en numéro de série : jamais additionnés ni moyennés (le téléphone d'un client n'est pas une mesure).
    if (sem === 'contact' || sem === 'id' || sem === 'code' || sem === 'date') {
      if (p.distinct >= 0.5 * p.filled) p.role = 'identifier';
      else p.role = p.distinct <= MAX_CATEGORIES ? 'category' : 'highCardinality';
      return true;
    }
    // Un numéro de mois, de semaine, de jour, de trimestre : un repère du temps, proposé en axe, jamais en mesure (« Semaine » sommée donne 1 378).
    if (sem === 'period') {
      const tag = Object.keys(PERIOD_BOUNDS).find((t) => p.semTags.indexOf(t) !== -1);
      const bounds = tag && PERIOD_BOUNDS[tag];
      if (!bounds || p.semExtra !== 0 || !p.allInteger || p.min < bounds[0] || p.max > bounds[1]) return false;
      p.role = 'measure';
      p.lowCardinality = true;
      p.ordinal = true;
      return true;
    }
    // Un statut, un niveau, une priorité, un type, une entité (client, produit, région…) codés en nombres : des catégories.
    if (p.allInteger && p.distinct >= 2 && (sem === 'status' || sem === 'level' || sem === 'categoryMod' || sem === 'category')) {
      p.role = p.distinct <= MAX_CATEGORIES ? 'category' : 'highCardinality';
      return true;
    }
    return false;
  }
  // Les noms qui disent une vraie MESURE : un petit entier qui porte l'un d'eux (« Quantité » de 1 à 5) n'est pas une catégorie ambiguë.
  const MEASURE_NAME_KINDS = new Set(['amount', 'unitPrice', 'quantity', 'avgMeasure']);

  // Rôle de chaque colonne dans un graphique :
  //  - 'time'      : colonne date ;
  //  - 'timePart'  : colonne dérivée `<date>.Annee/.Trimestre/.Mois` (js/data.js:deriveDateHierarchyColumns) ;
  //  - 'category'  : peu de valeurs différentes (2 à 30), prête à servir d'axe ou de légende ;
  //  - 'measure'   : nombre à agréger ;
  //  - 'identifier': clé quasi unique par ligne (numéro, courriel…), jamais un axe utile ;
  //  - 'freeText'  : texte long (commentaire…) ; 'highCardinality' : trop de valeurs pour un axe ;
  //  - 'constant'  : une seule valeur (ou colonne vide).
  function assignRole(p, byId) {
    const hierarchy = HIERARCHY_RE.exec(p.id);
    if (hierarchy && byId.has(hierarchy[1]) && byId.get(hierarchy[1]).kind === 'date') {
      p.role = 'timePart';
      p.base = hierarchy[1];
      p.part = hierarchy[2];
      return;
    }
    if (p.filled === 0 || p.distinct <= 1) { p.role = 'constant'; return; }
    // Colonne Référence : un NUMÉRO DE LIGNE d'une autre table, que ni additionner ni moyenner n'a de sens (« somme de Client »),
    // et dont les valeurs sont illisibles sur un axe. Colonne de listes : une « valeur » est une combinaison (`L,cadeau,bio`).
    if (/^Ref(List)?:/.test(p.gristType)) { p.role = 'reference'; return; }
    if (p.gristType === 'ChoiceList' || p.gristType === 'Attachments' || p.listLike) { p.role = 'list'; return; }
    if (p.kind === 'date') { p.role = 'time'; return; }
    if (p.kind === 'number') {
      if (p.allInteger && p.min >= 1800 && p.max <= 2200 && p.distinct <= 80) {
        p.role = 'category';
        p.yearLike = true;
        return;
      }
      if (numericRoleByName(p)) return;
      const sequential = p.allInteger && p.distinct === p.filled && p.filled >= 8
        && (p.max - p.min + 1) <= 1.5 * p.filled;
      const namedId = looksLikeIdName(p.id) && p.allInteger && p.distinct >= 0.9 * p.filled;
      if (sequential || namedId) { p.role = 'identifier'; return; }
      // Petit entier peu varié (note de 1 à 5, nombre de personnes…) ou numéro dense répété sur de
      // nombreuses lignes (jour du mois 1-31, semaine, heure) : se range aussi bien en catégorie
      // qu'en mesure — proposé comme axe, jamais comme mesure vedette.
      const dense = p.min >= 0 && (p.max - p.min + 1) <= 31 && p.distinct <= 31 && p.filled >= 3 * p.distinct;
      if (p.allInteger && p.filled >= 10 && (p.distinct <= 7 || dense)) p.lowCardinality = true;
      // Numéro de jour/semaine/heure (nombreuses valeurs, mais denses) : encore moins une mesure.
      p.ordinal = p.lowCardinality && p.distinct > 7;
      if (MEASURE_NAME_KINDS.has(p.sem)) { p.lowCardinality = false; p.ordinal = false; }
      p.role = 'measure';
      return;
    }
    // Par le nom : un courriel, une adresse, un téléphone en texte ; une description ou un commentaire ; un numéro de référence : jamais un axe, même dans un
    // petit tableau où chaque valeur reviendrait « peu de fois ».
    if (p.sem === 'contact' && p.distinct >= 0.5 * p.filled) { p.role = 'identifier'; return; }
    if (p.sem === 'text' && (p.avgLen > 20 || p.distinct > 12)) { p.role = 'freeText'; return; }
    if (p.sem === 'id' && p.distinct >= 0.5 * p.filled) { p.role = 'identifier'; return; }
    if (p.distinct <= MAX_CATEGORIES) { p.role = 'category'; return; }
    if (p.avgLen > 40) { p.role = 'freeText'; return; }
    p.role = p.distinct >= 0.9 * p.filled ? 'identifier' : 'highCardinality';
  }

  // Les colonnes qui sont des NOTES (une échelle bornée qu'on moyenne, jamais qu'on additionne ni qu'on prend pour une catégorie) :
  // des entiers de 0 à 20 sont, selon la table, une note sur 20, le jour du mois, un nombre de personnes… Les valeurs seules ne le
  // disent pas ; trois indices le disent : le nom (note, taux, avancement…), le format de la colonne dans Grist (pourcentage) et,
  // surtout, ses SŒURS — plusieurs colonnes qui plafonnent toutes à 20 (Maths, Français, Anglais) sont une famille de notes. Les
  // tableaux de notes sont le cas d'usage du radar : sans cela, chaque colonne était rangée en « petit entier » (catégorie ET mesure),
  // additionnée, et le radar jamais proposé. Une échelle de 0-1 ou 0-100 n'est reconnue que par son nom ou son format (une quantité
  // de 1 à 98 y ressemble) ; 5, 7 et 10 demandent trois sœurs (une quantité de 1 à 5 est fréquente), 20 en demande deux.
  function scaleTopOf(p) {
    if (p.role !== 'measure' || p.kind !== 'number' || p.min < 0 || p.filled < 10 || p.distinct < 4) return 0;
    return SCORE_TOPS.find((top) => p.max <= top && p.max > top / 2) || 0;
  }

  function markScores(profiles) {
    const tops = new Map(profiles.map((p) => [p, scaleTopOf(p)]));
    const family = (top) => profiles.filter((q) => tops.get(q) === top).length;
    profiles.forEach((p) => {
      const top = tops.get(p);
      if (!top) return;
      const named = SCORE_NAME_RE.test(p.id) || p.percent || p.sem === 'rate';
      const siblings = family(top);
      const proven = named || (top === 20 ? siblings >= 2 : (top !== 1 && top !== 100 && siblings >= 3));
      if (!proven) return;
      p.score = true;
      p.scaleTop = top;
      p.lowCardinality = false;
      p.ordinal = false;
    });
  }

  // Profil de chaque colonne de `columnIds` (par défaut toutes celles de la 1re ligne, sauf `id`). `info` (facultatif) = le type
  // Grist de chaque colonne (voir setColumnInfo) ; sans lui, le registre posé par js/main-session.js.
  function profileColumns(rows, columnIds, info) {
    rows = Array.isArray(rows) ? rows : [];
    const ids = (columnIds || (rows.length ? Object.keys(rows[0]) : []))
      .filter((c) => TECHNICAL_COLUMNS.indexOf(c) === -1);
    const sample = sampleOf(rows);
    const profiles = ids.map((id) => profileOne(sample, id, sample.length, info));
    const byId = new Map(profiles.map((p) => [p.id, p]));
    profiles.forEach((p) => assignRole(p, byId));
    markScores(profiles);
    return profiles;
  }

  // ---------------------------------------------------------------------------------------------
  // Analyse : quelles colonnes jouent quel rôle
  // ---------------------------------------------------------------------------------------------

  // Ajustement du nombre de catégories à un graphique lisible : idéal entre 3 et 8, acceptable
  // jusqu'à 15 (barres horizontales), médiocre jusqu'à 30.
  function cardinalityFit(n) {
    if (n < 2) return -Infinity;
    if (n <= 8) return 1.5 - Math.abs(n - 5) * 0.05;
    if (n <= 15) return 1;
    if (n <= MAX_CATEGORIES) return 0;
    return -1;
  }

  function niceCeil(x) {
    if (!(x > 0)) return 100;
    const p = Math.pow(10, Math.floor(Math.log10(x)));
    const m = x / p;
    const steps = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
    return steps.find((s) => s >= m - 1e-9) * p;
  }

  // Axe temporel le plus parlant, ou null : la colonne `<date>.Annee` (avec drill-down
  // Trimestre/Mois/jour, exactement ce que le bouton « Détailler par Année… » du formulaire pose) quand
  // elle a au moins 3 années, sinon la date brute, sinon une colonne « année » numérique.
  function findTimeAxis(profiles, byId) {
    for (const p of profiles.filter((q) => q.role === 'time')) {
      const annee = byId.get(`${p.id}.Annee`);
      if (annee && annee.distinct >= 3) {
        const drill = [`${p.id}.Trimestre`, `${p.id}.Mois`].filter((c) => byId.has(c)).concat([p.id]);
        return { dimension: annee.id, drillDimensions: drill, base: p.id, granularity: 'year', numericKeys: true };
      }
      // Une seule année : les 12 mois forment bien une chronologie (avec plusieurs années, `.Mois` mélangerait les années) ; un clic
      // détaille par jour. Une courbe de plus de 300 jours additionnés au jour se lit moins bien que 12 points.
      const mois = byId.get(`${p.id}.Mois`);
      if (annee && annee.distinct === 1 && mois && mois.distinct >= 3) {
        return { dimension: mois.id, drillDimensions: [p.id], base: p.id, granularity: 'month' };
      }
      if (p.distinct >= 3) return { dimension: p.id, base: p.id, granularity: 'date' };
    }
    const year = profiles.find((p) => p.role === 'category' && p.yearLike && p.distinct >= 3);
    if (year) return { dimension: year.id, base: year.id, granularity: 'year', numericKeys: true };
    // Un numéro de semaine, de mois, de trimestre ou de jour (« Semaine » de 1 à 52, reconnu par son NOM : js/advice-names.js) : un repère du temps déjà
    // rangé dans l'ordre, jamais une mesure.
    const period = profiles.find((p) => p.role === 'measure' && p.ordinal && p.sem === 'period' && p.distinct >= 3);
    if (period) return { dimension: period.id, base: period.id, granularity: 'label' };
    // Dernier recours : une colonne texte de mois/jours/trimestres. Son ordre d'apparition est pris
    // tel quel (`unchecked`) — on ne sait pas la trier par libellé (« Avril » < « Janvier »).
    const named = profiles.find((p) => p.role === 'category' && p.timeLike && p.distinct >= 3);
    return named ? { dimension: named.id, base: named.id, granularity: 'label', unchecked: true } : null;
  }

  function analyzeColumns(rows, columnIds, info) {
    const profiles = profileColumns(rows, columnIds, info);
    const byId = new Map(profiles.map((p) => [p.id, p]));
    const order = new Map(profiles.map((p, i) => [p.id, i]));
    const byOrder = (a, b) => order.get(a.id) - order.get(b.id);

    // Mesures : vraies colonnes numériques d'abord (sans négatif, peu de cases vides), les petits
    // entiers ambigus en dernier, un prix unitaire derrière tout vrai montant ; l'ordre des colonnes départage (les chiffres clés sont d'ordinaire
    // à droite des axes, mais la première colonne numérique reste le meilleur pari).
    const measures = profiles
      .filter((p) => p.role === 'measure')
      .map((p) => ({ p, score: (p.lowCardinality ? (p.ordinal ? -2 : 0) : 10) + (p.negatives === 0 ? 1 : 0) - p.emptyRatio * 5 - (isUnitPriceName(p.id) ? UNIT_PRICE_RANK_PENALTY : 0) + Math.max(MEASURE_NAME_BONUS[p.sem] || 0, p.score ? SCORE_RANK_BONUS : 0) }))
      .sort((a, b) => (b.score - a.score) || byOrder(a.p, b.p))
      .map((x) => x.p);

    // Axes catégoriels : texte d'abord, puis petits entiers ; par proximité avec 5 catégories.
    const categories = profiles
      .filter((p) => (p.role === 'category' && !p.yearLike) || (p.role === 'measure' && p.lowCardinality && p.distinct >= 2))
      .map((p) => ({ p, score: cardinalityFit(p.distinct) - (p.kind === 'number' ? 1 : 0) + (CATEGORY_NAME_BONUS[p.sem] || 0) }))
      .filter((x) => x.score > -Infinity)
      .sort((a, b) => (b.score - a.score) || byOrder(a.p, b.p))
      .map((x) => x.p);

    return {
      profiles,
      byId,
      measures,
      categories,
      time: findTimeAxis(profiles, byId),
      // Colonne dont on compte simplement les lignes quand il n'existe aucune vraie mesure.
      countColumn: (profiles.find((p) => p.role === 'identifier') || profiles[0] || {}).id || null
    };
  }

  // Les valeurs de `column` dans l'ordre de PREMIÈRE apparition (celui de groupByAggregate, voir
  // CLAUDE.md §7 piège n°14) sont-elles déjà croissantes ? Faux = une courbe ferait des allers-retours
  // au lieu de suivre le temps. Valeurs vides ignorées ; nombres comparés comme nombres, le reste
  // comme chaînes (les dates ISO, « T1 » et « 01 » se rangent correctement ainsi).
  function appearsAscending(rows, column) {
    const seen = new Set();
    let last = null;
    for (const row of rows) {
      const v = row[column];
      if (isEmpty(v) || seen.has(v)) continue;
      seen.add(v);
      if (last !== null) {
        const previousNumber = numericValue(last);
        const currentNumber = numericValue(v);
        const lower = (previousNumber !== null && currentNumber !== null) ? currentNumber < previousNumber : String(v) < String(last);
        if (lower) return false;
      }
      last = v;
    }
    return true;
  }

  return {
    SCAN_LIMIT, SCORE_TOPS, DISTINCT_CAP, KIND_SAMPLE, MAX_CATEGORIES, RADAR_MAX_AXES, LONG_LABEL, TECHNICAL_COLUMNS, HIERARCHY_RE,
    isEmpty, sampleOf, setColumnInfo, numericValue, isUnitPriceName, UNIT_PRICE_RANK_PENALTY, aggFor, additive, timeLikeRatio,
    sortableByLabel, columnKind, profileColumns, niceCeil, cardinalityFit, findTimeAxis, analyzeColumns, appearsAscending
  };
});
