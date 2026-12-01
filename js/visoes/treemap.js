// Gêneros e assuntos: treemap gênero principal > assunto > obra, com drill-down (Frente 3 da entrega 1).
(function () {
  const ID = 'v-treemap';
  const DURACAO = 650, DURACAO_SAIDA = 250;
  const ALTURA_TITULO_GENERO = 18, ALTURA_TITULO_ASSUNTO = 13;
  const OPACIDADE_FUNDO = { genero: 0.22, assunto: 0.12 };
  const OPACIDADE_OBRA = 0.92, OPACIDADE_ESTIMADA = 0.55;

  const CSS = `
    #${ID} .barra { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; margin: 2px 0 6px; }
    #${ID} .trilha span.passo { cursor: pointer; color: #0b57d0; }
    #${ID} .trilha span.passo:last-child { cursor: default; color: var(--texto); font-weight: 600; }
    #${ID} select { font: inherit; }
    #${ID} .legenda { display: flex; flex-wrap: wrap; gap: 4px 6px; }
    #${ID} .legenda button { font: inherit; font-size: 12px; display: inline-flex; align-items: center; gap: 5px; padding: 2px 8px;
      border: 1px solid var(--borda); border-radius: 10px; background: var(--painel); cursor: pointer; }
    #${ID} .legenda button.sel { border-color: var(--destaque); font-weight: 600; }
    #${ID} .legenda button.fora { opacity: .45; }
    #${ID} .legenda i { width: 10px; height: 10px; border-radius: 3px; border: 1px solid rgba(0,0,0,.35); display: inline-block; }
    #${ID} .corpo svg { display: block; }
    #${ID} g.no { cursor: pointer; }
    #${ID} .vazio { position: absolute; inset: 0; display: none; align-items: center; justify-content: center;
      color: var(--suave); pointer-events: none; }
    #${ID} .detalhes { position: absolute; right: 8px; top: 8px; width: 270px; background: var(--painel); border: 1px solid var(--texto);
      border-radius: 6px; padding: 8px 10px; display: none; z-index: 3; box-shadow: 0 2px 8px rgba(0,0,0,.18); }
    #${ID} .detalhes a { color: #0b57d0; cursor: pointer; }
  `;

  // ---- hierarquia (recalculada a cada filtro) ----
  const idGenero = gp => 'g:' + gp;
  const idAssunto = (gp, a) => `s:${gp}|${a}`;

  function construirArvore(obras, assuntoDe) {
    const porGenero = d3.group(obras, o => o.gp);
    const generos = Estado.meta.generos.filter(g => porGenero.has(g)).map(gp => {
      const porAssunto = d3.group(porGenero.get(gp), o => assuntoDe[o.id]);
      const assuntos = [...porAssunto].map(([a, lista]) => ({
        id: idAssunto(gp, a), nome: a, tipo: 'assunto', gp,
        children: lista.map(o => ({ id: 'o:' + o.id, nome: o.titulo, tipo: 'obra', gp, assunto: a, obra: o })),
      }));
      return { id: idGenero(gp), nome: gp, tipo: 'genero', gp, children: assuntos };
    });
    return { id: 'raiz', nome: 'Acervo', tipo: 'raiz', children: generos };
  }

  function indexar(no, mapa = new Map()) {
    mapa.set(no.id, no);
    (no.children || []).forEach(f => indexar(f, mapa));
    return mapa;
  }

  const ehObra = no => no.tipo === 'obra';
  const corTexto = cor => (d3.lab(cor).l < 58 ? '#fff' : '#111');

  // ---- rótulos: só aparecem quando cabem ----
  function textoRotulo(d) {
    const w = d.x1 - d.x0, h = d.y1 - d.y0, no = d.data;
    if (d.depth === 1 && d.children) return { txt: `${no.nome} · ${d.leaves().length}`, tam: 12, y: 13, peso: 700 };
    if (d.children) return w > 70 && h > 30 ? { txt: no.nome, tam: 10, y: 11, peso: 400 } : { txt: '' };
    return w > 50 && h > 16 ? { txt: no.nome, tam: 10, y: 11, peso: 400 } : { txt: '' };
  }

  function rotular(t, d) {
    const w = d.x1 - d.x0, h = d.y1 - d.y0, no = d.data;
    const { txt, tam, y, peso } = textoRotulo(d);
    const max = Math.floor((w - 6) / ((tam || 10) * 0.55));
    t.text(txt && max > 2 ? (txt.length > max ? txt.slice(0, max - 1) + '…' : txt) : '')
      .attr('x', 4).attr('y', y || 11).attr('font-size', tam || 10).attr('font-weight', peso || 400).attr('paint-order', 'stroke');
    if (ehObra(no)) {
      t.attr('fill', corTexto(Estado.cor(no.gp))).attr('stroke', null);
      if (txt && h > 34 && w > 90 && no.obra.autor)
        t.append('tspan').attr('x', 4).attr('dy', 12).attr('font-size', 9).text(no.obra.autor.slice(0, Math.floor((w - 6) / 5)));
    } else {
      t.attr('fill', '#111').attr('stroke', '#fff').attr('stroke-width', d.depth === 1 ? 0 : 2.5);
    }
  }

  // ---- dica e detalhes ----
  function htmlDicaNo(d, dica) {
    const no = d.data, e = UI.esc;
    if (ehObra(no)) return UI.dicaObra(no.obra) + `<br>assunto: ${e(no.assunto)}<br><i style="color:#6b6b6b">${dica}</i>`;
    const folhas = d.leaves(), pag = d3.sum(folhas, f => f.data.obra.paginas || 0);
    return `<b>${e(no.nome)}</b><br>${UI.num(folhas.length)} obra(s) · ${UI.num(pag)} páginas (informadas)` +
      `<br><i style="color:#6b6b6b">${dica}</i>`;
  }

  function mostrarDetalhes(painel, no) {
    const o = no.obra, e = UI.esc;
    painel.style('display', 'block').html(
      `<b>${e(o.titulo)}</b><div>${e(o.autor || 'sem autor (coletânea)')}</div>` +
      `<div style="color:var(--suave)">${e(o.gp)} › ${e(no.assunto)}</div>` +
      `<div>${[o.ano1 !== null ? '1ª publicação ' + UI.ano(o.ano1) : null, o.paginas !== null ? o.paginas + ' páginas' : 'páginas n/d',
        o.nota !== null ? 'nota ' + UI.nota(o.nota) : null, o.editora ? e(o.editora) : null].filter(Boolean).join(' · ')}</div>` +
      `<div>${o.assuntos.length ? 'assuntos: ' + o.assuntos.map(e).join('; ') : ''}</div>` +
      `<a class="fechar">fechar</a>`);
    painel.select('.fechar').on('click', () => painel.style('display', 'none'));
  }

  // ---- montagem ----
  function montar(el) {
    const dados = window.DADOS?.treemap;
    if (!dados) { el.insertAdjacentHTML('beforeend', '<p class="nota-visao">Dados do treemap não encontrados: rode python gerar_dados.py treemap.</p>'); return; }
    const { mediana_paginas: mediana, assunto: assuntoDe } = dados;

    el.insertAdjacentHTML('beforeend', `
      <style>${CSS}</style>
      <h2>Gêneros e assuntos</h2>
      <div class="nota-visao nota-n"></div>
      <div class="barra">
        <span class="trilha"></span>
        <label>Área = <select><option value="pag">nº de páginas</option><option value="obra">nº de obras</option></select></label>
        <span class="legenda"></span>
      </div>
      `);
    const area = UI.corpo(el);
    area.insertAdjacentHTML('beforeend', `<div class="vazio">${UI.VAZIO}</div><div class="detalhes"></div>`);
    const sel = d3.select(el.querySelector('select'));
    const trilhaEl = d3.select(el.querySelector('.trilha'));
    const nota = d3.select(el.querySelector('.nota-n'));
    const vazio = d3.select(el.querySelector('.vazio'));
    const painel = d3.select(el.querySelector('.detalhes'));
    const legenda = d3.select(el.querySelector('.legenda')).selectAll('button').data(Estado.meta.generos).join('button')
      .attr('type', 'button').attr('title', 'filtrar por este gênero (vale para todas as visões)')
      .on('click', (_, g) => Estado.alternar('generos', g, 'treemap'));
    legenda.append('i').style('background', Estado.cor);
    legenda.append('span').text(g => g);

    let modo = 'pag';
    let trilha = [];            // ids dos nós abertos, da raiz para dentro (a raiz é implícita)
    let arvore, indice, svg, camada;
    let grupoQuente = null;     // nó de nível 1 sob o mouse (contorno)
    let sobre = null;           // 'genero' ou 'obra' quando o mouse está nesta visão

    const valor = no => (modo === 'pag' ? (no.obra.paginas ?? mediana) : 1);
    const estimada = no => ehObra(no) && modo === 'pag' && no.obra.paginas === null;

    function recalcular() {
      arvore = construirArvore(Estado.filtradas(), assuntoDe);
      indice = indexar(arvore);
      // se o filtro removeu o nó aberto, volta ao nível mais profundo que ainda existe
      const i = trilha.findIndex(id => !indice.has(id));
      if (i >= 0) trilha.length = i;
    }

    const noAtual = () => indice.get(trilha[trilha.length - 1] || 'raiz');

    function criarSvg() {
      area.querySelector('svg')?.remove();
      svg = d3.select(area).insert('svg', ':first-child').attr('width', UI.area(area).largura).attr('height', UI.area(area).altura);
      camada = svg.append('g');
    }

    // espaço para o título de um grupo: o do nível 1 sempre; os de nível 2 só quando o rótulo cabe
    function alturaTitulo(d) {
      if (!d.children) return 2;
      if (d.depth === 1) return ALTURA_TITULO_GENERO;
      return d.x1 - d.x0 > 70 && d.y1 - d.y0 > 30 ? ALTURA_TITULO_ASSUNTO : 2;
    }

    function layout() {
      const raiz = d3.hierarchy(noAtual()).sum(d => (ehObra(d) ? valor(d) : 0)).sort((a, b) => b.value - a.value);
      d3.treemap().size([UI.area(area).largura, UI.area(area).altura]).paddingInner(1).paddingOuter(2)
        .paddingTop(alturaTitulo).round(true)(raiz);
      return raiz;
    }

    // ---- aparência dos retângulos ----
    function pintar() {
      const info = Estado.destaqueInfo();
      // o destaque de gênero vindo do próprio mouse já é mostrado pelo contorno do grupo
      const acende = info && !(info.tipo === 'genero' && sobre === 'genero');
      camada.selectAll('g.no').select('rect').each(function (d) {
        const no = d.data, cor = Estado.cor(no.gp), obra = ehObra(no), est = estimada(no);
        const aceso = (obra && acende && info.obras.has(no.obra.id)) || d === grupoQuente;
        d3.select(this).attr('fill', cor)
          .attr('fill-opacity', obra ? (est ? OPACIDADE_ESTIMADA : OPACIDADE_OBRA) : OPACIDADE_FUNDO[no.tipo])
          .attr('stroke', aceso ? 'var(--destaque)' : (obra ? (est ? '#222' : 'rgba(0,0,0,.35)') : cor))
          .attr('stroke-width', aceso ? 2.5 : (obra ? 0.5 : 1))
          .attr('stroke-dasharray', est && !aceso ? '2 2' : null);
      });
      if (acende && sobre !== 'obra') camada.selectAll('g.no').filter(d => ehObra(d.data) && info.obras.has(d.data.obra.id)).raise();
    }

    // ---- desenho ----
    function desenhar(duracao = DURACAO) {
      atualizarTextos(noAtual().children.length > 0);   // antes do layout: muda a altura do corpo
      const raiz = layout();
      grupoQuente = null;
      const nos = raiz.descendants().slice(1);
      const pos = d => `translate(${d.x0},${d.y0})`;
      const larg = d => d.x1 - d.x0, alt = d => d.y1 - d.y0;

      const g = camada.selectAll('g.no').data(nos, d => d.data.id).join(
        ent => {
          const n = ent.append('g').attr('class', 'no').style('opacity', 0).attr('transform', pos);
          n.append('rect').attr('width', larg).attr('height', alt);
          n.append('text').attr('pointer-events', 'none');
          return n;
        },
        atu => atu,
        sai => sai.transition().duration(DURACAO_SAIDA).style('opacity', 0).remove());
      g.order();
      g.on('click', clicar).on('mousemove', mover).on('mouseleave', sair);
      g.transition().duration(duracao).style('opacity', 1).attr('transform', pos);
      g.select('rect').transition().duration(duracao).attr('width', larg).attr('height', alt);
      g.select('text').each(function (d) { rotular(d3.select(this), d); });
      pintar();
    }

    // ---- interação ----
    const filhoDireto = d => { while (d.depth > 1) d = d.parent; return d; };   // o nó de nível 1 que contém d

    function clicar(ev, d) {
      ev.stopPropagation();
      const alvo = filhoDireto(d);
      if (alvo.children) { trilha.push(alvo.data.id); UI.dica.esconder(); desenhar(); }
      else mostrarDetalhes(painel, alvo.data);
    }

    function mover(ev, d) {
      const alvo = filhoDireto(d), no = d.data;
      const dica = alvo.children ? `clique para expandir ${alvo.data.nome}` : 'clique para detalhes';
      UI.dica.mostrar(htmlDicaNo(d, dica), ev);
      sobre = ehObra(no) ? 'obra' : 'genero';
      if (grupoQuente !== alvo) { grupoQuente = alvo; pintar(); }
      if (ehObra(no)) Estado.destacar('obra', no.obra.id);
      else if (no.tipo === 'genero') Estado.destacar('genero', no.gp);
      else Estado.destacar(null);
    }

    function sair() {
      UI.dica.esconder();
      sobre = null;
      grupoQuente = null;
      Estado.destacar(null);
      pintar();
    }

    function voltar() {
      if (painel.style('display') !== 'none') painel.style('display', 'none');
      else if (trilha.length) { trilha.pop(); desenhar(); }
    }

    // ---- textos fora do SVG ----
    function atualizarTextos(temObras) {
      vazio.style('display', temObras ? 'none' : 'flex');
      const obras = Estado.filtradas();
      const semPag = obras.filter(o => o.paginas === null).length;
      nota.text(`n = ${UI.num(obras.length)} obras` + (modo === 'pag'
        ? ` (${UI.num(semPag)} sem nº de páginas, tracejadas: área estimada pela mediana de ${mediana} páginas)`
        : ' (cada obra vale 1)'));

      const passos = [{ id: 'raiz', nome: 'Acervo' }, ...trilha.map(id => ({ id, nome: indice.get(id).nome }))];
      trilhaEl.selectAll('*').remove();
      passos.forEach((p, i) => {
        if (i) trilhaEl.append('span').text(' › ');
        trilhaEl.append('span').attr('class', 'passo').text(p.nome).on('click', () => {
          if (i < passos.length - 1) { trilha.length = i; desenhar(); }
        });
      });
      atualizarLegenda();
    }

    function atualizarLegenda() {
      const gs = Estado.filtros.generos;
      legenda.classed('sel', g => gs.has(g)).classed('fora', g => gs.size > 0 && !gs.has(g));
    }

    // ---- ligações ----
    sel.on('change', function () { modo = this.value; desenhar(); });
    document.addEventListener('keydown', ev => {
      if (ev.key === 'Escape' && el.offsetParent !== null) voltar();
    });
    Estado.on('filtro', origem => { recalcular(); desenhar(origem === 'consulta' ? 0 : DURACAO); });
    Estado.on('destaque', () => { if (camada) pintar(); });

    VISOES.treemap.redimensionar = () => { criarSvg(); desenhar(0); };

    recalcular();
    atualizarTextos(noAtual().children.length > 0);
    criarSvg();
    desenhar(0);
  }

  VISOES.treemap = { montar };
})();
