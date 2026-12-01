// Aba "Matriz e notas" (Frente 2 da entrega 1): matriz de adjacência dos autores (mesmas ligações da rede) e
// mapas de calor de nota média por gênero principal × período e × faixa de páginas.
// Dados: window.DADOS.matriz = { n_autores, nos: [{akey, nome, n, gp, obras}], ligacoes: [[a, b, similaridade, [termos]]] }.
// A matriz usa essa estrutura fixa; os mapas de calor são recalculados no navegador a partir do filtro geral.
(function () {
  // ---------- constantes ----------
  const MARGEM = 95;                    // espaço dos rótulos da matriz (px)
  const ZOOM_MAX = 24;
  const ROTULO_MIN_CELULA = 9;          // tamanho da célula (px) a partir do qual os nomes aparecem na matriz
  const LINHA_MIN = 18, LINHA_MAX = 30;   // altura das linhas dos mapas de calor (px)
  const N_MIN_CONFIAVEL = 3;            // células dos mapas com n menor ganham borda tracejada
  const DESVIO_MIN = 0.3;               // meia-largura mínima da escala divergente
  const ORDENACOES = { genero: 'gênero', nome: 'nome (A–Z)', n: 'nº de obras', grau: 'nº de ligações' };

  const PERIODOS = { rotulos: ['até 1899', '1900–1949', '1950–1979', '1980–1999', '2000–2009', '2010+'],
                     limites: [1899, 1949, 1979, 1999, 2009, Infinity] };
  const PAGINAS = { rotulos: ['até 150', '151–250', '251–400', '401–600', '601+'],
                    limites: [150, 250, 400, 600, Infinity] };
  const MAPAS = [
    { id: 'periodo', titulo: 'Nota média por gênero e período da 1ª publicação', faixas: PERIODOS,
      valor: o => o.ano1, rotuloN: 'com ano da 1ª publicação' },
    { id: 'paginas', titulo: 'Nota média por gênero e faixa de páginas', faixas: PAGINAS,
      valor: o => o.paginas, rotuloN: 'com nº de páginas' },
  ];

  const CSS = `
    #v-matriz .mt-barra { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; margin: 4px 0; }
    #v-matriz .mt-corpo { display: flex; flex-wrap: wrap; gap: 16px; overflow: auto; }
    #v-matriz .mt-esq { flex: 0 0 auto; }
    #v-matriz .mt-esq h3 { white-space: normal; }
    #v-matriz .mt-dir { flex: 1; min-width: 420px; overflow: auto; }
    #v-matriz h3 { font-size: 12px; margin: 0 0 2px; font-weight: 600; }
    #v-matriz canvas { display: block; background: var(--painel); outline: 1px solid var(--borda); cursor: crosshair; }
    #v-matriz .mt-escala { display: flex; align-items: center; gap: 6px; font-size: 10px; color: var(--suave); margin-top: 4px; }
    #v-matriz .mt-barra-cor { height: 10px; flex: 0 1 160px; border: 1px solid #999; position: relative; }
    #v-matriz .mt-barra-cor b { position: absolute; left: 50%; top: -2px; bottom: -2px; border-left: 1px solid #000; }
    #v-matriz .mt-mapa { margin-bottom: 8px; }
    #v-matriz .mt-mapa svg { display: block; }
    #v-matriz .mt-leg { font-size: 11px; color: var(--suave); }
  `;

  // ---------- matriz: preparo ----------
  function prepararMatriz(dados) {
    const nos = dados.nos.map((d, i) => ({ ...d, id: i, grau: 0 }));
    const lig = new Map();   // "a,b" -> ligação (nos dois sentidos)
    dados.ligacoes.forEach(l => {
      nos[l[0]].grau++; nos[l[1]].grau++;
      lig.set(l[0] + ',' + l[1], l); lig.set(l[1] + ',' + l[0], l);
    });
    const ws = dados.ligacoes.map(l => l[2]);
    return { nos, ligacoes: dados.ligacoes, lig, wmin: d3.min(ws), wmax: d3.max(ws) };
  }

  const nomeCmp = nos => (a, b) => nos[a].nome.localeCompare(nos[b].nome);
  function comparadores(nos) {
    const nm = nomeCmp(nos), gi = g => Estado.meta.generos.indexOf(g);
    return {
      genero: (a, b) => gi(nos[a].gp) - gi(nos[b].gp) || nos[b].n - nos[a].n || nm(a, b),
      nome: nm,
      n: (a, b) => nos[b].n - nos[a].n || nm(a, b),
      grau: (a, b) => nos[b].grau - nos[a].grau || nm(a, b),
    };
  }

  // autor aceso = pelo menos uma obra dele passa no filtro geral (mesma regra da rede)
  const autoresAcesos = nos => nos.map(n => n.obras.some(id => Estado.passa(Estado.porId.get(id))));

  // ---------- mapas de calor: agregação e escala ----------
  const faixaDe = (v, limites) => limites.findIndex(lim => v <= lim);

  // matriz[gênero][faixa] = {v: nota média ou null, n}; só obras com nota e com o atributo da coluna
  function agregar(obras, mapa, generos) {
    const soma = generos.map(() => mapa.faixas.limites.map(() => ({ s: 0, n: 0 })));
    let n = 0;
    for (const o of obras) {
      const v = mapa.valor(o);
      if (o.nota === null || v === null) continue;
      const r = generos.indexOf(o.gp), c = faixaDe(v, mapa.faixas.limites);
      soma[r][c].s += o.nota; soma[r][c].n++; n++;
    }
    return { n, celulas: soma.map(l => l.map(({ s, n }) => ({ v: n ? s / n : null, n }))) };
  }

  const mediaDeNotas = obras => {
    const notas = obras.filter(o => o.nota !== null).map(o => o.nota);
    return { media: notas.length ? d3.mean(notas) : null, n: notas.length };
  };

  // d3.interpolatePuOr vai de roxo (0, valores baixos) a laranja (1, valores altos): segura para daltônicos
  const interpolador = d3.interpolatePuOr;
  function escalaNota(media, desvio) {
    return d3.scaleDiverging(interpolador).domain([media - desvio, media, media + desvio]).clamp(true);
  }
  const corTexto = fundo => (d3.lab(fundo).l < 58 ? '#fff' : '#111');

  // ---------- matriz: desenho em canvas ----------
  function criarMatriz(canvas, dados, aoMudarDestaque) {
    const { nos, ligacoes, lig, wmin, wmax } = dados;
    const N = nos.length, comp = comparadores(nos);
    const css = getComputedStyle(document.documentElement);
    const COR_APAGADO = css.getPropertyValue('--apagado').trim() || '#ececea';
    const COR_DESTAQUE = css.getPropertyValue('--destaque').trim() || '#111';
    const seq = d3.scaleSequential(d3.interpolateCividis).domain([wmin, wmax]);
    const ctx = canvas.getContext('2d');
    const e = UI.esc;

    let lado = 0, S = 0, tr = d3.zoomIdentity, hov = null, agendado = false;
    let ordem = d3.range(N), pos = [];
    let acesos = autoresAcesos(nos), ligAcesas = [], ligApagadas = [];
    let destacados = new Set(), destLeve = false;   // índices (id do nó) dos autores destacados; leve = grupo, não autor

    function classificarLigacoes() {
      ligAcesas = []; ligApagadas = [];
      ligacoes.forEach(l => (acesos[l[0]] && acesos[l[1]] ? ligAcesas : ligApagadas).push(l));
    }
    function ordenar(criterio) {
      ordem.sort(comp[criterio]);
      ordem.forEach((id, p) => { pos[id] = p; });
    }

    // ---- desenho ----
    function cruz(p, cell, ox, oy, cor, largura, tracejado) {
      ctx.strokeStyle = cor; ctx.lineWidth = largura; ctx.setLineDash(tracejado);
      ctx.strokeRect(ox - 1, oy + p * cell, N * cell + 2, cell);
      ctx.strokeRect(ox + p * cell, oy - 1, cell, N * cell + 2);
    }
    function desenharCelulas(cell, ox, oy) {
      ctx.fillStyle = '#f7f7f5'; ctx.fillRect(MARGEM, MARGEM, S, S);
      ctx.fillStyle = '#d9d9d9';
      for (let p = 0; p < N; p++) ctx.fillRect(ox + p * cell, oy + p * cell, cell, cell);
      const w = Math.max(cell, 0.9);
      const pinta = (l, cor) => {
        ctx.fillStyle = cor;
        ctx.fillRect(ox + pos[l[1]] * cell, oy + pos[l[0]] * cell, w, w);
        ctx.fillRect(ox + pos[l[0]] * cell, oy + pos[l[1]] * cell, w, w);
      };
      ligApagadas.forEach(l => pinta(l, COR_APAGADO));
      ligAcesas.forEach(l => pinta(l, seq(l[2])));
      if (!destLeve) destacados.forEach(id => cruz(pos[id], cell, ox, oy, COR_DESTAQUE, 1.6, []));
      if (hov) {
        if (hov.i !== null) cruz(hov.i, cell, ox, oy, '#555', 1, [3, 2]);
        if (hov.j !== null) cruz(hov.j, cell, ox, oy, '#555', 1, [3, 2]);
      }
      ctx.setLineDash([]);
    }
    function desenharMargens(cell, ox, oy) {
      // faixa de cor do gênero (apagada se o autor está apagado) e nomes só com a célula grande (zoom semântico)
      ctx.font = '10px system-ui'; ctx.fillStyle = '#222';
      ordem.forEach((id, p) => {
        const y = oy + p * cell, x = ox + p * cell;
        const cor = Estado.cor(nos[id].gp), alfa = acesos[id] ? 1 : 0.25;
        if (y + cell >= MARGEM && y <= MARGEM + S) {
          ctx.globalAlpha = alfa; ctx.fillStyle = cor; ctx.fillRect(MARGEM - 9, y, 6, Math.max(cell, 0.8));
          if (cell >= ROTULO_MIN_CELULA) {
            ctx.fillStyle = '#222'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
            ctx.save(); ctx.beginPath(); ctx.rect(0, MARGEM, MARGEM, S); ctx.clip();
            ctx.fillText(nos[id].nome.slice(0, 20), MARGEM - 12, y + cell / 2); ctx.restore();
          }
        }
        if (x + cell >= MARGEM && x <= MARGEM + S) {
          ctx.globalAlpha = alfa; ctx.fillStyle = cor; ctx.fillRect(x, MARGEM - 9, Math.max(cell, 0.8), 6);
          if (cell >= ROTULO_MIN_CELULA) {
            ctx.save(); ctx.beginPath(); ctx.rect(MARGEM, 0, S, MARGEM); ctx.clip();
            ctx.translate(x + cell / 2, MARGEM - 12); ctx.rotate(-Math.PI / 2);
            ctx.fillStyle = '#222'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
            ctx.fillText(nos[id].nome.slice(0, 20), 0, 0); ctx.restore();
          }
        }
      });
      ctx.globalAlpha = 1;
      if (destLeve) marcarFaixas(cell, ox, oy);
    }
    // destaque de um grupo (ex.: gênero): só um contorno fino nas faixas de margem dos autores do grupo
    function marcarFaixas(cell, ox, oy) {
      ctx.strokeStyle = COR_DESTAQUE; ctx.lineWidth = 1; ctx.setLineDash([]);
      ctx.save(); ctx.beginPath(); ctx.rect(0, MARGEM, MARGEM, S); ctx.clip();
      destacados.forEach(id => ctx.strokeRect(MARGEM - 9.5, oy + pos[id] * cell, 7, Math.max(cell, 1.5)));
      ctx.restore(); ctx.save(); ctx.beginPath(); ctx.rect(MARGEM, 0, S, MARGEM); ctx.clip();
      destacados.forEach(id => ctx.strokeRect(ox + pos[id] * cell, MARGEM - 9.5, Math.max(cell, 1.5), 7));
      ctx.restore();
    }
    function desenhar() {
      agendado = false;
      if (!S) return;
      const dpr = window.devicePixelRatio || 1;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, lado, lado);
      const cell = tr.k * S / N, ox = tr.applyX(MARGEM), oy = tr.applyY(MARGEM);
      ctx.save(); ctx.beginPath(); ctx.rect(MARGEM, MARGEM, S, S); ctx.clip();
      desenharCelulas(cell, ox, oy);
      ctx.restore();
      desenharMargens(cell, ox, oy);
    }
    function agendar() {
      if (agendado) return;
      agendado = true;
      requestAnimationFrame(desenhar);
    }

    // ---- interação ----
    // célula {i, j} (posições na ordem atual) sob o ponto; nas margens, só a linha ou só a coluna (o outro é null)
    function celulaEm([x, y]) {
      const k = S / N, ate = MARGEM + S;
      const idx = v => Math.floor((v - MARGEM) / k);
      const noRange = v => v >= 0 && v < N;
      const dentroX = x >= MARGEM && x <= ate, dentroY = y >= MARGEM && y <= ate;
      if (dentroX && dentroY) {
        const i = idx(tr.invertY(y)), j = idx(tr.invertX(x));
        return noRange(i) && noRange(j) ? { i, j } : null;
      }
      if (x < MARGEM && dentroY) { const i = idx(tr.invertY(y)); return noRange(i) ? { i, j: null } : null; }
      if (y < MARGEM && dentroX) { const j = idx(tr.invertX(x)); return noRange(j) ? { i: null, j } : null; }
      return null;
    }
    function dica(c) {
      const a = c.i === null ? null : nos[ordem[c.i]], b = c.j === null ? null : nos[ordem[c.j]];
      const ficha = d => `<b>${e(d.nome)}</b><br>${d.n} obra(s) · ${e(d.gp)} · ${d.grau} ligações`;
      if (!a || !b || a === b) return ficha(a || b);
      const l = lig.get(a.id + ',' + b.id);
      if (!l) return `<b>${e(a.nome)}</b> × <b>${e(b.nome)}</b><br>sem ligação direta`;
      return `<b>${e(a.nome)}</b> × <b>${e(b.nome)}</b><br>similaridade ${UI.nota(l[2])}` +
        `<br>em comum: ${e(l[3].join(', ') || '–')}`;
    }
    function aoMover(ev) {
      const c = celulaEm(d3.pointer(ev, canvas));
      hov = c; agendar();
      if (!c) { UI.dica.esconder(); aoMudarDestaque(null); return; }
      UI.dica.mostrar(dica(c), ev);
      aoMudarDestaque(nos[ordem[c.i ?? c.j]].akey);
    }
    function aoSair() {
      hov = null; UI.dica.esconder(); aoMudarDestaque(null); agendar();
    }
    const zoom = d3.zoom().scaleExtent([1, ZOOM_MAX]).on('zoom', ev => { tr = ev.transform; agendar(); });
    d3.select(canvas).call(zoom).on('mousemove', aoMover).on('mouseleave', aoSair);

    // ---- API da matriz ----
    return {
      // define o tamanho (quadrado) e recria o zoom para a nova área
      dimensionar(novoLado) {
        // guarda o zoom relativo e o centro (fração da matriz) para reaplicar depois do novo tamanho
        const antes = S ? { k: tr.k, u: (tr.invertX(MARGEM + S / 2) - MARGEM) / S, v: (tr.invertY(MARGEM + S / 2) - MARGEM) / S } : null;
        lado = novoLado; S = Math.max(100, lado - MARGEM - 4);
        const dpr = window.devicePixelRatio || 1;
        canvas.width = lado * dpr; canvas.height = lado * dpr;
        canvas.style.width = lado + 'px'; canvas.style.height = lado + 'px';
        zoom.extent([[MARGEM, MARGEM], [MARGEM + S, MARGEM + S]]).translateExtent([[MARGEM, MARGEM], [MARGEM + S, MARGEM + S]]);
        const alvo = antes ? d3.zoomIdentity.translate(MARGEM + S / 2 - antes.k * (MARGEM + antes.u * S),
          MARGEM + S / 2 - antes.k * (MARGEM + antes.v * S)).scale(antes.k) : d3.zoomIdentity;
        tr = alvo;
        d3.select(canvas).call(zoom.transform, alvo);
        agendar();
      },
      ordenar(criterio) { ordenar(criterio); agendar(); },
      filtro() { acesos = autoresAcesos(nos); classificarLigacoes(); agendar(); },
      destaque(akeys, leve) {
        destLeve = leve;
        destacados = new Set(nos.filter(n => akeys.has(n.akey)).map(n => n.id));
        agendar();
      },
      contagem() { return { acesos: acesos.filter(Boolean).length, ligacoes: ligAcesas.length }; },
      inicializar(criterio) { classificarLigacoes(); ordenar(criterio); },
    };
  }

  // ---------- mapas de calor (SVG) ----------
  function criarMapa(raiz, mapa, generos, aoClicarGenero, aoPassar) {
    const caixa = d3.select(raiz).append('div').attr('class', 'mt-mapa');
    caixa.append('h3').text(mapa.titulo);
    const nota = caixa.append('div').attr('class', 'nota-visao');
    const svg = caixa.append('svg');
    const e = UI.esc;
    const colunas = mapa.faixas.rotulos;
    const ML = 140, MT = 18;
    let dim = null, celulasSel = null, contornos = null, rotulos = null, ultimo = null;

    function construir(largura, altLinha) {
      const cw = (largura - ML - 4) / colunas.length;
      dim = { cw, rh: altLinha, largura };
      svg.selectAll('*').remove();
      svg.attr('width', largura).attr('height', MT + generos.length * altLinha + 2);
      const g = svg.append('g').attr('transform', `translate(${ML},${MT})`);
      g.selectAll('.col').data(colunas).join('text').attr('x', (_, j) => j * cw + cw / 2).attr('y', -6)
        .attr('text-anchor', 'middle').attr('font-size', 11).text(d => d);
      const linhas = g.selectAll('.lin').data(generos).join('g').attr('transform', (_, i) => `translate(0,${i * altLinha + altLinha / 2})`)
        .style('cursor', 'pointer').on('click', (_, gp) => aoClicarGenero(gp))
        .on('mouseenter', (_, gp) => aoPassar(gp)).on('mouseleave', () => { UI.dica.esconder(); aoPassar(null); });
      linhas.append('circle').attr('cx', -ML + 6).attr('r', 5).attr('fill', gp => Estado.cor(gp)).attr('stroke', '#333');
      rotulos = linhas.append('text').attr('x', -8).attr('text-anchor', 'end').attr('dy', '.32em').attr('font-size', 11).text(gp => gp);
      const dados = generos.flatMap((gp, r) => colunas.map((_, c) => ({ gp, r, c })));
      celulasSel = g.selectAll('.cel').data(dados).join('g').attr('transform', d => `translate(${d.c * cw},${d.r * altLinha})`)
        .style('cursor', 'pointer');
      celulasSel.append('rect').attr('class', 'base').attr('x', 1).attr('y', 1).attr('width', cw - 2).attr('height', altLinha - 2);
      celulasSel.append('rect').attr('class', 'dest').attr('x', 1).attr('y', 1).attr('width', cw - 2).attr('height', altLinha - 2)
        .attr('fill', 'none').attr('stroke', 'none').style('pointer-events', 'none');
      celulasSel.append('text').attr('class', 'v').attr('x', cw / 2).attr('text-anchor', 'middle').attr('font-size', 11);
      celulasSel.append('text').attr('class', 'n').attr('x', cw / 2).attr('text-anchor', 'middle').attr('font-size', 8.5);
      contornos = g.selectAll('.contorno').data(generos).join('rect').attr('class', 'contorno')
        .attr('x', 0).attr('y', (_, i) => i * altLinha).attr('width', colunas.length * cw).attr('height', altLinha)
        .attr('fill', 'none').style('pointer-events', 'none');
      ultimo = null;
    }

    return {
      construir,
      // pinta as células com os dados e a escala atuais; `ctx` = {media, cor}
      atualizar(agregado, ctx) {
        ultimo = { agregado, ctx };
        const { celulas, n } = agregado, { rh } = dim;
        nota.text(`n = ${UI.num(n)} obras com nota ${mapa.rotuloN}`);
        // linhas sem nenhuma nota: rótulo em cinza (o texto curto não invade a bolinha de cor; a dica explica)
        rotulos.text((gp, r) => (celulas[r].every(c => c.v === null) ? `${gp} (–)` : gp))
          .attr('fill', (gp, r) => (celulas[r].every(c => c.v === null) ? '#999' : null));
        celulasSel.each(function (d) {
          const c = celulas[d.r][d.c], s = d3.select(this);
          const vazio = c.v === null, fundo = vazio ? '#efefed' : ctx.cor(c.v);
          s.select('rect.base').attr('fill', fundo)
            .attr('stroke', vazio ? 'none' : c.n < N_MIN_CONFIAVEL ? '#444' : 'rgba(0,0,0,.35)')
            .attr('stroke-width', !vazio && c.n < N_MIN_CONFIAVEL ? 1 : 0.5)
            .attr('stroke-dasharray', !vazio && c.n < N_MIN_CONFIAVEL ? '3 2' : null);
          // linha baixa: valor e n na mesma linha; linha alta: n embaixo do valor
          const compacto = rh < 24;
          s.select('.v').attr('y', vazio || compacto ? rh / 2 + 4 : rh / 2 - 2).attr('fill', vazio ? '#999' : corTexto(fundo))
            .text(vazio ? '–' : compacto ? `${UI.nota(c.v)}  n=${c.n}` : UI.nota(c.v));
          s.select('.n').attr('y', rh / 2 + 9).attr('fill', vazio ? 'none' : corTexto(fundo)).text(vazio || compacto ? '' : `n=${c.n}`);
        });
        celulasSel.on('mousemove', (ev, d) => {
          const c = celulas[d.r][d.c];
          UI.dica.mostrar(`<b>${e(d.gp)}</b> · ${e(colunas[d.c])}<br>` + (c.v === null ? 'sem notas'
            : `nota média ${UI.nota(c.v)} (média geral ${UI.nota(ctx.media)})<br>${c.n} obra(s)` +
              (c.n < N_MIN_CONFIAVEL ? ' · poucos dados' : '')), ev);
        }).on('mouseenter', (_, d) => aoPassar(d.gp)).on('mouseleave', () => { UI.dica.esconder(); aoPassar(null); })
          .on('click', (_, d) => aoClicarGenero(d.gp));
      },
      // contornos: destaque (preto, 2,5px) sobre seleção (--selecao, 2px); linhas fora da seleção esmaecem
      // células (gênero × faixa) que contêm obras dadas, como conjunto de chaves "r,c" (só obras com nota)
      celulasDe(obras) {
        const chaves = new Set();
        for (const o of obras) {
          const v = mapa.valor(o);
          if (o.nota === null || v === null) continue;
          chaves.add(generos.indexOf(o.gp) + ',' + faixaDe(v, mapa.faixas.limites));
        }
        return chaves;
      },
      marcar(selecionados, destacados, celulasDest) {
        if (!contornos) return;
        celulasSel.select('rect.dest').attr('stroke', d => (celulasDest.has(d.r + ',' + d.c) ? 'var(--destaque)' : 'none'))
          .attr('stroke-width', 2.5);
        const filtrando = selecionados.size > 0;
        contornos.attr('stroke', gp => destacados.has(gp) ? 'var(--destaque)' : selecionados.has(gp) ? 'var(--selecao)' : 'none')
          .attr('stroke-width', gp => destacados.has(gp) ? 2.5 : selecionados.has(gp) ? 2 : 0);
        celulasSel.style('opacity', d => (filtrando && !selecionados.has(d.gp) ? 0.3 : 1));
        rotulos.attr('font-weight', gp => (destacados.has(gp) || selecionados.has(gp) ? 700 : 400))
          .style('opacity', gp => (filtrando && !selecionados.has(gp) ? 0.4 : 1));
      },
      refazer() { if (ultimo) this.atualizar(ultimo.agregado, ultimo.ctx); },
    };
  }

  let redesenharAoMudarTamanho = null;   // preenchido por montar

  // ---------- visão ----------
  VISOES.matriz = {
    redimensionar() { if (redesenharAoMudarTamanho) redesenharAoMudarTamanho(); },
    montar(el) {
      if (!document.getElementById('css-matriz')) {
        const st = document.createElement('style');
        st.id = 'css-matriz';
        st.textContent = CSS;
        document.head.appendChild(st);
      }
      if (!window.DADOS.matriz) { el.innerHTML = '<p class="nota-visao">Dados da matriz não gerados: rode <code>python gerar_dados.py matriz</code>.</p>'; return; }
      const dados = prepararMatriz(window.DADOS.matriz);
      const generos = Estado.meta.generos;

      el.innerHTML = `<h2>Matriz de adjacência dos autores e nota média por gênero</h2>
        <div class="nota-visao" id="mt-nota"></div>
        <div class="mt-barra">
          <label>Ordenar a matriz por <select id="mt-ord">${Object.entries(ORDENACOES)
            .map(([k, r]) => `<option value="${k}">${r}</option>`).join('')}</select></label>
        </div>`;
      const corpo = UI.corpo(el);
      corpo.classList.add('mt-corpo');
      corpo.innerHTML = `
          <div class="mt-esq">
            <h3>Matriz de adjacência (cor = similaridade; cinza = autor fora do filtro; dê zoom com a roda do mouse para ler os nomes)</h3>
            <canvas></canvas>
            <div class="mt-escala"><span id="mt-wmin"></span><span class="mt-barra-cor" id="mt-grad"></span><span id="mt-wmax"></span>
              <span>similaridade entre autores</span></div>
          </div>
          <div class="mt-dir">
            <div id="mt-mapas"></div>
            <div class="mt-escala"><span id="mt-lo"></span><span class="mt-barra-cor" id="mt-gradnota"><b></b></span><span id="mt-hi"></span></div>
            <div class="mt-leg" id="mt-leg"></div>
          </div>`;

      // ---- matriz ----
      const matriz = criarMatriz(el.querySelector('canvas'), dados, akey => Estado.destacar(akey === null ? null : 'autor', akey));
      const esq = el.querySelector('.mt-esq'), dir = el.querySelector('.mt-dir');
      matriz.inicializar('genero');
      el.querySelector('#mt-ord').addEventListener('change', ev => matriz.ordenar(ev.target.value));
      const seq = d3.scaleSequential(d3.interpolateCividis).domain([0, 1]);
      el.querySelector('#mt-grad').style.background = `linear-gradient(90deg,${d3.range(0, 1.01, 0.1).map(seq).join(',')})`;
      el.querySelector('#mt-wmin').textContent = UI.nota(dados.wmin);
      el.querySelector('#mt-wmax').textContent = UI.nota(dados.wmax);

      // ---- mapas de calor ----
      const clicar = gp => Estado.alternar('generos', gp, 'matriz');
      const passar = gp => Estado.destacar(gp === null ? null : 'genero', gp);
      const mapas = MAPAS.map(m => ({ def: m, vis: criarMapa(el.querySelector('#mt-mapas'), m, generos, clicar, passar) }));
      let destacadosAutores = new Set(), destacadosGeneros = new Set();
      const celulasDestaque = new Map(mapas.map(m => [m, new Set()]));

      // recalcula os mapas a partir do filtro geral completo (inclusive gêneros: esta aba também se filtra)
      function atualizarMapas() {
        const obras = Estado.filtradas();
        const { media, n } = mediaDeNotas(obras);
        const agregados = mapas.map(m => agregar(obras, m.def, generos));
        const desvio = media === null ? DESVIO_MIN : Math.max(DESVIO_MIN, d3.max(agregados.flatMap(a =>
          a.celulas.flat().filter(c => c.v !== null).map(c => Math.abs(c.v - media)))) || 0);
        const cor = media === null ? () => '#efefed' : escalaNota(media, desvio);
        mapas.forEach((m, i) => m.vis.atualizar(agregados[i], { media, cor }));
        marcar();
        legendaMapas(media, desvio, n, obras.length);
      }
      const marcar = () => mapas.forEach(m => m.vis.marcar(Estado.filtros.generos, destacadosGeneros, celulasDestaque.get(m)));

      function legendaMapas(media, desvio, nNota, nObras) {
        const f = v => UI.nota(v);
        el.querySelector('#mt-lo').textContent = media === null ? '' : f(media - desvio);
        el.querySelector('#mt-hi').textContent = media === null ? '' : f(media + desvio);
        const barra = el.querySelector('#mt-gradnota');
        barra.style.background = `linear-gradient(90deg,${d3.range(0, 1.01, 0.1).map(interpolador).join(',')})`;
        el.querySelector('#mt-leg').innerHTML = media === null
          ? (nObras === 0 ? UI.VAZIO : 'Nenhuma obra com nota passa no filtro atual.')
          : `Centro da escala = média geral das obras filtradas: <b>${f(media)}</b> (${UI.num(nNota)} obras com nota, de ${UI.num(nObras)} filtradas). ` +
            `Roxo = abaixo da média, laranja = acima. “Até 1899” inclui obras anteriores a 1000 e a.C. Borda tracejada = menos de ${N_MIN_CONFIAVEL} obras; cinza = sem obras. ` +
            `Clique numa linha para filtrar por gênero principal.`;
      }

      // ---- tamanho: matriz quadrada à esquerda, mapas à direita ----
      function dimensionar() {
        const { largura: W, altura: H } = UI.area(corpo);
        const lado = Math.max(MARGEM + 60, Math.min(H - 56, Math.round(W * 0.48)));
        esq.style.width = lado + 'px';      // a coluna da matriz tem a largura do canvas; o título quebra linha
        matriz.dimensionar(lado);
        // mapas: largura e altura medidas na coluna da direita, já com o layout feito
        const larguraMapas = Math.max(320, dir.clientWidth - 4);
        const construirTodos = altLinha => {
          mapas.forEach(m => m.vis.construir(larguraMapas, altLinha));
          atualizarMapas();
        };
        let altLinha = Math.max(LINHA_MIN, Math.min(LINHA_MAX, Math.floor((dir.clientHeight - 170) / (2 * generos.length))));
        construirTodos(altLinha);
        const sobra = dir.scrollHeight - dir.clientHeight;   // se ainda estourar, reduz as linhas
        if (sobra > 1 && altLinha > LINHA_MIN) {
          altLinha = Math.max(LINHA_MIN, altLinha - Math.ceil(sobra / (2 * generos.length)));
          construirTodos(altLinha);
        }
      }

      function atualizarNota() {
        const c = matriz.contagem();
        el.querySelector('#mt-nota').textContent =
          `Matriz: n = ${UI.num(dados.nos.length)} autores com ligação (de ${UI.num(window.DADOS.matriz.n_autores)}), ` +
          `${UI.num(dados.ligacoes.length)} ligações; ${UI.num(c.acesos)} autores acesos pelo filtro geral. ` +
          `Mapas: só obras com nota (e com o atributo da coluna).`;
      }

      // ---- eventos do estado ----
      Estado.on('filtro', () => { matriz.filtro(); atualizarNota(); atualizarMapas(); });
      Estado.on('destaque', info => {
        // autores: os do destaque mais os das obras destacadas (ex.: mouse numa linha de gênero dos mapas)
        destacadosAutores = new Set(info ? info.autores : []);
        const obrasDest = info ? [...info.obras].map(id => Estado.porId.get(id)).filter(Boolean) : [];
        obrasDest.forEach(o => { if (o.akey) destacadosAutores.add(o.akey); });
        destacadosGeneros = new Set(info ? info.generos : []);
        mapas.forEach(m => celulasDestaque.set(m, m.vis.celulasDe(obrasDest)));
        matriz.destaque(destacadosAutores, !!info && info.tipo !== 'autor' && info.tipo !== 'obra');
        marcar();
      });

      redesenharAoMudarTamanho = dimensionar;
      matriz.filtro();
      atualizarNota();
      dimensionar();
    },
  };
})();
