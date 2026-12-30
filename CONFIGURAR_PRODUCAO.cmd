@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale o Node.js 24 LTS.
  pause
  exit /b 1
)
if exist .env (
  echo Ja existe .env. Nao sera sobrescrito.
  echo Edite somente se estiver na pasta V3, com banco de producao separado.
) else (
  node -e "const fs=require('node:fs'),crypto=require('node:crypto');fs.writeFileSync('.env',fs.readFileSync('.env.production.example','utf8').replace('GERAR_TOKEN_ALEATORIO',crypto.randomBytes(32).toString('hex')),{flag:'wx'})"
  if errorlevel 1 (
    echo Falha ao criar o .env
    pause
    exit /b 1
  )
)
echo Preencha o .env no Bloco de Notas. Nao envie a chave a ninguem.
notepad .env
