import { MANOBRAS } from '../dados';
import { Dica, type Pista } from '../mundo/pista';
import { anguloDif, clamp, lerp, rng } from '../util';
import { ADERENCIA, G, comandosVazios, type Comandos, type Piloto } from './piloto';

/**
 * Rival que dirige com o mesmo corpo e a mesma fisica do jogador: so gera os comandos.
 * O que muda de um para outro e a habilidade (linha e freada), a ousadia (manobra e
 * atalho) e a agressividade (soco). Um elastico leve mantem o bolo junto: corrida
 * apertada ate o fim vicia mais que vitoria folgada ou derrota sem chance.
 */
export class IA {
  c: Comandos = comandosVazios();
  private r: () => number;
  private linha = 0; // preferencia lateral pessoal
  private planoAr: { chave: string; soltar: number; giro: number; mortal: number } | null = null;
  private tempoNoAr = 0;
  private decisaoSoco = 0;
  private usaAtalho: Set<number>;
  private errou = false;
  /** a corrida libera a briga depois da largada: ninguem apanha antes de andar */
  podeBrigar = false;
  /** dica propria da previsao: nao bagunca a busca do piloto de verdade */
  private dicaPrev = new Dica();

  constructor(public p: Piloto, public nivel: number, semente: number, pista: Pista) {
    this.r = rng(semente);
    this.linha = (this.r() - 0.5) * 4;
    // decide antes da largada quais atalhos vai pegar (despencos ingremes sao so para os ousados)
    this.usaAtalho = new Set();
    for (let i = 1; i < pista.caminhos.length; i++) {
      const at = pista.caminhos[i];
      const chance = at.tipo === 'ingreme' ? Math.max(0, p.def.ousadia - 0.35) * 0.75 : 0.2 + p.def.ousadia * 0.45;
      if (this.r() < chance) this.usaAtalho.add(i);
    }
  }

  private ladosAtalho = new Map<number, number>();
  /** de que lado da pista (+1 direita, -1 esquerda) a trilha do atalho se afasta */
  private ladoAtalho(pista: Pista, ci: number) {
    let l = this.ladosAtalho.get(ci);
    if (l === undefined) {
      const at = pista.caminhos[ci];
      const k = Math.min(at.n - 1, 18);
      const pe = pista.pontoEm(at.sEntra + 10);
      l = (at.x[k] - pe.x) * -Math.cos(pe.rumo) + (at.z[k] - pe.z) * Math.sin(pe.rumo) > 0 ? 1 : -1;
      this.ladosAtalho.set(ci, l);
    }
    return l;
  }

  get hab() {
    return clamp(this.p.def.habilidade * this.nivel, 0, 1.2);
  }

