"""Gera os dados do site (pasta dados/) a partir do dataset.

Uso:  python gerar_dados.py            (tudo)
      python gerar_dados.py rede       (só os dados de uma ou mais frentes)

Cada arquivo é um .js que preenche `window.DADOS`, para o site abrir com duplo clique
(o navegador bloqueia a leitura de .json direto do disco).
"""
import importlib
import json
import sys

import requests

from preparo.base import RAIZ, carregar, preparar

SAIDA = RAIZ / 'dados'   # o index.html está na raiz do repositório e carrega dados/*.js
# dados das frentes da entrega 1 (abas do site); um módulo em preparo/ para cada uma
FRENTES = ['tsne', 'treemap', 'rede', 'matriz']
MUNDO_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-110m.json'
MUNDO_CACHE = RAIZ / 'dados' / 'world-atlas-countries-110m.json'


def escrever(nome, dados):
    js = json.dumps(dados, ensure_ascii=False, separators=(',', ':'))
    (SAIDA / f'{nome}.js').write_text(
        f'window.DADOS = window.DADOS || {{}};\nwindow.DADOS[{json.dumps(nome)}] = {js};\n', encoding='utf-8')
    print(f'dados/{nome}.js: {len(js) / 1024:.0f} KB')


def mundo():
    '''contornos dos países (world-atlas, licença ISC), baixados uma vez e guardados em dados/'''
    if not MUNDO_CACHE.exists():
        MUNDO_CACHE.parent.mkdir(parents=True, exist_ok=True)
        r = requests.get(MUNDO_URL, timeout=60)
        r.raise_for_status()
        MUNDO_CACHE.write_text(r.text, encoding='utf-8')
    return json.loads(MUNDO_CACHE.read_text(encoding='utf-8'))


def main(so_frentes):
    '''so_frentes: nomes de frentes para gerar (além da base, sempre regravada para os ids baterem); vazio = tudo'''
    desconhecidas = set(so_frentes) - set(FRENTES)
    assert not desconhecidas, f'frentes desconhecidas: {desconhecidas} (opções: {FRENTES})'
    SAIDA.mkdir(parents=True, exist_ok=True)
    base, dados_base = preparar(carregar())
    print(f"{dados_base['meta']['n_registros']} registros -> {dados_base['meta']['n_obras']} obras")
    escrever('base', dados_base)
    if not so_frentes:
        topo = mundo()
        ids = {g.get('id') for g in topo['objects']['countries']['geometries']}
        faltam = {p for p, i in dados_base['meta']['iso'].items() if i not in ids}
        assert not faltam, f'países ausentes do mapa: {faltam}'
        escrever('mundo', topo)

    for nome in so_frentes or FRENTES:
        try:
            modulo = importlib.import_module(f'preparo.{nome}')
        except ModuleNotFoundError as e:
            if e.name != f'preparo.{nome}':
                raise
            print(f'preparo/{nome}.py ainda não existe: aba pulada', file=sys.stderr)
            continue
        escrever(nome, modulo.gerar(base))


if __name__ == '__main__':
    main(sys.argv[1:])
