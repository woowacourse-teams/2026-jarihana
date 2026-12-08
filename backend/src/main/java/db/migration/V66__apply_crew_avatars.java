package db.migration;

import org.flywaydb.core.api.migration.BaseJavaMigration;
import org.flywaydb.core.api.migration.Context;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.Base64;
import java.util.zip.CRC32;
import java.util.zip.GZIPInputStream;

public class V66__apply_crew_avatars extends BaseJavaMigration {
    private static final String SQL_RESOURCE = "/db/V66-crew-avatar-data.sql";
    private static final int MAX_MANIFEST_BYTES = 256 * 1024;

    @Override
    public Integer getChecksum() {
        var checksum = new CRC32();
        checksum.update(readSql());
        return (int) checksum.getValue();
    }

    @Override
    public void migrate(Context context) throws SQLException {
        var settings = context.getConfiguration().getPlaceholders();
        String encodedManifest = settings.getOrDefault("crewAvatarManifest", "");
        if (encodedManifest.isBlank()) {
            if (Boolean.parseBoolean(settings.get("crewAvatarRequired"))) {
                throw new IllegalStateException("CREW_AVATAR_PRESETS_GZIP is required for the crew avatar migration.");
            }
            return;
        }

        String manifest = readManifest(encodedManifest);
        Connection connection = context.getConnection();
        try (var statement = connection.createStatement()) {
            statement.execute("SET LOCAL lock_timeout = '5s'");
            statement.execute("CREATE TEMP TABLE crew_avatar_manifest (payload JSONB NOT NULL) ON COMMIT DROP");
            try (var insert = connection.prepareStatement("""
                    INSERT INTO crew_avatar_manifest
                    SELECT value FROM jsonb_array_elements(CAST(? AS jsonb))
                    """)) {
                insert.setString(1, manifest);
                insert.executeUpdate();
            }
            statement.execute(new String(readSql(), StandardCharsets.UTF_8));
        } catch (SQLException exception) {
            // PostgreSQL error details may include the rejected row from the private manifest.
            throw new SQLException("Crew avatar migration failed. Check the roster, manifest and database constraints."
                    + " SQLSTATE " + exception.getSQLState(), exception.getSQLState());
        }
    }

    private static String readManifest(String encodedManifest) {
        var mapper = new ObjectMapper();
        var manifest = mapper.createArrayNode();
        try (var gzip = new GZIPInputStream(new ByteArrayInputStream(Base64.getDecoder().decode(encodedManifest)))) {
            byte[] bytes = gzip.readNBytes(MAX_MANIFEST_BYTES + 1);
            if (bytes.length > MAX_MANIFEST_BYTES) {
                throw new IllegalStateException("Crew avatar manifest exceeds the decompressed size limit.");
            }
            String ndjson = StandardCharsets.UTF_8.newDecoder().decode(ByteBuffer.wrap(bytes)).toString();
            for (String line : ndjson.lines().toList()) {
                manifest.add(mapper.readTree(line));
            }
            return mapper.writeValueAsString(manifest);
        } catch (IOException | IllegalArgumentException | JacksonException exception) {
            throw new IllegalStateException("CREW_AVATAR_PRESETS_GZIP must contain base64-encoded gzip UTF-8 NDJSON.");
        }
    }

    private static byte[] readSql() {
        try (var sql = V66__apply_crew_avatars.class.getResourceAsStream(SQL_RESOURCE)) {
            if (sql == null) {
                throw new IllegalStateException("Crew avatar migration SQL resource is missing.");
            }
            return sql.readAllBytes();
        } catch (IOException exception) {
            throw new UncheckedIOException(exception);
        }
    }
}
