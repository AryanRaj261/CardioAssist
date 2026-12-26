# CardioAssist — System Design Document

> **Disclaimer:** CardioAssist is an educational cardiovascular risk screening aid, **not** a medical diagnosis tool or regulated medical device. For chest pain or trouble breathing, every screening path suppresses risk scores and directs users to seek emergency care immediately (**112 in India**).

© 2026 Aryan Raj · CardioAssist. All rights reserved.

---

## 1. Goals, Non-Goals & Core Invariants

### Goals
- **Explainable screening:** Every tabular risk estimate returns top 5 feature attributions (KernelSHAP `probability` units for UCI 4-Cohort; exact native XGBoost TreeSHAP `log-odds` units for Cardio 70K).
- **Multi-modal readiness:** Support clinical tabular data, routine lifestyle/vitals data, 12-lead WFDB ECG waveforms (PyTorch 1D CNN + Grad-CAM), PDF/image lab report extraction with mandatory user confirmation, and cited guideline RAG chat.
- **Zero-trust internal boundary:** Only Caddy (TLS reverse proxy) and the Next.js edge/BFF are publicly reachable; FastAPI, PostgreSQL + `pgvector`, and Keycloak stay on the private Docker network.
- **Privacy by default:** Medical inputs, auth tokens, PINs, and secrets are redacted from logs. User records and uploads are strictly owner-scoped.
- **Mobile & desktop parity:** Responsive App Router frontend with frosted bottom navigation dock, slide-up sheets, slide-over drawer, interactive hero tile properties modal, and light/dark themes.

### Non-Goals
- Not intended for clinical diagnosis, triage replacement, or prescription guidance.
- Not designed as a multi-region HIPAA/DISHA-certified hospital EHR (see Section 11 for scaling/compliance path).
- Does not generate synthetic predictions when model artifacts (e.g., PTB-XL weights) or LLM credentials are absent; degrades transparently via `GET /health`.

### Hard Safety & Security Invariants
1. **Emergency short-circuit:** `chest_pain_now=true` or `trouble_breathing=true` (or emergency keywords in chat) returns **no probability score** and immediately surfaces emergency instructions (`112`).
2. **Never trust client roles:** Roles (`user`, `manager`, `admin`) are resolved server-side from verified `HttpOnly` HMAC sessions or Keycloak RS256 JWKS JWT claims.
3. **Human-in-the-loop OCR:** Lab report extractions always require manual user confirmation before calling `/predict`.
4. **Refusal over hallucination:** RAG chat returns *"I don't know"* when retrieved/reranked passage support falls below threshold.

---

## 2. High-Level System Architecture

```mermaid
flowchart LR
    subgraph Client["Public Clients"]
        Desktop["Desktop Browser"]
        Mobile["Mobile Browser<br/>(Bottom Dock & Sheets)"]
    end

    subgraph Edge["Public Entry (TLS)"]
        Caddy["Caddy 2.9<br/>HTTPS :443, HTTP/3, HSTS"]
    end

    subgraph InternalNet["Docker Internal Bridge Network"]
        Web["Next.js 15.5 (App Router)<br/>UI, Auth BFF, 47 API Proxy Routes<br/>CSP + CSRF Origin Checks"]
        KC["Keycloak 26.0 (Optional OIDC)<br/>PKCE S256, RS256 JWKS, MFA"]
        API["FastAPI (Python 3.11)<br/>14 Routers, Rate Limiting,<br/>SHAP, Grad-CAM, OCR, RAG, Exports"]
        DB[("PostgreSQL 16 + pgvector<br/>12 App Tables + HNSW Index<br/>(keycloak schema isolated)")]
        Models[("Read-Only Model Mount<br/>tabular.joblib, cardio70k.joblib,<br/>metrics JSON, optional ecg_cnn.pt")]
        Uploads[("Private Uploads Volume<br/>/app/uploads/ecg/{user_id}/")]
    end

    subgraph External["External HTTPS Services"]
        OAuth["Google / GitHub OAuth 2.0"]
        LLM["OpenAI-Compatible LLM API"]
        SMTP["SMTP Provider"]
    end

    Desktop -->|HTTPS| Caddy
    Mobile -->|HTTPS| Caddy
    Caddy --> Web
    Caddy -.->|"/auth/*"| KC
    Web -->|"X-Internal-Secret<br/>X-User-Id / X-User-Role<br/>or Bearer JWT"| API
    Web -.->|OAuth 2.0 + state CSRF| OAuth
    API --> DB
    API --> Models
    API --> Uploads
    API -.->|HTTPS| LLM
    API -.->|TLS| SMTP
    KC --> DB
```

