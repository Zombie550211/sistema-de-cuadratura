#!/usr/bin/env bash
# Revisión de SOLO LECTURA del servidor de producción de Cuadratura.
# Uso (desde la PC):  ssh -i ~/.ssh/id_ed25519 ubuntu@18.226.146.61 'bash -s' < deploy/revisar-servidor.sh
cd /opt/cuadratura || exit 1
C="sudo docker compose -f docker-compose.yml -f deploy/docker-compose.prod.yml"
echo "== versión desplegada";  cat DESPLEGADO.txt
echo "== sistema";  uptime; uname -r; [ -f /var/run/reboot-required ] && echo "REINICIO PENDIENTE"
echo "actualizaciones: $(apt list --upgradable 2>/dev/null | grep -c upgradable) (seguridad: $(apt list --upgradable 2>/dev/null | grep -c -- -security))"
echo "== recursos"; nproc; free -h | head -2; df -h / | tail -1
echo "== contenedores"; $C ps --format '{{.Name}}  {{.Status}}'
sudo docker stats --no-stream --format '{{.Name}}  CPU {{.CPUPerc}}  RAM {{.MemUsage}}'
echo "== config sensible (solo si está o no)"
grep -E '^(ENVIRONMENT|COOKIE_SECURE|STORAGE_BACKEND|CORS_ORIGINS)=' .env
grep -qE '^FIRST_ADMIN_PASSWORD=.+' .env && echo "FIRST_ADMIN_PASSWORD sigue en .env" || echo "FIRST_ADMIN_PASSWORD vacía"
echo "== base de datos"
$C exec -T db psql -U asistencia asistencia -tAc "select pg_size_pretty(pg_database_size('asistencia'))"
$C exec -T db psql -U asistencia asistencia -tAc "select 'empleados '||count(*) from employees union all select 'marcas '||count(*) from punches union all select 'horarios '||count(*) from shift_assignments union all select 'usuarios activos '||count(*) from users where is_active"
echo "== respaldos"; ls -lh ~/respaldo-* 2>/dev/null | tail -5; sudo ls /etc/cron.d; crontab -l 2>/dev/null
echo "== errores del api (últimas 24 h)"
$C logs --since 24h api 2>&1 | grep -ciE 'error|traceback|exception'
$C logs --since 24h api 2>&1 | grep -E '" (5[0-9][0-9]) ' | tail -5
echo "== logins fallidos / 429 (últimas 24 h)"
$C logs --since 24h api 2>&1 | grep -E 'POST /api/auth/login' | grep -oE '" [0-9]{3}' | sort | uniq -c
echo "== puertos abiertos"; sudo ss -tlnp | grep -vE '127.0.0|::1' | awk '{print $4}'
