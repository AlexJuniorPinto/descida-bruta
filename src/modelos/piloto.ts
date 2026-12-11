import { cena, mat, no } from './dsl';

/**
 * Piloto de downhill com capacete full-face esculpido (casco aero, abertura real de oculos
 * por smooth_subtract, queixeira em V com grade, pala curvada por extrude_profile_2d,
 * spoiler traseiro, oculos curvos e faixa rente ao casco) e ligamentos continuos
 * (membros com calotas semiesfericas nas duas pontas + esferas de quadril/ombro/tornozelo
 * + joelheiras e cotoveleiras orientadas pela bissetriz da dobra).
 *
 * Os comprimentos de OSSO aqui sao os mesmos que o rig usa na cinematica inversa.
 */
export const OSSO = {
  coxa: 0.44,
  canela: 0.44,
  braco: 0.3,
  antebraco: 0.3,
};

/**
 * Perfil de revolucao (raio, y) para membro anatomico com calotas arredondadas simetricas
 * alem dos centros das juntas (-L/2 e +L/2). Assim o centro da malha continua exatamente no
 * meio do osso (geo.center() nao desloca o pivo) e as pontas entram dentro das juntas como
 * rotulas continuas, sem afinar em ponta nem abrir fresta em qualquer angulo de dobra.
 */
function perfilMembro(compOsso: number, cap: number, secoes: [number, number][]): [number, number][] {
  const meia = compOsso / 2;
  const rIni = secoes[0][1];
  const rFim = secoes[secoes.length - 1][1];
  const pts: [number, number][] = [];
  // calota proximal (entra na junta A)
  const passosCap = 3;
  for (let i = 0; i < passosCap; i++) {
    const a = (i / passosCap) * (Math.PI / 2);
    pts.push([Math.max(0.001, rIni * Math.sin(a)), -meia - cap * Math.cos(a)]);
  }
  // corpo muscular entre as juntas
  for (const [f, r] of secoes) {
    pts.push([r, -meia + f * compOsso]);
  }
  // calota distal (entra na junta B)
  for (let i = 1; i <= passosCap; i++) {
    const a = (i / passosCap) * (Math.PI / 2);
    pts.push([Math.max(0.001, rFim * Math.cos(a)), meia + cap * Math.sin(a)]);
  }
  return pts;
}

/**
 * Extrusao lateral (profileAxis: 'X') a partir de coordenadas absolutas [z, dy] relativas
 * ao centro da cabeca (y = 1.0). Centraliza automaticamente o perfil para que o geo.center()
 * do motor posicione cada vertice exatamente na coordenada desenhada.
 */
function perfilLateral(
  id: string,
  role: string,
  x: number,
  ptsZY: [number, number][],
  largura: number,
  bevel: number,
  material: string
) {
  let minZ = Infinity, maxZ = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const [z, y] of ptsZY) {
    if (z < minZ) minZ = z;
    if (z > maxZ) maxZ = z;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  const cz = (minZ + maxZ) / 2;
  const cy = (minY + maxY) / 2;
  return no(id, role, 'hard_surface', 'extrude_profile_2d', [x, 1.0 + cy, cz], {
    points2d: ptsZY.map(([z, y]) => [z - cz, y - cy]),
    extrudeDepth: largura,
    profileAxis: 'X',
    bevelSize: bevel,
    cornerRadius: bevel * 0.85,
    material,
  });
}

const GRADE_CHEIA = new Set(['tronco', 'peito_sup']);

