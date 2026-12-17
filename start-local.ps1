$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot

$lanAddress = Get-NetIPAddress -AddressFamily IPv4 |
  Where-Object {
    $_.IPAddress -notlike '127.*' -and
    $_.IPAddress -notlike '169.*' -and
    ($_.IPAddress -like '172.*' -or $_.IPAddress -like '192.168.*' -or $_.IPAddress -like '10.*')
  } |
  Sort-Object -Property @{Expression={
    if ($_.InterfaceAlias -match 'Wi-Fi|Wireless|Hotspot') { 0 } else { 1 }
  }} |
  Select-Object -First 1 -ExpandProperty IPAddress

$port = if ($env:PORT) { $env:PORT } else { '3100' }
if ($lanAddress) {
  $env:HOST = $lanAddress
  Write-Host "Solfa Studio: http://localhost:$port"
  Write-Host "Phone: http://$lanAddress`:$port"
} else {
  Write-Host "Solfa Studio: http://localhost:$port"
}

node --env-file-if-exists=.env server.mjs
