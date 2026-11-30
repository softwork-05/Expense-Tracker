# Synchronize Web Assets strictly to Android project (Zero modifications to iOS target)
$files = @("index.html", "script.js", "style.css", "logo.png", "favicon.png", "manifest.json", "sw.js")

Write-Host "Syncing web assets strictly to Android assets directory..." -ForegroundColor Cyan

$destDir = "android\app\src\main\assets"
if (-not (Test-Path $destDir)) {
    New-Item -ItemType Directory -Path $destDir -Force | Out-Null
}

foreach ($file in $files) {
    if (Test-Path $file) {
        Copy-Item $file -Destination "$destDir\$file" -Force
        Write-Host "  -> Synced to Android: $file" -ForegroundColor Green
    } else {
        Write-Warning "  -> File not found: $file"
    }
}

Write-Host "Android assets synchronization complete. (iOS target completely untouched)." -ForegroundColor Green
