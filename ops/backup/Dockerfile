# Servicio de respaldo lógico (pg_dump) para Railway — se ejecuta como cron diario.
# Sube el respaldo comprimido a un bucket compatible con S3 (independiente de Railway y de GitHub).
FROM postgres:16-alpine
RUN apk add --no-cache aws-cli bash
COPY ops/backup/backup.sh /backup.sh
RUN chmod +x /backup.sh
CMD ["/backup.sh"]
