import * as THREE from 'three';
import type { RelationalSceneDSL, RelationalNode, MaterialDefinition } from '@motor/dsl/schema';

/**
 * Ajudantes para escrever DSL relacional sem repetir campos. Os modelos do jogo
 * precisam de posicao exata (a roda tem que girar no eixo, o braco tem que sair do
 * ombro), entao a maior parte dos nos se ancora no mundo por 'center_inside', que no
 * solver poe o centro do no exatamente no offset. Onde a relacao ajuda (pecas em cima
 * de outra), o no usa a relacao do motor de verdade.
 */
export type V3 = [number, number, number];

type Base = Omit<RelationalNode, 'id' | 'role' | 'kernel' | 'primitive'>;

export function no(
  id: string,
  role: string,
  kernel: RelationalNode['kernel'],
  primitive: RelationalNode['primitive'],
  centro: V3,
  extra: Base = {}
): RelationalNode {
  return {
    id,
    role,
    kernel,
    primitive,
    pivot: 'center',
    attachment: { target: 'world', rule: 'center_inside', offset: centro },
    ...extra,
  };
}

/** Tubo por pontos (quadro, garfo, galho). O SDF do motor avalia os pontos em torno do
 * centro do no, entao os pontos sao recentrados aqui e o no vai para o centro deles. */
export function tubo(id: string, role: string, pts: V3[], raio: number, material: string): RelationalNode {
  const min: V3 = [Infinity, Infinity, Infinity];
  const max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const p of pts) {
    for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i], p[i]);
      max[i] = Math.max(max[i], p[i]);
    }
  }
  const c: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  return no(id, role, 'organic_sdf', 'spline_tube', c, {
    points3d: pts.map((p) => [p[0] - c[0], p[1] - c[1], p[2] - c[2]] as V3),
    tubeRadius: raio,
    material,
    resolution: 'high',
  });
}

const EIXO_Y = new THREE.Vector3(0, 1, 0);

/**
 * Barra reta entre dois pontos: um cilindro do hard-surface com as pontas arredondadas,
 * deitado na direcao a-b. Frente ao tubo SDF, que tem grade de 16 a 26 celulas e deixa o
 * tubo fino facetado e caro, o cilindro e liso em qualquer resolucao e tem cerca de uma
 * decima parte dos triangulos. Tubo que dobra vira duas barras.
 */
export function barra(
  id: string,
  role: string,
  a: V3,
  b: V3,
  raio: number,
  material: string,
  /** redonda: pontas arredondadas (para ponta que aparece); senao pontas planas que entram
   * meio raio no que a barra encontra, e dois tubos que dobram se fundem sem gomo */
  opc: { redonda?: boolean } = {},
  extra: Base = {}
): RelationalNode {
  const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const ext = opc.redonda ? 0 : raio * 0.6;
  const comprimento = d.length() + ext * 2;
  d.normalize();
  const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(EIXO_Y, d), 'XYZ');
  const g = 180 / Math.PI;
  return no(id, role, 'hard_surface', 'bevel_cylinder', [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], {
    radius: raio,
    height: comprimento,
    bevelSize: opc.redonda ? raio * 0.34 : raio * 0.08,
    segments: Math.max(8, Math.min(16, Math.round(raio * 520))),
    rotationDeg: [e.x * g, e.y * g, e.z * g],
    material,
    ...extra,
  });
}

export function cena(
  nome: string,
  categoria: string,
  materiais: Record<string, MaterialDefinition>,
  nos: RelationalNode[],
  estilo: RelationalSceneDSL['meta']['style'] = 'Low-Poly Game',
  orcamento = 9000
): RelationalSceneDSL {
  return {
    meta: { name: nome, category: categoria, style: estilo, triangleBudget: orcamento },
    params: {},
    materials: materiais,
    nodes: nos,
  };
}

export const mat = {
  fosco: (color: string, roughness = 0.7): MaterialDefinition => ({ materialType: 'matte_vinyl', color, roughness, metalness: 0.05 }),
  pintado: (color: string): MaterialDefinition => ({ materialType: 'painted_metal', color, roughness: 0.32, metalness: 0.55 }),
  aco: (color = '#B8C0CC'): MaterialDefinition => ({ materialType: 'brushed_steel', color, roughness: 0.3, metalness: 0.85 }),
  borracha: (color = '#18191C'): MaterialDefinition => ({ materialType: 'rubber_matte', color, roughness: 0.9, metalness: 0 }),
  madeira: (color = '#8A5A33'): MaterialDefinition => ({ materialType: 'wood_matte', color, roughness: 0.85, metalness: 0 }),
  folha: (color: string): MaterialDefinition => ({ materialType: 'foliage_matte', color, roughness: 0.9, metalness: 0 }),
  pedra: (color: string): MaterialDefinition => ({ materialType: 'concrete', color, roughness: 0.92, metalness: 0 }),
  luz: (color: string, forca = 2.2): MaterialDefinition => ({ materialType: 'emissive_accent', color, emissive: color, emissiveIntensity: forca, roughness: 0.2 }),
  vidro: (color = '#0E141B'): MaterialDefinition => ({ materialType: 'glass_tinted', color, roughness: 0.08, metalness: 0.3 }),
};
