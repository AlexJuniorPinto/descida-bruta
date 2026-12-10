import * as THREE from 'three';
import type { ModeloCompilado } from '../motor';
import { EIXO_FRENTE, EIXO_TRAS, GUIDAO, MOVIMENTO_CENTRAL, PEDAL_X, PEDIVELA, SELIM } from '../modelos/bike';
import { OSSO } from '../modelos/piloto';
import { clamp } from '../util';
import type { Pose } from '../dados';

/**
 * Corpo do piloto e da bike. Espaco local: frente +Z, cima +Y e +X e a ESQUERDA do
 * piloto (a direita e -X, pela convencao do jogo). Indice 0 = esquerda, 1 = direita.
 */
type V = THREE.Vector3;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

interface Alvos {
  mao: [V | null, V | null];
  pe: [V | null, V | null];
  quadril?: V;
  peito?: V;
  bike?: [number, number, number];
}

const POSES: Record<Pose, Alvos> = {
  umamao: { mao: [null, v3(-0.62, 1.55, 0.0)], pe: [null, null], peito: v3(0, 0.08, -0.05) },
  umpe: { mao: [null, null], pe: [null, v3(-0.55, 0.78, -0.1)] },
  canca: { mao: [null, null], pe: [v3(-0.36, 0.62, 0.2), null], quadril: v3(-0.05, 0.05, 0) },
  nacnac: { mao: [null, null], pe: [null, v3(-0.6, 1.0, -0.75)], quadril: v3(0.05, 0.1, 0) },
  tabletop: { mao: [null, null], pe: [null, null], bike: [0, 0.15, 1.05], peito: v3(0, 0.05, 0) },
  semmao: { mao: [v3(0.5, 1.82, 0.05), v3(-0.5, 1.82, 0.05)], pe: [null, null], peito: v3(0, 0.12, -0.12) },
  tobogan: { mao: [null, v3(-0.05, 0.92, -0.32)], pe: [null, null], bike: [0.25, 0.55, 0.35] },
  sempe: { mao: [null, null], pe: [v3(0.32, 0.72, -0.8), v3(-0.32, 0.72, -0.8)], quadril: v3(0, 0.15, -0.05) },
  tesoura: { mao: [null, null], pe: [v3(0.18, 0.6, 0.55), v3(-0.18, 0.95, -0.8)], quadril: v3(0, 0.1, 0) },
  abraco: { mao: [v3(-0.12, 1.08, 0.44), v3(0.12, 1.08, 0.44)], pe: [null, null], peito: v3(0, -0.12, 0.12) },
  superman: { mao: [null, null], pe: [v3(0.16, 1.2, -1.2), v3(-0.16, 1.2, -1.2)], quadril: v3(0, 0.3, -0.35), peito: v3(0, 0.05, 0.12) },
  pendurado: { mao: [v3(0.45, 1.9, 0.0), v3(-0.45, 1.9, 0.0)], pe: [v3(0.22, 1.1, 0.42), v3(-0.22, 1.1, 0.42)], quadril: v3(0, 0.45, 0.05), peito: v3(0, 0.25, -0.1) },
  preguica: { mao: [v3(0.3, 1.75, -0.65), v3(-0.3, 1.75, -0.65)], pe: [v3(0.3, 1.05, 0.42), v3(-0.3, 1.05, 0.42)], quadril: v3(0, -0.05, -0.1), peito: v3(0, -0.2, -0.55) },
  xis: { mao: [v3(-0.3, 1.02, 0.42), v3(0.3, 1.02, 0.42)], pe: [null, null], bike: [0, 0.9, 0] },
  assinatura: { mao: [v3(0.7, 1.6, 0.5), null], pe: [v3(0.2, 1.35, -1.3), v3(-0.2, 1.35, -1.3)], quadril: v3(0, 0.5, -0.4), peito: v3(0, 0.25, 0.25), bike: [0.2, 0.3, 1.4] },
};

/** acha o grupo de cada no pelo userData que o motor grava (sobrevive ao clone) */
function pegarNo(raiz: THREE.Object3D, id: string): THREE.Object3D[] {
  const r: THREE.Object3D[] = [];
  raiz.children.forEach((c) => {
    if (c.userData?.nodeId === id) r.push(c);
  });
  return r;
}

