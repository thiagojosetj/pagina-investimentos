package io.github.thiagojosetj.portfolio.management.persistence;

import java.sql.SQLException;
import org.hibernate.exception.ConstraintViolationException;
import org.postgresql.util.PSQLException;

public final class PortfolioConstraints {
  private PortfolioConstraints() {}

  public static boolean causedByConstraint(Throwable failure, String constraintName) {
    for (Throwable cause = failure; cause != null; cause = cause.getCause()) {
      if (cause instanceof ConstraintViolationException violation
          && constraintName.equals(violation.getConstraintName())) {
        return true;
      }
      if (cause instanceof SQLException sql && namesPostgresConstraint(sql, constraintName)) {
        return true;
      }
    }
    return false;
  }

  private static boolean namesPostgresConstraint(SQLException sql, String constraintName) {
    // JDBC iteration includes each next exception and its causes.
    for (Throwable detail : sql) {
      if (detail instanceof PSQLException postgres) {
        var error = postgres.getServerErrorMessage();
        if (error != null && constraintName.equals(error.getConstraint())) {
          return true;
        }
      }
    }
    return false;
  }
}
