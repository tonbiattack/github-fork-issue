#Requires -Version 5.1
<#
.SYNOPSIS
  Renders the Chrome Web Store images from the HTML sources.
.DESCRIPTION
  Uses headless Chrome to produce exact-size PNGs:
    screenshot-2-1280x800.png
    screenshot-3-1280x800.png
    small-promo-440x280.png
    marquee-1400x560.png
  screenshot-1 is the existing hero image in docs/.
#>
[CmdletBinding()]
param(
  [string]$Chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
)

$ErrorActionPreference = 'Stop'
Set-StrictMode -Version Latest

if (-not (Test-Path -LiteralPath $Chrome)) {
  throw "Chrome が見つかりません: $Chrome（-Chrome でパスを指定してください）"
}

$root = Split-Path $PSScriptRoot -Parent
$outDir = Join-Path $root 'docs\store'
$srcDir = Join-Path $outDir 'src'
New-Item -ItemType Directory -Path $outDir -Force | Out-Null

$pages = @(
  @{ Src = 'screenshot-2.html'; Out = 'screenshot-2-1280x800.png'; Width = 1280; Height = 800 },
  @{ Src = 'screenshot-3.html'; Out = 'screenshot-3-1280x800.png'; Width = 1280; Height = 800 },
  @{ Src = 'small-promo.html';   Out = 'small-promo-440x280.png';   Width = 440;  Height = 280 },
  @{ Src = 'marquee.html';       Out = 'marquee-1400x560.png';      Width = 1400; Height = 560 }
)

foreach ($page in $pages) {
  $src = Join-Path $srcDir $page.Src
  if (-not (Test-Path -LiteralPath $src)) { throw "HTML が見つかりません: $src" }
  $out = Join-Path $outDir $page.Out
  $uri = ([System.Uri]$src).AbsoluteUri
  Write-Host "==> $($page.Out) ($($page.Width)x$($page.Height))" -ForegroundColor Cyan
  $profile = Join-Path ([IO.Path]::GetTempPath()) ("fork-issue-shot-" + [guid]::NewGuid().ToString("N"))
  try {
    # A private profile avoids attaching to a running Chrome, which would skip
    # the screenshot. Chrome writes registry warnings to stderr, so keep those
    # from becoming terminating errors.
    $previous = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    & $Chrome `
      --headless=new `
      --disable-gpu `
      --hide-scrollbars `
      --no-first-run `
      "--user-data-dir=$profile" `
      --force-device-scale-factor=1 `
      "--window-size=$($page.Width),$($page.Height)" `
      "--screenshot=$out" `
      --virtual-time-budget=1500 `
      $uri 2>$null | Out-Null
    $code = $LASTEXITCODE
    $ErrorActionPreference = $previous
    if ($code -ne 0 -or -not (Test-Path -LiteralPath $out)) {
      throw "スクリーンショットの生成に失敗しました: $($page.Out)"
    }
  } finally {
    if (Test-Path -LiteralPath $profile) {
      Remove-Item -LiteralPath $profile -Recurse -Force -ErrorAction SilentlyContinue
    }
  }
}

$hero = Join-Path $root 'docs\screenshot-1280x800.png'
$heroOut = Join-Path $outDir 'screenshot-1-1280x800.png'
if (Test-Path -LiteralPath $hero) {
  Copy-Item -LiteralPath $hero -Destination $heroOut -Force
  Write-Host "==> screenshot-1-1280x800.png (copied)" -ForegroundColor Cyan
}

Write-Host '完了しました。' -ForegroundColor Green
