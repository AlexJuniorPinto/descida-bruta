import type { DefPista } from '../dados';
import { clamp, fbm2, lerp, rng, ruido1, ruido2, smooth } from '../util';

/**
 * Convencao de eixos do jogo inteiro: rumo theta, frente = (sin t, cos t) no plano XZ,
 * direita = (-cos t, sin t). theta crescente vira a ESQUERDA. Lateral l > 0 e a direita.
 */
export const PASSO = 1; // metros entre amostras da linha central

export type TipoObstaculo = 'kicker' | 'mesa' | 'vala' | 'lombadas' | 'pedras' | 'drop';

export interface Obstaculo {
  tipo: TipoObstaculo;
  s0: number;
  /** comprimento total ocupado */
  comp: number;
  altura: number;
  /** centro lateral e meia largura (kicker nao ocupa a pista toda) */
  lc: number;
  meia: number;
  /** parametros por tipo */
  a: number;
  b: number;
}

export interface Caminho {
  n: number;
  x: Float32Array;
  z: Float32Array;
  y: Float32Array;
  rumo: Float32Array;
  curv: Float32Array;
  incl: Float32Array; // inclinacao lateral da berma
  largura: number;
  principal: boolean;
  obstaculos: Obstaculo[];
  /** atalho: s da pista principal onde entra e onde sai */
  sEntra: number;
  sSai: number;
  /** carater do atalho (vai na placa da entrada) */
  tipo?: TipoAtalho;
  /** caixa envolvente XZ para pular atalhos distantes em O(1) nas consultas de fisica */
  minX?: number;
  maxX?: number;
  minZ?: number;
  maxZ?: number;
}

export type TipoAtalho = 'mata' | 'saltos' | 'pedras' | 'ingreme';

/** Descida natural muito ingreme fora da pista (sem faixa asfaltada/batida, puro freeride) */
export interface Encosta {
  ax: number;
  az: number;
  ay: number;
  bx: number;
  bz: number;
  by: number;
  sEntra: number;
  sSai: number;
  largura: number;
  declive: number;
}

export interface Consulta {
  h: number;
  /** indice do caminho (0 = principal) em que o ponto esta, -1 fora de qualquer faixa */
  caminho: number;
  /** distancia lateral ao centro do caminho em que esta (ou do principal, se fora) */
  l: number;
  /** s na pista principal (progresso de corrida) */
  s: number;
  /** distancia horizontal ate a linha da pista principal */
  dist: number;
  /** 0 = terra da pista, 1 = mato */
  aspereza: number;
}

/** Memoria de busca por piloto: a busca do ponto mais proximo parte de onde parou. */
export class Dica {
  idx: number[] = [];
  longe: number[] = [];
}

export class Pista {
  def: DefPista;
  caminhos: Caminho[] = [];
  encostas: Encosta[] = [];
  comprimento = 0;
  sChegada = 0;
  // grade do terreno (3 m: 2,25x menos vertices e geracao muito mais rapida mantendo relevo liso)
  cel = 3;
  x0 = 0;
  z0 = 0;
  nx = 0;
  nz = 0;
  alt!: Float32Array; // altura de render e de fisica fora das faixas
  distPrincipal!: Float32Array;
  ladoAtalho!: Uint8Array; // 1 = celula coberta por faixa de algum caminho
  encostaIngreme!: Float32Array; // 0..1: corredores naturais de descida muito ingreme fora da pista

  constructor(def: DefPista) {
    this.def = def;
    let tentativa = 0;
    for (;;) {
      const principal = this.gerarPrincipal(def.semente * 101 + tentativa * 7);
      if (this.semCruzamento(principal) || tentativa > 60) {
        this.caminhos = [principal];
        break;
      }
      tentativa++;
    }
    const p = this.caminhos[0];
    this.comprimento = (p.n - 1) * PASSO;
    this.sChegada = this.comprimento - 90;
    // atalho primeiro: os saltos se acomodam em volta das bocas dele
    this.gerarAtalhos();
    this.gerarEncostas();
    this.colocarObstaculos(p);
    this.gerarGrade();
  }

