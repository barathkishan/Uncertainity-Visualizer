"""MCTS simulation environments with spatial and depth-action state mappings.

Environments:
1. `gridworld`      - 8x8 Stochastic Hazard GridWorld (single-agent MDP)
2. `connect4`       - 6x7 Adversarial Connect-4 (two-player zero-sum game)
3. `deceptive_tree` - 5-branch x Depth-6 Deceptive Search Benchmark Tree
"""

from __future__ import annotations

import random
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple


@dataclass(frozen=True)
class ActionSpec:
    action: int
    label: str
    short_label: str
    prior: float = 0.25


class BaseEnvironment:
    """Common interface for single-agent and two-player zero-sum MCTS domains."""

    env_id: str = "base"
    name: str = "Base Environment"
    is_two_player: bool = False
    num_action_slots: int = 4
    max_heatmap_depth: int = 8

    def root_state(self) -> Any:
        raise NotImplementedError

    def current_player(self, state: Any) -> int:
        """Return +1 for player 1 / single agent, -1 for player 2."""
        return 1

    def legal_actions(self, state: Any) -> List[ActionSpec]:
        raise NotImplementedError

    def is_terminal(self, state: Any) -> bool:
        raise NotImplementedError

    def terminal_reward(self, state: Any) -> float:
        """Return reward in [0, 1] from Player 1's (root player's) perspective."""
        raise NotImplementedError

    def step(self, state: Any, action: int, rng: random.Random) -> Any:
        """Transition state -> next_state (supports deterministic or stochastic dynamics)."""
        raise NotImplementedError

    def deterministic_tree_key(self, state: Any) -> Any:
        """Hashable state key or None when tree edges correspond purely to action sequences."""
        return state

    def rollout(self, state: Any, rng: random.Random, rollout_policy: str = "heuristic") -> float:
        """Simulate from `state` to termination and return reward in [0, 1] for root player."""
        cur = state
        steps = 0
        while not self.is_terminal(cur) and steps < 64:
            actions = self.legal_actions(cur)
            if not actions:
                break
            chosen = self._select_rollout_action(cur, actions, rng, rollout_policy)
            cur = self.step(cur, chosen, rng)
            steps += 1
        return self.terminal_reward(cur)

    def _select_rollout_action(
        self, state: Any, actions: List[ActionSpec], rng: random.Random, rollout_policy: str
    ) -> int:
        return rng.choice(actions).action

    def spatial_cell(self, state: Any, last_action: Optional[int] = None) -> Optional[Tuple[int, int]]:
        """Optional (row, col) coordinate on the domain's 2D spatial heatmap."""
        return None

    def spatial_metadata(self) -> Dict[str, Any]:
        """Static board/grid layout metadata for rendering the spatial heatmap."""
        return {"supported": False}

    def action_slot_labels(self) -> List[str]:
        return [f"A{i}" for i in range(self.num_action_slots)]


# ---------------------------------------------------------------------------
# 1. Stochastic Hazard GridWorld (8x8)
# ---------------------------------------------------------------------------

GRID_ACTIONS: List[ActionSpec] = [
    ActionSpec(0, "North (↑)", "↑", 0.28),
    ActionSpec(1, "East (→)", "→", 0.28),
    ActionSpec(2, "South (↓)", "↓", 0.22),
    ActionSpec(3, "West (←)", "←", 0.22),
]

GRID_DELTAS = {
    0: (-1, 0),
    1: (0, 1),
    2: (1, 0),
    3: (0, -1),
}


