param(
    [Parameter(Mandatory = $true)]
    [string]$Port
)

$ErrorActionPreference = 'Stop'
$base = "https://127.0.0.1:$Port"

function Invoke-LocalHttps {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Url
    )

    & curl.exe -fsSk $Url
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Request failed: $Url"
        exit 1
    }
}

function Get-LocalHttpsStatus {
    param(
        [Parameter(Mandatory = $true)]
        [string]$Url
    )

    $statusCode = & curl.exe -sSk -o NUL -w '%{http_code}' $Url
    if ($LASTEXITCODE -ne 0) {
        Write-Error "Request failed: $Url"
        exit 1
    }
    return [int]$statusCode
}

$ready = Invoke-LocalHttps "$base/api/v1/health/ready" | ConvertFrom-Json
if ($ready.status -ne 'ok') {
    Write-Error ($ready | ConvertTo-Json -Depth 5)
    exit 1
}
Write-Output "READY $($ready.status)"

$opdsStatus = Get-LocalHttpsStatus "$base/opds/v1"
if ($opdsStatus -ne 200 -and $opdsStatus -ne 401) {
    Write-Error "Unexpected OPDS status: $opdsStatus"
    exit 1
}
Write-Output "OPDS $opdsStatus"

Invoke-LocalHttps "$base/" | Out-Null
Write-Output "SITE 200"

Invoke-LocalHttps "$base/manifest.webmanifest" | Out-Null
Write-Output "MANIFEST 200"

Invoke-LocalHttps "$base/sw.js" | Out-Null
Write-Output "SW 200"

Invoke-LocalHttps "$base/install/root.crt" | Out-Null
Write-Output "CA 200"
