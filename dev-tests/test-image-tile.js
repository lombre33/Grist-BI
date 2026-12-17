/*
 * La tuile « Texte et image » (17/12/2026) : la tuile Texte peut montrer une image prise dans une colonne de PIÈCES JOINTES de la table qu'elle lit.
 * Lancer : node dev-tests/test-image-tile.js
 *
 * Six blocs, chacun rejoué sur des versions FAUTIVES du fichier qu'il garde (une faute non vue fait échouer l'essai) :
 *   1. le choix de l'image (`js/data-cards.js` : numéros de pièces jointes, type d'image, première image des lignes affichées, réglages lus avec leur défaut) ;
 *   2. les calculs purs de `js/image-tile.js` (format reconnu sur les OCTETS, réduction, raison d'un échec) ;
 *   3. le téléchargement et le cache de `js/image-tile.js` (une seule lecture par pièce jointe, un échec non rejoué avant 15 s, 24 images au plus,
 *      images jamais plus grandes que 1 600 px) face à un faux navigateur ;
 *   4. le dessin dans la carte (`render`, faux DOM : texte seul / image seule / filtre qui change l'image / dessin périmé / échecs dits) ;
 *   5. la configuration (`js/state.js:sanitizePages` : une ancienne configuration est relue à l'identique, un réglage hostile est retiré) et la lecture
 *      de `_grist_Attachments` (`js/grist-api-host.js:readAttachmentsMeta`) ;
 *   6. le câblage lu dans les sources (champs du formulaire, ordre des scripts, textes fr/en, module graphique, politique de sécurité inchangée).
 * Ce que ce fichier ne prouve pas : le comportement d'un VRAI Grist (le schéma de `_grist_Attachments`, le téléchargement d'une pièce jointe) — le faux
 * Grist du dépôt reproduit ce que la source de Grist dit ; voir HYPOTHESES.md. Le geste réel (formulaire, clic sur une barre, export) se joue dans
 * Chromium : `dev-tests/test-browser.js` (`TEST_BROWSER_ONLY=image`).
 */
'use strict';
const state = require('../js/state.js');
const data = require('../js/data.js');
const i18n = require('../js/i18n.js');
const { read, readCharts, readMain } = require('./lib/helpers.js');
const { assert, fs, path, vm, createChecks, runMutants, loadModule, loadWithReplaced, readJs, readPages, assertIdsInPages, assertScriptOrder } = require('./lib/shared.js');
const { solidPng, truncatedPng } = require('./lib/png.js');

const check = createChecks();
const { ok, eq } = check;
const norm = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
const eqj = (a, b, msg) => eq(norm(a), norm(b), msg);
const bytesOf = (buffer) => new Uint8Array(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength));
const asArrayBuffer = (buffer) => bytesOf(buffer).buffer;
let mutantsSeen = 0;

// ---- 1. js/data-cards.js : le choix de l'image ----------------------------------------------------------------------------------------------------
function pickChecks(mod) {
  const meta = new Map([
    [11, { name: 'rouge.png', type: 'image/png', deleted: false }],
    [12, { name: 'bleu.jpg', type: 'IMAGE/JPEG', deleted: false }],
    [13, { name: 'note.pdf', type: 'application/pdf', deleted: false }],
    [14, { name: 'vert.webp', type: 'image/webp', deleted: false }],
    [15, { name: 'supprimee.png', type: 'image/png', deleted: true }],
    [16, { name: 'logo.svg', type: 'image/svg+xml', deleted: false }],
    [17, { name: 'anim.gif', type: 'image/gif', deleted: false }],
  ]);
  const tile = { imageColumn: 'Photo' };
  const rows = (...cells) => cells.map((Photo) => ({ Photo }));

  eq(mod.attachmentIdsOf(['L', 12, 13]), [12, 13], 'les numéros d\'une cellule de pièces jointes');
  eq(mod.attachmentIdsOf(null), [], 'cellule vide');
  eq(mod.attachmentIdsOf([]), [], 'liste vide');
  eq(mod.attachmentIdsOf(['L']), [], 'liste sans numéro');
  eq(mod.attachmentIdsOf([12, 13]), [12, 13], 'une liste nue (sans le marqueur L) se lit aussi');
  eq(mod.attachmentIdsOf(['L', 12, 12, 13, 12]), [12, 13], 'chaque numéro une fois');
  eq(mod.attachmentIdsOf(['L', 0, -3, 1.5, '12', null, true, NaN, Infinity, 12]), [12], 'seuls comptent les entiers positifs');
  eq(mod.attachmentIdsOf(12), [], 'un nombre seul n\'est pas une cellule de pièces jointes');
  eq(mod.attachmentIdsOf('12'), [], 'un texte non plus');
  eq(mod.attachmentIdsOf({ 0: 'L', 1: 12 }), [], 'un objet non plus');

  eq(mod.isImageMeta(meta.get(11)), true, 'PNG');
  eq(mod.isImageMeta(meta.get(12)), true, 'JPEG, majuscules comprises');
  eq(mod.isImageMeta(meta.get(14)), true, 'WebP');
  eq(mod.isImageMeta(meta.get(17)), true, 'GIF');
  eq(mod.isImageMeta(meta.get(13)), false, 'un PDF n\'est pas une image');
  eq(mod.isImageMeta(meta.get(15)), false, 'une pièce supprimée n\'est pas une image');
  eq(mod.isImageMeta(meta.get(16)), false, 'jamais un SVG (il peut porter du script)');
  eq([mod.isImageMeta(null), mod.isImageMeta(undefined), mod.isImageMeta({}), mod.isImageMeta({ type: null })], [false, false, false, false], 'type absent');

  eq(mod.pickImageAttachment(tile, rows(['L', 11]), meta), { id: 11, name: 'rouge.png' }, 'la première image');
  eq(mod.pickImageAttachment(tile, rows(['L', 13, 12]), meta), { id: 12, name: 'bleu.jpg' }, 'le PDF est passé : la première IMAGE de la cellule');
  eq(mod.pickImageAttachment(tile, rows(null, ['L', 15], ['L', 16, 14], ['L', 11]), meta), { id: 14, name: 'vert.webp' }, 'lignes sans image, pièce supprimée et SVG passés : la 1re ligne qui a une image');
  eq(mod.pickImageAttachment(tile, rows(['L', 13], ['L', 15]), meta), null, 'aucune image dans les lignes');
  eq(mod.pickImageAttachment(tile, rows(), meta), null, 'aucune ligne');
  eq(mod.pickImageAttachment(tile, rows(['L', 999]), meta), { id: 999, name: '' }, 'un numéro que Grist ne connaît pas reste candidat (le téléchargement dira ce que c\'est)');
  eq(mod.pickImageAttachment(tile, rows(['L', 13]), null), { id: 13, name: '' }, 'sans ce que Grist en dit, le 1er numéro (le type est vérifié sur les octets)');
  eq(mod.pickImageAttachment(tile, rows(['L', 11]), {}), { id: 11, name: '' }, 'une « meta » qui n\'est pas une Map est ignorée');
  eq(mod.pickImageAttachment({}, rows(['L', 11]), meta), null, 'tuile sans colonne d\'image');
  eq(mod.pickImageAttachment({ imageColumn: '' }, rows(['L', 11]), meta), null, 'colonne vide');
  eq(mod.pickImageAttachment({ imageColumn: 5 }, rows(['L', 11]), meta), null, 'colonne qui n\'est pas un nom');
  eq(mod.pickImageAttachment(null, rows(['L', 11]), meta), null, 'pas de tuile');
  eq(mod.pickImageAttachment(tile, null, meta), null, 'pas de lignes');
  eq(mod.pickImageAttachment(tile, [null, undefined, 5, 'x', { Photo: ['L', 11] }], meta), { id: 11, name: 'rouge.png' }, 'des lignes qui n\'en sont pas sont passées');
  eq(mod.pickImageAttachment({ imageColumn: 'Autre' }, rows(['L', 11]), meta), null, 'une autre colonne n\'est pas lue');

  eq([mod.imagePosOf({}), mod.imagePosOf({ imagePos: 'left' }), mod.imagePosOf({ imagePos: 'right' }), mod.imagePosOf({ imagePos: 'below' }), mod.imagePosOf({ imagePos: 'above' })], ['above', 'left', 'right', 'below', 'above'], 'place de l\'image');
  eq([mod.imagePosOf({ imagePos: 'diagonale' }), mod.imagePosOf({ imagePos: 3 }), mod.imagePosOf(null)], ['above', 'above', 'above'], 'place inconnue : le défaut (et la valeur reste dans la configuration)');
  eq([mod.imageFitOf({}), mod.imageFitOf({ imageFit: 'cover' }), mod.imageFitOf({ imageFit: 'contain' }), mod.imageFitOf({ imageFit: 'fill' }), mod.imageFitOf(null)], ['contain', 'cover', 'contain', 'contain', 'contain'], 'cadrage');
  eq([mod.imageAltOf({}), mod.imageAltOf({ imageAlt: 'Logo' }), mod.imageAltOf({ imageAlt: 7 }), mod.imageAltOf(null)], ['', 'Logo', '', ''], 'description');
  eq(mod.imageAltOf({ imageAlt: 'x'.repeat(500) }).length, mod.IMAGE_ALT_MAX, 'description coupée à la longueur permise');
  eq(mod.IMAGE_ALT_MAX, 200, 'description : 200 signes au plus');
  eq(mod.IMAGE_TYPES, ['image/png', 'image/jpeg', 'image/gif', 'image/webp'], 'seuls formats dessinés');
}

