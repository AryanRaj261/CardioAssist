# CardioAssist Diagrams

## 1. System Architecture Diagram

```mermaid
flowchart LR
    Browser["Browser (User / Admin)"]
    Web["Next.js App Router :3000<br/>UI, Auth Session, API Proxy"]
    API["FastAPI (Internal Network)<br/>Prediction, ECG, Report, RAG, PDF"]
    DB["PostgreSQL + pgvector<br/>(Internal Network)"]
    Models["Saved Models<br/>tabular.joblib, ecg_cnn.pt"]
    LLM["OpenAI-Compatible LLM API<br/>(HTTPS, ENV key)"]

    Browser -->|HTTPS / Cookies| Web
    Web -->|"X-Internal-Secret<br/>X-User-Id / X-User-Role"| API
    API --> DB
    API --> Models
    API --> LLM
```

## 2. Data Flow Diagram

```mermaid
flowchart TD
    A["User Submits Clinical Form / Report PDF"] --> B{"Chest pain or<br/>trouble breathing?"}
    B -->|Yes| C["Immediate Emergency Message<br/>(No Score Shown)"]
    B -->|No| D["Validate Input (Pydantic)<br/>Run sklearn Pipeline + SHAP"]
    D --> E["Save to assessments table<br/>Return Probability + Top 5 SHAP"]
    E --> F["Render SHAP Bar Chart +<br/>Owner-Only PDF Export"]

    G["User Uploads WFDB (.hea + .dat)"] --> H["1D CNN (PTB-XL 100 Hz)<br/>+ Grad-CAM"]
    H --> I["Save to ecg_results table<br/>Plot Waveforms + Heatmap"]

    J["Admin Uploads Guideline PDF"] --> K["Chunk w/ Overlap<br/>Embed (all-MiniLM-L6-v2)"]
    K --> L["Store vector(384) in pgvector"]
    M["User Asks Question"] --> N["Retrieve Top-K +<br/>Cross-Encoder Rerank"]
    N --> O{"Score >= Threshold?"}
    O -->|No| P["Reply: I don't know"]
    O -->|Yes| Q["Grounded LLM Answer<br/>with Citations [1], [2]"]
```

## 3. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
    USERS ||--o{ ASSESSMENTS : creates
    USERS ||--o{ ECG_RESULTS : uploads
    USERS ||--o{ CHATS : asks
    DOCUMENTS ||--o{ CHUNKS : contains

    USERS {
        uuid id PK
        text email UK
        text password_hash
        text role "user | admin"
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
        vector_384 embedding
    }
    CHATS {
        uuid id PK
        uuid user_id FK
        text question
        text answer
        jsonb citations
        timestamptz created_at
    }
```
