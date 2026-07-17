@echo off
setlocal

cd /d "%~dp0"

set "DEV_SERVER_URL=http://127.0.0.1:5173"

echo Iniciando servidor Vite em %DEV_SERVER_URL%...
start "Media Player Show - Vite" cmd /k "cd /d "%~dp0" && npx vite --host 127.0.0.1 --port 5173"

echo Aguardando o servidor responder...
powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$deadline = (Get-Date).AddSeconds(45); " ^
  "while ((Get-Date) -lt $deadline) { " ^
  "  try { " ^
  "    $response = Invoke-WebRequest -Uri '%DEV_SERVER_URL%' -UseBasicParsing -TimeoutSec 2; " ^
  "    if ($response.StatusCode -ge 200 -and $response.StatusCode -lt 500) { exit 0 } " ^
  "  } catch { Start-Sleep -Milliseconds 500 } " ^
  "} " ^
  "exit 1"

if errorlevel 1 (
  echo Nao foi possivel iniciar o servidor Vite a tempo.
  pause
  exit /b 1
)

echo Abrindo Electron em modo desenvolvimento...
set "DEV_SERVER_URL=%DEV_SERVER_URL%"
node electron\start.cjs
