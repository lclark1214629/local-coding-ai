@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
  echo Run setup-local-ai.bat first.
  pause
  exit /b 1
)
if not exist "runtime\temp" mkdir "runtime\temp"
set "TEMP=%~dp0runtime\temp"
set "TMP=%TEMP%"
set "HF_HOME=%~dp0model_cache"
set "LOCAL_AI_OPEN_BROWSER=1"
".venv\Scripts\python.exe" server.py
pause