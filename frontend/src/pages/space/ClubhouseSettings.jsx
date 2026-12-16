import { useState } from "react";
import { Eye, Lightbulb, Music, RotateCcw, Users, Volume2 } from "lucide-react";
import { MenuRow, MenuSwitch } from "./ClubhouseMenu.jsx";
import { ClubhouseLayoutSettings } from "./ClubhouseLayoutSettings.jsx";
import { NearbyCallSettings } from "./NearbyMediaControls.jsx";
import { ROOM_LIGHT_TOGGLE_ACTION } from "./clubhouseInteractions.js";

export function ClubhouseSettings({
  view, onViewChange, onResetView, lighting, postProcessingControl, music, effects, layout, onLayoutChange, nearby
}) {
  const [audio, setAudio] = useState(false);
  return <>
    <div className="clubhouse-menu-segments" role="group" aria-label="설정 종류">
      <button type="button" aria-pressed={!audio} data-ph-capture-attribute-action="space_play_view_tab"
        onClick={() => setAudio(false)}>화면</button>
      <button type="button" aria-pressed={audio} data-ph-capture-attribute-action="space_nearby_settings_open"
        onClick={() => setAudio(true)}>{view ? "소리와 통화" : "소리"}</button>
    </div>
    {audio ? <>
      {music.change && <MenuSwitch icon={Music} label="음악" value={!music.value}
        action="group_music_mute" onClick={music.change} />}
      {effects.change && <MenuSwitch icon={Volume2} label="효과음" value={!effects.value}
        action="space_play_effects_mute" onClick={effects.change} />}
      {nearby?.media.enabled && <>
        <h3>주변 사람과 대화</h3>
        <NearbyCallSettings {...nearby} inline />
      </>}
    </> : <>
      {view && <div className="clubhouse-menu-segments clubhouse-menu-views" role="group" aria-label="시점">
        <button type="button" aria-pressed={view === "firstPerson"} data-ph-capture-attribute-action="space_mode_first_person"
          onClick={() => onViewChange("firstPerson")}><Eye aria-hidden="true" />1인칭</button>
        <button type="button" aria-pressed={view === "thirdPerson"} data-ph-capture-attribute-action="space_mode_third_person"
          onClick={() => onViewChange("thirdPerson")}><Users aria-hidden="true" />3인칭</button>
      </div>}
      <MenuRow icon={RotateCcw} title="시점 초기화" action="space_camera_reset" onClick={onResetView} />
      {lighting.change && <MenuSwitch icon={Lightbulb} label="전체 조명" value={lighting.value}
        action={ROOM_LIGHT_TOGGLE_ACTION} onClick={lighting.change} />}
      {postProcessingControl}
      {onLayoutChange && <ClubhouseLayoutSettings value={layout} onChange={onLayoutChange} />}
    </>}
  </>;
}
