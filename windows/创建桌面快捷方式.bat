@echo off
chcp 65001 >nul
set "DIR=%~dp0"
set "EXE=%DIR%EriiPet.exe"
set "ICO=%DIR%icon.ico"

if not exist "%EXE%" (
  echo 未找到 EriiPet.exe，请先将压缩包完整解压后再双击本脚本。
  pause
  exit /b 1
)

powershell -NoProfile -ExecutionPolicy Bypass -Command ^
  "$ws = New-Object -ComObject WScript.Shell; " ^
  "$desk = [Environment]::GetFolderPath('Desktop'); " ^
  "$s1 = $ws.CreateShortcut((Join-Path $desk '上杉绘梨衣桌宠.lnk')); " ^
  "$s1.TargetPath = '%EXE%'; $s1.WorkingDirectory = '%DIR%'; $s1.IconLocation = '%ICO%'; $s1.Save(); " ^
  "$start = Join-Path ([Environment]::GetFolderPath('Programs')) '上杉绘梨衣桌宠.lnk'; " ^
  "$s2 = $ws.CreateShortcut($start); " ^
  "$s2.TargetPath = '%EXE%'; $s2.WorkingDirectory = '%DIR%'; $s2.IconLocation = '%ICO%'; $s2.Save();"

echo.
echo 已成功在【桌面】和【开始菜单】创建「上杉绘梨衣桌宠」快捷方式！
echo 以后直接双击桌面图标就能打开绘梨衣；如需开机自启，右键绘梨衣 -^> 设置 -^> 通用 -^> 打开「开机自动启动」即可。
echo.
pause
