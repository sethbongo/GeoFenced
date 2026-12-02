# GitHub repository setup

Status: **to be done by a repository administrator** (the GitHub CLI was not available in the development environment and
nothing has been pushed yet).

## 1. Push the code

```bash
git push -u origin main
git push origin --all     # feature branches, if any
```

## 2. Main branch ruleset

*Settings → Rules → Rulesets → New branch ruleset* — target `main`:

- ✅ Restrict deletions
- ✅ Require a pull request before merging — required approvals: 1; dismiss stale approvals; require conversation resolution
- ✅ Require status checks to pass — require branches to be up to date; add the checks (they appear after the first run):
  `Backend (lint, types, tests, coverage)`, `Web (lint, types, tests, build)`, `Flutter (analyze, test, debug APK)`,
  `End-to-end (Docker Compose + Playwright)`
- ✅ Block force pushes
- Bypass list: empty (so required checks cannot be skipped accidentally)

## 3. Issues and project board

1. *Projects → New project → Board*, name "GeoAttend". Columns: **To do**, **In progress**, **Review**, **Done**.
2. Create issues per requirement group and link them to the board, for example:
   `Event management`, `Geofence configuration`, `QR attendance`, `Flutter mobile app`, `Reports and export`,
   `CI/CD and deployment`, `System documentation`, `User acceptance testing`, `Public HTTPS deployment`.
3. Work on feature branches named after the issue (`feature/geofence`, `feature/qr-attendance`, `fix/attendance-validation`,
   `docs/system-documentation`), open PRs that reference the issue (`Closes #12`), and let each team member commit with
   their own account.

## 4. Repository variables and secrets

- Variable `MOBILE_API_BASE_URL` (e.g. `https://attend.example.edu/api/v1`) — used by the mobile job when building the APK.
- No production secrets are needed in GitHub: the deploy job reads `/opt/geoattend/.env` on the server.

## 5. Release v1.0

After the final pipeline run on `main` succeeds and `/api/health` shows the release commit:

```bash
git tag -a v1.0.0 -m "GeoAttend v1.0"
git push origin v1.0.0
```

Then *Releases → Draft a new release* from `v1.0.0`; attach the `geoattend-debug-apk` artifact (or a signed release APK),
link the live URL, `/api/docs`, the documentation folder, and summarise test and evaluation results.

## 6. CI/CD demonstration for the defense

1. `git checkout -b feature/demo-change`; make a safe visible change (e.g. dashboard subtitle text); commit; push.
2. Open a PR → show the four checks running and passing.
3. Approve and merge → open *Actions* → show the `deploy` job on the self-hosted runner.
4. Open `/api/health` → show `commitSha` equals the merge commit shown on GitHub.
