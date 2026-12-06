#!/usr/bin/env bash
# Respaldo manual local: npm run backup  (requiere pg_dump 16+ y DATABASE_URL)
set -euo pipefail
: "${DATABASE_URL:?Falta DATABASE_URL}"
mkdir -p backups
FILE="backups/ontime-$(date -u +%Y-%m-%dT%H-%M-%SZ).dump"
pg_dump --format=custom --no-owner --no-privileges --compress=9 --file="$FILE" "$DATABASE_URL"
pg_restore --list "$FILE" > /dev/null
echo "Respaldo creado y verificado: $FILE"
echo "Restaurar en una BD vacía:  pg_restore --no-owner --no-privileges -d \"\$DATABASE_URL_DESTINO\" $FILE"
