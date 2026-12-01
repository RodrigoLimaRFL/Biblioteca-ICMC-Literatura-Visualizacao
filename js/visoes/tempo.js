// Visão "Obras por década da 1ª publicação": área empilhada por gênero principal, com a barra
// "antes de 1800" à parte e seleção de período por brush (filtro cruzado: a visão não se filtra por período).
(function () {
  const MARGEM = { topo: 8, direita: 8, base: 44, esq: 52 };
  const FOLGA = 10;        // espaço entre a barra "antes de 1800" e a área
  const DURACAO = 300;
  const OPACIDADE_FORA = 0.7;
  const MODOS = [{ id: 'abs', rotulo: 'Absoluto' }, { id: 'prop', rotulo: 'Proporção (100%)' }];
  const ANTES = () => Estado.meta.antes_1800;

  let raiz, corpo, nota, svg, brush, rotuloY, camadas, barras, mascara, brushG, destaqueG, eixoX, eixoY, msgVazio;
  let largura, altura, escalaX, escalaY, passo;
  let modo = 'abs', linhas = [], series = [], arrastando = false, sincronizando = false;

  const decadas = () => Estado.meta.decadas;
  const generos = () => Estado.meta.generos;
  const larguraUtil = () => largura - MARGEM.esq - MARGEM.direita;
  const alturaUtil = () => altura - MARGEM.topo - MARGEM.base;

  // ---------- montagem ----------
  function montar(el) {
    raiz = d3.select(el);
    raiz.html('');
    injetarEstilo(el.id);
    cabecalho();
    legenda();
    nota = raiz.append('div').attr('class', 'nota-visao');
    corpo = d3.select(UI.corpo(el));
    Estado.on('filtro', origem => atualizar(origem === 'consulta' ? 0 : DURACAO));
    Estado.on('destaque', marcarDestaque);
    construir();
  }

  function injetarEstilo(id) {
    d3.select(document.head).append('style').text(`
      #${id} .topo { display: flex; align-items: center; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
      #${id} .modos button { font: inherit; font-size: 11px; padding: 1px 8px; border: 1px solid var(--borda); background: var(--painel); cursor: pointer; }
      #${id} .modos button:first-child { border-radius: 4px 0 0 4px; }
      #${id} .modos button:last-child { border-radius: 0 4px 4px 0; margin-left: -1px; }
      #${id} .modos button.ativa { background: var(--texto); color: #fff; border-color: var(--texto); }
      #${id} .legenda { display: flex; flex-wrap: wrap; gap: 2px 10px; font-size: 11px; color: var(--suave); margin-bottom: 2px; }
      #${id} .legenda i { display: inline-block; width: 9px; height: 9px; margin-right: 3px; border: 1px solid rgba(0,0,0,.25); }
      #${id} .brush .selection { fill: rgba(0,0,0,.06); stroke: var(--selecao); stroke-width: 2; }
    `);
  }

  function cabecalho() {
    const topo = raiz.append('div').attr('class', 'topo');
    topo.append('h2').text('Obras por década da 1ª publicação');
    topo.append('div').attr('class', 'modos').selectAll('button').data(MODOS).join('button')
      .attr('type', 'button').text(d => d.rotulo)
      .on('click', (_, d) => { modo = d.id; atualizar(); });
  }

  function legenda() {
    const lg = raiz.append('div').attr('class', 'legenda');
    lg.selectAll('span').data(generos()).join('span')
      .html(gp => `<i style="background:${Estado.cor(gp)}"></i>${UI.esc(gp)}`);
  }

  // Cria o SVG com o tamanho atual (montagem e redimensionar; nunca a cada filtro).
  function construir() {
    corpo.selectAll('*').remove();
    const area = UI.area(corpo.node());
    largura = Math.max(area.largura, 200);
    altura = Math.max(area.altura, 120);
    passo = (larguraUtil() - FOLGA) / decadas().length;
    escalaY = d3.scaleLinear().range([alturaUtil(), 0]);
    svg = corpo.append('svg').attr('width', largura).attr('height', altura).style('display', 'block');
    const g = svg.append('g').attr('transform', `translate(${MARGEM.esq},${MARGEM.topo})`);
    eixoY = g.append('g').attr('class', 'eixo-y');
    rotuloY = g.append('text').attr('transform', `translate(${-MARGEM.esq + 10},${alturaUtil() / 2}) rotate(-90)`)
      .attr('text-anchor', 'middle').attr('font-size', 10).attr('fill', 'var(--suave)');
    camadas = g.append('g').attr('class', 'camadas');
    barras = g.append('g').attr('class', 'barras');
    mascara = g.append('g').attr('class', 'mascara').style('pointer-events', 'none');
    destaqueG = g.append('g').attr('class', 'destaque').style('pointer-events', 'none');
    eixoX = g.append('g').attr('class', 'eixo-x').attr('transform', `translate(0,${alturaUtil()})`);
    brushG = g.append('g').attr('class', 'brush');
    msgVazio = corpo.append('div').attr('class', 'nota-visao')
      .style('position', 'absolute').style('inset', '0').style('display', 'none')
      .style('align-items', 'center').style('justify-content', 'center').text(UI.VAZIO);
    desenharEixoX();
    criarBrush();
    ligarHover();
    atualizar(0);
  }

  // ---------- escalas e dados ----------
  const bordaEsq = i => i * passo + (i > 0 ? FOLGA : 0);
  const bordaDir = i => bordaEsq(i) + passo;
  const centro = i => bordaEsq(i) + passo / 2;
  const indiceDe = d => decadas().indexOf(d);

  // índice do "slot" (0 = antes de 1800) sob um x; `fim` arredonda para a borda direita do slot
  function indiceEm(x, fim) {
    const n = decadas().length;
    if (fim ? x <= passo + FOLGA : x < passo) return 0;
    const v = (x - FOLGA) / passo;
    return Math.max(1, Math.min(n - 1, fim ? Math.ceil(v) - 1 : Math.floor(v)));
  }

  // uma linha por década com a contagem por gênero principal
  function calcularLinhas() {
    const mapa = new Map(decadas().map(d => [d, Object.fromEntries(generos().map(gp => [gp, 0]))]));
    let n = 0;
    for (const o of Estado.filtradas('periodo')) {
      if (o.decada === null) continue;
      mapa.get(o.decada)[o.gp]++;
      n++;
    }
    linhas = decadas().map(d => ({ d, ...mapa.get(d), total: d3.sum(generos(), gp => mapa.get(d)[gp]) }));
    return n;
  }

  function empilhar() {
    const offset = modo === 'prop' ? d3.stackOffsetExpand : d3.stackOffsetNone;
    series = d3.stack().keys(generos()).offset(offset)(linhas);
    const topo = modo === 'prop' ? 1 : Math.max(1, d3.max(linhas, l => l.total));
    escalaY.domain([0, topo]).nice(modo === 'prop' ? 1 : 4);
  }

  // ---------- desenho ----------
  function atualizar(duracao = DURACAO) {
    const n = calcularLinhas();
    empilhar();
    msgVazio.style('display', n ? 'none' : 'flex');
    nota.text(`n = ${UI.num(n)} obras com ano da 1ª publicação · linha preta = obras sob o mouse`);
    raiz.selectAll('.modos button').classed('ativa', d => d.id === modo);
    rotuloY.text(modo === 'prop' ? '% da década' : 'nº de obras');
    const t = d3.transition().duration(duracao);
    desenharEixoY(t);
    desenharArea(t);
    desenharBarra(t);
    sincronizarPeriodo();
    marcarDestaque(Estado.destaqueInfo());
  }

  function desenharEixoY(t) {
    const fmt = modo === 'prop' ? d3.format('.0%') : UI.num;
    eixoY.transition(t).call(d3.axisLeft(escalaY).ticks(4).tickFormat(fmt).tickSize(-larguraUtil()))
      .call(s => s.select('.domain').remove())
      .call(s => s.selectAll('.tick line').attr('stroke', '#e6e6e3'))
      .call(s => s.selectAll('text').attr('font-size', 10).attr('fill', 'var(--suave)'));
  }

  function desenharEixoX() {
    const marcas = decadas().filter(d => d >= 1800 && d % 50 === 0);
    eixoX.selectAll('*').remove();
    const ticks = eixoX.selectAll('g.t').data(marcas).join('g').attr('class', 't')
      .attr('transform', d => `translate(${centro(indiceDe(d))},0)`);
    ticks.append('line').attr('y2', 4).attr('stroke', '#999');
    ticks.append('text').attr('y', 16).attr('text-anchor', 'middle').attr('font-size', 10).attr('fill', 'var(--suave)').text(d => d);
    eixoX.append('line').attr('x2', larguraUtil()).attr('stroke', '#999');
    eixoX.append('line').attr('x1', centro(0)).attr('x2', centro(0)).attr('y2', 4).attr('stroke', '#999');
    eixoX.append('text').attr('x', 0).attr('y', 30).attr('font-size', 10).attr('fill', 'var(--suave)').text('antes de 1800');
  }

  function desenharArea(t) {
    const area = d3.area().curve(d3.curveMonotoneX)
      .x(p => centro(indiceDe(p.data.d))).y0(p => escalaY(p[0])).y1(p => escalaY(p[1]));
    camadas.selectAll('path').data(series, s => s.key).join('path')
      .attr('fill', s => Estado.cor(s.key)).attr('stroke', '#fff').attr('stroke-width', 0.6)
      .transition(t).attr('d', s => area(s.filter(p => p.data.d !== ANTES())));
  }

  function desenharBarra(t) {
    const pre = series.map(s => ({ gp: s.key, p: s[0] }));
    barras.selectAll('rect').data(pre, d => d.gp).join('rect')
      .attr('x', centro(0) - passo / 2).attr('width', passo)
      .attr('fill', d => Estado.cor(d.gp)).attr('stroke', '#fff').attr('stroke-width', 0.6)
      .transition(t).attr('y', d => escalaY(d.p[1])).attr('height', d => Math.max(0, escalaY(d.p[0]) - escalaY(d.p[1])));
  }

  // ---------- período: brush e máscara ----------
  function criarBrush() {
    brush = d3.brushX().extent([[0, 0], [larguraUtil(), alturaUtil()]])
      .on('start', ev => {
        if (!ev.sourceEvent) return;
        arrastando = true;
        UI.dica.esconder();
        Estado.destacar(null);
      })
      .on('end', ev => {
        if (sincronizando || !ev.sourceEvent) return;
        arrastando = false;
        aplicarBrush(ev.selection);
      });
    brushG.call(brush);
  }

  // arredonda a seleção em pixels para décadas inteiras e atualiza o filtro
  function aplicarBrush(sel) {
    if (!sel) {
      if (Estado.filtros.periodo) Estado.definir('periodo', null, 'tempo');
      return;
    }
    const ini = indiceEm(sel[0], false), fim = Math.max(ini, indiceEm(sel[1], true));
    const periodo = [decadas()[ini], decadas()[fim]];
    const atual = Estado.filtros.periodo;
    if (!atual || atual[0] !== periodo[0] || atual[1] !== periodo[1]) Estado.definir('periodo', periodo, 'tempo');
    else sincronizarPeriodo();
  }

  // posiciona brush e máscara conforme Estado.filtros.periodo (inclusive vindo de fora)
  function sincronizarPeriodo() {
    const p = Estado.filtros.periodo;
    const px = p ? [bordaEsq(indiceDe(p[0])), bordaDir(indiceDe(p[1]))] : null;
    sincronizando = true;
    brushG.call(brush.move, px);
    sincronizando = false;
    const lados = px ? [[0, px[0]], [px[1], larguraUtil()]] : [];
    mascara.selectAll('rect').data(lados).join('rect')
      .attr('y', 0).attr('height', alturaUtil()).attr('fill', '#fff').attr('opacity', OPACIDADE_FORA)
      .attr('x', d => d[0]).attr('width', d => Math.max(0, d[1] - d[0]));
  }

  // ---------- hover e destaque ----------
  function ligarHover() {
    brushG.on('mousemove', ev => {
      if (arrastando) return;
      const i = decadaSob(ev);
      if (i === null) return sairDoHover();
      UI.dica.mostrar(dicaDecada(linhas[i]), ev);
      Estado.destacar('decada', decadas()[i]);
    }).on('mouseleave', () => { if (!arrastando) sairDoHover(); });
  }

  function sairDoHover() {
    UI.dica.esconder();
    Estado.destacar(null);
  }

  // índice da década sob o mouse, ou null na folga entre a barra e a área
  function decadaSob(ev) {
    const x = d3.pointer(ev, brushG.node())[0];
    if (x > passo && x < passo + FOLGA) return null;
    return indiceEm(x, false);
  }

  function dicaDecada(l) {
    const itens = generos().filter(gp => l[gp] > 0)
      .map(gp => `<br><span style="color:${Estado.cor(gp)}">■</span> ${UI.esc(gp)}: ${UI.num(l[gp])}`);
    return `<b>${Estado.rotuloDecada(l.d)}</b> · ${UI.num(l.total)} obras${itens.join('')}`;
  }

  // faixa vertical + linha central nas décadas de info.decadas, e linha com as obras destacadas por década
  function marcarDestaque(info) {
    if (!destaqueG) return;
    const lista = info ? [...info.decadas].filter(d => indiceDe(d) >= 0) : [];
    const grupos = destaqueG.selectAll('g.faixa').data(lista, d => d).join(ent => {
      const g = ent.append('g').attr('class', 'faixa');
      g.append('rect').attr('y', 0).attr('width', passo).attr('fill', 'rgba(0,0,0,.08)')
        .attr('stroke', 'var(--destaque)').attr('stroke-width', 1);
      g.append('line').attr('y2', alturaUtil()).attr('stroke', 'var(--destaque)').attr('stroke-width', 1.5);
      return g;
    });
    grupos.attr('transform', d => `translate(${bordaEsq(indiceDe(d))},0)`);
    grupos.select('rect').attr('height', alturaUtil());
    grupos.select('line').attr('x1', passo / 2).attr('x2', passo / 2);
    desenharLinhaDestacadas(info);
  }

  // obras destacadas por década (destaque vindo de gênero, país, obra...), em fração da década no modo 100%
  function desenharLinhaDestacadas(info) {
    const ativo = info && info.tipo !== 'decada' && info.obras.size > 0;
    const cont = new Map(decadas().map(d => [d, 0]));
    if (ativo) for (const id of info.obras) {
      const d = Estado.porId.get(id).decada;
      if (d !== null) cont.set(d, cont.get(d) + 1);
    }
    const valor = l => (modo === 'prop' ? (l.total ? cont.get(l.d) / l.total : 0) : cont.get(l.d));
    const y = l => escalaY(Math.min(valor(l), escalaY.domain()[1]));
    const pontos = linhas.filter(l => l.d !== ANTES());
    const linha = d3.line().curve(d3.curveMonotoneX).x(l => centro(indiceDe(l.d))).y(y);
    const pre = linhas[0];
    const dados = ativo ? [{ d: linha(pontos) }, { d: `M${bordaEsq(0)},${y(pre)}H${bordaDir(0)}` }] : [];
    destaqueG.selectAll('path.destacadas').data(dados).join('path').attr('class', 'destacadas')
      .attr('fill', 'none').attr('stroke', 'var(--destaque)').attr('stroke-width', 2.5)
      .attr('stroke-linecap', 'round').attr('d', d => d.d);
  }

  window.VISOES.tempo = {
    montar,
    redimensionar() { construir(); },
  };
})();
