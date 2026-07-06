@echo off
title Pilot Fuel Tanker Explorer
cd /d "%~dp0"

where python >nul 2>nul
if %errorlevel%==0 (
    start "" http://localhost:8000/fuel-tanker-explorer.html
    python -m http.server 8000
    goto :eof
)

where py >nul 2>nul
if %errorlevel%==0 (
    start "" http://localhost:8000/fuel-tanker-explorer.html
    py -m http.server 8000
    goto :eof
)

echo Python was not found on this PC, so opening the file directly instead...
start "" "fuel-tanker-explorer.html"
pause
