import { z } from "zod";
import { localDateTimeSchema } from "../../entities/common/schemas.js";
import { apiRequest } from "../../shared/api/index.js";
import { curveProfile } from "./curveProfile.js";

export const MAX_SPACE_BYTES = 2 * 1024 * 1024;

const blueprintRefSchema = z.object({ templateKey: z.string().min(1), version: z.number().int().positive() });
const bounds = z.object({ minX: z.number(), maxX: z.number(), minZ: z.number(), maxZ: z.number() }).passthrough();
const wall = z.object({ x: z.number(), z: z.number(), width: z.number(), depth: z.number() }).passthrough();
const nonemptyBounds = area => area.maxX > area.minX && area.maxZ > area.minZ;
const roundFrontWalkSurface = z.object({ shape: z.literal("roundFront"), x: z.number(), minZ: z.number(), arcStartZ: z.number(),
  halfWidth: z.number().positive(), radiusZ: z.number().positive(), height: z.number().positive()
}).refine(surface => surface.arcStartZ >= surface.minZ);
const rectWalkSurface = bounds.extend({ shape: z.literal("rect"), height: z.number().positive(),
  maxStepHeight: z.number().positive().optional() }).refine(nonemptyBounds);
const moundWalkSurface = z.object({ shape: z.literal("mound"), x: z.number(), z: z.number(),
  radiusX: z.number().positive(), radiusZ: z.number().positive(), height: z.number().positive() });
const obstacle = wall.extend({ width: z.number().positive(), depth: z.number().positive() });
const radialTop = z.object({ x: z.number(), z: z.number(), outerRadius: z.number().positive(),
  innerRadius: z.number().positive().optional() }).refine(shape => (shape.innerRadius ?? 0) < shape.outerRadius);
const walkFacility = z.union([
  bounds.extend({ level: z.literal(1).optional(), walkSurface: roundFrontWalkSurface.optional(),
    obstacle: obstacle.optional(), topHeight: z.number().positive().optional(), radial: radialTop.optional() })
    .refine(area => !area.radial || Boolean(area.topHeight)),
  z.object({ level: z.literal(1).optional(), walkSurface: z.union([rectWalkSurface, moundWalkSurface]), obstacle: obstacle.optional() }).passthrough()
]);
const fixedItem = z.object({
  id: z.string().min(1), kind: z.string().min(1), x: z.number(), z: z.number(), rotation: z.number().int().min(0).max(3)
}).passthrough();
const floorPoint = z.object({ x: z.number(), z: z.number() });
const seatAnchor = z.object({ floor: z.number(), surfaceY: z.number(), yaw: z.number() })
  .refine(seat => seat.surfaceY >= seat.floor && seat.surfaceY - seat.floor <= 1.5);
