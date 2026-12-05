@echo off
rem Kopiuje zdjecia z raportu Teren ZRID do folderow dzialek (pyta o pliki w okienkach).
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0kopiuj-zdjecia-do-dzialek.ps1" %*
pause
