@echo off
rem MorphLab exhibition kiosk: serves out/ locally and opens it full screen.
rem Needs Node.js and a finished `npm run build:kiosk`. No internet needed.
rem Close the kiosk with Alt+F4, then close the server window.

cd /d "%~dp0.."

if not exist "out\kiosk\index.html" (
  echo out\kiosk\index.html not found. Run "npm run build:kiosk" first.
  pause
  exit /b 1
)

set "URL=http://127.0.0.1:4173/kiosk/"

start "MorphLab kiosk server" /min node scripts\serve-kiosk.mjs
rem Give the server a moment to start listening.
timeout /t 2 /nobreak >nul

set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=%LocalAppData%\Google\Chrome\Application\chrome.exe"
if not exist "%BROWSER%" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not exist "%BROWSER%" (
  echo Chrome or Edge not found. Open %URL% in a browser in full screen.
  pause
  exit /b 1
)

rem Own profile: kiosk flags apply even if the browser is already open, and
rem no restore bubbles, translate bars or first-run pages ever show.
start "" "%BROWSER%" --kiosk "%URL%" ^
  --user-data-dir="%LocalAppData%\MorphLabKiosk" ^
  --no-first-run --no-default-browser-check ^
  --noerrdialogs --disable-session-crashed-bubble --disable-infobars ^
  --disable-features=Translate --disable-pinch --overscroll-history-navigation=0 ^
  --autoplay-policy=no-user-gesture-required --check-for-update-interval=31536000
