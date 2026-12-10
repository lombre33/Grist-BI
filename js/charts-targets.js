/*
 * Rendu des objectifs sur les graphiques (lot 2 de « Objectifs et cibles ») : un trait d'objectif PAR CATÉGORIE (colonne d'objectifs de la
 * ligne de repère) et des barres colorées selon leur niveau d'objectif. Voir js/charts.js. Le calcul (quel objectif, quel niveau) est pur
 * et vit dans js/data-cards.js (`targetMarkRows`) ; ce fichier ne fait que le dessiner.
 */
(function (global) {
  const GristBI = global.GristBI || (global.GristBI = {});
  const parts = GristBI.chartParts;
  const { refLineKind, targetAggOf, targetMarkRows, targetColorOn, escapeHtml } = GristBI.data;
  const { t } = GristBI.i18n;
  const { chartTheme, computeGroupBy, cssVar } = parts;

  // La colonne d'objectifs agrégée PAR catégorie (même agrégation qu'une carte KPI : `tile.targetAgg`, sinon celle de la mesure), à
  // calculer avec les autres groupes du rendu : `null` quand la tuile n'a pas de colonne d'objectifs à tracer.
  function computeTargetGroups(rows, dimension, tile) {
    return refLineKind(tile) === 'column' ? computeGroupBy(rows, dimension, tile.targetColumn, targetAggOf(tile)) : Promise.resolve(null);
  }

  // Couleur d'un niveau d'objectif : les jetons d'état de la page (jamais la palette du graphique, qui ne dit pas « bien / pas bien »).
  function levelColor(level) {
    if (level === 'good') return cssVar('--good', '#0ca30c');
    if (level === 'warn') return cssVar('--caution', '#e8a200');
    return cssVar('--critical', '#d03b3b');
  }

  // Pose sur `option` (barres ou courbe déjà construites, une ou plusieurs séries) les objectifs de la tuile : un trait par catégorie et,
  // sur des barres à série unique, la couleur de leur niveau. Sans objectif à tracer, `option` reste telle quelle. Les valeurs, l'ordre
  // et l'estompage des catégories non retenues par un filtre sont ceux déjà posés par le rendu : on les lit, on ne les recalcule pas.
  function addTargetMarks(option, tile, targetGroups, f) {
    if (!option || !Array.isArray(option.series) || !option.series.length) return;
    const horizontal = tile.type === 'bar' && !!tile.horizontal;
    const axis = option[horizontal ? 'yAxis' : 'xAxis'];
    const categories = axis && !Array.isArray(axis) && Array.isArray(axis.data) ? axis.data : null;
    if (!categories) return;
    const base = option.series[0];
    const single = option.series.length === 1;
    const colorOn = targetColorOn(tile);
    const drawn = refLineKind(tile) === 'column';
    const values = single && Array.isArray(base.data) ? base.data.map((d) => (d && typeof d === 'object' ? d.value : d)) : null;
    const rows = targetMarkRows(tile, categories, values, targetGroups);
    if (!rows) return;
    const th = chartTheme();
    const name = t('chart.refLine.value');

    if (colorOn && single && Array.isArray(base.data)) {
      // Couleur de chaque barre = son niveau ; une barre sans objectif exploitable garde la couleur de la série. L'opacité d'une
      // catégorie estompée par un filtre est gardée.
      base.data = base.data.map((d, i) => {
        const level = rows[i] && rows[i].level;
        if (!level) return d;
        const item = d && typeof d === 'object' ? d : { value: d };
        return { ...item, itemStyle: { ...item.itemStyle, color: levelColor(level) } };
      });
    }

    if (drawn) {
      const dimmed = (i) => {
        const d = base.data && base.data[i];
        return !!(d && typeof d === 'object' && d.itemStyle && d.itemStyle.opacity != null && d.itemStyle.opacity < 1);
      };
      if (tile.type === 'line') {
        // Courbe : l'objectif est un escalier pointillé (un palier par catégorie, un trou là où il manque), série à part dans la légende.
        option.series.push({
          type: 'line',
          name,
          step: 'middle',
          symbol: 'none',
          silent: true,
          z: 2,
          lineStyle: { color: th.text, type: 'dashed', width: 1.5 },
          itemStyle: { color: th.text },
          data: rows.map((r, i) => ({ value: r.target, itemStyle: dimmed(i) ? { opacity: 0.3 } : undefined }))
        });
      } else {
        // Barres : un petit trait en travers de chaque barre, à la valeur de l'objectif (vertical sur des barres horizontales). Série
        // `custom` : sa position suit l'axe des valeurs (qu'elle élargit au besoin) et la largeur d'une catégorie. Hors de l'infobulle
        // d'axe (`tooltip.show: false`) : l'infobulle ci-dessous dit l'objectif.
        option.series.push({
          type: 'custom',
          name,
          silent: true,
          z: 5,
          tooltip: { show: false },
          itemStyle: { color: th.text },
          encode: horizontal ? { x: 1, y: 0 } : { x: 0, y: 1 },
          data: rows.map((r, i) => (r.target == null ? null : [i, r.target, dimmed(i) ? 0.3 : 1])).filter((d) => d !== null),
          renderItem: (params, api) => {
            const index = api.value(0);
            const at = api.coord(horizontal ? [api.value(1), index] : [index, api.value(1)]);
            const band = api.size(horizontal ? [0, 1] : [1, 0])[horizontal ? 1 : 0] * 0.82;
            const shape = horizontal
              ? { x1: at[0], y1: at[1] - band / 2, x2: at[0], y2: at[1] + band / 2 }
              : { x1: at[0] - band / 2, y1: at[1], x2: at[0] + band / 2, y2: at[1] };
            return { type: 'line', shape, style: { stroke: th.text, lineWidth: 3, opacity: api.value(2) } };
          }
        });
      }
      // Une série unique n'a pas de légende : « Objectif » en a une minimale (en haut à droite), dont la place est prise sur la grille.
      if (single) {
        option.legend = { top: 0, right: 0, data: [name], itemWidth: 14, itemHeight: 3 };
        const grid = option.grid && !Array.isArray(option.grid) ? option.grid : {};
        option.grid = { ...grid, top: Math.max(Number(grid.top) || 0, 32) };
      }
    }

    // Infobulle des barres : la valeur, l'objectif et le pourcentage atteint, en toutes lettres (la couleur ne dit jamais seule le niveau).
    // Courbe : l'escalier d'objectif est une série de l'infobulle d'axe, elle le dit déjà.
    if (tile.type === 'bar' && (drawn || colorOn)) {
      const actual = t('chart.target.actual');
      option.tooltip = {
        ...option.tooltip,
        formatter: (params) => {
          const list = (Array.isArray(params) ? params : [params]).filter((p) => p.seriesType === 'bar');
          if (!list.length) return '';
          const i = list[0].dataIndex;
          const head = escapeHtml(String(list[0].axisValueLabel != null ? list[0].axisValueLabel : list[0].name));
          const body = list.map((p) => {
            const label = single ? actual : escapeHtml(String(p.seriesName));
            return `${p.marker}${label} : ${f.format(Number(p.value))}`;
          });
          const row = rows[i];
          if (row && row.target != null) {
            body.push(`${escapeHtml(name)} : ${f.format(row.target)}`);
            if (single && row.pct != null) body.push(escapeHtml(t('chart.kpi.goalPct', { pct: f.percent(row.pct) })));
          }
          return `${head}<br/>${body.join('<br/>')}`;
        }
      };
    }
  }

  Object.assign(parts, { addTargetMarks, computeTargetGroups });
})(window);
