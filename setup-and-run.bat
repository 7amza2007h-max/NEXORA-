@echo off
setlocal
cd /d "%~dp0"
echo ==========================================
echo          NEXORA - First-time setup
echo ==========================================
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found. Install Node.js 20 LTS first.
  pause
  exit /b 1
)
where docker >nul 2>nul
if errorlevel 1 (
  echo Docker was not found. Install Docker Desktop first.
  pause
  exit /b 1
)
if not exist .env copy .env.example .env
if not exist apps\api\.env copy .env apps\api\.env
if not exist apps\web\.env.local copy apps\web\.env.example apps\web\.env.local
node -e "const f='apps/api/.env',fs=require('fs');fs.writeFileSync(f,fs.readFileSync(f,'utf8').replace('replace_this_local_secret_with_a_long_random_value',require('crypto').randomBytes(32).toString('hex')))"

echo [1/5] Starting PostgreSQL and Redis...
docker compose up -d
if errorlevel 1 (
  echo Docker could not start services. Make sure Docker Desktop is running.
  pause
  exit /b 1
)

echo Waiting for PostgreSQL...
for /l %%i in (1,1,30) do (
  docker exec nexora-postgres pg_isready -U nexora -d nexora >nul 2>nul
  if not errorlevel 1 goto dbready
  timeout /t 2 /nobreak >nul
)
echo PostgreSQL did not become ready. Check Docker Desktop and try again.
pause
exit /b 1

:dbready
echo [2/5] Installing root tools...
call npm install
if errorlevel 1 goto failed

echo [3/5] Installing web dependencies...
call npm --prefix apps\web install
if errorlevel 1 goto failed
echo Installing API dependencies...
call npm --prefix apps\api install
if errorlevel 1 goto failed

echo [4/5] Generating database client and creating local tables...
call npm run db:generate
if errorlevel 1 goto failed
call npm run db:push
if errorlevel 1 goto failed
call npm run db:seed
if errorlevel 1 goto failed

echo [5/5] Starting NEXORA...
echo Website: http://localhost:3000
echo API:     http://localhost:4000/api/health
call npm run dev
goto end

:failed
echo Setup failed. Read the error above, then try again.
pause
:end
endlocal
