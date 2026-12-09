/** Aleatorio com semente: a mesma pista sai igual em toda partida e em todo computador. */
export function rng(semente: number) {
  let a = semente >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2(x: number, y: number, s: number) {
  let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

const suave = (t: number) => t * t * (3 - 2 * t);

/** Ruido de valor 2D em [0,1]. Perlin seria mais bonito; aqui so molda morro e cor. */
export function ruido2(x: number, y: number, s = 0) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = suave(x - xi);
  const fy = suave(y - yi);
  const a = hash2(xi, yi, s);
  const b = hash2(xi + 1, yi, s);
  const c = hash2(xi, yi + 1, s);
  const d = hash2(xi + 1, yi + 1, s);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

export function fbm2(x: number, y: number, s = 0, oitavas = 4) {
  let v = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < oitavas; i++) {
    v += amp * ruido2(x * f, y * f, s + i * 17);
    f *= 2;
    amp *= 0.5;
  }
  return v / (1 - Math.pow(0.5, oitavas));
}

export function ruido1(x: number, s = 0) {
  return ruido2(x, 0.5, s) * 2 - 1;
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
/** Aproximacao exponencial independente de quadro: k e "quanto por segundo". */
export const aproxima = (atual: number, alvo: number, k: number, dt: number) =>
  alvo + (atual - alvo) * Math.exp(-k * dt);
export function anguloDif(a: number, b: number) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}

export function formatarTempo(s: number) {
  if (!isFinite(s)) return '--:--,--';
  const m = Math.floor(s / 60);
  const r = s - m * 60;
  return `${m}:${r.toFixed(2).padStart(5, '0').replace('.', ',')}`;
}

export function formatarNumero(n: number) {
  return Math.round(n).toLocaleString('pt-BR');
}
