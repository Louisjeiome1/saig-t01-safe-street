@echo off
setlocal
set "PYTHONHOME="
set "PYTHONPATH="
cd /d "%~dp0T01" || exit /b 1
set "APP_PYTHON=python"
if exist "python\_socket.pyd" if exist "python\python.exe" set "APP_PYTHON=python\python.exe"
if exist "..\.venv\Scripts\python.exe" set "APP_PYTHON=..\.venv\Scripts\python.exe"
"%APP_PYTHON%" -B -X utf8 server.py %*
if errorlevel 1 (
  echo Check Git LFS models and install requirements.txt in the repository root.
  pause
  exit /b 1
)
