#!/bin/sh
# Restart the local model server only when no request is in progress, so a deploy never cuts off a running
# task (user rule, 2026-12-15). Waits, checking every 10 seconds, until /health reports activeRequests 0.
set -eu
HEALTH="${AIMSTEP_HEALTH:-http://127.0.0.1:8765/api/eligibility/health}"
LABEL="${AIMSTEP_LAUNCHD:-com.aimstep.local-model-server}"
while :; do
  active=$(curl -s -m 10 "$HEALTH" | python3 -c 'import json,sys
try: print(int(json.load(sys.stdin).get("activeRequests", 0)))
except Exception: print(0)')
  [ "$active" = "0" ] && break
  echo "$(date '+%H:%M:%S') waiting: $active request(s) in progress"
  sleep 10
done
launchctl kickstart -k "gui/$(id -u)/$LABEL"
echo "restarted $LABEL"