function recolorir(raiz: THREE.Object3D, cores: Record<string, string>, cache: Map<string, THREE.Material>) {
  raiz.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.MeshStandardMaterial;
    const cor = cores[mat.name];
    if (!cor) return;
    const k = `${mat.name}:${cor}`;
    let novo = cache.get(k);
    if (!novo) {
      const c = mat.clone();
      c.color = new THREE.Color(cor);
      novo = c;
      cache.set(k, novo);
    }
    m.material = novo;
  });
}

const cacheMat = new Map<string, THREE.Material>();

export interface EstadoVisual {
  rodaAng: number;
  pedalAng: number;
  /** pose de manobra e o peso dela (0..1) */
  pose: Pose | null;
  pesoPose: number;
  /** soco: lado (0 esq, 1 dir), fase 0..1, -1 parado; chute usa o pe */
  socoLado: number;
  socoFase: number;
  chute: boolean;
  /** compressao da suspensao (0..1) e agachamento do piloto */
  compressao: number;
  /** inclinacao do corpo na curva (rad) */
  inclinacao: number;
  /** pedalando em pe: sobe e desce o quadril */
  pedalando: boolean;
  /** guidao virando (rad) */
  guidaoAng: number;
  /** posicao aerodinamica em velocidade alta (0..1) */
  agachado?: number;
}

export class Visual {
  raiz = new THREE.Group(); // posicao e rumo no mundo
  corpo = new THREE.Group(); // inclinacoes: arfagem, rolagem, giros de manobra
  bike = new THREE.Group(); // a bike pode girar em relacao ao piloto (tabletop)
  /** origem no centro do corpo (1 m acima do chao): na queda ele gira em torno da barriga */
  piloto = new THREE.Group();
  private interno = new THREE.Group();
  private rodaT = new THREE.Group();
  private rodaF = new THREE.Group();
  private pedivela = new THREE.Group();
  /** pedais: fora da pedivela, porque ficam nivelados enquanto ela gira */
  private pedais = [new THREE.Group(), new THREE.Group()];
  /** ombro e cotovelo de cada lado, joelho de cada lado */
  private juntas: { ombro: THREE.Object3D[]; cotovelo: THREE.Object3D[]; joelho: THREE.Object3D[] } = { ombro: [], cotovelo: [], joelho: [] };
  private frente = new THREE.Group(); // garfo, guidao e roda da frente giram juntos
  private ossos: Record<string, THREE.Object3D[]> = {};
  private cabeca = new THREE.Group();
  private tronco!: THREE.Object3D;
  private quadril!: THREE.Object3D;
  private pescoco!: THREE.Object3D;
  private ombros!: THREE.Object3D;
  private mochila!: THREE.Object3D;
  /** placa com o numero do piloto */
  placa: THREE.Mesh;

