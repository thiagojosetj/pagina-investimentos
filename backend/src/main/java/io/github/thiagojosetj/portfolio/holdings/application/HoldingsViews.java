package io.github.thiagojosetj.portfolio.holdings.application;

import io.github.thiagojosetj.portfolio.holdings.domain.PositionAmounts;
import io.github.thiagojosetj.portfolio.holdings.domain.PurchaseAmounts;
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

  public record PositionView(AssetView asset, PositionAmounts amounts) {}
}
