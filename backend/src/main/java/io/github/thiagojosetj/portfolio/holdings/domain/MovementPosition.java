package io.github.thiagojosetj.portfolio.holdings.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;

/** Rebuilds a position in movement order, retaining residual cents until a full sale. */
public record MovementPosition(BigDecimal quantity, BigDecimal cost) {
  public static MovementPosition empty() {
    return new MovementPosition(BigDecimal.ZERO, new BigDecimal("0.00"));
  }

  public MovementPosition purchase(BigDecimal units, BigDecimal purchaseCost) {
    if (units.signum() <= 0 || purchaseCost.signum() < 0) {
      throw new IllegalArgumentException("Invalid purchase amounts");
    }
    return new MovementPosition(quantity.add(units), cost.add(purchaseCost));
  }

  public Sale sale(BigDecimal units, BigDecimal gross, BigDecimal fee) {
    if (units.signum() <= 0 || units.compareTo(quantity) > 0) {
      throw new HoldingsValidationException(
          "availableQuantity", "Quantidade superior à posição disponível na data informada.");
    }
    if (gross.signum() < 0 || fee.signum() < 0) {
      throw new IllegalArgumentException("Invalid sale amounts");
    }
    BigDecimal removed =
        units.compareTo(quantity) == 0
            ? cost
            : cost.multiply(units).divide(quantity, 2, RoundingMode.HALF_UP);
    var remaining = new MovementPosition(quantity.subtract(units), cost.subtract(removed));
    return new Sale(remaining, removed, gross.subtract(fee).subtract(removed));
  }

  public record Sale(MovementPosition remaining, BigDecimal removedCost, BigDecimal result) {}
}