const geometrySchema = z.object({
  building: bounds.extend({ height: z.number() }), entrance: bounds, walls: z.array(wall), clearPaths: z.array(bounds),
  facilityWalk: z.array(walkFacility).optional(),
  groundElevation: z.number().optional(),
  groundWalkAreas: z.array(bounds.refine(nonemptyBounds)).min(1).optional(),
  groundObstacles: z.array(bounds.refine(nonemptyBounds)).optional(),
  mezzanine: bounds.extend({ height: z.number() }).optional(), stairs: bounds.extend({ height: z.number(), steps: z.number().int().positive(), ascendingToward: z.enum(["minZ", "maxZ"]).optional() }).optional(),
  mezzaninePaths: z.array(bounds).optional(), exterior: z.array(bounds).optional(),
  pillars: z.array(wall).optional(), railings: z.array(wall).optional(), stairRails: z.array(wall).optional(),
  handrails: z.array(z.object({
    id: z.string().min(1), points: z.array(z.tuple([z.number(), z.number(), z.number()])).min(2)
  })).optional(),
  island: z.object({ surface: bounds, walkable: bounds, bottomY: z.number() }).passthrough().optional(),
  terrace: bounds.extend({ fixtures: z.array(wall) }).optional(),
  seatAnchors: z.record(z.string().min(1), seatAnchor).optional(),
  galaxyMeetingRoom: z.boolean().optional(),
  grandstandCamera: floorPoint.extend({ targetX: z.number(), targetZ: z.number() }).optional(),
  floorLabels: z.array(floorPoint.extend({ title: z.string().min(1), elevation: z.number().optional(),
    yard: z.boolean().optional() })).optional(),
  fixedItems: z.array(fixedItem).refine(items => new Set(items.map(item => item.id)).size === items.length).optional()
}).passthrough().refine((geometry) => !geometry.mezzanine || (geometry.stairs && geometry.mezzaninePaths && geometry.pillars && geometry.railings && geometry.stairRails));
const spawnSchema = z.object({ x: z.number(), y: z.number().optional(), z: z.number() });
const initialRoomSchema = z.object({ template: z.string(), version: z.number().int(), items: z.array(z.object({}).passthrough()) }).passthrough();
const defaultAtmosphere = z.record(z.string(), z.unknown()).nullish();
export const pinnedBlueprintSchema = z.object({ blueprintRef: blueprintRefSchema, geometry: geometrySchema, spawn: spawnSchema, defaultAtmosphere });
const blueprintSchema = pinnedBlueprintSchema.extend({ defaultRoom: initialRoomSchema }).refine(blueprint => blueprint.blueprintRef.templateKey === blueprint.defaultRoom.template);

const themeCardsSchema = z.object({
  templates: z.array(z.object({
    id: z.string().min(1).max(32), name: z.string().min(1),
    description: z.string(), facility: z.string(), imageUrl: z.string().min(1).nullish()
  }))
});

export function fetchSpaceTemplates(signal) {
  return apiRequest("group-spaces/blueprints", { schema: themeCardsSchema, signal, cache: "no-cache" });
}

export function fetchDefaultSpaceBlueprint(templateKey) {
  return apiRequest(`group-spaces/blueprints/${encodeURIComponent(templateKey)}/default`, { schema: blueprintSchema });
}

const assetKinds = z.array(z.string());
const slotCount = z.number().int().positive().max(64);
const interaction = z.object({
  capabilities: assetKinds,
  maxStepHeight: z.number().nonnegative().optional(),
  topHeight: z.number().positive().optional(), roundTop: z.boolean().optional(),
  seatCount: slotCount.optional(),
  seatPositions: z.array(z.tuple([z.number(), z.number()])).max(64).optional(),
  surface: z.object({ slots: slotCount }).optional(),
  storage: z.object({ kinds: assetKinds, capacity: slotCount }).optional(),
  producer: z.object({ kinds: assetKinds }).optional(),
  panel: z.enum(["dashboard", "activities", "music"]).optional()
}).refine((definition) => (definition.capabilities.includes("seatable") === Boolean(definition.seatCount)) &&
  (!definition.seatPositions || definition.seatPositions.length >= definition.seatCount) &&
  (definition.capabilities.includes("surface") === Boolean(definition.surface)) &&
  (definition.capabilities.includes("storage") === Boolean(definition.storage)) &&
  (definition.capabilities.includes("producer") === Boolean(definition.producer)) &&
  (definition.capabilities.includes("panelEntry") === Boolean(definition.panel)));
const furniture = z.object({
  kind: z.string().min(1), name: z.string().min(1), category: z.enum(["furniture", "memories"]),
  placeable: z.boolean(), minRoomVersion: z.number().int().positive(),
  width: z.number().positive(), depth: z.number().positive(), height: z.number().positive(),
  surfaces: z.array(z.number().positive()), collection: z.string().optional(),
  mount: z.enum(["wall", "ceiling"]).optional(), prop: z.boolean().optional(),
  underlay: z.boolean().optional(), connectedSurface: z.boolean().optional(), walkableHeight: z.number().positive().optional(),
  curveRise: z.number().optional(), curveCenterX: z.number().optional(), interaction: interaction.optional()
}).refine(type => (type.interaction?.maxStepHeight === undefined || type.walkableHeight > 0) && (!type.curveCenterX || Boolean(type.curveRise)) &&
  curveProfile(type.width, type.depth, type.curveRise ?? 0, type.curveCenterX).halfStrip > 0);
