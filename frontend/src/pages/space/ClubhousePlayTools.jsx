import { Hand, HandFist, Snowflake, X } from "lucide-react";

export function ClubhouseTool({ icon: Icon, label, action, caption, children, className = "", ...props }) {
  return <button type="button" className={`clubhouse-tool ${className}`} aria-label={label} title={label}
    data-ph-capture-attribute-action={action} {...props}>
    <Icon aria-hidden="true" />
    {caption && <span>{caption}</span>}
    {children}
  </button>;
}

export function ClubhousePlayTools({ touch, canGreet, canPlay, snow, onCommand, inert }) {
  if (!touch) {
    const select = (value) => onCommand({ type: "selectPlayAction", value });
    return <div className="clubhouse-play-tools__choices clubhouse-play-hotbar clubhouse-surface"
      role="group" aria-label="놀이 도구" inert={inert} data-greet-only={!canPlay || undefined}>
      <ClubhouseTool icon={Hand} label="인사" caption="인사" action="space_member_greet"
        className="clubhouse-play-hotbar__slot" aria-keyshortcuts="H" disabled={!canGreet}
        onClick={() => onCommand("greet")}>
        <kbd aria-hidden="true">H</kbd>
      </ClubhouseTool>
      {canPlay && <>
        <button type="button" className="clubhouse-tool clubhouse-play-hotbar__slot" aria-pressed={!snow}
          aria-keyshortcuts="1" data-ph-capture-attribute-action="space_play_select_hand" onClick={() => select("PUNCH")}>
          <kbd aria-hidden="true">1</kbd>
          <HandFist aria-hidden="true" /><span>주먹</span>
        </button>
        <button type="button" className="clubhouse-tool clubhouse-play-hotbar__slot" aria-pressed={snow}
          aria-keyshortcuts="2" data-ph-capture-attribute-action="space_play_select_snowball" onClick={() => select("THROW_SNOWBALL")}>
          <kbd aria-hidden="true">2</kbd>
          <Snowflake aria-hidden="true" /><span>눈덩이</span>
        </button>
      </>}
    </div>;
  }

  const throwing = canPlay && snow;
  return <div className="clubhouse-play-tools" data-guide-target="touch-actions" role="group" aria-label="놀이 도구" inert={inert}>
    <div className="clubhouse-play-tools__choices clubhouse-surface" role="group" aria-label="놀이">
      {throwing ? <>
        <ClubhouseTool icon={Snowflake} label="눈 던지기" caption="던지기" action="space_play_throw_snowball"
          onClick={() => onCommand("play")} />
        <ClubhouseTool className="clubhouse-play-tools__secondary" icon={X} label="맨손으로 돌아가기" caption="맨손"
          action="space_play_select_hand" aria-keyshortcuts="1" onClick={() => onCommand("toggleSnowball")} />
      </> : <>
        <ClubhouseTool className="clubhouse-play-tools__secondary" icon={Hand} label="인사" caption="인사" action="space_member_greet"
          aria-keyshortcuts="H" disabled={!canGreet} onClick={() => onCommand("greet")} />
        {canPlay && <ClubhouseTool icon={Snowflake} label="눈덩이" caption="눈덩이" action="space_play_select_snowball"
          aria-pressed={false} aria-keyshortcuts="2" onClick={() => onCommand("toggleSnowball")} />}
      </>}
    </div>
  </div>;
}
