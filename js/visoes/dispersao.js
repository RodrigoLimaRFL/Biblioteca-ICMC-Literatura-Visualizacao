// Nota × popularidade: dispersão das obras com nota e ao menos 1 avaliação (x em escala log).
// Não controla filtros: obras fora do filtro geral ficam como pontos cinza ao fundo (contexto).
(function () {
  const MARGEM = { topo: 8, direita: 46, baixo: 38, esquerda: 40 };
  const DOMINIO_NOTA = [1, 5];
  const TICKS_X = [1, 10, 100, 1000, 10000];
  const RAIO = { normal: 3.2, fundo: 2, destaque: 6 };
  const DIST_MAX_HOVER = 18;
  const OPACIDADE = { normal: 0.85, fundo: 0.7, esmaecida: 0.3, destaque: 1 };
  const CONTORNO = { normal: 'rgba(0,0,0,.35)', destaque: 'var(--destaque)' };

  const ESTILO = `<style>
    #v-dispersao svg { position: absolute; inset: 0; width: 100%; height: 100%; }
    #v-dispersao .eixo text { font-size: 10px; fill: var(--suave); }
    #v-dispersao .eixo-rotulo { font-size: 10px; fill: var(--texto); }
    #v-dispersao .media-rotulo { font-size: 10px; fill: var(--texto); }
    #v-dispersao .vazio { font-size: 12px; fill: var(--suave); text-anchor: middle; }
  </style>`;

  // estado da visão (no escopo da IIFE)
  const pontos = Estado.obras.filter(o => o.n_aval !== null && o.n_aval >= 1 && o.nota !== null);
  let corpo, nota, svg, camadaPontos, camadaMedia, mensagem;
  let x, y, L, A;
  let delaunay = null, passando = [];
  const passa = new Set();   // ids que passam no filtro geral
  let destaque = null;       // info do Estado (ou null)

  // ---- esqueleto: escalas, eixos e pontos (só em montar/redimensionar) ----
  function construir() {
    corpo.selectAll('svg').remove();
    const { largura, altura } = UI.area(corpo.node());
    L = Math.max(largura - MARGEM.esquerda - MARGEM.direita, 50);
    A = Math.max(altura - MARGEM.topo - MARGEM.baixo, 50);
    x = d3.scaleLog([0.8, Estado.meta.n_aval_max * 1.15], [0, L]);
    y = d3.scaleLinear(DOMINIO_NOTA, [A, 0]);

    svg = corpo.append('svg').attr('role', 'img').attr('aria-label', 'Dispersão de nota média por número de avaliações');
    const g = svg.append('g').attr('transform', `translate(${MARGEM.esquerda},${MARGEM.topo})`);
    desenharEixos(g);
    camadaMedia = g.append('g');
    camadaPontos = g.append('g');
    mensagem = g.append('text').attr('class', 'vazio').attr('x', L / 2).attr('y', A / 2).text(UI.VAZIO);
    svg.on('mousemove', aoMover).on('mouseleave', () => Estado.destacar(null));
    camadaPontos.selectAll('circle').data(pontos, o => o.id).join('circle')
      .attr('cx', o => x(o.n_aval)).attr('cy', o => y(o.nota));
  }

  function desenharEixos(g) {
    g.append('g').attr('class', 'eixo').attr('transform', `translate(0,${A})`)
      .call(d3.axisBottom(x).tickValues(TICKS_X.filter(t => t <= x.domain()[1])).tickFormat(UI.num).tickSizeOuter(0));
    g.append('g').attr('class', 'eixo').call(d3.axisLeft(y).ticks(5).tickFormat(UI.num).tickSizeOuter(0));
    g.append('text').attr('class', 'eixo-rotulo').attr('x', L / 2).attr('y', A + 32).attr('text-anchor', 'middle')
      .text('Nº de avaliações (escala log)');
    g.append('text').attr('class', 'eixo-rotulo').attr('transform', 'rotate(-90)').attr('x', -A / 2).attr('y', -30)
      .attr('text-anchor', 'middle').text('Nota média');
  }

  // ---- atualização por filtro e destaque ----
  function aplicarFiltro() {
    passando = pontos.filter(o => Estado.passa(o));
    passa.clear();
    for (const o of passando) passa.add(o.id);
    delaunay = passando.length ? d3.Delaunay.from(passando, o => x(o.n_aval), o => y(o.nota)) : null;
    nota.text(`n = ${UI.num(passando.length)} obras com nota e avaliações (de ${UI.num(pontos.length)})`);
    mensagem.style('display', passando.length ? 'none' : null);
    desenharMedia();
    estilizar();
  }

  function desenharMedia() {
    const media = d3.mean(passando, o => o.nota);
    const linha = camadaMedia.selectAll('g').data(media === undefined ? [] : [media]).join(ent => {
      const gl = ent.append('g');
      gl.append('line').attr('stroke', '#555').attr('stroke-dasharray', '4 3');
      const t = gl.append('text').attr('class', 'media-rotulo').attr('dy', '-0.1em');
      t.append('tspan').text('média').attr('x', 0);
      t.append('tspan').attr('class', 'valor').attr('x', 0).attr('dy', '1.1em');
      return gl;
    });
    linha.select('line').attr('x1', 0).attr('x2', L).attr('y1', m => y(m)).attr('y2', m => y(m));
    linha.select('text').attr('transform', m => `translate(${L + 4},${y(m)})`);
    linha.select('.valor').text(m => UI.nota(m));
  }

  // estado visual de um ponto: destaque | fundo (não passa) | esmaecida (passa, mas há outro destaque) | normal
  function estadoDe(o) {
    if (destaque?.obras.has(o.id)) return 'destaque';
    if (!passa.has(o.id)) return 'fundo';
    return destaque ? 'esmaecida' : 'normal';
  }

  function estilizar() {
    const porObra = destaque?.tipo === 'obra';
    const pontosSvg = camadaPontos.selectAll('circle');
    pontosSvg
      .attr('r', o => RAIO[estadoDe(o) === 'destaque' ? (porObra ? 'destaque' : 'normal') : estadoDe(o) === 'fundo' ? 'fundo' : 'normal'])
      .style('fill', o => (passa.has(o.id) ? Estado.cor(o.gp) : 'var(--apagado)'))
      .attr('fill-opacity', o => OPACIDADE[estadoDe(o)])
      .style('stroke', o => (estadoDe(o) === 'destaque' ? CONTORNO.destaque : passa.has(o.id) ? CONTORNO.normal : 'none'))
      .attr('stroke-width', o => (estadoDe(o) === 'destaque' ? (porObra ? 2.5 : 1.5) : 0.5));
    // quem passa fica por cima; o destacado por último
    pontosSvg.filter(o => passa.has(o.id)).raise();
    pontosSvg.filter(o => estadoDe(o) === 'destaque').raise();
  }

  // ---- interação ----
  function aoMover(evento) {
    if (!delaunay) return;
    const [px, py] = d3.pointer(evento, camadaPontos.node());
    const o = passando[delaunay.find(px, py)];
    if (!o || Math.hypot(x(o.n_aval) - px, y(o.nota) - py) > DIST_MAX_HOVER) {
      UI.dica.esconder();
      Estado.destacar(null);
      return;
    }
    UI.dica.mostrar(UI.dicaObra(o), evento);
    Estado.destacar('obra', o.id);
  }

  VISOES.dispersao = {
    montar(el) {
      el.insertAdjacentHTML('afterbegin', ESTILO);
      const raiz = d3.select(el);
      raiz.append('h2').text('Nota × popularidade');
      nota = raiz.append('div').attr('class', 'nota-visao');
      corpo = d3.select(UI.corpo(el));

      construir();
      aplicarFiltro();
      Estado.on('filtro', aplicarFiltro);
      Estado.on('destaque', info => {
        destaque = info;
        if (!info) UI.dica.esconder();
        estilizar();
      });
    },

    redimensionar() {
      if (!corpo) return;
      construir();
      aplicarFiltro();
    },
  };
})();
