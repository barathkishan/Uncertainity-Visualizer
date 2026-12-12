"""FastAPI + WebSocket + Serverless NDJSON Streaming API for Uncertainty Visualizer."""

from __future__ import annotations

import asyncio
import json
import os
import time
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any, AsyncGenerator, Dict, List, Optional

from fastapi import FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from .db import delete_run, get_run, init_db, list_runs, save_run_snapshot
from .mcts.custom_policy import (
    POLICY_TEMPLATES,
    CustomPolicyError,
    compile_custom_selection_policy,
)
from .mcts.engine import MCTSSession
from .mcts.environments import ENVIRONMENT_CATALOG
from .security import (
    MAX_PUBLIC_ROLLOUTS,
    MAX_PUBLIC_STEP,
    MAX_SIMULATION_WALL_SEC,
    MAX_WS_MESSAGE_BYTES,
    SecurityAndRateLimitMiddleware,
    extract_client_ip,
    protector,
)


SELECTION_POLICIES = [
    {
        "id": "ucb1",
        "name": "UCB1 (Hoeffding Upper Confidence)",
        "formula": "Q(s,a) + c · √(ln N(s) / N(s,a))",
        "description": "Canonical variance-agnostic upper confidence bound (Kocsis & Szepesvári, 2006).",
    },
    {
        "id": "ucb_tuned",
        "name": "UCB-Tuned (Empirical Variance-Aware)",
        "formula": "Q(s,a) + c · √((ln N / n) · min(1/4, σ² + √(2 ln N / n)))",
        "description": "Tightens exploration automatically on low-variance branches using online Welford variance.",
    },
    {
        "id": "puct",
        "name": "AlphaZero PUCT (Prior-Guided)",
        "formula": "Q(s,a) + c · P(s,a) · √N(s) / (1 + N(s,a))",
        "description": "Polynomial upper confidence trees weighted by domain heuristic priors.",
    },
    {
        "id": "thompson",
        "name": "Bayesian Thompson Sampling",
        "formula": "θ_a ~ Beta(α₀ + W_a, β₀ + L_a)",
        "description": "Posterior probability matching by sampling directly from each node's Beta win-rate belief.",
    },
    {
        "id": "custom",
        "name": "Custom Python Policy (Live Formula)",
        "formula": "selection_score(N_parent, N_child, Q, σ², c, prior)",
        "description": "User-authored Python selection formula evaluated inside an AST-validated sandbox.",
    },
]

BOUND_ESTIMATORS = [
    {
        "id": "wilson",
        "name": "Wilson Score 95% CI",
        "description": "Asymmetric binomial score interval bounded strictly within [0, 1]; accurate even at low N.",
    },
    {
        "id": "beta",
        "name": "Bayesian Beta 95% Credible",
        "description": "Exact 2.5%–97.5% quantiles of Beta(1 + W, 1 + L) via incomplete-beta continued fraction.",
    },
    {
        "id": "hoeffding",
        "name": "Hoeffding / UCB Bound",
        "description": "Distribution-free sub-Gaussian concentration envelope scaling as √(ln N / 2n).",
    },
    {
        "id": "empirical",
        "name": "Empirical Welford ±1.96·SE",
        "description": "Parametric interval driven directly by observed rollout sample variance s² / n.",
    },
]


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    yield


app = FastAPI(
    title="Uncertainty Visualizer — MCTS Simulation Analysis API",
    version="2.1.0",
    lifespan=lifespan,
)

