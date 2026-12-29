# Uncertainty Visualizer — MCTS Simulation Analysis Tool

[![CI](https://github.com/barathkishan/Uncertainity-Visualizer/actions/workflows/ci.yml/badge.svg)](https://github.com/barathkishan/Uncertainity-Visualizer/actions/workflows/ci.yml)
![Python 3.10+](https://img.shields.io/badge/Python-3.10+-3776AB?logo=python&logoColor=white)
![FastAPI + WebSockets](https://img.shields.io/badge/FastAPI-WebSockets-009688?logo=fastapi&logoColor=white)
![React + TypeScript](https://img.shields.io/badge/React-TypeScript-61DAFB?logo=react&logoColor=0b1120)

Real-time **Monte Carlo Tree Search (MCTS)** uncertainty & diagnostic studio built with **Python (FastAPI, WebSockets, NumPy, SQLite)** and **React / TypeScript (Vite, Tailwind CSS, SVG Telemetry, Monaco)**.

Renders shrinking **95% confidence and uncertainty bounds** across MCTS rollouts in real time, and streams **node-visit counts ($N(s)$) and empirical win-rate variance ($\sigma^2$)** as interactive spatial and depth-action heatmaps to diagnose search behaviour.

**Live demo:** no public deployment URL is published yet — run it locally with `./start.sh` (see [Quick Start](#quick-start-local--zero-external-setup) below), or deploy it yourself via the Vercel/Docker options further down. A canonical demo link will be added here once one is live.

![Uncertainty Visualizer Studio Preview](docs/dashboard-preview.svg)

---

## Plain-English Overview (How It Works)

When an MCTS agent chooses its next move, it runs hundreds of fast simulated playouts (**rollouts**: *Select → Expand → Simulate → Backpropagate*) and constantly balances **exploitation** (testing the move currently winning) against **exploration** (probing uncertain alternatives):

- **Node Visits ($N$)**: Shows where the search tree allocates its thinking budget across the board or state grid.
- **Win-Rate Variance ($\sigma^2$)**: Tracked online via Welford's algorithm—exposes risky "boom-or-bust" trap branches whose average score hides severe volatility.
- **95% Confidence Ribbons**: Shaded uncertainty envelopes around each root action's win rate that contract at rate $O(1/\sqrt{N})$ as rollouts accumulate, triggering **95% Statistical Certification** once the leading move's lower bound clears every rival's upper bound.

### Built-In Guided Walkthrough Scenarios
Click **Guided Demo** in the top bar of the app to step through four annotated scenarios with live plain-English explanations:
1. **Spot the Risky Shortcut (`GridWorld · UCB1`)** — Watch the $8\times 8$ variance heatmap expose turbulent *Storm Ridge* cells ($\sigma^2 \approx 0.12\text{–}0.22$) versus the low-variance *Safe Harbor* detour.
2. **Variance-Aware Pruning (`GridWorld · UCB-Tuned`)** — Compare how empirical-variance selection tightens exploration bonuses and certifies the safe route faster.
3. **Must-Block Tactical Squeeze (`Connect-4 · Minimax MCTS`)** — Watch confidence bounds collapse toward $0\%$ on all six blundering columns when the opponent threatens a vertical 4-in-a-row.
4. **Escaping a Deceptive Trap (`5-Arm Benchmark · Beta Bounds`)** — Observe Bayesian Beta $95\%$ credible ribbons separate a deep hidden optimum from a bimodal shallow trap.

---

## Core Technical Capabilities

### 1. Online Welford Statistics & Multi-Estimator Confidence Bounds
Every expanded tree node and state-grid cell maintains an $O(1)$-memory **single-pass Welford accumulator** tracking $N$, empirical mean $\hat{Q}$, $M_2 = \sum (x_i - \bar{x})^2$, and unbiased sample variance $s^2 = M_2 / (N - 1)$, computing four live 95% uncertainty intervals simultaneously:
- **Wilson Score 95% Interval**: asymmetric binomial score bounds strictly constrained to $[0, 1]$, reliable even at $N = 1$ or extreme win rates ($p \in \{0, 1\}$).
- **Bayesian Beta-Bernoulli 95% Credible Interval**: exact $2.5\%$ and $97.5\%$ posterior quantiles of $\text{Beta}(1 + W, 1 + L)$ computed via Lentz's incomplete-beta continued fraction ($I_x(\alpha, \beta)$).
- **Hoeffding / UCB Concentration Envelope**: distribution-free sub-Gaussian bound scaling as $O(\sqrt{\ln N(s) / N(s,a)})$.
- **Empirical Welford $\pm 1.96 \cdot \text{SE}$**: parametric interval driven directly by observed rollout variance $\sqrt{s^2 / N}$.

### 2. Variance-Aware Selection Policies & Custom Python Sandbox
- **Built-in Policies**: `UCB1` (Kocsis & Szepesvári, 2006), `UCB-Tuned` (Audibert, Munos & Szepesvári, 2009), `AlphaZero PUCT`, and `Bayesian Thompson Sampling`.
- **Python Policy Lab**: edit live `selection_score(parent_visits, child_visits, win_rate, variance, c, prior)` formulas in Monaco, validated by a strict Python `ast` sandbox before streaming.

### 3. Interactive Dual-Mode Heatmaps, Tree Topology & Diagnostics
- **Spatial & Depth $\times$ Action Heatmaps**: toggle seamlessly between domain state grids ($8\times 8$ GridWorld, interactive $6\times 7$ Connect-4 board with playable columns, $6\times 5$ tree matrix) and cross-layer `Depth × Branch` matrices.
- **Automated Search Behaviour Diagnostics**: tracks **Normalized Visit Policy Entropy** $H(\pi) / \ln K$, **Effective Branching Factor** $e^{H(\pi)}$, **Leader Switches**, and **95% Confidence Separation**, plus SQLite snapshot persistence for side-by-side A/B policy comparisons.

---

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript Studio\n(Heatmaps, SVG CI Ribbons, Tree, Guided Demo)"]
    WS["Bi-Directional WebSocket\n/ws/mcts (start, pause, +1 step, speed)"]
    API["FastAPI Server\n/api/catalog, /api/policies/validate, /api/runs"]
    ENG["Python MCTS Engine\nSelection · Prior Expansion · Rollout · Negamax"]
    STAT["Online Welford & Bounds\nWilson · Beta I_x · Hoeffding · UCB-Tuned"]
    DB[("SQLite\nmcts_studio.db")]

    UI <-->|Live JSON Telemetry Frames| WS
    UI <-->|REST / Single-Origin SPA| API
    WS --> ENG
    API --> ENG
    ENG --> STAT
    API <--> DB
    WS --> DB
```

---

## Quick Start (Local — Zero External Setup)

Requires **Python 3.10+** and **Node.js 18+** (no Docker, PostgreSQL, or OAuth credentials needed).

```bash
chmod +x start.sh
./start.sh
```

Open **`http://127.0.0.1:5173`** in your browser (`http://127.0.0.1:8000/docs` for OpenAPI).

### Automated Tests & Production Build

```bash
# Backend unit, statistical, & WebSocket integration tests
PYTHONPATH=backend .venv/bin/pytest backend/tests -v

# Frontend TypeScript check & production bundle
npm --prefix frontend run build
```

---

## 1-Click Cloud Deployment (Vercel or Docker)

### Option A: Vercel (Multi-Service Project — Beta)
[`vercel.json`](vercel.json) defines two [Vercel Services](https://vercel.com/docs/services) that build independently and ship as one deployment on one domain:

| Service | Root | Framework | Public path |
| --- | --- | --- | --- |
| `frontend` | `frontend/` | Vite (static SPA) | `/` (catch-all, deep links → `index.html`) |
| `backend` | `backend/` | FastAPI (`app.main:app`) | `/api/*` (path preserved, routes already prefixed `/api`) |

1. Import **`barathkishan/Uncertainity-Visualizer`** into Vercel (keep Root Directory as `.`).
2. Click **Deploy**. The browser calls the backend on the same origin via relative `/api/...` URLs, and live rollout frames stream over HTTPS NDJSON (`/api/simulate/stream`), since serverless functions don't host WebSockets.

Run all services locally the way Vercel does with `vercel dev`, or use `./start.sh` for the WebSocket dev setup.

### Option B: Single-Container Docker (Render / Railway / Fly.io)
The root multi-stage [`Dockerfile`](Dockerfile) builds the React SPA and serves the UI, REST API, SQLite storage, and `/ws/mcts` WebSocket from a single container on `${PORT:-8000}`:

```bash
docker build -t uncertainty-visualizer .
docker run -p 8000:8000 uncertainty-visualizer
# Open http://localhost:8000
```

### Built-In Public Resource & Abuse Protections
Designed to run safely on the public internet without requiring user login:
- **Per-IP Sliding-Window Rate Limiting & Concurrency Guards**: bounded LRU IP rate buckets (`HTTP 429` + `Retry-After`) and max 2 concurrent active simulation streams per IP.
- **Hard Compute & Payload Caps**: 24 KB max request body (`HTTP 413`), 1,500 max rollouts / 2,000 max tree nodes per run, and a 4.5s hard wall-clock CPU cutoff.
- **Hardened Python AST Sandbox**: 1,500-char / 100-AST-node limit; blocks imports, attributes, loops, containers, bit-shifts, and `**` big-int exponentiation bombs.
- **Bounded Storage**: per-browser isolated `localStorage` run snapshots in the UI + 40-row FIFO SQLite ring buffer (`/tmp` fallback on serverless).