### Component Responsibilities

| Component | Port / Visibility | Responsibility |
| --- | --- | --- |
| **Caddy 2.9** | `:80`, `:443` (public) | Automatic TLS termination, HTTP→HTTPS redirect, reverse proxy to Next.js (and optional Keycloak `/auth/*`). |
| **Next.js 15.5 (`web/`)** | `:3000` (internal / Vercel) | App Router UI, session cookies (`HttpOnly`, HMAC-signed), OAuth callbacks, Keycloak client (`keycloak-js`), 47 API proxy routes forwarding `X-Internal-Secret` and verified user identity via `resolveRequestAuth`. |
| **Keycloak 26.0 (`keycloak/`)** | `:8080` / `:9000` health (internal) | Optional enterprise OIDC IdP with realm `cardioassist`, PKCE (`S256`), RS256 JWKS signing, optional Google brokering, and MFA. |
| **FastAPI (`api/`)** | `:8000` (internal) | Strict Pydantic validation, ML inference & SHAP/TreeSHAP, ECG CNN + Grad-CAM, OCR extraction, RAG pipeline, ReportLab PDF & OpenPyXL `.xlsx` generation, SSE live feed, audit logging, and constant-time secret verification. |
| **PostgreSQL 18 + `pgvector 0.8.7`** | Neon (`long-rice-59082670`, `aws-us-east-1`) / Docker PG16 | Relational system of record (12 tables across `001`–`007` migrations), HNSW cosine vector index (`vector(384)`), `postgresql://` auto-normalized to `postgresql+psycopg://`. |
| **Model & Upload Volumes** | Read-only `/app/models`, R/W `/app/uploads` | Immutable joblib/metrics artifacts loaded once at startup; per-user ECG directories deleted on account removal. |

---

## 3. Core Request & Data Flows

### 3.1 Screening, Safety Guard, ECG & RAG Data Flow

```mermaid
flowchart TD
    A["User Submits Clinical / Lifestyle Form"] --> B{"chest_pain_now OR<br/>trouble_breathing?"}
    B -->|Yes| C["Immediate Emergency Response<br/>Call 112 (India) · NO SCORE"]
    B -->|No| D["Pydantic Validation<br/>UCI codes / numeric bounds"]
    D --> E["In-Pipeline Preprocessing + Inference<br/>UCI 4-Cohort Ensemble OR Cardio 70K XGB"]
    E --> F["Compute Top 5 SHAP Factors<br/>KernelSHAP (prob) / TreeSHAP (log-odds)"]
    F --> G["Persist to assessments + audit_logs<br/>(no medical inputs written to logs)"]
    G --> H["UI Charts, What-If Simulator,<br/>PDF / Excel / Expiring Share Link"]

    L["User Uploads Lab PDF / Image"] --> M["Bounded Read (max_bytes + 1)<br/>PyMuPDF / Tesseract OCR"]
    M --> N["Editable Confirmation Table<br/>(source text + confidence)"]
    N -->|User confirms| A

    E1["User Uploads WFDB (.hea + .dat)"] --> E2["Validate Type, Size & Safe Filename"]
    E2 --> E3["1D CNN (PTB-XL 100 Hz)<br/>+ Final Conv1d Grad-CAM"]
    E3 --> E4["Save to ecg_results + Uploads Volume"]

    R1["Admin Uploads Guideline PDF"] --> R2["Overlap Chunking + all-MiniLM-L6-v2"]
    R2 --> R3["Store vector(384) in pgvector (HNSW)"]
    Q1["User Asks Question"] --> Q2{"Emergency<br/>keywords?"}
    Q2 -->|Yes| C
    Q2 -->|No| Q3["Top-K Vector Search +<br/>Cross-Encoder Rerank"]
    Q3 --> Q4{"Support Score<br/>>= Threshold?"}
    Q4 -->|No| Q5["Refuse: I don't know"]
    Q4 -->|Yes| Q6["Grounded LLM Reply + Citations"]
```

