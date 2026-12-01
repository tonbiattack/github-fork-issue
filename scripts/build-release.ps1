#requires -Version 5.1
<#
.SYNOPSIS
  Build the Windows native host release ZIP and checksums.

.DESCRIPTION
  Produces dist/fork-issue-host-<version>-windows-amd64.zip with:
    bin/fork-issue-host.exe
    installer/setup.ps1
    README.md, LICENSE, RELEASE_NOTES.md
  The installer works without Go because the compiled host is included.
#>
[CmdletBinding()]
param(
  [string]$OutputDir = "dist"
)

$ErrorActionPreference = "Stop"

function Get-Sha256Hex([string]$Path) {
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $stream = [System.IO.File]::OpenRead($Path)
    try {
      $bytes = $sha.ComputeHash($stream)
      return -join ($bytes | ForEach-Object { $_.ToString("x2") })
    } finally {
      $stream.Dispose()
    }
  } finally {
    $sha.Dispose()
  }
}

$root = Split-Path -Parent $PSScriptRoot
$manifestPath = Join-Path $root "extension\manifest.json"
$manifest = [IO.File]::ReadAllText($manifestPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
$version = $manifest.version
if (-not $version) { throw "manifest.json has no version" }

$outDir = Join-Path $root $OutputDir
New-Item -ItemType Directory -Path $outDir -Force | Out-Null
$stage = Join-Path ([IO.Path]::GetTempPath()) ("fork-issue-release-" + [guid]::NewGuid().ToString("N"))
$zipPath = Join-Path $outDir ("fork-issue-host-{0}-windows-amd64.zip" -f $version)
$exePath = Join-Path $root "bin\fork-issue-host.exe"

try {
  New-Item -ItemType Directory -Path (Join-Path $stage "bin") -Force | Out-Null
  New-Item -ItemType Directory -Path (Join-Path $stage "installer") -Force | Out-Null

  Push-Location (Join-Path $root "native-host")
  try {
    go build -trimpath -ldflags ("-s -w -X main.version={0}" -f $version) -o $exePath .\cmd\host
    if ($LASTEXITCODE -ne 0) { throw "go build failed" }
  } finally {
    Pop-Location
  }

  Copy-Item -LiteralPath $exePath -Destination (Join-Path $stage "bin\fork-issue-host.exe") -Force
  Copy-Item -LiteralPath (Join-Path $root "installer\setup.ps1") -Destination (Join-Path $stage "installer\setup.ps1") -Force
  foreach ($name in @("README.md", "LICENSE", "RELEASE_NOTES.md")) {
    $source = Join-Path $root $name
    if (Test-Path -LiteralPath $source) {
      Copy-Item -LiteralPath $source -Destination (Join-Path $stage $name) -Force
    }
  }

  if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }
  Add-Type -AssemblyName System.IO.Compression
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $zip = [System.IO.Compression.ZipFile]::Open($zipPath, [System.IO.Compression.ZipArchiveMode]::Create)
  try {
    Get-ChildItem -LiteralPath $stage -Recurse -Force -File | ForEach-Object {
      $relative = $_.FullName.Substring($stage.Length + 1).Replace("\", "/")
      [void][System.IO.Compression.ZipFileExtensions]::CreateEntryFromFile(
        $zip, $_.FullName, $relative, [System.IO.Compression.CompressionLevel]::Optimal)
    }
  } finally {
    $zip.Dispose()
  }

  $hashes = @()
  foreach ($file in @($zipPath, $exePath)) {
    if (Test-Path -LiteralPath $file) {
      $hash = Get-Sha256Hex $file
      $hashes += ("{0}  {1}" -f $hash.ToLowerInvariant(), (Split-Path -Leaf $file))
    }
  }
  $storeZip = Join-Path $outDir ("github-fork-issue-{0}.zip" -f $version)
  if (Test-Path -LiteralPath $storeZip) {
    $hash = Get-Sha256Hex $storeZip
    $hashes += ("{0}  {1}" -f $hash.ToLowerInvariant(), (Split-Path -Leaf $storeZip))
  }
  $sumsPath = Join-Path $outDir "SHA256SUMS.txt"
  [IO.File]::WriteAllText($sumsPath, ($hashes -join "`n") + "`n", (New-Object System.Text.UTF8Encoding($false)))

  Write-Host ("Created: {0}" -f $zipPath)
  Write-Host ("Created: {0}" -f $sumsPath)
} finally {
  if (Test-Path -LiteralPath $stage) {
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
  }
}
