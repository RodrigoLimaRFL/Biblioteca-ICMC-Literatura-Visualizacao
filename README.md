# Acervo de literatura da Biblioteca do ICMC: visualização interativa

Site da entrega 2 do projeto de Visualização Computacional (SCC0252, ICMC-USP). Ele mostra as 947 obras da coleção de literatura e lazer da Biblioteca Achille Bassi em visões coordenadas: uma seleção ou um filtro feito em qualquer visão atualiza todas as outras.

Os dados vêm do conjunto [RodrigoLimaRFL/acervo-literatura-icmc](https://huggingface.co/datasets/RodrigoLimaRFL/acervo-literatura-icmc) no Hugging Face. Os arquivos que o site usa já estão prontos em `dados/`, e o script `gerar_dados.py` os recria a partir do dataset.

## Como rodar

O site é estático. Não precisa instalar nada nem ter internet: o D3 está em `lib/`.

- **Duplo clique** em `index.html` (Chrome, Edge ou Firefox atualizados), ou
- **servidor local**, caso o navegador bloqueie scripts de arquivos locais. Na raiz do repositório, rode o comando abaixo e acesse <http://localhost:8000>:

  ```bash
  python -m http.server 8000
  ```

- **GitHub Pages:** *Settings → Pages → Deploy from a branch*, com a branch principal e a pasta `/ (root)`.

### Gerar os dados de novo (opcional)

Só é preciso se o dataset mudar ou se os arquivos de `dados/` forem apagados. Requer Python 3.10 ou mais novo e internet: o script baixa o dataset do Hugging Face (ou usa `huggingface/livros_literatura_icmc.csv`, se existir) e os contornos dos países ([world-atlas](https://github.com/topojson/world-atlas)).

```bash
pip install -r requirements.txt
python gerar_dados.py
```

Leva cerca de um minuto, por causa do t-SNE. O script grava em `dados/` seis arquivos:

- `base.js`, com as obras;
- `mundo.js`, com o mapa;
- `tsne.js`, `treemap.js`, `rede.js` e `matriz.js`, com os dados das abas.

Com versões das bibliotecas diferentes das usadas no projeto (pandas 2.2, scikit-learn 1.6), as posições do mapa semântico mudam um pouco, porque o t-SNE muda entre versões do scikit-learn; os demais dados saem iguais.

Para gerar só os dados de uma aba, passe o nome dela: `python gerar_dados.py rede`. Os avisos do `joblib` sobre o número de núcleos da CPU podem ser ignorados. Se `dados/base.js` não existir, a página abre sem nenhuma visualização.

**Tamanho da tela:** use uma janela com pelo menos **1280 px de largura**, assim as seis visões da página principal cabem numa tela só. Abaixo de 1200 px elas se empilham e a página passa a rolar.

## Página principal: Visão geral

| Visão | O que mostra | Como interagir |
|---|---|---|
| **Consulta dinâmica** | Busca e controles deslizantes | Digite um título ou autor; arraste as faixas de páginas, a nota mínima e a popularidade mínima (nº de avaliações). Tudo atualiza enquanto você arrasta |
| **Gênero principal** | Nº de obras por gênero | Clique numa barra para filtrar (clique em várias para combinar) |
| **Obras por década da 1ª publicação** | Área empilhada por gênero; as obras anteriores a 1800 ficam numa barra à esquerda | Arraste sobre o gráfico para selecionar um período (brushing); clique fora para limpar. "Absoluto / Proporção (100%)" troca a escala |
| **País do autor** | Mapa-múndi com o nº de obras por país | Clique num país para filtrar; Ctrl + roda do mouse dá zoom; "1×" volta ao normal |
| **Nota × popularidade** | Nota média no Hardcover × nº de avaliações (escala log) | Passe o mouse para ver os dados da obra |
| **Obras** | Lista das obras que passam no filtro | Clique no cabeçalho para ordenar |

**Filtro geral:** os filtros se combinam e valem para todas as visões, inclusive as das abas. No topo aparecem a contagem ("129 de 947 obras") e um chip para cada filtro ligado; o "×" do chip remove o filtro e **Limpar filtros** remove todos. A visão onde a seleção foi feita não se filtra: ela mostra o selecionado realçado e o resto em cinza, para você poder mudar a seleção.

**Destaque:** passe o mouse sobre uma obra, um país, um gênero ou uma década, e as partes correspondentes acendem em todas as visões. Por exemplo, com o mouse no Brasil:

- as barras de gênero mostram a parte brasileira;
- a linha preta no gráfico do tempo mostra as obras brasileiras por década;
- a dispersão e a lista realçam essas obras.

## Abas

- **Mapa semântico:** mapa t-SNE em que obras com título e assuntos parecidos ficam próximas. A cor é o gênero, e as obras fora do filtro ficam em cinza. A roda do mouse dá zoom, e a legenda é clicável.
- **Gêneros e assuntos:** treemap gênero → assunto → obra, com área pelo nº de páginas ou de obras (há um seletor). Clique num gênero ou assunto para entrar, e use a trilha no topo ou Esc para voltar. A área das obras sem nº de páginas é estimada pela mediana e aparece tracejada.
- **Rede de autores:** autores ligados por semelhança de assuntos e gêneros. Clique num autor para ver as obras dele. O fisheye (caixa de seleção) amplia a região sob o mouse. Os autores sem nenhuma obra no filtro ficam em cinza.
- **Matriz e notas:** matriz de adjacência dos mesmos autores, ao lado de mapas de calor da nota média por gênero × período e por gênero × faixa de páginas. Os mapas são recalculados com as obras filtradas. Dê zoom na matriz (roda do mouse) para ler os nomes. Clique numa linha de gênero para filtrar.

As abas usam o mesmo filtro geral da página principal: um filtro ligado numa aba continua valendo nas outras.

## Estrutura dos arquivos

```
index.html                  página e ordem dos scripts
estilo.css                  estilo comum
js/estado.js                filtro geral e destaque, compartilhados por todas as visões
js/ui.js                    dica (tooltip), medidas e formatação em pt-BR
js/app.js                   abas, montagem das visões e resumo dos filtros
js/visoes/*.js              uma visão por arquivo
lib/                        D3 7.8.5 e topojson-client 3.1.0 (cópias locais)
dados/*.js                  dados prontos do site (gerados por gerar_dados.py)
gerar_dados.py              recria dados/*.js a partir do dataset (python gerar_dados.py [aba ...])
requirements.txt            dependências do gerar_dados.py
preparo/base.py             base de obras: remoção de duplicatas, gênero principal, país, década
preparo/tsne.py ...         dados de cada aba (t-SNE, treemap, rede e matriz de autores)
```

## Créditos

- **Dados:**
  - catálogo Dedalus (SIBi-USP);
  - metadados de Open Library, BrasilAPI (CBL), Google Books, Hardcover e Wikidata.
- **Contornos dos países:** [world-atlas](https://github.com/topojson/world-atlas) (licença ISC).
- **Bibliotecas:** [D3](https://d3js.org) e [topojson-client](https://github.com/topojson/topojson-client).
