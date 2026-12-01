// Estado compartilhado do site: o filtro geral e o destaque (ver CONTEXT.md).
// Todas as visões leem daqui e avisam aqui; nenhuma visão conversa diretamente com outra.
(function () {
  const { obras, meta } = window.DADOS.base;
  const porId = new Map(obras.map(o => [o.id, o]));

  const ACENTOS = new RegExp('[\\u0300-\\u036f]', 'g');
  const semAcento = s => s.normalize('NFD').replace(ACENTOS, '').toLowerCase().trim().replace(/\s+/g, ' ');
  const buscaDe = new Map(obras.map(o => [o.id, semAcento(`${o.titulo} ${o.autor || ''}`)]));

  // valor de cada filtro quando está desligado
  const VAZIO = {
    generos: () => new Set(),   // gênero principal (o.gp)
    paises: () => new Set(),    // país do autor (o.pais)
    periodo: () => null,        // [decadaIni, decadaFim], inclusive; ANTES_1800 = -1 vem antes de 1800
    paginas: () => null,        // [min, max]
    notaMin: () => null,
    avalMin: () => null,        // popularidade mínima (número de avaliações)
    busca: () => '',
  };
  const filtros = Object.fromEntries(Object.entries(VAZIO).map(([k, f]) => [k, f()]));

  // regra de cada filtro: true se a obra passa. Obras sem o atributo não passam quando o filtro está ligado.
  const REGRAS = {
    generos: (o, v) => v.has(o.gp),
    paises: (o, v) => v.has(o.pais),
    periodo: (o, [a, b]) => o.decada !== null && o.decada >= a && o.decada <= b,
    paginas: (o, [a, b]) => o.paginas !== null && o.paginas >= a && o.paginas <= b,
    notaMin: (o, v) => o.nota !== null && o.nota >= v,
    avalMin: (o, v) => o.n_aval !== null && o.n_aval >= v,
    busca: (o, v) => buscaDe.get(o.id).includes(v),
  };

  // um controle no extremo (nota 1, 0 avaliações, faixa de páginas inteira) é filtro desligado:
  // senão ele tiraria, sem o usuário perceber, as obras que não têm o atributo
  function normalizar(chave, valor) {
    if (chave === 'busca') return semAcento(valor || '');
    if (chave === 'notaMin' && valor !== null && valor <= 1) return null;
    if (chave === 'avalMin' && valor !== null && valor <= 0) return null;
    if (chave === 'paginas' && valor && valor[0] <= 0 && valor[1] >= meta.paginas_max) return null;
    return valor;
  }

  const ligado = k => {
    const v = filtros[k];
    return v instanceof Set ? v.size > 0 : v !== null && v !== '';
  };

  const ouvintes = { filtro: [], destaque: [] };
  let profundidade = 0;   // > 0 enquanto algum aviso está em andamento (avisos podem se aninhar)
  // um erro numa visão não pode impedir as outras de se atualizarem
  function avisar(evento, ...args) {
    profundidade++;
    try {
      for (const f of ouvintes[evento]) {
        try { f(...args); } catch (erro) { console.error(`erro num ouvinte de "${evento}":`, erro); }
      }
    } finally {
      profundidade--;
    }
  }

  let buscaDigitada = '';   // texto como o usuário digitou (o filtro guarda a versão sem acentos)
  let destaque = null;   // {tipo: 'obra'|'autor'|'pais'|'genero'|'decada', valor}

  window.Estado = {
    obras, meta, porId,

    // somente leitura: para mudar, use definir / alternar / desligar / limpar
    filtros,
    ligado,

    // Muda um filtro. `origem` é o nome da visão que mudou (vai junto no aviso).
    definir(chave, valor, origem) {
      if (!(chave in VAZIO)) throw new Error(`filtro desconhecido: ${chave}`);
      if (profundidade > 0) {
        // um ouvinte tentando mudar o filtro enquanto reage a um aviso geraria um laço
        console.warn(`Estado.definir('${chave}') ignorado: chamado de dentro de um aviso (origem: ${origem})`);
        return;
      }
      if (chave === 'busca') buscaDigitada = (valor || '').trim();
      filtros[chave] = normalizar(chave, valor);
      avisar('filtro', origem, chave);
    },

    // Liga ou desliga um valor num filtro de conjunto (generos, paises).
    alternar(chave, valor, origem) {
      const s = new Set(filtros[chave]);
      s.has(valor) ? s.delete(valor) : s.add(valor);
      this.definir(chave, s, origem);
    },

    get buscaDigitada() {
      return filtros.busca ? buscaDigitada : '';
    },

    desligar(chave, origem) {
      this.definir(chave, VAZIO[chave](), origem);
    },

    limpar(origem) {
      if (profundidade > 0) return console.warn('Estado.limpar ignorado: chamado de dentro de um aviso');
      for (const k in VAZIO) filtros[k] = VAZIO[k]();
      avisar('filtro', origem, null);
    },

    // A obra passa no filtro geral? `ignorar`: chave(s) de filtro desconsideradas. Uma visão passa as
    // chaves que ela própria controla, para não se filtrar (convenção do filtro cruzado).
    passa(o, ignorar = []) {
      const ign = Array.isArray(ignorar) ? ignorar : [ignorar];
      for (const k in REGRAS) if (ligado(k) && !ign.includes(k) && !REGRAS[k](o, filtros[k])) return false;
      return true;
    },

    filtradas(ignorar = []) {
      return obras.filter(o => this.passa(o, ignorar));
    },

    // ---- destaque (mouse sobre algo) ----
    destacar(tipo, valor) {
      // mudar o destaque enquanto as visões reagem a um aviso (ex.: brush sincronizado) é efeito colateral: ignora
      if (profundidade > 0) return;
      const novo = tipo === null ? null : { tipo, valor };
      if (JSON.stringify(novo) === JSON.stringify(destaque)) return;
      destaque = novo;
      avisar('destaque', this.destaqueInfo());
    },

    // O que deve acender, em conjuntos por tipo de entidade, ou null se nada está destacado.
    // Mouse sobre uma obra: a obra, o autor, o país, o gênero e a década dela.
    // Mouse sobre um grupo (país, gênero, década, autor): o próprio grupo e as obras dele que passam no filtro.
    // Visões agregadas (barras, área, mapa) mostram a parte destacada a partir de `obras`.
    destaqueInfo() {
      if (!destaque) return null;
      const { tipo, valor } = destaque;
      const info = { tipo, valor, obras: new Set(), autores: new Set(), paises: new Set(), generos: new Set(), decadas: new Set() };
      if (tipo === 'obra') {
        const o = porId.get(valor);
        if (!o) return null;
        info.obras.add(o.id);
        if (o.akey) info.autores.add(o.akey);
        if (o.pais) info.paises.add(o.pais);
        info.generos.add(o.gp);
        if (o.decada !== null) info.decadas.add(o.decada);
        return info;
      }
      const campo = { autor: 'akey', pais: 'pais', genero: 'gp', decada: 'decada' }[tipo];
      info[{ autor: 'autores', pais: 'paises', genero: 'generos', decada: 'decadas' }[tipo]].add(valor);
      for (const o of obras) if (o[campo] === valor && this.passa(o)) info.obras.add(o.id);
      return info;
    },

    // Inscreva-se só uma vez, em montar (não há "off"; redimensionar não deve chamar montar).
    on(evento, f) {
      ouvintes[evento].push(f);
    },

    // rótulo de uma década para eixos e dicas
    rotuloDecada(d) {
      return d === meta.antes_1800 ? 'antes de 1800' : `anos ${d}`;
    },

    cor(gp) {
      return meta.cores[gp];
    },
  };
})();
