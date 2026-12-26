# CardioAssist

Explainable heart disease risk assistant built as a college major project.
**Educational screening aid only — not a medical diagnosis tool.**

> If you are experiencing chest pain, pressure, shortness of breath, fainting, or sudden weakness, seek emergency medical care immediately.

## Architecture

```text
Browser
  -> Next.js (App Router, TypeScript, Tailwind CSS) :3000  [ONLY PUBLIC SERVICE]
       -> FastAPI (internal Docker network http://api:8000)
            -> Model files (./ml/models mounted read-only)
            -> PostgreSQL + pgvector (internal Docker network db:5432)
            -> OpenAI-compatible LLM API (configured via .env)
```

Next.js authenticates users and proxies requests to FastAPI with:
- `X-User-Id`: verified user UUID
- `X-Internal-Secret`: shared secret verified with constant-time comparison

Neither FastAPI nor PostgreSQL publishes ports to the host in `docker-compose.yml`.

## Repository Structure

```text
web/                        Next.js 15.5 frontend (App Router, TS, Tailwind)
  src/app/                  Pages (/assess, /metrics, /pricing, /ecg, /chat,
                            /report-reader, /history, /profile, /admin, /manager)
    api/                    49 BFF proxy routes (auth, CSRF, X-Internal-Secret)
  src/components/           30 focused UI components (HeroCarousel, PricingShowcase,
                            MobileBottomNav, PopulationScreening, ShapChart, etc.)
  src/lib/                  Shared auth, session cookie, CSRF, JWT/JWKS, proxy helpers
  public/                   Static SVG brand mark

api/                        FastAPI backend (internal only in Docker; cloud via render.yaml)
  app/core/                 Config (cloud Postgres URL normalization), logging (PHI redaction),
                            security (Argon2id, HMAC/secret), Keycloak RS256 JWKS
  app/database/             init.sql + migrations 002–007 + SQLAlchemy models & session
  app/routers/              14 routers (auth, pin, rbac, admin, predict, ecg, report_extract,
                            documents, chat, assistant, share, history, realtime, health)
  app/schemas/              Pydantic validation schemas (clinical, lifestyle, BRFSS, health)
  app/services/             SHAP/TreeSHAP predictor, ECG CNN/Grad-CAM, OCR, RAG, PDF/Excel, email
  Dockerfile / Dockerfile.cloud   Full Docker image / lightweight Render cloud image

ml/                         Machine learning pipelines & real saved artifacts
  train.py                  UCI 4-Cohort (918 rows) -> ml/models/tabular.joblib
  training/
    train_cardio70k.py      Cardio 70K (68,597 rows) -> ml/models/cardio70k.joblib
    train_brfss.py          CDC BRFSS 3-Cohort (881,450 rows) -> ml/models/brfss.joblib
    train_ecg.py            PTB-XL 100 Hz 1D CNN + Grad-CAM trainer
    seed_database.py        Loads cleaned reference datasets & 6 guidelines into Postgres
  evaluation/               RAG 30-question eval script & benchmark set
  models/                   Saved joblib artifacts & real evaluation metrics JSON
  data/raw/                 Gitignored raw CSV datasets

docs/                       SYSTEM_DESIGN.md, PROJECT_REPORT_OUTLINE.md, KEYCLOAK_SETUP.md
  diagrams/                 Updated architecture, data-flow & 12-table ER diagrams
  guidelines/               Optional guideline PDFs for RAG ingestion

keycloak/                   Optional Keycloak 26 realm configuration
scripts/                    PostgreSQL backup.sh / restore.sh helpers
tests/
  unit/                     90 pytest unit tests (run cleanly with zero .env)
  e2e/                      6-stage live E2E smoke suite
docker-compose.yml          Production stack (Caddy + Next.js + FastAPI + Keycloak + pgvector)
render.yaml                 One-click Render Blueprint for lightweight cloud FastAPI
Caddyfile / .env.example    TLS reverse proxy & environment template
LICENSE / README.md         Copyright notice & quick-start guide
```

## Live Links

- **GitHub Repository:** https://github.com/AryanRaj261/CardioAssist *(CI: `3/3` jobs green, `0` warnings)*
- **Vercel Frontend:** https://cardioassist-mu.vercel.app *(deploy `api/` + PostgreSQL + `pgvector` externally and set Vercel env vars to connect live auth/ML)*

