-- Only clients predating explicit blueprint references used the document version as a map version.
-- Preserve their published combinations. New maps resolve through space_blueprint_default.
CREATE TABLE space_blueprint_legacy_document (
    template_key VARCHAR(32) NOT NULL,
    blueprint_version INTEGER NOT NULL,
    PRIMARY KEY (template_key, blueprint_version),
    FOREIGN KEY (template_key, blueprint_version) REFERENCES space_blueprint
);

INSERT INTO space_blueprint_legacy_document (template_key, blueprint_version)
SELECT template_key, blueprint_version FROM space_blueprint
WHERE (template_key IN ('lounge', 'climbing', 'boardgame', 'dining', 'band') AND blueprint_version BETWEEN 8 AND 11)
   OR (template_key IN ('study', 'photo') AND blueprint_version BETWEEN 9 AND 11)
   OR (template_key = 'lounge' AND blueprint_version = 12);

-- Preserve the old facility retention policy independently of the catalog's display collection.
ALTER TABLE space_furniture_catalog ADD COLUMN blueprint_only BOOLEAN NOT NULL DEFAULT false;
UPDATE space_furniture_catalog SET blueprint_only = true
WHERE definition->>'collection' = 'startrack' AND NOT placeable;
