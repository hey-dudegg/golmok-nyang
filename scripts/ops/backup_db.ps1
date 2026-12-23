# backup_db.ps1: 운영 DB 데이터 백업 (Windows PowerShell 5.1, pg_dump 필요, 읽기만 하고 DB는 바꾸지 않음)
# 사용: 이 파일을 우클릭 > PowerShell로 실행, 또는  powershell -ExecutionPolicy Bypass -File .\backup_db.ps1
# 접속 문자열(Supabase 대시보드 > Connect > Session pooler 의 postgresql:// 주소)은 실행 중 숨김 입력으로만 받습니다.
#   파일·화면·명령줄 인자에 남기지 않고 PG* 환경 변수로만 넘기며, 끝나면 지웁니다.
# 결과 파일에는 회원 이메일·비밀번호 해시 등 개인 정보가 들어 있습니다(-NoAuth 로 auth 부분만 빼는 것도 가능).
#   저장소 안(git 폴더)에는 저장하지 않으며, 클라우드 동기화·공유 폴더 밖에 두세요.
param(
  [string]$OutDir = (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'golmok-backup'),
  [switch]$NoAuth
)
$ErrorActionPreference = 'Stop'
$script:fail = $false

function Fail([string]$msg) { Write-Host ("실패: " + $msg) -ForegroundColor Red; exit 1 }

# 1) pg_dump 확인
$pg = Get-Command pg_dump -ErrorAction SilentlyContinue
if (-not $pg) {
  Write-Host 'pg_dump 를 찾을 수 없습니다.' -ForegroundColor Yellow
  Write-Host '설치: PostgreSQL 공식 설치 프로그램에서 "Command Line Tools"만 골라 설치하세요(서버는 설치하지 않아도 됩니다).'
  Write-Host '      버전은 Supabase DB 버전과 같거나 더 높아야 합니다. 설치 뒤 PowerShell 창을 새로 열어 다시 실행하세요.'
  exit 1
}

# 2) 저장 위치 확인: git 저장소 안이면 거부
$full = [System.IO.Path]::GetFullPath($OutDir)
$probe = $full
while ($probe) {
  if (Test-Path -LiteralPath (Join-Path $probe '.git')) { Fail ("저장 위치가 git 저장소 안입니다: " + $probe + "  (저장소 밖 폴더를 -OutDir 로 지정하세요)") }
  $parent = Split-Path -Parent $probe
  if (-not $parent -or $parent -eq $probe) { break }
  $probe = $parent
}
if (-not (Test-Path -LiteralPath $full)) { New-Item -ItemType Directory -Path $full | Out-Null }

# 3) 접속 문자열 숨김 입력 -> PG* 환경 변수
$sec = Read-Host -Prompt '접속 문자열(입력이 화면에 보이지 않습니다)' -AsSecureString
$bstr = [IntPtr]::Zero
$plain = $null
try {
  $bstr = [System.Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec)
  $plain = [System.Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
} finally {
  if ($bstr -ne [IntPtr]::Zero) { [System.Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}
if (-not $plain -or $plain -notmatch '^postgres(?:ql)?://([^:/@]+):(.*)@([^@/:?]+)(?::(\d+))?/([^?]*)') {
  $plain = $null
  Fail '접속 문자열 형식이 아닙니다. postgresql://사용자:비밀번호@호스트:포트/데이터베이스 형식이어야 합니다.'
}
$hostName = $Matches[3]
$envNames = @('PGHOST', 'PGPORT', 'PGUSER', 'PGPASSWORD', 'PGDATABASE', 'PGSSLMODE')
$stamp = Get-Date -Format 'yyyyMMdd_HHmmss'
$errTmp = Join-Path ([System.IO.Path]::GetTempPath()) ('golmok_pgdump_err_' + $stamp + '.txt')
$made = @()
try {
  $env:PGUSER = [uri]::UnescapeDataString($Matches[1])
  $env:PGPASSWORD = [uri]::UnescapeDataString($Matches[2])
  $env:PGHOST = $hostName
  $env:PGPORT = if ($Matches[4]) { $Matches[4] } else { '5432' }
  $env:PGDATABASE = if ($Matches[5]) { [uri]::UnescapeDataString($Matches[5]) } else { 'postgres' }
  $env:PGSSLMODE = 'require'
  $plain = $null

  # 4) 덤프: public 데이터(복구 때 스키마는 supabase/sql 로 먼저 만든다), 필요하면 auth 계정 표
  $jobs = @(@{ Name = 'public'; Args = @('--data-only', '--schema=public') })
  if (-not $NoAuth) { $jobs += @{ Name = 'auth'; Args = @('--data-only', '--table=auth.users', '--table=auth.identities') } }
  foreach ($j in $jobs) {
    $file = Join-Path $full ('golmok_' + $stamp + '_' + $j.Name + '.sql')
    $argList = @('--no-owner', '--no-privileges', '--file="' + $file + '"') + $j.Args
    $p = Start-Process -FilePath $pg.Source -ArgumentList $argList -NoNewWindow -Wait -PassThru -RedirectStandardError $errTmp
    $made += $file
    $size = 0
    if (Test-Path -LiteralPath $file) { $size = (Get-Item -LiteralPath $file).Length }
    if ($p.ExitCode -ne 0 -or $size -eq 0) {
      Write-Host ('pg_dump(' + $j.Name + ') 종료 코드 ' + $p.ExitCode + ', 파일 크기 ' + $size) -ForegroundColor Red
      if (Test-Path -LiteralPath $errTmp) {
        Get-Content -LiteralPath $errTmp -TotalCount 5 | ForEach-Object { Write-Host ('  ' + ($_ -replace [regex]::Escape($hostName), '[호스트]')) }
      }
      throw 'dump failed'
    }
    Write-Host ('저장함: ' + $file + '  (' + [math]::Round($size / 1KB) + ' KB)')
  }
} catch {
  foreach ($f in $made) { if (Test-Path -LiteralPath $f) { Remove-Item -LiteralPath $f -Force } }
  $script:fail = $true
} finally {
  foreach ($n in $envNames) { Remove-Item -Path ('Env:' + $n) -ErrorAction SilentlyContinue }
  $plain = $null
  if (Test-Path -LiteralPath $errTmp) { Remove-Item -LiteralPath $errTmp -Force -ErrorAction SilentlyContinue }
}
if ($script:fail) { Write-Host '백업에 실패했습니다. 만들던 파일은 지웠습니다.' -ForegroundColor Red; exit 1 }
Write-Host '완료. 이 파일에는 개인 정보가 들어 있으니 저장소·공유 폴더에 올리지 마세요. 이번 백업을 확인한 뒤 이전 백업을 지우세요(보관 7일).'
exit 0
