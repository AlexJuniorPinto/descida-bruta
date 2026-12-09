import { cena, mat, no, tubo, type V3 } from './dsl';

/**
 * Bike de downhill de suspensao total, frente para +Z, chao em y = 0.
 * Medidas de bike de verdade: roda 27,5" (raio ~0,37 m com pneu), entre-eixos 1,22 m,
 * guidao de 780 mm. As rodas, a pedivela e o garfo sao nos separados para o jogo girar e
 * comprimir cada um; o material 'quadro' e trocado pela cor de cada piloto.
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

function roda(sufixo: string, c: V3, e: EstiloBike) {
  return [
    no(`pneu_${sufixo}`, 'wheel', 'organic_sdf', 'torus', c, {
      radius: RAIO_RODA - e.pneu,
      tubeRadius: e.pneu,
      rotationDeg: [0, 0, 90],
      material: 'pneu',
      resolution: 'high',
    }),
    no(`aro_${sufixo}`, 'rim', 'organic_sdf', 'torus', c, {
      // aro por dentro do pneu, sem encostar: dois toros que se cruzam desenham dentes
      // serrilhados na borda. E onde a cor de cada bike se ve com a roda girando
      radius: RAIO_RODA - e.pneu * 2 - 0.021,
      tubeRadius: 0.02,
      rotationDeg: [0, 0, 90],
      material: 'aro',
      resolution: 'high',
    }),
    no(`cubo_${sufixo}`, 'hub', 'hard_surface', 'bevel_cylinder', c, {
      radius: 0.035,
      height: 0.14,
      rotationDeg: [0, 0, 90],
      material: 'aco',
    }),
    no(`disco_${sufixo}`, 'brake', 'hard_surface', 'bevel_cylinder', [c[0] + 0.055, c[1], c[2]], {
      radius: 0.1,
      height: 0.006,
      bevelSize: 0.002,
      rotationDeg: [0, 0, 90],
      material: 'aco',
    }),
    // tres raios cruzados no cubo viram seis pontas visiveis: a roda parece girar
    ...[0, 60, 120].map((ang, i) =>
      no(`raio_${sufixo}_${i}`, 'spoke', 'organic_sdf', 'capsule', c, {
        size: [0.014, (RAIO_RODA - e.pneu * 2) * 2, 0.014],
        rotationDeg: [ang, 0, 0],
        material: 'raio',
      })
    ),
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
      tubo('tubo_inferior', 'frame', [mc, [0, 0.55, 0.2], caixaDirecaoBaixo], 0.038 * t, 'quadro'),
      tubo('tubo_superior', 'frame', [topoSelim, [0, 0.86, 0.12], caixaDirecaoAlto], 0.03 * t, 'quadro'),
      tubo('tubo_selim', 'frame', [mc, topoSelim], 0.032 * t, 'quadro'),
      tubo('caixa_direcao', 'frame', [caixaDirecaoBaixo, caixaDirecaoAlto], 0.044 * Math.max(1, t), 'quadro'),
      tubo('balanca_d', 'frame', [[0.06, mc[1], mc[2]], [0.065, 0.4, -0.35], [0.07, cx[1], cx[2]]], 0.026 * t, 'quadro'),
      tubo('balanca_e', 'frame', [[-0.06, mc[1], mc[2]], [-0.065, 0.4, -0.35], [-0.07, cx[1], cx[2]]], 0.026 * t, 'quadro'),
      tubo('suporte_d', 'frame', [[0.05, 0.66, -0.18], [0.07, cx[1] + 0.02, cx[2]]], 0.02 * t, 'quadro'),
      tubo('suporte_e', 'frame', [[-0.05, 0.66, -0.18], [-0.07, cx[1] + 0.02, cx[2]]], 0.02 * t, 'quadro'),
      // amortecedor: corpo e mola, do quadro ao balanco
      tubo('amortecedor', 'shock', [[0, 0.68, -0.02], [0, 0.46, -0.2]], 0.022, 'aco'),
      tubo('mola', 'shock', [[0, 0.63, -0.06], [0, 0.51, -0.16]], 0.034, 'mola'),
      // garfo: duas bengalas ate o eixo da frente
      tubo('bengala_d', 'fork', [lado(0.075, topoBengala), lado(0.075, fundoBengala)], 0.026 * Math.max(0.9, t), 'aco'),
      tubo('bengala_e', 'fork', [lado(-0.075, topoBengala), lado(-0.075, fundoBengala)], 0.026 * Math.max(0.9, t), 'aco'),
      // pernas do garfo: mais grossas, do meio da bengala ao eixo
      tubo('perna_d', 'fork', [lado(0.075, meioBengala), lado(0.075, fundoBengala)], 0.035 * Math.max(0.9, t), 'garfo'),
      tubo('perna_e', 'fork', [lado(-0.075, meioBengala), lado(-0.075, fundoBengala)], 0.035 * Math.max(0.9, t), 'garfo'),
      ...(e.coroaDupla
        ? [
            no('coroa_garfo', 'fork', 'organic_sdf', 'rounded_box', [0, 0.93, 0.37], {
              size: [0.2, 0.04, 0.07],
              cornerRadius: 0.015,
              material: 'garfo',
            }),
          ]
        : []),
      no('coroa_baixa', 'fork', 'organic_sdf', 'rounded_box', [0, 0.73, 0.44], {
        size: [0.2, 0.045, 0.075],
        cornerRadius: 0.016,
        material: 'garfo',
      }),
      no('mesa', 'stem', 'organic_sdf', 'rounded_box', [0, 0.99, 0.39], {
        size: [0.05, 0.05, 0.08],
        cornerRadius: 0.015,
        material: 'aco',
      }),
      no('guidao', 'bar', 'organic_sdf', 'capsule', GUIDAO, {
        // mais grosso que o de verdade (31,8 mm na mesa): fino assim some a 5 m de camera
        size: [0.042, 0.78, 0.042],
        rotationDeg: [0, 0, 90],
        material: 'garfo',
      }),
      no('manopla_d', 'grip', 'organic_sdf', 'capsule', [0.33, GUIDAO[1], GUIDAO[2]], {
        size: [0.056, 0.13, 0.056],
        rotationDeg: [0, 0, 90],
        material: 'selim',
      }),
      no('manopla_e', 'grip', 'organic_sdf', 'capsule', [-0.33, GUIDAO[1], GUIDAO[2]], {
        size: [0.056, 0.13, 0.056],
        rotationDeg: [0, 0, 90],
        material: 'selim',
      }),
      // manetes de freio: saem de dentro da manopla para a frente, onde ficam os dedos
      tubo('manete_d', 'lever', [[0.24, GUIDAO[1] + 0.01, GUIDAO[2] + 0.01], [0.29, GUIDAO[1] - 0.01, GUIDAO[2] + 0.09]], 0.009, 'aco'),
      tubo('manete_e', 'lever', [[-0.24, GUIDAO[1] + 0.01, GUIDAO[2] + 0.01], [-0.29, GUIDAO[1] - 0.01, GUIDAO[2] + 0.09]], 0.009, 'aco'),
      // pincas de freio: abracam o disco de cada roda
      no('pinca_t', 'brake', 'organic_sdf', 'rounded_box', [0.07, cx[1] + 0.07, cx[2] + 0.06], {
        size: [0.04, 0.06, 0.07],
        cornerRadius: 0.012,
        material: 'garfo',
      }),
      no('selim', 'seat', 'organic_sdf', 'rounded_box', SELIM, {
        size: [0.13, 0.05, 0.27],
        cornerRadius: 0.022,
        rotationDeg: [-6, 0, 0],
        material: 'selim',
      }),
      // cassete no cubo de tras e a corrente da coroa ate ele, por cima e por baixo
      no('cassete_t', 'cog', 'hard_surface', 'bevel_cylinder', [xT, cx[1], cx[2]], {
        radius: 0.055,
        height: 0.03,
        bevelSize: 0.004,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      tubo('corrente_cima', 'chain', [[xT, mc[1] + 0.085, mc[2]], [xT, cx[1] + 0.055, cx[2]]], 0.007, 'corrente'),
      tubo('corrente_baixo', 'chain', [[xT, mc[1] - 0.085, mc[2]], [xT, cx[1] - 0.1, cx[2] + 0.12], [xT, cx[1] - 0.055, cx[2]]], 0.007, 'corrente'),
      // pedivela: coroa e bracos num no proprio, para girar quando pedala
      no('coroa', 'crank', 'hard_surface', 'bevel_cylinder', [xT, mc[1], mc[2]], {
        radius: 0.085,
        height: 0.01,
        bevelSize: 0.003,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      // dois bracos de pedivela, um de cada lado e em sentidos opostos, como na bike de
      // verdade; antes era uma barra so no meio do quadro e o pe pisava no ar
      no('pedivela', 'crank', 'organic_sdf', 'capsule', [0.1, mc[1] - PEDIVELA / 2, mc[2]], {
        size: [0.03, PEDIVELA + 0.04, 0.03],
        material: 'aco',
      }),
      no('pedivela_e', 'crank', 'organic_sdf', 'capsule', [-0.1, mc[1] + PEDIVELA / 2, mc[2]], {
        size: [0.03, PEDIVELA + 0.04, 0.03],
        material: 'aco',
      }),
      no('eixo_pedivela', 'crank', 'hard_surface', 'bevel_cylinder', mc, {
        radius: 0.025,
        height: 0.22,
        bevelSize: 0.004,
        rotationDeg: [0, 0, 90],
        material: 'aco',
      }),
      // pedais plataforma: o rig mantem os dois nivelados enquanto a pedivela gira
      no('pedal_e', 'pedal', 'organic_sdf', 'rounded_box', [PEDAL_X, mc[1] - PEDIVELA, mc[2]], {
        size: [0.1, 0.025, 0.1],
        cornerRadius: 0.01,
        material: 'selim',
      }),
      no('pedal_d', 'pedal', 'organic_sdf', 'rounded_box', [-PEDAL_X, mc[1] + PEDIVELA, mc[2]], {
        size: [0.1, 0.025, 0.1],
        cornerRadius: 0.01,
        material: 'selim',
      }),
    ]
  );
}
