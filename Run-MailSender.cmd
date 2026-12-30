@echo off
cd /d "%~dp0"
if exist "dist\MailSender-win-x64\MailSender.exe" (
  start "" "dist\MailSender-win-x64\MailSender.exe"
) else (
  echo MailSender.exe was not found in dist\MailSender-win-x64.
  echo Build it with: dotnet publish src\MailSender.Desktop\MailSender.Desktop.csproj -c Release -r win-x64 --self-contained true -o dist\MailSender-win-x64
  pause
)
