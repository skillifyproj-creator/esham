param(
    # Public website address, e.g. https://esham-web.onrender.com
    [Parameter(Mandatory = $true)][string]$SiteUrl,
    # Include the .NET runtime (use when the host has no .NET 9 runtime installed).
    [switch]$SelfContained
)
# Builds the API for MonsterASP and writes appsettings.Production.secrets.json into the publish folder
# from this machine's User Secrets, with public URLs switched to the website address.
# The secrets file and publish folder are git-ignored; upload the zip contents to the site's wwwroot.

$ErrorActionPreference = 'Stop'
$root = Resolve-Path (Join-Path $PSScriptRoot '../..')
$project = Join-Path $root 'backend/esham.PL/esham.PL.csproj'
$publish = Join-Path $root 'backend/publish'
$zip = Join-Path $root 'backend/esham-api.zip'

$site = ([Uri]$SiteUrl.TrimEnd('/'))
if ($site.Scheme -ne 'https' -or $site.AbsolutePath -ne '/') { throw 'SiteUrl must be an https origin such as https://esham-web.onrender.com' }
$origin = $site.GetLeftPart([UriPartial]::Authority)

$secretsPath = Join-Path $env:APPDATA 'Microsoft\UserSecrets\a664d104-d79c-4946-b86e-44581734e3b3\secrets.json'
if (-not (Test-Path $secretsPath)) { throw 'No User Secrets found. Run Set-DevelopmentConnection.ps1 and Set-AccountIntegrations.ps1 first.' }
$settings = [ordered]@{}
(Get-Content $secretsPath -Raw | ConvertFrom-Json).PSObject.Properties | ForEach-Object { $settings[$_.Name] = $_.Value }
if (-not $settings['ConnectionStrings:DefaultConnection']) { throw 'The database connection is missing from User Secrets.' }

# Production overrides: public addresses and server-side storage.
$settings['Frontend:PublicOrigin'] = $origin
$settings['Hosting:ProxyPathBase'] = '/backend'
$settings.Remove('Hosting:PublicBaseUrl')
$settings.Remove('Cors:AllowedOrigins:0')
$settings.Remove('Email:FrontendBaseUrl')
$settings['Media:StorageRoot'] = 'App_Data/media'
$settings['DataProtection:KeysPath'] = 'App_Data/keys'
$settings['SeedData:Enabled'] = 'false'
$settings['SeedData:DemoCourses'] = 'false'

if (Test-Path $publish) { Remove-Item $publish -Recurse -Force }
$args = @('publish', $project, '-c', 'Release', '-o', $publish)
if ($SelfContained) { $args += @('-r', 'win-x64', '--self-contained', 'true') }
& dotnet @args
if ($LASTEXITCODE -ne 0) { throw 'dotnet publish failed.' }

$secretsOut = Join-Path $publish 'appsettings.Production.secrets.json'
[IO.File]::WriteAllText($secretsOut, ($settings | ConvertTo-Json -Depth 5), [Text.UTF8Encoding]::new($false))
New-Item -ItemType Directory -Force (Join-Path $publish 'App_Data') | Out-Null

if (Test-Path $zip) { Remove-Item $zip -Force }
Compress-Archive -Path (Join-Path $publish '*') -DestinationPath $zip
Write-Output ''
Write-Output "Published to: $publish"
Write-Output "Zip ready:    $zip"
Write-Output 'Upload the zip contents to the MonsterASP site (wwwroot) and restart the site.'
Write-Output 'The zip contains private settings: do not share it or commit it.'
