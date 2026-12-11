import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { achatarModelo, type ModeloCompilado } from '../motor';
import { ANGULO_GARFO, EIXO_FRENTE, EIXO_TRAS, GUIDAO, MOVIMENTO_CENTRAL, PEDAL_X, PEDIVELA, SELIM } from '../modelos/bike';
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

/**
 * Funde todas as malhas rigidas de um grupo por material em um unico THREE.Mesh por material.
 * Corta ~85% das chamadas de desenho de bikes, rodas, garfos e capacetes sem mudar nada no visual.
 */
function fundirGrupo(alvo: THREE.Object3D) {
  const partes = achatarModelo(alvo);
  if (partes.length <= 1) {
    partes.forEach((p) => p.geo.dispose());
    return;
  }
  const porMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const p of partes) {
    const l = porMat.get(p.mat);
    if (l) l.push(p.geo);
    else porMat.set(p.mat, [p.geo]);
  }
  alvo.clear();
  for (const [mat, geos] of porMat) {
    if (geos.length === 1) {
      alvo.add(new THREE.Mesh(geos[0], mat));
      continue;
    }
    const norm = geos.map((g) => {
      const c = g.index ? g.toNonIndexed() : g.clone();
      for (const k of Object.keys(c.attributes)) if (k !== 'position' && k !== 'normal') c.deleteAttribute(k);
      if (!c.attributes.normal) c.computeVertexNormals();
      return c;
    });
    const junta = mergeGeometries(norm, false);
    if (junta) {
      norm.forEach((g) => g.dispose());
      geos.forEach((g) => g.dispose());
      alvo.add(new THREE.Mesh(junta, mat));
    } else {
      norm.forEach((g) => g.dispose());
      geos.forEach((g) => alvo.add(new THREE.Mesh(g, mat)));
    }
  }
}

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
  /** inclinacao do corpo/bike na curva (rad) */
  inclinacao: number;
  /** pedalando em pe: sobe e desce o quadril e balanca a bike */
  pedalando: boolean;
  /** guidao virando (rad) */
  guidaoAng: number;
  /** posicao aerodinamica em velocidade alta (0..1) */
  agachado?: number;
  /** arfagem do terreno (rad; negativo = descida ingreme) */
  arfagem?: number;
  /** intensidade de frenagem (0..1) */
  freando?: number;
  /** carga do bunny hop antes de soltar (0..1) */
  pularCarga?: number;
  /** angulo visual de deriva da traseira (rad) */
  deriva?: number;
  /** se o piloto esta no ar */
  noAr?: boolean;
}

export class Visual {
  raiz = new THREE.Group(); // posicao e rumo no mundo
  corpo = new THREE.Group(); // inclinacoes: arfagem, rolagem, giros de manobra
  bike = new THREE.Group(); // a bike pode girar em relacao ao piloto (tabletop, curva, sprint)
  /** origem no centro do corpo (1 m acima do chao): na queda ele gira em torno da barriga */
  piloto = new THREE.Group();
  private interno = new THREE.Group();
  private rodaT = new THREE.Group();
  private rodaF = new THREE.Group();
  private pedivela = new THREE.Group();
  /** pedais: fora da pedivela, porque ficam nivelados enquanto ela gira */
  private pedais = [new THREE.Group(), new THREE.Group()];
  /** rotulas de ligamento e protecoes articuladas de cada lado */
  private juntas: {
    ombro: THREE.Object3D[];
    anca: THREE.Object3D[];
    cotovelo: THREE.Object3D[];
    joelho: THREE.Object3D[];
    tornozelo: THREE.Object3D[];
    cotoveleira: THREE.Object3D[];
    joelheira: THREE.Object3D[];
  } = { ombro: [], anca: [], cotovelo: [], joelho: [], tornozelo: [], cotoveleira: [], joelheira: [] };
  /** conjunto dianteiro gira no eixo real da caixa de direcao (~63 graus) */
  private frente = new THREE.Group();
  /** pernas inferiores do garfo + roda dianteira: deslizam ao longo da bengala na compressao */
  private garfoBaixo = new THREE.Group();
  private eixoDirecao = new THREE.Vector3(0, Math.cos(ANGULO_GARFO), -Math.sin(ANGULO_GARFO)).normalize();
  private ossos: Record<string, THREE.Object3D[]> = {};
  private cabeca = new THREE.Group();
  private tronco!: THREE.Object3D;
  private quadril!: THREE.Object3D;
  private cintura!: THREE.Object3D;
  private colar!: THREE.Object3D;
  private pescoco!: THREE.Object3D;
  private ombros!: THREE.Object3D;
  private mochila!: THREE.Object3D;
  /** placa com o numero do piloto */
  placa: THREE.Mesh;

