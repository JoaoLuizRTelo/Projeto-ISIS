@echo off
chcp 65001 >nul
setlocal enabledelayedexpansion

echo ========================================
echo   Iniciando Sistema ISIS
echo ========================================
echo.

set PROJECT_DIR=%~dp0

REM ---------- Backend: cria venv e instala deps se necessario ----------
if not exist "%PROJECT_DIR%backend\venv" (
    echo [SETUP] Criando ambiente virtual do Backend...
    cd /d "%PROJECT_DIR%backend"
    python -m venv venv
    if errorlevel 1 (
        echo [ERRO] Falha ao criar o ambiente virtual. Python esta instalado?
        pause
        exit /b 1
    )
    call venv\Scripts\activate.bat
    call pip install -r requirements.txt
    if errorlevel 1 (
        echo [ERRO] Falha ao instalar dependencias do Backend!
        pause
        exit /b 1
    )
)

REM ---------- Frontend: instala deps se necessario ----------
if not exist "%PROJECT_DIR%frontend-odontoledger\node_modules" (
    echo [SETUP] Instalando dependencias do Frontend...
    cd /d "%PROJECT_DIR%frontend-odontoledger"
    call npm install
    if errorlevel 1 (
        echo [ERRO] Falha ao instalar dependencias do Frontend!
        pause
        exit /b 1
    )
)

REM ---------- Rotina diaria (idempotente): vencimentos e avisos do dia ----------
echo [0/2] Rotina diaria (parcelas vencidas e consultas do dia)...
cd /d "%PROJECT_DIR%backend"
call venv\Scripts\python.exe scripts\rotina_diaria.py
if errorlevel 1 (
    echo [AVISO] A rotina diaria falhou - veja backend\logs\app.log. O sistema sobe mesmo assim.
)

echo.
echo Iniciando aplicacoes...
echo.

REM ---------- Backend ----------
echo [1/2] Backend (Flask)...
start "Backend - Flask" cmd /k "cd /d "%PROJECT_DIR%backend" && venv\Scripts\activate.bat && python exemplo_flask_integration.py"

REM Aguarda o backend subir antes do frontend
timeout /t 3 /nobreak >nul

REM ---------- Frontend ----------
echo [2/2] Frontend (Next.js)...
start "Frontend - Next.js" cmd /k "cd /d "%PROJECT_DIR%frontend-odontoledger" && npm run dev"

echo.
echo ========================================
echo   Sistema iniciado!
echo   Frontend: http://localhost:3000
echo   Backend:  http://localhost:5000
echo ========================================
echo.
echo Feche as janelas do Backend/Frontend para encerrar.
echo Pressione qualquer tecla para fechar esta janela...
pause >nul
exit /b 0
