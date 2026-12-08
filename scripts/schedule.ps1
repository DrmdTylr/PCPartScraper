# Registers the 6-hourly price cycle for the current user, while logged in.
# The task wakes the PC from sleep (wake timers must be allowed in the power plan).
# Remove it with: Unregister-ScheduledTask -TaskName 'PartCatcher' -Confirm:$false
$ErrorActionPreference = 'Stop'
# The task was called 'PC part prices' before the site was named PartCatcher (T-252): remove it so it does not run twice.
Get-ScheduledTask -TaskName 'PC part prices' -ErrorAction SilentlyContinue | Unregister-ScheduledTask -Confirm:$false
$repo = Split-Path -Parent $PSScriptRoot
$logs = Join-Path $repo 'data\logs'
New-Item -ItemType Directory -Force $logs | Out-Null

# Hidden PowerShell runs the cycle so no console window opens every 6 hours.
$action = New-ScheduledTaskAction -Execute 'powershell.exe' -WorkingDirectory $repo `
  -Argument "-NoProfile -NonInteractive -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$repo\scripts\run-cycle.ps1`""
$start = (Get-Date).Date.AddHours([math]::Ceiling((Get-Date).Hour / 6) * 6).AddMinutes(7)
$trigger = New-ScheduledTaskTrigger -Once -At $start -RepetitionInterval (New-TimeSpan -Hours 6)
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -WakeToRun `
  -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Hours 3)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName 'PartCatcher' -Description 'Scrapes part prices, publishes the site and sends drop alerts every 6 hours.' `
  -Action $action -Trigger $trigger -Settings $settings -Principal $principal -Force | Out-Null
Get-ScheduledTask -TaskName 'PartCatcher' | Get-ScheduledTaskInfo | Select-Object NextRunTime
