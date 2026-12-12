#!/usr/bin/env bash
# Installe ALYSTORETECH sur un serveur Ubuntu 24.04 (ou Debian 12) neuf, avec https automatique.
# À lancer UNE fois, en root, sur le serveur :
#   bash installer-serveur.sh  votre-domaine.sn  [www.votre-domaine.sn]
# Ensuite, les mises à jour se font depuis le PC avec envoyer.ps1 (le code arrive dans /opt/alystoretech).
set -euo pipefail

DOMAINE="${1:-}"
DOMAINE2="${2:-}"
if [[ -z "$DOMAINE" ]]; then
  echo "Usage : bash installer-serveur.sh votre-domaine.sn [www.votre-domaine.sn]" >&2
  exit 1
fi
if [[ $EUID -ne 0 ]]; then
  echo "À lancer en root (ou avec sudo)." >&2
  exit 1
fi

APP_DIR=/opt/alystoretech          # code (remplacé à chaque mise à jour)
DATA_DIR=/var/lib/alystoretech     # base de données et photos (jamais écrasées)
BACKUP_DIR=/var/backups/alystoretech
ENV_FILE=/etc/alystoretech.env     # réglages et clés de paiement (lisibles seulement par root et l'application)
USER_APP=alystoretech

echo "==> Mise à jour du système"
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get upgrade -y
apt-get install -y curl ca-certificates gnupg debian-keyring debian-archive-keyring apt-transport-https ufw sqlite3 tar

echo "==> Node.js 24"
if ! command -v node >/dev/null || [[ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
node -v

echo "==> Caddy (serveur web, certificat https gratuit et renouvelé tout seul)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> Utilisateur et dossiers"
id "$USER_APP" >/dev/null 2>&1 || useradd --system --home "$DATA_DIR" --shell /usr/sbin/nologin "$USER_APP"
mkdir -p "$APP_DIR" "$DATA_DIR/uploads" "$BACKUP_DIR"
chown -R "$USER_APP:$USER_APP" "$DATA_DIR"
chmod 750 "$DATA_DIR" "$BACKUP_DIR"

echo "==> Réglages ($ENV_FILE)"
if [[ ! -f "$ENV_FILE" ]]; then
  cat > "$ENV_FILE" <<EOF
# Réglages d'ALYSTORETECH en ligne. Après modification : systemctl restart alystoretech
PORT=4000
DB_FILE=$DATA_DIR/alystoretech.db
PUBLIC_URL=https://$DOMAINE
TRUST_PROXY=1
SITE_HOST=$DOMAINE
PAYMENT_NUMBER=773533798
# Coordonnées (WhatsApp, e-mail, ville) : celles enregistrées dans le back office › Contenu du site.

# Paiements automatiques (compte marchand) : voir server/.env.example sur le PC.
# WAVE_API_KEY=
# WAVE_SIGNING_SECRET=
# WAVE_WEBHOOK_SECRET=
# PAYDUNYA_MASTER_KEY=
# PAYDUNYA_PRIVATE_KEY=
# PAYDUNYA_TOKEN=
# PAYDUNYA_MODE=live
EOF
fi
chown root:"$USER_APP" "$ENV_FILE"
chmod 640 "$ENV_FILE"

echo "==> Service (démarrage automatique, redémarrage en cas de panne)"
cat > /etc/systemd/system/alystoretech.service <<EOF
[Unit]
Description=Boutique ALYSTORETECH
After=network-online.target
Wants=network-online.target

[Service]
User=$USER_APP
Group=$USER_APP
WorkingDirectory=$APP_DIR
EnvironmentFile=$ENV_FILE
Environment=NODE_ENV=production
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=3
# Protections : l'application ne peut écrire que dans son dossier de données.
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$DATA_DIR

[Install]
WantedBy=multi-user.target
EOF
systemctl daemon-reload
systemctl enable alystoretech >/dev/null

echo "==> Caddy : https pour $DOMAINE ${DOMAINE2}"
SITES="$DOMAINE"
[[ -n "$DOMAINE2" ]] && SITES="$DOMAINE, $DOMAINE2"
cat > /etc/caddy/Caddyfile <<EOF
$SITES {
	encode zstd gzip
	header Strict-Transport-Security "max-age=31536000"
	request_body {
		max_size 12MB
	}
	reverse_proxy 127.0.0.1:4000
}
EOF
systemctl reload caddy || systemctl restart caddy

echo "==> Pare-feu : seulement SSH, http et https"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null

echo "==> Sauvegarde automatique chaque nuit (14 jours gardés)"
cat > /usr/local/bin/alystoretech-sauvegarde <<EOF
#!/usr/bin/env bash
set -euo pipefail
JOUR=\$(date +%Y-%m-%d)
sqlite3 "$DATA_DIR/alystoretech.db" ".backup '$BACKUP_DIR/base-\$JOUR.db'"
tar -czf "$BACKUP_DIR/photos-\$JOUR.tar.gz" -C "$DATA_DIR" uploads
find "$BACKUP_DIR" -type f -mtime +14 -delete
EOF
chmod 750 /usr/local/bin/alystoretech-sauvegarde
echo "30 3 * * * root /usr/local/bin/alystoretech-sauvegarde" > /etc/cron.d/alystoretech-sauvegarde

echo "Serveur prêt pour $DOMAINE."
