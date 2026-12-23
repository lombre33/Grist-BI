/*
 * Les mesures temporelles (Cumul, depuis le début de l'année, même mois l'an dernier) en JS pur, et le retrait de DuckDB-WASM (23/12/2026, choix d'Antoine par carte de décision).
 * Lancer : node dev-tests/test-time-series.js
 *
 * `js/data-tiles.js:timeSeriesMeasures` reprend, sans moteur SQL, ce que la requête de l'ancien `js/duckdb-engine.js` rendait : un mois par ligne (`AAAA-MM-01`), la valeur du
 * mois selon l'agrégat, le cumul depuis le début, le cumul de l'année (remis à zéro chaque 1er janvier) et la valeur du MÊME mois un an plus tôt (par clé, jamais par rang).
 * Les valeurs attendues sont calculées À LA MAIN dans cet essai (jamais par une seconde implémentation) ; les mêmes vérifications sont rejouées sur des versions FAUTIVES du fichier,
 * et un dernier bloc garde que plus rien du moteur n'est resté (fichiers, page, politique, chargeur).
 */
'use strict';
const { assert, fs, path, createChecks, runMutants, codeOf, readJs } = require('./lib/shared.js');
const data = require('../js/data.js');

const checks = createChecks();
const { ok, eq, same } = checks;
const ROOT = path.join(__dirname, '..');

// Des lignes DANS LE DÉSORDRE (le résultat doit être trié), dates et valeurs sales comprises. Six mois sont présents, janvier 2024 a deux lignes.
const rows = [
  { D: '2025-03-09', M: 4 },
  { D: '2024-01-20', M: 5 },
  { D: '2025-01-15', M: 20 },
  { D: '2026-02-10', M: 3 },
  { D: '2024-03-05', M: 7 },
  { D: '2024-01-10', M: 10 },
  { D: '2025-02-01', M: null },
  { D: '2025-03-02', M: 'abc' },
  { D: 'bad', M: 999 }, { D: null, M: 999 }, { D: '01/02/2025', M: 999 }, { D: '2025-03', M: 999 }, null
];
const compact = (series) => series.map((r) => [r.period.slice(0, 7), r.value, r.cumulative, r.ytd, r.previousYear]);

