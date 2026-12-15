import { useEffect, useMemo, useRef, useSyncExternalStore } from "react";
import { createNearbyMedia } from "../../features/group-space/realtime/nearbyMedia.js";
import { screenSharesOf } from "../../features/group-space/realtime/protocol.js";
import { createScreenShare } from "../../features/group-space/realtime/screenShare.js";
import { fitSeatedAvatar } from "./seatedAvatar.js";
import { walkFloorHeight } from "./roomNavigation.js";

const emptySubscription = () => () => {};

function useMediaController(create, runtime) {
  const controller = useMemo(() => create(runtime), [create, runtime]);
  useEffect(() => controller.observe(), [controller]);
  const media = useSyncExternalStore(controller.subscribe, controller.getState);
  return { controller, media };
}

export function useRoomMedia(runtime, room) {
  const screen = useMediaController(createScreenShare, runtime);
  const layout = useRef(room);
  useEffect(() => { layout.current = room; }, [room]);
  const nearbyRuntime = useMemo(() => runtime && {
    ...runtime,
    seatPosition: seat => fitSeatedAvatar(layout.current, seat)?.position,
    floorHeight: position => layout.current && walkFloorHeight(position, layout.current)
  }, [runtime]);
  const nearby = useMediaController(createNearbyMedia, nearbyRuntime);
  const shares = useSyncExternalStore(runtime?.store?.subscribe ?? emptySubscription, () => screenSharesOf(runtime?.store?.getState()));
  return { ...screen, shares, nearby };
}
