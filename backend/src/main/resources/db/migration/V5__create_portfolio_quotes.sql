CREATE TABLE portfolio_quote (
    id UUID NOT NULL,
    portfolio_id UUID NOT NULL,
    asset_id UUID NOT NULL,
    unit_price NUMERIC(18, 8) NOT NULL,
    quoted_at TIMESTAMPTZ NOT NULL,
    -- PostgreSQL stores microseconds. Preserve the remaining precision for ordering and replay.
    quoted_at_nanos SMALLINT NOT NULL,
    received_at TIMESTAMPTZ NOT NULL,
    received_at_nanos SMALLINT NOT NULL,
    source VARCHAR(6) NOT NULL DEFAULT 'MANUAL',
    currency VARCHAR(3) NOT NULL DEFAULT 'BRL',
    idempotency_key VARCHAR(64) NOT NULL,
    created_by UUID NOT NULL,
    quote_order BIGINT GENERATED ALWAYS AS IDENTITY,
    CONSTRAINT pk_portfolio_quote PRIMARY KEY (id),
    CONSTRAINT uq_portfolio_quote_idempotency UNIQUE (portfolio_id, idempotency_key),
    CONSTRAINT fk_portfolio_quote_asset FOREIGN KEY (portfolio_id, asset_id)
        REFERENCES portfolio_asset (portfolio_id, id) ON DELETE RESTRICT,
    CONSTRAINT fk_portfolio_quote_created_by FOREIGN KEY (created_by)
        REFERENCES app_user (id) ON DELETE RESTRICT,
    CONSTRAINT ck_portfolio_quote_price CHECK (unit_price > 0 AND unit_price <= 1000000000),
    CONSTRAINT ck_portfolio_quote_times CHECK (
        isfinite(quoted_at) AND isfinite(received_at)
        AND (quoted_at, quoted_at_nanos) <= (received_at, received_at_nanos)
        AND received_at_nanos BETWEEN 0 AND 999
        AND quoted_at_nanos BETWEEN 0 AND 999
    ),
    CONSTRAINT ck_portfolio_quote_source CHECK (source = 'MANUAL'),
    CONSTRAINT ck_portfolio_quote_currency CHECK (currency = 'BRL'),
    CONSTRAINT ck_portfolio_quote_key CHECK (
        idempotency_key = btrim(idempotency_key) AND char_length(idempotency_key) BETWEEN 1 AND 64
    )
);

CREATE INDEX ix_portfolio_quote_latest ON portfolio_quote (
    portfolio_id, asset_id, quoted_at DESC, quoted_at_nanos DESC, received_at DESC, received_at_nanos DESC, quote_order DESC
);
CREATE INDEX ix_portfolio_quote_created_by ON portfolio_quote (created_by);

CREATE FUNCTION reject_portfolio_quote_changes() RETURNS TRIGGER
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'Portfolio quotes are immutable' USING ERRCODE = '23514';
END;
$$;

CREATE TRIGGER portfolio_quote_immutable
    BEFORE UPDATE OR DELETE ON portfolio_quote
    FOR EACH ROW EXECUTE FUNCTION reject_portfolio_quote_changes();
