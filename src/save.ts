import { BIKES, PILOTOS, PISTAS, type Melhoria } from './dados';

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
  opcoes: { musica: number; efeitos: number; sombras: boolean; resolucao: number; dificuldade: number; migradoGraficos?: boolean };
  estatisticas: { corridas: number; vitorias: number; derrubadas: number; quedas: number; maiorCombo: number; maiorAr: number };
}

/**
 * Duas versoes do jogo no mesmo endereco: a normal, em que a carreira libera pista, bike e
 * piloto, e a "tudo liberado", para o dono jogar o que quiser. Cada uma tem o seu save, para
 * a livre nao estragar o progresso da normal (liberar tudo no save normal nao tem volta).
 * O endereco com ?livre=1 ou ?livre=0 escolhe e fica lembrado no aparelho; sem ele, vale a
 * ultima escolha, e quem nunca escolheu joga a normal.
 */
const CHAVE_VERSAO = 'descida-bruta-versao';
function lerVersao(): boolean {
  try {
    const q = new URLSearchParams(location.search).get('livre');
    if (q !== null) {
      const livre = q !== '0' && q !== 'nao';
      localStorage.setItem(CHAVE_VERSAO, livre ? 'livre' : 'normal');
      return livre;
    }
    return localStorage.getItem(CHAVE_VERSAO) === 'livre';
  } catch {
    return false;
  }
}
export const LIVRE = lerVersao();

/** troca de versao e recarrega: o save e os modelos sao outros, recomecar a pagina e o seguro */
export function trocarVersao(livre: boolean) {
  try {
    localStorage.setItem(CHAVE_VERSAO, livre ? 'livre' : 'normal');
  } catch {
    // sem armazenamento a escolha vai so pelo endereco
  }
  const url = new URL(location.href);
  url.searchParams.set('livre', livre ? '1' : '0');
  location.replace(url.toString());
}

const CHAVE = LIVRE ? 'descida-bruta-save-livre-v1' : 'descida-bruta-save-v1';
/** dinheiro da versao livre: sobra para qualquer melhoria e volta cheio a cada carga */
const DINHEIRO_LIVRE = 9_999_999;

function liberarTudo(s: Save): Save {
  for (const b of BIKES) if (!s.bikes.includes(b.id)) s.bikes.push(b.id);
  for (const p of PISTAS) if (!s.pistasVistas.includes(p.id)) s.pistasVistas.push(p.id);
  for (const p of PILOTOS) if (!s.pilotosLiberados.includes(p.id)) s.pilotosLiberados.push(p.id);
  s.dinheiro = Math.max(s.dinheiro, DINHEIRO_LIVRE);
  return s;
}

export function saveNovo(): Save {
  const s: Save = {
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
    opcoes: { musica: 0.55, efeitos: 0.9, sombras: true, resolucao: 1, dificuldade: 1, migradoGraficos: true },
    estatisticas: { corridas: 0, vitorias: 0, derrubadas: 0, quedas: 0, maiorCombo: 0, maiorAr: 0 },
  };
  return LIVRE ? liberarTudo(s) : s;
}

export function carregar(): Save {
  try {
    const t = localStorage.getItem(CHAVE);
    if (!t) return saveNovo();
    const s = JSON.parse(t) as Save;
    // campos que vieram depois ganham o padrao
    const base = saveNovo();
    const junto = { ...base, ...s, opcoes: { ...base.opcoes, ...s.opcoes }, estatisticas: { ...base.estatisticas, ...s.estatisticas } };
    // versoes antigas salvavam queda automatica de resolucao/sombra no celular (ate 50% de 1x DPR):
    // restaura a qualidade cheia uma unica vez na migracao
    if (!s.opcoes?.migradoGraficos) {
      junto.opcoes.resolucao = 1;
      junto.opcoes.sombras = true;
      junto.opcoes.migradoGraficos = true;
      salvar(junto);
    }
    return LIVRE ? liberarTudo(junto) : junto;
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