app.add_middleware(SecurityAndRateLimitMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


class PolicyValidationRequest(BaseModel):
    code: str = Field(..., max_length=1500)


class SimulationRequest(BaseModel):
    envId: str = Field(default="gridworld", max_length=32)
    preset: str = Field(default="risky_shortcut", max_length=32)
    selectionPolicy: str = Field(default="ucb1", max_length=24)
    explorationC: float = Field(default=1.414, ge=0.05, le=5.0)
    rolloutPolicy: str = Field(default="heuristic", max_length=24)
    totalBudget: int = Field(default=600, ge=1, le=MAX_PUBLIC_ROLLOUTS)
    customPolicyCode: Optional[str] = Field(default=None, max_length=1500)
    customMoves: Optional[List[int]] = Field(default=None, max_length=42)
    seed: Optional[int] = Field(default=None, ge=1, le=2_000_000_000)
    save: bool = False
    title: Optional[str] = Field(default=None, max_length=80)


class StreamSimulationRequest(BaseModel):
    envId: str = Field(default="gridworld", max_length=32)
    preset: str = Field(default="risky_shortcut", max_length=32)
    selectionPolicy: str = Field(default="ucb1", max_length=24)
    explorationC: float = Field(default=1.414, ge=0.05, le=5.0)
    rolloutPolicy: str = Field(default="heuristic", max_length=24)
    totalBudget: int = Field(default=750, ge=1, le=MAX_PUBLIC_ROLLOUTS)
    batchSize: int = Field(default=25, ge=1, le=200)
    delayMs: int = Field(default=25, ge=0, le=120)
    fastForwardTo: int = Field(default=0, ge=0, le=MAX_PUBLIC_ROLLOUTS)
    customPolicyCode: Optional[str] = Field(default=None, max_length=1500)
    customMoves: Optional[List[int]] = Field(default=None, max_length=42)
    seed: Optional[int] = Field(default=None, ge=1, le=2_000_000_000)


class SaveSnapshotRequest(BaseModel):
    snapshot: Dict[str, Any]
    title: Optional[str] = Field(default=None, max_length=80)
    customPolicyCode: Optional[str] = Field(default=None, max_length=1500)


def _request_ip(request: Request) -> str:
    headers_lower = {k.lower(): v for k, v in request.headers.items()}
    host = request.client.host if request.client else "unknown"
    return extract_client_ip(headers_lower, host)


@app.get("/api/health")
def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "engine": "mcts-uncertainty-visualizer",
        "maxRollouts": MAX_PUBLIC_ROLLOUTS,
    }


@app.get("/api/catalog")
def get_catalog() -> Dict[str, Any]:
    return {
        "environments": ENVIRONMENT_CATALOG,
        "selectionPolicies": SELECTION_POLICIES,
        "boundEstimators": BOUND_ESTIMATORS,
        "policyTemplates": POLICY_TEMPLATES,
        "limits": {
            "maxRollouts": MAX_PUBLIC_ROLLOUTS,
            "maxStep": MAX_PUBLIC_STEP,
        },
    }


@app.post("/api/policies/validate")
def validate_policy(req: PolicyValidationRequest) -> Dict[str, Any]:
    try:
        fn = compile_custom_selection_policy(req.code)
        sample = fn(200, 25, 0.64, 0.09, 1.414, 0.25)
        return {"valid": True, "sampleScore": round(sample, 5)}
    except CustomPolicyError as exc:
        return {"valid": False, "error": str(exc)}


