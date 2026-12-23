param([string]$Raw, [string]$Dst)
Add-Type -AssemblyName System.Drawing
foreach ($f in Get-ChildItem $Raw -Filter *.png) {
  $src = [System.Drawing.Image]::FromFile($f.FullName)
  $bmp = New-Object System.Drawing.Bitmap 1280, 800
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $r = New-Object System.Drawing.Rectangle 0, 0, 1280, 800
  $g.DrawImage($src, $r, $r, [System.Drawing.GraphicsUnit]::Pixel)
  $bmp.Save((Join-Path $Dst $f.Name), [System.Drawing.Imaging.ImageFormat]::Png)
  $g.Dispose(); $bmp.Dispose(); $src.Dispose()
}
