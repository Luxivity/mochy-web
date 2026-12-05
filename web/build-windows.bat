@echo off
rem Builds mochy-web.exe (one file, the web player is baked in). Needs Rust and the Visual Studio C++ Build Tools, see README.md.
cd /d "%~dp0"
cargo build --release || goto :fail
copy /y target\release\mochy-web.exe ..\Mochy.exe >nul
echo.
echo Done: Mochy.exe is in the folder above this one. Double-click it to open the player.
pause
exit /b 0
:fail
echo Build failed, see the messages above.
pause
exit /b 1
