import type { Melhoria } from './dados';
import { ehToque } from './ui/toque';

export interface CarreiraAtual {
  torneio: string;
  etapa: number;
  /** pontos acumulados por id de piloto */
  pontos: Record<string, number>;
}

export interface Save {
  versao: 1;
  nome: string;
  dinheiro: number;
  bikes: string[];
  bikeAtual: string;
  melhorias: Record<string, Partial<Record<Melhoria, number>>>;
  torneios: Record<string, { melhor: number; vencido: boolean }>;
  pistasVistas: string[];
  recordes: Record<string, { tempo: number; pontos: number }>;
  pilotosLiberados: string[];
  pilotoAtual: string;
  carreira: CarreiraAtual | null;
  /** desafios cumpridos: 'pista:modo:id' */
  estrelas: string[];
  /** melhor descida no contra o relogio, amostrada a cada 0,1 s: x, y, z, rumo, arfagem */
  fantasmas: Record<string, { tempo: number; pts: number[] }>;
  opcoes: { musica: number; efeitos: number; sombras: boolean; resolucao: number; dificuldade: number };
  estatisticas: { corridas: number; vitorias: number; derrubadas: number; quedas: number; maiorCombo: number; maiorAr: number };
}

const CHAVE = 'descida-bruta-save-v1';

export function saveNovo(): Save {
  return {
    versao: 1,
    nome: 'Você',
    dinheiro: 500,
    bikes: ['viralata'],
    bikeAtual: 'viralata',
    melhorias: {},
    torneios: {},
    pistasVistas: ['tucano', 'garganta'],
    recordes: {},
    pilotosLiberados: ['voce'],
    pilotoAtual: 'voce',
    carreira: null,
    estrelas: [],
    fantasmas: {},
    // celular comeca sem sombra: e o que mais pesa na GPU de telefone, e o ajuste automatico
    // so desliga depois de alguns segundos travando
    opcoes: { musica: 0.55, efeitos: 0.9, sombras: !ehToque, resolucao: 1, dificuldade: 1 },
    estatisticas: { corridas: 0, vitorias: 0, derrubadas: 0, quedas: 0, maiorCombo: 0, maiorAr: 0 },
  };
}

export function carregar(): Save {
  try {
    const t = localStorage.getItem(CHAVE);
    if (!t) return saveNovo();
    const s = JSON.parse(t) as Save;
    // campos que vieram depois ganham o padrao
    const base = saveNovo();
    return { ...base, ...s, opcoes: { ...base.opcoes, ...s.opcoes }, estatisticas: { ...base.estatisticas, ...s.estatisticas } };
  } catch {
    return saveNovo();
  }
}

export function salvar(s: Save) {
  try {
    localStorage.setItem(CHAVE, JSON.stringify(s));
  } catch {
    // sem armazenamento (aba anonima cheia): o jogo segue, so nao guarda
  }
}

export function apagar() {
  localStorage.removeItem(CHAVE);
}
