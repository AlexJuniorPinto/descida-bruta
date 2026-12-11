import * as THREE from 'three';

type TipoPart = 'poeira' | 'terra' | 'faisca' | 'turbo';

/**
 * Particulas em um unico Points com shader proprio: poeira de roda, torrao de terra no
 * pouso, faisca no soco e rastro do turbo. Tudo num buffer circular de tamanho fixo.
 */
export class Particulas {
  obj: THREE.Points;
  private n = 900;
  private pos: Float32Array;
  private vel: Float32Array;
  private cor: Float32Array;
  private tam: Float32Array;
  private vida: Float32Array;
  private vidaMax: Float32Array;
  private gravidade: Float32Array;
  private alfa: Float32Array;
  private prox = 0;
  private vivas = false;
  private corSuja = false;
  private corPoeira: THREE.Color;
  private corTerra: THREE.Color;
  private corTmp = new THREE.Color();

  constructor(corPoeira: string, corTerra: string) {
    const n = this.n;
    this.pos = new Float32Array(n * 3);
    this.vel = new Float32Array(n * 3);
    this.cor = new Float32Array(n * 3);
    this.tam = new Float32Array(n);
    this.vida = new Float32Array(n);
    this.vidaMax = new Float32Array(n).fill(1);
    this.gravidade = new Float32Array(n);
    this.alfa = new Float32Array(n);
    this.corPoeira = new THREE.Color(corPoeira);
    this.corTerra = new THREE.Color(corTerra);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('cor', new THREE.BufferAttribute(this.cor, 3));
    g.setAttribute('tam', new THREE.BufferAttribute(this.tam, 1));
    g.setAttribute('alfa', new THREE.BufferAttribute(this.alfa, 1));
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec3 cor; attribute float tam; attribute float alfa; varying vec3 vCor; varying float vAlfa;
        void main(){ vCor = cor; vAlfa = alfa; vec4 mv = modelViewMatrix*vec4(position,1.0);
        gl_PointSize = tam * 420.0 / max(1.0, -mv.z); gl_Position = projectionMatrix*mv; }`,
      fragmentShader: `varying vec3 vCor; varying float vAlfa;
        void main(){ vec2 d = gl_PointCoord-0.5; float r = length(d); if(r>0.5) discard;
        float a = smoothstep(0.5,0.15,r)*vAlfa; gl_FragColor = vec4(vCor, a);
        #include <colorspace_fragment>
        }`,
    });
    this.obj = new THREE.Points(g, mat);
    this.obj.frustumCulled = false;
    this.obj.renderOrder = 5;
  }

  emitir(x: number, y: number, z: number, vx: number, vy: number, vz: number, qtd: number, tipo: TipoPart) {
    for (let k = 0; k < qtd; k++) {
      const i = this.prox;
      this.prox = (this.prox + 1) % this.n;
      const esp = tipo === 'terra' ? 3 : tipo === 'faisca' ? 5 : 1.2;
      this.pos[i * 3] = x + (Math.random() - 0.5) * 0.4;
      this.pos[i * 3 + 1] = y + Math.random() * 0.2;
      this.pos[i * 3 + 2] = z + (Math.random() - 0.5) * 0.4;
      this.vel[i * 3] = vx + (Math.random() - 0.5) * esp;
      this.vel[i * 3 + 1] = vy + Math.random() * esp * (tipo === 'poeira' ? 0.4 : 1);
      this.vel[i * 3 + 2] = vz + (Math.random() - 0.5) * esp;
      let c: THREE.Color;
      if (tipo === 'poeira') {
        c = this.corPoeira;
        this.tam[i] = 0.5 + Math.random() * 0.6;
        this.vidaMax[i] = 0.9 + Math.random() * 0.6;
        this.gravidade[i] = -0.6;
      } else if (tipo === 'terra') {
        c = this.corTerra;
        this.tam[i] = 0.14 + Math.random() * 0.16;
        this.vidaMax[i] = 0.8;
        this.gravidade[i] = 11;
      } else if (tipo === 'faisca') {
        c = this.corTmp.setHSL(0.12 + Math.random() * 0.05, 1, 0.65);
        this.tam[i] = 0.12 + Math.random() * 0.1;
        this.vidaMax[i] = 0.35;
        this.gravidade[i] = 4;
      } else {
        c = this.corTmp.setHSL(0.02 + Math.random() * 0.08, 1, 0.55);
        this.tam[i] = 0.3 + Math.random() * 0.25;
        this.vidaMax[i] = 0.35;
        this.gravidade[i] = -1;
      }
      this.cor[i * 3] = c.r;
      this.cor[i * 3 + 1] = c.g;
      this.cor[i * 3 + 2] = c.b;
      this.vida[i] = this.vidaMax[i];
    }
    if (qtd > 0) {
      this.vivas = true;
      this.corSuja = true;
    }
  }

  atualizar(dt: number) {
    if (!this.vivas) return;
    let alguma = false;
    for (let i = 0; i < this.n; i++) {
      if (this.vida[i] <= 0) {
        this.alfa[i] = 0;
        continue;
      }
      this.vida[i] -= dt;
      if (this.vida[i] <= 0) {
        this.alfa[i] = 0;
        continue;
      }
      alguma = true;
      const f = this.vida[i] / this.vidaMax[i];
      this.vel[i * 3 + 1] -= this.gravidade[i] * dt;
      this.vel[i * 3] *= 1 - dt * 1.5;
      this.vel[i * 3 + 2] *= 1 - dt * 1.5;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
      this.alfa[i] = this.gravidade[i] < 0 ? f * 0.55 : Math.min(1, f * 2);
      if (this.gravidade[i] < 0 && this.gravidade[i] > -0.8) this.tam[i] += dt * 1.2; // poeira abre
    }
    this.vivas = alguma;
    const g = this.obj.geometry;
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.alfa as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.tam as THREE.BufferAttribute).needsUpdate = true;
    if (this.corSuja) {
      (g.attributes.cor as THREE.BufferAttribute).needsUpdate = true;
      this.corSuja = false;
    }
  }
}
