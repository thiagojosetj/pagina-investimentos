package io.github.thiagojosetj.portfolio.holdings.application;

import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.AssetView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PositionView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PurchaseResult;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PurchaseView;
import io.github.thiagojosetj.portfolio.holdings.domain.HoldingsValidationException;
import io.github.thiagojosetj.portfolio.holdings.domain.PurchaseAmounts;
import io.github.thiagojosetj.portfolio.holdings.domain.TradeDatePolicy;
import io.github.thiagojosetj.portfolio.holdings.persistence.PortfolioHoldingsRepository;
import io.github.thiagojosetj.portfolio.management.application.PortfolioNotFoundException;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Isolation;
import org.springframework.transaction.annotation.Transactional;

@Service
@Profile("!simulator & !demo")
public class PortfolioHoldingsService {
  private final PortfolioHoldingsRepository repository;
  private final Clock clock;

  public PortfolioHoldingsService(PortfolioHoldingsRepository repository, Clock clock) {
    this.repository = repository;
    this.clock = clock;
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public AssetView createAsset(
      UUID owner, UUID portfolio, UUID allocationClass, String name, String code) {
    String assetName = normalize("name", name, 120, false);
    String assetCode = normalize("code", code, 32, true);
    if (allocationClass == null) {
      throw new HoldingsValidationException("allocationClassId", "Informe a classe do ativo.");
    }

    String className =
        repository
            .lockOwnedClass(owner, portfolio, allocationClass)
            .orElseThrow(PortfolioNotFoundException::new);
    var asset = new AssetView(UUID.randomUUID(), assetName, assetCode, allocationClass, className);
    repository.insertAsset(portfolio, asset);
    return asset;
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public PurchaseResult recordPurchase(
      UUID owner,
      UUID portfolio,
      UUID asset,
      String key,
      String date,
      String quantity,
      String price,
      String fee) {
    if (!repository.lockOwnedAsset(owner, portfolio, asset)) {
      throw new PortfolioNotFoundException();
    }
    String idempotencyKey = normalize("Idempotency-Key", key, 64, false);
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    LocalDate tradeDate = TradeDatePolicy.validate(date, now);
    var amounts = PurchaseAmounts.from(quantity, price, fee);
    var candidate = new PurchaseView(UUID.randomUUID(), asset, tradeDate, amounts, now);
    boolean created = repository.insertPurchase(portfolio, owner, idempotencyKey, candidate);

    // At READ COMMITTED this separate statement sees the winner after ON CONFLICT waits.
    PurchaseView persisted = repository.findPurchase(portfolio, idempotencyKey);
    if (!created
        && (!persisted.assetId().equals(asset)
            || !persisted.tradeDate().equals(tradeDate)
            || !persisted.amounts().sameValues(amounts))) {
      throw new IdempotencyConflictException();
    }
    return new PurchaseResult(created, persisted);
  }

  @Transactional(readOnly = true)
  public List<PositionView> findPositions(UUID owner, UUID portfolio) {
    var rows = repository.findOwnedPositionRows(owner, portfolio);
    if (rows.isEmpty()) {
      throw new PortfolioNotFoundException();
    }
    return rows.stream().flatMap(Optional::stream).toList();
  }

  private static String normalize(String field, String input, int maxLength, boolean optional) {
    String value = input == null ? "" : input.strip();
    if (optional && value.isEmpty()) {
      return null;
    }
    if (value.isEmpty()
        || value.codePointCount(0, value.length()) > maxLength
        || value.indexOf(0) >= 0) {
      throw new HoldingsValidationException(
          field, "Informe um valor de 1 a " + maxLength + " caracteres.");
    }
    return value;
  }
}
