import * as THREE from 'three';
import { PALETAS, type Mundo, type PaletaMundo } from '../dados';
import { achatarModelo, compilarModelo, decimar } from '../motor';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import {
  dslArbusto, dslArco, dslArvoreMata, dslCasa, dslPosteLuz, dslArvoreSeca, dslCabana, dslCacto, dslFardo, dslFlores, dslItem, dslPedra, dslPinheiro, dslPlaca, dslPoste, dslToco, dslTorcedor, dslTroncoCaido, dslTufo,
} from '../modelos/cenario';
import { ehToque } from '../ui/toque';
import type { RelationalSceneDSL } from '@motor/dsl/schema';
import { clamp, fbm2, rng, ruido2, smooth } from '../util';
import { Dica, PASSO, Pista, type Caminho } from './pista';

export interface Colisor {
  x: number;
  z: number;
  r: number;
  /** altura do topo: quem passa voando por cima nao bate */
  topo: number;
  /** fardo e macio: segura e freia, mas nao derruba */
  tipo: 'arvore' | 'pedra' | 'casa' | 'poste' | 'placa' | 'arco' | 'fardo';
}

export class GradeColisao {
  private mapa = new Map<number, Colisor[]>();
  private chave(ix: number, iz: number) {
    return ix * 73856093 + iz * 19349663;
  }
  add(c: Colisor) {
    const k = this.chave(Math.floor(c.x / 8), Math.floor(c.z / 8));
    const l = this.mapa.get(k);
    if (l) l.push(c);
    else this.mapa.set(k, [c]);
  }
  perto(x: number, z: number, saida: Colisor[]) {
    saida.length = 0;
    const ix = Math.floor(x / 8);
    const iz = Math.floor(z / 8);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const l = this.mapa.get(this.chave(ix + a, iz + b));
        if (l) for (const c of l) saida.push(c);
      }
    return saida;
  }
}

export type TipoItem = 'folego' | 'adrenalina' | 'saude' | 'garrafa';
export interface Item {
  tipo: TipoItem;
  x: number;
  y: number;
  z: number;
  ativo: boolean;
  volta: number;
  obj: THREE.Object3D;
}

interface Torcida {
  malha: THREE.InstancedMesh[];
  base: THREE.Matrix4[];
  fase: number[];
}

export class Cenario {
  grupo = new THREE.Group();
  colisao = new GradeColisao();
  itens: Item[] = [];
  sol!: THREE.DirectionalLight;
  paleta: PaletaMundo;
  /** cada bloco pode ter uma versao de longe (simplificada) que troca com a distancia */
  blocos: { obj: THREE.Object3D; cx: number; cz: number; longe?: THREE.Object3D; alcance?: number }[] = [];
  torcidas: Torcida[] = [];
  ceu: THREE.Mesh | null = null;
  particulas!: THREE.Points;
  private tempo = 0;
  private tempoTorcida = 0;
  luzesArco: THREE.Object3D[] = [];
  lava: THREE.MeshBasicMaterial | null = null;
  /** quanto do reflexo do ceu (scene.environment) entra na luz; a luz hemisferica cobre o resto */
  intensidadeAmbiente = 0.75;

  constructor(public pista: Pista) {
    this.paleta = PALETAS[pista.def.mundo];
  }

  atualizar(dt: number, cam: THREE.Vector3, alvo: THREE.Vector3, cam2?: THREE.Vector3) {
    this.tempo += dt;
    this.ceu?.position.copy(cam);
    if (this.ceu) (this.ceu.material as THREE.ShaderMaterial).uniforms.tempo.value = this.tempo;
    // sombra acompanha o jogador: caixa pequena, sombra nitida
    this.sol.position.set(alvo.x + 40, alvo.y + 70, alvo.z + 25);
    this.sol.target.position.copy(alvo);
    this.sol.target.updateMatrixWorld();
    const longe = this.paleta.neblinaLonge + 90;
    for (const b of this.blocos) {
      // no duelo vale a camera mais perto: cada metade da tela ve o seu detalhe
      const d = Math.min(Math.hypot(b.cx - cam.x, b.cz - cam.z), cam2 ? Math.hypot(b.cx - cam2.x, b.cz - cam2.z) : Infinity);
      if (b.longe) {
        const perto = d < 66;
        b.obj.visible = perto;
        b.longe.visible = !perto && d < longe;
      } else b.obj.visible = d < (b.alcance ?? longe);
    }
    for (const it of this.itens) {
      if (!it.ativo) {
        it.volta -= dt;
        if (it.volta <= 0) {
          it.ativo = true;
          it.obj.visible = true;
        }
        continue;
      }
      it.obj.rotation.y += dt * 2.2;
      it.obj.position.y = it.y + 0.9 + Math.sin(this.tempo * 3 + it.x) * 0.15;
    }
    this.tempoTorcida += dt;
    if (this.tempoTorcida >= 0.04) {
      this.tempoTorcida = 0;
      const m = new THREE.Matrix4();
      const t = new THREE.Matrix4();
      for (const tc of this.torcidas) {
        for (let i = 0; i < tc.base.length; i++) {
          const pulo = Math.max(0, Math.sin(this.tempo * 7 + tc.fase[i])) * 0.35;
          t.makeTranslation(0, pulo, 0);
          m.multiplyMatrices(t, tc.base[i]);
          for (const im of tc.malha) im.setMatrixAt(i, m);
        }
        for (const im of tc.malha) im.instanceMatrix.needsUpdate = true;
      }
    }
    // particulas do ambiente seguem a camera e caem
    const pos = this.particulas.geometry.attributes.position as THREE.BufferAttribute;
    const arr = pos.array as Float32Array;
    const mundo = this.pista.def.mundo;
    const vel = mundo === 'neve' ? -1.6 : mundo === 'vulcao' ? 1.4 : mundo === 'canion' ? -0.15 : -0.5;
    for (let i = 0; i < arr.length; i += 3) {
      arr[i + 1] += vel * dt;
      arr[i] += Math.sin(this.tempo + i) * dt * 0.4;
      const dx = arr[i] - cam.x;
      const dy = arr[i + 1] - cam.y;
      const dz = arr[i + 2] - cam.z;
      if (dx * dx + dz * dz > 40 * 40 || Math.abs(dy) > 18) {
        arr[i] = cam.x + (Math.random() - 0.5) * 70;
        arr[i + 1] = cam.y + (vel > 0 ? -16 : 16) * Math.random();
        arr[i + 2] = cam.z + (Math.random() - 0.5) * 70;
      }
    }
    pos.needsUpdate = true;
    if (this.lava) this.lava.color.setHSL(0.04 + Math.sin(this.tempo * 2.1) * 0.012, 1, 0.5 + Math.sin(this.tempo * 3.3) * 0.06);
    for (const l of this.luzesArco) {
      l.visible = Math.sin(this.tempo * 8) > -0.2;
    }
  }
}

// ---------------- construcao ----------------

