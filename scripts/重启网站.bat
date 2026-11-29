@chcp 65001 >nul
@echo off
setlocal
title 重启网站
echo 正在关闭正在运行的网站...
call "%~dp0关闭网站.bat" nopause
ping -n 3 127.0.0.1 >nul
echo 正在重新启动：会弹出一个新的运行窗口，那个窗口就是网站，请不要关闭它。
start "" "%~dp0启动网站.bat"
exit /b 0
