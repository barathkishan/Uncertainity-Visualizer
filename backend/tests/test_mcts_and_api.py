"""End-to-end unit and integration tests for MCTS engine, bounds, SQLite, and WebSockets."""

from __future__ import annotations

import os
import tempfile
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.mcts.custom_policy import CustomPolicyError, compile_custom_selection_policy
from app.mcts.engine import MCTSSession
from app.mcts.stats import (
    WelfordAccumulator,
    beta_credible_interval,
    regularized_incomplete_beta,
    wilson_interval,
)


def test_welford_matches_numpy_exact():
    rng = np.random.default_rng(123)
    samples = np.clip(rng.normal(0.62, 0.21, size=250), 0.0, 1.0)
    acc = WelfordAccumulator()
    for x in samples:
        acc.update(float(x))

    assert acc.count == 250
    assert abs(acc.mean - float(np.mean(samples))) < 1e-12
    assert abs(acc.sample_variance - float(np.var(samples, ddof=1))) < 1e-12
    assert abs(acc.population_variance - float(np.var(samples, ddof=0))) < 1e-12


def test_confidence_bounds_contraction_and_validity():
    lo_small, hi_small = wilson_interval(0.65, 10)
    lo_large, hi_large = wilson_interval(0.65, 400)
    assert 0.0 <= lo_small < hi_small <= 1.0
    assert (hi_large - lo_large) < (hi_small - lo_small) * 0.25

    # Beta(1, 1) uniform prior -> I_x(1, 1) == x and 95% credible interval == [0.025, 0.975]
    assert abs(regularized_incomplete_beta(1.0, 1.0, 0.37) - 0.37) < 1e-7
    b_lo, b_hi, b_var = beta_credible_interval(0.0, 0)
    assert abs(b_lo - 0.025) < 1e-3
    assert abs(b_hi - 0.975) < 1e-3
    assert abs(b_var - (1.0 / 12.0)) < 1e-5


def test_custom_policy_ast_sandbox():
    fn = compile_custom_selection_policy(
        "def selection_score(parent_visits, child_visits, win_rate, variance, c, prior=0.25):\n"
        "    return win_rate - 0.4 * variance + c * sqrt(log(max(2, parent_visits)) / max(1, child_visits))\n"
    )
    score_low_var = fn(100, 20, 0.6, 0.02, 1.4, 0.25)
    score_high_var = fn(100, 20, 0.6, 0.22, 1.4, 0.25)
    assert score_low_var > score_high_var

    for forbidden_snippet in [
        "import os\ndef selection_score(p, n, q, v, c, prior=0.25): return 1.0",
        "def selection_score(p, n, q, v, c, prior=0.25): return (1).__class__",
        "def wrong_name(p, n, q, v, c): return 1.0",
    ]:
        with pytest.raises(CustomPolicyError):
            compile_custom_selection_policy(forbidden_snippet)


def test_mcts_environments_and_tactical_convergence():
    # 1. Deceptive tree should discover hidden optimum Branch B (action 1)
    tree_session = MCTSSession(
        env_id="deceptive_tree",
        preset="coquelin_munos",
        selection_policy="ucb_tuned",
        total_budget=450,
        seed=42,
    )
    snap = tree_session.step_rollouts(450)
    best = max(snap["rootActions"], key=lambda a: a["visits"])
    assert best["action"] == 1
    assert snap["diagnostics"]["visitEntropy"] < 0.85

    # 2. Connect-4 forced tactical defense must concentrate visits on blocking column (Col 3 / action 2)
    c4_session = MCTSSession(
        env_id="connect4",
        preset="endgame_defense",
        selection_policy="ucb1",
        total_budget=400,
        seed=7,
    )
    c4_snap = c4_session.step_rollouts(400)
    by_visits = sorted(c4_snap["rootActions"], key=lambda a: a["visits"], reverse=True)
    c4_best, c4_runner_up = by_visits[0], by_visits[1]
    assert c4_best["action"] == 2
    assert c4_best["visitShare"] > 0.35
    assert c4_best["visits"] >= 2 * c4_runner_up["visits"]

    # 3. GridWorld spatial heatmap records non-zero visits & variance
    gw_session = MCTSSession(
        env_id="gridworld",
        preset="risky_shortcut",
        selection_policy="ucb1",
        total_budget=300,
        seed=19,
    )
    gw_snap = gw_session.step_rollouts(300)
    assert gw_snap["spatialHeatmap"]["supported"] is True
    assert gw_snap["spatialHeatmap"]["cells"][7][0]["visits"] == 300