## Build Phases

1. **Folders, Docker and database** *(done — 7 SQL migrations + `ml/training/seed_database.py`)*
2. **Tabular training (3 live models · `950,965` cleaned rows)** *(done — UCI 4-Cohort `918` + Cardio 70K `68,597` + CDC BRFSS 3-Cohort `881,450` with SHAP/TreeSHAP)*
3. **Prediction & simulation APIs** *(done — `/predict`, `/predict/lifestyle`, `/predict/population` + stateless `/simulate`)*
4. **Auth, SSO, 2-Step PIN & RBAC** *(done — Password, 6-digit OTP, Magic Link, Google/GitHub OAuth 2.0, Keycloak 26 OIDC PKCE + RS256 JWKS, 6-digit Argon2id Verification PIN, `USER` / `MANAGER` / `ADMIN`)*
5. **ECG model and page (PTB-XL 1D CNN + Grad-CAM)** *(code ready with batched DataLoader & `weights_only=True` — train with PhysioNet PTB-XL)*
6. **Lab report reader (PDF/image OCR + confirmation)** *(done — extracts systolic/diastolic BP, height, weight, cholesterol, glucose, max HR, oldpeak, ca)*
7. **RAG chat (pgvector + cross-encoder reranking + citations)** *(code ready — requires `pgvector`, guideline PDFs & `LLM_API_KEY`)*
8. **Exports, Real-Time Feed & Doctor Share Links** *(done — ReportLab PDF, OpenPyXL `.xlsx` with charts, SSE live Admin/Manager feed, expiring single-PDF share links)*
9. **Unit & E2E tests** *(done — `84` pytest unit tests passing even without `.env`, `6/6` live E2E smoke suite)*
10. **Mobile UX, CI/CD & Documentation** *(done — mobile bottom dock & slide-over drawer, interactive hero tile properties pop-up/sheet, light/dark themes, GitHub Actions Node 24 native v7, Vercel auto-deploy, `docs/KEYCLOAK_SETUP.md`, `docs/PROJECT_REPORT_OUTLINE.md`)*

## Mobile & Interactive UI

- **Bottom navigation dock (`MobileBottomNav.tsx`):** Fixed frosted-glass 5-tab bar on `< lg` screens (`Home`, `History`, center `Check` CTA, `Models`, `More`) with a slide-up **More** sheet for Lab Reader, ECG, Chat, About, Profile/PIN, role-gated Manager/Admin links, theme toggle, and session controls.
- **Sticky top bar & slide-over drawer (`Navbar.tsx`):** Centered pill navigation on desktop and a smooth right slide-over drawer on mobile with grouped sections, scroll lock, and `Escape` close.
- **Curved hero carousel & tile pop-up (`HeroCarousel.tsx`):** Responsive mobile tile sizing with a translucent graphic well, swipe/drag/arrow controls, and a tap-to-open **properties modal/sheet** displaying real model specs, live `stats` metrics, key highlights, prev/next stepper (`1 / 10`), and educational disclaimer.
- **Viewport clearance:** Safe-area inset support, light/dark themes, floating AI assistant widget lifted above the mobile dock on inner pages, and mobile-safe fixed bottom share popover (`ShareReportButton.tsx`).

## Real Trained Tabular Models

CardioAssist serves **two live screening models** with real SHAP explanations, side-by-side `/metrics` comparisons, and dual PDF/Excel exports.

### 1. Clinical Stress-Test Model — UCI 4-Cohort (`ml/models/tabular_metrics.json`)

