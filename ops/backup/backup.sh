#!/usr/bin/env bash
# Respaldo lógico de la base de datos de ON TIME by Ancla.
# Variables requeridas:
#   DATABASE_URL              (referencia a ${{Postgres.DATABASE_URL}})
#   BACKUP_S3_BUCKET          nombre del bucket (S3, Cloudflare R2, Backblaze B2, bucket de Railway…)
#   AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY
# Opcionales:
#   BACKUP_S3_ENDPOINT        endpoint S3 compatible (obligatorio si no es AWS)
#   AWS_DEFAULT_REGION        (por defecto us-east-1)
#   BACKUP_PREFIX             carpeta dentro del bucket (por defecto ontime/)
#   BACKUP_RETENTION_DAYS     días a conservar (por defecto 30)
set -euo pipefail
: "${DATABASE_URL:?Falta DATABASE_URL}"
: "${BACKUP_S3_BUCKET:?Falta BACKUP_S3_BUCKET: configure un bucket de respaldo (no se simula el respaldo)}"
PREFIX="${BACKUP_PREFIX:-ontime/}"
STAMP="$(date -u +%Y-%m-%dT%H-%M-%SZ)"
FILE="/tmp/ontime-${STAMP}.dump"
ENDPOINT_ARGS=()
[ -n "${BACKUP_S3_ENDPOINT:-}" ] && ENDPOINT_ARGS=(--endpoint-url "$BACKUP_S3_ENDPOINT")
export AWS_DEFAULT_REGION="${AWS_DEFAULT_REGION:-us-east-1}"

echo "[backup] Generando respaldo ${STAMP}…"
pg_dump --format=custom --no-owner --no-privileges --compress=9 --file="$FILE" "$DATABASE_URL"
SIZE=$(du -h "$FILE" | cut -f1)
pg_restore --list "$FILE" > /dev/null   # verifica que el archivo sea legible
echo "[backup] Respaldo verificado (${SIZE}). Subiendo…"
aws s3 cp "$FILE" "s3://${BACKUP_S3_BUCKET}/${PREFIX}ontime-${STAMP}.dump" "${ENDPOINT_ARGS[@]}"
rm -f "$FILE"

# Retención
DAYS="${BACKUP_RETENTION_DAYS:-30}"
CUTOFF=$(date -u -d "@$(( $(date +%s) - DAYS*86400 ))" +%Y-%m-%dT%H-%M-%SZ 2>/dev/null || date -u -v-"${DAYS}"d +%Y-%m-%dT%H-%M-%SZ)
aws s3 ls "s3://${BACKUP_S3_BUCKET}/${PREFIX}" "${ENDPOINT_ARGS[@]}" | awk '{print $4}' | while read -r key; do
  ts="${key#ontime-}"; ts="${ts%.dump}"
  if [[ -n "$ts" && "$ts" < "$CUTOFF" ]]; then
    aws s3 rm "s3://${BACKUP_S3_BUCKET}/${PREFIX}${key}" "${ENDPOINT_ARGS[@]}" && echo "[backup] Eliminado por retención: $key"
  fi
done
echo "[backup] OK"
