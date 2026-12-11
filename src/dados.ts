/**
 * Tudo que o jogo sabe de pista, bike, piloto e carreira. Numero de balanco mora aqui,
 * nao espalhado pelo codigo: ajustar dificuldade e mexer neste arquivo.
 */

export type Mundo = 'mata' | 'canion' | 'neve' | 'vulcao' | 'cidade';

export interface PaletaMundo {
  ceuAlto: string;
  ceuBaixo: string;
  neblina: string;
  neblinaPerto: number;
  neblinaLonge: number;
  sol: string;
  solForca: number;
  ambiente: string;
  terra: string; // pista
  terraEscura: string;
  chao: string; // fora da pista
  chaoAlt: string;
  rocha: string;
  /** atrito extra fora da pista: neve segura menos, canion de areia freia mais */
  gripPista: number;
}

export const PALETAS: Record<Mundo, PaletaMundo> = {
  mata: {
    ceuAlto: '#3E8FD6', ceuBaixo: '#CFE7F2', neblina: '#B9D6DE', neblinaPerto: 60, neblinaLonge: 340,
    sol: '#FFF1D6', solForca: 3.0, ambiente: '#9BC3D8',
    terra: '#8B5E3C', terraEscura: '#6B4529', chao: '#3F7A2E', chaoAlt: '#56913A', rocha: '#7B7F7A', gripPista: 1,
  },
  canion: {
    ceuAlto: '#2E7FD0', ceuBaixo: '#F3D9B1', neblina: '#E8C9A0', neblinaPerto: 80, neblinaLonge: 420,
    sol: '#FFE2B8', solForca: 3.4, ambiente: '#D8B48C',
    terra: '#C2763F', terraEscura: '#9A5A2E', chao: '#B7653A', chaoAlt: '#D08A50', rocha: '#A04E2A', gripPista: 0.95,
  },
  neve: {
    ceuAlto: '#5B8FC9', ceuBaixo: '#E7EEF5', neblina: '#DCE6EF', neblinaPerto: 50, neblinaLonge: 300,
    sol: '#FFFFFF', solForca: 2.6, ambiente: '#BFD2E6',
    terra: '#B9C4CF', terraEscura: '#8E9AA6', chao: '#F2F6FA', chaoAlt: '#E2EAF2', rocha: '#5F6773', gripPista: 0.82,
  },
  cidade: {
    ceuAlto: '#4A9BE0', ceuBaixo: '#F6E3C6', neblina: '#E6D9C6', neblinaPerto: 70, neblinaLonge: 360,
    sol: '#FFE9C9', solForca: 3.1, ambiente: '#C9C2B8',
    terra: '#7C7F86', terraEscura: '#5E6168', chao: '#6F8257', chaoAlt: '#8E8C80', rocha: '#6E6B66', gripPista: 1.05,
  },
  vulcao: {
    ceuAlto: '#1B1430', ceuBaixo: '#C2452A', neblina: '#4A2026', neblinaPerto: 40, neblinaLonge: 260,
    sol: '#FFB27A', solForca: 2.7, ambiente: '#B06A66',
    terra: '#3A3434', terraEscura: '#262222', chao: '#2C2626', chaoAlt: '#443A38', rocha: '#1C1818', gripPista: 0.97,
  },
};

export interface DefPista {
  id: string;
  nome: string;
  subtitulo: string;
  mundo: Mundo;
  semente: number;
  /** comprimento horizontal da linha central, em metros */
  comprimento: number;
  largura: number;
  /** queda media por metro (0,18 = 18%) */
  inclinacao: number;
  /** 0..1: quanto a pista serpenteia */
  sinuosidade: number;
  /** saltos por quilometro */
  saltos: number;
  /** quantos atalhos de trilha estreita existem */
  atalhos: number;
  /** densidade de arvores (0..1) */
  mata: number;
  dificuldade: 1 | 2 | 3 | 4;
}

