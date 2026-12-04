ALTER TABLE businesses
  ADD COLUMN claimed_revenue_usd numeric(14, 2),
  ADD CONSTRAINT businesses_claimed_revenue_usd_nonnegative
    CHECK (claimed_revenue_usd IS NULL OR claimed_revenue_usd >= 0);
