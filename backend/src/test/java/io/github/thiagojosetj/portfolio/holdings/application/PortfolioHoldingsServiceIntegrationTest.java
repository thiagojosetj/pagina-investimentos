package io.github.thiagojosetj.portfolio.holdings.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import io.github.thiagojosetj.portfolio.TestcontainersConfiguration;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PurchaseResult;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.QuoteView;
import io.github.thiagojosetj.portfolio.holdings.domain.ManualQuote;
import io.github.thiagojosetj.portfolio.holdings.persistence.PortfolioHoldingsRepository;
import io.github.thiagojosetj.portfolio.holdings.persistence.PortfolioHoldingsRepository.Movement;
import io.github.thiagojosetj.portfolio.management.application.PortfolioNotFoundException;
import java.math.BigDecimal;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.LockSupport;
import org.junit.jupiter.api.Tag;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@SpringBootTest
@Import({
  TestcontainersConfiguration.class,
  PortfolioHoldingsServiceIntegrationTest.TestClock.class
})
@Tag("postgres")
class PortfolioHoldingsServiceIntegrationTest {
  private static final Instant NOW = Instant.parse("2026-11-30T02:59:59Z");
  private static final String TODAY = "2026-11-29";

  @Autowired PortfolioHoldingsService service;
  @Autowired JdbcTemplate jdbc;
  @Autowired PlatformTransactionManager transactionManager;
  @MockitoSpyBean PortfolioHoldingsRepository repository;

  @Test
  void ownedPortfolioWithoutAssetsSkipsMovementQuery() {
    var f = fixture();
    var emptyPortfolio = UUID.randomUUID();
    jdbc.update(
        "INSERT INTO portfolio (id, owner_user_id, name) VALUES (?, ?, 'Carteira vazia')",
        emptyPortfolio,
        f.owner());

    assertThat(service.findPositions(f.owner(), emptyPortfolio)).isEmpty();
    verify(repository, never()).movementsForOwnedPortfolio(any(), any());
  }

  @Test
  void movementQueryOnlyReturnsHistoryForPortfolioOwner() {
    var f = fixture();
    var other = fixture();
    buy(f, "compra-do-titular", "2", "7", "0");
    buy(other, "compra-alheia", "9", "99", "0");

    assertThat(repository.movementsForOwnedPortfolio(f.owner(), f.portfolio()))
        .extracting(Movement::assetId)
        .containsExactly(f.asset());
    assertThat(repository.movementsForOwnedPortfolio(other.owner(), f.portfolio())).isEmpty();
  }

  @Test
  void movementHistoryPaginatesPersistedFactsAndHidesForeignAssets() {
    var f = fixture();
    var other = fixture();
    service.recordPurchase(
        f.owner(), f.portfolio(), f.asset(), "first", "2026-11-27", "3", "10", "1");
    service.recordSale(f.owner(), f.portfolio(), f.asset(), "sale", TODAY, "1", "15", "0");
    service.recordPurchase(
        f.owner(), f.portfolio(), f.asset(), "backdated", "2026-11-28", "2", "20", "2");

    var first = service.findMovements(f.owner(), f.portfolio(), f.asset(), 0, 2);
    var second = service.findMovements(f.owner(), f.portfolio(), f.asset(), 1, 2);
    assertThat(first.movements())
        .extracting(entry -> entry.movement().type())
        .containsExactly("PURCHASE", "PURCHASE");
    assertThat(first.movements())
        .extracting(entry -> entry.movement().amount())
        .containsExactly(new BigDecimal("31.00"), new BigDecimal("42.00"));
    assertThat(first.movements()).allSatisfy(entry -> assertThat(entry.realizedResult()).isNull());
    assertThat(first.hasMore()).isTrue();
    assertThat(second.movements())
        .extracting(entry -> entry.movement().type())
        .containsExactly("SALE");
    assertThat(second.movements().getFirst().realizedResult()).isEqualByComparingTo("0.40");
    assertThat(second.hasMore()).isFalse();
    assertThatThrownBy(() -> service.findMovements(other.owner(), f.portfolio(), f.asset(), 0, 20))
        .isInstanceOf(PortfolioNotFoundException.class);
    assertThatThrownBy(() -> service.findMovements(f.owner(), f.portfolio(), other.asset(), 0, 20))
        .isInstanceOf(PortfolioNotFoundException.class);
  }

