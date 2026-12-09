import { comandosVazios, type Comandos } from './jogo/piloto';

/**
 * Teclado e controle. Os botoes de manobra (J K L I) imitam os quatro gatilhos do
 * controle; no controle, no ar, LB LT RB RT viram manobra e no chao RT pedala e LT freia.
 */
export class Entrada {
  private teclas = new Set<string>();
  private apertadasQuadro = new Set<string>();
  private padAntes: boolean[] = [];
  private padAgora: boolean[] = [];
  usandoControle = false;

  constructor() {
    window.addEventListener('keydown', (e) => {
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
      if (!this.teclas.has(e.code)) this.apertadasQuadro.add(e.code);
      this.teclas.add(e.code);
      this.usandoControle = false;
    });
    window.addEventListener('keyup', (e) => this.teclas.delete(e.code));
    window.addEventListener('blur', () => this.teclas.clear());
  }

  tecla(c: string) {
    return this.teclas.has(c);
  }
  apertou(c: string) {
    return this.apertadasQuadro.has(c);
  }

  private pad(): Gamepad | null {
    const l = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const g of l) if (g && g.connected) return g;
    return null;
  }

  /** botao do controle apertado neste quadro (borda) */
  padApertou(i: number) {
    return !!this.padAgora[i] && !this.padAntes[i];
  }

  /** chamar uma vez por quadro, antes de ler */
  quadro() {
    this.padAntes = this.padAgora;
    const g = this.pad();
    this.padAgora = g ? g.buttons.map((b) => b.pressed) : [];
    if (g && this.padAgora.some((b) => b)) this.usandoControle = true;
  }

  /** limpar as bordas: chamar no fim do quadro */
  fimQuadro() {
    this.apertadasQuadro.clear();
  }

  // navegacao de menu
  menuCima() {
    return this.apertou('ArrowUp') || this.apertou('KeyW') || this.padApertou(12);
  }
  menuBaixo() {
    return this.apertou('ArrowDown') || this.apertou('KeyS') || this.padApertou(13);
  }
  menuEsq() {
    return this.apertou('ArrowLeft') || this.apertou('KeyA') || this.padApertou(14);
  }
  menuDir() {
    return this.apertou('ArrowRight') || this.apertou('KeyD') || this.padApertou(15);
  }
  confirmar() {
    return this.apertou('Enter') || this.apertou('Space') || this.padApertou(0);
  }
  voltar() {
    return this.apertou('Escape') || this.apertou('Backspace') || this.padApertou(1);
  }
  pausa() {
    return this.apertou('Escape') || this.apertou('KeyP') || this.padApertou(9);
  }

  comandos(noAr: boolean): Comandos {
    const c = comandosVazios();
    const t = (k: string) => this.teclas.has(k);
    const ap = (k: string) => this.apertadasQuadro.has(k);
    let virar = (t('KeyD') || t('ArrowRight') ? 1 : 0) - (t('KeyA') || t('ArrowLeft') ? 1 : 0);
    let incl = (t('KeyW') || t('ArrowUp') ? 1 : 0) - (t('KeyS') || t('ArrowDown') ? 1 : 0);
    c.pedalar = t('KeyW') || t('ArrowUp');
    c.frear = t('KeyS') || t('ArrowDown');
    c.sprint = t('ShiftLeft') || t('ShiftRight');
    c.pular = t('Space');
    c.socoE = ap('KeyQ');
    c.socoD = ap('KeyE');
    c.turbo = ap('KeyF');
    c.arremessar = ap('KeyR');
    c.botoes = [t('KeyJ'), t('KeyK'), t('KeyL'), t('KeyI')];

    const g = this.pad();
    if (g) {
      const b = (i: number) => !!g.buttons[i]?.pressed;
      const val = (i: number) => g.buttons[i]?.value ?? 0;
      const ax = g.axes[0] ?? 0;
      const ay = g.axes[1] ?? 0;
      if (Math.abs(ax) > 0.18) virar = ax;
      if (Math.abs(ay) > 0.3) incl = -ay;
      if (b(12)) incl = 1;
      if (b(13)) incl = -1;
      if (b(14)) virar = -1;
      if (b(15)) virar = 1;
      // RT pedala, LT freia, A pula, X e B socam, Y turbo, RB sprint, LB joga garrafa;
      // no ar, LB LT RB RT viram os quatro botoes de manobra
      if (noAr) {
        c.botoes = [c.botoes[0] || b(4), c.botoes[1] || val(6) > 0.4, c.botoes[2] || b(5), c.botoes[3] || val(7) > 0.4];
      } else {
        c.pedalar = c.pedalar || val(7) > 0.25;
        c.frear = c.frear || val(6) > 0.25;
        c.sprint = c.sprint || b(5);
        c.arremessar = c.arremessar || this.padApertou(4);
        // L3 empina no chao
        c.botoes = [c.botoes[0], c.botoes[1], c.botoes[2] || b(10), c.botoes[3]];
      }
      c.pular = c.pular || b(0);
      c.socoE = c.socoE || this.padApertou(2);
      c.socoD = c.socoD || this.padApertou(1);
      c.turbo = c.turbo || this.padApertou(3);
    }
    c.virar = Math.max(-1, Math.min(1, virar));
    c.inclinar = Math.max(-1, Math.min(1, incl));
    return c;
  }
}
