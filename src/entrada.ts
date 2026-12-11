import { comandosVazios, type Comandos } from './jogo/piloto';
import type { Toque } from './ui/toque';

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
  /** controle de toque do celular, se houver; vale so para o jogador 1 */
  toque: Toque | null = null;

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

  /** n-esimo controle conectado (0 = primeiro) */
  private pad(n = 0): Gamepad | null {
    const l = navigator.getGamepads ? navigator.getGamepads() : [];
    let k = 0;
    for (const g of l) {
      if (g && g.connected) {
        if (k === n) return g;
        k++;
      }
    }
    return null;
  }
  private padsAntes: boolean[][] = [[], []];
  private padsAgora: boolean[][] = [[], []];
  private padApertouN(n: number, i: number) {
    return !!this.padsAgora[n]?.[i] && !this.padsAntes[n]?.[i];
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
    for (let n = 0; n < 2; n++) {
      this.padsAntes[n] = this.padsAgora[n];
      const gn = this.pad(n);
      this.padsAgora[n] = gn ? gn.buttons.map((b) => b.pressed) : [];
    }
    if (g && this.padAgora.some((b) => b)) this.usandoControle = true;
  }

  /** limpar as bordas: chamar no fim do quadro */
  fimQuadro() {
    this.apertadasQuadro.clear();
    this.toque?.fimQuadro();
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
    return this.apertou('Escape') || this.apertou('KeyP') || this.padApertou(9) || !!this.toque?.borda('pausa');
  }

  /**
   * Comandos de um jogador. Sozinho, o teclado inteiro e o primeiro controle sao dele.
   * No duelo, o jogador 1 fica com WASD (sem as setas) e o primeiro controle; o jogador 2
   * com as setas e o teclado numerico, ou com o segundo controle.
   */
  comandos(noAr: boolean, jogador = 0, duelo = false): Comandos {
    const c = comandosVazios();
    const t = (k: string) => this.teclas.has(k);
    const ap = (k: string) => this.apertadasQuadro.has(k);
    let virar: number;
    let incl: number;
    if (jogador === 1) {
      virar = (t('ArrowRight') ? 1 : 0) - (t('ArrowLeft') ? 1 : 0);
      incl = (t('ArrowUp') ? 1 : 0) - (t('ArrowDown') ? 1 : 0);
      c.pedalar = t('ArrowUp');
      c.frear = t('ArrowDown');
      c.sprint = t('ShiftRight') || t('NumpadAdd');
      c.pular = t('Numpad0');
      c.socoE = ap('Numpad1');
      c.socoD = ap('Numpad3');
      c.turbo = ap('NumpadEnter');
      c.arremessar = ap('NumpadDecimal');
      c.botoes = [t('Numpad4'), t('Numpad5'), t('Numpad6'), t('Numpad8')];
    } else {
      const setas = !duelo;
      virar = (t('KeyD') || (setas && t('ArrowRight')) ? 1 : 0) - (t('KeyA') || (setas && t('ArrowLeft')) ? 1 : 0);
      incl = (t('KeyW') || (setas && t('ArrowUp')) ? 1 : 0) - (t('KeyS') || (setas && t('ArrowDown')) ? 1 : 0);
      c.pedalar = t('KeyW') || (setas && t('ArrowUp'));
      c.frear = t('KeyS') || (setas && t('ArrowDown'));
      c.sprint = t('ShiftLeft') || (setas && t('ShiftRight'));
      c.pular = t('Space');
      c.socoE = ap('KeyQ');
      c.socoD = ap('KeyE');
      c.turbo = ap('KeyF');
      c.arremessar = ap('KeyR');
      c.botoes = [t('KeyJ'), t('KeyK'), t('KeyL'), t('KeyI')];
    }
    const to = this.toque;
    if (to && jogador === 0) {
      if (Math.abs(to.virar) > Math.abs(virar)) virar = to.virar;
      if (Math.abs(to.incl) > Math.abs(incl)) incl = to.incl;
      // o analogico tem meio curso: um pouco para cima ja pedala, mas so freia de verdade
      // puxado, para a mao nao frear sem querer ao virar
      c.pedalar = c.pedalar || to.incl > 0.22;
      c.frear = c.frear || to.incl < -0.45;
      c.sprint = c.sprint || to.sprint;
      c.pular = c.pular || to.pular;
      c.socoE = c.socoE || to.borda('socoE');
      c.socoD = c.socoD || to.borda('socoD');
      c.turbo = c.turbo || to.borda('turbo');
      c.arremessar = c.arremessar || to.borda('garrafa');
      c.botoes = [c.botoes[0] || to.botoes[0], c.botoes[1] || to.botoes[1], c.botoes[2] || to.botoes[2], c.botoes[3] || to.botoes[3]];
    }
    const padApertou = (i: number) => (jogador === 0 && !duelo ? this.padApertou(i) : this.padApertouN(jogador, i));

    const g = this.pad(jogador);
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
        c.arremessar = c.arremessar || padApertou(4);
        // L3 empina no chao
        c.botoes = [c.botoes[0], c.botoes[1], c.botoes[2] || b(10), c.botoes[3]];
      }
      c.pular = c.pular || b(0);
      c.socoE = c.socoE || padApertou(2);
      c.socoD = c.socoD || padApertou(1);
      c.turbo = c.turbo || padApertou(3);
    }
    c.virar = Math.max(-1, Math.min(1, virar));
    c.inclinar = Math.max(-1, Math.min(1, incl));
    return c;
  }
}
