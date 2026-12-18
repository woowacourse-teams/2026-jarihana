import { z } from "zod";
import { readAvatarAppearance } from "../../../../public/sparring-arena/src/avatar-appearance.js";

const id = z.string().min(1).max(160);
const point = z.object({ x: z.number().finite(), y: z.number().finite(), z: z.number().finite() });
const movement = z.object({ memberId: id, position: point, yaw: z.number().finite(),
  movedAt: z.number().finite().optional(), moveSeq: z.number().int().nonnegative().optional(),
  locomotion: z.enum(["idle", "walking", "running", "jumping"]) });
const participant = movement.extend({
  displayName: z.string().max(200), avatarColor: z.string().regex(/^#[\da-f]{6}$/i),
  avatarAppearance: z.unknown().transform(readAvatarAppearance).optional(),
  seat: z.object({ assetId: id, slot: z.number().int().nonnegative() }).nullable(),
  heldItemId: id.nullable(), pose: z.string().max(40),
  emote: z.object({ kind: z.string().max(40), startedAt: z.number(), expiresAt: z.number() }).nullable()
});
const itemState = z.object({ id, kind: z.string().max(40), holderId: id.nullable(),
  assetId: id.nullable(), slot: z.number().int().nonnegative().nullable(), remaining: z.number().min(0).max(1),
  velocity: point.nullable(), startedAt: z.number().nullable() });
const item = z.discriminatedUnion("location", [
  itemState.extend({ location: z.enum(["HELD", "WORLD", "THROWN"]), position: point }),
  itemState.extend({ location: z.enum(["SURFACE", "STORAGE"]), assetId: id, slot: z.number().int().nonnegative() })
]);
const playEvent = z.object({ id, actorId: id, at: z.number().finite(), position: point });
const playImpact = playEvent.extend({ targetId: id.nullish() });
const roomPlayEvent = z.discriminatedUnion("kind", [
  playImpact.extend({ kind: z.literal("PUNCH") }),
  playEvent.extend({ kind: z.literal("SNOWBALL_THROW"), velocity: point }),
  playImpact.extend({ kind: z.literal("SNOWBALL_END") })
]);
const context = {
  protocolVersion: z.literal(1), roomId: id, roomEpoch: id, connectionGeneration: id,
  layoutRevision: z.number().int().nonnegative(), controlSeq: z.number().int().nonnegative(),
  frameSeq: z.number().int().nonnegative(), serverTime: z.number().finite()
};
export const ROOM_CHAT_MAX_LENGTH = 200;
const screenShare = z.object({ assetId: id, shareId: id, presenterMemberId: id, status: z.enum(["PREPARING", "LIVE"]),
  seatSlot: z.number().int().nonnegative().optional(),
  youtube: z.object({ videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/), playing: z.boolean(),
    positionSeconds: z.number().nonnegative(), anchorTime: z.number().finite() }).optional() });
const noShares = Object.freeze([]);

export function screenSharesOf(state) {
  return state?.screenShares ?? (state?.screenShare ? [state.screenShare] : noShares);
}

export function hasSeatScreenShare(state, memberId) {
  return screenSharesOf(state).some(share => share.presenterMemberId === memberId && share.seatSlot !== undefined);
}

export function projectorReservation(state) {
  const shares = screenSharesOf(state);
  return shares.find(share => share.seatSlot === undefined) ?? shares.find(share => share.presenterMemberId === state?.selfId);
}

const state = z.object({ ...context, type: z.enum(["ROOM_SNAPSHOT", "ROOM_STATE"]), selfId: id,
  screenShare: screenShare.nullish(), screenShares: z.array(screenShare).max(200).optional(),
  catalogGeneration: z.number().int().nonnegative().optional(), roomChat: z.boolean().optional(), speedOnlyMovement: z.boolean().optional(),
  nearbyMedia: z.boolean().optional(), movementAck: z.boolean().optional(),
  roomPlay: z.boolean().optional(), playEvents: z.array(roomPlayEvent).max(200).optional(), snowballReturn: z.boolean().optional(),
  christmasDiscovery: z.string().regex(/^(gift|snowman)-[a-z0-9-]{1,40}$/).optional(),
  participants: z.array(participant).max(200), items: z.array(item).max(2000),
  assets: z.record(id, z.object({ open: z.boolean().optional(), on: z.boolean().optional(), wateredAt: z.number().optional(),
    production: z.object({ itemId: id, kind: z.string(), completesAt: z.number() }).passthrough().nullable().optional() }).passthrough()) });
const frame = z.object({ ...context, type: z.literal("MOVEMENT_FRAME"), participants: z.array(movement).max(200) });
const result = z.object({ type: z.literal("COMMAND_RESULT"), commandId: id, success: z.boolean(),
  code: z.string().nullable().optional(), message: z.string().nullable().optional() }).passthrough();
