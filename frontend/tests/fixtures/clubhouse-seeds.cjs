// The mock HTTP API and Jest use the published migration rows without connecting to PostgreSQL.
const { readdirSync, readFileSync } = require("node:fs");
const path = require("node:path");

const migrations = path.resolve(__dirname, "../../../backend/src/main/resources/db/migration");
const migrationFiles = readdirSync(migrations);
function sql(name) {
  const files = migrationFiles.filter(file => file.replace(/^V\d+__/, "") === name);
  if (files.length !== 1) throw new Error("Expected one migration for " + name);
  return readFileSync(path.join(migrations, files[0]), "utf8");
}
const startrackMigration = sql("startrack_clubhouse.sql");
const curvedMigration = sql("curved_startrack_grandstand.sql");
const wingMigration = sql("extended_startrack_grandstand.sql");
const plankMigration = sql("walkable_startrack_planks.sql");
const stairMigration = sql("connected_startrack_stairs.sql");
const movementMigration = sql("space_movement_geometry.sql");
const floorMigration = sql("replace_startrack_with_thirteenth_floor.sql");
function startrackSeed(tag, migration = startrackMigration) {
  return JSON.parse(migration.split("$" + tag + "$")[1]);
}
const grandstandKinds = new Set(startrackSeed("grandstand_kinds", sql("fixed_startrack_grandstand.sql")));
const plankSteps = startrackSeed("plank_steps", movementMigration);
const interactionMigration = sql("space_furniture_interactions.sql");
const furnitureInteractions = JSON.parse(interactionMigration.split("$interactions$")[1]);
const screenShareMigration = sql("project_screen_sharing.sql");
const [, projectorKind] = screenShareMigration.match(/WHERE kind = '([^']+)'/);
const [, addedCapabilities] = screenShareMigration.match(/\|\| '(\[[^']+\])'::jsonb/);
const projectorInteraction = furnitureInteractions[projectorKind] ?? { capabilities: [] };
furnitureInteractions[projectorKind] = { ...projectorInteraction,
  capabilities: [...projectorInteraction.capabilities, ...JSON.parse(addedCapabilities)] };