### 3.2 Authentication, Google SSO, 2-Step Verification PIN & RBAC

```mermaid
sequenceDiagram
    actor U as User Browser
    participant W as Next.js BFF
    participant G as Google / Keycloak
    participant A as FastAPI
    participant D as PostgreSQL

    alt Password / 6-digit OTP / Magic Link
        U->>W: POST /api/auth/login (or otp/verify)
        W->>A: POST /auth/* + X-Internal-Secret
        A->>D: Verify Argon2id hash / SHA-256 challenge (5-try lockout)
        A-->>W: Verified user {id, email, role}
        W-->>U: Set HMAC-signed HttpOnly session cookie
    else Google OAuth 2.0 (+ Optional 2-Step PIN)
        U->>W: GET /api/auth/oauth/google
        W-->>U: Redirect + short-lived CSRF state cookie
        U->>G: Consent & auth code
        G-->>W: Callback with code + state
        W->>A: Exchange profile + check pin_enabled
        alt pin_enabled = true
            W-->>U: Set 5-min HttpOnly pending_pin cookie -> /verify-pin
            U->>W: POST /api/auth/pin/verify (6-digit PIN)
            W->>A: Verify Argon2id PIN (5 tries / 15-min lock)
            A-->>W: Verified
            W-->>U: Promote to full HttpOnly session cookie
        else pin_enabled = false
            W-->>U: Set full HttpOnly session cookie
        end
    else Keycloak OIDC (PKCE S256)
        U->>G: Authorization Code + PKCE S256
        G-->>U: Access JWT (in-memory only, never localStorage)
        U->>W: Request with Authorization: Bearer <JWT>
        W->>W: verifyJwt() via Keycloak JWKS (iss, aud, exp)
        W->>A: Forward verified Bearer JWT + secret
        A->>A: Verify RS256 JWKS + extract trusted role claim
    end
```

---

## 4. Database Design (PostgreSQL 16 + `pgvector`)

All schema changes are tracked across `init.sql` and SQL migrations `002`–`007`:
- `002_auth_tokens_and_audit.sql` — `password_reset_tokens`, `audit_logs`
- `003_auth_challenges.sql` — `auth_challenges` (`email_otp`, `magic_link`)
- `004_keycloak_rbac.sql` — `keycloak_sub`, nullable `password_hash`, `manager` role
- `005_security_pin.sql` — `pin_hash`, `pin_enabled`, `pin_attempts`, `pin_locked_until`
- `006_report_share_links.sql` — expiring SHA-256-hashed single-PDF share links
- `007_dataset_reference_tables.sql` — optional benchmark tables (`uci_heart_records`, `cardio70k_records`) populated via `ml/training/seed_database.py`

