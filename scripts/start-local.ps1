param([string]$PostgresBin = '', [switch]$Install, [switch]$SkipBuild)
$ErrorActionPreference = 'Stop'
$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$localRoot = Join-Path $projectRoot '.local'
$backendRoot = Join-Path $projectRoot 'backend'
$frontendRoot = Join-Path $projectRoot 'frontend'
Set-Location -LiteralPath $projectRoot
New-Item -ItemType Directory -Force -Path $localRoot | Out-Null
function Check-Exit([string]$Operation) { if ($LASTEXITCODE -ne 0) { throw "$Operation fallo (codigo $LASTEXITCODE)." } }
function Run-Pnpm([string[]]$Arguments,[string]$Operation) {
  Write-Host "Ejecutando $Operation..."
  $stdout=Join-Path $localRoot ($Operation+'.stdout.log')
  $stderr=Join-Path $localRoot ($Operation+'.stderr.log')
  # Invoke pnpm from the current PowerShell process. Some Windows package-manager
  # shims cannot be launched through Start-Process even though PowerShell can run them.
  Push-Location -LiteralPath $projectRoot
  $previousPreference=$ErrorActionPreference
  try { $ErrorActionPreference='Continue'; & pnpm @Arguments 1> $stdout 2> $stderr; $exitCode=$LASTEXITCODE }
  finally { $ErrorActionPreference=$previousPreference; Pop-Location }
  Get-Content -LiteralPath $stdout | Out-Host
  if($exitCode -ne 0){Get-Content -LiteralPath $stderr | Out-Host;throw "$Operation fallo (codigo $exitCode)."}
}
function Port-Open([int]$Port) { $client = New-Object Net.Sockets.TcpClient; try { return $client.ConnectAsync('127.0.0.1',$Port).Wait(500) -and $client.Connected } catch { return $false } finally { $client.Dispose() } }
function Wait-Http([string]$Url) { $probeUrl=$Url -replace '^http://localhost:', 'http://127.0.0.1:'; for ($attempt=0; $attempt -lt 60; $attempt++) { try { return Invoke-RestMethod -Uri $probeUrl -TimeoutSec 3 } catch { Start-Sleep -Seconds 1 } }; throw "No respondio $Url. Consulta .local/*.stderr.log." }
function Owned-Process($Process) { return @{processId=$Process.Id;startTicks=$Process.StartTime.ToUniversalTime().Ticks} }
if (-not (Get-Command node -ErrorAction SilentlyContinue) -or -not (Get-Command pnpm -ErrorAction SilentlyContinue)) { throw 'Se necesitan Node.js 22.13+ y pnpm 9.4.0.' }
if ($Install -or -not (Test-Path (Join-Path $frontendRoot 'node_modules/next/package.json'))) { Run-Pnpm @('install','--frozen-lockfile') 'install' }
if (-not $PostgresBin) { $installed=Get-ChildItem (Join-Path $env:ProgramFiles 'PostgreSQL') -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending | Where-Object {Test-Path (Join-Path $_.FullName 'bin/pg_ctl.exe')} | Select-Object -First 1; if($installed){$PostgresBin=Join-Path $installed.FullName 'bin'} }
if (-not $PostgresBin -or -not (Test-Path (Join-Path $PostgresBin 'pg_ctl.exe'))) { throw 'Indica -PostgresBin con la carpeta bin de PostgreSQL.' }
$passwordFile=Join-Path $localRoot 'pg-password'
if(-not (Test-Path -LiteralPath $passwordFile)){[IO.File]::WriteAllText($passwordFile,(& node -e "process.stdout.write(require('crypto').randomBytes(32).toString('hex'))"))}
$pgData=Join-Path $localRoot 'pg-sprints'
if(-not (Test-Path (Join-Path $pgData 'PG_VERSION'))){& (Join-Path $PostgresBin 'initdb.exe') -D $pgData -U coffee_test --auth=scram-sha-256 --encoding=UTF8 --locale=C "--pwfile=$passwordFile";Check-Exit 'Inicializacion PostgreSQL'}
& (Join-Path $PostgresBin 'pg_ctl.exe') -D $pgData status *> $null
if($LASTEXITCODE -ne 0){& (Join-Path $PostgresBin 'pg_ctl.exe') -D $pgData -l (Join-Path $localRoot 'pg-sprints.log') -o '-p 55432 -h 127.0.0.1' -w start;Check-Exit 'Inicio PostgreSQL'}
& node scripts/local-environment.cjs prepare;Check-Exit 'Preparacion del entorno'
$runtime=Get-Content -LiteralPath (Join-Path $localRoot 'site-runtime.json') -Raw | ConvertFrom-Json
$variables=@('DATABASE_URL','JWT_SECRET','CSRF_SECRET','CORS_ORIGINS','PORT','NODE_ENV','NEXT_PUBLIC_API_URL','NEXT_VERIFY','NEXT_LOCAL_BUILD','NEXT_TELEMETRY_DISABLED')
$previous=@{};foreach($key in $variables){$previous[$key]=[Environment]::GetEnvironmentVariable($key,'Process')}
try{
  $env:DATABASE_URL=$runtime.databaseUrl;$env:JWT_SECRET=$runtime.jwtSecret;$env:CSRF_SECRET=$runtime.csrfSecret
  $env:CORS_ORIGINS='http://localhost:3000';$env:PORT='4000';$env:NODE_ENV='development'
  $env:NEXT_PUBLIC_API_URL='http://localhost:4000/api';$env:NEXT_LOCAL_BUILD='1';$env:NEXT_TELEMETRY_DISABLED='1'
  Remove-Item Env:NEXT_VERIFY -ErrorAction SilentlyContinue
  # Explicitly wait for standalone pnpm and its children before migrations/start.
  if(-not $SkipBuild){Run-Pnpm @('--dir','backend','build') 'build-api'; Run-Pnpm @('--dir','erp','build') 'build-erp'}
  & node backend/dist/database/migrate.js;Check-Exit 'Migraciones'
  & node scripts/local-environment.cjs initialize;Check-Exit 'Inicializacion catalogo'
  if(-not $SkipBuild){$env:NODE_ENV='production';Run-Pnpm @('--dir','frontend','build') 'build-site'}
  if(-not (Test-Path (Join-Path $frontendRoot '.next-local/BUILD_ID'))){throw 'Compila el sitio con pnpm site:start sin -SkipBuild.'}
  & (Join-Path $PSScriptRoot 'stop-local.ps1')
  if((Port-Open 3000) -or (Port-Open 4000)){throw '3000 o 4000 pertenece a otro proceso. Detenlo desde su terminal; no se cerraran procesos ajenos.'}
  $owned=@{};$processFile=Join-Path $localRoot 'site-processes.json';$nodeExecutable=(Get-Command node).Source
  $env:NODE_ENV='development'
  $api=Start-Process -FilePath $nodeExecutable -ArgumentList 'dist/main.js' -WorkingDirectory $backendRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $localRoot 'api.stdout.log') -RedirectStandardError (Join-Path $localRoot 'api.stderr.log') -PassThru
  $owned.api=Owned-Process $api;$owned|ConvertTo-Json|Set-Content -Encoding UTF8 -LiteralPath $processFile
  $health=Wait-Http 'http://localhost:4000/api/health';if($health.status -ne 'ok'){throw 'API no saludable.'}
  $env:NODE_ENV='production'
  $nextExecutable=Join-Path $frontendRoot 'node_modules/next/dist/bin/next'
  $front=Start-Process -FilePath $nodeExecutable -ArgumentList @(('"'+$nextExecutable+'"'),'start','-p','3000','-H','127.0.0.1') -WorkingDirectory $frontendRoot -WindowStyle Hidden -RedirectStandardOutput (Join-Path $localRoot 'frontend.stdout.log') -RedirectStandardError (Join-Path $localRoot 'frontend.stderr.log') -PassThru
  $owned.frontend=Owned-Process $front;$owned|ConvertTo-Json|Set-Content -Encoding UTF8 -LiteralPath $processFile
  $null=Wait-Http 'http://localhost:3000'
  Write-Host 'Sitio operativo local: http://localhost:3000 | ERP: http://localhost:3000/admin'
  Write-Host 'PostgreSQL: coffee_app. No se habilitan accesos ni actividad de demostracion.'
  Write-Host 'Cuenta administradora: pnpm admin:setup. Detener: pnpm site:stop.'
}finally{foreach($key in $variables){[Environment]::SetEnvironmentVariable($key,$previous[$key],'Process')}}
