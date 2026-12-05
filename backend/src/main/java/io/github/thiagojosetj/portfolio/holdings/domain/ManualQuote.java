package io.github.thiagojosetj.portfolio.holdings.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.format.DateTimeParseException;
import java.util.regex.Pattern;

public record ManualQuote(BigDecimal unitPrice, Instant quotedAt) {
  private static final Pattern OFFSET_TIMESTAMP =
      Pattern.compile(
          "[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}(?::[0-9]{2}(?:\\.[0-9]{1,9})?)?(?:Z|[+-][0-9]{2}:[0-9]{2})");

  public static ManualQuote from(String price, String reference, Instant receivedAt) {
    BigDecimal unitPrice = PurchaseAmounts.validateUnitPrice(price);
    Instant quotedAt = parseReference(reference);
    int utcYear = quotedAt.atOffset(ZoneOffset.UTC).getYear();
    if (utcYear < 0 || utcYear > 9999) {
      throw new HoldingsValidationException(
          "quotedAt", "Informe uma data cujo ano em UTC tenha quatro dígitos.");
    }
    if (quotedAt.isAfter(receivedAt)) {
      throw new HoldingsValidationException(
          "quotedAt", "O instante de referência da cotação não pode ser futuro.");
    }
    return new ManualQuote(unitPrice, quotedAt);
  }

  private static Instant parseReference(String text) {
    if (text == null || !OFFSET_TIMESTAMP.matcher(text).matches()) {
      throw invalidReference();
    }
    try {
      return OffsetDateTime.parse(text).toInstant();
    } catch (DateTimeParseException exception) {
      throw invalidReference();
    }
  }

  private static HoldingsValidationException invalidReference() {
    return new HoldingsValidationException(
        "quotedAt", "Informe data e hora ISO 8601 com fuso horário.");
  }

  public BigDecimal marketValue(BigDecimal quantity) {
    return quantity.multiply(unitPrice).setScale(2, RoundingMode.HALF_UP);
  }
}