  @Test
  void saleHistoryReplaysAllMovementsBeforePagingAndRecalculatesRetroactivePurchase() {
    var f = fixture();
    service.recordPurchase(
        f.owner(), f.portfolio(), f.asset(), "base", "2026-11-27", "10", "100", "2");
    service.recordSale(
        f.owner(), f.portfolio(), f.asset(), "first-sale", "2026-11-28", "4", "120", "1");
    service.recordSale(f.owner(), f.portfolio(), f.asset(), "second-sale", TODAY, "6", "90", "0");

    var before = service.findMovements(f.owner(), f.portfolio(), f.asset(), 1, 1);
    assertThat(before.movements().getFirst().realizedResult()).isEqualByComparingTo("78.20");
    assertThat(
            service
                .findMovements(f.owner(), f.portfolio(), f.asset(), 2, 1)
                .movements()
                .getFirst()
                .realizedResult())
        .isEqualByComparingTo("-61.20");

    service.recordPurchase(
        f.owner(), f.portfolio(), f.asset(), "retro", "2026-11-27", "10", "50", "0");
    var after = service.findMovements(f.owner(), f.portfolio(), f.asset(), 2, 1);
    assertThat(after.movements().getFirst().realizedResult()).isEqualByComparingTo("178.60");
    assertThat(
            service
                .findMovements(f.owner(), f.portfolio(), f.asset(), 3, 1)
                .movements()
                .getFirst()
                .realizedResult())
        .isEqualByComparingTo("89.40");
  }

