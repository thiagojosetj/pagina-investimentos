package io.github.thiagojosetj.portfolio.holdings.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneOffset;
import org.junit.jupiter.api.Test;

class TradeDatePolicyTest {
  private final Clock clock = Clock.fixed(Instant.parse("2026-11-30T02:59:59Z"), ZoneOffset.UTC);

  @Test
  void acceptsTodayInSaoPaulo() {
    assertThat(TradeDatePolicy.validate("2026-11-29", clock.instant()))
        .isEqualTo(LocalDate.of(2026, 11, 29));
  }

  @Test
  void rejectsTomorrowInSaoPauloEvenWhenItIsTodayInUtc() {
    assertThatThrownBy(() -> TradeDatePolicy.validate("2026-11-30", clock.instant()))
        .isInstanceOf(HoldingsValidationException.class);
  }

  @Test
  void rejectsInvalidCalendarDate() {
    assertThatThrownBy(() -> TradeDatePolicy.validate("2026-02-30", clock.instant()))
        .isInstanceOf(HoldingsValidationException.class);
  }
}
