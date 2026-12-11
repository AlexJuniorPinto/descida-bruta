# Descida Bruta

Corrida de downhill de mountain bike no navegador: seis pilotos descendo a serra ao mesmo
tempo, com manobras no ar, combo, soco e chute no rival, garrafa arremessada, atalho pelo
mato e turbo de adrenalina. A mecânica segue a dos jogos de downhill de console do começo
dos anos 2000; pistas, pilotos, nomes e visual são originais.

Todos os modelos 3D (bike, piloto, árvores, pedras, casas, arcos, placas, itens, torcida)
nascem de DSL relacional compilada pelo **Motor 3D Relacional** (`../motor 3d`, com fallback para `../motor 3d relacional`),
importado direto da pasta dele, sem cópia.

## Jogar

Dê dois cliques em `jogar.bat`. Na primeira vez ele instala as dependências (do motor e do
jogo), compila e abre `http://localhost:4173` no navegador.

### No celular

O `jogar.bat` também serve o jogo na rede local. Com o celular no mesmo Wi-Fi do
computador, abra no navegador do celular o endereço `Network` que aparece no terminal (algo
como `http://192.168.x.x:4173`). Na primeira vez o Windows pode pedir para liberar o Node no
firewall: libere para redes privadas. O computador precisa ficar ligado com o terminal aberto.

Jogue com o celular deitado. "Toque para começar" põe a tela cheia no Android; no iPhone,
"Compartilhar → Adicionar à Tela de Início" abre o jogo sem a barra do navegador.

Pelo terminal:

```bash
npm install
npm run dev      # desenvolvimento, http://localhost:5180
npm run build    # confere tipos e gera dist/
npm run preview  # serve o dist/
```

O motor precisa estar em `../motor 3d` (ou `../motor 3d relacional`) com `node_modules` instalado (o three, o
zod e o three-bvh-csg vêm de lá).

### Publicar no GitHub Pages (sem subir o motor 3D)

O `npm run build` empacota o jogo e as peças usadas do motor dentro de `dist/`, então o GitHub Pages não precisa do repositório do motor. O site publicado usa a branch **`gh-pages`**:

```bash
npm run deploy:pages
```

Para que **toda vez que você subir para a `main` a `gh-pages` atualize automaticamente**, ative os hooks versionados do repositório uma única vez:

```bash
git config core.hooksPath .githooks
```

Com isso ativo, qualquer `git push` para `main` roda `.githooks/pre-push` → `npm run deploy:pages` automaticamente (para pular pontualmente, use `DESCIDA_SKIP_PAGES=1 git push`). No GitHub, basta deixar **Settings → Pages → Deploy from a branch → `gh-pages` / `/root`**.

### Duas versões

- **Tudo liberado:** todas as pistas, campeonatos, bikes e pilotos, e dinheiro de sobra para as melhorias. O `jogar.bat` abre nela (`?livre=1` no fim do endereço).
- **Normal:** a carreira libera pista, bike e piloto aos poucos (`?livre=0` no fim do endereço).

Cada versão guarda o seu progresso, e o aparelho lembra a última escolhida. Para trocar dentro do jogo, use Opções, Versão.

## Controles

| Ação | Teclado | Controle |
|---|---|---|
| Pedalar / frear | W / S | RT / LT |
| Virar | A / D | analógico |
| Sprint (gasta fôlego) | Shift | RB |
| Pular (segure para mais alto) | Espaço | A |
| Socar esquerda / direita | Q / E | X / B |
| Turbo de adrenalina | F | Y |
| Arremessar garrafa | R | LB |
| Empinar no chão (equilibre com W/S) | L | L3 |
| Manobras no ar (combine os quatro) | J K L I | LB LT RB RT |
| Giro / mortal no ar | A D / W S | analógico |
| Voo do Condor (adrenalina cheia) | J+K+L+I | os quatro gatilhos |
| Pausa | Esc | Start |

No **celular**, o polegar esquerdo pousa em qualquer lugar da metade esquerda da tela e
vira um analógico: para cima pedala, para baixo freia, para os lados vira, e no ar gira e dá
mortal. Empurrar além do aro, para cima, é o sprint. O polegar direito fica com o **Pula**
no canto, os dois socos em volta dele e a **cruz de manobras** (Mão, Pé, Can, Nac): entre
duas pontas aperta as duas, e no miolo, as quatro. Turbo e Garrafa acendem quando dá para
usar. A pausa fica no alto, ao lado do mapa.