  @Test
  void sameDaySalesRetainFractionalCostRemainderForFinalSale() {
    var f = fixture();
    service.recordPurchase(
        f.owner(), f.portfolio(), f.asset(), "fraction-buy", TODAY, "3", "0.33333333", "0");
    service.recordSale(
        f.owner(), f.portfolio(), f.asset(), "fraction-sale-one", TODAY, "1", "1", "0");
    service.recordSale(
        f.owner(), f.portfolio(), f.asset(), "fraction-sale-two", TODAY, "2", "1", "0");

    var history = service.findMovements(f.owner(), f.portfolio(), f.asset(), 0, 20).movements();
    assertThat(history).hasSize(3);
    assertThat(history.get(0).realizedResult()).isNull();
    assertThat(history.get(1).realizedResult()).isEqualByComparingTo("0.67");
    assertThat(history.get(2).realizedResult()).isEqualByComparingTo("1.33");
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().amounts().totalCost())
        .isEqualByComparingTo("0.00");
  }

  @Test
  void batchReadsOrderedHistoriesWithoutMixingAssetsOrOwners() {
    var f = fixture();
    var other = fixture();
    var second =
        service.createAsset(f.owner(), f.portfolio(), f.allocationClass(), "A segundo", null);
    service.createAsset(f.owner(), f.portfolio(), f.allocationClass(), "B vazio", null);
    service.recordPurchase(
        f.owner(), f.portfolio(), f.asset(), "primeira", "2026-11-27", "5", "10", "0");
    service.recordSale(f.owner(), f.portfolio(), f.asset(), "venda", "2026-11-29", "2", "20", "0");
    service.recordPurchase(
        f.owner(), f.portfolio(), f.asset(), "retroativa", "2026-11-28", "5", "20", "0");
    service.recordPurchase(f.owner(), f.portfolio(), second.id(), "segundo", TODAY, "2", "7", "0");
    buy(other, "outra-carteira", "9", "99", "0");
    var positions = service.findPositions(f.owner(), f.portfolio());
    assertThat(positions).hasSize(3);
    assertThat(positions.get(0).amounts().quantity()).isEqualByComparingTo("2");
    assertThat(positions.get(0).amounts().totalCost()).isEqualByComparingTo("14.00");
    assertThat(positions.get(1).amounts().quantity()).isEqualByComparingTo("0");
    assertThat(positions.get(2).amounts().quantity()).isEqualByComparingTo("8");
    assertThat(positions.get(2).amounts().totalCost()).isEqualByComparingTo("120.00");
    assertThatThrownBy(() -> service.findPositions(other.owner(), f.portfolio()))
        .isInstanceOf(PortfolioNotFoundException.class);
  }

  @Test
  void databaseRejectsSaleExceedingCombinedLimit() {
    var f = fixture();
    assertThatThrownBy(
            () ->
                jdbc.update(
                    """
        INSERT INTO portfolio_movement (id, portfolio_id, asset_id, trade_date, quantity, unit_price,
          fee, gross_cost, idempotency_key, created_by, created_at, movement_type)
        VALUES (?, ?, ?, '2026-11-29', 1, 1000000000, 0.01, 1000000000, 'limite', ?, '2026-11-30T02:59:59Z', 'SALE')
        """,
                    UUID.randomUUID(),
                    f.portfolio(),
                    f.asset(),
                    f.owner()))
        .isInstanceOf(DataIntegrityViolationException.class);
  }

  @Test
  void saleChecksOwnershipAndFullSaleClearsCost() {
    var f = fixture();
    var other = fixture();
    buy(f, "compra-integral", "3", "10", "1");
    assertThatThrownBy(
            () ->
                service.recordSale(
                    other.owner(), f.portfolio(), f.asset(), "alheia", TODAY, "1", "15", "0"))
        .isInstanceOf(PortfolioNotFoundException.class);
    var sale =
        service.recordSale(f.owner(), f.portfolio(), f.asset(), "integral", TODAY, "3", "15", "1");
    assertThat(sale.result()).isEqualByComparingTo("13.00");
    var position = service.findPositions(f.owner(), f.portfolio()).getFirst().amounts();
    assertThat(position.quantity()).isEqualByComparingTo("0");
    assertThat(position.totalCost()).isEqualByComparingTo("0.00");
    assertThat(position.averagePrice()).isNull();
  }

  @Test
  void retroactiveSaleCannotInvalidateLaterSale() {
    var f = fixture();
    service.recordPurchase(
        f.owner(), f.portfolio(), f.asset(), "historica", "2026-11-27", "5", "10", "0");
    service.recordSale(
        f.owner(), f.portfolio(), f.asset(), "posterior", "2026-11-29", "4", "12", "0");
    assertThatThrownBy(
            () ->
                service.recordSale(
                    f.owner(),
                    f.portfolio(),
                    f.asset(),
                    "retroativa",
                    "2026-11-28",
                    "2",
                    "12",
                    "0"))
        .isInstanceOf(
            io.github.thiagojosetj.portfolio.holdings.domain.HoldingsValidationException.class);
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().amounts().quantity())
        .isEqualByComparingTo("1");
    assertThat(
            jdbc.queryForObject(
                "SELECT count(*) FROM portfolio_movement WHERE portfolio_id = ? AND idempotency_key = 'retroativa'",
                Integer.class,
                f.portfolio()))
        .isZero();
  }

  @Test
  void concurrentSalesCannotOversell() throws Exception {
    var f = fixture();
    buy(f, "base-concorrente", "5", "10", "0");
    try (var executor = Executors.newFixedThreadPool(2)) {
      var start = new java.util.concurrent.CountDownLatch(1);
      var tasks =
          java.util.stream.IntStream.range(0, 2)
              .mapToObj(
                  i ->
                      executor.submit(
                          () -> {
                            start.await();
                            try {
                              service.recordSale(
                                  f.owner(),
                                  f.portfolio(),
                                  f.asset(),
                                  "concorrente-" + i,
                                  TODAY,
                                  "4",
                                  "10",
                                  "0");
                              return true;
                            } catch (
                                io.github.thiagojosetj.portfolio.holdings.domain
                                        .HoldingsValidationException
                                    e) {
                              return false;
                            }
                          }))
              .toList();
      start.countDown();
      assertThat(
              tasks.stream()
                  .map(
                      task -> {
                        try {
                          return task.get(20, TimeUnit.SECONDS);
                        } catch (Exception e) {
                          throw new RuntimeException(e);
                        }
                      })
                  .filter(Boolean::booleanValue)
                  .count())
          .isEqualTo(1);
    }
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().amounts().quantity())
        .isEqualByComparingTo("1");
  }

  @Test
  void saleRebuildsPositionAndRejectsOverselling() {
    var f = fixture();
    buy(f, "compra-venda", "5", "10", "0");
    var sale =
        service.recordSale(f.owner(), f.portfolio(), f.asset(), "venda-1", TODAY, "2", "15", "1");
    assertThat(sale.created()).isTrue();
    assertThat(
            service
                .recordSale(f.owner(), f.portfolio(), f.asset(), "venda-1", TODAY, "2", "15", "1")
                .created())
        .isFalse();
    var position = service.findPositions(f.owner(), f.portfolio()).getFirst().amounts();
    assertThat(position.quantity()).isEqualByComparingTo("3");
    assertThat(position.totalCost()).isEqualByComparingTo("30.00");
    assertThatThrownBy(
            () ->
                service.recordSale(
                    f.owner(), f.portfolio(), f.asset(), "venda-excessiva", TODAY, "4", "15", "0"))
        .isInstanceOf(
            io.github.thiagojosetj.portfolio.holdings.domain.HoldingsValidationException.class);
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().amounts().quantity())
        .isEqualByComparingTo("3");
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class TestClock {
    @Bean
    @Primary
    Clock holdingsClock() {
      return Clock.fixed(NOW, ZoneOffset.UTC);
    }
  }

  @Test
  void appliesV3AndEnforcesChecksAndCompositeForeignKeys() {
    assertThat(
            jdbc.queryForObject(
                "SELECT success FROM flyway_schema_history WHERE version = '3'", Boolean.class))
        .isTrue();
    var owned = fixture();
    var foreign = fixture();
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "INSERT INTO portfolio_asset (id, portfolio_id, allocation_class_id, name) VALUES (?, ?, ?, ?)",
                    UUID.randomUUID(),
                    owned.portfolio(),
                    foreign.allocationClass(),
                    "Ativo cruzado"))
        .isInstanceOf(DataIntegrityViolationException.class)
        .rootCause()
        .isInstanceOfSatisfying(
            SQLException.class, error -> assertThat(error.getSQLState()).isEqualTo("23503"));
    assertThatThrownBy(
            () ->
                jdbc.update(
                    """
        INSERT INTO portfolio_purchase (id, portfolio_id, asset_id, trade_date, quantity, unit_price,
                                        fee, gross_cost, idempotency_key, created_by, created_at)
        VALUES (?, ?, ?, '2026-11-29', 1, 1, 0, 1, 'cruzado', ?, '2026-11-30T02:59:59Z')
        """,
                    UUID.randomUUID(),
                    owned.portfolio(),
                    foreign.asset(),
                    owned.owner()))
        .isInstanceOf(DataIntegrityViolationException.class)
        .rootCause()
        .isInstanceOfSatisfying(
            SQLException.class, error -> assertThat(error.getSQLState()).isEqualTo("23503"));
    assertThatThrownBy(
            () ->
                jdbc.update(
                    """
        INSERT INTO portfolio_purchase (id, portfolio_id, asset_id, trade_date, quantity, unit_price,
                                        fee, gross_cost, idempotency_key, created_by, created_at)
        VALUES (?, ?, ?, '2026-11-29', 1, 1, 0, 0, 'inconsistente', ?, '2026-11-30T02:59:59Z')
        """,
                    UUID.randomUUID(),
                    owned.portfolio(),
                    owned.asset(),
                    owned.owner()))
        .isInstanceOf(DataIntegrityViolationException.class)
        .rootCause()
        .isInstanceOfSatisfying(
            SQLException.class, error -> assertThat(error.getSQLState()).isEqualTo("23514"));
  }

  @Test
  void storesTheAuthorAndInstantAndProtectsImmutableFacts() {
    var fixture = fixture();
    var result = buy(fixture, "imutavel", "2", "10", "1");
    assertThat(result.created()).isTrue();
    var purchase = result.purchase();
    assertThat(purchase.createdAt()).isEqualTo(NOW);
    assertThat(
            jdbc.queryForObject(
                "SELECT created_by FROM portfolio_purchase WHERE id = ?",
                UUID.class,
                purchase.id()))
        .isEqualTo(fixture.owner());
    assertThatThrownBy(
            () ->
                jdbc.update(
                    "UPDATE portfolio_purchase SET idempotency_key = 'alterada' WHERE id = ?",
                    purchase.id()))
        .isInstanceOf(DataIntegrityViolationException.class);
    assertThatThrownBy(
            () -> jdbc.update("DELETE FROM portfolio_purchase WHERE id = ?", purchase.id()))
        .isInstanceOf(DataIntegrityViolationException.class);
    assertThat(buy(fixture, "imutavel", "2", "10", "1").purchase()).isEqualTo(purchase);
  }

  @Test
  void readsZeroAndDerivedPositionsInAssetOrderWithoutCappingAggregates() {
    var fixture = fixture();
    service.createAsset(
        fixture.owner(), fixture.portfolio(), fixture.allocationClass(), "A vazio", "   ");
    assertThat(
            service
                .findPositions(fixture.owner(), fixture.portfolio())
                .getFirst()
                .amounts()
                .quantity())
        .isEqualTo(java.math.BigDecimal.ZERO);
    buy(fixture, "primeiro", "2", "10", "1");
    buy(fixture, "segundo", "3", "20", "2");

    var positions = service.findPositions(fixture.owner(), fixture.portfolio());
    assertThat(positions).hasSize(2);
    assertThat(positions.getFirst().asset().name()).isEqualTo("A vazio");
    assertThat(positions.getFirst().asset().code()).isNull();
    assertThat(positions.getFirst().amounts().totalCost()).isEqualByComparingTo("0.00");
    assertThat(positions.getFirst().amounts().averagePrice()).isNull();
    assertThat(positions.getLast().amounts().quantity()).isEqualByComparingTo("5");
    assertThat(positions.getLast().amounts().totalCost()).isEqualByComparingTo("83.00");
    assertThat(positions.getLast().amounts().averagePrice()).isEqualByComparingTo("16.60000000");

    buy(fixture, "teto1", "1000000000", "1", "0");
    buy(fixture, "teto2", "1000000000", "1", "0");
    var total = service.findPositions(fixture.owner(), fixture.portfolio()).getLast().amounts();
    assertThat(total.quantity()).isEqualByComparingTo("2000000005");
    assertThat(total.totalCost()).isEqualByComparingTo("2000000083.00");
  }

  @Test
  void rejectsForeignResourcesIncludingIdsFromAnotherPortfolio() {
    var own = fixture();
    var other = fixture();
    assertThatThrownBy(() -> service.findPositions(own.owner(), other.portfolio()))
        .isInstanceOf(PortfolioNotFoundException.class);
    assertThatThrownBy(
            () ->
                service.createAsset(
                    own.owner(), other.portfolio(), other.allocationClass(), "X", null))
        .isInstanceOf(PortfolioNotFoundException.class);
    assertThatThrownBy(
            () ->
                service.createAsset(
                    own.owner(), own.portfolio(), other.allocationClass(), "X", null))
        .isInstanceOf(PortfolioNotFoundException.class);
    assertThatThrownBy(
            () ->
                service.recordPurchase(
                    own.owner(), own.portfolio(), other.asset(), "teste", TODAY, "1", "1", "0"))
        .isInstanceOf(PortfolioNotFoundException.class);
    assertThatThrownBy(
            () ->
                service.recordPurchase(
                    own.owner(), other.portfolio(), other.asset(), "teste", TODAY, "1", "1", "0"))
        .isInstanceOf(PortfolioNotFoundException.class);
  }

  @Test
  void replaysEquivalentAmountsAndRejectsDifferentValidPayloadsPortfolioWide() {
    var fixture = fixture();
    var otherAsset =
        service.createAsset(
            fixture.owner(), fixture.portfolio(), fixture.allocationClass(), "Segundo", null);
    var first = buy(fixture, "  repeticao  ", "2", "10", "1");
    var replay = buy(fixture, "repeticao", "02.0000000000", "10.00", "1.00");
    assertThat(replay.created()).isFalse();
    assertThat(replay.purchase()).isEqualTo(first.purchase());
    assertThatThrownBy(() -> buy(fixture, "repeticao", "1", "20", "1"))
        .isInstanceOf(IdempotencyConflictException.class);
    assertThatThrownBy(
            () ->
                service.recordPurchase(
                    fixture.owner(),
                    fixture.portfolio(),
                    otherAsset.id(),
                    "repeticao",
                    TODAY,
                    "2",
                    "10",
                    "1"))
        .isInstanceOf(IdempotencyConflictException.class);
    assertThatThrownBy(
            () ->
                service.recordPurchase(
                    fixture.owner(),
                    fixture.portfolio(),
                    fixture.asset(),
                    "repeticao",
                    "2026-11-28",
                    "2",
                    "10",
                    "1"))
        .isInstanceOf(IdempotencyConflictException.class);
    assertThat(countPurchases(fixture)).isEqualTo(1);
    assertThat(buy(fixture(), "repeticao", "2", "10", "1").created()).isTrue();
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void concurrentSameKeySubmissionsCreateExactlyOnePurchase(boolean divergent) throws Exception {
    var fixture = fixture();
    var transaction = new TransactionTemplate(transactionManager);
    var losingPid = new CompletableFuture<Integer>();

    try (var executor = Executors.newSingleThreadExecutor()) {
      var race =
          transaction.execute(
              status -> {
                var first = buy(fixture, "concorrente", "2", "10", "1");
                var second =
                    executor.submit(
                        () ->
                            transaction.execute(
                                loserStatus -> {
                                  losingPid.complete(
                                      jdbc.queryForObject(
                                          "SELECT pg_backend_pid()", Integer.class));
                                  return buy(
                                      fixture, "concorrente", divergent ? "3" : "2", "10", "1");
                                }));
                awaitWriteLock(losingPid.orTimeout(10, TimeUnit.SECONDS).join(), second);
                assertThat(second.isDone()).isFalse();
                return new PurchaseRace(first, second);
              });

      assertThat(race.first().created()).isTrue();
      if (divergent) {
        assertThatThrownBy(() -> race.second().get(10, TimeUnit.SECONDS))
            .isInstanceOf(ExecutionException.class)
            .hasCauseInstanceOf(IdempotencyConflictException.class);
      } else {
        var replay = race.second().get(10, TimeUnit.SECONDS);
        assertThat(replay.created()).isFalse();
        assertThat(replay.purchase()).isEqualTo(race.first().purchase());
      }
      assertThat(countPurchases(fixture)).isEqualTo(1);
    }
  }

  @Test
  void estimatesOnlyQuotedPositionsFromTheDerivedQuantity() {
    var f = fixture();
    var unquoted = service.findPositions(f.owner(), f.portfolio()).getFirst();
    assertThat(unquoted.latestQuote()).isNull();
    assertThat(unquoted.marketValue()).isNull();
    assertThat(unquoted.unrealizedResult()).isEqualByComparingTo("0.00");

    var quote =
        service.recordQuote(
            f.owner(),
            f.portfolio(),
            f.asset(),
            "cotacao",
            "10.12345678",
            "2026-11-29T15:01:00-03:00");
    var empty = service.findPositions(f.owner(), f.portfolio()).getFirst();
    assertThat(empty.latestQuote()).isEqualTo(quote.quote());
    assertThat(empty.marketValue()).isEqualByComparingTo("0.00");
    assertThat(empty.unrealizedResult()).isEqualByComparingTo("0.00");

    buy(f, "compra", "5", "4", "0");
    service.recordSale(f.owner(), f.portfolio(), f.asset(), "venda", TODAY, "1.5", "4", "0");
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().marketValue())
        .isEqualByComparingTo("35.43");
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().unrealizedResult())
        .isEqualByComparingTo("21.43");
  }

  @Test
  void unrealizedResultUsesRemainingCostAfterPartialSaleIncludingPurchaseFee() {
    var f = fixture();
    buy(f, "purchase-result", "2", "10", "1");
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().unrealizedResult())
        .isNull();
    service.recordSale(f.owner(), f.portfolio(), f.asset(), "sale-result", TODAY, "1", "12", "1");
    service.recordQuote(
        f.owner(), f.portfolio(), f.asset(), "quote-result", "12", "2026-11-29T18:00:00Z");
    var position = service.findPositions(f.owner(), f.portfolio()).getFirst();
    assertThat(position.amounts().totalCost()).isEqualByComparingTo("10.50");
    assertThat(position.unrealizedResult()).isEqualByComparingTo("1.50");
    service.recordQuote(
        f.owner(), f.portfolio(), f.asset(), "loss-result", "9", "2026-11-29T18:01:00Z");
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().unrealizedResult())
        .isEqualByComparingTo("-1.50");
    service.recordSale(
        f.owner(), f.portfolio(), f.asset(), "full-sale-result", TODAY, "1", "9", "0");
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().unrealizedResult())
        .isEqualByComparingTo("0.00");
  }

  @Test
  void usesReferenceThenReceptionThenStableOrderAndPreservesEquivalentReplay() {
    var f = fixture();
    var recent =
        service.recordQuote(
            f.owner(), f.portfolio(), f.asset(), "recente", "30", "2026-11-29T18:00:00.000000002Z");
    service.recordQuote(
        f.owner(), f.portfolio(), f.asset(), "antiga", "15", "2026-11-29T18:00:00.000000001Z");
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().latestQuote())
        .isEqualTo(recent.quote());

    var tied =
        service.recordQuote(
            f.owner(),
            f.portfolio(),
            f.asset(),
            "empate",
            "20",
            "2026-11-29T15:00:00.000000002-03:00");
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().latestQuote())
        .isEqualTo(tied.quote());
    var replay =
        service.recordQuote(
            f.owner(),
            f.portfolio(),
            f.asset(),
            "recente",
            "30.0000",
            "2026-11-29T15:00:00.000000002-03:00");
    assertThat(replay.created()).isFalse();
    assertThat(replay.quote()).isEqualTo(recent.quote());
    assertThatThrownBy(
            () ->
                service.recordQuote(
                    f.owner(),
                    f.portfolio(),
                    f.asset(),
                    "recente",
                    "30.1",
                    "2026-11-29T18:00:00.000000002Z"))
        .isInstanceOf(IdempotencyConflictException.class);
  }

  @Test
  void quoteHistoryPagesInLatestQuoteOrderAndHidesForeignAssets() {
    var f = fixture();
    var other = fixture();
    var older =
        service.recordQuote(
            f.owner(), f.portfolio(), f.asset(), "older-page", "10", "2026-11-29T17:00:00Z");
    var recent =
        service.recordQuote(
            f.owner(),
            f.portfolio(),
            f.asset(),
            "recent-page",
            "20",
            "2026-11-29T18:00:00.000000001Z");
    var tied =
        service.recordQuote(
            f.owner(),
            f.portfolio(),
            f.asset(),
            "tied-page",
            "30",
            "2026-11-29T18:00:00.000000001Z");
    var first = service.findQuotes(f.owner(), f.portfolio(), f.asset(), 0, 2);
    var second = service.findQuotes(f.owner(), f.portfolio(), f.asset(), 1, 2);
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().latestQuote())
        .isEqualTo(first.quotes().getFirst());
    assertThat(first.quotes()).containsExactly(tied.quote(), recent.quote());
    assertThat(first.hasMore()).isTrue();
    assertThat(second.quotes()).containsExactly(older.quote());
    assertThat(second.hasMore()).isFalse();
    assertThatThrownBy(() -> service.findQuotes(other.owner(), f.portfolio(), f.asset(), 0, 20))
        .isInstanceOf(PortfolioNotFoundException.class);
    assertThatThrownBy(() -> service.findQuotes(f.owner(), f.portfolio(), other.asset(), 0, 20))
        .isInstanceOf(PortfolioNotFoundException.class);
  }

  @Test
  void rejectsCrossPortfolioAndCrossOwnerQuoteWrites() {
    var f = fixture();
    var foreign = fixture();
    assertThatThrownBy(
            () ->
                service.recordQuote(
                    f.owner(),
                    f.portfolio(),
                    foreign.asset(),
                    "isolada",
                    "1",
                    "2026-11-29T15:00:00-03:00"))
        .isInstanceOf(PortfolioNotFoundException.class);
    assertThatThrownBy(
            () ->
                service.recordQuote(
                    f.owner(),
                    foreign.portfolio(),
                    foreign.asset(),
                    "isolada",
                    "1",
                    "2026-11-29T15:00:00-03:00"))
        .isInstanceOf(PortfolioNotFoundException.class);
  }

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void concurrentQuoteWritesWithOneKeyPersistOneQuote(boolean divergent) throws Exception {
    var f = fixture();
    var secondAsset =
        divergent
            ? service
                .createAsset(f.owner(), f.portfolio(), f.allocationClass(), "Outro ativo", null)
                .id()
            : f.asset();
    var transaction = new TransactionTemplate(transactionManager);
    var losingPid = new CompletableFuture<Integer>();
    try (var executor = Executors.newSingleThreadExecutor()) {
      var replay =
          transaction.execute(
              status -> {
                var first =
                    service.recordQuote(
                        f.owner(),
                        f.portfolio(),
                        f.asset(),
                        "corrida",
                        "2",
                        "2026-11-29T15:00:00-03:00");
                assertThat(first.created()).isTrue();
                var second =
                    executor.submit(
                        () ->
                            transaction.execute(
                                loserStatus -> {
                                  losingPid.complete(
                                      jdbc.queryForObject(
                                          "SELECT pg_backend_pid()", Integer.class));
                                  return service.recordQuote(
                                      f.owner(),
                                      f.portfolio(),
                                      secondAsset,
                                      "corrida",
                                      "2.00",
                                      "2026-11-29T18:00:00Z");
                                }));
                awaitWriteLock(losingPid.orTimeout(10, TimeUnit.SECONDS).join(), second);
                return second;
              });
      if (divergent) {
        assertThatThrownBy(() -> replay.get(10, TimeUnit.SECONDS))
            .isInstanceOf(ExecutionException.class)
            .hasCauseInstanceOf(IdempotencyConflictException.class);
      } else {
        assertThat(replay.get(10, TimeUnit.SECONDS).created()).isFalse();
      }
      assertThat(
              jdbc.queryForObject(
                  "SELECT count(*) FROM portfolio_quote WHERE portfolio_id = ?",
                  Integer.class,
                  f.portfolio()))
          .isEqualTo(1);
    }
  }

  @Test
  void roundsHalfCentUpAndSupportsValuesBeyondTheQuoteLimit() {
    var f = fixture();
    buy(f, "compra", "1000000000", "0.00000001", "0");
    buy(f, "outra-compra", "1", "1", "0");
    service.recordQuote(
        f.owner(), f.portfolio(), f.asset(), "limite", "1000000000", "2026-11-29T15:00:00-03:00");
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().marketValue())
        .isEqualByComparingTo("1000000001000000000.00");

    var second = fixture();
    buy(second, "compra", "0.5", "1", "0");
    service.recordQuote(
        second.owner(),
        second.portfolio(),
        second.asset(),
        "meio-centavo",
        "0.01",
        "2026-11-29T15:00:00-03:00");
    assertThat(service.findPositions(second.owner(), second.portfolio()).getFirst().marketValue())
        .isEqualByComparingTo("0.01");
  }

  @Test
  void usesReceiptBeforeStableOrderEvenWhenReceiptsDifferByOneNanosecond() {
    var f = fixture();
    var reference = Instant.parse("2026-11-29T18:00:00Z");
    var newerReceipt =
        new QuoteView(
            UUID.randomUUID(),
            f.asset(),
            new ManualQuote(new BigDecimal("20"), reference),
            NOW.plusNanos(2));
    var olderReceipt =
        new QuoteView(
            UUID.randomUUID(),
            f.asset(),
            new ManualQuote(new BigDecimal("15"), reference),
            NOW.plusNanos(1));
    repository.insertQuote(f.portfolio(), f.owner(), "recebimento-recente", newerReceipt);
    repository.insertQuote(f.portfolio(), f.owner(), "recebimento-antigo", olderReceipt);

    var latest = service.findPositions(f.owner(), f.portfolio()).getFirst().latestQuote();
    assertThat(latest.id()).isEqualTo(newerReceipt.id());
    assertThat(latest.receivedAt()).isEqualTo(NOW.plusNanos(2));
  }

  @Test
  void roundTripsTheEarliestFourDigitUtcReference() {
    var f = fixture();
    var quote =
        service.recordQuote(
            f.owner(),
            f.portfolio(),
            f.asset(),
            "limite-temporal",
            "2",
            "0000-01-01T01:00:00+01:00");
    assertThat(quote.quote().facts().quotedAt()).isEqualTo(Instant.parse("0000-01-01T00:00:00Z"));
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().latestQuote())
        .isEqualTo(quote.quote());
  }

  @Test
  void quoteFactsCannotBeUpdatedOrDeleted() {
    var f = fixture();
    var recorded =
        service.recordQuote(
            f.owner(), f.portfolio(), f.asset(), "fato", "2", "2026-11-29T15:00:00-03:00");
    for (String statement :
        java.util.List.of(
            "UPDATE portfolio_quote SET unit_price = 3 WHERE id = ?",
            "DELETE FROM portfolio_quote WHERE id = ?")) {
      assertThatThrownBy(() -> jdbc.update(statement, recorded.quote().id()))
          .isInstanceOf(DataIntegrityViolationException.class)
          .hasRootCauseInstanceOf(SQLException.class);
    }
    assertThat(service.findPositions(f.owner(), f.portfolio()).getFirst().latestQuote())
        .isEqualTo(recorded.quote());
  }

  private void awaitWriteLock(int losingPid, Future<?> second) {
    long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
    while (!second.isDone() && System.nanoTime() < deadline) {
      if (Boolean.TRUE.equals(
          jdbc.queryForObject(
              "SELECT pg_backend_pid() = ANY(pg_blocking_pids(?))", Boolean.class, losingPid))) {
        return;
      }
      LockSupport.parkNanos(TimeUnit.MILLISECONDS.toNanos(10));
    }
    throw new AssertionError("A segunda gravação não aguardou a transação da primeira.");
  }

  private record PurchaseRace(PurchaseResult first, Future<PurchaseResult> second) {}

  private PurchaseResult buy(
      Fixture fixture, String key, String quantity, String price, String fee) {
    return service.recordPurchase(
        fixture.owner(), fixture.portfolio(), fixture.asset(), key, TODAY, quantity, price, fee);
  }

  private int countPurchases(Fixture fixture) {
    return jdbc.queryForObject(
        "SELECT count(*) FROM portfolio_purchase WHERE portfolio_id = ?",
        Integer.class,
        fixture.portfolio());
  }

  private Fixture fixture() {
    UUID owner = UUID.randomUUID();
    UUID portfolio = UUID.randomUUID();
    UUID allocationClass = UUID.randomUUID();
    jdbc.update("INSERT INTO app_user (id, display_name) VALUES (?, 'Usuário fictício')", owner);
    jdbc.update(
        "INSERT INTO portfolio (id, owner_user_id, name) VALUES (?, ?, 'Carteira sintética')",
        portfolio,
        owner);
    jdbc.update(
        "INSERT INTO allocation_class (id, portfolio_id, name, display_order, target_percentage) VALUES (?, ?, 'Classe sintética', 0, 100)",
        allocationClass,
        portfolio);
    var asset =
        service.createAsset(
            owner, portfolio, allocationClass, "  Z ativo sintético  ", "  FICT1  ");
    assertThat(asset.name()).isEqualTo("Z ativo sintético");
    assertThat(asset.code()).isEqualTo("FICT1");
    return new Fixture(owner, portfolio, allocationClass, asset.id());
  }

  record Fixture(UUID owner, UUID portfolio, UUID allocationClass, UUID asset) {}
}
