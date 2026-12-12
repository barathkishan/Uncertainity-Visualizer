#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT_DIR"

echo "============================================================"
echo "  Uncertainty Visualizer — MCTS Simulation & Diagnostic Tool"
echo "============================================================"

# 1. Ensure Python virtual environment & dependencies
if [ ! -d ".venv" ]; then
  echo "[1/3] Creating Python virtual environment (.venv)..."
  python3 -m venv .venv
fi

if ! .venv/bin/python -c "import fastapi, uvicorn, numpy, pytest" >/dev/null 2>&1; then
  echo "[1/3] Installing Python backend dependencies..."
  .venv/bin/pip install -r backend/requirements-dev.txt
else
  echo "[1/3] Python backend environment ready."
fi

# 2. Ensure Frontend dependencies
if [ ! -d "frontend/node_modules" ]; then
  echo "[2/3] Installing React frontend dependencies..."
  npm --prefix frontend install
else
  echo "[2/3] Frontend node_modules ready."
fi

cleanup() {
  echo ""
  echo "Shutting down Uncertainty Visualizer services..."
  kill "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
  wait "${BACKEND_PID:-}" "${FRONTEND_PID:-}" 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "[3/3] Starting FastAPI WebSocket engine (port 8000) & Vite Studio UI (port 5173)..."
(cd backend && "$ROOT_DIR/.venv/bin/uvicorn" app.main:app --reload --host 127.0.0.1 --port 8000) &
BACKEND_PID=$!

npm --prefix frontend run dev &
FRONTEND_PID=$!

echo ""
echo "  -> MCTS Studio UI:  http://127.0.0.1:5173"
echo "  -> FastAPI OpenAPI: http://127.0.0.1:8000/docs"
echo "  Press Ctrl+C to stop both servers."
echo ""

wait
