param([switch]$StopDatabase,[string]$PostgresBin='')
$ErrorActionPreference='Stop'
$projectRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
foreach($filename in @('site-processes.json','demo-processes.json')){
  $processFile=Join-Path $projectRoot ('.local/'+$filename)
  if(-not (Test-Path -LiteralPath $processFile)){continue}
  $saved=Get-Content -LiteralPath $processFile -Raw|ConvertFrom-Json
  foreach($property in $saved.PSObject.Properties){
    $record=$property.Value;$running=Get-Process -Id $record.processId -ErrorAction SilentlyContinue
    if(-not $running -or $running.StartTime.ToUniversalTime().Ticks -ne [long]$record.startTicks){continue}
    # Capture and stop only descendants of the exact process created by our launcher.
    $snapshot=@(Get-CimInstance Win32_Process);$targets=New-Object System.Collections.Generic.List[object]
    $targets.Add(@{processId=$running.Id;startTicks=$running.StartTime.ToUniversalTime().Ticks})
    for($index=0;$index -lt $targets.Count;$index++){
      foreach($child in $snapshot|Where-Object{$_.ParentProcessId -eq $targets[$index].processId}){
        $childProcess=Get-Process -Id $child.ProcessId -ErrorAction SilentlyContinue
        if($childProcess -and $childProcess.StartTime.ToUniversalTime().Ticks -ge $targets[$index].startTicks){$targets.Add(@{processId=$childProcess.Id;startTicks=$childProcess.StartTime.ToUniversalTime().Ticks})}
      }
    }
    for($index=$targets.Count-1;$index -ge 0;$index--){
      $target=$targets[$index];$current=Get-Process -Id $target.processId -ErrorAction SilentlyContinue
      if($current -and $current.StartTime.ToUniversalTime().Ticks -eq $target.startTicks){
        Stop-Process -Id $current.Id -ErrorAction SilentlyContinue
        if(-not $current.WaitForExit(10000)){throw "El proceso propio $($current.Id) no termino dentro del plazo."}
      }
    }
    Write-Host "Servicio propio detenido: $($property.Name)."
  }
}
if($StopDatabase){
  if(-not $PostgresBin){$installed=Get-ChildItem (Join-Path $env:ProgramFiles 'PostgreSQL') -Directory |Sort-Object Name -Descending|Where-Object{Test-Path (Join-Path $_.FullName 'bin/pg_ctl.exe')}|Select-Object -First 1;if($installed){$PostgresBin=Join-Path $installed.FullName 'bin'}}
  if(-not $PostgresBin){throw 'Indica -PostgresBin.'}
  & (Join-Path $PostgresBin 'pg_ctl.exe') -D (Join-Path $projectRoot '.local/pg-sprints') -m fast -w stop
  if($LASTEXITCODE -ne 0){throw 'No se pudo detener PostgreSQL.'}
}
