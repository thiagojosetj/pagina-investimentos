package io.github.thiagojosetj.portfolio.holdings.api;

import com.fasterxml.jackson.annotation.JsonAnySetter;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.AssetView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PositionView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PurchaseView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.QuoteView;
import io.github.thiagojosetj.portfolio.holdings.application.PortfolioHoldingsService;
import io.github.thiagojosetj.portfolio.identity.security.SessionPrincipal;
import java.util.List;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;
import tools.jackson.core.JsonParser;
import tools.jackson.core.JsonToken;
import tools.jackson.databind.DeserializationContext;
import tools.jackson.databind.ValueDeserializer;
import tools.jackson.databind.annotation.JsonDeserialize;

@RestController
@RequestMapping("/api/v1/portfolios/{portfolioId}")
@Profile("wallet | local-wallet")
public class PortfolioHoldingsController {
  private final PortfolioHoldingsService service;

  public PortfolioHoldingsController(PortfolioHoldingsService service) {
    this.service = service;
  }

  @PostMapping("/assets")
  @ResponseStatus(HttpStatus.CREATED)
  public AssetResponse createAsset(
      @AuthenticationPrincipal SessionPrincipal user,
      @PathVariable UUID portfolioId,
      @RequestBody CreateAssetRequest request) {
    return AssetResponse.from(
        service.createAsset(
            user.userId(),
            portfolioId,
            request.allocationClassId(),
            request.name(),
            request.code()));
  }

  @PostMapping("/assets/{assetId}/purchases")
  public ResponseEntity<PurchaseResponse> recordPurchase(
      @AuthenticationPrincipal SessionPrincipal user,
      @PathVariable UUID portfolioId,
      @PathVariable UUID assetId,
      @RequestHeader(name = "Idempotency-Key", required = false) String key,
      @RequestBody CreatePurchaseRequest request) {
    var result =
        service.recordPurchase(
            user.userId(),
            portfolioId,
            assetId,
            key,
            request.tradeDate(),
            request.quantity(),
            request.unitPrice(),
            request.fee());
    return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
        .body(PurchaseResponse.from(result.purchase()));
  }

  @PostMapping("/assets/{assetId}/quotes")
  public ResponseEntity<QuoteResponse> recordQuote(
      @AuthenticationPrincipal SessionPrincipal user,
      @PathVariable UUID portfolioId,
      @PathVariable UUID assetId,
      @RequestHeader(name = "Idempotency-Key", required = false) String key,
      @RequestBody CreateQuoteRequest request) {
    var result =
        service.recordQuote(
            user.userId(), portfolioId, assetId, key, request.unitPrice(), request.quotedAt());
    return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
        .body(QuoteResponse.from(result.quote()));
  }

  public record CreateQuoteRequest(
      @JsonDeserialize(using = StrictStringDeserializer.class) String unitPrice,
      @JsonDeserialize(using = StrictStringDeserializer.class) String quotedAt) {
    @JsonAnySetter
    public void rejectUnknown(String name, Object value) {
      throw new IllegalArgumentException("Campo não reconhecido.");
    }
  }

  public record QuoteResponse(
      UUID id,
      UUID assetId,
      String unitPrice,
      String quotedAt,
      String receivedAt,
      String source,
      String currency) {
    static QuoteResponse from(QuoteView quote) {
      if (quote == null) return null;
      return new QuoteResponse(
          quote.id(),
          quote.assetId(),
          quote.facts().unitPrice().toPlainString(),
          quote.facts().quotedAt().toString(),
          quote.receivedAt().toString(),
          "MANUAL",
          "BRL");
    }
  }

  @GetMapping("/assets/{assetId}/quotes")
  public QuotePageResponse findQuotes(
      @AuthenticationPrincipal SessionPrincipal user,
      @PathVariable UUID portfolioId,
      @PathVariable UUID assetId,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    if (page < 0 || page > 100000 || size < 1 || size > 100)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Paginação inválida.");
    var result = service.findQuotes(user.userId(), portfolioId, assetId, page, size);
    return new QuotePageResponse(
        result.quotes().stream().map(QuoteResponse::from).toList(),
        result.page(),
        result.size(),
        result.hasMore());
  }

  public record QuotePageResponse(
      List<QuoteResponse> quotes, int page, int size, boolean hasMore) {}

  @GetMapping("/positions")
  public PositionListResponse findPositions(
      @AuthenticationPrincipal SessionPrincipal user, @PathVariable UUID portfolioId) {
    return new PositionListResponse(
        service.findPositions(user.userId(), portfolioId).stream()
            .map(PositionResponse::from)
            .toList());
  }

  @GetMapping("/assets/{assetId}/movements")
  public MovementPageResponse findMovements(
      @AuthenticationPrincipal SessionPrincipal user,
      @PathVariable UUID portfolioId,
      @PathVariable UUID assetId,
      @RequestParam(defaultValue = "0") int page,
      @RequestParam(defaultValue = "20") int size) {
    if (page < 0 || page > 100000 || size < 1 || size > 100)
      throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Paginação inválida.");
    var result = service.findMovements(user.userId(), portfolioId, assetId, page, size);
    return new MovementPageResponse(
        result.movements().stream().map(MovementResponse::from).toList(),
        result.page(),
        result.size(),
        result.hasMore());
  }

  public record MovementPageResponse(
      List<MovementResponse> movements, int page, int size, boolean hasMore) {}

