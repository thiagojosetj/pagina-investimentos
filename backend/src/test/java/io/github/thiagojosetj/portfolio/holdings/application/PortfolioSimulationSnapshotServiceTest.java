package io.github.thiagojosetj.portfolio.holdings.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.when;

import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.AssetView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PositionView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.QuoteView;
import io.github.thiagojosetj.portfolio.holdings.domain.ManualQuote;
import io.github.thiagojosetj.portfolio.holdings.domain.PositionAmounts;
import io.github.thiagojosetj.portfolio.management.application.PortfolioManagementService;
import io.github.thiagojosetj.portfolio.management.application.PortfolioNotFoundException;
import io.github.thiagojosetj.portfolio.management.application.PortfolioView;
import io.github.thiagojosetj.portfolio.management.application.PortfolioView.AllocationTargetView;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.mockito.Mockito;

class PortfolioSimulationSnapshotServiceTest {
  private static final Instant NOW = Instant.parse("2026-12-01T12:00:00Z");
  private final UUID owner = UUID.randomUUID();
  private final UUID portfolio = UUID.randomUUID();
  private final UUID stocks = UUID.randomUUID();
  private final UUID funds = UUID.randomUUID();
  private final PortfolioManagementService management =
      Mockito.mock(PortfolioManagementService.class);
  private final PortfolioHoldingsService holdings = Mockito.mock(PortfolioHoldingsService.class);
  private final PortfolioSimulationSnapshotService service =
      new PortfolioSimulationSnapshotService(
          management, holdings, Clock.fixed(NOW, ZoneOffset.UTC));

  @Test
  void sumsAlreadyRoundedPositionsAndIncludesEmptyClass() {
    when(management.findPortfolio(owner, portfolio)).thenReturn(portfolioView());
    when(holdings.findPositions(owner, portfolio))
        .thenReturn(
            List.of(
                position(stocks, "Ativo A", "0.5", "0.01"),
                position(stocks, "Ativo B", "0.5", "0.01")));

    var snapshot = service.read(owner, portfolio);

    assertThat(snapshot.capturedAt()).isEqualTo(NOW);
    assertThat(snapshot.classes()).hasSize(2);
    assertThat(snapshot.classes().getFirst().currentAmount()).isEqualByComparingTo("0.02");
    assertThat(snapshot.classes().getFirst().unrealizedResult()).isEqualByComparingTo("-1.98");
    assertThat(snapshot.classes().getFirst().positions())
        .extracting(PortfolioSimulationSnapshotService.PositionValue::unrealizedResult)
        .containsExactly(new BigDecimal("-0.99"), new BigDecimal("-0.99"));
    assertThat(snapshot.classes().getFirst().positions())
        .extracting(PortfolioSimulationSnapshotService.PositionValue::marketValue)
        .containsExactly(new BigDecimal("0.01"), new BigDecimal("0.01"));
    assertThat(snapshot.classes().get(1).currentAmount()).isEqualByComparingTo("0.00");
    assertThat(snapshot.classes().get(1).unrealizedResult()).isEqualByComparingTo("0.00");
    assertThat(snapshot.totalAmount()).isEqualByComparingTo("0.02");
    assertThat(snapshot.totalUnrealizedResult()).isEqualByComparingTo("-1.98");
    assertThat(snapshot.classes().getFirst().currentPercentage()).isEqualByComparingTo("100.0000");
    assertThat(snapshot.classes().getFirst().deviationPercentagePoints())
        .isEqualByComparingTo("40.0000");
    assertThat(snapshot.classes().get(1).currentPercentage()).isEqualByComparingTo("0.0000");
    assertThat(snapshot.classes().get(1).deviationPercentagePoints())
        .isEqualByComparingTo("-40.0000");
  }

  @Test
  void comparesRoundedClassAmountsWithFourDecimalPlaces() {
    when(management.findPortfolio(owner, portfolio)).thenReturn(portfolioView());
    when(holdings.findPositions(owner, portfolio))
        .thenReturn(
            List.of(
                position(stocks, "Ativo A", "0.5", "0.01"),
                position(funds, "Ativo B", "0.5", "0.01"),
                position(funds, "Ativo C", "0.5", "0.01")));

    var snapshot = service.read(owner, portfolio);

    assertThat(snapshot.totalAmount()).isEqualByComparingTo("0.03");
    assertThat(snapshot.classes().getFirst().currentPercentage()).isEqualByComparingTo("33.3333");
    assertThat(snapshot.classes().getFirst().deviationPercentagePoints())
        .isEqualByComparingTo("-26.6667");
    assertThat(snapshot.classes().get(1).currentPercentage()).isEqualByComparingTo("66.6667");
    assertThat(snapshot.classes().get(1).deviationPercentagePoints())
        .isEqualByComparingTo("26.6667");
  }

  @Test
  void netsPositiveAndNegativeResultsWithinOneClass() {
    when(management.findPortfolio(owner, portfolio)).thenReturn(portfolioView());
    when(holdings.findPositions(owner, portfolio))
        .thenReturn(
            List.of(
                position(stocks, "Ganho", "1", "1.20"), position(stocks, "Perda", "1", "0.70")));

    var snapshot = service.read(owner, portfolio);

    assertThat(snapshot.classes().getFirst().unrealizedResult()).isEqualByComparingTo("-0.10");
    assertThat(snapshot.classes().getFirst().positions())
        .extracting(PortfolioSimulationSnapshotService.PositionValue::unrealizedResult)
        .containsExactly(new BigDecimal("0.20"), new BigDecimal("-0.30"));
  }

