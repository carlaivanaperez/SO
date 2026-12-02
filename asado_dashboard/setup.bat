@echo off
setlocal EnableExtensions
chcp 65001 >nul
cd /d "%~dp0"
title Instalacion - Tablero Asado 2026
echo ================================================================
echo   Instalacion del tablero del Asado 2026
echo ================================================================
echo.

rem ---- 1. Python 3.11 o superior -------------------------------------
set "PY="
where py >nul 2>nul && py -3 -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>nul && set "PY=py -3"
if not defined PY (
  where python >nul 2>nul && python -c "import sys; sys.exit(0 if sys.version_info >= (3, 11) else 1)" >nul 2>nul && set "PY=python"
)
if not defined PY (
  echo [ERROR] No se encontro Python 3.11 o superior.
  echo         Solicitar a Infraestructura la instalacion de Python 3.11+ ^(64 bits^).
  goto :fail
)
for /f "delims=" %%v in ('%PY% -c "import sys; print(sys.version.split()[0])"') do echo [OK] Python %%v

rem ---- 2. Entorno virtual ---------------------------------------------
if not exist ".venv\Scripts\python.exe" (
  echo [..] Creando entorno virtual .venv
  %PY% -m venv .venv
  if errorlevel 1 ( echo [ERROR] No se pudo crear el entorno virtual. & goto :fail )
)
set "VPY=%~dp0.venv\Scripts\python.exe"
echo [OK] Entorno virtual listo

rem ---- 3. Dependencias (sin Internet si existen paquetes locales) -----
dir /b "offline\wheels\*.whl" >nul 2>nul
if not errorlevel 1 (
  echo [..] Instalando dependencias desde offline\wheels ^(sin Internet^)
  "%VPY%" -m pip install --no-index --find-links "offline\wheels" -r requirements.txt
) else (
  echo [..] Instalando dependencias desde el repositorio de paquetes configurado
  "%VPY%" -m pip install -r requirements.txt
)
if errorlevel 1 ( echo [ERROR] Fallo la instalacion de dependencias. Ver docs\INSTALACION_OFFLINE.md & goto :fail )
echo [OK] Dependencias instaladas

rem ---- 4. Directorios -------------------------------------------------
if not exist "logs" mkdir "logs"
if not exist "instance" mkdir "instance"
echo [OK] Directorios logs\ e instance\ preparados

rem ---- 5. Archivo .env --------------------------------------------------
if not exist ".env" (
  copy /y ".env.example" ".env" >nul
  echo [AVISO] Se creo .env a partir de .env.example. Completar los datos de SQL Server.
) else (
  echo [OK] .env encontrado
)
"%VPY%" setup_helper.py secreto
"%VPY%" setup_helper.py origen

rem ---- 6. Usuario administrador inicial ------------------------------
"%VPY%" setup_helper.py usuarios >nul
if not errorlevel 1 goto :usuarios_ok
echo.
echo No hay usuarios del tablero. Se recomienda crear un administrador.
set "CREAR="
set /p CREAR="Crear un usuario administrador ahora? (S/N): "
if /i not "%CREAR%"=="S" goto :usuarios_ok
set "ADMINUSER="
set /p ADMINUSER="Nombre de usuario: "
if "%ADMINUSER%"=="" goto :usuarios_ok
"%VPY%" manage_users.py agregar "%ADMINUSER%" --rol admin
:usuarios_ok

echo.
echo ================================================================
echo   Instalacion finalizada.
echo   1. Revisar .env (servidor, base y autenticacion de SQL Server)
echo   2. Ejecutar diagnostico.bat para validar la conexion
echo   3. Ejecutar start.bat para iniciar el tablero
echo ================================================================
pause
exit /b 0

:fail
echo.
echo La instalacion no se completo. Revisar los mensajes anteriores.
pause
exit /b 1