```mermaid
erDiagram
    USERS ||--o{ ASSESSMENTS : creates
    USERS ||--o{ ECG_RESULTS : uploads
    USERS ||--o{ CHATS : asks
    USERS ||--o{ PASSWORD_RESET_TOKENS : requests
    USERS ||--o{ AUDIT_LOGS : triggers
    USERS ||--o{ REPORT_SHARE_LINKS : owns
    ASSESSMENTS ||--o{ REPORT_SHARE_LINKS : shares
    DOCUMENTS ||--o{ CHUNKS : contains

    USERS {
        uuid id PK
        text email UK
        text password_hash "nullable for OAuth/Keycloak"
        text keycloak_sub UK "nullable"
        text full_name
        boolean email_verified
        text role "user | manager | admin"
        text pin_hash "Argon2id"
        boolean pin_enabled
        int pin_attempts
        timestamptz pin_locked_until
        timestamptz created_at
        timestamptz updated_at
    }
    ASSESSMENTS {
        uuid id PK
        uuid user_id FK
        jsonb inputs
        double probability "0.0 - 1.0"
        jsonb explanation "Top 5 SHAP + units"
        text model_version
        timestamptz created_at
    }
    ECG_RESULTS {
        uuid id PK
        uuid user_id FK
        text file_path
        jsonb labels
        jsonb probabilities
        timestamptz created_at
    }
    DOCUMENTS {
        uuid id PK
        text title
        text source_url
    }
    CHUNKS {
        uuid id PK
        uuid document_id FK
        int page ">= 1"
        text text
        vector_384 embedding "HNSW cosine index"
    }
    CHATS {
        uuid id PK
        uuid user_id FK
        text question
        text answer
        jsonb citations
        timestamptz created_at
    }
    PASSWORD_RESET_TOKENS {
        uuid id PK
        uuid user_id FK
        text token_hash UK "SHA-256"
        timestamptz expires_at
        timestamptz used_at
        timestamptz created_at
    }
    AUTH_CHALLENGES {
        uuid id PK
        text email
        text purpose "email_otp | magic_link"
        text token_hash "SHA-256"
        int attempts
        timestamptz expires_at
        timestamptz used_at
        timestamptz created_at
    }
    REPORT_SHARE_LINKS {
        uuid id PK
        uuid assessment_id FK
        uuid user_id FK
        text token_hash UK "SHA-256"
        timestamptz expires_at
        timestamptz revoked_at
        timestamptz created_at
    }
    AUDIT_LOGS {
        uuid id PK
        uuid user_id FK "ON DELETE SET NULL"
        text action "no PHI stored"
        timestamptz created_at
    }
    UCI_HEART_RECORDS {
        serial id PK
        text cohort
        double age
        double trestbps
        double chol
        int target "0 | 1"
    }
    CARDIO70K_RECORDS {
        serial id PK
        double age_years
        double ap_hi
        double ap_lo
        double bmi
        int cardio "0 | 1"
    }
```

### Key Indexes
- `assessments (user_id, created_at DESC)` — fast owner-scoped history pagination & Excel export.
- `chunks USING hnsw (embedding vector_cosine_ops)` — sub-linear approximate nearest-neighbor retrieval.
- `report_share_links (token_hash)` & `(user_id, created_at DESC)` — O(1) public share lookup and owner management.
- `auth_challenges (email, purpose, created_at DESC)` & `(token_hash)` — rapid OTP/magic-link validation and lockout checks.
- `users (keycloak_sub)` — fast OIDC profile synchronization.
- `uci_heart_records (cohort, target)` & `cardio70k_records (cardio, cholesterol, age_years)` — benchmark cohort queries.

---

## 5. API Architecture (`api/app/main.py` — 14 Routers)

All sensitive endpoints require `X-Internal-Secret` (constant-time comparison via `hmac.compare_digest`). Public traffic always enters through Next.js proxy routes (`web/src/app/api/*`, 47 routes total).

