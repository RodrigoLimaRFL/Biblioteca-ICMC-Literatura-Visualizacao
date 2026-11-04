---
language:
- pt
license: cc-by-4.0
pretty_name: Acervo de literatura da Biblioteca do ICMC-USP
size_categories:
- n<1K
task_categories:
- tabular-classification
- text-classification
tags:
- books
- library
- literature
- usp
- brazil
configs:
- config_name: default
  data_files: livros_literatura_icmc.csv
---

# Acervo de literatura da Biblioteca do ICMC-USP

Os 964 livros da coleção de literatura e lazer da Biblioteca do Instituto de Ciências Matemáticas e de Computação (ICMC) da USP, em São Carlos, com título, autor e ISBN do catálogo e dados complementares de APIs públicas: editora, ano, páginas, assuntos, gênero literário, país do autor e avaliações dos leitores (Hardcover).

## Como foi montado

1. **Catálogo:** raspagem do [Dedalus](https://dedalus.usp.br/), o catálogo das bibliotecas da USP. Foram lidos todos os registros da base ICMC (~31 mil). Ficaram os que têm, no ICMC, cota começando com `L`, que é a coleção de literatura da biblioteca (os livros técnicos usam a classificação MSC). O ISBN vem do campo MARC `020` de cada registro.
2. **Enriquecimento:** cada livro foi buscado pelo ISBN na [Open Library](https://openlibrary.org/developers/api), na [BrasilAPI](https://brasilapi.com.br/docs#tag/ISBN) (dados da CBL) e no [Google Books](https://developers.google.com/books). Quando o ISBN não foi encontrado, a busca foi feita por título + autor, conferindo o sobrenome do autor. Os 97 livros que nenhuma API encontrou foram procurados manualmente na web, aceitando só resultados em que título e autor batiam.
3. **Assuntos:** os assuntos da Open Library e as categorias do Google Books foram unidos e traduzidos para o português, com um termo único para sinônimos. Termos sem valor descritivo (listas de mais vendidos, prêmios, nível de leitura, códigos de catalogação) foram descartados.
4. **Avaliações:** nota média e número de avaliações do [Hardcover](https://hardcover.app/), uma rede de leitores no estilo do Goodreads com API aberta (o Goodreads não tem API). A busca é pelo ISBN e, se não der resultado, por título + autor. Os números são da obra, somando todas as edições.
5. **País do autor:** nacionalidade do autor pelo [Wikidata](https://www.wikidata.org/) (país de cidadania), com Estados históricos trocados pelo país atual (Império Russo → Rússia). Todos os autores foram conferidos à mão: quem tem mais de um país fica com a nacionalidade com que é identificado como escritor (Clarice Lispector → Brasil, Isabel Allende → Chile), e os que o Wikidata não achou, ou achou a pessoa errada, foram completados pelo nome, livro e editora.
6. **Ano da 1ª publicação:** a data de publicação (P577) da obra no Wikidata, procurada entre as obras do autor pelo título; senão, o ano de lançamento da obra no Hardcover; senão, o da Open Library. Fica o primeiro ano plausível: não depois do ano da edição da biblioteca, não antes de o autor ter 10 anos e não mais de 60 anos depois da morte dele. A Open Library sozinha errava muito, porque trata cada tradução como uma obra e às vezes devolve uma edição solta (Esaú e Jacó, de 1904, aparecia como 1982). Os erros das fontes achados na conferência (10 livros, como As intermitências da morte, que o Wikidata dava como de 1965) foram corrigidos à mão.
7. **Gênero:** deduzido dos assuntos por uma lista fixa de gêneros. Quando os assuntos não indicavam gênero (ou só diziam *Fiction*), o livro foi classificado à mão pelo título, autor e sinopse (coluna `genero_manual`).

## Colunas

| Coluna | Descrição |
|---|---|
| `Título` | Título como está no catálogo Dedalus |
| `Autor` | Autor principal (formato "Sobrenome, Nome"); vazio em coletâneas |
| `ISBN` | ISBN(s) do registro, separados por `;` |
| `editora` | Editora da edição (BrasilAPI/CBL, Google Books pelo ISBN ou busca web) |
| `ano_edicao` | Ano da edição (BrasilAPI, Google Books pelo ISBN ou busca web) |
| `titulo_original` | Título original da obra. Para autores de países de língua portuguesa é o próprio título do catálogo; para os demais, o título da obra na Open Library |
| `ano_1a_publicacao` | Ano da primeira publicação da obra; negativo para obras antes de Cristo |
| `fonte_ano_1a` | De onde veio o ano da 1ª publicação: `Wikidata`, `Hardcover`, `Open Library` ou `manual` (corrigido à mão) |
| `assuntos` | Assuntos em português, separados por `; ` |
| `nota_hardcover` | Nota média dos leitores no Hardcover (1–5); vazia se a obra não tem avaliações |
| `n_avaliacoes_hardcover` | Número de avaliações no Hardcover (vazio se o livro não foi achado) |
| `paginas` | Número de páginas (BrasilAPI, Google Books pelo ISBN, busca web ou mediana das edições na Open Library) |
| `genero` | Gêneros literários, separados por `; ` (lista abaixo) |
| `genero_manual` | `True` quando o gênero foi classificado à mão |
| `pais_origem` | País do autor (nome atual do país, em português); vazio sem autor ou sem informação confiável |
| `origem_dados` | Fontes que encontraram o livro e como: `isbn` ou `título/autor`. Ex.: `Open Library (isbn); Google Books (título/autor); Hardcover (isbn)` |
| `dados_do_isbn_fornecido` | `False` quando algum dado veio de outra edição (busca por título + autor), e não do ISBN do catálogo (o Hardcover não conta, pois a avaliação é da obra) |

Gêneros possíveis: Romance, Contos, Crônicas, Poesia, Teatro, Quadrinhos, Fantasia, Ficção científica, Policial, Suspense, Terror, Aventura, Romântico (histórias de amor), Ficção histórica, Humor, Biografia e memórias, Infantojuvenil, Não ficção, Indeterminado. Um livro pode ter mais de um.

## Números

- 964 livros; 883 com ISBN no catálogo.
- Preenchimento: editora 87,0%, páginas 84,4%, título original 76,6%, assuntos 74,6%, ano da edição 68,2%.
- Ano da 1ª publicação em 753 livros (78,1%): 353 do Wikidata, 305 do Hardcover, 85 da Open Library e 10 corrigidos à mão.
- Avaliações: 683 livros achados no Hardcover, 608 com nota e 349 com pelo menos 20 avaliações.
- País do autor em 908 livros (41 países): Brasil (279), Estados Unidos (209), Reino Unido (131), França (56), Portugal (27), Japão (24).
- Gêneros mais frequentes: Romance (340), Não ficção (180), Fantasia (95), Ficção científica (83), Contos (83), Infantojuvenil (78).
- 22 livros ficaram com gênero "Indeterminado" (edições locais ou independentes sem informação disponível).

## Limitações

- **Não é só literatura:** a coleção `L` do ICMC é de lazer, e inclui ~180 livros de não ficção (divulgação científica, autoajuda, história, filosofia).
- **Outras edições:** em 419 livros (`dados_do_isbn_fornecido = False`) parte dos dados vem de outra edição ou da obra original, então editora, páginas e ano podem não corresponder ao exemplar da biblioteca.
- **Gênero manual:** 587 gêneros foram atribuídos à mão e podem conter erros de julgamento. O rótulo "Romance" é mais completo nesses livros do que nos classificados pelas fontes.
- **Erros do catálogo:** títulos e autores foram mantidos como no Dedalus, inclusive com erros de digitação.
- **Avaliações:** o Hardcover tem bem menos leitores que o Goodreads, e livros brasileiros de editoras pequenas raramente aparecem. Notas com poucas avaliações são pouco confiáveis.
- **País do autor:** é a nacionalidade do autor, não o país da edição nem o idioma original. Para autores pouco conhecidos de editoras brasileiras, o país foi deduzido do nome e da editora.
- **Ano da 1ª publicação:** a data pode ser a de outra versão da obra (folhetim × livro, data em que a peça foi escrita × impressa) e ainda há erros das fontes, principalmente nos 85 anos que vieram da Open Library, que pode trazer o ano de uma tradução.
- **Título original:** fora dos autores de língua portuguesa, vem da Open Library e pode ser o título de uma tradução ou estar sem acentos.
- **Retrato de uma data:** o acervo foi lido em 2026; livros incluídos ou retirados depois não aparecem.
- As sinopses não foram incluídas, por serem textos de editoras e livrarias protegidos por direitos autorais.

## Fontes e créditos

Catálogo: Sistema Integrado de Bibliotecas da USP (Dedalus). Metadados: Open Library (Internet Archive), BrasilAPI (CBL), Google Books, Hardcover (avaliações) e Wikidata (país do autor e ano das obras, CC0). Este conjunto não é uma publicação oficial da USP.
