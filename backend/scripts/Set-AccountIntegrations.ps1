param(
    [switch]$SkipGoogle,
    [switch]$SkipEmail
)
# Stores Google sign-in and SMTP email settings in .NET User Secrets for esham.PL.
# Secrets are read with hidden input and sent to `dotnet user-secrets` through stdin,
# never as command arguments, never printed, and never written to the repository.
# Press Enter on an optional prompt to keep the default shown in brackets.

$ErrorActionPreference = 'Stop'
$projectPath = Join-Path $PSScriptRoot '../esham.PL/esham.PL.csproj'
$envLocal = Join-Path $PSScriptRoot '../../frontend/.env.local'

function Read-Plain([string]$prompt, [string]$default = '') {
    $suffix = if ($default) { " [$default]" } else { '' }
    $value = Read-Host "$prompt$suffix"
    if ([string]::IsNullOrWhiteSpace($value)) { return $default }
    return $value.Trim()
}
function Read-Secret([string]$prompt) {
    $secure = Read-Host $prompt -AsSecureString
    $ptr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr).Trim() }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr) }
}

$settings = @{}
$googleConfigured = $false

if (-not $SkipGoogle) {
    Write-Output ''
    Write-Output '== Google sign-in =='
    Write-Output 'Google Cloud Console > APIs & Services > Credentials > OAuth client ID (Web application).'
    Write-Output 'Authorized redirect URI: http://localhost:5206/signin-google'
    $clientId = Read-Plain 'Google Client ID (leave empty to skip Google)'
    if ($clientId) {
        $clientSecret = Read-Secret 'Google Client Secret (hidden)'
        if ([string]::IsNullOrWhiteSpace($clientSecret)) { throw 'Google Client Secret is required when a Client ID is given.' }
        $settings['Authentication:Google:ClientId'] = $clientId
        $settings['Authentication:Google:ClientSecret'] = $clientSecret
        $googleConfigured = $true
    }
}

if (-not $SkipEmail) {
    Write-Output ''
    Write-Output '== Password reset email (SMTP) =='
    Write-Output 'Gmail: smtp.gmail.com, port 587, your Gmail address, and a 16-character App Password.'
    $smtpHost = Read-Plain 'SMTP host (leave empty to skip email)' 'smtp.gmail.com'
    $username = Read-Plain 'SMTP username / email address (leave empty to skip email)'
    if ($smtpHost -and $username) {
        $password = Read-Secret 'SMTP password or App Password (hidden)'
        if ([string]::IsNullOrWhiteSpace($password)) { throw 'An SMTP password is required.' }
        $settings['Email:SmtpHost'] = $smtpHost
        $settings['Email:SmtpPort'] = Read-Plain 'SMTP port' '587'
        $settings['Email:EnableSsl'] = 'true'
        $settings['Email:Username'] = $username
        $settings['Email:Password'] = ($password -replace '\s', '')
        $settings['Email:FromAddress'] = Read-Plain 'Sender address' $username
        $settings['Email:FrontendBaseUrl'] = Read-Plain 'Website address used in the reset link' 'http://localhost:5174'
    }
}

if ($settings.Count -eq 0) { Write-Output 'Nothing to save.'; return }

$previousOutputEncoding = $OutputEncoding
try {
    $OutputEncoding = [Text.UTF8Encoding]::new($false)
    $settings | ConvertTo-Json -Compress | dotnet user-secrets set --project $projectPath 2>&1 | Out-Null
    if ($LASTEXITCODE -ne 0) { throw 'Could not save User Secrets. Check the .NET SDK installation.' }
}
finally { $OutputEncoding = $previousOutputEncoding; $settings.Clear() }

if ($googleConfigured -and (Test-Path $envLocal)) {
    # @() keeps a one-line file as an array; otherwise `+` would concatenate the two strings into one line.
    $lines = @(Get-Content $envLocal | Where-Object { $_ -notmatch '^\s*VITE_GOOGLE_AUTH_ENABLED\s*=' })
    # No BOM: Vite would otherwise read the first key as "﻿VITE_API_BASE_URL" and ignore it.
    $lines = @($lines | ForEach-Object { $_.TrimStart([char]0xFEFF) })
    [IO.File]::WriteAllLines((Resolve-Path $envLocal).Path, [string[]]($lines + 'VITE_GOOGLE_AUTH_ENABLED=true'), [Text.UTF8Encoding]::new($false))
}

Write-Output ''
Write-Output 'Saved in User Secrets. Restart the backend (and the website if Google was configured).'
