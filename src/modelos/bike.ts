import { barra, cena, mat, no, type V3 } from './dsl';

/**
 * Bike de downhill moderna de suspensao total (referencias: Santa Cruz V10, Specialized Demo,
 * Fox 40 / RockShox BoXXer, amortecedor de mola com reservatorio piggyback).
 *
 * Frente para +Z, chao em y = 0.
 * Medidas reais de DH World Cup:
 * - Roda 27,5"/mullet (raio ~0,37 m com pneu gordo)
 * - Entre-eixos longo ~1,29 m (eixo tras -0,57 m, frente +0,72 m)
 * - Caixa de direcao bem lancada (~63 graus) com garfo de coroa dupla (200 mm de curso)
 * - Guidao largo (780 mm) com rise e backsweep ergonomico
 * - Selim rebaixado e inclinado para tras (fora do caminho nas descidas ingremes)
 */
export const RAIO_RODA = 0.37;
export const EIXO_TRAS: V3 = [0, RAIO_RODA, -0.57];
export const EIXO_FRENTE: V3 = [0, RAIO_RODA, 0.72];
export const MOVIMENTO_CENTRAL: V3 = [0, 0.35, -0.1];
/** comprimento do braco da pedivela e afastamento do pedal: o rig poe o pe exatamente ai */
export const PEDIVELA = 0.17;
export const PEDAL_X = 0.155;
/** centro das manoplas (considerando rise + backsweep do guidao de DH) */
export const GUIDAO: V3 = [0, 1.03, 0.39];
export const SELIM: V3 = [0, 0.79, -0.34];
/** angulo real da caixa de direcao/garfo (rad a partir da vertical): usado no rig para esterco e compressao */
export const ANGULO_GARFO = Math.atan2(EIXO_FRENTE[2] - 0.41, 0.99 - EIXO_FRENTE[1]); // ~26.5 deg (~63.5 deg HTA)

/** o que muda de uma bike para outra: e o que faz cada uma ser reconhecida de longe */
export interface EstiloBike {
  id: string;
  /** multiplica a grossura dos tubos do quadro */
  tubo: number;
  /** raio do tubo do pneu: pneu gordo e bike pesada */
  pneu: number;
  /** garfo de coroa dupla (downhill) ou simples (enduro, mais leve) */
  coroaDupla: boolean;
  garfo: string;
  /** acabamento das bengalas (ex.: Kashima dourado, preto anodizado, cromo) */
  bengala: string;
  aro: string;
  mola: string;
  /** aro e mola que brilham (a bike secreta) */
  brilho?: boolean;
}

export const ESTILOS: Record<string, EstiloBike> = {
  viralata: { id: 'viralata', tubo: 1.0, pneu: 0.05, coroaDupla: true, garfo: '#1D1F24', bengala: '#C5CCD6', aro: '#22252B', mola: '#FFC21A' },
  serrote: { id: 'serrote', tubo: 0.82, pneu: 0.044, coroaDupla: false, garfo: '#D6DBE2', bengala: '#1E2026', aro: '#1FA7E6', mola: '#FF3B1F' },
  trator: { id: 'trator', tubo: 1.38, pneu: 0.064, coroaDupla: true, garfo: '#101216', bengala: '#23262D', aro: '#3A3D44', mola: '#FF7A1A' },
  foguete: { id: 'foguete', tubo: 1.02, pneu: 0.048, coroaDupla: true, garfo: '#F2F3F5', bengala: '#D9A441', aro: '#F2B705', mola: '#FF4522' },
  cometa: { id: 'cometa', tubo: 0.95, pneu: 0.05, coroaDupla: true, garfo: '#101214', bengala: '#3DFFD0', aro: '#3DFFD0', mola: '#3DFFD0', brilho: true },
  fenix: { id: 'fenix', tubo: 1.1, pneu: 0.052, coroaDupla: true, garfo: '#1B191E', bengala: '#E0AE42', aro: '#C9A227', mola: '#FF3B1F' },
};

/**
 * Perfil (raio, eixo) do pneu de downhill: superelipse larga com ombro marcado para
 * cravos laterais de curva.
 */
function perfilPneu(rc: number, meiaLargura: number, meiaAltura: number, n = 2.6, passos = 12): [number, number][] {
  const expo = 2 / n;
  const pts: [number, number][] = [];
  for (let i = 0; i <= passos; i++) {
    const t = Math.PI + (i / passos) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    pts.push([rc + Math.sign(c) * Math.abs(c) ** expo * meiaAltura, Math.sign(s) * Math.abs(s) ** expo * meiaLargura]);
  }
  return pts;
}

