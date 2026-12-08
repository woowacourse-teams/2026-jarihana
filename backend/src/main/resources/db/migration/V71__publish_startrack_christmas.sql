-- Keep the 13th-floor interior, fixed seats and stairs from the published floor.
WITH source AS (
    SELECT geometry, geometry_schema_version, geometry->'building' AS building
    FROM space_blueprint
    WHERE template_key = 'startrack' AND blueprint_version = 19
), winter AS (
    SELECT $winter_yard$
    {"minX":-190,"maxX":190,"minZ":-150,"maxZ":160}
    $winter_yard$::jsonb AS yard, $christmas_scenery$
    {
      "pond":{"x":48,"z":36,"radiusX":8.5,"radiusZ":5.5},
      "lake":{"x":120,"z":46,"radiusX":41,"radiusZ":28},
      "shelter":{"x":-23,"z":58},
      "lookout":{"x":61,"z":-15},
      "rocks":[{"x":-69,"z":-8,"width":5,"height":4.8,"depth":4.5},{"x":-59.5,"z":-9,"width":4.5,"height":5.3,"depth":4.4},
        {"x":-69.4,"z":-13.5,"width":4.4,"height":6.3,"depth":6.3},{"x":-59.4,"z":-15,"width":4.3,"height":6.8,"depth":6.2},
        {"x":-67.6,"z":-20,"width":4.2,"height":4.3,"depth":4.7},{"x":-58,"z":-21,"width":3.6,"height":4.9,"depth":4.2},
        {"x":-56,"z":37,"width":2.8,"height":2.4,"depth":2.8},{"x":-44,"z":-45,"width":3.9,"height":3,"depth":3.2},
        {"x":43,"z":41,"width":2.7,"height":1.7,"depth":2.4},{"x":54,"z":40,"width":3.1,"height":2.3,"depth":2.8}],
      "trails":[
        [[-17,20],[-31,25],[-43,29],[-50,22],[-56,9],[-64,0],[-64,-8],[-64,-16],[-63,-26],[-56,-37],[-47,-44]],
        [[-43,29],[-49,39],[-42,48],[-32,52],[-23,55],[-13,54],[3,48],[14,42],[24,36],[35,28]],
        [[35,28],[42,30],[49,31],[57,33],[61,25],[61,16],[66,9],[66,1],[63,-6],[61,-12]],
        [[61,-19],[58,-27],[50,-33],[38,-37],[26,-42],[13,-44],[2,-42],[-11,-44],[-23,-44],[-36,-41],[-47,-44]],
        [[-47,-44],[-54,-56],[-45,-68],[-31,-76],[-14,-80],[4,-82],[25,-71],[45,-66],[63,-65],[78,-62],[86,-70],[101,-66],[99,-48],[93,-36],[77,-24],[61,-19]],
        [[-23,55],[-13,65],[-5,79],[9,87],[22,92],[34,91],[49,87],[62,81],[65,61],[70,50],[64,40],[57,33]],
        [[-64,0],[-77,2],[-88,9],[-100,13],[-112,10],[-108,-3],[-97,-12],[-101,-22],[-90,-29],[-76,-29],[-63,-26]],
        [[-49,39],[-57,43],[-68,48],[-77,54],[-81,65],[-66,76],[-42,68],[-23,55]],
        [[57,33],[65,39],[79,45],[82,58],[93,70],[115,77],[136,75],[155,66],[165,48],[162,32],[149,23],[126,16],[104,20],[85,28],[74,34],[65,39]],
        [[155,66],[168,78],[166,95],[146,114],[124,124],[94,114],[77,100],[62,81]],
        [[99,-48],[120,-57],[143,-54],[161,-44],[163,-23],[164,5],[149,23]],
        [[-112,10],[-130,25],[-148,43],[-155,66],[-146,89],[-120,98],[-93,90],[-81,65]],
        [[-54,-56],[-62,-82],[-69,-103],[-60,-124],[-37,-130],[-15,-115],[4,-82]]
      ],
      "lanterns":[{"x":2,"z":14},{"x":4.4,"z":20},{"x":18,"z":17},{"x":-12,"z":19},
        {"x":37,"z":27},{"x":48,"z":30},{"x":-34,"z":43},{"x":-60,"z":14},{"x":53,"z":-26},{"x":7,"z":-46},
        {"x":75,"z":42},{"x":83,"z":58},{"x":98,"z":73},{"x":134,"z":76},{"x":157,"z":65},{"x":160,"z":32},{"x":125,"z":16},{"x":101,"z":22}]
    }
    $christmas_scenery$::jsonb AS scenery, $christmas_event$
    {
      "tree":{"x":14,"z":21,"height":12},
      "noticeBoard":{"x":7,"z":19.2,"rotation":0},
      "wantedSighting":"큰 얼음 호수의 남쪽 숲, 바깥 능선으로 오르는 길 근처에서 봤대요.",
      "snowmen":[
        {"id":"snowman-wanted","x":143,"z":93,"body":"tall","rotation":3.14},
        {"id":"snowman-wanted-silk-hat","x":-154,"z":-115,"body":"round","hat":"top","hatColor":"#365347","scarf":"#377f5a","prop":"cane",
          "wantedPoster":{"title":"실크햇 눈사람","clues":["짙은 초록 실크햇","초록 목도리","손에 든 지팡이 사탕"],"portrait":"wanted-snowman-silk-hat.png","sighting":"북서쪽 맵 외곽의 깊은 숲을 살펴보세요."}},
        {"id":"snowman-entrance","x":-3,"z":22,"hat":"beanie","scarf":"#e5aa38"}
      ]
    }
    $christmas_event$::jsonb AS event
), mounds(x, z, "radiusX", "radiusZ", height) AS (
    VALUES (-68, 48, 28, 29, 19), (61, -14, 24, 24, 16), (-27, -47, 25, 19, 15),
        (57, 54, 19, 12, 8), (-97, -12, 32, 39, 25), (-112, 10, 17, 24, 19),
        (86, -70, 34, 30, 30), (99, -48, 21, 27, 20), (34, 91, 35, 24, 23),
        (62, 81, 26, 24, 18), (-54, -54, 30, 27, 23), (4, -82, 30, 20, 18),
        (-155, 66, 28, 35, 23), (161, -44, 26, 34, 26), (146, 114, 34, 32, 25), (-60, -124, 35, 24, 20)
), hills AS (
    SELECT jsonb_agg(jsonb_build_object('level', 1, 'walkSurface',
            to_jsonb(mound) || '{"shape":"mound"}'::jsonb) ORDER BY z, x) AS surfaces,
        jsonb_agg(jsonb_build_object('level', 1, 'minX', x - "radiusX", 'maxX', x + "radiusX",
            'minZ', z - "radiusZ", 'maxZ', z + "radiusZ") ORDER BY z, x) AS placement_bounds
    FROM mounds AS mound
), trail_segments AS (
    SELECT lseg(start, finish) AS segment
    FROM (
        SELECT point((position->>0)::double precision, (position->>1)::double precision) AS start,
            lead(point((position->>0)::double precision, (position->>1)::double precision))
                OVER (PARTITION BY route ORDER BY step) AS finish
        FROM winter
        CROSS JOIN LATERAL jsonb_array_elements(scenery->'trails') WITH ORDINALITY AS trails(path, route)
        CROSS JOIN LATERAL jsonb_array_elements(path) WITH ORDINALITY AS points(position, step)
    ) AS route_points
    WHERE finish IS NOT NULL
), landmarks AS (
    SELECT jsonb_agg(jsonb_build_object('level', 1, 'minX', x - width / 2, 'maxX', x + width / 2,
        'minZ', z - depth / 2, 'maxZ', z + depth / 2) ORDER BY z, x) AS obstacles
    FROM (
        SELECT x, z, width * .86 AS width, depth * .86 AS depth
        FROM winter CROSS JOIN LATERAL jsonb_to_recordset(scenery->'rocks') AS rock(x numeric, z numeric, width numeric, depth numeric)
        UNION ALL VALUES (-23, 59.7, 4.4, .42), (-25.1, 58.6, .42, 2.3), (-20.9, 58.6, .42, 2.3),
            (59.1, -15, .2, 3.1), (62.9, -15, .2, 3.1)
    ) AS solid(x, z, width, depth)
), gift_zones(number, x, z, hint) AS (
    VALUES (1, -53, 36, '서쪽 숲길에서 바위 협곡과 통나무 쉼터로 갈라지는 곳을 찾아보세요.'),
        (2, -163, 71, '서쪽 외곽의 높은 봉우리 뒤편에 있어요.'),
        (3, -137, -48, '바위 협곡을 지나 북서쪽으로 더 깊이 들어가 보세요.'),
        (4, -50, -106, '북쪽 외곽 봉우리로 향하는 숲길의 오른편을 살펴보세요.'),
        (5, 15, -137, '맵 북쪽 가장자리의 설송 사이에 있어요.'),
        (6, 164, -58, '얼음 호수 북동쪽 봉우리에서 바깥 능선 쪽을 둘러보세요.'),
        (7, 94, -57, '전망대 뒤쪽의 높은 능선과 능선 사이를 살펴보세요.'),
        (8, 168, 55, '큰 얼음 호수를 건너 동쪽 호숫가 숲으로 들어가 보세요.'),
        (9, 62, 129, '남쪽 언덕에서 더 남쪽으로 내려가면 외곽 숲에 있어요.'),
        (10, -112, 135, '통나무 쉼터를 지나 남서쪽 가장자리까지 가 보세요.')
), gifts AS (
    SELECT jsonb_agg(jsonb_build_object('id', 'gift-' || number,
        'x', x + (hashtextextended(number::text, 461) & 7) - 3,
        'z', z + (hashtextextended(number::text, 467) & 7) - 3, 'hint', hint) ORDER BY number) AS boxes
    FROM gift_zones
), pines AS (
    SELECT spot.x, spot.z, 4.0 + (hashtextextended(seed, 54) & 127) / 12.0 AS height
    FROM generate_series(-44, 44) AS col CROSS JOIN generate_series(-35, 37) AS row
    CROSS JOIN LATERAL (VALUES (col || '/' || row)) AS grid(seed)
    CROSS JOIN LATERAL (VALUES (
        col * 4.2 + ((hashtextextended(seed, 17) & 31) - 15) / 16.0,
        row * 4.2 + ((hashtextextended(seed, 29) & 31) - 15) / 16.0)) AS spot(x, z)
    CROSS JOIN source CROSS JOIN winter CROSS JOIN gifts
    WHERE (abs(col) <= 30 AND row BETWEEN -24 AND 26 AND
          ((abs(col) < 21 AND row BETWEEN -17 AND 19) OR (hashtextextended(seed, 33) & 3) <> 0)
          OR (abs(col) > 30 OR row NOT BETWEEN -24 AND 26) AND (hashtextextended(seed, 33) & 7) < 5)
      AND NOT (spot.x BETWEEN (building->>'minX')::numeric - 3 AND (building->>'maxX')::numeric + 3
          AND spot.z BETWEEN (building->>'minZ')::numeric - 3 AND (building->>'maxZ')::numeric + 3)
      AND ((spot.x - 6) / 22)^2 + ((spot.z - 28) / 17)^2 > 1
      AND ((spot.x - (scenery->'pond'->>'x')::numeric) / ((scenery->'pond'->>'radiusX')::numeric + 2))^2
        + ((spot.z - (scenery->'pond'->>'z')::numeric) / ((scenery->'pond'->>'radiusZ')::numeric + 2))^2 > 1
      AND ((spot.x - (scenery->'lake'->>'x')::numeric) / ((scenery->'lake'->>'radiusX')::numeric + 3))^2
        + ((spot.z - (scenery->'lake'->>'z')::numeric) / ((scenery->'lake'->>'radiusZ')::numeric + 3))^2 > 1
      AND NOT EXISTS (
          SELECT 1 FROM trail_segments WHERE point(spot.x, spot.z) <-> segment < 1.9
      )
      AND NOT EXISTS (
          SELECT 1 FROM mounds WHERE height >= 16 AND abs(x - spot.x) < 6 AND abs(z - spot.z) < 6
      )
      AND NOT (abs(spot.x - 86) < 6.5 AND spot.z BETWEEN -70 AND -56)
      AND NOT EXISTS (
          SELECT 1 FROM jsonb_to_recordset(jsonb_build_array(scenery->'shelter', scenery->'lookout')) AS landmark(x numeric,z numeric)
          WHERE abs(landmark.x - spot.x) < 5 AND abs(landmark.z - spot.z) < 5
      )
      AND NOT EXISTS (
          SELECT 1 FROM jsonb_to_recordset(scenery->'rocks') AS rock(x numeric,z numeric,width numeric,depth numeric)
          WHERE abs(rock.x - spot.x) < rock.width / 2 + 1.1 AND abs(rock.z - spot.z) < rock.depth / 2 + 1.1
      )
      AND NOT EXISTS (
          SELECT 1 FROM jsonb_to_recordset(boxes || event->'snowmen' || scenery->'lanterns') AS prop(x numeric, z numeric)
          WHERE abs(prop.x - spot.x) < 2.2 AND abs(prop.z - spot.z) < 2.2
      )
), forest AS (
    SELECT jsonb_agg(to_jsonb(pines) ORDER BY z, x) AS trees,
        jsonb_agg(jsonb_build_object('minX', x - 0.25, 'maxX', x + 0.25,
            'minZ', z - 0.25, 'maxZ', z + 0.25, 'level', 1) ORDER BY z, x) AS obstacles
    FROM pines
), snowman_candidates AS (
    SELECT col, row, point.x, point.z, hashtextextended(seed, 79) AS shuffle,
        abs(point.x) > 120 OR point.z NOT BETWEEN -98 AND 108 AS outer_forest
    FROM generate_series(-14, 14) AS col CROSS JOIN generate_series(-11, 12) AS row
    CROSS JOIN LATERAL (VALUES (col || '/' || row)) AS grid(seed)
    CROSS JOIN LATERAL (VALUES (
        col * 12.6 + ((hashtextextended(seed, 81) & 63) - 31) / 7.0,
        row * 12.6 + ((hashtextextended(seed, 91) & 63) - 31) / 7.0)) AS point(x, z)
    CROSS JOIN source CROSS JOIN winter CROSS JOIN landmarks CROSS JOIN gifts
    WHERE (abs(point.x) > 37 OR abs(point.z) > 39)
      AND NOT (point.x BETWEEN (building->>'minX')::numeric - 2 AND (building->>'maxX')::numeric + 2
          AND point.z BETWEEN (building->>'minZ')::numeric - 2 AND (building->>'maxZ')::numeric + 2)
      AND NOT (point.x BETWEEN 38 AND 58 AND point.z BETWEEN 29 AND 43)
      AND ((point.x - (scenery->'lake'->>'x')::numeric) / ((scenery->'lake'->>'radiusX')::numeric + 2))^2
        + ((point.z - (scenery->'lake'->>'z')::numeric) / ((scenery->'lake'->>'radiusZ')::numeric + 2))^2 > 1
      AND NOT EXISTS (SELECT 1 FROM pines WHERE abs(x - point.x) < 1.5 AND abs(z - point.z) < 1.5)
      AND NOT EXISTS (
          SELECT 1 FROM jsonb_array_elements(obstacles) AS obstacle
          WHERE point.x BETWEEN (obstacle->>'minX')::numeric - 1 AND (obstacle->>'maxX')::numeric + 1
            AND point.z BETWEEN (obstacle->>'minZ')::numeric - 1 AND (obstacle->>'maxZ')::numeric + 1
      )
      AND NOT EXISTS (
          SELECT 1 FROM jsonb_to_recordset(boxes || (event->'snowmen')) AS target(x numeric, z numeric)
          WHERE abs(target.x - point.x) < 2.5 AND abs(target.z - point.z) < 2.5
      )
), decoys AS (
    SELECT jsonb_agg(jsonb_build_object('id', 'snowman-forest-' || col || '-' || row,
        'x', x, 'z', z, 'rotation', (shuffle & 255) / 40.0) ORDER BY shuffle, row, col) AS snowmen
    FROM (
        SELECT *, row_number() OVER (PARTITION BY col < 0, row < 0, outer_forest ORDER BY shuffle, row, col) AS position
        FROM snowman_candidates
    ) AS ranked
    WHERE position <= CASE WHEN outer_forest AND (col >= 0 OR row >= 0) THEN 28 ELSE 27 END
)
INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
SELECT 'startrack-christmas', 19, geometry_schema_version, geometry || jsonb_build_object(
    'displayName', '스타트렉 크리스마스',
    'yard', yard,
    'mezzanine', geometry->'mezzanine' || yard,
    'entrance', yard || jsonb_build_object('minZ', building->'maxZ'),
    'exterior', jsonb_build_array(
        yard || jsonb_build_object('minZ', building->'maxZ'),
        yard || jsonb_build_object('maxZ', building->'minZ'),
        yard || jsonb_build_object('maxX', building->'minX', 'minZ', building->'minZ', 'maxZ', building->'maxZ'),
        yard || jsonb_build_object('minX', building->'maxX', 'minZ', building->'minZ', 'maxZ', building->'maxZ')),
    'facilityWalk', (geometry->'facilityWalk') || forest.obstacles || landmarks.obstacles || surfaces,
    'facilityPlacement', (geometry->'facilityPlacement') || forest.obstacles || landmarks.obstacles || placement_bounds,
    'christmasScenery', scenery || jsonb_build_object('pines', trees),
    'christmasEvent', event || jsonb_build_object('gifts', boxes, 'snowmen', (event->'snowmen') || snowmen))
FROM source CROSS JOIN winter CROSS JOIN forest CROSS JOIN gifts CROSS JOIN decoys CROSS JOIN hills CROSS JOIN landmarks;

INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT 'startrack-christmas', 19, $winter_spawn$
    {"x":7,"z":34,"y":0}
    $winter_spawn$::jsonb,
    jsonb_set(default_room || '{"template":"startrack-christmas","name":"스타트렉 크리스마스"}'::jsonb,
        '{atmosphere,outdoors}', $winter_outdoors$
        {"mode":"fixed","phase":"night","weather":"clear"}
        $winter_outdoors$::jsonb)
FROM space_blueprint_runtime
WHERE template_key = 'startrack' AND blueprint_version = 19;

INSERT INTO space_blueprint_default (template_key, blueprint_version, display_name, description, facility, image_url, display_order)
VALUES ('startrack-christmas', 19, '스타트렉 크리스마스', '설산 숲속의 13층 스타트렉에서 크리스마스를 즐겨요.',
    '트리 꾸미기 · 선물 상자 찾기 · 수배 눈사람 찾기', '/clubhouse-themes/startrack.webp', 90);