pickChecks(data);
mutantsSeen += runMutants('data-cards.js', [
  ['les numéros ne sont plus dédoublonnés', '!ids.includes(v)) ids.push(v)', 'true) ids.push(v)'],
  ['un numéro non entier est accepté', 'Number.isInteger(v) && v > 0 &&', 'v > 0 &&'],
  ['un numéro nul est accepté', 'Number.isInteger(v) && v > 0', 'Number.isInteger(v) && v >= 0'],
  ['une pièce supprimée est une image', '!meta.deleted && IMAGE_TYPES', 'IMAGE_TYPES'],
  ['un SVG est une image', "IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp']", "IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/svg+xml']"],
  ['le type est comparé avec la casse', "String(meta.type || '').toLowerCase()", "String(meta.type || '')"],
  ['la 1re pièce jointe, image ou non', 'if (!m || isImageMeta(m)) return', 'if (true) return'],
  ['un numéro inconnu est écarté', 'if (!m || isImageMeta(m)) return', 'if (m && isImageMeta(m)) return'],
  ['seule la 1re ligne est lue', 'for (const row of rows) {', 'for (const row of rows.slice(0, 1)) {'],
  ['place par défaut sous le texte', "tile.imagePos : 'above'", "tile.imagePos : 'below'"],
  ['cadrage par défaut : remplir', "tile.imageFit : 'contain'", "tile.imageFit : 'cover'"],
  ['description non coupée', 'tile.imageAlt.slice(0, IMAGE_ALT_MAX)', 'tile.imageAlt'],
  ['une valeur de place inconnue passe', 'IMAGE_POSITIONS.includes(tile.imagePos)', 'typeof tile.imagePos === \'string\''],
], pickChecks, (transform) => {
  const loaded = loadWithReplaced('data.js', 'data-cards.js', transform);
  return loaded;
});

// ---- 2. js/image-tile.js : les calculs purs --------------------------------------------------------------------------------------------------------
const GIF89 = Buffer.from('GIF89a\x01\x00\x01\x00\x80\x00\x00', 'latin1');
const GIF87 = Buffer.from('GIF87a\x01\x00\x01\x00\x80\x00\x00', 'latin1');
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.from([4, 0, 0, 0]), Buffer.from('WEBPVP8 ')]);
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.from([4, 0, 0, 0]), Buffer.from('WAVEfmt ')]);
const PNG = solidPng(2, 2, [200, 30, 30]);

function pureChecks(mod) {
  eq(mod.sniffImageType(PNG), 'image/png', 'PNG reconnu sur ses octets');
  eq(mod.sniffImageType(bytesOf(PNG)), 'image/png', 'PNG en Uint8Array');
  eq(mod.sniffImageType(asArrayBuffer(PNG)), 'image/png', 'PNG en ArrayBuffer');
  eq(mod.sniffImageType(JPEG), 'image/jpeg', 'JPEG');
  eq(mod.sniffImageType(GIF89), 'image/gif', 'GIF89a');
  eq(mod.sniffImageType(GIF87), 'image/gif', 'GIF87a');
  eq(mod.sniffImageType(WEBP), 'image/webp', 'WebP');
  eq(mod.sniffImageType(WAV), '', 'un RIFF qui n\'est pas du WebP');
  eq(mod.sniffImageType(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')), '', 'jamais un SVG, même bien formé');
  eq(mod.sniffImageType(Buffer.from('%PDF-1.7\n')), '', 'un PDF');
  eq(mod.sniffImageType(Buffer.from('<html><body>Page introuvable</body></html>')), '', 'une page d\'erreur');
  eq(mod.sniffImageType(Buffer.from('PNG image, vraiment')), '', 'un texte qui parle de PNG');
  eq(mod.sniffImageType(PNG.subarray(0, 7)), '', 'un en-tête PNG tronqué');
  eq(mod.sniffImageType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x00])), '', 'un en-tête PNG dont le dernier octet est faux');
  eq([mod.sniffImageType(null), mod.sniffImageType(undefined), mod.sniffImageType(new Uint8Array(0)), mod.sniffImageType(new ArrayBuffer(0))], ['', '', '', ''], 'rien');
  eq(mod.sniffImageType(Buffer.from([0xff, 0xd8])), '', 'JPEG trop court');
  eq(mod.sniffImageType(Buffer.from([0xff, 0xd8, 0x00, 0x00])), '', 'JPEG dont le 3e octet est faux');
  eq(mod.sniffImageType(Buffer.from('GIF8')), '', 'GIF trop court');

  eq(mod.scaleToFit(800, 600, 1600), { width: 800, height: 600 }, 'une image qui tient n\'est pas touchée');
  eq(mod.scaleToFit(1600, 1600, 1600), { width: 1600, height: 1600 }, 'pile à la limite');
  eq(mod.scaleToFit(3200, 1600, 1600), { width: 1600, height: 800 }, 'trop large : réduite, proportions gardées');
  eq(mod.scaleToFit(1000, 4000, 1600), { width: 400, height: 1600 }, 'trop haute');
  eq(mod.scaleToFit(10000, 1, 1600), { width: 1600, height: 1 }, 'un côté ne tombe jamais à 0');
  eq(mod.scaleToFit(1, 10000, 1600), { width: 1, height: 1600 }, 'ni la largeur d\'une image très haute');
  eq(mod.scaleToFit(0, 100, 1600), { width: 0, height: 0 }, 'largeur nulle');
  eq(mod.scaleToFit(-5, 100, 1600), { width: 0, height: 0 }, 'largeur négative');
  eq(mod.scaleToFit(NaN, 100, 1600), { width: 0, height: 0 }, 'largeur NaN');
  eq(mod.scaleToFit(2000, 1000, 0), { width: 2000, height: 1000 }, 'sans limite, jamais de division par 0');
  eq(mod.MAX_BYTES, 15 * 1024 * 1024, '15 Mo');
  eq(mod.MAX_SIDE, 1600, '1 600 px');

  const code = (c, message) => Object.assign(new Error(message || 'x'), c ? { code: c } : {});
  eq(mod.whyOf(code('ATTACHMENT_TOO_LARGE')), 'tooLarge', 'trop lourde');
  eq(mod.whyOf(code('ATTACHMENT_HTTP', 'Pièce jointe 12 : réponse 404')), 'http', 'Grist ne la trouve pas');
  eq(mod.whyOf(new Error('GFS_REFUSE : capacité jeton refusée')), 'access', 'jeton refusé par GFS');
  eq(mod.whyOf(new Error('Pièce jointe 12 : accès refusé par Grist.')), 'access', 'accès refusé par Grist');
  eq(mod.whyOf(new Error('Failed to fetch')), 'failed', 'réseau');
  eq([mod.whyOf(null), mod.whyOf(undefined), mod.whyOf({})], ['failed', 'failed', 'failed'], 'sans erreur lisible');
}

