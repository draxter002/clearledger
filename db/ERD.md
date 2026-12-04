# ClearLedger database ERD

```mermaid
erDiagram
  USERS ||--o{ CASES : assigned_to
  USERS ||--o{ CASE_COMMENTS : authors
  USERS ||--o{ RFI_REQUESTS : requests
  USERS ||--o{ AUDIT_EVENTS : acts
  BUSINESSES ||--o{ OWNERS : has
  OWNERS o|--o{ OWNERS : parent_of
  BUSINESSES ||--o{ SCREENING_RUNS : screened_by
  SCREENING_RUNS ||--o{ SCREENING_HITS : produces
  BUSINESSES ||--o{ RISK_ASSESSMENTS : assessed_by
  RISK_THRESHOLDS ||--o{ RISK_ASSESSMENTS : versions
  BUSINESSES ||--o{ CASES : reviewed_in
  CASES ||--o{ CASE_COMMENTS : contains
  CASES ||--o{ RFI_REQUESTS : requests
  RFI_REQUESTS ||--o| RFI_DOCUMENTS : receives

  MONITORING_RUNS {
    uuid id PK
    monitoring_run_status status
    timestamptz started_at
    timestamptz completed_at
    int businesses_scanned
    int assessments_created
    int cases_opened
    int failed_businesses
  }
  USERS {
    uuid id PK
    text email UK
    text password_hash
    user_role role
    timestamptz created_at
  }
  BUSINESSES {
    uuid id PK
    text legal_name
    char country
    text tax_id
    tax_id_type tax_id_type
    text industry
    decimal claimed_revenue_usd
    text website
    date incorporated_on
    business_status status
    timestamptz created_at
  }
  OWNERS {
    uuid id PK
    uuid business_id FK
    uuid parent_owner_id FK
    text name
    date dob
    char nationality
    decimal ownership_pct
  }
  SCREENING_RUNS {
    uuid id PK
    uuid business_id FK
    screening_run_type type
    timestamptz ran_at
  }
  SCREENING_HITS {
    uuid id PK
    uuid run_id FK
    text list_name
    text matched_name
    float match_score
    screening_category category
    boolean resolved
  }
  WATCHLIST_ENTRIES {
    uuid id PK
    text list_name
    text name
    text normalized_name
    screening_category category
    char country
  }
  RULES {
    uuid id PK
    text name
    decimal weight
    jsonb config
    boolean active
    int version
  }
  RISK_ASSESSMENTS {
    uuid id PK
    uuid business_id FK
    int total_score
    risk_decision decision
    jsonb breakdown
    int rule_version
    int threshold_version FK
    timestamptz created_at
  }
  RISK_THRESHOLDS {
    uuid id PK
    int version UK
    int auto_approve_below
    int escalate_at
    boolean active
    timestamptz created_at
  }
  CASES {
    uuid id PK
    uuid business_id FK
    case_status status
    case_priority priority
    uuid assignee_id FK
    timestamptz sla_due_at
    timestamptz opened_at
    timestamptz closed_at
  }
  CASE_COMMENTS {
    uuid id PK
    uuid case_id FK
    uuid author_id FK
    text body
    timestamptz created_at
  }
  RFI_REQUESTS {
    uuid id PK
    uuid case_id FK
    uuid requested_by_id FK
    text description
    char token_hash UK
    timestamptz requested_at
    timestamptz expires_at
    timestamptz uploaded_at
  }
  RFI_DOCUMENTS {
    uuid id PK
    uuid request_id FK UK
    text file_name
    text media_type
    int size
    bytea content
    timestamptz uploaded_at
  }
  AUDIT_EVENTS {
    uuid id PK
    text entity_type
    uuid entity_id
    uuid actor_id FK
    text action
    jsonb before
    jsonb after
    timestamptz at
  }
```

`businesses` enforces one tax identifier per country. Watchlist and business names use PostgreSQL
trigram GIN indexes. `audit_events` rejects updates, deletes, and truncation at the database layer.