  pensar(dt: number, pista: Pista, jogador: Piloto, todos: Piloto[]): Comandos {
    const p = this.p;
    const c = this.c;
    c.socoE = c.socoD = c.turbo = c.arremessar = false;
    if (p.estado !== 'correndo') {
      c.pedalar = p.estado === 'grade';
      return c;
    }
    if (p.noAr) {
      this.pensarAr(dt, pista);
      return c;
    }
    this.planoAr = null;
    this.tempoNoAr = 0;
    c.botoes = [false, false, false, false];
    c.inclinar = 0;

    const hab = this.hab;
    const v = p.v;
    // ---- para onde olhar ----
    let alvoX: number;
    let alvoZ: number;
    const caminho = p.q.caminho;
    if (caminho > 0) {
      // dentro de um atalho: segue a linha dele
      const at = pista.caminhos[caminho];
      const i0 = p.dica.idx[caminho] ?? 0;
      const i = Math.min(at.n - 1, i0 + Math.round(6 + v * 0.5));
      alvoX = at.x[i];
      alvoZ = at.z[i];
      // velocidade pela curva da propria trilha, nao pela da pista que passa longe
      let kMax = 0;
      for (let k = i0; k < Math.min(at.n - 1, i0 + 24 + v); k += 3) kMax = Math.max(kMax, Math.abs(at.curv[k]));
      const tetoTrilha = at.tipo === 'ingreme' ? 17 + hab * 5 : 19 + hab * 5;
      const vTrilha = Math.min(kMax > 0.002 ? Math.sqrt((ADERENCIA * p.at.aderencia * 0.7) / kMax) : 99, tetoTrilha);
      return this.dirigir(dt, alvoX, alvoZ, pista, jogador, todos, vTrilha);
    } else {
      const olhar = 7 + v * 0.55;
      let sA = p.s + olhar;
      // atalho logo a frente: mira na entrada dele
      for (const ci of this.usaAtalho) {
        const at = pista.caminhos[ci];
        // a boca do atalho e uma curva fechada: freia antes, como gente, encostando no lado
        // de onde a trilha sai, e so entao vira. Pelo lado errado a curva nao fecha
        if (p.s > at.sEntra - 70 && p.s < at.sEntra + 12) {
          const lado = this.ladoAtalho(pista, ci);
          const meia = pista.def.largura / 2 - 1.5;
          if (p.s < at.sEntra - 18) {
            const pe = pista.pontoEm(p.s + 7 + v * 0.4, lado * meia);
            return this.dirigir(dt, pe.x, pe.z, pista, jogador, todos, 11 + hab * 2);
          }
          const k = Math.min(at.n - 1, 16 + Math.max(0, Math.round(p.s - at.sEntra)));
          return this.dirigir(dt, at.x[k], at.z[k], pista, jogador, todos, 11 + hab * 2);
        }
      }
      // linha de corrida: por dentro da curva que vem, com a preferencia pessoal
      const ap = pista.pontoEm(sA);
      const curva = ap.curv;
      let l = this.linha - clamp(curva * 120, -4, 4) * hab;
      // salto a frente: os ousados miram no kicker, os outros desviam
      const ob = pista.obstaculoEm(sA);
      if (ob && ob.tipo === 'kicker') {
        l = p.def.ousadia > 0.45 ? ob.lc : ob.lc + (ob.lc > 0 ? -1 : 1) * (ob.meia + 1.5);
      }
      // rival bravo lado a lado com o jogador encosta nele para brigar: a descida e
      // disputa corpo a corpo, nao fila indiana (so fora de salto, onde a linha manda)
      if (this.podeBrigar && !ob && jogador.estado === 'correndo') {
        const ds = jogador.s - p.s;
        if (Math.abs(ds) < 7 && Math.abs(jogador.q.l - p.q.l) < 6) {
          l = lerp(l, jogador.q.l + (p.q.l > jogador.q.l ? 1.1 : -1.1), clamp(p.def.agressividade, 0, 1) * 0.7);
        }
      }
      // nao fica colado atras de ninguem
      for (const o of todos) {
        if (o === p || o.estado !== 'correndo') continue;
        const ds = o.s - p.s;
        if (ds > 0 && ds < 9 && Math.abs(o.q.l - l) < 1.6) l += o.q.l > l ? -2.2 : 2.2;
      }
      const meia = pista.def.largura / 2 - 1.2;
      l = clamp(l, -meia, meia);
      const pt = pista.pontoEm(sA, l);
      alvoX = pt.x;
      alvoZ = pt.z;
    }
    return this.dirigir(dt, alvoX, alvoZ, pista, jogador, todos);
  }

