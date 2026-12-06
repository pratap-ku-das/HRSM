"""Daily manual snapshot of the production database, keeping the last 7 days.

The account is on the AWS Free Tier plan, which caps automated RDS backup
retention at 1 day. This Lambda takes one manual snapshot per day and deletes
its own snapshots once they are older than RETENTION_DAYS. It only ever
deletes manual snapshots whose name starts with SNAPSHOT_PREFIX, so
pre-deploy and other hand-made snapshots are never touched, and it always
keeps at least MIN_KEEP of its own snapshots even if they are old.

Runs daily from EventBridge Scheduler (see deploy/backup/README.md).
"""

import os
from datetime import datetime, timedelta, timezone

import boto3

DB_INSTANCE = os.environ.get("DB_INSTANCE", "hrms-database")
SNAPSHOT_PREFIX = os.environ.get("SNAPSHOT_PREFIX", "hrms-database-daily-")
RETENTION_DAYS = int(os.environ.get("RETENTION_DAYS", "7"))
MIN_KEEP = int(os.environ.get("MIN_KEEP", "7"))

rds = boto3.client("rds")


def _own_snapshots():
    snapshots = []
    paginator = rds.get_paginator("describe_db_snapshots")
    for page in paginator.paginate(DBInstanceIdentifier=DB_INSTANCE, SnapshotType="manual"):
        for snap in page["DBSnapshots"]:
            if snap["DBSnapshotIdentifier"].startswith(SNAPSHOT_PREFIX):
                snapshots.append(snap)
    return snapshots


def handler(event, context):
    now = datetime.now(timezone.utc)
    snapshot_id = SNAPSHOT_PREFIX + now.strftime("%Y-%m-%d-%H%M")

    rds.create_db_snapshot(
        DBInstanceIdentifier=DB_INSTANCE,
        DBSnapshotIdentifier=snapshot_id,
        Tags=[{"Key": "orbithr-backup", "Value": "daily"}],
    )

    # Only finished snapshots count toward what is kept; newest first.
    finished = sorted(
        (s for s in _own_snapshots() if s.get("Status") == "available" and s.get("SnapshotCreateTime")),
        key=lambda s: s["SnapshotCreateTime"],
        reverse=True,
    )
    cutoff = now - timedelta(days=RETENTION_DAYS)
    deleted = []
    for snap in finished[MIN_KEEP:]:
        if snap["SnapshotCreateTime"] < cutoff:
            rds.delete_db_snapshot(DBSnapshotIdentifier=snap["DBSnapshotIdentifier"])
            deleted.append(snap["DBSnapshotIdentifier"])

    result = {"created": snapshot_id, "deleted": deleted, "kept": len(finished) - len(deleted)}
    print(result)

    # A snapshot can fail after create_db_snapshot returned. Report recent failures as a
    # Lambda error so the CloudWatch alarm on Errors sends an email.
    recent = now - timedelta(days=2)
    failed = [
        s["DBSnapshotIdentifier"]
        for s in _own_snapshots()
        if s.get("Status") == "failed" and s.get("SnapshotCreateTime", now) >= recent
    ]
    if failed:
        raise RuntimeError(f"Daily snapshot(s) failed: {failed}")
    return result
