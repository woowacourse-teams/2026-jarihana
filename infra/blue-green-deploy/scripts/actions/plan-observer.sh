#!/usr/bin/env bash
set -euo pipefail
set +x

SCRIPT_DIR=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)
source "$SCRIPT_DIR/substeps.sh"

plan_observer_classify() {
  local jobs=$1 run=${2:-${GITHUB_RUN_ID:-}}
  [[ $run =~ ^[1-9][0-9]*$ ]] || return 1
  jq -e --argjson run "$run" '
    type=="object" and (.jobs|type)=="array" and (.total_count|type)=="number" and
    .total_count==(.total_count|floor) and .total_count==(.jobs|length) and .total_count<=100 and
    ([.jobs[].id]|unique|length)==.total_count and
    all(.jobs[]; .run_id==$run and (.name|type)=="string" and
      (.status=="queued" or .status=="in_progress" or .status=="completed" or .status=="waiting" or .status=="pending" or .status=="requested") and
      (.steps==null or (.steps|type)=="array"))
  ' <<< "$jobs" >/dev/null || return 1
  jq -er --argjson run "$run" '
    def named($pattern): (.name | test($pattern; "i"));
    def active($pattern; $step): ([.jobs[] | select(.run_id==$run and named($pattern) and .status=="in_progress") | (.steps // [])[] | select(.name==$step and .status=="in_progress")] | length) > 0;
    def completed($pattern): ([.jobs[] | select(.run_id==$run and named($pattern) and .status=="completed")] | length) > 0;
    def failed($pattern): ([.jobs[] | select(.run_id==$run and named($pattern) and .status=="completed" and (.conclusion != "success" and .conclusion != "skipped"))] | length) > 0;
    def plan_active: ([.jobs[] | select(.run_id==$run and named("(^| / )plan($| / )") and .status=="in_progress")] | length) > 0;
    def frontend_active: ([.jobs[] | select(.run_id==$run and named("(^| / )frontend-build($| / )") and .status=="in_progress")] | length) > 0;
    if completed("(^| / )deployment-result$") or failed("(^| / )resolve$") or failed("(^| / )frontend-build($| / )") then "stop"
    elif active("(^| / )resolve$"; "배포 환경과 입력 검증") then "101"
    elif active("(^| / )resolve$"; "변경 범위 결정") then "102"
    elif active("(^| / )resolve$"; "백엔드 이미지 digest 고정") then "103"
    elif frontend_active then "104"
    elif plan_active and (
      active("(^| / )plan($| / )"; "프론트엔드 artifact 디렉터리 준비") or
      active("(^| / )plan($| / )"; "동일 실행의 정확한 프론트엔드 artifact 받기")) then "104"
    elif active("(^| / )plan($| / )"; "배포 저널과 실제 상태를 확인하고 단계 실행") or completed("(^| / )plan($| / )") then "stop"
    else "0" end
  ' <<< "$jobs"
}

plan_observer_header() {
  local wanted=${1,,}
  awk -F: -v name="$wanted" 'tolower($1)==name {sub(/^[^:]*:[ \t]*/, ""); sub(/\r$/, ""); print; exit}' "$PLAN_HEADERS"
}

plan_observer_fetch_jobs() {
  local status etag remaining url
  local -a conditional_headers=()
  PLAN_BODY=$(mktemp); PLAN_HEADERS=$(mktemp)
  chmod 600 "$PLAN_BODY" "$PLAN_HEADERS"
  url="https://api.github.com/repos/$GITHUB_REPOSITORY/actions/runs/$GITHUB_RUN_ID/attempts/1/jobs?per_page=100"
  [[ -z $PLAN_ETAG ]] || conditional_headers+=(--header "If-None-Match: $PLAN_ETAG")
  status=$(printf 'header = "Authorization: Bearer %s"\n' "$GH_TOKEN" |
    curl -q --config - --silent --noproxy '*' --proto '=https' --max-redirs 0 \
      --connect-timeout 3 --max-time 10 --max-filesize 2097152 \
      --header 'Accept: application/vnd.github+json' --header 'X-GitHub-Api-Version: 2022-11-28' \
      "${conditional_headers[@]}" --dump-header "$PLAN_HEADERS" --output "$PLAN_BODY" \
      --write-out '%{http_code}' "$url") || status=000

  if [[ $status == 304 && -n ${PLAN_JOBS:-} ]]; then
    rm -f -- "$PLAN_BODY" "$PLAN_HEADERS"
    PLAN_BODY=; PLAN_HEADERS=; return 0
  fi
  if [[ $status != 200 ]] || (( $(wc -c < "$PLAN_BODY") > 2097152 )); then
    rm -f -- "$PLAN_BODY" "$PLAN_HEADERS"
    PLAN_BODY=; PLAN_HEADERS=; return 1
  fi
  remaining=$(plan_observer_header x-ratelimit-remaining)
  if [[ $remaining =~ ^[0-9]+$ ]] && (( remaining<930 )); then
    rm -f -- "$PLAN_BODY" "$PLAN_HEADERS"
    PLAN_BODY=; PLAN_HEADERS=; return 2
  fi
  etag=$(plan_observer_header etag)
  if [[ $etag =~ ^\"[A-Za-z0-9_-]{1,200}\"$ ]]; then PLAN_ETAG=$etag; fi
  PLAN_JOBS=$(cat -- "$PLAN_BODY")
  rm -f -- "$PLAN_BODY" "$PLAN_HEADERS"
  PLAN_BODY=; PLAN_HEADERS=
  jq -e --argjson run "$GITHUB_RUN_ID" '
    .total_count==(.jobs|length) and .total_count<=100 and
    all(.jobs[]; .run_id==$run and (.id|type)=="number" and (.name|type)=="string" and
      (.status|IN("queued","in_progress","completed","waiting","pending","requested")) and
      ((.steps==null) or (.steps|type)=="array"))
  ' <<< "$PLAN_JOBS" >/dev/null
}

plan_observer_main() {
  [[ ${ENVIRONMENT:-} == prod && ${BG_MODE:-} == deploy && ${GITHUB_REPOSITORY:-} == woowacourse-teams/2026-jarihana &&
     ${GITHUB_RUN_ID:-} =~ ^[1-9][0-9]*$ && ${GITHUB_RUN_ATTEMPT:-} == 1 &&
     ${GH_TOKEN:-} =~ ^[A-Za-z0-9_.-]+$ &&
     ${BG_CONTROL_REF:-} =~ ^refs/tags/deployment-control-[A-Za-z0-9._-]+$ ]] || return 0

  RUN_ID=$GITHUB_RUN_ID
  bg_substep_init plan-observer
  [[ $BG_SUBSTEP_ENABLED == true ]] || return 0
  trap bg_substep_cleanup EXIT
  trap 'exit 0' INT TERM HUP

  local started=$SECONDS state fetch_status
  PLAN_ETAG=; PLAN_JOBS=; PLAN_BODY=; PLAN_HEADERS=
  while (( SECONDS-started<1740 )); do
    fetch_status=0
    plan_observer_fetch_jobs || fetch_status=$?
    if (( fetch_status==2 )); then
      bg_substep_set 0
      printf '::warning::Optional plan observer stopped before the deployment API reserve was reached.\n'
      return 0
    elif (( fetch_status!=0 )); then
      bg_substep_set 0
      printf '::warning::Optional plan observer could not read workflow step status; deployment continues without this signal.\n'
      return 0
    fi
    state=$(plan_observer_classify "$PLAN_JOBS" "$RUN_ID") || {
      bg_substep_set 0
      printf '::warning::Optional plan observer received an incomplete workflow status response.\n'
      return 0
    }
    if [[ $state == stop ]]; then return 0; fi
    bg_substep_set "$state"
    sleep 8
  done
  bg_substep_set 0
  printf '::warning::Optional plan observer reached its time limit.\n'
}

if [[ ${BASH_SOURCE[0]} == "$0" ]]; then plan_observer_main "$@"; fi
