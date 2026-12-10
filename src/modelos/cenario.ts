import type { RelationalSceneDSL } from '@motor/dsl/schema';
import type { Mundo } from '../dados';
import { cena, mat, no, tubo, type V3 } from './dsl';

/** Todos com a base em y = 0 e centrados no eixo, prontos para instanciar. */

/**
 * Pinheiro em camadas. A variante 0 e o pinheiro cheio, de saias largas; a 1, uma picea alta
 * e estreita, com mais andares. O tronco tem uma base mais grossa (raiz) e cada saia tem
 * uma ponta de baixo mais escura, para o andar ler como sombra do de cima.
 */
export function dslPinheiro(neve: boolean, variante = 0): RelationalSceneDSL {
  const copa = neve ? '#2F5A46' : '#2E6B3A';
  const alta = variante === 1;
  const andares: { y: number; r: number; h: number; clara: boolean }[] = alta
    ? [
        { y: 2.8, r: 1.55, h: 2.4, clara: false },
        { y: 4.0, r: 1.35, h: 2.2, clara: false },
        { y: 5.2, r: 1.1, h: 2.0, clara: neve },
        { y: 6.4, r: 0.85, h: 1.9, clara: true },
        { y: 7.5, r: 0.6, h: 1.8, clara: true },
      ]
    : [
        { y: 3.0, r: 2.0, h: 3.0, clara: false },
        { y: 4.6, r: 1.55, h: 2.6, clara: neve },
        { y: 6.0, r: 1.05, h: 2.2, clara: true },
      ];
  return cena(
    `${neve ? 'pinheiro_neve' : 'pinheiro'}${alta ? '_alto' : ''}`,
    'prop',
    {
      tronco: mat.madeira('#5A3B22'),
      copa: mat.folha(copa),
      copa2: mat.folha(neve ? '#EEF3F8' : '#3D8547'),
    },
    [
      no('tronco', 'trunk', 'hard_surface', 'bevel_cylinder', [0, 1.1, 0], { radius: 0.22, height: 2.2, material: 'tronco', segments: 20 }),
      // raiz aberta no pe do tronco
      no('raiz', 'trunk', 'hard_surface', 'lathe_profile', [0, 0.28, 0], {
        points2d: [[0.001, 0], [0.5, 0], [0.38, 0.16], [0.26, 0.4], [0.22, 0.56], [0.001, 0.56]],
        segments: 14,
        material: 'tronco',
      }),
      ...andares.map((a, i) =>
        no(`copa_${i}`, 'foliage', 'organic_sdf', 'cone', [0, a.y, 0], {
          radius: a.r,
          height: a.h,
          material: a.clara ? 'copa2' : 'copa',
          resolution: 'high',
        })
      ),
    ]
  );
}

/**
 * Arvore de folha larga, em tres formas: 0 redonda, 1 oval e alta, 2 larga e baixa como
 * acacia. As folhas de um mesmo tom se fundem por uniao suave do SDF numa copa unica de
 * contorno de nuvem, em vez de bolas soltas que se atravessam.
 */