export const PISTAS: DefPista[] = [
  { id: 'tucano', nome: 'Trilha do Tucano', subtitulo: 'Mata fechada, atalhos íngremes e descidas fora da pista', mundo: 'mata', semente: 11, comprimento: 1750, largura: 13, inclinacao: 0.22, sinuosidade: 0.55, saltos: 6, atalhos: 6, mata: 0.72, dificuldade: 1 },
  { id: 'garganta', nome: 'Garganta Vermelha', subtitulo: 'Cânion seco, saltos longos e despencos fora da pista', mundo: 'canion', semente: 27, comprimento: 2000, largura: 14, inclinacao: 0.24, sinuosidade: 0.48, saltos: 8, atalhos: 7, mata: 0.3, dificuldade: 2 },
  { id: 'pico', nome: 'Pico Gelado', subtitulo: 'Neve batida, pouca aderência e cortes íngremes entre pinheiros', mundo: 'neve', semente: 43, comprimento: 2150, largura: 12, inclinacao: 0.25, sinuosidade: 0.7, saltos: 8, atalhos: 7, mata: 0.62, dificuldade: 3 },
  { id: 'cidade', nome: 'Morro da Cidade Alta', subtitulo: 'Descida urbana entre casas, becos íngremes e torcida na janela', mundo: 'cidade', semente: 58, comprimento: 1950, largura: 11, inclinacao: 0.27, sinuosidade: 0.75, saltos: 9, atalhos: 7, mata: 0.12, dificuldade: 3 },
  { id: 'cratera', nome: 'Cratera Negra', subtitulo: 'Rocha vulcânica, lava e despencos radicais no abismo', mundo: 'vulcao', semente: 71, comprimento: 2400, largura: 12, inclinacao: 0.28, sinuosidade: 0.65, saltos: 10, atalhos: 8, mata: 0.25, dificuldade: 4 },
];

export interface DefBike {
  id: string;
  nome: string;
  descricao: string;
  preco: number;
  cor: string;
  /** cada atributo de 1 a 10 */
  velocidade: number;
  aceleracao: number;
  controle: number;
  suspensao: number;
  forca: number;
  /** bike que nao se compra: libera com estrelas de desafio */
  estrelas?: number;
}

export const BIKES: DefBike[] = [
  { id: 'viralata', nome: 'Vira-Lata', descricao: 'Equilibrada e perdoa erro. A de todo começo.', preco: 0, cor: '#E63A1F', velocidade: 4, aceleracao: 5, controle: 5, suspensao: 5, forca: 4 },
  { id: 'serrote', nome: 'Serrote', descricao: 'Leve e nervosa. Faz curva em cima de moeda.', preco: 2500, cor: '#1FA7E6', velocidade: 5, aceleracao: 7, controle: 8, suspensao: 4, forca: 3 },
  { id: 'trator', nome: 'Trator', descricao: 'Pesada, estável e bate forte no braço.', preco: 4000, cor: '#4CB944', velocidade: 7, aceleracao: 4, controle: 4, suspensao: 8, forca: 8 },
  { id: 'foguete', nome: 'Foguete', descricao: 'Feita para reta. Na descida ninguém pega.', preco: 7000, cor: '#F2B705', velocidade: 9, aceleracao: 6, controle: 5, suspensao: 5, forca: 5 },
  { id: 'cometa', nome: 'Cometa', descricao: 'Não se compra: aparece para quem junta 15 estrelas.', preco: 0, estrelas: 15, cor: '#3DFFD0', velocidade: 9, aceleracao: 9, controle: 9, suspensao: 7, forca: 6 },
  { id: 'fenix', nome: 'Fênix', descricao: 'O topo de linha. Para quem já domina a serra.', preco: 14000, cor: '#C13CE6', velocidade: 10, aceleracao: 8, controle: 8, suspensao: 8, forca: 7 },
];

