-- Enable placement in the application version that checks exhibit ownership.
INSERT INTO space_furniture_catalog (kind, display_order, min_room_version, placeable, definition)
SELECT 'startrackCrewBench', MAX(display_order) + 1, 11, false,
       '{"name":"스타트렉 크루 벤치","category":"furniture","collection":"startrack",
         "width":9.7,"depth":6.4,"height":2.8,"surfaces":[]}'::jsonb
FROM space_furniture_catalog;
