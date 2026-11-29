@chcp 65001 >nul
@echo off
setlocal
cd /d "%~dp0.."
title 备份数据
if not exist "db\data.db" (
    echo 还没有数据文件 db\data.db。网站至少启动过一次之后才有数据可备份。
    echo.
    pause
    exit /b 1
)
powershell -NoProfile -Command "New-Item -ItemType Directory -Force -Path 'backups' | Out-Null; $ts = Get-Date -Format 'yyyyMMdd_HHmmss'; Copy-Item 'db\data.db' ('backups\data_' + $ts + '.db'); Write-Host ('已备份到 backups\data_' + $ts + '.db')"
echo 备份文件在项目文件夹的 backups 目录里。建议在网站关闭时备份，数据最完整。
echo.
pause