@app.post("/api/simulate")
def run_simulation_sync(req: SimulationRequest, request: Request) -> Dict[str, Any]:
    ip = _request_ip(request)
    with protector.simulation_guard(ip):
        try:
            session = MCTSSession(
                env_id=req.envId,
                preset=req.preset,
                selection_policy=req.selectionPolicy,
                exploration_c=req.explorationC,
                rollout_policy=req.rolloutPolicy,
                total_budget=req.totalBudget,
                custom_policy_code=req.customPolicyCode,
                custom_moves=req.customMoves,
                seed=req.seed,
            )
        except (CustomPolicyError, ValueError) as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc

        t_start = time.perf_counter()
        step_chunk = max(5, req.totalBudget // 40)
        while session.rollouts_completed < req.totalBudget:
            if (time.perf_counter() - t_start) > MAX_SIMULATION_WALL_SEC:
                break
            remaining = req.totalBudget - session.rollouts_completed
            session.step_rollouts(min(step_chunk, remaining), build_snapshot=False)

        snap = session.snapshot()
        saved_meta = None
        if req.save:
            saved_meta = save_run_snapshot(
                snap, title=req.title, custom_policy_code=req.customPolicyCode
            )
        return {"snapshot": snap, "savedRun": saved_meta}


@app.post("/api/simulate/stream")
async def stream_simulation_ndjson(req: StreamSimulationRequest, request: Request) -> StreamingResponse:
    """Serverless-friendly HTTPS NDJSON streaming transport (works natively on Vercel)."""
    ip = _request_ip(request)
    if not protector.acquire_slot(ip):
        raise HTTPException(
            status_code=429,
            detail="Too many concurrent simulations from your network. Please wait a moment.",
            headers={"Retry-After": "3"},
        )

    try:
        target_budget = max(req.totalBudget, req.fastForwardTo)
        target_budget = min(MAX_PUBLIC_ROLLOUTS, target_budget)
        session = MCTSSession(
            env_id=req.envId,
            preset=req.preset,
            selection_policy=req.selectionPolicy,
            exploration_c=req.explorationC,
            rollout_policy=req.rolloutPolicy,
            total_budget=target_budget,
            custom_policy_code=req.customPolicyCode,
            custom_moves=req.customMoves,
            seed=req.seed,
        )
    except (CustomPolicyError, ValueError) as exc:
        protector.release_slot(ip)
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    async def event_generator() -> AsyncGenerator[str, None]:
        t_wall_start = time.perf_counter()
        try:
            # Deterministic fast-forward for stateless Resume / +1 / +25 stepping on serverless
            if req.fastForwardTo > 0:
                ff = min(req.fastForwardTo, target_budget)
                session.step_rollouts(ff, build_snapshot=False)
                if session.rollouts_completed >= target_budget:
                    yield json.dumps(
                        {"type": "frame", "isRunning": False, "snapshot": session.snapshot()}
                    ) + "\n"
                    return

            # Emit initial frame when starting from 0
            if session.rollouts_completed == 0:
                yield json.dumps(
                    {"type": "frame", "isRunning": True, "snapshot": session.snapshot()}
                ) + "\n"

            delay_sec = min(0.08, max(0.0, req.delayMs / 1000.0))
            while session.rollouts_completed < target_budget:
                if await request.is_disconnected():
                    break
                if (time.perf_counter() - t_wall_start) > MAX_SIMULATION_WALL_SEC:
                    snap = session.snapshot()
                    yield json.dumps(
                        {"type": "frame", "isRunning": False, "snapshot": snap}
                    ) + "\n"
                    break

                remaining = target_budget - session.rollouts_completed
                step_n = min(req.batchSize, remaining)
                snap = session.step_rollouts(step_n, build_snapshot=True)
                still_running = session.rollouts_completed < target_budget
                yield json.dumps(
                    {"type": "frame", "isRunning": still_running, "snapshot": snap}
                ) + "\n"

                if still_running and delay_sec > 0:
                    await asyncio.sleep(delay_sec)
        finally:
            protector.release_slot(ip)

    return StreamingResponse(
        event_generator(),
        media_type="application/x-ndjson",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "X-Accel-Buffering": "no",
        },
    )


@app.get("/api/runs")
def api_list_runs() -> List[Dict[str, Any]]:
    return list_runs()


@app.post("/api/runs")
def api_save_run(req: SaveSnapshotRequest) -> Dict[str, Any]:
    if not isinstance(req.snapshot, dict) or "envId" not in req.snapshot or "rollouts" not in req.snapshot:
        raise HTTPException(status_code=400, detail="Invalid snapshot format.")
    try:
        return save_run_snapshot(req.snapshot, title=req.title, custom_policy_code=req.customPolicyCode)
    except ValueError as exc:
        raise HTTPException(status_code=413, detail=str(exc)) from exc


@app.get("/api/runs/{run_id}")
def api_get_run(run_id: str) -> Dict[str, Any]:
    record = get_run(run_id)
    if record is None:
        raise HTTPException(status_code=404, detail="Saved run not found")
    return record


