package io.github.thiagojosetj.portfolio.holdings.persistence;

import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.AssetView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PositionView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.PurchaseView;
import io.github.thiagojosetj.portfolio.holdings.application.HoldingsViews.QuoteView;
import io.github.thiagojosetj.portfolio.holdings.domain.ManualQuote;
import io.github.thiagojosetj.portfolio.holdings.domain.PositionAmounts;
import io.github.thiagojosetj.portfolio.holdings.domain.PurchaseAmounts;
import java.math.BigDecimal;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Types;
import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.time.temporal.ChronoUnit;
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
        FOR UPDATE OF a
        """)
        .param("owner", owner)
        .param("portfolio", portfolio)
        .param("asset", asset)
        .query(UUID.class)
        .optional()
        .isPresent();
  }

  public record Movement(
      UUID id,
      UUID assetId,
      String type,
      LocalDate date,
      BigDecimal quantity,
      BigDecimal price,
      BigDecimal fee,
      BigDecimal amount,
      java.time.Instant createdAt) {}

  public Optional<Movement> findMovement(UUID portfolio, String key) {
    return jdbc.sql(
            """
        SELECT id, asset_id, movement_type, trade_date, quantity, unit_price, fee, gross_cost, created_at
        FROM portfolio_movement WHERE portfolio_id = :portfolio AND idempotency_key = :key
        """)
        .param("portfolio", portfolio)
        .param("key", key)
        .query((row, index) -> movement(row))
        .optional();
  }

  private static Movement movement(ResultSet row) throws SQLException {
    return new Movement(
        row.getObject("id", UUID.class),
        row.getObject("asset_id", UUID.class),
        row.getString("movement_type"),
        row.getObject("trade_date", LocalDate.class),
        row.getBigDecimal("quantity"),
        row.getBigDecimal("unit_price"),
        row.getBigDecimal("fee"),
        row.getBigDecimal("gross_cost"),
        row.getObject("created_at", OffsetDateTime.class).toInstant());
  }

  public List<Movement> movements(UUID portfolio, UUID asset) {
    return jdbc.sql(
            """
        SELECT id, asset_id, movement_type, trade_date, quantity, unit_price, fee, gross_cost, created_at
        FROM portfolio_movement WHERE portfolio_id = :portfolio AND asset_id = :asset
        ORDER BY trade_date, created_at, movement_order
        """)
        .param("portfolio", portfolio)
        .param("asset", asset)
        .query((row, index) -> movement(row))
        .list();
  }

  public boolean ownedAssetExists(UUID owner, UUID portfolio, UUID asset) {
    return jdbc.sql(
            """
        SELECT a.id FROM portfolio_asset a
        JOIN portfolio p ON p.id = a.portfolio_id
        WHERE p.owner_user_id = :owner AND p.id = :portfolio AND a.id = :asset
        """)
        .param("owner", owner)
        .param("portfolio", portfolio)
        .param("asset", asset)
        .query(UUID.class)
        .optional()
        .isPresent();
  }

  public List<Movement> movementPage(UUID owner, UUID portfolio, UUID asset, int page, int size) {
    return jdbc.sql(
            """
        SELECT m.id, m.asset_id, m.movement_type, m.trade_date, m.quantity, m.unit_price,
               m.fee, m.gross_cost, m.created_at
        FROM portfolio_movement m
        JOIN portfolio p ON p.id = m.portfolio_id
        WHERE p.owner_user_id = :owner AND p.id = :portfolio AND m.asset_id = :asset
        ORDER BY m.trade_date, m.created_at, m.movement_order
        LIMIT :limit OFFSET :offset
        """)
        .param("owner", owner)
        .param("portfolio", portfolio)
        .param("asset", asset)
        .param("limit", size + 1)
        .param("offset", page * size)
        .query((row, index) -> movement(row))
        .list();
  }

  public List<Movement> movementsForOwnedPortfolio(UUID owner, UUID portfolio) {
    return jdbc.sql(
            """
        SELECT m.id, m.asset_id, m.movement_type, m.trade_date, m.quantity, m.unit_price,
               m.fee, m.gross_cost, m.created_at
        FROM portfolio_movement m
        JOIN portfolio p ON p.id = m.portfolio_id
        WHERE p.owner_user_id = :owner AND p.id = :portfolio
        ORDER BY m.asset_id, m.trade_date, m.created_at, m.movement_order
        """)
        .param("owner", owner)
        .param("portfolio", portfolio)
        .query((row, index) -> movement(row))
        .list();
  }

  public boolean insertSale(UUID portfolio, UUID author, String key, Movement sale) {
    return jdbc.sql(
                """
        INSERT INTO portfolio_movement (id, portfolio_id, asset_id, trade_date, quantity, unit_price,
          fee, gross_cost, idempotency_key, created_by, created_at, movement_type)
        VALUES (:id, :portfolio, :asset, :date, :quantity, :price, :fee, :amount, :key, :author, :created, 'SALE')
        ON CONFLICT (portfolio_id, idempotency_key) DO NOTHING
        """)
            .param("id", sale.id())
            .param("portfolio", portfolio)
            .param("asset", sale.assetId())
            .param("date", sale.date())
            .param("quantity", sale.quantity())
            .param("price", sale.price())
            .param("fee", sale.fee())
            .param("amount", sale.amount())
            .param("key", key)
            .param("author", author)
            .param("created", sale.createdAt().atOffset(ZoneOffset.UTC))
            .update()
        == 1;
  }

  public boolean insertPurchase(UUID portfolio, UUID author, String key, PurchaseView purchase) {
    var amounts = purchase.amounts();
    return jdbc.sql(
                """
        INSERT INTO portfolio_movement (id, portfolio_id, asset_id, trade_date, quantity, unit_price,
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

  public boolean insertQuote(UUID portfolio, UUID author, String key, QuoteView quote) {
    var facts = quote.facts();
    return jdbc.sql(
                """
        INSERT INTO portfolio_quote (
            id, portfolio_id, asset_id, unit_price, quoted_at, quoted_at_nanos,
            received_at, received_at_nanos, idempotency_key, created_by
        ) VALUES (:id, :portfolio, :asset, :price, :quoted, :nanos, :received, :receivedNanos, :key, :author)
        ON CONFLICT (portfolio_id, idempotency_key) DO NOTHING
        """)
            .param("id", quote.id())
            .param("portfolio", portfolio)
            .param("asset", quote.assetId())
            .param("price", facts.unitPrice())
            .param(
                "quoted", facts.quotedAt().truncatedTo(ChronoUnit.MICROS).atOffset(ZoneOffset.UTC))
            .param("nanos", facts.quotedAt().getNano() % 1000)
            .param(
                "received",
                quote.receivedAt().truncatedTo(ChronoUnit.MICROS).atOffset(ZoneOffset.UTC))
            .param("receivedNanos", quote.receivedAt().getNano() % 1000)
            .param("key", key)
            .param("author", author)
            .update()
        == 1;
  }

  public Optional<QuoteView> findQuote(UUID portfolio, String key) {
    return jdbc.sql(
            """
        SELECT id AS quote_id, asset_id, unit_price, quoted_at, quoted_at_nanos, received_at, received_at_nanos
        FROM portfolio_quote WHERE portfolio_id = :portfolio AND idempotency_key = :key
        """)
        .param("portfolio", portfolio)
        .param("key", key)
        .query((row, index) -> quote(row, row.getObject("asset_id", UUID.class)))
        .optional();
  }

  private static QuoteView quote(ResultSet row, UUID assetId) throws SQLException {
    UUID id = row.getObject("quote_id", UUID.class);
    if (id == null) return null;
    var quotedAt =
        row.getObject("quoted_at", OffsetDateTime.class)
            .toInstant()
            .plusNanos(row.getInt("quoted_at_nanos"));
    return new QuoteView(
        id,
        assetId,
        new ManualQuote(row.getBigDecimal("unit_price"), quotedAt),
        row.getObject("received_at", OffsetDateTime.class)
            .toInstant()
            .plusNanos(row.getInt("received_at_nanos")));
  }

  public List<QuoteView> quotePage(UUID owner, UUID portfolio, UUID asset, int page, int size) {
    return jdbc.sql(
            """
        SELECT q.id AS quote_id, q.unit_price, q.quoted_at, q.quoted_at_nanos,
               q.received_at, q.received_at_nanos
        FROM portfolio_quote q JOIN portfolio p ON p.id = q.portfolio_id
        WHERE p.owner_user_id = :owner AND p.id = :portfolio AND q.asset_id = :asset
        ORDER BY q.quoted_at DESC, q.quoted_at_nanos DESC,
                 q.received_at DESC, q.received_at_nanos DESC, q.quote_order DESC
        LIMIT :limit OFFSET :offset
        """)
        .param("owner", owner)
        .param("portfolio", portfolio)
        .param("asset", asset)
        .param("limit", size + 1)
        .param("offset", page * size)
        .query((row, index) -> quote(row, asset))
        .list();
  }

  public List<Optional<PositionView>> findOwnedPositionRows(UUID owner, UUID portfolio) {
    // Keep the portfolio row on an empty asset list.
    return jdbc.sql(
            """
        SELECT a.id AS asset_id, a.name, a.code, a.allocation_class_id, c.name AS class_name,
               q.id AS quote_id, q.unit_price, q.quoted_at, q.quoted_at_nanos, q.received_at, q.received_at_nanos
        FROM portfolio p
        LEFT JOIN portfolio_asset a ON a.portfolio_id = p.id
        LEFT JOIN allocation_class c ON c.portfolio_id = p.id AND c.id = a.allocation_class_id
        LEFT JOIN LATERAL (
          SELECT id, unit_price, quoted_at, quoted_at_nanos, received_at, received_at_nanos
          FROM portfolio_quote
          WHERE portfolio_id = p.id AND asset_id = a.id
          ORDER BY quoted_at DESC, quoted_at_nanos DESC, received_at DESC, received_at_nanos DESC, quote_order DESC
          LIMIT 1
        ) q ON TRUE
        WHERE p.owner_user_id = :owner AND p.id = :portfolio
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
            asset, PositionAmounts.from(BigDecimal.ZERO, BigDecimal.ZERO), quote(row, assetId)));
  }
}
