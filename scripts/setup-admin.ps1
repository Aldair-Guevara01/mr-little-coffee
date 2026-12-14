param([string]$Email='',[string]$Name='',[switch]$Replace)
$ErrorActionPreference='Stop'
$projectRoot=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
if(-not $Email){$Email=Read-Host 'Correo de administracion'}
if(-not $Name){$Name=Read-Host 'Nombre para mostrar'}
$password=Read-Host 'Contrasena propia del sitio (14+ caracteres, mayuscula, minuscula, numero y simbolo)' -AsSecureString
$confirm=Read-Host 'Repite la contrasena' -AsSecureString
$credential=New-Object System.Management.Automation.PSCredential('local',$password)
$confirmation=New-Object System.Management.Automation.PSCredential('local',$confirm)
if($credential.GetNetworkCredential().Password -cne $confirmation.GetNetworkCredential().Password){throw 'Las contrasenas no coinciden.'}
$variables=@('ADMIN_EMAIL','ADMIN_NAME','ADMIN_PASSWORD','ADMIN_REPLACE');$previous=@{};foreach($key in $variables){$previous[$key]=[Environment]::GetEnvironmentVariable($key,'Process')}
try{
  $env:ADMIN_EMAIL=$Email;$env:ADMIN_NAME=$Name;$env:ADMIN_PASSWORD=$credential.GetNetworkCredential().Password;$env:ADMIN_REPLACE=$Replace.ToString().ToLowerInvariant()
  Push-Location -LiteralPath (Join-Path $projectRoot 'backend')
  try{& node dist/database/provision-admin.js;if($LASTEXITCODE -ne 0){throw 'No se pudo preparar la cuenta.'}}finally{Pop-Location}
}finally{foreach($key in $variables){[Environment]::SetEnvironmentVariable($key,$previous[$key],'Process')};$password.Dispose();$confirm.Dispose()}
