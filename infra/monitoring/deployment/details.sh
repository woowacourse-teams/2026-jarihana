#!/usr/bin/env bash
# Read-only projection of coordinator grants, not a claim about remote process execution.
observe_details() {
  local operations='["none","prepare","bootstrap","handoff","activate","observe","complete","stop","rollback","frontend-stage","frontend-publish","frontend-observe","frontend-recover"]'
  jq -cn --argjson journal "$JOURNAL" --argjson phase "$PHASE" --argjson lease "$LEASE" --argjson now "$BG_OBSERVABILITY_NOW" --argjson operations "$operations" '
    def stamp: if type=="number" and floor==. and .>0 and .<=($now+5) then . else -1 end;
    if $journal==null or $phase<0 then
      {operation:-1,scope:-1,issued:-1,deadline:-1,http_started:-1,http_finished:-1,stage:-1,run:-1}
    else $journal as $j |
      {operation:(if ($phase==0 or $phase==6 or $phase==8 or $phase==9) then 0
        elif $lease!=1 then -1
        elif $j.pending==null then 0
        else ($operations|index($j.pending.operation)) // -1 end),
       stage:(if $phase==0 then 0 elif ($phase==7 or $phase==8 or $phase==9) then -1
         elif ($phase==5 or $phase==6) then 8 elif $phase==4 then 7
         elif $j.pending.operation=="frontend-stage" then 1
         elif $j.pending.operation=="frontend-publish" then 5
         elif $j.pending.operation=="activate" then 6
         elif $phase==3 then 4 elif $phase==2 then 3 elif $phase==1 then 2 else -1 end),
       run:$j.run_id,
       scope:(if $j.mode=="bootstrap" then 3 elif $j.frontend_only==true then 1 elif $j.backend_only==true then 2 else 0 end),
       issued:(if $j.pending==null then -1 else ($j.pending.issued_at|stamp) end),
       deadline:(if $j.pending==null then -1 elif ($j.pending.deadline|type)=="number" and $j.pending.deadline>$now then $j.pending.deadline else -1 end),
       http_started:($j.http_observed_started_at|stamp),http_finished:($j.http_observed_finished_at|stamp)}
    end'
}
