-- Keep the first blueprint and its furniture available to rooms already saved against it.
-- curveRise is signed along local Z, measured from the strip center at x=0 to either end.
WITH seed AS (
    SELECT item, ordinal FROM jsonb_array_elements($curved_furniture$
[
    {"kind":"startrackCurvedBench","name":"스타트렉 반원형 관람 벤치","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":true,"width":19.2,"depth":3.1,"height":0.5,"curveRise":2.4,"surfaces":[],"interaction":{"capabilities":["seatable"],"seatCount":10,"seatPositions":[[-8.1,0.64859],[-6.3,-0.02641],[-4.5,-0.53266],[-2.7,-0.87016],[-0.9,-1.03891],[0.9,-1.03891],[2.7,-0.87016],[4.5,-0.53266],[6.3,-0.02641],[8.1,0.64859]]}},
    {"kind":"startrackCurvedTier","name":"스타트렉 곡선 관람석 단","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":true,"width":19.2,"depth":4.25,"height":0.84,"curveRise":-2.4,"walkableHeight":0.84,"surfaces":[]},
    {"kind":"startrackDeckExtension","name":"스타트렉 상단 통로","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":true,"width":4.8,"depth":2.6,"height":1.68,"walkableHeight":1.68,"surfaces":[]}
]
    $curved_furniture$::jsonb) WITH ORDINALITY AS entries(item, ordinal)
)
INSERT INTO space_furniture_catalog (kind, display_order, min_room_version, placeable, definition, seat_anchor_count)
SELECT item->>'kind', (SELECT MAX(display_order) FROM space_furniture_catalog) + ordinal,
       (item->>'minRoomVersion')::int, (item->>'placeable')::boolean,
       item - ARRAY['kind','minRoomVersion','placeable'], COALESCE(jsonb_array_length(item #> '{interaction,seatPositions}'), 0)
FROM seed;

WITH changes AS (SELECT $curved_geometry$
{"clearPaths": [{"minX":-13.7,"maxX":-11.7,"minZ":-4.4,"maxZ":10.2},{"minX":14.6,"maxX":16.6,"minZ":-4.4,"maxZ":10.2},{"minX":-8.5,"maxX":8.5,"minZ":-3.15,"maxZ":-2.95}],
    "facilityWalk": [
      {"id":"screen-plinth","minX":-3.45,"maxX":3.45,"minZ":-6.55,"maxZ":-4.85},
      {"id":"bleacher-back-rail","minX":-9.7,"maxX":9.7,"minZ":5.14,"maxZ":5.25},
      {"id":"rear-planter","minX":-9.6,"maxX":9.6,"minZ":5.25,"maxZ":6.1},
      {"id":"presenter-counter","minX":11.2,"maxX":12.85,"minZ":-2.47,"maxZ":-1.67},
      {"id":"left-stair-rail","minX":-11.33,"maxX":-11.22,"minZ":-2.47,"maxZ":2.33},
      {"id":"right-stair-rail","minX":11.22,"maxX":11.33,"minZ":-1.08,"maxZ":2.33},
      {"id":"bleacher-av-rack","minX":11.24,"maxX":11.92,"minZ":-1.67,"maxZ":-1.08},
      {"id":"upper-deck-side-rail","minX":14.4,"maxX":14.49,"minZ":2.33,"maxZ":4.93}
    ]}
    $curved_geometry$::jsonb AS patch)
INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
SELECT template_key, 12, geometry_schema_version, geometry || patch || jsonb_build_object('facilityPlacement', patch->'facilityWalk')
FROM space_blueprint CROSS JOIN changes WHERE template_key='startrack' AND blueprint_version=11;

INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT template_key, 12, spawn, jsonb_set(default_room, '{items}', $curved_items$
[
    {"id":"bench-front","kind":"startrackCurvedBench","x":0,"z":-0.75,"rotation":2},
    {"id":"bench-middle","kind":"startrackCurvedBench","x":0,"z":1.1,"rotation":2},
    {"id":"bench-back","kind":"startrackCurvedBench","x":0,"z":2.95,"rotation":2},
    {"id":"tier-middle","kind":"startrackCurvedTier","x":0,"z":0.755,"rotation":0,"scaleY":1},
    {"id":"tier-back","kind":"startrackCurvedTier","x":0,"z":2.605,"rotation":0,"scaleY":2},
    {"id":"step-left-1","kind":"startrackStep","x":-10.4,"z":-2.29,"rotation":0,"scaleY":0.35,"scaleZ":0.36},
    {"id":"step-left-2","kind":"startrackStep","x":-10.4,"z":-1.93,"rotation":0,"scaleY":0.7,"scaleZ":0.36},
    {"id":"step-left-3","kind":"startrackStep","x":-10.4,"z":-1.57,"rotation":0,"scaleY":1.05,"scaleZ":0.36},
    {"id":"step-left-4","kind":"startrackStep","x":-10.4,"z":-0.91,"rotation":0,"scaleY":1.4,"scaleZ":0.96},
    {"id":"step-left-5","kind":"startrackStep","x":-10.4,"z":-0.28,"rotation":0,"scaleY":1.75,"scaleZ":0.3},
    {"id":"step-left-6","kind":"startrackStep","x":-10.4,"z":0.02,"rotation":0,"scaleY":2.1,"scaleZ":0.3},
    {"id":"step-left-7","kind":"startrackStep","x":-10.4,"z":0.32,"rotation":0,"scaleY":2.45,"scaleZ":0.3},
    {"id":"step-left-8","kind":"startrackStep","x":-10.4,"z":1.4,"rotation":0,"scaleY":2.8,"scaleZ":1.86},
    {"id":"step-right-1","kind":"startrackStep","x":10.4,"z":-2.29,"rotation":0,"scaleY":0.35,"scaleZ":0.36},
    {"id":"step-right-2","kind":"startrackStep","x":10.4,"z":-1.93,"rotation":0,"scaleY":0.7,"scaleZ":0.36},
    {"id":"step-right-3","kind":"startrackStep","x":10.4,"z":-1.57,"rotation":0,"scaleY":1.05,"scaleZ":0.36},
    {"id":"step-right-4","kind":"startrackStep","x":10.4,"z":-0.91,"rotation":0,"scaleY":1.4,"scaleZ":0.96},
    {"id":"step-right-5","kind":"startrackStep","x":10.4,"z":-0.28,"rotation":0,"scaleY":1.75,"scaleZ":0.3},
    {"id":"step-right-6","kind":"startrackStep","x":10.4,"z":0.02,"rotation":0,"scaleY":2.1,"scaleZ":0.3},
    {"id":"step-right-7","kind":"startrackStep","x":10.4,"z":0.32,"rotation":0,"scaleY":2.45,"scaleZ":0.3},
    {"id":"step-right-8","kind":"startrackStep","x":10.4,"z":1.4,"rotation":0,"scaleY":2.8,"scaleZ":1.86},
    {"id":"upper-deck-extension","kind":"startrackDeckExtension","x":12,"z":3.63,"rotation":0},
    {"id":"planter-bench","kind":"startrackPlanterBench","x":5.95,"z":-5,"rotation":0},
    {"id":"common-clubDashboard","kind":"clubDashboard","x":-12.1,"z":-7.15,"rotation":0},
    {"id":"common-activityBoard","kind":"activityBoard","x":-9.2,"z":-7.15,"rotation":0},
    {"id":"music-console","kind":"musicConsole","x":10.3,"z":-7.05,"rotation":0},
    {"id":"window-plant-left","kind":"leafyPlant","x":-14,"z":-6.9,"rotation":0},
    {"id":"window-plant-right","kind":"leafyPlant","x":14,"z":-6.9,"rotation":0}
]
    $curved_items$::jsonb)
FROM space_blueprint_runtime WHERE template_key='startrack' AND blueprint_version=11;

UPDATE space_blueprint_default SET blueprint_version=12 WHERE template_key='startrack';