class StochasticGridWorld(BaseEnvironment):
    """8x8 GridWorld contrasting a high-variance risky shortcut with a low-variance safe detour."""

    env_id = "gridworld"
    name = "Stochastic Hazard GridWorld (8×8)"
    is_two_player = False
    num_action_slots = 4
    max_heatmap_depth = 10

    def __init__(self, preset: str = "risky_shortcut") -> None:
        self.rows = 8
        self.cols = 8
        self.preset = preset
        self.max_steps = 28

        if preset == "crosswind_canyon":
            self.start = (7, 1)
            self.goal = (0, 6)
            self.walls = {(4, 0), (4, 1), (4, 2), (4, 5), (4, 6), (2, 3)}
            self.hazards = {(3, 2), (3, 5), (1, 3)}
            self.storms = {(4, 3): 0.36, (4, 4): 0.36, (3, 3): 0.30, (3, 4): 0.30, (2, 4): 0.25}
            self.beacons = {(1, 6), (5, 7)}
        else:
            # Default: risky_shortcut
            # Going North enters the high-variance Storm Ridge (fast path, ~0.95 when lucky,
            # but storm cells slip into abyss hazards -> ~0.20+ variance).
            # Going East enters the sheltered Harbor Detour (consistent ~0.80 reward, ~0.02 variance).
            self.preset = "risky_shortcut"
            self.start = (7, 0)
            self.goal = (0, 7)
            self.walls = {(6, 1), (5, 1), (4, 2), (3, 3), (3, 4), (4, 4)}
            self.hazards = {(4, 1), (2, 0), (1, 2), (0, 4)}
            self.storms = {
                (4, 0): 0.28,
                (3, 0): 0.25,
                (2, 1): 0.28,
                (1, 3): 0.25,
                (0, 5): 0.22,
            }
            self.beacons = {(7, 4), (4, 7)}

    def root_state(self) -> Tuple[int, int, int, str, int]:
        # (row, col, steps, status: 'active' | 'goal' | 'hazard', beacons_collected)
        return (self.start[0], self.start[1], 0, "active", 0)

    def legal_actions(self, state: Tuple[int, int, int, str, int]) -> List[ActionSpec]:
        if self.is_terminal(state):
            return []
        r, c, _, _, _ = state
        specs: List[ActionSpec] = []
        for spec in GRID_ACTIONS:
            dr, dc = GRID_DELTAS[spec.action]
            nr, nc = r + dr, c + dc
            # Slight directional prior toward goal for PUCT
            dist_now = abs(self.goal[0] - r) + abs(self.goal[1] - c)
            if 0 <= nr < self.rows and 0 <= nc < self.cols and (nr, nc) not in self.walls:
                dist_next = abs(self.goal[0] - nr) + abs(self.goal[1] - nc)
                prior = 0.34 if dist_next < dist_now else 0.16
                specs.append(ActionSpec(spec.action, spec.label, spec.short_label, prior))
        return specs or list(GRID_ACTIONS)

    def is_terminal(self, state: Tuple[int, int, int, str, int]) -> bool:
        _, _, steps, status, _ = state
        return status != "active" or steps >= self.max_steps

    def terminal_reward(self, state: Tuple[int, int, int, str, int]) -> float:
        r, c, steps, status, beacons = state
        bonus = min(0.06, 0.03 * beacons)
        if status == "goal":
            # Faster arrival earns up to 0.97; safe 16-step bridge earns ~0.84
            efficiency = max(0.0, (self.max_steps + 4 - steps) / (self.max_steps + 4))
            return min(1.0, 0.56 + 0.41 * efficiency + bonus)
        if status == "hazard":
            return 0.03
        # Timeout: shaped proximity score in [0.10, 0.48]
        manhattan = abs(self.goal[0] - r) + abs(self.goal[1] - c)
        max_dist = self.rows + self.cols - 2
        proximity = max(0.0, 1.0 - (manhattan / max_dist))
        return min(0.52, 0.08 + 0.38 * (proximity ** 1.5) + bonus)

    def step(
        self, state: Tuple[int, int, int, str, int], action: int, rng: random.Random
    ) -> Tuple[int, int, int, str, int]:
        if self.is_terminal(state):
            return state
        r, c, steps, _, beacons = state
        dr, dc = GRID_DELTAS.get(action, (0, 0))
        nr, nc = r + dr, c + dc
        if not (0 <= nr < self.rows and 0 <= nc < self.cols) or (nr, nc) in self.walls:
            nr, nc = r, c

        # Storm turbulence: chance of catastrophic gust into hazard / sideways slip
        storm_prob = self.storms.get((nr, nc), 0.0)
        if storm_prob > 0.0 and rng.random() < storm_prob:
            # Check if adjacent hazard exists, else slip perpendicular
            adj_hazards = [
                (nr + adr, nc + adc)
                for adr, adc in GRID_DELTAS.values()
                if (nr + adr, nc + adc) in self.hazards
            ]
            if adj_hazards:
                nr, nc = rng.choice(adj_hazards)
            else:
                perp = [(nr - dc, nc + dr), (nr + dc, nc - dr)]
                valid_perp = [
                    (pr, pc)
                    for pr, pc in perp
                    if 0 <= pr < self.rows and 0 <= pc < self.cols and (pr, pc) not in self.walls
                ]
                if valid_perp:
                    nr, nc = rng.choice(valid_perp)

        new_steps = steps + 1
        new_beacons = beacons + (1 if (nr, nc) in self.beacons else 0)
        if (nr, nc) == self.goal:
            return (nr, nc, new_steps, "goal", new_beacons)
        if (nr, nc) in self.hazards:
            return (nr, nc, new_steps, "hazard", new_beacons)
        return (nr, nc, new_steps, "active", new_beacons)

    def _select_rollout_action(
        self,
        state: Tuple[int, int, int, str, int],
        actions: List[ActionSpec],
        rng: random.Random,
        rollout_policy: str,
    ) -> int:
        if rollout_policy == "random" or rng.random() < 0.14:
            return rng.choice(actions).action
        # Heuristic rollout: goal-directed navigation oblivious to stochastic storm variance
        r, c, _, _, _ = state
        best_acts: List[int] = []
        best_score = -1e9
        for spec in actions:
            dr, dc = GRID_DELTAS[spec.action]
            nr, nc = r + dr, c + dc
            if (nr, nc) in self.hazards:
                score = -12.0
            else:
                bonus = 0.45 if (nr, nc) in self.beacons else 0.0
                score = -(abs(self.goal[0] - nr) + abs(self.goal[1] - nc)) + bonus + rng.uniform(-0.35, 0.35)
            if score > best_score:
                best_score = score
                best_acts = [spec.action]
        return best_acts[0]

    def spatial_cell(
        self, state: Tuple[int, int, int, str, int], last_action: Optional[int] = None
    ) -> Tuple[int, int]:
        return (state[0], state[1])

    def spatial_metadata(self) -> Dict[str, Any]:
        cells: List[List[Dict[str, Any]]] = []
        for r in range(self.rows):
            row_cells: List[Dict[str, Any]] = []
            for c in range(self.cols):
                pos = (r, c)
                terrain = "empty"
                if pos == self.start:
                    terrain = "start"
                elif pos == self.goal:
                    terrain = "goal"
                elif pos in self.walls:
                    terrain = "wall"
                elif pos in self.hazards:
                    terrain = "hazard"
                elif pos in self.storms:
                    terrain = "storm"
                elif pos in self.beacons:
                    terrain = "beacon"
                row_cells.append(
                    {
                        "row": r,
                        "col": c,
                        "terrain": terrain,
                        "stormRisk": self.storms.get(pos, 0.0),
                    }
                )
            cells.append(row_cells)
        return {
            "supported": True,
            "kind": "gridworld",
            "rows": self.rows,
            "cols": self.cols,
            "start": list(self.start),
            "goal": list(self.goal),
            "cells": cells,
        }

    def action_slot_labels(self) -> List[str]:
        return ["North (↑)", "East (→)", "South (↓)", "West (←)"]


