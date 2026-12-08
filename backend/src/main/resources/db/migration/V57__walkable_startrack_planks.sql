-- Each fixed plank supplies its own walking and seating surface. Saved rooms retain their blueprint.
WITH seed AS (
    SELECT item, ordinal FROM jsonb_array_elements($plank_furniture$
[
    {"kind":"startrackPlank","name":"스타트렉 반원형 관람 벤치","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":false,"width":19.2,"depth":4.25,"height":0.84,"curveRise":2.4,"surfaces":[],"interaction":{"capabilities":["seatable"],"seatCount":10,"seatPositions":[[-8.1,1.20859],[-6.3,0.53359],[-4.5,0.02734],[-2.7,-0.31016],[-0.9,-0.47891],[0.9,-0.47891],[2.7,-0.31016],[4.5,0.02734],[6.3,0.53359],[8.1,1.20859]]},"walkableHeight":0.84},
    {"kind":"startrackLandingPlank","name":"스타트렉 계단참 관람 벤치","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":false,"width":1.6,"depth":2.71666666666667,"height":0.84,"curveRise":0.01666666666667,"curveCenterX":10.4,"surfaces":[],"interaction":{"capabilities":["seatable"],"seatCount":1,"seatPositions":[[0.0,0.68333333333333]]},"walkableHeight":0.84},
    {"kind":"startrackWingPlank","name":"스타트렉 상단 연장 벤치","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":false,"width":3.2,"depth":3.98333333333333,"height":0.84,"curveRise":0.06666666666667,"curveCenterX":12.8,"surfaces":[],"interaction":{"capabilities":["seatable"],"seatCount":2,"seatPositions":[[-0.8,1.18333333333333],[0.8,0.11666666666667]]},"walkableHeight":0.84}
]
    $plank_furniture$::jsonb) WITH ORDINALITY AS entries(item, ordinal)
)
INSERT INTO space_furniture_catalog (kind, display_order, min_room_version, placeable, definition, seat_anchor_count)
SELECT item->>'kind', (SELECT MAX(display_order) FROM space_furniture_catalog) + ordinal,
       (item->>'minRoomVersion')::int, false, item - ARRAY['kind','minRoomVersion','placeable'],
       jsonb_array_length(item #> '{interaction,seatPositions}')
FROM seed;

WITH plan AS (
    SELECT template_key, geometry_schema_version, geometry, spawn, jsonb_set(default_room, '{items}', $plank_items$
[
    {"id":"bench-front","kind":"startrackPlank","x":0,"z":-0.75,"rotation":2,"scaleY":0.5},
    {"id":"bench-middle","kind":"startrackPlank","x":0,"z":1.1,"rotation":2,"scaleY":1.25},
    {"id":"bench-back","kind":"startrackPlank","x":0,"z":2.95,"rotation":2,"scaleY":2},
    {"id":"step-left-1","kind":"startrackStep","x":-10.4,"z":-2.29,"rotation":0,"scaleY":0.35,"scaleZ":0.36,"color":"#b2d749"},
    {"id":"step-left-2","kind":"startrackStep","x":-10.4,"z":-1.93,"rotation":0,"scaleY":0.7,"scaleZ":0.36,"color":"#b2d749"},
    {"id":"step-left-3","kind":"startrackStep","x":-10.4,"z":-1.57,"rotation":0,"scaleY":1.05,"scaleZ":0.36,"color":"#b2d749"},
    {"id":"step-left-4","kind":"startrackStep","x":-10.4,"z":-0.91,"rotation":0,"scaleY":1.4,"scaleZ":0.96,"color":"#b2d749"},
    {"id":"step-left-5","kind":"startrackStep","x":-10.4,"z":-0.28,"rotation":0,"scaleY":1.75,"scaleZ":0.3,"color":"#b2d749"},
    {"id":"step-left-6","kind":"startrackStep","x":-10.4,"z":0.02,"rotation":0,"scaleY":2.1,"scaleZ":0.3,"color":"#b2d749"},
    {"id":"step-left-7","kind":"startrackStep","x":-10.4,"z":0.32,"rotation":0,"scaleY":2.45,"scaleZ":0.3,"color":"#b2d749"},
    {"id":"step-left-8","kind":"startrackStep","x":-10.4,"z":1.4,"rotation":0,"scaleY":2.8,"scaleZ":1.86,"color":"#b2d749"},
    {"id":"step-right-1","kind":"startrackStep","x":10.4,"z":-2.29,"rotation":0,"scaleY":0.35,"scaleZ":0.36,"color":"#b2d749"},
    {"id":"step-right-2","kind":"startrackStep","x":10.4,"z":-1.93,"rotation":0,"scaleY":0.7,"scaleZ":0.36,"color":"#b2d749"},
    {"id":"step-right-3","kind":"startrackStep","x":10.4,"z":-1.57,"rotation":0,"scaleY":1.05,"scaleZ":0.36,"color":"#b2d749"},
    {"id":"step-right-4","kind":"startrackStep","x":10.4,"z":-1.2,"rotation":0,"scaleY":1.4,"scaleZ":0.38,"color":"#b2d749"},
    {"id":"step-right-5","kind":"startrackStep","x":10.4,"z":-0.885,"rotation":0,"scaleY":1.75,"scaleZ":0.25,"color":"#b2d749"},
    {"id":"step-right-6","kind":"startrackStep","x":10.4,"z":-0.635,"rotation":0,"scaleY":2.1,"scaleZ":0.25,"color":"#b2d749"},
    {"id":"step-right-7","kind":"startrackStep","x":10.4,"z":-0.385,"rotation":0,"scaleY":2.45,"scaleZ":0.25,"color":"#b2d749"},
    {"id":"step-right-8","kind":"startrackStep","x":10.4,"z":1.035,"rotation":0,"scaleY":2.5,"scaleZ":2.59,"color":"#b2d749"},
    {"id":"landing-bench","kind":"startrackLandingPlank","x":10.4,"z":1.31666666666667,"rotation":2,"scaleY":2},
    {"id":"wing-bench","kind":"startrackWingPlank","x":12.8,"z":-0.18333333333333,"rotation":2,"scaleY":2},
    {"id":"planter-bench","kind":"startrackPlanterBench","x":5.95,"z":-9,"rotation":0},
    {"id":"common-clubDashboard","kind":"clubDashboard","x":-12.1,"z":-11.15,"rotation":0},
    {"id":"common-activityBoard","kind":"activityBoard","x":-9.2,"z":-11.15,"rotation":0},
    {"id":"music-console","kind":"musicConsole","x":10.3,"z":-11.05,"rotation":0},
    {"id":"window-plant-left","kind":"leafyPlant","x":-14,"z":-10.9,"rotation":0},
    {"id":"window-plant-right","kind":"leafyPlant","x":14,"z":-10.9,"rotation":0}
]
    $plank_items$::jsonb) AS room
    FROM space_blueprint JOIN space_blueprint_runtime USING (template_key, blueprint_version)
    WHERE template_key = 'startrack' AND blueprint_version = 14
), published AS (
    INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
    SELECT template_key, 15, geometry_schema_version, geometry || jsonb_build_object('fixedItems', (
        SELECT jsonb_agg(item ORDER BY ordinal)
        FROM jsonb_array_elements(room->'items') WITH ORDINALITY AS entries(item, ordinal)
        WHERE EXISTS (
            SELECT 1 FROM jsonb_array_elements(geometry->'fixedItems') AS prior(fixed)
            WHERE fixed->>'id' = item->>'id'
        )
    ))
    FROM plan RETURNING template_key, blueprint_version
)
INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT template_key, blueprint_version, spawn, room FROM published JOIN plan USING (template_key);

UPDATE space_blueprint_default SET blueprint_version = 15 WHERE template_key = 'startrack';
