/*
 * Export du tableau de bord en PPTX via PptxGenJS (refait le 18/11/2026, demande d'Antoine : « même visuel » que le tableau de bord).
 *
 * Deux défauts réels corrigés :
 *  1. PptxGenJS n'a JAMAIS pu se charger : l'adresse choisie le 29/09/2026 (cdnjs.cloudflare.com/ajax/libs/pptxgenjs/4.0.1/...) n'existe pas —
 *     cdnjs n'héberge pas cette bibliothèque (404 pour toute version et toute casse, mesuré le 18/11/2026 depuis le navigateur d'Antoine), et
 *     le message « vérifiez votre connexion » accusait le réseau. Le même fichier (4.0.1, 460 889 octets, même empreinte SRI) est servi
 *     par jsDelivr, qui publie tel quel le paquet npm : seule l'adresse change.
 *  2. Une diapositive par tuile avec des tableaux en nombres bruts (« 567.0545607638886 ») ne ressemblait pas au tableau de bord.
 *
 * Maintenant : diapositive 1 = la page du tableau de bord telle qu'elle est dessinée (js/snapshot.js : même grille, disposition et style),
 * puis une diapositive par tuile (la carte telle qu'à l'écran, KPI, table, tableau croisé et texte compris). Des images, pas des objets
 * PowerPoint modifiables : c'est ce qui garantit le même visuel.
 *
 * Périmètre : la page actuellement affichée seulement (comme le PDF) ; PptxGenJS est chargé à la demande depuis un CDN externe (dérogation
 * d'Antoine du 29/09/2026 : pas de vendorisation), avec une version figée et une empreinte SRI. Depuis la consigne GFS 041 (22/12/2026), dans GFS,
 * la copie figée que la personne a choisie (`GfsLink.native('pptxgenjs')`) passe avant ce CDN, qui reste le repli (voir « D'où vient PptxGenJS »).
 *
 * Reste à confirmer dans un vrai Grist : le chargement depuis jsDelivr, celui de la copie de GFS et le téléchargement du .pptx depuis le cadre isolé de GFS
 * (essayés avec la vraie bibliothèque servie localement à la place de l'adresse du CDN, dans une page directe et dans un <iframe sandbox>).
 */
