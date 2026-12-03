CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE TYPE user_role AS ENUM ('admin', 'analyst', 'auditor');
CREATE TYPE business_status AS ENUM ('draft', 'pending', 'active', 'rejected');
CREATE TYPE tax_id_type AS ENUM ('ein', 'vat', 'gstin', 'other');
CREATE TYPE screening_run_type AS ENUM ('initial', 'monitoring', 'manual');
CREATE TYPE screening_category AS ENUM ('sanctions', 'pep', 'adverse_media');
CREATE TYPE risk_decision AS ENUM ('auto_approve', 'review', 'escalate');
CREATE TYPE case_status AS ENUM (
  'open',
  'in_review',
  'awaiting_information',
  'escalated',
  'resolved',
  'closed'
);
CREATE TYPE case_priority AS ENUM ('low', 'medium', 'high', 'critical');

CREATE TABLE users (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email text NOT NULL UNIQUE,
  password_hash text,
  role user_role NOT NULL DEFAULT 'analyst',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE businesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  legal_name text NOT NULL,
  country char(2) NOT NULL,
  tax_id text NOT NULL,
  tax_id_type tax_id_type NOT NULL DEFAULT 'other',
  industry text NOT NULL,
  website text,
  incorporated_on date,
  status business_status NOT NULL DEFAULT 'draft',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT businesses_country_tax_id_key UNIQUE (country, tax_id)
);

CREATE TABLE owners (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  parent_owner_id uuid REFERENCES owners(id) ON DELETE SET NULL,
  name text NOT NULL,
  dob date,
  nationality char(2),
  ownership_pct numeric(5, 2) NOT NULL,
  CONSTRAINT owners_ownership_pct_range CHECK (ownership_pct >= 0 AND ownership_pct <= 100),
  CONSTRAINT owners_not_own_parent CHECK (parent_owner_id IS DISTINCT FROM id)
);

CREATE TABLE screening_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  type screening_run_type NOT NULL DEFAULT 'initial',
  ran_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE screening_hits (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  run_id uuid NOT NULL REFERENCES screening_runs(id) ON DELETE CASCADE,
  list_name text NOT NULL,
  matched_name text NOT NULL,
  match_score double precision NOT NULL,
  category screening_category NOT NULL,
  resolved boolean NOT NULL DEFAULT false,
  CONSTRAINT screening_hits_match_score_range CHECK (match_score >= 0 AND match_score <= 100)
);

CREATE TABLE watchlist_entries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  list_name text NOT NULL,
  name text NOT NULL,
  normalized_name text NOT NULL,
  category screening_category NOT NULL,
  country char(2),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT watchlist_entries_list_normalized_key UNIQUE (list_name, normalized_name)
);

CREATE TABLE rules (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  weight numeric(6, 3) NOT NULL,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  active boolean NOT NULL DEFAULT true,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rules_weight_positive CHECK (weight >= 0),
  CONSTRAINT rules_version_positive CHECK (version > 0),
  CONSTRAINT rules_name_version_key UNIQUE (name, version)
);

CREATE TABLE risk_assessments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  total_score smallint NOT NULL,
  decision risk_decision NOT NULL,
  breakdown jsonb NOT NULL,
  rule_version integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT risk_assessments_score_range CHECK (total_score >= 0 AND total_score <= 100),
  CONSTRAINT risk_assessments_rule_version_positive CHECK (rule_version > 0)
);

CREATE TABLE cases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  business_id uuid NOT NULL REFERENCES businesses(id) ON DELETE CASCADE,
  status case_status NOT NULL DEFAULT 'open',
  priority case_priority NOT NULL DEFAULT 'medium',
  assignee_id uuid REFERENCES users(id) ON DELETE SET NULL,
  sla_due_at timestamptz,
  opened_at timestamptz NOT NULL DEFAULT now(),
  closed_at timestamptz
);

CREATE TABLE case_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  author_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  body text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT case_comments_body_nonempty CHECK (length(trim(body)) > 0)
);

CREATE TABLE audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  entity_type text NOT NULL,
  entity_id uuid NOT NULL,
  actor_id uuid REFERENCES users(id) ON DELETE RESTRICT,
  action text NOT NULL,
  before jsonb,
  after jsonb,
  at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX businesses_legal_name_trgm_idx
  ON businesses USING gin (legal_name gin_trgm_ops);
CREATE INDEX owners_business_parent_idx
  ON owners (business_id, parent_owner_id);
CREATE INDEX screening_runs_business_id_idx
  ON screening_runs (business_id);
CREATE INDEX screening_hits_run_id_idx
  ON screening_hits (run_id);
CREATE INDEX watchlist_entries_normalized_trgm_idx
  ON watchlist_entries USING gin (normalized_name gin_trgm_ops);
CREATE INDEX risk_assessments_business_created_idx
  ON risk_assessments (business_id, created_at DESC);
CREATE INDEX cases_status_assignee_idx
  ON cases (status, assignee_id);
CREATE INDEX cases_business_id_idx
  ON cases (business_id);
CREATE INDEX case_comments_case_created_idx
  ON case_comments (case_id, created_at);
CREATE INDEX audit_events_entity_at_idx
  ON audit_events (entity_type, entity_id, at DESC);

CREATE FUNCTION reject_audit_event_mutation() RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'audit_events is append-only; % is not allowed', TG_OP
    USING ERRCODE = '55000';
  RETURN NULL;
END;
$$;

CREATE TRIGGER audit_events_block_update_delete
  BEFORE UPDATE OR DELETE ON audit_events
  FOR EACH ROW EXECUTE FUNCTION reject_audit_event_mutation();

CREATE TRIGGER audit_events_block_truncate
  BEFORE TRUNCATE ON audit_events
  FOR EACH STATEMENT EXECUTE FUNCTION reject_audit_event_mutation();
