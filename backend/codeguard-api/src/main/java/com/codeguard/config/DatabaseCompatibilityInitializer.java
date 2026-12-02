package com.codeguard.config;

import javax.sql.DataSource;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import java.sql.Connection;
import java.sql.Statement;

@Configuration
public class DatabaseCompatibilityInitializer {
    @Bean
    CommandLineRunner normalizeEmployeeTeamNullability(DataSource dataSource) {
        return args -> {
            try (Connection connection = dataSource.getConnection(); Statement statement = connection.createStatement()) {
                try { statement.execute("ALTER TABLE employees ALTER COLUMN team_id DROP NOT NULL"); } catch (Exception ignored) {}
                try { statement.execute("ALTER TABLE projects ALTER COLUMN repository_path DROP NOT NULL"); } catch (Exception ignored) {}
                try { statement.execute("ALTER TABLE projects ALTER COLUMN team_id DROP NOT NULL"); } catch (Exception ignored) {}
            } catch (Exception ignored) {
                // Safe for fresh databases or schemas where the column is already nullable.
            }
        };
    }
}
