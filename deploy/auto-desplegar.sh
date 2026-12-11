#!/usr/bin/env bash
# Despliegue automático de Cuadratura: lo corre cada 2 min el timer cuadratura-auto-desplegar.
#
#   1. Baja `main` de GitHub a /opt/cuadratura-src (repo público: sin llaves).
#   2. Si hay un commit nuevo respecto al último desplegado, copia backend/, frontend/, deploy/,
#      docs/ y docker-compose.yml a /opt/cuadratura. NUNCA toca .env, backups/ ni la base de datos.
#   3. Reconstruye y levanta api y web (y reinicia caddy solo si cambió el Caddyfile).
#   4. Comprueba que la web responda; si no, vuelve a la copia anterior.
#
# Ver qué pasó:   journalctl -u cuadratura-auto-desplegar -n 50
# Forzar ahora:   sudo systemctl start cuadratura-auto-desplegar
# Instalación:    sudo bash deploy/instalar-auto-desplegar.sh
set -euo pipefail

REPO="https://github.com/Zombie550211/sistema-de-cuadratura.git"
SRC=/opt/cuadratura-src
DST=/opt/cuadratura
RESPALDOS=/opt/cuadratura-respaldos-codigo
COMPOSE=(docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml)

exec 9>/run/lock/cuadratura-auto-desplegar.lock
flock -n 9 || exit 0

if [ ! -d "$SRC/.git" ]; then
  git clone -q --branch main "$REPO" "$SRC"
fi
git -C "$SRC" fetch -q origin main
NUEVO=$(git -C "$SRC" rev-parse origin/main)
ANTERIOR=$(cat "$DST/.commit-desplegado" 2>/dev/null || true)
[ "$NUEVO" = "$ANTERIOR" ] && exit 0

CORTO=${NUEVO:0:7}
echo "Desplegando $CORTO (antes: ${ANTERIOR:0:7})"

# Sin disco se rompe el build a medias: mejor no empezar (mínimo 2 GB libres).
LIBRE_KB=$(df --output=avail -k / | tail -1)
if [ "$LIBRE_KB" -lt 2000000 ]; then
  echo "ERROR: menos de 2 GB libres en disco; no se despliega." >&2
  exit 1
fi

git -C "$SRC" reset -q --hard "$NUEVO"

# Respaldo del código actual (sin .env ni backups) para poder volver atrás. Se guardan 5.
mkdir -p "$RESPALDOS"
RESPALDO="$RESPALDOS/codigo-$(date +%Y%m%d-%H%M%S).tgz"
tar -C "$DST" -czf "$RESPALDO" --exclude=./backups --exclude=./.env --exclude='./.env.*' \
  backend frontend deploy docs docker-compose.yml
ls -1t "$RESPALDOS"/codigo-*.tgz | tail -n +6 | xargs -r rm -f

CADDY_ANTES=$(md5sum "$DST/deploy/Caddyfile" | cut -d' ' -f1)

for d in backend frontend deploy docs; do
  rsync -a --delete --exclude=node_modules --exclude=__pycache__ --exclude=.pytest_cache "$SRC/$d/" "$DST/$d/"
done
cp "$SRC/docker-compose.yml" "$DST/docker-compose.yml"

cd "$DST"
if ! "${COMPOSE[@]}" up -d --build api web; then
  echo "ERROR: falló el build; se restaura el código anterior ($RESPALDO)." >&2
  tar -C "$DST" -xzf "$RESPALDO"
  "${COMPOSE[@]}" up -d --build api web || true
  exit 1
fi

if [ "$(md5sum deploy/Caddyfile | cut -d' ' -f1)" != "$CADDY_ANTES" ]; then
  "${COMPOSE[@]}" restart caddy
fi

# La web y la API deben responder a través de Caddy (hasta 60 s para que arranquen).
# --resolve: se prueba contra el propio servidor, sin salir a internet.
DOMINIO=$(grep -E '^DOMAIN=' .env | cut -d= -f2-)
probar() { curl -sS -o /dev/null -w '%{http_code}' --max-time 5 --resolve "$DOMINIO:443:127.0.0.1" "https://$DOMINIO$1" || true; }
for _ in $(seq 1 12); do
  WEB=$(probar /)
  API=$(probar /api/auth/me)   # sin sesión: 401 = la API está viva; 502/000 = caída
  if [ "$WEB" = 200 ] && { [ "$API" = 401 ] || [ "$API" = 200 ]; }; then
    echo "$NUEVO" > .commit-desplegado
    echo "$CORTO $(TZ=America/El_Salvador date '+%Y-%m-%d %H:%M') (auto)" > DESPLEGADO.txt
    docker image prune -f >/dev/null 2>&1 || true
    echo "OK: desplegado $CORTO"
    exit 0
  fi
  sleep 5
done

echo "ERROR: la web ($WEB) o la API ($API) no responden tras desplegar $CORTO; se restaura el código anterior." >&2
tar -C "$DST" -xzf "$RESPALDO"
"${COMPOSE[@]}" up -d --build api web || true
exit 1
