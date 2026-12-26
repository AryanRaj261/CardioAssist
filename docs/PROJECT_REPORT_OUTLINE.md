# CardioAssist — Project Report Outline

## Title Page
- **Title:** CardioAssist: An Explainable Multi-Modal Heart Disease Risk Screening Assistant
- **Disclaimer:** Educational screening aid only — not a medical diagnosis tool.

## Chapter 1: Introduction
1.1 Background and clinical motivation for explainable cardiovascular risk screening
1.2 Problem statement (black-box predictions, ungrounded chatbots, poor patient interpretability)
1.3 Project objectives and scope
1.4 Ethical boundaries and safety-first design (emergency symptom short-circuit, non-diagnostic disclaimers)

## Chapter 2: Literature Review
2.1 Classical and ensemble ML on UCI Heart Disease datasets
2.2 Deep learning (1D CNN / ResNet) for PTB-XL multi-label ECG classification
2.3 Post-hoc explainability: SHAP (LinearSHAP, TreeSHAP, KernelSHAP) and Grad-CAM for 1D signals
2.4 Retrieval-Augmented Generation (RAG) with dense retrieval and cross-encoder reranking in healthcare

## Chapter 3: System Architecture & Security Design
3.1 Microservice isolation (public Next.js proxy; internal FastAPI and PostgreSQL + pgvector)
3.2 Authentication & authorization (Argon2id hashing, HMAC-signed `HttpOnly` cookies, `X-Internal-Secret`, RBAC for `POST /documents`)
3.3 Privacy hygiene (zero patient-input logging, sanitized 422 validation errors, owner-only history & PDF reports)
3.4 System Design & Diagrams (see [SYSTEM_DESIGN.md](SYSTEM_DESIGN.md) and [architecture.md](diagrams/architecture.md): Architecture, Data Flow, Auth Sequence, ER)

## Chapter 4: Methodology & Implementation
4.1 Tabular model (`ml/train.py`): deduplication, in-pipeline imputation/scaling/OHE, 5-fold stratified CV on training set, threshold tuning on OOF predictions, single held-out test evaluation
4.2 ECG 1D CNN (`ml/training/train_ecg.py`): PTB-XL 100 Hz 12-lead signals, folds 1–8 train / 9 val / 10 test, multi-label BCE loss, Grad-CAM
4.3 Lab report reader (`report_extractor.py`): PyMuPDF PDF extraction + optional Tesseract OCR + mandatory human confirmation table
4.4 Guideline RAG (`rag_service.py`): overlap chunking, `all-MiniLM-L6-v2` (384-d), `pgvector` HNSW cosine index, `ms-marco-MiniLM-L-6-v2` cross-encoder reranking, refusal on low support
4.5 Web frontend (Next.js App Router, Tailwind CSS): desktop pill navigation, mobile frosted bottom dock with slide-up **More** sheet, right slide-over drawer, responsive curved hero carousel with tap-to-open tile properties pop-up/sheet, light/dark themes, safe-area inset support, and PDF/Excel exports (ReportLab & OpenPyXL)

## Chapter 5: Experimental Results
5.1 Dataset-scale progression across three real tabular benchmarks:
   - **Stage 1 — UCI Cleveland (`n=303`):** Single-hospital baseline where regularized Logistic Regression outperformed deeper models (wide test CI due to `n=61` test split).
   - **Stage 2 — UCI 4-Cohort Multi-Center (`ml/models/tabular_metrics.json`, `n=918` after deduplication):**
     - Combined Cleveland (303), Hungarian (294), Switzerland (123), and VA (200); cleaned 172 `chol<=0` and 1 `trestbps<=0` sentinels; stratified by `(cohort, target)` into 734 train / 184 held-out test.
     - Selected model: `tabular-uci4-soft_voting_ensemble-20261225` (`VotingClassifier` of LR+SVM+RF+MLP+XGB, threshold `0.38`) with KernelSHAP explanations in `probability` units (`0.0–1.0`)
     - 5-fold CV OOF (8 models, train split only): `soft_voting_ensemble` ROC-AUC `0.8900` / Brier `0.1321` *(selected)*; `random_forest` `0.8862`; `svm_rbf` `0.8854`; `xgboost` `0.8849`; `logistic_regression` `0.8838`; `gradient_boosting` `0.8828`; `extra_trees` `0.8754`; `mlp_neural_net` `0.8641`.
     - Held-out test (`n=184`): ROC-AUC **`0.8924`** (95% bootstrap CI `[0.8422, 0.9348]`), F1 **`0.8559`**, Recall **`0.9314`**, Precision **`0.7917`**, Brier **`0.1283`**.
     - Per-cohort test breakdown: Cleveland `n=61` AUC `0.9686` (Recall `1.000`) · Hungarian `n=58` AUC `0.8456` · VA `n=40` AUC `0.7500` · Switzerland `n=25` AUC `0.7174`.
   - **Stage 3 — Cardio 70K Large-Scale Vitals (`ml/models/cardio70k_metrics.json`, `n=68,597` after cleaning):**
     - 70,000 raw rows (`cardio_train.csv`); removed 24 duplicates and 1,379 impossible BP/height/weight outliers; 54,877 train / 13,720 held-out test (positive rate `49.48%`).
     - 13 features: `age_years, height, weight, ap_hi, ap_lo, bmi, pulse_pressure, gender, cholesterol, gluc, smoke, alco, active`.
     - Selected model: `cardio70k-xgboost-20261225` (`XGBClassifier`, threshold `0.38`) with native exact TreeSHAP (`pred_contribs=True`, `log-odds` units).
     - 5-fold CV OOF (5 models): `xgboost` ROC-AUC `0.8003` / F1 `0.7388` / Brier `0.1808` *(selected)*; `hist_gradient_boosting` `0.8000`; `random_forest` `0.7997`; `mlp_neural_net` `0.7986`; `logistic_regression` `0.7916`.
     - Held-out test (`n=13,720`): ROC-AUC **`0.8053`** (95% bootstrap CI **`[0.7977, 0.8135]`**, width `±0.008`), F1 **`0.7412`**, Recall **`0.8004`**, Precision **`0.6902`**, Brier **`0.1791`**.
   - **Key Scientific Finding:** Larger datasets narrow confidence intervals dramatically (`[0.842, 0.935]` → `[0.798, 0.814]`) and shift the winning model family from linear → ensemble → gradient-boosted trees (XGBoost). Lower absolute AUC on Cardio 70K reflects the absence of exercise stress-test features (`cp`, `oldpeak`, `thal`, `ca`) rather than inferior modeling.
   - Live exports: ReportLab PDF (`GET /report/{id}`) and OpenPyXL `.xlsx` with embedded charts (`GET /report/{id}/excel`, `GET /history/excel`) verified for both models.