  // ---------- linha central ----------
  private gerarPrincipal(semente: number): Caminho {
    const r = rng(semente);
    const def = this.def;
    const total = def.comprimento + 90; // 90 m depois da chegada para frear
    // plano de trechos: pernas de travessia alternando de lado, ligadas por curvas ou grampos
    const kappa: number[] = [];
    const empurra = (comp: number, giro: number) => {
      const n = Math.max(1, Math.round(comp / PASSO));
      for (let i = 0; i < n; i++) kappa.push(giro / n / PASSO);
    };
    empurra(45, 0); // largada reta
    let rumo = 0;
    let lado = r() < 0.5 ? 1 : -1;
    let comp = 45;
    // grampos marcados: e neles que atalhos e descidas fora da pista cortam caminho
    const nPernas = Math.max(4, Math.round(total / 150));
    const grampos = new Set<number>();
    const qtd = Math.min(4, Math.ceil(def.atalhos * 0.5)) + (def.sinuosidade > 0.6 ? 1 : 0);
    for (let g = 1; g <= qtd; g++) grampos.add(Math.round((g * nPernas) / (qtd + 1)));
    let perna_ = 0;
    while (comp < total) {
      let travessia = (0.35 + r() * 0.95) * (0.55 + def.sinuosidade * 0.6);
      // as duas pernas do grampo atravessam a encosta quase de lado
      if (grampos.has(perna_) || grampos.has(perna_ - 1)) travessia = 1.12 + r() * 0.2;
      const alvo = lado * clamp(travessia, 0.15, 1.35);
      const giro = alvo - rumo;
      const grampo = Math.abs(giro) > 1.9;
      const raio = grampo ? 15 + r() * 6 : 28 + r() * 40;
      const arco = Math.abs(giro) * raio;
      empurra(arco, giro);
      rumo = alvo;
      const perna = grampos.has(perna_) || grampos.has(perna_ - 1) ? 70 + r() * 40 : 50 + r() * 110 * (1.1 - def.sinuosidade * 0.4);
      empurra(perna, (r() - 0.5) * 0.25);
      comp += arco + perna;
      lado = -lado;
      perna_++;
      // de vez em quando uma reta de velocidade descendo direto (nunca antes de grampo)
      if (r() < 0.22 && !grampos.has(perna_) && !grampos.has(perna_ - 1)) {
        const g2 = -rumo * 0.9;
        empurra(Math.abs(g2) * 40 + 5, g2);
        empurra(60 + r() * 60, 0);
        rumo += g2;
        comp += Math.abs(g2) * 40 + 65;
      }
    }
    // suaviza a curvatura para nao haver quina na transicao reta-curva
    const n = Math.round(total / PASSO) + 1;
    const k = new Float32Array(n);
    for (let i = 0; i < n; i++) k[i] = kappa[Math.min(i, kappa.length - 1)] ?? 0;
    for (let rep = 0; rep < 3; rep++) {
      const t = Float32Array.from(k);
      const jan = 6;
      for (let i = 0; i < n; i++) {
        let s = 0;
        let c = 0;
        for (let j = -jan; j <= jan; j++) {
          const q = i + j;
          if (q >= 0 && q < n) {
            s += t[q];
            c++;
          }
        }
        k[i] = s / c;
      }
    }
    // ondulacao fina por cima, so nas pernas
    for (let i = 0; i < n; i++) {
      k[i] += def.sinuosidade * 0.006 * ruido1(i / 23, semente) * (1 - smooth(0.02, 0.05, Math.abs(k[i])));
    }
    // a largada e a chegada ficam retas
    for (let i = 0; i < n; i++) {
      const sdist = i * PASSO;
      if (sdist < 40 || sdist > total - 120) k[i] *= sdist < 40 ? 0 : 0.2;
    }

    const x = new Float32Array(n);
    const z = new Float32Array(n);
    const y = new Float32Array(n);
    const ru = new Float32Array(n);
    const incl = new Float32Array(n);
    let th = 0;
    let px = 0;
    let pz = 0;
    let py = 0;
    for (let i = 0; i < n; i++) {
      x[i] = px;
      z[i] = pz;
      y[i] = py;
      ru[i] = th;
      const s = i * PASSO;
      let incl0 = def.inclinacao * (1 + 0.55 * ruido1(s / 170, semente + 3));
      if (Math.abs(k[i]) > 0.035) incl0 *= 0.6; // grampo e mais plano, como na serra de verdade
      if (s < 40) incl0 = 0.06;
      if (s > total - 110) incl0 = lerp(incl0, 0.04, smooth(total - 110, total - 60, s));
      th += k[i] * PASSO;
      px += Math.sin(th) * PASSO;
      pz += Math.cos(th) * PASSO;
      py -= clamp(incl0, 0.03, 0.42) * PASSO;
      incl[i] = clamp(k[i] * 10, -0.42, 0.42);
    }
    return {
      n, x, z, y, rumo: ru, curv: k, incl,
      largura: def.largura, principal: true, obstaculos: [], sEntra: 0, sSai: 0,
    };
  }

  private semCruzamento(c: Caminho): boolean {
    // pernas do mesmo grampo podem ficar perto; o que nao pode e uma perna encostar
    // em outra bem mais abaixo na montanha
    const min = c.largura + 18;
    for (let i = 0; i < c.n; i += 3) {
      for (let j = i + 130; j < c.n; j += 3) {
        const dx = c.x[i] - c.x[j];
        const dz = c.z[i] - c.z[j];
        if (dx * dx + dz * dz < min * min) return false;
      }
    }
    return true;
  }

  // ---------- obstaculos ----------
  private colocarObstaculos(c: Caminho) {
    const r = rng(this.def.semente * 13 + 5);
    const def = this.def;
    const pesos: Record<TipoObstaculo, number> =
      def.mundo === 'mata' ? { kicker: 4, mesa: 3, vala: 1, lombadas: 2, pedras: 1, drop: 2 }
      : def.mundo === 'canion' ? { kicker: 4, mesa: 3, vala: 2, lombadas: 1, pedras: 1, drop: 2 }
      : def.mundo === 'neve' ? { kicker: 4, mesa: 2, vala: 1, lombadas: 2, pedras: 1, drop: 3 }
      : def.mundo === 'cidade' ? { kicker: 4, mesa: 2, vala: 1, lombadas: 2, pedras: 0, drop: 3 }
      : { kicker: 3, mesa: 2, vala: 2, lombadas: 1, pedras: 1, drop: 3 };
    const tipos = Object.keys(pesos) as TipoObstaculo[];
    const soma = tipos.reduce((a, t) => a + pesos[t], 0);
    const sortear = (): TipoObstaculo => {
      let v = r() * soma;
      for (const t of tipos) {
        v -= pesos[t];
        if (v <= 0) return t;
      }
      return 'kicker';
    };
    const alvo = Math.round((def.saltos * def.comprimento) / 1000);
    // os primeiros 160 m sao para pegar velocidade e se acotovelar
    let s = 160;
    const fim = this.sChegada - 60;
    const espaco = (fim - s) / Math.max(1, alvo);
    while (s < fim && c.obstaculos.length < alvo) {
      const tipo = sortear();
      const o = this.criarObstaculo(tipo, s, r, c.largura);
      // precisa de trecho reto: grampo no meio de salto e queda certa
      let reto = !this.caminhos.slice(1).some((a) => Math.abs(a.sEntra - s) < 32 || Math.abs(a.sSai - s) < 32 || Math.abs(a.sEntra - s - o.comp) < 32);
      for (let q = Math.max(0, Math.floor(s - 14)); q < Math.min(c.n - 1, s + o.comp + 12); q++) {
        if (Math.abs(c.curv[q]) > 0.03) {
          reto = false;
          break;
        }
      }
      if (reto) {
        c.obstaculos.push(o);
        s += o.comp + espaco * (0.72 + r() * 0.65);
      } else {
        s += 14;
      }
    }
  }

