import * as THREE from 'three';
import { ASSINATURA, MANOBRAS, type DefBike, type DefManobra, type DefPiloto, type Pose } from '../dados';
import { Dica, Pista, type Consulta } from '../mundo/pista';
import { anguloDif, aproxima, clamp } from '../util';
import type { Visual } from './rig';

export const G = 11.5;
/** aceleracao lateral maxima antes de a traseira sair (m/s2); a IA planeja a curva com o mesmo */
export const ADERENCIA = 17;
/**
 * A descida empurra mais do que a gravidade de verdade: e o que faz a bike responder ao
 * terreno, acelerar forte no trecho ingreme e perder embalo no plano. Subida fica fisica.
 */
export const DESCIDA = 1.3;

const MOTIVO_BATIDA: Record<string, string> = {
  arvore: 'Abraçou uma árvore',
  pedra: 'Beijou a pedra',
  casa: 'Entrou na casa do vizinho',
  poste: 'Abraçou o poste',
  placa: 'Leu a placa de perto',
  arco: 'Bateu no pé do arco',
}; // gravidade de jogo: um pouco mais que a real, o salto nao flutua

export interface Comandos {
  virar: number; // -1 esquerda .. +1 direita
  inclinar: number; // +1 frente (W) .. -1 tras (S), no ar vira mortal
  pedalar: boolean;
  frear: boolean;
  sprint: boolean;
  pular: boolean;
  socoE: boolean; // borda de subida
  socoD: boolean;
  turbo: boolean;
  arremessar: boolean;
  botoes: [boolean, boolean, boolean, boolean];
}

export const comandosVazios = (): Comandos => ({
  virar: 0, inclinar: 0, pedalar: false, frear: false, sprint: false, pular: false,
  socoE: false, socoD: false, turbo: false, arremessar: false, botoes: [false, false, false, false],
});

export interface Atributos {
  velocidade: number; // multiplicador de reta (arrasto menor)
  aceleracao: number;
  aderencia: number;
  suspensao: number; // tolerancia de pouso em rad
  forca: number;
  alcance: number;
}

export function atributosDe(b: DefBike, melhorias: Record<string, number>): Atributos {
  const m = (k: string) => melhorias[k] ?? 0;
  return {
    velocidade: 0.86 + b.velocidade * 0.025 + m('motor') * 0.012,
    aceleracao: 0.8 + b.aceleracao * 0.04 + m('motor') * 0.06,
    aderencia: 0.85 + b.controle * 0.035 + m('pneus') * 0.05,
    suspensao: 0.42 + b.suspensao * 0.025 + m('suspensao') * 0.05,
    forca: 0.8 + b.forca * 0.05 + m('luvas') * 0.12,
    alcance: 2.2 + m('luvas') * 0.2,
  };
}

export type Evento =
  | { tipo: 'manobra'; piloto: Piloto; nome: string; pontos: number }
  | { tipo: 'pouso'; piloto: Piloto; pontos: number; mult: number; perfeito: boolean; nomes: string[] }
  | { tipo: 'queda'; piloto: Piloto; motivo: string }
  | { tipo: 'soco'; autor: Piloto; alvo: Piloto; forte: boolean }
  | { tipo: 'derrubou'; autor: Piloto; alvo: Piloto }
  | { tipo: 'item'; piloto: Piloto; item: string }
  | { tipo: 'turbo'; piloto: Piloto }
  | { tipo: 'arremesso'; piloto: Piloto }
  | { tipo: 'aterrissagem'; piloto: Piloto; impacto: number }
  | { tipo: 'decolagem'; piloto: Piloto }
  | { tipo: 'pulo'; piloto: Piloto }
  | { tipo: 'chegada'; piloto: Piloto }
  | { tipo: 'combo_perdido'; piloto: Piloto };

export interface Mundo {
  pista: Pista;
  pilotos: Piloto[];
  emitir: (e: Evento) => void;
  colisoresPerto: (x: number, z: number) => { x: number; z: number; r: number; topo: number; tipo: string }[];
  poeira: (x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number, tipo: 'poeira' | 'terra' | 'faisca' | 'turbo') => void;
  lancarGarrafa: (autor: Piloto) => void;
}

export class Piloto {
  def: DefPiloto;
  bike: DefBike;
  at: Atributos;
  visual: Visual;
  ehJogador: boolean;
  /** 0 ou 1 para jogador humano, -1 para a IA */
  indice = -1;
  largadaPerfeita = false;
  foraTempo = 0;
  /** multiplica o arrasto: a IA usa para nao fugir nem sumir atras do jogador */
  elastico = 1;
  numero: number;

  pos = new THREE.Vector3();
  vel = new THREE.Vector3(); // velocidade 3D (vale no ar; no chao e derivada)
  v = 0; // velocidade escalar no chao
  rumo = 0;
  noChao = true;
  dica = new Dica();
  q: Consulta = { h: 0, caminho: 0, l: 0, s: 0, dist: 0, aspereza: 0 };
  s = 0; // progresso na pista principal
  sMax = 0;
  normal = new THREE.Vector3(0, 1, 0);
  arfagem = 0; // inclinacao frente-tras do chao (rad)
  rolagemChao = 0;

  // estado de corrida
  estado: 'grade' | 'correndo' | 'caido' | 'chegou' = 'grade';
  tempoChegada = Infinity;
  folego = 100;
  adrenalina = 0;
  saude = 100;
  garrafas = 0;
  turbo = 0;
  invuln = 0;
  cambaleio = 0;
  tempoCaido = 0;
  motivoQueda = '';
  quedas = 0;
  derrubadas = 0;
  usouAtalho = false;
  /** maior numero de pousos encadeados num combo */
  maiorSequencia = 0;
  // empinada (manual): equilibrio de -1 a 1, passou disso perde o combo
  empinando = false;
  equilibrio = 0;
  private tempoEmpinada = 0;
  private pontosEmpinada = 0;

  // ar e manobras
  tempoAr = 0;
  alturaMax = 0;
  giro = 0; // rotacao de giro acumulada no ar (rad, em torno do eixo vertical do corpo)
  mortal = 0; // rotacao de mortal acumulada (rad)
  arfagemAr = 0; // nariz acompanhando a trajetoria
  poseAtual: Pose | null = null;
  pesoPose = 0;
  manobraAtual: DefManobra | null = null;
  chaveAtual = '';
  segurando = 0;
  pontosAr = 0;
  nomesAr: string[] = [];
  combo = 0;
  pontosCombo = 0;
  nomesCombo: string[] = [];
  janelaCombo = 0;
  usadasCombo = new Map<string, number>();
  pontosManobra = 0; // total da corrida
  melhorCombo = 0;
  maiorAr = 0;
  private assinaturaFeita = false;
  /** combinacao que acabou de mudar e ha quanto tempo esta estavel */
  private chaveCandidata = '';
  private estavel = 0;
  dbg: Record<string, number> = {};
  private parado = 0;

