"""Base de obras: o dataset sem duplicatas, com gênero principal, país, década e as cores.

Reaproveita as regras do notebook da entrega 1 (preparo comum das seções 5.4 e 5.5).
"""
import unicodedata
from pathlib import Path

import numpy as np
import pandas as pd

RAIZ = Path(__file__).resolve().parent.parent
CSV = RAIZ / 'huggingface' / 'livros_literatura_icmc.csv'
DATASET_HF = 'RodrigoLimaRFL/acervo-literatura-icmc'

# década usada para o grupo "antes de 1800": fica antes de todas as outras na ordem numérica
ANTES_1800 = -1

OKABE = ['#E69F00', '#56B4E9', '#009E73', '#F0E442', '#0072B2', '#D55E00', '#CC79A7']
COR_OUTROS, COR_INDETERMINADO = '#8c8c8c', '#bdbdbd'

# país do autor (nome em português, como no dataset) -> código numérico ISO 3166, o id do world-atlas
ISO = {
    'Brasil': '076', 'Estados Unidos': '840', 'Reino Unido': '826', 'França': '250', 'Portugal': '620',
    'Japão': '392', 'Itália': '380', 'Alemanha': '276', 'Rússia': '643', 'Grécia': '300', 'Áustria': '040',
    'Espanha': '724', 'Irlanda': '372', 'Índia': '356', 'Colômbia': '170', 'Austrália': '036', 'Chile': '152',
    'Canadá': '124', 'Argentina': '032', 'China': '156', 'Chéquia': '203', 'Israel': '376', 'Suécia': '752',
    'Líbano': '422', 'México': '484', 'Noruega': '578', 'Países Baixos': '528', 'Cuba': '192', 'Peru': '604',
    'Moçambique': '508', 'Suíça': '756', 'Nigéria': '566', 'Bielorrússia': '112', 'Egito': '818',
    'Bulgária': '100', 'Nova Zelândia': '554', 'Uruguai': '858', 'República do Congo': '178', 'Angola': '024',
    'Turquia': '792', 'Paquistão': '586',
}


def norm(s):
    '''minúsculas, sem acentos e com espaços normalizados (mesma regra das frentes da entrega 1)'''
    s = unicodedata.normalize('NFKD', str(s)).encode('ascii', 'ignore').decode()
    return ' '.join(s.lower().split())


def lista(s):
    return [x.strip() for x in s.split(';') if x.strip()] if isinstance(s, str) else []


def limpa(x):
    '''texto vazio, "none" e "nan" viram ausente'''
    if not isinstance(x, str):
        return np.nan
    x = x.strip()
    return np.nan if x.lower() in {'', 'none', 'nan'} else x


def carregar():
    if CSV.exists():
        return pd.read_csv(CSV, dtype=str)
    from datasets import load_dataset
    return load_dataset(DATASET_HF)['train'].to_pandas().astype(object)


def preparar(bruto):
    '''Devolve (base, meta): uma linha por obra e as informações comuns a todas as visões.'''
    base = bruto.copy()
    for c in ['Título', 'Autor', 'ISBN', 'editora', 'assuntos', 'genero', 'pais_origem']:
        base[c] = base[c].map(limpa)
    for c in ['nota_hardcover', 'n_avaliacoes_hardcover', 'paginas', 'ano_edicao', 'ano_1a_publicacao']:
        base[c] = pd.to_numeric(base[c], errors='coerce')
    base['paginas'] = base['paginas'].where(base['paginas'] > 0)

    # remoção de duplicatas: mesmo ISBN (o primeiro do registro) ou mesmo par autor + título
    n_registros = len(base)
    base['isbn1'] = base['ISBN'].str.split(';').str[0].str.strip()
    base = base[~(base['isbn1'].notna() & base.duplicated('isbn1'))].copy()
    base['autor'] = base['Autor'].str.split(';').str[0].str.strip(' ,;')
    base['akey'], base['tkey'] = base['autor'].map(norm), base['Título'].map(norm)
    base.loc[base['autor'].isna(), 'akey'] = np.nan
    # coletâneas (sem autor) com o mesmo título também contam como duplicata (drop_duplicates iguala NaN);
    # hoje isso só junta as duas entradas de "Poeta de gaveta"
    base = base.drop_duplicates(['akey', 'tkey']).reset_index(drop=True)
    # um nome por autor: o catálogo tem grafias diferentes para a mesma chave ("ALves, Rubem" / "Alves, Rubem")
    canonico = base.dropna(subset=['akey']).groupby('akey')['autor'].agg(lambda s: s.value_counts().index[0])
    base['autor'] = base['akey'].map(canonico)

    # gênero principal: o primeiro listado; os 7 mais frequentes têm cor própria
    base['generos'] = base['genero'].map(lista)
    primeiro = base['generos'].map(lambda g: g[0] if g else 'Indeterminado')
    top = primeiro.value_counts().drop('Indeterminado', errors='ignore').head(7).index.tolist()
    base['gp'] = primeiro.map(lambda g: g if g in top else ('Indeterminado' if g == 'Indeterminado' else 'Outros'))
    cores = dict(zip(top, OKABE), Outros=COR_OUTROS, Indeterminado=COR_INDETERMINADO)
    ordem_generos = [g for g in top + ['Outros', 'Indeterminado'] if g in set(base['gp'])]

    # década da 1ª publicação; obras anteriores a 1800 vão para um grupo só
    ano1 = base['ano_1a_publicacao']
    base['decada'] = np.where(ano1 < 1800, ANTES_1800, ano1 // 10 * 10)
    base.loc[ano1.isna(), 'decada'] = np.nan

    sem_iso = set(base['pais_origem'].dropna()) - set(ISO)
    assert not sem_iso, f'países sem código ISO: {sem_iso}'

    inteiro = lambda v: None if pd.isna(v) else int(v)
    texto = lambda v: None if pd.isna(v) else v
    obras = [{
        'id': i,
        'titulo': r['Título'],
        'autor': texto(r['autor']),
        'akey': texto(r['akey']),
        'generos': r['generos'],
        'gp': r['gp'],
        'pais': texto(r['pais_origem']),
        'iso': ISO.get(r['pais_origem']),
        'ano1': inteiro(r['ano_1a_publicacao']),
        'decada': inteiro(r['decada']),
        'ano_ed': inteiro(r['ano_edicao']),
        'paginas': inteiro(r['paginas']),
        'nota': None if pd.isna(r['nota_hardcover']) else round(float(r['nota_hardcover']), 2),
        'n_aval': inteiro(r['n_avaliacoes_hardcover']),
        'assuntos': lista(r['assuntos']),
        'editora': texto(r['editora']),
        'isbn': texto(r['isbn1']),
    } for i, r in base.iterrows()]

    decadas = sorted({o['decada'] for o in obras if o['decada'] is not None})
    meta = {
        'n_registros': n_registros,
        'n_obras': len(obras),
        'generos': ordem_generos,
        'cores': cores,
        'antes_1800': ANTES_1800,
        'decadas': decadas,
        'paises': base['pais_origem'].value_counts().to_dict(),
        'iso': ISO,
        'paginas_max': int(base['paginas'].max()),
        'n_aval_max': int(base['n_avaliacoes_hardcover'].max()),
    }
    return base, {'obras': obras, 'meta': meta}
