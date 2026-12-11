import { execFileSync, execSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(raiz, 'dist');
const pularBuild = process.argv.includes('--no-build');

function git(args, cwd = raiz) {
  const extra = process.env.GIT_SSL_CAINFO ? ['-c', 'http.sslBackend=openssl'] : [];
  return execFileSync('git', [...extra, ...args], { cwd, stdio: 'pipe', encoding: 'utf8' }).trim();
}

function gitVisivel(args, cwd = raiz) {
  const extra = process.env.GIT_SSL_CAINFO ? ['-c', 'http.sslBackend=openssl'] : [];
  execFileSync('git', [...extra, ...args], { cwd, stdio: 'inherit' });
}

if (!pularBuild) {
  console.log('[pages] Compilando dist/ com o motor 3d local...');
  execSync('npm run build', { cwd: raiz, stdio: 'inherit' });
}

if (!fs.existsSync(path.join(dist, 'index.html'))) {
  throw new Error('dist/index.html nao encontrado. Rode "npm run build" antes.');
}

const origem = git(['remote', 'get-url', 'origin']);
const hash = git(['rev-parse', '--short', 'HEAD']);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'descida-bruta-pages-'));

try {
  fs.cpSync(dist, tmp, { recursive: true });
  fs.writeFileSync(path.join(tmp, '.nojekyll'), '');

  git(['init', '-b', 'gh-pages'], tmp);
  git(['add', '-A'], tmp);
  git(['commit', '-m', `Deploy Descida Bruta no GitHub Pages (main ${hash})`], tmp);

  console.log(`[pages] Publicando dist/ em ${origem} (branch gh-pages)...`);
  gitVisivel(['push', origem, 'HEAD:refs/heads/gh-pages', '--force'], tmp);
  console.log('[pages] GitHub Pages atualizado com sucesso!');
} finally {
  fs.rmSync(tmp, { recursive: true, force: true });
}