export function dslArvoreMata(variante = 0): RelationalSceneDSL {
  const v = variante % 3;
  const tronco = [
    [[0, 0, 0], [0.15, 2.4, 0.05], [-0.1, 4.2, 0]],
    [[0, 0, 0], [0.05, 2.6, 0], [0.0, 4.4, 0.05]],
    [[0, 0, 0], [0.45, 1.8, 0.1], [0.9, 3.2, 0.1]],
  ][v] as V3[];
  const tons = [
    ['#2F7A34', '#4C9A3A'],
    ['#2A7040', '#62A84A'],
    ['#3A8A36', '#7DB23E'],
  ][v];
  type Lobo = { id: string; p: V3; s: V3; claro: boolean };
  const lobos = ([
    [
      { id: 'a', p: [0, 5.0, 0], s: [4.2, 2.8, 4.0], claro: false },
      { id: 'b', p: [1.3, 4.5, 0.6], s: [2.6, 2.0, 2.6], claro: true },
      { id: 'c', p: [-1.2, 4.6, -0.5], s: [2.4, 1.9, 2.5], claro: false },
      { id: 'd', p: [0.2, 6.0, 0.2], s: [2.4, 1.6, 2.4], claro: true },
    ],
    [
      { id: 'a', p: [0, 5.3, 0], s: [3.3, 3.3, 3.3], claro: false },
      { id: 'b', p: [0.9, 4.2, 0.5], s: [2.3, 2.1, 2.3], claro: true },
      { id: 'c', p: [-0.8, 6.3, -0.3], s: [2.5, 2.4, 2.5], claro: false },
      { id: 'd', p: [0.4, 6.9, 0.2], s: [1.9, 1.5, 1.9], claro: true },
      { id: 'e', p: [-1.1, 4.7, 0.3], s: [1.9, 1.6, 1.9], claro: false },
    ],
    [
      { id: 'a', p: [0.7, 4.6, 0], s: [5.6, 1.9, 5.0], claro: false },
      { id: 'b', p: [2.1, 5.2, 0.7], s: [3.2, 1.5, 3.0], claro: true },
      { id: 'c', p: [-1.6, 4.9, -0.9], s: [3.0, 1.5, 3.0], claro: true },
      { id: 'd', p: [0.8, 5.5, -0.3], s: [2.8, 1.3, 2.6], claro: false },
    ],
  ] as Lobo[][])[v];
  // o primeiro lobo de cada tom e o lider do seu grupo fundido; os outros se unem a ele
  const lider = { escuro: lobos.find((l) => !l.claro)!, claro: lobos.find((l) => l.claro)! };
  return cena(
    variante === 0 ? 'arvore_mata' : `arvore_mata_${v}`,
    'prop',
    {
      tronco: mat.madeira('#4E3420'),
      copa: mat.folha(tons[0]),
      copa2: mat.folha(tons[1]),
    },
    [
      tubo('tronco', 'trunk', tronco, 0.26, 'tronco'),
      // base aberta em raiz, fundida ao tronco
      no('raiz', 'trunk', 'organic_sdf', 'ellipsoid', [0.02, 0.04, 0], {
        size: [1.0, 0.6, 1.0],
        material: 'tronco',
        operation: { type: 'smooth_union', target: 'tronco', smoothK: 0.3 },
      }),
      tubo('galho', 'trunk', v === 2 ? [[0.5, 2.0, 0], [-1.0, 3.6, -0.4]] : [[0.1, 2.6, 0], [1.1, 3.8, 0.3]], 0.12, 'tronco'),
      ...lobos.map((l) =>
        no(`copa_${l.id}`, 'foliage', 'organic_sdf', 'ellipsoid', l.p, {
          size: l.s,
          material: l.claro ? 'copa2' : 'copa',
          resolution: 'high',
          ...(l === lider.escuro || l === lider.claro
            ? {}
            : { operation: { type: 'smooth_union' as const, target: `copa_${(l.claro ? lider.claro : lider.escuro).id}`, smoothK: 0.5 } }),
        })
      ),
    ]
  );
}

