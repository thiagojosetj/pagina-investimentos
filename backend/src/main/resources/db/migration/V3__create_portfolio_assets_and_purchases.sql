ALTER TABLE allocation_class
    ADD CONSTRAINT uq_allocation_class_portfolio_id UNIQUE (portfolio_id, id);

CREATE TABLE portfolio_asset (
    id UUID NOT NULL,
    portfolio_id UUID NOT NULL,
    allocation_class_id UUID NOT NULL,
    name VARCHAR(120) NOT NULL,
    code VARCHAR(32),
    CONSTRAINT pk_portfolio_asset PRIMARY KEY (id),
    CONSTRAINT uq_portfolio_asset_portfolio_id UNIQUE (portfolio_id, id),
    CONSTRAINT fk_portfolio_asset_allocation_class
        FOREIGN KEY (portfolio_id, allocation_class_id)
        REFERENCES allocation_class (portfolio_id, id) ON DELETE RESTRICT,
    CONSTRAINT ck_portfolio_asset_name
        CHECK (name = btrim(name) AND char_length(name) BETWEEN 1 AND 120),
    CONSTRAINT ck_portfolio_asset_code
        CHECK (code IS NULL OR (code = btrim(code) AND char_length(code) BETWEEN 1 AND 32))
);

CREATE INDEX ix_portfolio_asset_allocation_class
    ON portfolio_asset (portfolio_id, allocation_class_id);

CREATE TABLE portfolio_purchase (
    id UUID NOT NULL,
    portfolio_id UUID NOT NULL,
    asset_id UUID NOT NULL,
    trade_date DATE NOT NULL,
    quantity NUMERIC(20, 10) NOT NULL,
    unit_price NUMERIC(18, 8) NOT NULL,
    fee NUMERIC(9, 2) NOT NULL,
    gross_cost NUMERIC(12, 2) NOT NULL,
    idempotency_key VARCHAR(64) NOT NULL,
    created_by UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT pk_portfolio_purchase PRIMARY KEY (id),
    CONSTRAINT uq_portfolio_purchase_idempotency UNIQUE (portfolio_id, idempotency_key),
    CONSTRAINT fk_portfolio_purchase_asset
        FOREIGN KEY (portfolio_id, asset_id)
        REFERENCES portfolio_asset (portfolio_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_portfolio_purchase_created_by
        FOREIGN KEY (created_by) REFERENCES app_user (id) ON DELETE RESTRICT,
    CONSTRAINT ck_portfolio_purchase_trade_date
        CHECK (isfinite(trade_date) AND isfinite(created_at)
               AND trade_date <= (created_at AT TIME ZONE 'America/Sao_Paulo')::date),
    CONSTRAINT ck_portfolio_purchase_quantity CHECK (quantity > 0 AND quantity <= 1000000000),
    CONSTRAINT ck_portfolio_purchase_unit_price CHECK (unit_price > 0 AND unit_price <= 1000000000),
    CONSTRAINT ck_portfolio_purchase_fee CHECK (fee BETWEEN 0 AND 1000000),
    CONSTRAINT ck_portfolio_purchase_gross_cost
        CHECK (gross_cost BETWEEN 0 AND 1000000000
               AND gross_cost = round(quantity * unit_price, 2) + fee),
    CONSTRAINT ck_portfolio_purchase_idempotency
        CHECK (idempotency_key = btrim(idempotency_key) AND char_length(idempotency_key) BETWEEN 1 AND 64)
);

CREATE INDEX ix_portfolio_purchase_asset ON portfolio_purchase (portfolio_id, asset_id);
CREATE INDEX ix_portfolio_purchase_created_by ON portfolio_purchase (created_by);

CREATE FUNCTION reject_portfolio_purchase_changes() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Portfolio purchase facts are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER portfolio_purchase_immutable
    BEFORE UPDATE OR DELETE ON portfolio_purchase
    FOR EACH ROW EXECUTE FUNCTION reject_portfolio_purchase_changes();
