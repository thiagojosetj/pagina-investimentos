package io.github.thiagojosetj.portfolio.holdings.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;

public record PositionAmounts(BigDecimal quantity, BigDecimal totalCost, BigDecimal averagePrice) {
  public static PositionAmounts from(BigDecimal quantity, BigDecimal totalCost) {
    if (quantity.signum() == 0) {
      return new PositionAmounts(BigDecimal.ZERO, new BigDecimal("0.00"), null);
    }
    return new PositionAmounts(
        quantity, totalCost.setScale(2), totalCost.divide(quantity, 8, RoundingMode.HALF_UP));
  }
}
