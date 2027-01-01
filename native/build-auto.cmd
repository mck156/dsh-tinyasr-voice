@echo off
setlocal
if "%~1"=="" (
  echo usage: build-auto.cmd ^<directory containing tcc.exe^> 1>&2
  exit /b 2
)
set "TC=%~1"
if not exist "%TC%\tcc.exe" (
  echo tcc.exe not found in "%TC%" 1>&2
  exit /b 2
)
if not exist "%~dp0win32-x64" mkdir "%~dp0win32-x64"
"%TC%\tcc.exe" -Wall -B "%TC%\lib" -I "%TC%\include" -I "%TC%\include\winapi" -L "%TC%\lib" -o "%~dp0win32-x64\tinyasr-worker-auto.exe" "%~dp0NativeAutoWorker.c"
exit /b %ERRORLEVEL%
