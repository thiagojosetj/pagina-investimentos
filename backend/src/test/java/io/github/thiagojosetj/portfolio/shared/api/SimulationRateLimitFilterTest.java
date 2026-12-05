package io.github.thiagojosetj.portfolio.shared.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import jakarta.servlet.ServletInputStream;
import java.util.ArrayList;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

class SimulationRateLimitFilterTest {
  private static final String PATH = "/api/v1/allocation-simulations/contributions";
  private final AtomicLong now = new AtomicLong();

  @Test
  void limitsOnlyTheExactPostWithinASlidingMinute() throws Exception {
    var filter = filter(2, "remote", 10);
    assertThat(exchange(filter, "198.51.100.1", "POST", PATH).getStatus()).isEqualTo(200);
    now.set(30_000_000_000L);
    assertThat(exchange(filter, "198.51.100.1", "POST", PATH).getStatus()).isEqualTo(200);
    var limited = exchange(filter, "198.51.100.1", "POST", PATH);
    assertThat(limited.getStatus()).isEqualTo(429);
    assertThat(limited.getHeader("Retry-After")).isEqualTo("30");
    assertThat(limited.getContentType()).startsWith("application/problem+json");
    assertThat(limited.getContentAsString()).contains("Aguarde e tente novamente");
    assertThat(exchange(filter, "198.51.100.2", "POST", PATH).getStatus()).isEqualTo(200);
    assertThat(exchange(filter, "198.51.100.1", "GET", PATH).getStatus()).isEqualTo(200);
    assertThat(exchange(filter, "198.51.100.1", "POST", PATH + "/extra").getStatus())
        .isEqualTo(200);
    assertThat(exchange(filter, "198.51.100.1", "POST", "/api/v1/portfolios").getStatus())
        .isEqualTo(200);
    now.set(60_000_000_000L);
    assertThat(exchange(filter, "198.51.100.1", "POST", PATH).getStatus()).isEqualTo(200);
    assertThat(exchange(filter, "198.51.100.1", "POST", PATH).getHeader("Retry-After"))
        .isEqualTo("30");
  }

  @Test
  void ignoresSpoofedForwardedHeadersUnlessCloudflareModeIsExplicit() throws Exception {
    var remote = filter(1, "remote", 10);
    assertThat(exchangeWithHeaders(remote, "10.0.0.1", "203.0.113.1", "198.51.100.1").getStatus())
        .isEqualTo(200);
    assertThat(exchangeWithHeaders(remote, "10.0.0.1", "203.0.113.2", "198.51.100.2").getStatus())
        .isEqualTo(429);

    var cloudflare = filter(1, "cloudflare", 10);
    assertThat(
            exchangeWithHeaders(cloudflare, "10.0.0.1", "203.0.113.1", "198.51.100.1").getStatus())
        .isEqualTo(200);
    assertThat(
            exchangeWithHeaders(cloudflare, "10.0.0.1", "203.0.113.2", "198.51.100.2").getStatus())
        .isEqualTo(200);
    assertThat(
            exchangeWithHeaders(cloudflare, "10.0.0.1", "203.0.113.3", "198.51.100.1").getStatus())
        .isEqualTo(429);
    assertThat(
            exchangeWithHeaders(cloudflare, "10.0.0.1", "203.0.113.4", "spoofed.example")
                .getStatus())
        .isEqualTo(200);
    assertThat(exchangeWithHeaders(cloudflare, "10.0.0.1", "ignored", "").getStatus())
        .isEqualTo(429);
  }

  @Test
  void boundsTrackedClientsWithoutEvictingActiveLimits() throws Exception {
    var filter = filter(1, "remote", 2);
    assertThat(exchange(filter, "198.51.100.1", "POST", PATH).getStatus()).isEqualTo(200);
    now.set(10_000_000_000L);
    assertThat(exchange(filter, "198.51.100.2", "POST", PATH).getStatus()).isEqualTo(200);
    var saturated = exchange(filter, "198.51.100.3", "POST", PATH);
    assertThat(saturated.getStatus()).isEqualTo(429);
    assertThat(saturated.getHeader("Retry-After")).isEqualTo("50");
    now.set(60_000_000_000L);
    assertThat(exchange(filter, "198.51.100.3", "POST", PATH).getStatus()).isEqualTo(200);
  }

