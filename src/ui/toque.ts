/**
 * Controle de toque para celular e tablet, deitado.
 *
 * Polegar esquerdo: analogico que nasce onde o dedo encosta (fixo num canto o polegar
 * erra o centro sem olhar). Para cima pedala, para baixo freia, para os lados vira; no ar
 * vira giro e mortal, como o WASD. Empurrar alem do aro, para cima, e o sprint: um botao a
 * mais ali obrigaria a tirar o polegar do analogico justo na reta.
 *
 * Polegar direito: o pulo grande no canto, os socos em volta dele e a cruz de manobras
 * acima. A cruz e uma peca so, lida pelo angulo do dedo, e nao quatro botoes: entre duas
 * pontas ela aperta as duas, e no miolo aperta as quatro. Assim o polegar faz combinacao
 * sozinho, que com quatro botoes separados exigiria dois dedos no ar.
 */

export const ehToque = (() => {
  try {
    return matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  } catch {
    return false;
  }
})();

type Borda = 'socoE' | 'socoD' | 'turbo' | 'garrafa' | 'pausa';

export class Toque {
  raiz = document.createElement('div');
  virar = 0;
  incl = 0;
  sprint = false;
  pular = false;
  botoes: [boolean, boolean, boolean, boolean] = [false, false, false, false];
  private bordas = new Set<Borda>();
  /** usado no quadro: o celular so mostra controle na corrida */
  private visivel = false;
  usado = false;

  private base = document.createElement('div');
  private pino = document.createElement('div');
  private cruz = document.createElement('div');
  private pontas: HTMLElement[] = [];
  private bTurbo!: HTMLElement;
  private bGarrafa!: HTMLElement;
  private dedoStick: number | null = null;
  private origem = { x: 0, y: 0 };
  private dedoCruz: number | null = null;