pureChecks(loadModule('image-tile.js'));
mutantsSeen += runMutants('image-tile.js', [
  ['un SVG est reconnu', "return '';\n  }\n\n  // La taille", "return /<svg/.test(String.fromCharCode(...b.slice(0, 40))) ? 'image/svg+xml' : '';\n  }\n\n  // La taille"],
  ['signature PNG incomplète', "b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a", 'true'],
  ['tout RIFF est du WebP', "at(0, 'RIFF') && at(8, 'WEBP')", "at(0, 'RIFF')"],
  ['GIF87a oublié', "(at(0, 'GIF87a') || at(0, 'GIF89a'))", "at(0, 'GIF89a')"],
  ['JPEG sans 3e octet', 'b[1] === 0xd8 && b[2] === 0xff', 'b[1] === 0xd8'],
  ['image agrandie', 'if (!(max > 0) || side <= max) return', 'if (!(max > 0)) return'],
  ['un côté tombe à 0', 'Math.max(1, Math.round(w * k))', 'Math.round(w * k)'],
  ['proportions perdues', 'height: Math.max(1, Math.round(h * k))', 'height: Math.max(1, Math.round(w * k))'],
  ['trop lourde dite « http »', "if (code === 'ATTACHMENT_TOO_LARGE') return 'tooLarge';", ''],
  ['jeton refusé dit « failed »', '/jeton|token|GFS_|refus/i', '/neverhere/i'],
  ['limite de poids à 150 Mo', 'MAX_BYTES = 15 * 1024 * 1024', 'MAX_BYTES = 150 * 1024 * 1024'],
], pureChecks);

// ---- 3. js/image-tile.js : téléchargement, cache, réduction (faux navigateur) ---------------------------------------------------------------------
// Un faux navigateur : `Blob`, `FileReader`, `createImageBitmap`, un canvas qui note ce qu'on lui dessine, une horloge qu'on avance à la main.
function fakeBrowser(options) {
  const opts = options || {};
  const log = { downloads: [], canvases: [], bitmaps: 0, closed: 0 };
  const clock = { now: 1000000 };
  const files = new Map(); // numéro -> Buffer | Error
  const sandbox = {
    console, Promise, Uint8Array, ArrayBuffer, String, Number, Map, Math, Object, JSON, setTimeout, clearTimeout,
    Date: { now: () => clock.now },
  };
  sandbox.self = sandbox;
  sandbox.Blob = class { constructor(parts, init) { this.parts = parts; this.type = init && init.type; this.size = parts.reduce((n, p) => n + p.byteLength, 0); } };
  sandbox.FileReader = class {
    readAsDataURL(blob) {
      Promise.resolve().then(() => {
        if (opts.readerFails) { this.error = new Error('lecture'); this.onerror(); return; }
        this.result = 'data:' + blob.type + ';base64,' + Buffer.concat(blob.parts.map((p) => Buffer.from(p))).toString('base64');
        this.onload();
      });
    }
  };
  sandbox.createImageBitmap = async (blob) => {
    log.bitmaps += 1;
    const bytes = Buffer.concat(blob.parts.map((p) => Buffer.from(p)));
    if (bytes.includes(Buffer.from('ABIME'))) throw new Error('décodage impossible');
    const size = (opts.sizeOf && opts.sizeOf(bytes)) || { w: 100, h: 50 };
    return { width: size.w, height: size.h, close() { log.closed += 1; } };
  };
  sandbox.document = {
    createElement(tag) {
      if (tag !== 'canvas') return fakeEl(tag);
      const canvas = { width: 0, height: 0, draws: [] };
      canvas.getContext = () => ({ drawImage: (b, x, y, w, h) => canvas.draws.push([x, y, w, h]) });
      canvas.toDataURL = (type, quality) => { log.canvases.push({ w: canvas.width, h: canvas.height, type, quality }); return 'data:' + type + ';reduit'; };
      return canvas;
    },
  };
  sandbox.GristBI = {
    data, i18n: { t: (key) => key },
    api: {
      async getAttachmentBytes(id) {
        log.downloads.push(id);
        const f = files.get(id);
        if (f instanceof Error) throw f;
        if (!f) throw Object.assign(new Error('Pièce jointe ' + id + ' : réponse 404'), { code: 'ATTACHMENT_HTTP' });
        return asArrayBuffer(f);
      },
      readAttachmentsMeta: async () => opts.meta || null,
    },
  };
  return { sandbox, log, clock, files };
}

// Le module chargé DANS le faux navigateur (il lit `self`), éventuellement faussé.
function loadImageTile(source, env) {
  vm.runInNewContext(source, env.sandbox, { filename: 'image-tile.js' });
  return env.sandbox.GristBI.imageTile;
}

