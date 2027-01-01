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
"%TC%\tcc.exe" -Wall -B "%TC%\lib" -I "%TC%\include" -I "%TC%\include\winapi" -L "%TC%\lib" -o "%~dp0tinyasr-native-auto.exe" "%~dp0NativeAutoWorker.c"
exit /b %ERRORLEVEL%
