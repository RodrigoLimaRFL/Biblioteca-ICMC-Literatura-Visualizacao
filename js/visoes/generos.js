// Visão "Gênero principal": barras horizontais, uma por categoria, com filtro cruzado (clique alterna o gênero).
(function () {
  const MARGEM = { topo: 4, direita: 40, base: 4 };
  const FOLGA_ROTULO = 8;
  const ALTURA_MIN_BARRA = 18;
  const DURACAO = 300;
  const FONTE_ROTULO = 12;

  let raiz, corpo, nota, svg, g, msgVazio, escalaX, escalaY, largura, altura, margemEsq = 100;

  function montar(el) {
    raiz = d3.select(el);
    raiz.html('');
    raiz.append('h2').text('Gênero principal');
    nota = raiz.append('div').attr('class', 'nota-visao');
    corpo = d3.select(UI.corpo(el));
    Estado.on('filtro', origem => atualizar(origem === 'consulta' ? 0 : DURACAO));
    Estado.on('destaque', marcarDestaque);
    construir();
  }

  // largura do rótulo mais comprido, para a margem esquerda não cortar nada
  function medirRotulos() {
    const t = svg.append('text').attr('font-size', FONTE_ROTULO);
    const w = d3.max(Estado.meta.generos, gp => t.text(gp).node().getComputedTextLength());
    t.remove();
    return Math.ceil(w) + FOLGA_ROTULO;
  }

  // cria o SVG com o tamanho atual do container (só na montagem e no redimensionar)
  function construir() {
    corpo.selectAll('*').remove();
    const area = UI.area(corpo.node());
    largura = Math.max(area.largura, 120);
    altura = Math.max(area.altura, Estado.meta.generos.length * ALTURA_MIN_BARRA);
    svg = corpo.append('svg').attr('width', largura).attr('height', altura).style('display', 'block');
    margemEsq = medirRotulos();
    g = svg.append('g').attr('transform', `translate(${margemEsq},${MARGEM.topo})`);
    msgVazio = corpo.append('div').attr('class', 'nota-visao').text(UI.VAZIO)
      .style('position', 'absolute').style('inset', '0').style('display', 'none')
      .style('align-items', 'center').style('justify-content', 'center');
    escalaY = d3.scaleBand().domain(Estado.meta.generos).range([0, altura - MARGEM.topo - MARGEM.base]).padding(0.22);
    escalaX = d3.scaleLinear().range([0, Math.max(10, largura - margemEsq - MARGEM.direita)]);
    atualizar(0);
  }

  function contar() {
    const cont = new Map(Estado.meta.generos.map(gp => [gp, 0]));
    for (const o of Estado.filtradas('generos')) cont.set(o.gp, cont.get(o.gp) + 1);
    return Estado.meta.generos.map(gp => ({ gp, n: cont.get(gp) }));
  }

  const preenchimento = d => {
    const sel = Estado.filtros.generos;
    return sel.size && !sel.has(d.gp) ? 'var(--apagado)' : Estado.cor(d.gp);
  };

  function atualizar(duracao = DURACAO) {
    const dados = contar();
    const total = d3.sum(dados, d => d.n);
    escalaX.domain([0, Math.max(1, d3.max(dados, d => d.n))]);
    msgVazio.style('display', total ? 'none' : 'flex');
    nota.text(`n = ${UI.num(total)} obras com gênero principal`);

    const linhas = g.selectAll('g.linha').data(dados, d => d.gp).join(entrar);
    linhas.select('rect.barra').transition().duration(duracao)
      .attr('width', d => escalaX(d.n)).attr('fill', preenchimento);
    linhas.select('text.valor').transition().duration(duracao)
      .attr('x', d => escalaX(d.n) + 4).tween('texto', function (d) {
        const i = d3.interpolateRound(+this.dataset.v || 0, d.n);
        this.dataset.v = d.n;
        return t => { this.textContent = UI.num(i(t)); };
      });
    marcarDestaque(Estado.destaqueInfo());
  }

  function entrar(ent) {
    const linha = ent.append('g').attr('class', 'linha').style('cursor', 'pointer')
      .attr('transform', d => `translate(0,${escalaY(d.gp)})`);
    const h = escalaY.bandwidth();
    linha.append('text').attr('x', -6).attr('y', h / 2)
      .attr('text-anchor', 'end').attr('dy', '0.35em').attr('font-size', FONTE_ROTULO).attr('fill', 'var(--texto)').text(d => d.gp);
    linha.append('rect').attr('class', 'barra').attr('height', h).attr('width', 0).attr('rx', 2);
    linha.append('rect').attr('class', 'parte').attr('height', h).attr('width', 0).attr('rx', 2)
      .attr('fill', d => Estado.cor(d.gp)).attr('stroke', 'var(--destaque)').attr('stroke-width', 2.5).attr('display', 'none');
    linha.append('text').attr('class', 'valor').attr('y', h / 2).attr('dy', '0.35em')
      .attr('font-size', 11).attr('fill', 'var(--suave)').text(0);
    // área clicável cobrindo a linha toda (barras de valor 0 também respondem)
    linha.append('rect').attr('class', 'alvo').attr('x', -margemEsq).attr('width', largura)
      .attr('height', h).attr('fill', 'transparent');
    ligarEventos(linha);
    return linha;
  }

  function ligarEventos(linha) {
    linha.on('click', (_, d) => Estado.alternar('generos', d.gp, 'generos'))
      .on('mousemove', (ev, d) => {
        UI.dica.mostrar(`<b>${UI.esc(d.gp)}</b><br>${UI.num(d.n)} obras`, ev);
        Estado.destacar('genero', d.gp);
      })
      .on('mouseleave', () => { UI.dica.esconder(); Estado.destacar(null); });
  }

  // obras destacadas por gênero principal (destaque vindo de país, década, obra...)
  function contarDestacadas(info) {
    const cont = new Map();
    if (!info || info.tipo === 'genero') return cont;
    for (const id of info.obras) {
      const gp = Estado.porId.get(id).gp;
      cont.set(gp, (cont.get(gp) || 0) + 1);
    }
    return cont;
  }

  // Destaque: gênero exato com contorno; para outros tipos, sub-barra com a parte destacada de cada gênero.
  function marcarDestaque(info) {
    if (!g) return;
    const sel = Estado.filtros.generos;
    const parte = contarDestacadas(info);
    const agregado = parte.size > 0;
    g.selectAll('g.linha').each(function (d) {
      const l = d3.select(this);
      const exato = !!info && info.generos.has(d.gp);
      const n = Math.min(parte.get(d.gp) || 0, d.n);
      l.select('rect.barra')
        .attr('stroke', exato ? 'var(--destaque)' : sel.has(d.gp) ? 'var(--selecao)' : 'none')
        .attr('stroke-width', exato ? 2.5 : 2)
        .attr('fill-opacity', agregado ? 0.35 : 1);
      l.select('rect.parte').attr('display', n ? null : 'none').attr('width', escalaX(n));
      l.attr('opacity', !info || exato || agregado || info.obras.size === 0 ? 1 : 0.6);
    });
  }

  window.VISOES.generos = {
    montar,
    redimensionar() { construir(); },
  };
})();
