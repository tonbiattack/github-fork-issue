#Requires -Version 5.1
<#
.SYNOPSIS
  Installs the GitHub Fork & Issue native host so the extension can run
  `git clone` into a folder you choose.

.DESCRIPTION
  Writes the host and its Native Messaging manifest under
  %LOCALAPPDATA%\GitHubForkIssue and registers it for the current user
  (HKCU, no administrator rights needed).

.PARAMETER ExtensionId
  Chrome extension ID allowed to call the host. Defaults to the ID of the
  unpacked extension in this repository. If you load the extension from a
  different folder, copy its ID from chrome://extensions and pass it here.

.PARAMETER Uninstall
  Remove the registration and installed files.

.EXAMPLE
  .\installer\setup.ps1

.EXAMPLE
  .\installer\setup.ps1 -ExtensionId abcdefghijklmnopabcdefghijklmnop
#>
[CmdletBinding()]
param(
  [string]$ExtensionId = 'neflkgjegfcbdcjpaoomhlcganegkefm',
  [switch]$Uninstall
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

$HostName = 'com.tonbiattack.fork_issue'
$ExeName = 'fork-issue-host.exe'
$ManifestName = "$HostName.json"
$RegistryPath = "HKCU:\Software\Google\Chrome\NativeMessagingHosts\$HostName"
$InstallDir = Join-Path $env:LOCALAPPDATA 'GitHubForkIssue'
$ExePath = Join-Path $InstallDir $ExeName
$ManifestPath = Join-Path $InstallDir $ManifestName
$RepoRoot = Split-Path $PSScriptRoot -Parent

function Write-Step([string]$Message) { Write-Host "==> $Message" -ForegroundColor Cyan }
function Write-Ok([string]$Message) { Write-Host "    $Message" -ForegroundColor Green }

if ($Uninstall) {
  Write-Step 'アンインストールしています'
  if (Test-Path -LiteralPath $RegistryPath) {
    Remove-Item -LiteralPath $RegistryPath -Recurse -Force
    Write-Ok "レジストリを削除しました: $RegistryPath"
  }
  if (Test-Path -LiteralPath $InstallDir) {
    Get-Process -Name 'fork-issue-host' -ErrorAction SilentlyContinue |
      Where-Object { $_.Path -eq $ExePath } |
      ForEach-Object { Stop-Process -Id $_.Id -Force }
    Start-Sleep -Milliseconds 300
    Remove-Item -LiteralPath $InstallDir -Recurse -Force
    Write-Ok "ファイルを削除しました: $InstallDir"
  }
  Write-Host 'アンインストールは完了しました。' -ForegroundColor Green
  return
}

if ($ExtensionId -notmatch '^[a-p]{32}$') {
  throw "拡張 ID が不正です: $ExtensionId（chrome://extensions で確認してください）"
}

Write-Step 'ネイティブホストを準備しています'
New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null

$built = Join-Path $RepoRoot 'bin\fork-issue-host.exe'
$source = Join-Path $RepoRoot 'native-host\cmd\host'
if ((Get-Command go -ErrorAction SilentlyContinue) -and (Test-Path -LiteralPath $source)) {
  Push-Location (Join-Path $RepoRoot 'native-host')
  try {
    go build -trimpath -ldflags '-s -w -X main.version=0.4.0' -o $built ./cmd/host
    if ($LASTEXITCODE -ne 0) { throw 'go build に失敗しました' }
  } finally {
    Pop-Location
  }
} elseif (-not (Test-Path -LiteralPath $built)) {
  throw "Go が見つからず、$built もありません。Go を入れるか bin\\fork-issue-host.exe を用意してください。"
}
Copy-Item -LiteralPath $built -Destination $ExePath -Force
Write-Ok "ホスト: $ExePath"

Write-Step 'Native Messaging マニフェストを書き込んでいます'
$manifest = [ordered]@{
  name = $HostName
  description = 'GitHub Fork & Issue native host'
  path = $ExePath
  type = 'stdio'
  allowed_origins = @("chrome-extension://$ExtensionId/")
}
$json = $manifest | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText($ManifestPath, $json, (New-Object System.Text.UTF8Encoding($false)))
Write-Ok "マニフェスト: $ManifestPath"

Write-Step 'レジストリに登録しています'
New-Item -Path $RegistryPath -Force | Out-Null
Set-Item -Path $RegistryPath -Value $ManifestPath
Write-Ok $RegistryPath

Write-Step 'ホストの起動を確認しています'
$version = & $ExePath --selftest
if ($LASTEXITCODE -ne 0) { throw 'ホストを起動できませんでした' }
Write-Ok "fork-issue-host $version"

if (-not (Get-Command git -ErrorAction SilentlyContinue)) {
  Write-Host '警告: git が見つかりません。Clone locally を使うには Git for Windows をインストールし、PATH に追加してください。' -ForegroundColor Yellow
}

Write-Host ''
Write-Host 'セットアップ完了。' -ForegroundColor Green
Write-Host "- 拡張 ID: $ExtensionId"
Write-Host '- chrome://extensions で拡張を再読み込みしてください。'
Write-Host '- アンインストール: .\installer\setup.ps1 -Uninstall'
