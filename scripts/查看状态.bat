@chcp 65001 >nul
@echo off
setlocal
cd /d "%~dp0.."
title 网站状态
echo ============================================================
echo   校园匿名交流与意见反馈平台 - 状态
echo ============================================================
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; if($c){ $p = Get-Process -Id $c[0].OwningProcess -ErrorAction SilentlyContinue; if($p.ProcessName -eq 'node'){ Write-Host ('网站状态：运行中（PID ' + $p.Id + '，启动于 ' + $p.StartTime + '）'); Write-Host '访问地址：http://localhost:3000' } else { Write-Host ('端口 3000 被其他程序占用：' + $p.ProcessName + '（PID ' + $p.Id + '），网站并未运行') } } else { Write-Host '网站状态：未运行。双击 scripts\启动网站.bat 即可启动。' }; if(Test-Path 'db\data.db'){ $f = Get-Item 'db\data.db'; Write-Host ('数据文件：db\data.db，' + [math]::Round($f.Length/1KB) + ' KB，最后写入 ' + $f.LastWriteTime) } else { Write-Host '数据文件：尚未生成（首次启动时自动创建）' }; $n = Get-Command node -ErrorAction SilentlyContinue; if($n){ Write-Host ('Node.js：' + (& node -v)) } else { Write-Host 'Node.js：未找到，请先安装' }"
echo.
pause
