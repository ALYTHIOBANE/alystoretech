# Fait pointer alythiobane.sn (et www.alythiobane.sn) vers ce PC, via le fichier hosts de Windows.
# À lancer en administrateur. Pour annuler : supprimer les lignes « alythiobane.sn » du fichier
#   C:\Windows\System32\drivers\etc\hosts
$hosts = Join-Path $env:SystemRoot 'System32\drivers\etc\hosts'
$entries = @('127.0.0.1 alythiobane.sn', '127.0.0.1 www.alythiobane.sn')
$current = Get-Content -Path $hosts -ErrorAction Stop
$missing = @($entries | Where-Object {
  $name = ($_ -split '\s+')[1]
  -not ($current | Where-Object { $_ -match "^\s*[\d\.]+\s+$([regex]::Escape($name))\s*$" })
})
if (-not $missing.Count) { Write-Output 'Déjà configuré.' }
else {
  # Le fichier peut être verrouillé un instant (antivirus, service DNS) : une seule écriture, avec nouvelles tentatives.
  $ok = $false
  for ($i = 1; $i -le 10 -and -not $ok; $i++) {
    try { Add-Content -Path $hosts -Value $missing -Encoding ascii -ErrorAction Stop; $ok = $true }
    catch { Start-Sleep -Milliseconds 500 }
  }
  if ($ok) { $missing | ForEach-Object { Write-Output "Ajouté : $_" } }
  else { Write-Error 'Fichier hosts verrouillé : relancez le script dans quelques secondes.'; exit 1 }
}
ipconfig /flushdns | Out-Null
Write-Output 'Terminé : http://alythiobane.sn pointe vers ce PC.'
