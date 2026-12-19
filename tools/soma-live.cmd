@echo off
cd /d "%~dp0.."
node tools/soma-live.mjs %*
if errorlevel 1 pause
