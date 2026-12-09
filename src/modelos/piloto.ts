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

export function dslPiloto() {
  return cena(
    'piloto_downhill',
    'character',
    {
      camisa: mat.fosco('#E63A1F', 0.75),
      calca: mat.fosco('#22262E', 0.8),
      capacete: mat.pintado('#F4F4F2'),
      viseira: mat.vidro('#151A22'),
      oculos: mat.luz('#FF8A1F', 0.9),
      luva: mat.fosco('#121316', 0.8),
      tenis: mat.borracha('#2A2D33'),
      pele: mat.fosco('#C98E68', 0.7),
    },
    [
      no('tronco', 'torso', 'organic_sdf', 'rounded_box', [0, 0, 0], {
        size: [0.38, 0.52, 0.22],
        cornerRadius: 0.09,
        material: 'camisa',
        resolution: 'high',
      }),
      no('quadril', 'pelvis', 'organic_sdf', 'rounded_box', [0, 0, 0], {
        size: [0.34, 0.2, 0.22],
        cornerRadius: 0.08,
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
      no('mao', 'hand', 'organic_sdf', 'sphere', [0, 0, 0], { radius: 0.055, material: 'luva' }),
      no('coxa', 'limb', 'organic_sdf', 'capsule', [0, 0, 0], {
        size: [0.15, 0.5, 0.15],
        material: 'calca',
      }),
      no('canela', 'limb', 'organic_sdf', 'capsule', [0, 0, 0], {
        size: [0.12, 0.48, 0.12],
        material: 'calca',
      }),
      no('pe', 'foot', 'organic_sdf', 'rounded_box', [0, 0, 0], {
        size: [0.11, 0.09, 0.26],
        cornerRadius: 0.04,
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
      no('pala', 'head', 'organic_sdf', 'rounded_box', [0, 1.13, 0.15], {
        size: [0.2, 0.02, 0.12],
        cornerRadius: 0.008,
        rotationDeg: [-14, 0, 0],
        material: 'capacete',
        operation: { type: 'smooth_union', target: 'capacete', smoothK: 0.03 },
      }),
      no('viseira', 'visor', 'organic_sdf', 'rounded_box', [0, 1.02, 0.135], {
        size: [0.2, 0.08, 0.06],
        cornerRadius: 0.025,
        material: 'oculos',
      }),
    ],
    'Stylized/Toy',
    12000
  );
}
