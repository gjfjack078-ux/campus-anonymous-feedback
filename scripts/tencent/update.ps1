param(
    [string]$Commit = 'HEAD',
    [string]$Server = 'ubuntu@193.112.210.75',
    [string]$Key = (Join-Path $env:USERPROFILE '.ssh\campus_echo_tencent')
)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent (Split-Path -Parent $PSScriptRoot)
$revision = git -C $repo rev-parse --verify "$Commit^{commit}"
if ($LASTEXITCODE -ne 0 -or $revision -notmatch '^[0-9a-f]{40}$') { throw 'Invalid Git commit.' }

$options = @('-i', $Key, '-o', 'IdentitiesOnly=yes', '-o', 'BatchMode=yes', '-o', 'StrictHostKeyChecking=yes')
$tempName = 'campus-echo-' + [guid]::NewGuid().ToString('N') + '.tar'
$archive = Join-Path ([IO.Path]::GetTempPath()) $tempName
$remoteArchive = '/home/ubuntu/' + $tempName

try {
    git -C $repo archive --format=tar --output=$archive $revision
    if ($LASTEXITCODE -ne 0) { throw 'Could not archive the Git commit.' }
    $digest = (Get-FileHash -LiteralPath $archive -Algorithm SHA256).Hash.ToLowerInvariant()
    scp @options $archive "${Server}:${remoteArchive}"
    if ($LASTEXITCODE -ne 0) { throw 'Upload failed.' }
    ssh @options $Server "printf '%s  %s\n' '$digest' '$remoteArchive' | sha256sum -c - && sudo -n /usr/local/sbin/campus-echo-deploy '$revision' '$remoteArchive'"
    if ($LASTEXITCODE -ne 0) { throw 'Deployment failed. Check the server log.' }
} finally {
    if (Test-Path -LiteralPath $archive) { Remove-Item -LiteralPath $archive }
    ssh @options $Server "rm -f -- '$remoteArchive'" | Out-Null
}
