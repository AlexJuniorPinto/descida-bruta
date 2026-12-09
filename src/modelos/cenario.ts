import type { RelationalSceneDSL } from '@motor/dsl/schema';
import type { Mundo } from '../dados';
import { cena, mat, no, tubo } from './dsl';

/** Todos com a base em y = 0 e centrados no eixo, prontos para instanciar. */

export function dslPinheiro(neve: boolean): RelationalSceneDSL {
  const copa = neve ? '#2F5A46' : '#2E6B3A';
  return cena(
    neve ? 'pinheiro_neve' : 'pinheiro',
    'prop',
    {
      tronco: mat.madeira('#5A3B22'),
      copa: mat.folha(copa),
      copa2: mat.folha(neve ? '#EEF3F8' : '#3D8547'),
    },
    [
      no('tronco', 'trunk', 'hard_surface', 'bevel_cylinder', [0, 1.1, 0], { radius: 0.22, height: 2.2, material: 'tronco' }),
      no('copa_baixa', 'foliage', 'organic_sdf', 'cone', [0, 3.0, 0], { radius: 2.0, height: 3.0, material: 'copa' }),
      no('copa_meio', 'foliage', 'organic_sdf', 'cone', [0, 4.6, 0], { radius: 1.55, height: 2.6, material: neve ? 'copa2' : 'copa' }),
      no('copa_topo', 'foliage', 'organic_sdf', 'cone', [0, 6.0, 0], { radius: 1.05, height: 2.2, material: neve ? 'copa2' : 'copa2' }),
    ]
  );
}

export function dslArvoreMata(): RelationalSceneDSL {
  return cena(
    'arvore_mata',
    'prop',
    {
      tronco: mat.madeira('#4E3420'),
      copa: mat.folha('#2F7A34'),
      copa2: mat.folha('#4C9A3A'),
    },
    [
      tubo('tronco', 'trunk', [[0, 0, 0], [0.15, 2.4, 0.05], [-0.1, 4.2, 0]], 0.26, 'tronco'),
      tubo('galho', 'trunk', [[0.1, 2.6, 0], [1.1, 3.8, 0.3]], 0.12, 'tronco'),
      no('copa_a', 'foliage', 'organic_sdf', 'ellipsoid', [0, 5.0, 0], { size: [4.2, 2.8, 4.0], material: 'copa' }),
      no('copa_b', 'foliage', 'organic_sdf', 'ellipsoid', [1.3, 4.4, 0.6], { size: [2.6, 2.0, 2.6], material: 'copa2' }),
      no('copa_c', 'foliage', 'organic_sdf', 'ellipsoid', [-1.2, 4.6, -0.5], { size: [2.4, 1.9, 2.5], material: 'copa2' }),
    ]
  );
}

export function dslArvoreSeca(): RelationalSceneDSL {
  return cena(
    'arvore_seca',
    'prop',
    { tronco: mat.madeira('#2A2220') },
    [
      tubo('tronco', 'trunk', [[0, 0, 0], [0.2, 2.0, 0], [0.05, 3.6, 0.1]], 0.22, 'tronco'),
      tubo('galho_a', 'branch', [[0.15, 2.2, 0], [1.2, 3.2, 0.2], [1.6, 4.0, 0.1]], 0.09, 'tronco'),
      tubo('galho_b', 'branch', [[0.05, 2.8, 0], [-0.9, 3.7, -0.3], [-1.1, 4.4, -0.2]], 0.08, 'tronco'),
      tubo('galho_c', 'branch', [[0.05, 3.3, 0.05], [0.3, 4.3, 0.9]], 0.06, 'tronco'),
    ]
  );
}

export function dslCacto(): RelationalSceneDSL {
  return cena(
    'cacto',
    'prop',
    { verde: mat.folha('#4E7D3A') },
    [
      no('caule', 'trunk', 'organic_sdf', 'capsule', [0, 1.6, 0], { size: [0.6, 3.2, 0.6], material: 'verde' }),
      tubo('braco_d', 'branch', [[0.25, 1.3, 0], [0.85, 1.35, 0], [0.9, 2.3, 0]], 0.2, 'verde'),
      tubo('braco_e', 'branch', [[-0.25, 1.8, 0], [-0.75, 1.85, 0], [-0.8, 2.6, 0]], 0.18, 'verde'),
    ]
  );
}

