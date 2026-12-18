import { useCallback, useRef, useState } from "react";
import { Armchair, Mic, MonitorPlay, MonitorUp, Music } from "lucide-react";
import { Button, Modal } from "../../shared/ui/index.js";

const STORAGE_KEY = "clubhouse-visit-discovery";
const FIRST_HINT_DISTANCE = 3;
const MUSIC_HINT_DISTANCE = 7;
const lessons = {
  media: {
    label: "통화·웹캠", action: "space_visit_guide_media_open", Icon: Mic, title: "가까운 사람과 통화하기",
    description: "대화 도구를 열면 마이크와 웹캠을 각각 켤 수 있어요. 켠 장치는 가까운 사람과 연결돼요. 같은 버튼에서 언제든 끌 수 있어요."
  },
  projector: {
    label: "빔프로젝터", action: "space_visit_guide_projector_open", Icon: MonitorPlay, title: "빔프로젝터로 같이 보기",
    description: "프로젝터 가까이에서 화면 공유 버튼을 누르고 브라우저 탭이나 창을 선택해요. 공유한 화면을 아지트에 있는 사람들이 함께 볼 수 있어요."
  },
  seat: {
    label: "좌석에 앉기", action: "space_visit_guide_seat_open", Icon: Armchair, title: "빈 좌석에 앉아 쉬기",
    description: "빈 좌석을 향해 앉기 버튼을 누르거나 E 키를 눌러요. 모바일에서는 빈 좌석을 직접 탭할 수도 있어요."
  },
  seatScreen: {
    label: "좌석 화면 공유", action: "space_visit_guide_seat_screen_open", Icon: MonitorUp, title: "앉은 자리에서 화면 같이 보기",
    description: "공유할 수 있는 자리에 앉으면 화면 공유하기 버튼이 떠요. 버튼을 누르거나 F 키를 누르고 공유할 탭이나 창을 선택해요."
  },
  music: {
    label: "음악 재생", action: "space_visit_guide_music_open", Icon: Music, title: "아지트에서 음악 듣기",
    description: "재생목록을 열고 재생할 곡을 골라요. 화면 위 음악 위젯에서 재생 중인 곡을 확인하고 조절할 수 있어요."
  }
};

function readProgress() {
  try {
    const result = JSON.parse(sessionStorage.getItem(STORAGE_KEY));
    return Array.isArray(result) ? result : null;
  } catch {
    return null;
  }
}

export function useVisitDiscovery() {
  const [seen, setSeen] = useState(readProgress);
  const [lesson, setLesson] = useState(null);
  const [scene, setScene] = useState(null);
  const [travelStage, setTravelStage] = useState(0);
  const travel = useRef(0);
  const active = seen !== null && Object.keys(lessons).some(kind => !seen.includes(kind));

  function save(next) {
    setSeen(next);
    try {
      if (next === null) sessionStorage.removeItem(STORAGE_KEY);
      else sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch { /* Guidance stays available when storage is blocked. */ }
  }

  function start() {
    travel.current = 0;
    setTravelStage(0);
    save([]);
  }

  function skip() {
    setLesson(null);
    save(null);
  }

  function finish() {
    setLesson(null);
    if (lesson && seen) save([...seen, lesson]);
  }

  const onTravel = useCallback((distance) => {
    const previous = travel.current;
    travel.current += distance;
    if (previous < MUSIC_HINT_DISTANCE && travel.current >= MUSIC_HINT_DISTANCE) setTravelStage(2);
    else if (previous < FIRST_HINT_DISTANCE && travel.current >= FIRST_HINT_DISTANCE) setTravelStage(1);
  }, []);

  const pending = (kind) => Boolean(active && kind && !seen.includes(kind));
  const choose = ({ media, music }) => {
    if (!active || lesson || travelStage === 0) return null;
    if (pending(scene)) return scene;
    if (media && pending("media")) return "media";
    if (music && travelStage >= 2 && pending("music")) return "musicWidget";
    return null;
  };

  function open(kind) {
    if (lesson || !pending(kind)) return false;
    setLesson(kind);
    return true;
  }

  return { active, lesson, choose, start, skip, finish, open, setScene, onTravel: active && travelStage < 2 ? onTravel : undefined };
}

export function VisitGuideAnchor({ kind, onOpen, align, children }) {
  const { label, Icon, action } = lessons[kind] ?? {};
  return <span className="clubhouse-visit-anchor" data-align={align} data-hint={Boolean(kind) || undefined}>
    {children}
    {kind && <button type="button" className="clubhouse-visit-hint" aria-label={`${label} 안내`} aria-haspopup="dialog"
      data-ph-capture-attribute-action={action} onClick={() => onOpen(kind)}>
      <Icon size={15} aria-hidden="true" />{label}
    </button>}
  </span>;
}

export function VisitGuideSkip({ onSkip, className }) {
  return <button type="button" className={className} data-ph-capture-attribute-action="space_visit_guide_skip"
    onClick={onSkip}>안내 건너뛰기</button>;
}

export function VisitGuideDialog({ kind, onClose, onSkip, onTry }) {
  const lesson = lessons[kind];
  return <Modal open={Boolean(lesson)} panelClassName="clubhouse-dialog clubhouse-visit-dialog"
    title={lesson?.title} description={lesson?.description} closeAction="space_visit_guide_close" onClose={onClose}>
    <div className="clubhouse-visit-dialog__actions">
      <VisitGuideSkip className="clubhouse-visit-skip" onSkip={onSkip} />
      <Button onClick={onTry || onClose}
        data-ph-capture-attribute-action={onTry ? "space_visit_guide_open_chat_tools" : "space_visit_guide_continue"}>{onTry ? "대화 도구 열기" : "계속 둘러보기"}</Button>
    </div>
  </Modal>;
}
