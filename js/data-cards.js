/*
 * Tuiles « simples » : la note (type `text`), l'objectif et la progression (carte KPI avec objectif, tuile Progression) et la table
 * plate (type `table`) — leurs calculs purs, sans DOM ni API Grist, testables sous Node (voir dev-tests/test-data.js).
 *
 * Ce fichier est la suite de js/data.js (coupé le 10/12/2026, audit `gwaudit` A-TAILLE-01 : un fichier ne dépasse pas 600 lignes
 * de code), au même titre que js/data-tiles.js : il reçoit de js/data.js les fonctions communes dont il se sert (`core`) et lui
 * rend les siennes, qui rejoignent l'API publique `GristBI.data` sans changer de nom. Sous Node, js/data.js le charge tout seul ;
 * dans un navigateur, index.html le charge JUSTE APRÈS js/data-tiles.js (avant tout script qui lit `GristBI.data`).
 * Un nouveau type de tuile « simple » (sans graphique) va ICI ; son export Excel dans js/data-export.js.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory;
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.data.extend(factory);
  }
})(typeof self !== 'undefined' ? self : this, function (core) {
  'use strict';

  const {
    escapeHtml, isSeriesTile, refLineKind
  } = core;

  // ---- Tuile Texte (type 'text') ----------------------------------------------------------------
  // Texte libre d'un tableau de bord : titre de section, consigne de lecture, source, date de mise à jour.
  // Aucune donnée, aucune mesure. SÉCURITÉ : ce widget a l'accès `full` au document, et le texte saisi par
  // une personne est relu et affiché chez chaque lecteur du tableau de bord — jamais d'HTML brut. Tout est
  // ÉCHAPPÉ d'abord (escapeHtml), puis seuls quatre repères simples deviennent des balises FIXES :
  // `# titre`, `## sous-titre`, `- élément de liste`, `**gras**`. Pas de lien (à vérifier d'abord dans le cadre
  // isolé de GFS, qui n'autorise que les scripts). Plafond de longueur : TEXT_TILE_MAX caractères.
  const TEXT_TILE_MAX = 2000;
  function textLines(text) {
    return String(text == null ? '' : text).slice(0, TEXT_TILE_MAX).replace(/\r\n?/g, '\n').split('\n');
  }
  function renderTextHtml(text) {
    const inline = (s) => escapeHtml(s).replace(/\*\*([^*]+?)\*\*/g, '<strong>$1</strong>');
    const out = [];
    let para = [];
    let list = [];
    const flushPara = () => { if (para.length) { out.push('<p>' + para.join('<br>') + '</p>'); para = []; } };
    const flushList = () => { if (list.length) { out.push('<ul>' + list.map((li) => '<li>' + li + '</li>').join('') + '</ul>'); list = []; } };
    textLines(text).forEach((raw) => {
      const line = raw.replace(/\s+$/, '');
      let m;
      if (!line.trim()) { flushPara(); flushList(); }
      else if ((m = /^(#{1,2})\s+(.*)$/.exec(line))) { flushPara(); flushList(); const h = m[1].length + 2; out.push('<h' + h + '>' + inline(m[2]) + '</h' + h + '>'); }
      else if ((m = /^\s*[-*]\s+(.*)$/.exec(line))) { flushPara(); list.push(inline(m[1])); }
      else { flushList(); para.push(inline(line)); }
    });
    flushPara();
    flushList();
    return out.join('');
  }
  // Le même texte sans repères, pour les exports (PDF, PowerPoint, Excel).
  function plainTextOf(text) {
    return textLines(text)
      .map((l) => l.replace(/^\s*#{1,2}\s+/, '').replace(/^\s*[-*]\s+/, '• ').replace(/\*\*([^*]+?)\*\*/g, '$1'))
      .join('\n').trim();
  }

  // ---- Image d'une tuile Texte (tuile « Texte et image », 17/12/2026) -----------------------------------------------
  // La tuile Texte peut aussi montrer UNE image, prise dans une colonne de PIÈCES JOINTES de la table qu'elle lit (`tile.imageColumn`) : la première
  // image des lignes encore affichées (un filtre ou un clic ailleurs la change ; une table à une seule ligne donne une image fixe). Aucune adresse
  // web, aucun fichier posé dans la configuration : seul l'identifiant de colonne y est écrit. Réglages facultatifs, jamais écrits à leur valeur par
  // défaut (une tuile d'avant reste identique) : `imagePos` (au-dessus, à gauche, à droite, sous le texte), `imageFit` (entière ou remplie),
  // `imageAlt` (description lue par un lecteur d'écran). Seuls les formats que le navigateur dessine sans risque (PNG, JPEG, GIF, WebP) : jamais un SVG,
  // qui peut porter du script. Pur JS ; le téléchargement et le dessin sont dans js/image-tile.js et js/charts-cards.js.
  const IMAGE_POSITIONS = ['above', 'left', 'right', 'below'];
  const IMAGE_FITS = ['contain', 'cover'];
  const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];
  const IMAGE_ALT_MAX = 200;
  // Une valeur inconnue (version future du widget) est gardée dans la configuration et lue avec le défaut.
  const imagePosOf = (tile) => (tile && IMAGE_POSITIONS.includes(tile.imagePos) ? tile.imagePos : 'above');
  const imageFitOf = (tile) => (tile && IMAGE_FITS.includes(tile.imageFit) ? tile.imageFit : 'contain');
  const imageAltOf = (tile) => (tile && typeof tile.imageAlt === 'string' ? tile.imageAlt.slice(0, IMAGE_ALT_MAX) : '');

  // Les numéros de pièces jointes d'une cellule : Grist rend `['L', 12, 13]` (vide : `null`, `[]` ou `['L']`). Seuls comptent les entiers positifs,
  // chacun une fois.
  function attachmentIdsOf(cell) {
    if (!Array.isArray(cell)) return [];
    const ids = [];
    (cell[0] === 'L' ? cell.slice(1) : cell).forEach((v) => { if (Number.isInteger(v) && v > 0 && !ids.includes(v)) ids.push(v); });
    return ids;
  }

  // Une pièce jointe est une image dessinable d'après ce que Grist en dit (`meta` : `{ type, deleted }` d'une ligne de `_grist_Attachments`).
  const isImageMeta = (meta) => Boolean(meta) && !meta.deleted && IMAGE_TYPES.includes(String(meta.type || '').toLowerCase());

  // L'image à montrer : la première pièce jointe de type image de la première ligne qui en a une (`rows` = les lignes encore affichées, dans l'ordre).
  // `meta` (`Map` numéro -> `{ type, name, deleted }`, ou `null` quand Grist ne l'a pas donnée) écarte les PDF et les pièces supprimées ; un numéro que
  // `meta` ne connaît pas reste candidat (le téléchargement dira ce que c'est). `null` : aucune image.
  function pickImageAttachment(tile, rows, meta) {
    const column = tile && tile.imageColumn;
    if (typeof column !== 'string' || !column || !Array.isArray(rows)) return null;
    const known = meta && typeof meta.get === 'function' ? meta : null;
    for (const row of rows) {
      for (const id of attachmentIdsOf(row && row[column])) {
        const m = known ? known.get(id) : null;
        if (!m || isImageMeta(m)) return { id, name: m ? String(m.name || '') : '' };
      }
    }
    return null;
  }

  // ---- Objectif et progression (carte KPI avec objectif, tuile « Progression ») ---------------------------------
  // Un objectif (valeur saisie `tile.target`, ou colonne `tile.targetColumn` agrégée par `tile.targetAgg`, comme la mesure s'il est
  // absent) donne un pourcentage atteint et un NIVEAU. Deux sens (`tile.targetDir`, absent = « atteindre ou dépasser ») :
  //   - `atLeast` : `good` à partir de `goodPct`, `warn` à partir de `warnPct`, sinon `bad` (90 % et 60 % par défaut) ;
  //   - `atMost` (« ne pas dépasser » : un coût, un délai, un taux d'absence) : le pourcentage reste la part de la limite
  //     consommée, mais le niveau s'inverse — `good` jusqu'à `goodPct`, `warn` jusqu'à `warnPct`, sinon `bad` (100 % et 110 %).
  // Pur JS : les couleurs sont dans css/style.css.
  const DEFAULT_GOOD_PCT = 90;
  const DEFAULT_WARN_PCT = 60;
  const DEFAULT_GOOD_PCT_MAX = 100;
  const DEFAULT_WARN_PCT_MAX = 110;
  // Agrégation de la colonne d'objectifs (jamais `count` : un nombre de lignes n'est pas une cible). Absente = celle de la mesure.
  const TARGET_AGGS = ['sum', 'avg', 'max', 'min'];
  const TARGET_DIRS = ['atLeast', 'atMost'];
  function targetAggOf(tile) {
    if (tile && TARGET_AGGS.includes(tile.targetAgg)) return tile.targetAgg;
    return tile ? tile.aggFn : undefined;
  }
  function targetDirOf(tile) {
    return tile && tile.targetDir === 'atMost' ? 'atMost' : 'atLeast';
  }
  // Seuils par défaut du sens donné : `{ good, warn }`.
  function defaultThresholds(dir) {
    return dir === 'atMost' ? { good: DEFAULT_GOOD_PCT_MAX, warn: DEFAULT_WARN_PCT_MAX } : { good: DEFAULT_GOOD_PCT, warn: DEFAULT_WARN_PCT };
  }
  function finiteNumber(v) {
    if (v == null || v === '') return null;
    const n = typeof v === 'bigint' ? Number(v) : Number(v);
    return Number.isFinite(n) ? n : null;
  }
  // `pct` n'est pas plafonné (104 % se dit), `fill` l'est (la barre ne dépasse pas la piste). Un objectif nul,
  // négatif ou absent n'a pas de sens (division par zéro, « % atteint » inversé) : null.
  function targetProgress(value, target, goodPct, warnPct, dir) {
    const v = finiteNumber(value);
    const g = finiteNumber(target);
    if (v == null || g == null || g <= 0) return null;
    const atMost = dir === 'atMost';
    const defaults = defaultThresholds(atMost ? 'atMost' : 'atLeast');
    const good = finiteNumber(goodPct) != null ? Number(goodPct) : defaults.good;
    const warn = finiteNumber(warnPct) != null ? Number(warnPct) : defaults.warn;
    const pct = (v * 100) / g; // v*100 d'abord : 58/100*100 vaut 57,99999999999999
    const level = atMost ? (pct <= good ? 'good' : (pct <= warn ? 'warn' : 'bad')) : (pct >= good ? 'good' : (pct >= warn ? 'warn' : 'bad'));
    return { pct, fill: Math.min(1, Math.max(0, pct / 100)), level };
  }
  // L'écart à l'objectif en valeur ABSOLUE : `{ side, gap }`, `side` = `under` (la valeur est sous l'objectif), `equal` ou `over`, `gap` =
  // |objectif − valeur| sans bruit de flottant (6 décimales). Un objectif ou une valeur absents, un objectif nul ou négatif : null (comme
  // `targetProgress`). La phrase (« il reste 4 500 », « dépassé de 600 ») dépend du sens : `chart.gap.<sens>.<côté>`.
  function targetGap(value, target) {
    const v = finiteNumber(value);
    const g = finiteNumber(target);
    if (v == null || g == null || g <= 0) return null;
    const gap = Math.round(Math.abs(g - v) * 1e6) / 1e6;
    return { side: gap === 0 ? 'equal' : (v < g ? 'under' : 'over'), gap };
  }
  // Écart SIGNÉ pour un export (valeur − objectif : négatif = il reste, positif = dépassé) ; cellule vide sans valeur ou sans objectif exploitable.
  function signedGap(value, target) {
    const v = finiteNumber(value);
    const g = finiteNumber(target);
    if (v == null || g == null || g <= 0) return '';
    return Math.round((v - g) * 1e6) / 1e6;
  }
  // Une ligne par catégorie : valeur, objectif (de la colonne d'objectifs agrégée par catégorie, sinon la valeur
  // saisie, la même pour toutes), progression et écart. `targetGroups` : mêmes catégories, agrégées sur la colonne d'objectifs.
  function progressRows(valueGroups, targetGroups, fixedTarget, goodPct, warnPct, dir) {
    const byKey = new Map();
    (targetGroups || []).forEach((g) => byKey.set(String(g.dimension), g.value));
    return valueGroups.map((g) => {
      const target = targetGroups ? (byKey.has(String(g.dimension)) ? byKey.get(String(g.dimension)) : null) : fixedTarget;
      const prog = targetProgress(g.value, target, goodPct, warnPct, dir);
      const gap = targetGap(g.value, target);
      return { key: g.dimension, value: g.value, target: finiteNumber(target), pct: prog ? prog.pct : null, fill: prog ? prog.fill : 0, level: prog ? prog.level : null, side: gap ? gap.side : null, gap: gap ? gap.gap : null };
    });
  }

  // ---- Objectifs sur les barres et la courbe (lot 2 de « Objectifs et cibles ») -------------------------------------
  // Une barre peut être COLORÉE selon son niveau d'objectif (`tile.colorByTarget`, seuils et sens de la carte KPI : `goodPct`, `warnPct`,
  // `targetDir`) : seulement sur des barres brutes à UNE série (une barre par catégorie), et seulement quand il y a un objectif par catégorie
  // — la valeur fixe de la ligne de repère (`refLine: 'value'`) ou une colonne d'objectifs (`refLine: 'column'`) ; jamais avec la moyenne
  // (une moyenne n'est pas un objectif). La couleur ne porte jamais seule le niveau : l'infobulle dit « Réel · Objectif · % de l'objectif ».
  function supportsTargetColor(tile) {
    if (!tile || tile.type !== 'bar' || isSeriesTile(tile)) return false;
    const kind = refLineKind(tile);
    return kind === 'value' || kind === 'column';
  }
  function targetColorOn(tile) {
    return !!tile && tile.colorByTarget === true && supportsTargetColor(tile);
  }
  // Les objectifs à dessiner sur un graphique, UN par catégorie affichée (même ordre que `categories`) : `{ target, pct, level, side, gap }`
  // (voir `progressRows`) — ou `null` quand rien ne se dessine (ligne de repère absente ou « moyenne », colonne d'objectifs non agrégée).
  // `values` : la valeur de chaque catégorie pour une série unique (sert au pourcentage et à la couleur), sinon `[]`.
  // Une catégorie sans objectif (cellule vide, catégorie absente de la colonne, objectif nul ou négatif) a `target: null` : ni trait ni couleur, jamais un 0.
  function targetMarkRows(tile, categories, values, targetGroups) {
    const kind = refLineKind(tile);
    if (kind !== 'column' && !(kind === 'value' && targetColorOn(tile))) return null;
    if (kind === 'column' && !Array.isArray(targetGroups)) return null;
    const groups = (categories || []).map((dimension, i) => ({ dimension, value: values ? values[i] : null }));
    const rows = progressRows(groups, kind === 'column' ? targetGroups : null, kind === 'value' ? finiteNumber(tile.refValue) : null, tile.goodPct, tile.warnPct, targetDirOf(tile));
    // Un objectif nul ou négatif n'est pas un objectif (comme pour la carte KPI) : une cellule vide agrégée vaut 0 (Somme, Moyenne, Max…), donc la
    // catégorie sans objectif n'aurait sinon un trait posé sur l'axe. Ni trait, ni couleur, ni pourcentage.
    return rows.map((r) => (r.target != null && r.target > 0 ? r : { ...r, target: null, pct: null, fill: 0, level: null, side: null, gap: null }));
  }

  // Une jauge avec objectif (lot 3 d'« Objectifs et cibles ») : la progression de la valeur (même calcul, mêmes seuils et même sens que la carte
  // chiffre clé) et, pour le repère sur le cadran, la position de l'objectif sur l'échelle `min`-`max` (`frac`, 0 à 1) — `null` quand l'objectif sort
  // de l'échelle (le repère n'a alors nulle part où se poser : la phrase de la jauge dit quand même la part atteinte). Sans objectif exploitable
  // (absent, nul, négatif) ou sans valeur : `null`, la jauge reste celle d'avant.
  function gaugeGoal(tile, value, target, min, max) {
    const prog = targetProgress(value, target, tile && tile.goodPct, tile && tile.warnPct, targetDirOf(tile));
    if (!prog) return null;
    const goal = finiteNumber(target);
    const lo = finiteNumber(min);
    const hi = finiteNumber(max);
    const onScale = lo != null && hi != null && hi > lo && goal >= lo && goal <= hi;
    return { ...prog, target: goal, frac: onScale ? (goal - lo) / (hi - lo) : null };
  }
  // Le seuil vertical d'un histogramme (`tile.threshold`) : sa valeur et sa place (0 à 1) sur l'axe des classes, qui va de la borne basse de la
  // première classe à la borne haute de la dernière — `null` sans seuil, avec un seuil qui n'est pas un VRAI nombre (jamais un texte relu d'une
  // configuration) ou hors des classes (rien à tracer). Les classes ont toutes la même largeur : la place d'une valeur est proportionnelle.
  function histogramThresholdOf(tile, bins) {
    if (!tile || tile.type !== 'histogram' || !Array.isArray(bins) || !bins.length) return null;
    const value = tile.threshold;
    if (typeof value !== 'number' || !Number.isFinite(value)) return null;
    const lo = bins[0].lo;
    const hi = bins[bins.length - 1].hi;
    if (!(hi > lo) || value < lo || value > hi) return null;
    return { value, lo, hi, frac: (value - lo) / (hi - lo) };
  }

  // Courbe de tendance d'une carte KPI : valeurs des groupes de `trendDimension`, dans l'ordre croissant quand
  // TOUTES les clés sont numériques (années), sinon dans l'ordre d'apparition des données (mois, dates).
  function sparklineValues(groups) {
    const list = (groups || []).filter((g) => finiteNumber(g.value) != null);
    const numeric = list.length > 0 && list.every((g) => finiteNumber(g.dimension) != null);
    const ordered = numeric ? list.slice().sort((a, b) => Number(a.dimension) - Number(b.dimension)) : list;
    return ordered.map((g) => Number(g.value));
  }
  // Tracé SVG (viewBox 0 0 100 30) d'une série : `line`, `area` (fermée vers le bas), dernier point en % de la
  // largeur/hauteur (`last`, pour un point HTML qui ne se déforme pas avec `preserveAspectRatio="none"`).
  // Moins de deux valeurs : null. Série plate : trait au milieu.
  function sparklineGeometry(values, width, height, pad) {
    const w = width || 100;
    const h = height || 30;
    const p = pad == null ? 3 : pad;
    const vs = (values || []).filter((v) => Number.isFinite(v));
    if (vs.length < 2) return null;
    const min = Math.min(...vs);
    const max = Math.max(...vs);
    const span = max - min;
    const pts = vs.map((v, i) => [
      (i / (vs.length - 1)) * w,
      span === 0 ? h / 2 : h - p - ((v - min) / span) * (h - 2 * p)
    ]);
    const r = (n) => Math.round(n * 100) / 100;
    const line = pts.map((pt, i) => `${i ? 'L' : 'M'}${r(pt[0])} ${r(pt[1])}`).join(' ');
    const last = pts[pts.length - 1];
    return { line, area: `${line} L${w} ${h} L0 ${h} Z`, last: { x: r((last[0] / w) * 100), y: r((last[1] / h) * 100) } };
  }

  // ---- Table plate (type 'table') -----------------------------------------------------------------
  // Une liste de colonnes choisies (`tile.columns`, dans l'ordre voulu), une ligne par ligne de la table de
  // travail, après les filtres (mêmes lignes que le bouton « Détail », `rowsForTile`). Aucune agrégation : c'est
  // la donnée telle quelle. Pur JS ici ; le DOM (en-têtes triables, plafond d'affichage) est dans js/charts.js.
  const TABLE_TILE_MAX_ROWS = 500;        // lignes AFFICHÉES (un tableau HTML sans pagination au-delà ne se lit plus)
  const TABLE_EXPORT_MAX_ROWS = 100000;   // lignes d'une feuille Excel (la limite d'Excel est à 1 048 576)

  // Colonnes à afficher : celles de `tile.columns` qui existent encore dans les lignes (une colonne supprimée ou
  // renommée dans Grist ne casse pas la tuile, elle disparaît). Sans ligne, on ne peut rien vérifier : la liste
  // choisie est rendue telle quelle pour garder les en-têtes d'une table filtrée à vide.
  function tableColumnsOf(tile, rows) {
    const wanted = (tile && Array.isArray(tile.columns)) ? tile.columns.filter((c) => typeof c === 'string' && c) : [];
    if (!rows || !rows.length) return wanted;
    return wanted.filter((c) => Object.prototype.hasOwnProperty.call(rows[0], c));
  }

  function isEmptyCell(v) { return v == null || v === ''; }

  // Texte d'une cellule NON numérique : vide pour null, liste de choix Grist (['L', 'a', 'b']) lue comme
  // « a, b », jamais « [object Object] ». Les nombres passent par GristBI.format (js/charts.js).
  function cellText(v) {
    if (v == null) return '';
    if (Array.isArray(v)) return (v[0] === 'L' ? v.slice(1) : v).map(cellText).join(', ');
    if (typeof v === 'object') { try { return JSON.stringify(v); } catch (e) { return ''; } }
    return String(v);
  }

  // Ordre de deux cellules : nombres comme des nombres, le reste comme du texte avec les nombres « naturels »
  // (« Lot 2 » avant « Lot 10 »), sans tenir compte de la casse. Les dates `AAAA-MM-JJ` se trient telles quelles.
  function compareCells(a, b) {
    if (typeof a === 'number' && typeof b === 'number') return a - b;
    if (typeof a === 'bigint' && typeof b === 'bigint') return a < b ? -1 : (a > b ? 1 : 0);
    return cellText(a).localeCompare(cellText(b), undefined, { numeric: true, sensitivity: 'base' });
  }

  // Copie triée (le tableau d'origine, partagé avec toutes les tuiles, n'est jamais modifié). Les cellules vides
  // vont TOUJOURS à la fin, dans les deux sens. Tri stable. `dir` autre que 'asc'/'desc' : ordre d'origine.
  function sortRowsBy(rows, column, dir) {
    if (!column || (dir !== 'asc' && dir !== 'desc')) return rows;
    const sign = dir === 'desc' ? -1 : 1;
    return rows.slice().sort((r1, r2) => {
      const leftValue = r1[column];
      const rightValue = r2[column];
      const ae = isEmptyCell(leftValue);
      const be = isEmptyCell(rightValue);
      if (ae || be) return ae === be ? 0 : (ae ? 1 : -1);
      return sign * compareCells(leftValue, rightValue);
    });
  }

  // Déplace `id` de `delta` rangs (-1 = vers le haut) dans la liste ordonnée `order`, sans sortir de ses bornes.
  // Renvoie une copie ; une valeur absente ou un déplacement impossible rendent la même liste.
  function moveInOrder(order, id, delta) {
    const list = order.slice();
    const i = list.indexOf(id);
    const j = i + delta;
    if (i === -1 || j < 0 || j >= list.length) return list;
    list.splice(j, 0, list.splice(i, 1)[0]);
    return list;
  }

  // Cycle du clic sur un en-tête : croissant -> décroissant -> ordre d'origine.
  function nextSortDir(current) { return current === 'asc' ? 'desc' : (current === 'desc' ? null : 'asc'); }

  // Feuille d'export : mêmes colonnes et même ordre que la tuile, valeurs brutes (un nombre reste un nombre dans
  // Excel). `maxRows` borne la feuille (PDF et PowerPoint n'ont pas la place d'un classeur) ; `truncated` dit combien
  // de lignes ont été laissées de côté.
  function tableSheet(tile, rows, maxRows) {
    const columns = tableColumnsOf(tile, rows);
    const limit = Number.isFinite(maxRows) ? maxRows : TABLE_EXPORT_MAX_ROWS;
    const shown = rows.slice(0, limit);
    return {
      name: tile.title || 'Table',
      header: columns,
      rows: shown.map((r) => columns.map((c) => (typeof r[c] === 'number' || typeof r[c] === 'boolean' ? r[c] : cellText(r[c])))),
      truncated: Math.max(0, rows.length - shown.length)
    };
  }

  return {
    TEXT_TILE_MAX, renderTextHtml, plainTextOf, IMAGE_POSITIONS, IMAGE_FITS, IMAGE_TYPES, IMAGE_ALT_MAX, imagePosOf, imageFitOf, imageAltOf, attachmentIdsOf, isImageMeta, pickImageAttachment, DEFAULT_GOOD_PCT, DEFAULT_WARN_PCT, DEFAULT_GOOD_PCT_MAX, DEFAULT_WARN_PCT_MAX,
    TARGET_AGGS, TARGET_DIRS, targetAggOf, targetDirOf, defaultThresholds, targetProgress, targetGap, signedGap, progressRows,
    supportsTargetColor, targetColorOn, targetMarkRows, gaugeGoal, histogramThresholdOf,
    sparklineValues, sparklineGeometry, TABLE_TILE_MAX_ROWS, TABLE_EXPORT_MAX_ROWS, tableColumnsOf, cellText,
    compareCells, sortRowsBy, moveInOrder, nextSortDir, tableSheet, finiteNumber
  };
});
