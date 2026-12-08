-- Keep gift-1 through gift-10 in place so existing discoveries still count.
WITH added_gifts(number, x, z, hint) AS (
    VALUES (11, -73, 50, '통나무 쉼터에서 서쪽으로 이어지는 숲길 가장자리를 보세요.'),
           (12, -127, 94, '남서쪽 바깥 순환길이 동쪽으로 굽는 곳을 살펴보세요.'),
           (13, -146, 43, '서쪽 바깥 순환길에서 남쪽으로 내려가는 길을 찾아보세요.'),
           (14, -65, -91, '북서쪽 외곽으로 올라가는 능선 길에서 찾아보세요.'),
           (15, -4, -84, '북쪽을 가로지르는 숲길의 가장자리를 살펴보세요.'),
           (16, 124, -56, '북동쪽 바깥 능선을 따라 동쪽으로 걸어 보세요.'),
           (17, 141, 74, '큰 얼음 호수의 남동쪽 호숫길을 살펴보세요.'),
           (18, 148, 113, '호수 남쪽 바깥 순환길이 크게 굽는 곳을 찾아보세요.'),
           (19, 33, 90, '남쪽 숲길이 호수 쪽으로 방향을 바꾸는 곳을 살펴보세요.'),
           (20, 10, 46, '마당에서 통나무 쉼터로 향하는 샛길을 살펴보세요.')
), boxes AS (
    SELECT jsonb_agg(jsonb_build_object('id', 'gift-' || number, 'x', x, 'z', z, 'hint', hint) ORDER BY number) AS gifts
    FROM added_gifts
)
INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
SELECT template_key, 20, geometry_schema_version,
    jsonb_set(geometry, '{christmasEvent,gifts}', (geometry #> '{christmasEvent,gifts}') || boxes.gifts)
FROM space_blueprint CROSS JOIN boxes
WHERE template_key = 'startrack-christmas' AND blueprint_version = 19;

INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT template_key, 20, spawn, default_room
FROM space_blueprint_runtime
WHERE template_key = 'startrack-christmas' AND blueprint_version = 19;

UPDATE space_blueprint_default
SET blueprint_version = 20
WHERE template_key = 'startrack-christmas' AND blueprint_version = 19;

UPDATE group_space
SET blueprint_version = 20, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
WHERE blueprint_template_key = 'startrack-christmas' AND blueprint_version = 19;
