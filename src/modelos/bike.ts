import { barra, cena, mat, no, type V3 } from './dsl';

/**
 * Bike de downhill de suspensao total, frente para +Z, chao em y = 0.
 * Medidas de bike de verdade: roda 27,5" (raio ~0,37 m com pneu), entre-eixos 1,22 m,
 * guidao de 780 mm. As rodas, a pedivela e o garfo sao nos separados para o jogo girar e
 * comprimir cada um; o material 'quadro' e trocado pela cor de cada piloto.
 *
 * Tubos, pneus, aros e pecas de corte reto sao todos do nucleo hard-surface (cilindros,
 * caixas chanfradas e lathe): superficie analitica, lisa em qualquer resolucao e barata. O
 * SDF organico fica so para o que nao e reto.
 */
export const RAIO_RODA = 0.37;
export const EIXO_TRAS: V3 = [0, RAIO_RODA, -0.6];
export const EIXO_FRENTE: V3 = [0, RAIO_RODA, 0.62];
export const MOVIMENTO_CENTRAL: V3 = [0, 0.36, -0.04];
/** comprimento do braco da pedivela e afastamento do pedal: o rig poe o pe exatamente ai */
export const PEDIVELA = 0.17;
export const PEDAL_X = 0.15;
export const GUIDAO: V3 = [0, 1.02, 0.4];
export const SELIM: V3 = [0, 0.86, -0.3];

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
  aro: string;
  mola: string;
  /** aro e mola que brilham (a bike secreta) */
  brilho?: boolean;
}

export const ESTILOS: Record<string, EstiloBike> = {
  viralata: { id: 'viralata', tubo: 1, pneu: 0.048, coroaDupla: true, garfo: '#1D1F24', aro: '#22252B', mola: '#FFC21A' },
  serrote: { id: 'serrote', tubo: 0.78, pneu: 0.041, coroaDupla: false, garfo: '#C9CED6', aro: '#1FA7E6', mola: '#FF3B1F' },
  trator: { id: 'trator', tubo: 1.4, pneu: 0.062, coroaDupla: true, garfo: '#0E0F12', aro: '#3A3D44', mola: '#FF7A1A' },
  foguete: { id: 'foguete', tubo: 1, pneu: 0.045, coroaDupla: true, garfo: '#F4F4F2', aro: '#F2B705', mola: '#1D1F24' },
  cometa: { id: 'cometa', tubo: 0.92, pneu: 0.048, coroaDupla: true, garfo: '#101214', aro: '#3DFFD0', mola: '#3DFFD0', brilho: true },
  fenix: { id: 'fenix', tubo: 1.08, pneu: 0.05, coroaDupla: true, garfo: '#C9A227', aro: '#C9A227', mola: '#FF3B1F' },
};

/**
 * Perfil (raio, eixo) do pneu: uma superelipse, mais cheia que um toro, com ombro e
 * banda de rodagem retos. A volta comeca na parte de dentro, onde a emenda do lathe some
 * atras do aro. O sentido (anti-horario no plano raio x eixo) deixa a normal para fora.
 */
