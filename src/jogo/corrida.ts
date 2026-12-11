import * as THREE from 'three';
import type { DefBike, DefPiloto } from '../dados';
import type { Entrada } from '../entrada';
import type { ModeloCompilado } from '../motor';
import type { Cenario, Colisor } from '../mundo/cenario';
import type { Pista } from '../mundo/pista';
import { Particulas } from './fx';
import { IA } from './ia';
import { comandosVazios, Piloto, type Atributos, type Comandos, type Evento, type Mundo } from './piloto';
import { Visual } from './rig';
import { desafiosDa, type Desafio } from './desafios';

export interface ConfigCorrida {
  modo: 'carreira' | 'rapida' | 'relogio';
  jogador: { def: DefPiloto; bike: DefBike; at: Atributos };
  /** duelo em tela dividida */
  jogador2?: { def: DefPiloto; bike: DefBike; at: Atributos };
  rivais: { def: DefPiloto; bike: DefBike; at: Atributos }[];
  nivel: number;
}

export interface Resultado {
  piloto: Piloto;
  tempo: number;
  estimado: boolean;
}

interface Projetil {
  obj: THREE.Object3D;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  vida: number;
  autor: Piloto;
}

const PASSO = 1 / 90;

export class Corrida implements Mundo {
  pilotos: Piloto[] = [];
  jogador!: Piloto;
  jogador2: Piloto | null = null;
  humanos: Piloto[] = [];
  ias: IA[] = [];
  private iaDe = new Map<Piloto, IA>();
  eventos: Evento[] = [];
  particulas: Particulas;
  tempo = -3.6; // negativo = contagem
  fase: 'contagem' | 'correndo' | 'fim' = 'contagem';
  tempoFim = 0;
  ultimaContagem = 4;
  largadaPerfeita = false;
  private pedalAntesDoVai = false;
  private acum = 0;
  private col: Colisor[] = [];
  private projeteis: Projetil[] = [];
  foraDoPercurso = 0;
  private comandosJogador: Comandos = comandosVazios();
  /** apertos (soco, turbo, garrafa) guardados ate o proximo passo de fisica */
  private pendentes = [0, 1].map(() => ({ socoE: false, socoD: false, turbo: false, arremessar: false }));
  private pedalAntes = [false, false];
  /** segurou o pedal antes da janela: so vale largada perfeita depois de soltar */
  private queimou = [false, false];
  desafios: Desafio[];
  /** gravacao desta descida (contra o relogio) e o fantasma do recorde */
  gravacao: number[] = [];
  private proxAmostra = 0;
  private fantasma: { vis: Visual; pts: number[] } | null = null;

  constructor(
    public pista: Pista,
    public cenario: Cenario,
    public cena: THREE.Scene,
    public config: ConfigCorrida,
    modelos: { bike: ModeloCompilado; bikes: Record<string, ModeloCompilado>; piloto: ModeloCompilado; garrafa: ModeloCompilado }
  ) {
    this.particulas = new Particulas(cenario.paleta.terra, cenario.paleta.terraEscura);
    cena.add(this.particulas.obj);
    this.modeloGarrafa = modelos.garrafa;
    this.desafios = desafiosDa(pista.def, config.modo);
    const todos = [config.jogador, ...(config.jogador2 ? [config.jogador2] : []), ...config.rivais];
    const nHum = config.jogador2 ? 2 : 1;
    todos.forEach((t, i) => {
      const vis = new Visual(modelos.bikes[t.bike.id] ?? modelos.bike, modelos.piloto, { quadro: t.bike.cor, camisa: t.def.camisa, calca: t.def.calca, capacete: t.def.capacete }, i + 1);
      cena.add(vis.raiz);
      const p = new Piloto(t.def, t.bike, t.at, vis, i < nHum, i + 1);
      if (i < nHum) p.indice = i;
      // grade: duas filas de tres, o jogador sai do meio da segunda (tem que passar gente)
      const ordem = nHum === 2 ? [4, 3, 0, 1, 2, 5] : [4, 0, 1, 2, 3, 5];
      const pos = ordem[i] ?? i;
      const fila = Math.floor(pos / 3);
      const col = (pos % 3) - 1;
      p.colocar(pista, 10 - fila * 3.2, col * 3.4);
      this.pilotos.push(p);
      if (i === 0) this.jogador = p;
      if (i === 1 && nHum === 2) this.jogador2 = p;
      if (i < nHum) this.humanos.push(p);
      else {
        const ia = new IA(p, config.nivel, pista.def.semente * 31 + i * 7, pista);
        this.ias.push(ia);
        this.iaDe.set(p, ia);
      }
    });
  }
  private modeloGarrafa: ModeloCompilado;

