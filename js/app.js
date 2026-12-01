// Monta as visões, troca de aba e mostra o resumo do filtro geral.
(function () {
  const ABAS = {
    principal: ['consulta', 'generos', 'tempo', 'mapa', 'dispersao', 'lista'],
    tsne: ['tsne'], treemap: ['treemap'], rede: ['rede'], matriz: ['matriz'],
  };
  const montadas = new Set();

  function montar(nome) {
    if (montadas.has(nome)) return;
    const visao = VISOES[nome], el = document.getElementById('v-' + nome);
    montadas.add(nome);
    if (!visao) {
      el.innerHTML = `<p class="nota-visao">Visão "${nome}" ainda não implementada.</p>`;
      return;
    }
    try {
      visao.montar(el);
      // o tamanho que a visão usou ao se desenhar (antes de notas e legendas que quebram linha mudarem o corpo)
      const svg = el.querySelector('.corpo > svg, .corpo > canvas');
      if (svg) medidaNaMontagem.set(nome, `${svg.clientWidth}x${svg.clientHeight}`);
    } catch (erro) {
      console.error(erro);
      el.innerHTML = `<p class="nota-visao">Erro ao montar a visão "${nome}": ${UI.esc(erro.message)}</p>`;
      return;
    }
    observar(nome, el);
  }

  // Redesenha uma visão quando o tamanho dela muda (janela, chips do resumo, troca de aba).
  // Abas escondidas têm tamanho 0: nada é feito até que voltem a aparecer.
  // Observa o div.corpo (a área de desenho), que também muda quando título ou notas quebram de linha.
  const observador = new ResizeObserver(entradas => {
    for (const { target } of entradas) {
      const nome = nomeDe.get(target), anterior = tamanhos.get(target);
      const atual = `${target.clientWidth}x${target.clientHeight}`;
      tamanhos.set(target, atual);
      // a 1ª notificação vem logo após montar: redesenha se o corpo mudou depois que a visão se mediu
      if (anterior === atual || target.clientWidth === 0) continue;
      clearTimeout(esperas.get(nome));
      esperas.set(nome, setTimeout(() => VISOES[nome]?.redimensionar?.(), 150));
    }
  });
  const nomeDe = new Map(), tamanhos = new Map(), esperas = new Map(), medidaNaMontagem = new Map();
  function observar(nome, el) {
    const alvo = el.querySelector(':scope > .corpo') || el;
    nomeDe.set(alvo, nome);
    tamanhos.set(alvo, medidaNaMontagem.get(nome));
    observador.observe(alvo);
  }

  // as abas só são montadas quando abertas pela primeira vez (escondidas, não têm tamanho)
  function abrir(aba) {
    document.querySelectorAll('#abas button').forEach(b => b.classList.toggle('ativa', b.dataset.aba === aba));
    document.querySelectorAll('.aba').forEach(s => s.classList.toggle('ativa', s.id === 'aba-' + aba));
    UI.dica.esconder();
    Estado.destacar(null);
    ABAS[aba].forEach(montar);
  }
  document.querySelectorAll('#abas button').forEach(b => b.addEventListener('click', () => abrir(b.dataset.aba)));

  // ---- resumo: quantas obras passam e quais filtros estão ligados ----
  const ROTULOS = {
    generos: v => `gênero: ${[...v].join(', ')}`,
    paises: v => `país: ${[...v].join(', ')}`,
    periodo: ([a, b]) => a === b ? Estado.rotuloDecada(a) : `${Estado.rotuloDecada(a)} a ${Estado.rotuloDecada(b)}`,
    paginas: ([a, b]) => `${UI.num(a)}–${UI.num(b)} páginas`,
    notaMin: v => `nota ≥ ${UI.nota(v)}`,
    avalMin: v => `≥ ${UI.num(v)} avaliações`,
    busca: () => `busca: “${Estado.buscaDigitada}”`,
  };

  function resumo() {
    const n = Estado.filtradas().length;
    document.getElementById('contagem').textContent = `${UI.num(n)} de ${UI.num(Estado.meta.n_obras)} obras`;
    const chips = d3.select('#chips').selectAll('.chip')
      .data(Object.keys(ROTULOS).filter(Estado.ligado), k => k)
      .join(ent => {
        const c = ent.append('span').attr('class', 'chip');
        c.append('span');
        c.append('button').attr('type', 'button').attr('title', 'remover este filtro').text('×')
          .on('click', (_, k) => Estado.desligar(k, 'resumo'));
        return c;
      });
    chips.select('span').text(k => ROTULOS[k](Estado.filtros[k])).attr('title', k => ROTULOS[k](Estado.filtros[k]));
    document.getElementById('limpar').disabled = !Object.keys(ROTULOS).some(Estado.ligado);
  }
  Estado.on('filtro', resumo);
  document.getElementById('limpar').addEventListener('click', () => Estado.limpar('resumo'));

  resumo();
  abrir('principal');
})();
