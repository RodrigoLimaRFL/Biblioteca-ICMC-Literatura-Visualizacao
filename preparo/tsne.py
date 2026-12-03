"""Mapa semântico: TF-IDF de título + assuntos, LSA e t-SNE (seção 5.4 da entrega 1).

Mesmos passos e parâmetros do notebook; a diferença é que textos idênticos colapsam num ponto
que guarda os ids de todas as obras e que a saída é só o que o site precisa.
"""
import re

import numpy as np
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.manifold import TSNE
from sklearn.preprocessing import Normalizer

from .base import lista, norm

SEMENTE = 42
PERPLEXIDADE = 30
COMPONENTES_LSA = 50
CASAS = 2

STOP = set("""a o as os um uma uns umas de da do das dos em no na nos nas num numa por para com sem sob sobre
entre e ou que se ao aos como mais menos seu sua seus suas ele ela eles elas este esta isto esse essa isso
nao meu minha pelo pela pelos pelas tem the of and in to for la el los las le les du des et un une""".split())


def tokens_titulo(titulo):
    return [w for w in re.findall(r'[a-z0-9]{2,}', norm(titulo)) if w not in STOP]


def termos_titulo(doc):
    '''unigramas e bigramas dentro do título; doc = (título, [assuntos])'''
    ws = tokens_titulo(doc[0])
    return ws + [f'{a}_{b}' for a, b in zip(ws, ws[1:])]


def termos_assunto(doc):
    '''cada assunto é um termo único'''
    return ['s:' + norm(a).replace(' ', '_') for a in doc[1]]


def termos(doc):
    return termos_titulo(doc) + termos_assunto(doc)


def agrupar_textos_iguais(base):
    '''Colapsa obras com o mesmo texto. Devolve (docs, ids): um documento e a lista de ids por ponto.'''
    grupos = {}
    for i, titulo, assuntos in zip(base.index, base['Título'], base['assuntos'].map(lista)):
        chave = ' '.join(termos((titulo, assuntos)))
        if chave:
            grupos.setdefault(chave, {'doc': (titulo, assuntos), 'ids': []})['ids'].append(int(i))
    return [g['doc'] for g in grupos.values()], [g['ids'] for g in grupos.values()]


def lsa(X):
    k = min(COMPONENTES_LSA, X.shape[1] - 1, X.shape[0] - 1)
    svd = TruncatedSVD(n_components=k, random_state=SEMENTE)
    Z = Normalizer().fit_transform(svd.fit_transform(X))
    return Z, float(svd.explained_variance_ratio_.sum())


def gerar(base):
    docs, ids = agrupar_textos_iguais(base)
    X = TfidfVectorizer(analyzer=termos, min_df=2, max_features=5000, sublinear_tf=True).fit_transform(docs)

    # vetores nulos (nenhum termo compartilhado com outra obra) não têm posição significativa
    ok = X.getnnz(axis=1) > 0
    X = X[ok]
    ids = [g for g, manter in zip(ids, ok) if manter]

    Z, variancia = lsa(X)
    E = TSNE(n_components=2, perplexity=PERPLEXIDADE, init='pca', learning_rate='auto',
             random_state=SEMENTE).fit_transform(Z)

    pontos = [{'ids': g, 'x': round(float(x), CASAS), 'y': round(float(y), CASAS)} for g, (x, y) in zip(ids, E)]
    n_obras = sum(len(g) for g in ids)
    return {
        'pontos': pontos,
        'n_obras': n_obras,
        'n_removidas': len(base) - n_obras,
        'variancia_lsa': round(variancia, 3),
    }
