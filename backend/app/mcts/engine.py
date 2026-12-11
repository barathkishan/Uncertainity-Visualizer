"""Streaming Monte Carlo Tree Search (MCTS) engine with real-time uncertainty telemetry."""

from __future__ import annotations

import math
import random
import time
from dataclasses import dataclass, field
from typing import Any, Dict, List, Optional, Tuple

from .custom_policy import SelectionFn, compile_custom_selection_policy
from .environments import ActionSpec, BaseEnvironment, create_environment
from .stats import (
    WelfordAccumulator,
    ucb1_bonus,
    ucb_tuned_bonus,
    wilson_interval,
)


@dataclass
class MCTSNode:
    node_id: int
    depth: int
    action: Optional[int]
    action_label: str
    short_label: str
    prior: float
    mover: int  # +1 if root player chose `action` to reach this node, -1 if opponent chose `action`
    turn_to_move: int  # +1 if root player acts FROM this node, -1 if opponent acts FROM this node
    representative_state: Any
    parent: Optional["MCTSNode"] = None
    children: Dict[int, "MCTSNode"] = field(default_factory=dict)
    untried_actions: List[ActionSpec] = field(default_factory=list)
    mover_stats: WelfordAccumulator = field(default_factory=WelfordAccumulator)
    root_stats: WelfordAccumulator = field(default_factory=WelfordAccumulator)


