/*
 * Un faux ECharts pour les essais du module graphique (js/graphique/, copie de travail de la consigne GFS 045 ; kit/js/graphique/ avant) : il note ce qu'on lui demande (init, setOption, dispose, toiles) et ne dessine rien. Partagé par
 * dev-tests/test-graphique-dessin.js (premier lot) et dev-tests/test-graphique-formes.js (les formes ajoutées ensuite).
 */
'use strict';

function fauxElement() {
  return { canvases: [{ width: 640, height: 400 }, { width: 640, height: 400 }], querySelectorAll(sel) { return sel === 'canvas' ? this.canvases : []; } };
}
function fauxEcharts(options = {}) {
  const journal = { inits: [], instances: [], rendus: [], mesures: [] };
  const echarts = {
    journal,
    // La mesure d'un texte (echarts.format.getTextRect) : `largeurDuSigne` fois la taille de la police par signe (0,5 par défaut), ou une panne (`mesureEchoue`), ou un résultat qui n'est pas un nombre (`mesureFausse`).
    format: {
      getTextRect(texte, police) {
        journal.mesures.push([texte, police]);
        if (options.mesureEchoue) throw new Error('mesure refusée');
        if (options.mesureFausse) return { width: NaN };
        return { width: String(texte).length * (parseFloat(police) || 12) * (options.largeurDuSigne === undefined ? 0.5 : options.largeurDuSigne) };
      },
    },
    init(element, theme, opts) {
      if (options.initEchoue) throw new Error('init refusé');
      if (element.instance) throw new Error('instance déjà initialisée sur cet élément');
      const i = {
        element, opts, option: null, options: [], disposes: 0, clears: 0, resizes: 0, handlers: {}, largeur: (opts && opts.width) || 500, hauteur: (opts && opts.height) || 300,
        setOption(o, sans) { if (options.setOptionEchoue) throw new Error('setOption refusé'); this.option = o; this.options.push([o, sans]); },
        clear() { this.clears += 1; this.option = null; },
        dispose() { this.disposes += 1; element.instance = null; },
        on(nom, f) { this.handlers[nom] = f; },
        off(nom) { delete this.handlers[nom]; },
        resize() { this.resizes += 1; },
        getWidth() { return this.largeur; },
        getHeight() { return this.hauteur; },
        getDataURL(o) { this.dernierGetDataURL = o; return 'data:image/png;base64,ECRAN'; },
        renderToCanvas(o) { const toile = { width: 100, height: 100, options: o, toDataURL: (type) => `data:${type};base64,TOILE` }; journal.rendus.push(toile); return toile; },
      };
      element.instance = i;
      journal.inits.push(i);
      journal.instances.push(i);
      return i;
    },
  };
  return echarts;
}

module.exports = { fauxElement, fauxEcharts };
