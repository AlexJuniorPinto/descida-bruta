# Descida Bruta

Corrida de downhill de mountain bike no navegador: seis pilotos descendo a serra ao mesmo
tempo, com manobras no ar, combo, soco e chute no rival, garrafa arremessada, atalho pelo
mato e turbo de adrenalina. A mecânica segue a dos jogos de downhill de console do começo
dos anos 2000; pistas, pilotos, nomes e visual são originais.

Todos os modelos 3D (bike, piloto, árvores, pedras, casas, arcos, placas, itens, torcida)
nascem de DSL relacional compilada pelo **Motor 3D Relacional** (`../motor 3d relacional`),
importado direto da pasta dele, sem cópia.

## Jogar

Dê dois cliques em `jogar.bat`. Na primeira vez ele instala as dependências (do motor e do
jogo), compila e abre `http://localhost:4173` no navegador.

Pelo terminal:

```bash
npm install
npm run dev      # desenvolvimento, http://localhost:5180
npm run build    # confere tipos e gera dist/
npm run preview  # serve o dist/
```

O motor precisa estar em `../motor 3d relacional` com `node_modules` instalado (o three, o
zod e o three-bvh-csg vêm de lá).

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

No **duelo** (2 jogadores, tela dividida), o jogador 2 usa as setas, Num 0 (pular),
Num 1 e Num 3 (socos), Num 4 5 6 8 (manobras), Num Enter (turbo), Num , (garrafa) e Shift
direito (sprint), ou o segundo controle.

## O que tem

- **Cinco pistas** geradas por semente: mata, cânion, neve, cidade no morro e vulcão. Cada
  uma com grampos, bermas inclinadas, kickers, tabletops, valas, drops, jardins de pedra e
  atalhos de trilha estreita.
- **Carreira** com quatro campeonatos, pontos por etapa e prêmio em dinheiro; pódio libera o
  próximo campeonato, novas pistas e novos pilotos.
- **Garagem**: seis bikes (uma só aparece com 15 estrelas) e quatro melhorias por bike.
- **Desafios**: três por pista e modo, cada um vale uma estrela e R$ 250 na primeira vez.
- **Contra o relógio** com fantasma da melhor descida.
- **Duelo** local em tela dividida.
- Rivais com personalidade: habilidade, ousadia, agressividade e falas.
- Som todo sintetizado (vento, cascalho, catraca, impactos, torcida e trilha de rock).

## Organização

```
src/
  motor.ts            ponte com o motor: valida, resolve e compila a DSL; simplifica malha para LOD
  modelos/            DSL relacional de cada modelo (bike, piloto, cenário)
  mundo/pista.ts      linha central, obstáculos, atalhos, grade do terreno e consulta de altura
  mundo/cenario.ts    terreno, faixas de terra, mata instanciada com LOD, fita, torcida, itens, céu
  jogo/piloto.ts      física arcade, manobras, combo, empinada, soco, queda
  jogo/ia.ts          rivais
  jogo/corrida.ts     largada, passo fixo de 120 Hz, itens, garrafas, chegada, fantasma, duelo
  jogo/rig.ts         corpo montado com as peças do motor por cinemática inversa
  ui/                 HUD e menus
  main.ts             telas, carreira, garagem, resultado e laço do jogo
```

Progresso fica salvo no `localStorage` do navegador.
