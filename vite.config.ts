import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

// O jogo nao copia o motor: importa direto da pasta dele, para que melhoria no motor
// chegue aqui sem sincronizar nada. O three tambem vem de la, senao o motor e o jogo
// carregariam duas copias e os instanceof do three quebrariam.
const raiz = path.dirname(fileURLToPath(import.meta.url));
const candidatosMotor = [
  path.resolve(raiz, '../motor 3d'),
  path.resolve(raiz, '../motor 3d relacional'),
];
const motor = candidatosMotor.find((p) => fs.existsSync(p)) ?? candidatosMotor[0];

export default defineConfig({
  base: './',
  resolve: {
    alias: [
      { find: /^@motor\/(.*)$/, replacement: path.join(motor, 'src', '$1') },
      { find: /^three$/, replacement: path.join(motor, 'node_modules/three/build/three.module.js') },
      { find: /^three\/(.*)$/, replacement: path.join(motor, 'node_modules/three', '$1') },
    ],
  },
  server: { fs: { allow: [raiz, motor] }, port: 5180 },
  worker: { format: 'es' },
  build: { chunkSizeWarningLimit: 2000 },
});
