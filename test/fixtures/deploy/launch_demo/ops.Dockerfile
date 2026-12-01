FROM mcr.microsoft.com/windows/servercore
SHELL ["powershell", "-Command"]
RUN Write-Host hi
CMD ["cmd", "/S", "/C", "echo x y"]