  private criarObstaculo(tipo: TipoObstaculo, s0: number, r: () => number, largura: number): Obstaculo {
    const meiaPista = largura / 2;
    switch (tipo) {
      case 'kicker': {
        const meia = 2.4 + r() * 0.8;
        const lc = (r() - 0.5) * (largura - meia * 2 - 1);
        const altura = 0.9 + r() * 0.7;
        return { tipo, s0, comp: 7, altura, lc, meia, a: 6 + r() * 1.5, b: 0 };
      }
      case 'mesa': {
        const altura = 1.1 + r() * 0.6;
        const subida = 6;
        const mesa = 7 + r() * 7;
        const descida = 9;
        return { tipo, s0, comp: subida + mesa + descida, altura, lc: 0, meia: meiaPista - 0.8, a: subida, b: mesa };
      }
      case 'vala': {
        // o vao passa a ~10 m/s de chegada: quem freou no jardim de pedras antes sofre
        const altura = 1.3 + r() * 0.3;
        const vao = 4.5 + r() * 2.5;
        return { tipo, s0, comp: 6 + vao + 1, altura, lc: 0, meia: meiaPista + 2, a: vao, b: 1.8 + r() * 0.6 };
      }
      case 'lombadas': {
        const n = 3 + Math.floor(r() * 3);
        return { tipo, s0, comp: n * 7, altura: 0.55 + r() * 0.35, lc: 0, meia: meiaPista - 0.5, a: n, b: 7 };
      }
      case 'pedras': {
        return { tipo, s0, comp: 18 + r() * 14, altura: 0.28, lc: 0, meia: meiaPista - 0.3, a: r() * 100, b: 0 };
      }
      case 'drop': {
        const altura = 1.8 + r() * 1.4;
        return { tipo, s0, comp: 20, altura, lc: 0, meia: meiaPista - 0.6, a: 20, b: 0 };
      }
    }
  }

  /** altura extra do obstaculo no ponto (s, l) do caminho */
  static perfil(o: Obstaculo, s: number, l: number): number {
    const u = s - o.s0;
    if (u < 0 || u > o.comp) return 0;
    const dl = Math.abs(l - o.lc);
    let mascara = 1;
    if (o.tipo === 'vala') {
      mascara = 1; // a vala atravessa a faixa toda
    } else {
      // lateral em talude, nao parede: quem passa raspando so inclina
      mascara = 1 - smooth(o.meia - 1.2, o.meia + 0.9, dl);
      if (mascara <= 0) return 0;
    }
    switch (o.tipo) {
      case 'kicker': {
        const t = clamp(u / o.a, 0, 1);
        return u <= o.a ? o.altura * Math.pow(t, 1.8) * mascara : 0;
      }
      case 'mesa': {
        const sub = o.a;
        const mesa = o.b;
        let h: number;
        if (u < sub) h = o.altura * Math.pow(u / sub, 1.5);
        else if (u < sub + mesa) h = o.altura;
        else h = o.altura * (1 - smooth(0, 1, (u - sub - mesa) / (o.comp - sub - mesa)));
        return h * mascara;
      }
      case 'vala': {
        const kick = 6;
        if (u < kick) return o.altura * Math.pow(u / kick, 1.8);
        const prof = o.b;
        const v = u - kick;
        // fundo da vala com parede do outro lado inclinada: quem nao pula, bate
        return -prof * smooth(0, 0.8, v) * (1 - smooth(o.a - 1.6, o.a, v));
      }
      case 'lombadas': {
        const fase = (u / o.b) * Math.PI;
        return o.altura * Math.pow(Math.sin(fase), 2) * mascara;
      }
      case 'pedras': {
        const borda = smooth(0, 3, u) * (1 - smooth(o.comp - 3, o.comp, u));
        const v = ruido2(u * 0.9 + o.a, l * 0.9, 9) - 0.35;
        return Math.max(0, v) * o.altura * 1.6 * borda * mascara;
      }
      case 'drop': {
        return u <= o.a ? o.altura * smooth(0, 1, u / o.a) * mascara : 0;
      }
    }
  }

  // ---------- atalhos ----------
  /**
   * Varios caminhos para descer: trilhas que saem da pista e voltam mais abaixo. Os
   * melhores cortam grampo pelo meio do mato; os outros cortam curva em S em linha mais
   * direta. Cada um tem um carater (mata com drop, linha de saltos, pedreira), para que
   * escolher o caminho seja escolher o risco.
   */
  private gerarAtalhos() {
    const p = this.caminhos[0];
    const r = rng(this.def.semente * 29 + 1);
    const candidatos: { i: number; j: number; ganho: number; d: number; declive: number; nota: number }[] = [];
    for (let i = 80; i < p.n - 150; i += 4) {
      // a trilha volta para a pista antes da chegada: saindo dela em diagonal, o
      // piloto nao vai no pe do arco
      for (let j = i + 55; j < Math.min(p.n - 135, i + 540); j += 4) {
        const dx = p.x[j] - p.x[i];
        const dz = p.z[j] - p.z[i];
        const d = Math.hypot(dx, dz);
        if (d < 24 || d > 200) continue;
        // permite cortes bem ingremes (ate ~80% de queda media, com miolo chegando perto de 45 graus)
        const queda = p.y[i] - p.y[j];
        const declive = queda / d;
        if (declive < 0.08 || declive > 0.8) continue;
        const ganho = (j - i) * PASSO - d;
        if (ganho < 18) continue;
        // evita berma exagerada na emenda (senao a lateral da pista principal vira degrau)
        if (Math.abs(p.incl[i]) > 0.07 || Math.abs(p.incl[j]) > 0.07) continue;
        const nota = ganho + (declive > 0.4 ? 32 : 0);
        candidatos.push({ i, j, ganho, d, declive, nota });
      }
    }
    candidatos.sort((a, b) => b.nota - a.nota);
    const usados: { i: number; j: number }[] = [];
    const tiposBase: TipoAtalho[] = ['mata', 'saltos', 'pedras'];
    let tipoVez = Math.floor(r() * tiposBase.length);
    let qtdIngreme = 0;
    for (const c of candidatos) {
      if (this.caminhos.length - 1 >= this.def.atalhos) break;
      // bocas separadas para cada trilha ser uma escolha clara
      if (usados.some((u) => Math.abs(u.i - c.i) < 70 || Math.abs(u.j - c.j) < 55 || Math.abs(u.i - c.j) < 24 || Math.abs(u.j - c.i) < 24)) continue;
      // cortes muito ingremes viram despencos radicais; garante variedade na pista toda
      const querIngreme = (c.declive >= 0.44 && qtdIngreme < Math.ceil(this.def.atalhos * 0.45)) || (c.declive >= 0.34 && qtdIngreme < 2);
      const tipo: TipoAtalho = querIngreme ? 'ingreme' : tiposBase[tipoVez % tiposBase.length];
      const at = this.criarAtalho(p, c.i, c.j, r, tipo);
      if (!at) continue;
      // nao cruza outra trilha
      if (this.caminhos.slice(1).some((o) => this.encostam(o, at, o.largura / 2 + at.largura / 2 + 5))) continue;
      this.caminhos.push(at);
      usados.push({ i: c.i, j: c.j });
      if (tipo === 'ingreme') qtdIngreme++;
      else tipoVez++;
    }
  }

