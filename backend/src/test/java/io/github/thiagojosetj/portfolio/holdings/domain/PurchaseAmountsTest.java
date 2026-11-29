package io.github.thiagojosetj.portfolio.holdings.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class PurchaseAmountsTest {
  @ParameterizedTest
  @CsvSource({
    "2, 10, 1, 21.00",
    "3, 20, 2, 62.00",
    "1, 0.005, 0.01, 0.02",
    "0.0000000001, 0.00000001, 0, 0.00",
    "1000000000.0000000000, 1, 0, 1000000000.00",
    "1, 1000000000.00000000, 0, 1000000000.00",
    "0.0000000001, 0.00000001, 1000000.00, 1000000.00"
  })
  void roundsEachPurchaseAndAcceptsInclusiveLimits(
      String quantity, String price, String fee, String gross) {
    assertThat(PurchaseAmounts.from(quantity, price, fee).grossCost())
        .isEqualTo(new BigDecimal(gross));
  }

  @ParameterizedTest
  @CsvSource({
    "1.00000000000, 1, 0",
    "1, 1.000000000, 0",
    "1, 1, 0.000",
    "0, 1, 0",
    "-1, 1, 0",
    "1, 0, 0",
    "1, -1, 0",
    "1, 1, -0.01",
    "1000000000.0000000001, 1, 0",
    "1, 1000000000.00000001, 0",
    "1, 1, 1000000.01",
    "2, 500000000, 0.01",
    "2, 600000000, 0"
  })
  void rejectsOutOfRangeInputsAndCost(String quantity, String price, String fee) {
    assertThatThrownBy(() -> PurchaseAmounts.from(quantity, price, fee))
        .isInstanceOf(HoldingsValidationException.class);
  }
}
