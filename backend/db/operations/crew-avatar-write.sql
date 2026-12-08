-- Both applying a preset and restoring a backup populate crew_avatar_writes.
INSERT INTO member_avatar (
    member_id, version, hair, skin, hair_color, face, eyes, eyebrows, nose, mouth, glasses,
    outfit, shoes, shoe_color, hat, hat_color, bag, bag_color, handheld, details, created_at, updated_at
)
SELECT member_id, version, hair, skin, hair_color, face, eyes, eyebrows, nose, mouth, glasses,
       outfit, shoes, shoe_color, hat, hat_color, bag, bag_color, handheld, details, created_at, updated_at
FROM crew_avatar_writes
ON CONFLICT (member_id) DO UPDATE
SET (version, hair, skin, hair_color, face, eyes, eyebrows, nose, mouth, glasses, outfit, shoes,
     shoe_color, hat, hat_color, bag, bag_color, handheld, details, created_at, updated_at)
    = (excluded.version, excluded.hair, excluded.skin, excluded.hair_color, excluded.face, excluded.eyes,
       excluded.eyebrows, excluded.nose, excluded.mouth, excluded.glasses, excluded.outfit, excluded.shoes,
       excluded.shoe_color, excluded.hat, excluded.hat_color, excluded.bag, excluded.bag_color, excluded.handheld,
       excluded.details, excluded.created_at, excluded.updated_at);
