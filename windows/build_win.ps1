$ErrorActionPreference = "Stop"
$Root = Split-Path -Parent $PSScriptRoot
$OutDir = Join-Path $Root "dist\EriiPet-Windows"
$ZipPath = Join-Path $Root "dist\EriiPet-Windows.zip"

if (Test-Path $OutDir) { Remove-Item -Recurse -Force $OutDir }
if (Test-Path $ZipPath) { Remove-Item -Force $ZipPath }
New-Item -ItemType Directory -Force -Path $OutDir | Out-Null

dotnet build (Join-Path $Root "windows\EriiPet.csproj") -c Release -o $OutDir
Copy-Item -Recurse -Force (Join-Path $Root "web") (Join-Path $OutDir "web")
Copy-Item -Force (Join-Path $Root "assets\icon.ico") (Join-Path $OutDir "icon.ico")
Copy-Item -Force (Join-Path $Root "windows\创建桌面快捷方式.bat") (Join-Path $OutDir "创建桌面快捷方式.bat")

Compress-Archive -Path (Join-Path $OutDir "*") -DestinationPath $ZipPath -Force
Write-Host "Built $ZipPath"
