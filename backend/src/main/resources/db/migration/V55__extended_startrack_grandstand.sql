-- Existing rooms keep their published layout. New owners may select the deeper presentation floor
-- with three more seats following the upper row around the stair landing.
WITH seed AS (
    SELECT item, ordinal FROM jsonb_array_elements($wing_furniture$
[
    {"kind":"startrackLandingBench","name":"스타트렉 계단참 관람 벤치","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":true,"width":1.6,"depth":1.56666666666667,"height":0.5,"curveRise":0.01666666666667,"curveCenterX":10.4,"surfaces":[],"interaction":{"capabilities":["seatable"],"seatCount":1,"seatPositions":[[0.0,0.12333333333333]]}},
    {"kind":"startrackWingBench","name":"스타트렉 상단 연장 벤치","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":true,"width":3.2,"depth":2.83333333333333,"height":0.5,"curveRise":0.06666666666667,"curveCenterX":12.8,"surfaces":[],"interaction":{"capabilities":["seatable"],"seatCount":2,"seatPositions":[[-0.8,0.62333333333333],[0.8,-0.44333333333333]]}},
    {"kind":"startrackWingDeck","name":"스타트렉 상단 연장 발판","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":true,"width":3.2,"depth":3.98333333333333,"height":1.68,"curveRise":-0.06666666666667,"curveCenterX":-12.8,"surfaces":[],"walkableHeight":1.68}
]
    $wing_furniture$::jsonb) WITH ORDINALITY AS entries(item, ordinal)
)
INSERT INTO space_furniture_catalog (kind, display_order, min_room_version, placeable, definition, seat_anchor_count)
SELECT item->>'kind', (SELECT MAX(display_order) FROM space_furniture_catalog) + ordinal,
       (item->>'minRoomVersion')::int, (item->>'placeable')::boolean,
       item - ARRAY['kind','minRoomVersion','placeable'], COALESCE(jsonb_array_length(item #> '{interaction,seatPositions}'), 0)
FROM seed;

WITH changes AS (SELECT $wing_geometry$
{
  "building":{"minX":-15,"maxX":15,"minZ":-12,"maxZ":7,"height":5.6},
  "walls":[{"x":0,"z":-12,"width":30.2,"depth":0.24,"height":5.6}],
  "zones":[{"id":"hall","name":"스타트렉 발표 광장","minX":-15,"maxX":15,"minZ":-12,"maxZ":7}],
  "clearPaths":[{"minX":-13.7,"maxX":-11.7,"minZ":-8.4,"maxZ":10.2},{"minX":14.6,"maxX":16.6,"minZ":-8.4,"maxZ":10.2},{"minX":-8.5,"maxX":8.5,"minZ":-7.05,"maxZ":-2.95}],
  "facilityWalk":[
    {"id":"screen-plinth","minX":-3.45,"maxX":3.45,"minZ":-10.55,"maxZ":-8.85},
    {"id":"bleacher-back-rail","minX":-9.7,"maxX":9.7,"minZ":5.14,"maxZ":5.25},
    {"id":"rear-planter","minX":-9.6,"maxX":9.6,"minZ":5.25,"maxZ":6.1},
    {"id":"presenter-counter","minX":11.2,"maxX":12.85,"minZ":-2.47,"maxZ":-1.67},
    {"id":"left-stair-rail","minX":-11.33,"maxX":-11.22,"minZ":-2.47,"maxZ":2.33},
    {"id":"right-stair-rail","minX":11.22,"maxX":11.33,"minZ":-1.08,"maxZ":-0.8},
    {"id":"bleacher-av-rack","minX":11.24,"maxX":11.92,"minZ":-1.67,"maxZ":-1.08},
    {"id":"upper-deck-side-rail","minX":14.4,"maxX":14.49,"minZ":-2.52,"maxZ":-0.67}
],
  "island":{"surface":{"minX":-29,"maxX":29,"minZ":-29,"maxZ":29},"walkable":{"minX":-25,"maxX":25,"minZ":-25,"maxZ":25},"bottomY":-8.5,"entrance":{"minX":-25,"maxX":25,"minZ":7,"maxZ":25},"exterior":[{"minX":-25,"maxX":25,"minZ":7,"maxZ":25},{"minX":-25,"maxX":-15,"minZ":-25,"maxZ":7},{"minX":15,"maxX":25,"minZ":-25,"maxZ":7},{"minX":-15,"maxX":15,"minZ":-25,"maxZ":-12}]},
  "exterior":[{"minX":-25,"maxX":25,"minZ":7,"maxZ":25},{"minX":-25,"maxX":-15,"minZ":-25,"maxZ":7},{"minX":15,"maxX":25,"minZ":-25,"maxZ":7},{"minX":-15,"maxX":15,"minZ":-25,"maxZ":-12}]
}
    $wing_geometry$::jsonb AS patch)
INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
SELECT template_key, 13, geometry_schema_version, geometry || patch || jsonb_build_object('facilityPlacement', patch->'facilityWalk')
FROM space_blueprint CROSS JOIN changes WHERE template_key='startrack' AND blueprint_version=12;

INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT template_key, 13, spawn, jsonb_set(default_room, '{items}', $wing_items$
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
    {"id":"step-right-4","kind":"startrackStep","x":10.4,"z":-1.2,"rotation":0,"scaleY":1.4,"scaleZ":0.38},
    {"id":"step-right-5","kind":"startrackStep","x":10.4,"z":-0.885,"rotation":0,"scaleY":1.75,"scaleZ":0.25},
    {"id":"step-right-6","kind":"startrackStep","x":10.4,"z":-0.635,"rotation":0,"scaleY":2.1,"scaleZ":0.25},
    {"id":"step-right-7","kind":"startrackStep","x":10.4,"z":-0.385,"rotation":0,"scaleY":2.45,"scaleZ":0.25},
    {"id":"step-right-8","kind":"startrackStep","x":10.4,"z":1.035,"rotation":0,"scaleY":2.8,"scaleZ":2.59},
    {"id":"landing-bench","kind":"startrackLandingBench","x":10.4,"z":1.31666666666667,"rotation":2},
    {"id":"wing-bench","kind":"startrackWingBench","x":12.8,"z":-0.18333333333333,"rotation":2},
    {"id":"wing-deck","kind":"startrackWingDeck","x":12.8,"z":-0.52833333333333,"rotation":0},
    {"id":"planter-bench","kind":"startrackPlanterBench","x":5.95,"z":-9,"rotation":0},
    {"id":"common-clubDashboard","kind":"clubDashboard","x":-12.1,"z":-11.15,"rotation":0},
    {"id":"common-activityBoard","kind":"activityBoard","x":-9.2,"z":-11.15,"rotation":0},
    {"id":"music-console","kind":"musicConsole","x":10.3,"z":-11.05,"rotation":0},
    {"id":"window-plant-left","kind":"leafyPlant","x":-14,"z":-10.9,"rotation":0},
    {"id":"window-plant-right","kind":"leafyPlant","x":14,"z":-10.9,"rotation":0}
]
    $wing_items$::jsonb)
FROM space_blueprint_runtime WHERE template_key='startrack' AND blueprint_version=12;

UPDATE space_blueprint_default SET blueprint_version=13 WHERE template_key='startrack';
