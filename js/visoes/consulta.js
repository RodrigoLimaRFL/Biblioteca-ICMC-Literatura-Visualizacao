// Consulta dinâmica: busca e faixas (páginas, nota mínima, popularidade mínima) que mudam o filtro geral
// enquanto são arrastadas. Reflete mudanças externas (Limpar filtros, "×" dos chips).
(function () {
  const ORIGEM = 'consulta';
  const PAGINAS_TOPO = 1200;          // topo do slider; nesse valor o limite superior é "sem limite"
  const PAGINAS_PASSO = 20;
  const BIN_PAGINAS = 40;
  const ALTURA_HIST = 40, LARGURA_HIST = 260;
  const LIMIARES_AVAL = [0, 1, 10, 100, 1000, 10000];   // índice 0 = desligado
  const ATRASO_BUSCA = 150;
  const FOLGA_ALCA = 6;               // metade da largura da alça: o histograma é recuado para alinhar com a trilha

  const ESTILO = `<style>
    #v-consulta .ctl { margin-top: 8px; }
    #v-consulta .ctl-topo { display: flex; justify-content: space-between; align-items: baseline; gap: 6px; }
    #v-consulta .ctl-topo label { font-weight: 600; font-size: 12px; }
    #v-consulta .ctl-valor { font-size: 12px; font-variant-numeric: tabular-nums; }
    #v-consulta input[type=search] { width: 100%; font: inherit; padding: 4px 6px; border: 1px solid var(--borda); border-radius: 4px; }
    #v-consulta input[type=range] { width: 100%; margin: 2px 0 0; }
    #v-consulta .hist-caixa { margin: 0 ${FOLGA_ALCA}px; }
    #v-consulta .duplo { position: relative; height: 18px; }
    #v-consulta .duplo::before { content: ''; position: absolute; left: ${FOLGA_ALCA}px; right: ${FOLGA_ALCA}px; top: 8px; height: 2px;
      background: linear-gradient(to right, var(--borda) var(--a, 0%), #4a6f94 var(--a, 0%) var(--b, 100%), var(--borda) var(--b, 100%)); }
    #v-consulta .duplo input { position: absolute; left: 0; top: 0; width: 100%; height: 18px; margin: 0; background: none;
      -webkit-appearance: none; appearance: none; pointer-events: none; }
    #v-consulta .duplo input::-webkit-slider-runnable-track { background: none; height: 18px; }
    #v-consulta .duplo input::-moz-range-track { background: none; height: 18px; }
    #v-consulta .duplo input::-webkit-slider-thumb { -webkit-appearance: none; pointer-events: auto; cursor: pointer; width: ${2 * FOLGA_ALCA}px; height: ${2 * FOLGA_ALCA}px;
      margin-top: 3px; border-radius: 50%; background: #4a6f94; border: 2px solid #fff; box-shadow: 0 0 0 1px #4a6f94; }
    #v-consulta .duplo input::-moz-range-thumb { pointer-events: auto; cursor: pointer; width: ${2 * FOLGA_ALCA - 4}px; height: ${2 * FOLGA_ALCA - 4}px;
      border-radius: 50%; background: #4a6f94; border: 2px solid #fff; box-shadow: 0 0 0 1px #4a6f94; }
    #v-consulta .nota-visao { margin: 1px 0 0; }
    #v-consulta svg.hist { display: block; width: 100%; height: ${ALTURA_HIST}px; }
  </style>`;

  // ---- utilidades ----
  const arredonda1 = v => Math.round(v * 10) / 10;
  const virgula = v => v.toFixed(1).replace('.', ',');

  // junta várias chamadas na mesma animação (throttle leve para sliders)
  function porQuadro(f) {
    let pendente = false;
    return () => {
      if (pendente) return;
      pendente = true;
      requestAnimationFrame(() => { pendente = false; f(); });
    };
  }

  function atrasar(f, ms) {
    let t;
    return () => { clearTimeout(t); t = setTimeout(f, ms); };
  }

  const contar = attr => Estado.obras.filter(o => o[attr] !== null).length;

  // ---- construção do DOM ----
  // Cria o bloco de um controle (rótulo, valor atual) e devolve o bloco, o valor e um criador de nota de rodapé.
  function criarBloco(raiz, idRotulo, rotulo) {
    const bloco = raiz.append('div').attr('class', 'ctl');
    const topo = bloco.append('div').attr('class', 'ctl-topo');
    topo.append('label').attr('for', idRotulo).text(rotulo);
    const valor = topo.append('output').attr('class', 'ctl-valor').attr('for', idRotulo);
    return { bloco, valor, nota: texto => bloco.append('div').attr('class', 'nota-visao').text(texto) };
  }

  function criarRange(pai, id, rotulo, { min, max, step }, inicial) {
    return pai.append('input').attr('type', 'range').attr('id', id).attr('aria-label', rotulo)
      .attr('min', min).attr('max', max).attr('step', step).property('value', inicial);
  }

  // ---- controles: cada um devolve { sincronizar(origem) }, que só escreve nos controles (nunca no Estado) ----
  function montarBusca(raiz) {
    const { bloco, valor } = criarBloco(raiz, 'consulta-busca', 'Busca por título ou autor');
    valor.remove();
    const entrada = bloco.append('input').attr('type', 'search').attr('id', 'consulta-busca')
      .attr('placeholder', 'ex.: Machado, dragão').attr('autocomplete', 'off');
    entrada.on('input', atrasar(() => Estado.definir('busca', entrada.property('value'), ORIGEM), ATRASO_BUSCA));
    return {
      // o que o usuário digita não é sobrescrito pelo texto normalizado do Estado
      sincronizar(origem) {
        if (origem !== ORIGEM) entrada.property('value', Estado.buscaDigitada);
      },
    };
  }

  function montarPaginas(raiz) {
    const { bloco, valor, nota } = criarBloco(raiz, 'consulta-pag-min', 'Páginas');
    const svg = bloco.append('div').attr('class', 'hist-caixa').append('svg').attr('class', 'hist').attr('viewBox', `0 0 ${LARGURA_HIST} ${ALTURA_HIST}`)
      .attr('preserveAspectRatio', 'none').attr('role', 'img').attr('aria-label', 'Distribuição do número de páginas');
    const duplo = bloco.append('div').attr('class', 'duplo');
    const cfg = { min: 0, max: PAGINAS_TOPO, step: PAGINAS_PASSO };
    const iMin = criarRange(duplo, 'consulta-pag-min', 'Páginas: mínimo', cfg, 0);
    const iMax = criarRange(duplo, 'consulta-pag-max', 'Páginas: máximo', cfg, PAGINAS_TOPO);
    nota(`${UI.num(contar('paginas'))} obras têm páginas; as demais saem ao ligar a faixa. Topo = ${PAGINAS_TOPO}+.`);

    const lerFaixa = () => [+iMin.property('value'), +iMax.property('value')];

    function mostrarValor() {
      const [a, b] = lerFaixa();
      duplo.style('--a', `${100 * a / PAGINAS_TOPO}%`).style('--b', `${100 * b / PAGINAS_TOPO}%`);
      valor.text(`${a}–${b === PAGINAS_TOPO ? PAGINAS_TOPO + '+' : b}`);
    }

    const N_BINS = PAGINAS_TOPO / BIN_PAGINAS;
    const histograma = obras => {
      const cont = new Array(N_BINS).fill(0);
      for (const o of obras) if (o.paginas !== null) cont[Math.min(N_BINS - 1, Math.floor(o.paginas / BIN_PAGINAS))]++;
      return cont;
    };
    let destacadas = null;   // obras destacadas (info.obras) ou null

    function desenharHistograma() {
      const [a, b] = lerFaixa();
      const cont = histograma(Estado.filtradas('paginas'));
      const y = d3.scaleLinear([0, d3.max(cont) || 1], [ALTURA_HIST, 1]);
      const larg = LARGURA_HIST / N_BINS;
      const pos = sel => sel.attr('x', (_, i) => i * larg + 0.5).attr('width', larg - 1)
        .attr('y', c => y(c)).attr('height', c => ALTURA_HIST - y(c));
      svg.selectAll('rect.barra').data(cont).join('rect').attr('class', 'barra').call(pos)
        .attr('fill', (_, i) => {
          const centro = (i + 0.5) * BIN_PAGINAS;
          return centro >= a && (b === PAGINAS_TOPO || centro <= b) ? '#4a6f94' : '#cfcfcb';
        });
      // destaque (mouse sobre obra ou grupo em outra visão): distribuição das obras destacadas, em preto
      const dest = destacadas ? histograma([...destacadas].map(id => Estado.porId.get(id))) : [];
      svg.selectAll('rect.dest').data(dest).join('rect').attr('class', 'dest').call(pos)
        .attr('fill', 'var(--destaque)').attr('display', c => (c ? null : 'none'));
    }

    function aoArrastar(quem) {
      return porQuadro(() => {
        const [a, b] = lerFaixa();
        if (a > b) (quem === 'min' ? iMax : iMin).property('value', quem === 'min' ? a : b);   // alças não se cruzam
        const [min, max] = lerFaixa();
        mostrarValor();
        desenharHistograma();
        const completa = min === 0 && max === PAGINAS_TOPO;
        Estado.definir('paginas', completa ? null : [min, max === PAGINAS_TOPO ? Estado.meta.paginas_max : max], ORIGEM);
      });
    }
    iMin.on('input', aoArrastar('min'));
    iMax.on('input', aoArrastar('max'));

    return {
      destacar(info) {
        destacadas = info ? info.obras : null;
        desenharHistograma();
      },
      sincronizar() {
        const f = Estado.filtros.paginas;
        iMin.property('value', f ? f[0] : 0);
        iMax.property('value', f ? Math.min(f[1], PAGINAS_TOPO) : PAGINAS_TOPO);
        mostrarValor();
        desenharHistograma();
      },
    };
  }

  function montarNota(raiz) {
    const { bloco, valor, nota } = criarBloco(raiz, 'consulta-nota', 'Nota mínima');
    const entrada = criarRange(bloco, 'consulta-nota', 'Nota mínima', { min: 1, max: 5, step: 0.1 }, 1);
    nota(`${UI.num(contar('nota'))} obras têm nota; as demais saem ao ligar o mínimo.`);
    const mostrar = v => valor.text(v <= 1 ? 'sem mínimo' : `≥ ${virgula(v)}`);
    entrada.on('input', porQuadro(() => {
      const v = arredonda1(+entrada.property('value'));
      mostrar(v);
      Estado.definir('notaMin', v <= 1 ? null : v, ORIGEM);
    }));
    return {
      sincronizar() {
        const v = Estado.filtros.notaMin ?? 1;
        entrada.property('value', v);
        mostrar(v);
      },
    };
  }

  function montarPopularidade(raiz) {
    const { bloco, valor, nota } = criarBloco(raiz, 'consulta-aval', 'Popularidade mínima');
    const entrada = criarRange(bloco, 'consulta-aval', 'Popularidade mínima (nº de avaliações)',
      { min: 0, max: LIMIARES_AVAL.length - 1, step: 1 }, 0);
    nota(`${UI.num(contar('n_aval'))} obras têm avaliações; as demais saem ao ligar o mínimo.`);
    const mostrar = i => valor.text(i === 0 ? 'sem mínimo' : `≥ ${UI.num(LIMIARES_AVAL[i])} aval.`);
    entrada.on('input', porQuadro(() => {
      const i = +entrada.property('value');
      mostrar(i);
      Estado.definir('avalMin', i === 0 ? null : LIMIARES_AVAL[i], ORIGEM);
    }));
    return {
      sincronizar() {
        const v = Estado.filtros.avalMin;
        const i = v === null ? 0 : Math.max(0, LIMIARES_AVAL.findIndex(l => l >= v));
        entrada.property('value', i);
        mostrar(i);
      },
    };
  }

  // ---- visão ----
  VISOES.consulta = {
    montar(el) {
      el.insertAdjacentHTML('afterbegin', ESTILO);
      const raiz = d3.select(el);
      raiz.append('h2').text('Consulta dinâmica');
      raiz.append('div').attr('class', 'nota-visao').text('Os controles filtram todas as visões enquanto são ajustados.');

      const controles = [montarBusca(raiz), montarPaginas(raiz), montarNota(raiz), montarPopularidade(raiz)];
      const sincronizar = origem => controles.forEach(c => c.sincronizar(origem));
      sincronizar(null);
      Estado.on('filtro', sincronizar);
      Estado.on('destaque', info => controles.forEach(c => c.destacar?.(info)));   // só escreve nos controles, então não há laço
    },
  };
})();
