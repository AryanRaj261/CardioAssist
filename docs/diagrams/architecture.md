# CardioAssist Diagrams

> For the complete system design (requirements, API matrix, ML/RAG architecture, threat model, scaling path, and deployment topologies), see [SYSTEM_DESIGN.md](../SYSTEM_DESIGN.md).

## 1. System Architecture Diagram

```mermaid
flowchart LR
    Browser["Browser (Desktop & Mobile)<br/>Bottom Dock & Tile Sheets"]
    Caddy["Caddy 2.9<br/>TLS :443, Reverse Proxy"]
    Web["Next.js 15.5 App Router :3000<br/>UI, Auth BFF, 47 API Proxy Routes"]
    KC["Keycloak 26.0 (Optional)<br/>OIDC PKCE S256, RS256 JWKS"]
    API["FastAPI (Internal Network)<br/>14 Routers: ML, SHAP, ECG, OCR, RAG, SSE"]
    DB[("PostgreSQL 16 + pgvector<br/>12 Tables + HNSW Index")]
    Models[("Saved Models (ro)<br/>tabular.joblib, cardio70k.joblib,<br/>optional ecg_cnn.pt")]
    LLM["OpenAI-Compatible LLM API<br/>(HTTPS, ENV key)"]

    Browser -->|HTTPS| Caddy
    Caddy --> Web
    Caddy -.->|"/auth/*"| KC
    Web -->|"X-Internal-Secret<br/>X-User-Id / X-User-Role / Bearer JWT"| API
    API --> DB
    API --> Models
    API -.-> LLM
    KC --> DB
```

## 2. Data Flow Diagram

```mermaid
flowchart TD
    A["User Submits Clinical / Lifestyle Form or Lab PDF"] --> B{"Chest pain or<br/>trouble breathing?"}
    B -->|Yes| C["Immediate Emergency Message<br/>112 (India) · No Score Shown"]
    B -->|No| D["Validate Input (Pydantic)<br/>UCI 4-Cohort or Cardio 70K Pipeline"]
    D --> E["Compute Top 5 SHAP Factors<br/>KernelSHAP (prob) / TreeSHAP (log-odds)"]
    E --> F["Save to assessments + audit_logs<br/>(Zero PHI Logged)"]
    F --> G["SHAP Charts, What-If Simulator,<br/>PDF / Excel / Expiring Share Link"]

    H["User Uploads WFDB (.hea + .dat)"] --> I["1D CNN (PTB-XL 100 Hz)<br/>+ Final Conv1d Grad-CAM"]
    I --> J["Save to ecg_results table<br/>Plot Waveforms + Heatmap"]

    K["Admin Uploads Guideline PDF"] --> L["Chunk w/ Overlap<br/>Embed (all-MiniLM-L6-v2)"]
    L --> M["Store vector(384) in pgvector (HNSW)"]
    N["User Asks Question"] --> O["Retrieve Top-K +<br/>Cross-Encoder Rerank"]
    O --> P{"Score >= Threshold?"}
    P -->|No| Q["Reply: I don't know"]
    P -->|Yes| R["Grounded LLM Answer<br/>with Citations [1], [2]"]
```

## 3. Entity-Relationship (ER) Diagram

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
        text password_hash "nullable"
        text keycloak_sub UK "nullable"
        text role "user | manager | admin"
        boolean pin_enabled
        timestamptz created_at
    }
    ASSESSMENTS {
        uuid id PK
        uuid user_id FK
        jsonb inputs
        double probability
        jsonb explanation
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
        integer page
        text text
        vector_384 embedding "HNSW cosine"
    }
    CHATS {
        uuid id PK
        uuid user_id FK
        text question
        text answer
        jsonb citations
        timestamptz created_at
    }
    AUTH_CHALLENGES {
        uuid id PK
        text email
        text purpose "email_otp | magic_link"
        text token_hash
        integer attempts
        timestamptz expires_at
    }
    PASSWORD_RESET_TOKENS {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz used_at
    }
    REPORT_SHARE_LINKS {
        uuid id PK
        uuid assessment_id FK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz revoked_at
    }
    AUDIT_LOGS {
        uuid id PK
        uuid user_id FK
        text action
        timestamptz created_at
    }
    UCI_HEART_RECORDS {
        serial id PK
        text cohort
        double age
        integer target
    }
    CARDIO70K_RECORDS {
        serial id PK
        double age_years
        double ap_hi
        double ap_lo
        integer cardio
    }
```