function checksOn(D) {
  // ---- Somme (et tout agrégat inconnu) ----------------------------------------------------------------------------------------------------
  // 2024-01 : 10 + 5 = 15 ; 2024-03 : 7 ; 2025-01 : 20 ; 2025-02 : cellule vide = 0 ; 2025-03 : 'abc' ignoré + 4 = 4 ; 2026-02 : 3.
  const SUM = [
    ['2024-01', 15, 15, 15, null], // pas de 2023-01 : pas de « l'an dernier »
    ['2024-03', 7, 22, 22, null], // cumul 15 + 7 ; l'année continue
    ['2025-01', 20, 42, 20, 15], // l'année change : le cumul de l'année repart de zéro ; 2024-01 = 15
    ['2025-02', 0, 42, 20, null], // février 2024 n'existe pas : null, jamais 0 ni la valeur d'un autre mois
    ['2025-03', 4, 46, 24, 7], // mars 2024 = 7 : retrouvé PAR CLÉ (il est à 3 rangs de là, pas à 12)
    ['2026-02', 3, 49, 3, 0] // février 2025 existe et vaut 0 : un 0 véritable n'est pas un « null »
  ];
  eq(compact(D.timeSeriesMeasures(rows, 'D', 'M', 'sum')), SUM, 'somme : valeur, cumul, cumul de l\'année, an dernier');
  eq(compact(D.timeSeriesMeasures(rows, 'D', 'M', 'weird')), SUM, 'un agrégat inconnu est lu comme une somme');
  eq(compact(D.timeSeriesMeasures(rows, 'D', 'M')), SUM, 'sans agrégat : une somme');

  // ---- Moyenne : divisée par le NOMBRE DE LIGNES du mois, comme la requête d'avant (SUM / COUNT des lignes datées) ------------------------
  // 2024-01 : 15 / 2 = 7,5 ; 2024-03 : 7 ; 2025-01 : 20 ; 2025-02 : 0 / 1 = 0 ; 2025-03 : 4 / 2 = 2 (la ligne 'abc' compte) ; 2026-02 : 3.
  eq(compact(D.timeSeriesMeasures(rows, 'D', 'M', 'avg')), [
    ['2024-01', 7.5, 7.5, 7.5, null], ['2024-03', 7, 14.5, 14.5, null], ['2025-01', 20, 34.5, 20, 7.5],
    ['2025-02', 0, 34.5, 20, null], ['2025-03', 2, 36.5, 22, 7], ['2026-02', 3, 39.5, 3, 0]
  ], 'moyenne : somme du mois / lignes du mois');

  // ---- Comptage : les lignes du mois, vides et texte compris ------------------------------------------------------------------------------
  eq(compact(D.timeSeriesMeasures(rows, 'D', 'M', 'count')), [
    ['2024-01', 2, 2, 2, null], ['2024-03', 1, 3, 3, null], ['2025-01', 1, 4, 1, 2],
    ['2025-02', 1, 5, 2, null], ['2025-03', 2, 7, 4, 1], ['2026-02', 1, 8, 1, 1]
  ], 'comptage : nombre de lignes datées du mois');

  // ---- Minimum et maximum : seuls les vrais nombres comptent ; un mois sans nombre vaut 0 ET son « an dernier » est null ------------------
  eq(compact(D.timeSeriesMeasures(rows, 'D', 'M', 'min')), [
    ['2024-01', 5, 5, 5, null], ['2024-03', 7, 12, 12, null], ['2025-01', 20, 32, 20, 5],
    ['2025-02', 0, 32, 20, null], ['2025-03', 4, 36, 24, 7], ['2026-02', 3, 39, 3, null] // février 2025 sans nombre : l'an dernier est null, pas 0
  ], 'minimum');
  eq(compact(D.timeSeriesMeasures(rows, 'D', 'M', 'max')), [
    ['2024-01', 10, 10, 10, null], ['2024-03', 7, 17, 17, null], ['2025-01', 20, 37, 20, 10],
    ['2025-02', 0, 37, 20, null], ['2025-03', 4, 41, 24, 7], ['2026-02', 3, 44, 3, null]
  ], 'maximum');

  // ---- Valeurs sales : booléen, texte, espaces, BigInt, nombre écrit en texte, non fini ----------------------------------------------------
  // 2024-05 : ' ' ignoré, 8 compté, true ignoré, null ignoré, 'x' ignoré, Infinity ignoré, 2n compté (BigInt), '1,5' ignoré, '3' compté (texte numérique) => nombres 8, 2, 3.
  const dirty = [{ D: '2024-05-01', M: ' ' }, { D: '2024-05-02', M: 8 }, { D: '2024-05-03', M: true }, { D: '2024-05-04', M: null }, { D: '2024-05-05', M: 'x' },
    { D: '2024-05-06', M: Infinity }, { D: '2024-05-07', M: 2n }, { D: '2024-05-08', M: '1,5' }, { D: '2024-05-09', M: '3' }];
  const one = (agg) => compact(D.timeSeriesMeasures(dirty, 'D', 'M', agg))[0];
  eq(one('sum'), ['2024-05', 13, 13, 13, null], 'somme : 8 + 2 + 3');
  eq(one('min'), ['2024-05', 2, 2, 2, null], 'minimum : ni espaces, ni booléen, ni texte, ni infini');
  eq(one('max'), ['2024-05', 8, 8, 8, null], 'maximum');
  eq(one('count'), ['2024-05', 9, 9, 9, null], 'comptage : les neuf lignes');
  eq(one('avg'), ['2024-05', 13 / 9, 13 / 9, 13 / 9, null], 'moyenne : 13 / 9 lignes');

  // ---- Dates-heures ISO : une colonne de TEXTE 'AAAA-MM-JJ HH:MM:SS' est lue à son jour (rejoué sur l'ancien moteur DuckDB, 23/12/2026) -----------------
  // Lues : espace ou T, avec ou sans secondes, avec ou sans fraction. Ignorées (comme l'ancienne requête, et comme tout le reste du widget) : fuseau (Z, +02:00),
  // JJ/MM/AAAA, AAAA/MM/JJ, AAAA-M-J, heure impossible, date impossible, espace de fin, « T » sans heure.
  const stamps = [
    { D: '2024-06-05 10:30:00', M: 1 }, { D: '2024-06-20T23:59:59', M: 2 }, { D: '2024-07-03T10:30', M: 4 }, { D: '2024-07-04 10:30:00.123', M: 8 },
    { D: '2024-06-05T10:30:00Z', M: 100 }, { D: '2024-06-05T10:30:00+02:00', M: 100 }, { D: '05/06/2024', M: 100 }, { D: '2024/06/05', M: 100 },
    { D: '2024-6-5', M: 100 }, { D: '2024-06-05T25:00:00', M: 100 }, { D: '2024-06-05 10:60:00', M: 100 }, { D: '2024-13-45 10:00:00', M: 100 },
    { D: '2024-06-05 ', M: 100 }, { D: '2024-06-05T', M: 100 }
  ];
  eq(compact(D.timeSeriesMeasures(stamps, 'D', 'M', 'sum')), [['2024-06', 3, 3, 3, null], ['2024-07', 12, 15, 15, null]], 'dates-heures ISO lues à leur jour, le reste ignoré');
  eq(compact(D.timeSeriesMeasures(stamps.slice(0, 4), 'D', 'M', 'count')), [['2024-06', 2, 2, 2, null], ['2024-07', 2, 4, 4, null]], 'comptage des dates-heures');

  // ---- Limites ------------------------------------------------------------------------------------------------------------------------
  eq(D.timeSeriesMeasures([], 'D', 'M', 'sum'), [], 'aucune ligne : aucune période');
  eq(D.timeSeriesMeasures(null, 'D', 'M', 'sum'), [], 'lignes absentes : aucune période');
  eq(D.timeSeriesMeasures([{ D: 'bad', M: 1 }, { D: null, M: 2 }], 'D', 'M', 'sum'), [], 'aucune date valide : aucune période');
  assert.throws(() => D.timeSeriesMeasures(rows, '', 'M', 'sum'), /dates invalide/, 'colonne de dates vide refusée'); checks.tick();
  assert.throws(() => D.timeSeriesMeasures(rows, 'D', 5, 'sum'), /mesure invalide/, 'colonne de mesure non texte refusée'); checks.tick();
  assert.throws(() => D.timeSeriesMeasures(rows, null, 'M', 'sum'), /dates invalide/, 'colonne de dates absente refusée'); checks.tick();
  // Une colonne de mesure qui n'existe pas dans les lignes : tout est « sans nombre », la somme vaut 0 (comme avant), jamais une exception.
  eq(compact(D.timeSeriesMeasures([{ D: '2024-01-01' }], 'D', 'Absente', 'sum')), [['2024-01', 0, 0, 0, null]], 'mesure absente des lignes');
  // Fin d'année : le cumul de l'année repart de zéro au 1er janvier, le cumul total continue ; l'an dernier est le MÊME mois, jamais le mois précédent.
  const yearEnd = [{ D: '2024-12-31', M: 5 }, { D: '2025-01-01', M: 7 }, { D: '2025-12-31', M: 11 }];
  eq(compact(D.timeSeriesMeasures(yearEnd, 'D', 'M', 'sum')), [
    ['2024-12', 5, 5, 5, null], ['2025-01', 7, 12, 7, null], ['2025-12', 11, 23, 18, 5]
  ], 'passage d\'une année à l\'autre');
  // Une période est « AAAA-MM-01 » (le widget en tire son libellé AAAA-MM).
  same(D.timeSeriesMeasures(yearEnd, 'D', 'M', 'sum')[1].period, '2025-01-01', 'période = le 1er du mois');
  // La suite : ce que la tuile en fait (catégories et séries) n'a pas changé.
  const yoy = D.measureSeriesForTile('yoy', D.timeSeriesMeasures(rows, 'D', 'M', 'sum'));
  eq(yoy.categories, ['2024-01', '2024-03', '2025-01', '2025-02', '2025-03', '2026-02'], 'catégories d\'une tuile « N-1 »');
  eq(yoy.series[1].data, [null, null, 15, null, 7, 0], 'série N-1 : null conservé, 0 véritable conservé');
  // Volume : 120 000 lignes sur dix ans, en une passe (pas de moteur à charger).
  const big = [];
  for (let i = 0; i < 120000; i++) big.push({ D: `${2015 + (i % 10)}-${String(1 + (Math.floor(i / 10) % 12)).padStart(2, '0')}-${String(1 + (i % 28)).padStart(2, '0')}`, M: i % 7 });
  const t0 = Date.now();
  const series = D.timeSeriesMeasures(big, 'D', 'M', 'sum');
  ok(Date.now() - t0 < 2000, '120 000 lignes en moins de deux secondes');
  same(series.length, 120, 'dix ans de douze mois');
  same(series[series.length - 1].cumulative, big.reduce((s, r) => s + r.M, 0), 'le dernier cumul est le total');
}

