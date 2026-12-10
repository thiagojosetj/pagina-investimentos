package io.github.thiagojosetj.portfolio.holdings.application;

import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.AssetView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PositionView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PurchaseResult;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PurchaseView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.QuoteResult;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.QuoteView;
import io.github.thiagojosetj.portfolio.holdings.domain.HoldingsValidationException;
import io.github.thiagojosetj.portfolio.holdings.domain.ManualQuote;
import io.github.thiagojosetj.portfolio.holdings.domain.MovementPosition;
import io.github.thiagojosetj.portfolio.holdings.domain.PositionAmounts;
import io.github.thiagojosetj.portfolio.holdings.domain.PurchaseAmounts;
import io.github.thiagojosetj.portfolio.holdings.domain.TradeDatePolicy;
import io.github.thiagojosetj.portfolio.holdings.persistence.PortfolioHoldingsRepository;
import io.github.thiagojosetj.portfolio.holdings.persistence.PortfolioHoldingsRepository.Movement;
import io.github.thiagojosetj.portfolio.management.application.PortfolioNotFoundException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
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

    var existing = repository.findMovement(portfolio, idempotencyKey).orElseThrow();
    if (!existing.type().equals("PURCHASE")) throw new IdempotencyConflictException();

    // At READ COMMITTED this separate statement sees the winner after ON CONFLICT waits.
    PurchaseView persisted = repository.findPurchase(portfolio, idempotencyKey);
    if (!created
        && (!persisted.assetId().equals(asset)
            || !persisted.tradeDate().equals(tradeDate)
            || !persisted.amounts().sameValues(amounts))) {
      throw new IdempotencyConflictException();
    }
    if (created) rebuild(repository.movements(portfolio, asset));
    return new PurchaseResult(created, persisted);
  }

  public record SaleResult(boolean created, Movement sale, java.math.BigDecimal result) {}

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public SaleResult recordSale(
      UUID owner,
      UUID portfolio,
      UUID asset,
      String key,
      String date,
      String quantity,
      String price,
      String fee) {
    if (!repository.lockOwnedAsset(owner, portfolio, asset)) throw new PortfolioNotFoundException();
    String normalizedKey = normalize("Idempotency-Key", key, 64, false);
    Instant now = clock.instant().truncatedTo(ChronoUnit.MICROS);
    LocalDate day = TradeDatePolicy.validate(date, now);
    var amounts = PurchaseAmounts.from(quantity, price, fee);
    var candidate =
        new Movement(
            UUID.randomUUID(),
            asset,
            "SALE",
            day,
            amounts.quantity(),
            amounts.unitPrice(),
            amounts.fee(),
            amounts.grossCost().subtract(amounts.fee()),
            now);
    boolean created = repository.insertSale(portfolio, owner, normalizedKey, candidate);
    var persisted = repository.findMovement(portfolio, normalizedKey).orElseThrow();
    if (!created
        && (!persisted.type().equals("SALE")
            || !persisted.assetId().equals(asset)
            || !persisted.date().equals(day)
            || persisted.quantity().compareTo(amounts.quantity()) != 0
            || persisted.price().compareTo(amounts.unitPrice()) != 0
            || persisted.fee().compareTo(amounts.fee()) != 0))
      throw new IdempotencyConflictException();
    var movements = repository.movements(portfolio, asset);
    var position = MovementPosition.empty();
    java.math.BigDecimal result = null;
    for (var movement : movements) {
      if (movement.type().equals("PURCHASE")) {
        position = position.purchase(movement.quantity(), movement.amount());
      } else {
        var sale = position.sale(movement.quantity(), movement.amount(), movement.fee());
        if (movement.id().equals(persisted.id())) result = sale.result();
        position = sale.remaining();
      }
    }
    return new SaleResult(created, persisted, java.util.Objects.requireNonNull(result));
  }

  private static MovementPosition rebuild(List<Movement> movements) {
    var position = MovementPosition.empty();
    for (var movement : movements) {
      position =
          movement.type().equals("PURCHASE")
              ? position.purchase(movement.quantity(), movement.amount())
              : position.sale(movement.quantity(), movement.amount(), movement.fee()).remaining();
    }
    return position;
  }

  public record MovementWithResult(Movement movement, BigDecimal realizedResult) {}

  public record MovementPage(
      List<MovementWithResult> movements, int page, int size, boolean hasMore) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public MovementPage findMovements(UUID owner, UUID portfolio, UUID asset, int page, int size) {
    if (!repository.ownedAssetExists(owner, portfolio, asset))
      throw new PortfolioNotFoundException();
    var position = MovementPosition.empty();
    var rows = new ArrayList<MovementWithResult>();
    for (var movement : repository.movements(portfolio, asset)) {
      if (movement.type().equals("PURCHASE")) {
        position = position.purchase(movement.quantity(), movement.amount());
        rows.add(new MovementWithResult(movement, null));
      } else {
        var sale = position.sale(movement.quantity(), movement.amount(), movement.fee());
        rows.add(new MovementWithResult(movement, sale.result()));
        position = sale.remaining();
      }
    }
    int from = (int) Math.min((long) page * size, rows.size());
    int to = Math.min(from + size, rows.size());
    return new MovementPage(List.copyOf(rows.subList(from, to)), page, size, to < rows.size());
  }

  @Transactional(isolation = Isolation.READ_COMMITTED)
  public QuoteResult recordQuote(
      UUID owner, UUID portfolio, UUID asset, String key, String price, String quotedAt) {
    Instant receivedAt = clock.instant();
    if (!repository.lockOwnedAsset(owner, portfolio, asset)) {
      throw new PortfolioNotFoundException();
    }
    String idempotencyKey = normalize("Idempotency-Key", key, 64, false);
    var facts = ManualQuote.from(price, quotedAt, receivedAt);
    var candidate = new QuoteView(UUID.randomUUID(), asset, facts, receivedAt);
    boolean created = repository.insertQuote(portfolio, owner, idempotencyKey, candidate);
    // A separate statement at READ COMMITTED sees the committed winner after a key conflict.
    var persisted = repository.findQuote(portfolio, idempotencyKey).orElseThrow();
    if (!created
        && (!persisted.assetId().equals(asset)
            || !persisted.facts().quotedAt().equals(facts.quotedAt())
            || persisted.facts().unitPrice().compareTo(facts.unitPrice()) != 0)) {
      throw new IdempotencyConflictException();
    }
    return new QuoteResult(created, persisted);
  }

  public record QuotePage(List<QuoteView> quotes, int page, int size, boolean hasMore) {}

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public QuotePage findQuotes(UUID owner, UUID portfolio, UUID asset, int page, int size) {
    if (!repository.ownedAssetExists(owner, portfolio, asset))
      throw new PortfolioNotFoundException();
    var rows = repository.quotePage(owner, portfolio, asset, page, size);
    return new QuotePage(rows.stream().limit(size).toList(), page, size, rows.size() > size);
  }

  @Transactional(readOnly = true, isolation = Isolation.REPEATABLE_READ)
  public List<PositionView> findPositions(UUID owner, UUID portfolio) {
    var rows = repository.findOwnedPositionRows(owner, portfolio);
    if (rows.isEmpty()) {
      throw new PortfolioNotFoundException();
    }
    // A missing asset in the left join means the owned portfolio has no assets.
    if (rows.getFirst().isEmpty()) {
      return List.of();
    }
    var histories =
        repository.movementsForOwnedPortfolio(owner, portfolio).stream()
            .collect(Collectors.groupingBy(Movement::assetId));
    return rows.stream()
        .flatMap(Optional::stream)
        .map(
            row -> {
              var position = rebuild(histories.getOrDefault(row.asset().id(), List.of()));
              return new PositionView(
                  row.asset(),
                  PositionAmounts.from(position.quantity(), position.cost()),
                  row.latestQuote());
            })
        .toList();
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