export type Melhoria = 'motor' | 'pneus' | 'suspensao' | 'luvas';
export const MELHORIAS: { id: Melhoria; nome: string; efeito: string }[] = [
  { id: 'motor', nome: 'Transmissão', efeito: 'Pedalada e sprint mais fortes' },
  { id: 'pneus', nome: 'Pneus', efeito: 'Mais aderência na curva e fora da pista' },
  { id: 'suspensao', nome: 'Suspensão', efeito: 'Aterrissagem tolera mais ângulo' },
  { id: 'luvas', nome: 'Luvas de briga', efeito: 'Soco mais forte e mais alcance' },
];
export const PRECO_MELHORIA = [600, 1400, 3000];

export interface DefPiloto {
  id: string;
  nome: string;
  apelido: string;
  camisa: string;
  calca: string;
  capacete: string;
  /** IA: 0..1 */
  habilidade: number;
  agressividade: number;
  ousadia: number;
}

export const PILOTOS: DefPiloto[] = [
  { id: 'voce', nome: 'Você', apelido: '', camisa: '#E63A1F', calca: '#22262E', capacete: '#F4F4F2', habilidade: 0, agressividade: 0, ousadia: 0 },
  { id: 'tico', nome: 'Tico Ladeira', apelido: 'O Freio é Opcional', camisa: '#1FA7E6', calca: '#16324A', capacete: '#FFD23F', habilidade: 0.55, agressividade: 0.3, ousadia: 0.7 },
  { id: 'bia', nome: 'Bia Cascalho', apelido: 'Cotovelo de Aço', camisa: '#F25CA2', calca: '#2B1B2F', capacete: '#1C1C1C', habilidade: 0.62, agressividade: 0.85, ousadia: 0.4 },
  { id: 'ze', nome: 'Zé Barranco', apelido: 'Sempre Chega', camisa: '#4CB944', calca: '#3B3125', capacete: '#E8E2D0', habilidade: 0.5, agressividade: 0.55, ousadia: 0.3 },
  { id: 'nina', nome: 'Nina Poeira', apelido: 'Rainha do Mortal', camisa: '#F2B705', calca: '#232323', capacete: '#7A3CE6', habilidade: 0.68, agressividade: 0.25, ousadia: 0.95 },
  { id: 'caio', nome: 'Caio Rampa', apelido: 'Mão Pesada', camisa: '#7A3CE6', calca: '#1E1E28', capacete: '#E63A1F', habilidade: 0.58, agressividade: 0.95, ousadia: 0.55 },
  { id: 'neide', nome: 'Vó Neide', apelido: 'A Lenda da Serra', camisa: '#FFFFFF', calca: '#7C2B2B', capacete: '#C9A227', habilidade: 0.9, agressividade: 0.6, ousadia: 0.8 },
];

export interface Torneio {
  id: string;
  nome: string;
  pistas: string[];
  /** multiplica habilidade da IA */
  nivel: number;
  premio: number;
  /** desbloqueia ao terminar (pódio) o anterior */
  requer?: string;
  rivais: string[];
}

export const TORNEIOS: Torneio[] = [
  { id: 'bronze', nome: 'Copa Barro', pistas: ['tucano', 'garganta'], nivel: 0.78, premio: 1500, rivais: ['tico', 'bia', 'ze', 'nina', 'caio'] },
  { id: 'prata', nome: 'Circuito Pedra', pistas: ['garganta', 'pico', 'tucano'], nivel: 0.92, premio: 3500, requer: 'bronze', rivais: ['tico', 'bia', 'ze', 'nina', 'caio'] },
  { id: 'ouro', nome: 'Desafio da Serra', pistas: ['pico', 'cidade', 'cratera'], nivel: 1.04, premio: 7000, requer: 'prata', rivais: ['tico', 'bia', 'nina', 'caio', 'neide'] },
  { id: 'lenda', nome: 'Rei da Montanha', pistas: ['tucano', 'garganta', 'cidade', 'pico', 'cratera'], nivel: 1.15, premio: 15000, requer: 'ouro', rivais: ['bia', 'nina', 'caio', 'neide', 'tico'] },
];