def test_rest_and_websocket_streaming_lifecycle():
    with tempfile.TemporaryDirectory() as tmpdir:
        os.environ["MCTS_DB_PATH"] = os.path.join(tmpdir, "test_mcts.db")
        with TestClient(app) as client:
            health = client.get("/api/health")
            assert health.status_code == 200
            assert health.json()["status"] == "ok"

            catalog = client.get("/api/catalog").json()
            assert len(catalog["environments"]) == 3
            assert len(catalog["selectionPolicies"]) == 5

            # Synchronous simulation + SQLite persistence
            sim_res = client.post(
                "/api/simulate",
                json={
                    "envId": "deceptive_tree",
                    "preset": "coquelin_munos",
                    "selectionPolicy": "thompson",
                    "totalBudget": 120,
                    "seed": 11,
                    "save": True,
                    "title": "Pytest Thompson Run",
                },
            )
            assert sim_res.status_code == 200
            payload = sim_res.json()
            assert payload["snapshot"]["rollouts"] == 120
            run_id = payload["savedRun"]["id"]

            runs = client.get("/api/runs").json()
            assert any(r["id"] == run_id for r in runs)

            fetched = client.get(f"/api/runs/{run_id}")
            assert fetched.status_code == 200
            assert fetched.json()["title"] == "Pytest Thompson Run"

            # Bi-directional WebSocket streaming & single-step control
            with client.websocket_connect("/ws/mcts") as ws:
                ws.send_json(
                    {
                        "action": "start",
                        "config": {
                            "envId": "gridworld",
                            "preset": "risky_shortcut",
                            "selectionPolicy": "ucb1",
                            "totalBudget": 40,
                            "batchSize": 20,
                            "delayMs": 10,
                            "startPaused": True,
                            "seed": 99,
                        },
                    }
                )
                first_msg = ws.receive_json()
                assert first_msg["type"] == "frame"
                assert first_msg["isRunning"] is False
                assert first_msg["snapshot"]["rollouts"] == 0

                ws.send_json({"action": "step", "count": 15})
                step_msg = ws.receive_json()
                assert step_msg["type"] == "frame"
                assert step_msg["snapshot"]["rollouts"] == 15

                ws.send_json({"action": "save", "title": "WS Saved Snapshot"})
                saved_msg = ws.receive_json()
                assert saved_msg["type"] == "saved"
                assert saved_msg["run"]["rollouts"] == 15


def test_static_dir_resolution(monkeypatch):
    from app.main import _resolve_static_dir

    with tempfile.TemporaryDirectory() as tmpdir:
        index_file = os.path.join(tmpdir, "index.html")
        with open(index_file, "w", encoding="utf-8") as f:
            f.write("<!doctype html><html><body>SPA</body></html>")
        monkeypatch.delenv("VERCEL", raising=False)
        monkeypatch.setenv("MCTS_STATIC_DIR", tmpdir)
        resolved = _resolve_static_dir()
        assert resolved is not None
        assert (resolved / "index.html").is_file()