# ---------------------------------------------------------------------------
# 2. Tactical Connect-4 (6x7 Adversarial Zero-Sum Game)
# ---------------------------------------------------------------------------

C4_ROWS = 6
C4_COLS = 7
C4_PRIORS = [0.08, 0.12, 0.18, 0.24, 0.18, 0.12, 0.08]

CONNECT4_PRESETS: Dict[str, Dict[str, Any]] = {
    "fork_trap": {
        "name": "Contested Center Tactical Clash",
        "moves": [3, 3, 2, 4, 3, 2, 4, 4],
        "description": "Sharp midgame tactical battle: central columns contest diagonal threats with high rollout variance while flank blunders drop sharply.",
    },
    "center_opening": {
        "name": "Symmetric Opening (Center Control)",
        "moves": [3, 2],
        "description": "Early opening position illustrating MCTS center-column visit concentration and symmetric outer decay.",
    },
    "endgame_defense": {
        "name": "Forced Tactical Block Squeeze",
        "moves": [3, 2, 5, 2, 0, 2],
        "description": "Opponent threatens an immediate vertical 4-in-a-row on Col 3: watch uncertainty collapse onto the sole saving block!",
    },
}


def _c4_drop(board: Tuple[int, ...], col: int, piece: int) -> Optional[Tuple[Tuple[int, ...], int]]:
    for r in range(C4_ROWS - 1, -1, -1):
        idx = r * C4_COLS + col
        if board[idx] == 0:
            lst = list(board)
            lst[idx] = piece
            return (tuple(lst), r)
    return None


