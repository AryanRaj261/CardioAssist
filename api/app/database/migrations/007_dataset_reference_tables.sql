-- Migration 007: Real public benchmark reference tables for analytics & SQL inspection
-- Loaded from ml/data/raw/* using the exact same cleaning rules as model training.

CREATE TABLE IF NOT EXISTS uci_heart_records (
    id SERIAL PRIMARY KEY,
    cohort TEXT NOT NULL,
    age DOUBLE PRECISION NOT NULL,
    sex INTEGER,
    cp INTEGER,
    trestbps DOUBLE PRECISION,
    chol DOUBLE PRECISION,
    fbs INTEGER,
    restecg INTEGER,
    thalach DOUBLE PRECISION,
    exang INTEGER,
    oldpeak DOUBLE PRECISION,
    slope INTEGER,
    ca DOUBLE PRECISION,
    thal DOUBLE PRECISION,
    target INTEGER NOT NULL CHECK (target IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_uci_heart_cohort_target
    ON uci_heart_records (cohort, target);

CREATE TABLE IF NOT EXISTS cardio70k_records (
    id SERIAL PRIMARY KEY,
    age_years DOUBLE PRECISION NOT NULL,
    gender INTEGER NOT NULL,
    height DOUBLE PRECISION NOT NULL,
    weight DOUBLE PRECISION NOT NULL,
    ap_hi DOUBLE PRECISION NOT NULL,
    ap_lo DOUBLE PRECISION NOT NULL,
    bmi DOUBLE PRECISION NOT NULL,
    pulse_pressure DOUBLE PRECISION NOT NULL,
    cholesterol INTEGER NOT NULL,
    gluc INTEGER NOT NULL,
    smoke INTEGER NOT NULL,
    alco INTEGER NOT NULL,
    active INTEGER NOT NULL,
    cardio INTEGER NOT NULL CHECK (cardio IN (0, 1))
);

CREATE INDEX IF NOT EXISTS idx_cardio70k_cardio_chol_age
    ON cardio70k_records (cardio, cholesterol, age_years);
