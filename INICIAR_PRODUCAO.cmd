@echo off
cd /d "%~dp0"
if not exist .env (
  echo Execute CONFIGURAR_PRODUCAO.cmd primeiro.
  pause
  exit /b 1
)
node -e "process.loadEnvFile('.env');if(process.env.APP_MODE!=='production'||process.env.ASAAS_ENABLE_REAL_CHARGES!=='YES'){console.error('Producao nao configurada/confirmada.');process.exit(1)}"
if errorlevel 1 (
  pause
  exit /b 1
)
call INICIAR_WINDOWS.cmd
