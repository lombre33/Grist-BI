/*
 * L'image d'une tuile « Texte et image » (17/12/2026) : lit UNE pièce jointe du document et la rend sous la forme d'une adresse `data:` que la tuile pose
 * dans un <img>. Aucune adresse web et aucun fichier de l'ordinateur : la pièce jointe vient de Grist (`GristBI.api.getAttachmentBytes`, jeton de lecture),
 * donc la politique de sécurité d'index.html (`img-src 'self' data: blob:`) ne change pas. Pourquoi `data:` et pas `blob:` : l'export (js/snapshot.js)
 * dessine la tuile dans un SVG `foreignObject` chargé comme image, où une adresse `blob:` ne se charge pas.
 *
 * Ce que ce fichier garde pour la personne qui lit le tableau de bord :
 *  - seuls les formats que le navigateur dessine sans risque (PNG, JPEG, GIF, WebP), reconnus sur les OCTETS (jamais sur le nom ni le type annoncé) ;
 *    jamais un SVG, qui peut porter du script ;
 *  - une image de plus de 15 Mo est refusée, et une image de plus de 1 600 px de côté est réduite (un export n'embarque pas 20 Mo de pixels) ;
 *  - une pièce jointe n'est téléchargée qu'une fois (cache de 24 images, une promesse partagée par ceux qui l'attendent), un échec n'est pas rejoué
 *    avant 15 s (chaque `render()` redemanderait sinon une pièce jointe illisible) ;
 *  - `load` ne lève jamais : `{ ok: true, src, width, height }` ou `{ ok: false, why }`, `why` = `access` | `http` | `tooLarge` | `type` | `decode` | `failed`.
 * Les calculs purs (`sniffImageType`, `scaleToFit`) sont testés sous Node (dev-tests/test-image-tile.js).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(null);
  } else {
    root.GristBI = root.GristBI || {};
    root.GristBI.imageTile = factory(root);
  }
})(typeof self !== 'undefined' ? self : this, function (win) {
  'use strict';

  const MAX_BYTES = 15 * 1024 * 1024; // une image plus lourde est refusée
  const MAX_SIDE = 1600; // au-delà, l'image est réduite à ce côté
  const CACHE_MAX = 24;
  const FAIL_RETRY_MS = 15000;
  const META_TTL_MS = 30000;

  // Le format d'une image d'après ses premiers octets : `''` pour tout ce qui n'est pas PNG, JPEG, GIF ou WebP.
  function sniffImageType(bytes) {
    const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
    const at = (i, text) => text.split('').every((c, k) => b[i + k] === c.charCodeAt(0));
    if (b.length >= 8 && b[0] === 0x89 && at(1, 'PNG') && b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a) return 'image/png';
    if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
    if (b.length >= 6 && (at(0, 'GIF87a') || at(0, 'GIF89a'))) return 'image/gif';
    if (b.length >= 12 && at(0, 'RIFF') && at(8, 'WEBP')) return 'image/webp';
    return '';
  }

  // La taille d'une image réduite pour que son plus grand côté ne dépasse pas `max` (jamais agrandie, jamais un côté à 0).
  function scaleToFit(width, height, max) {
    const w = Number(width);
    const h = Number(height);
    if (!(w > 0 && h > 0)) return { width: 0, height: 0 };
    const side = Math.max(w, h);
    if (!(max > 0) || side <= max) return { width: w, height: h };
    const k = max / side;
    return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
  }

  // La raison d'un échec de téléchargement (`getAttachmentBytes` lève avec `code` pour les réponses de Grist ; sans code, c'est le jeton qui manque
  // — capacité refusée par GFS, accès refusé — ou le réseau).
  function whyOf(error) {
    const code = error && error.code;
    if (code === 'ATTACHMENT_TOO_LARGE') return 'tooLarge';
    if (code === 'ATTACHMENT_HTTP') return 'http';
    return /jeton|token|GFS_|refus/i.test(String((error && error.message) || '')) ? 'access' : 'failed';
  }

  const toDataUrl = (blob) => new Promise((resolve, reject) => {
    const reader = new win.FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(Object.assign(new Error('lecture de l\'image impossible'), { readFailure: true }));
    reader.readAsDataURL(blob);
  });

  // Octets reconnus -> `{ ok, src, width, height }`. Une image qui tient dans `MAX_SIDE` est gardée telle quelle (aucune perte) ; une plus grande est
  // redessinée à la bonne taille dans son propre format (PNG reste PNG : la transparence ne se perd pas ; un GIF devient un PNG).
  async function decode(buffer, mime) {
    const blob = new win.Blob([buffer], { type: mime });
    if (typeof win.createImageBitmap !== 'function') return { ok: true, src: await toDataUrl(blob), width: 0, height: 0 };
    let bitmap;
    try { bitmap = await win.createImageBitmap(blob); } catch (e) { return { ok: false, why: 'decode' }; }
    try {
      const size = scaleToFit(bitmap.width, bitmap.height, MAX_SIDE);
      if (size.width === bitmap.width && size.height === bitmap.height) return { ok: true, src: await toDataUrl(blob), width: size.width, height: size.height };
      const canvas = win.document.createElement('canvas');
      canvas.width = size.width;
      canvas.height = size.height;
      canvas.getContext('2d').drawImage(bitmap, 0, 0, size.width, size.height);
      return { ok: true, src: canvas.toDataURL(mime === 'image/gif' ? 'image/png' : mime, 0.9), width: size.width, height: size.height };
    } catch (e) {
      if (e && e.readFailure) throw e; // la lecture du fichier a échoué : ce n'est pas l'image qui est abîmée (dit « failed » par fetchImage)
      return { ok: false, why: 'decode' };
    } finally {
      if (typeof bitmap.close === 'function') bitmap.close();
    }
  }

  async function fetchImage(id) {
    let buffer;
    try {
      buffer = await win.GristBI.api.getAttachmentBytes(id, { maxBytes: MAX_BYTES });
    } catch (e) {
      return { ok: false, why: whyOf(e) };
    }
    if (buffer.byteLength > MAX_BYTES) return { ok: false, why: 'tooLarge' };
    const mime = sniffImageType(buffer);
    if (!mime) return { ok: false, why: 'type' };
    try {
      return await decode(buffer, mime);
    } catch (e) {
      return { ok: false, why: 'failed' };
    }
  }

  // Une pièce jointe par entrée : `{ promise, at, result }` (`result` vaut `undefined` tant que le téléchargement court). La plus ancienne sort la première.
  const cache = new Map();

  function load(id) {
    const key = String(id);
    const hit = cache.get(key);
    if (hit) {
      const stale = hit.result && !hit.result.ok && Date.now() - hit.at >= FAIL_RETRY_MS;
      if (!stale) return hit.promise;
      cache.delete(key);
    }
    const entry = { at: Date.now(), result: undefined, promise: null };
    entry.promise = fetchImage(id).catch(() => ({ ok: false, why: 'failed' })).then((result) => {
      entry.result = result;
      entry.at = Date.now();
      return result;
    });
    cache.set(key, entry);
    while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
    return entry.promise;
  }

  // Ce que Grist dit des pièces jointes (nom, type, supprimée), relu au plus toutes les 30 s : une pièce ajoutée entre-temps est connue au render suivant.
  let metaEntry = null;
  function meta() {
    if (metaEntry && Date.now() - metaEntry.at < META_TTL_MS) return metaEntry.promise;
    const reader = win && win.GristBI && win.GristBI.api && win.GristBI.api.readAttachmentsMeta;
    const entry = { at: Date.now(), promise: Promise.resolve(null) };
    if (reader) entry.promise = Promise.resolve().then(reader).catch(() => null);
    metaEntry = entry;
    return entry.promise;
  }

  // --- Dessin dans la carte -----------------------------------------------------------------------------------------------------------------
  // `root` = la carte de la tuile (`.tile`, ou l'élément d'aperçu / d'export) ; `rows` = les lignes que la tuile voit (filtres compris). L'image est la
  // 1re pièce jointe de type image de la 1re ligne qui en a une (`data.pickImageAttachment`) : un filtre posé ailleurs la change. Rend la promesse du
  // dessin (l'écran l'ignore, un export l'attend : `renderTile` la suit par `trackPending`). Un dessin plus récent rend le précédent caduc.
  const WHY_KEYS = { access: 'tileImage.access', http: 'tileImage.http', tooLarge: 'tileImage.tooLarge', type: 'tileImage.type', decode: 'tileImage.decode' };

  function note(box, text) {
    let el = box.querySelector('.tile-image-note');
    if (!el) {
      el = win.document.createElement('p');
      el.className = 'tile-image-note';
      el.setAttribute('role', 'status');
      box.append(el);
    }
    el.textContent = text;
    el.hidden = !text;
  }

  function imageOf(box) {
    let img = box.querySelector('img');
    if (!img) {
      img = win.document.createElement('img');
      img.className = 'tile-image';
      img.draggable = false;
      img.hidden = true;
      box.prepend(img);
    }
    return img;
  }

  function render(tile, rows, root) {
    const box = root && root.querySelector('.tile-image-box');
    const wrap = root && root.querySelector('.tile-text-wrap');
    if (!box || !wrap) return Promise.resolve();
    const data = win.GristBI.data;
    const t = win.GristBI.i18n.t;
    wrap.dataset.pos = data.imagePosOf(tile);
    wrap.dataset.fit = data.imageFitOf(tile);
    const seq = (box.__imageSeq || 0) + 1;
    box.__imageSeq = seq;
    const fresh = () => box.__imageSeq === seq;
    const hasText = !!String(tile.text || '').trim();
    // Rien à montrer : sans pièce jointe image dans les lignes affichées la zone se retire quand il y a un texte (il prend toute la place) ; sans
    // texte, ou quand la lecture échoue, elle le dit — jamais une tuile vide muette.
    const empty = (key) => {
      box.hidden = hasText && key === 'tileImage.none';
      delete box.dataset.imageId;
      const img = box.querySelector('img');
      if (img) { img.hidden = true; img.removeAttribute('src'); }
      note(box, t(key));
    };
    if (!tile.imageColumn) { box.hidden = true; delete box.dataset.imageId; return Promise.resolve(); }
    const wanted = data.pickImageAttachment(tile, rows, null);
    if (!wanted) { empty('tileImage.none'); return Promise.resolve(); }
    return meta().then((known) => {
      if (!fresh()) return null;
      const pick = data.pickImageAttachment(tile, rows, known);
      if (!pick) { empty('tileImage.none'); return null; }
      const img = imageOf(box);
      box.hidden = false;
      if (box.dataset.imageId === String(pick.id) && img.getAttribute('src')) {
        img.alt = data.imageAltOf(tile) || pick.name || '';
        return null;
      }
      if (!img.getAttribute('src') || box.dataset.imageId !== String(pick.id)) {
        img.hidden = true;
        note(box, t('tileImage.loading'));
      }
      return load(pick.id).then((res) => {
        if (!fresh()) return null;
        if (!res.ok) { empty(WHY_KEYS[res.why] || 'tileImage.failed'); return null; }
        img.alt = data.imageAltOf(tile) || pick.name || '';
        img.src = res.src;
        img.hidden = false;
        box.dataset.imageId = String(pick.id);
        note(box, '');
        return typeof img.decode === 'function' ? img.decode().catch(() => {}) : null;
      });
    });
  }

  // Oublie tout ce qui a été lu (autres données : les images ont pu changer).
  function clear() {
    cache.clear();
    metaEntry = null;
  }

  return { MAX_BYTES, MAX_SIDE, sniffImageType, scaleToFit, whyOf, load, meta, render, clear };
});
