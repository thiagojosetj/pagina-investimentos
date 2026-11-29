package io.github.thiagojosetj.portfolio.holdings.domain;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;

public final class TradeDatePolicy {
  private static final ZoneId SAO_PAULO = ZoneId.of("America/Sao_Paulo");

  private TradeDatePolicy() {}

  public static LocalDate validate(String date, Instant now) {
    if (date == null || !date.matches("[0-9]{4}-[0-9]{2}-[0-9]{2}")) {
      throw invalidDate();
    }
    LocalDate parsed;
    try {
      parsed = LocalDate.parse(date);
    } catch (DateTimeParseException exception) {
      throw invalidDate();
    }
    if (parsed.isAfter(now.atZone(SAO_PAULO).toLocalDate())) {
      throw new HoldingsValidationException("tradeDate", "A data da compra não pode ser futura.");
    }
    return parsed;
  }

  private static HoldingsValidationException invalidDate() {
    return new HoldingsValidationException(
        "tradeDate", "Informe uma data válida no formato AAAA-MM-DD.");
  }
}
