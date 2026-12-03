#!/usr/bin/env bash
set -euo pipefail
ROOT=$(cd "$(dirname "${BASH_SOURCE[0]}")/../../../.." && pwd)
source "$ROOT/infra/blue-green-deploy/scripts/actions/plan-observer.sh"

run=123
step_job() {
  local name=$1 step=$2 status=${3:-in_progress} conclusion=${4:-null}
  jq -cn --arg name "$name" --arg step "$step" --arg status "$status" --arg conclusion "$conclusion" --argjson run "$run" \
    '{id:1,run_id:$run,name:$name,status:$status,conclusion:(if $conclusion=="null" then null else $conclusion end),steps:[{name:$step,status:(if $status=="in_progress" then "in_progress" else "completed" end)}]}'
}
jobs() {
  local rows=()
  for row in "$@"; do rows+=("$row"); done
  jq -cn --argjson run "$run" --args '$ARGS.positional | map(fromjson) as $jobs | {total_count:($jobs|length),jobs:$jobs}' "${rows[@]}"
}
expect() {
  local expected=$1 payload=$2 actual
  actual=$(plan_observer_classify "$payload" "$run")
  [[ $actual == "$expected" ]] || { printf 'Expected %s, got %s\n' "$expected" "$actual" >&2; exit 1; }
}

expect 101 "$(jobs "$(step_job 'Backend Blue-Green Deployment / resolve' '배포 환경과 입력 검증')")"
expect 102 "$(jobs "$(step_job 'Backend Blue-Green Deployment / resolve' '변경 범위 결정')")"
expect 103 "$(jobs "$(step_job 'Backend Blue-Green Deployment / resolve' '백엔드 이미지 digest 고정')")"
expect 104 "$(jobs "$(step_job 'Backend Blue-Green Deployment / frontend-build / build' '프론트엔드 빌드')")"
expect 104 "$(jobs "$(step_job 'Backend Blue-Green Deployment / plan / phase' '동일 실행의 정확한 프론트엔드 artifact 받기')")"
expect stop "$(jobs "$(step_job 'Backend Blue-Green Deployment / plan / phase' '배포 저널과 실제 상태를 확인하고 단계 실행')")"
expect stop "$(jobs "$(step_job 'Backend Blue-Green Deployment / deployment-result' '결과 보고' completed success)")"
expect stop "$(jobs "$(step_job 'Backend Blue-Green Deployment / resolve' '변경 범위 결정' completed failure)")"
expect 0 "$(jobs "$(step_job 'Backend Blue-Green Deployment / resolve' '변경 범위 결정' completed success)")"

if plan_observer_classify '{"total_count":2,"jobs":[]}' "$run" >/dev/null 2>&1; then
  echo 'Expected incomplete job list rejection' >&2
  exit 1
fi
printf 'PASS GitHub Actions phase/step-to-substep mapping and fail-closed response shape\n'
