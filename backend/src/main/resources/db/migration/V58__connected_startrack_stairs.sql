-- The two curved flights share each row's parabola. Both middle landings and the left top landing also seat one person.
WITH seed AS (
    SELECT item, ordinal FROM jsonb_array_elements($stair_furniture$
[
    {"kind":"startrackLeftStairTread","name":"스타트렉 왼쪽 디딤판","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":false,"width":1.6,"depth":1.175,"height":0.84,"curveRise":0.0166666666667,"curveCenterX":-10.4,"walkableHeight":0.84,"surfaces":[]},
    {"kind":"startrackLeftStairLanding","name":"스타트렉 왼쪽 착석 계단참","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":false,"width":1.6,"depth":1.4833333333333,"height":0.84,"curveRise":0.0166666666667,"curveCenterX":-10.4,"walkableHeight":0.84,"surfaces":[],"interaction":{"capabilities":["seatable"],"seatCount":1,"seatPositions":[[0,0.0833333333333]]}},
    {"kind":"startrackRightStairTread","name":"스타트렉 오른쪽 디딤판","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":false,"width":1.6,"depth":1.175,"height":0.84,"curveRise":0.0166666666667,"curveCenterX":10.4,"walkableHeight":0.84,"surfaces":[]},
    {"kind":"startrackRightStairLanding","name":"스타트렉 오른쪽 착석 계단참","category":"furniture","collection":"startrack","minRoomVersion":11,"placeable":false,"width":1.6,"depth":1.4833333333333,"height":0.84,"curveRise":0.0166666666667,"curveCenterX":10.4,"walkableHeight":0.84,"surfaces":[],"interaction":{"capabilities":["seatable"],"seatCount":1,"seatPositions":[[0,0.0833333333333]]}}
]
    $stair_furniture$::jsonb) WITH ORDINALITY AS entries(item, ordinal)
)
INSERT INTO space_furniture_catalog (kind, display_order, min_room_version, placeable, definition, seat_anchor_count)
SELECT item->>'kind', (SELECT MAX(display_order) FROM space_furniture_catalog) + ordinal,
       (item->>'minRoomVersion')::int, false, item - ARRAY['kind','minRoomVersion','placeable'],
       COALESCE(jsonb_array_length(item #> '{interaction,seatPositions}'), 0)
FROM seed;

WITH fixed AS (SELECT $stair_fixed$
[
    {"id":"bench-front","kind":"startrackPlank","x":0,"z":-0.75,"rotation":2,"scaleY":0.5},
    {"id":"bench-middle","kind":"startrackPlank","x":0,"z":1.1,"rotation":2,"scaleY":1.75},
    {"id":"bench-back","kind":"startrackPlank","x":0,"z":2.95,"rotation":2,"scaleY":3},
    {"id":"landing-bench","kind":"startrackLandingPlank","x":10.4,"z":1.31666666666667,"rotation":2,"scaleY":3},
    {"id":"wing-bench","kind":"startrackWingPlank","x":12.8,"z":-0.18333333333333,"rotation":2,"scaleY":3},
    {"id":"step-left-1","kind":"startrackLeftStairTread","x":-10.4,"z":-3.4625,"rotation":2,"scaleY":0.25,"color":"#b2d749"},
    {"id":"step-left-2","kind":"startrackLeftStairTread","x":-10.4,"z":-3.1541666666667,"rotation":2,"scaleY":0.5,"color":"#b2d749"},
    {"id":"step-left-2-rear","kind":"startrackLeftStairTread","x":-10.4,"z":-2.8458333333333,"rotation":2,"scaleY":0.5,"color":"#b2d749"},
    {"id":"step-left-3","kind":"startrackLeftStairTread","x":-10.4,"z":-2.5375,"rotation":2,"scaleY":0.75,"color":"#b2d749"},
    {"id":"step-left-4","kind":"startrackLeftStairTread","x":-10.4,"z":-2.2291666666667,"rotation":2,"scaleY":1.0,"color":"#b2d749"},
    {"id":"step-left-5","kind":"startrackLeftStairTread","x":-10.4,"z":-1.9208333333333,"rotation":2,"scaleY":1.25,"color":"#b2d749"},
    {"id":"step-left-6","kind":"startrackLeftStairTread","x":-10.4,"z":-1.6125,"rotation":2,"scaleY":1.5,"color":"#b2d749"},
    {"id":"step-left-7","kind":"startrackLeftStairLanding","x":-10.4,"z":-1.15,"rotation":2,"scaleY":1.75,"color":"#b2d749"},
    {"id":"step-left-8","kind":"startrackLeftStairTread","x":-10.4,"z":-0.6875,"rotation":2,"scaleY":2.0,"color":"#b2d749"},
    {"id":"step-left-9","kind":"startrackLeftStairTread","x":-10.4,"z":-0.3791666666667,"rotation":2,"scaleY":2.25,"color":"#b2d749"},
    {"id":"step-left-10","kind":"startrackLeftStairTread","x":-10.4,"z":-0.0708333333333,"rotation":2,"scaleY":2.5,"color":"#b2d749"},
    {"id":"step-left-11","kind":"startrackLeftStairTread","x":-10.4,"z":0.2375,"rotation":2,"scaleY":2.75,"color":"#b2d749"},
    {"id":"step-left-12","kind":"startrackLeftStairLanding","x":-10.4,"z":0.7,"rotation":2,"scaleY":3.0,"color":"#b2d749"},
    {"id":"step-right-1","kind":"startrackRightStairTread","x":10.4,"z":-3.4625,"rotation":2,"scaleY":0.25,"color":"#b2d749"},
    {"id":"step-right-2","kind":"startrackRightStairTread","x":10.4,"z":-3.1541666666667,"rotation":2,"scaleY":0.5,"color":"#b2d749"},
    {"id":"step-right-2-rear","kind":"startrackRightStairTread","x":10.4,"z":-2.8458333333333,"rotation":2,"scaleY":0.5,"color":"#b2d749"},
    {"id":"step-right-3","kind":"startrackRightStairTread","x":10.4,"z":-2.5375,"rotation":2,"scaleY":0.75,"color":"#b2d749"},
    {"id":"step-right-4","kind":"startrackRightStairTread","x":10.4,"z":-2.2291666666667,"rotation":2,"scaleY":1.0,"color":"#b2d749"},
    {"id":"step-right-5","kind":"startrackRightStairTread","x":10.4,"z":-1.9208333333333,"rotation":2,"scaleY":1.25,"color":"#b2d749"},
    {"id":"step-right-6","kind":"startrackRightStairTread","x":10.4,"z":-1.6125,"rotation":2,"scaleY":1.5,"color":"#b2d749"},
    {"id":"step-right-7","kind":"startrackRightStairLanding","x":10.4,"z":-1.15,"rotation":2,"scaleY":1.75,"color":"#b2d749"},
    {"id":"step-right-8","kind":"startrackRightStairTread","x":10.4,"z":-0.6875,"rotation":2,"scaleY":2.0,"color":"#b2d749"},
    {"id":"step-right-9","kind":"startrackRightStairTread","x":10.4,"z":-0.3791666666667,"rotation":2,"scaleY":2.25,"color":"#b2d749"},
    {"id":"step-right-10","kind":"startrackRightStairTread","x":10.4,"z":-0.0708333333333,"rotation":2,"scaleY":2.5,"color":"#b2d749"},
    {"id":"step-right-11","kind":"startrackRightStairTread","x":10.4,"z":0.2375,"rotation":2,"scaleY":2.75,"color":"#b2d749"}
]
    $stair_fixed$::jsonb AS items), rails AS (SELECT $stair_rails$
[
    {"id":"left-stair-rail","points":[[-11.2,0.21,-4.05],[-11.2,0.42,-3.7416666666667],[-11.2,0.42,-3.125],[-11.2,0.63,-2.8166666666667],[-11.2,0.84,-2.5083333333333],[-11.2,1.05,-2.2],[-11.2,1.47,-1.8916666666667],[-11.2,1.47,-1.275],[-11.2,1.68,-0.9666666666667],[-11.2,1.89,-0.6583333333333],[-11.2,2.1,-0.35],[-11.2,2.52,-0.0416666666667],[-11.2,2.52,0.575]]},
    {"id":"right-stair-rail","points":[[11.2,0.21,-4.05],[11.2,0.42,-3.7416666666667],[11.2,0.42,-3.125],[11.2,0.63,-2.8166666666667],[11.2,0.84,-2.5083333333333],[11.2,1.05,-2.2],[11.2,1.47,-1.8916666666667],[11.2,1.47,-1.275],[11.2,1.68,-0.9666666666667],[11.2,1.89,-0.6583333333333],[11.2,2.1,-0.35],[11.2,2.52,-0.0416666666667]]},
    {"id":"rack-front-rail","points":[[11.2,2.52,-0.0416666666667],[11.6,2.52,-0.6791666666667],[12,2.52,-0.925],[12.8,2.52,-1.4416666666667],[13.6,2.52,-1.9916666666667],[14.4,2.52,-2.575]]},
    {"id":"upper-deck-side-rail","points":[[14.4,2.52,-2.575],[14.4,2.52,-1.45],[14.4,2.52,-0.325]]},
    {"id":"bleacher-back-rail","points":[[-9.6,2.52,2.675],[-8.8,2.52,3.0583333333333],[-8.0,2.52,3.4083333333333],[-7.2,2.52,3.725],[-6.4,2.52,4.0083333333333],[-5.6,2.52,4.2583333333333],[-4.8,2.52,4.475],[-4.0,2.52,4.6583333333333],[-3.2,2.52,4.8083333333333],[-2.4,2.52,4.925],[-1.6,2.52,5.0083333333333],[-0.8,2.52,5.0583333333333],[0.0,2.52,5.075],[0.8,2.52,5.0583333333333],[1.6,2.52,5.0083333333333],[2.4,2.52,4.925],[3.2,2.52,4.8083333333333],[4.0,2.52,4.6583333333333],[4.8,2.52,4.475],[5.6,2.52,4.2583333333333],[6.4,2.52,4.0083333333333],[7.2,2.52,3.725],[8.0,2.52,3.4083333333333],[8.8,2.52,3.0583333333333],[9.6,2.52,2.675],[10.4,2.52,2.2583333333333],[11.2,2.52,1.8083333333333],[12.0,2.52,1.325],[12.8,2.52,0.8083333333333],[13.6,2.52,0.2583333333333],[14.4,2.52,-0.325]]},
    {"id":"left-landing-return","points":[[-11.2,2.52,0.575],[-10.4,2.52,1.025],[-9.6,2.52,1.4416666666667]]},
    {"id":"left-landing-side","points":[[-9.6,2.52,1.4416666666667],[-9.6,2.52,2.675]]}
]
    $stair_rails$::jsonb AS paths), plan AS (
    SELECT template_key, geometry_schema_version, spawn,
           geometry || jsonb_build_object('fixedItems', fixed.items, 'handrails', rails.paths,
               'facilityWalk', facilities.areas, 'facilityPlacement', facilities.areas) AS geometry,
           jsonb_set(default_room, '{items}', fixed.items || (
               SELECT jsonb_agg(item ORDER BY ordinal)
               FROM jsonb_array_elements(default_room->'items') WITH ORDINALITY AS entries(item, ordinal)
               WHERE NOT EXISTS (
                   SELECT 1 FROM jsonb_array_elements(geometry->'fixedItems') AS old(fixture)
                   WHERE fixture->>'id'=item->>'id'
               )
           )) AS room
    FROM space_blueprint JOIN space_blueprint_runtime USING (template_key, blueprint_version)
    CROSS JOIN fixed CROSS JOIN rails CROSS JOIN LATERAL (
        SELECT jsonb_agg(area ORDER BY ordinal) AS areas
        FROM jsonb_array_elements(geometry->'facilityWalk') WITH ORDINALITY AS existing(area,ordinal)
        WHERE NOT EXISTS (
            SELECT 1 FROM jsonb_array_elements(rails.paths) AS p(rail) WHERE rail->>'id'=area->>'id'
        )
    ) facilities
    WHERE template_key='startrack' AND blueprint_version=15
), published AS (
    INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
    SELECT template_key, 16, geometry_schema_version, geometry FROM plan RETURNING template_key, blueprint_version
)
INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT template_key, blueprint_version, spawn, room FROM published JOIN plan USING (template_key);

UPDATE space_blueprint_default SET blueprint_version=16 WHERE template_key='startrack';
