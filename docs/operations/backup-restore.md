# Backup and restore

## Backup

```bash
ENV_FILE=/opt/geoattend/.env ./scripts/backup.sh /var/backups/geoattend
```

Creates `geoattend-<UTC timestamp>.dump` (PostgreSQL custom format, compressed) and a `.sha256` file; fails if the dump
is suspiciously small. Recommended schedule (cron on the server, user in the `docker` group):

```
30 2 * * * cd /opt/geoattend/app && ENV_FILE=/opt/geoattend/.env ./scripts/backup.sh /var/backups/geoattend >> /var/log/geoattend-backup.log 2>&1
```

Keep at least 14 daily copies and copy them off the server (backups contain personal data — store them encrypted and
restrict access, as required by RA 10173).

## Verify a backup (no impact on production)

```bash
./scripts/restore.sh backups/geoattend-YYYYMMDDTHHMMSSZ.dump geoattend_restore_test
```

Restores into a separate database and prints row counts for the main tables; compare them with the live database.
Drop the test database afterwards:
`docker compose exec db psql -U geoattend -d postgres -c 'DROP DATABASE geoattend_restore_test;'`

## Restore over production (disaster recovery)

```bash
docker compose stop api                       # stop writes
CONFIRM=yes ./scripts/restore.sh backups/geoattend-....dump
docker compose start api
curl -fsS http://127.0.0.1:<PUBLIC_PORT>/api/health
```

## Restore test record

| Item | Value |
|---|---|
| Date | 2026-12-02, 03:07 UTC (11:07 Asia/Manila) |
| Source | Live `geoattend` database of the local Docker deployment (commit `284c87a`) |
| Backup file | `backups/geoattend-20261202T030727Z.dump`, 59,343 bytes |
| Restore target | `geoattend_restore_test` (`pg_restore --clean --if-exists --no-owner --exit-on-error`) |
| Result | Success, no errors |

| Table | Live rows | Restored rows |
|---|---|---|
| users | 54 | 54 |
| events | 10 | 10 |
| geofences | 7 | 7 |
| qr_tokens | 44 | 44 |
| attendance_records | 25 | 25 |
| attendance_attempts | 58 | 58 |
| audit_logs | 79 | 79 |
