# 校园匿名交流与意见反馈平台 - 恢复出厂设置（由 恢复出厂.bat 调用，请勿直接双击本文件）
# 作用：删除 db\data.db（全部账号、帖子、评论、信件、投票），回到只剩 admin/admin123 的出厂状态。
# 安全措施：① 删除前自动备份到 backups\；② 要求输入 Y 确认（带参数 /y 时跳过）；③ 网站运行中先只停占 3000 端口的 node 进程。

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch {}
try { $Host.UI.RawUI.WindowTitle = '恢复出厂设置' } catch {}

$root = Split-Path -Parent $PSScriptRoot
$db = Join-Path $root 'db\data.db'
$dbDir = Join-Path $root 'db'
$backupDir = Join-Path $root 'backups'
$skipConfirm = ($args -contains '/y')

Write-Host '============================================================'
Write-Host '  校园匿名交流与意见反馈平台 - 恢复出厂设置（清空全部数据）'
Write-Host '============================================================'
Write-Host ''
Write-Host '将删除：所有学生和管理员账号、帖子、评论、信件、投票记录。'
Write-Host '删除后回到出厂状态：只剩超管 admin / admin123（首次登录需改密）。'
Write-Host ''

if (-not (Test-Path -LiteralPath $db)) {
    Write-Host '数据文件 db\data.db 不存在，现在就是出厂状态，无需清理。'
    exit 0
}

if (-not $skipConfirm) {
    $answer = Read-Host '确定删除全部数据吗？删除前会自动备份到 backups 文件夹。输入 Y 继续，直接回车取消'
    if ($answer -ne 'Y' -and $answer -ne 'y') {
        Write-Host ''
        Write-Host '已取消，什么都没动。'
        exit 0
    }
}
Write-Host ''

# 网站运行中时数据库文件被占用、删不掉：只停"占着 3000 端口且进程名为 node"的那一个
$conn = Get-NetTCPConnection -LocalPort 3000 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($conn) {
    $proc = Get-Process -Id $conn.OwningProcess -ErrorAction SilentlyContinue
    if ($proc -and $proc.ProcessName -eq 'node') {
        Stop-Process -Id $proc.Id -Force
        Start-Sleep -Milliseconds 800
        Write-Host '网站正在运行，已先停止。'
    } elseif ($proc) {
        Write-Host ('端口 3000 被其他程序占用：' + $proc.ProcessName + '，为安全起见没有动它。')
    }
}

# 删除前自动备份，手滑了还能从 backups 找回
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$ts = Get-Date -Format 'yyyyMMdd_HHmmss'
$backup = Join-Path $backupDir ('data_重置前_' + $ts + '.db')
Copy-Item -LiteralPath $db -Destination $backup
Write-Host ('已备份到 backups\' + (Split-Path -Leaf $backup))

Remove-Item -LiteralPath $db -Force
Get-ChildItem -LiteralPath $dbDir -Filter 'data.db-*' -ErrorAction SilentlyContinue | Remove-Item -Force

if (Test-Path -LiteralPath $db) {
    Write-Host ''
    Write-Host '[错误] 删除失败：db\data.db 仍被占用。请关闭所有运行网站的窗口后重试。'
    Write-Host 'backups 里已留有一份删除前的备份。'
    exit 1
}

Write-Host ''
Write-Host '已删除全部数据，恢复出厂状态。'
Write-Host '下次双击「启动网站.bat」时会自动重建数据库：超管 admin / admin123。'
Write-Host 'backups 里的备份没有动；不需要的话可以手动删除（分享文件夹前记得删掉整个 backups）。'
exit 0
