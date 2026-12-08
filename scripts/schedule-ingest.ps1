# Registers "PartCatcher ingest": starts the local server the browser extension sends shop pages to (T-012),
# hidden, at logon, for the current user. It listens on 127.0.0.1:4182 only.
# Remove it with: Unregister-ScheduledTask -TaskName 'PartCatcher ingest' -Confirm:$false
$ErrorActionPreference = 'Stop'
# The task was called 'PC part prices ingest' before the site was named PartCatcher (T-252): remove it so it does not run twice.
Get-ScheduledTask -TaskName 'PC part prices ingest' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false
$repo = Split-Path -Parent $PSScriptRoot
New-Item -ItemType Directory -Force (Join-Path $repo 'data\logs') | Out-Null
$node = (Get-Command node.exe).Source

$action = New-ScheduledTaskAction -Execute 'powershell.exe' -WorkingDirectory $repo `
  -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -Command `"& '$node' src/ingest/server.ts *>> data\logs\ingest-task.log`""
$trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
# No time limit: the server runs until logoff. A second copy would fail to take the port, so ignore it.
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew `
  -ExecutionTimeLimit ([TimeSpan]::Zero) -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName 'PartCatcher ingest' -Description 'Local server for the PartCatcher browser extension (127.0.0.1:4182).' `
  -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Start-ScheduledTask -TaskName 'PartCatcher ingest'
Get-ScheduledTask -TaskName 'PartCatcher ingest' | Select-Object TaskName, State