/** Roda de superficie analitica com cravos, aro de perfil fundo, cubo, raios e disco 203 mm. */
function roda(sufixo: string, c: V3, e: EstiloBike) {
  const w = e.pneu;
  const rc = RAIO_RODA - w;
  const raioAro = rc - w * 0.9;
  const raioCubo = 0.042;
  const raioRaio = raioAro - 0.012;
  const meioRaio = (raioCubo + raioRaio) / 2;
  const nBlocos = 24;
  return [
    no(`pneu_${sufixo}`, 'wheel', 'hard_surface', 'lathe_profile', c, {
      points2d: perfilPneu(rc, w, w),
      segments: 26,
      rotationDeg: [0, 0, 90],
      material: 'pneu',
    }),
    // banda central de cravos (da leitura de giro da roda em qualquer velocidade)
    no(`blocos_${sufixo}`, 'tread', 'hard_surface', 'chamfer_box', c, {
      size: [w * 1.45, 0.017, 0.036],
      bevelSize: 0.001,
      radial_array: { count: nBlocos, radius: RAIO_RODA - 0.003, axis: 'x' },
      material: 'pneu',
    }),
    no(`aro_${sufixo}`, 'rim', 'hard_surface', 'lathe_profile', c, {
      points2d: [
        [raioAro - 0.025, -0.021],
        [raioAro + 0.005, -0.025],
        [raioAro + 0.005, -0.014],
        [raioAro - 0.009, -0.01],
        [raioAro - 0.009, 0.01],
        [raioAro + 0.005, 0.014],
        [raioAro + 0.005, 0.025],
        [raioAro - 0.025, 0.021],
        [raioAro - 0.025, -0.021],
      ],
      segments: 24,
      rotationDeg: [0, 0, 90],
      material: 'aro',
    }),
    no(`cubo_${sufixo}`, 'hub', 'hard_surface', 'bevel_cylinder', c, {
      radius: raioCubo,
      height: 0.135,
      bevelSize: 0.008,
      segments: 12,
      rotationDeg: [0, 0, 90],
      material: 'aco',
    }),
    // disco de freio 203 mm (raio ~0,105 m) do lado esquerdo (+X)
    no(`disco_${sufixo}`, 'brake', 'hard_surface', 'bevel_cylinder', [c[0] + 0.056, c[1], c[2]], {
      radius: 0.105,
      height: 0.006,
      bevelSize: 0.002,
      segments: 16,
      rotationDeg: [0, 0, 90],
      material: 'aco',
    }),
    no(`raio_${sufixo}_0`, 'spoke', 'hard_surface', 'bevel_cylinder', c, {
      radius: 0.0034,
      height: raioRaio - raioCubo,
      bevelSize: 0.0005,
      segments: 6,
      radial_array: { count: 12, radius: meioRaio, axis: 'x' },
      material: 'raio',
    }),
  ];
}