  /** fantasma: o mesmo corpo do motor, translucido, refazendo a melhor descida */
  ligarFantasma(pts: number[], modelos: { bike: ModeloCompilado; piloto: ModeloCompilado }) {
    if (pts.length < 10) return;
    const vis = new Visual(modelos.bike, modelos.piloto, { quadro: '#9FE8FF', camisa: '#9FE8FF', calca: '#9FE8FF', capacete: '#9FE8FF' }, 0);
    const mat = new THREE.MeshStandardMaterial({ color: '#9FE8FF', transparent: true, opacity: 0.32, depthWrite: false, emissive: '#2A6F8A' });
    vis.raiz.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.material = mat;
        m.castShadow = false;
      }
    });
    vis.placa.visible = false;
    this.cena.add(vis.raiz);
    this.fantasma = { vis, pts };
  }

  private atualizarFantasma(dt: number) {
    const f = this.fantasma;
    if (!f) return;
    const n = f.pts.length / 5;
    const k = Math.max(0, this.tempo) / 0.1;
    const i = Math.min(n - 2, Math.floor(k));
    const t = Math.min(1, k - i);
    const a = i * 5;
    const b = a + 5;
    const L = (o: number) => f.pts[a + o] + (f.pts[b + o] - f.pts[a + o]) * t;
    let dr = f.pts[b + 3] - f.pts[a + 3];
    while (dr > Math.PI) dr -= Math.PI * 2;
    while (dr < -Math.PI) dr += Math.PI * 2;
    f.vis.raiz.position.set(L(0), L(1), L(2));
    f.vis.raiz.rotation.set(0, f.pts[a + 3] + dr * t, 0);
    f.vis.corpo.rotation.set(-L(4), 0, 0, 'YXZ');
    const vel = i < n - 2 ? Math.hypot(f.pts[b] - f.pts[a], f.pts[b + 2] - f.pts[a + 2]) / 0.1 : 0;
    this.rodaFantasma += (vel / 0.37) * dt;
    f.vis.atualizar({ rodaAng: this.rodaFantasma, pedalAng: this.rodaFantasma * 0.4, pose: null, pesoPose: 0, socoLado: -1, socoFase: -1, chute: false, compressao: 0, inclinacao: 0, pedalando: false, guidaoAng: 0 });
  }
  private rodaFantasma = 0;

  // ---- Mundo ----
  emitir = (e: Evento) => {
    this.eventos.push(e);
  };
  colisoresPerto = (x: number, z: number) => this.cenario.colisao.perto(x, z, this.col);
  poeira = (x: number, y: number, z: number, vx: number, vy: number, vz: number, n: number, tipo: 'poeira' | 'terra' | 'faisca' | 'turbo') => {
    this.particulas.emitir(x, y, z, vx, vy, vz, n, tipo);
  };
  lancarGarrafa = (autor: Piloto) => {
    const f = autor.frente;
    const obj = this.modeloGarrafa.raiz.clone(true);
    obj.scale.setScalar(1.6);
    const pos = autor.pos.clone().add(new THREE.Vector3(f.x * 0.9, 1.5, f.z * 0.9));
    const vb = autor.noChao ? autor.v : Math.hypot(autor.vel.x, autor.vel.z);
    const vel = new THREE.Vector3(f.x * (vb + 20), 2.5, f.z * (vb + 20));
    obj.position.copy(pos);
    this.cena.add(obj);
    this.projeteis.push({ obj, pos, vel, vida: 2.2, autor });
  };

  get pista_() {
    return this.pista;
  }

  /** ordem de corrida: quem chegou pelo tempo, o resto pelo progresso */
  classificacao(): Piloto[] {
    return [...this.pilotos].sort((a, b) => {
      const ca = a.estado === 'chegou';
      const cb = b.estado === 'chegou';
      if (ca && cb) return a.tempoChegada - b.tempoChegada;
      if (ca) return -1;
      if (cb) return 1;
      return b.s - a.s;
    });
  }

  /** o humano mais adiantado: e com ele que o elastico da IA se mede */
  liderHumano(): Piloto {
    return this.humanos.reduce((a, b) => (b.s > a.s ? b : a), this.humanos[0]);
  }

  posicaoDe(p: Piloto) {
    return this.classificacao().indexOf(p) + 1;
  }

  atualizar(dt: number, entrada: Entrada | null) {
    dt = Math.min(dt, 1 / 20);
    this.tempo += dt;
    const duelo = this.humanos.length > 1;
    const cmds = this.humanos.map((h, k) => (entrada ? entrada.comandos(h.noAr, k, duelo) : comandosVazios()));
    // bordas: guardadas ate o primeiro passo fixo (num quadro de 144 Hz pode nao haver passo)
    cmds.forEach((cj, k) => {
      const pd = this.pendentes[k];
      pd.socoE ||= cj.socoE;
      pd.socoD ||= cj.socoD;
      pd.turbo ||= cj.turbo;
      pd.arremessar ||= cj.arremessar;
    });
    const cj = cmds[0];
    this.comandosJogador = cj;

    if (this.fase === 'contagem') {
      const seg = Math.ceil(-this.tempo);
      if (seg < this.ultimaContagem && seg >= 0) {
        this.ultimaContagem = seg;
        this.eventos.push({ tipo: 'item', piloto: this.jogador, item: seg === 0 ? 'vai' : `contagem${seg}` });
      }
      // largada perfeita: apertar dentro do ultimo meio segundo e chegar no VAI pedalando.
      // Segurar desde o comeco da contagem queima a largada ate soltar
      cmds.forEach((c, k) => {
        if (!c.pedalar) {
          this.queimou[k] = false;
          this.pedalAntes[k] = false;
        } else if (this.tempo < -0.6) this.queimou[k] = true;
        else if (!this.queimou[k]) this.pedalAntes[k] = true;
      });
      if (this.tempo >= 0) {
        this.fase = 'correndo';
        for (const p of this.pilotos) {
          p.estado = 'correndo';
          if (!p.ehJogador) p.v = 2 + Math.random() * 2.5;
        }
        // largada perfeita: comecou a pedalar no ultimo meio segundo da contagem
        this.humanos.forEach((h, k) => {
          if (!this.pedalAntes[k] || !cmds[k].pedalar) return;
          h.v = 8.5;
          h.largadaPerfeita = true;
          h.adrenalina = Math.min(100, h.adrenalina + 15);
        });
        this.largadaPerfeita = this.jogador.largadaPerfeita;
      }
    }

    this.acum += dt;
    let primeiro = true;
    let passos = 0;
    while (this.acum >= PASSO && passos < 4) {
      this.acum -= PASSO;
      passos++;
      for (let i = 0; i < this.pilotos.length; i++) {
        const p = this.pilotos[i];
        let c: Comandos;
        if (p.ehJogador) {
          const k = p.indice;
          const pd = this.pendentes[k];
          const ck = cmds[k];
          c = { ...ck, botoes: ck.botoes, socoE: pd.socoE, socoD: pd.socoD, turbo: pd.turbo, arremessar: pd.arremessar };
          pd.socoE = pd.socoD = pd.turbo = pd.arremessar = false;
        } else {
          const ia = this.iaDe.get(p)!;
          ia.podeBrigar = this.tempo > 4;
          c = ia.pensar(PASSO, this.pista, this.liderHumano(), this.pilotos);
          if (!primeiro) {
            c = { ...c, socoE: false, socoD: false, turbo: false, arremessar: false };
          }
        }
        p.passo(PASSO, c, this);
      }
      primeiro = false;
    }
    if (this.acum > PASSO * 2) this.acum = 0;

    for (const p of this.pilotos) {
      // queda: espera e renasce
      if (p.estado === 'caido' && p.tempoCaido > 2.1) {
        p.renascer(this.pista);
        if (p.ehJogador) this.eventos.push({ tipo: 'item', piloto: p, item: 'renasceu' });
      }
      if (p.estado === 'correndo' && p.s >= this.pista.sChegada && (p.q.caminho === 0 || p.q.caminho < 0) && p.q.dist < this.pista.def.largura) {
        p.estado = 'chegou';
        p.tempoChegada = this.tempo;
        p.fecharCombo(this);
        this.eventos.push({ tipo: 'chegada', piloto: p });
        if (p.ehJogador && this.humanos.every((h) => h.estado === 'chegou')) {
          this.fase = 'fim';
          this.tempoFim = 0;
        }
      }
      // IK e matrizes do piloto atualizados 1x por quadro renderizado (nao a cada subpasso de fisica)
      if (p.estado !== 'caido') p.atualizarVisual(dt, p.estado === 'grade' ? comandosVazios() : p.ultimoComando);
    }
    if (this.fase === 'fim') this.tempoFim += dt;

    // fora do percurso: longe da pista e fora de atalho
    for (const j of this.humanos) {
      // liberdade total para descer pelo mato e encostas; so volta quem se perdeu muito longe
      if (j.estado === 'correndo' && j.q.caminho < 0 && j.q.dist > 155) {
        j.foraTempo += dt;
        if (j.foraTempo > 2.4) {
          j.foraTempo = 0;
          j.renascer(this.pista);
          this.eventos.push({ tipo: 'item', piloto: j, item: 'renasceu' });
        }
      } else j.foraTempo = 0;
    }
    this.foraDoPercurso = this.jogador.foraTempo;
    for (const p of this.pilotos) {
      if (!p.ehJogador && p.estado === 'correndo' && p.q.caminho < 0 && p.q.dist > 40) p.renascer(this.pista);
    }

    // grava a descida do jogador para virar fantasma se for recorde
    if (this.config.modo === 'relogio' && this.fase === 'correndo' && this.jogador.estado !== 'chegou' && this.tempo >= this.proxAmostra) {
      this.proxAmostra += 0.1;
      const j = this.jogador;
      const arf = j.noChao ? j.arfagem : j.arfagemAr;
      this.gravacao.push(+j.pos.x.toFixed(2), +j.pos.y.toFixed(2), +j.pos.z.toFixed(2), +j.rumo.toFixed(3), +arf.toFixed(2));
    }
    this.atualizarFantasma(dt);
    this.itens();
    this.atualizarProjeteis(dt);
    this.particulas.atualizar(dt);
  }

  private itens() {
    for (const it of this.cenario.itens) {
      if (!it.ativo) continue;
      for (const p of this.pilotos) {
        if (p.estado !== 'correndo') continue;
        const dx = p.pos.x - it.x;
        const dz = p.pos.z - it.z;
        if (dx * dx + dz * dz > 2.2 * 2.2 || Math.abs(p.pos.y - it.y) > 3) continue;
        it.ativo = false;
        it.volta = 9;
        it.obj.visible = false;
        if (it.tipo === 'folego') p.folego = 100;
        else if (it.tipo === 'adrenalina') p.adrenalina = Math.min(100, p.adrenalina + 34);
        else if (it.tipo === 'saude') p.saude = Math.min(100, p.saude + 45);
        else p.garrafas = Math.min(3, p.garrafas + 1);
        this.eventos.push({ tipo: 'item', piloto: p, item: it.tipo });
        break;
      }
    }
  }

  private atualizarProjeteis(dt: number) {
    for (let i = this.projeteis.length - 1; i >= 0; i--) {
      const pr = this.projeteis[i];
      pr.vida -= dt;
      pr.vel.y -= 9 * dt;
      pr.pos.addScaledVector(pr.vel, dt);
      pr.obj.position.copy(pr.pos);
      pr.obj.rotation.x += dt * 14;
      let acabou = pr.vida <= 0;
      for (const p of this.pilotos) {
        if (p === pr.autor || p.estado !== 'correndo' || p.invuln > 0) continue;
        const d = p.pos.clone().add(new THREE.Vector3(0, 1.1, 0)).distanceTo(pr.pos);
        if (d < 1.4) {
          p.cair(this, `Garrafada de ${pr.autor.def.nome}`);
          pr.autor.derrubadas++;
          pr.autor.adrenalina = Math.min(100, pr.autor.adrenalina + 20);
          this.eventos.push({ tipo: 'derrubou', autor: pr.autor, alvo: p });
          this.particulas.emitir(pr.pos.x, pr.pos.y, pr.pos.z, 0, 2, 0, 14, 'faisca');
          acabou = true;
          break;
        }
      }
      const h = this.pista.alturaGrade(pr.pos.x, pr.pos.z);
      if (pr.pos.y < h) acabou = true;
      if (acabou) {
        pr.obj.removeFromParent();
        this.projeteis.splice(i, 1);
      }
    }
  }

  resultados(): Resultado[] {
    const ordem = this.classificacao();
    return ordem.map((p) => {
      if (p.estado === 'chegou') return { piloto: p, tempo: p.tempoChegada, estimado: false };
      const falta = Math.max(0, this.pista.sChegada - p.s);
      const media = Math.max(9, p.s / Math.max(1, this.tempo));
      return { piloto: p, tempo: this.tempo + falta / media, estimado: true };
    }).sort((a, b) => a.tempo - b.tempo);
  }

  destruir() {
    for (const p of this.pilotos) {
      p.visual.raiz.removeFromParent();
      p.visual.piloto.removeFromParent();
    }
    for (const pr of this.projeteis) pr.obj.removeFromParent();
    this.fantasma?.vis.raiz.removeFromParent();
    this.particulas.obj.removeFromParent();
    this.particulas.obj.geometry.dispose();
  }
}
