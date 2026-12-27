# Start the local API first. The script finds the project from its own path.
[CmdletBinding()]
param(
    [ValidateRange(1,120)][int]$Minutes = 15,
    [ValidateRange(1,65535)][int]$Port = 4000
)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$target = "http://127.0.0.1:$Port"
if ((Invoke-RestMethod "$target/api/health" -TimeoutSec 4).status -ne 'ok') {
    throw "Krikbuzz API unavailable on port $Port"
}
if (-not ('KrikbuzzDemoAwake' -as [type])) {
    Add-Type -TypeDefinition 'using System.Runtime.InteropServices; public static class KrikbuzzDemoAwake { [DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint state); }'
}
# Keep Windows awake for this run without changing the display or power plan.
if (-not [KrikbuzzDemoAwake]::SetThreadExecutionState(2147483649)) {
    throw "Windows denied the temporary request to stay awake."
}
try {
    Write-Host "Monitoring local deliveries for $Minutes minute(s). Press Ctrl+C to stop."
    & node "$project/tests/qa/monitor.mjs" $target $Minutes
    if ($LASTEXITCODE -ne 0) { throw "Delivery monitoring failed. Review the results above." }
} finally {
    [void][KrikbuzzDemoAwake]::SetThreadExecutionState(2147483648)
}
