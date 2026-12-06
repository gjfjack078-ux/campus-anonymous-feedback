@chcp 65001 >nul
@echo off
setlocal
cd /d "%~dp0.."
title 校园回响 - 生成展示数据
node scripts\seed-demo-data.js
if errorlevel 1 (
  echo.
  echo 生成失败，请确认网站没有正在执行数据库迁移。
) else (
  echo.
  echo 展示数据已准备好，可以打开 http://localhost:3000 查看。
)
pause
