import type { Corrida } from '../jogo/corrida';
import type { Pista } from '../mundo/pista';
import { formatarNumero, formatarTempo } from '../util';
import { ehToque } from './toque';

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', html = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html) e.innerHTML = html;
  return e;
}

export class Hud {
  raiz = el('div');
  private pos = el('div', 'pos');
  private tempo = el('div', 'tempo');
  private velNum = el('span', 'num');
  private bFolego = el('div', 'cheio');
  private bAdr = el('div', 'cheio');
  private bSaude = el('div', 'cheio');
  private barraAdr!: HTMLElement;
  private garrafas = el('div', 'garrafas');
  private mapa = el('canvas', 'mapa') as HTMLCanvasElement;
  private lista = el('div', 'lista');
  private combo = el('div', 'combo');
  private manobra = el('div', 'manobra');
  private grande = el('div', 'grande');
  private aviso = el('div', 'aviso');
  private linhas = el('canvas', 'linhas') as HTMLCanvasElement;
  private flash = el('div', 'flash');
  private turbo = el('div', 'turbo');
  private feed = el('div', 'feed');
  private ajuda = el('div', 'ajuda');
  private desafios = el('div', 'desafios');
  private equilibrio = el('div', 'equilibrio', `<div class="rotulo">Equilíbrio · ${ehToque ? 'analógico' : 'W S'}</div><div class="trilho"><div class="agulha"></div></div>`);
  private mapaFundo: HTMLCanvasElement | null = null;
  private mapaEscala = { x0: 0, z0: 0, k: 1, ox: 0, oz: 0 };
  private ultimaLista = '';
  private tempoAjuda = 0;
  private linhasAtivas = false;

  constructor() {
    this.raiz.id = 'hud';
    const vel = el('div', 'vel');
    vel.append(this.velNum, el('span', 'un', 'km/h'));
    const barras = el('div', 'barras');
    const barra = (cls: string, nome: string, cheio: HTMLElement) => {
      const b = el('div', `barra ${cls}`);
      const tr = el('div', 'trilho');
      tr.append(cheio);
      b.append(el('span', 'rotulo', nome), tr);
      barras.append(b);
      return b;
    };
    barra('saude', 'Saúde', this.bSaude);
    barra('folego', 'Fôlego', this.bFolego);
    this.barraAdr = barra('adrenalina', 'Adrenalina', this.bAdr);
    vel.append(barras, this.garrafas);
    this.mapa.width = 240;
    this.mapa.height = 240;
    this.combo.innerHTML = '<div class="mult"></div><div class="pts"></div><div class="janela"><div></div></div><div class="nomes"></div>';
    this.raiz.append(this.linhas, this.turbo, this.flash, this.pos, this.tempo, vel, this.mapa, this.lista, this.combo, this.manobra, this.grande, this.aviso, this.feed, this.ajuda, this.desafios, this.equilibrio);
    window.addEventListener('resize', () => this.redimensionar());
    window.addEventListener('orientationchange', () => setTimeout(() => this.redimensionar(), 120));
    window.visualViewport?.addEventListener('resize', () => this.redimensionar());
    this.redimensionar();
  }

  private redimensionar() {
    this.linhas.width = window.innerWidth;
    this.linhas.height = window.innerHeight;
  }

