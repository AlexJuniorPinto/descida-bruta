import { cena, mat, no } from './dsl';

/**
 * Pecas do piloto. Cada membro e um no proprio do motor, compilado parado; o jogo usa
 * cada malha como osso e move por cinematica inversa (perna no pedal, mao na manopla),
 * em vez de um esqueleto com pele, que o motor nao produz e que pesaria no navegador.
 * Os comprimentos aqui sao os mesmos que o rig usa: mudou um, muda o outro.
 */
export const OSSO = {
  coxa: 0.44,
  canela: 0.44,
  braco: 0.3,
  antebraco: 0.3,
};

/** o torso e o casco carregam o desenho do piloto: ficam com a grade do modelo; o resto
 * (membros, juntas, protecoes) e liso e simples, e cada triangulo dele se repete em seis pilotos */
const GRADE_CHEIA = new Set(['tronco', 'capacete', 'queixeira', 'pala']);

export function dslPiloto() {
  const materiais = {
    camisa: mat.fosco('#E63A1F', 0.75),
    calca: mat.fosco('#22262E', 0.8),
    capacete: mat.pintado('#F4F4F2'),
    viseira: mat.vidro('#151A22'),
    oculos: mat.luz('#FF8A1F', 0.9),
    luva: mat.fosco('#121316', 0.8),
    tenis: mat.borracha('#2A2D33'),
    pele: mat.fosco('#C98E68', 0.7),
    protecao: mat.fosco('#1B1D22', 0.5),
    mochila: mat.fosco('#2A2D33', 0.85),
    alca: mat.fosco('#111215', 0.8),
  };
  const nos = [
      no('tronco', 'torso', 'organic_sdf', 'rounded_box', [0, 0, 0], {
        size: [0.37, 0.5, 0.22],
        cornerRadius: 0.1,
        material: 'camisa',
        resolution: 'high',
      }),
      // ombros: capsula que o rig deita de um ombro ao outro; sem ela o braco saia da quina
      // de uma caixa. Nao e uniao suave com o tronco porque a uniao do motor ignora a
      // rotacao da capsula e o peito virava uma coluna por cima da cabeca
      no('ombros', 'torso', 'organic_sdf', 'capsule', [0, 0, 0], {
        size: [0.15, 0.44, 0.15],
        material: 'camisa',
      }),
      // peitoral de plastico por cima da camisa: o rig o prende ao tronco, que o carrega na
      // inclinacao e no esticar. Um palmo maior que o tronco em largura e fundo, para nao
      // brigar com ele na profundidade
      no('peitoral', 'armor', 'hard_surface', 'chamfer_box', [0, 0.05, 0.004], {
        size: [0.39, 0.27, 0.238],
        bevelSize: 0.07,
        material: 'protecao',
      }),
      // juntas: esfera do mesmo raio do membro, para cotovelo e joelho dobrarem sem vinco
      no('junta_braco', 'joint', 'organic_sdf', 'sphere', [0, 0, 0], { radius: 0.058, material: 'camisa', resolution: 'low' }),
      // cotoveleira de plastico, como a joelheira: o cotovelo e onde a queda machuca
      no('cotoveleira', 'armor', 'organic_sdf', 'ellipsoid', [0, 0, 0], { size: [0.125, 0.15, 0.125], material: 'protecao', resolution: 'low' }),
      // joelheira: o joelho e protecao de plastico, um pouco maior que a perna
      no('junta_perna', 'joint', 'organic_sdf', 'ellipsoid', [0, 0, 0], { size: [0.16, 0.17, 0.17], material: 'protecao', resolution: 'low' }),
      // mochila de hidratacao: o rig cola nas costas do tronco
      no('mochila', 'pack', 'hard_surface', 'chamfer_box', [0, 0, 0], {
        size: [0.24, 0.3, 0.09],
        bevelSize: 0.03,
        material: 'mochila',
      }),
      no('quadril', 'pelvis', 'hard_surface', 'chamfer_box', [0, 0, 0], {
        size: [0.34, 0.2, 0.22],
        bevelSize: 0.07,
        material: 'calca',
      }),
      no('braco', 'limb', 'organic_sdf', 'capsule', [0, 0, 0], {
        size: [0.11, 0.36, 0.11],
        material: 'camisa',
      }),
      no('antebraco', 'limb', 'organic_sdf', 'capsule', [0, 0, 0], {
        size: [0.095, 0.34, 0.095],
        material: 'camisa',
      }),
      // luva: mao fechada na manopla, mais comprida que larga
      no('mao', 'hand', 'organic_sdf', 'ellipsoid', [0, 0, 0], { size: [0.11, 0.1, 0.13], material: 'luva', resolution: 'low' }),
      no('coxa', 'limb', 'organic_sdf', 'capsule', [0, 0, 0], {
        size: [0.15, 0.5, 0.15],
        material: 'calca',
      }),
      no('canela', 'limb', 'organic_sdf', 'capsule', [0, 0, 0], {
        size: [0.12, 0.48, 0.12],
        material: 'calca',
      }),
      no('pe', 'foot', 'hard_surface', 'chamfer_box', [0, 0, 0], {
        size: [0.11, 0.09, 0.26],
        bevelSize: 0.03,
        material: 'tenis',
      }),
      no('pescoco', 'neck', 'organic_sdf', 'capsule', [0, 0, 0], {
        size: [0.1, 0.14, 0.1],
        material: 'pele',
      }),
      // capacete fechado de downhill: casco e queixeira fundidos por uniao suave do SDF
      no('capacete', 'head', 'organic_sdf', 'ellipsoid', [0, 1, 0], {
        size: [0.27, 0.29, 0.31],
        material: 'capacete',
        resolution: 'high',
      }),
      no('queixeira', 'head', 'organic_sdf', 'capsule', [0, 0.93, 0.12], {
        size: [0.2, 0.2, 0.1],
        rotationDeg: [0, 0, 90],
        material: 'capacete',
        operation: { type: 'smooth_union', target: 'capacete', smoothK: 0.05 },
      }),
      no('pala', 'head', 'organic_sdf', 'rounded_box', [0, 1.09, 0.14], {
        size: [0.22, 0.035, 0.12],
        cornerRadius: 0.014,
        rotationDeg: [-18, 0, 0],
        material: 'capacete',
        operation: { type: 'smooth_union', target: 'capacete', smoothK: 0.03 },
      }),
      no('viseira', 'visor', 'organic_sdf', 'rounded_box', [0, 1.02, 0.135], {
        size: [0.2, 0.08, 0.06],
        cornerRadius: 0.025,
        material: 'oculos',
        resolution: 'low',
      }),
      // listra no casco com a cor da camisa: um elipsoide fino cruzando o casco de frente
      // para tras, que fica uns milimetros para fora dele
      no('listra', 'head', 'organic_sdf', 'ellipsoid', [0, 1, 0], {
        size: [0.09, 0.3, 0.32],
        material: 'camisa',
      }),
  ];
  for (const n of nos) if (!GRADE_CHEIA.has(n.id) && !n.resolution) n.resolution = 'low';
  return cena('piloto_downhill', 'character', materiais, nos, 'Stylized/Toy', 12000);
}
