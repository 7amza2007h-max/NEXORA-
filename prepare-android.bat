@echo off
cd /d "%~dp0apps\web"
echo Building NEXORA web assets for Android...
call npm run build
if errorlevel 1 goto failed
if not exist android\settings.gradle (
  echo Creating Android project for the first time...
  call npx cap add android
  if errorlevel 1 goto failed
)
call npx cap sync android
if errorlevel 1 goto failed
call npx cap open android
goto end
:failed
echo Android preparation failed. Check Node.js, Java JDK and Android Studio setup.
pause
:end
