# Self-hosted deployment runner (Linux)

Status: **not yet registered** (requires access to the deployment server and repository admin rights).

## 1. Prepare the server (Ubuntu 22.04/24.04)

```bash
sudo apt-get update && sudo apt-get install -y git curl ca-certificates
curl -fsSL https://get.docker.com | sudo sh
sudo useradd -m -s /bin/bash geoattend && sudo usermod -aG docker geoattend
sudo mkdir -p /opt/geoattend && sudo chown geoattend: /opt/geoattend
sudo -iu geoattend
cp /path/to/filled/.env /opt/geoattend/.env && chmod 600 /opt/geoattend/.env   # production secrets live only here
```

## 2. Register the runner

GitHub → repository → *Settings → Actions → Runners → New self-hosted runner → Linux x64*. As `geoattend`:

```bash
mkdir -p ~/actions-runner && cd ~/actions-runner
# download and extract the runner package using the exact commands GitHub shows, then:
./config.sh --url https://github.com/<owner>/GeoFenced --token <registration-token> \
  --labels self-hosted,linux,geoattend-prod --name geoattend-prod --unattended
sudo ./svc.sh install geoattend && sudo ./svc.sh start
```

## 3. Protect it

- In *Settings → Actions → General*, set "Fork pull request workflows" to require approval, and do not allow workflows from
  forks to run on self-hosted runners.
- The workflow only targets this runner from the `deploy` job, which runs only on `push` to `main`. Pull-request jobs use
  GitHub-hosted `ubuntu-latest` runners.
- Create the `production` environment (*Settings → Environments*), restrict it to the `main` branch, and optionally
  require a reviewer before deployment.
- Keep the runner user out of `sudo` after setup; it needs only Docker access and `/opt/geoattend`.

## 4. Verify

Merge any small change to `main`. The `Deploy to production (self-hosted)` job should end with
`Deployment succeeded: commit <sha> is live and healthy`, and `curl http://127.0.0.1:<PUBLIC_PORT>/api/health` should report
the same `commitSha` as the latest commit on GitHub.
