package io.github.thiagojosetj.portfolio.holdings.api;

import io.github.thiagojosetj.portfolio.holdings.application.IdempotencyConflictException;
import io.github.thiagojosetj.portfolio.holdings.domain.HoldingsValidationException;
import java.net.URI;
import org.springframework.http.HttpStatus;
import org.springframework.http.ProblemDetail;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

@RestControllerAdvice(assignableTypes = PortfolioHoldingsController.class)
public class HoldingsExceptionHandler {
  @ExceptionHandler(HoldingsValidationException.class)
  ProblemDetail invalid(HoldingsValidationException exception) {
    var problem = ProblemDetail.forStatusAndDetail(HttpStatus.BAD_REQUEST, exception.getMessage());
    problem.setType(URI.create("urn:problem:invalid-holdings-request"));
    problem.setTitle("Requisição inválida");
    problem.setProperty("code", "invalid-holdings-request");
    problem.setProperty("field", exception.field());
    return problem;
  }

  @ExceptionHandler(IdempotencyConflictException.class)
  ProblemDetail replayConflict() {
    var problem =
        ProblemDetail.forStatusAndDetail(
            HttpStatus.CONFLICT,
            "A chave de idempotência já foi usada para registrar outra movimentação.");
    problem.setType(URI.create("urn:problem:idempotency-conflict"));
    problem.setTitle("Chave de idempotência em uso");
    problem.setProperty("code", "idempotency-conflict");
    return problem;
  }
}
