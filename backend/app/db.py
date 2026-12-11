"""Zero-config SQLite persistence with serverless /tmp fallback and FIFO storage quota."""

from __future__ import annotations

import json
import os
import sqlite3
import tempfile
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional

from .security import MAX_SAVED_RUNS_RING_BUFFER

DEFAULT_DB_PATH = Path(__file__).resolve().parent.parent / "data" / "mcts_studio.db"
MAX_SNAPSHOT_JSON_BYTES = 180 * 1024  # 180 KB hard ceiling per saved row


def get_db_path() -> Path:
    override = os.environ.get("MCTS_DB_PATH")
    if override:
        path = Path(override)
        path.parent.mkdir(parents=True, exist_ok=True)
        return path

    # On Vercel or any read-only serverless container, automatically use /tmp
    if os.environ.get("VERCEL") or os.environ.get("AWS_LAMBDA_FUNCTION_NAME"):
        return Path(tempfile.gettempdir()) / "mcts_studio.db"

    try:
        DEFAULT_DB_PATH.parent.mkdir(parents=True, exist_ok=True)
        if os.access(str(DEFAULT_DB_PATH.parent), os.W_OK):
            return DEFAULT_DB_PATH
    except OSError:
        pass
    return Path(tempfile.gettempdir()) / "mcts_studio.db"


def _connect() -> sqlite3.Connection:
    conn = sqlite3.connect(str(get_db_path()), timeout=5.0)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                title TEXT NOT NULL,
                created_at TEXT NOT NULL,
                env_id TEXT NOT NULL,
                env_name TEXT NOT NULL,
                preset TEXT NOT NULL,
                selection_policy TEXT NOT NULL,
                exploration_c REAL NOT NULL,
                rollout_policy TEXT NOT NULL,
                rollouts INTEGER NOT NULL,
                total_nodes INTEGER NOT NULL,
                leader_action TEXT,
                leader_win_rate REAL,
                visit_entropy REAL,
                mean_ci_width REAL,
                weighted_variance REAL,
                certified_best TEXT,
                custom_policy_code TEXT,
                snapshot_json TEXT NOT NULL
            )
            """
        )
        conn.commit()


def save_run_snapshot(
    snapshot: Dict[str, Any],
    title: Optional[str] = None,
    custom_policy_code: Optional[str] = None,
) -> Dict[str, Any]:
    init_db()
    serialized = json.dumps(snapshot)
    if len(serialized.encode("utf-8")) > MAX_SNAPSHOT_JSON_BYTES:
        raise ValueError("Snapshot exceeds maximum storage quota.")

    run_id = str(uuid.uuid4())[:8]
    created_at = datetime.now(timezone.utc).isoformat()
    diag = snapshot.get("diagnostics", {})
    clean_title = (title or "").strip()[:80]
    auto_title = clean_title or (
        f"{str(snapshot.get('envId', 'mcts'))[:20]} · {str(snapshot.get('selectionPolicy', 'ucb1')).upper()[:16]} "
        f"(c={float(snapshot.get('explorationC', 1.41)):.2f}, N={int(snapshot.get('rollouts', 0))})"
    )
    safe_code = (custom_policy_code or "")[:1500] if custom_policy_code else None

    with _connect() as conn:
        conn.execute(
            """
            INSERT INTO runs (
                id, title, created_at, env_id, env_name, preset,
                selection_policy, exploration_c, rollout_policy,
                rollouts, total_nodes, leader_action, leader_win_rate,
                visit_entropy, mean_ci_width, weighted_variance,
                certified_best, custom_policy_code, snapshot_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                run_id,
                auto_title,
                created_at,
                str(snapshot.get("envId", "gridworld"))[:32],
                str(snapshot.get("envName", "GridWorld"))[:64],
                str(snapshot.get("preset", "default"))[:32],
                str(snapshot.get("selectionPolicy", "ucb1"))[:24],
                float(snapshot.get("explorationC", 1.414)),
                str(snapshot.get("rolloutPolicy", "heuristic"))[:24],
                int(snapshot.get("rollouts", 0)),
                int(snapshot.get("totalNodes", 0)),
                str(diag.get("leaderAction"))[:48] if diag.get("leaderAction") else None,
                float(diag["leaderWinRate"]) if diag.get("leaderWinRate") is not None else None,
                float(diag["visitEntropy"]) if diag.get("visitEntropy") is not None else None,
                float(diag["meanCiWidth"]) if diag.get("meanCiWidth") is not None else None,
                float(diag["weightedVariance"]) if diag.get("weightedVariance") is not None else None,
                str(diag.get("certifiedBestAction"))[:48] if diag.get("certifiedBestAction") else None,
                safe_code,
                serialized,
            ),
        )
        # Enforce strict ring-buffer storage quota so DB size never grows unbounded
        conn.execute(
            """
            DELETE FROM runs
            WHERE id NOT IN (
                SELECT id FROM runs ORDER BY created_at DESC LIMIT ?
            )
            """,
            (MAX_SAVED_RUNS_RING_BUFFER,),
        )
        conn.commit()

    return {
        "id": run_id,
        "title": auto_title,
        "createdAt": created_at,
        "envId": snapshot.get("envId"),
        "envName": snapshot.get("envName"),
        "preset": snapshot.get("preset"),
        "selectionPolicy": snapshot.get("selectionPolicy"),
        "explorationC": snapshot.get("explorationC"),
        "rolloutPolicy": snapshot.get("rolloutPolicy"),
        "rollouts": snapshot.get("rollouts"),
        "totalNodes": snapshot.get("totalNodes"),
        "leaderAction": diag.get("leaderAction"),
        "leaderWinRate": diag.get("leaderWinRate"),
        "visitEntropy": diag.get("visitEntropy"),
        "meanCiWidth": diag.get("meanCiWidth"),
        "weightedVariance": diag.get("weightedVariance"),
        "certifiedBest": diag.get("certifiedBestAction"),
    }


