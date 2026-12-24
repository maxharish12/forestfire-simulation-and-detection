@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>&1 || (echo Install Node.js 24 LTS first. & pause & exit /b 1)
node -e "process.exit(Number(process.versions.node.split('.')[0])>=24?0:1)" || (echo Install Node.js 24 LTS first. & pause & exit /b 1)
if not exist node_modules\.package-lock.json (
  call npm ci
  if errorlevel 1 goto done
)
if not exist .env (
  call npm run setup
  if errorlevel 1 goto done
)
node server.mjs --open
:done
pause
