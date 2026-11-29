package io.github.thiagojosetj.portfolio.holdings.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.math.BigDecimal;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class PositionAmountsTest {
  @Test
  void derivesApprovedExampleFromPurchaseTotals() {
    var first = PurchaseAmounts.from("2", "10", "1");
    var second = PurchaseAmounts.from("3", "20", "2");
    var amounts =
        PositionAmounts.from(
            first.quantity().add(second.quantity()), first.grossCost().add(second.grossCost()));

    assertThat(amounts.quantity()).isEqualByComparingTo("5");
    assertThat(amounts.totalCost()).isEqualTo(new BigDecimal("83.00"));
    assertThat(amounts.averagePrice()).isEqualTo(new BigDecimal("16.60000000"));
  }

  @ParameterizedTest
  @CsvSource({
    "0.0000000001, 1000000.00, 10000000000000000.00000000",
    "2000000000, 2000000000.00, 1.00000000",
    "2000000, 0.01, 0.00000001",
    "1, 0.00, 0.00000000"
  })
  void appliesAverageScaleWithoutAnArtificialCeiling(String quantity, String cost, String average) {
    assertThat(PositionAmounts.from(new BigDecimal(quantity), new BigDecimal(cost)).averagePrice())
        .isEqualTo(new BigDecimal(average));
  }

  @Test
  void reportsAnEmptyPositionWithoutAnAverage() {
    var amounts = PositionAmounts.from(new BigDecimal("0.0000000000"), BigDecimal.ZERO);
    assertThat(amounts.quantity()).isEqualTo(BigDecimal.ZERO);
    assertThat(amounts.totalCost()).isEqualTo(new BigDecimal("0.00"));
    assertThat(amounts.averagePrice()).isNull();
  }
}