  // combate
  socoLado = -1;
  socoFase = -1;
  socoChute = false;
  socoAcertou = false;
  recarga = 0;

  // visual
  rodaAng = 0;
  pedalAng = Math.PI / 2; // comeca com pedais nivelados (3 e 9 horas)
  inclinacaoVis = 0;
  virarSuave = 0;
  compressao = 0;
  /** angulo visual de deriva da traseira quando derrapa ou sai de lado no limite de aderencia */
  deriva = 0;
  private freandoVis = 0;
  private pularCarga = 0;
  /** ultimo comando aplicado na fisica, usado para atualizar o visual 1x por quadro */
  ultimoComando: Comandos = comandosVazios();
  /** quem chega na rampa segurando W ou A/D nao pode sair girando sem querer: o
   * comando so vale no ar depois de soltar e apertar de novo */
  private travaGiro = false;
  private travaMortal = false;
  private pularAntes = false;
  private vyChao = 0;
  // boneco caido
  private bonecoVel = new THREE.Vector3();
  private bonecoGiro = new THREE.Vector3();
  private bikeVel = new THREE.Vector3();
  private bikePos = new THREE.Vector3();

  constructor(def: DefPiloto, bike: DefBike, at: Atributos, visual: Visual, ehJogador: boolean, numero: number) {
    this.def = def;
    this.bike = bike;
    this.at = at;
    this.visual = visual;
    this.ehJogador = ehJogador;
    this.numero = numero;
  }

  get noAr() {
    return !this.noChao && this.estado !== 'caido';
  }
  get velocidadeKmh() {
    const h = this.noChao ? this.v : Math.hypot(this.vel.x, this.vel.z);
    return h * 3.6;
  }
  get frente() {
    return new THREE.Vector3(Math.sin(this.rumo), 0, Math.cos(this.rumo));
  }
  get direita() {
    return new THREE.Vector3(-Math.cos(this.rumo), 0, Math.sin(this.rumo));
  }

  colocar(pista: Pista, s: number, l: number) {
    const p = pista.pontoEm(s, l);
    this.rumo = p.rumo;
    this.pos.set(p.x, 0, p.z);
    this.q = pista.consultar(p.x, p.z, this.dica);
    this.pos.y = this.q.h;
    this.s = this.q.s;
    this.sMax = Math.max(this.sMax, this.s);
    this.v = 0;
    this.vel.set(0, 0, 0);
    this.noChao = true;
    this.vyChao = 0;
    this.giro = this.mortal = this.arfagemAr = 0;
    this.pesoPose = 0;
    this.poseAtual = null;
    this.manobraAtual = null;
    this.chaveAtual = '';
  }

  private altura(pista: Pista, x: number, z: number) {
    return pista.consultar(x, z, this.dica).h;
  }

  /** um passo fixo de simulacao */
  passo(dt: number, c: Comandos, m: Mundo) {
    const pista = m.pista;
    this.invuln = Math.max(0, this.invuln - dt);
    this.recarga = Math.max(0, this.recarga - dt);
    this.cambaleio = Math.max(0, this.cambaleio - dt);
    this.turbo = Math.max(0, this.turbo - dt);

    if (this.estado === 'caido') {
      this.passoCaido(dt, m);
      return;
    }
    this.ultimoComando = c;
    if (this.estado === 'grade') return;

    // ---- soco ----
    if (this.socoFase >= 0) {
      this.socoFase += dt / 0.34;
      if (!this.socoAcertou && this.socoFase > 0.35) {
        this.socoAcertou = true;
        this.resolverSoco(m);
      }
      if (this.socoFase >= 1) this.socoFase = -1;
    } else if ((c.socoE || c.socoD) && this.recarga <= 0) {
      this.socoLado = c.socoE ? 0 : 1;
      this.socoFase = 0;
      this.socoAcertou = false;
      this.socoChute = this.adrenalina >= 66;
      this.recarga = 0.5;
    }
    if (c.arremessar && this.garrafas > 0 && this.recarga <= 0) {
      this.garrafas--;
      this.recarga = 0.4;
      m.lancarGarrafa(this);
      m.emitir({ tipo: 'arremesso', piloto: this });
    }
    if (c.turbo && this.adrenalina >= 33 && this.turbo <= 0) {
      this.adrenalina -= 33;
      this.turbo = 2.4;
      m.emitir({ tipo: 'turbo', piloto: this });
    }

    if (this.noChao) this.passoChao(dt, c, m);
    else this.passoAr(dt, c, m);

    if (this.estado !== 'correndo' && this.estado !== 'chegou') return;

    // ---- colisao com arvore e pedra ----
    const col = m.colisoresPerto(this.pos.x, this.pos.z);
    for (const o of col) {
      const dx = this.pos.x - o.x;
      const dz = this.pos.z - o.z;
      const d = Math.hypot(dx, dz);
      const raio = o.r + 0.35;
      if (d < raio && this.pos.y < o.topo) {
        const vel = this.noChao ? this.v : this.vel.length();
        if (vel > 7.5 && this.invuln <= 0 && this.estado === 'correndo' && o.tipo !== 'fardo') {
          this.cair(m, MOTIVO_BATIDA[o.tipo]);
          return;
        }
        // fardo de feno: e para isso que ele esta na curva. Segura e freia (o empurrao
        // abaixo ja corta a velocidade no chao; no ar, corta aqui), sem queda
        if (o.tipo === 'fardo') {
          this.vel.x *= 0.6;
          this.vel.z *= 0.6;
          if (vel > 6 && Math.random() < 0.5) m.poeira(o.x, this.pos.y + 0.6, o.z, 0, 1.5, 0, 4, 'terra');
        }
        // devagar: so empurra para fora
        const nx = dx / (d || 1);
        const nz = dz / (d || 1);
        this.pos.x = o.x + nx * raio;
        this.pos.z = o.z + nz * raio;
        if (this.noChao) this.pos.y = this.altura(m.pista, this.pos.x, this.pos.z);
        this.v *= 0.6;
      }
    }

    // ---- empurra-empurra entre pilotos ----
    for (const o of m.pilotos) {
      if (o === this || o.estado === 'caido' || o.estado === 'grade') continue;
      const dx = this.pos.x - o.pos.x;
      const dz = this.pos.z - o.pos.z;
      const dy = this.pos.y - o.pos.y;
      const d2 = dx * dx + dz * dz;
      if (d2 < 0.85 * 0.85 && Math.abs(dy) < 1.2) {
        const d = Math.sqrt(d2) || 0.01;
        const sep = (0.85 - d) * 0.5;
        this.pos.x += (dx / d) * sep;
        this.pos.z += (dz / d) * sep;
        if (this.noChao) this.pos.y = this.altura(m.pista, this.pos.x, this.pos.z);
        // quem vem atras perde um pouco
        const rel = dx * Math.sin(this.rumo) + dz * Math.cos(this.rumo);
        if (rel < 0) this.v *= 0.995;
      }
    }

    // ---- itens: so o jogador e a IA, via mundo (feito na corrida) ----
    // preso (enroscado na pedra, de frente para o barranco): volta para a pista
    if (this.estado === 'correndo' && Math.abs(this.v) < 0.8 && this.noChao) {
      this.parado += dt;
      if (this.parado > 3.5) {
        this.parado = 0;
        this.renascer(pista);
        return;
      }
    } else this.parado = 0;
    this.folego = clamp(this.folego + (c.sprint && c.pedalar && this.noChao && this.v > 2 ? -28 : 14) * dt, 0, 100);
  }

