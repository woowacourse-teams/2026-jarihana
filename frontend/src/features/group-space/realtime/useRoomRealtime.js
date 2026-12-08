import { useEffect, useMemo, useSyncExternalStore } from "react";
import { createRoomConnection } from "./connection.js";
import { createRoomStore } from "./roomStore.js";

export function useRoomRealtime({ groupId, memberId, enabled, layoutRevision, onLayoutChange, onCatalogChange }) {
  const runtime = useMemo(() => {
    const store = createRoomStore();
    const connection = createRoomConnection({ groupId, store });
    return { memberId, store, connection };
  }, [groupId, memberId]);
  const status = useSyncExternalStore(runtime.store.subscribeStatus, runtime.store.getStatus, runtime.store.getStatus);
  const messages = useSyncExternalStore(runtime.store.subscribeChat, runtime.store.getChat, runtime.store.getChat);
  useEffect(() => {
    if (!enabled || !memberId) return undefined;
    runtime.connection.start();
    return () => runtime.connection.stop();
  }, [runtime, enabled, memberId]);
  useEffect(() => { runtime.connection.setLayoutRevision(layoutRevision); }, [runtime, layoutRevision]);
  useEffect(() => {
    if (status.layoutRevision === null || status.layoutRevision <= layoutRevision || !onLayoutChange) return undefined;
    onLayoutChange(status.layoutRevision);
    const retry = setInterval(() => onLayoutChange(status.layoutRevision), 3000);
    return () => clearInterval(retry);
  }, [status.layoutRevision, layoutRevision, onLayoutChange]);
  useEffect(() => {
    if (!enabled || !onCatalogChange) return undefined;
    let connectionGeneration;
    let catalogGeneration;
    return runtime.store.subscribe((state) => {
      if (!state.connectionGeneration ||
        (state.connectionGeneration === connectionGeneration && state.catalogGeneration === catalogGeneration)) return;
      connectionGeneration = state.connectionGeneration;
      catalogGeneration = state.catalogGeneration;
      void onCatalogChange();
    });
  }, [runtime, enabled, onCatalogChange]);
  return { runtime, status, messages };
}
