package io.github.thiagojosetj.portfolio.shared.api;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.header;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.webmvc.test.autoconfigure.AutoConfigureMockMvc;
import org.springframework.http.MediaType;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.web.servlet.MockMvc;

@SpringBootTest(properties = "portfolio.api.max-requests-per-minute=2")
@AutoConfigureMockMvc
@ActiveProfiles("demo")
class SimulationRateLimitMvcTest {
  private static final String PATH = "/api/v1/allocation-simulations/contributions";
  private static final String REQUEST =
      """
      {"currency":"BRL","contribution":"1.00","allocations":[
      {"classId":"stocks","name":"Ações","currentAmount":"0.00","targetPercentage":"100"}]}
      """;

  @Autowired MockMvc mockMvc;

  @Test
  void limitsRealPublicPostsAndKeepsTheRestOfTheApplicationAvailable() throws Exception {
    for (int index = 0; index < 2; index++) {
      mockMvc
          .perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content(REQUEST))
          .andExpect(status().isOk())
          .andExpect(jsonPath("$.currentTotal").value("0.00"));
    }
    mockMvc
        .perform(post(PATH).contentType(MediaType.APPLICATION_JSON).content(REQUEST))
        .andExpect(status().isTooManyRequests())
        .andExpect(header().string("Retry-After", "60"))
        .andExpect(header().string("X-Content-Type-Options", "nosniff"))
        .andExpect(header().exists("Content-Security-Policy"))
        .andExpect(jsonPath("$.status").value(429));
    mockMvc.perform(get("/actuator/health")).andExpect(status().isOk());
  }
}