  /** vAlvo: velocidade imposta (entrada e miolo de atalho); sem ela, a da curva da pista */
  private dirigir(dt: number, ax: number, az: number, pista: Pista, jogador: Piloto, todos: Piloto[], vAlvo?: number): Comandos {
    const p = this.p;
    const c = this.c;
    const hab = this.hab;
    const v = p.v;
    const rumoAlvo = Math.atan2(ax - p.pos.x, az - p.pos.z);
    const dif = anguloDif(rumoAlvo, p.rumo);
    c.virar = clamp(-dif * (2.2 + hab), -1, 1);

    // ---- velocidade segura pela curvatura adiante ----
    let kMax = 0;
    for (let d = 4; d < 26 + v * 1.4; d += 4) kMax = Math.max(kMax, Math.abs(pista.pontoEm(p.s + d).curv));
    const grip = ADERENCIA * p.at.aderencia * (pista.def.mundo === 'neve' ? 0.86 : 1);
    const vSegura = kMax > 0.002 ? Math.sqrt((grip * (0.62 + hab * 0.38)) / kMax) : 99;
    // elastico: longe na frente o ar pesa mais, longe atras pesa menos. Forte no facil,
    // quase nada no brutal; e corrida apertada ate a chegada que faz voltar
    const dif2 = p.s - jogador.s;
    const forca = clamp(1.3 - this.nivel, 0.15, 0.55);
    let el = 1;
    if (jogador.estado !== 'chegou' && jogador.estado !== 'grade') {
      if (dif2 > 20) el = 1 + Math.min(1, (dif2 - 20) / 80) * forca * 1.6;
      else if (dif2 < -35) el = 1 - Math.min(1, (-dif2 - 35) / 120) * forca * 0.6;
    }
    p.elastico = el;
    const teto = 36 * (0.82 + hab * 0.22);
    c.frear = v > vSegura + 1.5 || v > teto + 1;
    c.pedalar = !c.frear && v < Math.min(vSegura, teto) - 0.5;
    c.sprint = c.pedalar && p.folego > 40 && Math.abs(c.virar) < 0.4 && v < 17;
    if (vAlvo !== undefined) {
      c.frear = v > vAlvo + 1;
      c.pedalar = v < vAlvo - 1;
      c.sprint = false;
    }

    // ---- pulo antes do kicker (os ousados) ----
    const ob = pista.obstaculoEm(p.s + 1.5);
    c.pular = !!ob && (ob.tipo === 'kicker' || ob.tipo === 'vala' || ob.tipo === 'mesa') && p.def.ousadia > 0.5 && p.s > ob.s0 + 1;

    // ---- turbo e garrafa ----
    if (p.adrenalina >= 33 && p.turbo <= 0 && Math.abs(c.virar) < 0.3 && this.r() < dt * 0.5 * (0.5 + hab)) c.turbo = true;
    if (p.garrafas > 0) {
      for (const o of todos) {
        if (o === p || o.estado !== 'correndo') continue;
        const ds = o.s - p.s;
        if (ds > 6 && ds < 24 && Math.abs(o.q.l - p.q.l) < 2.5 && this.r() < dt * 1.5) c.arremessar = true;
      }
    }

    // ---- briga ----
    this.decisaoSoco -= dt;
    if (this.decisaoSoco <= 0 && this.podeBrigar) {
      this.decisaoSoco = 0.25;
      const f = p.frente;
      const r = p.direita;
      for (const o of todos) {
        if (o === p || o.estado !== 'correndo') continue;
        const dx = o.pos.x - p.pos.x;
        const dz = o.pos.z - p.pos.z;
        const lon = dx * f.x + dz * f.z;
        const lat = dx * r.x + dz * r.z;
        if (Math.abs(lon) < 1.6 && Math.abs(lat) < 2.1) {
          // o jogador apanha um pouco mais: os rivais disputam com ele
          const vontade = p.def.agressividade * (o.ehJogador ? 1.2 : 0.6);
          if (this.r() < vontade * 0.55) {
            if (lat > 0) c.socoD = true;
            else c.socoE = true;
          }
          break;
        }
      }
    }
    return c;
  }

  private pensarAr(dt: number, pista: Pista) {
    const p = this.p;
    const c = this.c;
    c.pedalar = false;
    c.frear = false;
    c.pular = false;
    this.tempoNoAr += dt;
    if (!this.planoAr && this.tempoNoAr > 0.1) {
      // estima quanto tempo vai voar simulando a parabola contra o chao
      let x = p.pos.x, y = p.pos.y, z = p.pos.z, vy = p.vel.y;
      let t = 0;
      for (; t < 4; t += 0.05) {
        vy -= G * 0.05;
        x += p.vel.x * 0.05;
        y += vy * 0.05;
        z += p.vel.z * 0.05;
        if (y < pista.alturaGrade(x, z) + 0.2 && t > 0.1) break;
        const h = pista.consultar(x, z, this.dicaPrev).h;
        if (y < h) break;
      }
      const hab = this.hab;
      const ousa = p.def.ousadia;
      const chaves = Object.keys(MANOBRAS);
      // margem de seguranca: os bons soltam mais perto do chao
      const margem = 0.5 - hab * 0.18 + (this.r() < (1 - hab) * 0.18 ? -0.3 : 0);
      this.errou = margem < 0.2;
      const tempoManobra = t - margem;
      let chave = '';
      if (tempoManobra > 0.35 && this.r() < 0.35 + ousa * 0.6) {
        const nivelMax = clamp(Math.floor(tempoManobra * 6), 1, chaves.length);
        chave = chaves[Math.floor(this.r() * nivelMax)];
      }
      const giro = t > 1.05 && this.r() < ousa * 0.7 ? (this.r() < 0.5 ? 1 : -1) : 0;
      const mortal = t > 1.45 && ousa > 0.75 && this.r() < ousa * 0.5 ? (this.r() < 0.6 ? -1 : 1) : 0;
      this.planoAr = { chave, soltar: tempoManobra, giro, mortal };
    }
    const pl = this.planoAr;
    c.botoes = [false, false, false, false];
    c.virar = 0;
    c.inclinar = 0;
    if (!pl) return;
    if (pl.chave && this.tempoNoAr < pl.soltar) {
      for (const d of pl.chave) c.botoes[Number(d) - 1] = true;
    }
    // giro e mortal: segura ate completar uma volta, o assistente arredonda o resto
    if (pl.giro && Math.abs(p.giro) < Math.PI * 2 - 0.9) c.virar = pl.giro;
    if (pl.mortal && Math.abs(p.mortal) < Math.PI * 2 - 1.0) c.inclinar = pl.mortal;
  }
}
