-- Keep the first trail junction hint and publish nine refreshed hints.
WITH hints(id, hint) AS (
    VALUES ('gift-2', '서쪽 바깥 숲의 높은 봉우리에서 정상보다 남서쪽 사면을 살펴보세요.'),
           ('gift-4', '북서쪽 바깥 능선길을 올라가다가 높은 봉우리의 남동쪽 눈밭을 살펴보세요.'),
           ('gift-6', '큰 얼음 호수 북쪽의 바깥 능선길을 동쪽으로 따라가다가 끝자락에서 북쪽 사면을 살펴보세요.'),
           ('gift-7', '능선 전망대에서 북동쪽 숲길을 따라 올라가다가 동쪽 호수로 갈라지는 길을 지나 북쪽 오르막을 살펴보세요.'),
           ('gift-9', '남쪽 숲길과 호수 남쪽 순환길이 만나는 언덕을 지나, 더 남쪽의 외곽 숲을 살펴보세요.'),
           ('gift-13', '서쪽 바깥 순환길을 따라가다가 서쪽으로 가던 길이 남쪽으로 꺾이는 곳을 살펴보세요.'),
           ('gift-17', '큰 얼음 호수 남쪽 호숫길을 동쪽으로 따라가다가 길 바깥쪽 눈밭을 살펴보세요.'),
           ('gift-19', '남쪽 숲길에서 가장 높이 올라가는 언덕의 꼭대기 근처를 살펴보세요.'),
           ('gift-20', '얼어붙은 작은 연못에서 통나무 쉼터 쪽으로 이어지는 숲길을 따라가 보세요.')
), refreshed AS (
    SELECT old.template_key, old.geometry_schema_version,
           jsonb_set(old.geometry, '{christmasEvent,gifts}', jsonb_agg(
               CASE WHEN hints.id IS NOT NULL THEN gift.box || jsonb_build_object('hint', hints.hint)
                    WHEN gift.box->>'id' = 'gift-1' THEN gift.box
                    ELSE gift.box - 'hint'
               END ORDER BY gift.position
           )) AS geometry
    FROM space_blueprint AS old
    CROSS JOIN LATERAL jsonb_array_elements(old.geometry #> '{christmasEvent,gifts}')
        WITH ORDINALITY AS gift(box, position)
    LEFT JOIN hints ON hints.id = gift.box->>'id'
    WHERE old.template_key = 'startrack-christmas' AND old.blueprint_version = 20
    GROUP BY old.template_key, old.geometry_schema_version, old.geometry
)
INSERT INTO space_blueprint (template_key, blueprint_version, geometry_schema_version, geometry)
SELECT template_key, 21, geometry_schema_version, geometry FROM refreshed;

INSERT INTO space_blueprint_runtime (template_key, blueprint_version, spawn, default_room)
SELECT template_key, 21, spawn, default_room
FROM space_blueprint_runtime
WHERE template_key = 'startrack-christmas' AND blueprint_version = 20;

UPDATE space_blueprint_default
SET blueprint_version = 21
WHERE template_key = 'startrack-christmas' AND blueprint_version = 20;

UPDATE group_space
SET blueprint_version = 21, revision = revision + 1, updated_at = CURRENT_TIMESTAMP
WHERE blueprint_template_key = 'startrack-christmas' AND blueprint_version = 20;
