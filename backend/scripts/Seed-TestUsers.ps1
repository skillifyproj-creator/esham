param(
    [string]$ApiBase = 'http://localhost:5206',
    [string]$Origin = 'http://localhost:5174',
    [string]$EmailDomain = 'mailinator.com',
    [string]$OutputFile = 'C:\private\esham-test-accounts.csv',
    [int]$Limit = 1000
)
# Creates fictional test accounts through the real public API (register + onboarding),
# so every account passes the same validation as a real user: unique email, persona roles,
# categories and the one-time 20-point welcome wallet. Re-running skips existing emails.
# Generated passwords are written only to $OutputFile (outside the repository), never printed.
# Mailinator inboxes are public: open https://www.mailinator.com/v4/public/inboxes.jsp?to=<name>
# to read emails (e.g. password reset) sent to these fictional accounts.

$ErrorActionPreference = 'Stop'

$people = @(
    @{ ar = 'لينا حداد';      en = 'Lina Haddad';      user = 'lina_haddad';    role = 'learner'    },
    @{ ar = 'عمر الخطيب';     en = 'Omar Alkhatib';    user = 'omar_khatib';    role = 'learner'    },
    @{ ar = 'سارة منصور';     en = 'Sara Mansour';     user = 'sara_mansour';   role = 'learner'    },
    @{ ar = 'يوسف عودة';      en = 'Yousef Odeh';      user = 'yousef_odeh';    role = 'learner'    },
    @{ ar = 'ريم الأحمد';     en = 'Reem Alahmad';     user = 'reem_ahmad';     role = 'learner'    },
    @{ ar = 'كريم ناصر';      en = 'Karim Nasser';     user = 'karim_nasser';   role = 'learner'    },
    @{ ar = 'هبة سليمان';     en = 'Heba Suleiman';    user = 'heba_suleiman';  role = 'learner'    },
    @{ ar = 'مالك جرار';      en = 'Malek Jarrar';     user = 'malek_jarrar';   role = 'learner'    },
    @{ ar = 'نور قاسم';       en = 'Nour Qasem';       user = 'nour_qasem';     role = 'instructor' },
    @{ ar = 'أحمد الزعبي';    en = 'Ahmad Alzoubi';    user = 'ahmad_zoubi';    role = 'instructor' },
    @{ ar = 'دانة شاهين';     en = 'Dana Shaheen';     user = 'dana_shaheen';   role = 'instructor' },
    @{ ar = 'طارق بركات';     en = 'Tareq Barakat';    user = 'tareq_barakat';  role = 'instructor' },
    @{ ar = 'رهف العلي';      en = 'Rahaf Alali';      user = 'rahaf_alali';    role = 'instructor' },
    @{ ar = 'باسل حمدان';     en = 'Basel Hamdan';     user = 'basel_hamdan';   role = 'instructor' },
    @{ ar = 'جنى عيسى';       en = 'Jana Issa';        user = 'jana_issa';      role = 'both'       },
    @{ ar = 'زيد الحسن';      en = 'Zaid Alhasan';     user = 'zaid_hasan';     role = 'both'       },
    @{ ar = 'مريم داود';      en = 'Maryam Dawood';    user = 'maryam_dawood';  role = 'both'       },
    @{ ar = 'فارس يعقوب';     en = 'Fares Yacoub';     user = 'fares_yacoub';   role = 'both'       },
    @{ ar = 'ليان صبري';      en = 'Layan Sabri';      user = 'layan_sabri';    role = 'both'       },
    @{ ar = 'حمزة عبيدات';    en = 'Hamza Obeidat';    user = 'hamza_obeidat';  role = 'both'       }
)
$bios = @{
    learner    = 'أحب تعلّم مهارات جديدة وتطوير نفسي خطوة بخطوة.'
    instructor = 'أشارك خبرتي العملية وأحب مساعدة الآخرين على التعلّم.'
    both       = 'أتعلّم وأعلّم في الوقت نفسه، وأؤمن بتبادل المعرفة.'
}
$skills = @('العمل الجماعي', 'إدارة الوقت', 'التواصل', 'حل المشكلات', 'التفكير الإبداعي', 'العرض والتقديم')

function New-TestPassword {
    $letters = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'.ToCharArray()
    $digits = '23456789'.ToCharArray()
    $body = -join (1..9 | ForEach-Object { $letters[[Security.Cryptography.RandomNumberGenerator]::GetInt32($letters.Length)] })
    $nums = -join (1..3 | ForEach-Object { $digits[[Security.Cryptography.RandomNumberGenerator]::GetInt32($digits.Length)] })
    return "$body$nums"
}
function Invoke-Api($method, $path, $body, $session, $accountId) {
    $headers = @{ Origin = $Origin; 'X-Requested-With' = 'XMLHttpRequest' }
    if ($accountId) { $headers['X-Esham-Account-Id'] = $accountId }
    $params = @{ Uri = "$ApiBase$path"; Method = $method; Headers = $headers; WebSession = $session; UseBasicParsing = $true; TimeoutSec = 90 }
    if ($null -ne $body) { $params.ContentType = 'application/json; charset=utf-8'; $params.Body = [Text.Encoding]::UTF8.GetBytes(($body | ConvertTo-Json -Depth 5 -Compress)) }
    try { $r = Invoke-WebRequest @params; return @{ Status = [int]$r.StatusCode; Body = $r.Content } }
    catch { $resp = $_.Exception.Response; $content = ''; try { $content = $_.ErrorDetails.Message } catch {}; return @{ Status = if ($resp) { [int]$resp.StatusCode } else { 0 }; Body = $content } }
}