  private passoChao(dt: number, c: Comandos, m: Mundo) {
    const pista = m.pista;
    const at = this.at;
    const f = this.frente;
    // inclinacao ao longo do rumo e de lado
    const hF = this.altura(pista, this.pos.x + f.x * 0.6, this.pos.z + f.z * 0.6);
    const hT = this.altura(pista, this.pos.x - f.x * 0.6, this.pos.z - f.z * 0.6);
    const r = this.direita;
    const hD = this.altura(pista, this.pos.x + r.x * 0.4, this.pos.z + r.z * 0.4);
    const hE = this.altura(pista, this.pos.x - r.x * 0.4, this.pos.z - r.z * 0.4);
    const incl = (hF - hT) / 1.2;
    this.arfagem = Math.atan(incl);
    this.rolagemChao = Math.atan((hD - hE) / 0.8);
    const cosA = Math.cos(this.arfagem);
    const sinA = Math.sin(this.arfagem);
    this.q = pista.consultar(this.pos.x, this.pos.z, this.dica);
    const fora = this.q.caminho < 0;
    const emIngreme = this.q.caminho > 0 && pista.caminhos[this.q.caminho]?.tipo === 'ingreme';
    const enc = fora ? pista.emEncostaIngreme(this.pos.x, this.pos.z) : 0;
    const decliveDesc = Math.max(0, -sinA);
    const aspereza = this.q.aspereza;
    // fora da pista e nos despencos muito ingremes a bike solta mais a traseira: e o risco
    const fatorFora = fora
      ? clamp(0.8 - Math.max(0, decliveDesc - 0.24) * 0.52 - enc * 0.08, 0.46, 0.8)
      : emIngreme
        ? clamp(0.9 - Math.max(0, decliveDesc - 0.3) * 0.42, 0.62, 0.9)
        : 1;
    const grip = fatorFora * at.aderencia * (pista.def.mundo === 'neve' && !fora ? 0.86 : 1);

    // ---- empinada: segura L no chao; W abaixa a frente, S levanta ----
    const querEmpinar = c.botoes[2] && this.estado === 'correndo';
    if (querEmpinar && !this.empinando && Math.abs(this.v) > 4 && this.socoFase < 0) {
      this.empinando = true;
      this.equilibrio = (Math.random() - 0.5) * 0.2;
      this.tempoEmpinada = 0;
      this.pontosEmpinada = 0;
      m.emitir({ tipo: 'manobra', piloto: this, nome: 'Empinada', pontos: 100 });
    }
    if (this.empinando) {
      if (!querEmpinar) this.terminarEmpinada(m, true);
      else {
        // instavel de proposito: o desvio cresce sozinho e a ladeira puxa a frente
        this.equilibrio += (this.equilibrio * 1.35 + (Math.random() - 0.5) * 1.2 - this.arfagem * 0.5) * dt - c.inclinar * 2.6 * dt;
        this.tempoEmpinada += dt;
        this.pontosEmpinada += 110 * dt * (1 + this.tempoEmpinada * 0.2);
        if (Math.abs(this.equilibrio) > 1) this.terminarEmpinada(m, false);
      }
    }

    // ---- forcas ----
    // descida muito ingreme (atalho abismo ou encosta fora da pista) embala forte e da vantagem real
    const boostIngreme = sinA < -0.3 ? 1 + clamp((-sinA - 0.3) * 0.55, 0, 0.24) : 1;
    let a = -G * sinA * (sinA < 0 ? DESCIDA * boostIngreme : 1);
    const correndo = this.estado === 'correndo';
    if (correndo && c.pedalar && !this.empinando) {
      const forte = c.sprint && this.folego > 1;
      const teto = forte ? 25 : 18;
      a += (forte ? 7 : 4.2) * at.aceleracao * clamp(1 - this.v / (teto * at.velocidade), 0, 1) + (forte ? 0.6 : 0.3);
    }
    if (this.turbo > 0) a += 13 * clamp(1 - this.v / 38, 0, 1);
    // arrasto baixo: no trecho ingreme a bike passa dos 100 km/h e e o freio que decide a
    // curva. O mato fora da pista segura no plano, mas nas descidas ingremes a gravidade vence
    const arrasto = (0.0039 / at.velocidade) * this.elastico;
    a -= arrasto * this.v * Math.abs(this.v);
    a -= (0.15 + aspereza * (0.72 - enc * 0.18)) * Math.sign(this.v);
    // freio mais forte quanto mais rapido, mas perde eficiencia em terreno solto muito ingreme
    const freioTerreno = fora
      ? clamp(0.86 - Math.max(0, decliveDesc - 0.25) * 0.45, 0.58, 0.86)
      : emIngreme
        ? clamp(0.92 - Math.max(0, decliveDesc - 0.3) * 0.3, 0.72, 0.92)
        : 1;
    const freio = (8 + clamp((Math.abs(this.v) - 15) * 0.18, 0, 4)) * freioTerreno;
    const freandoAgora = (c.frear && !this.empinando) || this.estado === 'chegou';
    if (freandoAgora) {
      a -= (this.estado === 'chegou' ? 5 : freio) * Math.sign(this.v);
      // transferencia de peso na freada comprime a suspensao dianteira
      if (Math.abs(this.v) > 5) this.compressao = Math.max(this.compressao, clamp(Math.abs(this.v) * 0.012, 0.08, 0.34));
    }
    this.freandoVis = aproxima(this.freandoVis, freandoAgora && Math.abs(this.v) > 3 ? 1 : 0, 12, dt);
    this.v += a * dt;
    if (this.v < 0) this.v = Math.max(this.v, -1.5);
    if (!correndo && this.estado !== 'chegou') this.v = 0;

    // ---- direcao ----
    // terreno irregular em alta velocidade nas descidas muito ingremes exige correcao no guidao
    let tremor = 0;
    if ((fora || emIngreme) && Math.abs(this.v) > 16 && decliveDesc > 0.28) {
      const intenso = clamp((Math.abs(this.v) - 16) / 18, 0, 1) * clamp((decliveDesc - 0.28) / 0.35, 0, 1);
      const absorcao = clamp(1.15 - (at.suspensao - 0.42) * 1.1, 0.45, 1.15);
      tremor = Math.sin(this.pos.x * 1.9 + this.pos.z * 2.3) * 0.36 * intenso * absorcao * (fora ? 1 : 0.6);
      if (Math.random() < intenso * 0.22) this.compressao = Math.max(this.compressao, 0.22 * intenso * absorcao);
    }
    const alvoVirar = c.virar + tremor + (this.cambaleio > 0 ? Math.sin(this.cambaleio * 30) * 0.6 : 0);
    // resposta mais viva ao virar e ainda mais rapida ao centralizar o guidao
    const kVirar = Math.abs(c.virar) < 0.08 ? 16 : 13;
    this.virarSuave = aproxima(this.virarSuave, alvoVirar, kVirar, dt);
    const vAbs = Math.abs(this.v);
    const taxa = 2.75 / (1 + vAbs / 13.5);
    let w = -this.virarSuave * taxa * clamp(vAbs / 2.2, 0, 1);
    const derrapa = c.frear && !this.empinando && Math.abs(c.virar) > 0.35 && vAbs > 6;
    if (derrapa) {
      w *= 1.65;
      this.v -= 2.0 * dt * Math.sign(this.v);
      if (Math.random() < 0.6) {
        m.poeira(this.pos.x - f.x * 0.6, this.pos.y + 0.1, this.pos.z - f.z * 0.6, -f.x * 2 + r.x * this.virarSuave * 3, 1.5, -f.z * 2 + r.z * this.virarSuave * 3, 2, 'poeira');
      }
    }
    // limite de aderencia: passou, a bike sai de traseira e perde velocidade. Berma
    // inclinada para dentro da curva segura a bike como parede: e onde se carrega embalo
    const berma = clamp(-Math.sign(this.virarSuave) * this.rolagemChao, 0, 0.55);
    const limite = ADERENCIA * grip * (derrapa ? 1.3 : 1) + G * Math.sin(berma) * 1.25;
    const lat = vAbs * Math.abs(w);
    let excessoLat = 0;
    if (lat > limite) {
      excessoLat = clamp((lat - limite) / 14, 0, 1);
      w *= limite / lat;
      this.v -= (lat - limite) * 0.075 * dt * Math.sign(this.v);
      if (Math.random() < 0.45) m.poeira(this.pos.x, this.pos.y + 0.1, this.pos.z, r.x * 2, 1, r.z * 2, 1, fora ? 'terra' : 'poeira');
    }
    // angulo visual de deriva da traseira (sai de lado na derrapagem ou no limite de grip)
    const alvoDeriva = (derrapa ? 0.24 : 0) * -Math.sign(this.virarSuave) + excessoLat * 0.22 * -Math.sign(this.virarSuave);
    this.deriva = aproxima(this.deriva, alvoDeriva, 8, dt);
    this.rumo += w * dt;

    // ---- pulo (bunny hop): segura para carregar, solta para pular ----
    if (c.pular) this.pularCarga = Math.min(0.45, this.pularCarga + dt);
    const soltou = this.pularAntes && !c.pular;
    this.pularAntes = c.pular;
    this.compressao = aproxima(this.compressao, c.pular ? this.pularCarga * 1.6 : 0, 14, dt);

    // ---- movimento ----
    const avanco = this.v * cosA * dt;
    const nx = this.pos.x + Math.sin(this.rumo) * avanco;
    const nz = this.pos.z + Math.cos(this.rumo) * avanco;
    const q2 = pista.consultar(nx, nz, this.dica);
    const vyImpl = (q2.h - this.pos.y) / dt;

    if (soltou && correndo) {
      const imp = 3.4 + (this.pularCarga / 0.45) * 2.6;
      this.pularCarga = 0;
      this.decolar(nx, nz, this.v * cosA, Math.max(this.vyChao, 0) + imp, m);
      m.emitir({ tipo: 'pulo', piloto: this });
      return;
    }
    if (!c.pular) this.pularCarga = 0;

    // fundo da vala: nao ha como sair pedalando
    const ob = pista.obstaculoEm(q2.s);
    if (ob && ob.tipo === 'vala' && q2.caminho === 0 && Pista.perfil(ob, q2.s, q2.l) < -1.0 && this.invuln <= 0) {
      this.pos.x = nx;
      this.pos.z = nz;
      this.pos.y = q2.h;
      this.cair(m, 'Caiu na vala');
      return;
    }
    // degrau para cima: bateu na parede (fundo da vala, borda de pedra)
    if (q2.h - this.pos.y > 0.5 && vAbs > 1) {
      if (vAbs > 6 && this.invuln <= 0) {
        this.cair(m, 'Bateu de frente');
        return;
      }
      this.v = 0;
      return;
    }
    // o chao cai mais rapido que a gravidade puxa: decola (crista de rampa, beira de drop).
    // A velocidade vertical de referencia vem da inclinacao sob a roda, nao da diferenca
    // de altura entre passos: um empurrao de lado mudaria a altura e lancaria o piloto
    // inclinacao de tras (onde a roda esta), nao a central: na quina da rampa a central
    // mistura o chao de antes e o buraco de depois e decola o piloto para baixo
    const inclTras = (this.pos.y - hT) / 0.6;
    const vyRampa = this.v * Math.sin(Math.atan(inclTras));
    if (vyImpl < Math.min(this.vyChao, vyRampa) - G * dt - 0.45 && this.v > 2) {
      // confirma olhando um pouco a frente: na emenda entre dois trechos de inclinacao o
      // chao "foge" por um quadro e volta; isso nao e salto, e tremedeira
      const t = 0.12;
      const ax = nx + Math.sin(this.rumo) * this.v * cosA * t;
      const az = nz + Math.cos(this.rumo) * this.v * cosA * t;
      const yBal = this.pos.y + vyRampa * t - 0.5 * G * t * t;
      if (yBal - this.altura(pista, ax, az) > 0.12) {
        this.decolar(nx, nz, this.v * cosA, clamp(vyRampa, -this.v, this.v), m);
        return;
      }
    }
    this.pos.x = nx;
    this.pos.z = nz;
    this.pos.y = q2.h;
    // suspensao trabalha: o chao subindo de repente (pedra, lombada, pe de rampa) afunda
    // a bike e o piloto, em vez de o boneco passar duro por cima de tudo
    const choque = vyImpl - this.vyChao;
    if (choque > 0.6) this.compressao = Math.max(this.compressao, clamp(choque * 0.09, 0, 0.75));
    this.vyChao = clamp(vyImpl, vyRampa - 2, vyRampa + 2);
    this.vel.set(Math.sin(this.rumo) * this.v * cosA, vyImpl, Math.cos(this.rumo) * this.v * cosA);
    this.q = q2;
    this.s = q2.s;
    if (q2.caminho > 0) this.usouAtalho = true;
    if (this.q.caminho === 0 || this.q.caminho < 0) this.sMax = Math.max(this.sMax, this.s);
    else this.sMax = Math.max(this.sMax, this.s);

    // janela de combo correndo no chao
    if (this.combo > 0 && !this.empinando) {
      this.janelaCombo -= dt;
      if (this.janelaCombo <= 0) this.fecharCombo(m);
    }
    // poeira da roda de tras (mais terra voando nos despencos fora da pista)
    if (vAbs > 9 && Math.random() < (fora || emIngreme ? (decliveDesc > 0.32 ? 0.78 : 0.5) : 0.25)) {
      m.poeira(this.pos.x - f.x * 0.7, this.pos.y + 0.05, this.pos.z - f.z * 0.7, -f.x * 1.5, 0.8 + decliveDesc, -f.z * 1.5, decliveDesc > 0.35 && (fora || emIngreme) ? 2 : 1, fora || emIngreme ? 'terra' : 'poeira');
    }
    if (this.turbo > 0) {
      m.poeira(this.pos.x - f.x * 0.9, this.pos.y + 0.6, this.pos.z - f.z * 0.9, -f.x * 3, 0.5, -f.z * 3, 2, 'turbo');
    }
  }