function cacheChecks(load) {
  return (async () => {
    const env = fakeBrowser({ sizeOf: () => ({ w: 100, h: 50 }) });
    env.files.set(1, PNG);
    env.files.set(2, Buffer.concat([PNG, Buffer.from('ABIME')]));
    env.files.set(3, Buffer.from('%PDF-1.7 pas une image'));
    env.files.set(4, Buffer.alloc(15 * 1024 * 1024 + 1, 1));
    env.files.set(5, new Error('GFS_REFUSE : capacité jeton refusée'));
    env.files.set(6, Buffer.concat([GIF89, Buffer.alloc(30)]));
    env.files.set(7, Buffer.concat([JPEG, Buffer.alloc(30)]));
    const mod = load(env);

    const first = await mod.load(1);
    ok(first.ok && /^data:image\/png;base64,/.test(first.src), 'une image PNG donne une adresse data:');
    eq([first.width, first.height], [100, 50], 'largeur et hauteur');
    eq(env.log.canvases.length, 0, 'une image qui tient n\'est pas redessinée (aucune perte)');
    eq(env.log.closed, 1, 'le bitmap est libéré');

    await mod.load(1);
    eq(env.log.downloads, [1], 'une pièce jointe n\'est téléchargée qu\'une fois');
    const [a, b] = await Promise.all([mod.load(1), mod.load(1)]);
    ok(a === b && env.log.downloads.length === 1, 'deux demandes simultanées partagent le même résultat');

    eqj(await mod.load(2), { ok: false, why: 'decode' }, 'une image abîmée est dite abîmée');
    eqj(await mod.load(3), { ok: false, why: 'type' }, 'un PDF n\'est jamais dessiné');
    eq(env.log.bitmaps, 2, 'un fichier qui n\'est pas une image n\'est jamais confié au décodeur');
    eqj(await mod.load(4), { ok: false, why: 'tooLarge' }, 'une image trop lourde est refusée même si Grist n\'a pas annoncé sa taille');
    eqj(await mod.load(5), { ok: false, why: 'access' }, 'un jeton refusé est dit « accès »');
    eqj(await mod.load(404), { ok: false, why: 'http' }, 'Grist ne trouve pas la pièce');

    // Un échec n'est pas rejoué avant 15 s : chaque render() redemanderait sinon une pièce illisible.
    const before = env.log.downloads.length;
    await mod.load(404);
    await mod.load(3);
    eq(env.log.downloads.length, before, 'un échec récent n\'est pas rejoué');
    env.clock.now += 14000;
    await mod.load(404);
    eq(env.log.downloads.length, before, 'toujours pas à 14 s');
    env.clock.now += 1500;
    env.files.set(404, PNG);
    ok((await mod.load(404)).ok, 'après 15 s la pièce est redemandée (elle a pu être corrigée)');
    eq(env.log.downloads.length, before + 1, 'une seule nouvelle lecture');
    env.clock.now += 3600000;
    await mod.load(404);
    eq(env.log.downloads.length, before + 1, 'une réussite reste en cache');

    // Une image plus grande que 1 600 px est redessinée à la bonne taille ; un GIF devient un PNG ; la transparence d'un PNG ne se perd pas.
    const big = fakeBrowser({ sizeOf: (bytes) => (bytes[0] === 0x47 ? { w: 4000, h: 1000 } : { w: 3200, h: 1600 }) });
    big.files.set(1, PNG);
    big.files.set(6, Buffer.concat([GIF89, Buffer.alloc(30)]));
    big.files.set(7, Buffer.concat([JPEG, Buffer.alloc(30)]));
    const bigMod = load(big);
    const reduced = await bigMod.load(1);
    eq([reduced.width, reduced.height], [1600, 800], 'PNG de 3 200 x 1 600 réduit à 1 600 x 800');
    eq(big.log.canvases[0].type, 'image/png', 'un PNG reste un PNG');
    const gif = await bigMod.load(6);
    eq([gif.width, gif.height, big.log.canvases[1].type], [1600, 400, 'image/png'], 'un GIF réduit devient un PNG (image fixe)');
    await bigMod.load(7);
    eq(big.log.canvases[2].type, 'image/jpeg', 'un JPEG reste un JPEG');
    ok(big.log.canvases[2].quality > 0.8 && big.log.canvases[2].quality < 1, 'compression JPEG raisonnable');
    eq(big.log.closed, 3, 'les bitmaps réduits sont libérés');

    // 24 images au plus en mémoire : la plus ancienne sort.
    const many = fakeBrowser();
    for (let i = 1; i <= 30; i++) many.files.set(i, PNG);
    const manyMod = load(many);
    for (let i = 1; i <= 25; i++) await manyMod.load(i);
    eq(many.log.downloads.length, 25, '25 pièces, 25 lectures');
    await manyMod.load(25);
    await manyMod.load(2);
    eq(many.log.downloads.length, 25, 'les 24 dernières sont encore là');
    await manyMod.load(1);
    eq(many.log.downloads.length, 26, 'la plus ancienne est sortie');
    manyMod.clear();
    await manyMod.load(25);
    eq(many.log.downloads.length, 27, 'clear() oublie tout (autres données)');

    // Un décodeur absent (vieux navigateur) : l'image est quand même rendue, telle quelle.
    const old = fakeBrowser();
    old.sandbox.createImageBitmap = undefined;
    old.files.set(1, PNG);
    const oldRes = await load(old).load(1);
    ok(oldRes.ok && /^data:image\/png/.test(oldRes.src), 'sans createImageBitmap : l\'image est posée telle quelle');
    // Une lecture qui échoue ne lève jamais.
    const broken = fakeBrowser({ readerFails: true });
    broken.files.set(1, PNG);
    eqj(await load(broken).load(1), { ok: false, why: 'failed' }, 'une lecture impossible est un échec dit, jamais une exception');
  })();
}

const SOURCE_IMAGE_TILE = readJs('image-tile.js');
const faultyLoader = (from, to) => (env) => loadImageTile(SOURCE_IMAGE_TILE.replace(from, to), env);
const realLoader = (env) => loadImageTile(SOURCE_IMAGE_TILE, env);

// ---- 4. js/image-tile.js : le dessin dans la carte (faux DOM) -------------------------------------------------------------------------------------
function fakeEl(tag, className) {
  const e = {
    tag, className: className || '', dataset: {}, attrs: {}, children: [], hidden: false, textContent: '', draggable: true, alt: '',
    getAttribute(k) { return Object.prototype.hasOwnProperty.call(this.attrs, k) ? this.attrs[k] : null; },
    setAttribute(k, v) { this.attrs[k] = String(v); },
    removeAttribute(k) { delete this.attrs[k]; },
    append(c) { this.children.push(c); },
    prepend(c) { this.children.unshift(c); },
    querySelector(sel) {
      for (const c of this.children) {
        if ((sel[0] === '.' && c.className.split(' ').includes(sel.slice(1))) || c.tag === sel) return c;
        const deeper = c.querySelector(sel);
        if (deeper) return deeper;
      }
      return null;
    },
    decode: () => Promise.resolve(),
  };
  e.srcSets = 0;
  Object.defineProperty(e, 'src', { get() { return this.attrs.src; }, set(v) { this.srcSets += 1; this.attrs.src = String(v); } });
  return e;
}

function card() {
  const root = fakeEl('div', 'tile');
  const wrap = fakeEl('div', 'tile-text-wrap');
  const box = fakeEl('div', 'tile-image-box');
  box.hidden = true;
  wrap.children.push(box, fakeEl('div', 'tile-text-body'));
  root.children.push(wrap);
  return { root, wrap, box };
}

const flush = () => new Promise((resolve) => { setImmediate(resolve); });