const portableItem = z.object({
  portable: z.boolean(),
  throwable: z.boolean(),
  consumable: z.boolean(),
  camera: z.boolean().optional(),
  emptyKind: z.string().min(1).optional()
});
const furnitureCatalogSchema = z.object({
  interactionCatalogVersion: z.literal(1),
  items: z.array(furniture).min(1).refine(items => new Set(items.map(item => item.kind)).size === items.length),
  portableCatalogVersion: z.literal(1),
  portableItems: z.record(z.string().min(1), portableItem)
});

export function fetchFurnitureCatalog(signal) {
  return apiRequest("group-spaces/furniture-catalog", { schema: furnitureCatalogSchema, signal, cache: "no-cache" });
}

export const groupSpaceSchema = z.object({
  openedGiftIds: z.array(z.string()).optional(),
  blueprintRef: blueprintRefSchema.nullish(), geometry: geometrySchema.nullish(),
  spawn: spawnSchema.nullish(), defaultRoom: initialRoomSchema.nullish(), defaultAtmosphere,
  room: z.record(z.string(), z.unknown()).nullable(),
  revision: z.number().int().nonnegative(),
  canEdit: z.boolean(),
  updatedAt: localDateTimeSchema.nullable()
}).refine((space) => (space.room !== null || space.revision === 0) &&
  Boolean(space.blueprintRef) === Boolean(space.geometry) && Boolean(space.blueprintRef) === Boolean(space.spawn) &&
  (space.room !== null || Boolean(space.defaultRoom && space.blueprintRef)) &&
  (!space.blueprintRef || space.blueprintRef.templateKey === ((space.room ?? space.defaultRoom)?.template ?? "lounge")));

export function fetchGroupSpace(groupId) {
  return apiRequest(`groups/${groupId}/space`, { schema: groupSpaceSchema });
}

const clubhouseWeatherSchema = z.object({
  weatherCode: z.number().int().min(0).max(99),
  sunrise: localDateTimeSchema,
  sunset: localDateTimeSchema,
  stale: z.boolean().default(false)
}).refine(({ sunrise, sunset }) => sunrise.slice(0, 10) === sunset.slice(0, 10) && sunrise < sunset);

export function fetchClubhouseWeather(signal) {
  return apiRequest("group-spaces/weather", { schema: clubhouseWeatherSchema, signal });
}

function normalizeMemoryLink(item) {
  if (item.kind !== "memory" || typeof item.link !== "string" || !item.link || item.link.length > 1000) return item;
  try {
    const url = new URL(item.link);
    if (!["https:", "http:"].includes(url.protocol) || url.username || url.password) return item;
    return { ...item, link: url.href };
  } catch {
    return item;
  }
}

export function saveGroupSpace(groupId, { room, expectedRevision, blueprintRef, replaceLayout, fixedItemIds }, previousRoom) {
  const savedLinks = new Map(previousRoom?.items.filter(item => item.kind === "memory").map(item => [item.id, item.link]));
  const payload = Array.isArray(room.items) ? { ...room, items: room.items.map(item =>
    savedLinks.get(item.id) === item.link ? item : normalizeMemoryLink(item)) } : room;
  const editable = fixedItemIds?.size && Array.isArray(payload.items)
    ? { ...payload, items: payload.items.filter(item => !fixedItemIds.has(item.id)) }
    : payload;
  if (new TextEncoder().encode(JSON.stringify(editable)).length > MAX_SPACE_BYTES) {
    throw new Error("사진을 조금 줄여 주세요. 공간 전체는 2MB까지 저장할 수 있어요.");
  }
  return apiRequest(`groups/${groupId}/space`, {
    method: "put",
    json: { room: payload, expectedRevision, ...(blueprintRef && { blueprintRef }), ...(replaceLayout && { replaceLayout: true }) },
    schema: groupSpaceSchema
  });
}
