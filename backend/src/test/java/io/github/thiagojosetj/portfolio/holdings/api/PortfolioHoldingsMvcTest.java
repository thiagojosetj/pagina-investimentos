package io.github.thiagojosetj.portfolio.holdings.api;

import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.csrf;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.content;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.AssetView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PositionView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PurchaseView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.QuoteView;
import io.github.thiagojosetj.portfolio.holdings.application.PortfolioHoldingsService;
import io.github.thiagojosetj.portfolio.holdings.domain.ManualQuote;
import io.github.thiagojosetj.portfolio.holdings.domain.PositionAmounts;
import io.github.thiagojosetj.portfolio.holdings.domain.PurchaseAmounts;
import io.github.thiagojosetj.portfolio.holdings.persistence.PortfolioHoldingsRepository;
import io.github.thiagojosetj.portfolio.identity.security.SessionPrincipal;
import io.github.thiagojosetj.portfolio.identity.security.WalletMode;
import io.github.thiagojosetj.portfolio.identity.security.WalletSecurityConfiguration;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.http.MediaType;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

@WebMvcTest(PortfolioHoldingsController.class)
@Import({WalletSecurityConfiguration.class, WalletMode.class, PortfolioHoldingsService.class})
@ActiveProfiles("local-wallet")
class PortfolioHoldingsMvcTest {
  private static final Instant NOW = Instant.parse("2026-11-30T02:59:59Z");
  private static final UUID OWNER = UUID.fromString("2b0f8571-0b34-42c1-a654-2019142de3ce");
  private static final UUID PORTFOLIO = UUID.fromString("3b0f8571-0b34-42c1-a654-2019142de3ce");
  private static final UUID ASSET = UUID.fromString("4b0f8571-0b34-42c1-a654-2019142de3ce");
  private static final UUID ALLOCATION_CLASS =
      UUID.fromString("5b0f8571-0b34-42c1-a654-2019142de3ce");
  private static final UUID PURCHASE = UUID.fromString("6b0f8571-0b34-42c1-a654-2019142de3ce");
  private static final String ROOT = "/api/v1/portfolios/" + PORTFOLIO;
  private static final String PURCHASE_PATH = ROOT + "/assets/" + ASSET + "/purchases";
  private static final String VALID_PURCHASE =
      "{\"tradeDate\":\"2026-11-29\",\"quantity\":\"2\",\"unitPrice\":\"10\",\"fee\":\"1\"}";

  @Autowired MockMvc mvc;
  @MockitoBean PortfolioHoldingsRepository repository;
  @MockitoBean Clock clock;

  @BeforeEach
  void fixtures() {
    when(clock.instant()).thenReturn(NOW);
    when(repository.lockOwnedAsset(OWNER, PORTFOLIO, ASSET)).thenReturn(true);
    when(repository.findMovement(PORTFOLIO, "registro"))
        .thenReturn(
            Optional.of(
                new PortfolioHoldingsRepository.Movement(
                    PURCHASE,
                    ASSET,
                    "PURCHASE",
                    LocalDate.of(2026, 11, 29),
                    new BigDecimal("2"),
                    new BigDecimal("10"),
                    new BigDecimal("1"),
                    new BigDecimal("21"),
                    NOW)));
  }

