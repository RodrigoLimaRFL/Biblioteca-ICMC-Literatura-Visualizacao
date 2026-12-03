"""Dados da aba "Matriz e notas": a mesma rede de autores, em forma de lista de ligações com termos em comum.

Os mapas de calor de nota não vêm daqui: são calculados no navegador a partir do filtro geral.
"""
from preparo.autores import construir


def gerar(base):
    nos, ligacoes, n_autores = construir(base)
    return {
        'n_autores': n_autores,
        'nos': [{'akey': n['akey'], 'nome': n['nome'], 'n': n['n'], 'gp': n['gp'], 'obras': n['obras']} for n in nos],
        'ligacoes': ligacoes,   # [i, j, similaridade, [termos em comum]]
    }
