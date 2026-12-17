import { capabilitiesFor, portableDefinition } from "../../features/group-space/furnitureCatalog.js";
import { projectorReservation } from "../../features/group-space/realtime/protocol.js";
import { CAPTURE, nearestSeat, WATER } from "./walkInteractions.js";
import { ROOM_LIGHT_TOGGLE_ACTION } from "./clubhouseInteractions.js";
import propSurfaceAnchors from "./propSurfaceAnchors.json";

const LABELS = { cup: "빈 컵", coffee: "아메리카노", latte: "라테", tea: "차", cookie: "쿠키", book: "책", camera: "카메라" };
const BOOKSHELF_PLACES = ["아래 선반 왼쪽", "아래 선반 오른쪽", "위 선반", "책장 위"];

function usableSurfaceSlotCount(kind) {
  const anchors = propSurfaceAnchors[kind];
  return Array.isArray(anchors) ? Math.min(capabilitiesFor(kind).surface?.slots ?? 0, anchors.length) : 0;
}

export function usableSurfaceAnchor(kind, slot) {
  return slot < usableSurfaceSlotCount(kind) ? propSurfaceAnchors[kind]?.[slot] : null;
}

function occupiedSeatSlots(target, state) {
  return new Set(state.participants.filter((actor) => actor.seat?.assetId === target.id).map((actor) => actor.seat.slot));
}

export function availableSeat(target, position, state, room) {
  const occupied = occupiedSeatSlots(target, state);
  if (!target.modelSeats) return nearestSeat(target, position, room, occupied)?.slot;
  if (target.aimedSeat) {
    const { slot } = target.aimedSeat;
    return occupied.has(slot) ? undefined : target.modelSeats[slot]?.slot;
  }
  const distance = seat => Math.hypot(seat.x - position.x, seat.z - position.z);
  return target.modelSeats.filter(seat => !occupied.has(seat.slot))
    .sort((a, b) => distance(a) - distance(b))[0]?.slot;
}