const [, switchVersion, switchDefinition] = interactionMigration.match(
  /SELECT 'room-general-light-switch', MAX\(display_order\) \+ 1, (\d+), false,\s*'([^']+)'::jsonb/
);
const [, crewBenchKind, crewBenchVersion, crewBenchDefinition] = sql("startrack_crew_bench_exhibit.sql").match(
  /SELECT '([^']+)', MAX\(display_order\) \+ 1, (\d+), true,\s*'([^']+)'::jsonb/
);
const grandstandMigration = sql("connect_startrack_grandstand_landings.sql");
const catalogTops = startrackSeed("catalog_tops", grandstandMigration);
const furnitureCatalog = [
  ...JSON.parse(sql("space_furniture_catalog.sql").split("$catalog$")[1]),
  { kind: "room-general-light-switch", minRoomVersion: Number(switchVersion), placeable: false, ...JSON.parse(switchDefinition) },
  ...startrackSeed("startrack_furniture"), ...startrackSeed("curved_furniture", curvedMigration),
  ...startrackSeed("wing_furniture", wingMigration), ...startrackSeed("plank_furniture", plankMigration),
  ...startrackSeed("stair_furniture", stairMigration),
  { kind: crewBenchKind, minRoomVersion: Number(crewBenchVersion), placeable: true, ...JSON.parse(crewBenchDefinition) },
  { kind: "startrackFloorSeat", minRoomVersion: 11, placeable: false, ...startrackSeed("floor_seat", floorMigration) }
].map(item => ({
  ...item,
  ...(grandstandKinds.has(item.kind) && { placeable: false }),
  ...(furnitureInteractions[item.kind] && { interaction: furnitureInteractions[item.kind] }),
  ...(Object.hasOwn(plankSteps, item.kind) && { interaction: { ...item.interaction, maxStepHeight: plankSteps[item.kind] } }),
  ...(catalogTops[item.kind] && { interaction: {
    capabilities: [], ...(furnitureInteractions[item.kind] ?? item.interaction), ...catalogTops[item.kind]
  } })
}));
const portableItems = JSON.parse(sql("space_portable_item_catalog.sql").split("$portable_items$")[1]);
const spaceCatalog = { interactionCatalogVersion: 1, items: furnitureCatalog, portableCatalogVersion: 1, portableItems };
const defaults = JSON.parse(sql("space_blueprint_runtime.sql").split("$defaults$")[1]);
const startrackRoom = startrackSeed("room");
const startrackRooms = new Map([
  [11, startrackRoom],
  [12, { ...startrackRoom, items: startrackSeed("curved_items", curvedMigration) }],
  [13, { ...startrackRoom, items: startrackSeed("wing_items", wingMigration) }]
]);
startrackRooms.set(14, startrackRooms.get(13));
startrackRooms.set(15, { ...startrackRoom, items: startrackSeed("plank_items", plankMigration) });
const startrackKey = startrackRoom.template + ":" + startrackRoom.version;
const geometries = new Map([[startrackKey, startrackSeed("geometry")]]);
const curvedPatch = startrackSeed("curved_geometry", curvedMigration);
geometries.set("startrack:12", { ...geometries.get(startrackKey), ...curvedPatch, facilityPlacement: curvedPatch.facilityWalk });
const wingPatch = startrackSeed("wing_geometry", wingMigration);
geometries.set("startrack:13", { ...geometries.get("startrack:12"), ...wingPatch, facilityPlacement: wingPatch.facilityWalk });
geometries.set("startrack:14", {
  ...geometries.get("startrack:13"),
  fixedItems: startrackRooms.get(14).items.filter(item => grandstandKinds.has(item.kind))
});
const fixedIds = new Set(geometries.get("startrack:14").fixedItems.map(item => item.id));
geometries.set("startrack:15", {
  ...geometries.get("startrack:14"),
  fixedItems: startrackRooms.get(15).items.filter(item => fixedIds.has(item.id))
});
const stairFixed = startrackSeed("stair_fixed", stairMigration);
const handrails = startrackSeed("stair_rails", stairMigration);
const floorPlan = geometries.get("startrack:15");
const facilityWalk = floorPlan.facilityWalk.filter(area => !handrails.some(rail => rail.id === area.id));
geometries.set("startrack:16", { ...floorPlan, fixedItems: stairFixed, handrails, facilityWalk, facilityPlacement: facilityWalk });
startrackRooms.set(16, { ...startrackRoom, items: [...stairFixed, ...startrackRooms.get(15).items.filter(item => !fixedIds.has(item.id))] });
const screenMigration = sql("freestanding_startrack_screen.sql");
const plinth = startrackSeed("screen_plinth", screenMigration);
const screenFacilities = facilityWalk.map(area => area.id === plinth.id ? plinth : area);
geometries.set("startrack:17", { ...geometries.get("startrack:16"), facilityPlacement: screenFacilities,
  facilityWalk: screenFacilities.map(area => area === plinth ? { ...area, ...startrackSeed("surface", movementMigration) } : area) });
const planterPosition = startrackSeed("planter_position", screenMigration);
startrackRooms.set(17, { ...startrackRoom, items: startrackRooms.get(16).items.map(item =>
  item.id === "planter-bench" ? { ...item, ...planterPosition } : item) });
const counterMigration = sql("align_startrack_counter_with_stairs.sql");
const counter = startrackSeed("counter_bounds", counterMigration);
const [counterFirst, ...counterReturns] = startrackSeed("counter_walk", counterMigration);
const rack = startrackSeed("rack_bounds", counterMigration);
const alignCounter = area => area.id === "presenter-counter" ? { ...area, ...counterFirst, renderBounds: counter }
  : area.id === "bleacher-av-rack" ? { ...area, ...rack } : area;
const finishStair = item => ["startrackRightStairTread", "startrackRightStairLanding"].includes(item.kind)
  ? { ...item, color: counterMigration.match(/'(#[0-9a-f]{6})'::text AS tread_finish/)[1] } : item;
const priorStartrack = geometries.get("startrack:17");
geometries.set("startrack:18", { ...priorStartrack,
  facilityWalk: [...priorStartrack.facilityWalk.map(alignCounter), ...counterReturns],
  facilityPlacement: [...priorStartrack.facilityPlacement.map(alignCounter), ...counterReturns],
  fixedItems: priorStartrack.fixedItems.map(finishStair) });
startrackRooms.set(18, { ...startrackRooms.get(17), items: startrackRooms.get(17).items.map(finishStair) });
geometries.set("startrack:19", startrackSeed("floor_geometry", floorMigration));
startrackRooms.set(19, startrackSeed("floor_room", floorMigration));
for (const [, template, version, geometry] of sql("versioned_space_blueprints.sql")
  .matchAll(/\('(\w+)', (\d+), 1, '(.+?)'::jsonb\)/g)) {
  geometries.set(template + ":" + version, JSON.parse(geometry.replaceAll("''", "'")));
}

const tiers = startrackSeed("tiers", grandstandMigration);
const stairEdges = startrackSeed("stair_edges", grandstandMigration);
const fixtureTops = startrackSeed("fixture_tops", grandstandMigration);
const jump = JSON.parse(grandstandMigration.match(/'(\{"maxStepHeight":.+?\})'::jsonb/)[1]);

function connectGrandstand(geometry) {
  const facilityWalk = geometry.facilityWalk.map(area => {
    const surface = area.walkSurface;
    if (area.level !== 1) return area;
    const tabletop = !surface && fixtureTops.find(top => area.minX === top.minX && area.minZ === top.minZ);
    if (tabletop) return { ...area, topHeight: tabletop.height };
    return surface?.shape === "rect" && surface.maxX < -34 && tiers.some(tier => tier.height === surface.height)
      ? { ...area, walkSurface: { ...surface, ...jump } }
      : area;
  });
  for (const tier of tiers) {
    for (const edge of stairEdges) facilityWalk.push({ level: 1, walkSurface: { shape: "rect", ...tier, ...edge, ...jump } });
  }
  return { ...geometry, facilityWalk };
}
const replacedFurniture = startrackSeed("replaced_furniture", grandstandMigration);
const fixedFurnitureTops = Object.values(startrackSeed("fixed_furniture_tops", grandstandMigration)).flat();

for (const [key, geometry] of geometries) {
  if (/^startrack(-christmas)?:/.test(key) && geometry.grandstandCamera && geometry.seatAnchors?.["floor-seat-156"]) {
    const connected = connectGrandstand(geometry);
    const remaining = connected.facilityWalk.filter(area => !replacedFurniture.some(replaced =>
      Object.entries(replaced).every(([key, value]) => area[key] === value)));
    geometries.set(key, { ...connected, facilityWalk: [...remaining, ...fixedFurnitureTops] });
  }
}

const stageSeatMigration = sql("align_startrack_stage_seats.sql");
const compactStageSeats = {
  positions: startrackSeed("seat_positions", stageSeatMigration),
  anchors: startrackSeed("seat_anchors", stageSeatMigration)
};

const latestBlueprintVersion = { lounge: 12, startrack: 19 };
function blueprint(templateKey, version = latestBlueprintVersion[templateKey] ?? 11) {
  const geometry = geometries.get(templateKey + ":" + version);
  if (!geometry) throw new Error("Missing seeded blueprint " + templateKey + ":" + version);
  return {
    blueprintRef: { templateKey, version }, geometry,
    spawn: templateKey !== "startrack" ? { x: -2, z: 6.8 }
      : version === 19 ? startrackSeed("floor_spawn", floorMigration) : startrackSeed("spawn"),
    defaultRoom: templateKey === "startrack"
      ? startrackRooms.get(version)
      : defaults.find(room => room.template === templateKey && room.version === version) ?? null
  };
}

const templateKeys = [...new Set([...defaults, startrackRoom].map(room => room.template))];
const themeCards = JSON.parse(sql("space_blueprint_theme_cards.sql").split("$theme_cards$")[1]).map(card => {
  if (card.id !== "startrack") return card;
  const [, description, facility] = floorMigration.match(/description = '([^']+)',\s+facility = '([^']+)'/);
  return { ...card, description, facility };
});

module.exports = { compactStageSeats, themeCards, templateKeys, spaceCatalog, furnitureCatalog, portableItems, blueprint };
