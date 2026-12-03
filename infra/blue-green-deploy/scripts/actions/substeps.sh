#!/usr/bin/env bash
# Optional execution telemetry. Failures here must never authorize, block or retry deployment actions.
bg_substep_emit_locked() {
  local code now temporary
  [[ $(cat "$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.owner" 2>/dev/null) == "$BG_SUBSTEP_GENERATION" ]] || return 0
  read -r code < "$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.code" || return 0
  [[ $code =~ ^[0-9]+$ ]] || return 0
  now=$(date +%s) || return 0
  temporary=$(mktemp "$BG_SUBSTEP_DIRECTORY/.sample.XXXXXX") || return 0
  if printf 'jarihana_deployment_substep_code{environment="%s",actor="%s"} %s\njarihana_deployment_substep_run{environment="%s",actor="%s"} %s\njarihana_deployment_substep_updated_timestamp_seconds{environment="%s",actor="%s"} %s\n' \
    "$ENVIRONMENT" "$BG_SUBSTEP_ACTOR" "$code" "$ENVIRONMENT" "$BG_SUBSTEP_ACTOR" "$RUN_ID" "$ENVIRONMENT" "$BG_SUBSTEP_ACTOR" "$now" > "$temporary" && chmod 644 "$temporary"; then
    mv -f "$temporary" "$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.prom" || rm -f "$temporary"
  else rm -f "$temporary"; fi
  return 0
}
bg_substep_set() {
  [[ ${BG_SUBSTEP_ENABLED:-false} == true ]] || return 0
  local code=${1:-0}
  case "$code" in 0|10[1-6]|20[1-5]|30[1-4]|40[1-4]|50[1-3]|60[1-3]|70[1-3]|80[1-6]) ;; *) return 0;; esac
  (
    exec 8>"$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.lock" || exit 0
    flock -w 1 8 || exit 0
    [[ $(cat "$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.owner" 2>/dev/null) == "$BG_SUBSTEP_GENERATION" ]] || exit 0
    printf '%s\n' "$code" > "$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.code" || exit 0
    bg_substep_emit_locked
  ) >/dev/null 2>&1 || true
  return 0
}
bg_substep_owner_token() {
  local value
  [[ -r /proc/$BG_SUBSTEP_OWNER/stat ]] || return 1
  read -r value < "/proc/$BG_SUBSTEP_OWNER/stat" || return 1
  value=${value##*) }
  set -- $value
  [[ ${1:-} != Z ]] || return 1
  printf '%s' "${20:-}"
}
bg_substep_refresh() {
  (
    exec 8>"$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.lock" || exit 0
    flock -w 1 8 || exit 0
    bg_substep_emit_locked
  ) >/dev/null 2>&1 || true
  return 0
}
bg_substep_init() {
  BG_SUBSTEP_ENABLED=false
  [[ ${ENVIRONMENT:-} == prod || ${ENVIRONMENT:-} == dev ]] || return 0
  [[ ${RUN_ID:-} =~ ^[1-9][0-9]*$ ]] || return 0
  BG_SUBSTEP_ACTOR=${1:-}
  case "$BG_SUBSTEP_ACTOR" in coordinator|app-A|app-B|plan-observer) ;; *) return 0;; esac
  BG_SUBSTEP_DIRECTORY=${BG_SUBSTEP_DIRECTORY:-/var/lib/jarihana-observability/substeps}
  [[ -d $BG_SUBSTEP_DIRECTORY && ! -L $BG_SUBSTEP_DIRECTORY && -O $BG_SUBSTEP_DIRECTORY && -w $BG_SUBSTEP_DIRECTORY ]] || return 0
  # Actors on a host have one deployment operation at a time under their existing deployment lock.
  BG_SUBSTEP_OWNER=$BASHPID
  BG_SUBSTEP_OWNER_TOKEN=$(bg_substep_owner_token) || return 0
  [[ -n $BG_SUBSTEP_OWNER_TOKEN ]] || return 0
  BG_SUBSTEP_GENERATION="$BG_SUBSTEP_OWNER-$BG_SUBSTEP_OWNER_TOKEN-$RUN_ID"
  (
    exec 8>"$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.lock" || exit 0
    flock -w 1 8 || exit 0
    printf '%s\n' "$BG_SUBSTEP_GENERATION" > "$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.owner"
    printf '0\n' > "$BG_SUBSTEP_DIRECTORY/$ENVIRONMENT-$BG_SUBSTEP_ACTOR.code"
  ) >/dev/null 2>&1 || return 0
  BG_SUBSTEP_ENABLED=true
  bg_substep_set 0
  (
    # Do not retain the deployment lock or the caller's standard streams.
    exec 9>&-
    while [[ $(bg_substep_owner_token) == "$BG_SUBSTEP_OWNER_TOKEN" ]]; do
      sleep 2
      bg_substep_refresh
    done
    bg_substep_set 0
  ) </dev/null >/dev/null 2>&1 &
  BG_SUBSTEP_HEARTBEAT=$!
  return 0
}
bg_substep_cleanup() {
  [[ ${BG_SUBSTEP_ENABLED:-false} == true && $BASHPID == "$BG_SUBSTEP_OWNER" ]] || return 0
  kill "$BG_SUBSTEP_HEARTBEAT" 2>/dev/null || true
  wait "$BG_SUBSTEP_HEARTBEAT" 2>/dev/null || true
  bg_substep_set 0
  BG_SUBSTEP_ENABLED=false
  return 0
}
