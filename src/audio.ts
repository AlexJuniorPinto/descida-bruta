/**
 * Som todo sintetizado: nenhum arquivo de audio para licenciar ou baixar. O que mais
 * vende velocidade e o vento subindo com o quadrado da velocidade e o "trrrr" da roda
 * livre quando para de pedalar.
 */
export class Audio {
  ctx: AudioContext | null = null;
  private mestre!: GainNode;
  private efeitos!: GainNode;
  private musicaGanho!: GainNode;
  private ruido!: AudioBuffer;
  private vento!: { g: GainNode; f: BiquadFilterNode };
  private cascalho!: { g: GainNode; f: BiquadFilterNode };
  private torcida!: { g: GainNode };
  private proximaCatraca = 0;
  volMusica = 0.55;
  volEfeitos = 0.9;
  private musicaLigada = false;
  private passoMusica = 0;
  private tempoMusica = 0;
  private intensidade = 0;

  iniciar() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.mestre = ctx.createGain();
    this.mestre.gain.value = 0.8;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.mestre.connect(comp).connect(ctx.destination);
    this.efeitos = ctx.createGain();
    this.efeitos.gain.value = this.volEfeitos;
    this.efeitos.connect(this.mestre);
    this.musicaGanho = ctx.createGain();
    this.musicaGanho.gain.value = this.volMusica * 0.5;
    this.musicaGanho.connect(this.mestre);
    // ruido branco de 2 s reaproveitado por tudo
    const n = ctx.sampleRate * 2;
    this.ruido = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = this.ruido.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.vento = this.laco('bandpass', 600, 0.6);
    this.cascalho = this.laco('lowpass', 900, 1);
    const t = this.laco('bandpass', 1400, 0.4);
    this.torcida = { g: t.g };
  }

  private laco(tipo: BiquadFilterType, freq: number, q: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.ruido;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = tipo;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(this.efeitos);
    src.start();
    return { g, f };
  }

  ajustarVolumes(musica: number, efeitos: number) {
    this.volMusica = musica;
    this.volEfeitos = efeitos;
    if (!this.ctx) return;
    this.efeitos.gain.value = efeitos;
    this.musicaGanho.gain.value = musica * 0.5;
  }

  /** chamado todo quadro com o estado do jogador */
  continuo(dt: number, vel: number, noChao: boolean, pedalando: boolean, foraDaPista: boolean, torcida: number) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const v = Math.min(vel / 25, 1.4);
    this.vento.g.gain.setTargetAtTime(0.03 + v * v * 0.22, t, 0.1);
    this.vento.f.frequency.setTargetAtTime(300 + v * 1300, t, 0.1);
    this.cascalho.g.gain.setTargetAtTime(noChao ? Math.min(0.32, v * (foraDaPista ? 0.5 : 0.22)) : 0, t, 0.05);
    this.cascalho.f.frequency.setTargetAtTime(foraDaPista ? 500 : 1100 + v * 900, t, 0.1);
    this.torcida.g.gain.setTargetAtTime(torcida * 0.12, t, 0.3);
    // catraca da roda livre: cliques cada vez mais rapidos com a velocidade
    if (!pedalando && vel > 1.5) {
      this.proximaCatraca -= dt;
      if (this.proximaCatraca <= 0) {
        this.proximaCatraca = 1 / (10 + vel * 6);
        this.clique(2600 + Math.random() * 400, 0.018, 0.035);
      }
    }
    this.atualizarMusica();
  }

  silenciarContinuo() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.vento.g.gain.setTargetAtTime(0, t, 0.1);
    this.cascalho.g.gain.setTargetAtTime(0, t, 0.05);
    this.torcida.g.gain.setTargetAtTime(0, t, 0.2);
  }

  private clique(freq: number, dur: number, vol: number) {
    const ctx = this.ctx!;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.efeitos);
    o.start(t);
    o.stop(t + dur + 0.01);
  }

  private estouro(dur: number, vol: number, freq: number, tipo: BiquadFilterType = 'lowpass', destino?: AudioNode, quando = 0) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + quando;
    const src = ctx.createBufferSource();
    src.buffer = this.ruido;
    const f = ctx.createBiquadFilter();
    f.type = tipo;
    f.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(destino ?? this.efeitos);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.02);
  }

  private tom(freq: number, dur: number, vol: number, tipo: OscillatorType = 'sine', paraFreq?: number, quando = 0, destino?: AudioNode) {
    const ctx = this.ctx!;
    const t = ctx.currentTime + quando;
    const o = ctx.createOscillator();
    o.type = tipo;
    o.frequency.setValueAtTime(freq, t);
    if (paraFreq) o.frequency.exponentialRampToValueAtTime(paraFreq, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(destino ?? this.efeitos);
    o.start(t);
    o.stop(t + dur + 0.02);
  }

  // ---- efeitos ----
  pouso(impacto: number) {
    if (!this.ctx) return;
    const v = Math.min(1, impacto / 12);
    this.tom(120, 0.25, 0.25 + v * 0.4, 'sine', 45);
    this.estouro(0.18 + v * 0.2, 0.2 + v * 0.3, 900);
  }
  soco(forte: boolean) {
    if (!this.ctx) return;
    this.tom(forte ? 160 : 220, 0.12, 0.5, 'triangle', 60);
    this.estouro(0.09, 0.5, forte ? 1800 : 2600, 'bandpass');
  }
  queda() {
    if (!this.ctx) return;
    this.tom(90, 0.5, 0.6, 'sine', 35);
    this.estouro(0.6, 0.5, 700);
    this.estouro(0.25, 0.4, 3000, 'highpass', undefined, 0.08);
    this.clique(1800, 0.05, 0.2);
  }
  pulo() {
    if (!this.ctx) return;
    this.estouro(0.08, 0.15, 500);
  }
  manobra(nivel: number) {
    if (!this.ctx) return;
    this.tom(520 + nivel * 60, 0.12, 0.12, 'triangle', 780 + nivel * 80);
  }
  /** acorde que sobe de tom a cada pouso encadeado: o som do combo */
  pousoManobra(mult: number, perfeito: boolean) {
    if (!this.ctx) return;
    const base = 392 * Math.pow(2, Math.min(mult - 1, 8) / 12);
    [1, 1.25, 1.5].forEach((r, i) => this.tom(base * r, 0.35, 0.12, 'triangle', undefined, i * 0.06));
    if (perfeito) this.tom(base * 2, 0.5, 0.1, 'sine', undefined, 0.2);
  }
  item(tipo: string) {
    if (!this.ctx) return;
    const notas = tipo === 'saude' ? [523, 659, 784] : tipo === 'adrenalina' ? [440, 554, 659, 880] : tipo === 'garrafa' ? [330, 440] : [587, 740, 880];
    notas.forEach((f, i) => this.tom(f, 0.15, 0.13, 'square', undefined, i * 0.05));
  }
  turbo() {
    if (!this.ctx) return;
    this.estouro(1.2, 0.35, 400, 'bandpass');
    this.tom(80, 1.0, 0.25, 'sawtooth', 300);
  }
  arremesso() {
    if (!this.ctx) return;
    this.estouro(0.2, 0.2, 1200, 'bandpass');
  }
  bip(final = false) {
    if (!this.ctx) return;
    this.tom(final ? 880 : 440, final ? 0.6 : 0.25, 0.25, 'square');
  }
  menu() {
    if (!this.ctx) return;
    this.tom(660, 0.05, 0.08, 'square');
  }
  confirmar() {
    if (!this.ctx) return;
    this.tom(523, 0.08, 0.1, 'square');
    this.tom(784, 0.12, 0.1, 'square', undefined, 0.06);
  }
  vaia() {
    if (!this.ctx) return;
    this.tom(300, 0.6, 0.12, 'sawtooth', 120);
  }
  vitoria() {
    if (!this.ctx) return;
    [523, 659, 784, 1046].forEach((f, i) => this.tom(f, 0.4, 0.15, 'square', undefined, i * 0.12));
    this.estouro(2, 0.25, 1500, 'bandpass', undefined, 0.2);
  }

  // ---- musica: rock de garagem em 150 bpm, montado na hora ----
  ligarMusica(on: boolean) {
    this.musicaLigada = on;
    if (on && this.ctx) this.tempoMusica = this.ctx.currentTime + 0.1;
  }
  definirIntensidade(v: number) {
    this.intensidade = v;
  }

  private atualizarMusica() {
    if (!this.ctx || !this.musicaLigada) return;
    const ctx = this.ctx;
    const semi = 60 / 150 / 4; // semicolcheia
    // escalona um pouco a frente do relogio, sem acumular atraso
    while (this.tempoMusica < ctx.currentTime + 0.15) {
      const t = this.tempoMusica - ctx.currentTime;
      const p = this.passoMusica % 16;
      const compasso = Math.floor(this.passoMusica / 16) % 8;
      const forte = this.intensidade > 0.5;
      // bumbo e caixa
      if (p === 0 || p === 8 || (forte && (p === 10 || p === 3))) this.tom(110, 0.18, 0.55, 'sine', 40, t, this.musicaGanho);
      if (p === 4 || p === 12) this.estouro(0.16, 0.32, 2200, 'bandpass', this.musicaGanho, t);
      if (p % 2 === 0 || forte) this.estouro(0.03, p % 4 === 2 ? 0.1 : 0.05, 8000, 'highpass', this.musicaGanho, t);
      // baixo: progressao I - bVII - bVI - bVII em mi
      const raizes = [41.2, 36.7, 32.7, 36.7, 41.2, 36.7, 49, 46.25];
      const r = raizes[compasso];
      if (p % 2 === 0) this.tom(r * (p % 8 === 6 ? 2 : 1), semi * 1.8, 0.22, 'sawtooth', undefined, t, this.musicaGanho);
      // guitarra em quinta, so quando a corrida esquenta
      if (forte && (p === 0 || p === 6 || p === 12)) {
        this.tom(r * 4, semi * 5, 0.06, 'sawtooth', undefined, t, this.musicaGanho);
        this.tom(r * 6, semi * 5, 0.05, 'sawtooth', undefined, t, this.musicaGanho);
      }
      this.passoMusica++;
      this.tempoMusica += semi;
    }
  }
}

export const audio = new Audio();
