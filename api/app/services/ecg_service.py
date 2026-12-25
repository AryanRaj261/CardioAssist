"""PTB-XL 100 Hz 12-lead ECG inference service with Grad-CAM.

Loads trained PyTorch weights from ml/models/ecg_cnn.pt. Never returns fake
predictions: raises RuntimeError when the model checkpoint is not yet trained.
"""
from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

ECG_LABELS = ["NORM", "MI", "STTC", "CD", "HYP"]
TARGET_LENGTH = 1000  # 10 seconds at 100 Hz
TARGET_LEADS = 12


def build_ecg_cnn(num_leads: int = TARGET_LEADS, num_classes: int = len(ECG_LABELS)):
    """Build the 1D CNN architecture shared between training and API inference."""
    import torch.nn as nn

    class Ecg1DCNN(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.features = nn.Sequential(
                nn.Conv1d(num_leads, 32, kernel_size=7, padding=3),
                nn.BatchNorm1d(32),
                nn.ReLU(inplace=True),
                nn.MaxPool1d(2),
                nn.Conv1d(32, 64, kernel_size=5, padding=2),
                nn.BatchNorm1d(64),
                nn.ReLU(inplace=True),
                nn.MaxPool1d(2),
                nn.Conv1d(64, 128, kernel_size=5, padding=2),
                nn.BatchNorm1d(128),
                nn.ReLU(inplace=True),
                nn.MaxPool1d(2),
                nn.Conv1d(128, 128, kernel_size=3, padding=1),
                nn.BatchNorm1d(128),
                nn.ReLU(inplace=True),
            )
            self.last_conv = self.features[12]  # final Conv1d(128, 128, k=3)
            self.pool = nn.AdaptiveAvgPool1d(1)
            self.classifier = nn.Sequential(
                nn.Dropout(0.3),
                nn.Linear(128, num_classes),
            )

        def forward(self, x):
            feat = self.features(x)
            pooled = self.pool(feat).squeeze(-1)
            return self.classifier(pooled)

    return Ecg1DCNN()


class EcgInferenceService:
    """Runs multi-label PTB-XL inference + Grad-CAM on a WFDB record."""

    def __init__(self, checkpoint_path: Path) -> None:
        self.checkpoint_path = checkpoint_path
        self._model = None
        self.thresholds: dict[str, float] = {lbl: 0.5 for lbl in ECG_LABELS}
        self.version: str = "unloaded"

    def _ensure_loaded(self) -> None:
        if self._model is not None:
            return
        if not self.checkpoint_path.is_file():
            raise RuntimeError(
                f"ECG model checkpoint not found at '{self.checkpoint_path}'. "
                "Train it with PTB-XL via: python ml/training/train_ecg.py"
            )
        import torch

        ckpt = torch.load(self.checkpoint_path, map_location="cpu", weights_only=True)
        model = build_ecg_cnn()
        model.load_state_dict(ckpt["state_dict"])
        model.eval()
        self._model = model
        self.thresholds = ckpt.get("thresholds", {lbl: 0.5 for lbl in ECG_LABELS})
        self.version = str(ckpt.get("version", "ecg-1d-cnn"))

    def predict_wfdb(self, record_base_path: Path) -> dict[str, Any]:
        import torch
        import wfdb

        self._ensure_loaded()
        record = wfdb.rdrecord(str(record_base_path))
        signal = np.asarray(record.p_signal, dtype=np.float32)  # shape: (T, C)
        if signal.ndim != 2:
            raise ValueError("WFDB signal must be 2D (timesteps x leads).")

        signal = np.nan_to_num(signal, nan=0.0, posinf=0.0, neginf=0.0)
        # Ensure shape (12, 1000)
        signal = signal.T  # (C, T)
        if signal.shape[0] < TARGET_LEADS:
            raise ValueError(
                f"Expected 12-lead ECG record, found {signal.shape[0]} leads."
            )
        signal = signal[:TARGET_LEADS, :]
        if signal.shape[1] >= TARGET_LENGTH:
            signal = signal[:, :TARGET_LENGTH]
        else:
            pad = TARGET_LENGTH - signal.shape[1]
            signal = np.pad(signal, ((0, 0), (0, pad)), mode="constant")

        # Per-lead z-score normalization matching training
        mean = signal.mean(axis=1, keepdims=True)
        std = signal.std(axis=1, keepdims=True) + 1e-6
        norm_signal = (signal - mean) / std

        x = torch.from_numpy(norm_signal).unsqueeze(0)  # (1, 12, 1000)

        activations: list[Any] = []
        gradients: list[Any] = []

        def fwd_hook(_module, _inp, out):
            activations.append(out)

        def bwd_hook(_module, _grad_in, grad_out):
            gradients.append(grad_out[0])

        h1 = self._model.last_conv.register_forward_hook(fwd_hook)
        h2 = self._model.last_conv.register_full_backward_hook(bwd_hook)
        try:
            logits = self._model(x)
            probs = torch.sigmoid(logits)[0]
            top_idx = int(torch.argmax(probs).item())
            self._model.zero_grad()
            logits[0, top_idx].backward()

            act = activations[0][0].detach()   # (128, L)
            grad = gradients[0][0].detach()    # (128, L)
            weights = grad.mean(dim=1, keepdim=True)
            cam = torch.relu((weights * act).sum(dim=0))
            cam = torch.nn.functional.interpolate(
                cam.view(1, 1, -1), size=TARGET_LENGTH, mode="linear", align_corners=False
            ).view(-1)
            if float(cam.max()) > 0:
                cam = cam / cam.max()
            gradcam = cam.cpu().numpy().tolist()
            probs_np = probs.detach().cpu().numpy()
        finally:
            h1.remove()
            h2.remove()

        probabilities = {
            lbl: round(float(probs_np[i]), 6) for i, lbl in enumerate(ECG_LABELS)
        }
        predicted_labels = [
            lbl
            for lbl in ECG_LABELS
            if probabilities[lbl] >= float(self.thresholds.get(lbl, 0.5))
        ]
        lead_names = list(record.sig_name[:TARGET_LEADS]) if record.sig_name else [
            f"Lead_{i + 1}" for i in range(TARGET_LEADS)
        ]

        # Downsample plot arrays to 250 points for lightweight browser rendering
        step = 4
        return {
            "labels": predicted_labels,
            "probabilities": probabilities,
            "thresholds": self.thresholds,
            "gradcam_target": ECG_LABELS[top_idx],
            "gradcam": [round(float(v), 4) for v in gradcam[::step]],
            "sampling_rate_hz": float(record.fs),
            "lead_names": lead_names,
            "signals": {
                lead_names[i]: [round(float(v), 4) for v in signal[i, ::step]]
                for i in range(min(3, TARGET_LEADS))  # Leads I, II, III preview
            },
            "model_version": self.version,
        }
