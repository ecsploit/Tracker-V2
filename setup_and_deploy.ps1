# setup_and_deploy.ps1
# Usage: .\setup_and_deploy.ps1 -RepoUrl "YOUR_REPO_URL" -TargetDir "NEW_FOLDER_NAME"

param (
    [Parameter(Mandatory=$true)]
    [string]$RepoUrl,
    
    [Parameter(Mandatory=$true)]
    [string]$TargetDir,
    
    [int]$Port = 3000
)

Write-Host "`n--- Automated Tracker Deployment OS v2.0 ---" -ForegroundColor Cyan

# 1. Kill existing processes to release file locks
Write-Host "[1/6] Cleaning up node and cloudflared processes..." -ForegroundColor Yellow
taskkill /F /IM node.exe 2>$null
taskkill /F /IM cloudflared.exe 2>$null
Start-Sleep -Seconds 2

# 2. Delete previous directory
if (Test-Path $TargetDir) {
    Write-Host "[2/6] Deleting existing directory: $TargetDir" -ForegroundColor Yellow
    Remove-Item -Path $TargetDir -Recurse -Force
}

# 3. Clone new repository
Write-Host "[3/6] Cloning repository: $RepoUrl" -ForegroundColor Green
git clone $RepoUrl $TargetDir
if ($LASTEXITCODE -ne 0) { Write-Host "Clone failed!" -ForegroundColor Red; exit }

# 4. Setup Dependencies
Set-Location $TargetDir
Write-Host "[4/6] Installing dependencies..." -ForegroundColor Green
npm install --quiet
if ($LASTEXITCODE -ne 0) { Write-Host "npm install failed!" -ForegroundColor Red; exit }

# 5. Start Application (Background)
Write-Host "[5/6] Starting Tracker Server..." -ForegroundColor Green
Start-Job -ScriptBlock { node server.js } | Out-Null
Start-Sleep -Seconds 3

# 6. Expose via Cloudflare
Write-Host "[6/6] Launching Cloudflare Tunnel..." -ForegroundColor Green
$cfPath = if (Test-Path ".\cloudflared.exe") { ".\cloudflared.exe" } else { "cloudflared" }

# Start tunnel in a separate window to keep logs visible
Start-Process "powershell" -ArgumentList "-NoExit", "-Command", "& $cfPath tunnel --url http://localhost:$Port"

Write-Host "`n[SUCCESS] Deployment Complete!" -ForegroundColor Green
Write-Host "Local Dashboard: http://localhost:$Port/dashboard" -ForegroundColor Cyan
Write-Host "Check the new Cloudflare window for the public URL.`n"
