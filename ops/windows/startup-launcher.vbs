' TEMPLATE peluncur autostart (Startup Windows).
' Ganti __PROJECT_DIR__ dengan path absolut folder proyek, lalu simpan sebagai
'   %APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\XAMPP Autostart.vbs
' Cara cepat (PowerShell):
'   $dest = Join-Path ([Environment]::GetFolderPath('Startup')) 'XAMPP Autostart.vbs'
'   (Get-Content ops\windows\startup-launcher.vbs -Raw).Replace('__PROJECT_DIR__', (Get-Location).Path) | Set-Content $dest
Set fso = CreateObject("Scripting.FileSystemObject")
target = "__PROJECT_DIR__\ops\xampp\start-xampp-hidden.vbs"
If fso.FileExists(target) Then
  CreateObject("WScript.Shell").Run "wscript.exe """ & target & """", 0, False
End If
