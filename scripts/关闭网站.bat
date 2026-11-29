@chcp 65001 >nul
@echo off
setlocal
title 关闭网站
powershell -NoProfile -Command "$c = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; if(-not $c){ Write-Host '网站本来就没有在运行。'; exit 0 }; foreach($x in $c){ $p = Get-Process -Id $x.OwningProcess -ErrorAction SilentlyContinue; if($p -and $p.ProcessName -eq 'node'){ Stop-Process -Id $x.OwningProcess -Force; Start-Sleep -Milliseconds 800; $still = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue; if($still){ Write-Host '已发送停止命令，但端口 3000 仍被占用，请稍后用「查看状态.bat」确认。' } else { Write-Host ('已停止网站（进程 node，PID ' + $x.OwningProcess + '）。') } } else { Write-Host ('端口 3000 被其他程序占用：' + $p.ProcessName + '（PID ' + $x.OwningProcess + '），为安全起见没有动它。') } }"
echo.
if /i not "%~1"=="nopause" pause