  private terminarEmpinada(m: Mundo, ok: boolean) {
    this.empinando = false;
    if (ok && this.pontosEmpinada >= 40) {
      const rep = this.usadasCombo.get('Empinada') ?? 0;
      const pts = Math.round(this.pontosEmpinada * Math.pow(0.7, rep));
      this.usadasCombo.set('Empinada', rep + 1);
      this.combo++;
      this.maiorSequencia = Math.max(this.maiorSequencia, this.combo);
      this.pontosCombo += pts;
      this.nomesCombo.push('Empinada');
      this.janelaCombo = 2.8;
      this.adrenalina = Math.min(100, this.adrenalina + pts / 60);
      m.emitir({ tipo: 'pouso', piloto: this, pontos: pts, mult: this.combo, perfeito: false, nomes: ['Empinada'] });
    } else if (!ok) {
      // perdeu o equilibrio: nao cai, mas a frente bate e o combo vai embora
      this.v *= 0.75;
      this.compressao = 0.8;
      if (this.combo > 0) m.emitir({ tipo: 'combo_perdido', piloto: this });
      this.combo = 0;
      this.pontosCombo = 0;
      this.nomesCombo = [];
      this.usadasCombo.clear();
    }
  }

  private decolar(nx: number, nz: number, vh: number, vy: number, m: Mundo) {
    if (this.empinando) this.terminarEmpinada(m, true);
    this.noChao = false;
    this.pos.x = nx;
    this.pos.z = nz;
    this.vel.set(Math.sin(this.rumo) * vh, vy, Math.cos(this.rumo) * vh);
    this.pos.y += vy * (1 / 120);
    this.tempoAr = 0;
    this.alturaMax = 0;
    this.giro = 0;
    this.mortal = 0;
    this.arfagemAr = this.arfagem;
    this.pontosAr = 0;
    this.nomesAr = [];
    this.assinaturaFeita = false;
    this.chaveAtual = '';
    this.travaGiro = true;
    this.travaMortal = true;
    m.emitir({ tipo: 'decolagem', piloto: this });
  }

