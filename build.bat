@echo off
setlocal EnableExtensions
title SpendScope - APK builder
set "ROOT=%~dp0"
set "WORK=%SystemDrive%\SpendScope-build"
set "TOOLS=%WORK%\tools"
set "SRC=%WORK%\src"
set "SDK=%TOOLS%\android-sdk"
set "NDK_VER=27.2.12479018"
set "JAVA_HOME=%TOOLS%\jdk"
set "RUSTUP_HOME=%TOOLS%\rustup"
set "CARGO_HOME=%TOOLS%\cargo"
set "ANDROID_HOME=%SDK%"
set "ANDROID_SDK_ROOT=%SDK%"
set "NDK_HOME=%SDK%\ndk\%NDK_VER%"
set "PATH=%JAVA_HOME%\bin;%CARGO_HOME%\bin;%SDK%\platform-tools;%PATH%"

net session >nul 2>&1
if %errorlevel% neq 0 goto :elevate

cls
echo ============================================================
echo   SpendScope - standalone Android APK builder
echo ============================================================
echo.
echo  Builds the app in this folder. It downloads and installs every
echo  tool it needs (nothing else on your PC is touched) into:
echo      %WORK%
echo.
echo   - JDK 17, Android SDK + NDK, Rust, Tauri CLI
echo   (needs Visual Studio C++ Build Tools, which you already have)
echo.
echo  First run: about 8-10 GB of disk, 30-60 minutes, internet needed.
echo  Next runs: a few minutes. Nothing else is installed on your PC.
echo  Starting automatically. Do not close this window.
echo.

if not exist "%TOOLS%" mkdir "%TOOLS%"
if not exist "%SRC%" mkdir "%SRC%"

rem ---------------- 1. JDK ----------------
echo.
echo [1/6] JDK 17...
if exist "%JAVA_HOME%\bin\java.exe" goto :jdk_ok
call :download "https://api.adoptium.net/v3/binary/latest/17/ga/windows/x64/jdk/hotspot/normal/eclipse" "%TOOLS%\jdk.zip"
if errorlevel 1 goto :fail
if exist "%TOOLS%\jdk-tmp" rmdir /s /q "%TOOLS%\jdk-tmp"
mkdir "%TOOLS%\jdk-tmp"
tar -xf "%TOOLS%\jdk.zip" -C "%TOOLS%\jdk-tmp"
if errorlevel 1 goto :fail
for /d %%D in ("%TOOLS%\jdk-tmp\*") do move "%%D" "%JAVA_HOME%" >nul
rmdir /s /q "%TOOLS%\jdk-tmp"
del "%TOOLS%\jdk.zip"
:jdk_ok

rem ---------------- 2. Android SDK + NDK ----------------
echo.
echo [2/6] Android SDK + NDK...
if exist "%SDK%\ndk\%NDK_VER%\source.properties" goto :sdk_ok
if exist "%SDK%\cmdline-tools\latest\bin\sdkmanager.bat" goto :sdk_have_cmd
call :download "https://dl.google.com/android/repository/commandlinetools-win-11076708_latest.zip" "%TOOLS%\cmdtools.zip"
if errorlevel 1 goto :fail
if exist "%TOOLS%\cmd-tmp" rmdir /s /q "%TOOLS%\cmd-tmp"
mkdir "%TOOLS%\cmd-tmp"
tar -xf "%TOOLS%\cmdtools.zip" -C "%TOOLS%\cmd-tmp"
if errorlevel 1 goto :fail
if not exist "%SDK%\cmdline-tools" mkdir "%SDK%\cmdline-tools"
move "%TOOLS%\cmd-tmp\cmdline-tools" "%SDK%\cmdline-tools\latest" >nul
rmdir /s /q "%TOOLS%\cmd-tmp"
del "%TOOLS%\cmdtools.zip"
:sdk_have_cmd
set "SDKM=%SDK%\cmdline-tools\latest\bin\sdkmanager.bat"
(for /l %%i in (1,1,40) do @echo y) | "%SDKM%" --sdk_root="%SDK%" --licenses >nul
call "%SDKM%" --sdk_root="%SDK%" "platform-tools" "platforms;android-34" "build-tools;34.0.0" "ndk;%NDK_VER%"
if errorlevel 1 goto :fail
:sdk_ok

rem ---------------- 3. Rust ----------------
echo.
echo [3/6] Rust...
if exist "%CARGO_HOME%\bin\cargo.exe" goto :rust_ok
call :download "https://win.rustup.rs/x86_64" "%TOOLS%\rustup-init.exe"
if errorlevel 1 goto :fail
"%TOOLS%\rustup-init.exe" -y --profile minimal --default-toolchain stable --default-host x86_64-pc-windows-msvc --no-modify-path
if errorlevel 1 goto :fail
:rust_ok
call rustup target add aarch64-linux-android
if errorlevel 1 goto :fail

rem ---------------- 4. Tauri CLI ----------------
echo.
echo [4/6] Tauri CLI (compiles from source the first time, ~10 min)...
if exist "%CARGO_HOME%\bin\cargo-tauri.exe" goto :tauri_ok
cargo install tauri-cli --version ">=2.0.0,<3.0.0" --locked
if errorlevel 1 goto :fail
:tauri_ok

rem ---------------- 5. Copy this project next to the tools (short path, outside OneDrive) ----------------
echo.
echo [5/6] Copying project...
if exist "%ROOT%src-tauri\tauri.conf.json" goto :src_ok
echo Put build.bat inside the SpendScope project folder, next to the src-tauri folder.
goto :fail
:src_ok
robocopy "%ROOT%." "%SRC%\spendscope" /E /XD target gen .git /XF build.bat *.zip /NFL /NDL /NJH /NJS /NP >nul
if errorlevel 8 goto :fail

rem ---------------- 6. Build ----------------
echo.
echo [6/6] Building the APK (first build downloads Gradle, ~10-20 min)...
cd /d "%SRC%\spendscope"
if errorlevel 1 goto :fail
call cargo tauri icon app-icon.png
if errorlevel 1 goto :fail
if not exist "src-tauri\gen\android" call cargo tauri android init --ci
if errorlevel 1 goto :fail
powershell -NoProfile -ExecutionPolicy Bypass -File "%SRC%\spendscope\scripts\fix_gradle.ps1" -Tools "%TOOLS%" -Android "%SRC%\spendscope\src-tauri\gen\android"
if errorlevel 1 goto :fail
call cargo tauri android build --apk --debug --target aarch64 --ci
if errorlevel 1 goto :fail

set "APK="
for /r "src-tauri\gen\android" %%F in (*.apk) do set "APK=%%F"
if not defined APK goto :fail
copy /y "%APK%" "%ROOT%SpendScope.apk" >nul
echo.
echo ============================================================
echo   DONE!  Your APK:  %ROOT%SpendScope.apk
echo ============================================================
echo  Copy it to your phone and open it (allow "install unknown apps").
echo  Then open Settings in the app and paste your Gemini API key.
echo.
explorer /select,"%ROOT%SpendScope.apk"
pause
exit /b 0

:download
curl.exe -L --fail --retry 3 --retry-delay 3 -o "%~2" "%~1"
exit /b %errorlevel%

:elevate
echo Administrator rights are needed (installs build tools, allows symlinks). Approve the prompt...
powershell -NoProfile -Command "Unblock-File -LiteralPath '%~f0'" >nul 2>&1
powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
exit /b

:fail
echo.
echo ============================================================
echo   BUILD FAILED. Scroll up for the first error message.
echo   Re-running this file resumes where it stopped.
echo ============================================================
pause
exit /b 1
