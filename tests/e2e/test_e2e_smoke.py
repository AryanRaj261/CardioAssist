"""End-to-end smoke test suite against a running CardioAssist server (http://localhost:3000).

Run explicitly with:
  .venv/bin/python tests/e2e/test_e2e_smoke.py
"""
from __future__ import annotations

import http.cookiejar
import json
import sys
import urllib.error
import urllib.request

BASE = "http://localhost:3000"


def make_opener():
    return urllib.request.build_opener(
        urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
    )


def req(opener, method: str, path: str, body: dict | None = None):
    data = json.dumps(body).encode() if body is not None else None
    headers = {"Origin": BASE}
    if data is not None:
        headers["Content-Type"] = "application/json"
    r = urllib.request.Request(BASE + path, data=data, headers=headers, method=method)
    try:
        with opener.open(r, timeout=15) as resp:
            return resp.status, resp.headers, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def main() -> int:
    op = make_opener()

    # 1. Public pages & security headers
    for path in ("/", "/login", "/signup", "/assess?mode=lifestyle", "/metrics", "/unauthorized"):
        st, hdrs, _ = req(op, "GET", path)
        assert st == 200, f"{path} returned {st}"
        assert hdrs.get("Content-Security-Policy"), f"Missing CSP on {path}"
        assert hdrs.get("X-Frame-Options") == "DENY"

    # 2. Auth providers & Demo login
    st, _, raw = req(op, "GET", "/api/auth/providers")
    assert st == 200
    assert json.loads(raw)["demo"] is True

    st, _, raw = req(op, "POST", "/api/auth/demo")
    assert st == 200, f"Demo login failed: {st} {raw.decode()}"

    # 3. Cardio 70K live simulate (stateless) + urgent 112 guard
    vitals = {
        "age_years": 54,
        "gender": 2,
        "height": 172,
        "weight": 82,
        "ap_hi": 138,
        "ap_lo": 86,
        "cholesterol": 2,
        "gluc": 1,
        "smoke": 0,
        "alco": 0,
        "active": 1,
        "chest_pain_now": False,
        "trouble_breathing": False,
    }
    st, _, raw = req(op, "POST", "/api/predict/lifestyle/simulate", vitals)
    assert st == 200, f"70K simulate failed: {st} {raw.decode()}"
    sim = json.loads(raw)
    assert sim["urgent"] is False and sim["assessment_id"] is None
    assert sim["model_version"].startswith("cardio70k-")
    assert len(sim["top_factors"]) == 5

    st, _, raw = req(op, "POST", "/api/predict/lifestyle/simulate", {**vitals, "chest_pain_now": True})
    assert st == 200
    urg = json.loads(raw)
    assert urg["urgent"] is True and "112" in urg["message"]

    # 4. RBAC: demo customer strictly blocked from manager & admin APIs
    assert req(op, "GET", "/api/manager/overview")[0] == 403
    assert req(op, "GET", "/api/admin/overview")[0] == 403
    assert req(op, "PATCH", "/api/auth/profile", {"full_name": "Nope", "role": "admin"})[0] == 422

    # 5. Metrics endpoint includes both live models
    st, _, raw = req(op, "GET", "/api/metrics")
    assert st == 200
    metrics = json.loads(raw)
    assert metrics["tabular"] is not None and metrics["cardio70k"] is not None

    # 6. Logout clears session
    assert req(op, "POST", "/api/auth/logout")[0] == 200
    assert req(op, "GET", "/api/auth/me")[0] == 401

    print("E2E SMOKE SUITE PASSED (all 6 stages green)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
