// Obras: tabela rolável das obras que passam no filtro geral, ordenável pelos cabeçalhos.
(function () {
  const LIMITE = 200;
  const ATRASO_ROLAGEM = 250;

  // colunas: chave de ordenação, rótulo, valor para ordenar e sentido inicial ao clicar
  const COLUNAS = [
    { chave: 'titulo', rotulo: 'Título', valor: o => o.titulo.toLowerCase(), inicial: 'asc', largura: 40 },
    { chave: 'autor', rotulo: 'Autor', valor: o => (o.autor || '').toLowerCase() || null, inicial: 'asc', largura: 26 },
    { chave: 'ano1', rotulo: '1ª publ.', valor: o => o.ano1, inicial: 'asc', num: true, largura: 12 },
    { chave: 'nota', rotulo: 'Nota', valor: o => o.nota, inicial: 'desc', num: true, largura: 10 },
    { chave: 'n_aval', rotulo: 'Aval.', valor: o => o.n_aval, inicial: 'desc', num: true, largura: 12 },
  ];

  const ESTILO = `<style>
    #v-lista .rolagem { overflow: auto; margin-top: 4px; border-top: 1px solid var(--borda); }
    #v-lista table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 11px; }
    #v-lista th { position: sticky; top: 0; background: var(--painel); text-align: left; font-weight: 600; padding: 3px 4px;
      border-bottom: 1px solid var(--borda); cursor: pointer; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; user-select: none; z-index: 1; }
    #v-lista th.num, #v-lista td.num { text-align: right; font-variant-numeric: tabular-nums; }
    #v-lista th:hover { background: #f0efea; }
    #v-lista th .seta { color: var(--suave); font-size: 10px; }
    #v-lista td { padding: 2px 4px; border-bottom: 1px solid #eeeeea; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    #v-lista tr.realce td { background: #fff3c4; }
    #v-lista tr.realce td:first-child { box-shadow: inset 3px 0 0 var(--destaque); }
    #v-lista .cor { display: inline-block; width: 9px; height: 9px; border-radius: 2px; margin-right: 5px; vertical-align: -1px; }
    #v-lista .vazio { padding: 12px 6px; color: var(--suave); }
  </style>`;

  // compara dois valores no sentido pedido; valores nulos ficam sempre no fim
  function comparar(a, b, sentido) {
    if (a === null && b === null) return 0;
    if (a === null) return 1;
    if (b === null) return -1;
    const r = typeof a === 'string' ? a.localeCompare(b, 'pt') : a - b;
    return sentido === 'asc' ? r : -r;
  }

  VISOES.lista = {
    montar(el) {
      el.insertAdjacentHTML('afterbegin', ESTILO);
      const raiz = d3.select(el);
      raiz.append('h2').text('Obras');
      const nota = raiz.append('div').attr('class', 'nota-visao');
      const rolagem = d3.select(UI.corpo(el)).classed('rolagem', true);
      const tabela = rolagem.append('table');
      tabela.append('colgroup').selectAll('col').data(COLUNAS).join('col').attr('style', c => `width:${c.largura}%`);
      const vazio = rolagem.append('div').attr('class', 'vazio').text(UI.VAZIO).style('display', 'none');

      let ordem = { chave: 'n_aval', sentido: 'desc' };
      let destaque = null;       // Set de ids destacados ou null
      let mouseDentro = false;   // evita rolar a lista quando o próprio mouse a controla
      let esperaRolagem;         // só rola depois de o destaque ficar estável

      // ---- cabeçalho ----
      const cabecalho = tabela.append('thead').append('tr').selectAll('th').data(COLUNAS).join('th')
        .attr('class', c => (c.num ? 'num' : null))
        .attr('scope', 'col').attr('tabindex', 0).attr('title', 'ordenar por esta coluna')
        .on('click', (_, c) => ordenarPor(c))
        .on('keydown', (e, c) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ordenarPor(c); } });
      cabecalho.append('span').text(c => c.rotulo);
      cabecalho.append('span').attr('class', 'seta');
      const corpo = tabela.append('tbody');

      function ordenarPor(coluna) {
        ordem = ordem.chave === coluna.chave
          ? { chave: coluna.chave, sentido: ordem.sentido === 'asc' ? 'desc' : 'asc' }
          : { chave: coluna.chave, sentido: coluna.inicial };
        atualizar();
      }

      function marcarOrdem() {
        cabecalho.attr('aria-sort', c => (c.chave === ordem.chave ? (ordem.sentido === 'asc' ? 'ascending' : 'descending') : 'none'));
        cabecalho.select('.seta').text(c => (c.chave === ordem.chave ? (ordem.sentido === 'asc' ? ' ▲' : ' ▼') : ''));
      }

      // ---- linhas ----
      function criarLinha(ent) {
        const tr = ent.append('tr')
          .on('mouseenter', (_, o) => Estado.destacar('obra', o.id))
          .on('mouseleave', () => Estado.destacar(null));
        const titulo = tr.append('td').attr('class', 'titulo');
        titulo.append('span').attr('class', 'cor');
        titulo.append('span').attr('class', 'texto');
        tr.append('td').attr('class', 'autor');
        tr.append('td').attr('class', 'num ano');
        tr.append('td').attr('class', 'num nota');
        tr.append('td').attr('class', 'num aval');
        return tr;
      }

      function preencherLinha(tr) {
        tr.select('.cor').style('background', o => Estado.cor(o.gp));
        tr.select('.texto').text(o => o.titulo);
        tr.select('td.titulo').attr('title', o => `${o.titulo} (${o.gp})`);
        tr.select('td.autor').text(o => o.autor ?? '–').attr('title', o => o.autor);
        tr.select('td.ano').text(o => UI.ano(o.ano1));
        tr.select('td.nota').text(o => UI.nota(o.nota));
        tr.select('td.aval').text(o => (o.n_aval === null ? '–' : UI.num(o.n_aval)));
      }

      function aplicarRealce() {
        corpo.selectAll('tr').classed('realce', o => !!destaque && destaque.has(o.id));
      }

      function atualizar() {
        const col = COLUNAS.find(c => c.chave === ordem.chave);
        const obras = Estado.filtradas().sort((a, b) => comparar(col.valor(a), col.valor(b), ordem.sentido));
        const mostradas = obras.slice(0, LIMITE);
        nota.text(obras.length > LIMITE
          ? `mostrando ${LIMITE} de ${UI.num(obras.length)} obras`
          : `n = ${UI.num(obras.length)} obras`);
        vazio.style('display', obras.length ? 'none' : null);
        tabela.style('display', obras.length ? null : 'none');
        const linhas = corpo.selectAll('tr').data(mostradas, o => o.id)
          .join(criarLinha, atual => atual, sai => sai.remove())
          .order();
        preencherLinha(linhas);
        marcarOrdem();
        aplicarRealce();
      }

      // ---- destaque vindo de outras visões ----
      function rolarAte(id) {
        const linha = corpo.selectAll('tr').filter(o => o.id === id).node();
        if (!linha) return;
        const topoFixo = tabela.select('thead').node().offsetHeight;
        const { scrollTop, clientHeight } = rolagem.node();
        const visivel = linha.offsetTop - topoFixo >= scrollTop && linha.offsetTop + linha.offsetHeight <= scrollTop + clientHeight;
        if (!visivel) rolagem.node().scrollTo({ top: linha.offsetTop - topoFixo - clientHeight / 2, behavior: 'smooth' });
      }

      rolagem.on('mouseenter', () => { mouseDentro = true; }).on('mouseleave', () => { mouseDentro = false; });
      Estado.on('filtro', atualizar);
      Estado.on('destaque', info => {
        destaque = info ? info.obras : null;
        aplicarRealce();
        clearTimeout(esperaRolagem);
        if (info && info.tipo === 'obra' && !mouseDentro) esperaRolagem = setTimeout(() => rolarAte(info.valor), ATRASO_ROLAGEM);
      });

      atualizar();
    },
  };
})();
