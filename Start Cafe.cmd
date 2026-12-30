@echo off
cd /d "%~dp0"
setlocal
set "CAFE_NODE="
for /f "delims=" %%N in ('where.exe node.exe 2^>nul') do if not defined CAFE_NODE set "CAFE_NODE=%%N"
if defined CAFE_NODE "%CAFE_NODE%" -e "process.exit(Number(process.versions.node.split('.')[0]) >= 24 ? 0 : 1)" || set "CAFE_NODE="
if not defined CAFE_NODE for /f "delims=" %%D in ('powershell.exe -NoProfile -Command "(Get-AppxPackage OpenAI.Codex).InstallLocation"') do set "CAFE_NODE=%%D\app\resources\cua_node\bin\node.exe"
if not exist "%CAFE_NODE%" (
  echo Please install Node.js 24 or newer to run the cafe.
  pause
  exit /b 1
)
if /i "%~1"=="--check" (
  "%CAFE_NODE%" launch.mjs --check
) else (
  "%CAFE_NODE%" launch.mjs
)
if errorlevel 1 pause
