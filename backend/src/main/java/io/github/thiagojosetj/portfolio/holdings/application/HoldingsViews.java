package io.github.thiagojosetj.portfolio.holdings.application;

import io.github.thiagojosetj.portfolio.holdings.domain.ManualQuote;
import io.github.thiagojosetj.portfolio.holdings.domain.PositionAmounts;
import io.github.thiagojosetj.portfolio.holdings.domain.PurchaseAmounts;
import java.math.BigDecimal;
import java.time.Instant;
import java.time.LocalDate;
import java.util.UUID;

public final class HoldingsViews {
  private HoldingsViews() {}

  public record AssetView(
      UUID id, String name, String code, UUID allocationClassId, String allocationClassName) {}

  public record PurchaseView(
      UUID id, UUID assetId, LocalDate tradeDate, PurchaseAmounts amounts, Instant createdAt) {}

  public record PurchaseResult(boolean created, PurchaseView purchase) {}

  public record QuoteView(UUID id, UUID assetId, ManualQuote facts, Instant receivedAt) {}

  public record QuoteResult(boolean created, QuoteView quote) {}

  public record PositionView(AssetView asset, PositionAmounts amounts, QuoteView latestQuote) {
    public BigDecimal marketValue() {
      return latestQuote == null ? null : latestQuote.facts().marketValue(amounts.quantity());
    }

    public BigDecimal unrealizedResult() {
      if (amounts.quantity().signum() == 0) return new BigDecimal("0.00");
      var value = marketValue();
      return value == null ? null : value.subtract(amounts.totalCost());
    }
  }
}