/** moita de mato: lobos de um mesmo tom fundidos, com um tom mais claro por cima */
export function dslArbusto(cor: string, clara: string, variante = 0): RelationalSceneDSL {
  // [centro, tamanho] de cada lobo: 0 e a moita larga e baixa, 1 a alta e estreita
  const lobos: [V3, V3][] =
    variante === 1
      ? [[[0, 0.42, 0], [1.0, 1.05, 1.0]], [[0.35, 0.3, 0.3], [0.8, 0.6, 0.7]], [[-0.4, 0.55, -0.2], [0.8, 0.9, 0.8]]]
      : [[[0, 0.38, 0], [1.3, 0.85, 1.1]], [[0.55, 0.3, 0.25], [0.9, 0.62, 0.85]], [[-0.5, 0.32, -0.2], [0.95, 0.66, 0.8]]];
  return cena(`arbusto_${cor.slice(1)}_${variante}`, 'prop', { folha: mat.folha(cor), topo: mat.folha(clara) }, [
    no('lobo_a', 'foliage', 'organic_sdf', 'ellipsoid', lobos[0][0], { size: lobos[0][1], material: 'folha', resolution: 'high' }),
    no('lobo_b', 'foliage', 'organic_sdf', 'ellipsoid', lobos[1][0], {
      size: lobos[1][1], material: 'folha', operation: { type: 'smooth_union', target: 'lobo_a', smoothK: 0.2 },
    }),
    no('lobo_c', 'foliage', 'organic_sdf', 'ellipsoid', lobos[2][0], {
      size: lobos[2][1], material: 'folha', operation: { type: 'smooth_union', target: 'lobo_a', smoothK: 0.2 },
    }),
    no('luz_a', 'foliage', 'organic_sdf', 'ellipsoid', [lobos[0][0][0] + 0.12, lobos[0][0][1] + lobos[0][1][1] * 0.32, lobos[0][0][2] - 0.05], {
      size: [lobos[0][1][0] * 0.62, lobos[0][1][1] * 0.5, lobos[0][1][2] * 0.62], material: 'topo', resolution: 'high',
    }),
  ], 'Low-Poly Game', 4000);
}

/**
 * Tufo de capim: laminas triangulares finas que saem de um centro, duas rodas de alturas
 * diferentes. Cada lamina e uma extrusao do hard-surface repetida por matriz radial, e na
 * cena todos os tufos de um bloco viram uma malha so.
 */
export function dslTufo(cor: string, altura = 0.34): RelationalSceneDSL {
  // lamina triangular com a ponta caida para o lado: sai curva, nao uma agulha reta
  const lamina = (id: string, h: number, n: number, raio: number, giro: number): ReturnType<typeof no> =>
    no(id, 'blade', 'hard_surface', 'extrude_profile_2d', [0.0, h / 2, 0], {
      points2d: [[-0.022, 0], [0.022, 0], [h * 0.22, h]],
      profileAxis: 'Z',
      extrudeDepth: 0.01,
      bevelSize: 0,
      rotationDeg: [0, giro, 0],
      radial_array: { count: n, radius: raio, axis: 'y' },
      material: 'capim',
    });
  return cena(`tufo_${cor.slice(1)}_${Math.round(altura * 100)}`, 'prop', { capim: { materialType: 'foliage_matte', color: cor, roughness: 0.95, metalness: 0 } }, [
    lamina('roda_a', altura, 7, 0.07, 0),
    lamina('roda_b', altura * 0.7, 5, 0.03, 25),
  ], 'Low-Poly Game', 1500);
}

/** flores: hastes finas e discos de petala brancos; a cor de cada grupo e sorteada na cena */
export function dslFlores(): RelationalSceneDSL {
  // duas rodas de flores, a de dentro mais baixa: o canteiro nao fica uma fileira de pirulitos
  const haste = (id: string, y: number, extra: NonNullable<Parameters<typeof no>[5]>, interna = false) =>
    no(id, 'flower', 'hard_surface', 'bevel_cylinder', [0, interna ? y * 0.62 : y, 0], {
      ...extra,
      ...(interna ? { height: (extra.height as number) * 0.62 } : {}),
      radial_array: interna ? { count: 4, radius: 0.07, axis: 'y' } : { count: 6, radius: 0.15, axis: 'y' },
    });
  return cena('flores', 'prop', {
    caule: { materialType: 'foliage_matte', color: '#4C8A3C', roughness: 0.9, metalness: 0 },
    flor: { materialType: 'matte_vinyl', color: '#FFFFFF', roughness: 0.7, metalness: 0 },
    miolo: { materialType: 'matte_vinyl', color: '#F2B705', roughness: 0.7, metalness: 0 },
  }, [
    haste('caule', 0.1, { radius: 0.0065, height: 0.2, bevelSize: 0.0005, segments: 6, material: 'caule' }),
    haste('petalas', 0.205, { radius: 0.05, height: 0.016, bevelSize: 0.004, segments: 10, material: 'flor' }),
    haste('miolo', 0.22, { radius: 0.02, height: 0.014, bevelSize: 0.003, segments: 8, material: 'miolo' }),
    haste('caule_i', 0.1, { radius: 0.0065, height: 0.2, bevelSize: 0.0005, segments: 6, material: 'caule' }, true),
    haste('petalas_i', 0.205, { radius: 0.05, height: 0.016, bevelSize: 0.004, segments: 10, material: 'flor' }, true),
    haste('miolo_i', 0.22, { radius: 0.02, height: 0.014, bevelSize: 0.003, segments: 8, material: 'miolo' }, true),
  ], 'Low-Poly Game', 1500);
}

