@echo off
REM Double-click launcher for Windows.
REM Checks Node.js (needs 20.19+ or 22.12+), installs dependencies once, then starts the game.
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 goto nonode

node -e "const [a,b]=process.versions.node.split('.').map(Number); process.exit((a===20&&b>=19)||(a===22&&b>=12)||a>22 ? 0 : 1)"
if errorlevel 1 goto oldnode

if exist node_modules goto run
echo Installing dependencies...
call npm install
if errorlevel 1 goto installfail

:run
call npm run dev
goto end

:nonode
echo Node.js was not found. Install the LTS version from https://nodejs.org/ and run this again.
pause
exit /b 1

:oldnode
echo Your Node.js version is too old. This game needs Node.js 20.19+ or 22.12+.
echo Installed version:
node -v
echo Install the current LTS from https://nodejs.org/, then run this again.
pause
exit /b 1

:installfail
echo npm install failed. See the messages above.
pause
exit /b 1

:end