// ---- Le vrai fichier ----------------------------------------------------------------------------------------------------------------------------
checksOn(data);
const base = checks.count;

// ---- Versions FAUTIVES de js/data-tiles.js : chacune doit être vue par les mêmes vérifications -----------------------------------------------------
const mutants = [
  ['moyenne = somme', "if (aggFn === 'avg') return m.sum / m.count;", "if (aggFn === 'avg') return m.sum;"],
  ['comptage = somme', "if (aggFn === 'count') return m.count;", "if (aggFn === 'count') return m.sum;"],
  ['minimum = maximum', "if (aggFn === 'min') return m.lo;", "if (aggFn === 'min') return m.hi;"],
  ['maximum = minimum', "if (aggFn === 'max') return m.hi;", "if (aggFn === 'max') return m.lo;"],
  ['mois sans nombre : minimum 0 jusque dans « l\'an dernier »', "if (aggFn === 'min') return m.lo; // null : aucun nombre ce mois-là", "if (aggFn === 'min') return m.lo === null ? 0 : m.lo;"],
  ['agrégat inconnu = rien', 'const valueOf = (m) => {', "const valueOf = (m) => { if (aggFn !== 'avg' && aggFn !== 'count' && aggFn !== 'min' && aggFn !== 'max' && aggFn !== 'sum') return 0;"],
  ['le comptage ne prend que les lignes à nombre', 'm.count += 1;', 'm.count += n === null ? 0 : 1;'],
  ['cumul de l\'année jamais remis à zéro', 'if (m.year !== ytdYear) { ytdYear = m.year; ytd = 0; }', ''],
  ['cumul total remplacé par la valeur', 'cumulative += value === null ? 0 : value;', 'cumulative = value === null ? 0 : value;'],
  ['l\'an dernier cherché par rang', "const prev = raw.has(before) ? raw.get(before) : null;", "const at = periods.indexOf(period); const prev = at >= 1 ? raw.get(periods[at - 1]) : null;"],
  ['l\'an dernier : le mois précédent de la même année', "const before = `${String(m.year - 1).padStart(4, '0')}-${m.month}-01`;", "const before = `${String(m.year).padStart(4, '0')}-${m.month}-01`;"],
  ['périodes dans l\'ordre d\'arrivée', 'const periods = Array.from(months.keys()).sort();', 'const periods = Array.from(months.keys());'],
  ['dates non valides gardées', 'return m && parseDateValue(m[1]) !== null ? m[1] : null;', "return typeof value === 'string' ? value.slice(0, 10) : null;"],
  ['dates-heures ISO non lues', 'const m = ISO_DATE_TIME.exec(value);', 'const m = /^(\\d{4}-\\d{2}-\\d{2})$/.exec(value);'],
  ['fuseau lu', '(?:\\.\\d+)?)?)?$/', '(?:\\.\\d+)?)?)?(?:Z|[+-]\\d{2}:\\d{2})?$/'],
  ['heure non bornée', '(?:[01]\\d|2[0-3]):[0-5]\\d', '\\d{2}:\\d{2}'],
  ['date impossible gardée dans une date-heure', 'return m && parseDateValue(m[1]) !== null ? m[1] : null;', 'return m ? m[1] : null;'],
  ['espaces comptés comme 0', "(typeof raw === 'string' && !raw.trim()) ? null :", ''],
  ['BigInt et texte numérique ignorés', "finiteOrNull(typeof raw === 'bigint' ? Number(raw) : raw)", "finiteOrNull(typeof raw === 'number' ? raw : null)"],
  ['colonne de dates non vérifiée', "if (typeof dateCol !== 'string' || !dateCol) throw new Error(", 'if (false) throw new Error('],
  ['colonne de mesure non vérifiée', "if (typeof measureCol !== 'string' || !measureCol) throw new Error(", 'if (false) throw new Error(']
];
const seen = runMutants('data-tiles.js', mutants, (D) => checksOn(D), (transform) => {
  // `js/data.js` charge ses fichiers frères : on charge `data.js` avec UNE version fautive de `data-tiles.js` (voir `loadWithReplaced`).
  return require('./lib/shared.js').loadWithReplaced('data.js', 'data-tiles.js', transform);
});
same(seen, mutants.length, 'toutes les versions fautives du calcul sont vues');

