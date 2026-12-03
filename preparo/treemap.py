"""Treemap Gênero > Assunto > Obra: assunto principal de cada obra (Frente 3 da entrega 1).

O nível 1 é o gênero principal `gp` da base de obras (9 categorias), não o primeiro gênero bruto.
"""
from collections import Counter

from .base import lista

MIN_OBRAS_ASSUNTO = 3
SEM_ASSUNTO = 'Sem assunto'
OUTROS_ASSUNTOS = 'Outros assuntos'
GENERICOS = {'Ficção', 'Literatura'}


def assunto_principal(base):
    '''o assunto mais frequente do acervo entre os da obra, ignorando termos genéricos e nomes de gênero'''
    excluidos = GENERICOS | {g for gl in base['generos'] for g in gl}
    por_obra = base['assuntos'].map(lista)
    freq = Counter(s for ss in por_obra for s in set(ss) if s not in excluidos)

    def escolhe(ss):
        candidatos = [s for s in ss if s not in excluidos]
        return max(candidatos, key=lambda s: freq[s]) if candidatos else SEM_ASSUNTO

    return por_obra.map(escolhe)


def agrupar_raros(base, assunto):
    '''assuntos com menos de 3 obras dentro do gênero principal viram "Outros assuntos"'''
    cont = assunto.groupby([base['gp'], assunto]).size()
    return [a if a == SEM_ASSUNTO or cont[(g, a)] >= MIN_OBRAS_ASSUNTO else OUTROS_ASSUNTOS
            for g, a in zip(base['gp'], assunto)]


def gerar(base):
    assunto = assunto_principal(base)
    assunto = dict(zip(base.index, agrupar_raros(base, assunto)))
    return {
        'assunto': {int(i): a for i, a in assunto.items()},
        'mediana_paginas': int(round(float(base['paginas'].median()))),
    }