  constructor(pai: HTMLElement) {
    this.raiz.className = 'toque interativo';
    this.raiz.style.display = 'none';
    // menu de contexto do toque longo e a lupa do iOS atrapalham o polegar parado
    this.raiz.addEventListener('contextmenu', (e) => e.preventDefault());

    const zona = document.createElement('div');
    zona.className = 'zona-stick';
    this.base.className = 'stick-base';
    this.pino.className = 'stick-pino';
    this.base.append(this.pino);
    zona.append(this.base);
    zona.addEventListener('pointerdown', (e) => {
      if (this.dedoStick !== null) return;
      e.preventDefault();
      zona.setPointerCapture(e.pointerId);
      this.dedoStick = e.pointerId;
      this.origem = { x: e.clientX, y: e.clientY };
      const r = zona.getBoundingClientRect();
      this.base.style.left = `${e.clientX - r.left}px`;
      this.base.style.top = `${e.clientY - r.top}px`;
      this.base.classList.add('ativo');
      this.moverStick(e.clientX, e.clientY);
    });
    zona.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.dedoStick) this.moverStick(e.clientX, e.clientY);
    });
    const soltaStick = (e: PointerEvent) => {
      if (e.pointerId !== this.dedoStick) return;
      this.dedoStick = null;
      this.virar = this.incl = 0;
      this.sprint = false;
      this.pino.style.transform = '';
      this.base.classList.remove('ativo', 'sprint');
      this.base.style.left = this.base.style.top = '';
    };
    zona.addEventListener('pointerup', soltaStick);
    zona.addEventListener('pointercancel', soltaStick);

    // cruz de manobras: I em cima, J a esquerda, L a direita, K embaixo (como no teclado)
    this.cruz.className = 'cruz';
    const rotulos: [number, string, string][] = [
      [3, 'cima', 'Nac'],
      [0, 'esq', 'Mão'],
      [2, 'dir', 'Can<small>empina</small>'],
      [1, 'baixo', 'Pé'],
    ];
    for (const [i, lado, txt] of rotulos) {
      const p = document.createElement('div');
      p.className = `ponta ${lado}`;
      p.innerHTML = txt;
      this.pontas[i] = p;
      this.cruz.append(p);
    }
    this.cruz.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.cruz.setPointerCapture(e.pointerId);
      this.dedoCruz = e.pointerId;
      this.lerCruz(e.clientX, e.clientY);
    });
    this.cruz.addEventListener('pointermove', (e) => {
      if (e.pointerId === this.dedoCruz) this.lerCruz(e.clientX, e.clientY);
    });
    const soltaCruz = (e: PointerEvent) => {
      if (e.pointerId !== this.dedoCruz) return;
      this.dedoCruz = null;
      this.botoes = [false, false, false, false];
      this.pontas.forEach((p) => p.classList.remove('on'));
    };
    this.cruz.addEventListener('pointerup', soltaCruz);
    this.cruz.addEventListener('pointercancel', soltaCruz);

    const segurar = (cls: string, txt: string, campo: 'pular') => {
      const b = this.botao(cls, txt);
      const solta = () => {
        this[campo] = false;
        b.classList.remove('on');
      };
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        b.setPointerCapture(e.pointerId);
        this[campo] = true;
        b.classList.add('on');
      });
      b.addEventListener('pointerup', solta);
      b.addEventListener('pointercancel', solta);
      return b;
    };
    const tocar = (cls: string, txt: string, borda: Borda) => {
      const b = this.botao(cls, txt);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.bordas.add(borda);
        b.classList.add('on');
        setTimeout(() => b.classList.remove('on'), 120);
      });
      return b;
    };
    segurar('pulo', 'Pula', 'pular');
    tocar('soco-e', 'Soco<small>esq.</small>', 'socoE');
    tocar('soco-d', 'Soco<small>dir.</small>', 'socoD');
    this.bTurbo = tocar('turbo', 'Turbo', 'turbo');
    this.bGarrafa = tocar('garrafa', 'Garrafa', 'garrafa');
    tocar('pausa', '❚❚', 'pausa');

    this.raiz.append(zona, this.cruz);
    pai.append(this.raiz);
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.usado = true;
    });
  }

  private botao(cls: string, html: string) {
    const b = document.createElement('div');
    b.className = `tbotao ${cls}`;
    b.innerHTML = html;
    this.raiz.append(b);
    return b;
  }

  private moverStick(x: number, y: number) {
    const raio = this.base.offsetWidth / 2 || 60;
    const dx = x - this.origem.x;
    const dy = y - this.origem.y;
    const d = Math.hypot(dx, dy);
    // passou do aro para cima: sprint; o pino para no aro mesmo assim
    this.sprint = -dy > raio * 1.25 && Math.abs(dx) < -dy;
    const k = d > raio ? raio / d : 1;
    this.pino.style.transform = `translate(${dx * k}px, ${dy * k}px)`;
    this.base.classList.toggle('sprint', this.sprint);
    const zona = 0.14;
    const nx = Math.max(-1, Math.min(1, dx / raio));
    const ny = Math.max(-1, Math.min(1, -dy / raio));
    this.virar = Math.abs(nx) < zona ? 0 : (nx - Math.sign(nx) * zona) / (1 - zona);
    this.incl = Math.abs(ny) < zona ? 0 : (ny - Math.sign(ny) * zona) / (1 - zona);
  }

  private lerCruz(x: number, y: number) {
    const r = this.cruz.getBoundingClientRect();
    const dx = x - (r.left + r.width / 2);
    const dy = y - (r.top + r.height / 2);
    const d = Math.hypot(dx, dy) / (r.width / 2);
    const b: [boolean, boolean, boolean, boolean] = [false, false, false, false];
    if (d < 0.3) b[0] = b[1] = b[2] = b[3] = true;
    else {
      // angulo a partir da direita, no sentido anti-horario da tela
      const a = Math.atan2(-dy, dx);
      const perto = (alvo: number) => Math.abs(Math.atan2(Math.sin(a - alvo), Math.cos(a - alvo)));
      // cada ponta cobre 45 graus para cada lado mais uma folga: perto da diagonal, as duas
      const lim = Math.PI / 4 + 0.32;
      b[2] = perto(0) < lim; // L, direita
      b[3] = perto(Math.PI / 2) < lim; // I, cima
      b[0] = perto(Math.PI) < lim; // J, esquerda
      b[1] = perto(-Math.PI / 2) < lim; // K, baixo
    }
    this.botoes = b;
    this.pontas.forEach((p, i) => p.classList.toggle('on', b[i]));
  }

  mostrar(v: boolean) {
    if (v === this.visivel) return;
    this.visivel = v;
    this.raiz.style.display = v ? '' : 'none';
    if (!v) this.zerar();
  }

  /** turbo e garrafa so acendem quando servem, para o polegar nao procurar a toa */
  estado(adrenalina: number, garrafas: number) {
    this.bTurbo.classList.toggle('pronto', adrenalina >= 33);
    this.bGarrafa.classList.toggle('pronto', garrafas > 0);
  }

  borda(b: Borda) {
    return this.bordas.has(b);
  }

  fimQuadro() {
    this.bordas.clear();
  }

  zerar() {
    this.virar = this.incl = 0;
    this.sprint = this.pular = false;
    this.botoes = [false, false, false, false];
    this.dedoStick = this.dedoCruz = null;
    this.raiz.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
    this.base.classList.remove('ativo', 'sprint');
    this.pino.style.transform = '';
  }
}
