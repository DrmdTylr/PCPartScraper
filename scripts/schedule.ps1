# Registers the 6-hourly price cycle for the current user, while logged in.
# Remove it with: Unregister-ScheduledTask -TaskName 'PC part prices' -Confirm:$false
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$node = (Get-Command node.exe).Source
$logs = Join-Path $repo 'data\logs'
New-Item -ItemType Directory -Force $logs | Out-Null

# Hidden PowerShell runs node so no console window opens every 6 hours.
$command = "& '$node' src/cycle.ts *>> '$logs\task.log'"
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -WorkingDirectory $repo `
  -Argument "-NoProfile -NonInteractive -WindowStyle Hidden -Command `"$command`""
$start = (Get-Date).Date.AddHours([math]::Ceiling((Get-Date).Hour / 6) * 6).AddMinutes(7)
$trigger = New-ScheduledTaskTrigger -Once -At $start -RepetitionInterval (New-TimeSpan -Hours 6)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
  -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 3)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName 'PC part prices' -Description 'Scrapes part prices, publishes the site and sends drop alerts every 6 hours.' `
  -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Get-ScheduledTask -TaskName 'PC part prices' | Get-ScheduledTaskInfo | Select-Object NextRunTime
