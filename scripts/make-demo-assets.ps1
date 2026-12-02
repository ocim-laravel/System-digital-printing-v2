Add-Type -AssemblyName System.Drawing

$uploadDir = Join-Path $PSScriptRoot '..\uploads'
$uploadDir = [System.IO.Path]::GetFullPath($uploadDir)
New-Item -ItemType Directory -Force $uploadDir | Out-Null

function New-Canvas($w, $h, $c1, $c2) {
  $bmp = New-Object System.Drawing.Bitmap($w, $h)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
  $rect = New-Object System.Drawing.Rectangle(0, 0, $w, $h)
  $brush = New-Object System.Drawing.Drawing2D.LinearGradientBrush($rect, [System.Drawing.ColorTranslator]::FromHtml($c1), [System.Drawing.ColorTranslator]::FromHtml($c2), 35)
  $g.FillRectangle($brush, $rect)
  $brush.Dispose()
  return @($bmp, $g)
}

function Add-Text($g, $text, $fontName, $size, $color, $x, $y, $w = 2000, $style = 'Regular') {
  $styleEnum = [System.Drawing.FontStyle]::$style
  $font = New-Object System.Drawing.Font($fontName, $size, $styleEnum, [System.Drawing.GraphicsUnit]::Pixel)
  $brush = New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml($color))
  $g.DrawString($text, $font, $brush, [single]$x, [single]$y, (New-Object System.Drawing.StringFormat))
  $font.Dispose(); $brush.Dispose()
}

function Save-Png($bmp, $name) {
  $path = Join-Path $uploadDir $name
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  Write-Host "created $path"
}

function Save-Tif($bmp, $name) {
  $path = Join-Path $uploadDir $name
  $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Tiff)
  Write-Host "created $path"
}

# Preview 1 - Spanduk dies natalis
$c = New-Canvas 1000 500 '#0b1f3a' '#123d6b'
$bmp = $c[0]; $g = $c[1]
$g.FillEllipse((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(38, 94, 234, 212))), 690, -150, 520, 520)
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(220, 245, 158, 11))), 70, 92, 8, 300)
Add-Text $g 'UNIVERSITAS NUSANTARA' 'Segoe UI' 20 '#5eead4' 100 80
Add-Text $g 'DIES NATALIS' 'Segoe UI' 58 '#ffffff' 96 120 'Bold'
Add-Text $g 'KE-25' 'Segoe UI' 130 '#fbbf24' 90 185 'Bold'
Add-Text $g 'Berkarya, Berinovasi, Berdampak' 'Segoe UI' 26 '#dbeafe' 100 340
Add-Text $g 'SABTU, 12 DESEMBER 2026  •  AUDITORIUM UTAMA' 'Segoe UI' 17 '#93c5fd' 100 402
Add-Text $g 'reffo digital printing' 'Segoe UI' 13 '#94a3b8' 780 452
Save-Png $bmp 'demo-preview-1.png'
$bmp.Dispose(); $g.Dispose()

# Preview 2 - Backdrop
$c = New-Canvas 1000 620 '#f8fafc' '#e2e8f0'
$bmp = $c[0]; $g = $c[1]
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#0f172a'))), 0, 0, 1000, 150)
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#14b8a6'))), 0, 150, 1000, 12)
Add-Text $g 'NUSANTARA' 'Segoe UI' 30 '#5eead4' 60 42 'Bold'
Add-Text $g 'DIES NATALIS 25' 'Segoe UI' 22 '#cbd5e1' 60 88
Add-Text $g '25' 'Segoe UI' 210 '#0f172a' 70 220 'Bold'
Add-Text $g 'TAHUN' 'Segoe UI' 48 '#0f766e' 390 300 'Bold'
Add-Text $g 'BERKARYA UNTUK NEGERI' 'Segoe UI' 36 '#334155' 392 370 'Bold'
$g.DrawLine((New-Object System.Drawing.Pen([System.Drawing.ColorTranslator]::FromHtml('#f59e0b'), 6)), 392, 430, 760, 430)
Add-Text $g '12 DESEMBER 2026' 'Segoe UI' 24 '#475569' 392 455
Add-Text $g 'Auditorium Utama  •  Universitas Nusantara' 'Segoe UI' 18 '#64748b' 392 500
Add-Text $g 'reffo digital printing' 'Segoe UI' 13 '#94a3b8' 760 572
Save-Png $bmp 'demo-preview-2.png'
$bmp.Dispose(); $g.Dispose()