/** pedra organica: tres volumes fundidos por uniao suave do SDF */
export function dslPedra(mundo: Mundo, variante: number): RelationalSceneDSL {
  const cor = mundo === 'canion' ? '#9C4E2B' : mundo === 'vulcao' ? '#231E1E' : mundo === 'neve' ? '#6A717C' : mundo === 'cidade' ? '#8A8780' : '#7D817B';
  const v = variante;
  return cena(
    `pedra_${mundo}_${v}`,
    'prop',
    { pedra: mat.pedra(cor), lava: mat.luz('#FF5A1F', 2.4) },
    [
      no('bloco', 'rock', 'organic_sdf', 'rounded_box', [0, 0.7, 0], {
        size: [2.2 + v * 0.4, 1.5, 1.8], cornerRadius: 0.5, rotationDeg: [0, 20 * v, 8], material: 'pedra',
      }),
      no('lasca', 'rock', 'organic_sdf', 'ellipsoid', [0.8, 0.9, 0.4], {
        size: [1.4, 1.4, 1.2], material: 'pedra', operation: { type: 'smooth_union', target: 'bloco', smoothK: 0.25 },
      }),
      no('topo', 'rock', 'organic_sdf', 'ellipsoid', [-0.5, 1.4, -0.2], {
        size: [1.2, 0.9, 1.1], material: 'pedra', operation: { type: 'smooth_union', target: 'bloco', smoothK: 0.2 },
      }),
      ...(mundo === 'vulcao'
        ? [no('veio', 'light', 'organic_sdf', 'capsule', [0.1, 0.25, 0.95], { size: [0.12, 1.6, 0.12], rotationDeg: [0, 0, 80], material: 'lava' })]
        : []),
    ],
    'Low-Poly Game'
  );
}

/** arco de largada/chegada sobre a pista inteira */
export function dslArco(largura: number, chegada: boolean): RelationalSceneDSL {
  const meio = largura / 2 + 1.2;
  return cena(
    chegada ? 'arco_chegada' : 'arco_largada',
    'prop',
    {
      poste: mat.pintado('#22252B'),
      faixa: mat.fosco(chegada ? '#F4F4F2' : '#E63A1F', 0.6),
      luz: mat.luz(chegada ? '#3DFF8A' : '#FFC21A', 2.5),
    },
    [
      no('poste_d', 'pole', 'hard_surface', 'chamfer_box', [meio, 3, 0], { size: [0.5, 6, 0.5], bevelSize: 0.05, material: 'poste' }),
      no('poste_e', 'pole', 'hard_surface', 'chamfer_box', [-meio, 3, 0], { size: [0.5, 6, 0.5], bevelSize: 0.05, material: 'poste' }),
      no('faixa', 'banner', 'hard_surface', 'chamfer_box', [0, 5.6, 0], { size: [meio * 2 + 0.5, 1.4, 0.3], bevelSize: 0.04, material: 'faixa' }),
      no('luzes', 'light', 'hard_surface', 'chamfer_box', [0, 4.8, 0.16], { size: [meio * 2 - 0.4, 0.14, 0.08], bevelSize: 0.02, material: 'luz' }),
    ]
  );
}

/** cabana da largada: o nucleo de layout de cena do motor gera o predio */
export function dslCabana(): RelationalSceneDSL {
  return cena(
    'cabana_largada',
    'building',
    {
      madeira: mat.madeira('#7A4E2D'),
      deck: mat.madeira('#5C3A20'),
    },
    [
      {
        id: 'cabana',
        role: 'building',
        kernel: 'scene_layout',
        primitive: 'parametric_building',
        size: [6, 3.2, 5],
        floors: 1,
        wallThickness: 0.22,
        roofStyle: 'gabled',
        hasDoor: true,
        windowGrid: { cols: 2, width: 1.2, height: 1.1 },
        material: 'madeira',
        pivot: 'bottom_center',
        attachment: { target: 'world', rule: 'align_ground' },
      },
      {
        id: 'deck',
        role: 'floor',
        kernel: 'hard_surface',
        primitive: 'chamfer_box',
        size: [7.4, 0.25, 6.4],
        bevelSize: 0.03,
        material: 'deck',
        pivot: 'bottom_center',
        attachment: { target: 'world', rule: 'align_ground', offset: [0, -0.2, 0] },
      },
    ],
    'Architectural/Diorama'
  );
}

