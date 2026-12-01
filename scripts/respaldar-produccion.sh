#!/usr/bin/env bash
# Copia de seguridad de la base de datos de producción a esta computadora.
# La ejecuta una PERSONA: usa la credencial de administrador de .env (NEON_DATABASE_URL_ADMIN) y la copia contiene
# datos de clientes. No sube nada a ningún sitio.
#
#   ./scripts/respaldar-produccion.sh              copia en ~/respaldos-capaz (guarda las 30 más recientes)
#   RESPALDO_URL=... RESPALDO_CARPETA=... ./scripts/respaldar-produccion.sh     otra base u otra carpeta
#
# Para restaurar en una base VACÍA (nunca encima de producción):
#   docker run --rm -i --network host postgres:18-alpine pg_restore --no-owner -d "postgres://…/base_vacia" < archivo.dump
set -euo pipefail
umask 077

raiz=$(cd "$(dirname "$0")/.." && pwd)
carpeta=${RESPALDO_CARPETA:-$HOME/respaldos-capaz}
imagen=postgres:18-alpine

url=${RESPALDO_URL:-}
if [ -z "$url" ]; then
  url=$(grep -E '^NEON_DATABASE_URL_ADMIN=' "$raiz/.env" | head -1 | cut -d= -f2- | sed -E "s/^['\"]//; s/['\"]$//")
fi
[ -n "$url" ] || { echo "Falta NEON_DATABASE_URL_ADMIN en $raiz/.env" >&2; exit 1; }
# pg_dump necesita la conexión directa, no la del agrupador de Neon.
url=${url/-pooler./.}

mkdir -p "$carpeta"
archivo="$carpeta/capaz-$(date +%Y-%m-%d_%H%M).dump"
parcial="$archivo.parcial"
trap 'rm -f "$parcial"' EXIT

# Si el usuario no puede ver todas las filas (seguridad por empresa), pg_dump falla: nunca deja una copia a medias en silencio.
PGURL="$url" docker run --rm --network host -e PGURL "$imagen" sh -c 'exec pg_dump --format=custom "$PGURL"' > "$parcial"

tablas=$(docker run --rm -i "$imagen" pg_restore --list < "$parcial" | grep -c ' TABLE DATA ')
[ "$tablas" -ge 20 ] || { echo "La copia solo trae $tablas tablas con datos: no se guarda." >&2; exit 1; }
mv "$parcial" "$archivo"
echo "Copia lista: $archivo ($(du -h "$archivo" | cut -f1), $tablas tablas)"

# Se conservan las 30 más recientes.
ls -1t "$carpeta"/capaz-*.dump | tail -n +31 | while read -r vieja; do rm -f -- "$vieja"; done
