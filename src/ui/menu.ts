import { audio } from '../audio';
import type { Entrada } from '../entrada';
import { ehToque } from './toque';

export type Acoes = Record<string, () => void>;

/**
 * Telas em HTML por cima do 3D. Todo botao tem data-acao; teclado e controle andam
 * pelo foco, o mouse clica. Botao com data-esq / data-dir responde a seta para os lados
 * (volume, escolha de bike).
 */
export class Menu {
  raiz: HTMLElement;
  private botoes: HTMLElement[] = [];
  private foco = 0;
  private acoes: Acoes = {};
  aoVoltar: (() => void) | null = null;

  constructor(pai: HTMLElement) {
    this.raiz = document.createElement('div');
    this.raiz.className = 'interativo';
    pai.append(this.raiz);
  }

  mostrar(html: string, acoes: Acoes, voltar: (() => void) | null = null, foco = 0) {
    this.raiz.innerHTML = html;
    this.acoes = acoes;
    this.aoVoltar = voltar;
    this.botoes = Array.from(this.raiz.querySelectorAll<HTMLElement>('[data-acao]'));
    this.botoes.forEach((b, i) => {
      b.addEventListener('click', (ev) => {
        // botao de ajuste (volume, piloto): respeita toque direto em ◀ / ▶ ou metade esquerda do valor
        const alvo = (ev.target as HTMLElement | null)?.closest<HTMLElement>('[data-lado]');
        if (alvo?.dataset.lado === 'esq' && b.dataset.esq) {
          audio.menu();
          this.acoes[b.dataset.esq]?.();
          return;
        }
        if (alvo?.dataset.lado === 'dir' && b.dataset.dir) {
          audio.menu();
          this.acoes[b.dataset.dir]?.();
          return;
        }
        if (b.dataset.esq) {
          const sm = b.querySelector('small');
          const r = sm ? sm.getBoundingClientRect() : b.getBoundingClientRect();
          if (ev.clientX < r.left + r.width * 0.5) {
            audio.menu();
            this.acoes[b.dataset.esq]?.();
            return;
          }
        }
        this.acionar(i);
      });
      b.addEventListener('mouseenter', () => this.focar(i, false, false));
    });
    // o foco cai no primeiro botao habilitado a partir do pedido
    this.foco = Math.min(foco, Math.max(0, this.botoes.length - 1));
    if (this.botoes[this.foco]?.hasAttribute('disabled')) {
      const i = this.botoes.findIndex((b) => !b.hasAttribute('disabled'));
      this.foco = Math.max(0, i);
    }
    // abrir a tela nao rola ate o botao: no resultado ele fica no fim e a pagina abria
    // escondendo a colocacao. Rolar so quando o teclado ou o controle anda pelo menu
    this.focar(this.foco, false, false);
    this.raiz.querySelector('.tela')?.scrollTo(0, 0);
    // no celular nao ha Esc: toda tela que volta ganha o botao no canto
    if (ehToque && voltar) {
      const v = document.createElement('button');
      v.className = 'botao-voltar';
      v.textContent = '‹ Voltar';
      v.addEventListener('click', () => {
        audio.menu();
        this.aoVoltar?.();
      });
      this.raiz.append(v);
    }
  }

  esconder() {
    this.raiz.innerHTML = '';
    this.botoes = [];
    this.aoVoltar = null;
  }

  get aberto() {
    return this.raiz.innerHTML !== '';
  }

  private focar(i: number, som = true, rolar = true) {
    this.botoes.forEach((b) => b.classList.remove('foco'));
    this.foco = i;
    const b = this.botoes[i];
    if (b) {
      b.classList.add('foco');
      if (rolar) b.scrollIntoView({ block: 'nearest' });
    }
    if (som) audio.menu();
  }

  private acionar(i: number) {
    const b = this.botoes[i];
    if (!b || b.hasAttribute('disabled')) return;
    const a = this.acoes[b.dataset.acao ?? ''];
    if (a) {
      audio.confirmar();
      a();
    }
  }

  atualizar(e: Entrada) {
    if (!this.botoes.length) {
      if (e.voltar() && this.aoVoltar) this.aoVoltar();
      return;
    }
    const n = this.botoes.length;
    if (e.menuBaixo()) this.focar((this.foco + 1) % n);
    if (e.menuCima()) this.focar((this.foco - 1 + n) % n);
    const b = this.botoes[this.foco];
    if (e.menuEsq() && b?.dataset.esq) this.acoes[b.dataset.esq]?.();
    if (e.menuDir() && b?.dataset.dir) this.acoes[b.dataset.dir]?.();
    if (e.confirmar()) this.acionar(this.foco);
    else if (e.voltar() && this.aoVoltar) {
      audio.menu();
      this.aoVoltar();
    }
  }
}