/** casa do morro: o nucleo de layout de cena do motor faz fachada, janelas e porta */
export function dslCasa(cor: string, andares: number, larg: number, prof: number): RelationalSceneDSL {
  return cena(
    `casa_${cor.slice(1)}_${andares}_${larg}`,
    'building',
    { fachada: mat.fosco(cor, 0.85), laje: mat.pedra('#8D8A84') },
    [
      {
        id: 'casa',
        role: 'building',
        kernel: 'scene_layout',
        primitive: 'parametric_building',
        size: [larg, 2.9, prof],
        floors: andares,
        wallThickness: 0.2,
        roofStyle: andares > 1 ? 'parapet' : 'flat',
        hasDoor: true,
        windowGrid: { cols: Math.max(1, Math.round(larg / 2.6)), width: 1.0, height: 1.1 },
        material: 'fachada',
        pivot: 'bottom_center',
        attachment: { target: 'world', rule: 'align_ground' },
      },
      {
        id: 'base',
        role: 'floor',
        kernel: 'hard_surface',
        primitive: 'chamfer_box',
        size: [larg + 0.4, 3, prof + 0.4],
        bevelSize: 0.02,
        material: 'laje',
        pivot: 'bottom_center',
        attachment: { target: 'world', rule: 'align_ground', offset: [0, -2.95, 0] },
      },
    ],
    'Architectural/Diorama'
  );
}

/** poste de rua com luminaria acesa */
export function dslPosteLuz(): RelationalSceneDSL {
  return cena('poste_luz', 'prop', { poste: mat.pintado('#3A3F47'), luz: mat.luz('#FFE1A0', 2.2) }, [
    no('haste', 'pole', 'hard_surface', 'bevel_cylinder', [0, 2.6, 0], { radius: 0.09, height: 5.2, material: 'poste' }),
    tubo('braco', 'pole', [[0, 5.1, 0], [0, 5.45, 0.5], [0, 5.4, 1.1]], 0.06, 'poste'),
    no('luminaria', 'light', 'organic_sdf', 'ellipsoid', [0, 5.3, 1.15], { size: [0.35, 0.16, 0.55], material: 'luz' }),
  ]);
}

export function dslFardo(): RelationalSceneDSL {
  return cena('fardo', 'prop', { palha: mat.fosco('#D8B45A', 0.95) }, [
    no('fardo', 'prop', 'organic_sdf', 'rounded_box', [0, 0.45, 0], { size: [1.6, 0.9, 0.9], cornerRadius: 0.12, material: 'palha' }),
  ]);
}

export function dslPoste(): RelationalSceneDSL {
  return cena('poste_fita', 'prop', { poste: mat.fosco('#E8E8E4', 0.6) }, [
    no('poste', 'pole', 'hard_surface', 'bevel_cylinder', [0, 0.6, 0], { radius: 0.05, height: 1.2, bevelSize: 0.01, material: 'poste' }),
  ]);
}

export function dslPlaca(): RelationalSceneDSL {
  return cena('placa_seta', 'prop', { poste: mat.madeira('#5C3A20'), placa: mat.fosco('#FFC21A', 0.5), seta: mat.fosco('#121316', 0.6) }, [
    no('poste', 'pole', 'hard_surface', 'chamfer_box', [0, 0.9, 0], { size: [0.12, 1.8, 0.12], bevelSize: 0.02, material: 'poste' }),
    no('placa', 'sign', 'hard_surface', 'chamfer_box', [0, 1.7, 0.08], { size: [1.3, 0.7, 0.06], bevelSize: 0.02, material: 'placa' }),
    no('seta', 'sign', 'hard_surface', 'extrude_profile_2d', [0, 1.7, 0.12], {
      points2d: [[-0.45, -0.1], [0.1, -0.1], [0.1, -0.25], [0.45, 0], [0.1, 0.25], [0.1, 0.1], [-0.45, 0.1]],
      profileAxis: 'Z',
      extrudeDepth: 0.03,
      bevelSize: 0.005,
      material: 'seta',
    }),
  ]);
}

