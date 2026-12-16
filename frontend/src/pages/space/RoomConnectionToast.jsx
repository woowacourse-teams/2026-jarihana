import { useEffect, useState } from "react";
import { CircleAlert, CircleCheck, LoaderCircle, WifiOff } from "lucide-react";
import { ClubhouseNotice } from "./ClubhouseNotice.jsx";
import "./room-connection-toast.css";

function connectionNotice(status, layoutPending, layoutError, recovered) {
  switch (status.status) {
    case "error":
      return { tone: "error", icon: CircleAlert, message: status.error?.message || "아지트에 연결하지 못했어요." };
    case "reconnecting":
      return { icon: WifiOff, message: "연결이 끊겼어요", detail: "자동으로 다시 연결하는 중이에요." };
    case "syncing":
      return { icon: LoaderCircle, message: "아지트 상태를 맞추고 있어요" };
    case "connecting":
      return { icon: LoaderCircle, message: "아지트에 연결 중" };
    default:
      if (layoutPending) return { icon: LoaderCircle, message: "새 가구 배치를 불러오는 중" };
      if (layoutError) return { tone: "error", icon: CircleAlert, message: layoutError };
      if (recovered) return { tone: "success", icon: CircleCheck, message: "다시 연결됐어요" };
      return null;
  }
}

export function RoomConnectionToast({ status, layoutPending = false, layoutError }) {
  const [wasDisconnected, setWasDisconnected] = useState(false);
  if (status.status === "reconnecting" && !wasDisconnected) setWasDisconnected(true);
  if (status.status === "error" && wasDisconnected) setWasDisconnected(false);
  const recovered = wasDisconnected && status.status === "connected";
  useEffect(() => {
    if (!recovered) return undefined;
    const timer = setTimeout(() => setWasDisconnected(false), 3500);
    return () => clearTimeout(timer);
  }, [recovered]);

  const notice = connectionNotice(status, layoutPending, layoutError, recovered);
  return <ClubhouseNotice className="room-connection-toast" role="status" aria-live="polite" aria-atomic="true"
    data-visible={Boolean(notice)} data-state={status.status} {...notice} />;
}