export function dslBike(e: EstiloBike = ESTILOS.viralata) {
  const mc = MOVIMENTO_CENTRAL;
  const cx = EIXO_TRAS;
  const cf = EIXO_FRENTE;
  // caixa de direcao bem lancada (~63 graus) alinhada com o garfo
  const caixaBaixo: V3 = [0, 0.74, 0.51];
  const caixaAlto: V3 = [0, 0.91, 0.425];
  const topoSelim: V3 = [0, 0.73, -0.29];
  const t = e.tubo;

  // linha do garfo: sai do eixo dianteiro (0, 0.37, 0.72) ate a coroa superior (0, 0.99, 0.41)
  const topoBengala: V3 = e.coroaDupla ? [0, 0.99, 0.41] : [0, 0.76, 0.525];
  const fundoBengala: V3 = [0, cf[1] + 0.015, cf[2]];
  const pontoGarfo = (f: number): V3 => [
    0,
    topoBengala[1] + (fundoBengala[1] - topoBengala[1]) * f,
    topoBengala[2] + (fundoBengala[2] - topoBengala[2]) * f,
  ];
  const topoPerna = pontoGarfo(e.coroaDupla ? 0.52 : 0.32);
  const posArco = pontoGarfo(e.coroaDupla ? 0.56 : 0.36);
  const lado = (x: number, p: V3): V3 => [x, p[1], p[2]];
  // lado da transmissao e o direito do piloto (-X)
  const xT = -0.072;
  const rBengala = 0.025 * Math.max(0.92, t);
  const rPerna = 0.036 * Math.max(0.92, t);

  // guidao com rise (sobe da mesa ate as pontas) e backsweep (recua ~8 graus)
  const gDobraE: V3 = [0.14, 1.028, 0.42];
  const gDobraD: V3 = [-0.14, 1.028, 0.42];
  const gPontaE: V3 = [0.395, 1.032, 0.382];
  const gPontaD: V3 = [-0.395, 1.032, 0.382];

  // mola helicoidal visual: aneis ao longo do corpo do amortecedor
  const shockA: V3 = [0, 0.63, -0.05];
  const shockB: V3 = [0, 0.44, -0.28];
  const elosMola = [0.24, 0.42, 0.6, 0.78].map((f, idx) => {
    const p: V3 = [
      0,
      shockA[1] + (shockB[1] - shockA[1]) * f,
      shockA[2] + (shockB[2] - shockA[2]) * f,
    ];
    return no(`mola_elo_${idx}`, 'shock', 'hard_surface', 'bevel_cylinder', p, {
      radius: 0.037,
      height: 0.018,
      bevelSize: 0.005,
      segments: 10,
      rotationDeg: [40, 0, 0],
      material: 'mola',
    });
  });

  return cena(
    `bike_${e.id}`,
    'vehicle',
    {
      quadro: mat.pintado('#E63A1F'),
      pneu: mat.borracha(),
      aro: e.brilho ? mat.luz(e.aro, 0.9) : mat.pintado(e.aro),
      raio: mat.aco('#8E96A3'),
      aco: mat.aco(),
      bengala: e.brilho ? mat.luz(e.bengala, 0.75) : mat.aco(e.bengala),
      garfo: mat.pintado(e.garfo),
      mola: e.brilho ? mat.luz(e.mola, 1.2) : mat.luz(e.mola, 0.55),
      selim: mat.fosco('#121316', 0.8),
      protetor: mat.borracha('#15171B'),
      detalhe: mat.pintado('#E63A1F'),
      corrente: mat.aco('#5A606B'),
    },
    [
      ...roda('t', cx, e),
      ...roda('f', cf, e),

      // ---- quadro de DH rebaixado (estilo V10 / Demo) ----
      barra('tubo_inferior_a', 'frame', mc, [0, 0.48, 0.2], 0.043 * t, 'quadro'),
      barra('tubo_inferior_b', 'frame', [0, 0.48, 0.2], caixaBaixo, 0.041 * t, 'quadro'),
      // protetor de pedras na barriga do tubo inferior
      barra('protetor_quadro', 'guard', [0, 0.34, -0.02], [0, 0.46, 0.23], 0.032 * t, 'protetor', { redonda: true }),
      // tubo superior bem rebaixado (sloping agressivo para dar espaco ao corpo)
      barra('tubo_superior_a', 'frame', topoSelim, [0, 0.77, 0.08], 0.032 * t, 'quadro'),
      barra('tubo_superior_b', 'frame', [0, 0.77, 0.08], caixaAlto, 0.032 * t, 'quadro'),
      // gusset de reforco na juncao com a caixa de direcao
      barra('reforco_caixa', 'frame', [0, 0.78, 0.22], [0, 0.7, 0.44], 0.024 * t, 'quadro'),
      barra('tubo_selim', 'frame', mc, topoSelim, 0.033 * t, 'quadro'),
      barra('canote', 'seatpost', topoSelim, [0, SELIM[1] - 0.02, SELIM[2] + 0.02], 0.017, 'aco'),
      barra('caixa_direcao', 'frame', caixaBaixo, caixaAlto, 0.046 * Math.max(1, t), 'quadro'),

      // balanca traseira com rocker link (duas barras robustas por lado)
      ...([1, -1] as const).flatMap((s) => {
        const n = s > 0 ? 'd' : 'e';
        return [
          barra(`balanca_${n}_a`, 'frame', [0.062 * s, mc[1] + 0.02, mc[2]], [0.068 * s, 0.38, -0.34], 0.026 * t, 'quadro'),
          barra(`balanca_${n}_b`, 'frame', [0.068 * s, 0.38, -0.34], [0.072 * s, cx[1], cx[2]], 0.025 * t, 'quadro'),
          barra(`suporte_${n}`, 'frame', [0.058 * s, 0.62, -0.25], [0.072 * s, cx[1] + 0.02, cx[2]], 0.021 * t, 'quadro'),
          // rocker link metalico ligando o triangulo traseiro ao amortecedor
          barra(`link_${n}`, 'link', [0.056 * s, 0.62, -0.25], [0.046 * s, 0.64, -0.08], 0.02, 'aco', { redonda: true }),
        ];
      }),

      // amortecedor traseiro de mola + reservatorio piggyback
      barra('amortecedor', 'shock', shockA, shockB, 0.018, 'aco'),
      ...elosMola,
      barra('reservatorio', 'shock', [0.042, 0.56, -0.02], [0.042, 0.47, -0.13], 0.018, 'protetor', { redonda: true }),

      // ---- garfo de DH (coroa dupla, bengalas Kashima/anodizadas, arco, retentores e paralama) ----
      barra('bengala_d', 'fork', lado(0.078, topoBengala), lado(0.078, fundoBengala), rBengala, 'bengala'),
      barra('bengala_e', 'fork', lado(-0.078, topoBengala), lado(-0.078, fundoBengala), rBengala, 'bengala'),
      barra('perna_d', 'fork', lado(0.078, topoPerna), lado(0.078, fundoBengala), rPerna, 'garfo', { redonda: true }),
      barra('perna_e', 'fork', lado(-0.078, topoPerna), lado(-0.078, fundoBengala), rPerna, 'garfo', { redonda: true }),
      // retentores pretos no topo das pernas do garfo
      no('retentor_d', 'fork', 'hard_surface', 'bevel_cylinder', lado(0.078, topoPerna), {
        radius: rPerna * 1.07,
        height: 0.028,
        bevelSize: 0.004,
        segments: 10,
        rotationDeg: [-27, 0, 0],
        material: 'protetor',
      }),
      no('retentor_e', 'fork', 'hard_surface', 'bevel_cylinder', lado(-0.078, topoPerna), {
        radius: rPerna * 1.07,
        height: 0.028,
        bevelSize: 0.004,
        segments: 10,
        rotationDeg: [-27, 0, 0],
        material: 'protetor',
      }),
      // arco do garfo ligando as duas pernas acima do pneu
      barra('arco_garfo_d', 'fork', lado(0.078, posArco), [0.032, posArco[1] + 0.085, posArco[2] + 0.035], 0.017, 'garfo', { redonda: true }),
      barra('arco_garfo_e', 'fork', lado(-0.078, posArco), [-0.032, posArco[1] + 0.085, posArco[2] + 0.035], 0.017, 'garfo', { redonda: true }),
      barra('arco_garfo_c', 'fork', [0.034, posArco[1] + 0.085, posArco[2] + 0.035], [-0.034, posArco[1] + 0.085, posArco[2] + 0.035], 0.017, 'garfo', { redonda: true }),
      // paralama bolt-on de DH colado ao pneu dianteiro
      no('paralama_f', 'fender', 'hard_surface', 'chamfer_box', [0, posArco[1] + 0.072, posArco[2] + 0.01], {
        size: [0.11, 0.014, 0.25],
        bevelSize: 0.005,
        rotationDeg: [24, 0, 0],
        material: 'protetor',
      }),
      // coroas CNC do garfo + mesa direct-mount
      ...(e.coroaDupla
        ? [no('coroa_garfo', 'fork', 'hard_surface', 'chamfer_box', [0, 0.945, 0.42], { size: [0.21, 0.036, 0.078], bevelSize: 0.01, material: 'garfo' })]
        : []),
      no('coroa_baixa', 'fork', 'hard_surface', 'chamfer_box', [0, 0.74, 0.515], { size: [0.21, 0.044, 0.082], bevelSize: 0.012, material: 'garfo' }),
      no('mesa', 'stem', 'hard_surface', 'chamfer_box', [0, 0.99, 0.43], { size: [0.056, 0.048, 0.075], bevelSize: 0.012, material: 'aco' }),

      // ---- guidao riser com backsweep, manoplas com travas e manetes ----
      barra('guidao_c', 'bar', gDobraD, gDobraE, 0.022, 'garfo', { redonda: true }),
      barra('guidao_e', 'bar', gDobraE, gPontaE, 0.02, 'garfo', { redonda: true }),
      barra('guidao_d', 'bar', gDobraD, gPontaD, 0.02, 'garfo', { redonda: true }),
      barra('manopla_e', 'grip', [0.26, 1.03, 0.402], [0.4, 1.032, 0.381], 0.029, 'selim', { redonda: true }),
      barra('manopla_d', 'grip', [-0.26, 1.03, 0.402], [-0.4, 1.032, 0.381], 0.029, 'selim', { redonda: true }),
      barra('manete_e', 'lever', [0.23, 1.035, 0.415], [0.295, 1.015, 0.495], 0.009, 'aco', { redonda: true }),
      barra('manete_d', 'lever', [-0.23, 1.035, 0.415], [-0.295, 1.015, 0.495], 0.009, 'aco', { redonda: true }),

      // ---- freios a disco (pincas na frente e atras) ----
      no('pinca_t', 'brake', 'hard_surface', 'chamfer_box', [0.068, cx[1] + 0.075, cx[2] + 0.058], { size: [0.042, 0.058, 0.074], bevelSize: 0.01, material: 'garfo' }),
      no('pinca_f', 'brake', 'hard_surface', 'chamfer_box', [0.074, cf[1] + 0.055, cf[2] - 0.078], { size: [0.042, 0.06, 0.072], bevelSize: 0.01, material: 'garfo' }),

      // ---- selim de DH rebaixado e inclinado ----
      no('selim', 'seat', 'hard_surface', 'chamfer_box', SELIM, { size: [0.13, 0.048, 0.27], bevelSize: 0.018, rotationDeg: [-14, 0, 0], material: 'selim' }),

      // ---- transmissao: cassete, cambio traseiro, guia de corrente, corrente e pedivela ----
      no('cassete_t', 'cog', 'hard_surface', 'bevel_cylinder', [xT, cx[1], cx[2]], {
        radius: 0.062,
        height: 0.032,
        bevelSize: 0.004,
        segments: 12,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      // cambio traseiro (detalhe marcante visto pela camera de perseguicao)
      barra('cambio_t', 'derailleur', [xT - 0.012, cx[1] - 0.02, cx[2]], [xT - 0.014, cx[1] - 0.125, cx[2] + 0.05], 0.016, 'protetor', { redonda: true }),
      no('roldana_t', 'derailleur', 'hard_surface', 'bevel_cylinder', [xT - 0.012, cx[1] - 0.115, cx[2] + 0.045], {
        radius: 0.022,
        height: 0.014,
        bevelSize: 0.003,
        segments: 10,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      // guia de corrente / bashguard junto da coroa
      no('guia_corrente', 'chain', 'hard_surface', 'chamfer_box', [xT - 0.005, mc[1] + 0.088, mc[2] + 0.01], {
        size: [0.025, 0.055, 0.07],
        bevelSize: 0.006,
        material: 'protetor',
      }),
      barra('corrente_cima', 'chain', [xT, mc[1] + 0.085, mc[2]], [xT, cx[1] + 0.06, cx[2]], 0.007, 'corrente'),
      barra('corrente_baixo_a', 'chain', [xT, mc[1] - 0.085, mc[2]], [xT, cx[1] - 0.115, cx[2] + 0.05], 0.007, 'corrente'),
      barra('corrente_baixo_b', 'chain', [xT, cx[1] - 0.115, cx[2] + 0.05], [xT, cx[1] - 0.06, cx[2]], 0.007, 'corrente'),

      // pedivela e pedais plataforma com perfil fino de DH
      no('coroa', 'crank', 'hard_surface', 'bevel_cylinder', [xT, mc[1], mc[2]], {
        radius: 0.085,
        height: 0.012,
        bevelSize: 0.003,
        segments: 16,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      barra('pedivela', 'crank', [0.105, mc[1] + 0.02, mc[2]], [0.105, mc[1] - PEDIVELA - 0.02, mc[2]], 0.017, 'aco', { redonda: true }),
      barra('pedivela_e', 'crank', [-0.105, mc[1] - 0.02, mc[2]], [-0.105, mc[1] + PEDIVELA + 0.02, mc[2]], 0.017, 'aco', { redonda: true }),
      no('eixo_pedivela', 'crank', 'hard_surface', 'bevel_cylinder', mc, {
        radius: 0.026,
        height: 0.23,
        bevelSize: 0.004,
        segments: 10,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      no('pedal_e', 'pedal', 'hard_surface', 'chamfer_box', [PEDAL_X, mc[1] - PEDIVELA, mc[2]], { size: [0.11, 0.022, 0.11], bevelSize: 0.006, material: 'selim' }),
      no('pedal_d', 'pedal', 'hard_surface', 'chamfer_box', [-PEDAL_X, mc[1] + PEDIVELA, mc[2]], { size: [0.11, 0.022, 0.11], bevelSize: 0.006, material: 'selim' }),
    ]
  );
}
