#requires -Version 5.1
<#
.SYNOPSIS
  Build the Chrome Web Store ZIP from extension/.

.DESCRIPTION
  The ZIP root must contain manifest.json (not an "extension/" folder).
  The source manifest keeps "key" to pin the unpacked development ID, but
  Chrome Web Store rejects that field. The staged copy has "key" removed
  before zipping, and the resulting archive is verified.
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
$extensionDir = Join-Path $root "extension"
$manifestPath = Join-Path $extensionDir "manifest.json"
$keyPath = Join-Path $root "store\extension-key.pem"
$idPath = Join-Path $root "store\extension-id.txt"
$storeIdPath = Join-Path $root "store\store-extension-id.txt"

if (-not (Test-Path -LiteralPath $manifestPath)) {
  throw "manifest.json not found: $manifestPath"
}

# manifest.json is UTF-8 without BOM; Windows PowerShell 5.1 would read it as ANSI.
$manifest = [IO.File]::ReadAllText($manifestPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
if (-not $manifest.version) {
  throw "manifest.json has no version"
}
if (-not $manifest.key) {
  throw "manifest.json has no 'key'; the extension ID would change on every load"
}

$developmentId = ([IO.File]::ReadAllText($idPath, [Text.Encoding]::UTF8)).Trim()
if ($developmentId) {
  Write-Host "Development extension ID: $developmentId"
}
if (Test-Path -LiteralPath $storeIdPath) {
  $storeId = ([IO.File]::ReadAllText($storeIdPath, [Text.Encoding]::UTF8)).Trim()
  if ($storeId) { Write-Host "Chrome Web Store extension ID: $storeId" }
}
if (-not (Test-Path -LiteralPath $keyPath)) {
  Write-Warning "store/extension-key.pem is missing. Back it up, or the store ID cannot be reproduced on another machine."
}

$required = @(
  "manifest.json",
  "background.js",
  "content\content.js",
  "popup\popup.html",
  "popup\popup.js",
  "icons\icon-128.png"
)
foreach ($item in $required) {
  $path = Join-Path $extensionDir $item
  if (-not (Test-Path -LiteralPath $path)) {
    throw "missing file for the store package: $item"
  }
}

$outDir = Join-Path $root $OutputDir
New-Item -ItemType Directory -Path $outDir -Force | Out-Null
$zipPath = Join-Path $outDir ("github-fork-issue-{0}.zip" -f $manifest.version)
$stage = Join-Path ([IO.Path]::GetTempPath()) ("fork-issue-store-" + [guid]::NewGuid().ToString("N"))

try {
  New-Item -ItemType Directory -Path $stage -Force | Out-Null
  Copy-Item -Path (Join-Path $extensionDir "*") -Destination $stage -Recurse -Force

  # Never ship the private key, source maps, or stray test fixtures.
  Get-ChildItem -LiteralPath $stage -Recurse -Force -File |
    Where-Object { $_.Extension -in ".pem", ".map" } |
    Remove-Item -Force

  # Chrome Web Store rejects "key" in the uploaded manifest. The source
  # manifest keeps it for the unpacked development ID, so remove it only here.
  $stagedManifestPath = Join-Path $stage "manifest.json"
  $stagedManifest = [IO.File]::ReadAllText($stagedManifestPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
  $stagedManifest.PSObject.Properties.Remove("key")
  if ($stagedManifest.PSObject.Properties.Name -contains "key") {
    throw "failed to remove 'key' from the staged manifest"
  }
  $stagedJson = $stagedManifest | ConvertTo-Json -Depth 20
  [IO.File]::WriteAllText($stagedManifestPath, $stagedJson + "`n", (New-Object System.Text.UTF8Encoding($false)))

  if (Test-Path -LiteralPath $zipPath) { Remove-Item -LiteralPath $zipPath -Force }

  # Compress-Archive writes backslashes on Windows; the ZIP spec (and Chrome)
  # requires forward slashes, so build the archive entry by entry.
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

  # Verify the artifact Chrome Web Store will receive.
  $expectedEntryCount = 15
  $zip = [System.IO.Compression.ZipFile]::OpenRead($zipPath)
  try {
    $entries = @($zip.Entries)
    if ($entries.Count -ne $expectedEntryCount) {
      throw "store ZIP has $($entries.Count) entries; expected $expectedEntryCount"
    }
    $manifestEntry = $entries | Where-Object { $_.FullName -eq "manifest.json" }
    if (-not $manifestEntry) { throw "store ZIP has no manifest.json at its root" }
    $reader = New-Object System.IO.StreamReader($manifestEntry.Open(), [Text.Encoding]::UTF8)
    try {
      $packagedJson = $reader.ReadToEnd()
    } finally {
      $reader.Dispose()
    }
    if ($packagedJson -match '"key"\s*:') {
      throw "store ZIP manifest still contains 'key'"
    }
    $packagedManifest = $packagedJson | ConvertFrom-Json
    if ($packagedManifest.PSObject.Properties.Name -contains "key") {
      throw "store ZIP manifest still contains 'key'"
    }
    if ($packagedManifest.version -ne $manifest.version) {
      throw "store ZIP manifest version is $($packagedManifest.version), expected $($manifest.version)"
    }
  } finally {
    $zip.Dispose()
  }

  $item = Get-Item -LiteralPath $zipPath
  $hash = Get-Sha256Hex $zipPath
  Write-Host ("Created: {0} ({1:N0} bytes)" -f $item.FullName, $item.Length)
  Write-Host "SHA256: $hash"
} finally {
  if (Test-Path -LiteralPath $stage) {
    Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue
  }
}