  /**
   * Descidas muito ingremes fora da pista (sem trilha marcada): corredores naturais que
   * despencam entre pernas da serra. Quem sai da pista por ali ganha muita velocidade e
   * corta distancia, mas enfrenta terreno solto, pedras, arvores e controle no limite.
   */
  private gerarEncostas() {
    const p = this.caminhos[0];
    const r = rng(this.def.semente * 41 + 19);
    const cands: { i: number; j: number; d: number; declive: number; ganho: number }[] = [];
    for (let i = 70; i < p.n - 150; i += 6) {
      for (let j = i + 48; j < Math.min(p.n - 130, i + 480); j += 6) {
        const dx = p.x[j] - p.x[i];
        const dz = p.z[j] - p.z[i];
        const d = Math.hypot(dx, dz);
        if (d < 24 || d > 165) continue;
        const queda = p.y[i] - p.y[j];
        const declive = queda / d;
        if (declive < 0.34 || declive > 0.78) continue;
        const ganho = (j - i) * PASSO - d;
        if (ganho < 16) continue;
        cands.push({ i, j, d, declive, ganho });
      }
    }
    // prioriza as descidas mais ingremes que realmente cortam caminho
    cands.sort((a, b) => b.declive * 90 + b.ganho - (a.declive * 90 + a.ganho));
    const alvo = 6;
    for (const c of cands) {
      if (this.encostas.length >= alvo) break;
      const ax = p.x[c.i], az = p.z[c.i], ay = p.y[c.i];
      const bx = p.x[c.j], bz = p.z[c.j], by = p.y[c.j];
      const mx = (ax + bx) * 0.5;
      const mz = (az + bz) * 0.5;
      // nao empilha em cima de outra encosta nem colada no miolo de um atalho formal
      if (this.encostas.some((e) => Math.hypot((e.ax + e.bx) * 0.5 - mx, (e.az + e.bz) * 0.5 - mz) < 42)) continue;
      const pertoAtalho = this.caminhos.slice(1).some((a) => {
        const mid = Math.floor(a.n / 2);
        return Math.hypot(a.x[mid] - mx, a.z[mid] - mz) < 20;
      });
      if (pertoAtalho) continue;
      // o corredor nao pode atravessar outra perna distante da pista no meio
      let cruza = false;
      for (let t = 0.2; t <= 0.8 && !cruza; t += 0.15) {
        const px = lerp(ax, bx, t);
        const pz = lerp(az, bz, t);
        for (let q = 0; q < p.n; q += 4) {
          if (Math.abs(q - c.i) < 26 || Math.abs(q - c.j) < 26) continue;
          if ((p.x[q] - px) ** 2 + (p.z[q] - pz) ** 2 < (p.largura / 2 + 9) ** 2) {
            cruza = true;
            break;
          }
        }
      }
      if (cruza) continue;
      this.encostas.push({
        ax, az, ay, bx, bz, by,
        sEntra: c.i * PASSO,
        sSai: c.j * PASSO,
        largura: 18 + r() * 8,
        declive: c.declive,
      });
    }
  }

  private encostam(a: Caminho, b: Caminho, min: number) {
    for (let k = 10; k < a.n - 10; k += 3) {
      for (let q = 10; q < b.n - 10; q += 3) {
        const dx = a.x[k] - b.x[q];
        const dz = a.z[k] - b.z[q];
        if (dx * dx + dz * dz < min * min) return true;
      }
    }
    return false;
  }

