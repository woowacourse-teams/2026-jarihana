package com.project.jarihana.realtime.room.persistence;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.project.jarihana.realtime.config.RealtimeEnvironment;
import com.project.jarihana.realtime.layout.BlueprintRef;
import com.project.jarihana.realtime.layout.BlueprintRuntime;
import com.project.jarihana.realtime.room.domain.Vec3;
import java.sql.ResultSet;
import java.util.Optional;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import tools.jackson.databind.json.JsonMapper;

class RoomReadRepositoryTest {
    @ParameterizedTest
    @ValueSource(strings = {"{\"x\":2,\"y\":3.8,\"z\":4}", "{\"x\":2,\"z\":4}"})
    @SuppressWarnings("unchecked")
    void blueprintPreservesDeclaredSpawnHeightAndDefaultsLegacySpawnToGround(String spawn) throws Exception {
        var databases = mock(RealtimeDatabases.class);
        var client = mock(JdbcClient.class);
        var statement = mock(JdbcClient.StatementSpec.class);
        JdbcClient.MappedQuerySpec<BlueprintRuntime> query = mock(JdbcClient.MappedQuerySpec.class);
        var row = mock(ResultSet.class);
        when(databases.client(RealtimeEnvironment.DEV)).thenReturn(client);
        when(client.sql(anyString())).thenReturn(statement);
        when(statement.param(anyString(), any())).thenReturn(statement);
        when(row.getString("spawn")).thenReturn(spawn);
        when(row.getString("geometry")).thenReturn("{}");
        when(row.getString("default_room")).thenReturn("{\"items\":[]}");
        when(statement.query(any(RowMapper.class))).thenAnswer(invocation -> {
            RowMapper<BlueprintRuntime> reader = invocation.getArgument(0);
            BlueprintRuntime result = reader.mapRow(row, 0);
            when(query.optional()).thenReturn(Optional.of(result));
            return query;
        });
        var repository = new RoomReadRepository(databases, mock(RuntimeSchema.class), JsonMapper.builder().build());

        var blueprint = repository.blueprint(RealtimeEnvironment.DEV, new BlueprintRef("startrack", 18));

        assertThat(blueprint.spawn()).isEqualTo(new Vec3(2, spawn.contains("y") ? 3.8 : 0, 4));
    }
}