const error = z.object({ type: z.literal("ERROR"), code: z.string(), message: z.string(), retryable: z.boolean().optional() });
const control = z.object({ type: z.enum(["PONG", "ROOM_CLOSED"]), code: z.string().optional(), message: z.string().optional() }).passthrough();
const chat = z.object({ ...context, type: z.literal("ROOM_CHAT"), messageId: id, senderId: id,
  displayName: z.string().max(200), text: z.string().min(1).max(ROOM_CHAT_MAX_LENGTH), commandId: id.optional() });
const nearbyMedia = z.object({ ...context, type: z.literal("NEARBY_MEDIA"), mediaSeq: z.number().int().nonnegative(),
  peers: z.array(z.object({ memberId: id, sessionId: id, publishing: z.boolean() })).max(200).optional() });
const serverMessage = z.union([state, frame, result, error, control, chat, nearbyMedia]);

const MESSAGES = {
  NEARBY_MEDIA_UNAVAILABLE: "주변 영상·음성 대화를 사용할 수 없어요. 잠시 뒤 다시 시도해 주세요.",
  NEARBY_MEDIA_FORBIDDEN: "현재 아지트에서 영상·음성 대화를 사용할 수 없어요.",
  SCREEN_SHARE_BUSY: "내가 이미 공유 중이거나 발표 스크린을 다른 사람이 사용 중이에요.", SCREEN_SHARE_FORBIDDEN: "화면 공유를 사용할 권한이 없어요.",
  SCREEN_SHARE_NOT_FOUND: "이 발표는 이미 끝났어요.", SCREEN_SHARE_NOT_LIVE: "발표자가 화면을 준비하고 있어요.",
  SCREEN_SHARE_UNAVAILABLE: "화면 공유 서버를 사용할 수 없어요. 잠시 뒤 다시 시도해 주세요.",
  CHAT_INVALID_TEXT: `대화는 1~${ROOM_CHAT_MAX_LENGTH}자의 한 줄로 입력해 주세요.`,
  CHAT_RATE_LIMITED: "메시지를 너무 빨리 보냈어요. 잠시 뒤 다시 보내 주세요.",
  CHAT_UNAVAILABLE: "아지트 대화에 연결되지 않았어요.",
  TOO_FAR: "물건에 조금 더 가까이 가 주세요.", OCCUPIED: "다른 모임원이 앉아 있는 자리예요.",
  HANDS_FULL: "손에 든 물건을 먼저 내려놓아 주세요.", STORAGE_CLOSED: "문을 먼저 열어 주세요.",
  SEATED: "자리에서 일어난 뒤 다시 시도해 주세요.",
  STORAGE_EMPTY: "남아 있는 물건이 없어요.", SURFACE_FULL: "선반에 이미 물건이 있어요.",
  CUP_REQUIRED: "빈 컵을 먼저 준비해 주세요.", ITEM_REQUIRED: "이 자세에 필요한 물건을 먼저 들어 주세요.",
  ITEM_NOT_FOUND: "이 물건은 이미 옮겨졌거나 없어졌어요.", ASSET_NOT_FOUND: "가구가 바뀌었어요. 새 배치를 확인해 주세요.",
  COOLDOWN: "잠시 뒤 다시 사용할 수 있어요.", NOT_OWNER: "지금은 다른 모임원이 사용 중이에요.",
  BUSY: "앞선 동작을 처리하고 있어요.", STALE_ITEM: "물건 상태가 바뀌었어요. 다시 선택해 주세요.",
  LAYOUT_MISMATCH: "새 가구 배치를 불러오고 있어요.", ROOM_FULL: "아지트에 들어갈 수 있는 인원이 가득 찼어요.",
  LAYOUT_UPGRADE_REQUIRED: "이 도면은 함께 입장하기를 지원하지 않아요. 모임장이 꾸미기에서 테마를 다시 적용하고 저장하면 함께 입장할 수 있어요. 기존 가구 배치는 선택한 테마의 기본 배치로 바뀌어요.",
  REALTIME_UNAVAILABLE: "아지트에 자동으로 다시 연결하고 있어요.",
  ACCESS_DENIED: "현재 모임에 들어갈 권한이 없어요.", ACCESS_EXPIRED: "입장 권한이 만료됐어요. 다시 연결해 주세요.",
  CONNECTION_REPLACED: "다른 창에서 아지트에 접속했어요.", RATE_LIMITED: "동작이 너무 빨라요. 잠시 뒤 시도해 주세요."
};

export class RoomConnectionError extends Error {
  constructor(code, message) { super(MESSAGES[code] ?? message); this.name = "RoomConnectionError"; this.code = code; }
}

export function parseRoomMessage(raw) {
  if (typeof raw !== "string" || raw.length > 2 * 1024 * 1024) throw new RoomConnectionError("INVALID_MESSAGE", "공간 상태를 읽지 못했어요.");
  let value;
  try { value = JSON.parse(raw); } catch { throw new RoomConnectionError("INVALID_MESSAGE", "공간 상태를 읽지 못했어요."); }
  const parsed = serverMessage.safeParse(value);
  if (!parsed.success) throw new RoomConnectionError("PROTOCOL_MISMATCH", "공간 연결 형식이 달라요. 새로고침해 주세요.");
  return parsed.data;
}