  @Test
  void quoteHistoryIsPrivateLimitedAndIncludesReferenceAndReceipt() throws Exception {
    var path = ROOT + "/assets/" + ASSET + "/quotes";
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
    when(repository.ownedAssetExists(OWNER, PORTFOLIO, ASSET)).thenReturn(true);
    when(repository.quotePage(OWNER, PORTFOLIO, ASSET, 0, 20))
        .thenReturn(
            List.of(
                new QuoteView(
                    UUID.randomUUID(),
                    ASSET,
                    new ManualQuote(new BigDecimal("10.12345678"), NOW.minusSeconds(60)),
                    NOW)));
    mvc.perform(get(path).with(authentication(auth())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.quotes[0].unitPrice").value("10.12345678"))
        .andExpect(jsonPath("$.quotes[0].quotedAt").value(NOW.minusSeconds(60).toString()))
        .andExpect(jsonPath("$.quotes[0].receivedAt").value(NOW.toString()))
        .andExpect(jsonPath("$.quotes[0].source").value("MANUAL"))
        .andExpect(jsonPath("$.hasMore").value(false));
    mvc.perform(get(path + "?size=101").with(authentication(auth())))
        .andExpect(status().isBadRequest());
    mvc.perform(get(path + "?page=-1").with(authentication(auth())))
        .andExpect(status().isBadRequest());
  }

  @Test
  void movementHistoryIsPrivateLimitedAndRejectsInvalidPaging() throws Exception {
    var path = ROOT + "/assets/" + ASSET + "/movements";
    mvc.perform(get(path)).andExpect(status().isUnauthorized());
    when(repository.ownedAssetExists(OWNER, PORTFOLIO, ASSET)).thenReturn(true);
    when(repository.movements(PORTFOLIO, ASSET))
        .thenReturn(
            List.of(
                new PortfolioHoldingsRepository.Movement(
                    PURCHASE,
                    ASSET,
                    "PURCHASE",
                    LocalDate.of(2026, 11, 29),
                    new BigDecimal("2"),
                    new BigDecimal("10"),
                    new BigDecimal("1"),
                    new BigDecimal("21.00"),
                    NOW),
                new PortfolioHoldingsRepository.Movement(
                    UUID.randomUUID(),
                    ASSET,
                    "SALE",
                    LocalDate.of(2026, 11, 29),
                    new BigDecimal("1"),
                    new BigDecimal("15"),
                    new BigDecimal("1"),
                    new BigDecimal("15.00"),
                    NOW)));
    mvc.perform(get(path).with(authentication(auth())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.movements[0].type").value("PURCHASE"))
        .andExpect(jsonPath("$.movements[0].grossAmount").value("21.00"))
        .andExpect(
            jsonPath("$.movements[0].realizedResult").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.movements[1].realizedResult").value("3.50"))
        .andExpect(jsonPath("$.hasMore").value(false));
    mvc.perform(get(path + "?size=101").with(authentication(auth())))
        .andExpect(status().isBadRequest());
    mvc.perform(get(path + "?page=-1").with(authentication(auth())))
        .andExpect(status().isBadRequest());
  }

  @Test
  void saleRequiresCsrfAndReturnsSimplifiedResult() throws Exception {
    var sale =
        new PortfolioHoldingsRepository.Movement(
            PURCHASE,
            ASSET,
            "SALE",
            LocalDate.of(2026, 11, 29),
            new BigDecimal("2"),
            new BigDecimal("10"),
            new BigDecimal("1"),
            new BigDecimal("20.00"),
            NOW);
    var purchase =
        new PortfolioHoldingsRepository.Movement(
            UUID.randomUUID(),
            ASSET,
            "PURCHASE",
            LocalDate.of(2026, 11, 28),
            new BigDecimal("5"),
            new BigDecimal("5"),
            new BigDecimal("0"),
            new BigDecimal("25.00"),
            NOW);
    when(repository.insertSale(eq(PORTFOLIO), eq(OWNER), eq("venda"), any())).thenReturn(true);
    when(repository.findMovement(PORTFOLIO, "venda")).thenReturn(Optional.of(sale));
    when(repository.movements(PORTFOLIO, ASSET)).thenReturn(List.of(purchase, sale));
    var path = ROOT + "/assets/" + ASSET + "/sales";
    mvc.perform(
            post(path)
                .with(authentication(auth()))
                .contentType(MediaType.APPLICATION_JSON)
                .content(VALID_PURCHASE)
                .header("Idempotency-Key", "venda"))
        .andExpect(status().isForbidden());
    mvc.perform(
            post(path)
                .with(authentication(auth()))
                .with(csrf())
                .contentType(MediaType.APPLICATION_JSON)
                .content(VALID_PURCHASE)
                .header("Idempotency-Key", "venda"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.grossProceeds").value("20.00"))
        .andExpect(jsonPath("$.simplifiedResult").value("9.00"));
  }

  @Test
  void createsAnAssetWithAClassAndNormalizesOptionalCode() throws Exception {
    when(repository.lockOwnedClass(OWNER, PORTFOLIO, ALLOCATION_CLASS))
        .thenReturn(Optional.of("Classe sintética"));
    mvc.perform(
            asset(
                "{\"name\":\"  Ativo sintético  \",\"code\":\"   \",\"allocationClassId\":\""
                    + ALLOCATION_CLASS
                    + "\"}"))
        .andExpect(status().isCreated())
        .andExpect(jsonPath("$.id").isNotEmpty())
        .andExpect(jsonPath("$.name").value("Ativo sintético"))
        .andExpect(jsonPath("$.code").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.allocationClassId").value(ALLOCATION_CLASS.toString()))
        .andExpect(jsonPath("$.allocationClassName").value("Classe sintética"))
        .andExpect(jsonPath("$.ownerUserId").doesNotExist())
        .andExpect(header().string("Cache-Control", "private, no-store"));
  }

  @Test
  void rejectsAnInvalidAssetWithProblemDetails() throws Exception {
    mvc.perform(asset("{\"name\":\"  \",\"allocationClassId\":\"" + ALLOCATION_CLASS + "\"}"))
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.field").value("name"))
        .andExpect(header().string("Cache-Control", "private, no-store"));
  }

  @Test
  void rejectsMissingOrForeignResourcesWithUniformProblemDetails() throws Exception {
    when(repository.lockOwnedAsset(OWNER, PORTFOLIO, ASSET)).thenReturn(false);
    for (var request :
        List.of(
            get(ROOT + "/positions").with(authentication(auth())),
            buy(VALID_PURCHASE, "registro"),
            asset(
                "{\"name\":\"Ativo sintético\",\"allocationClassId\":\""
                    + ALLOCATION_CLASS
                    + "\"}"))) {
      mvc.perform(request)
          .andExpect(status().isNotFound())
          .andExpect(jsonPath("$.code").value("portfolio-not-found"))
          .andExpect(header().string("Cache-Control", "private, no-store"));
    }
  }

  @ParameterizedTest
  @ValueSource(strings = {"2", "2.00", "true", "null", "[]", "{}"})
  void rejectsNonStringDecimals(String raw) throws Exception {
    mvc.perform(buy(VALID_PURCHASE.replace("\"2\"", raw), "registro"))
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
  }

  @ParameterizedTest
  @ValueSource(strings = {"2e0", "+2", "-2", "2,00", " 2", "2 ", ".2", "2.", "2.00000000000", "０２"})
  void rejectsInvalidPlainDecimals(String value) throws Exception {
    mvc.perform(buy(VALID_PURCHASE.replace("\"2\"", "\"" + value + "\""), "registro"))
        .andExpect(status().isBadRequest())
        .andExpect(jsonPath("$.field").value("quantity"));
  }

  @Test
  void rejectsMissingAndInvalidKeysWithProblemDetails() throws Exception {
    for (String key : java.util.Arrays.asList(null, "  ", "x".repeat(65))) {
      mvc.perform(buy(VALID_PURCHASE, key))
          .andExpect(status().isBadRequest())
          .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
          .andExpect(jsonPath("$.field").value("Idempotency-Key"));
    }
  }

  @Test
  void returnsCreatedThenOkWithTheSameDecimalStrings() throws Exception {
    var stored = storedPurchase();
    when(repository.insertPurchase(eq(PORTFOLIO), eq(OWNER), eq("registro"), any()))
        .thenReturn(true, false);
    when(repository.findPurchase(PORTFOLIO, "registro")).thenReturn(stored);

    var first =
        mvc.perform(buy(VALID_PURCHASE, "  registro  "))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value(PURCHASE.toString()))
            .andExpect(jsonPath("$.assetId").value(ASSET.toString()))
            .andExpect(jsonPath("$.tradeDate").value("2026-11-29"))
            .andExpect(jsonPath("$.quantity").value("2.0000000000"))
            .andExpect(jsonPath("$.unitPrice").value("10.00000000"))
            .andExpect(jsonPath("$.fee").value("1.00"))
            .andExpect(jsonPath("$.grossCost").value("21.00"))
            .andExpect(jsonPath("$.createdAt").value(NOW.toString()))
            .andExpect(jsonPath("$.createdBy").doesNotExist())
            .andExpect(header().string("Cache-Control", "private, no-store"))
            .andReturn()
            .getResponse()
            .getContentAsString();
    mvc.perform(buy(VALID_PURCHASE.replace("\"2\"", "\"2.000\""), "registro"))
        .andExpect(status().isOk())
        .andExpect(content().json(first))
        .andExpect(header().string("Cache-Control", "private, no-store"));
  }

  @Test
  void returnsAControlledConflictWhenTheKeyHasDifferentFacts() throws Exception {
    when(repository.findPurchase(PORTFOLIO, "registro")).thenReturn(storedPurchase());
    mvc.perform(buy(VALID_PURCHASE.replace("\"2\"", "\"3\""), "registro"))
        .andExpect(status().isConflict())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON))
        .andExpect(jsonPath("$.code").value("idempotency-conflict"))
        .andExpect(header().string("Cache-Control", "private, no-store"));
  }

  @Test
  void returnsPositionStringsAndAnExplicitNullAverageForAnEmptyPosition() throws Exception {
    when(repository.movementsForOwnedPortfolio(OWNER, PORTFOLIO))
        .thenReturn(
            List.of(
                new PortfolioHoldingsRepository.Movement(
                    PURCHASE,
                    ASSET,
                    "PURCHASE",
                    LocalDate.of(2026, 11, 29),
                    new BigDecimal("5"),
                    new BigDecimal("16"),
                    new BigDecimal("3"),
                    new BigDecimal("83.00"),
                    NOW)));
    var existing =
        new AssetView(ASSET, "Ativo sintético", "TESTE", ALLOCATION_CLASS, "Classe sintética");
    var empty =
        new AssetView(UUID.randomUUID(), "Vazio", null, ALLOCATION_CLASS, "Classe sintética");
    when(repository.findOwnedPositionRows(OWNER, PORTFOLIO))
        .thenReturn(
            List.of(
                Optional.of(
                    new PositionView(
                        existing,
                        PositionAmounts.from(new BigDecimal("5"), new BigDecimal("83.00")),
                        null)),
                Optional.of(
                    new PositionView(
                        empty, PositionAmounts.from(BigDecimal.ZERO, BigDecimal.ZERO), null))));
    mvc.perform(get(ROOT + "/positions").with(authentication(auth())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.positions[0].assetId").value(ASSET.toString()))
        .andExpect(jsonPath("$.positions[0].name").value("Ativo sintético"))
        .andExpect(jsonPath("$.positions[0].code").value("TESTE"))
        .andExpect(jsonPath("$.positions[0].allocationClassId").value(ALLOCATION_CLASS.toString()))
        .andExpect(jsonPath("$.positions[0].allocationClassName").value("Classe sintética"))
        .andExpect(jsonPath("$.positions[0].quantity").value("5"))
        .andExpect(jsonPath("$.positions[0].totalCost").value("83.00"))
        .andExpect(jsonPath("$.positions[0].averagePrice").value("16.60000000"))
        .andExpect(jsonPath("$.positions[0].latestQuote").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.positions[0].marketValue").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(
            jsonPath("$.positions[0].unrealizedResult").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.positions[1].quantity").value("0"))
        .andExpect(jsonPath("$.positions[1].totalCost").value("0.00"))
        .andExpect(jsonPath("$.positions[1].averagePrice").value(org.hamcrest.Matchers.nullValue()))
        .andExpect(jsonPath("$.positions[1].unrealizedResult").value("0.00"))
        .andExpect(header().string("Cache-Control", "private, no-store"));
    verify(repository).movementsForOwnedPortfolio(OWNER, PORTFOLIO);
    verify(repository, never()).movements(any(), any());
  }

  @Test
  void serializesSignedUnrealizedResultAfterPartialSale() throws Exception {
    when(repository.findOwnedPositionRows(OWNER, PORTFOLIO))
        .thenReturn(
            List.of(
                Optional.of(
                    new PositionView(
                        new AssetView(ASSET, "Ativo", null, ALLOCATION_CLASS, "Classe"),
                        PositionAmounts.from(BigDecimal.ZERO, BigDecimal.ZERO),
                        new QuoteView(
                            UUID.randomUUID(),
                            ASSET,
                            new ManualQuote(new BigDecimal("9"), NOW.minusSeconds(60)),
                            NOW)))));
    when(repository.movementsForOwnedPortfolio(OWNER, PORTFOLIO))
        .thenReturn(
            List.of(
                new PortfolioHoldingsRepository.Movement(
                    PURCHASE,
                    ASSET,
                    "PURCHASE",
                    LocalDate.of(2026, 11, 28),
                    new BigDecimal("2"),
                    new BigDecimal("10"),
                    new BigDecimal("1"),
                    new BigDecimal("21.00"),
                    NOW),
                new PortfolioHoldingsRepository.Movement(
                    UUID.randomUUID(),
                    ASSET,
                    "SALE",
                    LocalDate.of(2026, 11, 29),
                    new BigDecimal("1"),
                    new BigDecimal("12"),
                    new BigDecimal("1"),
                    new BigDecimal("12.00"),
                    NOW)));
    mvc.perform(get(ROOT + "/positions").with(authentication(auth())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.positions[0].totalCost").value("10.50"))
        .andExpect(jsonPath("$.positions[0].marketValue").value("9.00"))
        .andExpect(jsonPath("$.positions[0].unrealizedResult").value("-1.50"));
  }

  @Test
  void manualQuotesRequireCsrf() throws Exception {
    mvc.perform(
            post(ROOT + "/assets/" + ASSET + "/quotes")
                .with(authentication(auth()))
                .contentType(MediaType.APPLICATION_JSON)
                .content("{\"unitPrice\":\"10\",\"quotedAt\":\"2026-11-29T15:00:00-03:00\"}"))
        .andExpect(status().isForbidden());
  }

  @ParameterizedTest
  @ValueSource(
      strings = {
        "{\"unitPrice\":10,\"quotedAt\":\"2026-11-29T15:00:00-03:00\"}",
        "{\"unitPrice\":\"10\",\"quotedAt\":\"2026-11-29T15:00:00\"}",
        "{\"unitPrice\":\"10\",\"quotedAt\":\"2026-11-30T03:00:00Z\"}",
        "{\"unitPrice\":\"0\",\"quotedAt\":\"2026-11-29T15:00:00-03:00\"}",
        "{\"unitPrice\":\"1000000000.00000001\",\"quotedAt\":\"2026-11-29T15:00:00-03:00\"}",
        "{\"unitPrice\":\"0.000000001\",\"quotedAt\":\"2026-11-29T15:00:00-03:00\"}",
        "{\"unitPrice\":\"1e2\",\"quotedAt\":\"2026-11-29T15:00:00-03:00\"}",
        "{\"unitPrice\":\"10\",\"quotedAt\":\"2026-11-29T15:00:00-03:00\",\"source\":\"EXTERNAL\"}"
      })
  void manualQuoteRejectsInvalidInputs(String body) throws Exception {
    mvc.perform(quote(body))
        .andExpect(status().isBadRequest())
        .andExpect(content().contentTypeCompatibleWith(MediaType.APPLICATION_PROBLEM_JSON));
  }

  @Test
  void manualQuoteHidesForeignAsset() throws Exception {
    when(repository.lockOwnedAsset(OWNER, PORTFOLIO, ASSET)).thenReturn(false);
    mvc.perform(quote("{\"unitPrice\":\"10\",\"quotedAt\":\"2026-11-29T15:00:00-03:00\"}"))
        .andExpect(status().isNotFound())
        .andExpect(jsonPath("$.code").value("portfolio-not-found"))
        .andExpect(header().string("Cache-Control", "private, no-store"));
  }

  @Test
  void returnsCreatedThenEquivalentReplayInUtcAndRejectsConflict() throws Exception {
    var reference = Instant.parse("2026-11-29T18:00:00Z");
    var stored =
        new QuoteView(
            PURCHASE, ASSET, new ManualQuote(new BigDecimal("10.00000000"), reference), NOW);
    when(repository.insertQuote(eq(PORTFOLIO), eq(OWNER), eq("cotacao"), any()))
        .thenReturn(true, false, false);
    when(repository.findQuote(PORTFOLIO, "cotacao")).thenReturn(Optional.of(stored));

    var first =
        mvc.perform(quote("{\"unitPrice\":\"10\",\"quotedAt\":\"2026-11-29T15:00:00-03:00\"}"))
            .andExpect(status().isCreated())
            .andExpect(jsonPath("$.id").value(PURCHASE.toString()))
            .andExpect(jsonPath("$.assetId").value(ASSET.toString()))
            .andExpect(jsonPath("$.unitPrice").value("10.00000000"))
            .andExpect(jsonPath("$.quotedAt").value(reference.toString()))
            .andExpect(jsonPath("$.receivedAt").value(NOW.toString()))
            .andExpect(jsonPath("$.source").value("MANUAL"))
            .andExpect(jsonPath("$.currency").value("BRL"))
            .andExpect(jsonPath("$.createdBy").doesNotExist())
            .andExpect(header().string("Cache-Control", "private, no-store"))
            .andReturn()
            .getResponse()
            .getContentAsString();

    mvc.perform(quote("{\"unitPrice\":\"10.00\",\"quotedAt\":\"2026-11-29T18:00Z\"}"))
        .andExpect(status().isOk())
        .andExpect(content().json(first));
    mvc.perform(quote("{\"unitPrice\":\"11\",\"quotedAt\":\"2026-11-29T18:00:00Z\"}"))
        .andExpect(status().isConflict())
        .andExpect(jsonPath("$.code").value("idempotency-conflict"));
  }

  private static MockHttpServletRequestBuilder quote(String body) {
    return post(ROOT + "/assets/" + ASSET + "/quotes")
        .with(authentication(auth()))
        .with(csrf())
        .header("Idempotency-Key", "cotacao")
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private static PurchaseView storedPurchase() {
    return new PurchaseView(
        PURCHASE,
        ASSET,
        LocalDate.of(2026, 11, 29),
        new PurchaseAmounts(
            new BigDecimal("2.0000000000"),
            new BigDecimal("10.00000000"),
            new BigDecimal("1.00"),
            new BigDecimal("21.00")),
        NOW);
  }

  private static MockHttpServletRequestBuilder buy(String body, String key) {
    var builder =
        post(PURCHASE_PATH)
            .with(authentication(auth()))
            .with(csrf())
            .contentType(MediaType.APPLICATION_JSON)
            .content(body);
    return key == null ? builder : builder.header("Idempotency-Key", key);
  }

  private static MockHttpServletRequestBuilder asset(String body) {
    return post(ROOT + "/assets")
        .with(authentication(auth()))
        .with(csrf())
        .contentType(MediaType.APPLICATION_JSON)
        .content(body);
  }

  private static UsernamePasswordAuthenticationToken auth() {
    return UsernamePasswordAuthenticationToken.authenticated(
        new SessionPrincipal(OWNER, "Usuário fictício", NOW, SessionPrincipal.Origin.LOCAL),
        null,
        List.of(new SimpleGrantedAuthority("ROLE_USER")));
  }
}