/** torcedor: corpo, cabeca e bracos para cima; o jogo pula e balanca */
export function dslTorcedor(cor: string): RelationalSceneDSL {
  return cena(`torcedor_${cor.slice(1)}`, 'character', { roupa: mat.fosco(cor, 0.8), pele: mat.fosco('#C98E68', 0.7), calca: mat.fosco('#2B2F38', 0.8) }, [
    no('perna_e', 'limb', 'organic_sdf', 'capsule', [0.1, 0.46, 0], { size: [0.15, 0.92, 0.15], material: 'calca' }),
    no('perna_d', 'limb', 'organic_sdf', 'capsule', [-0.1, 0.46, 0], { size: [0.15, 0.92, 0.15], material: 'calca' }),
    no('corpo', 'torso', 'organic_sdf', 'capsule', [0, 1.15, 0], { size: [0.42, 0.68, 0.26], material: 'roupa' }),
    no('pescoco', 'neck', 'organic_sdf', 'capsule', [0, 1.5, 0], { size: [0.09, 0.14, 0.09], material: 'pele' }),
    no('cabeca', 'head', 'organic_sdf', 'sphere', [0, 1.66, 0], { radius: 0.14, material: 'pele' }),
    // bracos erguidos em V, comemorando: saem do ombro, dobram no cotovelo e acabam na mao.
    // Antes era uma capsula so, que o motor achatava num disco que parecia chapeu flutuando
    tubo('braco_e', 'limb', [[0.18, 1.38, 0], [0.34, 1.6, 0.04], [0.33, 1.88, 0.06]], 0.045, 'roupa'),
    tubo('braco_d', 'limb', [[-0.18, 1.38, 0], [-0.34, 1.6, 0.04], [-0.33, 1.88, 0.06]], 0.045, 'roupa'),
    no('mao_e', 'hand', 'organic_sdf', 'sphere', [0.33, 1.92, 0.06], { radius: 0.055, material: 'pele' }),
    no('mao_d', 'hand', 'organic_sdf', 'sphere', [-0.33, 1.92, 0.06], { radius: 0.055, material: 'pele' }),
  ]);
}

/** itens da pista */
export function dslItem(tipo: 'folego' | 'adrenalina' | 'saude' | 'garrafa'): RelationalSceneDSL {
  if (tipo === 'folego') {
    return cena('item_folego', 'prop', { lata: mat.luz('#2FA8FF', 1.6), tampa: mat.aco() }, [
      no('lata', 'prop', 'hard_surface', 'bevel_cylinder', [0, 0.32, 0], { radius: 0.16, height: 0.52, bevelSize: 0.03, material: 'lata' }),
      no('tampa', 'prop', 'hard_surface', 'bevel_cylinder', [0, 0.6, 0], { radius: 0.13, height: 0.05, bevelSize: 0.01, material: 'tampa' }),
    ]);
  }
  if (tipo === 'adrenalina') {
    return cena('item_adrenalina', 'prop', { raio: mat.luz('#FF2E4D', 2) }, [
      no('raio', 'prop', 'hard_surface', 'extrude_profile_2d', [0, 0.4, 0], {
        points2d: [[0.05, 0.42], [-0.2, -0.02], [0.0, -0.02], [-0.08, -0.42], [0.22, 0.08], [0.02, 0.08], [0.12, 0.42]],
        profileAxis: 'Z',
        extrudeDepth: 0.12,
        bevelSize: 0.02,
        material: 'raio',
      }),
    ]);
  }
  if (tipo === 'saude') {
    return cena('item_saude', 'prop', { cruz: mat.luz('#3DFF8A', 1.6) }, [
      no('vertical', 'prop', 'hard_surface', 'chamfer_box', [0, 0.4, 0], { size: [0.2, 0.62, 0.16], bevelSize: 0.03, material: 'cruz' }),
      no('horizontal', 'prop', 'hard_surface', 'chamfer_box', [0, 0.4, 0], { size: [0.62, 0.2, 0.16], bevelSize: 0.03, material: 'cruz' }),
    ]);
  }
  return cena('item_garrafa', 'prop', { garrafa: mat.luz('#FFC21A', 1.4), tampa: mat.fosco('#121316') }, [
    no('corpo', 'prop', 'organic_sdf', 'capsule', [0, 0.32, 0], { size: [0.2, 0.5, 0.2], material: 'garrafa' }),
    no('bico', 'prop', 'hard_surface', 'bevel_cylinder', [0, 0.62, 0], { radius: 0.05, height: 0.1, material: 'tampa' }),
  ]);
}

/** garrafa arremessada (no ar ela gira) */
export function dslProjetil(): RelationalSceneDSL {
  return cena('projetil_garrafa', 'prop', { garrafa: mat.fosco('#3FA9F5', 0.3), tampa: mat.fosco('#121316') }, [
    no('corpo', 'prop', 'organic_sdf', 'capsule', [0, 0, 0], { size: [0.09, 0.26, 0.09], material: 'garrafa' }),
    no('bico', 'prop', 'hard_surface', 'bevel_cylinder', [0, 0.15, 0], { radius: 0.025, height: 0.05, material: 'tampa' }),
  ]);
}