No **duelo** (2 jogadores, tela dividida), o jogador 2 usa as setas, Num 0 (pular),
Num 1 e Num 3 (socos), Num 4 5 6 8 (manobras), Num Enter (turbo), Num , (garrafa) e Shift
direito (sprint), ou o segundo controle.

## O que tem

- **Cinco pistas** geradas por semente: mata, cânion, neve, cidade no morro e vulcão. Cada
  uma com grampos, bermas inclinadas, kickers, tabletops, valas, drops e jardins de pedra.
- **Vários caminhos**: de três a cinco atalhos por pista, de três tipos (Trilha, com drop;
  Saltos, com dois kickers; Pedreira, com pedras e drop), e o mato fora da fita também é
  pedalável, entre as árvores. Os rivais escolhem atalhos também.
- **Física de descida**: a bike embala sozinha no trecho íngreme (passa dos 100 km/h), perde
  velocidade no plano, segura na berma inclinada, sente lombada e pedra na suspensão, e
  ganha embalo num pouso limpo em descida. Freio mais forte quanto mais rápido.
- **Carreira** com quatro campeonatos, pontos por etapa e prêmio em dinheiro; pódio libera o
  próximo campeonato, novas pistas e novos pilotos.
- **Garagem**: seis bikes (uma só aparece com 15 estrelas) e quatro melhorias por bike.
- **Desafios**: três por pista e modo, cada um vale uma estrela e R$ 250 na primeira vez.
- **Contra o relógio** com fantasma da melhor descida.
- **Duelo** local em tela dividida.
- Rivais com personalidade: habilidade, ousadia, agressividade e falas.
- Som todo sintetizado (vento, cascalho, catraca, impactos, torcida e trilha de rock).

## O 3D e o motor

O visual sai do Motor 3D Relacional, e algumas escolhas vêm do que se aprendeu sobre ele:

- **Superfície analítica onde a peça é reta.** O SDF orgânico do motor tem grade de 16 a 26
  células na maior dimensão do nó (em `lod2` e `lod1`), então tubo fino e pneu saem
  facetados. Quadro, garfo, guidão, pneus, aros, raios e pedais são do núcleo hard-surface
  (cilindros, caixas chanfradas, `lathe_profile` e `radial_array`): lisos em qualquer
  resolução e muito mais baratos que o SDF na mesma nitidez (a bike inteira tem 11 mil
  triângulos; só os tubos em SDF de `lod1` passariam disso). O SDF fica para o que é
  orgânico (corpo do piloto, copas, moitas).
- **Reflexo do céu em tudo.** Tinta metalizada, aço, vidro e verniz só aparecem com mapa de
  ambiente. `mundo/ambiente.ts` fotografa o céu de cada mundo (com o sol alinhado à luz que
  projeta sombra) numa textura PMREM, e a bike, o arco e o telhado passam a refletir a pista
  em que estão. O céu tem nuvens procedurais por mundo.
- **Mata com variedade.** Três formas de árvore, duas de pinheiro, copas de contorno de nuvem
  (lobos fundidos por união suave) e cor sorteada por instância, igual na versão de perto
  e na de longe.
- **Vegetação rasteira**: capim em manchas, flores, moitas, tocos e troncos caídos, de cada
  mundo, só visuais (sem colisão) e só perto da câmera, em blocos pequenos de alcance curto.
- **Cenário com acabamento**: cabana de toras com telhado, chaminé e varanda, arco com
  protetor de espuma, mastros e bandeiras, torcedores de tons de pele, cabelos e bonés
  diferentes, e o piloto com peitoral, cotoveleiras e listra no capacete.

## Organização

```
src/
  motor.ts            ponte com o motor: valida, resolve e compila a DSL; simplifica malha para LOD
  modelos/            DSL relacional de cada modelo (bike, piloto, cenário)
  mundo/pista.ts      linha central, obstáculos, atalhos, grade do terreno e consulta de altura
  mundo/cenario.ts    terreno, faixas de terra, mata e vegetação instanciadas com LOD, fita, torcida, itens, céu
  mundo/ambiente.ts   mapa de reflexo (PMREM) do céu de cada mundo
  jogo/piloto.ts      física arcade, manobras, combo, empinada, soco, queda
  jogo/ia.ts          rivais
  jogo/corrida.ts     largada, passo fixo de 120 Hz, itens, garrafas, chegada, fantasma, duelo
  jogo/rig.ts         corpo montado com as peças do motor por cinemática inversa
  ui/                 HUD e menus
  main.ts             telas, carreira, garagem, resultado e laço do jogo
```

Progresso fica salvo no `localStorage` do navegador.