function renderChecks(load) {
  return (async () => {
    const meta = new Map([
      [11, { name: 'rouge.png', type: 'image/png', deleted: false }],
      [12, { name: 'bleu.png', type: 'image/png', deleted: false }],
      [13, { name: 'note.pdf', type: 'application/pdf', deleted: false }],
    ]);
    const env = fakeBrowser({ meta, sizeOf: () => ({ w: 40, h: 20 }) });
    env.files.set(11, solidPng(2, 2, [255, 0, 0]));
    env.files.set(12, solidPng(2, 2, [0, 0, 255]));
    const mod = load(env);
    const rows = (...cells) => cells.map((Photo) => ({ Photo }));
    const note = (box) => { const n = box.querySelector('.tile-image-note'); return n && !n.hidden ? n.textContent : ''; };
    const tile = { id: 't1', type: 'text', text: 'Bonjour', imageColumn: 'Photo' };

    // Une tuile sans colonne d'image : la zone reste cachée (une tuile Texte d'avant ne change pas).
    let c = card();
    await mod.render({ id: 't0', type: 'text', text: 'x' }, rows(['L', 11]), c.root);
    eq(c.box.hidden, true, 'sans colonne d\'image : zone cachée');
    eq([c.wrap.dataset.pos, c.wrap.dataset.fit], ['above', 'contain'], 'place et cadrage par défaut posés sur la carte');

    // Image + texte.
    c = card();
    await mod.render(Object.assign({}, tile, { imagePos: 'left', imageFit: 'cover', imageAlt: 'Le logo' }), rows(null, ['L', 13, 11]), c.root);
    const img = c.box.querySelector('img');
    ok(img && /^data:image\/png/.test(img.getAttribute('src')), 'l\'image est posée en data: (la politique de sécurité ne change pas)');
    eq([c.wrap.dataset.pos, c.wrap.dataset.fit, img.alt], ['left', 'cover', 'Le logo'], 'place, cadrage et description lue');
    eq([c.box.hidden, img.hidden, note(c.box), c.box.dataset.imageId], [false, false, '', '11'], 'zone visible, aucune note, numéro retenu (le PDF est passé)');
    c = card();
    await mod.render(tile, rows(['L', 11]), c.root);
    eq(c.box.querySelector('img').alt, 'rouge.png', 'sans description : le nom du fichier');

    // Un filtre ailleurs change les lignes : l'image change ; la même image n'est pas relue.
    const downloads = env.log.downloads.length;
    const sets = c.box.querySelector('img').srcSets;
    await mod.render(tile, rows(['L', 11]), c.root);
    eq(env.log.downloads.length, downloads, 'les mêmes lignes ne relisent rien');
    eq(c.box.querySelector('img').srcSets, sets, 'et la même image n\'est pas reposée (pas de scintillement)');
    const redSrc = c.box.querySelector('img').getAttribute('src');
    await mod.render(tile, rows(['L', 12]), c.root);
    ok(c.box.querySelector('img').getAttribute('src') !== redSrc && c.box.dataset.imageId === '12', 'une autre ligne : une autre image');

    // Aucune image dans les lignes affichées : avec un texte la zone se retire, sans texte elle le dit.
    await mod.render(tile, rows(['L', 13], null), c.root);
    eq([c.box.hidden, c.box.querySelector('img').hidden, c.box.dataset.imageId], [true, true, undefined], 'texte + aucune image : la zone se retire, l\'ancienne image aussi');
    ok(!c.box.querySelector('img').getAttribute('src'), 'l\'ancienne image n\'est pas gardée en mémoire dans la page');
    const bare = card();
    await mod.render({ id: 't2', type: 'text', text: '', imageColumn: 'Photo' }, rows(null), bare.root);
    eq([bare.box.hidden, note(bare.box)], [false, 'tileImage.none'], 'sans texte : « aucune image » est dit, jamais une tuile vide muette');
    await mod.render({ id: 't2', type: 'text', text: '  ', imageColumn: 'Photo' }, rows(null), bare.root);
    eq(bare.box.hidden, false, 'un texte d\'espaces n\'est pas un texte');

    // Un dessin plus ancien ne vient jamais écraser un plus récent.
    const slow = fakeBrowser({ meta, sizeOf: () => ({ w: 40, h: 20 }) });
    const gates = {};
    slow.files.set(11, solidPng(2, 2, [255, 0, 0]));
    slow.files.set(12, solidPng(2, 2, [0, 0, 255]));
    const origGet = slow.sandbox.GristBI.api.getAttachmentBytes;
    slow.sandbox.GristBI.api.getAttachmentBytes = (id) => new Promise((resolve) => { gates[id] = () => origGet(id).then(resolve); });
    const slowMod = load(slow);
    const sc = card();
    const first = slowMod.render(tile, rows(['L', 11]), sc.root);
    await flush();
    const second = slowMod.render(tile, rows(['L', 12]), sc.root);
    await flush();
    gates[12]();
    await second;
    gates[11]();
    await first;
    eq(sc.box.dataset.imageId, '12', 'la réponse lente d\'une demande périmée est ignorée');
    ok(!note(sc.box), 'et aucune note ne reste');

    // Pendant le téléchargement : la zone le dit, l'ancienne image n'est pas montrée.
    const wait = fakeBrowser({ meta, sizeOf: () => ({ w: 40, h: 20 }) });
    const gate = {};
    wait.files.set(11, solidPng(2, 2, [255, 0, 0]));
    const waitGet = wait.sandbox.GristBI.api.getAttachmentBytes;
    wait.sandbox.GristBI.api.getAttachmentBytes = (id) => new Promise((resolve) => { gate[id] = () => waitGet(id).then(resolve); });
    const waitMod = load(wait);
    const wc = card();
    const pending = waitMod.render(tile, rows(['L', 11]), wc.root);
    await flush();
    eq([note(wc.box), wc.box.hidden, wc.box.querySelector('img').hidden], ['tileImage.loading', false, true], 'téléchargement en cours : « Chargement de l\'image… », pas d\'image');
    gate[11]();
    await pending;
    eq([note(wc.box), wc.box.querySelector('img').hidden], ['', false], 'puis l\'image remplace la note');

    // Deux dessins coup sur coup : le premier, déjà périmé, ne demande même pas sa pièce jointe.
    const quick = fakeBrowser({ meta, sizeOf: () => ({ w: 40, h: 20 }) });
    quick.files.set(11, solidPng(2, 2, [255, 0, 0]));
    quick.files.set(12, solidPng(2, 2, [0, 0, 255]));
    const quickMod = load(quick);
    const qc = card();
    await Promise.all([quickMod.render(tile, rows(['L', 11]), qc.root), quickMod.render(tile, rows(['L', 12]), qc.root)]);
    eq([quick.log.downloads, qc.box.dataset.imageId], [[12], '12'], 'un dessin déjà périmé ne télécharge rien');

    // Un échec se dit avec ses mots, et l'image d'avant disparaît.
    const bad = fakeBrowser({ meta: null });
    bad.files.set(31, new Error('GFS_REFUSE : jeton'));
    bad.files.set(32, Buffer.from('%PDF-1.4 pas une image'));
    bad.files.set(33, Buffer.concat([solidPng(1, 1, [0, 0, 0]), Buffer.from('ABIME')]));
    bad.files.set(34, Buffer.alloc(15 * 1024 * 1024 + 1, 1));
    bad.files.set(36, new Error('Failed to fetch'));
    const badMod = load(bad);
    for (const [id, key] of [[31, 'tileImage.access'], [32, 'tileImage.type'], [33, 'tileImage.decode'], [34, 'tileImage.tooLarge'], [35, 'tileImage.http'], [36, 'tileImage.failed']]) {
      const bc = card();
      await badMod.render(tile, rows(['L', id]), bc.root);
      eq([note(bc.box), bc.box.hidden], [key, false], 'échec ' + id + ' : ' + key);
      eq(bc.box.querySelector('.tile-image-note').getAttribute('role'), 'status', 'la note d\'état est annoncée par un lecteur d\'écran');
    }
    eq(bad.sandbox.GristBI.imageTile, badMod, 'le module s\'enregistre dans GristBI');

    // Ce que Grist dit des pièces jointes est relu au plus toutes les 30 s ; sans lecteur ou si elle échoue : `null`.
    let reads = 0;
    const m = fakeBrowser();
    m.sandbox.GristBI.api.readAttachmentsMeta = async () => { reads += 1; return meta; };
    const mm = load(m);
    await mm.meta(); await mm.meta();
    eq(reads, 1, 'meta() : une lecture dans la fenêtre de 30 s');
    m.clock.now += 31000;
    await mm.meta();
    eq(reads, 2, 'meta() : relue après 30 s');
    const m2 = fakeBrowser();
    m2.sandbox.GristBI.api.readAttachmentsMeta = async () => { throw new Error('droits'); };
    eq(await load(m2).meta(), null, 'meta() : une lecture qui échoue donne null, jamais une exception');
    const m3 = fakeBrowser();
    delete m3.sandbox.GristBI.api.readAttachmentsMeta;
    eq(await load(m3).meta(), null, 'meta() : sans lecteur, null');
  })();
}