  constructor(bike: ModeloCompilado, piloto: ModeloCompilado, cores: { quadro: string; camisa: string; calca: string; capacete: string }, numero: number) {
    const b = bike.raiz.clone(true);
    recolorir(b, { quadro: cores.quadro }, cacheMat);
    // rodas: cada roda vira um grupo no eixo, para girar
    const montarRoda = (suf: string, eixo: readonly number[], grupo: THREE.Group) => {
      grupo.position.set(eixo[0], eixo[1], eixo[2]);
      for (const id of [`pneu_${suf}`, `aro_${suf}`, `cubo_${suf}`, `disco_${suf}`, `cassete_${suf}`, `blocos_${suf}`, `raio_${suf}_0`]) {
        for (const o of pegarNo(b, id)) {
          o.position.sub(grupo.position);
          grupo.add(o);
        }
      }
    };
    montarRoda('t', EIXO_TRAS, this.rodaT);
    // frente: o eixo de direcao passa pela caixa; simplificado como eixo vertical no guidao
    this.frente.position.set(0, 0, (GUIDAO[2] + EIXO_FRENTE[2]) / 2);
    montarRoda('f', EIXO_FRENTE, this.rodaF);
    this.rodaF.position.sub(this.frente.position);
    this.frente.add(this.rodaF);
    for (const id of ['bengala_d', 'bengala_e', 'perna_d', 'perna_e', 'coroa_garfo', 'coroa_baixa', 'mesa', 'guidao', 'manopla_d', 'manopla_e', 'manete_d', 'manete_e']) {
      for (const o of pegarNo(b, id)) {
        o.position.sub(this.frente.position);
        this.frente.add(o);
      }
    }
    this.pedivela.position.set(MOVIMENTO_CENTRAL[0], MOVIMENTO_CENTRAL[1], MOVIMENTO_CENTRAL[2]);
    for (const id of ['pedivela', 'pedivela_e', 'eixo_pedivela', 'coroa']) {
      for (const o of pegarNo(b, id)) {
        o.position.sub(this.pedivela.position);
        this.pedivela.add(o);
      }
    }
    ['pedal_e', 'pedal_d'].forEach((id, i) => {
      for (const o of pegarNo(b, id)) {
        this.pedais[i].position.copy(o.position);
        o.position.set(0, 0, 0);
        this.pedais[i].add(o);
      }
    });
    this.bike.add(b, this.rodaT, this.frente, this.pedivela, ...this.pedais);

    // placa de numero na frente do guidao
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 96;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#F4F4F2';
    ctx.fillRect(0, 0, 128, 96);
    ctx.fillStyle = cores.quadro;
    ctx.fillRect(0, 0, 128, 14);
    ctx.fillStyle = '#121316';
    ctx.font = 'bold 66px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(numero), 64, 56);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.placa = new THREE.Mesh(new THREE.PlaneGeometry(0.24, 0.18), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6, side: THREE.DoubleSide }));
    this.placa.position.set(0, 0.92, 0.47 - this.frente.position.z);
    this.frente.add(this.placa);

    // piloto
    const p = piloto.raiz.clone(true);
    recolorir(p, { camisa: cores.camisa, calca: cores.calca, capacete: cores.capacete }, cacheMat);
    const um = (id: string) => pegarNo(p, id)[0];
    const dois = (id: string) => {
      const o = um(id);
      return [o, o.clone(true)];
    };
    this.tronco = um('tronco');
    this.quadril = um('quadril');
    this.pescoco = um('pescoco');
    this.ombros = um('ombros');
    this.mochila = um('mochila');
    this.ossos = {
      braco: dois('braco'),
      antebraco: dois('antebraco'),
      mao: dois('mao'),
      coxa: dois('coxa'),
      canela: dois('canela'),
      pe: dois('pe'),
    };
    const juntaB = um('junta_braco');
    const juntaP = um('junta_perna');
    const cotoveleira = um('cotoveleira');
    this.juntas = {
      ombro: [juntaB, juntaB.clone(true)],
      cotovelo: [cotoveleira, cotoveleira.clone(true)],
      joelho: [juntaP, juntaP.clone(true)],
    };
    // peitoral: filho do tronco, que o carrega na inclinacao e no esticar. O no do motor
    // foi compilado no mesmo centro do tronco, entao a posicao local ja e a certa
    this.tronco.add(um('peitoral'));
    // capacete fundido + viseira + listra: o centro da cabeca vira a origem
    for (const id of ['capacete', 'viseira', 'listra']) {
      for (const o of pegarNo(p, id)) {
        o.position.y -= 1.0;
        this.cabeca.add(o);
      }
    }
    this.interno.add(this.tronco, this.quadril, this.pescoco, this.ombros, this.mochila, this.cabeca);
    for (const l of Object.values(this.ossos)) for (const o of l) this.interno.add(o);
    for (const l of Object.values(this.juntas)) for (const o of l) this.interno.add(o);
    this.piloto.position.set(0, 1, 0);
    this.interno.position.set(0, -1, 0);
    this.piloto.add(this.interno);
    this.corpo.add(this.bike, this.piloto);
    this.raiz.add(this.corpo);
    this.raiz.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });
  }

  // vetores de trabalho
  private tA = new THREE.Vector3();
  private tB = new THREE.Vector3();
  private tC = new THREE.Vector3();
  private yUp = new THREE.Vector3(0, 1, 0);
  private zFrente = new THREE.Vector3(0, 0, 1);

  /** poe a peca entre a e b; com 'base' (comprimento da peca), estica ate cobrir o vao */
  private osso(o: THREE.Object3D, a: V, b: V, base = 0) {
    o.position.copy(a).add(b).multiplyScalar(0.5);
    this.tA.copy(b).sub(a);
    const len = this.tA.length();
    this.tA.multiplyScalar(1 / (len || 1));
    o.quaternion.setFromUnitVectors(this.yUp, this.tA);
    if (base > 0) o.scale.set(1, Math.max(0.6, len / base), 1);
  }

  private pivoBike = new THREE.Vector3(0, 0.85, 0);
  private qBike = new THREE.Quaternion();

  /**
   * dois ossos de A ate T, dobrando para o lado de 'dica'. Alvo um pouco longe demais
   * (pose de manobra, bike girada) estica os dois ossos ate 18% em vez de soltar a mao do
   * guidao ou o pe do pedal: membro esticado le como esforco, mao no ar le como defeito.
   */
  private ik(a: V, t: V, l1: number, l2: number, dica: V, saidaJunta: V) {
    const d0 = this.tB.copy(t).sub(a);
    let d = d0.length();
    const estica = clamp((d / (l1 + l2 - 0.002)), 1, 1.18);
    l1 *= estica;
    l2 *= estica;
    const max = l1 + l2 - 0.002;
    if (d > max) {
      d0.multiplyScalar(max / d);
      t.copy(a).add(d0);
      d = max;
    }
    d = Math.max(d, Math.abs(l1 - l2) + 0.01);
    const dir = d0.normalize();
    const aLen = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, l1 * l1 - aLen * aLen));
    const perp = this.tC.copy(dica).addScaledVector(dir, -dica.dot(dir)).normalize();
    saidaJunta.copy(a).addScaledVector(dir, aLen).addScaledVector(perp, h);
  }

  private bm = new THREE.Matrix4();

  atualizar(e: EstadoVisual) {
    this.rodaT.rotation.x = e.rodaAng;
    this.rodaF.rotation.x = e.rodaAng;
    this.pedivela.rotation.x = e.pedalAng;
    this.frente.rotation.y = e.guidaoAng;
    const alv = e.pose ? POSES[e.pose] : null;
    const w = alv ? e.pesoPose : 0;
    // a bike gira em relacao ao corpo nas manobras de tabletop
    const br = alv?.bike;
    this.bike.rotation.set((br?.[0] ?? 0) * w, (br?.[1] ?? 0) * w, (br?.[2] ?? 0) * w);
    // gira em torno do quadril, nao do chao: no tabletop a bike deita do lado do piloto
    this.qBike.setFromEuler(this.bike.rotation);
    this.bike.position.copy(this.pivoBike).sub(this.pivoBike.clone().applyQuaternion(this.qBike));
    this.bike.position.y -= e.compressao * 0.06;
    this.bike.updateMatrix();
    this.bm.copy(this.bike.matrix);

    const [pe0, pe1] = this.pedais;
    const ang0 = e.pedalAng;
    // rotacao da pedivela em torno de +X: o pe de baixo vai para tras, que e pedalar para frente
    pe0.position.set(PEDAL_X, MOVIMENTO_CENTRAL[1] - Math.cos(ang0) * PEDIVELA, MOVIMENTO_CENTRAL[2] - Math.sin(ang0) * PEDIVELA);
    pe1.position.set(-PEDAL_X, MOVIMENTO_CENTRAL[1] + Math.cos(ang0) * PEDIVELA, MOVIMENTO_CENTRAL[2] + Math.sin(ang0) * PEDIVELA);

    const agacha = e.compressao * 0.22 + (e.agachado ?? 0) * 0.16;
    const balanco = e.pedalando ? Math.sin(e.pedalAng * 2) * 0.03 : 0;
    const quadril = v3(0, 1.0 - agacha + balanco, -0.22);
    if (alv?.quadril) quadril.addScaledVector(alv.quadril, w);
    const peito = v3(0, 1.38 - agacha * 0.8 - (e.agachado ?? 0) * 0.1, 0.07 + (e.agachado ?? 0) * 0.1);
    if (alv?.peito) peito.addScaledVector(alv.peito, w);
    // inclina o tronco para dentro da curva
    peito.x -= Math.sin(e.inclinacao) * 0.18;

    // tronco e quadril
    this.osso(this.tronco, quadril.clone().add(v3(0, 0.08, 0.02)), peito.clone().add(v3(0, 0.08, 0)), 0.42);
    this.quadril.position.copy(quadril);
    this.quadril.quaternion.copy(this.tronco.quaternion);
    // mochila nas costas: segue a inclinacao do tronco, encostada nele
    this.tC.set(0, 0, -1).applyQuaternion(this.tronco.quaternion);
    this.mochila.position.copy(this.tronco.position).addScaledVector(this.tC, 0.145).add(v3(0, 0.03, 0));
    this.mochila.quaternion.copy(this.tronco.quaternion);
    const ombroE = peito.clone().add(v3(0.2, 0.02, -0.02));
    this.osso(this.ombros, ombroE, peito.clone().add(v3(-0.2, 0.02, -0.02)));
    const cabecaC = peito.clone().add(v3(0, 0.27, 0.1));
    this.osso(this.pescoco, peito.clone().add(v3(0, 0.12, 0.03)), cabecaC, 0.16);
    this.cabeca.position.copy(cabecaC);
    this.cabeca.rotation.set(0.15, 0, -e.inclinacao * 0.5);

    for (let lado = 0; lado < 2; lado++) {
      const sx = lado === 0 ? 1 : -1;
      // ---- perna ----
      const ang = e.pedalAng + (lado === 0 ? 0 : Math.PI);
      const pedal = this.pedais[lado].position.clone().add(v3(-sx * 0.02, 0.055, 0.03));
      pedal.applyMatrix4(this.bm);
      let pe = pedal;
      const peAlvo = alv?.pe[lado];
      if (peAlvo) pe = pe.lerp(peAlvo, w);
      if (e.chute && e.socoLado === lado && e.socoFase >= 0) {
        const f = Math.sin(e.socoFase * Math.PI);
        pe.lerp(v3(sx * 1.0, 0.85, 0.25), f);
      }
      const anca = quadril.clone().add(v3(sx * 0.1, -0.04, 0));
      const joelho = new THREE.Vector3();
      this.ik(anca, pe, OSSO.coxa, OSSO.canela, v3(sx * 0.25, 0.2, 1), joelho);
      this.osso(this.ossos.coxa[lado], anca, joelho, OSSO.coxa);
      this.osso(this.ossos.canela[lado], joelho, pe, OSSO.canela);
      this.juntas.joelho[lado].position.copy(joelho);
      const pez = this.ossos.pe[lado];
      pez.position.copy(pe).add(v3(0, -0.03, 0.04));
      pez.quaternion.identity();

      // ---- braco ----
      const grip = v3(sx * 0.34, GUIDAO[1], GUIDAO[2]);
      grip.sub(this.frente.position).applyAxisAngle(this.yUp, e.guidaoAng).add(this.frente.position);
      grip.applyMatrix4(this.bm);
      let mao = grip;
      const maoAlvo = alv?.mao[lado];
      if (maoAlvo) mao = mao.lerp(maoAlvo, w);
      if (!e.chute && e.socoLado === lado && e.socoFase >= 0) {
        const f = Math.sin(e.socoFase * Math.PI);
        mao.lerp(v3(sx * 1.05, 1.42, 0.3), f);
      }
      const ombro = peito.clone().add(v3(sx * 0.2, 0.02, -0.02));
      const cotovelo = new THREE.Vector3();
      this.ik(ombro, mao, OSSO.braco, OSSO.antebraco, v3(sx * 0.8, 0.1, -0.6), cotovelo);
      this.osso(this.ossos.braco[lado], ombro, cotovelo, OSSO.braco);
      this.osso(this.ossos.antebraco[lado], cotovelo, mao, OSSO.antebraco);
      this.juntas.ombro[lado].position.copy(ombro);
      this.juntas.cotovelo[lado].position.copy(cotovelo);
      // a luva segue o antebraco: fechada na manopla, nao uma bola solta no fim do braco
      const luva = this.ossos.mao[lado];
      luva.position.copy(mao);
      luva.quaternion.setFromUnitVectors(this.zFrente, this.tA.copy(mao).sub(cotovelo).normalize());
    }
  }

  dispose() {
    this.raiz.removeFromParent();
  }
}

export { SELIM };