  @Test
  void rejectedRequestDoesNotMoveAnExpiredClientBehindAnActiveOne() throws Exception {
    var filter = filter(1, "remote", 2);
    assertThat(exchange(filter, "A", "POST", PATH).getStatus()).isEqualTo(200);
    now.set(58_000_000_000L);
    assertThat(exchange(filter, "B", "POST", PATH).getStatus()).isEqualTo(200);
    now.set(59_000_000_000L);
    assertThat(exchange(filter, "A", "POST", PATH).getStatus()).isEqualTo(429);
    now.set(61_000_000_000L);
    assertThat(exchange(filter, "C", "POST", PATH).getStatus()).isEqualTo(200);
  }

  @Test
  void concurrentRequestsCannotExceedTheAllowance() throws Exception {
    var filter = filter(60, "remote", 10);
    try (var workers = Executors.newFixedThreadPool(8)) {
      var requests = new ArrayList<Future<Integer>>();
      for (int index = 0; index < 100; index++) {
        requests.add(
            workers.submit(() -> exchange(filter, "198.51.100.1", "POST", PATH).getStatus()));
      }
      int allowed = 0;
      int rejected = 0;
      for (var request : requests) {
        if (request.get() == 200) allowed++;
        else rejected++;
      }
      assertThat(allowed).isEqualTo(60);
      assertThat(rejected).isEqualTo(40);
    }
  }

  @Test
  void rejectionKeepsSecurityHeadersAndDoesNotReadTheBody() throws Exception {
    var limiter = filter(1, "remote", 10);
    var security = new SecurityHeadersFilter();
    var first = request("198.51.100.1", "POST", PATH);
    security.doFilter(
        first,
        new MockHttpServletResponse(),
        (incoming, outgoing) ->
            limiter.doFilter(incoming, outgoing, (ignoredRequest, ignoredResponse) -> {}));
    var denied =
        new MockHttpServletRequest("POST", PATH) {
          @Override
          public ServletInputStream getInputStream() {
            throw new AssertionError("rate limit must reject before reading the body");
          }
        };
    denied.setRemoteAddr("198.51.100.1");
    var response = new MockHttpServletResponse();
    security.doFilter(
        denied,
        response,
        (incoming, outgoing) ->
            limiter.doFilter(incoming, outgoing, (ignoredRequest, ignoredResponse) -> {}));
    assertThat(response.getStatus()).isEqualTo(429);
    assertThat(response.getHeader("X-Content-Type-Options")).isEqualTo("nosniff");
    assertThat(response.getHeader("Content-Security-Policy"))
        .isEqualTo(SecurityHeadersFilter.CONTENT_SECURITY_POLICY);
  }

  @Test
  void rejectsInvalidConfiguration() {
    assertThatThrownBy(() -> filter(0, "remote", 10)).isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> filter(121, "remote", 10))
        .isInstanceOf(IllegalArgumentException.class);
    assertThatThrownBy(() -> filter(60, "forwarded", 10))
        .isInstanceOf(IllegalArgumentException.class);
  }

  private SimulationRateLimitFilter filter(int allowance, String source, int maxClients) {
    return new SimulationRateLimitFilter(allowance, source, now::get, maxClients);
  }

  private static MockHttpServletResponse exchange(
      SimulationRateLimitFilter filter, String remote, String method, String path)
      throws Exception {
    var response = new MockHttpServletResponse();
    filter.doFilter(request(remote, method, path), response, (incoming, outgoing) -> {});
    return response;
  }

  private static MockHttpServletResponse exchangeWithHeaders(
      SimulationRateLimitFilter filter, String remote, String forwarded, String cloudflare)
      throws Exception {
    var request = request(remote, "POST", PATH);
    request.addHeader("X-Forwarded-For", forwarded);
    request.addHeader("CF-Connecting-IP", cloudflare);
    var response = new MockHttpServletResponse();
    filter.doFilter(request, response, (incoming, outgoing) -> {});
    return response;
  }

  private static MockHttpServletRequest request(String remote, String method, String path) {
    var request = new MockHttpServletRequest(method, path);
    request.setRemoteAddr(remote);
    request.setServletPath(path);
    return request;
  }
}