| Router | Key Endpoints | Auth / Role | Purpose |
| --- | --- | --- | --- |
| `health` | `GET /health` | Public (internal) | Service, DB, `pgvector`, table readiness & loaded model versions. |
| `auth` | `/auth/signup`, `/login`, `/otp/*`, `/magic/*`, `/oauth/*`, `/reset/*`, `/me`, `DELETE /account` | Secret + User | Identity lifecycle, Argon2id, OTP/Magic Link, OAuth sync, account & ECG file deletion. |
| `pin` | `/pin/status`, `/pin/setup`, `/pin/verify`, `/pin/disable` | Authenticated | Optional 6-digit 2-step Verification PIN with 5-attempt / 15-min lockout. |
| `rbac` | `/rbac/profile`, `/manager/*` | `USER` / `MANAGER` / `ADMIN` | Keycloak profile sync and role-gated operations. |
| `admin` | `/admin/users`, `/admin/stats`, role updates | `ADMIN` only | Account management, role assignment, aggregate stats. |
| `predict` | `POST /predict`, `/predict/simulate`, `/predict/lifestyle`, `/predict/lifestyle/simulate`, `/predict/population`, `/predict/population/simulate`, `GET /metrics` | Authenticated (metrics public) | Tri-model inference (UCI 4-Cohort, Cardio 70K, BRFSS 881K), SHAP/TreeSHAP, live What-If Simulation, real benchmark JSON. |
| `ecg` | `POST /ecg` | Authenticated | WFDB `.hea`+`.dat` validation, PyTorch 1D CNN, Grad-CAM heatmap. |
| `report_extract` | `POST /report/extract` | Authenticated | Bounded PDF/image OCR extraction returning editable fields + confidence. |
| `documents` | `POST /documents` | `ADMIN` only | Guideline ingestion, chunking, `all-MiniLM-L6-v2` embedding storage. |
| `chat` | `POST /chat` | Authenticated | Grounded RAG Q&A with cross-encoder reranking & citations. |
| `assistant` | `POST /assistant` | Public / Auth | Lightweight floating CardioAssist help widget with safety guard. |
| `share` | `POST /report/{id}/share`, `GET /report/shares`, `GET /report/shared/{token}`, `DELETE /report/share/{link_id}` | Owner (public token GET) | Expiring read-only single-PDF share links (`X-Robots-Tag: noindex`). *Registered before `history.router` so `/report/shares` matches first.* |
| `history` | `GET /history`, `GET /report/{id}`, `GET /report/{id}/excel`, `GET /history/excel` | Owner only | Paginated user history, ReportLab PDF & OpenPyXL `.xlsx` exports. |
| `realtime` | `GET /realtime/activity-stream` | `MANAGER` / `ADMIN` | Server-Sent Events (SSE) dashboard feed (`2s` snapshot cache, `300s` recycle cap). |

---

## 6. ML, Explainability & RAG Design

### 6.1 Three Live Tabular Screening Engines (`950,965` Cleaned Rows Total)

| Property | Clinical Stress-Test Model | Everyday Vitals Model | Population Survey Model |
| --- | --- | --- | --- |
| **Artifact** | `ml/models/tabular.joblib` (`3.4 MB`) | `ml/models/cardio70k.joblib` (`502 KB`) | `ml/models/brfss.joblib` (`448 KB`) |
| **Version** | `tabular-uci4-soft_voting_ensemble-20261225` | `cardio70k-xgboost-20261225` | `brfss3-xgboost-20261225` |
| **Dataset** | UCI 4-Cohort (`920 → 918` deduped) | Cardio 70K (`70,000 → 68,597` cleaned) | CDC BRFSS 2015+2020+2021 (`882,329 → 881,450`) |
| **Selected Model** | Soft-Voting Ensemble (`LR+SVM+RF+MLP+XGB`) | `XGBClassifier` | `XGBClassifier` |
| **Decision Threshold** | `0.38` (OOF F1) | `0.38` (OOF F1) | `0.18` (OOF F1, `8.64%` base rate) |
| **Held-Out ROC-AUC** | **`0.8924`** (`[0.8422, 0.9348]`) | **`0.8053`** (`[0.7977, 0.8135]`) | **`0.8335`** (`[0.8308, 0.8366]`) |
| **Held-Out F1 / Recall** | `0.8559` / `0.9314` | `0.7412` / `0.8004` | `0.3863` / `0.5524` |
| **Brier Score** | `0.1283` | `0.1791` | `0.0672` |
| **SHAP Engine & Units** | KernelSHAP (**`probability`**) | Native TreeSHAP (**`log-odds`**) | Native TreeSHAP (**`log-odds`**) |

- **Leakage prevention:** Imputation, scaling, and one-hot encoding live inside scikit-learn `Pipeline` objects. Model selection and decision thresholds are chosen purely via 5-fold stratified cross-validation on the training split; held-out test sets are touched once.
- **One-hot recombination:** Encoded category columns (e.g., `cp_0..cp_3`) are summed back into original feature names before ranking the top 5 contributors.