  prepararMapa(p: Pista) {
    const tam = 240;
    const c = document.createElement('canvas');
    c.width = c.height = tam;
    const ctx = c.getContext('2d')!;
    let minx = Infinity, maxx = -Infinity, minz = Infinity, maxz = -Infinity;
    const pr = p.caminhos[0];
    for (let i = 0; i < pr.n; i++) {
      minx = Math.min(minx, pr.x[i]);
      maxx = Math.max(maxx, pr.x[i]);
      minz = Math.min(minz, pr.z[i]);
      maxz = Math.max(maxz, pr.z[i]);
    }
    const k = (tam - 28) / Math.max(maxx - minx, maxz - minz);
    const ox = (tam - (maxx - minx) * k) / 2;
    const oz = (tam - (maxz - minz) * k) / 2;
    this.mapaEscala = { x0: minx, z0: minz, k, ox, oz };
    const desenhar = (ci: number, larg: number, cor: string) => {
      const cm = p.caminhos[ci];
      ctx.beginPath();
      for (let i = 0; i < cm.n; i += 3) {
        const [x, y] = this.paraMapa(cm.x[i], cm.z[i]);
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = cor;
      ctx.lineWidth = larg;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.stroke();
    };
    desenhar(0, 8, 'rgba(0,0,0,0.5)');
    // encostas ingremes fora da pista: traco sutil em laranja para mostrar onde ha corte livre
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = 'rgba(255,110,55,0.42)';
    for (const enc of p.encostas) {
      const [ax, ay] = this.paraMapa(enc.ax, enc.az);
      const [bx, by] = this.paraMapa(enc.bx, enc.bz);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    ctx.restore();
    for (let i = 1; i < p.caminhos.length; i++) {
      const ingreme = p.caminhos[i].tipo === 'ingreme';
      desenhar(i, ingreme ? 3.5 : 3, ingreme ? 'rgba(255,82,42,0.92)' : 'rgba(255,194,26,0.78)');
    }
    desenhar(0, 4.5, 'rgba(244,244,242,0.9)');
    // chegada
    const ch = p.pontoEm(p.sChegada);
    const [cx, cy] = this.paraMapa(ch.x, ch.z);
    ctx.fillStyle = '#3dff8a';
    ctx.fillRect(cx - 5, cy - 5, 10, 10);
    this.mapaFundo = c;
  }

  private paraMapa(x: number, z: number): [number, number] {
    const m = this.mapaEscala;
    // visto de cima: +X para a direita da tela e +Z para baixo, a descida desce no mapa
    return [m.ox + (x - m.x0) * m.k, m.oz + (z - m.z0) * m.k];
  }

  mostrar(v: boolean) {
    this.raiz.style.display = v ? '' : 'none';
  }

  mostrarAjuda(html: string, seg = 6) {
    this.ajuda.innerHTML = html;
    this.tempoAjuda = seg;
    this.ajuda.style.opacity = '1';
  }

  atualizar(dt: number, c: Corrida, j = c.jogador) {
    const cls = c.classificacao();
    const pos = cls.indexOf(j) + 1;
    if (c.config.modo === 'relogio') this.pos.innerHTML = `<span class="modo-relogio">${ehToque ? 'RELÓGIO' : 'CONTRA O RELÓGIO'}</span>`;
    else this.pos.innerHTML = `${pos}<sup>º</sup><small>/${c.pilotos.length}</small>`;
    const t = Math.max(0, j.estado === 'chegou' ? j.tempoChegada : c.tempo);
    const falta = Math.max(0, c.pista.sChegada - j.s);
    this.tempo.innerHTML = ehToque
      ? `<span class="tempo-val">${formatarTempo(t)}</span><span class="rotulo tempo-falta">Faltam ${Math.round(falta)} m</span>`
      : `<span class="rotulo">Tempo</span>${formatarTempo(t)}<br><span class="rotulo" style="margin-top:6px">Faltam ${Math.round(falta)} m</span>`;
    this.velNum.textContent = String(Math.round(j.velocidadeKmh));
    this.bFolego.style.width = `${j.folego}%`;
    this.bAdr.style.width = `${j.adrenalina}%`;
    this.bSaude.style.width = `${Math.max(0, j.saude)}%`;
    this.barraAdr.classList.toggle('cheia', j.adrenalina >= 99);
    this.garrafas.textContent = j.garrafas > 0
      ? `GARRAFA ${'▮'.repeat(j.garrafas)}${ehToque ? '' : '  [R]'}`
      : j.adrenalina >= 66
        ? (ehToque ? 'CHUTE OK' : 'CHUTE LIBERADO')
        : '';

    // combo
    if (j.combo > 0) {
      this.combo.classList.add('on');
      (this.combo.querySelector('.mult') as HTMLElement).textContent = `x${j.combo}`;
      (this.combo.querySelector('.pts') as HTMLElement).textContent = formatarNumero(j.pontosCombo * j.combo);
      (this.combo.querySelector('.janela div') as HTMLElement).style.width = `${Math.max(0, j.janelaCombo / 2.8) * 100}%`;
      (this.combo.querySelector('.nomes') as HTMLElement).textContent = j.nomesCombo.slice(-6).join(' + ');
    } else this.combo.classList.remove('on');

    // lista de posicoes
    if (c.config.modo !== 'relogio') {
      const txt = cls.map((p) => `${p.numero}${p.estado}`).join('|');
      if (txt !== this.ultimaLista) {
        this.ultimaLista = txt;
        this.lista.innerHTML = cls
          .map((p, i) => `<div class="${p.ehJogador ? 'voce' : ''} ${p.estado === 'caido' ? 'caido' : ''}"><span>${i + 1}. ${p.def.nome}</span><span>${p.estado === 'chegou' ? '✔' : ''}</span></div>`)
          .join('');
      }
    } else this.lista.innerHTML = '';

    // mapa
    const ctx = this.mapa.getContext('2d')!;
    ctx.clearRect(0, 0, 240, 240);
    if (this.mapaFundo) ctx.drawImage(this.mapaFundo, 0, 0);
    for (const p of [...c.pilotos].reverse()) {
      const [x, y] = this.paraMapa(p.pos.x, p.pos.z);
      ctx.beginPath();
      ctx.arc(x, y, p.ehJogador ? 6.5 : 4.8, 0, Math.PI * 2);
      ctx.fillStyle = p.ehJogador ? '#ff3b1f' : p.def.camisa;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = p.ehJogador ? '#fff' : 'rgba(0,0,0,0.7)';
      ctx.stroke();
    }

    // linhas de velocidade (so toca o canvas full-screen quando realmente ha linhas)
    const kmh = j.velocidadeKmh;
    const forca = Math.max(0, (kmh - 78) / 28) + (j.turbo > 0 ? 0.9 : 0);
    if (forca > 0 || this.linhasAtivas) {
      const lc = this.linhas.getContext('2d')!;
      lc.clearRect(0, 0, this.linhas.width, this.linhas.height);
      this.linhasAtivas = forca > 0;
      if (forca > 0) {
        const w = this.linhas.width;
        const h = this.linhas.height;
        const n = Math.floor(8 + forca * 18);
        lc.strokeStyle = j.turbo > 0 ? 'rgba(255,190,90,0.5)' : 'rgba(255,255,255,0.35)';
        for (let i = 0; i < n; i++) {
          const a = Math.random() * Math.PI * 2;
          const r0 = Math.max(w, h) * (0.32 + Math.random() * 0.2);
          const r1 = r0 + 40 + Math.random() * 120 * forca;
          lc.lineWidth = 1 + Math.random() * 2.5;
          lc.globalAlpha = Math.min(1, forca);
          lc.beginPath();
          lc.moveTo(w / 2 + Math.cos(a) * r0, h * 0.45 + Math.sin(a) * r0 * 0.6);
          lc.lineTo(w / 2 + Math.cos(a) * r1, h * 0.45 + Math.sin(a) * r1 * 0.6);
          lc.stroke();
        }
        lc.globalAlpha = 1;
      }
    }
    this.turbo.style.opacity = j.turbo > 0 ? '1' : '0';
    this.equilibrio.style.display = j.empinando ? '' : 'none';
    if (j.empinando) {
      const ag = this.equilibrio.querySelector('.agulha') as HTMLElement;
      ag.style.left = `${((j.equilibrio + 1) / 2) * 100}%`;
      ag.style.background = Math.abs(j.equilibrio) > 0.7 ? '#ff3b1f' : '#ffc21a';
    }
    if (this.tempoAjuda > 0) {
      this.tempoAjuda -= dt;
      if (this.tempoAjuda <= 0) this.ajuda.style.opacity = '0';
    }
  }

  /** painel de desafios: aparece na contagem e some depois da largada */
  atualizarDesafios(c: Corrida, estrelas: string[], chave: (id: string) => string) {
    const mostrar = c.fase === 'contagem' || c.tempo < 3.5;
    this.desafios.style.display = mostrar ? '' : 'none';
    if (!mostrar) return;
    this.desafios.innerHTML = `<div class="rotulo">Desafios desta pista</div>` + c.desafios
      .map((d) => `<div class="${estrelas.includes(chave(d.id)) ? 'feito' : ''}"><span class="estrela">★</span>${d.texto}</div>`)
      .join('');
  }

  /** texto que pula no meio da tela */
  popManobra(texto: string, cor = '#fff', tam = 40) {
    const d = el('div', 'pop');
    d.textContent = texto;
    d.style.color = cor;
    d.style.setProperty('--tam', `${tam}px`);
    this.manobra.append(d);
    while (this.manobra.children.length > 3) this.manobra.firstChild?.remove();
    setTimeout(() => d.remove(), 1250);
  }

  popGrande(texto: string, cor = '#fff', tam = 110) {
    this.grande.innerHTML = '';
    const d = el('div', 'pop');
    d.textContent = texto;
    d.style.color = cor;
    d.style.setProperty('--tam', `${tam}px`);
    this.grande.append(d);
    setTimeout(() => d.remove(), 1250);
  }

  popAviso(texto: string, cor = '#fff', tam = 32) {
    this.aviso.innerHTML = '';
    const d = el('div', 'pop');
    d.textContent = texto;
    d.style.color = cor;
    d.style.setProperty('--tam', `${tam}px`);
    this.aviso.append(d);
    setTimeout(() => d.remove(), 1250);
  }

  noticia(html: string) {
    const d = el('div', '', html);
    this.feed.append(d);
    while (this.feed.children.length > 5) this.feed.firstChild?.remove();
    setTimeout(() => d.remove(), 4000);
  }

  piscarDano() {
    this.flash.style.transition = 'none';
    this.flash.style.opacity = '1';
    requestAnimationFrame(() => {
      this.flash.style.transition = 'opacity 0.45s';
      this.flash.style.opacity = '0';
    });
  }
}
