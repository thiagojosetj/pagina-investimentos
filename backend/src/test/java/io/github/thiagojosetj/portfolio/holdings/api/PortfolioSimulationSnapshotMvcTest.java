package io.github.thiagojosetj.portfolio.holdings.api;

import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.authentication;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import io.github.thiagojosetj.portfolio.holdings.application.PortfolioSimulationSnapshotService;
import io.github.thiagojosetj.portfolio.holdings.application.PortfolioSimulationSnapshotService.ClassValue;
import io.github.thiagojosetj.portfolio.holdings.application.PortfolioSimulationSnapshotService.PositionValue;
import io.github.thiagojosetj.portfolio.holdings.application.PortfolioSimulationSnapshotService.Snapshot;
import io.github.thiagojosetj.portfolio.identity.security.SessionPrincipal;
import io.github.thiagojosetj.portfolio.identity.security.WalletMode;
import io.github.thiagojosetj.portfolio.identity.security.WalletSecurityConfiguration;
import io.github.thiagojosetj.portfolio.management.application.PortfolioNotFoundException;
import java.math.BigDecimal;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.webmvc.test.autoconfigure.WebMvcTest;
import org.springframework.context.annotation.Import;
import org.springframework.security.authentication.UsernamePasswordAuthenticationToken;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.test.web.servlet.MockMvc;

@WebMvcTest(PortfolioSimulationSnapshotController.class)
@Import({WalletSecurityConfiguration.class, WalletMode.class})
@ActiveProfiles("local-wallet")
class PortfolioSimulationSnapshotMvcTest {
  private static final UUID OWNER = UUID.randomUUID();
  private static final UUID PORTFOLIO = UUID.randomUUID();
  private static final UUID CLASS = UUID.randomUUID();
  private static final Instant NOW = Instant.parse("2026-12-01T12:00:00Z");
  private static final String PATH = "/api/v1/portfolios/" + PORTFOLIO + "/simulation-snapshot";

  @Autowired MockMvc mvc;
  @MockitoBean PortfolioSimulationSnapshotService service;
  @MockitoBean Clock clock;

  @BeforeEach
  void currentTime() {
    when(clock.instant()).thenReturn(NOW);
  }

  @Test
  void requiresSession() throws Exception {
    mvc.perform(get(PATH)).andExpect(status().isUnauthorized());
  }

  @Test
  void returnsOwnedSnapshotAndMoneyAsStrings() throws Exception {
    when(service.read(OWNER, PORTFOLIO))
        .thenReturn(
            new Snapshot(
                PORTFOLIO,
                "Carteira fictícia",
                3,
                NOW,
                new BigDecimal("0.02"),
                new BigDecimal("-0.98"),
                List.of(
                    new ClassValue(
                        CLASS,
                        "Ações",
                        0,
                        "100.0000",
                        new BigDecimal("0.02"),
                        new BigDecimal("-0.98"),
                        new BigDecimal("100.0000"),
                        new BigDecimal("0.0000"),
                        true,
                        List.of(
                            new PositionValue(
                                UUID.randomUUID(),
                                "Ativo A",
                                null,
                                "1.0000000000",
                                new BigDecimal("0.02"),
                                new BigDecimal("-0.98"),
                                false,
                                NOW,
                                "MANUAL"))))));

    mvc.perform(get(PATH).with(authentication(auth())))
        .andExpect(status().isOk())
        .andExpect(jsonPath("$.currency").value("BRL"))
        .andExpect(jsonPath("$.totalAmount").value("0.02"))
        .andExpect(jsonPath("$.totalUnrealizedResult").value("-0.98"))
        .andExpect(jsonPath("$.classes[0].currentAmount").value("0.02"))
        .andExpect(jsonPath("$.classes[0].unrealizedResult").value("-0.98"))
        .andExpect(jsonPath("$.classes[0].positions[0].unrealizedResult").value("-0.98"))
        .andExpect(jsonPath("$.classes[0].currentPercentage").value("100.0000"))
        .andExpect(jsonPath("$.classes[0].deviationPercentagePoints").value("0.0000"))
        .andExpect(jsonPath("$.classes[0].targetPercentage").value("100.0000"));
    verify(service).read(OWNER, PORTFOLIO);
  }

  @Test
  void hidesForeignPortfolio() throws Exception {
    when(service.read(OWNER, PORTFOLIO)).thenThrow(new PortfolioNotFoundException());
    mvc.perform(get(PATH).with(authentication(auth()))).andExpect(status().isNotFound());
  }

  private static UsernamePasswordAuthenticationToken auth() {
    return UsernamePasswordAuthenticationToken.authenticated(
        new SessionPrincipal(OWNER, "Usuário fictício", NOW, SessionPrincipal.Origin.LOCAL),
        null,
        List.of(new SimpleGrantedAuthority("ROLE_USER")));
  }
}
