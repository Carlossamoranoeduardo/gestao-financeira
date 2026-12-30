@echo off
cd /d "%~dp0"
title Gestao Financeira - Servidor
where node >nul 2>nul
if errorlevel 1 (
  echo Instale Node.js 24 LTS antes de executar.
  echo https://nodejs.org/
  pause
  exit /b 1
)
node -e "if(Number(process.versions.node.split('.')[0])<24)process.exit(1)"
if errorlevel 1 (
  echo Esta versao precisa do Node.js 24 ou posterior.
  pause
  exit /b 1
)
echo Iniciando servidor na porta 8080...
echo Se a janela nao abrir, acesse http://127.0.0.1:8080
start "" /min cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:8080"
node serve.mjs
pause
