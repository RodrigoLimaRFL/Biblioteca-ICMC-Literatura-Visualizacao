// Aba "Rede de autores" (Frente 1 da entrega 1): autores ligados por similaridade de assuntos e gêneros.
// Dados: window.DADOS.rede = { n_autores, nos: [{akey, nome, n, gp, obras}], ligacoes: [[a, b, similaridade]] }.
// A posição dos nós é calculada uma vez (simulação de forças até estabilizar); o filtro geral só muda as cores.
(function () {
  // ---------- constantes ----------
  const RAIO_BASE = 3, RAIO_POR_RAIZ = 2;          // raio do nó = 3 + 2·√(nº de obras)
  const ZOOM_MAX = 14, ZOOM_MIN_REL = 0.5;         // zoom relativo ao enquadramento inicial
  const ROTULO_ZOOM = { muitas: 2, poucas: 3.2 };  // zoom relativo a partir do qual os nomes aparecem
  const FISHEYE = { raio: 150, distorcao: 4 };
  const OPAC_ARESTA = { normal: 0.3, foco: 0.9, fundo: 0.08, apagada: 0.04 };

  const CSS = `
    #v-rede .rd-barra { display: flex; flex-wrap: wrap; gap: 6px 14px; align-items: center; margin: 4px 0; }
    #v-rede .rd-leg { display: inline-flex; align-items: center; gap: 4px; cursor: pointer; user-select: none; }
    #v-rede .rd-leg i { width: 12px; height: 12px; border-radius: 50%; border: 1px solid #333; display: inline-block; }
    #v-rede .rd-leg.fora { opacity: .35; }
    #v-rede .rd-leg.sel { font-weight: 700; }
    #v-rede svg { display: block; width: 100%; height: 100%; }
    #v-rede .rd-lado { position: absolute; right: 6px; top: 6px; width: 280px; max-height: 70%; overflow: auto;
      background: var(--painel); border: 1px solid var(--borda); border-radius: 6px; padding: 8px 10px; display: none; }
    #v-rede .rd-lado ul { padding-left: 16px; margin: 6px 0 0; }
    #v-rede .rd-lado li.apagada { color: #999; }
    #v-rede .rd-lado .fechar { float: right; border: 0; background: none; cursor: pointer; font-size: 15px; color: var(--suave); }
    #v-rede .rd-aviso { position: absolute; left: 0; right: 0; top: 40%; text-align: center; color: var(--suave); pointer-events: none; display: none; }
  `;

  // ---------- preparo dos dados ----------
  function prepararGrafo(dados) {
    const nos = dados.nos.map((d, i) => ({ ...d, id: i, r: RAIO_BASE + RAIO_POR_RAIZ * Math.sqrt(d.n) }));
    const ligs = dados.ligacoes.map(([a, b, w]) => ({ source: a, target: b, w }));
    const vizinhos = nos.map(() => new Set());
    dados.ligacoes.forEach(([a, b]) => { vizinhos[a].add(b); vizinhos[b].add(a); });
    return { nos, ligs, vizinhos };
  }

  // roda a simulação de forças até estabilizar; as posições ficam em nó.x / nó.y (coordenadas do mundo)
  function calcularPosicoes(nos, ligs) {
    const sim = d3.forceSimulation(nos)
      .force('link', d3.forceLink(ligs).distance(l => 40 - 25 * l.w).strength(l => Math.min(1, 0.3 + l.w)))
      .force('charge', d3.forceManyBody().strength(-45))
      .force('x', d3.forceX().strength(0.04)).force('y', d3.forceY().strength(0.04))
      .force('collide', d3.forceCollide(d => d.r + 1.5))
      .stop();
    sim.tick(Math.ceil(Math.log(sim.alphaMin()) / Math.log(1 - sim.alphaDecay())));
  }

  // enquadra todos os nós na área de desenho
  function enquadramento(nos, W, H) {
    const x0 = d3.min(nos, d => d.x - d.r), x1 = d3.max(nos, d => d.x + d.r);
    const y0 = d3.min(nos, d => d.y - d.r), y1 = d3.max(nos, d => d.y + d.r);
    const k = 0.94 * Math.min(W / (x1 - x0), H / (y1 - y0));
    return d3.zoomIdentity.translate(W / 2 - k * (x0 + x1) / 2, H / 2 - k * (y0 + y1) / 2).scale(k);
  }

  // ---------- filtro ----------
  // autor aceso = pelo menos uma obra dele passa no filtro geral
  const autoresAcesos = nos => nos.map(n => n.obras.some(id => Estado.passa(Estado.porId.get(id))));

  // ---------- fisheye (lente de aumento em torno do mouse) ----------
  function fisheye(x, y, foco) {
    const dx = x - foco[0], dy = y - foco[1], dd = Math.hypot(dx, dy), { raio: R, distorcao: q } = FISHEYE;
    if (!dd || dd >= R) return { x, y, k: 1 };
    const k0 = Math.exp(q), a = k0 / (k0 - 1) * R, b = q / R;
    const k = a * (1 - Math.exp(-dd * b)) / dd * 0.75 + 0.25;
    return { x: foco[0] + dx * k, y: foco[1] + dy * k, k };
  }

  // autores destacados: os do destaque mais os autores das obras destacadas (ex.: mouse numa barra de gênero)
  function autoresDoDestaque(info) {
    const s = new Set(info ? info.autores : []);
    if (info) for (const id of info.obras) { const a = Estado.porId.get(id)?.akey; if (a) s.add(a); }
    return s;
  }
  // destaque de um autor ou de uma obra: contorno forte; destaque de um grupo: contorno leve
  const destaqueLeve = info => !!info && info.tipo !== 'autor' && info.tipo !== 'obra';

  let redesenharAoMudarTamanho = null;   // preenchido por montar

  // ---------- visão ----------
  VISOES.rede = {
    redimensionar() { if (redesenharAoMudarTamanho) redesenharAoMudarTamanho(); },
    montar(el) {
      if (!document.getElementById('css-rede')) {
        const st = document.createElement('style');
        st.id = 'css-rede';
        st.textContent = CSS;
        document.head.appendChild(st);
      }
      const dados = window.DADOS.rede;
      if (!dados) { el.innerHTML = '<p class="nota-visao">Dados da rede não gerados: rode <code>python gerar_dados.py rede</code>.</p>'; return; }
      const { nos, ligs, vizinhos } = prepararGrafo(dados);
      const e = UI.esc;

      el.innerHTML = `<h2>Rede de autores por similaridade de assuntos e gêneros</h2>
        <div class="nota-visao" id="rd-nota"></div>
        <div class="rd-barra">
          <label><input type="checkbox" id="rd-fe"> Fisheye</label>
          <button type="button" id="rd-rst">Resetar zoom</button>
          <span id="rd-leg"></span>
        </div>`;
      const quadro = UI.corpo(el);
      quadro.innerHTML = `<svg></svg><div class="rd-aviso">${UI.VAZIO}</div><div class="rd-lado"></div>`;
      const svg = d3.select(quadro).select('svg');
      const lado = d3.select(quadro).select('.rd-lado');
      const aviso = d3.select(quadro).select('.rd-aviso');

      calcularPosicoes(nos, ligs);

      // ---- estado local ----
      let W = 0, H = 0, tr = d3.zoomIdentity, kBase = 1;
      let acesos = autoresAcesos(nos), sel = null, sobre = null, lente = null, lenteLigada = false, agendado = false;
      let destacados = new Set(), leve = false;    // akey dos autores destacados (por outra visão ou pelo próprio mouse)

      // ---- camadas SVG ----
      const gArestas = svg.append('g'), gNos = svg.append('g'), gTexto = svg.append('g').style('pointer-events', 'none');
      const arestas = gArestas.selectAll('line').data(ligs).join('line').attr('stroke', '#777');
      const circulos = gNos.selectAll('circle').data(nos).join('circle').style('cursor', 'pointer');
      const textos = gTexto.selectAll('text').data(nos).join('text')
        .attr('font-size', 11).attr('text-anchor', 'middle').attr('fill', '#111')
        .attr('paint-order', 'stroke').attr('stroke', '#fff').attr('stroke-width', 3).text(d => d.nome);

      // ---- geometria ----
      function posicionar(d) {
        const p = fisheye(tr.applyX(d.x), tr.applyY(d.y), lente || [Infinity, Infinity]);
        d.sx = p.x; d.sy = p.y; d.lk = p.k;
        d.rr = d.r * Math.sqrt(tr.k / kBase) * Math.min(p.k, 3);
        d.dest = destacados.has(d.akey);
        if (d.dest && !leve) d.rr += 3;
      }

      // nó em foco para o realce dos vizinhos: o do mouse, senão o clicado
      const foco = () => sobre || sel;

      function desenhar() {
        agendado = false;
        nos.forEach(posicionar);
        const f = foco(), temDest = destacados.size > 0;
        arestas.attr('x1', l => l.source.sx).attr('y1', l => l.source.sy).attr('x2', l => l.target.sx).attr('y2', l => l.target.sy)
          .attr('stroke-width', l => 0.5 + 2 * l.w)
          .attr('stroke-opacity', l => {
            if (!(acesos[l.source.id] && acesos[l.target.id])) return OPAC_ARESTA.apagada;
            if (!f) return OPAC_ARESTA.normal;
            return l.source === f || l.target === f ? OPAC_ARESTA.foco : OPAC_ARESTA.fundo;
          });
        circulos.attr('cx', d => d.sx).attr('cy', d => d.sy).attr('r', d => d.rr)
          .style('fill', d => acesos[d.id] ? Estado.cor(d.gp) : 'var(--apagado)')
          .style('stroke', d => d.dest ? 'var(--destaque)' : acesos[d.id] ? 'rgba(0,0,0,.45)' : '#bbb')
          .style('stroke-width', d => d.dest ? (leve ? 1.5 : 2.5) : 0.5)
          .style('opacity', d => {
            if (!acesos[d.id]) return 0.6;
            if (f && d !== f && !vizinhos[f.id].has(d.id)) return 0.15;
            return temDest && !d.dest ? 0.45 : 1;
          });
        // zoom semântico: o nome aparece só quando a câmera se aproxima (autores com mais obras, antes)
        const kRel = tr.k / kBase;
        textos.attr('x', d => d.sx).attr('y', d => d.sy - d.rr - 3)
          .attr('display', d => acesos[d.id] && (kRel >= (d.n >= 4 ? ROTULO_ZOOM.muitas : ROTULO_ZOOM.poucas) ||
            d.lk > 2 || d === sel || d === sobre || d.dest) ? null : 'none');
      }
      function agendar() {
        if (agendado) return;
        agendado = true;
        requestAnimationFrame(desenhar);
      }

      // ---- zoom e fisheye ----
      const zoom = d3.zoom().on('zoom', ev => { tr = ev.transform; agendar(); });
      // enquadra a rede; com `preservar`, mantém o zoom relativo e o centro (em coordenadas do mundo)
      function enquadrar(preservar) {
        const antes = preservar && W && H ? { rel: tr.k / kBase, cx: tr.invertX(W / 2), cy: tr.invertY(H / 2) } : null;
        ({ largura: W, altura: H } = UI.area(quadro));
        if (!W || !H) return;
        const t = enquadramento(nos, W, H);
        kBase = t.k;
        zoom.scaleExtent([kBase * ZOOM_MIN_REL, ZOOM_MAX]);
        const k = antes ? antes.rel * kBase : kBase;
        const alvo = antes ? d3.zoomIdentity.translate(W / 2 - k * antes.cx, H / 2 - k * antes.cy).scale(k) : t;
        svg.call(zoom).call(zoom.transform, alvo);
      }
      svg.on('mousemove', ev => { if (lenteLigada) { lente = d3.pointer(ev); agendar(); } })
        .on('mouseleave', () => { lente = null; agendar(); })
        .on('click', () => { sel = null; lado.style('display', 'none'); agendar(); });
      el.querySelector('#rd-fe').addEventListener('change', ev => { lenteLigada = ev.target.checked; if (!lenteLigada) lente = null; agendar(); });
      el.querySelector('#rd-rst').addEventListener('click', () => svg.transition().call(zoom.transform, enquadramento(nos, W, H)));

      // ---- interação com os nós ----
      function dicaAutor(d) {
        return `<b>${e(d.nome)}</b><br>${d.n} obra(s) · ${e(d.gp)}<br>${vizinhos[d.id].size} autores próximos`;
      }
      circulos
        .on('mouseenter', (ev, d) => { sobre = d; Estado.destacar('autor', d.akey); agendar(); })
        .on('mousemove', (ev, d) => UI.dica.mostrar(dicaAutor(d), ev))
        .on('mouseleave', () => { sobre = null; UI.dica.esconder(); Estado.destacar(null); agendar(); })
        .on('click', (ev, d) => { ev.stopPropagation(); sel = d; painel(d); agendar(); });

      function painel(d) {
        const obras = d.obras.map(id => Estado.porId.get(id)).sort((a, b) => (a.ano1 ?? 1e9) - (b.ano1 ?? 1e9));
        const passam = obras.filter(o => Estado.passa(o)).length;
        lado.style('display', 'block').html(
          `<button class="fechar" title="fechar">×</button><b>${e(d.nome)}</b>` +
          `<div style="color:var(--suave)">${d.n} obra(s) · ${e(d.gp)} · ${vizinhos[d.id].size} autores próximos` +
          (passam < d.n ? `<br>${passam} de ${d.n} passam no filtro geral` : '') + `</div>` +
          `<ul>${obras.map(o => `<li class="${Estado.passa(o) ? '' : 'apagada'}">${e(o.titulo)}` +
            `${o.ano1 !== null ? ` (${UI.ano(o.ano1)})` : ''}${o.nota !== null ? ` ★${UI.nota(o.nota)}` : ''}</li>`).join('')}</ul>`);
        lado.select('.fechar').on('click', () => { sel = null; lado.style('display', 'none'); agendar(); });
      }

      // ---- legenda de gênero (clicável: alterna o filtro geral) ----
      const generos = Estado.meta.generos.filter(g => nos.some(n => n.gp === g));
      const contagem = g => nos.filter(n => n.gp === g).length;
      const legenda = d3.select(el).select('#rd-leg').selectAll('span').data(generos).join('span').attr('class', 'rd-leg')
        .html(g => `<i style="background:${Estado.cor(g)}"></i>${e(g)} (${contagem(g)})`)
        .attr('title', 'clique para filtrar por este gênero principal')
        .on('click', (_, g) => Estado.alternar('generos', g, 'rede'));
      function atualizarLegenda() {
        const ativos = Estado.filtros.generos;
        legenda.classed('sel', g => ativos.has(g)).classed('fora', g => ativos.size > 0 && !ativos.has(g));
      }

      function atualizarNota() {
        const n = acesos.filter(Boolean).length;
        d3.select(el).select('#rd-nota').text(
          `n = ${UI.num(nos.length)} autores com ligação (de ${UI.num(dados.n_autores)} autores) · ${UI.num(ligs.length)} ligações · ` +
          `${UI.num(n)} acesos pelo filtro geral · obras sem autor principal ficam de fora · clique num nó para ver as obras`);
        aviso.style('display', n === 0 ? 'block' : 'none');
      }

      // ---- eventos do estado ----
      Estado.on('filtro', () => {
        acesos = autoresAcesos(nos);
        atualizarLegenda(); atualizarNota();
        if (sel) painel(sel);
        agendar();
      });
      Estado.on('destaque', info => {
        destacados = autoresDoDestaque(info); leve = destaqueLeve(info);
        agendar();
      });

      redesenharAoMudarTamanho = () => { enquadrar(true); agendar(); };
      atualizarLegenda(); atualizarNota();
      enquadrar();
      agendar();
    },
  };
})();
