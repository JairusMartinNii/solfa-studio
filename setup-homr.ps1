$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $MyInvocation.MyCommand.Path
$venvPath = Join-Path $projectRoot '.venv-homr'
$venvPython = Join-Path $venvPath 'Scripts\python.exe'
$homrExe = Join-Path $venvPath 'Scripts\homr.exe'

if (-not (Test-Path -LiteralPath $venvPython)) {
  $manager = Join-Path $env:ProgramFiles 'PyManager\pymanager.exe'
  if (Test-Path -LiteralPath $manager) {
    & $manager exec -3.12 -m venv $venvPath
  } else {
    $launcher = Get-Command py -ErrorAction SilentlyContinue
    if (-not $launcher) { throw 'Install Python 3.12, then run npm.cmd run setup:homr again.' }
    & $launcher.Source -3.12 -m venv $venvPath
  }
  if ($LASTEXITCODE -ne 0) { throw 'Could not create the homr environment. Install Python 3.12 and try again.' }
}

& $venvPython -m ensurepip --upgrade
if ($LASTEXITCODE -ne 0) { throw 'Could not prepare pip in the homr environment.' }
& $venvPython -m pip install --disable-pip-version-check 'homr==0.7.0'
if ($LASTEXITCODE -ne 0) { throw 'Could not install homr. Check your internet connection and try again.' }
& $homrExe --init
if ($LASTEXITCODE -ne 0) { throw 'homr installed, but its model download did not finish. Run npm.cmd run setup:homr again.' }

Write-Host 'homr is ready. Restart Solfa Studio with npm.cmd start.'
