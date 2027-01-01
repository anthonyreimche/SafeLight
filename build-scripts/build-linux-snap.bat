@echo off
REM Safelight - snap (Ubuntu, and any distro with snapd).
REM Requires snapcraft + LXD inside WSL, on Ubuntu (script prints setup steps).
REM Install with: sudo snap install --dangerous ./safelight_<version>_amd64.snap
call "%~dp0_build-linux.bat" snap