def _c4_check_win_at(board: Tuple[int, ...], row: int, col: int, piece: int) -> bool:
    for dr, dc in ((0, 1), (1, 0), (1, 1), (1, -1)):
        count = 1
        for sign in (1, -1):
            nr, nc = row + sign * dr, col + sign * dc
            while 0 <= nr < C4_ROWS and 0 <= nc < C4_COLS and board[nr * C4_COLS + nc] == piece:
                count += 1
                nr += sign * dr
                nc += sign * dc
        if count >= 4:
            return True
    return False


class Connect4Environment(BaseEnvironment):
    """6x7 Connect-4 environment with negamax player perspective and board cell attribution."""

    env_id = "connect4"
    name = "Tactical Connect-4 (6×7 Minimax MCTS)"
    is_two_player = True
    num_action_slots = 7
    max_heatmap_depth = 8

    def __init__(self, preset: str = "fork_trap", custom_moves: Optional[List[int]] = None) -> None:
        self.preset = preset if preset in CONNECT4_PRESETS else "fork_trap"
        moves = custom_moves if custom_moves is not None else CONNECT4_PRESETS[self.preset]["moves"]
        self.applied_moves: List[int] = []

        board: Tuple[int, ...] = tuple([0] * (C4_ROWS * C4_COLS))
        turn = 1  # +1 for Player 1, -1 for Player 2
        winner = 0
        last_cell = (-1, -1)

        for col in moves:
            if not (0 <= col < C4_COLS) or winner != 0:
                continue
            dropped = _c4_drop(board, col, turn)
            if dropped is None:
                continue
            board, row = dropped
            self.applied_moves.append(col)
            last_cell = (row, col)
            if _c4_check_win_at(board, row, col, turn):
                winner = turn
                break
            turn = -turn

        self.root_player = turn
        # State tuple: (board_42, player_to_move, winner, last_row, last_col, moves_left)
        empty_count = sum(1 for cell in board if cell == 0)
        self._initial_state = (board, turn, winner, last_cell[0], last_cell[1], empty_count)

    def root_state(self) -> Tuple[Tuple[int, ...], int, int, int, int, int]:
        return self._initial_state

    def current_player(self, state: Tuple[Tuple[int, ...], int, int, int, int, int]) -> int:
        # Normalize relative to `self.root_player` so +1 is ALWAYS the root decision maker!
        return 1 if state[1] == self.root_player else -1

    def legal_actions(self, state: Tuple[Tuple[int, ...], int, int, int, int, int]) -> List[ActionSpec]:
        if self.is_terminal(state):
            return []
        board = state[0]
        actions: List[ActionSpec] = []
        for col in range(C4_COLS):
            if board[col] == 0:
                actions.append(ActionSpec(col, f"Col {col + 1}", f"C{col + 1}", C4_PRIORS[col]))
        return actions

    def is_terminal(self, state: Tuple[Tuple[int, ...], int, int, int, int, int]) -> bool:
        _, _, winner, _, _, empty_count = state
        return winner != 0 or empty_count <= 0

    def terminal_reward(self, state: Tuple[Tuple[int, ...], int, int, int, int, int]) -> float:
        winner = state[2]
        if winner == 0:
            return 0.5
        return 1.0 if winner == self.root_player else 0.0

    def step(
        self,
        state: Tuple[Tuple[int, ...], int, int, int, int, int],
        action: int,
        rng: random.Random,
    ) -> Tuple[Tuple[int, ...], int, int, int, int, int]:
        if self.is_terminal(state):
            return state
        board, turn, _, _, _, empty_count = state
        dropped = _c4_drop(board, action, turn)
        if dropped is None:
            return state
        next_board, row = dropped
        won = _c4_check_win_at(next_board, row, action, turn)
        winner = turn if won else 0
        return (next_board, -turn, winner, row, action, empty_count - 1)

    def _select_rollout_action(
        self,
        state: Tuple[Tuple[int, ...], int, int, int, int, int],
        actions: List[ActionSpec],
        rng: random.Random,
        rollout_policy: str,
    ) -> int:
        if rollout_policy == "random":
            return rng.choice(actions).action
        # Fast 1-ply win / block tactical check (with slight stochasticity for realistic rollout variance)
        board, turn, _, _, _, _ = state
        if rng.random() < 0.85:
            # 1. Immediate win
            for spec in actions:
                dropped = _c4_drop(board, spec.action, turn)
                if dropped and _c4_check_win_at(dropped[0], dropped[1], spec.action, turn):
                    return spec.action
            # 2. Immediate forced block
            for spec in actions:
                dropped = _c4_drop(board, spec.action, -turn)
                if dropped and _c4_check_win_at(dropped[0], dropped[1], spec.action, -turn):
                    return spec.action
        # Slight center bias
        weights = [C4_PRIORS[spec.action] + 0.08 for spec in actions]
        total = sum(weights)
        pick = rng.random() * total
        acc = 0.0
        for spec, w in zip(actions, weights):
            acc += w
            if pick <= acc:
                return spec.action
        return actions[-1].action

    def spatial_cell(
        self,
        state: Tuple[Tuple[int, ...], int, int, int, int, int],
        last_action: Optional[int] = None,
    ) -> Optional[Tuple[int, int]]:
        row, col = state[3], state[4]
        if 0 <= row < C4_ROWS and 0 <= col < C4_COLS:
            return (row, col)
        return None

    def spatial_metadata(self) -> Dict[str, Any]:
        board = self._initial_state[0]
        cells: List[List[Dict[str, Any]]] = []
        for r in range(C4_ROWS):
            row_cells: List[Dict[str, Any]] = []
            for c in range(C4_COLS):
                raw_piece = board[r * C4_COLS + c]
                piece = 0
                if raw_piece != 0:
                    piece = 1 if raw_piece == 1 else 2
                row_cells.append(
                    {
                        "row": r,
                        "col": c,
                        "terrain": "occupied" if piece != 0 else "slot",
                        "piece": piece,
                    }
                )
            cells.append(row_cells)
        return {
            "supported": True,
            "kind": "connect4",
            "rows": C4_ROWS,
            "cols": C4_COLS,
            "rootPlayer": 1 if self.root_player == 1 else 2,
            "appliedMoves": self.applied_moves,
            "cells": cells,
        }

    def action_slot_labels(self) -> List[str]:
        return [f"Col {i + 1}" for i in range(C4_COLS)]