function texturaRuido(tons: number, contraste: number): THREE.CanvasTexture {
  const tam = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = tam;
  const ctx = cv.getContext('2d')!;
  const img = ctx.createImageData(tam, tam);
  for (let y = 0; y < tam; y++)
    for (let x = 0; x < tam; x++) {
      // ruido periodico: o ladrilho nao mostra emenda
      const v =
        fbm2((x / tam) * 8, (y / tam) * 8, tons, 3) * 0.6 +
        ruido2((x / tam) * 64 % 64, (y / tam) * 64 % 64, tons + 9) * 0.4;
      const c = Math.round(255 * clamp(1 - contraste + v * contraste * 1.2, 0, 1));
      const i = (y * tam + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = c;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** nuvens de cada mundo: cor, cobertura (0 a 1) e a cor do lado de baixo, que pega a luz do chao */
const NUVENS: Record<Mundo, { cor: string; baixo: string; cobertura: number }> = {
  mata: { cor: '#FFFFFF', baixo: '#B9C9D8', cobertura: 0.62 },
  canion: { cor: '#FFF3E0', baixo: '#E8C9A0', cobertura: 0.3 },
  neve: { cor: '#F4F7FB', baixo: '#AFC0D2', cobertura: 0.7 },
  cidade: { cor: '#FFF6EA', baixo: '#CDBFAE', cobertura: 0.5 },
  vulcao: { cor: '#3A1D24', baixo: '#7A2A22', cobertura: 0.7 },
};

function ceu(p: PaletaMundo, mundo: Mundo): THREE.Mesh {
  // raio menor que o plano distante da camera e centro na camera (Cenario.atualizar): com a
  // pista longa e funda, a cupula parada na largada ficava para tras e o fim do mundo
  // aparecia como parede cinza
  const geo = new THREE.SphereGeometry(1000, 20, 12);
  const nv = NUVENS[mundo];
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      alto: { value: new THREE.Color(p.ceuAlto) },
      baixo: { value: new THREE.Color(p.ceuBaixo) },
      sol: { value: new THREE.Color(p.sol) },
      dirSol: { value: new THREE.Vector3(0.45, 0.62, 0.3).normalize() },
      tempo: { value: 0 },
      corNuvem: { value: new THREE.Color(nv.cor) },
      baixoNuvem: { value: new THREE.Color(nv.baixo) },
      cobertura: { value: nv.cobertura },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); vec4 p = modelViewMatrix*vec4(position,1.0); gl_Position = projectionMatrix*p; gl_Position.z = gl_Position.w; }`,
    fragmentShader: `uniform vec3 alto; uniform vec3 baixo; uniform vec3 sol; uniform vec3 dirSol; uniform float tempo;
      uniform vec3 corNuvem; uniform vec3 baixoNuvem; uniform float cobertura; varying vec3 vDir;
      float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
      float rv(vec2 p){ vec2 i=floor(p); vec2 f=fract(p); f=f*f*(3.0-2.0*f);
        return mix(mix(h21(i),h21(i+vec2(1.0,0.0)),f.x), mix(h21(i+vec2(0.0,1.0)),h21(i+vec2(1.0,1.0)),f.x), f.y); }
      float fbm(vec2 p){ float v=0.0; float a=0.5; for(int i=0;i<3;i++){ v+=a*rv(p); p=p*2.03+vec2(1.7,9.2); a*=0.5; } return v; }
      void main(){
        vec3 d = normalize(vDir);
        float h = clamp(vDir.y*1.4+0.15,0.0,1.0); vec3 c = mix(baixo, alto, pow(h,0.7));
        float s = max(dot(d, dirSol),0.0); c += sol*pow(s,600.0)*2.0 + sol*pow(s,12.0)*0.25;
        // nuvens: ruido fractal projetado num plano alto, andando devagar; somem perto do horizonte
        if (d.y > 0.0) {
          vec2 uv = d.xz / (d.y + 0.3) * 1.25 + vec2(tempo*0.006, tempo*0.0025);
          float n = fbm(uv);
          float cob = smoothstep(0.6 - cobertura*0.24, 0.74 - cobertura*0.14, n) * smoothstep(0.0, 0.16, d.y);
          // a borda de baixo de cada massa e mais escura e a de cima, mais clara
          float miolo = smoothstep(0.6, 0.85, n);
          float lado = 0.5 + 0.5*dot(normalize(d.xz+0.001), normalize(dirSol.xz));
          vec3 nuvem = mix(baixoNuvem, corNuvem, clamp(0.4 + miolo*0.3 + lado*0.35, 0.0, 1.0));
          c = mix(c, nuvem, cob);
        }
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -10;
  return m;
}

function corTerreno(p: PaletaMundo) {
  return {
    terra: new THREE.Color(p.terra),
    terraEscura: new THREE.Color(p.terraEscura),
    chao: new THREE.Color(p.chao),
    chaoAlt: new THREE.Color(p.chaoAlt),
    rocha: new THREE.Color(p.rocha),
  };
}

function construirTerreno(pista: Pista, cen: Cenario, matTerreno: THREE.Material) {
  const B = 48;
  const cores = corTerreno(cen.paleta);
  const c = new THREE.Color();
  const sem = pista.def.semente;
  for (let bz = 0; bz < pista.nz - 1; bz += B) {
    for (let bx = 0; bx < pista.nx - 1; bx += B) {
      const ex = Math.min(bx + B, pista.nx - 1);
      const ez = Math.min(bz + B, pista.nz - 1);
      const w = ex - bx + 1;
      const h = ez - bz + 1;
      const pos = new Float32Array(w * h * 3);
      const col = new Float32Array(w * h * 3);
      const uv = new Float32Array(w * h * 2);
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const gx = bx + i;
          const gz = bz + j;
          const id = gz * pista.nx + gx;
          const x = pista.x0 + gx * pista.cel;
          const z = pista.z0 + gz * pista.cel;
          const y = pista.alt[id];
          const k = j * w + i;
          pos[k * 3] = x;
          pos[k * 3 + 1] = y;
          pos[k * 3 + 2] = z;
          uv[k * 2] = x / 6;
          uv[k * 2 + 1] = z / 6;
          // inclinacao local pela grade
          const hx = pista.alt[gz * pista.nx + Math.min(gx + 1, pista.nx - 1)] - pista.alt[gz * pista.nx + Math.max(gx - 1, 0)];
          const hz = pista.alt[Math.min(gz + 1, pista.nz - 1) * pista.nx + gx] - pista.alt[Math.max(gz - 1, 0) * pista.nx + gx];
          const incl = Math.hypot(hx, hz) / (pista.cel * 2);
          const n = fbm2(x / 18, z / 18, sem + 2, 3);
          c.copy(cores.chao).lerp(cores.chaoAlt, smooth(0.35, 0.7, n));
          const d = pista.distPrincipal[id];
          // terra batida perto da pista, onde o povo pisa
          c.lerp(cores.terraEscura, (1 - smooth(8, 16, d)) * 0.55);
          if (pista.ladoAtalho[id]) c.copy(cores.terraEscura);
          // descida muito ingreme fora da pista: cascalho e terra solta denunciam o corte
          const enc = pista.encostaIngreme[id];
          if (enc > 0.05) {
            c.lerp(cores.terraEscura, enc * 0.45);
            c.lerp(cores.rocha, enc * smooth(0.32, 0.72, incl) * 0.6);
          }
          c.lerp(cores.rocha, smooth(0.6, 1.05, incl));
          const brilho = 0.88 + ruido2(x / 3, z / 3, sem) * 0.22;
          col[k * 3] = c.r * brilho;
          col[k * 3 + 1] = c.g * brilho;
          col[k * 3 + 2] = c.b * brilho;
        }
      const idx: number[] = [];
      for (let j = 0; j < h - 1; j++)
        for (let i = 0; i < w - 1; i++) {
          const a = j * w + i;
          const b = a + 1;
          const cc = a + w;
          const dd = cc + 1;
          idx.push(a, cc, b, b, cc, dd);
        }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      geo.computeBoundingSphere();
      const m = new THREE.Mesh(geo, matTerreno);
      m.receiveShadow = true;
      cen.grupo.add(m);
      const cx = pista.x0 + (bx + w / 2) * pista.cel;
      const cz = pista.z0 + (bz + h / 2) * pista.cel;
      cen.blocos.push({ obj: m, cx, cz });
    }
  }
}

function construirFaixa(pista: Pista, c: Caminho, cen: Cenario, mat: THREE.Material) {
  const meia = c.largura / 2;
  const borda = meia + 1.6;
  const colunas = c.principal ? 8 : 4;
  const ls: number[] = [-borda];
  for (let k = 0; k <= colunas; k++) ls.push(-meia + (k / colunas) * c.largura);
  ls.push(borda);
  const nc = ls.length;
  const passoS = 0.85;
  const linhas = Math.floor(((c.n - 1) * PASSO) / passoS) + 1;
  const pos = new Float32Array(linhas * nc * 3);
  const col = new Float32Array(linhas * nc * 3);
  const uv = new Float32Array(linhas * nc * 2);
  const cores = corTerreno(cen.paleta);
  const cor = new THREE.Color();
  const sem = pista.def.semente;
  for (let r = 0; r < linhas; r++) {
    const s = r * passoS;
    const f = Math.min(s / PASSO, c.n - 1.0001);
    const i = Math.floor(f);
    const t = f - i;
    const th = c.rumo[i] + (c.rumo[i + 1] - c.rumo[i]) * t;
    const rx = -Math.cos(th);
    const rz = Math.sin(th);
    const cx = c.x[i] + (c.x[i + 1] - c.x[i]) * t;
    const cz = c.z[i] + (c.z[i + 1] - c.z[i]) * t;
    for (let k = 0; k < nc; k++) {
      const l = ls[k];
      const x = cx + rx * l;
      const z = cz + rz * l;
      let y: number;
      if (k === 0 || k === nc - 1) y = pista.alturaGrade(x, z);
      else y = pista.superficie(c, i, t, l) + 0.02;
      const q = r * nc + k;
      pos[q * 3] = x;
      pos[q * 3 + 1] = y;
      pos[q * 3 + 2] = z;
      uv[q * 2] = l / 5;
      uv[q * 2 + 1] = s / 5;
      // dois sulcos de pneu escuros e a terra solta clara nas bordas
      const sulco = Math.exp(-((Math.abs(l) - c.largura * 0.18) ** 2) / 0.8);
      const n = ruido2(x / 2.5, z / 2.5, sem + 4);
      cor.copy(cores.terra).lerp(cores.terraEscura, clamp(sulco * 0.6 + (n - 0.5) * 0.5, 0, 1));
      if (k === 0 || k === nc - 1) cor.lerp(cores.chao, 0.6);
      pos[q * 3 + 1] = y;
      col[q * 3] = cor.r;
      col[q * 3 + 1] = cor.g;
      col[q * 3 + 2] = cor.b;
    }
  }
  const idx: number[] = [];
  for (let r = 0; r < linhas - 1; r++)
    for (let k = 0; k < nc - 1; k++) {
      const a = r * nc + k;
      const b = a + 1;
      const cc = a + nc;
      const d = cc + 1;
      // frente = +s, direita = +l: (a, b, cc) aponta para cima nesta convencao
      idx.push(a, b, cc, b, d, cc);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  // se a ordem saiu invertida, a normal media aponta para baixo: vira os triangulos
  const nrm = geo.attributes.normal.array as Float32Array;
  let soma = 0;
  for (let q = 1; q < nrm.length; q += 3 * 50) soma += nrm[q];
  if (soma < 0) {
    for (let q = 0; q < idx.length; q += 3) {
      const tmp = idx[q + 1];
      idx[q + 1] = idx[q + 2];
      idx[q + 2] = tmp;
    }
    geo.setIndex(idx);
    geo.computeVertexNormals();
  }
  // corta em pedacos para o frustum descartar o que esta atras
  const linhasPorBloco = 240;
  for (let r0 = 0; r0 < linhas - 1; r0 += linhasPorBloco) {
    const r1 = Math.min(linhas - 1, r0 + linhasPorBloco);
    const sub = geo.clone();
    sub.setIndex(idx.slice(r0 * (nc - 1) * 6, r1 * (nc - 1) * 6));
    sub.computeBoundingSphere();
    // a esfera do pedaco vem dos vertices usados, nao do caminho inteiro
    const meio = Math.floor((r0 + r1) / 2) * nc + Math.floor(nc / 2);
    const centro = new THREE.Vector3(pos[meio * 3], pos[meio * 3 + 1], pos[meio * 3 + 2]);
    sub.boundingSphere = new THREE.Sphere(centro, ((r1 - r0) * passoS) / 2 + borda + 6);
    const m = new THREE.Mesh(sub, mat);
    m.receiveShadow = true;
    cen.grupo.add(m);
    cen.blocos.push({ obj: m, cx: centro.x, cz: centro.z });
  }
}

/** instancia um modelo do motor em varias posicoes, cortado em blocos de 100 m, com
 * a malha do motor perto da camera e uma versao simplificada e fundida longe */
interface OpcoesInstancia {
  /** quanto cada instancia foge da cor do modelo (0 a 1): mata de verdes diferentes, nao de um so */
  variacao?: number;
  /** cores sorteadas por instancia para as pecas de um material (ex.: petalas de flor) */
  paleta?: Record<string, string[]>;
  /** lado do bloco, em metros: bloco pequeno permite alcance curto sem cortar o que esta perto */
  tam?: number;
  /** distancia maxima, em metros, a que o bloco aparece (miudezas somem antes da neblina) */
  alcance?: number;
}

/** multiplicador de cor de uma instancia: claro/escuro e um desvio quente/frio, sorteados da posicao */
function tintaInstancia(m: THREE.Matrix4, v: number, saida: THREE.Color) {
  const e = m.elements;
  const r = rng((Math.floor(e[12] * 13) * 7919 + Math.floor(e[14] * 13) * 104729) | 0);
  const claro = 1 + (r() - 0.5) * 1.5 * v;
  const desvio = (r() - 0.5) * 0.9 * v;
  return saida.setRGB(claro * (1 + desvio), claro, claro * (1 - desvio));
}

/** junta as pecas que dividem material numa malha so: cada peca solta era uma chamada de desenho */
function fundirPorMaterial(partes: { geo: THREE.BufferGeometry; mat: THREE.Material }[]) {
  const porMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const p of partes) {
    const l = porMaterial.get(p.mat);
    if (l) l.push(p.geo);
    else porMaterial.set(p.mat, [p.geo]);
  }
  const saida: { geo: THREE.BufferGeometry; mat: THREE.Material }[] = [];
  for (const [mat, geos] of porMaterial) {
    if (geos.length === 1) {
      saida.push({ geo: geos[0], mat });
      continue;
    }
    const iguais = geos.map((g) => {
      const c = g.index ? g.toNonIndexed() : g.clone();
      for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal') c.deleteAttribute(k);
      if (!c.attributes.normal) c.computeVertexNormals();
      return c;
    });
    const junta = mergeGeometries(iguais, false);
    if (junta) {
      iguais.forEach((g) => g.dispose());
      geos.forEach((g) => g.dispose());
      saida.push({ geo: junta, mat });
    } else geos.forEach((g) => saida.push({ geo: g, mat }));
  }
  return saida;
}

/** converte materiais 100% foscos (folhas, casca, pedra, grama) para Lambert: ~2x mais leve na GPU */
function simplificarMaterialFosco(mat: THREE.Material): THREE.Material {
  const st = mat as THREE.MeshStandardMaterial;
  if (!st.isMeshStandardMaterial) return mat;
  if ((st.metalness ?? 0) > 0.1 || (st.roughness ?? 1) < 0.65 || (st.emissiveIntensity ?? 0) > 0.05) return mat;
  const lam = new THREE.MeshLambertMaterial({
    color: st.color.clone(),
    name: st.name,
    flatShading: st.flatShading,
    side: st.side,
  });
  return lam;
}

async function instanciar(
  cen: Cenario,
  dsl: RelationalSceneDSL,
  transformacoes: THREE.Matrix4[],
  sombra = true,
  lod: { perto?: number; longe: number } | null = null,
  opc: OpcoesInstancia = {}
) {
  if (transformacoes.length === 0) return;
  const modelo = await compilarModelo(dsl);
  const partes = fundirPorMaterial(
    achatarModelo(modelo.raiz).map((p) => ({
      geo: lod?.perto ? decimar(p.geo, lod.perto) : p.geo,
      mat: simplificarMaterialFosco(p.mat),
    }))
  );
  const cor = new THREE.Color();
  const paleta = opc.paleta
    ? Object.fromEntries(Object.entries(opc.paleta).map(([k, l]) => [k, l.map((c) => new THREE.Color(c))]))
    : null;
  const pintar = (im: THREE.InstancedMesh, lista: THREE.Matrix4[], nomeMaterial: string | null) => {
    const cores = nomeMaterial && paleta ? paleta[nomeMaterial] : null;
    if (!cores && !opc.variacao) return;
    lista.forEach((m, i) => {
      if (cores) {
        const rr = rng((Math.floor(m.elements[12] * 11) * 4099 + Math.floor(m.elements[14] * 11)) | 0);
        cor.copy(cores[Math.floor(rr() * cores.length)]);
        if (opc.variacao) cor.multiplyScalar(1 + (rr() - 0.5) * opc.variacao);
      } else tintaInstancia(m, opc.variacao!, cor);
      im.setColorAt(i, cor);
    });
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
  };
  let geoLonge: THREE.BufferGeometry | null = null;
  if (lod) {
    const fundir = achatarModelo(modelo.raiz).map((p) => {
      const g = lod.longe > 0 ? decimar(p.geo, lod.longe) : p.geo.clone();
      const cor = (p.mat as THREE.MeshStandardMaterial).color ?? new THREE.Color('#888');
      const n = g.attributes.position.count;
      const c = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        c[i * 3] = cor.r;
        c[i * 3 + 1] = cor.g;
        c[i * 3 + 2] = cor.b;
      }
      g.setAttribute('color', new THREE.BufferAttribute(c, 3));
      return g;
    }).filter((g) => (g.index?.count ?? 0) > 0);
    geoLonge = fundir.length ? mergeGeometries(fundir, false) : null;
  }
  const blocos = new Map<string, THREE.Matrix4[]>();
  const p = new THREE.Vector3();
  const TAM = opc.tam ?? 100;
  for (const m of transformacoes) {
    p.setFromMatrixPosition(m);
    const k = `${Math.floor(p.x / TAM)},${Math.floor(p.z / TAM)}`;
    const l = blocos.get(k);
    if (l) l.push(m);
    else blocos.set(k, [m]);
  }
  for (const [k, lista] of blocos) {
    const [bx, bz] = k.split(',').map(Number);
    const g = new THREE.Group();
    for (const parte of partes) {
      const im = new THREE.InstancedMesh(parte.geo, parte.mat, lista.length);
      lista.forEach((m, i) => im.setMatrixAt(i, m));
      // com LOD, quem projeta a sombra e o fantasma simplificado logo abaixo
      im.castShadow = sombra && !geoLonge;
      im.receiveShadow = false;
      im.computeBoundingSphere();
      pintar(im, lista, parte.mat.name);
      g.add(im);
    }
    if (geoLonge && sombra) {
      // nao pinta nada na tela: so existe para a camera da sombra (4x menos triangulos)
      const fantasma = new THREE.InstancedMesh(geoLonge, matFantasma(), lista.length);
      lista.forEach((m, i) => fantasma.setMatrixAt(i, m));
      fantasma.castShadow = true;
      fantasma.computeBoundingSphere();
      g.add(fantasma);
    }
    cen.grupo.add(g);
    let longe: THREE.Object3D | undefined;
    if (geoLonge) {
      const im = new THREE.InstancedMesh(geoLonge, matLonge(), lista.length);
      lista.forEach((m, i) => im.setMatrixAt(i, m));
      im.computeBoundingSphere();
      im.visible = false;
      // a versao de longe leva a mesma variacao de cor da de perto: a mata nao pisca ao trocar
      pintar(im, lista, null);
      cen.grupo.add(im);
      longe = im;
    }
    cen.blocos.push({ obj: g, cx: (bx + 0.5) * TAM, cz: (bz + 0.5) * TAM, longe, alcance: opc.alcance });
  }
}

