"""Dados da aba "Rede de autores": nós (autores) e ligações por similaridade TF-IDF."""
from preparo.autores import construir


def gerar(base):
    nos, ligacoes, n_autores = construir(base)
    return {
        'n_autores': n_autores,   # autores com obra, antes de remover os isolados
        'nos': [{'akey': n['akey'], 'nome': n['nome'], 'n': n['n'], 'gp': n['gp'], 'obras': n['obras']} for n in nos],
        'ligacoes': [[a, b, w] for a, b, w, _ in ligacoes],
    }