  constructor(bike: ModeloCompilado, piloto: ModeloCompilado, cores: { quadro: string; camisa: string; calca: string; capacete: string }, numero: number) {
    const b = bike.raiz.clone(true);
    recolorir(b, { quadro: cores.quadro, detalhe: cores.quadro }, cacheMat);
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
    fundirGrupo(this.rodaT);

    // frente: pivo centrado na caixa de direcao (~63 graus)
    this.frente.position.set(0, 0.84, 0.465);
    montarRoda('f', EIXO_FRENTE, this.rodaF);
    fundirGrupo(this.rodaF);
    this.rodaF.position.sub(this.frente.position);
    for (const id of ['perna_d', 'perna_e', 'retentor_d', 'retentor_e', 'arco_garfo_d', 'arco_garfo_e', 'arco_garfo_c', 'paralama_f', 'pinca_f']) {
      for (const o of pegarNo(b, id)) {
        o.position.sub(this.frente.position);
        this.garfoBaixo.add(o);
      }
    }
    fundirGrupo(this.garfoBaixo);
    this.garfoBaixo.add(this.rodaF);
    for (const id of ['bengala_d', 'bengala_e', 'coroa_garfo', 'coroa_baixa', 'mesa', 'guidao_c', 'guidao_e', 'guidao_d', 'guidao', 'manopla_d', 'manopla_e', 'manete_d', 'manete_e']) {
      for (const o of pegarNo(b, id)) {
        o.position.sub(this.frente.position);
        this.frente.add(o);
      }
    }
    fundirGrupo(this.frente);
    this.frente.add(this.garfoBaixo);

    this.pedivela.position.set(MOVIMENTO_CENTRAL[0], MOVIMENTO_CENTRAL[1], MOVIMENTO_CENTRAL[2]);
    for (const id of ['pedivela', 'pedivela_e', 'eixo_pedivela', 'coroa']) {
      for (const o of pegarNo(b, id)) {
        o.position.sub(this.pedivela.position);
        this.pedivela.add(o);
      }
    }
    fundirGrupo(this.pedivela);
    ['pedal_e', 'pedal_d'].forEach((id, i) => {
      for (const o of pegarNo(b, id)) {
        this.pedais[i].position.copy(o.position);
        o.position.set(0, 0, 0);
        this.pedais[i].add(o);
      }
    });
    // tudo que sobrou em 'b' e rigido no quadro (tubos, balanca, amortecedor, corrente, selim)
    fundirGrupo(b);
    this.bike.add(b, this.rodaT, this.frente, this.pedivela, ...this.pedais);

    // placa de numero na frente das bengalas (estilo Copa do Mundo de DH)
    const cv = document.createElement('canvas');
    cv.width = 128;
    cv.height = 96;
    const ctx = cv.getContext('2d')!;
    ctx.fillStyle = '#F4F4F2';
    ctx.fillRect(0, 0, 128, 96);
    ctx.fillStyle = cores.quadro;
    ctx.fillRect(0, 0, 128, 16);
    ctx.fillStyle = '#121316';
    ctx.font = 'bold 66px "Arial Black", Arial, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(numero), 64, 58);
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    this.placa = new THREE.Mesh(new THREE.PlaneGeometry(0.23, 0.175), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, side: THREE.DoubleSide }));
    this.placa.position.set(0, 0.9 - this.frente.position.y, 0.53 - this.frente.position.z);
    this.placa.rotation.x = -0.32;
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
    this.cintura = um('cintura');
    this.colar = um('colar_cervical');
    this.pescoco = um('pescoco');
    this.ombros = um('ombros');
    this.mochila = um('mochila');
    const protCostas = um('protetor_costas');
    if (protCostas) {
      protCostas.position.sub(this.mochila.position);
      this.mochila.add(protCostas);
    }

    // luva + punho acoplado e fundido antes de clonar para as duas maos
    const maoBase = um('mao');
    const punho = um('punho');
    if (punho) {
      punho.position.sub(maoBase.position);
      maoBase.add(punho);
      fundirGrupo(maoBase);
    }

    // tenis + sola acoplada antes de clonar para os dois pes
    const peBase = um('pe');
    const sola = um('sola_pe');
    if (sola) {
      sola.position.sub(peBase.position);
      peBase.add(sola);
    }
    this.ossos = {
      braco: dois('braco'),
      antebraco: dois('antebraco'),
      mao: [maoBase, maoBase.clone(true)],
      coxa: dois('coxa'),
      canela: dois('canela'),
      pe: [peBase, peBase.clone(true)],
    };
    this.juntas = {
      ombro: dois('junta_ombro'),
      anca: dois('junta_anca'),
      cotovelo: dois('junta_cotovelo'),
      joelho: dois('junta_joelho'),
      tornozelo: dois('junta_tornozelo'),
      cotoveleira: dois('cotoveleira'),
      joelheira: dois('joelheira'),
    };
    // peitoral acompanha o tronco; o colar cervical fica ancorado direto na base do pescoco
    const peitoral = um('peitoral');
    if (peitoral) {
      peitoral.position.sub(this.tronco.position);
      this.tronco.add(peitoral);
    }

    // capacete full-face estilo motocross/DH: casco, queixeira em bico, pala longa, parafusos,
    // borracha de base, oculos espelhados, ponte nasal, faixa larga e clipe traseiro
    for (const id of [
      'capacete', 'queixeira_e', 'queixeira_d', 'queixeira_bico',
      'pala', 'asa_pala_e', 'asa_pala_d', 'parafuso_e', 'parafuso_d',
      'borda_base_e', 'borda_base_d', 'borda_base_t', 'grade_queixo', 'respiro_testa',
      'forro_olhos', 'viseira', 'oculos_topo', 'oculos_base', 'oculos_e', 'oculos_d', 'nariz_oculos',
      'faixa_e', 'faixa_d', 'faixa_logo_e', 'faixa_logo_d', 'faixa_tras', 'clipe_faixa', 'listra',
    ]) {
      for (const o of pegarNo(p, id)) {
        o.position.y -= 1.0;
        this.cabeca.add(o);
      }
    }
    // 28 pecas do capacete viram apenas ~5 malhas fundidas por material
    fundirGrupo(this.cabeca);
    this.interno.add(this.tronco, this.quadril, this.cintura, this.colar, this.pescoco, this.ombros, this.mochila, this.cabeca);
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

  // vetores de trabalho (zero alocacao por quadro no laco de IK)
  private tA = new THREE.Vector3();
  private tB = new THREE.Vector3();
  private tC = new THREE.Vector3();
  private tD = new THREE.Vector3();
  private tE = new THREE.Vector3();
  private tM = new THREE.Matrix4();
  private vPivoRot = new THREE.Vector3();
  private vQuadril = new THREE.Vector3();
  private vPeito = new THREE.Vector3();
  private vTmp1 = new THREE.Vector3();
  private vTmp2 = new THREE.Vector3();
  private vCabeca = new THREE.Vector3();
  private vAnca = new THREE.Vector3();
  private vJoelho = new THREE.Vector3();
  private vPe = new THREE.Vector3();
  private vOmbro = new THREE.Vector3();
  private vCotovelo = new THREE.Vector3();
  private vMao = new THREE.Vector3();
  private vDica = new THREE.Vector3();
  private vAlvoTmp = new THREE.Vector3();
  private yUp = new THREE.Vector3(0, 1, 0);
  private zFrente = new THREE.Vector3(0, 0, 1);

  /** orienta protecao (joelheira/cotoveleira) pela bissetriz externa da dobra da junta */
  private posicionarProtecao(o: THREE.Object3D, a: V, j: V, b: V, dica: V, desloc: number) {
    const u1 = this.tA.copy(a).sub(j).normalize();
    const u2 = this.tB.copy(b).sub(j).normalize();
    const zAxis = this.tC.copy(u1).add(u2).multiplyScalar(-1);
    if (zAxis.lengthSq() < 0.01) zAxis.copy(dica);
    zAxis.normalize();
    const eixoY = this.tD.copy(a).sub(b).normalize();
    const xAxis = this.tE.crossVectors(eixoY, zAxis);
    if (xAxis.lengthSq() < 1e-4) xAxis.set(1, 0, 0);
    xAxis.normalize();
    const yAxis = this.tD.crossVectors(zAxis, xAxis).normalize();
    this.tM.makeBasis(xAxis, yAxis, zAxis);
    o.position.copy(j).addScaledVector(zAxis, desloc);
    o.quaternion.setFromRotationMatrix(this.tM);
  }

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
  private bm = new THREE.Matrix4();
  private fm = new THREE.Matrix4();

  /**
   * dois ossos de A ate T, dobrando para o lado de 'dica'. Alvo um pouco longe demais
   * (pose de manobra, bike girada) estica os dois ossos ate 18% em vez de soltar a mao do
   * guidao ou o pe do pedal: membro esticado le como esforco, mao no ar le como defeito.
   */
  private ik(a: V, t: V, l1: number, l2: number, dica: V, saidaJunta: V) {
    const d0 = this.tB.copy(t).sub(a);
    let d = d0.length();
    const estica = clamp(d / (l1 + l2 - 0.002), 1, 1.18);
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

  atualizar(e: EstadoVisual) {
    this.rodaT.rotation.x = e.rodaAng;
    this.rodaF.rotation.x = e.rodaAng;
    this.pedivela.rotation.x = e.pedalAng;

    // esterco ao longo do eixo real da caixa de direcao (~63 graus) + curso real do garfo
    this.frente.quaternion.setFromAxisAngle(this.eixoDirecao, e.guidaoAng);
    const curso = clamp(e.compressao, 0, 1) * 0.14;
    this.garfoBaixo.position.copy(this.eixoDirecao).multiplyScalar(curso);
    this.frente.updateMatrix();

    const alv = e.pose ? POSES[e.pose] : null;
    const w = alv ? e.pesoPose : 0;
    const declive = clamp(-(e.arfagem ?? 0), 0, 0.85);
    const freio = clamp(e.freando ?? 0, 0, 1);
    const cargaPulo = clamp(e.pularCarga ?? 0, 0, 1);
    const deriva = e.deriva ?? 0;
    const noAr = !!e.noAr;

    // separacao bike-corpo (tecnica real de DH): nas curvas a bike deita mais sob o piloto;
    // no sprint em pe a bike balanca de um lado para o outro a cada pedalada
    const balancoBike = e.pedalando && !noAr ? Math.sin(e.pedalAng) * 0.09 : 0;
    const inclBikeExtra = !noAr ? e.inclinacao * 0.28 + balancoBike : 0;
    const br = alv?.bike;
    // mergulho sutil da frente quando freia forte + deriva da traseira na derrapagem
    const mergulhoFreio = !noAr ? freio * 0.055 : 0;
    this.bike.rotation.set(
      (br?.[0] ?? 0) * w + mergulhoFreio,
      (br?.[1] ?? 0) * w + deriva,
      (br?.[2] ?? 0) * w + inclBikeExtra * (1 - w)
    );
    // gira em torno do quadril nas manobras de tabletop; na compressao o quadro afunda enquanto o garfo absorve
    this.qBike.setFromEuler(this.bike.rotation);
    this.vPivoRot.copy(this.pivoBike).applyQuaternion(this.qBike);
    this.bike.position.copy(this.pivoBike).sub(this.vPivoRot);
    this.bike.position.y -= curso * 0.72;
    this.bike.updateMatrix();
    this.bm.copy(this.bike.matrix);
    this.fm.multiplyMatrices(this.bm, this.frente.matrix);

    const [pe0, pe1] = this.pedais;
    const ang0 = e.pedalAng;
    // rotacao da pedivela em torno de +X: o pe de baixo vai para tras, que e pedalar para frente
    pe0.position.set(PEDAL_X, MOVIMENTO_CENTRAL[1] - Math.cos(ang0) * PEDIVELA, MOVIMENTO_CENTRAL[2] - Math.sin(ang0) * PEDIVELA);
    pe1.position.set(-PEDAL_X, MOVIMENTO_CENTRAL[1] + Math.cos(ang0) * PEDIVELA, MOVIMENTO_CENTRAL[2] + Math.sin(ang0) * PEDIVELA);

    // ---- postura de ataque real de DH ("baixo sobre o movimento central, nao duro atras") ----
    const agachaBase =
      e.compressao * 0.22 +
      (e.agachado ?? 0) * 0.15 +
      declive * 0.13 +
      freio * 0.08 +
      cargaPulo * 0.18 +
      (noAr && w < 0.1 ? 0.09 : 0);
    const recuo = declive * 0.14 + freio * 0.12 + cargaPulo * 0.05;
    const balancoY = e.pedalando && !noAr ? Math.sin(e.pedalAng * 2) * 0.032 : 0;
    const balancoX = e.pedalando && !noAr ? -Math.sin(e.pedalAng) * 0.055 : 0;

    // contrabalanco do corpo na curva: enquanto a bike deita, o quadril e o peito sustentam o peso sobre o pedal externo
    const contraCorpo = !noAr ? Math.sin(e.inclinacao) * 0.11 * (1 - w) : 0;
    const quadril = this.vQuadril.set(balancoX + contraCorpo * 0.45, 0.99 - agachaBase + balancoY, -0.27 - recuo);
    if (alv?.quadril) quadril.addScaledVector(alv.quadril, w);

    const peito = this.vPeito.set(
      balancoX * 0.65 - Math.sin(e.inclinacao) * 0.09 * (1 - w),
      1.36 - agachaBase * 0.85 - (e.agachado ?? 0) * 0.11 - declive * 0.06,
      0.06 + (e.agachado ?? 0) * 0.09 - recuo * 0.65
    );
    if (alv?.peito) peito.addScaledVector(alv.peito, w);

    // tronco, cintura e quadril (sobreposicao continua sem fresta na lombar)
    this.vTmp1.set(quadril.x, quadril.y + 0.02, quadril.z + 0.01);
    this.vTmp2.set(peito.x, peito.y + 0.075, peito.z);
    this.osso(this.tronco, this.vTmp1, this.vTmp2, 0.44);
    this.quadril.position.copy(quadril);
    this.quadril.quaternion.copy(this.tronco.quaternion);
    this.cintura.position.set(quadril.x, quadril.y + 0.065, quadril.z + 0.008);
    this.cintura.quaternion.copy(this.tronco.quaternion);

    // mochila + protetor de coluna nas costas: colados ao tronco
    this.tC.set(0, 0, -1).applyQuaternion(this.tronco.quaternion);
    this.mochila.position.copy(this.tronco.position).addScaledVector(this.tC, 0.145);
    this.mochila.position.y += 0.03;
    this.mochila.quaternion.copy(this.tronco.quaternion);

    this.vTmp1.set(peito.x + 0.188, peito.y + 0.02, peito.z - 0.015);
    this.vTmp2.set(peito.x - 0.188, peito.y + 0.02, peito.z - 0.015);
    this.osso(this.ombros, this.vTmp1, this.vTmp2);

    // protetor cervical ancorado na base do pescoco (sem distorcer com a escala do tronco)
    this.colar.position.set(peito.x, peito.y + 0.132, peito.z + 0.022);
    this.colar.quaternion.copy(this.tronco.quaternion);

    // cabeca: olhos erguidos para a pista adiante nas descidas ingremes e olhando para dentro da curva
    const cabecaC = this.vCabeca.set(peito.x, peito.y + 0.272, peito.z + 0.095);
    this.vTmp1.set(peito.x, peito.y + 0.085, peito.z + 0.01);
    this.vTmp2.set(cabecaC.x, cabecaC.y + 0.02, cabecaC.z);
    this.osso(this.pescoco, this.vTmp1, this.vTmp2, 0.19);
    this.cabeca.position.copy(cabecaC);
    const olharCurva = clamp(e.guidaoAng * 1.1 - e.inclinacao * 0.4, -0.55, 0.55);
    const olharFrente = clamp(0.12 - declive * 0.42 + freio * 0.06, -0.35, 0.22);
    this.cabeca.rotation.set(olharFrente, olharCurva, -e.inclinacao * 0.45, 'YXZ');

    // calcanhares abaixados ("heavy feet") nos pedais plataforma: mais forte em descida e freada
    const calcanharBaixo = -(0.16 + declive * 0.26 + freio * 0.22);

    for (let lado = 0; lado < 2; lado++) {
      const sx = lado === 0 ? 1 : -1;
      // ---- perna (rotulas no quadril, joelho e tornozelo + joelheira orientada na bissetriz) ----
      const pd = this.pedais[lado].position;
      const pe = this.vPe.set(pd.x - sx * 0.016, pd.y + 0.052, pd.z + 0.024).applyMatrix4(this.bm);
      const peAlvo = alv?.pe[lado];
      if (peAlvo) pe.lerp(peAlvo, w);
      if (e.chute && e.socoLado === lado && e.socoFase >= 0) {
        const f = Math.sin(e.socoFase * Math.PI);
        pe.lerp(this.vAlvoTmp.set(sx * 1.0, 0.85, 0.25), f);
      }
      const anca = this.vAnca.set(quadril.x + sx * 0.102, quadril.y - 0.035, quadril.z);
      const joelho = this.vJoelho;
      const dicaJoelho = this.vDica.set(sx * 0.28 - e.inclinacao * 0.15, 0.2, 1);
      this.ik(anca, pe, OSSO.coxa, OSSO.canela, dicaJoelho, joelho);
      this.osso(this.ossos.coxa[lado], anca, joelho, OSSO.coxa);
      this.osso(this.ossos.canela[lado], joelho, pe, OSSO.canela);
      this.juntas.anca[lado].position.copy(anca);
      this.juntas.joelho[lado].position.copy(joelho);
      this.juntas.tornozelo[lado].position.copy(pe);
      this.posicionarProtecao(this.juntas.joelheira[lado], anca, joelho, pe, dicaJoelho, 0.044);
      const pez = this.ossos.pe[lado];
      pez.position.set(pe.x, pe.y - 0.024, pe.z + 0.052);
      pez.rotation.set(peAlvo ? calcanharBaixo * (1 - w) : calcanharBaixo, 0, -inclBikeExtra * 0.4 * (1 - w), 'YXZ');

      // ---- braco (ombro encaixado, cotovelo continuo + cotoveleira na bissetriz + punho fechado) ----
      const mao = this.vMao.set(sx * 0.34, GUIDAO[1] - this.frente.position.y, GUIDAO[2] - this.frente.position.z).applyMatrix4(this.fm);
      const maoAlvo = alv?.mao[lado];
      if (maoAlvo) mao.lerp(maoAlvo, w);
      if (!e.chute && e.socoLado === lado && e.socoFase >= 0) {
        const f = Math.sin(e.socoFase * Math.PI);
        mao.lerp(this.vAlvoTmp.set(sx * 1.05, 1.42, 0.3), f);
      }
      const ombro = this.vOmbro.set(peito.x + sx * 0.188, peito.y + 0.02, peito.z - 0.015);
      const cotovelo = this.vCotovelo;
      const dicaCotovelo = this.vDica.set(sx * 1.15, 0.06, -0.45);
      this.ik(ombro, mao, OSSO.braco, OSSO.antebraco, dicaCotovelo, cotovelo);
      this.osso(this.ossos.braco[lado], ombro, cotovelo, OSSO.braco);
      this.osso(this.ossos.antebraco[lado], cotovelo, mao, OSSO.antebraco);
      this.juntas.ombro[lado].position.copy(ombro);
      this.juntas.cotovelo[lado].position.copy(cotovelo);
      this.posicionarProtecao(this.juntas.cotoveleira[lado], ombro, cotovelo, mao, dicaCotovelo, 0.032);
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
