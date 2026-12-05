package io.github.thiagojosetj.portfolio.holdings.application;

import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PositionView;
import io.github.thiagojosetj.portfolio.management.application.PortfolioManagementService;
import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!simulator & !demo")
public class PortfolioSimulationSnapshotService {
  private final PortfolioManagementService portfolios;
  private final PortfolioHoldingsService holdings;
  private final Clock clock;

  public PortfolioSimulationSnapshotService(
      PortfolioManagementService portfolios, PortfolioHoldingsService holdings, Clock clock) {
    this.portfolios = portfolios;
    this.holdings = holdings;
    this.clock = clock;
  }

  // Both existing readers join this transaction. PostgreSQL gives their statements one snapshot.
  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public Snapshot read(UUID owner, UUID portfolioId) {
    Instant capturedAt = clock.instant();
    var portfolio = portfolios.findPortfolio(owner, portfolioId);
    var positions = holdings.findPositions(owner, portfolioId);
    List<ClassValue> classes =
        portfolio.allocationTargets().stream()
            .map(
                target -> {
                  List<PositionValue> items =
                      positions.stream()
                          .filter(
                              position -> position.asset().allocationClassId().equals(target.id()))
                          .map(PortfolioSimulationSnapshotService::positionValue)
                          .toList();
                  boolean complete = items.stream().noneMatch(PositionValue::missingQuote);
                  BigDecimal amount =
                      complete
                          ? items.stream()
                              .map(PositionValue::marketValue)
                              .reduce(new BigDecimal("0.00"), BigDecimal::add)
                          : null;
                  BigDecimal unrealizedResult =
                      complete
                          ? items.stream()
                              .map(PositionValue::unrealizedResult)
                              .reduce(new BigDecimal("0.00"), BigDecimal::add)
                          : null;
                  return new ClassValue(
                      target.id(),
                      target.name(),
                      target.displayOrder(),
                      target.targetPercentage().toPlainString(),
                      amount,
                      unrealizedResult,
                      null,
                      null,
                      complete,
                      items);
                })
            .toList();
    BigDecimal total =
        classes.stream().allMatch(ClassValue::complete)
            ? classes.stream()
                .map(ClassValue::currentAmount)
                .reduce(new BigDecimal("0.00"), BigDecimal::add)
            : null;
    BigDecimal totalUnrealizedResult =
        total == null
            ? null
            : classes.stream()
                .map(ClassValue::unrealizedResult)
                .reduce(new BigDecimal("0.00"), BigDecimal::add);
    List<ClassValue> comparedClasses =
        total == null || total.signum() == 0
            ? classes
            : classes.stream()
                .map(
                    item -> {
                      BigDecimal currentPercentage =
                          item.currentAmount()
                              .multiply(new BigDecimal("100"))
                              .divide(total, 4, RoundingMode.HALF_EVEN);
                      return new ClassValue(
                          item.classId(),
                          item.name(),
                          item.displayOrder(),
                          item.targetPercentage(),
                          item.currentAmount(),
                          item.unrealizedResult(),
                          currentPercentage,
                          currentPercentage.subtract(new BigDecimal(item.targetPercentage())),
                          item.complete(),
                          item.positions());
                    })
                .toList();
    return new Snapshot(
        portfolio.id(),
        portfolio.name(),
        portfolio.version(),
        capturedAt,
        total,
        totalUnrealizedResult,
        comparedClasses);
  }

  private static PositionValue positionValue(PositionView position) {
    var quote = position.latestQuote();
    boolean missingQuote = position.amounts().quantity().signum() > 0 && quote == null;
    BigDecimal marketValue =
        quote != null ? position.marketValue() : missingQuote ? null : new BigDecimal("0.00");
    return new PositionValue(
        position.asset().id(),
        position.asset().name(),
        position.asset().code(),
        position.amounts().quantity().toPlainString(),
        marketValue,
        position.unrealizedResult(),
        missingQuote,
        quote == null ? null : quote.facts().quotedAt(),
        quote == null ? null : "MANUAL");
  }

  public record Snapshot(
      UUID portfolioId,
      String portfolioName,
      long portfolioVersion,
      Instant capturedAt,
      BigDecimal totalAmount,
      BigDecimal totalUnrealizedResult,
      List<ClassValue> classes) {}

  public record ClassValue(
      UUID classId,
      String name,
      int displayOrder,
      String targetPercentage,
      BigDecimal currentAmount,
      BigDecimal unrealizedResult,
      BigDecimal currentPercentage,
      BigDecimal deviationPercentagePoints,
      boolean complete,
      List<PositionValue> positions) {}

  public record PositionValue(
      UUID assetId,
      String name,
      String code,
      String quantity,
      BigDecimal marketValue,
      BigDecimal unrealizedResult,
      boolean missingQuote,
      Instant quotedAt,
      String source) {}
}