# ---------------------------------------------------------------------------
# 3. Synthetic Deceptive Search Tree (Coquelin-Munos Diagnostic Benchmark)
# ---------------------------------------------------------------------------

DECEPTIVE_ARMS = [
    ActionSpec(0, "Branch A (Deceptive Trap)", "A:Trap", 0.30),
    ActionSpec(1, "Branch B (Hidden Optimum)", "B:Opt", 0.20),
    ActionSpec(2, "Branch C (High-Noise 50/50)", "C:Noise", 0.20),
    ActionSpec(3, "Branch D (Safe Suboptimal)", "D:Safe", 0.18),
    ActionSpec(4, "Branch E (Dominated Arm)", "E:Low", 0.12),
]


class DeceptiveTreeEnvironment(BaseEnvironment):
    """Depth-6 benchmark tree designed to expose MCTS exploration vs. variance behavior."""

    env_id = "deceptive_tree"
    name = "Deceptive Search Tree (5-Arm Benchmark)"
    is_two_player = False
    num_action_slots = 5
    max_heatmap_depth = 6

    def __init__(self, preset: str = "coquelin_munos") -> None:
        self.preset = preset
        self.horizon = 6

    def root_state(self) -> Tuple[int, ...]:
        return ()

    def legal_actions(self, state: Tuple[int, ...]) -> List[ActionSpec]:
        if len(state) >= self.horizon:
            return []
        if len(state) == 0:
            return list(DECEPTIVE_ARMS)
        # Inner tree has 3 continuation sub-actions (0, 1, 2) mapped onto columns 0..4 for visualization
        return [
            ActionSpec(0, "Left Subtree", "L", 0.36),
            ActionSpec(1, "Mid Subtree", "M", 0.34),
            ActionSpec(2, "Right Subtree", "R", 0.30),
        ]

    def is_terminal(self, state: Tuple[int, ...]) -> bool:
        return len(state) >= self.horizon

    def step(self, state: Tuple[int, ...], action: int, rng: random.Random) -> Tuple[int, ...]:
        if self.is_terminal(state):
            return state
        return state + (action,)

    def rollout(self, state: Tuple[int, ...], rng: random.Random, rollout_policy: str = "heuristic") -> float:
        cur = state
        while len(cur) < self.horizon:
            acts = self.legal_actions(cur)
            if rollout_policy == "heuristic" and len(cur) > 0 and rng.random() < 0.55:
                # Mild bias toward action 0 at shallow nodes (makes deceptive trap even more realistic!)
                cur = cur + (0,)
            else:
                cur = cur + (rng.choice(acts).action,)
        return self._evaluate_leaf(cur, rng)

    def terminal_reward(self, state: Tuple[int, ...]) -> float:
        return self._evaluate_leaf(state, random.Random(hash(state) & 0xFFFFFFFF))

    def _evaluate_leaf(self, path: Tuple[int, ...], rng: random.Random) -> float:
        if not path:
            return 0.5
        root_arm = path[0]
        sub = path[1:]

        if root_arm == 0:
            # Deceptive Trap: shallow-favored path (many 0s) hits a high-variance bimodal cliff!
            zeros = sum(1 for a in sub if a == 0)
            if zeros >= 3:
                return 0.96 if rng.random() < 0.42 else 0.06
            return 0.92 if rng.random() < 0.62 else 0.14
        if root_arm == 1:
            # Hidden Optimum: consistent high payoff especially down balanced subtrees (action 1)
            ones = sum(1 for a in sub if a == 1)
            base = 0.77 + 0.03 * ones
            noise = rng.gauss(0.0, 0.09)
            return max(0.0, min(1.0, base + noise))
        if root_arm == 2:
            # Maximum Bernoulli variance coin-flip
            return 0.99 if rng.random() < 0.54 else 0.02
        if root_arm == 3:
            # Low-variance safe suboptimal branch (~0.67 +/- 0.04)
            return max(0.0, min(1.0, 0.67 + rng.gauss(0.0, 0.045)))
        # Dominated arm (~0.31)
        return max(0.0, min(1.0, 0.31 + rng.gauss(0.0, 0.11)))

    def spatial_cell(self, state: Tuple[int, ...], last_action: Optional[int] = None) -> Optional[Tuple[int, int]]:
        if not state:
            return None
        depth_row = min(self.horizon - 1, len(state) - 1)
        root_col = state[0]
        return (depth_row, root_col)

    def spatial_metadata(self) -> Dict[str, Any]:
        cells: List[List[Dict[str, Any]]] = []
        arm_names = ["Trap (A)", "Optimum (B)", "High-Var (C)", "Safe (D)", "Low (E)"]
        for r in range(self.horizon):
            row_cells: List[Dict[str, Any]] = []
            for c in range(5):
                row_cells.append(
                    {
                        "row": r,
                        "col": c,
                        "terrain": "tree_layer",
                        "label": f"D{r + 1}·{arm_names[c]}",
                    }
                )
            cells.append(row_cells)
        return {
            "supported": True,
            "kind": "deceptive_tree",
            "rows": self.horizon,
            "cols": 5,
            "rowLabels": [f"Depth {d + 1}" for d in range(self.horizon)],
            "colLabels": arm_names,
            "cells": cells,
        }

    def action_slot_labels(self) -> List[str]:
        return [spec.short_label for spec in DECEPTIVE_ARMS]