5.2 ECG 1D CNN results (run `train_ecg.py` with PTB-XL and paste real `ml/models/ecg_metrics.json` fold-10 values; Grad-CAM hooks final `Conv1d` layer `features[12]`)
5.3 RAG retrieval evaluation (run `ml/evaluation/eval_rag.py` across `rag_questions_30.json` and report Hit@4 and MRR)
5.4 Security, real-time features & automated testing:
   - **Authentication & RBAC:** Argon2id password hashing, HMAC-signed `HttpOnly` cookies, 6-digit Email OTP (5-attempt lockout), Magic Links, Google/GitHub OAuth 2.0 (CSRF `state`), optional 6-digit Verification PIN (5-attempt lockout, 15-min cooldown), and Keycloak 26 OIDC PKCE (`S256`) + RS256 JWKS (`USER` / `MANAGER` / `ADMIN` with strict ownership checks).
   - **Real-Time & Sharing:** Server-Sent Events (`/realtime/activity-stream`, `2s` snapshot cache, `300s` recycle cap, `MANAGER`/`ADMIN` only) and expiring SHA-256-hashed single-PDF Doctor Share Links (`15m`/`60m`/`24h`, instant revocation, `X-Robots-Tag: noindex`).
   - **CI/CD & Testing:** `90` pytest unit tests (passing cleanly on fresh clones without `.env`), 6-stage live E2E smoke suite (`tests/e2e/test_e2e_smoke.py`), `49` Next.js API proxy routes with `0` CSRF or IP-forwarding gaps, 7 SQL migrations (`001`–`007`), **Neon Postgres 18 (`pgvector 0.8.7`)** live with `12/12` tables (`HTTP 200 ok`), `render.yaml` / `api/Dockerfile.cloud` blueprint, GitHub Actions (`3/3` green, Node 24 native v7), and live Vercel frontend deployment (`https://cardioassist-mu.vercel.app`).

## Chapter 6: Limitations & Future Work
### Limitations
- **Feature gap vs. dataset scale:** UCI 4-Cohort includes hospital stress-test features (`cp`, `oldpeak`, `ca`, `thal`) but has only 918 rows with high missingness in `ca`/`thal`; Cardio 70K has 68,597 cleaned rows with tight confidence intervals but relies on routine vitals and self-reported lifestyle factors.
- **No external clinical validation:** Models are not cleared/approved as medical devices (FDA/CE/CDSCO).
- **Lab report regex coverage:** Unstructured/scanned reports vary widely; mandatory user confirmation mitigates but does not eliminate OCR errors.
- **ECG dataset dependency:** PTB-XL must be downloaded separately from PhysioNet and trained on GPU/CPU before ECG predictions are enabled.
- **RAG corpus dependency:** Answer quality is strictly bounded by the official guidelines uploaded by admins.

### Future Work
- Add external prospective validation on modern diverse clinical cohorts (e.g., UK Biobank / contemporary hospital EHRs).
- Add temperature scaling / Platt calibration and subgroup fairness audits across age and sex.
- Expand ECG architecture to 1D ResNet-34 / multi-scale attention with 500 Hz support.
- Replace regex report extraction with structured vision-language layout parsing while keeping human confirmation.
- Add multi-turn conversational memory, citation verification scoring, and automated Playwright E2E CI pipeline.

## Chapter 7: Conclusion & References
- Summary of deliverables, educational value, and key references (UCI Heart Disease, PTB-XL PhysioNet, SHAP, Grad-CAM, Sentence-Transformers, pgvector).