  private criarAtalho(p: Caminho, i: number, j: number, r: () => number, tipo: TipoAtalho): Caminho | null {
    // sai pela tangente da pista e entra pela tangente: curva de Bezier cubica
    const ax = p.x[i], az = p.z[i];
    const bx = p.x[j], bz = p.z[j];
    const d = Math.hypot(bx - ax, bz - az);
    // sai e entra quase em linha reta: a tangente da pista so entorta a ponta, senao a
    // trilha embarriga para o lado do grampo e encosta na pista
    const dx = (bx - ax) / d;
    const dz = (bz - az) / d;
    const misturar = (th: number) => {
      const vx = Math.sin(th) * 0.35 + dx * 0.65;
      const vz = Math.cos(th) * 0.35 + dz * 0.65;
      const l = Math.hypot(vx, vz) || 1;
      return [vx / l, vz / l];
    };
    const [t1x, t1z] = misturar(p.rumo[i]);
    const [t2x, t2z] = misturar(p.rumo[j]);
    const c1x = ax + t1x * d * 0.3;
    const c1z = az + t1z * d * 0.3;
    const c2x = bx - t2x * d * 0.3;
    const c2z = bz - t2z * d * 0.3;
    const pts: [number, number][] = [];
    const amostras = 400;
    for (let k = 0; k <= amostras; k++) {
      const t = k / amostras;
      const u = 1 - t;
      pts.push([
        u * u * u * ax + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * bx,
        u * u * u * az + 3 * u * u * t * c1z + 3 * u * t * t * c2z + t * t * t * bz,
      ]);
    }
    // reamostra a cada PASSO metros
    const xs: number[] = [];
    const zs: number[] = [];
    let acum = 0;
    xs.push(pts[0][0]);
    zs.push(pts[0][1]);
    for (let k = 1; k < pts.length; k++) {
      const seg = Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      acum += seg;
      while (acum >= PASSO) {
        acum -= PASSO;
        const t = 1 - acum / seg;
        xs.push(lerp(pts[k - 1][0], pts[k][0], t));
        zs.push(lerp(pts[k - 1][1], pts[k][1], t));
      }
    }
    const n = xs.length;
    if (n < 20) return null;
    // nao pode encostar na pista principal fora das pontas
    const largura = tipo === 'saltos' ? 6.5 : tipo === 'pedras' ? 5.5 : tipo === 'ingreme' ? 4.6 : 5.2;
    for (let k = 14; k < n - 14; k += 2) {
      for (let q = 0; q < p.n; q += 3) {
        // perto das pontas o atalho nasce colado na pista: ali nao conta
        if (Math.abs(q - i) < 28 || Math.abs(q - j) < 28) continue;
        const ex = p.x[q] - xs[k];
        const ez = p.z[q] - zs[k];
        if (ex * ex + ez * ez < (p.largura / 2 + largura / 2 + 4.5) ** 2) return null;
      }
    }
    const x = Float32Array.from(xs);
    const z = Float32Array.from(zs);
    const y = new Float32Array(n);
    const ru = new Float32Array(n);
    const curv = new Float32Array(n);
    const incl = new Float32Array(n);
    // tangentes verticais nas pontas alinhadas com a inclinacao da pista principal:
    // a emenda fica lisa (sem degrau), enquanto o miolo despenca com forca
    const dir0x = x[1] - x[0], dir0z = z[1] - z[0];
    const dir1x = x[n - 1] - x[n - 2], dir1z = z[n - 1] - z[n - 2];
    const len0 = Math.hypot(dir0x, dir0z) || 1;
    const len1 = Math.hypot(dir1x, dir1z) || 1;
    const cos0 = clamp((dir0x / len0) * Math.sin(p.rumo[i]) + (dir0z / len0) * Math.cos(p.rumo[i]), 0.2, 1);
    const cos1 = clamp((dir1x / len1) * Math.sin(p.rumo[j]) + (dir1z / len1) * Math.cos(p.rumo[j]), 0.2, 1);
    const slp0 = (p.y[Math.min(p.n - 1, i + 1)] - p.y[i]) * cos0;
    const slp1 = (p.y[j] - p.y[Math.max(0, j - 1)]) * cos1;
    const y0 = p.y[i], y1 = p.y[j];
    const m0 = slp0 * (n - 1);
    const m1 = slp1 * (n - 1);
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1);
      const t2 = t * t;
      const t3 = t2 * t;
      const h00 = 2 * t3 - 3 * t2 + 1;
      const h10 = t3 - 2 * t2 + t;
      const h01 = -2 * t3 + 3 * t2;
      const h11 = t3 - t2;
      let yk = h00 * y0 + h10 * m0 + h01 * y1 + h11 * m1;
      if (tipo === 'ingreme') {
        // acentua o mergulho no miolo mantendo as pontas exatamente rasas com a pista
        const janela = Math.sin(t * Math.PI);
        yk += janela * janela * Math.sin((0.5 - t) * Math.PI) * Math.min(3.5, (y0 - y1) * 0.08);
      }
      y[k] = yk;
      const k2 = Math.min(n - 1, k + 1);
      const k1 = Math.max(0, k - 1);
      ru[k] = Math.atan2(x[k2] - x[k1], z[k2] - z[k1]);
      // sem salto de 2pi entre amostras, senao a interpolacao do rumo gira ao contrario
      if (k > 0) {
        while (ru[k] - ru[k - 1] > Math.PI) ru[k] -= Math.PI * 2;
        while (ru[k] - ru[k - 1] < -Math.PI) ru[k] += Math.PI * 2;
      }
    }
    for (let k = 1; k < n - 1; k++) {
      let dth = ru[k + 1] - ru[k - 1];
      if (dth > Math.PI) dth -= Math.PI * 2;
      if (dth < -Math.PI) dth += Math.PI * 2;
      curv[k] = dth / (2 * PASSO);
      incl[k] = clamp(curv[k] * 6, -0.3, 0.3);
    }
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let k = 0; k < n; k++) {
      if (x[k] < minX) minX = x[k];
      if (x[k] > maxX) maxX = x[k];
      if (z[k] < minZ) minZ = z[k];
      if (z[k] > maxZ) maxZ = z[k];
    }
    const margem = largura / 2 + 3;
    const at: Caminho = {
      n, x, z, y, rumo: ru, curv, incl, largura, principal: false, obstaculos: [],
      sEntra: i * PASSO, sSai: j * PASSO, tipo,
      minX: minX - margem, maxX: maxX + margem, minZ: minZ - margem, maxZ: maxZ + margem,
    };
    // o carater da trilha (mais enxuto: o risco principal vem da velocidade e do declive)
    const meia = largura / 2 - 0.3;
    const cabe = (s0: number, comp: number) => s0 > 14 && s0 + comp < n - 16;
    if (tipo === 'ingreme') {
      // sem obstaculo artificial empilhado: a queda forte e a faixa estreita ja cobram caro
      if (n > 85 && cabe(n * 0.66, 12)) {
        at.obstaculos.push({ tipo: 'pedras', s0: n * 0.66, comp: 12, altura: 0.24, lc: 0, meia, a: r() * 100, b: 0 });
      }
    } else if (tipo === 'mata') {
      if (n > 50 && cabe(n * 0.46, 14)) at.obstaculos.push({ tipo: 'drop', s0: n * 0.46, comp: 14, altura: 1.3 + r() * 0.5, lc: 0, meia, a: 14, b: 0 });
    } else if (tipo === 'saltos') {
      const pos = n > 105 ? [0.3, 0.62] : [0.44];
      for (const f of pos) {
        if (cabe(n * f, 7)) at.obstaculos.push({ tipo: 'kicker', s0: n * f, comp: 7, altura: 1.0 + r() * 0.45, lc: 0, meia: Math.min(meia, 2.6), a: 6.5, b: 0 });
      }
    } else {
      if (cabe(n * 0.36, 15)) at.obstaculos.push({ tipo: 'pedras', s0: n * 0.36, comp: 15, altura: 0.26, lc: 0, meia, a: r() * 100, b: 0 });
    }
    return at;
  }

  // ---------- grade do terreno ----------
  private gerarGrade() {
    const p = this.caminhos[0];
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    for (const c of this.caminhos) {
      for (let i = 0; i < c.n; i++) {
        minx = Math.min(minx, c.x[i]);
        maxx = Math.max(maxx, c.x[i]);
        minz = Math.min(minz, c.z[i]);
        maxz = Math.max(maxz, c.z[i]);
      }
    }
    const borda = 165;
    this.x0 = Math.floor((minx - borda) / this.cel) * this.cel;
    this.z0 = Math.floor((minz - borda) / this.cel) * this.cel;
    this.nx = Math.ceil((maxx + borda - this.x0) / this.cel) + 1;
    this.nz = Math.ceil((maxz + borda - this.z0) / this.cel) + 1;
    const N = this.nx * this.nz;
    const perto = new Float32Array(N).fill(1e9);
    const altPerto = new Float32Array(N);
    const peso = new Float32Array(N);
    const somaAlt = new Float32Array(N);
    const coberto = new Uint8Array(N);
    const cel = this.cel;

    // 1) altura da faixa mais proxima (pista principal e atalhos)
    this.caminhos.forEach((c) => {
      const raio = c.largura / 2 + 14;
      const rc = Math.ceil(raio / cel);
      for (let i = 0; i < c.n; i++) {
        const cx = Math.round((c.x[i] - this.x0) / cel);
        const cz = Math.round((c.z[i] - this.z0) / cel);
        const th = c.rumo[i];
        const rx = -Math.cos(th);
        const rz = Math.sin(th);
        for (let gz = cz - rc; gz <= cz + rc; gz++) {
          if (gz < 0 || gz >= this.nz) continue;
          for (let gx = cx - rc; gx <= cx + rc; gx++) {
            if (gx < 0 || gx >= this.nx) continue;
            const wx = this.x0 + gx * cel;
            const wz = this.z0 + gz * cel;
            const dx = wx - c.x[i];
            const dz = wz - c.z[i];
            const d = Math.hypot(dx, dz);
            const id = gz * this.nx + gx;
            if (d < perto[id]) {
              perto[id] = d;
              const l = dx * rx + dz * rz;
              altPerto[id] = c.y[i] + c.incl[i] * clamp(l, -c.largura / 2, c.largura / 2);
            }
            if (d < c.largura / 2 + 2.2) coberto[id] = 1;
          }
        }
      }
    });

    // 2) relevo do entorno: media ponderada da altura da pista, para os grampos
    // virarem encosta continua em vez de degrau
    const raioMedia = 110;
    const rm = Math.ceil(raioMedia / cel);
    for (let i = 0; i < p.n; i += 4) {
      const cx = Math.round((p.x[i] - this.x0) / cel);
      const cz = Math.round((p.z[i] - this.z0) / cel);
      for (let gz = cz - rm; gz <= cz + rm; gz++) {
        if (gz < 0 || gz >= this.nz) continue;
        for (let gx = cx - rm; gx <= cx + rm; gx++) {
          if (gx < 0 || gx >= this.nx) continue;
          const wx = this.x0 + gx * cel;
          const wz = this.z0 + gz * cel;
          const d2 = (wx - p.x[i]) ** 2 + (wz - p.z[i]) ** 2;
          if (d2 > raioMedia * raioMedia) continue;
          const w = Math.exp(-d2 / (32 * 32)) + 1e-5;
          const id = gz * this.nx + gx;
          peso[id] += w;
          somaAlt[id] += w * p.y[i];
        }
      }
    }
    const distP = new Float32Array(N).fill(1e9);
    // distancia so ate a pista principal, para o vale e para a regra de fora da pista
    {
      const rc = Math.ceil(140 / cel);
      for (let i = 0; i < p.n; i += 2) {
        const cx = Math.round((p.x[i] - this.x0) / cel);
        const cz = Math.round((p.z[i] - this.z0) / cel);
        for (let gz = cz - rc; gz <= cz + rc; gz++) {
          if (gz < 0 || gz >= this.nz) continue;
          const wz = this.z0 + gz * cel;
          const dz2 = (wz - p.z[i]) ** 2;
          for (let gx = cx - rc; gx <= cx + rc; gx++) {
            if (gx < 0 || gx >= this.nx) continue;
            const wx = this.x0 + gx * cel;
            const d2 = (wx - p.x[i]) ** 2 + dz2;
            const id = gz * this.nx + gx;
            if (d2 < distP[id] * distP[id]) distP[id] = Math.sqrt(d2);
          }
        }
      }
    }
    // celulas longe de tudo herdam do vizinho mais proximo da mesma linha
    const base = new Float32Array(N);
    for (let gz = 0; gz < this.nz; gz++) {
      let ultimo = NaN;
      for (let gx = 0; gx < this.nx; gx++) {
        const id = gz * this.nx + gx;
        if (peso[id] > 1e-4) ultimo = somaAlt[id] / peso[id];
        base[id] = ultimo;
      }
      ultimo = NaN;
      for (let gx = this.nx - 1; gx >= 0; gx--) {
        const id = gz * this.nx + gx;
        if (peso[id] > 1e-4) ultimo = somaAlt[id] / peso[id];
        if (isNaN(base[id])) base[id] = ultimo;
      }
    }
    // fileira inteira longe da pista (alem da chegada, antes da largada) herda da fileira
    // vizinha. Antes caia na altura da largada: com 400 m de queda, isso erguia um paredao
    // de terra atras da chegada
    for (let gx = 0; gx < this.nx; gx++) {
      let ultimo = NaN;
      for (let gz = 0; gz < this.nz; gz++) {
        const id = gz * this.nx + gx;
        if (!isNaN(base[id])) ultimo = base[id];
        else if (!isNaN(ultimo)) base[id] = ultimo;
      }
      ultimo = NaN;
      for (let gz = this.nz - 1; gz >= 0; gz--) {
        const id = gz * this.nx + gx;
        if (!isNaN(base[id])) ultimo = base[id];
        else if (!isNaN(ultimo)) base[id] = ultimo;
      }
    }
    for (let id = 0; id < N; id++) if (isNaN(base[id])) base[id] = p.y[0];

    const alt = new Float32Array(N);
    const encostaIngreme = new Float32Array(N);
    const sem = this.def.semente;
    const mundo = this.def.mundo;
    // pre-calcula corredores naturais de descida muito ingreme fora da pista
    const encAlvo = new Float32Array(N);
    const encPeso = new Float32Array(N);
    for (const enc of this.encostas) {
      const dx = enc.bx - enc.ax;
      const dz = enc.bz - enc.az;
      const comp = Math.hypot(dx, dz) || 1;
      const ux = dx / comp;
      const uz = dz / comp;
      const rx = -uz;
      const rz = ux;
      const minX = Math.floor((Math.min(enc.ax, enc.bx) - enc.largura - this.x0) / cel);
      const maxX = Math.ceil((Math.max(enc.ax, enc.bx) + enc.largura - this.x0) / cel);
      const minZ = Math.floor((Math.min(enc.az, enc.bz) - enc.largura - this.z0) / cel);
      const maxZ = Math.ceil((Math.max(enc.az, enc.bz) + enc.largura - this.z0) / cel);
      for (let gz = Math.max(0, minZ); gz <= Math.min(this.nz - 1, maxZ); gz++) {
        const wz = this.z0 + gz * cel;
        for (let gx = Math.max(0, minX); gx <= Math.min(this.nx - 1, maxX); gx++) {
          const wx = this.x0 + gx * cel;
          const vx = wx - enc.ax;
          const vz = wz - enc.az;
          const along = vx * ux + vz * uz;
          const t = along / comp;
          if (t < -0.05 || t > 1.05) continue;
          const lat = Math.abs(vx * rx + vz * rz);
          if (lat > enc.largura) continue;
          const tc = clamp(t, 0, 1);
          // mergulho forte no miolo, entrada, saida e laterais continuas (sem paredao artificial)
          const s1 = smooth(0, 1, tc);
          const s2 = smooth(0, 1, s1);
          const e = lerp(s1, s2, 0.28);
          const calha = 1 - (lat / enc.largura) ** 2;
          const yChute = lerp(enc.ay, enc.by, e) - calha * 0.8;
          const m = smooth(0, 0.16, tc) * (1 - smooth(0.84, 1, tc)) * (1 - smooth(enc.largura * 0.3, enc.largura, lat));
          const id = gz * this.nx + gx;
          if (m > encPeso[id]) {
            encPeso[id] = m;
            encAlvo[id] = yChute;
          }
          if (m > encostaIngreme[id]) encostaIngreme[id] = m;
        }
      }
    }
    for (let gz = 0; gz < this.nz; gz++) {
      for (let gx = 0; gx < this.nx; gx++) {
        const id = gz * this.nx + gx;
        const wx = this.x0 + gx * cel;
        const wz = this.z0 + gz * cel;
        const d = Math.min(perto[id], distP[id]);
        const emEnc = encPeso[id];
        // borda aberta para sair da pista com liberdade; o vale so segura bem longe
        const longe = smooth(48, 145, distP[id]);
        const vale = (longe * (mundo === 'canion' ? 22 : 12) + smooth(18, 55, d) * 0.8) * (1 - emEnc * 0.9);
        const morro = (fbm2(wx / 90, wz / 90, sem) - 0.5) * 18 * smooth(22, 85, d) * (1 - emEnc * 0.75);
        const miudo = (ruido2(wx / 7, wz / 7, sem + 5) - 0.5) * (0.95 + emEnc * 0.4) * smooth(4, 14, d);
        let terreno = base[id] + vale + morro + miudo;
        if (emEnc > 0.001) terreno = lerp(terreno, encAlvo[id] + miudo * 0.85, emEnc * 0.92);
        const meia = (perto[id] < 1e8 ? 1 : 0);
        const t = meia ? smooth(5, 13, perto[id]) : 1;
        alt[id] = meia ? lerp(altPerto[id], terreno, t) : terreno;
      }
    }
    // o terreno sob as faixas desce um pouco: a faixa de terra fica sempre por cima dele
    for (let id = 0; id < N; id++) if (coberto[id]) alt[id] -= 0.35;
    // vala: o terreno debaixo dela afunda junto para nao tampar o buraco
    this.caminhos.forEach((c) => {
      for (const o of c.obstaculos) {
        if (o.tipo !== 'vala') continue;
        // so as celulas da secao do fosso, nao um circulo que invade o kicker antes
        for (let s = o.s0 + 6; s < o.s0 + o.comp; s += 0.5) {
          const i = Math.min(c.n - 2, Math.floor(s / PASSO));
          const th = c.rumo[i];
          const fx = Math.sin(th);
          const fz = Math.cos(th);
          const px = c.x[i] + fx * (s - i * PASSO);
          const pz = c.z[i] + fz * (s - i * PASSO);
          const cx = Math.round((px - this.x0) / cel);
          const cz = Math.round((pz - this.z0) / cel);
          const rc = Math.ceil((c.largura / 2 + 3) / cel);
          for (let gz = cz - rc; gz <= cz + rc; gz++) {
            for (let gx = cx - rc; gx <= cx + rc; gx++) {
              if (gx < 0 || gz < 0 || gx >= this.nx || gz >= this.nz) continue;
              const id = gz * this.nx + gx;
              const ao = (this.x0 + gx * cel - px) * fx + (this.z0 + gz * cel - pz) * fz;
              if (coberto[id] && Math.abs(ao) < cel * 0.6) alt[id] = Math.min(alt[id], c.y[i] - o.b - 0.6);
            }
          }
        }
      }
    });
    this.alt = alt;
    this.distPrincipal = distP;
    this.ladoAtalho = coberto;
    this.encostaIngreme = encostaIngreme;
  }

  emEncostaIngreme(x: number, z: number): number {
    const gx = clamp(Math.round((x - this.x0) / this.cel), 0, this.nx - 1);
    const gz = clamp(Math.round((z - this.z0) / this.cel), 0, this.nz - 1);
    return this.encostaIngreme[gz * this.nx + gx];
  }

  /** altura da grade com a mesma triangulacao da malha (diagonal fixa) */
  alturaGrade(x: number, z: number): number {
    const fx = (x - this.x0) / this.cel;
    const fz = (z - this.z0) / this.cel;
    let ix = Math.floor(fx);
    let iz = Math.floor(fz);
    ix = clamp(ix, 0, this.nx - 2);
    iz = clamp(iz, 0, this.nz - 2);
    const u = clamp(fx - ix, 0, 1);
    const v = clamp(fz - iz, 0, 1);
    const a = this.alt[iz * this.nx + ix];
    const b = this.alt[iz * this.nx + ix + 1];
    const c = this.alt[(iz + 1) * this.nx + ix];
    const d = this.alt[(iz + 1) * this.nx + ix + 1];
    // triangulos (a,c,b) e (b,c,d), iguais aos indices da malha do terreno
    if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
    return d + (c - d) * (1 - u) + (b - d) * (1 - v);
  }

  distanciaPrincipal(x: number, z: number): number {
    const gx = clamp(Math.round((x - this.x0) / this.cel), 0, this.nx - 1);
    const gz = clamp(Math.round((z - this.z0) / this.cel), 0, this.nz - 1);
    return this.distPrincipal[gz * this.nx + gx];
  }

  // ---------- consulta de fisica ----------
  /** ponto mais proximo do caminho c a partir da dica; devolve indice com fracao */
  private projetar(c: Caminho, x: number, z: number, dica: Dica, ci: number): { i: number; t: number; l: number; d: number } {
    let i = dica.idx[ci];
    const d2 = (k: number) => (c.x[k] - x) ** 2 + (c.z[k] - z) ** 2;
    if (i === undefined || i < 0 || i >= c.n || d2(i) > 45 * 45) {
      // busca grossa no caminho inteiro
      let melhor = 0;
      let md = Infinity;
      for (let k = 0; k < c.n; k += 6) {
        const v = d2(k);
        if (v < md) {
          md = v;
          melhor = k;
        }
      }
      i = melhor;
    }
    for (let guarda = 0; guarda < 400; guarda++) {
      if (i + 1 < c.n && d2(i + 1) < d2(i)) i++;
      else if (i - 1 >= 0 && d2(i - 1) < d2(i)) i--;
      else break;
    }
    dica.idx[ci] = i;
    // projecao no segmento certo: se o ponto ficou antes da amostra mais proxima, o
    // segmento e o de tras (senao t sai negativo e a consulta escapa da faixa)
    let j = i + 1 < c.n ? i : i - 1;
    const tDe = (k: number) => {
      const sx = c.x[k + 1] - c.x[k];
      const sz = c.z[k + 1] - c.z[k];
      return ((x - c.x[k]) * sx + (z - c.z[k]) * sz) / (sx * sx + sz * sz);
    };
    let t = tDe(j);
    if (t < 0 && j > 0) {
      j--;
      t = tDe(j);
    }
    const ax = c.x[j], az = c.z[j];
    const sx = c.x[j + 1] - ax, sz = c.z[j + 1] - az;
    t = clamp(t, -0.5, 1.5);
    const th = c.rumo[j] + (c.rumo[j + 1] - c.rumo[j]) * clamp(t, 0, 1);
    const rx = -Math.cos(th);
    const rz = Math.sin(th);
    const px = ax + sx * t;
    const pz = az + sz * t;
    const l = (x - px) * rx + (z - pz) * rz;
    return { i: j, t, l, d: Math.abs(l) };
  }

  /** altura da superficie da faixa no caminho c, sem a borda */
  superficie(c: Caminho, i: number, t: number, l: number): number {
    const tt = clamp(t, 0, 1);
    const y = c.y[i] + (c.y[i + 1] - c.y[i]) * t;
    const incl = c.incl[i] + (c.incl[i + 1] - c.incl[i]) * tt;
    const s = (i + t) * PASSO;
    const meia = c.largura / 2;
    let h = y + incl * clamp(l, -meia, meia);
    for (const o of c.obstaculos) {
      if (s >= o.s0 && s <= o.s0 + o.comp) h += Pista.perfil(o, s, l);
    }
    return h;
  }

  consultar(x: number, z: number, dica: Dica): Consulta {
    const res: Consulta = { h: 0, caminho: -1, l: 0, s: 0, dist: 0, aspereza: 1 };
    let melhorH = NaN;
    let melhorBorda = 2;
    for (let ci = 0; ci < this.caminhos.length; ci++) {
      const c = this.caminhos[ci];
      if (ci > 0) {
        // descarte O(1) pela caixa envolvente do atalho
        if (x < c.minX! || x > c.maxX! || z < c.minZ! || z > c.maxZ!) continue;
        // atalho longe: nem procura (barato para os seis pilotos)
        const lg = dica.longe[ci] ?? 0;
        if (lg > 0) {
          dica.longe[ci] = lg - 1;
          continue;
        }
      }
      const pr = this.projetar(c, x, z, dica, ci);
      const s = (pr.i + pr.t) * PASSO;
      if (ci === 0) {
        res.s = s;
        res.l = pr.l;
        res.dist = pr.d;
      } else if (pr.d > 60) {
        dica.longe[ci] = 20;
      }
      const meia = c.largura / 2;
      const borda = meia + 1.6;
      // passou da ponta do caminho (inicio ou fim do atalho): nao esta nele
      if (pr.d > borda || (pr.i === 0 && pr.t < -0.2) || (pr.i >= c.n - 2 && pr.t > 1.2)) continue;
      // nas pontas do atalho, a faixa da principal manda
      let h: number;
      const rel = pr.d <= meia ? 0 : (pr.d - meia) / (borda - meia);
      if (rel === 0) {
        h = this.superficie(c, pr.i, pr.t, pr.l);
      } else {
        const sinal = pr.l > 0 ? 1 : -1;
        const hb = this.superficie(c, pr.i, pr.t, sinal * meia);
        // ponto da borda externa no chao
        const th = c.rumo[pr.i];
        const rx = -Math.cos(th);
        const rz = Math.sin(th);
        const ex = x + rx * sinal * (borda - pr.d);
        const ez = z + rz * sinal * (borda - pr.d);
        const hg = this.alturaGrade(ex, ez);
        h = lerp(hb, hg, rel);
      }
      if (isNaN(melhorH) || rel < melhorBorda) {
        melhorH = h;
        melhorBorda = rel;
        res.caminho = ci;
        if (ci > 0) res.l = pr.l;
      }
    }
    if (isNaN(melhorH)) {
      res.h = this.alturaGrade(x, z);
      res.aspereza = 1;
    } else {
      res.h = melhorH;
      res.aspereza = melhorBorda > 0.5 ? 0.6 : 0;
    }
    return res;
  }

  /** ponto da pista principal em s (para largada, IA e renascer) */
  pontoEm(s: number, l = 0): { x: number; y: number; z: number; rumo: number; curv: number } {
    const c = this.caminhos[0];
    const f = clamp(s / PASSO, 0, c.n - 1.001);
    const i = Math.floor(f);
    const t = f - i;
    const th = c.rumo[i] + (c.rumo[i + 1] - c.rumo[i]) * t;
    const rx = -Math.cos(th);
    const rz = Math.sin(th);
    const x = c.x[i] + (c.x[i + 1] - c.x[i]) * t + rx * l;
    const z = c.z[i] + (c.z[i + 1] - c.z[i]) * t + rz * l;
    const y = c.y[i] + (c.y[i + 1] - c.y[i]) * t + c.incl[i] * l;
    return { x, y, z, rumo: th, curv: c.curv[i] };
  }

  obstaculoEm(s: number): Obstaculo | undefined {
    return this.caminhos[0].obstaculos.find((o) => s >= o.s0 - 2 && s <= o.s0 + o.comp);
  }
}