### 6.2 ECG 1D CNN + Grad-CAM (`ml/training/train_ecg.py`)
- Input: 12-lead ECG at 100 Hz (WFDB `.hea` + `.dat`), multi-label classes `NORM`, `MI`, `STTC`, `CD`, `HYP`.
- Official PTB-XL splits: folds 1–8 train, fold 9 validation, fold 10 test.
- Safe loading: `torch.load(..., weights_only=True)` prevents pickle code execution; batched `DataLoader` inference avoids memory spikes.
- Explainability: hooks final `Conv1d` layer (`features[12]`) to produce temporal Grad-CAM importance maps overlaid on the waveform plot.

### 6.3 Guideline RAG Pipeline
1. **Ingestion (`ADMIN` only):** PDF text extraction → overlapping chunks → `all-MiniLM-L6-v2` (384-d) embeddings → `chunks` table with HNSW cosine index.
2. **Retrieval:** Top-K cosine similarity search → `ms-marco-MiniLM-L-6-v2` cross-encoder reranking.
3. **Safety & grounding:** Emergency keyword check runs before retrieval. If max reranked score is below threshold, returns *"I don't know"*. Otherwise, prompts the OpenAI-compatible LLM strictly with retrieved passages and emits `[1]`, `[2]` citations (title + page).

---

## 7. Security & Threat Model

| Threat | Mitigation in CardioAssist |
| --- | --- |
| Direct API bypass | FastAPI and PostgreSQL publish **zero host ports** in `docker-compose.yml`; `X-Internal-Secret` checked via constant-time comparison. |
| Forged roles / privilege escalation | Client roles ignored; `resolveRequestAuth` reads server-verified `HttpOnly` cookie or RS256 JWKS JWT. Users cannot self-assign `manager` or `admin`. |
| Credential stuffing / brute force | Argon2id password & PIN hashing; 5-attempt lockout on OTP and Verification PIN (15-min cooldown); per-IP/user rate limiting (`RATE_LIMIT_PER_MINUTE`). |
| CSRF & XSS | SameSite `HttpOnly` cookies (`Secure` when HTTPS), OAuth `state` CSRF cookie, strict Origin checks on mutating proxy routes, hardened CSP (no `'unsafe-eval'` in production), `Permissions-Policy`. |
| Malicious file uploads | Bounded reads (`max_bytes + 1`), extension/MIME validation, `.hea` signal filename path-traversal sanitization, `torch.load(..., weights_only=True)`. |
| Formula / markup injection in exports | ReportLab `_safe_text()` escaping on SHAP table cells and OpenPyXL numeric typing. |
| PHI leakage in logs / links | Structured logger redacts `SENSITIVE_KEYS` (clinical & lifestyle inputs, auth tokens, PINs, share URLs). Share links store SHA-256 hashes only, support instant revocation, and emit `X-Robots-Tag: noindex`. |
| Password reset replay | Reset tokens are SHA-256 hashed, single-use, and resetting invalidates all remaining unused tokens for that user. |

---

## 8. Frontend Architecture & Mobile UX

- **Desktop:** Frame-scaled `1440×1080` Soft Mint Studio hero (`HeroCarousel.tsx`), centered pill navbar (`Navbar.tsx`), full-width charts, tables, and simulators.
- **Mobile (`< lg` / `≤ 820px`):**
  - Sticky frosted top bar + right slide-over drawer (`w-[84vw] max-w-xs`, grouped nav, scroll lock, `Escape` close).
  - Fixed frosted bottom tab dock (`MobileBottomNav.tsx`: `Home`, `History`, center `Check`, `Models`, `More`) with slide-up **More** sheet and safe-area inset padding.
  - Responsive curved hero tiles (`baseW: 272`, `baseH: 330`, `MOBILE_PITCH: 296`, fluid height `clamp(260px, 72vw, 390px)`) with 1:1 drag scaling.
  - **Interactive tile pop-up:** Tapping any tile pauses the carousel and opens a bottom sheet (mobile) or centered modal (desktop) showing real specs, live `stats`, highlights, `1 / 10` stepper, disclaimer, and route CTA.
  - Clearance rules: Floating AI button sits at `bottom-24 lg:bottom-5` on inner pages; `ShareReportButton` popover switches to `fixed inset-x-4 bottom-24` on mobile; tables and ECG SVG plots wrap in `overflow-x-auto`.

