// Utilidades de interface comuns a todas as visões: registro das visões, dica (tooltip), medidas e formatação.
window.VISOES = {};

// números no padrão brasileiro em todo o site: 1.234 e 4,12
d3.formatDefaultLocale({ decimal: ',', thousands: '.', grouping: [3], currency: ['R$ ', ''] });

window.UI = {
  dica: {
    mostrar(html, evento) {
      const el = document.getElementById('dica');
      el.innerHTML = html;
      el.style.display = 'block';
      // fica perto do mouse, sem sair da janela
      const { innerWidth: W, innerHeight: H } = window;
      const r = el.getBoundingClientRect();
      el.style.left = Math.min(evento.clientX + 14, W - r.width - 8) + 'px';
      el.style.top = Math.min(evento.clientY + 14, H - r.height - 8) + 'px';
    },
    esconder() {
      document.getElementById('dica').style.display = 'none';
    },
  },

  // Área de desenho da visão: um div.corpo que ocupa o espaço livre abaixo do título e das notas.
  // Use UI.corpo(el) uma vez em montar e meça com UI.area(corpo) (já sem padding).
  corpo(el) {
    return el.querySelector(':scope > .corpo') || el.appendChild(Object.assign(document.createElement('div'), { className: 'corpo' }));
  },
  area(el) {
    const s = getComputedStyle(el);
    return {
      largura: Math.max(0, el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight)),
      altura: Math.max(0, el.clientHeight - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)),
    };
  },

  // mensagem padrão quando nenhuma obra passa no filtro geral
  VAZIO: 'Nenhuma obra passa no filtro atual.',

  num: d3.format(',d'),
  nota: v => (v === null || v === undefined ? '–' : d3.format('.2f')(v)),
  ano: a => (a === null || a === undefined ? '–' : a < 0 ? `${-a} a.C.` : String(a)),

  // texto seguro para innerHTML
  esc: s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),

  // HTML padrão da dica de uma obra
  dicaObra(o) {
    const e = UI.esc;
    return `<b>${e(o.titulo)}</b><br>${e(o.autor || 'sem autor (coletânea)')}` +
      `<br>${e(o.gp)} · ${o.pais ? e(o.pais) : 'país desconhecido'}` +
      `<br>1ª publicação: ${UI.ano(o.ano1)} · páginas: ${o.paginas ?? '–'}` +
      `<br>nota: ${UI.nota(o.nota)} (${o.n_aval === null ? 'sem avaliações' : UI.num(o.n_aval) + ' avaliações'})`;
  },
};