const SOURCE_FAULTS = [
  ['le cache est ignoré', 'const hit = cache.get(key);\n    if (hit) {', 'const hit = null;\n    if (hit) {'],
  ['un échec est rejoué tout de suite', 'Date.now() - hit.at >= FAIL_RETRY_MS', 'true'],
  ['un échec n\'est jamais rejoué', 'Date.now() - hit.at >= FAIL_RETRY_MS', 'false'],
  ['le cache ne sort rien', 'while (cache.size > CACHE_MAX)', 'while (false)'],
  ['le cache garde 2 images', 'CACHE_MAX = 24', 'CACHE_MAX = 2'],
  ['clear() ne vide pas le cache', '    cache.clear();\n    metaEntry = null;', '    metaEntry = null;'],
  ['le poids n\'est pas vérifié sur les octets', "if (buffer.byteLength > MAX_BYTES) return { ok: false, why: 'tooLarge' };", ''],
  ['le format n\'est pas vérifié sur les octets', "if (!mime) return { ok: false, why: 'type' };", ''],
  ['une image abîmée est dite « failed »', "catch (e) { return { ok: false, why: 'decode' }; }", "catch (e) { return { ok: false, why: 'failed' }; }"],
  ['les grandes images ne sont pas réduites', 'if (size.width === bitmap.width && size.height === bitmap.height) return', 'if (true) return'],
  ['les images à la taille sont toujours redessinées', 'if (size.width === bitmap.width && size.height === bitmap.height) return', 'if (false) return'],
  ['un GIF réduit reste un GIF', "mime === 'image/gif' ? 'image/png' : mime", 'mime'],
  ['la réduction se fait toujours en PNG', "mime === 'image/gif' ? 'image/png' : mime", "'image/png'"],
  ['le bitmap n\'est pas libéré', "if (typeof bitmap.close === 'function') bitmap.close();", ''],
  ['meta relue à chaque fois', 'Date.now() - metaEntry.at < META_TTL_MS', 'false'],
  ['meta jamais relue', 'Date.now() - metaEntry.at < META_TTL_MS', 'true'],
  ['meta qui échoue lève', '.catch(() => null);', ';'],
  ['un décodage sans createImageBitmap échoue', "if (typeof win.createImageBitmap !== 'function') return { ok: true, src: await toDataUrl(blob), width: 0, height: 0 };", ''],
];

const RENDER_FAULTS = [
  ['une réponse périmée écrase la récente', 'if (!fresh()) return null;\n        if (!res.ok)', 'if (!res.ok)'],
  ['le 1er « périmé » oublié', 'return meta().then((known) => {\n      if (!fresh()) return null;', 'return meta().then((known) => {'],
  ['la zone reste avec un texte et sans image', "box.hidden = hasText && key === 'tileImage.none';", 'box.hidden = false;'],
  ['la zone se retire sans texte', "box.hidden = hasText && key === 'tileImage.none';", "box.hidden = key === 'tileImage.none';"],
  ['la zone se retire même sur un échec', "box.hidden = hasText && key === 'tileImage.none';", 'box.hidden = hasText;'],
  ['l\'ancienne image reste après un échec', "if (img) { img.hidden = true; img.removeAttribute('src'); }", ''],
  ['la description est ignorée', "img.alt = data.imageAltOf(tile) || pick.name || '';\n        img.src", "img.alt = pick.name || '';\n        img.src"],
  ['le nom du fichier n\'est pas repris', "img.alt = data.imageAltOf(tile) || pick.name || '';\n        img.src", "img.alt = data.imageAltOf(tile) || '';\n        img.src"],
  ['la même image est relue', "if (box.dataset.imageId === String(pick.id) && img.getAttribute('src')) {", 'if (false) {'],
  ['la place n\'est pas posée', 'wrap.dataset.pos = data.imagePosOf(tile);', ''],
  ['le cadrage n\'est pas posé', 'wrap.dataset.fit = data.imageFitOf(tile);', ''],
  ['sans colonne, la zone reste ouverte', "if (!tile.imageColumn) { box.hidden = true;", 'if (!tile.imageColumn) { box.hidden = false;'],
  ['l\'image se pose avant son chargement', "note(box, t('tileImage.loading'));", "note(box, '');"],
  ['une raison inconnue n\'est pas dite', "empty(WHY_KEYS[res.why] || 'tileImage.failed')", "empty('tileImage.none')"],
  ['la note d\'état n\'est pas lue par un lecteur d\'écran', "el.setAttribute('role', 'status');", ''],
];

// ---- 5. configuration et lecture de `_grist_Attachments` --------------------------------------------------------------------------------------------
function configChecks(mod) {
  const good = { id: 't1', type: 'text', text: 'x', imageColumn: 'Photo', imagePos: 'left', imageFit: 'cover', imageAlt: 'Logo' };
  const pages = [{ id: 'p1', name: 'A', tiles: [good, { id: 't2', type: 'text', text: 'ancien' }] }];
  ok(mod.sanitizePages(pages) === pages, 'une configuration bien formée est rendue telle quelle (même référence : aucune sauvegarde de plus)');
  const old = [{ id: 'p1', name: 'A', tiles: [{ id: 't1', type: 'text', text: 'ancien' }, { id: 't2', type: 'bar', dimension: 'D' }] }];
  ok(mod.sanitizePages(old) === old, 'une ancienne configuration (sans image) est rendue telle quelle');
  eq(mod.sanitizePages([{ id: 'p', name: 'A', tiles: [{ id: 't', type: 'text', imagePos: 'diagonale', imageFit: 'fill' }] }])[0].tiles[0], { id: 't', type: 'text', imagePos: 'diagonale', imageFit: 'fill' }, 'une place ou un cadrage à venir est gardé tel quel (version future)');
  const bad = (patch) => mod.sanitizePages([{ id: 'p', name: 'A', tiles: [Object.assign({ id: 't', type: 'text', text: 'x', imageColumn: 'Photo' }, patch)] }])[0].tiles[0];
  eq(bad({ imageColumn: 5 }).imageColumn, undefined, 'une colonne qui n\'est pas un nom est retirée');
  eq(bad({ imageColumn: '' }).imageColumn, undefined, 'une colonne vide est retirée');
  eq(bad({ imageColumn: 'a\nb' }).imageColumn, undefined, 'une colonne avec un saut de ligne est retirée');
  eq(bad({ imageColumn: 'x'.repeat(161) }).imageColumn, undefined, 'une colonne trop longue est retirée');
  eq(bad({ imageColumn: null }).imageColumn, undefined, 'une colonne nulle est retirée');
  eq(bad({ imageAlt: 7 }).imageAlt, undefined, 'une description qui n\'est pas du texte est retirée');
  eq(bad({ imageAlt: 'x'.repeat(201) }).imageAlt, undefined, 'une description trop longue est retirée');
  eq(bad({ imageAlt: 'x'.repeat(200) }).imageAlt, 'x'.repeat(200), 'une description de 200 signes est gardée');
  eq(bad({ imageAlt: 'Logo' }).imageColumn, 'Photo', 'la colonne reste quand seule la description est mauvaise');
  const hostile = JSON.parse('{"id":"t","type":"text","text":"x","__proto__":{"imageColumn":5}}');
  ok(Array.isArray(mod.sanitizePages([{ id: 'p', name: 'A', tiles: [hostile] }])), '__proto__ ne casse rien');
}