// ---- Le retrait de DuckDB : rien n'en est resté ---------------------------------------------------------------------------------------------------
for (const gone of ['js/duckdb-engine.js', 'js/vendor/duckdb', 'js/vendor/apache-arrow', 'js/vendor/flatbuffers', 'js/vendor/tslib']) {
  ok(!fs.existsSync(path.join(ROOT, gone)), `${gone} n'existe plus`);
}
const index = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const harness = fs.readFileSync(path.join(ROOT, 'dev-tests', 'harness.html'), 'utf8');
for (const [name, html] of [['index.html', index], ['harness.html', harness]]) {
  ok(!/importmap/.test(html.replace(/<!--[\s\S]*?-->/g, '')), `${name} : plus d'importmap`);
  ok(!/duckdb|apache-arrow|flatbuffers|tslib/i.test(html.replace(/<!--[\s\S]*?-->/g, '')), `${name} : plus aucune référence au moteur (hors commentaires)`);
}
const csp = (index.match(/Content-Security-Policy" content="([^"]+)"/) || [])[1] || '';
ok(csp && !/wasm-unsafe-eval/.test(csp) && !/sha256-/.test(csp), "la politique n'autorise plus ni WebAssembly à part, ni script en ligne par empreinte");
ok(/worker-src 'self' blob:/.test(csp), "worker-src garde 'self' blob: (l'extension pdf.js de GFS peut lancer un Worker, non mesuré sans)");
for (const file of fs.readdirSync(path.join(ROOT, 'js')).filter((n) => n.endsWith('.js'))) {
  const code = codeOf(readJs(file));
  ok(!/duckdb(Engine|-engine)|loadRowsAsTempTable|arrowTableToObjects|setDuckDbThreshold|useDuckDb|VENDOR_BASE_URL/i.test(code), `js/${file} : plus aucun appel au moteur dans le code`);
}
const modules = readJs('modules.js');
ok(!/duckdb/i.test(codeOf(modules)), "js/modules.js ne connaît plus le module 'duckdb'");
// Les deux appelants des mesures temporelles passent par le calcul pur (jamais un moteur) : l'écran et l'export Excel.
ok(/GristBI\.data\.timeSeriesMeasures\(rows, tile\.dateColumn, tile\.measure, tile\.aggFn\)/.test(readJs('charts-extra.js')), "l'écran lit GristBI.data.timeSeriesMeasures");
ok(/GristBI\.data\.timeSeriesMeasures\(rows, tile\.dateColumn, tile\.measure, tile\.aggFn\)/.test(readJs('export.js')), "l'export Excel lit GristBI.data.timeSeriesMeasures");
ok(!/showLoading\(/.test(codeOf(readJs('charts-extra.js') + readJs('charts-cards.js'))), 'plus aucun masque « Calcul… » posé par un rendu');

console.log(`OK test-time-series : ${checks.count} vérifications, ${seen} versions fautives vues sur ${mutants.length}.`);
void base;