/** toco: base aberta em raiz e o corte do tronco, de madeira clara */
export function dslToco(cor = '#5A3B22'): RelationalSceneDSL {
  return cena('toco', 'prop', { casca: mat.madeira(cor), corte: mat.madeira('#C9A06A') }, [
    no('toco', 'trunk', 'hard_surface', 'lathe_profile', [0, 0.25, 0], {
      points2d: [[0.001, 0], [0.46, 0], [0.38, 0.14], [0.3, 0.32], [0.28, 0.5], [0.001, 0.5]],
      segments: 16,
      material: 'casca',
    }),
    no('corte', 'trunk', 'hard_surface', 'bevel_cylinder', [0, 0.503, 0], { radius: 0.265, height: 0.014, bevelSize: 0.004, segments: 16, material: 'corte' }),
  ], 'Low-Poly Game', 1500);
}

/** tronco caido, deitado no chao */
export function dslTroncoCaido(cor = '#5A3B22'): RelationalSceneDSL {
  return cena('tronco_caido', 'prop', { casca: mat.madeira(cor), corte: mat.madeira('#C9A06A') }, [
    no('tronco', 'trunk', 'hard_surface', 'bevel_cylinder', [0, 0.3, 0], { radius: 0.3, height: 3.4, bevelSize: 0.05, segments: 14, rotationDeg: [0, 0, 90], material: 'casca' }),
    no('corte', 'trunk', 'hard_surface', 'bevel_cylinder', [1.705, 0.3, 0], { radius: 0.27, height: 0.02, bevelSize: 0.004, segments: 14, rotationDeg: [0, 0, 90], material: 'corte' }),
    tubo('galho', 'trunk', [[-0.6, 0.5, 0], [-0.9, 0.95, 0.35], [-1.0, 1.3, 0.5]], 0.07, 'casca'),
  ], 'Low-Poly Game', 2500);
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
      poste: mat.pintado('#2E333B'),
      aco: mat.aco('#AEB6C2'),
      espuma: mat.fosco('#FFC21A', 0.8),
      faixa: mat.fosco(chegada ? '#F4F4F2' : '#E63A1F', 0.6),
      bandeira: mat.fosco(chegada ? '#121316' : '#F4F4F2', 0.6),
      luz: mat.luz(chegada ? '#3DFF8A' : '#FFC21A', 2.5),
    },
    [
      no('poste_d', 'pole', 'hard_surface', 'chamfer_box', [meio, 3, 0], { size: [0.5, 6, 0.5], bevelSize: 0.05, material: 'poste' }),
      no('poste_e', 'pole', 'hard_surface', 'chamfer_box', [-meio, 3, 0], { size: [0.5, 6, 0.5], bevelSize: 0.05, material: 'poste' }),
      // sapata de chao, protetor de espuma amarelo e tarja preta: o pe do arco e onde o
      // piloto bate, entao ele se destaca da mata
      ...[meio, -meio].flatMap((x, i) => {
        const s = i === 0 ? 'd' : 'e';
        return [
          no(`base_${s}`, 'pole', 'hard_surface', 'chamfer_box', [x, 0.09, 0], { size: [1.05, 0.18, 1.05], bevelSize: 0.04, material: 'poste' }),
          no(`espuma_${s}`, 'pad', 'hard_surface', 'chamfer_box', [x, 0.95, 0], { size: [0.9, 1.5, 0.9], bevelSize: 0.14, material: 'espuma' }),
          no(`tarja_${s}`, 'pad', 'hard_surface', 'chamfer_box', [x, 0.85, 0], { size: [0.93, 0.2, 0.93], bevelSize: 0.05, material: 'poste' }),
          no(`capa_${s}`, 'pole', 'hard_surface', 'chamfer_box', [x, 6.1, 0], { size: [0.72, 0.24, 0.72], bevelSize: 0.06, material: 'poste' }),
          no(`mastro_${s}`, 'flag', 'hard_surface', 'bevel_cylinder', [x, 6.95, 0], { radius: 0.025, height: 1.6, bevelSize: 0.005, segments: 10, material: 'aco' }),
          no(`bandeira_${s}`, 'flag', 'hard_surface', 'extrude_profile_2d', [x + (x > 0 ? 0.445 : -0.445), 7.54, 0], {
            points2d: [[0, 0], [0.84, -0.18], [0, -0.42]],
            profileAxis: 'Z',
            extrudeDepth: 0.02,
            bevelSize: 0,
            rotationDeg: [0, x > 0 ? 0 : 180, 0],
            material: 'bandeira',
          }),
        ];
      }),
      // viga de aco no alto, atras da faixa, ligando os dois postes
      no('viga', 'beam', 'hard_surface', 'bevel_cylinder', [0, 6.3, -0.22], { radius: 0.07, height: meio * 2, bevelSize: 0.01, segments: 12, rotationDeg: [0, 0, 90], material: 'aco' }),
      no('faixa', 'banner', 'hard_surface', 'chamfer_box', [0, 5.6, 0], { size: [meio * 2 + 0.5, 1.4, 0.3], bevelSize: 0.04, material: 'faixa' }),
      no('luzes', 'light', 'hard_surface', 'chamfer_box', [0, 4.8, 0.16], { size: [meio * 2 - 0.4, 0.14, 0.08], bevelSize: 0.02, material: 'luz' }),
    ]
  );
}