  private passoAr(dt: number, c: Comandos, m: Mundo) {
    const pista = m.pista;
    this.tempoAr += dt;
    this.vel.y -= G * dt;
    // controle no ar: um pouco de direcao, muito giro
    const vh = Math.hypot(this.vel.x, this.vel.z);
    this.rumo -= c.virar * 0.35 * dt;
    // ima da pista: so atua quando decolou da pista principal sem virar para fora, deixando
    // o jogador livre para se jogar no mato ou em descidas fora da pista
    const q0 = this.q;
    if (q0.caminho === 0 && Math.abs(c.virar) < 0.25) {
      const meia = pista.def.largura * 0.3;
      const alvo = pista.pontoEm(this.s + clamp(vh * 0.7, 8, 26), clamp(q0.l, -meia, meia));
      const quer = Math.atan2(alvo.x - this.pos.x, alvo.z - this.pos.z);
      const d = anguloDif(quer, this.rumo);
      this.rumo += clamp(d, -1, 1) * 1.1 * dt;
    }
    this.vel.x = Math.sin(this.rumo) * vh;
    this.vel.z = Math.cos(this.rumo) * vh;
    if (this.turbo > 0) {
      this.vel.x += Math.sin(this.rumo) * 3 * dt;
      this.vel.z += Math.cos(this.rumo) * 3 * dt;
    }
    // ar freia o voo tambem (menos que no chao: sem atrito de pneu)
    const kAr = (0.0039 / this.at.velocidade) * 0.8 * vh * dt;
    this.vel.x -= this.vel.x * kAr;
    this.vel.z -= this.vel.z * kAr;
    this.pos.addScaledVector(this.vel, dt);
    this.q = pista.consultar(this.pos.x, this.pos.z, this.dica);
    this.s = this.q.s;
    this.sMax = Math.max(this.sMax, this.s);
    const alt = this.pos.y - this.q.h;
    this.alturaMax = Math.max(this.alturaMax, alt);

    // nariz segue a trajetoria (bike de verdade faz isso sozinha)
    const traj = Math.atan2(this.vel.y, vh) * 0.75;
    this.arfagemAr = aproxima(this.arfagemAr, traj, 2.2, dt);

    const giroVel = 7.2;
    const mortalVel = 5.6;
    if (this.travaGiro && Math.abs(c.virar) < 0.3) this.travaGiro = false;
    if (this.travaMortal && Math.abs(c.inclinar) < 0.3) this.travaMortal = false;
    const cv = this.travaGiro ? 0 : c.virar;
    const ci = this.travaMortal ? 0 : c.inclinar;
    if (this.tempoAr > 0.12) {
      if (Math.abs(cv) > 0.3) this.giro += -cv * giroVel * dt;
      else this.giro = aproxima(this.giro, Math.round(this.giro / (Math.PI * 2)) * Math.PI * 2, 5.5, dt);
      if (Math.abs(ci) > 0.3) this.mortal += -ci * mortalVel * dt;
      else this.mortal = aproxima(this.mortal, Math.round(this.mortal / (Math.PI * 2)) * Math.PI * 2, 4.5, dt);
    }
    this.atualizarManobra(dt, c, m);

    if (alt <= 0) {
      const ob = pista.obstaculoEm(this.q.s);
      if (ob && ob.tipo === 'vala' && this.q.caminho === 0 && Pista.perfil(ob, this.q.s, this.q.l) < -1.0 && this.invuln <= 0) {
        this.pos.y = this.q.h;
        this.noChao = true;
        this.cair(m, 'Caiu na vala');
        return;
      }
      this.pousar(m);
    }
  }

