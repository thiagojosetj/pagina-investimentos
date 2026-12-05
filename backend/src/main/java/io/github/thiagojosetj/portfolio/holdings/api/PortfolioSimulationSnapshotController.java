package io.github.thiagojosetj.portfolio.holdings.api;

import io.github.thiagojosetj.portfolio.holdings.application.PortfolioSimulationSnapshotService;
import io.github.thiagojosetj.portfolio.holdings.application.PortfolioSimulationSnapshotService.ClassValue;
import io.github.thiagojosetj.portfolio.holdings.application.PortfolioSimulationSnapshotService.PositionValue;
import io.github.thiagojosetj.portfolio.holdings.application.PortfolioSimulationSnapshotService.Snapshot;
import io.github.thiagojosetj.portfolio.identity.security.SessionPrincipal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1/portfolios/{portfolioId}/simulation-snapshot")
@Profile("wallet | local-wallet")
public class PortfolioSimulationSnapshotController {
  private final PortfolioSimulationSnapshotService service;

  public PortfolioSimulationSnapshotController(PortfolioSimulationSnapshotService service) {
    this.service = service;
  }

  @GetMapping
  public SnapshotResponse read(
      @AuthenticationPrincipal SessionPrincipal user, @PathVariable UUID portfolioId) {
    return SnapshotResponse.from(service.read(user.userId(), portfolioId));
  }

  public record SnapshotResponse(
      UUID portfolioId,
      String portfolioName,
      long portfolioVersion,
      String currency,
      Instant capturedAt,
      String totalAmount,
      String totalUnrealizedResult,
      List<ClassResponse> classes) {
    static SnapshotResponse from(Snapshot snapshot) {
      return new SnapshotResponse(
          snapshot.portfolioId(),
          snapshot.portfolioName(),
          snapshot.portfolioVersion(),
          "BRL",
          snapshot.capturedAt(),
          snapshot.totalAmount() == null ? null : snapshot.totalAmount().toPlainString(),
          snapshot.totalUnrealizedResult() == null
              ? null
              : snapshot.totalUnrealizedResult().toPlainString(),
          snapshot.classes().stream().map(ClassResponse::from).toList());
    }
  }

  public record ClassResponse(
      UUID classId,
      String name,
      int displayOrder,
      String targetPercentage,
      String currentAmount,
      String unrealizedResult,
      String currentPercentage,
      String deviationPercentagePoints,
      boolean complete,
      List<PositionResponse> positions) {
    static ClassResponse from(ClassValue value) {
      return new ClassResponse(
          value.classId(),
          value.name(),
          value.displayOrder(),
          value.targetPercentage(),
          value.currentAmount() == null ? null : value.currentAmount().toPlainString(),
          value.unrealizedResult() == null ? null : value.unrealizedResult().toPlainString(),
          value.currentPercentage() == null ? null : value.currentPercentage().toPlainString(),
          value.deviationPercentagePoints() == null
              ? null
              : value.deviationPercentagePoints().toPlainString(),
          value.complete(),
          value.positions().stream().map(PositionResponse::from).toList());
    }
  }

  public record PositionResponse(
      UUID assetId,
      String name,
      String code,
      String quantity,
      String marketValue,
      String unrealizedResult,
      boolean missingQuote,
      Instant quotedAt,
      String source) {
    static PositionResponse from(PositionValue value) {
      return new PositionResponse(
          value.assetId(),
          value.name(),
          value.code(),
          value.quantity(),
          value.marketValue() == null ? null : value.marketValue().toPlainString(),
          value.unrealizedResult() == null ? null : value.unrealizedResult().toPlainString(),
          value.missingQuote(),
          value.quotedAt(),
          value.source());
    }
  }
}
