$scriptDirectory = Split-Path -Parent $MyInvocation.MyCommand.Path
$projectDirectory = Split-Path -Parent $scriptDirectory
Set-Location -LiteralPath $projectDirectory

if (Get-Command python -ErrorAction SilentlyContinue) {
  Write-Host "WebGPU Life is available at http://localhost:8000"
  Start-Process "http://localhost:8000"
  python -m http.server 8000
} elseif (Get-Command py -ErrorAction SilentlyContinue) {
  Write-Host "WebGPU Life is available at http://localhost:8000"
  Start-Process "http://localhost:8000"
  py -m http.server 8000
} else {
  Write-Error "Python was not found. Install Python or use 'npx serve .' with Node.js."
}
