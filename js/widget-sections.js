/**
 * Les options ENREGISTRÉES de la section de Grist qui porte ce widget — lues et écrites par le widget lui-même, sans jamais passer par le bouton
 * « Enregistrer » du menu de la section (demande d'Antoine, 30/11/2026 : « le widget doit gérer lui-même, sans le bouton save de Grist que l'on
 * oublie complètement quand on est dans l'interface d'un widget »).
 *
 * Pourquoi ce détour. Grist garde un réglage PAR SECTION (une « vue » : un widget posé sur une page) dans `_grist_Views_section.options`, un texte
 * JSON dont la clé `customView` est elle-même un texte JSON qui porte `widgetOptions` — c'est ce que `grist.getOptions()` rend au widget et ce que
 * `grist.onOptions` lui renvoie. Le widget peut les ÉCRIRE par `grist.setOptions`, mais Grist les garde alors en « modifié » (visibles de cette
 * seule session) jusqu'à ce que quelqu'un clique « Enregistrer » dans le menu de la section. Ici le widget les écrit donc directement dans la
 * table système, comme `js/internal-pages.js` le fait pour `_grist_Pages`, et Grist les redonne à tout le monde (et à ce widget : `onOptions`).
 * Lu dans les sources de Grist (`ViewSectionRec.ts`, `WidgetFrame.ts`), JAMAIS rejoué dans un vrai Grist : voir HYPOTHESES.md.
 *
 * Le widget ne connaît pas l'identifiant de sa section (Grist ne le donne ni dans l'adresse ni dans l'API). Lire n'en a pas besoin (`getOptions`
 * rend déjà celles de SA section) ; ÉCRIRE si. On le retrouve par une POIGNÉE DE MAIN : les sections `custom` de CE widget (même adresse) sont les
 * candidates ; on pose dans chacune un jeton unique (`gristBiProbe`, jamais lu comme un réglage), UNE section reçoit son changement par
 * `onOptions` — c'est la nôtre, repérée par SON jeton —, puis on retire tous les jetons. Une écriture sur l'AUTRE vue ne se fait donc jamais.
 *
 * Pur JS, testable sous Node (UMD) : `locate`/`update` reçoivent un « port » (lecture/écriture des sections, écho de `onOptions`, délai) que
 * `js/grist-api.js` branche sur Grist et que les essais branchent sur un faux document.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./internal-pages.js'));
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.widgetSections = factory(root.GristBI.internalPages);
  }
})(typeof self !== 'undefined' ? self : this, function (internalPages) {
  'use strict';

  const SECTIONS_TABLE = '_grist_Views_section';
  const PROBE_KEY = 'gristBiProbe';
  // Au plus autant de sections à sonder d'un coup : au-delà, on ne pourrait pas être sûr d'avoir la nôtre parmi elles.
  const MAX_CANDIDATES = 24;
  // Temps laissé à Grist pour répondre à l'écriture d'un jeton (aller-retour serveur, puis `onOptions`).
  const ECHO_TIMEOUT_MS = 4000;

  const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
  const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

  // Copie les clés PROPRES d'un objet lu d'un texte JSON, sans jamais passer par l'affectation (une clé `__proto__` d'un JSON hostile y
  // changerait le prototype de la copie au lieu d'y rester une clé).
  function copyOwn(source) {
    const out = {};
    Object.keys(source).forEach((k) => {
      Object.defineProperty(out, k, { value: source[k], enumerable: true, writable: true, configurable: true });
    });
    return out;
  }

  // Une cellule de Grist qui doit être un objet JSON : `{ ok: true, obj }` (vide = objet vide) ou `{ ok: false }` pour tout ce qui n'en est
  // pas un. Contrairement à `internalPages.parseJsonObject`, un texte abîmé n'est PAS lu comme un objet vide : on réécrirait alors la cellule
  // sans ce qu'elle contenait.
  function strictObject(value) {
    if (value === null || value === undefined) return { ok: true, obj: {} };
    if (isPlainObject(value)) return { ok: true, obj: value };
    if (typeof value !== 'string') return { ok: false, obj: {} };
    if (!value.trim()) return { ok: true, obj: {} };
    try {
      const parsed = JSON.parse(value);
      return isPlainObject(parsed) ? { ok: true, obj: parsed } : { ok: false, obj: {} };
    } catch (e) {
      return { ok: false, obj: {} };
    }
  }

  // Les options de widget enregistrées dans une ligne de `_grist_Views_section` : un objet, ou `null` (aucune, ou cellule illisible).
  function widgetOptionsOf(row) {
    const options = strictObject(row && row.options);
    if (!options.ok) return null;
    const view = strictObject(options.obj.customView);
    if (!view.ok) return null;
    const w = view.obj.widgetOptions;
    return isPlainObject(w) ? w : null;
  }

  // Le texte à écrire dans `options` pour que `widgetOptions` vaille `widgetOptions` (`null` ou objet vide : la clé est retirée), tout le reste
  // de la ligne (adresse, accès, tri, gel de colonnes…) intact. `null` si la cellule actuelle est illisible : on ne l'écrase jamais.
  function optionsTextWith(row, widgetOptions) {
    const options = strictObject(row && row.options);
    if (!options.ok) return null;
    const view = strictObject(options.obj.customView);
    if (!view.ok) return null;
    const nextView = copyOwn(view.obj);
    if (isPlainObject(widgetOptions) && Object.keys(widgetOptions).length) nextView.widgetOptions = widgetOptions;
    else delete nextView.widgetOptions;
    const nextOptions = copyOwn(options.obj);
    nextOptions.customView = JSON.stringify(nextView);
    return JSON.stringify(nextOptions);
  }

  // Les mêmes options sans le jeton de la poignée de main (jamais un réglage : il ne doit pas rester dans le document).
  function stripProbe(widgetOptions) {
    if (!isPlainObject(widgetOptions)) return widgetOptions === undefined ? null : widgetOptions;
    const out = copyOwn(widgetOptions);
    delete out[PROBE_KEY];
    return out;
  }

  // Les sections `custom` qui portent CE widget : `[{ id, row }]`. `sections` = ce que `fetchTable('_grist_Views_section')` rend (colonnes) ;
  // l'adresse se compare comme `js/internal-pages.js` (sans protocole, requête, `index.html` ni barre finale).
  function candidates(sections, selfUrl) {
    const self = internalPages.normalizeWidgetUrl(selfUrl);
    if (!self) return [];
    return internalPages.rows(sections)
      .filter((row) => row.parentKey === 'custom' && internalPages.widgetUrlsOf(row).indexOf(self) !== -1)
      .map((row) => ({ id: Number(row.id), row }))
      .filter((c) => Number.isFinite(c.id) && c.id > 0);
  }

  async function readCandidates(port) {
    return candidates(await port.fetchSections(), port.selfUrl);
  }

  const messageOf = (e) => String((e && e.message) || e || '');

  // Retire les jetons que la poignée de main a posés, en relisant les lignes (on ne remet jamais une copie périmée : quelqu'un d'autre peut avoir
  // changé autre chose entre-temps). Ne lève jamais : un jeton resté en place est ignoré par tout le monde et retiré à la prochaine écriture.
  async function cleanProbes(port, ids) {
    try {
      const wanted = new Set(ids);
      const rowsNow = (await readCandidates(port)).filter((c) => wanted.has(c.id));
      const actions = [];
      for (const c of rowsNow) {
        const w = widgetOptionsOf(c.row);
        if (!w || !hasOwn(w, PROBE_KEY)) continue;
        const text = optionsTextWith(c.row, stripProbe(w));
        if (text !== null) actions.push(['UpdateRecord', SECTIONS_TABLE, c.id, { options: text }]);
      }
      if (actions.length) await port.apply(actions);
    } catch (e) {
      if (port.warn) port.warn('jetons de la poignée de main non retirés : ' + messageOf(e));
    }
  }

  /**
   * Retrouve LA section de ce widget parmi les candidates (poignée de main ci-dessus).
   * `locate(port)` -> `{ ok: true, id }` ou `{ ok: false, why }` avec `why` = 'no-section' (aucune section de ce widget : ouvert hors de Grist,
   * ou sous une autre adresse que celle que Grist connaît), 'too-many', 'no-match' (aucune n'a répondu à temps : version de Grist qui n'envoie
   * pas les options enregistrées, section sans droit de lecture…) ou 'denied' (Grist a refusé l'écriture : droits insuffisants).
   */
  async function locate(port, known) {
    const cands = (known || await readCandidates(port)).slice();
    if (!cands.length) return { ok: false, why: 'no-section' };
    if (cands.length > MAX_CANDIDATES) return { ok: false, why: 'too-many' };

    const byToken = new Map();
    const actions = [];
    cands.forEach((c) => {
      const old = widgetOptionsOf(c.row);
      const token = port.token();
      const text = optionsTextWith(c.row, Object.assign(copyOwn(old || {}), { [PROBE_KEY]: token }));
      if (text === null) return; // cellule illisible : on n'y écrit rien (cette section ne peut pas être la nôtre à nos yeux)
      byToken.set(token, c.id);
      actions.push(['UpdateRecord', SECTIONS_TABLE, c.id, { options: text }]);
    });
    if (!actions.length) return { ok: false, why: 'no-section' };

    let resolveMatch;
    const matched = new Promise((resolve) => { resolveMatch = resolve; });
    const off = port.onEcho((options) => {
      const token = options && typeof options === 'object' ? options[PROBE_KEY] : null;
      if (typeof token === 'string' && byToken.has(token)) resolveMatch(byToken.get(token));
    });
    const touched = Array.from(byToken.values());
    let id = null;
    try {
      try {
        await port.apply(actions);
      } catch (e) {
        return { ok: false, why: 'denied', detail: messageOf(e) };
      }
      id = await Promise.race([matched, port.delay(port.echoTimeoutMs || ECHO_TIMEOUT_MS).then(() => null)]);
    } finally {
      off();
      await cleanProbes(port, touched);
    }
    return id ? { ok: true, id } : { ok: false, why: 'no-match' };
  }

  /**
   * Change les options enregistrées de SA section : `transform(anciennesOptions | null)` rend les nouvelles (objet ou `null` pour n'en garder
   * aucune) ou `undefined` pour refuser. `knownId` = la section déjà retrouvée plus tôt dans la session (revérifiée : encore là, encore à nous).
   * Rend `{ ok: true, id, options }` ou `{ ok: false, why, detail? }` (`why` comme `locate`, plus 'invalid' : cellule illisible ou réglage refusé).
   */
  async function update(port, knownId, transform) {
    let cands = await readCandidates(port);
    let id = knownId && cands.some((c) => c.id === knownId) ? knownId : 0;
    if (!id) {
      const found = await locate(port, cands);
      if (!found.ok) return found;
      id = found.id;
      cands = await readCandidates(port); // relue : la poignée de main vient de réécrire ces lignes
    }
    const target = cands.find((c) => c.id === id);
    if (!target) return { ok: false, why: 'no-section' };
    const next = transform(widgetOptionsOf(target.row));
    if (next === undefined) return { ok: false, why: 'invalid' };
    const text = optionsTextWith(target.row, next);
    if (text === null) return { ok: false, why: 'invalid' };
    try {
      await port.apply([['UpdateRecord', SECTIONS_TABLE, id, { options: text }]]);
    } catch (e) {
      return { ok: false, why: 'denied', detail: messageOf(e) };
    }
    return { ok: true, id, options: next };
  }

  return {
    SECTIONS_TABLE, PROBE_KEY, MAX_CANDIDATES, ECHO_TIMEOUT_MS,
    strictObject, widgetOptionsOf, optionsTextWith, stripProbe, candidates, locate, update
  };
});
