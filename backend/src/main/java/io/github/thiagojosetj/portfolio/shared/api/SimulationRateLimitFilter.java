package io.github.thiagojosetj.portfolio.shared.api;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.Inet6Address;
import java.net.InetAddress;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayDeque;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.LongSupplier;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/** Limits the stateless public calculation before the request body is read. */
@Component
@Order(Ordered.HIGHEST_PRECEDENCE + 5)
public class SimulationRateLimitFilter extends OncePerRequestFilter {
  private static final String PATH = "/api/v1/allocation-simulations/contributions";
  private static final long WINDOW_NANOS = 60_000_000_000L;
  private static final int MAX_TRACKED_CLIENTS = 4096;
  private static final String PROBLEM_BODY =
      """
      {"type":"urn:problem:too-many-requests",\
      "title":"Muitas simulações",\
      "status":429,\
      "detail":"Limite de simulações atingido. Aguarde e tente novamente."}""";

  private final int maxRequestsPerMinute;
  private final boolean trustCloudflareClientIp;
  private final LongSupplier ticker;
  private final int maxTrackedClients;
  // In insertion order, the client with the oldest last accepted request comes first.
  private final Map<String, ArrayDeque<Long>> requestsByClient = new LinkedHashMap<>();

  @Autowired
  SimulationRateLimitFilter(
      @Value("${portfolio.api.max-requests-per-minute:60}") int maxRequestsPerMinute,
      @Value("${portfolio.api.client-ip-source:remote}") String clientIpSource) {
    this(maxRequestsPerMinute, clientIpSource, System::nanoTime, MAX_TRACKED_CLIENTS);
  }

  SimulationRateLimitFilter(
      int maxRequestsPerMinute, String clientIpSource, LongSupplier ticker, int maxTrackedClients) {
    if (maxRequestsPerMinute < 1 || maxRequestsPerMinute > 120) {
      throw new IllegalArgumentException("portfolio.api.max-requests-per-minute must be 1..120");
    }
    if (!"remote".equals(clientIpSource) && !"cloudflare".equals(clientIpSource)) {
      throw new IllegalArgumentException(
          "portfolio.api.client-ip-source must be remote or cloudflare");
    }
    if (maxTrackedClients < 1) {
      throw new IllegalArgumentException("maxTrackedClients must be positive");
    }
    this.maxRequestsPerMinute = maxRequestsPerMinute;
    this.trustCloudflareClientIp = "cloudflare".equals(clientIpSource);
    this.ticker = ticker;
    this.maxTrackedClients = maxTrackedClients;
  }

  @Override
  protected boolean shouldNotFilter(HttpServletRequest request) {
    return !"POST".equals(request.getMethod())
        || !(request.getContextPath() + PATH).equals(request.getRequestURI());
  }

  @Override
  protected void doFilterInternal(
      HttpServletRequest request, HttpServletResponse response, FilterChain filterChain)
      throws ServletException, IOException {
    long retryAfter = reserve(clientKey(request), ticker.getAsLong());
    if (retryAfter != 0) {
      response.setStatus(HttpStatus.TOO_MANY_REQUESTS.value());
      response.setContentType(MediaType.APPLICATION_PROBLEM_JSON_VALUE);
      response.setCharacterEncoding(StandardCharsets.UTF_8.name());
      response.setHeader("Retry-After", Long.toString(retryAfter));
      response.setHeader("Cache-Control", "no-store");
      response.getWriter().write(PROBLEM_BODY);
      return;
    }
    filterChain.doFilter(request, response);
  }

  private synchronized long reserve(String key, long now) {
    long cutoff = now - WINDOW_NANOS;
    // The map is ordered by most recent use, so expired clients form a prefix.
    var iterator = requestsByClient.entrySet().iterator();
    while (iterator.hasNext()) {
      var entry = iterator.next();
      if (entry.getValue().peekLast() > cutoff) break;
      iterator.remove();
    }

    var requests = requestsByClient.get(key);
    if (requests == null) {
      if (requestsByClient.size() >= maxTrackedClients) {
        long oldest = requestsByClient.values().iterator().next().peekLast();
        return secondsUntil(oldest + WINDOW_NANOS - now);
      }
      requests = new ArrayDeque<>();
    }
    while (!requests.isEmpty() && requests.peekFirst() <= cutoff) {
      requests.removeFirst();
    }
    if (requests.size() >= maxRequestsPerMinute) {
      return secondsUntil(requests.peekFirst() + WINDOW_NANOS - now);
    }
    requests.addLast(now);
    requestsByClient.remove(key);
    requestsByClient.put(key, requests);
    return 0;
  }

  private static long secondsUntil(long remainingNanos) {
    return Math.max(1, (remainingNanos + 999_999_999L) / 1_000_000_000L);
  }

  private String clientKey(HttpServletRequest request) {
    if (trustCloudflareClientIp) {
      String clientIp = literalIp(request.getHeader("CF-Connecting-IP"));
      if (clientIp != null) return "cf:" + clientIp;
    }
    return "remote:" + request.getRemoteAddr();
  }

  private static String literalIp(String raw) {
    if (raw == null || raw.isEmpty() || raw.length() > 45) return null;
    if (raw.matches("[0-9.]+")) {
      String[] octets = raw.split("\\.", -1);
      if (octets.length != 4) return null;
      for (String octet : octets) {
        if (octet.isEmpty() || octet.length() > 3) return null;
        try {
          if (Integer.parseInt(octet) > 255) return null;
        } catch (NumberFormatException exception) {
          return null;
        }
      }
      return String.join(
          ".",
          java.util.Arrays.stream(octets)
              .map(value -> Integer.toString(Integer.parseInt(value)))
              .toList());
    }
    if (!raw.contains(":") || !raw.matches("[0-9a-fA-F:.]+")) return null;
    try {
      InetAddress address = InetAddress.getByName(raw);
      return address instanceof Inet6Address ? address.getHostAddress() : null;
    } catch (UnknownHostException exception) {
      return null;
    }
  }
}
