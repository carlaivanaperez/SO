@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
title Tablero Asado 2026 - servidor

if not exist ".venv\Scripts\python.exe" (
  echo [ERROR] No esta instalado. Ejecutar primero setup.bat
  pause
  exit /b 1
)
if not exist ".env" (
  echo [ERROR] Falta el archivo .env. Ejecutar setup.bat o copiar .env.example como .env
  pause
  exit /b 1
)
if not exist "logs" mkdir "logs"

call ".venv\Scripts\activate.bat"
echo Iniciando servidor Waitress... (los errores se registran en logs\app.log y logs\servidor_errores.log)
echo.
python wsgi.py 2>> "logs\servidor_errores.log"
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" (
  echo.
  echo [ERROR] El servidor se detuvo con codigo %RC%. Revisar logs\servidor_errores.log y logs\app.log
  echo         o ejecutar diagnostico.bat
  pause
)
exit /b %RC%
