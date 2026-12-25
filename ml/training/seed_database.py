#!/usr/bin/env python3
"""Load real cleaned benchmark datasets and official guideline links into PostgreSQL.

Reuses the exact cleaning logic from ml/train.py and ml/training/train_cardio70k.py:
  - uci_heart_records   -> 918 deduplicated rows across 4 UCI cohorts
  - cardio70k_records   -> 68,597 cleaned rows from cardio_train.csv
  - documents           -> 6 real public cardiovascular guideline references (metadata only)
"""
from __future__ import annotations

import math
import os
import sys
from pathlib import Path

import psycopg

ROOT_DIR = Path(__file__).resolve().parents[2]
ML_DIR = ROOT_DIR / "ml"
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))
if str(ML_DIR) not in sys.path:
    sys.path.insert(0, str(ML_DIR))

from ml.train import COHORT_FILES, load_uci_multicenter
from ml.training.train_cardio70k import load_and_clean

OFFICIAL_GUIDELINES = [
    (
        "AHA/ACC Guideline for the Prevention, Detection, Evaluation, and Management of High Blood Pressure",
        "https://www.ahajournals.org/doi/10.1161/HYP.0000000000000065",
    ),
    (
        "AHA/ACC Guideline on the Management of Blood Cholesterol",
        "https://www.ahajournals.org/doi/10.1161/CIR.0000000000000625",
    ),
    (
        "WHO Cardiovascular Diseases (CVDs) Fact Sheet",
        "https://www.who.int/news-room/fact-sheets/detail/cardiovascular-diseases-(cvds)",
    ),
    (
        "ESC Guidelines on Cardiovascular Disease Prevention in Clinical Practice",
        "https://academic.oup.com/eurheartj/article/42/34/3227/6358713",
    ),
    (
        "NHLBI — What Is Coronary Heart Disease?",
        "https://www.nhlbi.nih.gov/health/coronary-heart-disease",
    ),
    (
        "CDC — Preventing Heart Disease",
        "https://www.cdc.gov/heart-disease/prevention/index.html",
    ),
]


def _resolve_dsn() -> str:
    env_url = os.environ.get("DATABASE_URL", "")
    if env_url:
        return env_url.replace("postgresql+psycopg://", "postgresql://")
    env_file = ROOT_DIR / ".env"
    if env_file.is_file():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if line.startswith("DATABASE_URL="):
                val = line.split("=", 1)[1].strip()
                return val.replace("postgresql+psycopg://", "postgresql://")
    return "postgresql://cardioassist@127.0.0.1:5432/cardioassist"


def _val(v, as_int: bool = False):
    if v is None:
        return None
    if isinstance(v, float) and math.isnan(v):
        return None
    return int(round(float(v))) if as_int else float(v)


def main() -> int:
    dsn = _resolve_dsn()
    raw_dir = ROOT_DIR / "ml" / "data" / "raw"
    cardio_csv = raw_dir / "cardio_train.csv"

    print("Loading & cleaning UCI 4-Cohort dataset...")
    X_uci, y_uci, cohorts_uci, stats_uci = load_uci_multicenter(raw_dir, list(COHORT_FILES.keys()))
    print(f"  UCI cleaned: {stats_uci['rows_after_dedup']} rows (dupes removed={stats_uci['duplicates_removed']})")

    print("Loading & cleaning Cardio 70K dataset...")
    X_70k, y_70k, stats_70k = load_and_clean(cardio_csv)
    print(
        f"  Cardio 70K cleaned: {stats_70k['rows_after_cleaning']:,} rows "
        f"(dupes={stats_70k['duplicates_removed']}, outliers={stats_70k['outliers_removed']:,})"
    )

    with psycopg.connect(dsn) as conn:
        with conn.cursor() as cur:
            # 1. Reload uci_heart_records inside transaction
            cur.execute("TRUNCATE TABLE uci_heart_records RESTART IDENTITY;")
            with cur.copy(
                "COPY uci_heart_records (cohort, age, sex, cp, trestbps, chol, fbs, restecg, "
                "thalach, exang, oldpeak, slope, ca, thal, target) FROM STDIN"
            ) as copy:
                for i in range(len(X_uci)):
                    r = X_uci.iloc[i]
                    copy.write_row(
                        (
                            str(cohorts_uci[i]),
                            _val(r["age"]),
                            _val(r["sex"], True),
                            _val(r["cp"], True),
                            _val(r["trestbps"]),
                            _val(r["chol"]),
                            _val(r["fbs"], True),
                            _val(r["restecg"], True),
                            _val(r["thalach"]),
                            _val(r["exang"], True),
                            _val(r["oldpeak"]),
                            _val(r["slope"], True),
                            _val(r["ca"]),
                            _val(r["thal"]),
                            int(y_uci[i]),
                        )
                    )

            # 2. Reload cardio70k_records inside transaction
            cur.execute("TRUNCATE TABLE cardio70k_records RESTART IDENTITY;")
            with cur.copy(
                "COPY cardio70k_records (age_years, gender, height, weight, ap_hi, ap_lo, "
                "bmi, pulse_pressure, cholesterol, gluc, smoke, alco, active, cardio) FROM STDIN"
            ) as copy:
                cols = [
                    "age_years",
                    "gender",
                    "height",
                    "weight",
                    "ap_hi",
                    "ap_lo",
                    "bmi",
                    "pulse_pressure",
                    "cholesterol",
                    "gluc",
                    "smoke",
                    "alco",
                    "active",
                ]
                for row_vals, target in zip(X_70k[cols].itertuples(index=False, name=None), y_70k, strict=True):
                    copy.write_row(
                        (
                            float(row_vals[0]),
                            int(row_vals[1]),
                            float(row_vals[2]),
                            float(row_vals[3]),
                            float(row_vals[4]),
                            float(row_vals[5]),
                            float(row_vals[6]),
                            float(row_vals[7]),
                            int(row_vals[8]),
                            int(row_vals[9]),
                            int(row_vals[10]),
                            int(row_vals[11]),
                            int(row_vals[12]),
                            int(target),
                        )
                    )

            # 3. Upsert official guideline reference metadata (no duplicates on re-run)
            inserted_docs = 0
            for title, url in OFFICIAL_GUIDELINES:
                cur.execute("SELECT 1 FROM documents WHERE title = %s", (title,))
                if cur.fetchone() is None:
                    cur.execute(
                        "INSERT INTO documents (title, source_url) VALUES (%s, %s)",
                        (title, url),
                    )
                    inserted_docs += 1

        conn.commit()
    print(f"Seed complete! Inserted {inserted_docs} new guideline reference(s) into documents.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
