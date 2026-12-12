# Envoie la boutique ALYSTORETECH du PC vers le serveur en ligne.
#
#   Première mise en ligne (installe le serveur, puis envoie le code, la base de données et les photos du PC) :
#     powershell -ExecutionPolicy Bypass -File $HOME\Desktop\ALYTHIOBANE\deploiement\envoyer.ps1 -Serveur root@ADRESSE-IP -Installer alystoretech.com -AvecDonnees
#
#   Mises à jour suivantes (le code seulement ; les commandes et clients en ligne sont conservés) :
#     powershell -ExecutionPolicy Bypass -File $HOME\Desktop\ALYTHIOBANE\deploiement\envoyer.ps1 -Serveur root@ADRESSE-IP
#
# Le mot de passe du serveur est demandé par ssh (ou utilisez une clé SSH). Rien n'est stocké par ce script.
param(
  [Parameter(Mandatory = $true)][string]$Serveur,
  [switch]$AvecDonnees,
  # Nom de domaine : installe d'abord le serveur (Node.js, https, pare-feu, sauvegardes). Une seule fois.
  [string]$Installer
)
$ErrorActionPreference = 'Stop'

if ($Serveur -match 'ADRESSE-IP' -or $Serveur -notmatch '^[^@\s]+@[^@\s]+$') {
  Write-Output "Adresse du serveur à compléter : remplacez ADRESSE-IP par l'adresse IP de votre VPS,"
  Write-Output "indiquée dans l'e-mail d'OVHcloud. Exemple : -Serveur root@51.75.12.34"
  exit 1
}

$racine = Split-Path -Parent $PSScriptRoot
$server = Join-Path $racine 'server'
$tmp = Join-Path $env:TEMP ('alystoretech-envoi-' + [guid]::NewGuid().ToString('N').Substring(0, 8))
New-Item -ItemType Directory -Path $tmp | Out-Null

function Invoke-Native([string]$exe, [string[]]$arguments) {
  & $exe @arguments
  if ($LASTEXITCODE -ne 0) { throw "$exe a échoué (code $LASTEXITCODE)." }
}

try {
  Write-Output '==> Préparation du code'
  $code = Join-Path $tmp 'alystoretech-code.tar.gz'
  Invoke-Native 'tar.exe' @('-czf', $code, '-C', $server, 'package.json', 'package-lock.json', 'src', 'public')

  # Script d'installation, en fins de ligne Linux.
  $script = Join-Path $tmp 'mettre-a-jour.sh'
  $texte = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'mettre-a-jour.sh')) -replace "`r`n", "`n"
  [IO.File]::WriteAllText($script, $texte, (New-Object Text.UTF8Encoding $false))

  $fichiers = @($code, $script)
  $distant = '/tmp/alystoretech-code.tar.gz'

  if ($AvecDonnees) {
    $reponse = Read-Host "La base EN LIGNE va être remplacée par celle du PC (une sauvegarde est faite avant). Continuer ? (oui/non)"
    if ($reponse -ne 'oui') { Write-Output 'Annulé.'; return }
    Write-Output '==> Copie cohérente de la base du PC (même si la boutique tourne)'
    $donneesDir = Join-Path $tmp 'donnees'
    New-Item -ItemType Directory -Path $donneesDir | Out-Null
    $copie = (Join-Path $donneesDir 'alystoretech.db') -replace '\\', '/'
    $base = (Join-Path $server 'data\alystoretech.db') -replace '\\', '/'
    $js = Join-Path $tmp 'copie-base.cjs'
    $code_js = @'
const { DatabaseSync } = require('node:sqlite');
const d = new DatabaseSync(process.argv[2], { readOnly: true });
d.exec(`VACUUM INTO '${process.argv[3].replace(/'/g, "''")}'`);
d.close();
'@
    [IO.File]::WriteAllText($js, $code_js, (New-Object Text.UTF8Encoding $false))
    Invoke-Native 'node' @($js, $base, $copie)
    $uploads = Join-Path $server 'data\uploads'
    if (Test-Path $uploads) { Copy-Item -Recurse $uploads (Join-Path $donneesDir 'uploads') }
    else { New-Item -ItemType Directory -Path (Join-Path $donneesDir 'uploads') | Out-Null }
    $donnees = Join-Path $tmp 'alystoretech-donnees.tar.gz'
    Invoke-Native 'tar.exe' @('-czf', $donnees, '-C', $donneesDir, 'alystoretech.db', 'uploads')
    $fichiers += $donnees
    $distant += ' /tmp/alystoretech-donnees.tar.gz'
  }

  if ($Installer) {
    Write-Output "==> Installation du serveur pour $Installer (quelques minutes)"
    $inst = Join-Path $tmp 'installer-serveur.sh'
    $texte = [IO.File]::ReadAllText((Join-Path $PSScriptRoot 'installer-serveur.sh')) -replace "`r`n", "`n"
    [IO.File]::WriteAllText($inst, $texte, (New-Object Text.UTF8Encoding $false))
    Invoke-Native 'scp.exe' @('-q', $inst, "${Serveur}:/tmp/")
    Invoke-Native 'ssh.exe' @($Serveur, "bash /tmp/installer-serveur.sh $Installer www.$Installer && rm -f /tmp/installer-serveur.sh")
  }

  Write-Output "==> Envoi vers $Serveur"
  Invoke-Native 'scp.exe' (@('-q') + $fichiers + @("${Serveur}:/tmp/"))

  Write-Output '==> Installation sur le serveur'
  Invoke-Native 'ssh.exe' @($Serveur, "bash /tmp/mettre-a-jour.sh $distant && rm -f /tmp/mettre-a-jour.sh")
  Write-Output 'Terminé : la boutique en ligne est à jour.'
}
finally {
  Remove-Item -Recurse -Force $tmp -ErrorAction SilentlyContinue
}