  private atualizarManobra(dt: number, c: Comandos, m: Mundo) {
    const b = c.botoes;
    let bruta = '';
    for (let i = 0; i < 4; i++) if (b[i]) bruta += String(i + 1);
    // ninguem aperta quatro teclas no mesmo quadro: a combinacao so vale estavel por 80 ms,
    // senao 1 -> 12 -> 123 -> 1234 viravam quatro manobras
    if (bruta !== this.chaveCandidata) {
      this.chaveCandidata = bruta;
      this.estavel = 0;
    } else this.estavel += dt;
    const chave = bruta && (this.estavel >= 0.08 || bruta === this.chaveAtual) ? bruta : bruta ? this.chaveAtual : '';
    const podeAssinatura = chave === '1234' && this.adrenalina >= 99 && !this.assinaturaFeita && this.tempoAr > 0.12;
    if (chave && this.tempoAr > 0.1) {
      if (chave !== this.chaveAtual) {
        // troca de manobra no meio do ar conta como manobra nova
        this.chaveAtual = chave;
        this.manobraAtual = podeAssinatura ? ASSINATURA : MANOBRAS[chave] ?? null;
        if (podeAssinatura) {
          this.assinaturaFeita = true;
          this.adrenalina = 0;
        }
        this.segurando = 0;
        if (this.manobraAtual) {
          this.poseAtual = this.manobraAtual.pose;
          this.nomesAr.push(this.manobraAtual.nome);
          m.emitir({ tipo: 'manobra', piloto: this, nome: this.manobraAtual.nome, pontos: this.manobraAtual.pontos });
        }
      }
      this.pesoPose = Math.min(1, this.pesoPose + dt * 4.5);
      if (this.manobraAtual && this.pesoPose > 0.8) {
        const rep = this.usadasCombo.get(this.manobraAtual.nome) ?? 0;
        const fator = Math.pow(0.6, rep);
        const ganho = this.manobraAtual.pontos * (this.segurando === 0 ? 0.5 : 1.3 * dt) * fator;
        this.pontosAr += ganho;
        this.segurando += dt;
      }
    } else {
      if (this.chaveAtual && this.manobraAtual) {
        this.usadasCombo.set(this.manobraAtual.nome, (this.usadasCombo.get(this.manobraAtual.nome) ?? 0) + 1);
      }
      this.chaveAtual = '';
      this.pesoPose = Math.max(0, this.pesoPose - dt * 6);
      if (this.pesoPose <= 0) this.poseAtual = null;
    }
  }

  private pousar(m: Mundo) {
    const pista = m.pista;
    const f = this.frente;
    // chao no ponto de pouso
    const hF = this.altura(pista, this.pos.x + f.x * 0.6, this.pos.z + f.z * 0.6);
    const hT = this.altura(pista, this.pos.x - f.x * 0.6, this.pos.z - f.z * 0.6);
    const inclChao = Math.atan((hF - hT) / 1.2);
    const vh = Math.hypot(this.vel.x, this.vel.z);
    // velocidade contra a superficie
    const n = new THREE.Vector3(-(hF - hT) / 1.2 * f.x, 1, -(hF - hT) / 1.2 * f.z).normalize();
    const impacto = -this.vel.dot(n);
    const erroGiro = Math.abs(anguloDif(this.giro, 0));
    const difArf = anguloDif(this.mortal + this.arfagemAr, inclChao);
    const erroArf = Math.abs(difArf);
    const tol = this.at.suspensao;
    const giroFinal = this.giro;
    const mortalFinal = this.mortal;
    this.pos.y = this.q.h;
    this.noChao = true;
    const ar = this.tempoAr;
    let motivo = '';
    if (this.pesoPose > 0.5 && ar > 0.2) motivo = 'Pousou no meio da manobra';
    else if (erroGiro > 0.75) motivo = 'Pousou de lado';
    // nariz alto numa descida e perdoavel; nariz enterrando na subida, nao
    else if (difArf > tol + 0.7 || difArf < -(tol + 0.35)) motivo = erroArf > 2 ? 'Pousou de cabeça' : difArf < 0 ? 'Enterrou a frente' : 'Pousou de traseira';
    else if (impacto > 17 + tol * 5) motivo = 'Despencou no seco';
    this.dbg = { erroArf: +erroArf.toFixed(2), erroGiro: +erroGiro.toFixed(2), impacto: +impacto.toFixed(1), incl: +inclChao.toFixed(2), arf: +this.arfagemAr.toFixed(2), mortal: +mortalFinal.toFixed(2), ar: +ar.toFixed(2), pose: +this.pesoPose.toFixed(2), s: Math.round(this.s), alt: +this.alturaMax.toFixed(1), cam: this.q.caminho, vh: +vh.toFixed(1) };
    if (motivo && this.invuln <= 0 && ar > 0.15) {
      this.cair(m, motivo);
      return;
    }
    // aproveita o que vai ao longo do chao
    const tan = new THREE.Vector3(f.x * Math.cos(inclChao), Math.sin(inclChao), f.z * Math.cos(inclChao));
    let vNova = Math.max(0, this.vel.dot(tan));
    // pouso no plano perde mais; na rampa de descida, quase nada
    vNova *= clamp(1 - Math.max(0, impacto - 5) * 0.025 - Math.max(0, erroArf - 0.2) * 0.25, 0.55, 1);
    this.v = Math.max(vNova, vh * 0.55);
    // pouso limpo na rampa de descida devolve embalo: e o premio de pousar direito
    if (erroArf < 0.15 && erroGiro < 0.2 && inclChao < -0.08 && ar > 0.4) this.v *= 1.05;
    this.vyChao = this.v * Math.sin(inclChao);
    this.compressao = clamp(impacto / 12, 0.2, 1);
    this.giro = 0;
    this.mortal = 0;
    if (ar > 0.35) m.emitir({ tipo: 'aterrissagem', piloto: this, impacto });
    if (impacto > 6) m.poeira(this.pos.x, this.pos.y + 0.1, this.pos.z, 0, 2.5, 0, 10, 'terra');
    this.maiorAr = Math.max(this.maiorAr, ar);

    // contabiliza: giros e mortais pagam por meia volta
    let pontos = this.pontosAr;
    const nomes = [...this.nomesAr];
    // o assistente arredonda para volta inteira, entao o que sobrou e o que girou
    const voltasGiro = Math.round(Math.abs(giroFinal) / Math.PI);
    const voltasMortal = Math.round(Math.abs(mortalFinal) / (Math.PI * 2));
    if (voltasGiro >= 2) {
      pontos += voltasGiro * 300;
      nomes.push(`${voltasGiro * 180}°`);
    }
    if (voltasMortal >= 1) {
      pontos += voltasMortal * 1500;
      nomes.push(voltasMortal > 1 ? `Mortal ${voltasMortal}x` : mortalFinal > 0 ? 'Mortal de Costas' : 'Mortal de Frente');
    }
    if (ar > 1.0) pontos += (ar - 1.0) * 250;
    const perfeito = erroArf < 0.12 && erroGiro < 0.15;
    if (perfeito && pontos > 0) pontos *= 1.25;
    if (pontos >= 50) {
      this.combo++;
      this.maiorSequencia = Math.max(this.maiorSequencia, this.combo);
      this.pontosCombo += pontos;
      this.nomesCombo.push(...nomes);
      this.janelaCombo = 2.8;
      m.emitir({ tipo: 'pouso', piloto: this, pontos: Math.round(pontos), mult: this.combo, perfeito, nomes });
      this.adrenalina = Math.min(100, this.adrenalina + pontos / 45);
    }
  }

