package io.github.thiagojosetj.portfolio.holdings.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.math.BigDecimal;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class ManualQuoteTest {
  private static final Instant RECEIPT = Instant.parse("2026-11-29T18:00:00.000000002Z");

  @Test
  void acceptsTheExactReceiptAndConvertsTheOffsetToAnInstant() {
    var quote = ManualQuote.from("0.00000001", "2026-11-29T15:00:00.000000002-03:00", RECEIPT);
    assertThat(quote.quotedAt()).isEqualTo(RECEIPT);
    assertThat(quote.unitPrice()).isEqualByComparingTo("0.00000001");
  }

  @Test
  void rejectsAReferenceOneNanosecondAfterReceipt() {
    assertThatThrownBy(() -> ManualQuote.from("1", "2026-11-29T18:00:00.000000003Z", RECEIPT))
        .isInstanceOf(HoldingsValidationException.class)
        .extracting("field")
        .isEqualTo("quotedAt");
  }

  @Test
  void rejectsAnOffsetThatMovesTheReferenceOutsideTheFourDigitUtcYear() {
    assertThatThrownBy(() -> ManualQuote.from("1", "0000-01-01T00:00:00+01:00", RECEIPT))
        .isInstanceOf(HoldingsValidationException.class)
        .extracting("field")
        .isEqualTo("quotedAt");
  }

  @Test
  void acceptsAnOffsetThatNormalizesToTheFirstRepresentableUtcInstant() {
    var quote = ManualQuote.from("1", "0000-01-01T01:00:00+01:00", RECEIPT);
    assertThat(quote.quotedAt()).isEqualTo(Instant.parse("0000-01-01T00:00:00Z"));
  }

  @Test
  void retainsTheFullUnitPriceBeforeRoundingTheFinalPosition() {
    var quote = ManualQuote.from("10.12345678", "2026-11-29T18:00:00Z", RECEIPT);
    assertThat(quote.marketValue(new BigDecimal("3.5"))).isEqualTo(new BigDecimal("35.43"));
  }
}
