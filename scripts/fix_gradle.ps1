# Makes the Gradle wrapper reliable: pre-downloads the Gradle distribution with retries and a long
# timeout (the wrapper's default 10 s connect timeout is too short on slow links), then points the
# wrapper at the local copy.
param([string]$Tools, [string]$Android)
$ErrorActionPreference = 'Stop'
$props = Join-Path $Android 'gradle\wrapper\gradle-wrapper.properties'
if (-not (Test-Path $props)) { Write-Host 'No gradle wrapper properties yet - skipping.'; exit 0 }
$text = Get-Content -Raw $props
if ($text -notmatch '(?m)^distributionUrl=(.+)$') { Write-Host 'No distributionUrl - skipping.'; exit 0 }
$url = ($Matches[1].Trim()) -replace '\\:', ':'

if ($url -notlike 'file:*') {
  $file = Split-Path $url -Leaf
  $dir  = Join-Path $Tools 'gradle-dist'
  New-Item -ItemType Directory -Force $dir | Out-Null
  $dest = Join-Path $dir $file
  $ok = (Test-Path $dest) -and ((Get-Item $dest).Length -gt 50MB)
  for ($i = 1; -not $ok -and $i -le 6; $i++) {
    Write-Host "Downloading $file (attempt $i of 6)..."
    & curl.exe -L --fail --connect-timeout 60 --retry 3 --retry-delay 5 -o $dest $url
    $ok = ($LASTEXITCODE -eq 0) -and (Test-Path $dest) -and ((Get-Item $dest).Length -gt 50MB)
    if (-not $ok) { Start-Sleep -Seconds 5 }
  }
  if (-not $ok) { Write-Host "Could not download $url - check your internet/firewall."; exit 1 }
  $fileUrl = 'file:///' + ($dest -replace '\\', '/')
  $text = [regex]::Replace($text, '(?m)^distributionUrl=.*$', { param($m) 'distributionUrl=' + $fileUrl })
}
if ($text -match '(?m)^networkTimeout=') { $text = [regex]::Replace($text, '(?m)^networkTimeout=.*$', 'networkTimeout=120000') }
else { $text = $text.TrimEnd() + "`r`nnetworkTimeout=120000`r`n" }
Set-Content -Path $props -Value $text -Encoding ascii -NoNewline
Write-Host 'Gradle wrapper configured.'