export function dslPiloto() {
  const materiais = {
    camisa: mat.fosco('#E63A1F', 0.72),
    calca: mat.fosco('#22262E', 0.8),
    capacete: mat.pintado('#F4F4F2'),
    lente: { materialType: 'brushed_steel' as const, color: '#DCE6F2', roughness: 0.07, metalness: 0.92 },
    metal: mat.aco('#C8D0DC'),
    detalhe: mat.fosco('#F2F4F7', 0.55),
    luva: mat.fosco('#121316', 0.78),
    tenis: mat.borracha('#24272D'),
    sola: mat.borracha('#C79A63'),
    pele: mat.fosco('#C98E68', 0.7),
    protecao: mat.fosco('#16181C', 0.52),
    mochila: mat.fosco('#252930', 0.82),
    alca: mat.fosco('#111215', 0.8),
  };

  const nos = [
    // ---- torso atletico em V + cintura continua com o quadril ----
    no('tronco', 'torso', 'organic_sdf', 'rounded_box', [0, 0, 0], {
      size: [0.34, 0.5, 0.215],
      cornerRadius: 0.09,
      material: 'camisa',
      resolution: 'high',
    }),
    no('peito_sup', 'torso', 'organic_sdf', 'ellipsoid', [0, 0.145, 0.006], {
      size: [0.43, 0.255, 0.248],
      material: 'camisa',
      operation: { type: 'smooth_union', target: 'tronco', smoothK: 0.06 },
      resolution: 'high',
    }),
    // barra de ombros suave ligando trapezio aos deltoides
    no('ombros', 'torso', 'organic_sdf', 'capsule', [0, 0, 0], {
      size: [0.145, 0.41, 0.145],
      material: 'camisa',
    }),
    // peitoral / roost guard moldado por cima da camisa
    no('peitoral', 'armor', 'hard_surface', 'chamfer_box', [0, 0.08, 0.014], {
      size: [0.38, 0.24, 0.235],
      bevelSize: 0.06,
      material: 'protecao',
    }),
    // protetor cervical (neck brace estilo Leatt, montado independente na base do pescoco)
    no('colar_cervical', 'armor', 'hard_surface', 'chamfer_box', [0, 0, 0], {
      size: [0.265, 0.044, 0.255],
      bevelSize: 0.018,
      material: 'protecao',
    }),
    // cintura / faixa lombar que fecha a transicao camisa-calca em qualquer inclinacao
    no('cintura', 'pelvis', 'organic_sdf', 'ellipsoid', [0, 0, 0], {
      size: [0.355, 0.15, 0.235],
      material: 'camisa',
      resolution: 'low',
    }),
    // mochila de hidratacao compacta + protetor de coluna
    no('mochila', 'pack', 'hard_surface', 'chamfer_box', [0, 0, 0], {
      size: [0.22, 0.34, 0.085],
      bevelSize: 0.032,
      material: 'mochila',
    }),
    no('protetor_costas', 'armor', 'hard_surface', 'chamfer_box', [0, -0.02, -0.036], {
      size: [0.14, 0.26, 0.035],
      bevelSize: 0.014,
      material: 'protecao',
    }),
    // quadril (bermuda/calca de DH) arredondado para acoplar nas ancas sem degrau
    no('quadril', 'pelvis', 'hard_surface', 'chamfer_box', [0, 0, 0], {
      size: [0.355, 0.21, 0.235],
      bevelSize: 0.08,
      material: 'calca',
    }),

    // ---- membros anatomicos com calotas semiesfericas nas juntas (zero fresta nas dobras) ----
    no('braco', 'limb', 'hard_surface', 'lathe_profile', [0, 0, 0], {
      points2d: perfilMembro(OSSO.braco, 0.056, [
        [0.0, 0.064],
        [0.28, 0.065],
        [0.65, 0.057],
        [1.0, 0.052],
      ]),
      segments: 10,
      material: 'camisa',
    }),
    no('antebraco', 'limb', 'hard_surface', 'lathe_profile', [0, 0, 0], {
      points2d: perfilMembro(OSSO.antebraco, 0.046, [
        [0.0, 0.052],
        [0.24, 0.055],
        [0.62, 0.046],
        [1.0, 0.039],
      ]),
      segments: 10,
      material: 'camisa',
    }),
    no('coxa', 'limb', 'hard_surface', 'lathe_profile', [0, 0, 0], {
      points2d: perfilMembro(OSSO.coxa, 0.072, [
        [0.0, 0.092],
        [0.26, 0.097],
        [0.62, 0.085],
        [1.0, 0.068],
      ]),
      segments: 12,
      material: 'calca',
    }),
    no('canela', 'limb', 'hard_surface', 'lathe_profile', [0, 0, 0], {
      points2d: perfilMembro(OSSO.canela, 0.058, [
        [0.0, 0.068],
        [0.28, 0.073],
        [0.62, 0.062],
        [1.0, 0.049],
      ]),
      segments: 12,
      material: 'calca',
    }),

    // ---- ligamentos e protecoes articuladas ----
    // rotulas de cor da roupa fecham ombro, anca e tornozelo; protecoes de plastico vestem
    // por fora do cotovelo e do joelho acompanhando a bissetriz da dobradura
    no('junta_ombro', 'joint', 'organic_sdf', 'sphere', [0, 0, 0], { radius: 0.068, material: 'camisa', resolution: 'low' }),
    no('junta_anca', 'joint', 'organic_sdf', 'sphere', [0, 0, 0], { radius: 0.092, material: 'calca', resolution: 'low' }),
    no('junta_cotovelo', 'joint', 'organic_sdf', 'sphere', [0, 0, 0], { radius: 0.054, material: 'camisa', resolution: 'low' }),
    no('junta_joelho', 'joint', 'organic_sdf', 'sphere', [0, 0, 0], { radius: 0.07, material: 'calca', resolution: 'low' }),
    no('junta_tornozelo', 'joint', 'organic_sdf', 'sphere', [0, 0, 0], { radius: 0.052, material: 'tenis', resolution: 'low' }),
    // cotoveleira e joelheira moldadas (casca fina orientada para fora da dobra no rig)
    no('cotoveleira', 'armor', 'hard_surface', 'chamfer_box', [0, 0, 0], {
      size: [0.095, 0.135, 0.055],
      bevelSize: 0.024,
      material: 'protecao',
    }),
    no('joelheira', 'armor', 'hard_surface', 'chamfer_box', [0, 0, 0], {
      size: [0.125, 0.17, 0.068],
      bevelSize: 0.028,
      material: 'protecao',
    }),

    // ---- luva com punho sobreposto (fecha o pulso sem folga) e tenis com colar de tornozelo ----
    no('mao', 'hand', 'hard_surface', 'chamfer_box', [0, 0, 0], {
      size: [0.094, 0.084, 0.125],
      bevelSize: 0.032,
      material: 'luva',
    }),
    no('punho', 'hand', 'hard_surface', 'bevel_cylinder', [0, 0, -0.055], {
      radius: 0.044,
      height: 0.07,
      bevelSize: 0.008,
      segments: 10,
      rotationDeg: [90, 0, 0],
      material: 'luva',
    }),
    no('pe', 'foot', 'hard_surface', 'chamfer_box', [0, 0, 0], {
      size: [0.106, 0.084, 0.255],
      bevelSize: 0.028,
      material: 'tenis',
    }),
    no('sola_pe', 'foot', 'hard_surface', 'chamfer_box', [0, -0.042, 0.004], {
      size: [0.112, 0.024, 0.262],
      bevelSize: 0.008,
      material: 'sola',
    }),
    no('pescoco', 'neck', 'organic_sdf', 'capsule', [0, 0, 0], {
      size: [0.105, 0.19, 0.105],
      material: 'pele',
    }),

    // ---- capacete full-face motocross/DH (silhueta angular da referencia: pala longa alta,
    // queixeira estendida em bico, casco traseiro facetado, oculos espelhados e faixa larga) ----
    // 1) casco superior e traseira facetada (hard-surface nitido em qualquer LOD, com recorte real dos olhos)
    perfilLateral(
      'capacete',
      'head',
      0,
      [
        [0.112, 0.056],
        [0.092, 0.106],
        [0.022, 0.138],
        [-0.078, 0.132],
        [-0.148, 0.092],
        [-0.166, 0.014],
        [-0.156, -0.058],
        [-0.132, -0.102],
        [-0.032, -0.118],
        [0.034, -0.054],
        [0.044, 0.046],
      ],
      0.242,
      0.034,
      'capacete'
    ),
    // 2) laterais da mandibula estendendo-se para frente e para baixo (deixando o vao aberto para os oculos)
    ...([1, -1] as const).map((s) =>
      perfilLateral(
        s > 0 ? 'queixeira_e' : 'queixeira_d',
        'head',
        s * 0.095,
        [
          [-0.122, -0.098],
          [0.045, -0.126],
          [0.188, -0.14],
          [0.232, -0.104],
          [0.216, -0.058],
          [0.152, -0.042],
          [0.052, -0.048],
          [-0.042, -0.018],
          [-0.115, -0.036],
        ],
        0.052,
        0.013,
        'capacete'
      )
    ),
    // 3) bico angular da queixeira na frente (com elevacao no nariz sob os oculos)
    perfilLateral(
      'queixeira_bico',
      'head',
      0,
      [
        [0.132, -0.134],
        [0.194, -0.14],
        [0.24, -0.102],
        [0.222, -0.056],
        [0.172, -0.036],
        [0.132, -0.068],
      ],
      0.168,
      0.02,
      'capacete'
    ),
    // 4) pala longa alta de motocross (avanca alem dos oculos ate alinhar com o bico da queixeira)
    perfilLateral(
      'pala',
      'head',
      0,
      [
        [-0.058, 0.132],
        [0.055, 0.148],
        [0.165, 0.155],
        [0.258, 0.158],
        [0.252, 0.132],
        [0.155, 0.112],
        [0.065, 0.105],
        [-0.048, 0.114],
      ],
      0.224,
      0.01,
      'capacete'
    ),
    // abas laterais da pala descendo ate as temporas + parafusos metalicos de ajuste
    ...([1, -1] as const).flatMap((s) => {
      const suf = s > 0 ? 'e' : 'd';
      return [
        perfilLateral(
          `asa_pala_${suf}`,
          'head',
          s * 0.116,
          [
            [-0.088, 0.06],
            [0.055, 0.068],
            [0.075, 0.122],
            [-0.035, 0.128],
          ],
          0.022,
          0.005,
          'capacete'
        ),
        no(`parafuso_${suf}`, 'head', 'hard_surface', 'bevel_cylinder', [s * 0.128, 1.076, -0.036], {
          radius: 0.013,
          height: 0.012,
          bevelSize: 0.003,
          segments: 8,
          rotationDeg: [0, 0, 90],
          material: 'metal',
        }),
      ];
    }),
    // 5) acabamento de borracha na borda inferior + grade na ponta da queixeira + entrada de ar na testa
    ...([1, -1] as const).map((s) =>
      perfilLateral(
        s > 0 ? 'borda_base_e' : 'borda_base_d',
        'head',
        s * 0.102,
        [
          [-0.134, -0.108],
          [0.045, -0.133],
          [0.188, -0.146],
          [0.188, -0.133],
          [0.045, -0.12],
          [-0.13, -0.095],
        ],
        0.028,
        0.005,
        'protecao'
      )
    ),
    no('borda_base_t', 'head', 'hard_surface', 'chamfer_box', [0, 0.896, -0.136], {
      size: [0.215, 0.02, 0.032],
      bevelSize: 0.006,
      material: 'protecao',
    }),
    no('grade_queixo', 'head', 'hard_surface', 'chamfer_box', [0, 0.898, 0.234], {
      size: [0.082, 0.044, 0.02],
      bevelSize: 0.007,
      rotationDeg: [22, 0, 0],
      material: 'protecao',
    }),
    no('respiro_testa', 'head', 'hard_surface', 'chamfer_box', [0, 1.084, 0.105], {
      size: [0.115, 0.018, 0.026],
      bevelSize: 0.006,
      material: 'protecao',
    }),
    // 6) fundo escuro da cavidade + oculos MX curvos com lente espelhada + ponte nasal colorida
    no('forro_olhos', 'visor', 'hard_surface', 'chamfer_box', [0, 1.006, 0.048], {
      size: [0.195, 0.106, 0.06],
      bevelSize: 0.02,
      material: 'protecao',
    }),
    no('viseira', 'visor', 'hard_surface', 'bevel_cylinder', [0, 1.008, 0.052], {
      radius: 0.096,
      height: 0.076,
      bevelSize: 0.005,
      segments: 14,
      material: 'lente',
    }),
    no('oculos_topo', 'visor', 'hard_surface', 'bevel_cylinder', [0, 1.048, 0.052], {
      radius: 0.102,
      height: 0.017,
      bevelSize: 0.004,
      segments: 14,
      material: 'protecao',
    }),
    no('oculos_base', 'visor', 'hard_surface', 'bevel_cylinder', [0, 0.968, 0.052], {
      radius: 0.102,
      height: 0.017,
      bevelSize: 0.004,
      segments: 14,
      material: 'protecao',
    }),
    no('oculos_e', 'visor', 'hard_surface', 'chamfer_box', [0.106, 1.008, 0.076], {
      size: [0.028, 0.086, 0.044],
      bevelSize: 0.008,
      material: 'protecao',
    }),
    no('oculos_d', 'visor', 'hard_surface', 'chamfer_box', [-0.106, 1.008, 0.076], {
      size: [0.028, 0.086, 0.044],
      bevelSize: 0.008,
      material: 'protecao',
    }),
    // detalhe triangular na ponte do nariz (como o detalhe verde na foto, na cor da camisa do piloto)
    no('nariz_oculos', 'visor', 'hard_surface', 'chamfer_box', [0, 0.968, 0.145], {
      size: [0.046, 0.026, 0.032],
      bevelSize: 0.008,
      rotationDeg: [18, 0, 0],
      material: 'camisa',
    }),
    // 7) faixa elastica larga dos oculos correndo rente as laterais e atras, com grafismo lateral e clipe traseiro
    ...([1, -1] as const).flatMap((s) => {
      const suf = s > 0 ? 'e' : 'd';
      return [
        no(`faixa_${suf}`, 'visor', 'hard_surface', 'chamfer_box', [s * 0.124, 1.008, -0.042], {
          size: [0.014, 0.048, 0.244],
          bevelSize: 0.004,
          material: 'protecao',
        }),
        no(`faixa_logo_${suf}`, 'visor', 'hard_surface', 'chamfer_box', [s * 0.132, 1.008, -0.068], {
          size: [0.004, 0.018, 0.095],
          bevelSize: 0.001,
          material: 'detalhe',
        }),
      ];
    }),
    no('faixa_tras', 'visor', 'hard_surface', 'chamfer_box', [0, 1.008, -0.166], {
      size: [0.248, 0.048, 0.018],
      bevelSize: 0.007,
      material: 'protecao',
    }),
    no('clipe_faixa', 'visor', 'hard_surface', 'chamfer_box', [0, 1.008, -0.172], {
      size: [0.026, 0.056, 0.02],
      bevelSize: 0.006,
      material: 'metal',
    }),
    // listra central discreta no topo e traseira do casco na cor da camisa
    perfilLateral(
      'listra',
      'head',
      0,
      [
        [0.02, 0.141],
        [-0.08, 0.136],
        [-0.152, 0.094],
        [-0.169, 0.036],
        [-0.155, 0.036],
        [-0.14, 0.086],
        [-0.075, 0.124],
        [0.02, 0.128],
      ],
      0.044,
      0.006,
      'camisa'
    ),
  ];

  for (const n of nos) if (!GRADE_CHEIA.has(n.id) && !n.resolution) n.resolution = 'low';
  return cena('piloto_downhill', 'character', materiais, nos, 'Stylized/Toy', 15000);
}