class MCTSSession:
    """Stateful MCTS simulation session supporting incremental rollout batches and live diagnostics."""

    def __init__(
        self,
        env_id: str = "gridworld",
        preset: str = "risky_shortcut",
        selection_policy: str = "ucb1",
        exploration_c: float = 1.414,
        rollout_policy: str = "heuristic",
        total_budget: int = 800,
        custom_policy_code: Optional[str] = None,
        custom_moves: Optional[List[int]] = None,
        seed: Optional[int] = None,
    ) -> None:
        self.env_id = env_id
        self.preset = preset
        self.selection_policy = selection_policy
        self.exploration_c = float(exploration_c)
        self.rollout_policy = rollout_policy
        self.total_budget = max(1, min(1500, int(total_budget)))
        self.custom_policy_code = custom_policy_code
        if custom_moves is not None and len(custom_moves) > 42:
            raise ValueError("custom_moves cannot exceed 42 plies.")
        self.custom_moves = custom_moves
        self.max_nodes = 2000
        self.seed = seed if seed is not None else random.randint(1, 999_999)
        self.rng = random.Random(self.seed)

        self.custom_fn: Optional[SelectionFn] = None
        if self.selection_policy == "custom":
            if not custom_policy_code:
                raise ValueError("Custom selection policy selected, but no Python code was provided.")
            self.custom_fn = compile_custom_selection_policy(custom_policy_code)

        self.env: BaseEnvironment = create_environment(env_id, preset, custom_moves)
        self._next_node_id = 0
        root_state = self.env.root_state()
        self.root = self._create_node(
            depth=0,
            action=None,
            action_label="Root",
            short_label="Root",
            prior=1.0,
            mover=1,
            state=root_state,
            parent=None,
        )

        # Aggregated telemetry maps
        self.rollouts_completed = 0
        self.started_at = time.perf_counter()
        self.elapsed_sec = 0.0
        self.last_rollout_path: List[int] = [0]
        self.last_rollout_cells: List[List[int]] = []
        self.last_rollout_reward: float = 0.0

        # Spatial (row, col) accumulators (always from root player's reward perspective)
        self.spatial_meta = self.env.spatial_metadata()
        self.spatial_stats: Dict[Tuple[int, int], WelfordAccumulator] = {}
        self.spatial_action_counts: Dict[Tuple[int, int], Dict[int, int]] = {}

        # Depth x ActionSlot accumulators: depth in [1..max_heatmap_depth], slot in [0..num_action_slots-1]
        self.depth_action_stats: Dict[Tuple[int, int], WelfordAccumulator] = {}

        # Downsampled convergence history across rollouts
        self.convergence_history: List[Dict[str, Any]] = []
        self._last_leader_action: Optional[int] = None
        self.leader_switches = 0

    def _create_node(
        self,
        depth: int,
        action: Optional[int],
        action_label: str,
        short_label: str,
        prior: float,
        mover: int,
        state: Any,
        parent: Optional[MCTSNode],
    ) -> MCTSNode:
        nid = self._next_node_id
        self._next_node_id += 1
        legal = list(self.env.legal_actions(state))
        node = MCTSNode(
            node_id=nid,
            depth=depth,
            action=action,
            action_label=action_label,
            short_label=short_label,
            prior=prior,
            mover=mover,
            turn_to_move=self.env.current_player(state),
            representative_state=state,
            parent=parent,
            untried_actions=legal,
        )
        return node

    def _score_child(self, parent: MCTSNode, child: MCTSNode) -> float:
        n_child = child.mover_stats.count
        if n_child == 0:
            return float("inf")
        n_parent = max(1, parent.mover_stats.count)
        q_val = child.mover_stats.mean
        var_val = child.mover_stats.sample_variance
        c = self.exploration_c

        if self.selection_policy == "ucb_tuned":
            return q_val + ucb_tuned_bonus(var_val, n_child, n_parent, c)
        if self.selection_policy == "puct":
            u_puct = c * child.prior * (math.sqrt(n_parent) / (1.0 + n_child))
            return q_val + u_puct
        if self.selection_policy == "thompson":
            wins = max(0.0, min(float(n_child), child.mover_stats.sum_value))
            losses = max(0.0, float(n_child) - wins)
            # Scale exploration_c slightly into prior concentration
            prior_scale = max(0.25, min(3.0, c / 1.414))
            return self.rng.betavariate(prior_scale + wins, prior_scale + losses)
        if self.selection_policy == "custom" and self.custom_fn is not None:
            return self.custom_fn(n_parent, n_child, q_val, var_val, c, child.prior)
        # Default: UCB1
        return q_val + ucb1_bonus(n_child, n_parent, c)

    def _is_deterministic_domain(self) -> bool:
        return self.env_id in ("connect4", "deceptive_tree")

    def step_rollouts(self, count: int = 1, build_snapshot: bool = True) -> Dict[str, Any]:
        """Run `count` MCTS rollouts and optionally return a complete live telemetry frame."""
        t0 = time.perf_counter()
        n_runs = max(1, min(1500, int(count)))
        is_det = self.env_id in ("connect4", "deceptive_tree")

        for _ in range(n_runs):
            self._run_single_rollout(is_det)

        self.elapsed_sec += time.perf_counter() - t0
        return self.snapshot() if build_snapshot else {}

    def _run_single_rollout(self, is_deterministic: bool) -> None:
        node = self.root
        cur_state = self.env.root_state()
        traversed_nodes: List[MCTSNode] = [node]
        visited_spatial: List[Tuple[Tuple[int, int], Optional[int]]] = []

        root_cell = self.env.spatial_cell(cur_state, None)
        if root_cell is not None:
            visited_spatial.append((root_cell, None))

        # 1. Selection & Open/Closed-Loop Traversal
        while not self.env.is_terminal(cur_state):
            # Sync available legal actions for stochastic states where legal action set may vary
            legal_now = self.env.legal_actions(cur_state)
            if not legal_now:
                break
            legal_map = {spec.action: spec for spec in legal_now}

            # Check for legal untried actions not yet in `node.children` (bounded by max_nodes)
            unexpanded = (
                [spec for spec in legal_now if spec.action not in node.children]
                if self._next_node_id < self.max_nodes
                else []
            )
            if unexpanded:
                # 2. Expansion: prioritize higher-prior actions with random tie-breaking
                max_p = max(s.prior for s in unexpanded)
                top_candidates = [s for s in unexpanded if abs(s.prior - max_p) <= 1e-6]
                chosen_spec = self.rng.choice(top_candidates)
                mover_now = self.env.current_player(cur_state)
                if visited_spatial:
                    prev_pos, _ = visited_spatial[-1]
                    visited_spatial[-1] = (prev_pos, chosen_spec.action)

                next_state = self.env.step(cur_state, chosen_spec.action, self.rng)
                child = self._create_node(
                    depth=node.depth + 1,
                    action=chosen_spec.action,
                    action_label=chosen_spec.label,
                    short_label=chosen_spec.short_label,
                    prior=chosen_spec.prior,
                    mover=mover_now,
                    state=next_state,
                    parent=node,
                )
                node.children[chosen_spec.action] = child
                node.untried_actions = [u for u in node.untried_actions if u.action != chosen_spec.action]
                node = child
                cur_state = next_state
                traversed_nodes.append(node)
                cell = self.env.spatial_cell(cur_state, chosen_spec.action)
                if cell is not None:
                    visited_spatial.append((cell, None))
                break

            # All legal actions expanded -> score legal children with active selection policy
            best_child: Optional[MCTSNode] = None
            best_score = -1e18
            for act_id in legal_map:
                cand = node.children.get(act_id)
                if cand is None:
                    continue
                score = self._score_child(node, cand)
                # Tiny random tie-breaker
                score += self.rng.uniform(0.0, 1e-8)
                if score > best_score:
                    best_score = score
                    best_child = cand

            if best_child is None:
                break

            if visited_spatial:
                prev_pos, _ = visited_spatial[-1]
                visited_spatial[-1] = (prev_pos, best_child.action)

            if is_deterministic:
                cur_state = best_child.representative_state
            else:
                cur_state = self.env.step(cur_state, best_child.action, self.rng)  # type: ignore[arg-type]

            node = best_child
            traversed_nodes.append(node)
            cell = self.env.spatial_cell(cur_state, node.action)
            if cell is not None:
                visited_spatial.append((cell, None))

        # 3. Simulation (Rollout)
        if self.env.is_terminal(cur_state):
            reward_root = self.env.terminal_reward(cur_state)
        else:
            reward_root = self.env.rollout(cur_state, self.rng, self.rollout_policy)

        # 4. Backpropagation
        for t_node in traversed_nodes:
            t_node.root_stats.update(reward_root)
            mover_reward = reward_root if t_node.mover == 1 else (1.0 - reward_root)
            t_node.mover_stats.update(mover_reward)

            if 1 <= t_node.depth <= self.env.max_heatmap_depth and t_node.action is not None:
                slot = t_node.action
                if self.env_id == "deceptive_tree" and t_node.depth > 1:
                    # Attribute deep subtree rollouts to their originating root branch column (0..4)
                    root_branch = traversed_nodes[1].action if len(traversed_nodes) > 1 else 0
                    slot = root_branch if root_branch is not None else 0
                key = (t_node.depth, slot)
                acc = self.depth_action_stats.get(key)
                if acc is None:
                    acc = WelfordAccumulator()
                    self.depth_action_stats[key] = acc
                acc.update(reward_root)

        # Update spatial heatmap accumulators (deduplicating loops within a single trajectory)
        seen_cells = set()
        rollout_cells_list: List[List[int]] = []
        for pos, taken_action in visited_spatial:
            rollout_cells_list.append([pos[0], pos[1]])
            if pos not in seen_cells:
                seen_cells.add(pos)
                s_acc = self.spatial_stats.get(pos)
                if s_acc is None:
                    s_acc = WelfordAccumulator()
                    self.spatial_stats[pos] = s_acc
                s_acc.update(reward_root)
            if taken_action is not None:
                act_counts = self.spatial_action_counts.setdefault(pos, {})
                act_counts[taken_action] = act_counts.get(taken_action, 0) + 1

        self.rollouts_completed += 1
        self.last_rollout_path = [n.node_id for n in traversed_nodes]
        self.last_rollout_cells = rollout_cells_list
        self.last_rollout_reward = round(reward_root, 4)

        # Track leader switches & periodic convergence history
        if self.root.children:
            leader = max(self.root.children.values(), key=lambda ch: ch.root_stats.count)
            if self._last_leader_action is not None and leader.action != self._last_leader_action:
                self.leader_switches += 1
            self._last_leader_action = leader.action

        if self._should_record_history():
            self._append_convergence_point()

    def _should_record_history(self) -> bool:
        r = self.rollouts_completed
        if r <= 25:
            return True
        if r <= 200 and r % 5 == 0:
            return True
        if r <= 1000 and r % 15 == 0:
            return True
        if r % 30 == 0 or r == self.total_budget:
            return True
        return False

    def _append_convergence_point(self) -> None:
        parent_n = max(1, self.root.root_stats.count)
        point: Dict[str, Any] = {
            "rollout": self.rollouts_completed,
            "rootMean": round(self.root.root_stats.mean, 4),
            "rootVariance": round(self.root.root_stats.sample_variance, 4),
            "actions": {},
        }
        for act_id, child in sorted(self.root.children.items()):
            bounds = child.root_stats.all_bounds(parent_n, self.exploration_c)
            point["actions"][str(act_id)] = {
                "label": child.short_label,
                "visits": child.root_stats.count,
                "share": round(child.root_stats.count / parent_n, 4),
                "mean": round(child.root_stats.mean, 4),
                "variance": round(child.root_stats.sample_variance, 4),
                "wilson": [bounds["wilson"]["lower"], bounds["wilson"]["upper"]],
                "hoeffding": [bounds["hoeffding"]["lower"], bounds["hoeffding"]["upper"]],
                "beta": [bounds["beta"]["lower"], bounds["beta"]["upper"]],
                "empirical": [bounds["empirical"]["lower"], bounds["empirical"]["upper"]],
            }
        self.convergence_history.append(point)
        if len(self.convergence_history) > 140:
            # Keep compact even-spaced history while preserving early & latest points
            self.convergence_history = (
                self.convergence_history[:20] + self.convergence_history[20::2]
            )

    def _build_root_actions(self) -> List[Dict[str, Any]]:
        parent_n = max(1, self.root.root_stats.count)
        legal_specs = {spec.action: spec for spec in self.env.legal_actions(self.env.root_state())}
        all_ids = sorted(set(legal_specs.keys()) | set(self.root.children.keys()))
        items: List[Dict[str, Any]] = []

        for act_id in all_ids:
            child = self.root.children.get(act_id)
            spec = legal_specs.get(act_id)
            if child is None:
                items.append(
                    {
                        "action": act_id,
                        "label": spec.label if spec else f"Action {act_id}",
                        "shortLabel": spec.short_label if spec else f"A{act_id}",
                        "prior": round(spec.prior if spec else 0.2, 3),
                        "visits": 0,
                        "visitShare": 0.0,
                        "winRate": 0.5,
                        "variance": 0.0,
                        "stdError": 0.5,
                        "ucbScore": None,
                        "exploreBonus": None,
                        "bounds": WelfordAccumulator().all_bounds(parent_n, self.exploration_c),
                    }
                )
                continue

            stats = child.root_stats
            bounds = stats.all_bounds(parent_n, self.exploration_c)
            raw_score = self._score_child(self.root, child)
            finite_score = round(raw_score, 4) if math.isfinite(raw_score) else None
            explore_bonus = (
                round(max(0.0, raw_score - child.mover_stats.mean), 4)
                if math.isfinite(raw_score)
                else None
            )
            items.append(
                {
                    "action": act_id,
                    "label": child.action_label,
                    "shortLabel": child.short_label,
                    "prior": round(child.prior, 3),
                    "visits": stats.count,
                    "visitShare": round(stats.count / parent_n, 4),
                    "winRate": round(stats.mean, 4),
                    "variance": round(stats.sample_variance, 4),
                    "stdError": round(stats.std_error, 4),
                    "ucbScore": finite_score,
                    "exploreBonus": explore_bonus,
                    "bounds": bounds,
                }
            )
        return items

    def _build_spatial_heatmap(self) -> Dict[str, Any]:
        if not self.spatial_meta.get("supported"):
            return {"supported": False}

        rows = self.spatial_meta["rows"]
        cols = self.spatial_meta["cols"]
        base_cells = self.spatial_meta["cells"]
        max_visits = max((acc.count for acc in self.spatial_stats.values()), default=1)
        total_visits = max(1, self.root.root_stats.count)
        action_arrows = {0: "↑", 1: "→", 2: "↓", 3: "←"}

        matrix: List[List[Dict[str, Any]]] = []
        for r in range(rows):
            row_out: List[Dict[str, Any]] = []
            for c in range(cols):
                meta = dict(base_cells[r][c])
                acc = self.spatial_stats.get((r, c))
                act_map = self.spatial_action_counts.get((r, c), {})
                dominant_action = max(act_map.items(), key=lambda kv: kv[1])[0] if act_map else None

                if acc is None or acc.count == 0:
                    meta.update(
                        {
                            "visits": 0,
                            "visitIntensity": 0.0,
                            "winRate": None,
                            "variance": None,
                            "ciWidth": None,
                            "ciLower": None,
                            "ciUpper": None,
                            "dominantAction": None,
                            "dominantArrow": None,
                        }
                    )
                else:
                    w_lo, w_hi = wilson_interval(acc.mean, acc.count)
                    log_intensity = math.log1p(acc.count) / max(1e-6, math.log1p(max_visits))
                    meta.update(
                        {
                            "visits": acc.count,
                            "visitShare": round(acc.count / total_visits, 4),
                            "visitIntensity": round(log_intensity, 4),
                            "winRate": round(acc.mean, 4),
                            "variance": round(acc.sample_variance, 4),
                            "ciLower": round(w_lo, 4),
                            "ciUpper": round(w_hi, 4),
                            "ciWidth": round(w_hi - w_lo, 4),
                            "dominantAction": dominant_action,
                            "dominantArrow": action_arrows.get(dominant_action)
                            if self.env_id == "gridworld" and dominant_action is not None
                            else None,
                        }
                    )
                row_out.append(meta)
            matrix.append(row_out)

        return {
            **self.spatial_meta,
            "maxVisits": max_visits,
            "cells": matrix,
        }

    def _build_depth_action_heatmap(self) -> Dict[str, Any]:
        max_d = self.env.max_heatmap_depth
        n_slots = self.env.num_action_slots
        col_labels = self.env.action_slot_labels()
        max_visits = max((acc.count for acc in self.depth_action_stats.values()), default=1)

        rows_out: List[List[Dict[str, Any]]] = []
        for d in range(1, max_d + 1):
            row_cells: List[Dict[str, Any]] = []
            for slot in range(n_slots):
                acc = self.depth_action_stats.get((d, slot))
                if acc is None or acc.count == 0:
                    row_cells.append(
                        {
                            "depth": d,
                            "slot": slot,
                            "label": f"D{d} · {col_labels[slot]}",
                            "visits": 0,
                            "visitIntensity": 0.0,
                            "winRate": None,
                            "variance": None,
                            "ciWidth": None,
                            "ciLower": None,
                            "ciUpper": None,
                        }
                    )
                else:
                    w_lo, w_hi = wilson_interval(acc.mean, acc.count)
                    intensity = math.log1p(acc.count) / max(1e-6, math.log1p(max_visits))
                    row_cells.append(
                        {
                            "depth": d,
                            "slot": slot,
                            "label": f"D{d} · {col_labels[slot]}",
                            "visits": acc.count,
                            "visitIntensity": round(intensity, 4),
                            "winRate": round(acc.mean, 4),
                            "variance": round(acc.sample_variance, 4),
                            "ciLower": round(w_lo, 4),
                            "ciUpper": round(w_hi, 4),
                            "ciWidth": round(w_hi - w_lo, 4),
                        }
                    )
            rows_out.append(row_cells)

        return {
            "depths": max_d,
            "slots": n_slots,
            "rowLabels": [f"Depth {d}" for d in range(1, max_d + 1)],
            "colLabels": col_labels,
            "maxVisits": max_visits,
            "cells": rows_out,
        }

    def _build_tree_snapshot(self, max_depth: int = 3, max_children_per_node: int = 5) -> Dict[str, Any]:
        active_set = set(self.last_rollout_path)

        def serialize(node: MCTSNode) -> Dict[str, Any]:
            parent_n = max(1, node.parent.root_stats.count) if node.parent else max(1, node.root_stats.count)
            w_lo, w_hi = wilson_interval(node.root_stats.mean, node.root_stats.count)
            children_sorted = sorted(
                node.children.values(),
                key=lambda ch: ch.root_stats.count,
                reverse=True,
            )
            trimmed_children: List[Dict[str, Any]] = []
            hidden_count = 0
            if node.depth < max_depth:
                selected = children_sorted[:max_children_per_node]
                hidden_count = max(0, len(children_sorted) - len(selected))
                trimmed_children = [serialize(ch) for ch in selected if ch.root_stats.count > 0]

            return {
                "id": node.node_id,
                "depth": node.depth,
                "action": node.action,
                "label": node.action_label,
                "shortLabel": node.short_label,
                "turn": "Root" if node.turn_to_move == 1 else "Opponent",
                "visits": node.root_stats.count,
                "visitShare": round(node.root_stats.count / parent_n, 4),
                "winRate": round(node.root_stats.mean, 4),
                "variance": round(node.root_stats.sample_variance, 4),
                "ciLower": round(w_lo, 4),
                "ciUpper": round(w_hi, 4),
                "ciWidth": round(w_hi - w_lo, 4),
                "onLastRollout": node.node_id in active_set,
                "hiddenChildren": hidden_count,
                "children": trimmed_children,
            }

        return {
            "totalNodes": self._next_node_id,
            "root": serialize(self.root),
        }

    def _diagnose_search(self, root_actions: List[Dict[str, Any]]) -> Dict[str, Any]:
        visited = [a for a in root_actions if a["visits"] > 0]
        total_v = sum(a["visits"] for a in visited)
        k = max(1, len(root_actions))

        if total_v == 0 or not visited:
            return {
                "visitEntropy": 1.0,
                "effectiveBranching": float(k),
                "meanCiWidth": 1.0,
                "weightedVariance": 0.0,
                "confidenceSeparation": -1.0,
                "certifiedBestAction": None,
                "leaderAction": None,
                "leaderSwitches": 0,
                "insights": [],
            }

        # Normalized Shannon entropy of root visit distribution
        raw_entropy = 0.0
        for a in visited:
            p = a["visits"] / total_v
            if p > 0:
                raw_entropy -= p * math.log(p)
        norm_entropy = raw_entropy / math.log(k) if k > 1 else 0.0
        eff_branching = math.exp(raw_entropy)

        mean_ci = sum((a["visits"] / total_v) * a["bounds"]["wilson"]["width"] for a in visited)
        weighted_var = sum((a["visits"] / total_v) * a["variance"] for a in visited)

        by_visits = sorted(root_actions, key=lambda a: (a["visits"], a["winRate"]), reverse=True)
        leader = by_visits[0]
        others = [a for a in by_visits[1:]]
        leader_lcb = leader["bounds"]["wilson"]["lower"]
        max_other_ucb = max((a["bounds"]["wilson"]["upper"] for a in others), default=0.0)
        separation = round(leader_lcb - max_other_ucb, 4)
        certified = leader["label"] if separation > 0 and self.rollouts_completed >= 25 else None

        insights: List[Dict[str, str]] = []

        if certified:
            insights.append(
                {
                    "severity": "success",
                    "title": f"95% Confidence Separation on {leader['label']}",
                    "detail": (
                        f"{leader['label']} lower bound ({leader_lcb:.2f}) exceeds every rival's "
                        f"95% upper bound ({max_other_ucb:.2f}) by +{separation:.2f}."
                    ),
                }
            )

        # Detect high-variance trap branches absorbing substantial budget
        high_var_arms = [
            a for a in visited if a["visits"] >= 8 and a["variance"] >= 0.16 and a["visitShare"] >= 0.16
        ]
        if high_var_arms:
            trap = max(high_var_arms, key=lambda a: a["variance"])
            insights.append(
                {
                    "severity": "warning",
                    "title": f"High-Variance Turbulence in {trap['label']}",
                    "detail": (
                        f"{trap['label']} exhibits σ² = {trap['variance']:.3f} while consuming "
                        f"{trap['visitShare'] * 100:.1f}% of rollouts. Try UCB-Tuned or Variance-Penalized policy."
                    ),
                }
            )

        # Detect over-exploration / flat frontier
        if self.rollouts_completed >= 100 and norm_entropy > 0.86:
            insights.append(
                {
                    "severity": "info",
                    "title": "Broad Exploration Frontier (High Policy Entropy)",
                    "detail": (
                        f"Normalized visit entropy is {norm_entropy:.2f} (effective branching {eff_branching:.1f}/{k}). "
                        f"Confidence bounds remain overlapping across multiple actions."
                    ),
                }
            )

        # Detect premature lock-in risk when exploration constant is very small
        if (
            self.rollouts_completed >= 40
            and leader["visitShare"] > 0.82
            and not certified
            and others
            and max(a["bounds"]["wilson"]["upper"] for a in others) > leader["winRate"] + 0.08
        ):
            insights.append(
                {
                    "severity": "warning",
                    "title": "Potential Premature Exploitation",
                    "detail": (
                        f"{leader['label']} absorbs {leader['visitShare'] * 100:.0f}% of visits, yet rival upper "
                        f"bounds ({max_other_ucb:.2f}) still exceed its empirical mean ({leader['winRate']:.2f})."
                    ),
                }
            )

        if not insights:
            insights.append(
                {
                    "severity": "info",
                    "title": "Balanced Exploration–Exploitation Trajectory",
                    "detail": (
                        f"Leading action {leader['label']} holds {leader['visitShare'] * 100:.1f}% visit share "
                        f"with Q = {leader['winRate']:.3f} and mean 95% CI width {mean_ci:.3f}."
                    ),
                }
            )

        return {
            "visitEntropy": round(norm_entropy, 4),
            "effectiveBranching": round(eff_branching, 2),
            "meanCiWidth": round(mean_ci, 4),
            "weightedVariance": round(weighted_var, 4),
            "confidenceSeparation": separation,
            "certifiedBestAction": certified,
            "leaderAction": leader["label"],
            "leaderWinRate": leader["winRate"],
            "leaderSwitches": self.leader_switches,
            "insights": insights,
        }

    def snapshot(self) -> Dict[str, Any]:
        root_actions = self._build_root_actions()
        diagnostics = self._diagnose_search(root_actions)
        throughput = round(self.rollouts_completed / max(1e-4, self.elapsed_sec), 1)

        return {
            "envId": self.env_id,
            "envName": self.env.name,
            "preset": self.preset,
            "isTwoPlayer": self.env.is_two_player,
            "selectionPolicy": self.selection_policy,
            "explorationC": self.exploration_c,
            "rolloutPolicy": self.rollout_policy,
            "seed": self.seed,
            "rollouts": self.rollouts_completed,
            "totalBudget": self.total_budget,
            "progress": round(min(1.0, self.rollouts_completed / self.total_budget), 4),
            "isComplete": self.rollouts_completed >= self.total_budget,
            "throughputRps": throughput,
            "totalNodes": self._next_node_id,
            "rootWinRate": round(self.root.root_stats.mean, 4),
            "rootVariance": round(self.root.root_stats.sample_variance, 4),
            "lastRolloutReward": self.last_rollout_reward,
            "lastRolloutCells": self.last_rollout_cells,
            "rootActions": root_actions,
            "spatialHeatmap": self._build_spatial_heatmap(),
            "depthActionHeatmap": self._build_depth_action_heatmap(),
            "tree": self._build_tree_snapshot(),
            "convergenceHistory": self.convergence_history,
            "diagnostics": diagnostics,
        }