let _matFantasma: THREE.Material | null = null;
function matFantasma() {
  return (_matFantasma ??= new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
}

let _matLonge: THREE.Material | null = null;
function matLonge() {
  return (_matLonge ??= new THREE.MeshLambertMaterial({ vertexColors: true }));
}

/** texto em placa (faixa da largada, placa de atalho): canvas vira textura */
/** algum atalho passa a menos de 'raio' metros: ali nao vai poste, placa nem fardo, que
 * ficariam no caminho de quem sai da trilha de volta para a pista */
function pertoDeTrilha(pista: Pista, x: number, z: number, raio: number) {
  for (let ci = 1; ci < pista.caminhos.length; ci++) {
    const c = pista.caminhos[ci];
    for (let k = 0; k < c.n; k += 2) if ((c.x[k] - x) ** 2 + (c.z[k] - z) ** 2 < raio * raio) return true;
  }
  return false;
}

function placaTexto(texto: string, larg: number, alt: number, fundo: string, cor: string) {
  const cv = document.createElement('canvas');
  const px = 64;
  cv.width = Math.round(larg * px);
  cv.height = Math.round(alt * px);
  const ctx = cv.getContext('2d')!;
  ctx.fillStyle = fundo;
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.fillStyle = cor;
  ctx.font = `italic 900 ${Math.round(cv.height * 0.72)}px Bahnschrift, Impact, 'Arial Black', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(texto, cv.width / 2, cv.height * 0.54, cv.width * 0.94);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(larg, alt), new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide, fog: true }));
  return m;
}

function matriz(x: number, y: number, z: number, rotY: number, esc: number, inclX = 0, inclZ = 0) {
  const m = new THREE.Matrix4();
  m.compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(inclX, rotY, inclZ, 'YXZ')),
    new THREE.Vector3(esc, esc, esc)
  );
  return m;
}

interface ConfigCobertura {
  /** tons do capim: cada tufo sorteia um */
  capim: string[];
  /** cores das petalas; sem flores no mundo quando nulo */
  flores: string[] | null;
  /** [tom escuro, tom claro de cima] de cada tipo de moita */
  moitas: [string, string][];
  tocos: boolean;
  /** quanto cobrir em relacao ao padrao (1) */
  densidade: number;
}

const COBERTURA: Record<Mundo, ConfigCobertura> = {
  mata: { capim: ['#5BA83F', '#4E9A38', '#6DB347'], flores: ['#FFFFFF', '#FFD84A', '#FF7AA8', '#B58CFF'], moitas: [['#2F7A34', '#4C9A3A'], ['#3A6E2C', '#6AA845']], tocos: true, densidade: 1 },
  canion: { capim: ['#C4A55A', '#B08A48', '#D2B56A'], flores: ['#FFB84A', '#FF7A3A'], moitas: [['#8A7A45', '#B5A060'], ['#6E7A3E', '#97A557']], tocos: false, densidade: 0.75 },
  neve: { capim: ['#CBD9CF', '#B6C8BE', '#DDE8E2'], flores: null, moitas: [['#8FAE9E', '#EAF2F2']], tocos: true, densidade: 0.65 },
  cidade: { capim: ['#78A04C', '#6A9444', '#8AB257'], flores: ['#FFFFFF', '#FF7AA8', '#FFD84A', '#FF6A4A'], moitas: [['#4C8A3C', '#6FA850'], ['#3A7A44', '#5FA060']], tocos: false, densidade: 0.8 },
  vulcao: { capim: ['#6B4B3A', '#5A3F34', '#7A5A44'], flores: null, moitas: [['#2E2222', '#4A3A36']], tocos: true, densidade: 0.55 },
};

/**
 * Vegetacao rasteira ao redor da pista: tufos de capim em manchas, flores, moitas, tocos e
 * troncos caidos, todos modelos do motor. Nada disso tem colisao nem some de repente: so
 * existe perto da camera, em blocos pequenos com alcance curto.
 */
async function semearCobertura(cen: Cenario, pista: Pista, mundo: Mundo) {
  const def = pista.def;
  const cob = COBERTURA[mundo];
  const rc = rng(def.semente * 31 + 7);
  const fator = (ehToque ? 0.8 : 1) * cob.densidade;
  const meia = def.largura / 2;
  const x1 = pista.x0 + pista.nx * pista.cel;
  const z1 = pista.z0 + pista.nz * pista.cel;

  /** chao com declive de rocha (a cor do terreno vira rocha acima disso) nao tem capim */
  const plano = (x: number, z: number) => {
    const hx = pista.alturaGrade(x + 1, z) - pista.alturaGrade(x - 1, z);
    const hz = pista.alturaGrade(x, z + 1) - pista.alturaGrade(x, z - 1);
    return Math.hypot(hx, hz) / 2 < 0.7;
  };
  const emAtalho = (x: number, z: number) => {
    const gx = Math.round((x - pista.x0) / pista.cel);
    const gz = Math.round((z - pista.z0) / pista.cel);
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++) {
        const q = (gz + b) * pista.nx + gx + a;
        if (q >= 0 && q < pista.ladoAtalho.length && pista.ladoAtalho[q]) return true;
      }
    return false;
  };

  const tufos = cob.capim.map(() => [] as THREE.Matrix4[]);
  const flores: THREE.Matrix4[] = [];
  const passo = 3.2;
  for (let z = pista.z0 + 4; z < z1 - 4; z += passo)
    for (let x = pista.x0 + 4; x < x1 - 4; x += passo) {
      const px = x + (rc() - 0.5) * passo;
      const pz = z + (rc() - 0.5) * passo;
      const d = pista.distanciaPrincipal(px, pz);
      if (d < meia + 1.3 || d > 38) continue;
      // manchas: o capim vem em moitas grandes com clareiras, nao em chuvisco uniforme
      const mancha = fbm2(px / 13, pz / 13, def.semente + 31, 2);
      const dens = fator * smooth(meia + 1.3, meia + 4.5, d) * (d < 14 ? 0.9 : d < 28 ? 0.62 : 0.36) * smooth(0.32, 0.62, mancha);
      if (rc() > dens) continue;
      if (emAtalho(px, pz) || !plano(px, pz)) continue;
      const y = pista.alturaGrade(px, pz);
      const rot = rc() * Math.PI * 2;
      if (cob.flores && mancha > 0.5 && rc() < 0.14) {
        flores.push(matriz(px, y - 0.01, pz, rot, 0.9 + rc() * 0.7));
      } else {
        tufos[Math.floor(rc() * tufos.length)].push(matriz(px, y - 0.02, pz, rot, 0.9 + rc() * 0.95, (rc() - 0.5) * 0.12, (rc() - 0.5) * 0.12));
      }
    }

  // moitas, tocos e troncos: mais raros e maiores, num passo mais largo
  const moitas = cob.moitas.flatMap(() => [[], []] as THREE.Matrix4[][]);
  const tocos: THREE.Matrix4[] = [];
  const troncos: THREE.Matrix4[] = [];
  const passoM = 10;
  for (let z = pista.z0 + 6; z < z1 - 6; z += passoM)
    for (let x = pista.x0 + 6; x < x1 - 6; x += passoM) {
      const px = x + (rc() - 0.5) * passoM;
      const pz = z + (rc() - 0.5) * passoM;
      const d = pista.distanciaPrincipal(px, pz);
      if (d < meia + 3.5 || d > 54) continue;
      if (emAtalho(px, pz) || !plano(px, pz)) continue;
      const mancha = fbm2(px / 22, pz / 22, def.semente + 47, 2);
      const sorte = rc();
      const y = pista.alturaGrade(px, pz);
      const rot = rc() * Math.PI * 2;
      if (sorte < 0.3 * fator * smooth(0.25, 0.6, mancha)) {
        const tipo = Math.floor(rc() * cob.moitas.length);
        const esc = 0.75 + rc() * 0.9;
        moitas[tipo * 2 + (rc() < 0.4 ? 1 : 0)].push(matriz(px, y - 0.06 * esc, pz, rot, esc));
      } else if (cob.tocos && sorte > 0.95) {
        tocos.push(matriz(px, y - 0.04, pz, rot, 0.8 + rc() * 0.6));
      } else if (cob.tocos && sorte > 0.92) {
        troncos.push(matriz(px, y - 0.05, pz, rot, 0.8 + rc() * 0.5, 0, (rc() - 0.5) * 0.1));
      }
    }

  const tarefas: Promise<void>[] = [];
  const miudo = { tam: 44, alcance: 44 };
  cob.capim.forEach((cor, i) => tarefas.push(instanciar(cen, dslTufo(cor), tufos[i], false, null, { variacao: 0.34, ...miudo })));
  if (cob.flores) tarefas.push(instanciar(cen, dslFlores(), flores, false, null, { paleta: { flor: cob.flores }, variacao: 0.2, ...miudo, alcance: 40 }));
  cob.moitas.forEach(([cor, clara], t) =>
    [0, 1].forEach((v) =>
      tarefas.push(instanciar(cen, dslArbusto(cor, clara, v), moitas[t * 2 + v], false, { perto: 0.12, longe: 0.35 }, { variacao: 0.3, tam: 60, alcance: 62 }))
    )
  );
  tarefas.push(instanciar(cen, dslToco(), tocos, false, null, { variacao: 0.2, tam: 60, alcance: 60 }));
  tarefas.push(instanciar(cen, dslTroncoCaido(), troncos, false, null, { variacao: 0.2, tam: 60, alcance: 60 }));
  await Promise.all(tarefas);
}

export async function construirCenario(pista: Pista, aoProgresso: (f: number, txt: string) => void): Promise<Cenario> {
  const cen = new Cenario(pista);
  const p = cen.paleta;
  const def = pista.def;
  const mundo = def.mundo;
  const principal = pista.caminhos[0];
  const r = rng(def.semente * 7 + 3);
  const rv = rng(def.semente * 5 + 91);

  aoProgresso(0.05, 'Esculpindo a montanha');
  cen.ceu = ceu(p, mundo);
  cen.grupo.add(cen.ceu);
  const hemi = new THREE.HemisphereLight(p.ambiente, p.chao, 0.8);
  cen.grupo.add(hemi);
  const sol = new THREE.DirectionalLight(p.sol, p.solForca);
  sol.castShadow = true;
  sol.shadow.mapSize.set(1024, 1024);
  const sc = sol.shadow.camera;
  sc.left = -36;
  sc.right = 36;
  sc.top = 36;
  sc.bottom = -36;
  sc.near = 10;
  sc.far = 160;
  sol.shadow.bias = -0.0006;
  sol.shadow.normalBias = 0.04;
  cen.grupo.add(sol);
  cen.grupo.add(sol.target);
  cen.sol = sol;

  const texChao = texturaRuido(def.semente, 0.45);
  // terreno e faixa sao 100% foscos (terra e mato): Lambert corta >50% do custo de shader na tela toda
  const matTerreno = new THREE.MeshLambertMaterial({ vertexColors: true, map: texChao });
  construirTerreno(pista, cen, matTerreno);

  aoProgresso(0.25, 'Abrindo a trilha');
  const texTerra = texturaRuido(def.semente + 50, 0.6);
  const matFaixa = new THREE.MeshLambertMaterial({ vertexColors: true, map: texTerra });
  const matAtalho = matFaixa.clone();
  matAtalho.polygonOffset = true;
  matAtalho.polygonOffsetFactor = -2;
  matAtalho.polygonOffsetUnits = -2;
  pista.caminhos.forEach((c) => construirFaixa(pista, c, cen, c.principal ? matFaixa : matAtalho));

  // montanhas ao fundo
  {
    const cx = pista.x0 + (pista.nx * pista.cel) / 2;
    const cz = pista.z0 + (pista.nz * pista.cel) / 2;
    const raio = Math.max(pista.nx, pista.nz) * pista.cel * 0.75 + 200;
    const matM = new THREE.MeshLambertMaterial({ color: new THREE.Color(p.rocha).lerp(new THREE.Color(p.neblina), 0.35), flatShading: true });
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2 + r() * 0.2;
      const alt = 140 + r() * 220;
      const geo = mundo === 'cidade' ? new THREE.BoxGeometry(60 + r() * 80, alt * 0.8, 50 + r() * 60) : new THREE.ConeGeometry(160 + r() * 140, alt, 7, 3);
      const pa = geo.attributes.position as THREE.BufferAttribute;
      for (let v = 0; v < pa.count; v++) {
        if (pa.getY(v) < alt / 2 - 1) {
          pa.setX(v, pa.getX(v) * (0.8 + r() * 0.4));
          pa.setZ(v, pa.getZ(v) * (0.8 + r() * 0.4));
        }
      }
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, matM);
      // a base acompanha o trecho da pista mais perto, e a serra fica longe dele: com a
      // descida ingreme, a altura do meio da pista punha um paredao na frente da chegada
      let mx = cx + Math.cos(a) * raio;
      let mz = cz + Math.sin(a) * raio;
      let perto = 0;
      for (let passo = 0; passo < 12; passo++) {
        let dMin = Infinity;
        for (let k = 0; k < principal.n; k += 8) {
          const d = Math.hypot(principal.x[k] - mx, principal.z[k] - mz);
          if (d < dMin) {
            dMin = d;
            perto = k;
          }
        }
        if (dMin > 420) break;
        mx += Math.cos(a) * 80;
        mz += Math.sin(a) * 80;
      }
      m.position.set(mx, principal.y[perto] + alt / 2 - 140, mz);
      cen.grupo.add(m);
    }
  }

  aoProgresso(0.35, 'Plantando a mata');
  // ---- vegetacao e pedras ----
  const arvores: Record<string, THREE.Matrix4[]> = {};
  const addArv = (tipo: string, m: THREE.Matrix4) => (arvores[tipo] ??= []).push(m);
  const pedras: THREE.Matrix4[][] = [[], [], []];
  const passo = 6.5;
  const x1 = pista.x0 + pista.nx * pista.cel;
  const z1 = pista.z0 + pista.nz * pista.cel;
  for (let z = pista.z0 + 4; z < z1 - 4; z += passo)
    for (let x = pista.x0 + 4; x < x1 - 4; x += passo) {
      const px = x + (r() - 0.5) * passo * 0.9;
      const pz = z + (r() - 0.5) * passo * 0.9;
      const d = pista.distanciaPrincipal(px, pz);
      if (d < def.largura / 2 + 6.5 || d > 150) continue;
      // nada em cima de atalho
      const gx = Math.round((px - pista.x0) / pista.cel);
      const gz = Math.round((pz - pista.z0) / pista.cel);
      let livre = true;
      for (let a = -3; a <= 3 && livre; a++)
        for (let b = -3; b <= 3; b++) {
          const q = (gz + b) * pista.nx + gx + a;
          if (q >= 0 && q < pista.ladoAtalho.length && pista.ladoAtalho[q]) {
            livre = false;
            break;
          }
        }
      if (!livre) continue;
      // mata mais aberta perto da pista e nos corredores ingremes fora da pista; longe (>95 m) a neblina cobre
      if (d > 95) continue;
      const enc = pista.emEncostaIngreme(px, pz);
      const densidade = def.mata * (d < 30 ? 0.36 : d < 70 ? 0.28 : 0.14) * (1 - enc * 0.62) * (0.6 + fbm2(px / 60, pz / 60, def.semente + 8, 2) * 0.8);
      const sorte = r();
      const y = pista.alturaGrade(px, pz);
      const rot = r() * Math.PI * 2;
      const chancePedra = (mundo === 'canion' || mundo === 'vulcao' ? 0.085 : 0.036) * (enc > 0.2 ? 0.85 : 1);
      if (sorte < densidade) {
        const esc = 0.8 + r() * 0.7;
        let tipo: string;
        if (mundo === 'mata') tipo = r() < 0.65 ? 'mata' : 'pinheiro';
        else if (mundo === 'neve') tipo = 'pinheiroNeve';
        else if (mundo === 'canion') tipo = r() < 0.7 ? 'cacto' : 'seca';
        else if (mundo === 'cidade') tipo = 'mata';
        else tipo = 'seca';
        // a forma da variante sai de outro sorteio: o desenho da mata (posicao, escala) nao muda
        if (tipo === 'mata') tipo = `mata${Math.floor(rv() * 3)}`;
        else if (tipo === 'pinheiro' || tipo === 'pinheiroNeve') tipo = `${tipo}${rv() < 0.4 ? 1 : 0}`;
        addArv(tipo, matriz(px, y - 0.15, pz, rot, esc, (r() - 0.5) * 0.08, (r() - 0.5) * 0.08));
        cen.colisao.add({ x: px, z: pz, r: (tipo === 'cacto' ? 0.4 : 0.38) * esc, topo: y + 5 * esc, tipo: 'arvore' });
      } else if (sorte < densidade + chancePedra) {
        const esc = 0.5 + r() * 1.2;
        const v = Math.floor(r() * 3);
        pedras[v].push(matriz(px, y - 0.3 * esc, pz, rot, esc));
        cen.colisao.add({ x: px, z: pz, r: 1.2 * esc, topo: y + 1.35 * esc, tipo: 'pedra' });
      }
    }
  // pedrinhas soltas nos jardins de pedra (so visual, a fisica ja tem o relevo)
  for (const o of principal.obstaculos) {
    if (o.tipo !== 'pedras') continue;
    for (let k = 0; k < 26; k++) {
      const s = o.s0 + r() * o.comp;
      const l = (r() - 0.5) * def.largura * 0.9;
      const pt = pista.pontoEm(s, l);
      const h = Pista.perfil(o, s, l);
      if (h < 0.08) continue;
      pedras[k % 3].push(matriz(pt.x, pt.y + h - 0.12, pt.z, r() * 6, 0.12 + h * 0.25));
    }
  }

  const tarefas: Promise<void>[] = [];
  const modelosArv: Record<string, () => RelationalSceneDSL> = {
    mata0: () => dslArvoreMata(0),
    mata1: () => dslArvoreMata(1),
    mata2: () => dslArvoreMata(2),
    pinheiro0: () => dslPinheiro(false, 0),
    pinheiro1: () => dslPinheiro(false, 1),
    pinheiroNeve0: () => dslPinheiro(true, 0),
    pinheiroNeve1: () => dslPinheiro(true, 1),
    cacto: dslCacto,
    seca: dslArvoreSeca,
  };
  const lodCopa = { perto: 0.34, longe: 0.72 };
  const lodArv: Record<string, { perto?: number; longe: number }> = {
    mata0: lodCopa, mata1: lodCopa, mata2: lodCopa,
    pinheiro0: lodCopa, pinheiro1: lodCopa, pinheiroNeve0: lodCopa, pinheiroNeve1: lodCopa,
    cacto: { longe: 0.4 },
    seca: { longe: 0.3 },
  };
  // cada arvore foge um pouco da cor do modelo: mata de verdes diferentes, nao de um so
  for (const [tipo, lista] of Object.entries(arvores)) tarefas.push(instanciar(cen, modelosArv[tipo](), lista, true, lodArv[tipo], { variacao: tipo === 'cacto' ? 0.14 : 0.3 }));
  pedras.forEach((lista, v) => tarefas.push(instanciar(cen, dslPedra(mundo, v), lista, true, { perto: 0.15, longe: 0.45 }, { variacao: 0.22 })));
  await Promise.all(tarefas);

  // ---- vegetacao rasteira: capim, flores, moitas, tocos e troncos caidos ----
  // So visual (sem colisao) e so perto: cada bloco e pequeno e some a poucas dezenas de
  // metros, entao o que a camera ve e denso e o que ela nao ve nao custa nada
  aoProgresso(0.5, 'Semeando o capim');
  await semearCobertura(cen, pista, mundo);

  // vulcao: pocas de lava fora da pista, brilhando e pulsando
  if (mundo === 'vulcao') {
    // sem neblina: a lava brilha mesmo longe, e e isso que desenha o vale no escuro
    const matLava = new THREE.MeshBasicMaterial({ color: '#FF5A1F', fog: false });
    cen.lava = matLava;
    for (let i = 0; i < 70; i++) {
      const s = r() * pista.sChegada;
      const lado = r() < 0.5 ? -1 : 1;
      const pt = pista.pontoEm(s, lado * (def.largura / 2 + 9 + r() * 55));
      const raio = 2.5 + r() * 6;
      const geo = new THREE.CircleGeometry(raio, 14);
      const pa = geo.attributes.position as THREE.BufferAttribute;
      for (let v = 1; v < pa.count; v++) {
        const k = 0.7 + r() * 0.5;
        pa.setX(v, pa.getX(v) * k);
        pa.setY(v, pa.getY(v) * k);
      }
      geo.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(geo, matLava);
      // cada borda acompanha o chao para nao flutuar na encosta
      for (let v = 0; v < pa.count; v++) {
        const gx = pt.x + pa.getX(v);
        const gz = pt.z + pa.getZ(v);
        pa.setY(v, pista.alturaGrade(gx, gz) + 0.08 - pista.alturaGrade(pt.x, pt.z));
      }
      m.position.set(pt.x, pista.alturaGrade(pt.x, pt.z), pt.z);
      cen.grupo.add(m);
    }
  }

  // cidade: casas do morro viradas para a pista, em duas fileiras, e postes acesos
  if (mundo === 'cidade') {
    const cores = ['#E97B6C', '#F2C14E', '#5DA9E9', '#7BC67E', '#F49AC2', '#F3EFE6', '#F0904A', '#9B7EDE'];
    const variantes: { dsl: RelationalSceneDSL; larg: number; prof: number }[] = [];
    for (let i = 0; i < 8; i++) {
      const larg = [6, 7.5, 5, 8][i % 4];
      const prof = [6, 7, 5.5, 6.5][(i + 1) % 4];
      variantes.push({ dsl: dslCasa(cores[i], 1 + (i % 3), larg, prof), larg, prof });
    }
    const porVar: THREE.Matrix4[][] = variantes.map(() => []);
    const livre = (x: number, z: number, raio: number) => {
      if (pista.distanciaPrincipal(x, z) < def.largura / 2 + raio + 1) return false;
      const gx = Math.round((x - pista.x0) / pista.cel);
      const gz = Math.round((z - pista.z0) / pista.cel);
      const rc = Math.ceil((raio + 2) / pista.cel);
      for (let a = -rc; a <= rc; a++)
        for (let b = -rc; b <= rc; b++) {
          const q = (gz + b) * pista.nx + gx + a;
          if (q >= 0 && q < pista.ladoAtalho.length && pista.ladoAtalho[q]) return false;
        }
      return true;
    };
    // morro coberto de casas: espalhadas pela encosta, cada uma de frente para a pista
    const ocupadas = new Map<string, { x: number; z: number; r: number }[]>();
    const chaveO = (x: number, z: number) => `${Math.floor(x / 20)},${Math.floor(z / 20)}`;
    const colide = (x: number, z: number, raio: number) => {
      for (let a = -1; a <= 1; a++)
        for (let b = -1; b <= 1; b++) {
          const l = ocupadas.get(`${Math.floor(x / 20) + a},${Math.floor(z / 20) + b}`);
          if (l && l.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + raio + 0.8)) return true;
        }
      return false;
    };
    const dicaCasa = new Dica();
    for (let z = pista.z0 + 6; z < pista.z0 + pista.nz * pista.cel - 6; z += 8.5)
      for (let x = pista.x0 + 6; x < pista.x0 + pista.nx * pista.cel - 6; x += 8.5) {
        const px = x + (r() - 0.5) * 4;
        const pz = z + (r() - 0.5) * 4;
        const d = pista.distanciaPrincipal(px, pz);
        if (d > 120 || pista.emEncostaIngreme(px, pz) > 0.25 || r() > (d < 35 ? 0.62 : d < 70 ? 0.45 : 0.26)) continue;
        const vi = Math.floor(r() * variantes.length);
        const v = variantes[vi];
        const raio = Math.max(v.larg, v.prof) / 2;
        if (!livre(px, pz, raio) || colide(px, pz, raio)) continue;
        const k = chaveO(px, pz);
        (ocupadas.get(k) ?? ocupadas.set(k, []).get(k)!).push({ x: px, z: pz, r: raio });
        const q = pista.consultar(px, pz, dicaCasa);
        const alvo = pista.pontoEm(q.s);
        const rot = Math.atan2(alvo.x - px, alvo.z - pz) + (r() - 0.5) * 0.3;
        // a casa assenta no ponto mais baixo do terreno sob ela; a laje de base cobre o resto
        let y = Infinity;
        for (const [ox, oz] of [[-raio, -raio], [raio, -raio], [-raio, raio], [raio, raio], [0, 0]]) y = Math.min(y, pista.alturaGrade(px + ox * 0.8, pz + oz * 0.8));
        porVar[vi].push(matriz(px, y - 0.1, pz, rot, 1));
        cen.colisao.add({ x: px, z: pz, r: raio * 0.9, topo: y + 3 * (1 + (vi % 3)), tipo: 'casa' });
      }
    await Promise.all(variantes.map((v, i) => instanciar(cen, v.dsl, porVar[i], true, { longe: 0 })));
    const postes: THREE.Matrix4[] = [];
    for (let s = 20; s < pista.sChegada; s += 28) {
      const lado = Math.floor(s / 28) % 2 ? 1 : -1;
      const pt = pista.pontoEm(s, lado * (def.largura / 2 + 1.8));
      if (pertoDeTrilha(pista, pt.x, pt.z, 9)) continue;
      const yp = pista.alturaGrade(pt.x, pt.z);
      postes.push(matriz(pt.x, yp, pt.z, pt.rumo + (lado > 0 ? -Math.PI / 2 : Math.PI / 2), 1));
      cen.colisao.add({ x: pt.x, z: pt.z, r: 0.2, topo: yp + 5.2, tipo: 'poste' });
    }
    await instanciar(cen, dslPosteLuz(), postes, true);
  }

  aoProgresso(0.65, 'Esticando a fita');
  // ---- fita da pista ----
  {
    const postes: THREE.Matrix4[] = [];
    const fitaPos: number[] = [];
    const fitaCor: number[] = [];
    const vermelho = new THREE.Color('#E8352A');
    const branco = new THREE.Color('#F4F4F2');
    const meia = def.largura / 2 + 1.1;
    const pertoDeAtalho = (x: number, z: number) => {
      for (let ci = 1; ci < pista.caminhos.length; ci++) {
        const c = pista.caminhos[ci];
        for (let k = 0; k < c.n; k += 3) if ((c.x[k] - x) ** 2 + (c.z[k] - z) ** 2 < 22 * 22) return true;
      }
      for (const enc of pista.encostas) {
        if ((enc.ax - x) ** 2 + (enc.az - z) ** 2 < 24 * 24 || (enc.bx - x) ** 2 + (enc.bz - z) ** 2 < 24 * 24) return true;
      }
      return false;
    };
    for (const lado of [-1, 1]) {
      let ant: THREE.Vector3 | null = null;
      let n = 0;
      for (let s = 30; s < pista.sChegada + 60; s += 5) {
        const pt = pista.pontoEm(s, lado * meia);
        const ob = pista.obstaculoEm(s);
        // fita apenas na largada, chegada e lado de fora das curvas fechadas: deixa o resto
        // da pista aberto para sair pelo mato e pegar descidas fora da pista com liberdade
        const foraDeCurva = Math.abs(pt.curv) > 0.016 && lado === (pt.curv > 0 ? 1 : -1);
        const trechoMarcado = s < 75 || s > pista.sChegada - 85 || foraDeCurva;
        if (!trechoMarcado || pertoDeAtalho(pt.x, pt.z)) {
          ant = null;
          continue;
        }
        const y = pista.alturaGrade(pt.x, pt.z);
        const yy = ob?.tipo === 'vala' ? Math.max(y, pt.y) : y;
        postes.push(matriz(pt.x, yy, pt.z, 0, 1));
        const atual = new THREE.Vector3(pt.x, yy + 0.95, pt.z);
        if (ant && ant.distanceTo(atual) < 9) {
          const cor = n++ % 2 ? vermelho : branco;
          const quad = [ant.x, ant.y, ant.z, atual.x, atual.y, atual.z, atual.x, atual.y - 0.09, atual.z, ant.x, ant.y - 0.09, ant.z];
          const tri = [0, 1, 2, 0, 2, 3];
          for (const t of tri) {
            fitaPos.push(quad[t * 3], quad[t * 3 + 1], quad[t * 3 + 2]);
            fitaCor.push(cor.r, cor.g, cor.b);
          }
        }
        ant = atual;
      }
    }
    await instanciar(cen, dslPoste(), postes, false);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(fitaPos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(fitaCor, 3));
    g.computeVertexNormals();
    const fita = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    fita.frustumCulled = false;
    cen.grupo.add(fita);
  }

  aoProgresso(0.75, 'Chamando a torcida');
  // ---- largada, chegada, cabana ----
  {
    const add = async (dsl: RelationalSceneDSL, s: number, l: number, girar = 0, piscar = false) => {
      const mod = await compilarModelo(dsl);
      const o = mod.raiz.clone(true);
      const pt = pista.pontoEm(s, l);
      o.position.set(pt.x, pista.alturaGrade(pt.x, pt.z) + 0.05, pt.z);
      if (l === 0) o.position.y = pt.y;
      o.rotation.y = pt.rumo + girar;
      cen.grupo.add(o);
      if (piscar) {
        o.traverse((q) => {
          if ((q as THREE.Mesh).isMesh && q.parent?.name.startsWith('luzes')) cen.luzesArco.push(q);
        });
      }
      return o;
    };
    const larg = def.largura + 2.4;
    for (const [sArco, chegada] of [[12, false], [pista.sChegada, true]] as [number, boolean][]) {
      const arco = await add(dslArco(def.largura, chegada), sArco, 0, 0, chegada);
      // so os dois pes do arco batem; a faixa passa por cima de todo mundo
      for (const lado of [1, -1]) {
        const pp = pista.pontoEm(sArco, lado * (def.largura / 2 + 1.2));
        cen.colisao.add({ x: pp.x, z: pp.z, r: 0.35, topo: arco.position.y + 6, tipo: 'arco' });
      }
      // faixa escrita dos dois lados, um palmo a frente da faixa do motor
      for (const lado of [1, -1]) {
        const p = placaTexto(chegada ? 'CHEGADA' : 'LARGADA', larg, 1.2, chegada ? '#F4F4F2' : '#E63A1F', chegada ? '#121316' : '#FFFFFF');
        p.position.set(0, 5.6, lado * 0.17);
        if (lado < 0) p.rotation.y = Math.PI;
        arco.add(p);
      }
    }
    await add(dslCabana(), 14, -(def.largura / 2 + 9), Math.PI / 2);
  }

  // ---- placas antes dos grampos e fardos na parte de fora ----
  {
    const placas: THREE.Matrix4[] = [];
    const fardos: THREE.Matrix4[] = [];
    let ultimo = -100;
    for (let i = 40; i < principal.n - 100; i++) {
      const k = principal.curv[i];
      if (Math.abs(k) < 0.045 || i - ultimo < 60) continue;
      ultimo = i;
      const lado = k > 0 ? 1 : -1; // curva a esquerda: fora e a direita
      const sp = Math.max(0, i * PASSO - 22);
      const pt = pista.pontoEm(sp, lado * (def.largura / 2 + 2));
      // a seta aponta para dentro da curva
      const yPl = pista.alturaGrade(pt.x, pt.z);
      const livrePl = !pertoDeTrilha(pista, pt.x, pt.z, 12);
      if (livrePl) placas.push(matriz(pt.x, yPl, pt.z, pt.rumo + Math.PI + (k > 0 ? Math.PI : 0), 1.2));
      // a chapa da placa fica na altura da cabeca: o circulo cobre o poste e metade dela
      if (livrePl) cen.colisao.add({ x: pt.x, z: pt.z, r: 0.45, topo: yPl + 2.5, tipo: 'placa' });
      for (let f = 0; f < 3; f++) {
        const pf = pista.pontoEm(i * PASSO + f * 3.5, lado * (def.largura / 2 + 1.9));
        if (pertoDeTrilha(pista, pf.x, pf.z, 12)) continue;
        const yf = pista.alturaGrade(pf.x, pf.z);
        fardos.push(matriz(pf.x, yf, pf.z, pf.rumo + Math.PI / 2, 1));
        cen.colisao.add({ x: pf.x, z: pf.z, r: 0.8, topo: yf + 0.9, tipo: 'fardo' });
      }
    }
    // placa de atalho na boca de cada trilha, do lado em que ela sai
    for (let ci = 1; ci < pista.caminhos.length; ci++) {
      const at = pista.caminhos[ci];
      const k = Math.min(at.n - 1, 14);
      const pe = pista.pontoEm(at.sEntra + 14);
      const lado = (at.x[k] - pe.x) * -Math.cos(pe.rumo) + (at.z[k] - pe.z) * Math.sin(pe.rumo) > 0 ? 1 : -1;
      // longe da boca e afastada da fita: quem ja vai virando para a trilha passa por dentro
      const pt = pista.pontoEm(at.sEntra - 28, lado * (def.largura / 2 + 3.2));
      const y = pista.alturaGrade(pt.x, pt.z);
      const ingreme = at.tipo === 'ingreme';
      const nome = ingreme ? 'ABISMO' : at.tipo === 'saltos' ? 'SALTOS' : at.tipo === 'pedras' ? 'PEDREIRA' : 'TRILHA';
      const pl = placaTexto(lado > 0 ? `${nome} ▶` : `◀ ${nome}`, 2.6, 0.8, ingreme ? '#E63A1F' : '#FFC21A', ingreme ? '#FFFFFF' : '#121316');
      // o texto vai a frente da placa e cobre a seta do modelo, que aponta sempre para a
      // direita; colado nela, a seta aparecia por cima do nome
      const rot = pt.rumo + Math.PI;
      pl.position.set(pt.x + Math.sin(rot) * 0.22, y + 2.04, pt.z + Math.cos(rot) * 0.22);
      pl.rotation.y = rot;
      cen.grupo.add(pl);
      placas.push(matriz(pt.x, y, pt.z, pt.rumo + Math.PI, 1.2));
      cen.colisao.add({ x: pt.x, z: pt.z, r: 0.45, topo: y + 2.5, tipo: 'placa' });
    }
    await instanciar(cen, dslPlaca(), placas);
    await instanciar(cen, dslFardo(), fardos);
  }

  // ---- torcida nos saltos ----
  {
    const cores = ['#E63A1F', '#1FA7E6', '#F2B705', '#4CB944', '#F25CA2'];
    const porCor: THREE.Matrix4[][] = cores.map(() => []);
    const fases: number[][] = cores.map(() => []);
    const pontos = principal.obstaculos.filter((o) => o.tipo !== 'pedras' && o.tipo !== 'lombadas').map((o) => o.s0 + o.comp * 0.6);
    pontos.push(8, pista.sChegada - 4, pista.sChegada + 6);
    for (const s of pontos) {
      for (let q = 0; q < 12; q++) {
        const lado = q % 2 ? 1 : -1;
        const pt = pista.pontoEm(s + (r() - 0.5) * 14, lado * (def.largura / 2 + 3 + r() * 4));
        const ci = Math.floor(r() * cores.length);
        porCor[ci].push(matriz(pt.x, pista.alturaGrade(pt.x, pt.z), pt.z, pt.rumo + (lado > 0 ? Math.PI / 2 : -Math.PI / 2) + (r() - 0.5), 0.95 + r() * 0.15));
        fases[ci].push(r() * 10);
      }
    }
    for (let ci = 0; ci < cores.length; ci++) {
      if (!porCor[ci].length) continue;
      const mod = await compilarModelo(dslTorcedor(cores[ci], ci));
      // torcedor e pequeno e visto de passagem: uma malha simplificada, com a cor de cada
      // peca no vertice, vira uma unica chamada de desenho por cor de camisa
      const geos = achatarModelo(mod.raiz).map((pt) => {
        const g = decimar(pt.geo, 0.04);
        const cor = (pt.mat as THREE.MeshStandardMaterial).color;
        const n = g.attributes.position.count;
        const c = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          c[i * 3] = cor.r;
          c[i * 3 + 1] = cor.g;
          c[i * 3 + 2] = cor.b;
        }
        g.setAttribute('color', new THREE.BufferAttribute(c, 3));
        return g;
      });
      const geo = mergeGeometries(geos, false);
      const im = new THREE.InstancedMesh(geo, matLonge(), porCor[ci].length);
      porCor[ci].forEach((m, i) => im.setMatrixAt(i, m));
      im.frustumCulled = false;
      im.castShadow = false;
      cen.grupo.add(im);
      cen.torcidas.push({ malha: [im], base: porCor[ci], fase: fases[ci] });
    }
  }

  aoProgresso(0.88, 'Espalhando os itens');
  // ---- itens ----
  {
    const tipos: TipoItem[] = ['folego', 'folego', 'adrenalina', 'adrenalina', 'saude', 'garrafa', 'garrafa'];
    const modelos = new Map<TipoItem, THREE.Object3D>();
    for (const t of ['folego', 'adrenalina', 'saude', 'garrafa'] as TipoItem[]) {
      modelos.set(t, (await compilarModelo(dslItem(t))).raiz);
    }
    const colocar = (tipo: TipoItem, x: number, y: number, z: number) => {
      const o = modelos.get(tipo)!.clone(true);
      o.position.set(x, y + 0.9, z);
      o.scale.setScalar(1.3);
      cen.grupo.add(o);
      cen.itens.push({ tipo, x, y, z, ativo: true, volta: 0, obj: o });
    };
    for (let s = 60; s < pista.sChegada - 30; s += 55 + r() * 45) {
      if (pista.obstaculoEm(s)) continue;
      const tipo = tipos[Math.floor(r() * tipos.length)];
      // fileira de tres do mesmo item atravessando a pista: escolher a linha vale a pena
      const l = (r() - 0.5) * (def.largura - 3);
      const pt = pista.pontoEm(s, l);
      colocar(tipo, pt.x, pt.y, pt.z);
    }
    // atalho paga em adrenalina (os despencos mais ingremes pagam um extra)
    for (let ci = 1; ci < pista.caminhos.length; ci++) {
      const c = pista.caminhos[ci];
      const pontos = c.tipo === 'ingreme' ? [0.25, 0.55, 0.8] : [0.3, 0.7];
      for (const f of pontos) {
        const k = Math.floor(c.n * f);
        colocar('adrenalina', c.x[k], c.y[k], c.z[k]);
      }
    }
  }

  // ---- particulas do clima ----
  {
    const n = mundo === 'neve' ? 450 : 200;
    const pos = new Float32Array(n * 3);
    const pt = pista.pontoEm(0);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = pt.x + (Math.random() - 0.5) * 70;
      pos[i * 3 + 1] = pt.y + (Math.random() - 0.5) * 30;
      pos[i * 3 + 2] = pt.z + (Math.random() - 0.5) * 70;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const cor = mundo === 'neve' ? '#FFFFFF' : mundo === 'vulcao' ? '#FF7A2E' : mundo === 'canion' ? '#F0D2A0' : mundo === 'cidade' ? '#F4F0E8' : '#CDE89A';
    const pm = new THREE.PointsMaterial({
      color: cor,
      size: mundo === 'neve' ? 0.12 : 0.07,
      transparent: true,
      opacity: mundo === 'vulcao' ? 0.95 : 0.75,
      depthWrite: false,
      blending: mundo === 'vulcao' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    const pts = new THREE.Points(g, pm);
    pts.frustumCulled = false;
    cen.grupo.add(pts);
    cen.particulas = pts;
  }

  aoProgresso(1, 'Pronto');
  return cen;
}
