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

function roda(sufixo: string, c: V3) {
  return [
    no(`pneu_${sufixo}`, 'wheel', 'organic_sdf', 'torus', c, {
      radius: 0.325,
      tubeRadius: 0.048,
      rotationDeg: [0, 0, 90],
      material: 'pneu',
      resolution: 'high',
    }),
    no(`aro_${sufixo}`, 'rim', 'organic_sdf', 'torus', c, {
      radius: 0.285,
      tubeRadius: 0.016,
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
        size: [0.014, 0.56, 0.014],
        rotationDeg: [ang, 0, 0],
        material: 'aro',
      })
    ),
  ];
}

export function dslBike() {
  const mc = MOVIMENTO_CENTRAL;
  const cx = EIXO_TRAS;
  const cf = EIXO_FRENTE;
  const caixaDirecaoBaixo: V3 = [0, 0.74, 0.43];
  const caixaDirecaoAlto: V3 = [0, 0.9, 0.38];
  const topoSelim: V3 = [0, 0.8, -0.22];
  return cena(
    'bike_downhill',
    'vehicle',
    {
      quadro: mat.pintado('#E63A1F'),
      pneu: mat.borracha(),
      aro: mat.fosco('#22252B', 0.4),
      aco: mat.aco(),
      garfo: mat.pintado('#1D1F24'),
      mola: mat.luz('#FFC21A', 0.6),
      selim: mat.fosco('#121316', 0.8),
    },
    [
      ...roda('t', cx),
      ...roda('f', cf),
      tubo('tubo_inferior', 'frame', [mc, [0, 0.55, 0.2], caixaDirecaoBaixo], 0.038, 'quadro'),
      tubo('tubo_superior', 'frame', [topoSelim, [0, 0.86, 0.12], caixaDirecaoAlto], 0.03, 'quadro'),
      tubo('tubo_selim', 'frame', [mc, topoSelim], 0.032, 'quadro'),
      tubo('caixa_direcao', 'frame', [caixaDirecaoBaixo, caixaDirecaoAlto], 0.042, 'quadro'),
      tubo('balanca_d', 'frame', [[0.06, mc[1], mc[2]], [0.065, 0.4, -0.35], [0.07, cx[1], cx[2]]], 0.026, 'quadro'),
      tubo('balanca_e', 'frame', [[-0.06, mc[1], mc[2]], [-0.065, 0.4, -0.35], [-0.07, cx[1], cx[2]]], 0.026, 'quadro'),
      tubo('suporte_d', 'frame', [[0.05, 0.66, -0.18], [0.07, cx[1] + 0.02, cx[2]]], 0.02, 'quadro'),
      tubo('suporte_e', 'frame', [[-0.05, 0.66, -0.18], [-0.07, cx[1] + 0.02, cx[2]]], 0.02, 'quadro'),
      no('amortecedor', 'shock', 'organic_sdf', 'capsule', [0, 0.55, -0.08], {
        size: [0.07, 0.3, 0.07],
        rotationDeg: [-60, 0, 0],
        material: 'mola',
      }),
      // garfo de coroa dupla: duas bengalas do alto da caixa ate o eixo da frente
      tubo('bengala_d', 'fork', [[0.075, 0.96, 0.36], [0.075, cf[1] + 0.02, cf[2]]], 0.026, 'garfo'),
      tubo('bengala_e', 'fork', [[-0.075, 0.96, 0.36], [-0.075, cf[1] + 0.02, cf[2]]], 0.026, 'garfo'),
      no('coroa_garfo', 'fork', 'organic_sdf', 'rounded_box', [0, 0.93, 0.37], {
        size: [0.2, 0.04, 0.07],
        cornerRadius: 0.015,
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
      no('selim', 'seat', 'organic_sdf', 'rounded_box', SELIM, {
        size: [0.13, 0.05, 0.27],
        cornerRadius: 0.022,
        rotationDeg: [-6, 0, 0],
        material: 'selim',
      }),
      // pedivela: coroa e bracos num no proprio, para girar quando pedala
      no('coroa', 'crank', 'hard_surface', 'bevel_cylinder', [0.07, mc[1], mc[2]], {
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
