@echo off
setlocal
pushd "%~dp0"

set "NODE_EXE="
where node >nul 2>nul
if not errorlevel 1 set "NODE_EXE=node.exe"
if not defined NODE_EXE if exist "%ProgramFiles%\nodejs\node.exe" set "NODE_EXE=%ProgramFiles%\nodejs\node.exe"
if not defined NODE_EXE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "NODE_EXE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE_EXE if exist "%ProgramFiles%\Adobe\Adobe Creative Cloud Experience\libs\node.exe" set "NODE_EXE=%ProgramFiles%\Adobe\Adobe Creative Cloud Experience\libs\node.exe"

if not defined NODE_EXE (
  echo Node.js 22.5 or newer was not found.
  echo Install Node.js or add node.exe to PATH, then run this file again.
  pause
  exit /b 1
)

if not defined PORT set "PORT=3000"
if not defined HOST set "HOST=127.0.0.1"
if not defined NODE_ENV set "NODE_ENV=development"
if not defined MUSEION_DB_PATH set "MUSEION_DB_PATH=%~dp0data\library.sqlite"
if not defined MUSEION_PUBLIC_URL set "MUSEION_PUBLIC_URL=http://%HOST%:%PORT%"

"%NODE_EXE%" scripts\export-library.mjs
if errorlevel 1 (
  echo Unable to export the library snapshot.
  pause
  exit /b 1
)

"%NODE_EXE%" server\index.mjs
set "EXIT_CODE=%ERRORLEVEL%"
popd
pause
exit /b %EXIT_CODE%
