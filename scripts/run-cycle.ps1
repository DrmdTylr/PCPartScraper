# Runs one price cycle for the scheduled task, keeping the PC awake until it ends.
# When the task wakes a sleeping PC, Windows would put it back to sleep after about
# 2 minutes with nobody using it; a cycle takes about 6.
$repo = Split-Path -Parent $PSScriptRoot
$log = Join-Path $repo 'data\logs\task.log'

Add-Type -Namespace Win32 -Name Power -MemberDefinition @'
[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint flags);
'@
# ES_CONTINUOUS | ES_SYSTEM_REQUIRED: stay awake until this process ends.
[Win32.Power]::SetThreadExecutionState([uint32]'0x80000001') | Out-Null

# Just after a wake the network can take a few seconds to come back.
for ($i = 0; $i -lt 24; $i++) {
  try { [System.Net.Dns]::GetHostAddresses('github.com') | Out-Null; break } catch { Start-Sleep -Seconds 5 }
}

Set-Location $repo
& (Get-Command node.exe).Source src/cycle.ts *>> $log
