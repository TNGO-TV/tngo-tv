param(
  [string]$ProjectRoot = (Split-Path -Parent $PSScriptRoot)
)

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

function New-WhiteTransparentLockup {
  param(
    [Parameter(Mandatory = $true)][string]$SourcePath,
    [Parameter(Mandatory = $true)][string]$OutputPath,
    [Parameter(Mandatory = $true)][ValidateSet("alpha", "luminance")][string]$MaskMode,
    [int]$Padding = 24
  )

  $sourceBitmap = [System.Drawing.Bitmap]::FromFile($SourcePath)
  try {
    $workingBitmap = New-Object System.Drawing.Bitmap(
      $sourceBitmap.Width,
      $sourceBitmap.Height,
      [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
    )
    try {
      $minX = $sourceBitmap.Width
      $minY = $sourceBitmap.Height
      $maxX = -1
      $maxY = -1

      for ($y = 0; $y -lt $sourceBitmap.Height; $y += 1) {
        for ($x = 0; $x -lt $sourceBitmap.Width; $x += 1) {
          $pixel = $sourceBitmap.GetPixel($x, $y)
          $alpha = if ($MaskMode -eq "alpha") {
            $pixel.A
          } else {
            [Math]::Max($pixel.R, [Math]::Max($pixel.G, $pixel.B))
          }

          if ($alpha -gt 3) {
            $workingBitmap.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($alpha, 255, 255, 255))
            $minX = [Math]::Min($minX, $x)
            $minY = [Math]::Min($minY, $y)
            $maxX = [Math]::Max($maxX, $x)
            $maxY = [Math]::Max($maxY, $y)
          }
        }
      }

      if ($maxX -lt $minX -or $maxY -lt $minY) {
        throw "No visible logo pixels found in $SourcePath"
      }

      $contentWidth = $maxX - $minX + 1
      $contentHeight = $maxY - $minY + 1
      $outputBitmap = New-Object System.Drawing.Bitmap(
        ($contentWidth + 2 * $Padding),
        ($contentHeight + 2 * $Padding),
        [System.Drawing.Imaging.PixelFormat]::Format32bppArgb
      )
      try {
        $graphics = [System.Drawing.Graphics]::FromImage($outputBitmap)
        try {
          $graphics.Clear([System.Drawing.Color]::Transparent)
          $destination = New-Object System.Drawing.Rectangle($Padding, $Padding, $contentWidth, $contentHeight)
          $source = New-Object System.Drawing.Rectangle($minX, $minY, $contentWidth, $contentHeight)
          $graphics.DrawImage($workingBitmap, $destination, $source, [System.Drawing.GraphicsUnit]::Pixel)
        } finally {
          $graphics.Dispose()
        }

        $outputDirectory = Split-Path -Parent $OutputPath
        [System.IO.Directory]::CreateDirectory($outputDirectory) | Out-Null
        $outputBitmap.Save($OutputPath, [System.Drawing.Imaging.ImageFormat]::Png)
      } finally {
        $outputBitmap.Dispose()
      }
    } finally {
      $workingBitmap.Dispose()
    }
  } finally {
    $sourceBitmap.Dispose()
  }
}

$publicRoot = Join-Path $ProjectRoot "public"

New-WhiteTransparentLockup `
  -SourcePath (Join-Path $publicRoot "brands/pof/pof-horizontal-black.png") `
  -OutputPath (Join-Path $publicRoot "brands/pof/pof-horizontal-white.png") `
  -MaskMode "alpha"

New-WhiteTransparentLockup `
  -SourcePath (Join-Path $publicRoot "brands/archon/archon-black-back-v4.png") `
  -OutputPath (Join-Path $publicRoot "brands/archon/archon-wordmark-white-transparent.png") `
  -MaskMode "luminance" `
  -Padding 36

New-WhiteTransparentLockup `
  -SourcePath (Join-Path $publicRoot "brands/grayboe/grayboe-wordmark-black.png") `
  -OutputPath (Join-Path $publicRoot "brands/grayboe/grayboe-wordmark-white.png") `
  -MaskMode "alpha"
