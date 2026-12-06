# Production monitoring and alerts

All alerts email the SNS topic `orbithr-backup-alerts` (eu-north-1). Despite its
name, it carries every production alert: backups, uptime, server and database.
Created 2026-12-06.

## Uptime check

A Lambda checks the site every 5 minutes and fails if either check fails twice,
10 seconds apart:

- `GET /api/health` must return 200 with `status: OK` and `database: CONNECTED`
- `GET /` must return 200 and serve the web app (`id="root"`)

| Piece | Name |
|---|---|
| Lambda (Python 3.12) | `orbithr-uptime-check` (code: `uptime_check.py`; async retries off) |
| Schedule | EventBridge Scheduler `orbithr-uptime-check`, `rate(5 minutes)` |
| Lambda role | `OrbitHR-Uptime-Check-Lambda` (write its own logs only) |
| Scheduler role | `OrbitHR-Uptime-Check-Scheduler` (invoke this function only) |

Logs: CloudWatch log group `/aws/lambda/orbithr-uptime-check`; a failure's message
names the failing URL and the error.

## Alarms

| Alarm | Fires when | Automatic action |
|---|---|---|
| `orbithr-site-down` | Uptime check failed 2 runs in a row (~10 min) | Email; also emails when back up |
| `orbithr-uptime-check-not-running` | Uptime check not invoked for 1 hour | Email |
| `orbithr-ec2-system-check` | EC2 system status check fails 2 min (AWS host problem) | **Recover** the instance onto healthy hardware (same disk, IP and ID), email |
| `orbithr-ec2-instance-check` | EC2 instance status check fails 3 min (OS not responding) | **Reboot** the instance, email |
| `orbithr-rds-low-storage` | `hrms-database` free storage below 2 GB | Email |
| `orbithr-rds-daily-snapshot-errors` / `-not-running` | Backup job problems | Email (see `deploy/backup/README.md`) |

Not covered: the EC2 server's own disk filling up or memory pressure (would need
the CloudWatch agent). A full disk usually makes the site fail, which the uptime
check then catches.

## Test an alert

```sh
aws cloudwatch set-alarm-state --alarm-name orbithr-site-down --state-value ALARM \
  --state-reason "test" --profile orbithr-local --region eu-north-1
```

`orbithr-local` (the deploy user) may only read alarms; changing alarm state or
any resource above needs an administrator (root, or an admin profile).

## Update the uptime check code

```powershell
Copy-Item deploy\monitoring\uptime_check.py $env:TEMP\lambda_function.py
Compress-Archive -Force $env:TEMP\lambda_function.py $env:TEMP\fn.zip
aws lambda update-function-code --profile <admin-profile> --region eu-north-1 `
  --function-name orbithr-uptime-check --zip-file fileb://$env:TEMP/fn.zip
```

## Cost

Within the free tier: about 8,640 Lambda runs a month (1M free), Scheduler runs
(14M free), and 7 alarms (10 free).
