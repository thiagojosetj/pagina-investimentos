package io.github.thiagojosetj.portfolio.holdings.domain;

public final class HoldingsValidationException extends RuntimeException {
  private final String field;

  public HoldingsValidationException(String field, String message) {
    super(message);
    this.field = field;
  }

  public String field() {
    return field;
  }
}
