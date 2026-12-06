@chcp 65001 >nul
@echo off
setlocal
cd /d "%~dp0.."
title 校园回响 - 清理展示数据
node scripts\seed-demo-data.js --clean
if errorlevel 1 echo 清理失败，请检查上方错误信息。
pause
