package io.github.thiagojosetj.portfolio.holdings.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import io.github.thiagojosetj.portfolio.TestcontainersConfiguration;
import io.github.thiagojosetj.portfolio.management.application.PortfolioNotFoundException;
import java.util.UUID;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
@Tag("postgres")
class PortfolioSimulationSnapshotIntegrationTest {
  @Autowired PortfolioSimulationSnapshotService snapshots;
  @Autowired PortfolioHoldingsService holdings;
  @Autowired JdbcTemplate jdbc;

  @Test
  void readsOwnedGoalsAndRoundedPositionsFromOnePortfolio() {
    UUID owner = UUID.randomUUID();
    UUID stranger = UUID.randomUUID();
    UUID portfolio = UUID.randomUUID();
    UUID stocks = UUID.randomUUID();
    UUID funds = UUID.randomUUID();
    jdbc.update("INSERT INTO app_user (id, display_name) VALUES (?, 'Usuário fictício')", owner);
    jdbc.update("INSERT INTO app_user (id, display_name) VALUES (?, 'Outro usuário')", stranger);
    jdbc.update(
        "INSERT INTO portfolio (id, owner_user_id, name) VALUES (?, ?, 'Carteira fictícia')",
        portfolio,
        owner);
    jdbc.update(
        "INSERT INTO allocation_class (id, portfolio_id, name, display_order, target_percentage) VALUES (?, ?, 'Ações', 0, 60)",
        stocks,
        portfolio);
    jdbc.update(
        "INSERT INTO allocation_class (id, portfolio_id, name, display_order, target_percentage) VALUES (?, ?, 'Fundos', 1, 40)",
        funds,
        portfolio);
    for (int index = 0; index < 2; index++) {
      UUID asset =
          holdings.createAsset(owner, portfolio, stocks, "Ativo fictício " + index, null).id();
      holdings.recordPurchase(
          owner, portfolio, asset, "purchase-" + index, "2026-11-29", "0.5", "1", "0");
      holdings.recordQuote(
          owner, portfolio, asset, "quote-" + index, "0.01", "2026-11-29T12:00:00Z");
    }

    var snapshot = snapshots.read(owner, portfolio);

    assertThat(snapshot.classes()).hasSize(2);
    assertThat(snapshot.classes().getFirst().currentAmount()).isEqualByComparingTo("0.02");
    assertThat(snapshot.classes().get(1).currentAmount()).isEqualByComparingTo("0.00");
    assertThat(snapshot.classes().getFirst().positions())
        .allSatisfy(position -> assertThat(position.source()).isEqualTo("MANUAL"));
    assertThatThrownBy(() -> snapshots.read(stranger, portfolio))
        .isInstanceOf(PortfolioNotFoundException.class);
  }
}
