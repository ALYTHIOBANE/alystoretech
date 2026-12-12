#!/usr/bin/env bash
# Lancé sur le serveur par envoyer.ps1 : installe la nouvelle version du code reçue dans /tmp.
#   bash mettre-a-jour.sh /tmp/alystoretech-code.tar.gz [/tmp/alystoretech-donnees.tar.gz]
set -euo pipefail
CODE="$1"
DONNEES="${2:-}"
APP_DIR=/opt/alystoretech
DATA_DIR=/var/lib/alystoretech
NEW_DIR="$APP_DIR.nouveau"

echo "==> Préparation de la nouvelle version"
rm -rf "$NEW_DIR"
mkdir -p "$NEW_DIR"
tar -xzf "$CODE" -C "$NEW_DIR"
cd "$NEW_DIR"
npm ci --omit=dev --no-audit --no-fund

systemctl stop alystoretech || true

if [[ -n "$DONNEES" ]]; then
  echo "==> Copie de la base et des photos du PC"
  if [[ -f "$DATA_DIR/alystoretech.db" ]]; then
    /usr/local/bin/alystoretech-sauvegarde || true
    echo "   (l'ancienne base en ligne est sauvegardée dans /var/backups/alystoretech)"
  fi
  rm -f "$DATA_DIR/alystoretech.db" "$DATA_DIR/alystoretech.db-wal" "$DATA_DIR/alystoretech.db-shm"
  tar -xzf "$DONNEES" -C "$DATA_DIR"
  chown -R alystoretech:alystoretech "$DATA_DIR"
fi

echo "==> Mise en service"
rm -rf "$APP_DIR.ancien"
[[ -d "$APP_DIR" ]] && mv "$APP_DIR" "$APP_DIR.ancien"
mv "$NEW_DIR" "$APP_DIR"
systemctl start alystoretech

for i in $(seq 1 20); do
  if curl -fsS http://127.0.0.1:4000/api/health >/dev/null 2>&1; then
    echo "==> En ligne."
    rm -f "$CODE" "$DONNEES"
    exit 0
  fi
  sleep 1
done

echo "!! La nouvelle version ne répond pas : retour à la précédente." >&2
journalctl -u alystoretech -n 30 --no-pager >&2 || true
if [[ -d "$APP_DIR.ancien" ]]; then
  systemctl stop alystoretech || true
  rm -rf "$APP_DIR"
  mv "$APP_DIR.ancien" "$APP_DIR"
  systemctl start alystoretech
fi
exit 1
