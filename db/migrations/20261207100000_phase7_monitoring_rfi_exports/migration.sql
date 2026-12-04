CREATE TYPE monitoring_run_status AS ENUM ('running', 'completed', 'failed');

CREATE TABLE monitoring_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  status monitoring_run_status NOT NULL DEFAULT 'running',
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz,
  businesses_scanned integer NOT NULL DEFAULT 0,
  assessments_created integer NOT NULL DEFAULT 0,
  cases_opened integer NOT NULL DEFAULT 0,
  failed_businesses integer NOT NULL DEFAULT 0,
  CONSTRAINT monitoring_runs_counts_nonnegative CHECK (
    businesses_scanned >= 0
    AND assessments_created >= 0
    AND cases_opened >= 0
    AND failed_businesses >= 0
  ),
  CONSTRAINT monitoring_runs_completion_matches_status CHECK (
    (status = 'running' AND completed_at IS NULL)
    OR (status <> 'running' AND completed_at IS NOT NULL)
  )
);

CREATE INDEX monitoring_runs_started_at_idx ON monitoring_runs (started_at DESC);

CREATE TABLE rfi_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  case_id uuid NOT NULL REFERENCES cases(id) ON DELETE CASCADE,
  requested_by_id uuid NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  description text NOT NULL,
  token_hash char(64) NOT NULL UNIQUE,
  requested_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  uploaded_at timestamptz,
  CONSTRAINT rfi_requests_description_nonempty CHECK (length(trim(description)) > 0),
  CONSTRAINT rfi_requests_expiry_after_request CHECK (expires_at > requested_at)
);

CREATE INDEX rfi_requests_case_requested_idx ON rfi_requests (case_id, requested_at DESC);

CREATE TABLE rfi_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  request_id uuid NOT NULL UNIQUE REFERENCES rfi_requests(id) ON DELETE CASCADE,
  file_name text NOT NULL,
  media_type text NOT NULL,
  size integer NOT NULL,
  content bytea NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT rfi_documents_file_name_nonempty CHECK (length(trim(file_name)) > 0),
  CONSTRAINT rfi_documents_media_type_allowed CHECK (
    media_type IN ('application/pdf', 'image/jpeg', 'image/png')
  ),
  CONSTRAINT rfi_documents_size_range CHECK (size BETWEEN 1 AND 5242880),
  CONSTRAINT rfi_documents_content_size_matches CHECK (octet_length(content) = size)
);
