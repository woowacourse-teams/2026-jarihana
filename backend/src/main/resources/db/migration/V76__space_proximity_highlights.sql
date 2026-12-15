CREATE TABLE space_proximity_highlight (
    template_key VARCHAR(32) PRIMARY KEY REFERENCES space_blueprint_default (template_key),
    settings JSONB NOT NULL CHECK (jsonb_typeof(settings) = 'object')
);

INSERT INTO space_proximity_highlight (template_key, settings)
VALUES ('startrack-christmas', '{
    "christmas:tree": 8.4,
    "christmas:snowman": 4.2,
    "christmas:gift": 4.2,
    "christmas:notice-board": 5.6
}'::jsonb);