---

## 9. Real-Time SSE, Failure Modes & Scalability

### Real-Time Activity Stream (`GET /realtime/activity-stream`)
- Restricted to `MANAGER` / `ADMIN`.
- Uses a `2s` in-memory snapshot cache so multiple open dashboards share a single DB query burst.
- Enforces a `300s` stream recycle cap to prevent unbounded connection pinning behind reverse proxies.

### Graceful Degradation & Failure Modes
- **Missing `pgvector`:** `/health` honestly reports `status: "degraded"`, `pgvector_enabled: false`, `expected_tables_ready: false`; tabular screening, exports, and auth stay operational.
- **Missing PTB-XL weights (`ecg_cnn.pt`):** `/ecg` returns a clear unavailable message rather than fake probabilities.
- **LLM API outage / missing key:** RAG chat reports configuration status; floating assistant falls back cleanly to local guide mode while preserving emergency keyword guards.
- **Database unreachable:** FastAPI fails requests cleanly with `5xx` without leaking DSN or credentials; Next.js surfaces empty/error states.

### Horizontal Scaling Path (Future Growth)
- **Stateless Web & API replicas:** Both Next.js and FastAPI can scale horizontally behind Caddy/load balancer once rate limiting moves from in-memory to **Redis** and ECG uploads move from local Docker volume to **S3/object storage**.
- **Async workers:** Move heavy OCR, PTB-XL inference, and guideline embedding jobs onto a queue (e.g., Celery / BullMQ / Vercel Queues) to keep API p95 latency low.
- **Database:** Enable read replicas for `/metrics` and `/admin` analytics, plus pgBouncer connection pooling and automated daily encrypted backups with tested restores.

---

## 10. Deployment Topologies

| Topology | Entry | Backend / DB | Notes |
| --- | --- | --- | --- |
| **Docker Compose (Self-Hosted Prod)** | Caddy `:443` (TLS) | `web`, `api`, `keycloak`, `pgvector/pgvector:pg16` | Full single-host production stack; zero exposed internal ports. |
| **Vercel + Render + Neon (Cloud Split)** | Vercel CDN (`https://cardioassist-mu.vercel.app`) | `api/Dockerfile.cloud` + `render.yaml` → **Neon Postgres 18 (`pgvector 0.8.7`)** | Neon connected (`long-rice-59082670`), 12 tables initialized & seeded; `12s` `/api/health` timeout handles cold starts. |
| **Local Native Dev (Neon Connected)** | `http://localhost:3000` | `.venv` Uvicorn `:8000` → **Neon Postgres 18 (`pgvector 0.8.7`)** | Verified **`HTTP 200 ok`** with `pgvector_enabled: true`, `expected_tables_ready: true`, and all 3 ML models loaded. |

### CI/CD Pipeline (`.github/workflows/ci.yml`)
Three parallel GitHub Actions jobs (Node 24 native v7 actions):
1. **`api-and-ml`:** installs `api/requirements-ci.txt` (skips CUDA `torch`), compiles Python sources (incl. `train_brfss.py`), runs **`90` pytest unit tests** with isolated temp `UPLOAD_DIR` & CI defaults in `conftest.py`.
2. **`web`:** `npm ci`, `npm run typecheck`, `npm run build`.
3. **`compose-config`:** validates `docker compose config --quiet` with dummy secrets.

---

## 11. Operational Targets & Future Compliance Roadmap
- **Monitoring:** Structured JSON logs (with PHI redaction), container healthchecks in `docker-compose.yml`, `/health` uptime probes; next step is OpenTelemetry traces + Prometheus/Grafana dashboards.
- **Backups:** `./backups` volume mounted into `db`; schedule daily `pg_dump` with retention and periodic restore drills.
- **Clinical & regulatory gap:** Before any real clinical use, models would require prospective external validation, subgroup fairness audits (age/sex/ethnicity), temperature scaling, HIPAA/DPDP Act compliance, BAAs, and regulatory clearance (CDSCO/FDA/CE).
