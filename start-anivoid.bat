@echo off
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-voidanime.ps1"
if errorlevel 1 (
    echo.
    echo AnimeCosmic could not start. See the startup details above.
    pause
)
