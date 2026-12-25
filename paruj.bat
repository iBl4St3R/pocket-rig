@echo off
chcp 65001 >nul
title Pocket Rig
cd /d "%~dp0server"
node src\index.js --pair
pause
