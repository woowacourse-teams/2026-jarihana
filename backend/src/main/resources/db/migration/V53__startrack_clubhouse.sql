-- Room coordinates are metres. The open plaza faces the presentation screen along the north gallery.
WITH seed AS (
    SELECT item, ordinal FROM jsonb_array_elements($startrack_furniture$
    [
      {"kind":"startrackBench","name":"스타트렉 곡선 벤치","category":"furniture","collection":"startrack",
       "minRoomVersion":11,"placeable":true,"width":19.2,"depth":1.15,"height":0.5,"surfaces":[],
       "interaction":{"capabilities":["seatable"],"seatCount":10,
         "seatPositions":[[-8.1,0.235],[-6.3,0.109],[-4.5,0.014],[-2.7,-0.049],[-0.9,-0.081],
                          [0.9,-0.081],[2.7,-0.049],[4.5,0.014],[6.3,0.109],[8.1,0.235]]}},
      {"kind":"startrackPlanterBench","name":"스타트렉 원형 화단 벤치","category":"furniture","collection":"startrack",
       "minRoomVersion":11,"placeable":true,"width":3.3,"depth":3.3,"height":2.80,"surfaces":[],
       "interaction":{"capabilities":["seatable"],"seatCount":6,
         "seatPositions":[[0,1.36],[1.17779,0.68],[1.17779,-0.68],[0,-1.36],[-1.17779,-0.68],[-1.17779,0.68]]}},
      {"kind":"startrackTier","name":"스타트렉 관람석 단","category":"furniture","collection":"startrack",
       "minRoomVersion":11,"placeable":true,"width":19.2,"depth":1.85,"height":0.6,"walkableHeight":0.6,"surfaces":[]},
      {"kind":"startrackStep","name":"스타트렉 계단 발판","category":"furniture","collection":"startrack",
       "minRoomVersion":11,"placeable":true,"width":1.6,"depth":1,"height":0.6,"walkableHeight":0.6,"surfaces":[]}
    ]
    $startrack_furniture$::jsonb) WITH ORDINALITY AS entries(item, ordinal)
)
INSERT INTO space_furniture_catalog (kind, display_order, min_room_version, placeable, definition, seat_anchor_count)
SELECT item->>'kind', (SELECT MAX(display_order) FROM space_furniture_catalog) + ordinal,
       (item->>'minRoomVersion')::int, (item->>'placeable')::boolean,
       item - ARRAY['kind', 'minRoomVersion', 'placeable'], COALESCE(jsonb_array_length(item #> '{interaction,seatPositions}'), 0)
FROM seed;

INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
VALUES ('startrack', 11, 1, $geometry$
{
  "displayName":"스타트렉","groundName":"스타트렉 발표 광장",
  "building":{"minX":-15,"maxX":15,"minZ":-8,"maxZ":7,"height":5.6},
  "walls":[{"x":0,"z":-8,"width":30.2,"depth":0.24,"height":5.6}],
  "openings":{
    "left":[],"right":[],
    "back":[
      {"x":-9.85,"width":8.2,"sill":0.45,"top":4.8,"divisions":4},
      {"x":9.85,"width":8.2,"sill":0.45,"top":4.8,"divisions":4}
    ]
  },
  "clearPaths":[
    {"minX":-13.7,"maxX":-11.7,"minZ":-4.4,"maxZ":10.2},
    {"minX":11.7,"maxX":13.7,"minZ":-4.4,"maxZ":10.2},
    {"minX":-10,"maxX":10,"minZ":-3.1,"maxZ":-1.2}
  ],
  "facilityWalk":[
    {"id":"screen-plinth","minX":-3.45,"maxX":3.45,"minZ":-6.55,"maxZ":-4.85},
    {"id":"bleacher-back-rail","minX":-9.7,"maxX":9.7,"minZ":5.14,"maxZ":5.25},
    {"id":"rear-planter","minX":-9.6,"maxX":9.6,"minZ":5.25,"maxZ":6.1},
    {"id":"presenter-counter","minX":9.55,"maxX":11.2,"minZ":-1.75,"maxZ":-0.95},
    {"id":"left-stair-rail","minX":-11.33,"maxX":-11.22,"minZ":-0.22,"maxZ":4.73},
    {"id":"right-stair-rail","minX":11.22,"maxX":11.33,"minZ":-0.22,"maxZ":4.73},
    {"id":"bleacher-av-rack","minX":10,"maxX":10.68,"minZ":4.78,"maxZ":5.37}
  ],
  "facilityPlacement":[
    {"id":"screen-plinth","minX":-3.45,"maxX":3.45,"minZ":-6.55,"maxZ":-4.85},
    {"id":"bleacher-back-rail","minX":-9.7,"maxX":9.7,"minZ":5.14,"maxZ":5.25},
    {"id":"rear-planter","minX":-9.6,"maxX":9.6,"minZ":5.25,"maxZ":6.1},
    {"id":"presenter-counter","minX":9.55,"maxX":11.2,"minZ":-1.75,"maxZ":-0.95},
    {"id":"left-stair-rail","minX":-11.33,"maxX":-11.22,"minZ":-0.22,"maxZ":4.73},
    {"id":"right-stair-rail","minX":11.22,"maxX":11.33,"minZ":-0.22,"maxZ":4.73},
    {"id":"bleacher-av-rack","minX":10,"maxX":10.68,"minZ":4.78,"maxZ":5.37}
  ],
  "zones":[{"id":"hall","name":"스타트렉 발표 광장","minX":-15,"maxX":15,"minZ":-8,"maxZ":7}],
  "entrance":{"minX":-15,"maxX":15,"minZ":7,"maxZ":10.2},
  "island":{
    "surface":{"minX":-29,"maxX":29,"minZ":-25,"maxZ":29},
    "walkable":{"minX":-25,"maxX":25,"minZ":-21,"maxZ":25},"bottomY":-8.5,
    "entrance":{"minX":-25,"maxX":25,"minZ":7,"maxZ":25},
    "exterior":[
      {"minX":-25,"maxX":25,"minZ":7,"maxZ":25},
      {"minX":-25,"maxX":-15,"minZ":-21,"maxZ":7},
      {"minX":15,"maxX":25,"minZ":-21,"maxZ":7},
      {"minX":-15,"maxX":15,"minZ":-21,"maxZ":-8}
    ]
  },
  "yard":{"minX":-25,"maxX":25,"minZ":7,"maxZ":25},
  "exterior":[
    {"minX":-25,"maxX":25,"minZ":7,"maxZ":25},
    {"minX":-25,"maxX":-15,"minZ":-21,"maxZ":7},
    {"minX":15,"maxX":25,"minZ":-21,"maxZ":7},
    {"minX":-15,"maxX":15,"minZ":-21,"maxZ":-8}
  ]
}
$geometry$::jsonb);

INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
VALUES ('startrack', 11, $spawn$ {"x":-12,"z":8.8} $spawn$::jsonb, $room$
{
  "version":11,"template":"startrack","name":"스타트렉","theme":"studio",
  "avatarColor":"#536bd6","accentColor":"#7b9b6d","matColor":"#7d8b9d","food":"pizza","coverPhoto":"","notice":"",
  "atmosphere":{
    "backgroundColor":"#c4d9e1","backgroundStyle":"gradient","ambient":100,"sunlight":90,
    "warmth":35,"sunAngle":330,"lamps":85,"shadowSoftness":60,"shadows":true,
    "wallColor":"","floorColor":"","wallMaterial":"auto","floorMaterial":"concrete",
    "wallPatternScale":1,"floorPatternScale":1
  },
  "items":[
    {"id":"planter-bench","kind":"startrackPlanterBench","x":5.95,"z":-5,"rotation":0},
    {"id":"bench-front","kind":"startrackBench","x":0,"z":0.45,"rotation":2},
    {"id":"bench-middle","kind":"startrackBench","x":0,"z":2.3,"rotation":2},
    {"id":"bench-back","kind":"startrackBench","x":0,"z":4.15,"rotation":2},
    {"id":"tier-middle","kind":"startrackTier","x":0,"z":1.955,"rotation":0,"scaleY":1},
    {"id":"tier-back","kind":"startrackTier","x":0,"z":3.805,"rotation":0,"scaleY":2},
    {"id":"step-left-1","kind":"startrackStep","x":-10.4,"z":-0.02,"rotation":0,"scaleY":0.333333,"scaleZ":0.4},
    {"id":"step-left-2","kind":"startrackStep","x":-10.4,"z":0.39,"rotation":0,"scaleY":0.666667,"scaleZ":0.42},
    {"id":"step-left-3","kind":"startrackStep","x":-10.4,"z":1.225,"rotation":0,"scaleY":1,"scaleZ":1.25},
    {"id":"step-left-4","kind":"startrackStep","x":-10.4,"z":2.05,"rotation":0,"scaleY":1.333333,"scaleZ":0.4},
    {"id":"step-left-5","kind":"startrackStep","x":-10.4,"z":2.45,"rotation":0,"scaleY":1.666667,"scaleZ":0.4},
    {"id":"step-left-6","kind":"startrackStep","x":-10.4,"z":3.69,"rotation":0,"scaleY":2,"scaleZ":2.08},
    {"id":"step-right-1","kind":"startrackStep","x":10.4,"z":-0.02,"rotation":0,"scaleY":0.333333,"scaleZ":0.4},
    {"id":"step-right-2","kind":"startrackStep","x":10.4,"z":0.39,"rotation":0,"scaleY":0.666667,"scaleZ":0.42},
    {"id":"step-right-3","kind":"startrackStep","x":10.4,"z":1.225,"rotation":0,"scaleY":1,"scaleZ":1.25},
    {"id":"step-right-4","kind":"startrackStep","x":10.4,"z":2.05,"rotation":0,"scaleY":1.333333,"scaleZ":0.4},
    {"id":"step-right-5","kind":"startrackStep","x":10.4,"z":2.45,"rotation":0,"scaleY":1.666667,"scaleZ":0.4},
    {"id":"step-right-6","kind":"startrackStep","x":10.4,"z":3.69,"rotation":0,"scaleY":2,"scaleZ":2.08},
    {"id":"common-clubDashboard","kind":"clubDashboard","x":-12.1,"z":-7.15,"rotation":0},
    {"id":"common-activityBoard","kind":"activityBoard","x":-9.2,"z":-7.15,"rotation":0},
    {"id":"music-console","kind":"musicConsole","x":10.3,"z":-7.05,"rotation":0},
    {"id":"window-plant-left","kind":"leafyPlant","x":-14,"z":-6.9,"rotation":0},
    {"id":"window-plant-right","kind":"leafyPlant","x":14,"z":-6.9,"rotation":0}
  ]
}
$room$::jsonb);

INSERT INTO space_blueprint_default (template_key, blueprint_version) VALUES ('startrack', 11);