def test_dos_hardening_and_sandbox_bombs():
    # Reject exponentiation bombs, bit-shifts, containers, and oversized pow()
    dos_snippets = [
        "def selection_score(p, n, q, v, c, prior=0.25): return 9 ** 9 ** 9",
        "def selection_score(p, n, q, v, c, prior=0.25): return 1 << 100000",
        "def selection_score(p, n, q, v, c, prior=0.25): return [1, 2, 3][0]",
        "def selection_score(p, n, q, v, c, prior=0.25): return pow(10, 50)",
        "x = 1\ndef selection_score(p, n, q, v, c, prior=0.25): return 1.0",
    ]
    for snippet in dos_snippets:
        with pytest.raises(CustomPolicyError):
            compile_custom_selection_policy(snippet)


def test_vercel_ndjson_streaming_and_abuse_guards(monkeypatch):
    import json
    from app.db import get_db_path
    from app.security import ResourceProtector

    # 1. Verify VERCEL=1 routes SQLite to /tmp automatically
    monkeypatch.delenv("MCTS_DB_PATH", raising=False)
    monkeypatch.setenv("VERCEL", "1")
    vercel_db = get_db_path()
    assert "mcts_studio.db" in str(vercel_db)
    monkeypatch.delenv("VERCEL", raising=False)

    # 2. Verify Vercel api/index.py ASGI entrypoint imports cleanly
    import importlib.util
    spec = importlib.util.spec_from_file_location("vercel_api_index", "api/index.py")
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert hasattr(mod, "app")

    # 3. Test HTTPS NDJSON streaming + fastForwardTo deterministic stepping + 413 payload cap
    with tempfile.TemporaryDirectory() as tmpdir:
        monkeypatch.setenv("MCTS_DB_PATH", os.path.join(tmpdir, "stream_test.db"))
        with TestClient(app) as client:
            # Security headers & 413 oversized payload rejection
            huge_body = "x" * (30 * 1024)
            too_large = client.post(
                "/api/policies/validate",
                content=huge_body,
                headers={"Content-Type": "application/json"},
            )
            assert too_large.status_code == 413

            health = client.get("/api/health")
            assert health.headers.get("x-content-type-options") == "nosniff"
            assert health.headers.get("x-frame-options") == "DENY"

            # Stream 60 rollouts in batches of 20
            stream_res = client.post(
                "/api/simulate/stream",
                json={
                    "envId": "gridworld",
                    "preset": "risky_shortcut",
                    "selectionPolicy": "ucb_tuned",
                    "totalBudget": 60,
                    "batchSize": 20,
                    "delayMs": 0,
                    "seed": 777,
                },
            )
            assert stream_res.status_code == 200
            lines = [json.loads(line) for line in stream_res.text.strip().splitlines()]
            assert len(lines) >= 3
            assert lines[-1]["isRunning"] is False
            assert lines[-1]["snapshot"]["rollouts"] == 60

            # Deterministic stateless +15 step from rollout 60 -> 75
            step_res = client.post(
                "/api/simulate/stream",
                json={
                    "envId": "gridworld",
                    "preset": "risky_shortcut",
                    "selectionPolicy": "ucb_tuned",
                    "totalBudget": 75,
                    "fastForwardTo": 60,
                    "batchSize": 15,
                    "delayMs": 0,
                    "seed": 777,
                },
            )
            assert step_res.status_code == 200
            step_frames = [json.loads(line) for line in step_res.text.strip().splitlines()]
            assert step_frames[-1]["snapshot"]["rollouts"] == 75

    # 4. Unit-test ResourceProtector rate limit & concurrency slots
    rp = ResourceProtector()
    assert rp.acquire_slot("1.2.3.4") is True
    assert rp.acquire_slot("1.2.3.4") is True
    assert rp.acquire_slot("1.2.3.4") is False  # 3rd concurrent run blocked!
    rp.release_slot("1.2.3.4")
    assert rp.acquire_slot("1.2.3.4") is True
    rp.release_slot("1.2.3.4")
    rp.release_slot("1.2.3.4")

    for _ in range(5):
        ok, _ = rp.check_rate("9.9.9.9", "bucket", limit=5, window_sec=60.0)
        assert ok is True
    ok, retry = rp.check_rate("9.9.9.9", "bucket", limit=5, window_sec=60.0)
    assert ok is False and retry >= 1