configChecks(state);
mutantsSeen += runMutants('state.js', [
  ['une colonne mal formée est gardée', "const badImage = hasBad(tile, 'imageColumn', isTableName);", 'const badImage = false;'],
  ['une description mal formée est gardée', "const badAlt = hasBad(tile, 'imageAlt',", 'const badAlt = false && hasBad(tile, \'imageAlt\','],
  ['la description n\'est pas retirée', 'if (badAlt) delete fixed.imageAlt;', ''],
  ['la colonne n\'est pas retirée', 'if (badImage) delete fixed.imageColumn;', ''],
  ['une nouvelle référence à chaque lecture', 'if (id === tile.id && !badTable && !badImage && !badAlt) return tile;', 'if (false) return tile;'],
  ['la limite de description est 20', 'const IMAGE_ALT_MAX = 200;', 'const IMAGE_ALT_MAX = 20;'],
], configChecks);

// `readAttachmentsMeta` : le vrai pont (le fichier de l'hôte) face à un faux `grist.docApi`.
async function metaChecks(source) {
  const make = (fetchTable) => {
    const sandbox = { console, Promise, Map, Number, String, setTimeout, clearTimeout, Object, Array, JSON, Error };
    sandbox.window = sandbox;
    sandbox.grist = { docApi: { fetchTable }, ready() {}, onOptions() {} };
    sandbox.GristBI = { api: {}, apiParts: new Proxy({}, { get: () => () => {} }) };
    return sandbox;
  };
  const run = async (fetchTable) => {
    const sandbox = make(fetchTable);
    // Le fichier de l'hôte lit `GristBI.apiParts` et le cœur : seul `readAttachmentsMeta` nous importe, extrait par son texte pour ne dépendre de rien d'autre.
    const m = /async function readAttachmentsMeta\(\) \{[\s\S]*?\n  \}\n/.exec(source);
    assert.ok(m, 'readAttachmentsMeta est écrite dans js/grist-api-host.js');
    vm.runInNewContext(m[0] + '\nwindow.__read = readAttachmentsMeta;', sandbox);
    return sandbox.__read();
  };
  const seen = [];
  const got = await run(async (name) => {
    seen.push(name);
    return {
      id: [11, 12, 13, 14], fileName: ['rouge.png', 'doc.pdf', null, 'vieux.png'], fileType: ['image/png', 'application/pdf', null, 'image/png'], fileSize: [120, 5000, 0, 90],
      timeDeleted: [null, null, 0, 1.7e9],
    };
  });
  eq(seen, ['_grist_Attachments'], 'lit la table système des pièces jointes (une seule lecture)');
  ok(got instanceof Map, 'rend une Map');
  eqj([...got.entries()], [[11, { name: 'rouge.png', type: 'image/png', size: 120, deleted: false }], [12, { name: 'doc.pdf', type: 'application/pdf', size: 5000, deleted: false }], [13, { name: '', type: '', size: 0, deleted: false }], [14, { name: 'vieux.png', type: 'image/png', size: 90, deleted: true }]], 'nom, type, taille, supprimée (timeDeleted > 0)');
  eq(await run(async () => { throw new Error('droits'); }), null, 'une lecture refusée donne null, jamais une exception');
  eq([...(await run(async () => ({}))).entries()], [], 'une table vide donne une Map vide');
  eqj([...(await run(async () => ({ id: [5] }))).entries()], [[5, { name: '', type: '', size: 0, deleted: false }]], 'colonnes absentes : valeurs vides');
}

const HOST_SOURCE = readJs('grist-api-host.js');

