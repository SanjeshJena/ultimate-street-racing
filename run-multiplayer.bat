@echo off
REM Windows launcher for LOCAL multiplayer testing: starts the multiplayer server and the game in two windows.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto nonode

if exist node_modules goto gameok
echo Installing game dependencies (first time only)...
call npm.cmd install
if errorlevel 1 goto fail
:gameok
if exist server\node_modules goto serverok
echo Installing server dependencies (first time only)...
call npm.cmd --prefix server install
if errorlevel 1 goto fail
:serverok

start "USR multiplayer server (port 3001)" cmd /k "cd /d %~dp0server && npm.cmd start"
timeout /t 3 /nobreak >nul
start "USR game (port 5173)" cmd /k "cd /d %~dp0 && npm.cmd run dev"
echo.
echo Two windows were opened. Open http://localhost:5173 in TWO browser windows, create a room in one and join it in the other.
echo Close both black windows to stop.
goto end

:nonode
echo Node.js was not found. Install the LTS version from https://nodejs.org/ and run this again.
pause
exit /b 1
:fail
echo npm install failed. See the messages above.
pause
exit /b 1
:end
