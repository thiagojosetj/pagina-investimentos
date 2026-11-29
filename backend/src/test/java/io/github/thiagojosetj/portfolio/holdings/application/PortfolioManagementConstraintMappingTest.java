package io.github.thiagojosetj.portfolio.holdings.application;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import io.github.thiagojosetj.portfolio.management.application.PortfolioManagementService;
import io.github.thiagojosetj.portfolio.management.application.ReplaceAllocationTargetsCommand;
import io.github.thiagojosetj.portfolio.management.domain.AllocationTargetUpdate;
import io.github.thiagojosetj.portfolio.management.persistence.AllocationClassJpaEntity;
import io.github.thiagojosetj.portfolio.management.persistence.AllocationClassJpaRepository;
import io.github.thiagojosetj.portfolio.management.persistence.PortfolioJpaRepository;
import java.math.BigDecimal;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.UUID;
import org.hibernate.exception.ConstraintViolationException;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.postgresql.util.PSQLException;
import org.postgresql.util.ServerErrorMessage;
import org.springframework.dao.DataIntegrityViolationException;

class PortfolioManagementConstraintMappingTest {

  private static final String CLASS_IN_USE = "fk_portfolio_asset_allocation_class";
  private static final Instant NOW = Instant.parse("2026-11-29T12:00:00Z");

  @ParameterizedTest
  @ValueSource(booleans = {false, true})
  void mapsTheNamedSqlViolationWhenHibernateOmitsTheName(boolean nextException) {
    SQLException sql = restrictViolation(CLASS_IN_USE);
    if (nextException) {
      var batch = new SQLException("Synthetic SQL batch failed", "23000");
      batch.setNextException(sql);
      sql = batch;
    }
    var failure = writeFailure(sql, null);

    assertThatThrownBy(() -> replaceAllocationTargets(failure))
        .isInstanceOf(ClassInUseException.class);
  }

  @Test
  void doesNotMatchAnotherStructuredConstraintName() {
    var failure = writeFailure(restrictViolation(CLASS_IN_USE + "_other"), null);

    assertThatThrownBy(() -> replaceAllocationTargets(failure)).isSameAs(failure);
  }

  @Test
  void stillMatchesTheConstraintReportedByHibernate() {
    var failure = writeFailure(new SQLException("Synthetic SQL rejection", "23001"), CLASS_IN_USE);

    assertThatThrownBy(() -> replaceAllocationTargets(failure))
        .isInstanceOf(ClassInUseException.class);
  }

  private static PSQLException restrictViolation(String constraint) {
    // PostgreSQL ErrorResponse fields use null separators and 'n' for the constraint name.
    return new PSQLException(
        new ServerErrorMessage(
            "SERRO\0C23001\0MA classe ainda tem ativos vinculados.\0n" + constraint + "\0\0"));
  }

  private static DataIntegrityViolationException writeFailure(SQLException sql, String constraint) {
    return new DataIntegrityViolationException(
        "Synthetic flush failure",
        new ConstraintViolationException("Synthetic write", sql, constraint));
  }

  private static void replaceAllocationTargets(DataIntegrityViolationException failure) {
    var portfolios = mock(PortfolioJpaRepository.class);
    var classes = mock(AllocationClassJpaRepository.class);
    var service =
        new PortfolioManagementService(portfolios, classes, Clock.fixed(NOW, ZoneOffset.UTC));
    UUID owner = UUID.randomUUID();
    UUID portfolio = UUID.randomUUID();
    var removed =
        AllocationClassJpaEntity.create(
            UUID.randomUUID(),
            portfolio,
            "Classe sintética",
            (short) 0,
            new BigDecimal("100"),
            NOW);
    when(portfolios.claimOwnedVersion(owner, portfolio, 0, NOW)).thenReturn(1);
    when(classes.findAllOwnedByPortfolioId(owner, portfolio)).thenReturn(List.of(removed));
    doThrow(failure).when(classes).flush();

    service.replaceAllocationTargets(
        new ReplaceAllocationTargetsCommand(
            owner,
            portfolio,
            0,
            List.of(new AllocationTargetUpdate(null, "Nova classe", new BigDecimal("100")))));
  }
}
