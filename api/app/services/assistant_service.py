"""Live AI Assistant service for CardioAssist.

- Always runs emergency symptom safety detection first (112 in India).
- When LLM_API_KEY is configured, calls the configured OpenAI-compatible LLM.
- When LLM_API_KEY is empty, uses a transparent built-in CardioAssist guide
  powered by real saved model metrics (never fabricates diagnoses or fake LLM output).
"""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any

import httpx

from app.schemas.predict import MEDICAL_NOTICE, URGENT_EMERGENCY_MESSAGE
from app.services.rag_service import contains_emergency_symptoms

SYSTEM_PROMPT = (
    "You are CardioAssist Assistant, an educational heart-health screening helper. "
    "You explain CardioAssist features (risk screening, What-If Simulator, SHAP factors, "
    "lab report reader, 12-lead ECG Grad-CAM, PDF export, and model metrics), "
    "UCI Heart Disease fields, and general heart-health concepts clearly and concisely. "
    "Strict rules: (1) Never diagnose or prescribe medication. "
    "(2) If a user describes chest pain, shortness of breath, or emergency symptoms, "
    "tell them to call 112 (India) or emergency services immediately. "
    "(3) Remind users briefly that CardioAssist is an educational screening aid."
)


def _load_real_tabular_summary(model_dir: Path) -> str:
    sections: list[str] = []

    metrics_path = model_dir / "tabular_metrics.json"
    if metrics_path.is_file():
        try:
            m = json.loads(metrics_path.read_text(encoding="utf-8"))
            test = m["held_out_test"]
            cv = m["cv_comparison"]
            cv_items = [f"{k}: AUC {v['oof_metrics']['roc_auc']:.4f}" for k, v in cv.items()]
            sections.append(
                f"Clinical UCI 4-Cohort ({m['selected_model']}, {m['model_version']}, thr {test['threshold']}): "
                f"held-out test (n={m['split']['test_rows']}) ROC-AUC {test['roc_auc']:.4f}, "
                f"Recall {test['recall']:.4f}, Precision {test['precision']:.4f}, "
                f"F1 {test['f1']:.4f}, Brier {test['brier_score']:.4f}. "
                f"5-fold CV OOF: " + ", ".join(cv_items) + "."
            )
        except Exception:
            sections.append("UCI 4-Cohort saved metrics could not be read.")

    cardio70k_path = model_dir / "cardio70k_metrics.json"
    if cardio70k_path.is_file():
        try:
            m = json.loads(cardio70k_path.read_text(encoding="utf-8"))
            test = m["held_out_test"]
            rows = m.get("dataset", {}).get("rows_after_cleaning", 0)
            sections.append(
                f"Everyday Vitals Cardio 70K ({m['selected_model']}, {m['model_version']}, "
                f"n={rows:,} cleaned, thr {test['threshold']}): "
                f"held-out test (n={m['split']['test_rows']:,}) ROC-AUC {test['roc_auc']:.4f}, "
                f"Recall {test['recall']:.4f}, Precision {test['precision']:.4f}, "
                f"F1 {test['f1']:.4f}, Brier {test['brier_score']:.4f}."
            )
        except Exception:
            sections.append("Cardio 70K saved metrics could not be read.")

    brfss_path = model_dir / "brfss_metrics.json"
    if brfss_path.is_file():
        try:
            m = json.loads(brfss_path.read_text(encoding="utf-8"))
            test = m["held_out_test"]
            rows = m.get("dataset", {}).get("rows_after_cleaning", 0)
            sections.append(
                f"Population Survey BRFSS 3-Cohort ({m['selected_model']}, {m['model_version']}, "
                f"n={rows:,} cleaned, thr {test['threshold']}): "
                f"held-out test (n={m['split']['test_rows']:,}) ROC-AUC {test['roc_auc']:.4f}, "
                f"Recall {test['recall']:.4f}, Precision {test['precision']:.4f}, "
                f"F1 {test['f1']:.4f}, Brier {test['brier_score']:.4f}."
            )
        except Exception:
            sections.append("BRFSS 3-Cohort saved metrics could not be read.")

    if not sections:
        return "Model metrics files are not yet available."
    return "\n".join(sections)


