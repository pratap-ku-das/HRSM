<#
.SYNOPSIS
    Switches production back to an earlier release that is already on the server.

.DESCRIPTION
    Points the app symlink at another release folder under
    /home/ec2-user/orbithr-releases through Systems Manager, restarts the service
    and checks /api/health. If the health check fails it switches back.

    Limits:
    - Code only. It does NOT undo database migrations. If the release being
      rolled back added a migration, restore from the pre-deploy RDS snapshot
      (hrms-database-predeploy-<commit>) or write a fix-forward migration.
    - Without -TargetRelease it picks the newest release that is not active.
      Running it twice in a row therefore goes back to the newer release.
    - Ask before running it: it changes production.

.PARAMETER TargetRelease
    Release id to switch to, e.g. 83b6a7b-20261205101500 (the folder name
    without "release-"). Letters, digits and hyphens only.

.EXAMPLE
    .\deploy\rollback-production.ps1
    .\deploy\rollback-production.ps1 -TargetRelease 83b6a7b-20261205101500
#>
[CmdletBinding()]
param(
    [string]$Profile = 'orbithr-local',
    [string]$TargetRelease = ''
)

$ErrorActionPreference = 'Stop'
if ($TargetRelease -and $TargetRelease -notmatch '^[A-Za-z0-9-]+$') {
    throw 'TargetRelease may contain only letters, digits and hyphens.'
}
$region = 'eu-north-1'
$accountId = '402545554824'
$instanceId = 'i-068f8f1e571bc5cc6'

$awsCandidates = @(
    (Join-Path $env:LOCALAPPDATA 'Programs\Amazon\AWSCLIV2\aws.exe'),
    (Join-Path $env:ProgramFiles 'Amazon\AWSCLIV2\aws.exe')
)
$aws = $awsCandidates | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
if (-not $aws) {
    throw 'AWS CLI v2 is not installed.'
}

function Invoke-OrbitAws {
    param([Parameter(Mandatory)][string[]]$Arguments)

    $previousPreference = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $output = & $aws @Arguments --profile $Profile --region $region 2>&1
        $exitCode = $LASTEXITCODE
    }
    finally {
        $ErrorActionPreference = $previousPreference
    }
    if ($exitCode -ne 0) {
        throw ($output -join [Environment]::NewLine)
    }
    return $output
}

$parametersFile = $null

try {
    Write-Host 'Checking AWS identity...'
    $identity = (Invoke-OrbitAws -Arguments @(
        'sts', 'get-caller-identity', '--output', 'json'
    ) | Out-String | ConvertFrom-Json)
    if ($identity.Account -ne $accountId) {
        throw ('AWS profile belongs to account ' + $identity.Account + ', expected ' + $accountId + '.')
    }
    Write-Host ('Authenticated as ' + $identity.Arn)

    $rollbackScript = @(
        'set -euo pipefail',
        'app=/home/ec2-user/HRSM',
        'root=/home/ec2-user/orbithr-releases',
        'service=orbithr.service',
        'current=$(readlink -f ${app} || true)',
        'echo "Current active release: ${current}"',
        'if [ -n "' + $TargetRelease + '" ]; then',
        '  target="${root}/release-' + $TargetRelease + '"',
        'else',
        '  target=$(find "${root}" -mindepth 1 -maxdepth 1 -type d -name "release-*" ! -path "${current}" -printf "%T@ %p\n" | sort -nr | head -n1 | cut -d" " -f2-)',
        'fi',
        'if [ -z "${target}" ] || [ ! -d "${target}" ]; then',
        '  echo "No rollback candidate directory found." >&2',
        '  exit 1',
        'fi',
        'echo "Rolling back to: ${target}"',
        'systemctl stop ${service}',
        'ln -sfnT "${target}" "${app}"',
        'systemctl start ${service}',
        'for _ in {1..20}; do',
        '  if curl -fsS --max-time 5 http://127.0.0.1:3001/api/health >/dev/null; then',
        '    echo "Rollback successful and healthy."',
        '    exit 0',
        '  fi',
        '  sleep 3',
        'done',
        'echo "Health check failed after rollback. Restoring..." >&2',
        'ln -sfnT "${current}" "${app}"',
        'systemctl restart ${service}',
        'exit 1'
    ) -join [char]10

    $parametersFile = Join-Path ([IO.Path]::GetTempPath()) ('orbithr-rollback-' + (Get-Date -Format 'yyyyMMddHHmmss') + '.json')
    $parametersJson = @{ commands = @($rollbackScript) } | ConvertTo-Json -Depth 4
    $utf8WithoutBom = New-Object System.Text.UTF8Encoding($false)
    [IO.File]::WriteAllText($parametersFile, $parametersJson, $utf8WithoutBom)
    $parametersUri = 'file://' + ($parametersFile -replace '\\', '/')

    Write-Host 'Executing rollback via Systems Manager...'
    $commandId = (Invoke-OrbitAws -Arguments @(
        'ssm', 'send-command',
        '--instance-ids', $instanceId,
        '--document-name', 'AWS-RunShellScript',
        '--comment', 'OrbitHR Production Rollback',
        '--parameters', $parametersUri,
        '--query', 'Command.CommandId',
        '--output', 'text'
    ) | Out-String).Trim()
    Write-Host ('SSM rollback command: ' + $commandId)

    $status = 'Pending'
    for ($attempt = 1; $attempt -le 30; $attempt++) {
        Start-Sleep -Seconds 5
        try {
            $status = (Invoke-OrbitAws -Arguments @(
                'ssm', 'get-command-invocation',
                '--command-id', $commandId,
                '--instance-id', $instanceId,
                '--query', 'Status',
                '--output', 'text'
            ) | Out-String).Trim()
        } catch {
            $status = 'Pending'
        }
        Write-Host ('Rollback status: ' + $status)
        if ($status -in @('Success', 'Failed', 'Cancelled', 'TimedOut')) {
            break
        }
    }

    if ($status -ne 'Success') {
        $remoteError = (Invoke-OrbitAws -Arguments @(
            'ssm', 'get-command-invocation',
            '--command-id', $commandId,
            '--instance-id', $instanceId,
            '--query', 'StandardErrorContent',
            '--output', 'text'
        ) | Out-String).Trim()
        if ($remoteError) {
            Write-Warning $remoteError
        }
        throw ('Rollback failed with status ' + $status + '.')
    }

    $remoteOutput = (Invoke-OrbitAws -Arguments @(
        'ssm', 'get-command-invocation',
        '--command-id', $commandId,
        '--instance-id', $instanceId,
        '--query', 'StandardOutputContent',
        '--output', 'text'
    ) | Out-String).Trim()

    Write-Host $remoteOutput -ForegroundColor Green
    Write-Host 'Rollback completed successfully.' -ForegroundColor Green
}
finally {
    if ($parametersFile -and (Test-Path -LiteralPath $parametersFile)) {
        Remove-Item -LiteralPath $parametersFile -Force
    }
}