  fecharCombo(m: Mundo) {
    if (this.combo > 0) {
      const total = this.pontosCombo * this.combo;
      this.pontosManobra += total;
      this.melhorCombo = Math.max(this.melhorCombo, total);
    }
    this.combo = 0;
    this.pontosCombo = 0;
    this.nomesCombo = [];
    this.usadasCombo.clear();
  }

  private resolverSoco(m: Mundo) {
    const f = this.frente;
    const r = this.direita;
    const lado = this.socoLado === 0 ? -1 : 1; // esquerda e -direita
    const alcance = this.at.alcance * (this.socoChute ? 1.25 : 1);
    for (const o of m.pilotos) {
      if (o === this || o.estado !== 'correndo' || o.invuln > 0) continue;
      const dx = o.pos.x - this.pos.x;
      const dz = o.pos.z - this.pos.z;
      const dy = o.pos.y - this.pos.y;
      const lon = dx * f.x + dz * f.z;
      const lat = (dx * r.x + dz * r.z) * lado;
      if (Math.abs(lon) < 1.9 && lat > 0.15 && lat < alcance && Math.abs(dy) < 1.4) {
        const dano = (this.socoChute ? 26 : 16) * this.at.forca;
        o.saude -= dano;
        o.v *= this.socoChute ? 0.8 : 0.88;
        o.cambaleio = this.socoChute ? 0.8 : 0.5;
        this.adrenalina = Math.min(100, this.adrenalina + 7);
        m.emitir({ tipo: 'soco', autor: this, alvo: o, forte: this.socoChute });
        m.poeira(o.pos.x, o.pos.y + 1.3, o.pos.z, 0, 1, 0, 8, 'faisca');
        if (o.saude <= 0 || (o.noAr && Math.random() < 0.3)) {
          o.cair(m, `Derrubado por ${this.def.nome}`);
          this.derrubadas++;
          this.adrenalina = Math.min(100, this.adrenalina + 25);
          m.emitir({ tipo: 'derrubou', autor: this, alvo: o });
        }
        break;
      }
    }
  }

  cair(m: Mundo, motivo: string) {
    // quem ja cruzou a chegada nao cai mais: renascer o poria correndo de novo e ele
    // "chegaria" outra vez, com outro tempo
    if (this.estado === 'caido' || this.estado === 'chegou') return;
    this.estado = 'caido';
    this.empinando = false;
    this.motivoQueda = motivo;
    this.tempoCaido = 0;
    this.quedas++;
    this.saude = Math.max(0, this.saude - 22);
    // perde o combo que estava montando
    if (this.combo > 0 || this.pontosAr > 0) m.emitir({ tipo: 'combo_perdido', piloto: this });
    this.combo = 0;
    this.pontosCombo = 0;
    this.nomesCombo = [];
    this.usadasCombo.clear();
    this.pontosAr = 0;
    this.pesoPose = 0;
    this.poseAtual = null;
    const f = this.frente;
    const vel = this.noChao ? this.v : this.vel.length();
    this.bonecoVel.set(f.x * vel * 0.7, 3 + vel * 0.12, f.z * vel * 0.7);
    if (!this.noChao) this.bonecoVel.y += Math.max(0, this.vel.y * 0.3);
    this.bonecoGiro.set((Math.random() - 0.3) * 9, (Math.random() - 0.5) * 6, (Math.random() - 0.5) * 9);
    this.bikePos.copy(this.pos);
    this.bikeVel.set(f.x * vel * 0.5, 2 + Math.random() * 2, f.z * vel * 0.5);
    // o piloto se solta da bike: passa a viver no espaco do mundo ate renascer
    this.visual.atualizar({
      rodaAng: this.rodaAng, pedalAng: this.pedalAng, pose: Math.random() < 0.5 ? 'semmao' : 'superman', pesoPose: 1,
      socoLado: -1, socoFase: -1, chute: false, compressao: 0, inclinacao: 0, pedalando: false, guidaoAng: 0.4,
    });
    this.visual.raiz.updateMatrixWorld(true);
    this.visual.raiz.parent?.attach(this.visual.piloto);
    m.emitir({ tipo: 'queda', piloto: this, motivo });
    m.poeira(this.pos.x, this.pos.y + 0.3, this.pos.z, f.x * 3, 3, f.z * 3, 20, 'terra');
  }