def _local_guide_reply(question: str, model_dir: Path) -> str:
    q = question.lower()

    if any(w in q for w in ("metric", "accuracy", "auc", "f1", "recall", "precision", "model", "score", "xgboost", "mlp", "70k", "cardio", "lifestyle", "brfss", "881", "population")):
        return (
            "Here are CardioAssist's real saved benchmark metrics for all 3 live screening models:\n"
            + _load_real_tabular_summary(model_dir)
            + "\nOpen /metrics to inspect full CV leaderboards, ROC curves, confusion matrices, and calibration plots."
        )

    if any(w in q for w in ("shap", "factor", "explain", "log-odds", "what-if", "what if", "simulator", "slider")):
        return (
            "SHAP (SHapley Additive exPlanations) measures how much each input pushes your screening score up or down relative to the training baseline. "
            "Cardio 70K XGBoost and BRFSS 881K XGBoost report SHAP in log-odds units via exact native TreeSHAP; the UCI 4-Cohort Soft-Voting Ensemble reports probability units via KernelSHAP. "
            "One-hot columns are summed back to the original feature names. "
            "After running a screening on /assess, scroll to the What-If Risk Simulator to drag sliders and watch the score and SHAP bars update live (without saving to your history)."
        )

    if any(w in q for w in ("cp", "chest pain type", "thal", "ca", "oldpeak", "slope", "restecg", "exang", "fbs", "thalach", "trestbps", "chol", "ap_hi", "ap_lo", "bmi", "feature", "input", "code")):
        return (
            "CardioAssist supports 3 screening feature sets on /assess:\n"
            "• Clinical Stress-Test (UCI 4-Cohort, 13 fields): age, sex (0/1), cp (1–4), trestbps, chol, fbs (0/1), restecg (0–2), thalach, exang (0/1), oldpeak, slope (1–3), ca (0–3 optional), thal (3/6/7 optional).\n"
            "• Everyday Vitals (Cardio 70K, 11 inputs + 2 engineered): age_years, gender (1=female, 2=male), height (cm), weight (kg), ap_hi, ap_lo, cholesterol (1–3), gluc (1–3), smoke, alco, active, plus auto-computed BMI and pulse pressure.\n"
            "• Population Survey (BRFSS 3-Cohort, 8 fields, 881,450 rows): age_category (1–13), bmi, general_health (1–5), sex (0/1), diabetes (0/1/2), smoking (0/1), physical_activity (0/1), heavy_alcohol (0/1)."
        )

    if any(w in q for w in ("ecg", "ptb", "grad-cam", "gradcam", "wfdb", ".hea", ".dat")):
        return (
            "On /ecg you can upload a 100 Hz 12-lead WFDB record (.hea + .dat) for multi-label classification across NORM, MI, STTC, CD, and HYP with interactive Grad-CAM shading and lead toggles. "
            "To keep results honest, live ECG inference requires training ml/models/ecg_cnn.pt on PTB-XL via `python3 ml/training/train_ecg.py --ptbxl-dir /path/to/ptb-xl`."
        )

    if any(w in q for w in ("lab", "report", "pdf", "excel", "xlsx", "ocr", "extract", "upload", "download", "history")):
        return (
            "Upload a PDF or PNG/JPEG lab report on /report-reader to extract candidate values (age, BP, cholesterol, fasting glucose, max HR, etc.). "
            "You always review and confirm values before transferring them to /assess. Past screenings are saved privately on /history with inline SHAP inspection, PDF summaries, and Excel (.xlsx) workbooks with embedded charts."
        )

    if any(w in q for w in ("admin", "customer", "role", "login", "account", "sign up", "password")):
        return (
            "Customers only see the screening workspace (/dashboard, /assess, /report-reader, /ecg, /chat, /history, /metrics) and are strictly blocked from /admin and /api/admin/* (HTTP 403). "
            "Administrators can switch freely between the Admin Console (/admin) and the Customer Side (/dashboard). Passwords are hashed with Argon2id."
        )

    if any(w in q for w in ("dark", "light", "theme", "mode")):
        return "Use the sun/moon theme toggle button in the top navigation bar (or hero top bar) to switch between Light (Soft Mint Studio) and Dark (Deep Forest Night) themes. Your preference is saved automatically."

    if any(w in q for w in ("hello", "hi", "hey", "help", "what can you do", "start")):
        return (
            "Hi! I'm the CardioAssist assistant. Ask me about:\n"
            "• How to run a Risk Check (/assess) or What-If Simulator\n"
            "• What SHAP factors or any of the 13 UCI fields mean\n"
            "• Real saved model metrics (ROC-AUC, Recall, F1, CV comparison)\n"
            "• Lab Report Reader, 12-lead ECG Grad-CAM, or PDF exports\n"
            "• Customer vs Admin access roles\n"
            "(Add LLM_API_KEY in .env to enable full open-ended OpenAI-compatible AI replies.)"
        )

    return (
        "I'm currently running in Built-in CardioAssist Guide mode (no LLM_API_KEY is set in .env yet). "
        "I can answer questions about CardioAssist's screening workflow, the 13 UCI input codes, SHAP explanations, What-If Simulator, real model metrics, Lab Reader, ECG Grad-CAM, PDF export, and roles. "
        "Try asking: 'Explain SHAP factors', 'Show model metrics', or 'What do the UCI codes mean?'"
    )


def answer_assistant_message(
    messages: list[dict[str, str]],
    model_dir: Path,
    llm_base_url: str,
    llm_api_key: str,
    llm_model: str,
) -> dict[str, Any]:
    """Reply using emergency check -> live OpenAI-compatible LLM (if configured) -> built-in guide."""
    latest_user = next(
        (m["content"] for m in reversed(messages) if m["role"] == "user"),
        "",
    )

    if contains_emergency_symptoms(latest_user):
        return {
            "urgent": True,
            "mode": "safety_guard",
            "reply": URGENT_EMERGENCY_MESSAGE,
            "notice": MEDICAL_NOTICE,
        }

    if llm_api_key:
        metrics_ctx = _load_real_tabular_summary(model_dir)
        system_msg = f"{SYSTEM_PROMPT}\n\nCurrent real saved model metrics: {metrics_ctx}"
        trimmed = [{"role": m["role"], "content": m["content"]} for m in messages[-8:]]
        endpoint = llm_base_url.rstrip("/") + "/chat/completions"
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(
                endpoint,
                headers={
                    "Authorization": f"Bearer {llm_api_key}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": llm_model,
                    "temperature": 0.25,
                    "messages": [{"role": "system", "content": system_msg}, *trimmed],
                },
            )
            resp.raise_for_status()
            reply = resp.json()["choices"][0]["message"]["content"].strip()
        return {
            "urgent": False,
            "mode": "llm",
            "reply": reply,
            "notice": MEDICAL_NOTICE,
        }

    return {
        "urgent": False,
        "mode": "local_guide",
        "reply": _local_guide_reply(latest_user, model_dir),
        "notice": MEDICAL_NOTICE,
    }
