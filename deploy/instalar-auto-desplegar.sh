#!/usr/bin/env bash
# Instala (o actualiza) el despliegue automático en el servidor. Correr una vez:
#   sudo bash deploy/instalar-auto-desplegar.sh
set -euo pipefail
DIR=$(cd "$(dirname "$0")" && pwd)

install -m 0755 "$DIR/auto-desplegar.sh" /usr/local/bin/cuadratura-auto-desplegar

cat > /etc/systemd/system/cuadratura-auto-desplegar.service <<'EOF'
[Unit]
Description=Cuadratura: despliega lo nuevo de main (GitHub)
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/cuadratura-auto-desplegar
TimeoutStartSec=20min
EOF

cat > /etc/systemd/system/cuadratura-auto-desplegar.timer <<'EOF'
[Unit]
Description=Cuadratura: revisa main cada 2 minutos

[Timer]
OnBootSec=2min
OnUnitActiveSec=2min
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now cuadratura-auto-desplegar.timer
systemctl list-timers cuadratura-auto-desplegar.timer --no-pager
