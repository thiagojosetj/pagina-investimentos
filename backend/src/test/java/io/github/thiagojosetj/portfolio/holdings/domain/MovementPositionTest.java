package io.github.thiagojosetj.portfolio.holdings.domain;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;

class MovementPositionTest {
  private static BigDecimal n(String value) {
    return new BigDecimal(value);
  }

  @Test
  void partialAndFullSalePreserveResidualCent() {
    var initial = MovementPosition.empty().purchase(n("3"), n("1.00"));
    var partial = initial.sale(n("1"), n("1.00"), n("0.10"));
    assertEquals(n("0.33"), partial.removedCost());
    assertEquals(n("0.57"), partial.result());
    assertEquals(n("0.67"), partial.remaining().cost());
    var last = partial.remaining().sale(n("2"), n("2.00"), n("0.00"));
    assertEquals(n("0.67"), last.removedCost());
    assertEquals(n("0.00"), last.remaining().cost());
  }

  @Test
  void rejectsOverselling() {
    var position = MovementPosition.empty().purchase(n("1"), n("10.00"));
    assertThrows(
        HoldingsValidationException.class, () -> position.sale(n("2"), n("20.00"), n("0.00")));
  }
}
