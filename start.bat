@echo off
setlocal EnableExtensions EnableDelayedExpansion

REM Legal-Link Full Stack Startup Script

set "ROOT_DIR=%~dp0"
if "%ROOT_DIR:~-1%"=="\" set "ROOT_DIR=%ROOT_DIR:~0,-1%"

set "BACKEND_DIR=%ROOT_DIR%\backend"
set "RAG_DIR=%ROOT_DIR%\RAG"
set "RAG_VENV_PY=%RAG_DIR%\venv\Scripts\python.exe"

set "BACKEND_HEALTH_URL=http://localhost:5000/api/health"
set "RAG_HEALTH_URL=http://localhost:8000/api/health"
set "FRONTEND_URL=http://localhost:5000/frontend/pages/dashboard/lawyer-dashboard.html"

echo.
echo ===============================================================
echo   LEGAL-LINK FULL STACK STARTUP
echo ===============================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
    echo [ERROR] Node.js not found. Install Node.js and re-run this script.
    goto :fail
)

where npm >nul 2>&1
if errorlevel 1 (
    echo [ERROR] npm not found. Install npm and re-run this script.
    goto :fail
)

set "PY_CMD="
where py >nul 2>&1
if not errorlevel 1 set "PY_CMD=py -3"

if not defined PY_CMD (
    where python >nul 2>&1
    if not errorlevel 1 set "PY_CMD=python"
)

if not defined PY_CMD (
    echo [ERROR] Python not found. Install Python 3 and re-run this script.
    goto :fail
)

echo [1/6] Ensuring backend dependencies...
if not exist "%BACKEND_DIR%\node_modules" (
    pushd "%BACKEND_DIR%"
    call npm install
    if errorlevel 1 (
        popd
        echo [ERROR] Backend npm install failed.
        goto :fail
    )
    popd
) else (
    echo [OK] Backend node_modules already present.
)
echo.

echo [2/6] Ensuring RAG virtual environment...
if not exist "%RAG_VENV_PY%" (
    pushd "%RAG_DIR%"
    call %PY_CMD% -m venv venv
    if errorlevel 1 (
        popd
        echo [ERROR] Failed to create RAG virtual environment.
        goto :fail
    )
    popd
    echo [OK] Created RAG venv.
) else (
    echo [OK] RAG venv already present.
)
echo.

echo [3/6] Installing/updating RAG Python requirements...
if not exist "%RAG_DIR%\requirements.txt" (
    echo [ERROR] requirements.txt not found in RAG directory.
    goto :fail
)

"%RAG_VENV_PY%" -m pip install --upgrade pip >nul
"%RAG_VENV_PY%" -m pip install -r "%RAG_DIR%\requirements.txt"
if errorlevel 1 (
    echo [ERROR] Failed to install RAG requirements.
    goto :fail
)
echo [OK] RAG requirements installed.
echo.

echo [4/6] Ensuring backend server on port 5000...
curl -s "%BACKEND_HEALTH_URL%" >nul 2>&1
if errorlevel 1 (
    echo [*] Starting backend...
    start "Legal-Link Backend" cmd /k "cd /d ""%BACKEND_DIR%"" && npm start"
) else (
    echo [OK] Backend already running.
)

set "BACKEND_READY=0"
for /l %%I in (1,1,20) do (
    curl -s "%BACKEND_HEALTH_URL%" >nul 2>&1
    if not errorlevel 1 (
        set "BACKEND_READY=1"
        goto :backend_ready
    )
    timeout /t 1 /nobreak >nul
)

:backend_ready
if "%BACKEND_READY%"=="1" (
    echo [OK] Backend is healthy.
) else (
    echo [WARN] Backend did not become healthy in time.
)
echo.

echo [5/6] Ensuring RAG API server on port 8000...
curl -s "%RAG_HEALTH_URL%" >nul 2>&1
if errorlevel 1 (
    echo [*] Starting RAG API...
    start "Legal-Link RAG API" cmd /k "set API_WORKERS=1 && cd /d ""%RAG_DIR%"" && ""%RAG_VENV_PY%"" main.py api"
) else (
    echo [OK] RAG API already running.
)

set "RAG_READY=0"
for /l %%I in (1,1,25) do (
    curl -s "%RAG_HEALTH_URL%" >nul 2>&1
    if not errorlevel 1 (
        set "RAG_READY=1"
        goto :rag_ready
    )
    timeout /t 1 /nobreak >nul
)

:rag_ready
if "%RAG_READY%"=="1" (
    echo [OK] RAG API is healthy.
) else (
    echo [WARN] RAG API did not become healthy in time.
)
echo.

echo [6/6] Launching frontend...
start "" "%FRONTEND_URL%"

echo.
echo ===============================================================
echo   STARTUP COMPLETE
echo ===============================================================
echo Backend : %BACKEND_HEALTH_URL%
echo RAG API : %RAG_HEALTH_URL%
echo Frontend: %FRONTEND_URL%
echo.
exit /b 0

:fail
echo.
echo Startup failed.
exit /b 1
