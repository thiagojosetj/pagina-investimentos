package io.github.thiagojosetj.portfolio.holdings.persistence;

import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.AssetView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PositionView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PurchaseView;
import io.github.thiagojosetj.portfolio.holdings.domain.PositionAmounts;
import io.github.thiagojosetj.portfolio.holdings.domain.PurchaseAmounts;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

@Repository
@Profile("!simulator & !demo")
public class PortfolioHoldingsRepository {
  private final JdbcClient jdbc;

  public PortfolioHoldingsRepository(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  public Optional<String> lockOwnedClass(UUID owner, UUID portfolio, UUID allocationClass) {
    // Wait for concurrent class deletion and only proceed if the class still exists.
    return jdbc.sql(
            """
        SELECT c.name
        FROM allocation_class c JOIN portfolio p ON p.id = c.portfolio_id
        WHERE p.owner_user_id = :owner AND p.id = :portfolio AND c.id = :class
        FOR KEY SHARE OF c
        """)
        .param("owner", owner)
        .param("portfolio", portfolio)
        .param("class", allocationClass)
        .query(String.class)
        .optional();
  }

  public void insertAsset(UUID portfolio, AssetView asset) {
    jdbc.sql(
            """
        INSERT INTO portfolio_asset (id, portfolio_id, allocation_class_id, name, code)
        VALUES (:id, :portfolio, :class, :name, :code)
        """)
        .param("id", asset.id())
        .param("portfolio", portfolio)
        .param("class", asset.allocationClassId())
        .param("name", asset.name())
        .param("code", asset.code(), Types.VARCHAR)
        .update();
  }

  public boolean lockOwnedAsset(UUID owner, UUID portfolio, UUID asset) {
    return jdbc.sql(
            """
        SELECT a.id
        FROM portfolio_asset a JOIN portfolio p ON p.id = a.portfolio_id
        WHERE p.owner_user_id = :owner AND p.id = :portfolio AND a.id = :asset
        FOR KEY SHARE OF a
        """)
        .param("owner", owner)
        .param("portfolio", portfolio)
        .param("asset", asset)
        .query(UUID.class)
        .optional()
        .isPresent();
  }

  public boolean insertPurchase(UUID portfolio, UUID author, String key, PurchaseView purchase) {
    var amounts = purchase.amounts();
    return jdbc.sql(
                """
        INSERT INTO portfolio_purchase (id, portfolio_id, asset_id, trade_date, quantity, unit_price,
                                        fee, gross_cost, idempotency_key, created_by, created_at)
        VALUES (:id, :portfolio, :asset, :day, :quantity, :price, :fee, :gross, :key, :author, :now)
        ON CONFLICT (portfolio_id, idempotency_key) DO NOTHING
        """)
            .param("id", purchase.id())
            .param("portfolio", portfolio)
            .param("asset", purchase.assetId())
            .param("day", purchase.tradeDate())
            .param("quantity", amounts.quantity())
            .param("price", amounts.unitPrice())
            .param("fee", amounts.fee())
            .param("gross", amounts.grossCost())
            .param("key", key)
            .param("author", author)
            .param("now", purchase.createdAt().atOffset(ZoneOffset.UTC))
            .update()
        == 1;
  }

  public PurchaseView findPurchase(UUID portfolio, String key) {
    return jdbc.sql(
            """
        SELECT id, asset_id, trade_date, quantity, unit_price, fee, gross_cost, created_at
        FROM portfolio_purchase
        WHERE portfolio_id = :portfolio AND idempotency_key = :key
        """)
        .param("portfolio", portfolio)
        .param("key", key)
        .query(
            (row, index) ->
                new PurchaseView(
                    row.getObject("id", UUID.class),
                    row.getObject("asset_id", UUID.class),
                    row.getObject("trade_date", LocalDate.class),
                    new PurchaseAmounts(
                        row.getBigDecimal("quantity"),
                        row.getBigDecimal("unit_price"),
                        row.getBigDecimal("fee"),
                        row.getBigDecimal("gross_cost")),
                    row.getObject("created_at", OffsetDateTime.class).toInstant()))
        .single();
  }

  public List<Optional<PositionView>> findOwnedPositionRows(UUID owner, UUID portfolio) {
    // Keep the portfolio row on an empty asset list and use unrestricted NUMERIC sums.
    return jdbc.sql(
            """
        SELECT a.id AS asset_id, a.name, a.code, a.allocation_class_id, c.name AS class_name,
               coalesce(sum(pu.quantity), 0) AS quantity, coalesce(sum(pu.gross_cost), 0) AS total_cost
        FROM portfolio p
        LEFT JOIN portfolio_asset a ON a.portfolio_id = p.id
        LEFT JOIN allocation_class c ON c.portfolio_id = p.id AND c.id = a.allocation_class_id
        LEFT JOIN portfolio_purchase pu ON pu.portfolio_id = p.id AND pu.asset_id = a.id
        WHERE p.owner_user_id = :owner AND p.id = :portfolio
        GROUP BY a.id, c.name
        ORDER BY a.name, a.id
        """)
        .param("owner", owner)
        .param("portfolio", portfolio)
        .query((row, index) -> position(row))
        .list();
  }

  private static Optional<PositionView> position(ResultSet row) throws SQLException {
    UUID assetId = row.getObject("asset_id", UUID.class);
    if (assetId == null) {
      return Optional.empty();
    }
    var asset =
        new AssetView(
            assetId,
            row.getString("name"),
            row.getString("code"),
            row.getObject("allocation_class_id", UUID.class),
            row.getString("class_name"));
    return Optional.of(
        new PositionView(
            asset,
            PositionAmounts.from(row.getBigDecimal("quantity"), row.getBigDecimal("total_cost"))));
  }
}
