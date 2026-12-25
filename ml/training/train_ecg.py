#!/usr/bin/env python3
"""Train a PyTorch 1D CNN on PTB-XL (100 Hz, 12-lead ECG) for multi-label classification.

Superclasses: NORM, MI, STTC, CD, HYP
Official PTB-XL split:
  Folds 1-8  -> train
  Fold  9    -> validation (early stopping + per-class threshold tuning)
  Fold  10   -> held-out test (evaluated exactly once)

Outputs:
  ml/models/ecg_cnn.pt
  ml/models/ecg_metrics.json

Dataset download: https://physionet.org/content/ptb-xl/1.0.3/
"""
from __future__ import annotations

import argparse
import ast
import json
import sys
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
from sklearn.calibration import calibration_curve
from sklearn.metrics import (
    brier_score_loss,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)

ROOT_DIR = Path(__file__).resolve().parents[2]
API_DIR = ROOT_DIR / "api"
if str(API_DIR) not in sys.path:
    sys.path.insert(0, str(API_DIR))

from app.services.ecg_service import ECG_LABELS, TARGET_LEADS, TARGET_LENGTH, build_ecg_cnn


def load_ptbxl_metadata(ptbxl_dir: Path) -> tuple[pd.DataFrame, np.ndarray]:
    db_csv = ptbxl_dir / "ptbxl_database.csv"
    scp_csv = ptbxl_dir / "scp_statements.csv"
    if not db_csv.is_file() or not scp_csv.is_file():
        raise FileNotFoundError(
            f"PTB-XL metadata files not found under '{ptbxl_dir}'. "
            "Download PTB-XL v1.0.3 from PhysioNet and extract it there."
        )

    df = pd.read_csv(db_csv, index_col="ecg_id")
    df["scp_codes"] = df["scp_codes"].apply(ast.literal_eval)
    scp = pd.read_csv(scp_csv, index_col=0)
    scp = scp[scp["diagnostic"] == 1]

    def aggregate_superclass(codes: dict[str, float]) -> list[str]:
        found = set()
        for key in codes:
            if key in scp.index:
                sc = scp.loc[key, "diagnostic_class"]
                if sc in ECG_LABELS:
                    found.add(sc)
        return sorted(found)

    df["superclass"] = df["scp_codes"].apply(aggregate_superclass)
    labels = np.zeros((len(df), len(ECG_LABELS)), dtype=np.float32)
    for row_idx, classes in enumerate(df["superclass"]):
        for c in classes:
            labels[row_idx, ECG_LABELS.index(c)] = 1.0
    return df, labels


def load_signals(ptbxl_dir: Path, filenames: list[str]) -> np.ndarray:
    import wfdb

    signals = np.zeros((len(filenames), TARGET_LEADS, TARGET_LENGTH), dtype=np.float32)
    for i, rel in enumerate(filenames):
        rec = wfdb.rdrecord(str(ptbxl_dir / rel))
        sig = np.nan_to_num(np.asarray(rec.p_signal, dtype=np.float32), 0.0).T
        sig = sig[:TARGET_LEADS, :TARGET_LENGTH]
        if sig.shape[1] < TARGET_LENGTH:
            sig = np.pad(sig, ((0, 0), (0, TARGET_LENGTH - sig.shape[1])), mode="constant")
        mean = sig.mean(axis=1, keepdims=True)
        std = sig.std(axis=1, keepdims=True) + 1e-6
        signals[i] = (sig - mean) / std
    return signals


