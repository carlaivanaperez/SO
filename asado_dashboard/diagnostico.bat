@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
cd /d "%~dp0"
title Diagnostico - Tablero Asado 2026
echo ================================================================
echo   Diagnostico del tablero del Asado 2026 (solo lectura)
echo ================================================================

echo.
echo == Python del sistema ==
where py >nul 2>nul && py -3 --version
where python >nul 2>nul && python --version
if errorlevel 1 echo [AVISO] python no esta en el PATH

echo.
echo == Drivers ODBC registrados ==
reg query "HKLM\SOFTWARE\ODBC\ODBCINST.INI\ODBC Drivers" 2>nul | findstr /i "SQL Server"
reg query "HKLM\SOFTWARE\ODBC\ODBCINST.INI\ODBC Driver 18 for SQL Server" >nul 2>nul
if errorlevel 1 (echo [ERROR] ODBC Driver 18 for SQL Server no esta instalado) else (echo [ OK ] ODBC Driver 18 for SQL Server instalado)

echo.
echo == Puerto configurado ==
set "PORT=8080"
if exist ".env" for /f "tokens=1,* delims==" %%a in ('findstr /b "APP_PORT=" ".env"') do set "PORT=%%b"
netstat -ano | findstr /r /c:":!PORT! .*LISTENING" >nul
if errorlevel 1 (echo [INFO] Nadie escucha en el puerto !PORT! ^(la app no esta corriendo o el puerto esta libre^)) else (echo [INFO] Hay un proceso escuchando en el puerto !PORT!)

echo.
if exist ".venv\Scripts\python.exe" (
  ".venv\Scripts\python.exe" diagnostico.py %*
) else (
  echo [AVISO] No existe .venv: ejecutar setup.bat. Se intenta con el Python del sistema.
  python diagnostico.py %*
)

echo.
echo == Estado de la aplicacion ==
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 5 http://127.0.0.1:!PORT!/api/health; Write-Host '[ OK ] La aplicacion responde:' $r.Content } catch { Write-Host '[INFO] La aplicacion no responde en http://127.0.0.1:!PORT! (iniciarla con start.bat)' }"

echo.
pause
