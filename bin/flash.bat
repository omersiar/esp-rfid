@ECHO OFF
cls

REM Requires esptool for ESP32:  pip install esptool
REM The *-full.bin images contain bootloader + partition table + firmware and are written at 0x0.

echo - [1] Flash Generic Firmware (full image, for a blank ESP32)
echo - [2] Erase the whole flash of the ESP32
echo - [3] Flash Generic DEBUG Firmware (full image)
echo - [4] Flash Generic Firmware (app only, board already runs esp-rfid)

set /p opt=Please choose an option eg. 1: 

2>NUL CALL :%opt%
IF ERRORLEVEL 1 CALL :DEFAULT_CASE

:1
  set /p com=Enter which COM Port your ESP32 is connected eg. COM1 COM2 COM7: 
  python -m esptool --chip esp32 --port %com% --baud 921600 write_flash 0x0 generic-full.bin
  GOTO EXIT_CASE   
:2
  set /p com=Enter which COM Port your ESP32 is connected eg. COM1 COM2 COM7: 
  python -m esptool --chip esp32 --port %com% erase_flash
  GOTO EXIT_CASE
:3
  set /p com=Enter which COM Port your ESP32 is connected eg. COM1 COM2 COM7: 
  python -m esptool --chip esp32 --port %com% --baud 921600 write_flash 0x0 debug-full.bin
  GOTO EXIT_CASE
:4
  set /p com=Enter which COM Port your ESP32 is connected eg. COM1 COM2 COM7: 
  python -m esptool --chip esp32 --port %com% --baud 921600 write_flash 0x10000 generic.bin
  GOTO EXIT_CASE
:DEFAULT_CASE
  ECHO Unknown option "%opt%"
  GOTO END_CASE
:END_CASE
  VER > NUL # reset ERRORLEVEL
  GOTO :EOF # return from CALL
:EXIT_CASE
  exit
