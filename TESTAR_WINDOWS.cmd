@echo off
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Instale Node.js 24 antes de testar.
  pause
  exit /b 1
)
node --test tests/*.test.mjs
pause
