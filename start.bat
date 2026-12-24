@echo off
cd /d "%~dp0"
echo Starting local PostgreSQL and Redis...
docker compose up -d
if errorlevel 1 (
  echo Make sure Docker Desktop is running.
  pause
  exit /b 1
)
call npm run dev
pause