  public record MovementResponse(
      UUID id,
      UUID assetId,
      String type,
      String tradeDate,
      String quantity,
      String unitPrice,
      String fee,
      String grossAmount,
      String createdAt,
      String realizedResult) {
    static MovementResponse from(PortfolioHoldingsService.MovementWithResult entry) {
      var movement = entry.movement();
      return new MovementResponse(
          movement.id(),
          movement.assetId(),
          movement.type(),
          movement.date().toString(),
          movement.quantity().toPlainString(),
          movement.price().toPlainString(),
          movement.fee().toPlainString(),
          movement.amount().toPlainString(),
          movement.createdAt().toString(),
          entry.realizedResult() == null ? null : entry.realizedResult().toPlainString());
    }
  }

  @PostMapping("/assets/{assetId}/sales")
  public ResponseEntity<SaleResponse> recordSale(
      @AuthenticationPrincipal SessionPrincipal user,
      @PathVariable UUID portfolioId,
      @PathVariable UUID assetId,
      @RequestHeader(name = "Idempotency-Key", required = false) String key,
      @RequestBody CreatePurchaseRequest request) {
    var result =
        service.recordSale(
            user.userId(),
            portfolioId,
            assetId,
            key,
            request.tradeDate(),
            request.quantity(),
            request.unitPrice(),
            request.fee());
    var sale = result.sale();
    return ResponseEntity.status(result.created() ? HttpStatus.CREATED : HttpStatus.OK)
        .body(
            new SaleResponse(
                sale.id(),
                sale.assetId(),
                sale.date().toString(),
                sale.quantity().toPlainString(),
                sale.price().toPlainString(),
                sale.fee().toPlainString(),
                sale.amount().toPlainString(),
                result.result().toPlainString(),
                sale.createdAt().toString()));
  }

  public record SaleResponse(
      UUID id,
      UUID assetId,
      String tradeDate,
      String quantity,
      String unitPrice,
      String fee,
      String grossProceeds,
      String simplifiedResult,
      String createdAt) {}

  public record CreateAssetRequest(
      @JsonDeserialize(using = StrictStringDeserializer.class) String name,
      @JsonDeserialize(using = StrictStringDeserializer.class) String code,
      UUID allocationClassId) {
    @JsonAnySetter
    public void rejectUnknown(String name, Object value) {
      throw new IllegalArgumentException("Campo não reconhecido.");
    }
  }

  public record CreatePurchaseRequest(
      @JsonDeserialize(using = StrictStringDeserializer.class) String tradeDate,
      @JsonDeserialize(using = StrictStringDeserializer.class) String quantity,
      @JsonDeserialize(using = StrictStringDeserializer.class) String unitPrice,
      @JsonDeserialize(using = StrictStringDeserializer.class) String fee) {
    @JsonAnySetter
    public void rejectUnknown(String name, Object value) {
      throw new IllegalArgumentException("Campo não reconhecido.");
    }
  }

  static final class StrictStringDeserializer extends ValueDeserializer<String> {
    @Override
    public String deserialize(JsonParser parser, DeserializationContext context) {
      if (!parser.hasToken(JsonToken.VALUE_STRING)) {
        return context.reportInputMismatch(String.class, "O valor deve ser uma string JSON.");
      }
      return parser.getString();
    }
  }

  public record AssetResponse(
      UUID id, String name, String code, UUID allocationClassId, String allocationClassName) {
    static AssetResponse from(AssetView asset) {
      return new AssetResponse(
          asset.id(),
          asset.name(),
          asset.code(),
          asset.allocationClassId(),
          asset.allocationClassName());
    }
  }

  public record PurchaseResponse(
      UUID id,
      UUID assetId,
      String tradeDate,
      String quantity,
      String unitPrice,
      String fee,
      String grossCost,
      String createdAt) {
    static PurchaseResponse from(PurchaseView purchase) {
      var amounts = purchase.amounts();
      return new PurchaseResponse(
          purchase.id(),
          purchase.assetId(),
          purchase.tradeDate().toString(),
          amounts.quantity().toPlainString(),
          amounts.unitPrice().toPlainString(),
          amounts.fee().toPlainString(),
          amounts.grossCost().toPlainString(),
          purchase.createdAt().toString());
    }
  }

  public record PositionListResponse(List<PositionResponse> positions) {}

  public record PositionResponse(
      UUID assetId,
      String name,
      String code,
      UUID allocationClassId,
      String allocationClassName,
      String quantity,
      String totalCost,
      String averagePrice,
      QuoteResponse latestQuote,
      String marketValue,
      String unrealizedResult) {
    static PositionResponse from(PositionView position) {
      var asset = position.asset();
      var amounts = position.amounts();
      var marketValue = position.marketValue();
      var unrealizedResult = position.unrealizedResult();
      return new PositionResponse(
          asset.id(),
          asset.name(),
          asset.code(),
          asset.allocationClassId(),
          asset.allocationClassName(),
          amounts.quantity().toPlainString(),
          amounts.totalCost().toPlainString(),
          amounts.averagePrice() == null ? null : amounts.averagePrice().toPlainString(),
          QuoteResponse.from(position.latestQuote()),
          marketValue == null ? null : marketValue.toPlainString(),
          unrealizedResult == null ? null : unrealizedResult.toPlainString());
    }
  }
}
