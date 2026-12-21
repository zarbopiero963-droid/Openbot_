# RC-R03 (#90) — NSIS installer diagnostics (FU-CI-NSIS).
# Runs the same silent install 0.1.0 → upgrade 0.1.1 → uninstall sequence as windows-install-smoke,
# repeated on one runner, and records every installer exit code and duration. On an abnormal exit
# it collects the Application event log entries (Application Error / Windows Error Reporting) and the
# WER local dumps. It never retries a failed step: every attempt is recorded as it happened.
# Diagnostic only: it does not replace or weaken any check of windows-install-smoke.
param(
  [Parameter(Mandatory = $true)][string]$Smoke,
  [Parameter(Mandatory = $true)][string]$OutDir,
  [Parameter(Mandatory = $true)][string]$RunnerIndex,
  [int]$ExtraCycles = 2
)
$ErrorActionPreference = 'Stop'
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null
$csv = Join-Path $OutDir 'cycles.csv'
'runner,cycle,phase,exit_code,exit_hex,seconds,started_utc,ok' | Set-Content -Path $csv -Encoding utf8
$oldInstaller = Join-Path $Smoke 'OpenBot-Setup-0.1.0-win-x64.exe'
$newInstaller = Join-Path $Smoke 'OpenBot-Setup-0.1.1-win-x64.exe'
$failures = 0

function Save-CrashEvidence([string]$label, [datetime]$since) {
  $dir = Join-Path $OutDir "crash-$label"
  New-Item -ItemType Directory -Force -Path $dir | Out-Null
  Start-Sleep -Seconds 5
  try {
    Get-WinEvent -FilterHashtable @{ LogName = 'Application'; StartTime = $since.AddSeconds(-5) } -ErrorAction SilentlyContinue |
      Where-Object { $_.ProviderName -in @('Application Error', 'Windows Error Reporting', 'Application Hang') } |
      Select-Object TimeCreated, Id, ProviderName, Message |
      Format-List | Out-String -Width 4096 | Set-Content (Join-Path $dir 'application-events.txt') -Encoding utf8
  } catch { "event log read failed: $($_.Exception.Message)" | Set-Content (Join-Path $dir 'application-events.txt') }
  $werRoots = @("$env:ProgramData\Microsoft\Windows\WER\ReportArchive", "$env:ProgramData\Microsoft\Windows\WER\ReportQueue", "$env:LOCALAPPDATA\Microsoft\Windows\WER\ReportArchive")
  foreach ($root in $werRoots) {
    if (Test-Path $root) {
      Get-ChildItem $root -Directory -ErrorAction SilentlyContinue | Where-Object { $_.LastWriteTimeUtc -ge $since.ToUniversalTime().AddSeconds(-5) } |
        ForEach-Object { Copy-Item $_.FullName -Destination (Join-Path $dir ("wer-" + $_.Name)) -Recurse -ErrorAction SilentlyContinue }
    }
  }
  Get-CimInstance Win32_Process | Select-Object ProcessId, ParentProcessId, Name, CreationDate |
    Sort-Object CreationDate | Format-Table -AutoSize | Out-String -Width 400 | Set-Content (Join-Path $dir 'processes.txt')
  try { Get-MpComputerStatus | Format-List | Out-String | Set-Content (Join-Path $dir 'defender-status.txt') } catch { }
}

function Invoke-Phase([int]$cycle, [string]$phase, [string]$file, [string[]]$arguments) {
  $start = Get-Date
  $p = Start-Process -FilePath $file -ArgumentList $arguments -Wait -PassThru
  $seconds = [math]::Round(((Get-Date) - $start).TotalSeconds, 1)
  $code = $p.ExitCode
  $hex = '0x{0:X8}' -f [uint32]([int64]$code -band [int64]4294967295)
  $ok = ($code -eq 0)
  "$RunnerIndex,$cycle,$phase,$code,$hex,$seconds,$($start.ToUniversalTime().ToString('o')),$ok" | Add-Content -Path $csv -Encoding utf8
  Write-Host "runner $RunnerIndex cycle $cycle ${phase}: exit $code ($hex) in ${seconds}s"
  if (-not $ok) {
    $script:failures++
    Save-CrashEvidence "c$cycle-$phase" $start
  }
  return $ok
}

# T-R03-05: user data in the application data folder (userData = %APPDATA%\openbot, see src/main/index.ts)
# must survive uninstall and reinstall (nsis.deleteAppDataOnUninstall = false).
$userData = Join-Path $env:APPDATA 'openbot'
$marker = Join-Path $userData 'rc-r03-user-data-marker.txt'
New-Item -ItemType Directory -Force -Path $userData | Out-Null
"rc-r03 runner $RunnerIndex $([guid]::NewGuid())" | Set-Content -Path $marker -Encoding utf8
$markerHash = (Get-FileHash $marker -Algorithm SHA256).Hash
function Test-UserData([int]$cycle, [string]$when) {
  $kept = (Test-Path $marker) -and ((Get-FileHash $marker -Algorithm SHA256).Hash -eq $markerHash)
  "$RunnerIndex,$cycle,userdata-$when,$(if ($kept) { 0 } else { 1 }),-,0,$((Get-Date).ToUniversalTime().ToString('o')),$kept" | Add-Content -Path $csv -Encoding utf8
  if (-not $kept) { Write-Host "cycle ${cycle}: user data marker lost $when"; $script:failures++ }
}

for ($cycle = 0; $cycle -le $ExtraCycles; $cycle++) {
  $installDir = Join-Path $Smoke "installed-$cycle"
  if (Invoke-Phase $cycle 'install-0.1.0' $oldInstaller @('/S', "/D=$installDir")) {
    if (-not (Test-Path (Join-Path $installDir 'OpenBot.exe'))) { Write-Host "cycle ${cycle}: OpenBot.exe missing after 0.1.0 install"; $failures++ }
    Test-UserData $cycle 'after-install'
    if (Invoke-Phase $cycle 'upgrade-0.1.1' $newInstaller @('/S', "/D=$installDir")) {
      if (-not (Test-Path (Join-Path $installDir 'OpenBot.exe'))) { Write-Host "cycle ${cycle}: OpenBot.exe missing after upgrade"; $failures++ }
    }
  }
  $uninstaller = Join-Path $installDir 'Uninstall OpenBot.exe'
  if (Test-Path $uninstaller) {
    [void](Invoke-Phase $cycle 'uninstall' $uninstaller @('/S'))
    if (Test-Path (Join-Path $installDir 'OpenBot.exe')) { Write-Host "cycle ${cycle}: OpenBot.exe remains after uninstall"; $failures++ }
    Test-UserData $cycle 'after-uninstall'
  }
}
Get-ChildItem -Path (Join-Path $env:RUNNER_TEMP 'wer-dumps') -ErrorAction SilentlyContinue | ForEach-Object { Copy-Item $_.FullName -Destination $OutDir }
"failures=$failures" | Set-Content (Join-Path $OutDir 'result.txt')
Write-Host "runner $RunnerIndex finished: failures=$failures"
