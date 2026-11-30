@echo off
setlocal
chcp 65001 >nul

where.exe node.exe >nul 2>&1
if errorlevel 1 goto offline

node.exe "%~dp0scripts\ensure-preview.mjs"
if errorlevel 1 (
  pause
  exit /b 1
)

start "" "http://127.0.0.1:4178/"
exit /b

:offline
if exist "%~dp0dist\index.html" (
  start "" "%~dp0dist\index.html"
  exit /b
)
echo Winterlight needs Node.js and a built copy of the website.
pause
exit /b 1
