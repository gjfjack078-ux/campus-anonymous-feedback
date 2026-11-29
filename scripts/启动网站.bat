@chcp 65001 >nul
@echo off
setlocal
cd /d "%~dp0.."
title 校园匿名交流与意见反馈平台 - 运行中（关闭此窗口即停止网站）

where node >nul 2>nul
if errorlevel 1 (
    echo [错误] 没有找到 node 命令。
    echo        请先安装 Node.js（nodejs.org，选 LTS 版本，一路默认），装完后重新双击本脚本。
    echo.
    pause
    exit /b 1
)

if not exist "node_modules\express" (
    echo 首次运行，正在安装依赖（需要联网，约 1 分钟）...
    call npm.cmd install
    if errorlevel 1 (
        echo.
        echo [错误] 依赖安装失败。请检查网络后重试；网络慢可在本文件夹的终端执行：
        echo        npm.cmd install --registry=https://registry.npmmirror.com
        echo.
        pause
        exit /b 1
    )
    echo.
)

echo ============================================================
echo   校园匿名交流与意见反馈平台
echo   启动完成后会自动打开浏览器：http://localhost:3000
echo   停止网站：关闭本窗口、按 Ctrl+C、或双击「关闭网站.bat」
echo ============================================================
echo.

rem 后台等待服务就绪后自动打开浏览器（最多等 30 秒）
if not defined NO_BROWSER start "" powershell -NoProfile -WindowStyle Hidden -Command "for($i=0;$i -lt 60;$i++){try{$c=New-Object Net.Sockets.TcpClient;$c.Connect('127.0.0.1',3000);$c.Close();Start-Process 'http://localhost:3000';break}catch{Start-Sleep -Milliseconds 500}}"

call npm.cmd start
set "RC=%errorlevel%"
echo.
if "%RC%"=="0" (
    echo 网站已停止。
) else (
    echo 网站已退出，退出码 %RC%。若上方出现 EADDRINUSE，说明 3000 端口被别的程序占用，先双击「关闭网站.bat」再试。
)
echo.
pause
