// Mapa semântico: t-SNE de título + assuntos (seção 5.4 da entrega 1). Cada ponto agrupa obras de texto idêntico.
(function () {
  const ID = 'v-tsne';
  const MARGEM = 14;
  const RAIO_BASE = 3, RAIO_POR_COPIA = 1.6, ESCALA_DESTAQUE = 1.7;
  const ZOOM_MAX = 40;
  const TRANSICAO = 220;

  const CSS = `
    #${ID} .explica { margin: 0 0 4px; color: var(--suave); font-size: 12px; max-width: 900px; }
    #${ID} .legenda { display: flex; flex-wrap: wrap; gap: 4px 6px; margin: 2px 0 6px; }
    #${ID} .legenda button { font: inherit; font-size: 12px; display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px;
      border: 1px solid var(--borda); border-radius: 10px; background: var(--painel); cursor: pointer; }
    #${ID} .legenda button.sel { border-color: var(--destaque); font-weight: 600; }
    #${ID} .legenda button.fora { opacity: .45; }
    #${ID} .legenda i { width: 10px; height: 10px; border-radius: 50%; border: 1px solid rgba(0,0,0,.35); display: inline-block; }
    #${ID} .corpo svg { display: block; cursor: grab; }
    #${ID} .vazio { position: absolute; inset: 0; display: none; align-items: center; justify-content: center;
      color: var(--suave); pointer-events: none; }
  `;

  // ---- dados ----
  function prepararPontos(dados) {
    return dados.pontos.map((p, i) => {
      const obras = p.ids.map(id => Estado.porId.get(id));
      // a cor vem da 1ª obra: hoje as cópias colapsadas (mesmo título e assuntos) sempre têm o mesmo gênero
      return { i, x: p.x, y: p.y, ids: p.ids, obras, gp: obras[0].gp, raio: RAIO_BASE + RAIO_POR_COPIA * Math.log2(obras.length) };
    });
  }

  function escalas(pontos, largura, altura) {
    const ex = d3.extent(pontos, p => p.x), ey = d3.extent(pontos, p => p.y);
    // mantém a proporção: distorcer o formato confundiria as vizinhanças
    const lado = Math.min(largura - 2 * MARGEM, altura - 2 * MARGEM);
    const k = lado / Math.max(ex[1] - ex[0], ey[1] - ey[0]);
    const cx = largura / 2 - k * (ex[0] + ex[1]) / 2, cy = altura / 2 + k * (ey[0] + ey[1]) / 2;
    return { x: v => cx + k * v, y: v => cy - k * v };
  }

  // ---- aparência de um ponto (acesso = passa no filtro; info = destaque atual) ----
  function contem(p, info) {
    return !!info && p.obras.some(o => info.obras.has(o.id));
  }

  function estiloPonto(p, info, aceso) {
    const acende = contem(p, info);
    return {
      fill: aceso ? Estado.cor(p.gp) : 'var(--apagado)',
      opacity: info && !acende ? (aceso ? 0.25 : 0.5) : (aceso ? 0.88 : 1),
      stroke: acende ? 'var(--destaque)' : (aceso ? 'rgba(0,0,0,.35)' : 'none'),
      largura: acende ? 2.5 : 0.5,
      escala: acende ? ESCALA_DESTAQUE : 1,
    };
  }

  // ---- dica ----
  function htmlDica(p) {
    const e = UI.esc, assuntos = p.obras[0].assuntos;
    const copias = p.obras.length > 1 ? `<br><b>${p.obras.length} cópias</b> com o mesmo texto` : '';
    const ass = assuntos.length ? `<br>assuntos: ${assuntos.map(e).join('; ')}` : '';
    return UI.dicaObra(p.obras[0]) + copias + ass;
  }

  // ---- legenda: é o filtro geral de gênero ----
  function montarLegenda(el) {
    const bot = d3.select(el).selectAll('button').data(Estado.meta.generos).join('button')
      .attr('type', 'button').attr('title', 'filtrar por este gênero (vale para todas as visões)')
      .on('click', (_, g) => Estado.alternar('generos', g, 'tsne'));
    bot.append('i').style('background', Estado.cor);
    bot.append('span');
    return bot;
  }

  function atualizarLegenda(bot) {
    const sel = Estado.filtros.generos;
    // contagens sem o filtro de gênero, para a legenda não zerar os outros gêneros ao selecionar um
    const cont = d3.rollup(Estado.filtradas('generos'), v => v.length, o => o.gp);
    bot.classed('sel', g => sel.has(g)).classed('fora', g => sel.size > 0 && !sel.has(g));
    bot.select('span').text(g => `${g} (${UI.num(cont.get(g) || 0)})`);
  }

  // ---- montagem ----
  function montar(el) {
    const dados = window.DADOS?.tsne;
    if (!dados) { el.insertAdjacentHTML('beforeend', '<p class="nota-visao">Dados do mapa semântico não encontrados: rode python gerar_dados.py tsne.</p>'); return; }
    const pontos = prepararPontos(dados);
    const nObras = d3.sum(pontos, p => p.obras.length);

    el.insertAdjacentHTML('beforeend', `
      <style>${CSS}</style>
      <h2>Mapa semântico das obras</h2>
      <div class="nota-visao nota-n"></div>
      <p class="explica">Obras com títulos e assuntos parecidos ficam perto. Só a vizinhança local é interpretável: as distâncias
        entre grupos distantes e o tamanho dos aglomerados não significam nada. Ponto maior = várias obras com o mesmo texto.
        Arraste para mover e use a roda para ampliar.</p>
      <div class="legenda"></div>`);
    const area = UI.corpo(el);
    area.insertAdjacentHTML('beforeend', `<div class="vazio">${UI.VAZIO}</div>`);
    const bot = montarLegenda(el.querySelector('.legenda'));
    const nota = d3.select(el.querySelector('.nota-n'));
    const vazio = d3.select(el.querySelector('.vazio'));

    let circulos, k = 1;
    let sobre = false;          // mouse sobre um ponto desta visão: não reordena o DOM (evitaria piscar)
    const acesos = new Set();   // índices dos pontos com alguma obra no filtro geral

    function desenhar() {
      area.querySelector('svg')?.remove();
      const { largura: L, altura: A } = UI.area(area);
      const esc = escalas(pontos, L, A);
      const svg = d3.select(area).append('svg').attr('width', L).attr('height', A);
      const g = svg.append('g');
      circulos = g.selectAll('circle').data(pontos, p => p.i).join('circle')
        .attr('cx', p => esc.x(p.x)).attr('cy', p => esc.y(p.y))
        .attr('stroke-width', 0.5).attr('vector-effect', 'non-scaling-stroke')
        .on('mouseenter', (ev, p) => { sobre = true; Estado.destacar('obra', p.ids[0]); })
        .on('mousemove', (ev, p) => UI.dica.mostrar(htmlDica(p), ev))
        .on('mouseleave', () => { sobre = false; UI.dica.esconder(); Estado.destacar(null); });
      k = 1;
      svg.call(d3.zoom().scaleExtent([1, ZOOM_MAX]).on('zoom', ev => {
        k = ev.transform.k;
        g.attr('transform', ev.transform);
        pintar(false);
      }));
      ordenar();
      pintar(false);
    }

    // cores, raios e contornos; o raio encolhe com o zoom para os pontos não incharem
    function pintar(animar) {
      const info = Estado.destaqueInfo();
      const est = p => estiloPonto(p, info, acesos.has(p.i));
      const alvo = animar ? circulos.transition().duration(TRANSICAO) : circulos;
      alvo.attr('r', p => p.raio * est(p).escala / Math.sqrt(k))
        .attr('fill', p => est(p).fill)
        .attr('fill-opacity', p => est(p).opacity)
        .attr('stroke', p => est(p).stroke)
        .attr('stroke-width', p => est(p).largura);
    }

    // ordem de desenho: apagados atrás, acesos no meio, destacados na frente
    function ordenar() {
      const info = Estado.destaqueInfo();
      const peso = p => (acesos.has(p.i) ? 1 : 0) + (contem(p, info) ? 2 : 0);
      circulos.sort((a, b) => peso(a) - peso(b) || a.i - b.i);
    }

    // textos e legenda; vêm antes do desenho porque mudam a altura do corpo
    function atualizarTextos() {
      acesos.clear();
      let nPassa = 0;
      for (const p of pontos) {
        const n = p.obras.filter(o => Estado.passa(o)).length;
        if (n) acesos.add(p.i);
        nPassa += n;
      }
      nota.text(`n = ${UI.num(nObras)} obras em ${UI.num(pontos.length)} pontos (${UI.num(dados.n_removidas)} obras sem termos ` +
        `comparáveis ficam de fora; o LSA explica ${(dados.variancia_lsa * 100).toFixed(0)}% da variância). ` +
        `${UI.num(nPassa)} passam no filtro.`);
      vazio.style('display', acesos.size ? 'none' : 'flex');
      atualizarLegenda(bot);
    }

    function aoFiltrar(origem) {
      atualizarTextos();
      ordenar();
      pintar(origem !== 'consulta');
    }

    Estado.on('filtro', aoFiltrar);
    Estado.on('destaque', () => { if (!sobre) ordenar(); pintar(false); });

    atualizarTextos();
    desenhar();
    VISOES.tsne.redimensionar = desenhar;
  }

  VISOES.tsne = { montar };
})();
