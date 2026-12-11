import * as THREE from 'three';
import './estilo.css';
import { audio } from './audio';
import {
  BIKES, FALAS, MELHORIAS, PILOTOS, PISTAS, PONTOS_POSICAO, PREMIO_POSICAO, PRECO_MELHORIA, TORNEIOS,
  type DefBike, type DefPiloto, type DefPista, type Melhoria, type Torneio,
} from './dados';
import { Entrada } from './entrada';
import { CameraJogo } from './jogo/camera';
import { Corrida, type ConfigCorrida } from './jogo/corrida';
import { atributosDe, comandosVazios, type Evento } from './jogo/piloto';
import { IA } from './jogo/ia';
import { BONUS_ESTRELA, chaveEstrela, desafiosDa } from './jogo/desafios';
import { dslBike, ESTILOS } from './modelos/bike';
import { dslProjetil } from './modelos/cenario';
import { dslPiloto } from './modelos/piloto';
import { compilarModelo, type DetalheModelo, type ModeloCompilado } from './motor';
import { construirCenario, type Cenario } from './mundo/cenario';
import { criarAmbiente } from './mundo/ambiente';
import { Pista } from './mundo/pista';
import { carregar, LIVRE, salvar, saveNovo, trocarVersao, type Save } from './save';
import { Hud } from './ui/hud';
import { Menu } from './ui/menu';
import { Toque, ehToque } from './ui/toque';
import { formatarNumero, formatarTempo, rng } from './util';

type Estado = 'boot' | 'titulo' | 'menu' | 'carregando' | 'corrida' | 'pausa' | 'resultado';

const ORD = (n: number) => `${n}º`;
/** teto de DPR e orcamento de pixels: mantem nitidez Retina no celular (ex.: iPhone 11 a 2x) sem estourar tablets 4K */
const LIMITE_DPR = ehToque ? 2.0 : 1.5;
const ORCAMENTO_PIXELS = ehToque ? 1_650_000 : 2_600_000;
/** lod2 nos dois mantem os segmentos explicitos de rodas/tubos/capacete e corta ~45% dos triangulos de chanfro */
const DETALHE_BIKE: DetalheModelo = 'lod2';
const DETALHE_PILOTO: DetalheModelo = 'lod2';
/** texto de controle: teclado no computador, gesto no celular */
const T = (teclado: string, toque: string) => (ehToque ? toque : teclado);

class Jogo {
  renderer: THREE.WebGLRenderer;
  cena = new THREE.Scene();
  camera: CameraJogo;
  entrada = new Entrada();
  ui = document.getElementById('ui')!;
  hud = new Hud();
  /** duelo: segundo HUD e segunda camera, metade de baixo da tela */
  hud2 = new Hud();
  camera2!: CameraJogo;
  menu: Menu;
  toque: Toque | null = null;
  save: Save = carregar();
  estado: Estado = 'boot';
  modelos!: { bike: ModeloCompilado; bikes: Record<string, ModeloCompilado>; piloto: ModeloCompilado; garrafa: ModeloCompilado };
  mundo: { pista: Pista; cenario: Cenario } | null = null;
  corrida: Corrida | null = null;
  private relogio = new THREE.Clock();
  private escalaTempo = 1;
  private tempoLento = 0;
  private tempoMenu = 0;
  private telaCarregando: HTMLElement | null = null;
  private ultimaConfig: { config: ConfigCorrida; pista: string } | null = null;
  private resultadoMostrado = false;
  private fpsAcum = 0;
  private fpsQuadros = 0;
  /** dicas de contexto ja mostradas nesta sessao (cada uma aparece uma vez) */
  private dicas = new Set<string>();
  /** media de quadros por segundo na corrida, para ajuste temporario de resolucao sem salvar queda */
  private medidaFps = { tempo: 0, quadros: 0 };
  private escalaDinamica = 1;
  private ultimaTela = { w: 0, h: 0, pr: 0 };

