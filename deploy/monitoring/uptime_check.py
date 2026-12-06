"""Uptime check for hr.balajione.dev, run every 5 minutes by EventBridge Scheduler.

Fails (raises) when the API health endpoint or the web app is down, so the
CloudWatch alarm on this function's Errors metric emails the alert topic.
Each check is retried once after a short pause to ride out a single blip,
for example the few seconds of a deploy restart.

See deploy/monitoring/README.md.
"""

import json
import os
import time
import urllib.error
import urllib.request

BASE_URL = os.environ.get("BASE_URL", "https://hr.balajione.dev").rstrip("/")
TIMEOUT_SECONDS = int(os.environ.get("TIMEOUT_SECONDS", "10"))
RETRY_PAUSE_SECONDS = int(os.environ.get("RETRY_PAUSE_SECONDS", "10"))


def _get(path):
    request = urllib.request.Request(BASE_URL + path, headers={"User-Agent": "orbithr-uptime-check"})
    with urllib.request.urlopen(request, timeout=TIMEOUT_SECONDS) as response:
        return response.status, response.read(200_000).decode("utf-8", "replace")


def check_api():
    status, body = _get("/api/health")
    if status != 200:
        return f"/api/health returned HTTP {status}"
    try:
        health = json.loads(body)
    except ValueError:
        return "/api/health did not return JSON"
    if health.get("status") != "OK" or health.get("database") != "CONNECTED":
        return f"/api/health unhealthy: status={health.get('status')} database={health.get('database')}"
    return None


def check_web():
    status, body = _get("/")
    if status != 200:
        return f"/ returned HTTP {status}"
    if 'id="root"' not in body:
        return "/ did not serve the OrbitHR web app"
    return None


def _run(check):
    try:
        return check()
    except urllib.error.HTTPError as err:
        return f"HTTP {err.code} from {err.url}"
    except Exception as err:  # timeouts, DNS, TLS, connection refused
        return f"{type(err).__name__}: {err}"


def handler(event, context):
    failures = []
    for check in (check_api, check_web):
        problem = _run(check)
        if problem:
            time.sleep(RETRY_PAUSE_SECONDS)
            problem = _run(check)
        if problem:
            failures.append(problem)

    if failures:
        raise RuntimeError("OrbitHR is DOWN: " + "; ".join(failures))
    print({"ok": True, "base_url": BASE_URL})
    return {"ok": True}