ENVIRONMENT_CATALOG: List[Dict[str, Any]] = [
    {
        "id": "gridworld",
        "name": "Stochastic Hazard GridWorld (8×8)",
        "badge": "Spatial MDP",
        "description": "Contrasts a fast high-variance Storm Ridge shortcut against a consistent Safe Harbor detour on an 8×8 spatial heatmap.",
        "presets": [
            {
                "id": "risky_shortcut",
                "name": "Storm Ridge Shortcut vs. Safe Detour",
                "description": "North leads into turbulent high-variance storm cells (σ² ≈ 0.22); East takes the low-variance bridge (Q ≈ 0.84, σ² ≈ 0.02).",
            },
            {
                "id": "crosswind_canyon",
                "name": "Crosswind Canyon & Beacons",
                "description": "Central canyon shortcut features crosswind deflection hazards versus sheltered flanking corridors.",
            },
        ],
    },
    {
        "id": "connect4",
        "name": "Tactical Connect-4 (6×7 Adversarial)",
        "badge": "Minimax Game",
        "description": "Adversarial two-player MCTS with negamax backpropagation, 6×7 board attribution heatmap, and interactive column play.",
        "presets": [
            {"id": k, "name": v["name"], "description": v["description"], "moves": v["moves"]}
            for k, v in CONNECT4_PRESETS.items()
        ],
    },
    {
        "id": "deceptive_tree",
        "name": "Deceptive Search Tree (Coquelin-Munos)",
        "badge": "Bandit Benchmark",
        "description": "5-arm depth-6 benchmark tree with a bimodal deceptive trap, hidden deep optimum, high-noise coin flip, and safe mediocre arm.",
        "presets": [
            {
                "id": "coquelin_munos",
                "name": "5-Arm Deceptive Horizon-6 Benchmark",
                "description": "Canonical stress-test comparing UCB1, UCB-Tuned, Thompson Sampling, and custom variance-penalized policies.",
            }
        ],
    },
]


def create_environment(
    env_id: str, preset: str = "", custom_moves: Optional[List[int]] = None
) -> BaseEnvironment:
    if env_id == "connect4":
        return Connect4Environment(preset=preset or "fork_trap", custom_moves=custom_moves)
    if env_id == "deceptive_tree":
        return DeceptiveTreeEnvironment(preset=preset or "coquelin_munos")
    return StochasticGridWorld(preset=preset or "risky_shortcut")