export const PONTOS_POSICAO = [10, 8, 6, 4, 2, 1];
export const PREMIO_POSICAO = [600, 400, 260, 160, 90, 50];

/** Manobras de agarrar: combinacao dos quatro botoes (1=J/LB, 2=K/LT, 3=L/RB, 4=I/RT). */
export interface DefManobra {
  nome: string;
  pontos: number;
  /** pose: o que sai do lugar */
  pose: Pose;
}
export type Pose =
  | 'superman' | 'semmao' | 'sempe' | 'canca' | 'nacnac' | 'tabletop' | 'tobogan'
  | 'umamao' | 'umpe' | 'abraco' | 'tesoura' | 'pendurado' | 'preguica' | 'xis' | 'assinatura';

export const MANOBRAS: Record<string, DefManobra> = {
  '1': { nome: 'Uma Mão', pontos: 150, pose: 'umamao' },
  '2': { nome: 'Um Pé', pontos: 150, pose: 'umpe' },
  '3': { nome: 'Can-Can', pontos: 250, pose: 'canca' },
  '4': { nome: 'Nac-Nac', pontos: 300, pose: 'nacnac' },
  '12': { nome: 'Tabletop', pontos: 400, pose: 'tabletop' },
  '13': { nome: 'Sem Mão', pontos: 450, pose: 'semmao' },
  '14': { nome: 'Toboggan', pontos: 400, pose: 'tobogan' },
  '23': { nome: 'Sem Pé', pontos: 450, pose: 'sempe' },
  '24': { nome: 'Tesoura', pontos: 500, pose: 'tesoura' },
  '34': { nome: 'Abraço no Guidão', pontos: 500, pose: 'abraco' },
  '123': { nome: 'Superman', pontos: 750, pose: 'superman' },
  '124': { nome: 'Cliffhanger', pontos: 800, pose: 'pendurado' },
  '134': { nome: 'Lazy Boy', pontos: 800, pose: 'preguica' },
  '234': { nome: 'X-Up Duplo', pontos: 850, pose: 'xis' },
  '1234': { nome: 'Superman Sem Mão', pontos: 1200, pose: 'superman' },
};
export const ASSINATURA: DefManobra = { nome: 'VOO DO CONDOR', pontos: 5000, pose: 'assinatura' };

/** o que cada rival fala quando bate (bate) e quando cai por sua causa (cai) */
export const FALAS: Record<string, { bate: string[]; cai: string[] }> = {
  tico: { bate: ['Freio é pra quem tem medo!', 'Licença, tô com pressa!'], cai: ['Ei! Isso não vale!', 'Volto já, me espera...'] },
  bia: { bate: ['Cotovelo de aço, meu bem.', 'Essa linha é minha.', 'Sai da frente!'], cai: ['Você vai ver na próxima curva.', 'Anotei sua placa.'] },
  ze: { bate: ['Sem ofensa, é trabalho.', 'Desculpa, escorregou.'], cai: ['Tudo bem, eu sempre chego.', 'Ai, minha coluna.'] },
  nina: { bate: ['Abre espaço pro mortal!', 'Olha pra cima!'], cai: ['Nem doeu. Doeu sim.', 'Errou meu ângulo.'] },
  caio: { bate: ['Mão pesada, falei.', 'Gostou? Tem mais.', 'Aqui é na base do braço!'], cai: ['Isso vai ter volta.', 'Sorte de principiante.'] },
  neide: { bate: ['Respeita os mais velhos, criança.', 'Na minha época a gente descia sem freio.'], cai: ['Ora, que petulância!', 'Meu tricô me esperando e eu aqui.'] },
};
