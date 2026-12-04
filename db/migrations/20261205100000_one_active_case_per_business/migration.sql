CREATE UNIQUE INDEX cases_one_active_per_business_idx
  ON cases (business_id)
  WHERE status <> 'closed';
