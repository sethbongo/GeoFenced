# Rollback

## 1. Preferred: revert through the pipeline

```bash
git checkout main && git pull
git checkout -b fix/revert-<short-sha>
git revert <bad-merge-sha>        # use -m 1 for a merge commit
git push -u origin HEAD           # open a PR; checks run; merge
```

The merge to `main` triggers the normal deploy job, which verifies that `/api/health` reports the new (reverted) SHA.

## 2. Urgent: manual rollback on the server

```bash
cd /opt/geoattend/app
git fetch && git checkout <last-good-sha>
GIT_SHA=<last-good-sha> ENV_FILE=/opt/geoattend/.env ./scripts/deploy.sh
```

Afterwards, revert on `main` (step 1) so the next automatic deployment does not reintroduce the problem.

## 3. Rollback across a database migration

Prisma migrations are forward-only. If the bad release added a migration that older code cannot work with:

1. `docker compose stop api`
2. Restore the backup taken just before the deployment: `CONFIRM=yes ./scripts/restore.sh backups/<pre-deploy>.dump`
3. Check out and deploy the last good commit (step 2).

Data written between the backup and the rollback is lost; export it first if needed
(`docker compose exec db pg_dump ... --data-only -t attendance_records -t attendance_attempts`).

## 4. When the deploy job itself fails

`deploy.sh` exits non-zero, prints container status and logs, and the GitHub job is marked failed. Containers that started
successfully keep running; if the new API is unhealthy, run step 2 with the previous SHA (visible in the last successful
deploy job summary or `git log`).
