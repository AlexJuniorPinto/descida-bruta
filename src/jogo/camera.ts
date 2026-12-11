import * as THREE from 'three';
import type { Pista } from '../mundo/pista';
import { Dica } from '../mundo/pista';
import { aproxima, clamp } from '../util';
import type { Piloto } from './piloto';

/**
 * Camera de perseguicao: baixa e perto, abre o angulo com a velocidade e treme no
 * pouso pesado e no soco. Quando o jogador cai, para de seguir e assiste a queda.
 */
export class CameraJogo {
  cam: THREE.PerspectiveCamera;
  private pos = new THREE.Vector3();
  private olhar = new THREE.Vector3();
  private tremor = 0;
  private fov = 68;
  private rolagem = 0;
  private dica = new Dica();
  private rumoSuave = 0;
  private iniciada = false;
  modo: 'perseguir' | 'orbita' = 'perseguir';
  private orbita = 0;

  constructor(aspecto: number) {
    this.cam = new THREE.PerspectiveCamera(68, aspecto, 0.1, 2400);
  }

  tremer(f: number) {
    this.tremor = Math.max(this.tremor, f);
  }

  reiniciar() {
    this.iniciada = false;
  }

  /** abertura: durante a contagem a camera vem de frente do pelotao ate as costas do
   * jogador. t vai de 0 (inicio) a 1 (assume a perseguicao). */
  abertura(t: number, p: Piloto, pista: Pista) {
    const e = t * t * (3 - 2 * t);
    const f = new THREE.Vector3(Math.sin(p.rumo), 0, Math.cos(p.rumo));
    const r = new THREE.Vector3(-Math.cos(p.rumo), 0, Math.sin(p.rumo));
    const ang = (1 - e) * Math.PI;
    const dist = 5 + (1 - e) * 9;
    const pos = new THREE.Vector3(p.pos.x, p.pos.y + 2 + (1 - e) * 2.5, p.pos.z)
      .addScaledVector(f, -Math.cos(ang) * dist)
      .addScaledVector(r, Math.sin(ang) * dist * 0.6);
    const hc = pista.consultar(pos.x, pos.z, this.dica).h + 1;
    if (pos.y < hc) pos.y = hc;
    this.cam.position.copy(pos);
    this.cam.lookAt(p.pos.x + f.x * 3 * e, p.pos.y + 1, p.pos.z + f.z * 3 * e);
    this.cam.fov = 60;
    this.cam.updateProjectionMatrix();
    this.pos.copy(pos);
    this.rumoSuave = p.rumo;
    this.iniciada = true;
  }

  atualizar(dt: number, p: Piloto, pista: Pista, turbo: boolean) {
    if (this.modo === 'orbita') {
      this.orbita += dt * 0.25;
      const c = p.visual.raiz.position;
      this.pos.set(c.x + Math.sin(this.orbita) * 7, c.y + 2.6, c.z + Math.cos(this.orbita) * 7);
      this.cam.position.copy(this.pos);
      this.cam.lookAt(c.x, c.y + 1, c.z);
      return;
    }
    const caido = p.estado === 'caido';
    const vel = p.noChao ? p.v : Math.hypot(p.vel.x, p.vel.z);
    // no ar o rumo de referencia e o da trajetoria, nao o do giro da manobra
    if (!caido) {
      let d = p.rumo - this.rumoSuave;
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.rumoSuave += d * (1 - Math.exp(-(p.noChao ? 5 : 2.5) * dt));
    }
    const f = new THREE.Vector3(Math.sin(this.rumoSuave), 0, Math.cos(this.rumoSuave));
    const r = new THREE.Vector3(-Math.cos(this.rumoSuave), 0, Math.sin(this.rumoSuave));
    const alvo = p.estado === 'caido' ? p.visual.piloto.getWorldPosition(new THREE.Vector3()) : p.pos;
    // salto grande: a camera abre e sobe para mostrar a altura; descida muito ingreme: sobe um
    // pouco e olha mais para baixo para enxergar o despenco adiante
    const voo = !p.noChao && p.estado !== 'caido' ? clamp((p.tempoAr - 0.3) * 2.2, 0, 1.6) : 0;
    const ingreme = p.noChao && !caido ? clamp((-p.arfagem - 0.22) * 1.8, 0, 1.1) : 0;
    const dist = 4.35 + clamp(vel / 28, 0, 1) * 1.35 + voo + ingreme * 0.45;
    const alt = 1.88 + clamp(vel / 28, 0, 1) * 0.35 + voo * 0.7 + ingreme * 0.85;
    const desejado = new THREE.Vector3(alvo.x - f.x * dist, alvo.y + alt, alvo.z - f.z * dist);
    // nao entra no chao
    const hc = pista.consultar(desejado.x, desejado.z, this.dica).h + 0.8;
    if (desejado.y < hc) desejado.y = hc;
    // teleporte (renasceu, voltou para a pista): corta em vez de arrastar a camera
    if (!this.iniciada || this.pos.distanceTo(desejado) > 30) {
      this.pos.copy(desejado);
      this.olhar.copy(alvo);
      this.iniciada = true;
    }
    const k = caido ? 2 : 9.5;
    this.pos.x = aproxima(this.pos.x, desejado.x, k, dt);
    this.pos.z = aproxima(this.pos.z, desejado.z, k, dt);
    this.pos.y = aproxima(this.pos.y, desejado.y, p.noChao ? 7.5 : 3.5, dt);
    // antecipa a curva deslocando o foco levemente para o lado que o piloto esta inclinando
    const focoLat = !caido && p.noChao ? p.inclinacaoVis * 1.1 : 0;
    const olharAlvo = new THREE.Vector3(
      alvo.x + f.x * (3.6 + ingreme * 2.2) + r.x * focoLat,
      alvo.y + 1.0 - ingreme * 0.55,
      alvo.z + f.z * (3.6 + ingreme * 2.2) + r.z * focoLat
    );
    this.olhar.lerp(olharAlvo, 1 - Math.exp(-12 * dt));

    this.cam.position.copy(this.pos);
    if (this.tremor > 0) {
      this.cam.position.x += (Math.random() - 0.5) * this.tremor * 0.35;
      this.cam.position.y += (Math.random() - 0.5) * this.tremor * 0.35;
      this.tremor = Math.max(0, this.tremor - dt * 2.5);
    }
    // tremidinha constante em velocidade alta: a camera tambem sente o cascalho
    if (p.noChao && vel > 12) {
      const t = 0.0055 * (vel - 12);
      this.cam.position.y += (Math.random() - 0.5) * t;
      this.cam.position.x += (Math.random() - 0.5) * t * 0.6;
    }
    this.cam.lookAt(this.olhar);
    // inclinacao bem sutil do horizonte nas curvas fechadas: transmite forca G sem enjoar
    const rolAlvo = !caido && p.noChao ? clamp(-p.inclinacaoVis * 0.065, -0.05, 0.05) : 0;
    this.rolagem = aproxima(this.rolagem, rolAlvo, 7, dt);
    if (Math.abs(this.rolagem) > 0.0005) this.cam.rotateZ(this.rolagem);
    // o campo abre com a velocidade: e o que faz 80 km/h parecerem 80
    const fovAlvo = 64 + clamp((vel - 6) / 24, 0, 1.15) * 22 + (turbo ? 10 : 0);
    this.fov = aproxima(this.fov, fovAlvo, 3, dt);
    this.cam.fov = this.fov;
    this.cam.updateProjectionMatrix();
  }
}
