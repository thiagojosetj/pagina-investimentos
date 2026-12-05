package io.github.thiagojosetj.portfolio.holdings.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.regex.Pattern;

public record PurchaseAmounts(
    BigDecimal quantity, BigDecimal unitPrice, BigDecimal fee, BigDecimal grossCost) {
  private static final Pattern PLAIN_DECIMAL = Pattern.compile("[0-9]+(?:\\.[0-9]+)?");
  private static final BigDecimal PURCHASE_LIMIT = new BigDecimal("1000000000");
  private static final BigDecimal FEE_LIMIT = new BigDecimal("1000000");

  public static PurchaseAmounts from(String quantity, String unitPrice, String fee) {
    BigDecimal units = validate("quantity", quantity, 10, PURCHASE_LIMIT, true);
    BigDecimal price = validateUnitPrice(unitPrice);
    BigDecimal fees = validate("fee", fee, 2, FEE_LIMIT, false);
    BigDecimal gross = units.multiply(price).setScale(2, RoundingMode.HALF_UP).add(fees);
    if (gross.compareTo(PURCHASE_LIMIT) > 0) {
      throw new HoldingsValidationException(
          "grossCost", "O custo bruto da compra deve ser de até R$ 1 bilhão.");
    }
    return new PurchaseAmounts(units, price, fees, gross);
  }

  public boolean sameValues(PurchaseAmounts other) {
    return quantity.compareTo(other.quantity) == 0
        && unitPrice.compareTo(other.unitPrice) == 0
        && fee.compareTo(other.fee) == 0
        && grossCost.compareTo(other.grossCost) == 0;
  }

  static BigDecimal validateUnitPrice(String unitPrice) {
    return validate("unitPrice", unitPrice, 8, PURCHASE_LIMIT, true);
  }

  private static BigDecimal validate(
      String field, String text, int scale, BigDecimal maximum, boolean positive) {
    if (text == null || !PLAIN_DECIMAL.matcher(text).matches()) {
      throw new HoldingsValidationException(
          field, "Informe um decimal sem sinal, com ponto como separador.");
    }
    BigDecimal value = new BigDecimal(text);
    if (value.scale() > scale
        || value.compareTo(maximum) > 0
        || (positive && value.signum() == 0)) {
      throw new HoldingsValidationException(
          field, "O valor excede os limites ou as casas decimais permitidas.");
    }
    return value;
  }
}