def list_runs(limit: int = 30) -> List[Dict[str, Any]]:
    init_db()
    safe_limit = max(1, min(MAX_SAVED_RUNS_RING_BUFFER, int(limit)))
    with _connect() as conn:
        rows = conn.execute(
            """
            SELECT
                id, title, created_at, env_id, env_name, preset,
                selection_policy, exploration_c, rollout_policy,
                rollouts, total_nodes, leader_action, leader_win_rate,
                visit_entropy, mean_ci_width, weighted_variance, certified_best
            FROM runs
            ORDER BY created_at DESC
            LIMIT ?
            """,
            (safe_limit,),
        ).fetchall()

    return [
        {
            "id": r["id"],
            "title": r["title"],
            "createdAt": r["created_at"],
            "envId": r["env_id"],
            "envName": r["env_name"],
            "preset": r["preset"],
            "selectionPolicy": r["selection_policy"],
            "explorationC": r["exploration_c"],
            "rolloutPolicy": r["rollout_policy"],
            "rollouts": r["rollouts"],
            "totalNodes": r["total_nodes"],
            "leaderAction": r["leader_action"],
            "leaderWinRate": r["leader_win_rate"],
            "visitEntropy": r["visit_entropy"],
            "meanCiWidth": r["mean_ci_width"],
            "weightedVariance": r["weighted_variance"],
            "certifiedBest": r["certified_best"],
        }
        for r in rows
    ]


def get_run(run_id: str) -> Optional[Dict[str, Any]]:
    init_db()
    with _connect() as conn:
        row = conn.execute("SELECT * FROM runs WHERE id = ?", (run_id[:32],)).fetchone()
    if row is None:
        return None
    return {
        "id": row["id"],
        "title": row["title"],
        "createdAt": row["created_at"],
        "envId": row["env_id"],
        "envName": row["env_name"],
        "preset": row["preset"],
        "selectionPolicy": row["selection_policy"],
        "explorationC": row["exploration_c"],
        "rolloutPolicy": row["rollout_policy"],
        "rollouts": row["rollouts"],
        "totalNodes": row["total_nodes"],
        "customPolicyCode": row["custom_policy_code"],
        "snapshot": json.loads(row["snapshot_json"]),
    }


def delete_run(run_id: str) -> bool:
    init_db()
    with _connect() as conn:
        cur = conn.execute("DELETE FROM runs WHERE id = ?", (run_id[:32],))
        conn.commit()
        return cur.rowcount > 0