  @Test
  void netsPositiveAndNegativeClassesWithoutAdditionalRounding() {
    when(management.findPortfolio(owner, portfolio)).thenReturn(portfolioView());
    when(holdings.findPositions(owner, portfolio))
        .thenReturn(
            List.of(position(stocks, "Ganho", "1", "1.20"), position(funds, "Perda", "1", "0.70")));

    var snapshot = service.read(owner, portfolio);

    assertThat(snapshot.classes().getFirst().unrealizedResult()).isEqualByComparingTo("0.20");
    assertThat(snapshot.classes().get(1).unrealizedResult()).isEqualByComparingTo("-0.30");
    assertThat(snapshot.totalUnrealizedResult()).isEqualByComparingTo("-0.10");
  }

  @Test
  void usesTheSameHalfEvenPercentageRoundingAsContributionSimulation() {
    when(management.findPortfolio(owner, portfolio)).thenReturn(portfolioView());
    when(holdings.findPositions(owner, portfolio))
        .thenReturn(
            List.of(
                position(stocks, "Ativo A", "1", "0.01"), position(funds, "Ativo B", "1", "6.39")));

    var snapshot = service.read(owner, portfolio);

    assertThat(snapshot.totalAmount()).isEqualByComparingTo("6.40");
    assertThat(snapshot.classes().getFirst().currentPercentage()).isEqualByComparingTo("0.1562");
    assertThat(snapshot.classes().get(1).currentPercentage()).isEqualByComparingTo("99.8438");
  }

  @Test
  void zeroTotalLeavesAllComparisonsUndefined() {
    when(management.findPortfolio(owner, portfolio)).thenReturn(portfolioView());
    when(holdings.findPositions(owner, portfolio)).thenReturn(List.of());

    var snapshot = service.read(owner, portfolio);

    assertThat(snapshot.totalAmount()).isEqualByComparingTo("0.00");
    assertThat(snapshot.totalUnrealizedResult()).isEqualByComparingTo("0.00");
    assertThat(snapshot.classes())
        .allSatisfy(
            item -> {
              assertThat(item.currentPercentage()).isNull();
              assertThat(item.deviationPercentagePoints()).isNull();
            });
  }

  @Test
  void positivePositionWithoutQuoteMarksClassIncompleteButZeroPositionDoesNot() {
    when(management.findPortfolio(owner, portfolio)).thenReturn(portfolioView());
    var withoutQuote =
        new PositionView(
            new AssetView(UUID.randomUUID(), "Sem cotação", null, stocks, "Ações"),
            PositionAmounts.from(new BigDecimal("1"), new BigDecimal("1.00")),
            null);
    var zero =
        new PositionView(
            new AssetView(UUID.randomUUID(), "Zerado", null, funds, "Fundos"),
            PositionAmounts.from(BigDecimal.ZERO, BigDecimal.ZERO),
            null);
    when(holdings.findPositions(owner, portfolio)).thenReturn(List.of(withoutQuote, zero));

    var snapshot = service.read(owner, portfolio);

    assertThat(snapshot.classes().getFirst().complete()).isFalse();
    assertThat(snapshot.classes().getFirst().currentAmount()).isNull();
    assertThat(snapshot.classes().getFirst().unrealizedResult()).isNull();
    assertThat(snapshot.classes().getFirst().positions().getFirst().missingQuote()).isTrue();
    assertThat(snapshot.classes().get(1).complete()).isTrue();
    assertThat(snapshot.classes().get(1).currentAmount()).isEqualByComparingTo("0.00");
    assertThat(snapshot.classes().get(1).unrealizedResult()).isEqualByComparingTo("0.00");
    assertThat(snapshot.classes().get(1).positions().getFirst().unrealizedResult())
        .isEqualByComparingTo("0.00");
    assertThat(snapshot.totalAmount()).isNull();
    assertThat(snapshot.totalUnrealizedResult()).isNull();
    assertThat(snapshot.classes())
        .allSatisfy(
            item -> {
              assertThat(item.currentPercentage()).isNull();
              assertThat(item.deviationPercentagePoints()).isNull();
            });
  }

  @Test
  void foreignPortfolioRemainsUnavailable() {
    when(management.findPortfolio(owner, portfolio)).thenThrow(new PortfolioNotFoundException());
    assertThatThrownBy(() -> service.read(owner, portfolio))
        .isInstanceOf(PortfolioNotFoundException.class);
  }

  private PortfolioView portfolioView() {
    return new PortfolioView(
        portfolio,
        owner,
        "Fictícia",
        "BRL",
        1,
        NOW,
        NOW,
        List.of(
            new AllocationTargetView(stocks, "Ações", 0, new BigDecimal("60.0000"), NOW, NOW),
            new AllocationTargetView(funds, "Fundos", 1, new BigDecimal("40.0000"), NOW, NOW)));
  }

  private PositionView position(UUID classId, String name, String quantity, String price) {
    UUID assetId = UUID.randomUUID();
    return new PositionView(
        new AssetView(assetId, name, null, classId, "Ações"),
        PositionAmounts.from(new BigDecimal(quantity), new BigDecimal("1.00")),
        new QuoteView(
            UUID.randomUUID(), assetId, new ManualQuote(new BigDecimal(price), NOW), NOW));
  }
}
