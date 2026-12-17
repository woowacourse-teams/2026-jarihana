import { useRef, useState } from "react";
import { Hand, Smile, Snowflake, X } from "lucide-react";

export function ClubhouseTool({ icon: Icon, label, action, caption, children, className = "", ...props }) {
  return <button type="button" className={`clubhouse-tool ${className}`} aria-label={label} title={label}
    data-ph-capture-attribute-action={action} {...props}>
    <Icon aria-hidden="true" />
    {caption && <span>{caption}</span>}
    {children}
  </button>;
}

export function ClubhousePlayTools({ touch, canGreet, canPlay, snow, onCommand, inert }) {
  const [open, setOpen] = useState(false);
  const trigger = useRef(null);

  function run(command) {
    setOpen(false);
    onCommand(command);
  }

  function closeOnEscape(event) {
    if (event.key !== "Escape" || !open) return;
    event.stopPropagation();
    setOpen(false);
    trigger.current?.focus();
  }

  const throwing = canPlay && snow;
  const held = <>
    <ClubhouseTool icon={Snowflake} label="눈 던지기" caption={touch ? "던지기" : "눈 던지기"} action="space_play_throw_snowball"
      onClick={() => run("play")} />
    <ClubhouseTool className="clubhouse-play-tools__secondary" icon={X} label="맨손으로 돌아가기" caption={touch && "맨손"} action="space_play_select_hand"
      aria-keyshortcuts="1" onClick={() => run("toggleSnowball")} />
  </>;
  return <div className="clubhouse-play-tools" data-guide-target="touch-actions" role="group" aria-label="놀이 도구"
    inert={inert}
    onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
    {!touch && <ClubhouseTool ref={trigger} onKeyDown={closeOnEscape} className="clubhouse-play-tools__trigger clubhouse-surface"
      icon={Smile} label="놀이" caption="놀이" action="space_play_tools_toggle" aria-expanded={open} onClick={() => setOpen(!open)} />}
    {(open || touch) && <div className="clubhouse-play-tools__choices clubhouse-surface" role="group" aria-label="놀이">
      {touch && throwing ? held : <>
        <ClubhouseTool className="clubhouse-play-tools__secondary" onKeyDown={closeOnEscape} icon={Hand} label="인사" caption="인사" action="space_member_greet"
          aria-keyshortcuts="H" disabled={!canGreet} onClick={() => run("greet")}>{!touch && <kbd>H</kbd>}</ClubhouseTool>
        {canPlay && <ClubhouseTool onKeyDown={closeOnEscape} icon={Snowflake} label={snow ? "눈 던지기" : "눈덩이"} caption={snow ? "던지기" : "눈덩이"}
          action={snow ? "space_play_throw_snowball" : "space_play_select_snowball"} aria-pressed={snow}
          aria-keyshortcuts={snow ? undefined : "2"} onClick={() => run(snow ? "play" : "toggleSnowball")}>
          {!touch && !snow && <kbd>2</kbd>}
        </ClubhouseTool>}
      </>}
    </div>}
    {throwing && !touch && !open && <div className="clubhouse-play-tools__held clubhouse-surface">{held}</div>}
  </div>;
}
