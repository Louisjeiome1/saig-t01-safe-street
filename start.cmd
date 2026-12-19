@echo off
setlocal
set "PYTHONHOME="
set "PYTHONPATH="
cd /d "%~dp0T01"
if not exist "python\python.exe" (
  echo Bundled Python runtime not found.
  pause
  exit /b 1
)
"python\python.exe" -B -X utf8 server.py %*
if errorlevel 1 pause