- **Dataset:** Combined 4-cohort **UCI Heart Disease Multi-Center** (Cleveland 303 + Hungarian 294 + Switzerland 123 + VA 200 = **920 raw → 918 deduplicated rows**, cleaned 172 `chol<=0` & 1 `trestbps<=0` sentinels; 734 train / 184 held-out test)
- **5-Fold Stratified CV (8 models, train split only, `skipped_models: []`):**
  - `soft_voting_ensemble` (LR+SVM+RF+MLP+XGB): OOF ROC-AUC **`0.8900`**, F1 `0.8371`, Brier **`0.1321`** *(selected, threshold `0.38`)*
  - `random_forest`: OOF ROC-AUC `0.8862`, F1 `0.8438`, Brier `0.1364`
  - `svm_rbf`: OOF ROC-AUC `0.8854`, F1 `0.8315`, Brier `0.1352`
  - `xgboost`: OOF ROC-AUC `0.8849`, F1 `0.8377`, Brier `0.1356`
  - `logistic_regression`: OOF ROC-AUC `0.8838`, F1 `0.8321`, Brier `0.1383`
  - `gradient_boosting`: OOF ROC-AUC `0.8828`, F1 `0.8308`, Brier `0.1371`
  - `extra_trees`: OOF ROC-AUC `0.8754`, F1 `0.8394`, Brier `0.1408`
  - `mlp_neural_net`: OOF ROC-AUC `0.8641`, F1 `0.8356`, Brier `0.1493`
- **Held-Out Test (`n=184`):** ROC-AUC **`0.8924`** (95% CI `[0.8422, 0.9348]`), F1 **`0.8559`**, Recall **`0.9314`**, Precision **`0.7917`**, Brier **`0.1283`**
- **Per-Cohort Test Breakdown:** Cleveland AUC **`0.9686`** (`n=61`, Rec `1.000`) · Hungarian AUC **`0.8456`** (`n=58`) · VA AUC **`0.7500`** (`n=40`) · Switzerland AUC **`0.7174`** (`n=25`)

### 2. Everyday Vitals Model — Cardio 70K (`ml/models/cardio70k_metrics.json`)

- **Dataset:** Public **Cardiovascular Disease Dataset** (`cardio_train.csv`, **70,000 raw → 68,597 cleaned rows**; 24 duplicates and 1,379 impossible BP/height/weight outliers removed; 54,877 train / 13,720 held-out test, positive rate `49.48%`)
- **Features (13):** `age_years`, `height`, `weight`, `ap_hi`, `ap_lo`, `bmi`, `pulse_pressure`, `gender`, `cholesterol`, `gluc`, `smoke`, `alco`, `active`
- **5-Fold Stratified CV (5 models, train split only):**
  - `xgboost`: OOF ROC-AUC **`0.8003`**, F1 **`0.7388`**, Rec `0.7954`, Prec **`0.6897`**, Brier **`0.1808`** *(selected, threshold `0.38`, `cardio70k-xgboost-20261225`)*
  - `hist_gradient_boosting`: OOF ROC-AUC `0.8000`, F1 `0.7378`, Rec `0.8139`, Prec `0.6748`, Brier `0.1809`
  - `random_forest`: OOF ROC-AUC `0.7997`, F1 `0.7372`, Rec `0.8186`, Prec `0.6705`, Brier `0.1812`
  - `mlp_neural_net`: OOF ROC-AUC `0.7986`, F1 `0.7369`, Rec `0.8186`, Prec `0.6700`, Brier `0.1817`
  - `logistic_regression`: OOF ROC-AUC `0.7916`, F1 `0.7332`, Rec `0.8180`, Prec `0.6644`, Brier `0.1868`
- **Held-Out Test (`n=13,720`):** ROC-AUC **`0.8053`** (95% CI **`[0.7977, 0.8135]`**), F1 **`0.7412`**, Recall **`0.8004`**, Precision **`0.6902`**, Brier **`0.1791`**
- **Explainability:** Exact native XGBoost TreeSHAP (`pred_contribs=True`, `log-odds` units) on `POST /predict/lifestyle`
- **Why Both?** Demonstrates the bias–variance and dataset-size tradeoff across three benchmarks: single-center Cleveland (`n=303`, wide CI) → multi-center UCI 4-Cohort (`n=918`, Soft-Voting Ensemble wins) → large-scale Cardio 70K (`n=68,597`, XGBoost wins with tight `±0.008` 95% CI).

### 3. Population Survey Model — CDC BRFSS 3-Cohort (`ml/models/brfss_metrics.json`)