export function sharedInteractionTarget(target, state) {
  if (target.sharedItem || target.bed) return target.bed ? null : target;
  if (target.projector) {
    const share = projectorReservation(state);
    if (share?.assetId === target.id && !share.youtube && share.presenterMemberId === state.selfId) {
      return { ...target, label: "발표 종료", action: "space_screen_share_stop" };
    }
    return { ...target, label: share?.assetId === target.id && share.youtube ? "유튜브 같이보기" : "발표 스크린 열기", action: "space_projector_open",
      screenShareSettings: !share && Boolean(navigator.mediaDevices?.getDisplayMedia) &&
        process.env.APP_SCREEN_SHARE_SETTINGS_ENABLED === "true" };
  }
  const occupiedSlots = target.seatCount ? occupiedSeatSlots(target, state) : null;
  if (target.modelSeats?.every(seat => occupiedSlots.has(seat.slot))) return null;
  const definition = capabilitiesFor(target.item?.kind ?? target.id);
  const caps = definition.capabilities;
  if (!caps.length) return target.feature && target.feature !== "light" ? target : null;
  const asset = state.assets[target.id] ?? {};
  if (caps.length === 1 && caps[0] === "switchable" && (!target.feature || target.feature === "light")) {
    const name = target.feature === "light" ? "전체 조명" : "조명";
    return {
      ...target, label: `${name} ${asset.on === false ? "켜기" : "끄기"}`, action: ROOM_LIGHT_TOGGLE_ACTION,
      primaryChoice: { command: { action: "TOGGLE", assetId: target.id } }
    };
  }
  const actor = state.participants.find((entry) => entry.memberId === state.selfId);
  const held = state.items.find((entry) => entry.id === actor?.heldItemId);
  const canPlaceHeld = Boolean(portableDefinition(held?.kind));
  const choices = [];
  const producing = asset.production;
  const add = (id, label, command, action) => choices.push({ id, label, command: { assetId: target.id, ...command }, action });
  const openable = caps.includes("openable");
  const accessible = !openable || asset.open;
  if (accessible && definition.storage) {
    if (!held) for (const kind of definition.storage.kinds.filter(portableDefinition)) {
      add(`take-${kind}`, `${LABELS[kind] ?? kind} 꺼내기`, { action: "TAKE", kind }, "space_item_take");
    }
    if (canPlaceHeld && definition.storage.kinds.includes(held.kind) &&
      state.items.filter((item) => item.assetId === target.id && item.location === "STORAGE").length < definition.storage.capacity) {
      add("return", "물건 반납", { action: "RETURN", itemId: held.id }, "space_item_return");
    }
  }
  const slots = usableSurfaceSlotCount(target.item?.kind);
  const placedItems = state.items.filter((item) => item.assetId === target.id && item.location === "SURFACE" && item.slot < slots);
  const cup = portableDefinition("cup") && (held?.kind === "cup" ? held : placedItems.find((item) => item.kind === "cup"));
  if (accessible && definition.producer) {
    if (producing) add("cancel-production", `${LABELS[producing.kind] ?? "음료"} 준비 중 · 취소`, { action: "CANCEL_PRODUCTION" }, "space_production_cancel");
    else if (cup) for (const kind of definition.producer.kinds.filter(portableDefinition)) {
      add(`produce-${kind}`, `${LABELS[kind] ?? kind} 내리기`, { action: "PRODUCE", itemId: cup.id, kind }, "space_coffee_produce");
    }
  }
  if (slots) {
    for (let slot = 0; slot < slots; slot++) {
      const placed = placedItems.find((item) => item.slot === slot);
      const shelfLocation = target.item.kind === "bookshelf" ? BOOKSHELF_PLACES[slot] : undefined;
      const location = shelfLocation ?? (slots > 1 ? `${slot + 1}번째 자리` : "");
      if (canPlaceHeld && !placed) {
        add(`place-${slot}`, location ? `${location}에 놓기` : "위에 놓기",
          { action: "PLACE", slot, itemId: held.id }, "space_item_place");
      } else if (!held && placed && portableDefinition(placed.kind) && placed.id !== producing?.itemId) {
        const name = LABELS[placed.kind] ?? "물건";
        add(`pickup-${slot}`, location ? `${location}에서 ${name} 집기` : `${name} 집기`,
          { action: "PICKUP", itemId: placed.id }, "space_item_pick_up");
      }
    }
  }
  if (caps.includes("careable")) add(WATER.id, WATER.label, WATER.command, WATER.action);
  if (caps.includes("switchable")) add("toggle", asset.on === false ? "조명 켜기" : "조명 끄기", { action: "TOGGLE" }, ROOM_LIGHT_TOGGLE_ACTION);
  if (caps.includes("camera")) add(CAPTURE.id, CAPTURE.label, CAPTURE.command, CAPTURE.action);
  if (caps.length === 1 && caps[0] === "surface" && !choices.length) return null;

  let primaryChoice;
  if (openable) {
    primaryChoice = {
      label: asset.open ? "문 닫기" : "문 열기", action: "space_storage_toggle",
      command: { action: asset.open ? "CLOSE" : "OPEN", assetId: target.id }
    };
  } else if (!target.feature && caps.length === 1 && (caps[0] === "careable" || caps[0] === "camera")) {
    primaryChoice = choices.shift();
  }
  return {
    ...target, choices, carry: false, primaryChoice,
    ...(primaryChoice && { action: primaryChoice.action }),
    ...(occupiedSlots && { occupiedSlots }),
    hint: definition.producer && !cup ? "빈 컵을 들거나 기계 위에 놓고 사용해 주세요." : "지금 사용할 수 있는 물건이 없어요.",
    label: target.seatCount ? "앉기" : primaryChoice?.label ?? (choices.length ? "사용하기" : target.label)
  };
}