// ---- 6. le câblage lu dans les sources --------------------------------------------------------------------------------------------------------------
function wiringChecks() {
  const main = readMain();
  const charts = readCharts();
  const { html, harness } = readPages();
  assertIdsInPages(['tile-image-column', 'tile-image-column-field', 'tile-image-column-hint', 'tile-image-options', 'tile-image-pos', 'tile-image-fit', 'tile-image-alt']);
  assertScriptOrder(['data-cards.js', 'image-tile.js'], 'js/image-tile.js est chargé après js/data-cards.js, dans index.html et dans le harnais');
  assertScriptOrder(['grist-api-host.js', 'image-tile.js', 'duckdb-engine.js'], 'js/image-tile.js est chargé juste après le pont, dans index.html et dans le harnais');
  ok(/<option value="text" data-i18n="tileForm\.type\.text">Texte et image<\/option>/.test(html), 'la carte de type dit « Texte et image » même sans JavaScript');
  ok(/return renderText\(tile, rows, container\);/.test(charts), 'renderTile rend la promesse du dessin de la tuile Texte (l\'export l\'attend)');
  ok(/GristBI\.imageTile\.render\(tile, rows, root\)/.test(charts), 'renderText confie l\'image à js/image-tile.js');
  ok(/imageTile\.clear\(\)/.test(read('js', 'main-tables.js')), 'un changement de table ou de données oublie les images lues');
  ok(/class="tile-text-wrap" data-pos="above"><div class="tile-image-box" hidden><\/div><div class="tile-text-body"><\/div><\/div>/.test(read('js', 'main-render.js')), 'le gabarit de la tuile Texte porte la zone de l\'image, cachée');
  const form = read('js', 'main-form.js');
  ok(/if \(isText && !textValue\.trim\(\) && !image\.imageColumn\) fail\('tile-text', 'tileForm\.error\.textRequired'\);/.test(form), 'le texte n\'est exigé que sans image');
  ok(/Object\.assign\(tileData, image\)/.test(form) && /fillImageForm\(tile\)/.test(form), 'le formulaire écrit puis relit les champs d\'image');
  ok(/fillImageForm\(\{\}\)/.test(read('js', 'main-panel.js')), 'un nouvel ajout repart de champs d\'image vides');
  const fields = read('js', 'main-fields.js');
  const refresh = fields.slice(fields.indexOf('function refreshImageColumns'), fields.indexOf('function updateImageFields'));
  ok(/info\.type === 'Attachments'/.test(refresh), 'la liste des colonnes d\'image se fait d\'après le TYPE Grist (Attachments)');
  ok(!/RefList|values|\.some\(|\.every\(/.test(refresh), 'jamais d\'après les valeurs : une liste de références a la même forme de cellule');
  const def = read('js', 'graphique/definition.js');
  const champs = read('js', 'graphique/champs.js');
  const formes = read('js', 'graphique/formes.js');
  ['imageColumn', 'imageAlt'].forEach((k) => ok(def.includes(`'${k}'`), `js/graphique/definition.js connaît ${k}`));
  ['imageAlt', 'imageColumn', 'imageFit', 'imagePos'].forEach((k) => ok(champs.includes(`'${k}'`), `js/graphique/champs.js garde ${k} à l'ouverture`));
  ok(/imagePos: \['above', 'below', 'left', 'right'\]/.test(formes) && /imageFit: \['contain', 'cover'\]/.test(formes), 'js/graphique/formes.js : valeurs fermées de place et de cadrage');
  // Le geste réel est joué dans Chromium : les deux scénarios (page directe, cadre isolé) existent et sont dans la suite complète.
  const browserTest = read('dev-tests', 'test-browser.js');
  ok(/async function imageTileScenario\(browser, origin, \{ framed \}\)/.test(browserTest), 'dev-tests/test-browser.js porte le scénario de la tuile Texte et image');
  ok((browserTest.match(/await imageTileScenario\(browser, origin, \{ framed: (?:false|true) \}\)/g) || []).length === 4, 'le scénario est joué en page directe ET en cadre isolé, seul (TEST_BROWSER_ONLY=image) et dans la suite complète');
  // La politique de sécurité ne bouge pas : l'image est une adresse data:, jamais une adresse web.
  const csp = /<meta http-equiv="Content-Security-Policy" content="([^"]*)"/.exec(html)[1];
  ok(/img-src 'self' data: blob:;/.test(csp), 'img-src reste « \'self\' data: blob: » (aucune adresse web)');
  // Le module ne charge ni script, ni adresse, ni balisage.
  const pure = readJs('image-tile.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  ['innerHTML', 'outerHTML', "createElement('script')", 'eval(', 'new Function', 'document.write', 'fetch(', 'XMLHttpRequest', 'http://', 'https://', 'import(', 'localStorage'].forEach((bad) => ok(!pure.includes(bad), `js/image-tile.js : jamais « ${bad} »`));
  ok(!/\bGFS\b|Grist Factory/.test(pure), 'js/image-tile.js n\'écrit aucun nom de la suite');
  ok(readJs('image-tile.js').split('\n').length <= 600, 'au plus 600 lignes');
  // Un texte saisi n'est jamais du balisage : l'image est un <img> créé par le DOM (js/safe-html.js refuse <img>), jamais écrit par un gabarit.
  ok(/createElement\('img'\)/.test(pure) && !/<img/.test(pure), 'l\'<img> est créé par le DOM, pas écrit en balisage');
  ok(/img\.draggable = false/.test(pure), 'l\'image n\'est pas glissable (un geste de la souris ne l\'emporte pas hors du widget)');
  // Les phrases : fr ET en, aucune ne renvoie ailleurs.
  const keys = ['tileForm.image.column.label', 'tileForm.image.column.hint', 'tileForm.image.column.none', 'tileForm.image.pos.label', 'tileForm.image.pos.above', 'tileForm.image.pos.below', 'tileForm.image.pos.left', 'tileForm.image.pos.right', 'tileForm.image.fit.label', 'tileForm.image.fit.contain', 'tileForm.image.fit.cover', 'tileForm.image.alt.label', 'tileForm.image.alt.hint', 'tileForm.error.textRequired', 'tileTitle.image', 'tileImage.loading', 'tileImage.none', 'tileImage.access', 'tileImage.http', 'tileImage.tooLarge', 'tileImage.type', 'tileImage.decode', 'tileImage.failed', 'tileForm.type.text'];
  keys.forEach((key) => {
    const entry = i18n.STRINGS[key];
    ok(entry && typeof entry.fr === 'string' && entry.fr && typeof entry.en === 'string' && entry.en, `${key} : fr et en`);
    ok(entry.fr !== entry.en || key === 'tileTitle.image', `${key} : le français et l'anglais ne sont pas la même phrase`);
    ok(!/\{\w+\}/.test(entry.fr + entry.en), `${key} : aucune variable orpheline`);
    ok(!/dans Grist|panneau de droite|Apps et extensions|ajoutez-en|créez-en|créez une|ouvrez «/i.test(entry.fr), `${key} : ne renvoie pas ailleurs (règle « jamais d'impasse »)`);
    ok(!/GFS|Grist Factory/.test(entry.fr + entry.en), `${key} : aucun nom de la suite écrit à la main`);
  });
  eq(i18n.STRINGS['tileForm.type.text'].fr, 'Texte et image', 'la carte de type');
  eq(i18n.STRINGS['tileForm.type.text'].en, 'Text and image', 'la carte de type, en anglais');
  // Choix d'Antoine (17/12/2026) : l'image vient d'une colonne « Pièces jointes » du document, ni d'une adresse web ni d'un fichier de l'ordinateur.
  const formBlock = html.slice(html.indexOf('id="tile-image-column-field"'), html.indexOf('id="tile-image-alt"'));
  ok(formBlock.length > 200 && !/type="(file|url)"/.test(formBlock), 'aucun champ d\'adresse web ni de fichier dans les champs de l\'image');
  ok(harness.includes('js/image-tile.js'), 'le harnais charge aussi js/image-tile.js');
  ok(fs.readFileSync(path.join(__dirname, 'run-all.sh'), 'utf8').includes('test-image-tile'), 'run-all.sh lance cet essai');
}

async function main() {
  await cacheChecks(realLoader);
  await renderChecks(realLoader);
  await metaChecks(HOST_SOURCE);
  // Les versions fautives de js/image-tile.js : chacune doit faire échouer le téléchargement/cache OU le dessin.
  let faultSeen = 0;
  for (const [label, from, to] of SOURCE_FAULTS.concat(RENDER_FAULTS)) {
    assert.ok(SOURCE_IMAGE_TILE.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/image-tile.js`);
    assert.strictEqual(SOURCE_IMAGE_TILE.split(from).length - 1, 1, `version fautive « ${label} » : le texte à remplacer doit être unique`);
    let caught = false;
    try {
      await cacheChecks(faultyLoader(from, to));
      await renderChecks(faultyLoader(from, to));
    } catch (e) { caught = true; }
    assert.ok(caught, `version fautive non vue : ${label}`);
    faultSeen += 1;
  }
  // `readAttachmentsMeta` faussée.
  const hostFaults = [
    ['la table lue n\'est pas _grist_Attachments', "fetchTable('_grist_Attachments')", "fetchTable('_grist_Tables')"],
    ['une pièce supprimée n\'est pas vue', 'Number((t.timeDeleted || [])[i]) > 0', 'false'],
    ['une lecture refusée lève', '    } catch (e) {\n      return null;\n    }\n  }\n\n  // La table de travail', '    } catch (e) {\n      throw e;\n    }\n  }\n\n  // La table de travail'],
    ['le type n\'est pas lu', "type: String((t.fileType || [])[i] || '')", "type: ''"],
  ];
  for (const [label, from, to] of hostFaults) {
    assert.ok(HOST_SOURCE.includes(from), `version fautive « ${label} » : le texte à remplacer n'est plus dans js/grist-api-host.js`);
    let caught = false;
    try { await metaChecks(HOST_SOURCE.replace(from, to)); } catch (e) { caught = true; }
    assert.ok(caught, `version fautive non vue : ${label}`);
    faultSeen += 1;
  }
  wiringChecks();
  console.log(`test-image-tile : ${check.count} vérifications, ${mutantsSeen + faultSeen} versions fautives vues sur ${mutantsSeen + faultSeen}.`);
}

main().catch((e) => { console.error(e); process.exit(1); });
