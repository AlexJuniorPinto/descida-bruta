import * as THREE from 'three';
import type { PaletaMundo } from '../dados';

/**
 * Iluminacao de ambiente de cada mundo. Os materiais do motor (tinta metalizada, aco,
 * vidro, verniz) so aparecem com reflexo: sem um mapa de ambiente, metal vira preto e o
 * verniz vira plastico fosco. Aqui o proprio ceu do mundo (alto, horizonte, chao e disco do
 * sol) e fotografado uma vez numa textura de reflexo prefiltrada (PMREM) e vira o
 * scene.environment, entao a bike, o arco e o telhado refletem o ceu da pista em que estao.
 */

const cache = new Map<string, THREE.Texture>();

export function criarAmbiente(renderer: THREE.WebGLRenderer, p: PaletaMundo, chave: string): THREE.Texture {
  const existente = cache.get(chave);
  if (existente) return existente;

  const cena = new THREE.Scene();
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      alto: { value: new THREE.Color(p.ceuAlto) },
      baixo: { value: new THREE.Color(p.ceuBaixo) },
      chao: { value: new THREE.Color(p.chao).lerp(new THREE.Color(p.ambiente), 0.35) },
      sol: { value: new THREE.Color(p.sol) },
      // a mesma direcao da luz que projeta sombra (Cenario.atualizar): o brilho do verniz
      // cai onde a sombra manda
      dirSol: { value: new THREE.Vector3(40, 70, 25).normalize() },
    },
    vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 alto; uniform vec3 baixo; uniform vec3 chao; uniform vec3 sol; uniform vec3 dirSol; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float h = d.y;
        vec3 c = mix(baixo, alto, pow(clamp(h*1.25,0.0,1.0),0.65));
        // abaixo do horizonte o chao reflete um tom do terreno, escurecendo para baixo
        c = mix(c, chao * (0.55 + 0.45*clamp(1.0 + h*1.6, 0.0, 1.0)), smoothstep(0.02, -0.12, h));
        float s = max(dot(d, dirSol), 0.0);
        // sol com valor acima de 1: e ele que desenha o brilho nitido no verniz e no aco
        c += sol * (pow(s, 900.0) * 14.0 + pow(s, 48.0) * 1.1 + pow(s, 6.0) * 0.22);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  cena.add(new THREE.Mesh(new THREE.SphereGeometry(50, 48, 24), mat));

  const gerador = new THREE.PMREMGenerator(renderer);
  const alvo = gerador.fromScene(cena, 0.025, 0.1, 200);
  gerador.dispose();
  mat.dispose();
  (cena.children[0] as THREE.Mesh).geometry.dispose();
  cache.set(chave, alvo.texture);
  return alvo.texture;
}