function Complete-Onboarding($p, [int]$i, $session, $id) {
    $first = $categoryIds[$i % $categoryIds.Count]; $second = $categoryIds[($i + 2) % $categoryIds.Count]
    # Build arrays explicitly: an `if` block would unwrap a one-item array into a plain string.
    $learning = [string[]]@($first, $second); $teaching = [string[]]@($second)
    $profile = @{
        name = $p.ar; nameEn = $p.en; username = $p.user; role = $p.role; bio = $bios[$p.role]
        goal = $i % 4; customSkills = [string[]]@($skills[$i % $skills.Count], $skills[($i + 1) % $skills.Count])
    }
    if ($p.role -in 'learner', 'both') { $profile.learningCategoryIds = $learning }
    if ($p.role -in 'instructor', 'both') { $profile.teachingCategoryIds = $teaching }
    return Invoke-Api 'PATCH' '/me' $profile $session $id
}

$categories = (Invoke-WebRequest -UseBasicParsing "$ApiBase/api/categories" -TimeoutSec 90).Content | ConvertFrom-Json
if (@($categories).Count -lt 2) { throw 'At least two active categories are required.' }
$categoryIds = @($categories | ForEach-Object { $_.id })

$dir = Split-Path $OutputFile -Parent
if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Force $dir | Out-Null }
$existing = @{}
if (Test-Path $OutputFile) { Import-Csv $OutputFile | ForEach-Object { $existing[$_.email] = $_ } }

$results = @()
$i = 0
foreach ($p in $people) {
    if ($i -ge $Limit) { break }
    $i++
    $email = "$($p.user)@$EmailDomain"
    if ($existing.ContainsKey($email)) {
        $row = $existing[$email]
        if ($row.status -eq 'created') { $results += [pscustomobject]@{ user = $p.user; role = $p.role; status = 'already created' }; continue }
        # Registered earlier but onboarding did not finish: sign in with the stored password and complete it.
        $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
        $login = Invoke-Api 'POST' '/auth/login' @{ email = $email; password = $row.password } $session $null
        $status = 'login failed'
        if ($login.Status -eq 200) {
            $done = Complete-Onboarding $p $i $session ($login.Body | ConvertFrom-Json).profile.id
            $status = if ($done.Status -eq 204) { 'created' } else { "onboarding failed $($done.Status)" }
            Invoke-Api 'POST' '/auth/logout' $null $session $null | Out-Null
        }
        $row.status = $status
        $results += [pscustomobject]@{ user = $p.user; role = $p.role; status = "$status (resumed)" }
        continue
    }
    $password = New-TestPassword
    $session = New-Object Microsoft.PowerShell.Commands.WebRequestSession
    $reg = Invoke-Api 'POST' '/auth/register' @{ name = $p.ar; email = $email; password = $password } $session $null
    if ($reg.Status -eq 409) { $results += [pscustomobject]@{ user = $p.user; role = $p.role; status = 'email exists (skipped)' }; continue }
    if ($reg.Status -ne 201) { $results += [pscustomobject]@{ user = $p.user; role = $p.role; status = "register failed $($reg.Status)" }; continue }
    $id = ($reg.Body | ConvertFrom-Json).profile.id

    $done = Complete-Onboarding $p $i $session $id
    $status = if ($done.Status -eq 204) { 'created' } else { "onboarding failed $($done.Status)" }
    [pscustomobject]@{ name_ar = $p.ar; name_en = $p.en; username = $p.user; email = $email; password = $password; role = $p.role; status = $status } |
        Export-Csv -Path $OutputFile -Append -NoTypeInformation -Encoding utf8
    Invoke-Api 'POST' '/auth/logout' $null $session $null | Out-Null
    $results += [pscustomobject]@{ user = $p.user; role = $p.role; status = $status }
}
# Persist resumed statuses for rows that were already in the file.
if ($existing.Count -gt 0) {
    $fresh = Import-Csv $OutputFile
    foreach ($row in $fresh) { if ($existing.ContainsKey($row.email)) { $row.status = $existing[$row.email].status } }
    $fresh | Export-Csv -Path $OutputFile -NoTypeInformation -Encoding utf8
}
$results | Format-Table -AutoSize | Out-String
"Credentials file: $OutputFile"
