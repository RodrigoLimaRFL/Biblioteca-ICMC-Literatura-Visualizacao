"""Rede de autores compartilhada pelas frentes `rede` e `matriz` (regras da Frente 1 do notebook).

Um nó por autor principal (identificado por `akey`); termos = assuntos + gêneros das obras dele;
peso da ligação = cosseno entre os vetores TF-IDF; até 4 vizinhos por autor com similaridade >= 0,15;
autores isolados ficam de fora. O resultado é calculado uma vez e reaproveitado.
"""
from collections import Counter

import numpy as np
from sklearn.feature_extraction.text import CountVectorizer, TfidfTransformer

from preparo.base import lista

VIZINHOS = 4
SIMILARIDADE_MIN = 0.15
TERMOS_COMUNS = 3

_cache = {}


def _autores(base):
    '''um dicionário por autor, na ordem da primeira obra; só obras com autor principal'''
    com_autor = base[base['akey'].notna()]
    autores = []
    for akey, g in com_autor.groupby('akey', sort=False):
        termos = sorted({t for a, gs in zip(g['assuntos'], g['generos']) for t in lista(a) + list(gs)})
        autores.append({
            'akey': akey,
            'nome': g['autor'].mode().iat[0],
            'n': len(g),
            'gp': g['gp'].mode().iat[0],          # gênero principal predominante nas obras do autor
            'obras': [int(i) for i in g.index],
            'termos': termos,
        })
    return autores


def construir(base):
    '''Devolve (nos, ligacoes): nos = autores conectados; ligacoes = [i, j, similaridade, termos em comum]
    com i < j, índices em `nos`.'''
    chave = id(base)
    if chave in _cache:
        return _cache[chave]
    autores = _autores(base)
    cv = CountVectorizer(analyzer=lambda x: x, binary=True)
    X = TfidfTransformer().fit_transform(cv.fit_transform([a['termos'] for a in autores]))
    S = (X @ X.T).toarray()
    np.fill_diagonal(S, 0)
    freq = Counter(t for a in autores for t in a['termos'])
    arestas = {}
    for i in range(len(autores)):
        for j in np.argsort(S[i])[::-1][:VIZINHOS]:
            if S[i, j] >= SIMILARIDADE_MIN:
                comum = sorted(set(autores[i]['termos']) & set(autores[j]['termos']), key=lambda t: (freq[t], t))
                arestas[(min(i, j), max(i, j))] = (round(float(S[i, j]), 3), comum[:TERMOS_COMUNS])
    conectados = sorted({i for e in arestas for i in e})
    novo = {velho: n for n, velho in enumerate(conectados)}
    nos = [{k: v for k, v in autores[i].items() if k != 'termos'} for i in conectados]
    ligacoes = sorted([novo[a], novo[b], w, comum] for (a, b), (w, comum) in arestas.items())
    _cache[chave] = (nos, ligacoes, len(autores))
    return _cache[chave]
