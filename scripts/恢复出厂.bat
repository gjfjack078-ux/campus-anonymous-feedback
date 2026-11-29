@echo off
rem ASCII-only launcher. cmd.exe mis-parses UTF-8 batch files that contain Chinese text at some
rem byte offsets, so every Chinese message and all the logic live in reset-to-factory.ps1.
rem Usage: double-click (asks for confirmation)  or  run with /y to skip the confirmation.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0reset-to-factory.ps1" %*
echo.
pause