function perfilPneu(rc: number, meiaLargura: number, meiaAltura: number, n = 2.5, passos = 18): [number, number][] {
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

/**
 * Roda de superficie analitica. O SDF avulso do motor tem grade de 16 a 26 celulas na maior
 * dimensao, e um pneu fino de 74 cm de diametro saia rasgado; o lathe do hard-surface e
 * liso em qualquer resolucao, tem a banda de rodagem certa e custa menos triangulos.
 */
function roda(sufixo: string, c: V3, e: EstiloBike) {
  const w = e.pneu; // meia largura do pneu
  const rc = RAIO_RODA - w; // raio do centro da secao do pneu
  const raioAro = rc - w * 0.92; // dentro do pneu, onde ele toca o aro
  const raioCubo = 0.04;
  const raioRaio = raioAro - 0.012;
  const meioRaio = (raioCubo + raioRaio) / 2;
  const nBlocos = 40;
  return [
    no(`pneu_${sufixo}`, 'wheel', 'hard_surface', 'lathe_profile', c, {
      points2d: perfilPneu(rc, w, w),
      // 44 lados dao 1 mm de erro numa roda de 37 cm de raio: nao se ve
      segments: 44,
      rotationDeg: [0, 0, 90],
      material: 'pneu',
    }),
    // blocos de rodagem: uma malha instanciada por roda, o que faz a roda parecer girar
    // (a ancora e o centro da roda; a matriz radial empurra cada bloco ate a borda)
    no(`blocos_${sufixo}`, 'tread', 'hard_surface', 'chamfer_box', c, {
      size: [w * 1.25, 0.016, 0.034],
      bevelSize: 0.001,
      radial_array: { count: nBlocos, radius: RAIO_RODA - 0.004, axis: 'x' },
      material: 'pneu',
    }),
    no(`aro_${sufixo}`, 'rim', 'hard_surface', 'lathe_profile', c, {
      // calha do aro: parede alta nas duas bordas, fundo estreito; e onde a cor da bike aparece
      points2d: [
        [raioAro - 0.022, -0.02],
        [raioAro + 0.004, -0.024],
        [raioAro + 0.004, -0.014],
        [raioAro - 0.008, -0.01],
        [raioAro - 0.008, 0.01],
        [raioAro + 0.004, 0.014],
        [raioAro + 0.004, 0.024],
        [raioAro - 0.022, 0.02],
        [raioAro - 0.022, -0.02],
      ],
      segments: 40,
      rotationDeg: [0, 0, 90],
      material: 'aro',
    }),
    no(`cubo_${sufixo}`, 'hub', 'hard_surface', 'bevel_cylinder', c, {
      radius: raioCubo,
      height: 0.12,
      bevelSize: 0.008,
      segments: 20,
      rotationDeg: [0, 0, 90],
      material: 'aco',
    }),
    no(`disco_${sufixo}`, 'brake', 'hard_surface', 'bevel_cylinder', [c[0] + 0.055, c[1], c[2]], {
      radius: 0.1,
      height: 0.006,
      bevelSize: 0.002,
      segments: 28,
      rotationDeg: [0, 0, 90],
      material: 'aco',
    }),
    // raios: uma malha instanciada, do cubo ao aro, em estrela
    no(`raio_${sufixo}_0`, 'spoke', 'hard_surface', 'bevel_cylinder', c, {
      radius: 0.0032,
      height: raioRaio - raioCubo,
      bevelSize: 0.0005,
      segments: 6,
      radial_array: { count: 16, radius: meioRaio, axis: 'x' },
      material: 'raio',
    }),
  ];
}

export function dslBike(e: EstiloBike = ESTILOS.viralata) {
  const mc = MOVIMENTO_CENTRAL;
  const cx = EIXO_TRAS;
  const cf = EIXO_FRENTE;
  const caixaDirecaoBaixo: V3 = [0, 0.74, 0.43];
  const caixaDirecaoAlto: V3 = [0, 0.9, 0.38];
  const topoSelim: V3 = [0, 0.8, -0.22];
  const t = e.tubo;
  // garfo: coroa dupla prende as bengalas acima e abaixo da caixa de direcao; a simples so
  // embaixo, e a bengala termina na caixa
  const topoBengala: V3 = e.coroaDupla ? [0, 0.96, 0.36] : [0, 0.76, 0.435];
  const fundoBengala: V3 = [0, cf[1] + 0.02, cf[2]];
  // a perna grossa comeca no meio da bengala, na mesma linha dela
  const meioBengala: V3 = [0, topoBengala[1] + (fundoBengala[1] - topoBengala[1]) * 0.55, topoBengala[2] + (fundoBengala[2] - topoBengala[2]) * 0.55];
  const lado = (x: number, p: V3): V3 => [x, p[1], p[2]];
  // lado da transmissao e o direito do piloto (-X): corrente, cassete e coroa ficam ali
  const xT = -0.07;
  const rBengala = 0.026 * Math.max(0.9, t);
  const rPerna = 0.035 * Math.max(0.9, t);
  return cena(
    `bike_${e.id}`,
    'vehicle',
    {
      quadro: mat.pintado('#E63A1F'),
      pneu: mat.borracha(),
      aro: e.brilho ? mat.luz(e.aro, 0.9) : mat.pintado(e.aro),
      raio: mat.aco('#8E96A3'),
      aco: mat.aco(),
      garfo: mat.pintado(e.garfo),
      mola: e.brilho ? mat.luz(e.mola, 1.2) : mat.luz(e.mola, 0.6),
      selim: mat.fosco('#121316', 0.8),
      corrente: mat.aco('#5A606B'),
    },
    [
      ...roda('t', cx, e),
      ...roda('f', cf, e),
      // quadro: cada tubo que dobra e feito de duas barras
      barra('tubo_inferior_a', 'frame', mc, [0, 0.55, 0.2], 0.038 * t, 'quadro'),
      barra('tubo_inferior_b', 'frame', [0, 0.55, 0.2], caixaDirecaoBaixo, 0.038 * t, 'quadro'),
      barra('tubo_superior_a', 'frame', topoSelim, [0, 0.86, 0.12], 0.03 * t, 'quadro'),
      barra('tubo_superior_b', 'frame', [0, 0.86, 0.12], caixaDirecaoAlto, 0.03 * t, 'quadro'),
      barra('tubo_selim', 'frame', mc, topoSelim, 0.032 * t, 'quadro'),
      barra('caixa_direcao', 'frame', caixaDirecaoBaixo, caixaDirecaoAlto, 0.044 * Math.max(1, t), 'quadro'),
      ...([1, -1] as const).flatMap((s) => {
        const n = s > 0 ? 'd' : 'e';
        return [
          barra(`balanca_${n}_a`, 'frame', [0.06 * s, mc[1], mc[2]], [0.065 * s, 0.4, -0.35], 0.026 * t, 'quadro'),
          barra(`balanca_${n}_b`, 'frame', [0.065 * s, 0.4, -0.35], [0.07 * s, cx[1], cx[2]], 0.026 * t, 'quadro'),
          barra(`suporte_${n}`, 'frame', [0.05 * s, 0.66, -0.18], [0.07 * s, cx[1] + 0.02, cx[2]], 0.02 * t, 'quadro'),
        ];
      }),
      // amortecedor: corpo e mola, do quadro ao balanco
      barra('amortecedor', 'shock', [0, 0.68, -0.02], [0, 0.46, -0.2], 0.022, 'aco'),
      barra('mola', 'shock', [0, 0.63, -0.06], [0, 0.51, -0.16], 0.034, 'mola', { redonda: true }),
      // garfo: duas bengalas ate o eixo da frente e, por fora, as pernas mais grossas
      barra('bengala_d', 'fork', lado(0.075, topoBengala), lado(0.075, fundoBengala), rBengala, 'aco'),
      barra('bengala_e', 'fork', lado(-0.075, topoBengala), lado(-0.075, fundoBengala), rBengala, 'aco'),
      barra('perna_d', 'fork', lado(0.075, meioBengala), lado(0.075, fundoBengala), rPerna, 'garfo', { redonda: true }),
      barra('perna_e', 'fork', lado(-0.075, meioBengala), lado(-0.075, fundoBengala), rPerna, 'garfo', { redonda: true }),
      ...(e.coroaDupla
        ? [no('coroa_garfo', 'fork', 'hard_surface', 'chamfer_box', [0, 0.93, 0.37], { size: [0.2, 0.04, 0.07], bevelSize: 0.012, material: 'garfo' })]
        : []),
      no('coroa_baixa', 'fork', 'hard_surface', 'chamfer_box', [0, 0.73, 0.44], { size: [0.2, 0.045, 0.075], bevelSize: 0.013, material: 'garfo' }),
      no('mesa', 'stem', 'hard_surface', 'chamfer_box', [0, 0.99, 0.39], { size: [0.05, 0.05, 0.08], bevelSize: 0.012, material: 'aco' }),
      // mais grosso que o de verdade (31,8 mm na mesa): fino assim some a 5 m de camera
      barra('guidao', 'bar', [-0.39, GUIDAO[1], GUIDAO[2]], [0.39, GUIDAO[1], GUIDAO[2]], 0.021, 'garfo', { redonda: true }),
      barra('manopla_d', 'grip', [0.265, GUIDAO[1], GUIDAO[2]], [0.395, GUIDAO[1], GUIDAO[2]], 0.029, 'selim', { redonda: true }),
      barra('manopla_e', 'grip', [-0.265, GUIDAO[1], GUIDAO[2]], [-0.395, GUIDAO[1], GUIDAO[2]], 0.029, 'selim', { redonda: true }),
      // manetes de freio: saem de dentro da manopla para a frente, onde ficam os dedos
      barra('manete_d', 'lever', [0.24, GUIDAO[1] + 0.01, GUIDAO[2] + 0.01], [0.29, GUIDAO[1] - 0.01, GUIDAO[2] + 0.09], 0.009, 'aco', { redonda: true }),
      barra('manete_e', 'lever', [-0.24, GUIDAO[1] + 0.01, GUIDAO[2] + 0.01], [-0.29, GUIDAO[1] - 0.01, GUIDAO[2] + 0.09], 0.009, 'aco', { redonda: true }),
      // pincas de freio: abracam o disco de cada roda
      no('pinca_t', 'brake', 'hard_surface', 'chamfer_box', [0.07, cx[1] + 0.07, cx[2] + 0.06], { size: [0.04, 0.06, 0.07], bevelSize: 0.011, material: 'garfo' }),
      no('selim', 'seat', 'hard_surface', 'chamfer_box', SELIM, { size: [0.13, 0.05, 0.27], bevelSize: 0.018, rotationDeg: [-6, 0, 0], material: 'selim' }),
      // cassete no cubo de tras e a corrente da coroa ate ele, por cima e por baixo
      no('cassete_t', 'cog', 'hard_surface', 'bevel_cylinder', [xT, cx[1], cx[2]], {
        radius: 0.055,
        height: 0.03,
        bevelSize: 0.004,
        segments: 20,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      barra('corrente_cima', 'chain', [xT, mc[1] + 0.085, mc[2]], [xT, cx[1] + 0.055, cx[2]], 0.007, 'corrente'),
      barra('corrente_baixo_a', 'chain', [xT, mc[1] - 0.085, mc[2]], [xT, cx[1] - 0.1, cx[2] + 0.12], 0.007, 'corrente'),
      barra('corrente_baixo_b', 'chain', [xT, cx[1] - 0.1, cx[2] + 0.12], [xT, cx[1] - 0.055, cx[2]], 0.007, 'corrente'),
      // pedivela: coroa e bracos num no proprio, para girar quando pedala
      no('coroa', 'crank', 'hard_surface', 'bevel_cylinder', [xT, mc[1], mc[2]], {
        radius: 0.085,
        height: 0.01,
        bevelSize: 0.003,
        segments: 28,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      // dois bracos de pedivela, um de cada lado e em sentidos opostos, como na bike de
      // verdade; antes era uma barra so no meio do quadro e o pe pisava no ar
      barra('pedivela', 'crank', [0.1, mc[1] + 0.02, mc[2]], [0.1, mc[1] - PEDIVELA - 0.02, mc[2]], 0.016, 'aco', { redonda: true }),
      barra('pedivela_e', 'crank', [-0.1, mc[1] - 0.02, mc[2]], [-0.1, mc[1] + PEDIVELA + 0.02, mc[2]], 0.016, 'aco', { redonda: true }),
      no('eixo_pedivela', 'crank', 'hard_surface', 'bevel_cylinder', mc, {
        radius: 0.025,
        height: 0.22,
        bevelSize: 0.004,
        segments: 16,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      // pedais plataforma: o rig mantem os dois nivelados enquanto a pedivela gira
      no('pedal_e', 'pedal', 'hard_surface', 'chamfer_box', [PEDAL_X, mc[1] - PEDIVELA, mc[2]], { size: [0.1, 0.025, 0.1], bevelSize: 0.007, material: 'selim' }),
      no('pedal_d', 'pedal', 'hard_surface', 'chamfer_box', [-PEDAL_X, mc[1] + PEDIVELA, mc[2]], { size: [0.1, 0.025, 0.1], bevelSize: 0.007, material: 'selim' }),
    ]
  );
}