(function (global) {
  'use strict';
  const GristBI = global.GristBI || (global.GristBI = {});

  // Mesuré le 18/11/2026 depuis le navigateur d'Antoine : jsDelivr et unpkg servent ce fichier avec exactement cette empreinte, calculée
  // aussi sur le paquet npm officiel `pptxgenjs@4.0.1` (`dist/pptxgen.bundle.js`, qui embarque JSZip et expose `window.PptxGenJS`).
  // Recalculer l'empreinte si la version change : `curl -s <url> | openssl dgst -sha384 -binary | openssl base64 -A`.
  const PPTX_LIB_URL = {
    src: 'https://cdn.jsdelivr.net/npm/pptxgenjs@4.0.1/dist/pptxgen.bundle.js',
    integrity: 'sha384-qb0Xhi7LLYpvW1HCK6oMrmDLSY9sy7vwm6ZlV6KjtrlL9yg30+YN4neTwnmX+Kp8'
  };
  const FILE_NAME = 'dashboard-bi.pptx';
  // Marque l'erreur « la bibliothèque n'a pas pu être chargée » (réseau, pare-feu, empreinte SRI qui ne correspond plus) : js/main.js ne l'annonce
  // comme un problème de connexion que pour elle, et dit simplement « échec » pour toute autre erreur.
  const LOAD_ERROR_CODE = 'PPTX_LIB_LOAD';
  let pptxLibPromise = null;

  // Le chargement passe par le chargeur unique (js/loader.js) : https seulement, l'empreinte posée sur l'élément
  // (le navigateur refuse un fichier modifié), aucun `Referer` envoyé. Toute erreur (refus avant chargement comme échec du
  // réseau) porte le code `PPTX_LIB_LOAD` : c'est celui que `js/main.js` sait annoncer.
  const PPTX_LIB_HOSTS = ['cdn.jsdelivr.net'];

  // --- D'où vient PptxGenJS (consigne GFS 041, 22/12/2026) ---------------------------------------------------------------------------------
  // GFS héberge PptxGenJS 4.0.1 (le fichier du paquet npm, même empreinte que celle de jsDelivr ci-dessus) et la rend par `GfsLink.native('pptxgenjs')`
  // SEULEMENT quand la personne a choisi la copie figée pour cette fonction dans « Apps et extensions » ; sinon `null` et c'est mon CDN. Ordre des essais :
  //   1. la copie figée de GFS, si elle est de CETTE version (une autre version ne vaut pas la mienne : le fichier est celui que j'ai essayé) et de forme `script` ;
  //   2. mon CDN (jsDelivr), qui reste le chemin d'avant : il vaut seul hors de GFS et quand la personne n'a rien choisi ;
  //   3. la copie de secours de GFS (`GfsLink.secours('pptxgenjs', '4.0.1')`) quand mon CDN échoue ou tarde (PPTX_CDN_PATIENCE_MS).
  // Aucune adresse de GFS n'est écrite ici : celle que GFS donne se lit à l'appel, avec son empreinte (`integrite`), et le chargeur la refuse sans empreinte bien formée.
  // Le fichier embarque JSZip 3.10.1 et pose aussi `window.JSZip` : aucune autre page de ce widget ne charge la sienne (ExcelJS garde la sienne en interne), rien n'est écrasé.
  const PPTX_ID = 'pptxgenjs';
  const PPTX_VERSION = '4.0.1';
  const PPTX_CDN_PATIENCE_MS = 8000;
  let link = null; // le lien du kit (GfsLink), une fois résolu ; null seul ou tant qu'il n'est pas prêt
  let attached = Promise.resolve(null);
  let loadedFrom = ''; // 'gfs' | 'cdn' | 'secours' | '' : d'où est venu le fichier de CETTE page (les essais et la console le lisent)

  // Pure : une copie que GFS donne, telle quelle (`{ version, src, integrite, forme }`), est-elle utilisable ici ?
  function usableCopy(copy) {
    return !!copy && copy.version === PPTX_VERSION && copy.forme === 'script'
      && typeof copy.src === 'string' && copy.src !== '' && typeof copy.integrite === 'string' && copy.integrite !== '';
  }

  // Pure : les sources à essayer, dans l'ordre, d'après un lien (ou null). Chacune = { origin, src, integrity, hosts?, patience? }.
  function sourcesFor(theLink) {
    const read = (name, ...args) => {
      if (!theLink || !theLink.hosted || typeof theLink[name] !== 'function') return null;
      try { return theLink[name](...args); } catch (e) { return null; }
    };
    const fromCopy = (origin, copy) => ({ origin, src: copy.src, integrity: copy.integrite });
    const chosen = read('native', PPTX_ID);
    const spare = read('secours', PPTX_ID, PPTX_VERSION);
    const list = [];
    if (usableCopy(chosen)) list.push(fromCopy('gfs', chosen));
    const spareOk = usableCopy(spare) && !(list[0] && list[0].src === spare.src);
    list.push({ origin: 'cdn', src: PPTX_LIB_URL.src, integrity: PPTX_LIB_URL.integrity, hosts: PPTX_LIB_HOSTS, patience: spareOk ? PPTX_CDN_PATIENCE_MS : 0 });
    if (spareOk) list.push(fromCopy('secours', spare));
    return list;
  }

  // Charge la 1re source qui donne un `PptxGenJS` utilisable ; si toutes échouent, l'erreur porte `PPTX_LIB_LOAD`. `deps` (injectable pour les essais) :
  // `script(spec)` = le chargeur, `available()` = la bibliothèque est-elle là ?, `wait(ms)` = une promesse qui se résout après `ms`.
  async function loadFirst(sources, deps) {
    let last = null;
    for (const source of sources) {
      try {
        const spec = { src: source.src, integrity: source.integrity, referrer: 'no-referrer' };
        if (source.hosts) spec.hosts = source.hosts;
        const run = deps.script(spec);
        // Un CDN qui tarde ne retient pas l'export quand GFS a une copie de secours : au-delà de la patience on passe à elle (le fichier tardif, s'il arrive, est le même).
        const late = source.patience ? deps.wait(source.patience).then(() => { throw new Error('PPTX_CDN_PATIENCE'); }) : null;
        await (late ? Promise.race([run, late]) : run);
        if (!deps.available()) throw new Error('Le fichier est chargé mais ne pose pas PptxGenJS : ' + source.src);
        loadedFrom = source.origin;
        return source.origin;
      } catch (cause) {
        last = cause;
        console.warn('[GristBI] PptxGenJS : ' + source.origin + ' n\'a pas donné la bibliothèque', cause);
      }
    }
    const e = new Error('Échec de chargement du script : ' + (sources[0] ? sources[0].src : PPTX_LIB_URL.src));
    e.code = LOAD_ERROR_CODE;
    e.cause = last;
    throw e;
  }

  const browserDeps = () => ({
    script: (spec) => GristBI.loader.script(spec),
    available: () => typeof global.PptxGenJS === 'function',
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms))
  });

  // `promesse` : celle de js/main-core.js (le lien du kit, ou null hors GFS). On attend aussi que GFS ait répondu (`link.ready`) : avant, `native()` est vide.
  function attach(promesse) {
    attached = Promise.resolve(promesse).then(async (theLink) => {
      link = theLink || null;
      if (link && link.ready) { try { await link.ready; } catch (e) { /* GFS muet : seul le CDN vaut */ } }
      return link;
    }).catch(() => null);
    return attached;
  }

  function ensurePptxLibLoaded() {
    if (typeof global.PptxGenJS === 'function') return Promise.resolve();
    if (!pptxLibPromise) {
      pptxLibPromise = attached.then((theLink) => loadFirst(sourcesFor(theLink), browserDeps())).catch((e) => { pptxLibPromise = null; throw e; });
    }
    return pptxLibPromise;
  }

  // Diapositive large 16:9 (13,333 x 7,5 pouces), marge de 0,3 pouce.
  const SLIDE_W = 13.333;
  const SLIDE_H = 7.5;
  const MARGIN = 0.3;
  const CSS_DPI = 96;
  const MAX_ZOOM = 3;

  // Place une image de `pxWidth` x `pxHeight` px CSS dans la diapositive, centrée : la plus grande possible sans sortir des marges, mais jamais à
  // plus de trois fois sa taille naturelle (une tuile est photographiée à l'échelle 3 ; au-delà elle serait floue). Rend { x, y, w, h } en pouces.
  function fitInSlide(pxWidth, pxHeight) {
    const w = Math.max(1, Number(pxWidth) || 1);
    const h = Math.max(1, Number(pxHeight) || 1);
    const k = Math.min((SLIDE_W - MARGIN * 2) / w, (SLIDE_H - MARGIN * 2) / h, MAX_ZOOM / CSS_DPI);
    const width = w * k;
    const height = h * k;
    return { x: (SLIDE_W - width) / 2, y: (SLIDE_H - height) / 2, w: width, h: height };
  }

  // Couleur (RRGGBB) du coin de l'image : le fond de la diapositive la prolonge, sans bande d'une autre teinte autour de l'image.
  function cornerColor(canvas) {
    try {
      const px = canvas.getContext('2d').getImageData(1, 1, 1, 1).data;
      return [px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    } catch (e) { return 'FFFFFF'; }
  }

  function addPictureSlide(pptx, shot, altText) {
    const slide = pptx.addSlide();
    slide.background = { color: cornerColor(shot.canvas) };
    const box = fitInSlide(shot.width, shot.height);
    slide.addImage({ data: shot.canvas.toDataURL('image/png'), x: box.x, y: box.y, w: box.w, h: box.h, altText: altText || '' });
  }

  // Retourne `false` sans rien déclencher si la page courante n'a aucune tuile — même contrat que exportDashboardToPdf / exportDashboardToExcel.
  async function exportDashboardToPptx(state) {
    const page = GristBI.snapshot.currentPageOf(state);
    if (!page || !page.tiles.length) return false;
    await ensurePptxLibLoaded();
    const pageShot = await GristBI.snapshot.capturePage(state, { scale: 2 });
    const pptx = new global.PptxGenJS();
    pptx.layout = 'LAYOUT_WIDE';
    pptx.title = page.name;
    addPictureSlide(pptx, pageShot, page.name);
    for (const tile of page.tiles) {
      // Les graphiques viennent d'être attendus par la photographie de la page : pas de nouvelle attente par tuile.
      const shot = await GristBI.snapshot.captureTile(tile.id, { scale: MAX_ZOOM, skipSettle: true });
      if (shot) addPictureSlide(pptx, shot, GristBI.i18n.tileTitle(tile));
    }
    const blob = await pptx.write({ outputType: 'blob' });
    GristBI.snapshot.downloadBlob(blob, FILE_NAME);
    return true;
  }

  const api = {
    exportDashboardToPptx, fitInSlide, PPTX_LIB_URL, LOAD_ERROR_CODE, PPTX_ID, PPTX_VERSION, PPTX_CDN_PATIENCE_MS,
    attach, sourcesFor, usableCopy, loadFirst, loadedFrom: () => loadedFrom
  };
  GristBI.exportPptx = api;
  if (typeof module === 'object' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
