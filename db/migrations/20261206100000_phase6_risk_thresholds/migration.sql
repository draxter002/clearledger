CREATE TABLE risk_thresholds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version integer NOT NULL UNIQUE,
  auto_approve_below smallint NOT NULL,
  escalate_at smallint NOT NULL,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT risk_thresholds_version_positive CHECK (version > 0),
  CONSTRAINT risk_thresholds_auto_approve_range CHECK (auto_approve_below >= 0 AND auto_approve_below <= 99),
  CONSTRAINT risk_thresholds_escalate_range CHECK (escalate_at >= 1 AND escalate_at <= 100),
  CONSTRAINT risk_thresholds_ordered CHECK (auto_approve_below < escalate_at)
);

CREATE UNIQUE INDEX risk_thresholds_single_active_idx
  ON risk_thresholds (active)
  WHERE active = true;
CREATE INDEX risk_thresholds_active_version_idx
  ON risk_thresholds (active, version DESC);

INSERT INTO risk_thresholds (version, auto_approve_below, escalate_at)
VALUES (1, 30, 70);

ALTER TABLE risk_assessments
  ADD COLUMN threshold_version integer NOT NULL DEFAULT 1;
ALTER TABLE risk_assessments
  ADD CONSTRAINT risk_assessments_threshold_version_positive
  CHECK (threshold_version > 0);
ALTER TABLE risk_assessments
  ADD CONSTRAINT risk_assessments_threshold_version_fkey
  FOREIGN KEY (threshold_version) REFERENCES risk_thresholds(version) ON DELETE RESTRICT;