def evaluate_multilabel(
    y_true: np.ndarray, y_prob: np.ndarray, thresholds: dict[str, float]
) -> dict[str, Any]:
    per_class: dict[str, Any] = {}
    aucs = []
    f1s = []
    for i, label in enumerate(ECG_LABELS):
        t = thresholds[label]
        preds = (y_prob[:, i] >= t).astype(int)
        yt = y_true[:, i].astype(int)
        auc = float(roc_auc_score(yt, y_prob[:, i])) if len(np.unique(yt)) > 1 else None
        f1 = float(f1_score(yt, preds, zero_division=0))
        if auc is not None:
            aucs.append(auc)
        f1s.append(f1)
        prob_true, prob_pred = calibration_curve(yt, y_prob[:, i], n_bins=8, strategy="quantile")
        per_class[label] = {
            "threshold": round(t, 4),
            "recall": round(float(recall_score(yt, preds, zero_division=0)), 4),
            "precision": round(float(precision_score(yt, preds, zero_division=0)), 4),
            "f1": round(f1, 4),
            "roc_auc": round(auc, 4) if auc is not None else None,
            "brier_score": round(float(brier_score_loss(yt, y_prob[:, i])), 4),
            "confusion_matrix": confusion_matrix(yt, preds).tolist(),
            "calibration_curve": {
                "mean_predicted_probability": [round(float(x), 4) for x in prob_pred],
                "fraction_of_positives": [round(float(x), 4) for x in prob_true],
            },
        }
    return {
        "macro_roc_auc": round(float(np.mean(aucs)), 4) if aucs else None,
        "macro_f1": round(float(np.mean(f1s)), 4),
        "per_class": per_class,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Train PTB-XL 1D CNN ECG classifier.")
    parser.add_argument("--ptbxl-dir", type=Path, required=True)
    parser.add_argument("--epochs", type=int, default=20)
    parser.add_argument("--batch-size", type=int, default=64)
    parser.add_argument("--lr", type=float, default=1e-3)
    parser.add_argument("--model-out", type=Path, default=ROOT_DIR / "ml" / "models" / "ecg_cnn.pt")
    parser.add_argument("--metrics-out", type=Path, default=ROOT_DIR / "ml" / "models" / "ecg_metrics.json")
    args = parser.parse_args()

    import torch
    from torch.utils.data import DataLoader, TensorDataset

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    df, labels = load_ptbxl_metadata(args.ptbxl_dir)
    # Keep only rows that carry at least one diagnostic superclass label.
    has_label = labels.sum(axis=1) > 0
    df = df.loc[has_label].copy()
    labels = labels[has_label]

    train_mask = df["strat_fold"].between(1, 8).to_numpy()
    val_mask = (df["strat_fold"] == 9).to_numpy()
    test_mask = (df["strat_fold"] == 10).to_numpy()

    X_train = load_signals(args.ptbxl_dir, df.loc[train_mask, "filename_lr"].tolist())
    X_val = load_signals(args.ptbxl_dir, df.loc[val_mask, "filename_lr"].tolist())
    X_test = load_signals(args.ptbxl_dir, df.loc[test_mask, "filename_lr"].tolist())
    y_train, y_val, y_test = labels[train_mask], labels[val_mask], labels[test_mask]

    train_loader = DataLoader(
        TensorDataset(torch.from_numpy(X_train), torch.from_numpy(y_train)),
        batch_size=args.batch_size,
        shuffle=True,
    )
    val_loader = DataLoader(
        TensorDataset(torch.from_numpy(X_val)),
        batch_size=args.batch_size,
        shuffle=False,
    )
    test_loader = DataLoader(
        TensorDataset(torch.from_numpy(X_test)),
        batch_size=args.batch_size,
        shuffle=False,
    )

    def _predict_batched(loader: DataLoader) -> np.ndarray:
        model.eval()
        chunks: list[np.ndarray] = []
        with torch.no_grad():
            for (xb,) in loader:
                chunks.append(torch.sigmoid(model(xb.to(device))).cpu().numpy())
        return np.concatenate(chunks, axis=0)

    model = build_ecg_cnn().to(device)
    criterion = torch.nn.BCEWithLogitsLoss()
    optimizer = torch.optim.AdamW(model.parameters(), lr=args.lr, weight_decay=1e-4)

    best_auc = -1.0
    best_state: dict[str, Any] | None = None

    for epoch in range(1, args.epochs + 1):
        model.train()
        total_loss = 0.0
        for xb, yb in train_loader:
            xb, yb = xb.to(device), yb.to(device)
            optimizer.zero_grad()
            loss = criterion(model(xb), yb)
            loss.backward()
            optimizer.step()
            total_loss += float(loss.item()) * len(xb)

        val_probs = _predict_batched(val_loader)
        val_auc = float(
            np.mean(
                [
                    roc_auc_score(y_val[:, i], val_probs[:, i])
                    for i in range(len(ECG_LABELS))
                    if len(np.unique(y_val[:, i])) > 1
                ]
            )
        )
        print(f"Epoch {epoch:02d}/{args.epochs} | loss={total_loss / len(X_train):.4f} | val_macro_auc={val_auc:.4f}")
        if val_auc > best_auc:
            best_auc = val_auc
            best_state = {k: v.cpu().clone() for k, v in model.state_dict().items()}

    if best_state is None:
        raise RuntimeError("Training did not produce a valid checkpoint.")

    model.load_state_dict(best_state)
    val_probs = _predict_batched(val_loader)
    test_probs = _predict_batched(test_loader)

    # Tune per-class thresholds on fold 9 validation ONLY.
    thresholds: dict[str, float] = {}
    for i, label in enumerate(ECG_LABELS):
        best_t, best_f1 = 0.5, -1.0
        for t in np.linspace(0.2, 0.8, 61):
            score = f1_score(y_val[:, i], (val_probs[:, i] >= t).astype(int), zero_division=0)
            if score > best_f1:
                best_f1 = score
                best_t = float(t)
        thresholds[label] = round(best_t, 4)

    test_metrics = evaluate_multilabel(y_test, test_probs, thresholds)
    version = f"ecg-1dcnn-ptbxl-{datetime.now(timezone.utc).strftime('%Y%m%d')}"

    args.model_out.parent.mkdir(parents=True, exist_ok=True)
    torch.save(
        {
            "state_dict": best_state,
            "thresholds": thresholds,
            "labels": ECG_LABELS,
            "sampling_rate_hz": 100,
            "version": version,
        },
        args.model_out,
    )

    report = {
        "model_version": version,
        "architecture": "1D CNN (4 Conv1d blocks + AdaptiveAvgPool1d + Dropout + Linear)",
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset": "PTB-XL 100 Hz 12-lead ECG",
        "split": {
            "train_folds": "1-8",
            "val_fold": 9,
            "test_fold": 10,
            "train_records": int(len(X_train)),
            "val_records": int(len(X_val)),
            "test_records": int(len(X_test)),
        },
        "labels": ECG_LABELS,
        "validation_macro_roc_auc": round(best_auc, 4),
        "held_out_test": test_metrics,
        "disclaimer": (
            "Educational research model only — not approved for clinical ECG interpretation."
        ),
    }
    args.metrics_out.parent.mkdir(parents=True, exist_ok=True)
    args.metrics_out.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(f"Saved ECG model:   {args.model_out} ({version})")
    print(f"Saved ECG metrics: {args.metrics_out} (test macro ROC-AUC={test_metrics['macro_roc_auc']})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