- **Datasets Combined (882,329 raw → 881,450 cleaned rows):**
  - **BRFSS 2015** (`heart_disease_health_indicators_BRFSS2015.csv`): 253,096 cleaned rows (pos rate `9.42%`)
  - **BRFSS 2020** (`heart_2020_cleaned.csv`, Zenodo): 319,666 cleaned rows (pos rate `8.56%`)
  - **BRFSS 2021** (`CVD_cleaned.csv`, Alphiree): 308,688 cleaned rows (pos rate `8.09%`)
  - *Note:* Distinct respondents sharing rounded feature tuples are intentionally preserved (no subset deduplication) to keep true population priors (`8.64%`) and probability calibration intact.
- **Harmonized Features (8 universal, zero cohort missingness):** `age_category` (1–13), `bmi`, `general_health` (1–5), `sex`, `diabetes` (0/1/2), `smoking`, `physical_activity`, `heavy_alcohol`
- **5-Fold Stratified CV (4 models, stratified by cohort + target, train split 705,160 rows):**
  - `xgboost`: OOF ROC-AUC **`0.8307`**, F1 **`0.3775`**, Recall **`0.5392`**, Brier **`0.0676`** *(selected, threshold `0.18`, `brfss3-xgboost-20261225`)*
  - `hist_gradient_boosting`: OOF ROC-AUC `0.8305`, F1 `0.3774`, Brier `0.0677`
  - `mlp_neural_net`: OOF ROC-AUC `0.8299`, F1 `0.3767`, Brier `0.0677`
  - `logistic_regression`: OOF ROC-AUC `0.8285`, F1 `0.3755`, Brier `0.0680`
- **Held-Out Test (`n=176,290`):** ROC-AUC **`0.8335`** (95% CI **`[0.8308, 0.8366]`**), F1 **`0.3863`**, Recall **`0.5524`**, Precision **`0.2970`**, Brier **`0.0672`**
- **Per-Cohort Test Breakdown:** BRFSS 2015 AUC **`0.8294`** (`n=50,619`) · BRFSS 2020 AUC **`0.8336`** (`n=63,933`) · BRFSS 2021 AUC **`0.8366`** (`n=61,738`)
- **Explainability:** Exact native XGBoost TreeSHAP (`pred_contribs=True`, `log-odds` units) on `POST /predict/population`

### Retraining

```bash
python ml/train.py                     # UCI 4-Cohort (918 rows)      -> ml/models/tabular.joblib
python ml/training/train_cardio70k.py  # Cardio 70K (68,597 rows)     -> ml/models/cardio70k.joblib
python ml/training/train_brfss.py      # BRFSS 3-Cohort (881,450 rows)-> ml/models/brfss.joblib
```

## Database Tables

- `users(id, email, password_hash, role, pin_hash, pin_enabled, ...)` — `role` is `'user'`, `'manager'`, or `'admin'`
- `assessments(id, user_id, inputs, probability, explanation, model_version, created_at)`
- `ecg_results(id, user_id, file_path, labels, probabilities, created_at)`
- `documents(id, title, source_url)` & `chunks(id, document_id, page, text, embedding vector(384))` *(requires `pgvector`)*
- `chats(id, user_id, question, answer, citations, created_at)`
- `auth_challenges`, `password_reset_tokens`, `report_share_links`, `audit_logs`
- `uci_heart_records` & `cardio70k_records` *(optional reference benchmark tables seeded via `python ml/training/seed_database.py`)*

## Phase 1: Quick Start

```bash
cp .env.example .env
# Edit .env and replace placeholder passwords/secrets (use: openssl rand -hex 32)
docker compose up --build
```

Open `http://localhost:3000` to view the live system health page, or check:

```bash
curl -s http://localhost:3000/api/health | python3 -m json.tool
```

## Safety & Privacy Notes

- Every screening result displays a "not a diagnosis" notice.
- Symptoms such as chest pain or breathing trouble trigger an immediate emergency-care warning.
- Passwords are hashed (Phase 4), uploads are size- and type-limited, API endpoints are rate-limited, records are scoped per user, and request logs redact medical data fields.

## License & Copyright

© 2026 Aryan Raj · CardioAssist. All rights reserved. See [LICENSE](LICENSE) for details. Third-party datasets (UCI Heart Disease, Cardio 70K, PTB-XL) and open-source packages remain under their respective licenses.