  private passoCaido(dt: number, m: Mundo) {
    this.tempoCaido += dt;
    const pista = m.pista;
    // boneco: o piloto voa, quica e rola; a bike vai separada
    const piloto = this.visual.piloto;
    const raiz = this.visual.raiz;
    this.bonecoVel.y -= G * dt;
    const pw = piloto.position;
    pw.addScaledVector(this.bonecoVel, dt);
    // o grupo do piloto tem origem nos pes: o centro do corpo fica ~1 m acima
    const h = pista.consultar(pw.x, pw.z, this.dica).h + 0.3;
    if (pw.y < h) {
      pw.y = h;
      this.bonecoVel.y = Math.abs(this.bonecoVel.y) * 0.35;
      this.bonecoVel.x *= 0.7;
      this.bonecoVel.z *= 0.7;
      this.bonecoGiro.multiplyScalar(0.7);
      if (this.bonecoVel.length() > 2 && Math.random() < 0.5) m.poeira(pw.x, pw.y, pw.z, 0, 1.5, 0, 3, 'terra');
    }
    piloto.rotation.x += this.bonecoGiro.x * dt;
    piloto.rotation.y += this.bonecoGiro.y * dt;
    piloto.rotation.z += this.bonecoGiro.z * dt;

    this.bikeVel.y -= G * dt;
    this.bikePos.addScaledVector(this.bikeVel, dt);
    const hb = pista.consultar(this.bikePos.x, this.bikePos.z, this.dica).h;
    if (this.bikePos.y < hb) {
      this.bikePos.y = hb;
      this.bikeVel.y = Math.abs(this.bikeVel.y) * 0.3;
      this.bikeVel.x *= 0.6;
      this.bikeVel.z *= 0.6;
    }
    raiz.position.copy(this.bikePos);
    this.visual.corpo.rotation.z = aproxima(this.visual.corpo.rotation.z, 1.4, 4, dt);
  }

  /** chamado pela corrida quando o tempo de queda acaba */
  renascer(pista: Pista) {
    let s = Math.max(5, this.sMax - 4);
    // obstaculos podem vir colados (vala logo depois do kicker): pula todos
    for (let k = 0; k < 6; k++) {
      const ob = pista.obstaculoEm(s);
      if (!ob) break;
      s = ob.s0 + ob.comp + 3;
    }
    s = Math.min(s, pista.sChegada - 2);
    this.estado = 'correndo';
    this.empinando = false;
    this.socoFase = -1;
    this.compressao = 0;
    this.pularCarga = 0;
    this.pularAntes = false;
    this.tempoAr = 0;
    this.parado = 0;
    this.colocar(pista, s, 0);
    this.v = 7;
    this.invuln = 2;
    this.saude = Math.max(this.saude, 40);
    this.visual.corpo.add(this.visual.piloto);
    this.visual.piloto.position.set(0, 1, 0);
    this.visual.piloto.rotation.set(0, 0, 0);
    this.visual.corpo.rotation.set(0, 0, 0);
    this.visual.corpo.position.set(0, 0, 0);
  }

  atualizarVisual(dt: number, c: Comandos) {
    const vis = this.visual;
    const vel = this.noChao ? this.v : Math.hypot(this.vel.x, this.vel.z);
    this.rodaAng += (vel / 0.37) * dt;
    const pedala = c.pedalar && this.estado === 'correndo' && this.noChao;
    if (pedala) {
      this.pedalAng += dt * (c.sprint && this.folego > 1 ? 13.5 : 8.5);
    } else {
      // fora da pedalada (descendo em postura de ataque ou no ar): nivela os pedais em 3 e 9 horas,
      // baixando levemente o pedal de fora nas curvas fechadas como no downhill de verdade
      const base = Math.round((this.pedalAng - Math.PI / 2) / Math.PI) * Math.PI + Math.PI / 2;
      const pesoCurva = this.noChao ? clamp(this.inclinacaoVis * 0.45, -0.28, 0.28) : 0;
      this.pedalAng = aproxima(this.pedalAng, base + pesoCurva, 8, dt);
    }
    const alvoIncl = this.noChao ? clamp(this.virarSuave * clamp(vel / 9.5, 0, 1) * 0.62, -0.68, 0.68) : 0;
    this.inclinacaoVis = aproxima(this.inclinacaoVis, alvoIncl, 11, dt);
    if (!this.noChao) {
      this.deriva = aproxima(this.deriva, 0, 6, dt);
      this.freandoVis = aproxima(this.freandoVis, 0, 8, dt);
    }
    if (this.noChao) this.compressao = aproxima(this.compressao, 0, 6.5, dt);

    vis.raiz.position.copy(this.pos);
    vis.raiz.rotation.set(0, this.rumo, 0);
    const corpo = vis.corpo;
    if (this.noChao && this.empinando) {
      // empinada gira em torno do eixo de tras, nao do meio da bike
      const ang = 0.42 + this.equilibrio * 0.32;
      corpo.position.set(0, Math.sin(ang) * 0.6, -(1 - Math.cos(ang)) * 0.6);
      corpo.rotation.set(-this.arfagem - ang, 0, this.inclinacaoVis * 0.5, 'YXZ');
    } else if (this.noChao) {
      corpo.position.set(0, 0, 0);
      // +X e a esquerda: rolagem positiva levanta a esquerda, entao curva a direita e positiva
      corpo.rotation.set(-this.arfagem, 0, -this.rolagemChao * 0.5 + this.inclinacaoVis * 0.85, 'YXZ');
    } else {
      corpo.position.set(0, 0, 0);
      corpo.rotation.set(-(this.arfagemAr + this.mortal), this.giro, 0, 'YXZ');
    }
    corpo.updateMatrix();
    // contra-esterco sutil quando a traseira escapa de lado na derrapagem
    const guidao = this.noChao ? clamp(this.virarSuave * -0.28 + this.deriva * 0.55, -0.45, 0.45) : 0;
    vis.atualizar({
      rodaAng: this.rodaAng,
      pedalAng: this.pedalAng,
      pose: this.poseAtual,
      pesoPose: this.pesoPose,
      socoLado: this.socoLado,
      socoFase: this.socoFase,
      chute: this.socoChute,
      compressao: this.compressao,
      inclinacao: this.inclinacaoVis,
      pedalando: pedala && (c.sprint || vel < 12),
      guidaoAng: guidao,
      agachado: this.noChao && !pedala ? clamp((vel - 13) / 7, 0, 1) : 0,
      arfagem: this.noChao ? this.arfagem : this.arfagemAr,
      freando: this.freandoVis,
      pularCarga: this.noChao ? this.pularCarga / 0.45 : 0,
      deriva: this.deriva,
      noAr: !this.noChao,
    });
    // pisca quando invulneravel
    vis.raiz.visible = this.invuln <= 0 || Math.floor(this.invuln * 12) % 2 === 0;
  }
}
