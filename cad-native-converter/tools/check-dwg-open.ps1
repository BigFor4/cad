param(
    [Parameter(Mandatory = $true)][string]$Drawing,
    [string]$AutodeskConsole = 'C:\Program Files\Autodesk\DWG TrueView 2027 - English\accoreconsole.exe'
)
# Independent QA only. Never invoked by the production converter or worker.
$ErrorActionPreference = 'Stop'
$drawingPath = (Resolve-Path -LiteralPath $Drawing).Path
if (-not (Test-Path -LiteralPath $AutodeskConsole -PathType Leaf)) {
    throw 'Autodesk console is unavailable. This QA check requires an existing installation.'
}
$sourceHash = (Get-FileHash -LiteralPath $drawingPath -Algorithm SHA256).Hash
$scriptPath = Join-Path ([IO.Path]::GetTempPath()) ('cad-open-qa-' + [guid]::NewGuid().ToString('N') + '.scr')
try {
    Set-Content -LiteralPath $scriptPath -Value "_.QUIT`n" -Encoding ascii
    $lines = & $AutodeskConsole /i $drawingPath /s $scriptPath /l en-US
    $openExit = $LASTEXITCODE
    $log = ($lines -join "`n") -replace "`0", ''
    $afterHash = (Get-FileHash -LiteralPath $drawingPath -Algorithm SHA256).Hash
    $passed = $openExit -eq 0 -and $log -match 'Regenerating model\.' -and $log -notmatch 'ErrorStatus=|Drawing file is not valid|FATAL ERROR' -and $sourceHash -eq $afterHash
    $result = [ordered]@{
        drawing = $drawingPath
        sha256 = $sourceHash
        bytes = (Get-Item -LiteralPath $drawingPath).Length
        application = $AutodeskConsole
        checkedAt = (Get-Date).ToUniversalTime().ToString('o')
        openVerified = $passed
        auditVerified = $false
        visualFidelityVerified = $false
        sourceUnchanged = $sourceHash -eq $afterHash
        exitCode = $openExit
    }
    Set-Content -LiteralPath ($drawingPath + '.open.log') -Value $log -Encoding utf8
    $result | ConvertTo-Json | Set-Content -LiteralPath ($drawingPath + '.qa.json') -Encoding utf8
    $result | ConvertTo-Json
    if (-not $passed) { throw 'Independent Autodesk OPEN verification failed. See the .open.log beside the drawing.' }
}
finally {
    Remove-Item -LiteralPath $scriptPath -ErrorAction SilentlyContinue
}