  constructor() {
    const canvas = document.getElementById('jogo') as HTMLCanvasElement;
    // MSAA nativo e barato em GPUs mobile TBDR (Apple A-series / Adreno / Mali) e elimina o serrilhado nos aros e tubos
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = this.save.opcoes.sombras;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.camera = new CameraJogo(window.innerWidth / window.innerHeight);
    this.camera2 = new CameraJogo(window.innerWidth / window.innerHeight);
    this.sincronizarTela(true);
    this.ui.append(this.hud.raiz, this.hud2.raiz);
    this.hud.mostrar(false);
    this.hud2.mostrar(false);
    this.menu = new Menu(this.ui);
    if (ehToque) {
      document.body.classList.add('toque');
      this.toque = new Toque(this.ui);
      this.entrada.toque = this.toque;
      // pinça e duplo toque dao zoom na pagina no iOS, que ignora o user-scalable
      document.addEventListener('gesturestart', (e) => e.preventDefault());
      document.addEventListener('dblclick', (e) => e.preventDefault());
    }
    const aoRedimensionar = () => {
      this.sincronizarTela(true);
      this.toque?.atualizarEscala();
    };
    window.addEventListener('resize', aoRedimensionar);
    window.addEventListener('orientationchange', () => setTimeout(aoRedimensionar, 120));
    window.visualViewport?.addEventListener('resize', aoRedimensionar);
    // trocou de janela no meio da descida: pausa em vez de deixar o piloto sozinho
    window.addEventListener('blur', () => {
      if (this.estado === 'corrida' && this.corrida?.fase !== 'fim') this.pausar();
    });
    // celular: atender ligacao ou trocar de app so esconde a aba, sem blur
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.estado === 'corrida' && this.corrida?.fase !== 'fim') this.pausar();
    });
    // o audio so liga com gesto do usuario
    const liga = () => audio.iniciar();
    window.addEventListener('keydown', liga);
    window.addEventListener('pointerdown', liga);
    window.addEventListener('touchend', liga);
    audio.ajustarVolumes(this.save.opcoes.musica, this.save.opcoes.efeitos);
    (window as any).jogo = this;
    this.boot();
    this.renderer.setAnimationLoop(() => this.quadro());
  }

  // ---------------- carregamento ----------------
  private mostrarCarregando(txt: string, f: number) {
    if (!this.telaCarregando) {
      this.telaCarregando = document.createElement('div');
      this.telaCarregando.className = 'carregando';
      this.telaCarregando.innerHTML = `<h1 class="titulo-jogo" style="font-size:64px">Descida <span>Bruta</span></h1><div class="trilho"><div class="cheio"></div></div><div class="rotulo txt"></div>`;
      this.ui.append(this.telaCarregando);
    }
    (this.telaCarregando.querySelector('.cheio') as HTMLElement).style.width = `${Math.round(f * 100)}%`;
    (this.telaCarregando.querySelector('.txt') as HTMLElement).textContent = txt;
  }
  private esconderCarregando() {
    this.telaCarregando?.remove();
    this.telaCarregando = null;
  }
  private esperarQuadro() {
    return new Promise<void>((r) => requestAnimationFrame(() => r()));
  }

  private async boot() {
    this.mostrarCarregando('Montando a bike no motor relacional', 0.05);
    await this.esperarQuadro();
    const [bike, piloto, garrafa] = await Promise.all([compilarModelo(dslBike(), undefined, DETALHE_BIKE), compilarModelo(dslPiloto(), undefined, DETALHE_PILOTO), compilarModelo(dslProjetil())]);
    this.modelos = { bike, bikes: { viralata: bike }, piloto, garrafa };
    await this.carregarMundo(PISTAS[0]);
    this.esconderCarregando();
    this.titulo();
  }

  private async carregarMundo(def: DefPista) {
    if (this.mundo?.pista.def.id === def.id) return;
    this.mostrarCarregando('Traçando a pista', 0.1);
    await this.esperarQuadro();
    if (this.mundo) {
      this.cena.remove(this.mundo.cenario.grupo);
      // libera buffers e texturas do mundo anterior; o que o cache do motor ainda usar
      // volta para a GPU sozinho no proximo desenho
      const texturas = new Set<THREE.Texture>();
      this.mundo.cenario.grupo.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh && !(o as THREE.Points).isPoints) return;
        m.geometry?.dispose();
        (m as THREE.InstancedMesh).dispose?.();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mt of mats) {
          const map = (mt as THREE.MeshBasicMaterial)?.map;
          if (map && (map as THREE.CanvasTexture).isCanvasTexture) texturas.add(map);
        }
      });
      texturas.forEach((t) => t.dispose());
      this.mundo = null;
    }
    const pista = new Pista(def);
    const cenario = await construirCenario(pista, (f, txt) => this.mostrarCarregando(txt, 0.15 + f * 0.8));
    this.cena.add(cenario.grupo);
    const p = cenario.paleta;
    this.cena.fog = new THREE.Fog(p.neblina, p.neblinaPerto, p.neblinaLonge);
    this.cena.background = new THREE.Color(p.neblina);
    // reflexo do ceu do mundo nos metais e vernizes dos modelos do motor
    this.cena.environment = criarAmbiente(this.renderer, p, def.mundo);
    this.cena.environmentIntensity = cenario.intensidadeAmbiente;
    this.mundo = { pista, cenario };
    // compila os shaders antes da largada: sem engasgo no primeiro quadro
    this.renderer.compile(this.cena, this.camera.cam);
  }

  /** calcula DPR consistente entre celulares (ex.: iPhone 11 896x414 @2x -> 2.0 nitido) sem estourar tablets gigantes */
  private calcularPixelRatio(): number {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    const prTeto = Math.min(dpr, LIMITE_DPR, Math.sqrt(ORCAMENTO_PIXELS / (w * h)));
    const prBase = Math.max(Math.min(dpr, 1.25), prTeto);
    return Math.max(0.85, prBase * this.save.opcoes.resolucao * this.escalaDinamica);
  }

  /** sincroniza tamanho e pixelRatio reais do canvas (no iOS Safari a rotacao e a barra de endereco mudam a viewport) */
  private sincronizarTela(forcar = false) {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const pr = this.calcularPixelRatio();
    if (!forcar && w === this.ultimaTela.w && h === this.ultimaTela.h && Math.abs(pr - this.ultimaTela.pr) < 0.01) return;
    this.ultimaTela = { w, h, pr };
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.cam.aspect = w / h;
    this.camera.cam.updateProjectionMatrix();
  }

  // ---------------- laco ----------------
  private quadro() {
    this.sincronizarTela();
    const dtReal = Math.min(this.relogio.getDelta(), 0.1);
    this.fpsAcum += dtReal;
    this.fpsQuadros++;
    if (this.fpsAcum > 1) {
      (window as any).fps = this.fpsQuadros / this.fpsAcum;
      this.fpsAcum = 0;
      this.fpsQuadros = 0;
    }
    this.entrada.quadro();
    if (this.tempoLento > 0) {
      this.tempoLento -= dtReal;
      if (this.tempoLento <= 0) this.escalaTempo = 1;
    }
    const dt = dtReal * this.escalaTempo;

    if (this.estado === 'corrida' && this.corrida && this.mundo) {
      if (this.entrada.pausa()) this.pausar();
      else this.atualizarCorrida(dt, dtReal);
    } else if (this.estado === 'pausa' || this.estado === 'resultado') {
      this.menu.atualizar(this.entrada);
      if (this.corrida && this.mundo && this.estado === 'resultado') {
        // depois da chegada o mundo continua: os rivais terminam de descer
        this.corrida.atualizar(dtReal, null);
        this.camera.atualizar(dtReal, this.corrida.jogador, this.mundo.pista, false);
        this.mundo.cenario.atualizar(dtReal, this.camera.cam.position, this.corrida.jogador.pos);
        this.corrida.eventos.length = 0;
      }
    } else if (this.estado === 'titulo' || this.estado === 'menu') {
      this.menu.atualizar(this.entrada);
      this.voarMenu(dtReal);
    }
    if (this.duelo && this.estado !== 'titulo' && this.estado !== 'menu') this.renderDividido();
    else {
      this.renderer.setScissorTest(false);
      this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
      const asp = window.innerWidth / window.innerHeight;
      if (Math.abs(this.camera.cam.aspect - asp) > 1e-4) {
        this.camera.cam.aspect = asp;
        this.camera.cam.updateProjectionMatrix();
      }
      this.renderer.render(this.cena, this.camera.cam);
    }
    if (this.toque) {
      const naCorrida = this.estado === 'corrida' && !!this.corrida && !this.duelo && this.corrida.fase !== 'fim';
      this.toque.mostrar(naCorrida);
      if (naCorrida) this.toque.estado(this.corrida!.jogador.adrenalina, this.corrida!.jogador.garrafas);
    }
    this.entrada.fimQuadro();
  }

  /** duelo: jogador 1 em cima, jogador 2 embaixo, cada um com sua camera */
  private renderDividido() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const r = this.renderer;
    r.setScissorTest(true);
    for (const [cam, y] of [[this.camera, h / 2], [this.camera2, 0]] as [CameraJogo, number][]) {
      r.setViewport(0, y, w, h / 2);
      r.setScissor(0, y, w, h / 2);
      cam.cam.aspect = w / (h / 2);
      cam.cam.updateProjectionMatrix();
      r.render(this.cena, cam.cam);
    }
    r.setScissorTest(false);
  }

  /** camera passeando pela pista atras dos menus */
  private voarMenu(dt: number) {
    if (!this.mundo) return;
    this.tempoMenu += dt;
    const pista = this.mundo.pista;
    const s = (this.tempoMenu * 14) % (pista.sChegada - 40) + 20;
    const p = pista.pontoEm(s, 0);
    const q = pista.pontoEm(s + 25, 0);
    const lado = Math.sin(this.tempoMenu * 0.15) * 9;
    const cam = this.camera.cam;
    const alvo = new THREE.Vector3(q.x, q.y + 1, q.z);
    const pos = new THREE.Vector3(p.x - Math.cos(p.rumo) * lado, p.y + 6, p.z + Math.sin(p.rumo) * lado);
    if (cam.position.distanceTo(pos) > 30) cam.position.copy(pos);
    cam.position.lerp(pos, 1 - Math.exp(-2 * dt));
    cam.lookAt(alvo);
    cam.fov = 60;
    cam.updateProjectionMatrix();
    this.mundo.cenario.atualizar(dt, cam.position, alvo);
  }

  /** ajuste suave e temporario so em queda severa (< 24 fps, preservando 30 fps do Modo Pouca Energia do iOS); nunca salva queda no save */
  private ajustarQualidade(dtReal: number) {
    const f = this.medidaFps;
    f.tempo += dtReal;
    f.quadros++;
    if (f.tempo < 5) return;
    const fps = f.quadros / f.tempo;
    f.tempo = 0;
    f.quadros = 0;
    if (fps < 24 && this.escalaDinamica > 0.78) {
      this.escalaDinamica = Math.max(0.75, +(this.escalaDinamica - 0.12).toFixed(2));
      this.sincronizarTela(true);
    } else if (fps >= 52 && this.escalaDinamica < 1) {
      this.escalaDinamica = Math.min(1, +(this.escalaDinamica + 0.12).toFixed(2));
      this.sincronizarTela(true);
    }
  }

  private atualizarCorrida(dt: number, dtReal: number) {
    const c = this.corrida!;
    const m = this.mundo!;
    if (c.fase === 'correndo') this.ajustarQualidade(dtReal);
    c.atualizar(dt, this.entrada);
    this.tratarEventos(c.eventos);
    c.eventos.length = 0;
    const j = c.jogador;
    if (c.fase === 'contagem' && c.tempo < -1.0) this.camera.abertura((c.tempo + 3.6) / 2.6, j, m.pista);
    else {
      // cruzou a chegada: a camera solta e gira em volta do piloto ate o resultado
      this.camera.modo = c.fase === 'fim' && !c.jogador2 && c.tempoFim > 0.6 ? 'orbita' : 'perseguir';
      this.camera.atualizar(dtReal, j, m.pista, j.turbo > 0);
    }
    if (c.fase === 'fim' && !c.jogador2 && c.posicaoDe(j) <= 3 && Math.random() < 0.5) {
      const a = Math.random() * Math.PI * 2;
      c.particulas.emitir(j.pos.x + Math.cos(a) * 3, j.pos.y + 4 + Math.random() * 3, j.pos.z + Math.sin(a) * 3, 0, 4, 0, 6, 'faisca');
    }
    const j2 = c.jogador2;
    if (j2) {
      if (c.fase === 'contagem' && c.tempo < -1.0) this.camera2.abertura((c.tempo + 3.6) / 2.6, j2, m.pista);
      else this.camera2.atualizar(dtReal, j2, m.pista, j2.turbo > 0);
      this.hud2.atualizar(dtReal, c, j2);
    }
    m.cenario.atualizar(dt, this.camera.cam.position, j.pos, j2 ? this.camera2.cam.position : undefined);
    this.hud.atualizar(dtReal, c, j);
    if (!j2) this.hud.atualizarDesafios(c, this.save.estrelas, (id) => chaveEstrela(c.pista.def.id, c.config.modo, id));
    this.dicaDeContexto(c);
    // torcida: perto dos saltos e da chegada
    const ob = m.pista.obstaculoEm(j.s);
    const torcida = (ob && ob.tipo !== 'pedras' && ob.tipo !== 'lombadas' ? 1 : 0) + (m.pista.sChegada - j.s < 60 ? 1 : 0);
    audio.continuo(dtReal, j.noChao ? j.v : j.vel.length(), j.noChao, this.entrada.comandos(false).pedalar, j.q.caminho < 0, torcida);
    audio.definirIntensidade(c.posicaoDe(j) <= 3 || j.turbo > 0 ? 1 : 0.3);
    if (c.fase === 'fim' && c.tempoFim > 3.2 && !this.resultadoMostrado) {
      this.resultadoMostrado = true;
      this.mostrarResultado();
    }
  }

  get duelo() {
    return !!this.corrida?.jogador2;
  }
  hudDe(p: { indice: number }) {
    return p.indice === 1 ? this.hud2 : this.hud;
  }
  camDe(p: { indice: number }) {
    return p.indice === 1 ? this.camera2 : this.camera;
  }
  hudsAtivos() {
    return this.duelo ? [this.hud, this.hud2] : [this.hud];
  }

  /** ensina na hora em que serve: antes do primeiro salto, da primeira vala, do atalho */
  private dicaDeContexto(c: Corrida) {
    const j = c.jogador;
    if (c.fase !== 'correndo' || j.estado !== 'correndo') return;
    const mostra = (id: string, html: string, seg = 6) => {
      if (this.dicas.has(id)) return;
      this.dicas.add(id);
      this.hud.mostrarAjuda(html, seg);
    };
    const ob = c.pista.caminhos[0].obstaculos.find((o) => o.s0 - j.s > 0 && o.s0 - j.s < 45);
    if (ob && (ob.tipo === 'kicker' || ob.tipo === 'mesa' || ob.tipo === 'drop'))
      mostra('salto', T('Salto à frente: no ar segure <b>J</b> <b>K</b> <b>L</b> <b>I</b> (combine) e <b>solte antes do chão</b> · <b>A</b>/<b>D</b> giram · <b>W</b>/<b>S</b> dão mortal', 'Salto! No ar segure a <b>cruz</b> e <b>solte antes do chão</b> · analógico gira/mortal'), 5);
    else if (ob && ob.tipo === 'vala') mostra('vala', T('VALA à frente: chegue rápido (<b>Shift</b> dá sprint) ou caia nela', 'VALA! Empurre o analógico <b>além do aro</b> (sprint) para passar'), 4.5);
    else if (ob && ob.tipo === 'pedras') mostra('pedras', T('Jardim de pedras: segure e solte <b>Espaço</b> para pular por cima', 'Pedras! Segure e solte <b>Pula</b> para passar por cima'), 4.5);
    for (let i = 1; i < c.pista.caminhos.length; i++) {
      const d = c.pista.caminhos[i].sEntra - j.s;
      if (d > 0 && d < 70) mostra('atalho', T('ATALHO à frente: trilha estreita, mais curta e com drop. Veja a placa amarela', 'ATALHO à frente! Veja a placa amarela e freie na entrada'), 4.5);
    }
    if (j.combo >= 1) mostra('combo', T('Combo aberto! Emende outro salto ou segure <b>L</b> para <b>empinar</b> e manter o combo vivo', 'Combo aberto! Segure <b>Can</b> no chão para <b>empinar</b> e manter vivo'), 5);
    if (j.adrenalina >= 33) mostra('turbo', T('Adrenalina carregada: <b>F</b> solta o turbo · com 2/3 o soco vira chute', '<b>Turbo</b> pronto! Com 2/3 o soco vira chute'), 4.5);
    if (j.garrafas > 0) mostra('garrafa', T('Garrafa na mão: <b>R</b> arremessa no rival da frente', 'Toque em <b>Garrafa</b> para jogar no rival'), 4);
  }

  private lento(escala: number, seg: number) {
    this.escalaTempo = escala;
    this.tempoLento = seg;
  }

  private tratarEventos(evs: Evento[]) {
    const c = this.corrida!;
    for (const e of evs) {
      // cada jogador do duelo tem seu HUD e sua camera
      const hp = 'piloto' in e ? this.hudDe(e.piloto) : this.hud;
      const cp = 'piloto' in e ? this.camDe(e.piloto) : this.camera;
      switch (e.tipo) {
        case 'item': {
          if (!e.piloto.ehJogador) break;
          if (e.item.startsWith('contagem')) {
            for (const h of this.hudsAtivos()) h.popGrande(e.item.slice(8), '#fff', 150);
            audio.bip();
          } else if (e.item === 'vai') {
            for (const h of this.hudsAtivos()) h.popGrande('VAI!', '#3dff8a', 170);
            audio.bip(true);
            audio.ligarMusica(true);
            for (const h of c.humanos) {
              if (h.largadaPerfeita) setTimeout(() => this.hudDe(h).popAviso('LARGADA PERFEITA', '#ffc21a', 40), 400);
            }
          } else if (e.item === 'folego') {
            hp.popAviso('FÔLEGO CHEIO', '#2fa8ff');
            audio.item(e.item);
          } else if (e.item === 'adrenalina') {
            hp.popAviso('+ ADRENALINA', '#ff3b1f');
            audio.item(e.item);
          } else if (e.item === 'saude') {
            hp.popAviso('+ SAÚDE', '#3dff8a');
            audio.item(e.item);
          } else if (e.item === 'garrafa') {
            hp.popAviso(e.piloto.indice === 1 ? 'GARRAFA: NUM , ARREMESSA' : T('GARRAFA: APERTE R PARA ARREMESSAR', 'GARRAFA: TOQUE EM GARRAFA'), '#ffc21a', 26);
            audio.item(e.item);
          }
          break;
        }
        case 'manobra':
          if (e.piloto.ehJogador) {
            hp.popManobra(e.nome, e.nome === 'VOO DO CONDOR' ? '#ffc21a' : '#fff', e.nome === 'VOO DO CONDOR' ? 64 : 40);
            audio.manobra(e.pontos / 300);
          }
          break;
        case 'pouso':
          if (e.piloto.ehJogador) {
            hp.popManobra(`+${formatarNumero(e.pontos)}${e.perfeito ? '  PERFEITO' : ''}`, '#ffc21a', 46);
            audio.pousoManobra(e.mult, e.perfeito);
          }
          break;
        case 'queda':
          if (e.piloto.ehJogador) {
            hp.popGrande('CAIU!', '#ff3b1f', 120);
            hp.popAviso(e.motivo, '#fff', 30);
            hp.piscarDano();
            cp.tremer(1.6);
            audio.queda();
            this.lento(0.45, 0.5);
          } else if (e.piloto.pos.distanceTo(c.jogador.pos) < 40) {
            audio.queda();
            hp.noticia(`<b>${e.piloto.def.nome}</b> caiu: ${e.motivo.toLowerCase()}`);
          }
          break;
        case 'soco':
          if (e.alvo.ehJogador) {
            const f = FALAS[e.autor.def.id]?.bate;
            if (f && Math.random() < 0.35) this.hudDe(e.alvo).noticia(`<b>${e.autor.def.nome}:</b> “${f[Math.floor(Math.random() * f.length)]}”`);
            this.hudDe(e.alvo).piscarDano();
            this.camDe(e.alvo).tremer(e.forte ? 1.2 : 0.7);
            audio.soco(e.forte);
          }
          if (e.autor.ehJogador) {
            audio.soco(e.forte);
            this.camDe(e.autor).tremer(0.35);
            this.hudDe(e.autor).popAviso(e.forte ? 'CHUTE!' : 'PANCADA!', '#ff3b1f', 34);
            this.lento(0.3, 0.08);
          }
          break;
        case 'derrubou':
          if (e.autor.ehJogador) {
            const h = this.hudDe(e.autor);
            h.popGrande('DERRUBOU!', '#ffc21a', 110);
            h.noticia(`Você derrubou <b>${e.alvo.def.nome}</b>`);
            const f = FALAS[e.alvo.def.id]?.cai;
            if (f) setTimeout(() => h.noticia(`<b>${e.alvo.def.nome}:</b> “${f[Math.floor(Math.random() * f.length)]}”`), 900);
            this.lento(0.3, 0.45);
          } else {
            for (const h of this.hudsAtivos()) h.noticia(`<b>${e.autor.def.nome}</b> derrubou <b>${e.alvo.def.nome}</b>`);
          }
          break;
        case 'turbo':
          if (e.piloto.ehJogador) {
            audio.turbo();
            hp.popAviso('TURBO DE ADRENALINA', '#ffc21a', 36);
          }
          break;
        case 'arremesso':
          if (e.piloto.ehJogador || e.piloto.pos.distanceTo(c.jogador.pos) < 25) audio.arremesso();
          break;
        case 'aterrissagem':
          if (e.piloto.ehJogador) {
            audio.pouso(e.impacto);
            cp.tremer(Math.min(1.2, e.impacto / 14));
          }
          break;
        case 'pulo':
          if (e.piloto.ehJogador) audio.pulo();
          break;
        case 'chegada':
          if (e.piloto.ehJogador) {
            const pos = c.posicaoDe(e.piloto);
            if (c.config.modo === 'relogio') {
              hp.popGrande(formatarTempo(e.piloto.tempoChegada), '#fff', 100);
              audio.vitoria();
            } else {
              hp.popGrande(pos === 1 ? 'VITÓRIA!' : ORD(pos), pos <= 3 ? '#ffc21a' : '#fff', 140);
              if (pos <= 3) audio.vitoria();
              else audio.vaia();
            }
            if (c.fase === 'fim') audio.ligarMusica(false);
          } else {
            hp.noticia(`<b>${e.piloto.def.nome}</b> cruzou a chegada`);
          }
          break;
        case 'combo_perdido':
          if (e.piloto.ehJogador) hp.popManobra('COMBO PERDIDO', '#ff3b1f', 32);
          break;
        case 'decolagem':
          break;
      }
    }
  }

  /** teste: n quadros de corrida com o teclado de verdade, sem desenhar */
  passos(n: number) {
    const c = this.corrida;
    if (!c || !this.mundo) return null;
    const log: string[] = [];
    for (let i = 0; i < n; i++) {
      this.entrada.quadro();
      c.atualizar(1 / 60, this.entrada);
      for (const e of c.eventos) if ('piloto' in e && e.piloto.ehJogador) log.push(e.tipo + ('nome' in e ? `:${e.nome}` : '') + ('item' in e ? `:${e.item}` : '') + ('motivo' in e ? `:${e.motivo}` : '') + ('pontos' in e ? `:${e.pontos}` : ''));
      for (const e of c.eventos) if (e.tipo === 'soco' && (e.autor.ehJogador || e.alvo.ehJogador)) log.push(`soco ${e.autor.def.nome}->${e.alvo.def.nome}`);
      this.tratarEventos(c.eventos);
      c.eventos.length = 0;
      this.entrada.fimQuadro();
    }
    const j = c.jogador;
    return { t: +c.tempo.toFixed(2), s: +j.s.toFixed(1), v: +j.v.toFixed(1), chao: j.noChao, est: j.estado, ar: +j.tempoAr.toFixed(2), giro: +j.giro.toFixed(2), mortal: +j.mortal.toFixed(2), pose: j.poseAtual, adr: Math.round(j.adrenalina), fol: Math.round(j.folego), pts: Math.round(j.pontosManobra), combo: j.combo, log };
  }

  /** teste: roda a corrida sem desenhar, com a IA pilotando o jogador */
  simular(seg: number, autopiloto = true) {
    const c = this.corrida;
    if (!c) return null;
    const ia = autopiloto ? new IA(c.jogador, 1, 99, c.pista) : null;
    const ia2 = autopiloto && c.jogador2 ? new IA(c.jogador2, 1, 98, c.pista) : null;
    const falsa = {
      comandos: (_ar: boolean, k = 0) => {
        const q = k === 1 ? ia2 : ia;
        return q ? { ...q.pensar(1 / 60, c.pista, c.jogador, c.pilotos) } : comandosVazios();
      },
    } as unknown as Entrada;
    const quedas: string[] = [];
    for (let t = 0; t < seg; t += 1 / 60) {
      c.atualizar(1 / 60, falsa);
      for (const e of c.eventos) if (e.tipo === 'queda') quedas.push(`${e.piloto.def.nome}@${Math.round(e.piloto.s)}: ${e.motivo} ${JSON.stringify(e.piloto.dbg)}`);
      c.eventos.length = 0;
      if (c.fase === 'fim' && c.tempoFim > 0.5) break;
    }
    return {
      tempo: c.tempo,
      fase: c.fase,
      quedas,
      pilotos: c.classificacao().map((p) => ({ v: +p.v.toFixed(1), chao: p.noChao, cam: p.q.caminho, dist: +p.q.dist.toFixed(1), y: +(p.pos.y - p.q.h).toFixed(2), n: p.def.nome, s: Math.round(p.s), est: p.estado, t: p.tempoChegada, man: Math.round(p.pontosManobra), d: p.derrubadas, q: p.quedas, ar: p.maiorAr.toFixed(2) })),
    };
  }

  // ---------------- corrida ----------------
  private bikeJogador(): DefBike {
    return BIKES.find((b) => b.id === this.save.bikeAtual) ?? BIKES[0];
  }
  private pilotoJogador(): DefPiloto {
    const d = PILOTOS.find((p) => p.id === this.save.pilotoAtual) ?? PILOTOS[0];
    return { ...d, nome: this.save.pilotoAtual === 'voce' ? this.save.nome || 'Você' : d.nome };
  }

  private montarRivais(ids: string[], nivel: number, semente: number) {
    const r = rng(semente);
    const maxBike = nivel < 0.85 ? 2 : nivel < 1 ? 3 : 5;
    return ids.map((id) => {
      const def = PILOTOS.find((p) => p.id === id)!;
      const bike = BIKES[Math.min(BIKES.length - 1, Math.floor(r() * maxBike))];
      const nivelMelhoria = Math.round((nivel - 0.75) * 6);
      const mel = { motor: nivelMelhoria, pneus: nivelMelhoria, suspensao: nivelMelhoria, luvas: Math.round(def.agressividade * 3) };
      return { def, bike, at: atributosDe(bike, mel) };
    });
  }

  private async iniciarCorrida(config: ConfigCorrida, pistaId: string) {
    this.menu.esconder();
    this.estado = 'carregando';
    const def = PISTAS.find((p) => p.id === pistaId)!;
    await this.carregarMundo(def);
    // cada bike tem seu modelo; so compila as que vao correr, e o motor guarda no cache
    const usadas = [config.jogador, config.jogador2, ...config.rivais].filter((x) => !!x).map((x) => x!.bike.id);
    for (const id of new Set(usadas)) {
      if (this.modelos.bikes[id] || !ESTILOS[id]) continue;
      this.mostrarCarregando('Montando as bikes', 0.96);
      await this.esperarQuadro();
      this.modelos.bikes[id] = await compilarModelo(dslBike(ESTILOS[id]), undefined, DETALHE_BIKE);
    }
    this.mostrarCarregando('Alinhando na largada', 0.97);
    await this.esperarQuadro();
    this.corrida?.destruir();
    this.corrida = new Corrida(this.mundo!.pista, this.mundo!.cenario, this.cena, config, this.modelos);
    this.ultimaConfig = { config, pista: pistaId };
    const fant = this.save.fantasmas[pistaId];
    if (config.modo === 'relogio' && fant) this.corrida.ligarFantasma(fant.pts, this.modelos);
    this.resultadoMostrado = false;
    this.camera.reiniciar();
    this.camera.modo = 'perseguir';
    // shaders das bikes e dos pilotos compilados ainda na tela de carregamento: deixados
    // para o primeiro quadro, travavam a contagem (no celular, um engasgo de segundos)
    try {
      await this.renderer.compileAsync(this.cena, this.camera.cam);
    } catch {
      this.renderer.compile(this.cena, this.camera.cam);
    }
    this.hud.prepararMapa(this.mundo!.pista);
    this.hud.mostrar(true);
    const dividido = !!config.jogador2;
    this.hud.raiz.classList.toggle('metade', dividido);
    this.hud.raiz.classList.toggle('cima', dividido);
    this.hud2.raiz.classList.add('metade', 'baixo');
    this.hud2.mostrar(dividido);
    if (dividido) {
      this.hud2.prepararMapa(this.mundo!.pista);
      this.camera2.reiniciar();
      this.camera2.modo = 'perseguir';
    }
    this.esconderCarregando();
    this.estado = 'corrida';
    this.relogio.getDelta();
    if (!this.save.pistasVistas.includes(pistaId)) this.save.pistasVistas.push(pistaId);
    salvar(this.save);
    this.hud.mostrarAjuda(
      T(
        'Segure <b>W</b> para pedalar na contagem: largada perfeita &nbsp;·&nbsp; <b>Espaço</b> pula &nbsp;·&nbsp; no ar <b>J K L I</b> fazem manobra &nbsp;·&nbsp; <b>Q</b>/<b>E</b> socam',
        'Analógico <b>↑</b> pedala · <b>Pula</b> salta · no ar use a <b>cruz</b>'
      ),
      ehToque ? 6 : 9
    );
  }

  private repetir() {
    if (!this.ultimaConfig) return;
    const { config, pista } = this.ultimaConfig;
    const nova = { ...config, jogador: { ...config.jogador, at: atributosDe(this.bikeJogador(), this.save.melhorias[this.bikeJogador().id] ?? {}) } };
    this.iniciarCorrida(nova, pista);
  }

  private pausar() {
    this.estado = 'pausa';
    audio.silenciarContinuo();
    audio.ligarMusica(false);
    this.menu.mostrar(
      `<div class="tela centro"><div class="centro-bloco">
        <div class="rotulo">Pausa</div><h1 class="titulo-jogo" style="font-size:96px">Respira</h1>
        <div class="pausa-corpo">
          <div class="cartao pausa-desafios"><div class="rotulo">Desafios</div>${this.corrida!.desafios.map((d) => `<div style="padding:3px 0">${this.save.estrelas.includes(chaveEstrela(this.corrida!.pista.def.id, this.corrida!.config.modo, d.id)) ? '<span class="estrelas">★</span>' : '<span class="estrelas"><span class="apagada">★</span></span>'} ${d.texto} <span style="color:var(--apagado)">(${d.progresso(this.corrida!)})</span></div>`).join('')}</div>
          <div class="menu">
            <button class="botao" data-acao="continuar">Continuar</button>
            <button class="botao" data-acao="reiniciar">Reiniciar corrida</button>
            <button class="botao" data-acao="controles">Ver controles</button>
            <button class="botao" data-acao="sair">Sair para o menu</button>
          </div>
        </div>
      </div></div>`,
      {
        continuar: () => this.continuar(),
        reiniciar: () => this.repetir(),
        controles: () => this.comoJogar(() => this.pausar()),
        sair: () => this.sairParaMenu(),
      },
      () => this.continuar()
    );
  }

  private continuar() {
    this.menu.esconder();
    this.estado = 'corrida';
    this.relogio.getDelta();
    if (this.corrida?.fase === 'correndo') audio.ligarMusica(true);
  }

  private sairParaMenu() {
    this.corrida?.destruir();
    this.corrida = null;
    this.hud.mostrar(false);
    this.hud2.mostrar(false);
    audio.silenciarContinuo();
    audio.ligarMusica(false);
    this.menuPrincipal();
  }

  // ---------------- resultado e premios ----------------
  private mostrarResultado() {
    const c = this.corrida!;
    const j = c.jogador;
    this.estado = 'resultado';
    this.hud.mostrar(false);
    this.hud2.mostrar(false);
    if (c.jogador2) {
      this.resultadoDuelo();
      return;
    }
    audio.silenciarContinuo();
    const res = c.resultados();
    const pos = res.findIndex((r) => r.piloto === j) + 1;
    const modo = c.config.modo;
    const nivel = c.config.nivel;
    const s = this.save;
    s.estatisticas.corridas++;
    if (pos === 1 && modo !== 'relogio') s.estatisticas.vitorias++;
    s.estatisticas.derrubadas += j.derrubadas;
    s.estatisticas.quedas += j.quedas;
    s.estatisticas.maiorCombo = Math.max(s.estatisticas.maiorCombo, j.melhorCombo);
    s.estatisticas.maiorAr = Math.max(s.estatisticas.maiorAr, j.maiorAr);

    const linhas: [string, number][] = [];
    if (modo !== 'relogio') linhas.push([`Chegada em ${ORD(pos)}`, Math.round(PREMIO_POSICAO[pos - 1] * (0.7 + nivel * 0.5))]);
    if (j.pontosManobra > 0) linhas.push([`Manobras (${formatarNumero(j.pontosManobra)} pts)`, Math.round(j.pontosManobra / 12)]);
    if (j.derrubadas > 0) linhas.push([`Derrubadas x${j.derrubadas}`, j.derrubadas * 120]);
    if (c.largadaPerfeita) linhas.push(['Largada perfeita', 100]);
    const rec = s.recordes[c.pista.def.id];
    const tempoJ = j.tempoChegada;
    let novoRecorde = false;
    if (!rec || tempoJ < rec.tempo) {
      novoRecorde = isFinite(tempoJ);
      if (novoRecorde) linhas.push(['Novo recorde da pista', 300]);
    }
    s.recordes[c.pista.def.id] = {
      tempo: Math.min(rec?.tempo ?? Infinity, tempoJ),
      pontos: Math.max(rec?.pontos ?? 0, j.pontosManobra),
    };

    // carreira: soma pontos de campeonato
    let extraCarreira = '';
    let fimTorneio = false;
    let torneio: Torneio | undefined;
    if (modo === 'carreira' && s.carreira) {
      torneio = TORNEIOS.find((t) => t.id === s.carreira!.torneio)!;
      res.forEach((r, i) => {
        s.carreira!.pontos[r.piloto.def.id] = (s.carreira!.pontos[r.piloto.def.id] ?? 0) + (PONTOS_POSICAO[i] ?? 0);
      });
      s.carreira.etapa++;
      if (s.carreira.etapa >= torneio.pistas.length) {
        fimTorneio = true;
        const tab = Object.entries(s.carreira.pontos).sort((a, b) => b[1] - a[1]);
        const posT = tab.findIndex(([id]) => id === j.def.id) + 1;
        const ant = s.torneios[torneio.id];
        s.torneios[torneio.id] = { melhor: Math.min(ant?.melhor ?? 99, posT), vencido: (ant?.vencido ?? false) || posT === 1 };
        if (posT <= 3) {
          const premio = Math.round(torneio.premio * (posT === 1 ? 1 : posT === 2 ? 0.55 : 0.3));
          linhas.push([`${torneio.nome}: ${ORD(posT)} no campeonato`, premio]);
          // libera pilotos para escolher e as pistas do proximo torneio
          const libera: Record<string, string[]> = { bronze: ['tico', 'ze'], prata: ['bia', 'caio'], ouro: ['nina'], lenda: ['neide'] };
          for (const id of libera[torneio.id] ?? []) if (!s.pilotosLiberados.includes(id)) s.pilotosLiberados.push(id);
          const prox = TORNEIOS.find((t) => t.requer === torneio!.id);
          if (prox) for (const p of prox.pistas) if (!s.pistasVistas.includes(p)) s.pistasVistas.push(p);
        }
        extraCarreira = `<div class="cartao" style="margin-top:16px"><div class="rotulo">Campeonato ${torneio.nome} encerrado</div>
          <table class="tabela">${tab.map(([id, pts], i) => `<tr class="${id === j.def.id ? 'voce' : ''}"><td>${i + 1}.</td><td>${id === j.def.id ? j.def.nome : PILOTOS.find((p) => p.id === id)?.nome}</td><td class="num">${pts} pts</td></tr>`).join('')}</table></div>`;
        s.carreira = null;
      } else {
        const tab = Object.entries(s.carreira.pontos).sort((a, b) => b[1] - a[1]);
        extraCarreira = `<div class="cartao" style="margin-top:16px"><div class="rotulo">Campeonato depois da etapa ${s.carreira.etapa} de ${torneio.pistas.length}</div>
          <table class="tabela">${tab.map(([id, pts], i) => `<tr class="${id === j.def.id ? 'voce' : ''}"><td>${i + 1}.</td><td>${id === j.def.id ? j.def.nome : PILOTOS.find((p) => p.id === id)?.nome}</td><td class="num">${pts} pts</td></tr>`).join('')}</table></div>`;
      }
    }
    // desafios: estrela nova paga bonus uma vez
    const desafiosHtml = c.desafios
      .map((d) => {
        const k = chaveEstrela(c.pista.def.id, modo, d.id);
        const ok = isFinite(tempoJ) && d.cumprido(c, pos);
        const tinha = s.estrelas.includes(k);
        if (ok && !tinha) {
          s.estrelas.push(k);
          linhas.push([`Desafio: ${d.texto}`, BONUS_ESTRELA]);
        }
        return `<div style="padding:4px 0"><span class="estrelas">${ok || tinha ? '★' : '<span class="apagada">★</span>'}</span> ${d.texto}${ok && !tinha ? ' <span class="selo ouro">Nova</span>' : ''}</div>`;
      })
      .join('');
    if (modo === 'relogio' && novoRecorde && c.gravacao.length > 20) {
      s.fantasmas[c.pista.def.id] = { tempo: tempoJ, pts: c.gravacao };
    }
    const total = linhas.reduce((a, l) => a + l[1], 0);
    s.dinheiro += total;
    salvar(s);

    const tabela = res
      .map((r, i) => `<tr class="${r.piloto.ehJogador ? 'voce' : ''}"><td>${i + 1}.</td><td>${r.piloto.def.nome}</td><td class="num">${r.estimado ? '~' : ''}${formatarTempo(r.tempo)}</td><td class="num">${formatarNumero(r.piloto.pontosManobra)}</td><td class="num">${r.piloto.derrubadas}</td></tr>`)
      .join('');
    const temProxima = modo === 'carreira' && !fimTorneio && s.carreira;
    this.menu.mostrar(
      `<div class="tela cheia" style="overflow:auto;justify-content:flex-start">
        <div class="resultado-topo">
          <div class="colocacao">${modo === 'relogio' ? formatarTempo(tempoJ) : ORD(pos)}</div>
          <div><div class="rotulo">${c.pista.def.nome}</div><div class="chamada" style="font-size:36px">${modo === 'relogio' ? (novoRecorde ? 'Novo recorde!' : `Recorde: ${formatarTempo(rec?.tempo ?? tempoJ)}`) : pos === 1 ? 'Rei da descida' : pos <= 3 ? 'No pódio' : 'Dá pra mais'}</div>
          <div style="color:var(--apagado);margin-top:4px">Tempo ${formatarTempo(tempoJ)} · maior combo ${formatarNumero(j.melhorCombo)} · maior voo ${j.maiorAr.toFixed(1).replace('.', ',')} s · quedas ${j.quedas}</div></div>
        </div>
        <div class="grade-2" style="margin-top:22px;align-items:start">
          <div class="cartao cartao-tabela">${modo === 'relogio' ? '<div class="rotulo">Sozinho contra o tempo</div>' : `<table class="tabela"><tr><th></th><th>Piloto</th><th>Tempo</th><th>Manobras</th><th>Derr.</th></tr>${tabela}</table>`}${extraCarreira}</div>
          <div><div class="cartao"><div class="rotulo" style="margin-bottom:8px">Prêmios</div><div class="premio">
            ${linhas.map(([n, v]) => `<span>${n}</span><span class="num">R$ ${formatarNumero(v)}</span>`).join('')}
            <span class="total">Total</span><span class="num total">R$ ${formatarNumero(total)}</span></div>
            <div style="margin-top:10px">Saldo: <span class="dinheiro">R$ ${formatarNumero(s.dinheiro)}</span></div></div>
          <div class="cartao" style="margin-top:12px"><div class="rotulo" style="margin-bottom:4px">Desafios</div>${desafiosHtml}</div>
          <div class="menu" style="margin-top:14px">
            ${temProxima ? '<button class="botao" data-acao="proxima">Próxima etapa</button>' : ''}
            ${modo !== 'carreira' ? '<button class="botao" data-acao="repetir">Correr de novo</button>' : ''}
            <button class="botao" data-acao="garagem">Ir à garagem</button>
            <button class="botao" data-acao="menu">Menu principal</button>
          </div></div>
        </div>
      </div>`,
      {
        proxima: () => this.correrEtapa(),
        repetir: () => this.repetir(),
        garagem: () => {
          this.sairParaMenu();
          this.garagem();
        },
        menu: () => this.sairParaMenu(),
      }
    );
  }

  private resultadoDuelo() {
    const c = this.corrida!;
    const res = c.resultados();
    const j1 = c.jogador;
    const j2 = c.jogador2!;
    const p1 = res.findIndex((r) => r.piloto === j1) + 1;
    const p2 = res.findIndex((r) => r.piloto === j2) + 1;
    const vencedor = p1 < p2 ? 'Jogador 1' : 'Jogador 2';
    audio.vitoria();
    const tabela = res
      .map((r, i) => `<tr class="${r.piloto.ehJogador ? 'voce' : ''}"><td>${i + 1}.</td><td>${r.piloto.def.nome}</td><td class="num">${r.estimado ? '~' : ''}${formatarTempo(r.tempo)}</td><td class="num">${formatarNumero(r.piloto.pontosManobra)}</td><td class="num">${r.piloto.derrubadas}</td></tr>`)
      .join('');
    const linha = (nome: string, p: typeof j1, pos: number) => `<div class="cartao"><div class="rotulo">${nome}</div><div class="chamada" style="font-size:44px;color:var(--amarelo)">${ORD(pos)}</div><div>Manobras ${formatarNumero(p.pontosManobra)} · derrubadas ${p.derrubadas} · quedas ${p.quedas} · maior voo ${p.maiorAr.toFixed(1).replace('.', ',')} s</div></div>`;
    this.menu.mostrar(
      `<div class="tela cheia" style="overflow:auto;justify-content:flex-start">
        <div class="rotulo">${c.pista.def.nome} · duelo</div><h1 class="titulo-jogo" style="font-size:84px">${vencedor} <span>venceu</span></h1>
        <div class="grade-2" style="margin-top:18px">${linha('Jogador 1', j1, p1)}${linha('Jogador 2', j2, p2)}</div>
        <div class="grade-2" style="margin-top:16px;align-items:start">
          <div class="cartao cartao-tabela"><table class="tabela"><tr><th></th><th>Piloto</th><th>Tempo</th><th>Manobras</th><th>Derr.</th></tr>${tabela}</table></div>
          <div class="menu" style="margin-top:0">
            <button class="botao" data-acao="repetir">Revanche</button>
            <button class="botao" data-acao="pistas">Outra pista</button>
            <button class="botao" data-acao="menu">Menu principal</button>
          </div>
        </div>
      </div>`,
      {
        repetir: () => this.repetir(),
        pistas: () => {
          this.sairParaMenu();
          this.escolherPista('duelo');
        },
        menu: () => this.sairParaMenu(),
      }
    );
  }

  // ---------------- telas ----------------
  private titulo() {
    this.estado = 'titulo';
    this.menu.mostrar(
      `<div class="tela centro" style="background:radial-gradient(ellipse at center, rgba(5,6,8,0.25), rgba(5,6,8,0.75))">
        <div class="centro-bloco">
          <div class="rotulo" style="font-size:14px;margin-bottom:14px">Downhill sem freio, sem regra e sem amigo</div>
          <h1 class="titulo-jogo">Descida<br><span>Bruta</span></h1>
          <div class="menu titulo-entrar">
            <button class="botao pisca" data-acao="entrar" style="justify-content:center">${T('Aperte Enter', 'Toque para começar')}</button>
          </div>
        </div>
        <div class="dica-teclas" style="left:0;right:0;text-align:center">${T('Teclado ou controle', 'Toque, teclado ou controle')} · modelos 3D gerados pelo Motor 3D Relacional</div>
      </div>`,
      {
        entrar: () => {
          this.telaCheia();
          this.menuPrincipal();
        },
      }
    );
  }

  /** celular: tela cheia e deitado; so funciona dentro de um toque, por isso mora no titulo */
  private telaCheia() {
    if (!ehToque) return;
    const doc = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void };
    try {
      const p = doc.requestFullscreen ? doc.requestFullscreen({ navigationUI: 'hide' }) : (doc.webkitRequestFullscreen?.(), null);
      Promise.resolve(p)
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape'))
        .catch(() => {});
    } catch {
      // iPhone nao tem tela cheia para pagina: fica o aviso de girar e o atalho na tela inicial
    }
  }

  private menuPrincipal(foco = 0) {
    this.estado = 'menu';
    const s = this.save;
    const carreiraTxt = s.carreira ? `Continuar: ${TORNEIOS.find((t) => t.id === s.carreira!.torneio)?.nome}, etapa ${s.carreira.etapa + 1}` : 'Campeonatos com prêmio em dinheiro';
    this.menu.mostrar(
      `<div class="tela">
        <div class="menu-topo">
          <div>
            <h1 class="titulo-jogo inline-mobile" style="font-size:96px">Descida<br><span>Bruta</span></h1>${LIVRE ? '<div class="selo ouro versao-livre">Tudo liberado</div>' : ''}
          </div>
          <div class="menu-status">
            <div><div class="rotulo">Saldo</div><div class="dinheiro">R$ ${formatarNumero(s.dinheiro)}</div></div>
            <div><div class="rotulo">Estrelas</div><div class="estrelas menu-estrelas">★ ${s.estrelas.length} / ${PISTAS.length * 6}</div></div>
          </div>
        </div>
        <div class="menu principal">
          <button class="botao" data-acao="carreira">Carreira <small>${carreiraTxt}</small></button>
          <button class="botao" data-acao="rapida">Corrida rápida <small>Uma descida contra cinco</small></button>
          <button class="botao" data-acao="relogio">Contra o relógio <small>Só você e o recorde</small></button>
          <button class="botao" data-acao="duelo">Duelo <small>${T('2 jogadores, tela dividida', '2 jogadores com teclado ou controles')}</small></button>
          <button class="botao" data-acao="garagem">Garagem <small>Bikes e melhorias</small></button>
          <button class="botao" data-acao="ajuda">Como jogar</button>
          <button class="botao" data-acao="recordes">Recordes</button>
          <button class="botao" data-acao="opcoes">Opções</button>
        </div>
        <div class="dica-teclas"><b>↑</b><b>↓</b> escolher &nbsp; <b>Enter</b> confirmar &nbsp; <b>Esc</b> voltar</div>
      </div>`,
      {
        carreira: () => this.carreira(),
        rapida: () => this.escolherPista('rapida'),
        relogio: () => this.escolherPista('relogio'),
        duelo: () => this.escolherPista('duelo'),
        recordes: () => this.recordes(),
        garagem: () => this.garagem(),
        ajuda: () => this.comoJogar(() => this.menuPrincipal(5)),
        opcoes: () => this.opcoes(),
      },
      () => this.titulo(),
      foco
    );
  }

  private carreira() {
    const s = this.save;
    if (s.carreira) {
      this.telaTorneio(TORNEIOS.find((t) => t.id === s.carreira!.torneio)!);
      return;
    }
    const itens = TORNEIOS.map((t) => {
      const liberado = LIVRE || !t.requer || s.torneios[t.requer]?.melhor <= 3;
      const st = s.torneios[t.id];
      const selo = st?.vencido ? '<span class="selo ouro">Campeão</span>' : st ? `<span class="selo">Melhor: ${ORD(st.melhor)}</span>` : '';
      return `<button class="botao" data-acao="t_${t.id}" ${liberado ? '' : 'disabled'}>${t.nome} ${selo}<small>${liberado ? `${t.pistas.length} etapas · prêmio R$ ${formatarNumero(t.premio)}` : `Pódio na ${TORNEIOS.find((x) => x.id === t.requer)?.nome} libera`}</small></button>`;
    }).join('');
    const acoes: Record<string, () => void> = {};
    for (const t of TORNEIOS) acoes[`t_${t.id}`] = () => this.telaTorneio(t);
    this.menu.mostrar(
      `<div class="tela"><div class="rotulo">Carreira</div><h1 class="titulo-jogo" style="font-size:80px">Campeonatos</h1>
      <div class="menu" style="width:100%;max-width:620px">${itens}</div>
      <div class="dica-teclas">Pódio no campeonato libera o próximo e novos pilotos · <b>Esc</b> voltar</div></div>`,
      acoes,
      () => this.menuPrincipal(0)
    );
  }

  private telaTorneio(t: Torneio) {
    const s = this.save;
    const emCurso = s.carreira?.torneio === t.id ? s.carreira : null;
    const etapas = t.pistas
      .map((id, i) => {
        const p = PISTAS.find((x) => x.id === id)!;
        const feito = emCurso ? i < emCurso.etapa : false;
        return `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--linha)"><span>${i + 1}. ${p.nome}</span><span class="selo ${feito ? 'verde' : ''}">${feito ? 'Feita' : '★'.repeat(p.dificuldade)}</span></div>`;
      })
      .join('');
    this.menu.mostrar(
      `<div class="tela"><div class="rotulo">Carreira</div><h1 class="titulo-jogo" style="font-size:80px">${t.nome}</h1>
      <div class="cartao" style="width:100%;max-width:520px;margin-top:18px">${etapas}<div style="margin-top:10px;color:var(--apagado)">Pontos por etapa: 10, 8, 6, 4, 2, 1. Prêmio ao campeão: R$ ${formatarNumero(t.premio)}</div></div>
      <div class="menu">
        <button class="botao" data-acao="correr">${emCurso ? `Correr etapa ${emCurso.etapa + 1}` : 'Começar campeonato'}</button>
        ${emCurso ? '<button class="botao" data-acao="abandonar">Abandonar campeonato</button>' : ''}
        <button class="botao" data-acao="garagem">Garagem</button>
      </div></div>`,
      {
        correr: () => {
          if (!emCurso) s.carreira = { torneio: t.id, etapa: 0, pontos: {} };
          salvar(s);
          this.correrEtapa();
        },
        abandonar: () => {
          s.carreira = null;
          salvar(s);
          this.carreira();
        },
        garagem: () => this.garagem(),
      },
      () => {
        if (s.carreira) this.menuPrincipal(0);
        else this.carreira();
      }
    );
  }

  private correrEtapa() {
    const s = this.save;
    if (!s.carreira) return;
    const t = TORNEIOS.find((x) => x.id === s.carreira!.torneio)!;
    const pistaId = t.pistas[s.carreira.etapa];
    const jog = this.pilotoJogador();
    const ids = t.rivais.filter((id) => id !== jog.id);
    while (ids.length < 5) {
      const extra = PILOTOS.find((p) => p.id !== 'voce' && p.id !== jog.id && !ids.includes(p.id));
      if (!extra) break;
      ids.push(extra.id);
    }
    const bike = this.bikeJogador();
    const config: ConfigCorrida = {
      modo: 'carreira',
      jogador: { def: jog, bike, at: atributosDe(bike, s.melhorias[bike.id] ?? {}) },
      rivais: this.montarRivais(ids.slice(0, 5), t.nivel, s.carreira.etapa * 13 + t.nivel * 100),
      nivel: t.nivel,
    };
    this.iniciarCorrida(config, pistaId);
  }

  private escolherPista(modo: 'rapida' | 'relogio' | 'duelo') {
    const s = this.save;
    const acoes: Record<string, () => void> = {};
    const itens = PISTAS.map((p) => {
      const liberada = s.pistasVistas.includes(p.id);
      const rec = s.recordes[p.id];
      acoes[`p_${p.id}`] = () => (modo === 'relogio' ? this.correrRelogio(p) : this.escolherDificuldade(p, modo === 'duelo'));
      const est = desafiosDa(p, modo === 'duelo' ? 'rapida' : modo).map((d) => (s.estrelas.includes(chaveEstrela(p.id, modo, d.id)) ? '★' : '<span class="apagada">★</span>')).join('');
      return `<button class="botao" data-acao="p_${p.id}" ${liberada ? '' : 'disabled'}>${p.nome} <span class="estrelas">${est}</span> <small>${liberada ? `${p.subtitulo} · ${'★'.repeat(p.dificuldade)}${rec && isFinite(rec.tempo) ? ` · recorde ${formatarTempo(rec.tempo)}` : ''}` : 'Avance na carreira para liberar'}</small></button>`;
    }).join('');
    this.menu.mostrar(
      `<div class="tela"><div class="rotulo">${modo === 'rapida' ? 'Corrida rápida' : modo === 'duelo' ? 'Duelo · J1: WASD, J K L I, Q E, Espaço · J2: setas, Num 4 5 6 8, Num 1 3, Num 0 (ou 2º controle)' : 'Contra o relógio'}</div><h1 class="titulo-jogo" style="font-size:80px">Escolha a serra</h1>
      <div class="menu" style="width:100%;max-width:720px">${itens}</div></div>`,
      acoes,
      () => this.menuPrincipal(modo === 'rapida' ? 1 : modo === 'duelo' ? 3 : 2)
    );
  }

  private escolherDificuldade(p: DefPista, duelo = false) {
    const nomes = ['Passeio', 'Competitivo', 'Brutal'];
    const niveis = [0.8, 0.98, 1.15];
    const acoes: Record<string, () => void> = {};
    nomes.forEach((n, i) => {
      acoes[`d${i}`] = () => {
        this.save.opcoes.dificuldade = i;
        salvar(this.save);
        const jog = this.pilotoJogador();
        const r = rng(Date.now() & 0xffff);
        const pool = PILOTOS.filter((x) => x.id !== 'voce' && x.id !== jog.id && (x.id !== 'neide' || i === 2));
        const ids = pool.sort(() => r() - 0.5).slice(0, duelo ? 4 : 5).map((x) => x.id);
        const bike = this.bikeJogador();
        const j2def: DefPiloto = { ...PILOTOS[0], id: 'jogador2', nome: 'Jogador 2', camisa: '#1F6FE6', calca: '#14213D', capacete: '#FFC21A' };
        this.iniciarCorrida(
          {
            modo: 'rapida',
            jogador: { def: duelo ? { ...jog, nome: 'Jogador 1' } : jog, bike, at: atributosDe(bike, this.save.melhorias[bike.id] ?? {}) },
            jogador2: duelo ? { def: j2def, bike: BIKES[0], at: atributosDe(BIKES[0], {}) } : undefined,
            rivais: this.montarRivais(ids, niveis[i], Date.now() & 0xffff),
            nivel: niveis[i],
          },
          p.id
        );
      };
    });
    this.menu.mostrar(
      `<div class="tela"><div class="rotulo">${p.nome}</div><h1 class="titulo-jogo" style="font-size:80px">Quão bruta?</h1>
      <div class="menu">
        <button class="botao" data-acao="d0">Passeio <small>Rivais tranquilos</small></button>
        <button class="botao" data-acao="d1">Competitivo <small>Briga de verdade</small></button>
        <button class="botao" data-acao="d2">Brutal <small>A Vó Neide aparece</small></button>
      </div></div>`,
      acoes,
      () => this.escolherPista(duelo ? 'duelo' : 'rapida'),
      this.save.opcoes.dificuldade
    );
  }

  private correrRelogio(p: DefPista) {
    const bike = this.bikeJogador();
    this.iniciarCorrida(
      { modo: 'relogio', jogador: { def: this.pilotoJogador(), bike, at: atributosDe(bike, this.save.melhorias[bike.id] ?? {}) }, rivais: [], nivel: 1 },
      p.id
    );
  }

  private garagem(foco = 0) {
    this.estado = 'menu';
    const s = this.save;
    const bike = this.bikeJogador();
    const mel = s.melhorias[bike.id] ?? {};
    const atr = (nome: string, v: number) => `<div class="barra-atr"><span>${nome}</span><div class="trilho"><div class="cheio" style="width:${v * 10}%"></div></div></div>`;
    const acoes: Record<string, () => void> = {};
    const bikesHtml = BIKES.map((b) => {
      const liberadaPorEstrela = b.estrelas !== undefined && s.estrelas.length >= b.estrelas;
      if (liberadaPorEstrela && !s.bikes.includes(b.id)) s.bikes.push(b.id);
      const tem = s.bikes.includes(b.id);
      const atual = b.id === s.bikeAtual;
      acoes[`b_${b.id}`] = () => {
        if (tem) s.bikeAtual = b.id;
        else if (b.estrelas !== undefined) {
          audio.vaia();
          return;
        }
        else if (s.dinheiro >= b.preco) {
          s.dinheiro -= b.preco;
          s.bikes.push(b.id);
          s.bikeAtual = b.id;
          audio.vitoria();
        } else {
          audio.vaia();
          return;
        }
        salvar(s);
        this.garagem(BIKES.indexOf(b));
      };
      const legenda = atual ? 'Em uso' : tem ? 'Usar' : b.estrelas !== undefined ? `Libera com ${b.estrelas} ★ (você tem ${s.estrelas.length})` : `Comprar por R$ ${formatarNumero(b.preco)}`;
      return `<button class="botao" data-acao="b_${b.id}" ${!tem && (s.dinheiro < b.preco || b.estrelas !== undefined) ? 'disabled' : ''}><span style="color:${b.cor}">■</span> ${b.nome} <small>${legenda}</small></button>`;
    }).join('');
    const melHtml = MELHORIAS.map((m, i) => {
      const nivel = mel[m.id] ?? 0;
      const preco = PRECO_MELHORIA[nivel];
      acoes[`m_${m.id}`] = () => {
        if (preco === undefined || s.dinheiro < preco) {
          audio.vaia();
          return;
        }
        s.dinheiro -= preco;
        s.melhorias[bike.id] = { ...mel, [m.id]: nivel + 1 };
        salvar(s);
        audio.item('folego');
        this.garagem(BIKES.length + i);
      };
      return `<button class="botao" data-acao="m_${m.id}" ${preco === undefined || s.dinheiro < preco ? 'disabled' : ''}>${m.nome} ${'●'.repeat(nivel)}${'○'.repeat(3 - nivel)} <small>${preco === undefined ? 'No máximo' : `${m.efeito} · R$ ${formatarNumero(preco)}`}</small></button>`;
    }).join('');
    const pilotos = PILOTOS.filter((p) => s.pilotosLiberados.includes(p.id));
    const jog = this.pilotoJogador();
    acoes.piloto = () => {
      const i = pilotos.findIndex((p) => p.id === s.pilotoAtual);
      s.pilotoAtual = pilotos[(i + 1) % pilotos.length].id;
      salvar(s);
      this.garagem(BIKES.length + MELHORIAS.length);
    };
    acoes.pilotoAnt = () => {
      const i = pilotos.findIndex((p) => p.id === s.pilotoAtual);
      s.pilotoAtual = pilotos[(i - 1 + pilotos.length) % pilotos.length].id;
      salvar(s);
      this.garagem(BIKES.length + MELHORIAS.length);
    };
    this.menu.mostrar(
      `<div class="tela" style="justify-content:flex-start;overflow:auto">
        <div class="garagem-topo">
          <div><div class="rotulo">Garagem</div><h1 class="titulo-jogo" style="font-size:72px">${bike.nome}</h1><div style="color:var(--apagado)">${bike.descricao}</div></div>
          <div style="text-align:right"><div class="rotulo">Saldo</div><div class="dinheiro">R$ ${formatarNumero(s.dinheiro)}</div></div>
        </div>
        <div class="garagem-grade">
          <div><div class="rotulo">Bikes</div><div class="menu" style="margin-top:6px;width:auto">${bikesHtml}</div></div>
          <div><div class="rotulo">Melhorias desta bike</div><div class="menu" style="margin-top:6px;width:auto">${melHtml}
            <button class="botao" data-acao="piloto" data-esq="pilotoAnt" data-dir="piloto">Piloto: ${jog.nome} <small><span class="ajuste-btn" data-lado="esq">◀</span> trocar (${pilotos.length}) <span class="ajuste-btn" data-lado="dir">▶</span></small></button></div></div>
          <div class="cartao">${atr('Velocidade', bike.velocidade + (mel.motor ?? 0) * 0.4)}${atr('Aceleração', bike.aceleracao + (mel.motor ?? 0) * 0.6)}${atr('Controle', bike.controle + (mel.pneus ?? 0) * 0.6)}${atr('Suspensão', bike.suspensao + (mel.suspensao ?? 0) * 0.6)}${atr('Força', bike.forca + (mel.luvas ?? 0) * 0.8)}
            <div style="margin-top:12px;color:var(--apagado);font-size:14px">Dinheiro vem de chegar bem, de manobra encadeada e de derrubar rival. Recorde de pista paga bônus.</div></div>
        </div>
        <div class="dica-teclas"><b>Esc</b> voltar</div>
      </div>`,
      acoes,
      () => this.menuPrincipal(4),
      foco
    );
  }

  private comoJogar(voltar: () => void) {
    const blocoTeclado = `<div class="controles">
            <div class="sec rotulo">No chão</div>
            <span>Pedalar / frear</span><span></span><span><kbd>W</kbd> <kbd>S</kbd> · RT LT</span>
            <span>Virar</span><span></span><span><kbd>A</kbd> <kbd>D</kbd> · analógico</span>
            <span>Sprint (gasta fôlego)</span><span></span><span><kbd>Shift</kbd> · RB</span>
            <span>Derrapar</span><span></span><span><kbd>S</kbd> + virar</span>
            <span>Pular (segure para mais alto)</span><span></span><span><kbd>Espaço</kbd> · A</span>
            <span>Socar esquerda / direita</span><span></span><span><kbd>Q</kbd> <kbd>E</kbd> · X B</span>
            <span>Turbo de adrenalina</span><span></span><span><kbd>F</kbd> · Y</span>
            <span>Arremessar garrafa</span><span></span><span><kbd>R</kbd> · LB</span>
            <div class="sec rotulo">No ar</div>
            <span>Manobras (combine os quatro)</span><span></span><span><kbd>J</kbd> <kbd>K</kbd> <kbd>L</kbd> <kbd>I</kbd> · LB LT RB RT</span>
            <span>Giro 360</span><span></span><span><kbd>A</kbd> <kbd>D</kbd></span>
            <span>Mortal</span><span></span><span><kbd>W</kbd> <kbd>S</kbd></span>
            <span>Empinar no chão (equilibre com W S)</span><span></span><span><kbd>L</kbd> · L3</span>
            <span>Voo do Condor (adrenalina cheia)</span><span></span><span><kbd>J</kbd>+<kbd>K</kbd>+<kbd>L</kbd>+<kbd>I</kbd></span>
            <span>Pausa</span><span></span><span><kbd>Esc</kbd> · Start</span>
            <div class="sec rotulo">Duelo: jogador 2</div>
            <span>Pedalar, frear, virar</span><span></span><span><kbd>↑</kbd> <kbd>↓</kbd> <kbd>←</kbd> <kbd>→</kbd> · 2º controle</span>
            <span>Pular · sprint</span><span></span><span><kbd>Num 0</kbd> · <kbd>Shift dir.</kbd></span>
            <span>Socos · turbo · garrafa</span><span></span><span><kbd>Num 1</kbd> <kbd>Num 3</kbd> · <kbd>Num Enter</kbd> · <kbd>Num ,</kbd></span>
            <span>Manobras · empinar</span><span></span><span><kbd>Num 4</kbd> <kbd>5</kbd> <kbd>6</kbd> <kbd>8</kbd> · <kbd>Num 6</kbd></span>
          </div>`;
    this.menu.mostrar(
      `<div class="tela cheia" style="overflow:auto;justify-content:flex-start">
        <div class="rotulo">Como jogar</div><h1 class="titulo-jogo" style="font-size:72px">Desce, voa, bate</h1>
        <div class="grade-2" style="margin-top:16px;width:100%;max-width:1100px;align-items:start">
          ${ehToque ? `<div class="cartao"><div class="controles">
            <div class="sec rotulo">No celular, deitado</div>
            <span>Pedalar · frear · virar</span><span></span><span>analógico na metade esquerda</span>
            <span>Sprint (gasta fôlego)</span><span></span><span>empurre para cima além do aro</span>
            <span>Pular (segure p/ mais alto)</span><span></span><span><kbd>Pula</kbd> no canto direito</span>
            <span>Socar esq. / dir.</span><span></span><span><kbd>Soco esq.</kbd> <kbd>Soco dir.</kbd></span>
            <span>Turbo · garrafa</span><span></span><span><kbd>Turbo</kbd> <kbd>Garrafa</kbd> (acendem quando prontos)</span>
            <div class="sec rotulo">No ar e manobras</div>
            <span>Manobras</span><span></span><span>cruz (Mão, Pé, Can, Nac): diagonais combinam duas; miolo faz todas</span>
            <span>Giro 360 · mortal</span><span></span><span>analógico pros lados · cima/baixo</span>
            <span>Empinar no chão</span><span></span><span><kbd>Can</kbd> + equilíbrio no analógico</span>
            <span>Voo do Condor</span><span></span><span>miolo ★ da cruz com adrenalina cheia</span>
            <span>Pausa</span><span></span><span><kbd>❚❚</kbd> ao lado do mapa</span>
          </div></div>` : `<div class="cartao">${blocoTeclado}</div>`}
          <div class="cartao texto-ajuda">
            <div class="rotulo" style="margin-bottom:6px">O que importa</div>
            <p>Segure o botão da manobra para somar pontos e <b>solte antes de tocar o chão</b>, senão você cai. Pouse com a bike reta e com a frente acompanhando a rampa.</p>
            <p>Manobras em sequência, pousando a menos de 3 segundos uma da outra, viram <b>combo</b>: o multiplicador sobe a cada pouso. Repetir a mesma manobra vale menos. <b>Empinar</b> no chão segura o combo vivo entre um salto e outro, se você não perder o equilíbrio.</p>
            <p>Manobra, soco que acerta e derrubada enchem a <b>adrenalina</b>. Cada terço vale um turbo. Com dois terços, o soco vira chute. Cheia, solta o Voo do Condor.</p>
            <p>A fita marca a pista, mas não segura ninguém: dá para descer pelo mato, mais curto e cheio de árvore. As trilhas amarelas no mapa são <b>atalhos</b>, de três tipos, com placa na entrada: <b>Trilha</b> (estreita, com drop), <b>Saltos</b> (dois kickers) e <b>Pedreira</b> (pedras e drop). Freie antes da entrada: ela é fechada.</p>
            <p>A bike sente o terreno: no trecho íngreme ela embala sozinha, no plano perde velocidade. A <b>berma</b> inclinada da curva segura a bike e deixa passar mais rápido. Pouso limpo numa descida devolve embalo.</p>
            <p>Comece a pedalar no último meio segundo da contagem para a <b>largada perfeita</b>.</p>
          </div>
        </div>
        ${ehToque ? `<details class="cartao" style="margin-top:12px;width:100%;max-width:1100px"><summary class="rotulo" style="cursor:pointer">Controles de teclado e gamepad</summary><div style="margin-top:10px">${blocoTeclado}</div></details>` : ''}
        <div class="menu"><button class="botao" data-acao="voltar">Voltar</button></div>
      </div>`,
      { voltar },
      voltar
    );
  }

  private opcoes(foco = 0) {
    const s = this.save;
    const o = s.opcoes;
    const ajusta = (campo: 'musica' | 'efeitos', d: number) => () => {
      o[campo] = Math.round(Math.min(1, Math.max(0, o[campo] + d)) * 10) / 10;
      audio.ajustarVolumes(o.musica, o.efeitos);
      salvar(s);
      this.opcoes(campo === 'musica' ? 0 : 1);
    };
    this.menu.mostrar(
      `<div class="tela"><div class="rotulo">Opções</div><h1 class="titulo-jogo" style="font-size:80px">Ajustes</h1>
      <div class="menu" style="width:100%;max-width:560px">
        <button class="botao" data-acao="mMais" data-esq="mMenos" data-dir="mMais">Música <small><span class="ajuste-btn" data-lado="esq">◀</span> ${Math.round(o.musica * 100)}% <span class="ajuste-btn" data-lado="dir">▶</span></small></button>
        <button class="botao" data-acao="eMais" data-esq="eMenos" data-dir="eMais">Efeitos <small><span class="ajuste-btn" data-lado="esq">◀</span> ${Math.round(o.efeitos * 100)}% <span class="ajuste-btn" data-lado="dir">▶</span></small></button>
        <button class="botao" data-acao="sombras">Sombras <small>${o.sombras ? 'Ligadas' : 'Desligadas (mais rápido)'}</small></button>
        <button class="botao" data-acao="resolucao">Resolução <small>${o.resolucao >= 0.95 ? 'Alta (nativa)' : o.resolucao >= 0.78 ? 'Média (80%)' : 'Desempenho (65%)'}</small></button>
        <button class="botao" data-acao="nome">Nome do piloto <small>${s.nome}</small></button>
        <button class="botao" data-acao="versao">Versão <small>${LIVRE ? 'Tudo liberado' : 'Normal, a carreira libera'}</small></button>
        <button class="botao" data-acao="apagar">Apagar progresso</button>
      </div></div>`,
      {
        mMais: ajusta('musica', 0.1),
        mMenos: ajusta('musica', -0.1),
        eMais: ajusta('efeitos', 0.1),
        eMenos: ajusta('efeitos', -0.1),
        sombras: () => {
          o.sombras = !o.sombras;
          this.renderer.shadowMap.enabled = o.sombras;
          this.cena.traverse((m) => {
            const mat = (m as THREE.Mesh).material as THREE.Material | undefined;
            if (mat) mat.needsUpdate = true;
          });
          salvar(s);
          this.opcoes(2);
        },
        resolucao: () => {
          o.resolucao = o.resolucao >= 0.95 ? 0.8 : o.resolucao >= 0.78 ? 0.65 : 1;
          this.escalaDinamica = 1;
          this.sincronizarTela(true);
          salvar(s);
          this.opcoes(3);
        },
        nome: () => {
          const n = window.prompt('Nome do piloto', s.nome);
          if (n && n.trim()) s.nome = n.trim().slice(0, 18);
          salvar(s);
          this.opcoes(4);
        },
        versao: () => {
          const msg = LIVRE
            ? 'Voltar para a versão normal? Ela tem o progresso dela, separado deste.'
            : 'Ir para a versão com tudo liberado? Ela usa outro progresso; o desta versão fica guardado.';
          if (window.confirm(msg)) trocarVersao(!LIVRE);
        },
        apagar: () => {
          if (!window.confirm('Apagar dinheiro, bikes e carreira?')) return;
          this.save = saveNovo();
          salvar(this.save);
          this.opcoes(6);
        },
      },
      () => this.menuPrincipal(7),
      foco
    );
  }

  private recordes() {
    const s = this.save;
    const e = s.estatisticas;
    const linhas = PISTAS.map((p) => {
      const r = s.recordes[p.id];
      const est = ['rapida', 'relogio'].map((m) => desafiosDa(p, m as 'rapida').map((d) => (s.estrelas.includes(chaveEstrela(p.id, m, d.id)) ? '★' : '<span class="apagada">★</span>')).join('')).join(' ');
      return `<tr><td>${p.nome}</td><td class="num">${r && isFinite(r.tempo) ? formatarTempo(r.tempo) : '—'}</td><td class="num">${r ? formatarNumero(r.pontos) : '—'}</td><td><span class="estrelas">${est}</span></td></tr>`;
    }).join('');
    this.menu.mostrar(
      `<div class="tela cheia" style="overflow:auto;justify-content:flex-start">
        <div class="rotulo">Recordes</div><h1 class="titulo-jogo" style="font-size:72px">Sua serra</h1>
        <div class="grade-2" style="margin-top:16px;width:100%;max-width:1100px;align-items:start">
          <div class="cartao cartao-tabela"><table class="tabela"><tr><th>Pista</th><th>Melhor tempo</th><th>Manobras</th><th>Estrelas (corrida · relógio)</th></tr>${linhas}</table></div>
          <div class="cartao"><div class="premio">
            <span>Corridas</span><span class="num">${e.corridas}</span>
            <span>Vitórias</span><span class="num">${e.vitorias}</span>
            <span>Rivais derrubados</span><span class="num">${e.derrubadas}</span>
            <span>Quedas</span><span class="num">${e.quedas}</span>
            <span>Maior combo</span><span class="num">${formatarNumero(e.maiorCombo)}</span>
            <span>Maior voo</span><span class="num">${e.maiorAr.toFixed(1).replace('.', ',')} s</span>
            <span>Estrelas</span><span class="num">${s.estrelas.length} / ${PISTAS.length * 6}</span>
            <span>Campeonatos vencidos</span><span class="num">${Object.values(s.torneios).filter((t) => t.vencido).length} / ${TORNEIOS.length}</span>
          </div></div>
        </div>
        <div class="menu"><button class="botao" data-acao="voltar">Voltar</button></div>
      </div>`,
      { voltar: () => this.menuPrincipal(6) },
      () => this.menuPrincipal(6)
    );
  }
}

new Jogo();
