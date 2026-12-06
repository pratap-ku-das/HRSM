# Production database: daily snapshots (7 days)

The AWS account is on the Free Tier plan, which limits automated RDS backup
retention to 1 day. To keep 7 days, a scheduled Lambda takes a manual snapshot
of `hrms-database` every day and deletes its own snapshots after 7 days.

| Piece | Name | Notes |
|---|---|---|
| Lambda | `orbithr-rds-daily-snapshot` (eu-north-1, Python 3.12) | Code: `rds_daily_snapshot.py` |
| Schedule | EventBridge Scheduler `orbithr-rds-daily-snapshot` | `cron(0 3 * * ? *)` Asia/Kolkata, 3 retries |
| Lambda role | `OrbitHR-RDS-Snapshot-Lambda` | Create snapshots of `hrms-database`; delete only `hrms-database-daily-*` |
| Scheduler role | `OrbitHR-RDS-Snapshot-Scheduler` | Invoke this one function only |
| Alerts | SNS `orbithr-backup-alerts` + 2 CloudWatch alarms | See Alerts below |

Snapshots are named `hrms-database-daily-YYYY-MM-DD-HHMM` (UTC). Other manual
snapshots, such as pre-deploy ones, are never deleted by the job. The DB's own
backup window is 03:41–04:11 UTC; the job runs at 21:30 UTC, well clear of it.


## Alerts

Email alerts go to the SNS topic `orbithr-backup-alerts` (eu-north-1). The email
subscription must be confirmed once from the link AWS sends.

| Alarm | Fires when |
|---|---|
| `orbithr-rds-daily-snapshot-errors` | The Lambda fails, or a daily snapshot from the last 2 days ended in `failed` |
| `orbithr-rds-daily-snapshot-not-running` | The Lambda has not been invoked in 24 hours (schedule disabled or broken) |

To send a test email: `aws cloudwatch set-alarm-state --alarm-name orbithr-rds-daily-snapshot-errors --state-value ALARM --state-reason test --profile orbithr-local --region eu-north-1`
(it returns to normal at the next evaluation).

## Check it is working

```sh
aws rds describe-db-snapshots --profile orbithr-local --region eu-north-1 \
  --db-instance-identifier hrms-database --snapshot-type manual \
  --query 'DBSnapshots[?starts_with(DBSnapshotIdentifier,`hrms-database-daily-`)].[DBSnapshotIdentifier,Status]' --output table
```

Logs: CloudWatch log group `/aws/lambda/orbithr-rds-daily-snapshot`.

## Update the code

```powershell
Copy-Item deploy\backup\rds_daily_snapshot.py $env:TEMP\lambda_function.py
Compress-Archive -Force $env:TEMP\lambda_function.py $env:TEMP\fn.zip
aws lambda update-function-code --profile orbithr-local --region eu-north-1 `
  --function-name orbithr-rds-daily-snapshot --zip-file fileb://$env:TEMP/fn.zip
```

## Restore

Restoring creates a **new** instance; the running database is not touched.

```sh
aws rds restore-db-instance-from-db-snapshot --profile orbithr-local --region eu-north-1 \
  --db-instance-identifier hrms-database-restore --db-snapshot-identifier <snapshot-id> \
  --db-instance-class db.t4g.micro
```

Then check the data and point `DATABASE_URL` in `/home/ec2-user/orbithr-shared/.env`
at the new endpoint (or rename instances) and restart `orbithr.service`.

## If the account moves to a paid plan

Set `--backup-retention-period 7` on `hrms-database`, then remove the schedule, the two alarms, the SNS topic,
the Lambda and the two roles, and delete the `hrms-database-daily-*` snapshots
once they are no longer needed.
