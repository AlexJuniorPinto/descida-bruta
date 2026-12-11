/**
 * Controle de toque para celular e tablet, deitado.
 *
 * Polegar esquerdo: analogico que nasce onde o dedo encosta (com margem das bordas para
 * nunca cortar fora da tela). Para cima pedala, para baixo freia, para os lados vira; no ar
 * vira giro e mortal, como o WASD. Empurrar alem do aro, para cima, ativa o sprint.
 *
 * Polegar direito: arco ergonomico sem sobreposicao (Pula, Socos, Garrafa, Turbo, Cruz de
 * manobras), ancorado com env(safe-area-inset-*) para respeitar a barra inicial e o notch.
 */

export const ehToque = (() => {
  try {
    const coarse = matchMedia('(pointer: coarse)').matches;
    const semHover = matchMedia('(hover: none)').matches;
    return coarse || (semHover && ('ontouchstart' in window || navigator.maxTouchPoints > 0));
  } catch {
    return false;
  }
})();

type Borda = 'socoE' | 'socoD' | 'turbo' | 'garrafa' | 'pausa';

function capturar(el: HTMLElement, id: number) {
  try {
    el.setPointerCapture(id);
  } catch {
    // iOS Safari pode recusar capture em transicoes rapidas sem afetar o toque
  }
}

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
  private dedoPulo: number | null = null;

  constructor(pai: HTMLElement) {
    this.raiz.className = 'toque interativo';
    this.raiz.style.display = 'none';
    // menu de contexto, selecao e zoom do iOS nao devem interferir nos controles
    this.raiz.addEventListener('contextmenu', (e) => e.preventDefault());
    this.raiz.addEventListener('touchstart', (e) => e.preventDefault(), { passive: false });

    const zona = document.createElement('div');
    zona.className = 'zona-stick';
    this.base.className = 'stick-base';
    this.pino.className = 'stick-pino';
    this.base.append(this.pino);
    zona.append(this.base);
    zona.addEventListener('pointerdown', (e) => {
      if (this.dedoStick !== null) return;
      e.preventDefault();
      capturar(zona, e.pointerId);
      this.dedoStick = e.pointerId;
      const r = zona.getBoundingClientRect();
      const raio = this.base.offsetWidth / 2 || 52;
      const lx = Math.max(raio + 10, Math.min(r.width - raio - 10, e.clientX - r.left));
      const ly = Math.max(raio + 26, Math.min(r.height - raio - 14, e.clientY - r.top));
      this.origem = { x: r.left + lx, y: r.top + ly };
      this.base.style.left = `${lx}px`;
      this.base.style.top = `${ly}px`;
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
    zona.addEventListener('lostpointercapture', soltaStick);

    // cruz de manobras: I em cima, J a esquerda, L a direita, K embaixo (como no teclado)
    this.cruz.className = 'cruz';
    const miolo = document.createElement('div');
    miolo.className = 'miolo';
    miolo.textContent = '★';
    this.cruz.append(miolo);
    const rotulos: [number, string, string][] = [
      [3, 'cima', 'Nac'],
      [0, 'esq', 'Mão'],
      [2, 'dir', 'Can<small>emp.</small>'],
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
      if (this.dedoCruz !== null) return;
      e.preventDefault();
      capturar(this.cruz, e.pointerId);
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
    this.cruz.addEventListener('lostpointercapture', soltaCruz);

    // ordem no DOM: zona do stick e cruz primeiro, botoes de acao por cima
    this.raiz.append(zona, this.cruz);

    const segurarPulo = () => {
      const b = this.botao('pulo', 'Pula');
      const solta = (e: PointerEvent) => {
        if (e.pointerId !== this.dedoPulo) return;
        this.dedoPulo = null;
        this.pular = false;
        b.classList.remove('on');
      };
      b.addEventListener('pointerdown', (e) => {
        if (this.dedoPulo !== null) return;
        e.preventDefault();
        capturar(b, e.pointerId);
        this.dedoPulo = e.pointerId;
        this.pular = true;
        b.classList.add('on');
      });
      b.addEventListener('pointerup', solta);
      b.addEventListener('pointercancel', solta);
      b.addEventListener('lostpointercapture', solta);
      return b;
    };
    const tocar = (cls: string, txt: string, borda: Borda) => {
      const b = this.botao(cls, txt);
      b.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        this.bordas.add(borda);
        b.classList.add('on');
        setTimeout(() => b.classList.remove('on'), 130);
      });
      return b;
    };
    segurarPulo();
    tocar('soco-e', 'Soco<small>esq.</small>', 'socoE');
    tocar('soco-d', 'Soco<small>dir.</small>', 'socoD');
    this.bTurbo = tocar('turbo', 'Turbo', 'turbo');
    this.bGarrafa = tocar('garrafa', 'Garrafa', 'garrafa');
    tocar('pausa', '❚❚', 'pausa');

    pai.append(this.raiz);
    this.atualizarEscala();
    window.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') this.usado = true;
    });
    window.addEventListener('blur', () => this.zerar());
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) this.zerar();
    });
  }

  /** ajusta --u pela altura util real da viewport (iOS Safari muda a altura com a barra de endereco) */
  atualizarEscala() {
    const vv = window.visualViewport;
    const w = vv?.width || window.innerWidth;
    const h = vv?.height || window.innerHeight;
    const menor = Math.min(w, h);
    const u = Math.max(0.72, Math.min(1.25, menor / 410));
    document.documentElement.style.setProperty('--u', `${u.toFixed(3)}px`);
  }

  private botao(cls: string, html: string) {
    const b = document.createElement('div');
    b.className = `tbotao ${cls}`;
    b.innerHTML = html;
    this.raiz.append(b);
    return b;
  }

  private moverStick(x: number, y: number) {
    const raio = this.base.offsetWidth / 2 || 52;
    const dx = x - this.origem.x;
    const dy = y - this.origem.y;
    const d = Math.hypot(dx, dy);
    // passou do aro para cima: sprint; aceita curva suave sem soltar o sprint
    this.sprint = -dy > raio * 1.15 && Math.abs(dx) < -dy * 1.15;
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
    if (d < 0.32) b[0] = b[1] = b[2] = b[3] = true;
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
    if (v) this.atualizarEscala();
    else this.zerar();
  }

  /** turbo, garrafa e condor so destacam quando servem */
  estado(adrenalina: number, garrafas: number) {
    this.bTurbo.classList.toggle('pronto', adrenalina >= 33);
    this.bGarrafa.classList.toggle('pronto', garrafas > 0);
    this.cruz.classList.toggle('condor', adrenalina >= 99);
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
    this.dedoStick = this.dedoCruz = this.dedoPulo = null;
    this.raiz.querySelectorAll('.on').forEach((e) => e.classList.remove('on'));
    this.base.classList.remove('ativo', 'sprint');
    this.base.style.left = this.base.style.top = '';
    this.pino.style.transform = '';
  }
}
