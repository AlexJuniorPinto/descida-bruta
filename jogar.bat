@echo off
rem Descida Bruta: instala na primeira vez, compila e abre o jogo no navegador.
rem O servidor tambem atende a rede local: o celular no mesmo Wi-Fi abre pelo endereco
rem "Network" que aparece abaixo (o Windows pode pedir para liberar o Node no firewall).
cd /d "%~dp0"
set "MOTOR=..\motor 3d"
if not exist "%MOTOR%" set "MOTOR=..\motor 3d relacional"
if not exist "%MOTOR%\node_modules" (
  echo Instalando dependencias do motor...
  pushd "%MOTOR%"
  call npm install
  popd
)
if not exist node_modules call npm install
call npm run build
start "" "http://localhost:4173/?livre=1"
echo.
echo Abriu a versao com tudo liberado. A normal, em que a carreira libera, e o mesmo
echo endereco com ?livre=0 no fim, ou Opcoes, Versao, dentro do jogo.
echo Para jogar no celular: conecte no mesmo Wi-Fi e abra o endereco "Network" abaixo,
echo com ?livre=1 no fim para a versao liberada.
echo.
npx vite preview --host --port 4173 --strictPort
