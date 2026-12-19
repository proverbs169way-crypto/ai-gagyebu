@echo off
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js is required: https://nodejs.org & pause & exit /b 1)
if not defined OPEN_BROWSER set OPEN_BROWSER=1
node server.js
pause
