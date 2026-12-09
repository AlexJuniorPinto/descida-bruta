import type { DefPista } from '../dados';
import type { Corrida } from './corrida';

/**
 * Tres desafios por pista e por modo, cada um vale uma estrela. A estrela fica salva e
 * paga bonus uma vez so: e o motivo para voltar numa pista que ja venceu.
 */
export interface Desafio {
  id: string;
  texto: string;
  /** progresso em texto para o HUD (ex.: "1.200 / 3.000") */
  progresso: (c: Corrida) => string;
  cumprido: (c: Corrida, posicao: number) => boolean;
}

export const BONUS_ESTRELA = 250;

const num = (n: number) => Math.round(n).toLocaleString('pt-BR');

export function desafiosDa(p: DefPista, modo: 'carreira' | 'rapida' | 'relogio'): Desafio[] {
  const metaManobra = [0, 2500, 4000, 6000, 9000][p.dificuldade];
  const lista: Desafio[] = [];
  if (modo === 'relogio') {
    // tempo de referencia: a pista inteira a ~15 m/s de media, mais folga por dificuldade
    const alvo = Math.round(p.comprimento / 15.2 + p.dificuldade * 2);
    lista.push({
      id: 'tempo',
      texto: `Descer em menos de ${Math.floor(alvo / 60)}:${String(alvo % 60).padStart(2, '0')}`,
      progresso: (c) => `${c.tempo.toFixed(0)} s`,
      cumprido: (c) => c.jogador.tempoChegada < alvo,
    });
  } else {
    lista.push({
      id: 'podio',
      texto: 'Chegar no pódio',
      progresso: (c) => `${c.posicaoDe(c.jogador)}º`,
      cumprido: (_c, pos) => pos <= 3,
    });
  }
  lista.push({
    id: 'manobras',
    texto: `Somar ${num(metaManobra)} pontos de manobra`,
    progresso: (c) => `${num(c.jogador.pontosManobra + c.jogador.pontosCombo * c.jogador.combo)} / ${num(metaManobra)}`,
    cumprido: (c) => c.jogador.pontosManobra >= metaManobra,
  });
  const terceiro: Record<string, Desafio> = {
    tucano: {
      id: 'derrubar',
      texto: modo === 'relogio' ? 'Pegar o atalho' : 'Derrubar um rival',
      progresso: (c) => (modo === 'relogio' ? (c.jogador.usouAtalho ? 'feito' : '—') : `${c.jogador.derrubadas} / 1`),
      cumprido: (c) => (modo === 'relogio' ? c.jogador.usouAtalho : c.jogador.derrubadas >= 1),
    },
    garganta: {
      id: 'voo',
      texto: 'Ficar 1,6 s no ar num salto',
      progresso: (c) => `${c.jogador.maiorAr.toFixed(1).replace('.', ',')} s`,
      cumprido: (c) => c.jogador.maiorAr >= 1.6,
    },
    pico: {
      id: 'limpo',
      texto: 'Descer sem cair nenhuma vez',
      progresso: (c) => (c.jogador.quedas ? 'caiu' : 'limpo até aqui'),
      cumprido: (c) => c.jogador.quedas === 0,
    },
    cidade: {
      id: 'sequencia',
      texto: 'Encadear 3 pousos num combo só',
      progresso: (c) => `x${c.jogador.maiorSequencia}`,
      cumprido: (c) => c.jogador.maiorSequencia >= 3,
    },
    cratera: {
      id: 'atalho',
      texto: 'Pegar um atalho e chegar sem cair',
      progresso: (c) => `${c.jogador.usouAtalho ? 'atalho ok' : 'sem atalho'} · ${c.jogador.quedas} queda(s)`,
      cumprido: (c) => c.jogador.usouAtalho && c.jogador.quedas === 0,
    },
  };
  lista.push(terceiro[p.id] ?? terceiro.pico);
  return lista;
}

export function chaveEstrela(pista: string, modo: string, id: string) {
  return `${pista}:${modo === 'relogio' ? 'relogio' : 'corrida'}:${id}`;
}