# Preview 3 - Promo
$c = New-Canvas 1000 500 '#7f1d1d' '#dc2626'
$bmp = $c[0]; $g = $c[1]
$g.FillEllipse((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(55, 251, 191, 36))), 650, -120, 480, 480)
$g.FillEllipse((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(35, 255, 255, 255))), 760, 250, 300, 300)
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#fbbf24'))), 60, 70, 260, 46)
Add-Text $g 'PROMO AKHIR TAHUN' 'Segoe UI' 20 '#7f1d1d' 78 78 'Bold'
Add-Text $g 'MAKAN ENAK' 'Segoe UI' 64 '#ffffff' 56 135 'Bold'
Add-Text $g 'HARGA SPESIAL' 'Segoe UI' 64 '#fde68a' 56 205 'Bold'
Add-Text $g 'Diskon hingga 30% untuk menu favorit' 'Segoe UI' 24 '#fee2e2' 60 300
Add-Text $g 'Berlaku 1 - 31 Desember 2026' 'Segoe UI' 18 '#fecaca' 60 342
Add-Text $g 'SELERA NUSANTARA' 'Segoe UI' 22 '#ffffff' 60 420 'Bold'
Add-Text $g 'Jl. Semeru No. 8, Malang  •  0812-3456-7894' 'Segoe UI' 15 '#fecaca' 400 424
Save-Png $bmp 'demo-preview-3.png'
$bmp.Dispose(); $g.Dispose()

# Packing proof
$c = New-Canvas 900 650 '#e7e5e4' '#d6d3d1'
$bmp = $c[0]; $g = $c[1]
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#a16207'))), 130, 300, 300, 220)
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#ca8a04'))), 150, 260, 260, 70)
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#fef3c7'))), 150, 330, 260, 20)
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#b45309'))), 470, 340, 280, 180)
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#fde68a'))), 500, 375, 220, 22)
$g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml('#fde68a'))), 500, 412, 160, 18)
$g.FillEllipse((New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(40, 0, 0, 0))), 120, 520, 660, 60)
Add-Text $g 'BUKTI PACKING' 'Segoe UI' 34 '#292524' 60 60 'Bold'
Add-Text $g 'Reffo Digital Printing  •  QC Lulus' 'Segoe UI' 20 '#57534e' 60 110
Add-Text $g 'PACKED & READY' 'Segoe UI' 18 '#ffffff' 520 372 'Bold'
Add-Text $g '12/01/2026' 'Segoe UI' 16 '#ffffff' 520 410
Save-Png $bmp 'demo-packing.png'
$bmp.Dispose(); $g.Dispose()

# TIFF print files
$tifs = @(
  @('demo-cetak-resto.tif', 'BANNER PROMO MENU', 'SELERA NUSANTARA', '#7f1d1d', '#f59e0b'),
  @('demo-cetak-berkah.tif', 'SPANDUK PROMO AKHIR TAHUN', 'TOKO BERKAH JAYA', '#0c4a6e', '#22d3ee'),
  @('demo-cetak-lari.tif', 'SPANDUK FUN RUN 2026', 'KOMUNITAS LARI SEHAT', '#14532d', '#84cc16'),
  @('demo-cetak-maju.tif', 'ROLL UP COMPANY PROFILE', 'PT MAJU BERSAMA', '#1e1b4b', '#818cf8'),
  @('demo-cetak-kreatif.tif', 'KARTU NAMA KREATIF MEDIA', 'CV KREATIF MEDIA', '#3f3f46', '#f97316')
)
foreach ($t in $tifs) {
  $c = New-Canvas 1600 800 $t[3] $t[3]
  $bmp = $c[0]; $g = $c[1]
  $g.FillRectangle((New-Object System.Drawing.SolidBrush([System.Drawing.ColorTranslator]::FromHtml($t[4]))), 0, 0, 1600, 18)
  Add-Text $g 'FILE CETAK — READY FOR PRODUCTION' 'Segoe UI' 24 '#e2e8f0' 100 90
  Add-Text $g $t[1] 'Segoe UI' 84 '#ffffff' 96 230 'Bold'
  Add-Text $g $t[2] 'Segoe UI' 40 $t[4] 100 370 'Bold'
  Add-Text $g 'CMYK  •  300 DPI  •  BLEED 3mm  •  REFFO DIGITAL PRINTING' 'Segoe UI' 22 '#94a3b8' 100 620
  Add-Text $g 'DEMO FILE — ganti dengan file desain asli dari desainer' 'Segoe UI' 18 '#64748b' 100 690
  Save-Tif $bmp $t[0]
  $bmp.Dispose(); $g.Dispose()
}
