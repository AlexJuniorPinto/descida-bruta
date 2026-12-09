@echo off
rem Descida Bruta: instala na primeira vez, compila e abre o jogo no navegador.
cd /d "%~dp0"
if not exist "..\motor 3d relacional\node_modules" (
  echo Instalando dependencias do motor...
  pushd "..\motor 3d relacional"
  call npm install
  popd
)
if not exist node_modules call npm install
call npm run build
start "" http://localhost:4173/
npx vite preview --port 4173 --strictPort
