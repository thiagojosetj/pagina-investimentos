-- Preserve all existing purchase rows, identifiers, idempotency keys and audit fields.
ALTER TABLE portfolio_purchase RENAME TO portfolio_movement;
ALTER TABLE portfolio_movement ADD COLUMN movement_type VARCHAR(8) NOT NULL DEFAULT 'PURCHASE';
ALTER TABLE portfolio_movement ADD COLUMN movement_order BIGINT GENERATED ALWAYS AS IDENTITY;
ALTER TABLE portfolio_movement ADD CONSTRAINT ck_portfolio_movement_type
    CHECK (movement_type IN ('PURCHASE', 'SALE'));
ALTER TABLE portfolio_movement DROP CONSTRAINT ck_portfolio_purchase_gross_cost;
ALTER TABLE portfolio_movement ADD CONSTRAINT ck_portfolio_movement_amount
    CHECK (gross_cost BETWEEN 0 AND 1000000000
        AND ((movement_type = 'PURCHASE' AND gross_cost = round(quantity * unit_price, 2) + fee)
          OR (movement_type = 'SALE' AND gross_cost = round(quantity * unit_price, 2)
              AND gross_cost + fee <= 1000000000)));

-- Compatibility view retains the existing purchase-only SQL contract.
CREATE VIEW portfolio_purchase AS
    SELECT id, portfolio_id, asset_id, trade_date, quantity, unit_price, fee,
           gross_cost, idempotency_key, created_by, created_at
    FROM portfolio_movement WHERE movement_type = 'PURCHASE'
    WITH LOCAL CHECK OPTION;
