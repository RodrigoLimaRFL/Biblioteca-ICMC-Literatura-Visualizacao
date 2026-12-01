// Visão "País do autor": mapa-múndi coroplético com filtro cruzado por país, zoom e pan.
(function () {
  const CORES = ['#dde5ec', '#b3c5d4', '#86a3bb', '#5a7f9f', '#335d80'];
  const LIMIARES = [3, 10, 30, 100];            // faixas fixas (log): 1–2, 3–9, 10–29, 30–99, 100+
  const ROTULOS_FAIXAS = ['1–2', '3–9', '10–29', '30–99', '100+'];
  const COR_ZERO = '#f2f2f0';
  const CONTORNO = '#b9b9b5';
  const ANTARTIDA = '010';
  const ESMAECIDO = 0.35;
  const ZOOM_MAX = 8;
  const AREA_PEQUENA = 36;                       // px² projetados abaixo dos quais o país ganha um marcador
  const RAIO_MARCADOR = 3;
  const DURACAO = 300;

  let raiz, corpo, nota, svg, grupo, msgVazio, elementos, marcadores, legenda, zoom;
  let largura, altura, geoPath, paises = [], stats = new Map();
  const escalaCor = d3.scaleThreshold().domain(LIMIARES).range(CORES);

  // país (nome em português) <-> id numérico do world-atlas
  const nomeDe = new Map(Object.entries(Estado.meta.iso).map(([nome, iso]) => [iso, nome]));
  const idDe = f => String(f.id);
  const nomeDoPais = f => nomeDe.get(idDe(f));

  function montar(el) {
    raiz = d3.select(el);
    raiz.html('');
    raiz.append('h2').text('País do autor');
    nota = raiz.append('div').attr('class', 'nota-visao');
    corpo = d3.select(UI.corpo(el));
    paises = topojson.feature(DADOS.mundo, DADOS.mundo.objects.countries).features.filter(f => idDe(f) !== ANTARTIDA);
    Estado.on('filtro', origem => atualizar(origem === 'consulta' ? 0 : DURACAO));
    Estado.on('destaque', marcarContornos);
    construir();
  }

  // Cria o SVG, a projeção e os caminhos (montagem e redimensionar; nunca a cada filtro).
  function construir() {
    corpo.selectAll('*').remove();
    const area = UI.area(corpo.node());
    largura = Math.max(area.largura, 200);
    altura = Math.max(area.altura, 120);
    const projecao = d3.geoNaturalEarth1().fitSize([largura, altura], { type: 'FeatureCollection', features: paises });
    geoPath = d3.geoPath(projecao);
    svg = corpo.append('svg').attr('width', largura).attr('height', altura).style('display', 'block');
    grupo = svg.append('g');
    grupo.selectAll('path').data(paises).join('path').attr('class', 'pais').attr('d', geoPath);
    criarMarcadores();
    elementos = grupo.selectAll('.pais')
      .attr('fill', COR_ZERO).attr('stroke', CONTORNO).attr('stroke-width', 0.5)
      .attr('vector-effect', 'non-scaling-stroke')
      .style('cursor', f => (nomeDoPais(f) ? 'pointer' : 'default'));
    ligarEventos();
    criarZoom();
    criarLegenda();
    msgVazio = corpo.append('div').attr('class', 'nota-visao').text(UI.VAZIO)
      .style('position', 'absolute').style('inset', '0').style('display', 'none')
      .style('align-items', 'center').style('justify-content', 'center').style('pointer-events', 'none');
    atualizar(0);
  }

  // países pequenos (Israel, Líbano...) ganham um círculo no centróide para poderem ser vistos e clicados
  function criarMarcadores() {
    const pequenos = paises.filter(f => nomeDoPais(f) && geoPath.area(f) < AREA_PEQUENA);
    marcadores = grupo.selectAll('circle.pais').data(pequenos).join('circle').attr('class', 'pais')
      .attr('cx', f => geoPath.centroid(f)[0]).attr('cy', f => geoPath.centroid(f)[1])
      .attr('r', RAIO_MARCADOR).attr('display', 'none');
  }

  // ---------- dados e escala ----------
  // contagem e nota média por país (obras que passam em tudo, menos o filtro de países)
  function calcularStats() {
    stats = new Map();
    let n = 0;
    for (const o of Estado.filtradas('paises')) {
      if (!o.iso) continue;
      n++;
      const s = stats.get(o.iso) || { n: 0, soma: 0, nNota: 0 };
      s.n++;
      if (o.nota !== null) { s.soma += o.nota; s.nNota++; }
      stats.set(o.iso, s);
    }
    return n;
  }
  const contagem = f => stats.get(idDe(f))?.n || 0;
  const preencher = f => (contagem(f) ? escalaCor(contagem(f)) : COR_ZERO);
  const selecionado = f => Estado.filtros.paises.has(nomeDoPais(f));

  function opacidade(f) {
    return Estado.filtros.paises.size && contagem(f) && !selecionado(f) ? ESMAECIDO : 1;
  }

  // ---------- desenho ----------
  function atualizar(duracao = DURACAO) {
    const n = calcularStats();
    nota.text(`n = ${UI.num(n)} obras com país do autor`);
    msgVazio.style('display', n ? 'none' : 'flex');
    marcadores.attr('display', f => (contagem(f) || selecionado(f) ? null : 'none'));
    elementos.transition().duration(duracao).attr('fill', preencher).attr('fill-opacity', opacidade);
    marcarContornos(Estado.destaqueInfo());
  }

  function criarLegenda() {
    legenda = corpo.append('div').style('position', 'absolute').style('left', '4px').style('bottom', '2px')
      .style('display', 'flex').style('align-items', 'center').style('gap', '8px').style('font-size', '10px')
      .style('color', 'var(--suave)').style('pointer-events', 'none');
    legenda.append('span').text('nº de obras:');
    const itens = [{ cor: COR_ZERO, rotulo: '0' }].concat(CORES.map((cor, i) => ({ cor, rotulo: ROTULOS_FAIXAS[i] })));
    legenda.selectAll('span.item').data(itens).join('span').attr('class', 'item')
      .style('display', 'inline-flex').style('align-items', 'center').style('gap', '3px')
      .html(d => `<i style="display:inline-block;width:14px;height:10px;background:${d.cor};border:1px solid ${CONTORNO}"></i>${d.rotulo}`);
  }

  // Contornos: país exato do destaque (2,5px) > país com obras destacadas (1,5px) > seleção (2px) > padrão.
  function marcarContornos(info) {
    if (!elementos) return;
    const contornoPorObras = new Set();
    if (info && info.tipo !== 'pais') for (const id of info.obras) contornoPorObras.add(Estado.porId.get(id).iso);
    const exato = f => !!info && info.paises.has(nomeDoPais(f));
    const parcial = f => contornoPorObras.has(idDe(f));
    const estilo = f => (exato(f) ? ['var(--destaque)', 2.5] : parcial(f) ? ['var(--destaque)', 1.5]
      : selecionado(f) ? ['var(--selecao)', 2] : [CONTORNO, 0.5]);
    elementos.attr('stroke', f => estilo(f)[0]).attr('stroke-width', f => estilo(f)[1])
      .filter(f => estilo(f)[1] > 0.5).raise();
  }

  // ---------- eventos ----------
  function ligarEventos() {
    elementos
      .on('click', (_, f) => {
        const nome = nomeDoPais(f);
        if (nome && (contagem(f) || selecionado(f))) Estado.alternar('paises', nome, 'mapa');
      })
      .on('mousemove', (ev, f) => {
        const nome = nomeDoPais(f);
        if (!nome) { UI.dica.esconder(); Estado.destacar(null); return; }
        UI.dica.mostrar(dica(nome, stats.get(idDe(f))), ev);
        Estado.destacar('pais', nome);
      })
      .on('mouseleave', () => { UI.dica.esconder(); Estado.destacar(null); });
  }

  function dica(nome, s) {
    if (!s) return `<b>${UI.esc(nome)}</b><br>0 obras`;
    const media = s.nNota ? s.soma / s.nNota : null;
    return `<b>${UI.esc(nome)}</b><br>${UI.num(s.n)} obras<br>nota média: ${UI.nota(media)}` +
      (s.nNota < s.n ? ` (${UI.num(s.nNota)} com nota)` : '');
  }

  // Zoom e pan de 1 a 8x. A roda só dá zoom com Ctrl (para não brigar com a rolagem da página).
  // O contorno não engrossa (non-scaling-stroke) e os marcadores encolhem para manter o tamanho na tela.
  function criarZoom() {
    zoom = d3.zoom().scaleExtent([1, ZOOM_MAX]).extent([[0, 0], [largura, altura]])
      .translateExtent([[0, 0], [largura, altura]])
      .filter(ev => (ev.type !== 'wheel' || ev.ctrlKey) && !ev.button)
      .on('zoom', ev => {
        grupo.attr('transform', ev.transform);
        marcadores.attr('r', RAIO_MARCADOR / ev.transform.k);
      });
    svg.call(zoom);
    const estiloBotao = s => s.style('position', 'absolute').style('top', '2px').style('right', '2px');
    estiloBotao(corpo.append('button')).attr('type', 'button').attr('title', 'voltar ao zoom inicial').text('1×')
      .style('font', 'inherit').style('font-size', '11px').style('padding', '1px 6px')
      .style('border', '1px solid var(--borda)').style('background', 'var(--painel)')
      .style('border-radius', '4px').style('cursor', 'pointer')
      .on('click', () => svg.transition().duration(DURACAO).call(zoom.transform, d3.zoomIdentity));
    corpo.append('div').text('Ctrl + roda para zoom').style('position', 'absolute').style('right', '4px')
      .style('bottom', '2px').style('font-size', '10px').style('color', 'var(--suave)').style('pointer-events', 'none');
  }

  window.VISOES.mapa = {
    montar,
    redimensionar() { construir(); },
  };
})();
