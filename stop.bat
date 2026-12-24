@echo off
cd /d "%~dp0"
echo Stopping local database services...
docker compose down
pause