/**
 * Cabana da largada, toda de hard-surface: o predio parametrico do motor tem telhado e
 * esquadrias de uma cor fixa e escura, e aqui a cabana precisa de telhado de telha, chamine
 * de pedra, varanda e janelas de vidro. A porta fica na face +X (a que olha para a pista).
 */
export function dslCabana(): RelationalSceneDSL {
  const W = 3; // meia largura (x)
  const D = 2.5; // meia profundidade (z)
  const base = 0.5; // topo da fundacao
  const topo = base + 3.0; // topo das paredes
  const calha = topo - 0.32; // y do beiral do telhado no plano que passa pela quina da parede
  const janela = (id: string, x: number, y: number, z: number, lado: 'x' | 'z', luz = false) => {
    const eixoX = lado === 'x';
    return [
      no(`${id}_caixilho`, 'window', 'hard_surface', 'chamfer_box', [x, y, z], {
        size: eixoX ? [0.16, 1.16, 1.06] : [1.06, 1.16, 0.16],
        bevelSize: 0.02,
        material: 'madeira2',
      }),
      // o vidro sai uns dedos alem do caixilho, senao fica escondido atras dele
      no(`${id}_vidro`, 'window', 'hard_surface', 'chamfer_box', [x + (eixoX ? Math.sign(x) * 0.06 : 0), y, z + (eixoX ? 0 : Math.sign(z) * 0.06)], {
        size: eixoX ? [0.16, 1.0, 0.9] : [0.9, 1.0, 0.16],
        bevelSize: 0.01,
        material: luz ? 'luz' : 'vidro',
      }),
    ];
  };
  return cena(
    'cabana_largada',
    'building',
    {
      madeira: mat.madeira('#8A5A33'),
      madeira2: mat.madeira('#5C3A20'),
      deck: mat.madeira('#6B4526'),
      // telha fosca, sem verniz: o verniz refletia o ceu e a deixava arroxeada
      telhado: { materialType: 'matte_vinyl', color: '#A33C24', roughness: 0.55, metalness: 0.05 },
      cumeeira: { materialType: 'matte_vinyl', color: '#6E2417', roughness: 0.55, metalness: 0.05 },
      pedra: mat.pedra('#8A8780'),
      vidro: mat.vidro('#1B2A38'),
      luz: mat.luz('#FFD27A', 1.3),
      porta: mat.pintado('#2F5D4A'),
    },
    [
      // fundacao de pedra, funda o bastante para cobrir a encosta
      no('fundacao', 'floor', 'hard_surface', 'chamfer_box', [0, -0.25, 0], { size: [W * 2 + 0.5, 1.5, D * 2 + 0.5], bevelSize: 0.05, material: 'pedra' }),
      no('paredes', 'wall', 'hard_surface', 'chamfer_box', [0, (base + topo) / 2, 0], { size: [W * 2, topo - base, D * 2], bevelSize: 0.03, material: 'madeira' }),
      // frisos de tabua: faixas salientes que dao a escala das toras
      no('friso', 'wall', 'hard_surface', 'chamfer_box', [0, base + 0.55, 0], {
        size: [W * 2 + 0.06, 0.07, D * 2 + 0.06],
        bevelSize: 0.01,
        linear_array: { count: 4, spacing: 0.62, axis: 'y' },
        material: 'madeira2',
      }),
      // quinas
      ...[[W, D], [-W, D], [W, -D], [-W, -D]].map(([x, z], i) =>
        no(`quina_${i}`, 'wall', 'hard_surface', 'chamfer_box', [x, (base + topo) / 2, z], { size: [0.24, topo - base + 0.04, 0.24], bevelSize: 0.03, material: 'madeira2' })
      ),
      // telhado de duas aguas: uma chapa em chevron (face superior e inferior paralelas)
      no('telhado', 'roof', 'hard_surface', 'extrude_profile_2d', [0, calha + 1.14, 0], {
        points2d: [[-3.75, 0], [0, 2.45], [3.75, 0], [3.75, -0.17], [0, 2.28], [-3.75, -0.17]],
        profileAxis: 'Z',
        extrudeDepth: D * 2 + 0.9,
        bevelSize: 0,
        material: 'telhado',
      }),
      no('cumeeira', 'roof', 'hard_surface', 'chamfer_box', [0, calha + 2.5, 0], { size: [0.34, 0.14, D * 2 + 0.95], bevelSize: 0.03, material: 'cumeeira' }),
      // empenas: o triangulo de parede sob o telhado, nas duas pontas
      ...[D, -D].map((z, i) =>
        no(`empena_${i}`, 'wall', 'hard_surface', 'extrude_profile_2d', [0, topo + 0.98, z], {
          points2d: [[-W, 0], [W, 0], [0, 1.96]],
          profileAxis: 'Z',
          extrudeDepth: 0.22,
          bevelSize: 0,
          material: 'madeira',
        })
      ),
      // chamine de pedra, atravessando o telhado
      no('chamine', 'chimney', 'hard_surface', 'chamfer_box', [-1.8, topo + 1.3, -1.3], { size: [0.78, 2.4, 0.78], bevelSize: 0.04, material: 'pedra' }),
      no('chamine_topo', 'chimney', 'hard_surface', 'chamfer_box', [-1.8, topo + 2.55, -1.3], { size: [0.98, 0.14, 0.98], bevelSize: 0.03, material: 'cumeeira' }),
      // porta e batente na face +X
      no('batente', 'door', 'hard_surface', 'chamfer_box', [W + 0.01, base + 1.17, 0], { size: [0.2, 2.34, 1.3], bevelSize: 0.02, material: 'madeira2' }),
      no('porta', 'door', 'hard_surface', 'chamfer_box', [W + 0.05, base + 1.1, 0], { size: [0.12, 2.2, 1.1], bevelSize: 0.02, material: 'porta' }),
      no('macaneta', 'door', 'hard_surface', 'bevel_cylinder', [W + 0.15, base + 1.1, 0.4], { radius: 0.035, height: 0.08, bevelSize: 0.008, segments: 10, rotationDeg: [0, 0, 90], material: 'cumeeira' }),
      ...janela('j1', W + 0.01, base + 1.7, 1.65, 'x'),
      ...janela('j2', W + 0.01, base + 1.7, -1.65, 'x'),
      ...janela('j3', -W - 0.01, base + 1.7, 1.2, 'x'),
      ...janela('j4', -W - 0.01, base + 1.7, -1.2, 'x'),
      ...janela('j5', 1.4, base + 1.7, D + 0.01, 'z', true),
      ...janela('j6', -1.4, base + 1.7, D + 0.01, 'z'),
      ...janela('j7', 1.4, base + 1.7, -D - 0.01, 'z'),
      ...janela('j8', -1.4, base + 1.7, -D - 0.01, 'z'),
      // varanda: piso, degraus, banco, caixote e barril
      no('varanda', 'floor', 'hard_surface', 'chamfer_box', [W + 1.2, base + 0.04, 0], { size: [2.4, 0.2, D * 2 + 0.3], bevelSize: 0.03, material: 'deck' }),
      no('degrau', 'floor', 'hard_surface', 'chamfer_box', [W + 2.65, base - 0.11, 0], { size: [0.65, 0.22, 2.2], bevelSize: 0.03, material: 'deck' }),
      no('banco_assento', 'prop', 'hard_surface', 'chamfer_box', [W + 0.45, base + 0.55, -1.85], { size: [0.46, 0.07, 1.5], bevelSize: 0.015, material: 'madeira2' }),
      no('banco_perna_a', 'prop', 'hard_surface', 'chamfer_box', [W + 0.45, base + 0.28, -1.3], { size: [0.4, 0.46, 0.07], bevelSize: 0.01, material: 'madeira2' }),
      no('banco_perna_b', 'prop', 'hard_surface', 'chamfer_box', [W + 0.45, base + 0.28, -2.4], { size: [0.4, 0.46, 0.07], bevelSize: 0.01, material: 'madeira2' }),
      no('caixote', 'prop', 'hard_surface', 'chamfer_box', [W + 1.2, base + 0.5, 1.8], { size: [0.7, 0.7, 0.7], bevelSize: 0.03, rotationDeg: [0, 18, 0], material: 'madeira' }),
      no('barril', 'prop', 'hard_surface', 'bevel_cylinder', [W + 1.6, base + 0.64, -1.5], { radius: 0.34, height: 0.9, bevelSize: 0.05, segments: 18, material: 'madeira2' }),
    ],
    'Architectural/Diorama',
    14000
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
export function dslTorcedor(cor: string, variante = 0): RelationalSceneDSL {
  const peles = ['#C98E68', '#8D5A3B', '#F0C8A0', '#6B4630', '#D9A27A'];
  const cabelos = ['#2A1B12', '#7A4A22', '#E2BE78', '#101010', '#8A3A22'];
  const calcas = ['#2B2F38', '#3A4A6B', '#4A3B2B', '#2B2F38', '#5A5F6B'];
  const v = variante % peles.length;
  return cena(
    `torcedor_${cor.slice(1)}_${v}`,
    'character',
    {
      roupa: mat.fosco(cor, 0.8),
      pele: mat.fosco(peles[v], 0.7),
      calca: mat.fosco(calcas[v], 0.8),
      cabelo: mat.fosco(cabelos[v], 0.9),
      bone: mat.fosco(v % 2 ? '#F4F4F2' : '#E63A1F', 0.7),
    },
    [
    // cabelo cobrindo o topo da cabeca e bone nas variantes impares
    no('cabelo', 'hair', 'organic_sdf', 'ellipsoid', [0, 1.7, -0.015], { size: [0.3, 0.27, 0.3], material: v % 2 ? 'bone' : 'cabelo', resolution: 'low' }),
    ...(v % 2 ? [no('aba', 'hair', 'organic_sdf', 'ellipsoid', [0, 1.69, 0.12], { size: [0.22, 0.04, 0.22], material: 'bone', resolution: 'low' })] : []),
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
