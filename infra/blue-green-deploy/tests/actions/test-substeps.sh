#!/usr/bin/env bash
set -euo pipefail
[[ $(uname -s) == Linux ]] || { echo 'Linux process identity fixture required' >&2; exit 1; }
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)
source "$ROOT/infra/blue-green-deploy/scripts/actions/substeps.sh"
T=$(mktemp -d)
trap 'bg_substep_cleanup; rm -rf "$T"' EXIT
ENVIRONMENT=prod; RUN_ID=123
BG_SUBSTEP_DIRECTORY="$T/missing"
bg_substep_init coordinator
[[ $BG_SUBSTEP_ENABLED == false ]]
bg_substep_set 204
mkdir "$T/markers"; BG_SUBSTEP_DIRECTORY="$T/markers"
bg_substep_init app-B
[[ $BG_SUBSTEP_ENABLED == true ]]
bg_substep_set 204
file="$T/markers/prod-app-B.prom"
grep -q '^jarihana_deployment_substep_code{environment="prod",actor="app-B"} 204$' "$file"
grep -q '^jarihana_deployment_substep_run{environment="prod",actor="app-B"} 123$' "$file"
bg_substep_set 999
[[ $(cat "$T/markers/prod-app-B.code") == 204 ]]
# A stale generation must neither refresh nor clear a subsequent operation's file.
printf 'new-operation\n' > "$T/markers/prod-app-B.owner"
before=$(sha256sum "$file")
bg_substep_set 0; bg_substep_refresh
[[ $(sha256sum "$file") == "$before" ]]
bg_substep_cleanup
bg_substep_init plan-observer
[[ $BG_SUBSTEP_ENABLED == true ]]
bg_substep_set 102
grep -q '^jarihana_deployment_substep_code{environment="prod",actor="plan-observer"} 102$' "$T/markers/prod-plan-observer.prom"
grep -q '^jarihana_deployment_substep_run{environment="prod",actor="plan-observer"} 123$' "$T/markers/prod-plan-observer.prom"
bg_substep_cleanup
# Telemetry preserves ordinary errexit and exit status.
export ROOT T
set +e
bash -c 'set -euo pipefail; source "$ROOT/infra/blue-green-deploy/scripts/actions/substeps.sh"; ENVIRONMENT=prod; RUN_ID=124; BG_SUBSTEP_DIRECTORY="$T/markers"; bg_substep_init coordinator; trap bg_substep_cleanup EXIT; bg_substep_set 404; false; touch "$T/should-not-exist"'
status=$?
set -e
[[ $status == 1 && ! -e "$T/should-not-exist" ]]
grep -q '^jarihana_deployment_substep_code{environment="prod",actor="coordinator"} 0$' "$T/markers/prod-coordinator.prom"
# The heartbeat must not retain fd 9 after the deployment process dies.
bash -c 'set -euo pipefail; source "$ROOT/infra/blue-green-deploy/scripts/actions/substeps.sh"; ENVIRONMENT=prod; RUN_ID=125; BG_SUBSTEP_DIRECTORY="$T/markers"; exec 9>"$T/deployment.lock"; flock -x 9; bg_substep_init coordinator; bg_substep_set 703; echo "$BASHPID" > "$T/owner.pid"; exec sleep 30' &
owner=$!
for attempt in {1..50}; do [[ -f $T/owner.pid ]] && break; sleep 0.1; done
[[ -f $T/owner.pid ]]
kill -KILL "$owner"
wait "$owner" 2>/dev/null || true
flock -n "$T/deployment.lock" true
# PID identity changes on exec are deliberately allowed; death is cleared by the heartbeat.
for attempt in {1..50}; do
  if grep -q '^jarihana_deployment_substep_code{environment="prod",actor="coordinator"} 0$' "$T/markers/prod-coordinator.prom"; then break; fi
  sleep 0.1
done
grep -q '^jarihana_deployment_substep_code{environment="prod",actor="coordinator"} 0$' "$T/markers/prod-coordinator.prom"
printf 'PASS execution marker, disabled collector, invalid code, generation fencing, failure exit and deployment-lock release\n'
