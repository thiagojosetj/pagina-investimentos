package io.github.thiagojosetj.portfolio.holdings.application;

import static org.assertj.core.api.Assertions.assertThat;

import java.sql.DriverManager;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.testcontainers.postgresql.PostgreSQLContainer;

class MovementMigrationIntegrationTest {
  @Test
  void preservesExistingPurchaseAcrossUpgrade() throws Exception {
    try (var database = new PostgreSQLContainer("postgres:18.6-bookworm")) {
      database.start();
      Flyway.configure()
          .dataSource(database.getJdbcUrl(), database.getUsername(), database.getPassword())
          .target("3")
          .load()
          .migrate();
      var owner = UUID.randomUUID();
      var portfolio = UUID.randomUUID();
      var category = UUID.randomUUID();
      var asset = UUID.randomUUID();
      var purchase = UUID.randomUUID();
      try (var connection =
              DriverManager.getConnection(
                  database.getJdbcUrl(), database.getUsername(), database.getPassword());
          var statement = connection.createStatement()) {
        statement.execute(
            "INSERT INTO app_user (id, display_name) VALUES ('" + owner + "', 'Sintético')");
        statement.execute(
            "INSERT INTO portfolio (id, owner_user_id, name) VALUES ('"
                + portfolio
                + "', '"
                + owner
                + "', 'Teste')");
        statement.execute(
            "INSERT INTO allocation_class (id, portfolio_id, name, display_order, target_percentage) VALUES ('"
                + category
                + "', '"
                + portfolio
                + "', 'Classe', 0, 100)");
        statement.execute(
            "INSERT INTO portfolio_asset (id, portfolio_id, allocation_class_id, name) VALUES ('"
                + asset
                + "', '"
                + portfolio
                + "', '"
                + category
                + "', 'Ativo')");
        statement.execute(
            "INSERT INTO portfolio_purchase (id, portfolio_id, asset_id, trade_date, quantity, unit_price, fee, gross_cost, idempotency_key, created_by, created_at) VALUES ('"
                + purchase
                + "', '"
                + portfolio
                + "', '"
                + asset
                + "', '2026-01-01', 2, 10, 1, 21, 'chave', '"
                + owner
                + "', '2026-01-02T12:00:00Z')");
      }
      Flyway.configure()
          .dataSource(database.getJdbcUrl(), database.getUsername(), database.getPassword())
          .load()
          .migrate();
      try (var connection =
              DriverManager.getConnection(
                  database.getJdbcUrl(), database.getUsername(), database.getPassword());
          var statement =
              connection.prepareStatement(
                  "SELECT movement_type, quantity, gross_cost, idempotency_key, created_by FROM portfolio_movement WHERE id = ?")) {
        statement.setObject(1, purchase);
        try (var row = statement.executeQuery()) {
          assertThat(row.next()).isTrue();
          assertThat(row.getString("movement_type")).isEqualTo("PURCHASE");
          assertThat(row.getBigDecimal("quantity")).isEqualByComparingTo("2");
          assertThat(row.getBigDecimal("gross_cost")).isEqualByComparingTo("21.00");
          assertThat(row.getString("idempotency_key")).isEqualTo("chave");
          assertThat(row.getObject("created_by", UUID.class)).isEqualTo(owner);
          assertThat(row.next()).isFalse();
        }
      }
    }
  }
}