@app.delete("/api/runs/{run_id}")
def api_delete_run(run_id: str) -> Dict[str, bool]:
    deleted = delete_run(run_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Saved run not found")
    return {"deleted": True}


@app.websocket("/api/ws/mcts")
@app.websocket("/ws/mcts")
async def mcts_live_socket(websocket: WebSocket) -> None:
    """Bi-directional real-time MCTS streaming socket (protected by per-IP rate & concurrency caps)."""
    headers_lower = {k.lower(): v for k, v in websocket.headers.items()}
    host = websocket.client.host if websocket.client else "unknown"
    ip = extract_client_ip(headers_lower, host)

    if not protector.acquire_slot(ip):
        await websocket.close(code=1013, reason="Too many concurrent sessions from your IP")
        return

    await websocket.accept()
    session: Optional[MCTSSession] = None
    is_running = False
    batch_size = 16
    delay_ms = 42
    auto_save = False
    session_wall_used = 0.0

    try:
        while True:
            if is_running and session is not None and session.rollouts_completed < session.total_budget:
                try:
                    raw_text = await asyncio.wait_for(
                        websocket.receive_text(),
                        timeout=max(0.008, delay_ms / 1000.0),
                    )
                except asyncio.TimeoutError:
                    raw_text = None

                if raw_text is None:
                    t0 = time.perf_counter()
                    remaining = session.total_budget - session.rollouts_completed
                    step_n = min(batch_size, remaining)
                    snap = session.step_rollouts(step_n)
                    session_wall_used += time.perf_counter() - t0

                    done_now = (
                        session.rollouts_completed >= session.total_budget
                        or session_wall_used >= MAX_SIMULATION_WALL_SEC
                    )
                    if done_now:
                        is_running = False
                    await websocket.send_json(
                        {
                            "type": "frame",
                            "isRunning": is_running,
                            "snapshot": snap,
                        }
                    )
                    if done_now and auto_save:
                        saved = save_run_snapshot(
                            snap,
                            custom_policy_code=session.custom_policy_code,
                        )
                        await websocket.send_json({"type": "saved", "run": saved})
                    continue
            else:
                try:
                    raw_text = await asyncio.wait_for(websocket.receive_text(), timeout=180.0)
                except asyncio.TimeoutError:
                    await websocket.close(code=1000, reason="Idle timeout")
                    return

            if len(raw_text.encode("utf-8")) > MAX_WS_MESSAGE_BYTES:
                await websocket.send_json({"type": "error", "message": "Control frame too large."})
                continue

            allowed, retry = protector.check_rate(ip, "ws_cmd", 45, 15.0)
            if not allowed:
                is_running = False
                await websocket.send_json(
                    {"type": "error", "message": f"Command rate limit exceeded. Wait {retry}s."}
                )
                continue

            try:
                msg = json.loads(raw_text)
            except json.JSONDecodeError:
                await websocket.send_json({"type": "error", "message": "Malformed JSON command."})
                continue

            action = msg.get("action")
            if action == "start":
                sim_ok, sim_retry = protector.check_rate(ip, "sim", 25, 60.0)
                if not sim_ok:
                    is_running = False
                    await websocket.send_json(
                        {"type": "error", "message": f"Simulation rate limit reached. Retry in {sim_retry}s."}
                    )
                    continue

                cfg = msg.get("config", {})
                try:
                    total_budget = max(10, min(MAX_PUBLIC_ROLLOUTS, int(cfg.get("totalBudget", 800))))
                    batch_size = max(1, min(150, int(cfg.get("batchSize", 16))))
                    delay_ms = max(10, min(500, int(cfg.get("delayMs", 42))))
                    auto_save = bool(cfg.get("autoSave", False))
                    session_wall_used = 0.0
                    session = MCTSSession(
                        env_id=str(cfg.get("envId", "gridworld"))[:32],
                        preset=str(cfg.get("preset", "risky_shortcut"))[:32],
                        selection_policy=str(cfg.get("selectionPolicy", "ucb1"))[:24],
                        exploration_c=max(0.05, min(5.0, float(cfg.get("explorationC", 1.414)))),
                        rollout_policy=str(cfg.get("rolloutPolicy", "heuristic"))[:24],
                        total_budget=total_budget,
                        custom_policy_code=cfg.get("customPolicyCode"),
                        custom_moves=cfg.get("customMoves"),
                        seed=cfg.get("seed"),
                    )
                    is_running = not bool(cfg.get("startPaused", False))
                    await websocket.send_json(
                        {
                            "type": "frame",
                            "isRunning": is_running,
                            "snapshot": session.snapshot(),
                        }
                    )
                except (CustomPolicyError, ValueError) as exc:
                    is_running = False
                    await websocket.send_json({"type": "error", "message": str(exc)})

            elif action == "pause":
                is_running = False
                if session is not None:
                    await websocket.send_json(
                        {
                            "type": "frame",
                            "isRunning": False,
                            "snapshot": session.snapshot(),
                        }
                    )

            elif action == "resume":
                if session is not None:
                    if session.rollouts_completed >= MAX_PUBLIC_ROLLOUTS:
                        await websocket.send_json(
                            {
                                "type": "error",
                                "message": f"Reached public run cap ({MAX_PUBLIC_ROLLOUTS} rollouts). Click Restart Run.",
                            }
                        )
                        continue
                    if session.rollouts_completed >= session.total_budget:
                        session.total_budget = min(
                            MAX_PUBLIC_ROLLOUTS, session.total_budget + max(100, batch_size * 8)
                        )
                    session_wall_used = 0.0
                    is_running = True
                    await websocket.send_json(
                        {
                            "type": "frame",
                            "isRunning": True,
                            "snapshot": session.snapshot(),
                        }
                    )

            elif action == "step":
                if session is not None:
                    is_running = False
                    count = max(1, min(MAX_PUBLIC_STEP, int(msg.get("count", 1))))
                    allowed_count = min(count, MAX_PUBLIC_ROLLOUTS - session.rollouts_completed)
                    if allowed_count <= 0:
                        await websocket.send_json(
                            {
                                "type": "error",
                                "message": f"Maximum {MAX_PUBLIC_ROLLOUTS} rollouts per public run reached.",
                            }
                        )
                        continue
                    if session.rollouts_completed + allowed_count > session.total_budget:
                        session.total_budget = session.rollouts_completed + allowed_count
                    snap = session.step_rollouts(allowed_count)
                    await websocket.send_json(
                        {
                            "type": "frame",
                            "isRunning": False,
                            "snapshot": snap,
                        }
                    )

            elif action == "update_speed":
                if "batchSize" in msg:
                    batch_size = max(1, min(150, int(msg["batchSize"])))
                if "delayMs" in msg:
                    delay_ms = max(10, min(500, int(msg["delayMs"])))

            elif action == "save":
                if session is not None:
                    save_ok, save_retry = protector.check_rate(ip, "mut", 30, 60.0)
                    if not save_ok:
                        await websocket.send_json(
                            {"type": "error", "message": f"Save rate limit reached. Retry in {save_retry}s."}
                        )
                        continue
                    saved = save_run_snapshot(
                        session.snapshot(),
                        title=msg.get("title"),
                        custom_policy_code=session.custom_policy_code,
                    )
                    await websocket.send_json({"type": "saved", "run": saved})

            elif action == "reset":
                is_running = False
                session = None
                await websocket.send_json({"type": "reset"})

    except WebSocketDisconnect:
        return
    finally:
        protector.release_slot(ip)


def _resolve_static_dir() -> Optional[Path]:
    """Locate built frontend SPA assets when running in single-container production mode."""
    if os.environ.get("VERCEL"):
        return None
    env_dir = os.environ.get("MCTS_STATIC_DIR")
    candidates = [
        Path(env_dir) if env_dir else None,
        Path("/app/static"),
        Path(__file__).resolve().parent.parent.parent / "frontend" / "dist",
    ]
    for cand in candidates:
        if cand and (cand / "index.html").is_file():
            return cand
    return None


_STATIC_DIR = _resolve_static_dir()
if _STATIC_DIR is not None:
    _ASSETS_DIR = _STATIC_DIR / "assets"
    if _ASSETS_DIR.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_ASSETS_DIR)), name="assets")

    @app.get("/{full_path:path}", include_in_schema=False)
    def serve_spa(full_path: str) -> FileResponse:
        if full_path.startswith(("api/", "ws/")):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (_STATIC_DIR / full_path).resolve()
        if full_path and candidate.is_file() and str(candidate).startswith(str(_STATIC_DIR.resolve())):
            return FileResponse(str(candidate))
        return FileResponse(str(_STATIC_DIR / "index.html"))
