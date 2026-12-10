import * as THREE from 'three';
import { validateSceneDSL, type RelationalSceneDSL } from '@motor/dsl/schema';
import { solveRelationalScene } from '@motor/solver/constraintSolver';
import { compileHybridScene } from '@motor/engine/sceneCompiler';

/**
 * Ponte com o Motor 3D Relacional. Todo modelo do jogo (bike, piloto, arvore, pedra,
 * rampa, placa, garrafa) nasce de uma DSL relacional validada pelo Zod do motor,
 * resolvida pelo solver de restricoes e compilada pelos tres nucleos (SDF organico,
 * hard-surface com CSG e layout de cena). O jogo so recebe o THREE.Group pronto.
 */
export interface ModeloCompilado {
  raiz: THREE.Group;
  /** Objetos de cada no da DSL, para animar parte por parte (roda, braco, pedivela). */
  nos: Map<string, THREE.Object3D[]>;
}

const cache = new Map<string, Promise<ModeloCompilado>>();

/**
 * 'lod2' (padrao) basta para o que se ve de longe e para o que vira instancia aos montes
 * (arvores, pedras). 'lod1' e para as pecas de destaque, vistas de perto: a bike e o
 * piloto, que a camera nunca larga.
 */
export type DetalheModelo = 'lod1' | 'lod2';

export function compilarModelo(dsl: RelationalSceneDSL, chave = dsl.meta.name, detalhe: DetalheModelo = 'lod2'): Promise<ModeloCompilado> {
  const existente = cache.get(chave);
  if (existente) return existente;
  const p = (async () => {
    const v = validateSceneDSL(dsl);
    if (!v.success || !v.data) {
      throw new Error(`DSL invalida (${dsl.meta.name}): ${v.errors?.join('; ')}`);
    }
    const grafo = solveRelationalScene(v.data);
    const res = await compileHybridScene(v.data, grafo, { sdfQuality: 'preview', lod: detalhe });
    res.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.castShadow = true;
        m.receiveShadow = true;
      }
    });
    return { raiz: res.root, nos: res.nodeObjects };
  })();
  cache.set(chave, p);
  return p;
}

/**
 * Junta toda a geometria de um modelo em uma lista (geometria + material) no espaco do
 * modelo, para virar InstancedMesh: centenas de arvores numa unica chamada de desenho.
 */
export function achatarModelo(raiz: THREE.Object3D): { geo: THREE.BufferGeometry; mat: THREE.Material }[] {
  raiz.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(raiz.matrixWorld).invert();
  const partes: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  raiz.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const im = o as THREE.InstancedMesh;
    const mat = Array.isArray(m.material) ? m.material[0] : m.material;
    const base = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld);
    if (im.isInstancedMesh) {
      const mi = new THREE.Matrix4();
      for (let i = 0; i < im.count; i++) {
        im.getMatrixAt(i, mi);
        const g = m.geometry.clone();
        g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(base, mi));
        partes.push({ geo: g, mat });
      }
    } else {
      const g = m.geometry.clone();
      g.applyMatrix4(base);
      partes.push({ geo: g, mat });
    }
  });
  return partes;
}

/**
 * Simplifica uma malha do motor por agrupamento de vertices numa grade: rapido, sem
 * dependencia, e bom o bastante para arvore e pedra vistas de longe ou na neblina.
 * O detalhe perto da camera continua sendo a malha original do motor.
 */
export function decimar(geo: THREE.BufferGeometry, cel: number): THREE.BufferGeometry {
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const idx = geo.index ? (geo.index.array as ArrayLike<number>) : Array.from({ length: pos.count }, (_, i) => i);
  const mapa = new Map<string, number>();
  const soma: number[] = [];
  const cont: number[] = [];
  const novoDe = new Int32Array(pos.count);
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const k = `${Math.round(x / cel)},${Math.round(y / cel)},${Math.round(z / cel)}`;
    let n = mapa.get(k);
    if (n === undefined) {
      n = cont.length;
      mapa.set(k, n);
      soma.push(0, 0, 0);
      cont.push(0);
    }
    soma[n * 3] += x;
    soma[n * 3 + 1] += y;
    soma[n * 3 + 2] += z;
    cont[n]++;
    novoDe[i] = n;
  }
  const p = new Float32Array(cont.length * 3);
  for (let n = 0; n < cont.length; n++) {
    p[n * 3] = soma[n * 3] / cont[n];
    p[n * 3 + 1] = soma[n * 3 + 1] / cont[n];
    p[n * 3 + 2] = soma[n * 3 + 2] / cont[n];
  }
  const tris: number[] = [];
  const vistos = new Set<string>();
  for (let t = 0; t < idx.length; t += 3) {
    const a = novoDe[idx[t]];
    const b = novoDe[idx[t + 1]];
    const c = novoDe[idx[t + 2]];
    if (a === b || b === c || a === c) continue;
    const ch = [a, b, c].sort((u, v) => u - v).join(',');
    if (vistos.has(ch)) continue;
    vistos.add(ch);
    tris.push(a, b, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setIndex(tris);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
