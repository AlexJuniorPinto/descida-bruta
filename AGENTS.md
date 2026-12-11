# AGENTS.md — Descida Bruta

## Motor 3D
- O projeto importa o motor direto da pasta irmã `../motor 3d` (com fallback para `../motor 3d relacional`), configurado em `vite.config.ts`, `tsconfig.json` e `jogar.bat`.
- O `motor 3d` **não** precisa ser subido para o GitHub para o jogo funcionar no GitHub Pages: o `npm run build` empacota tudo que o jogo usa dentro de `dist/`.

## Regra Obrigatória de Publicação no GitHub Pages
- O jogo publicado no GitHub Pages roda a partir da branch **`gh-pages`** (contendo o build autocontido de `dist/` + `.nojekyll`).
- **Toda vez que atualizar ou fizer push para a branch `main`, a branch `gh-pages` também deve ser atualizada.**
- Comando padrão:
  ```bash
  npm run deploy:pages
  ```
- O repositório inclui o hook `.githooks/pre-push` que executa `npm run deploy:pages` automaticamente ao fazer `git push` para `main`. Para ativá-lo em um novo clone:
  ```bash
  git config core.hooksPath .githooks
  ```
- Caso precise pular o deploy pontualmente: `DESCIDA_SKIP_PAGES=1 git push`.
