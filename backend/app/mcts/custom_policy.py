"""AST-validated custom Python MCTS selection policy compiler and presets (hardened against DoS)."""

from __future__ import annotations

import ast
import math
from typing import Callable, Dict, List

SelectionFn = Callable[[int, int, float, float, float, float], float]

MAX_POLICY_CHARS = 1500
MAX_AST_NODES = 100
MAX_AST_DEPTH = 12

POLICY_TEMPLATES: List[Dict[str, str]] = [
    {
        "id": "variance_penalized",
        "name": "Risk-Averse Variance-Penalized UCB",
        "description": "Subtracts an explicit variance penalty while preserving logarithmic exploration.",
        "code": (
            "def selection_score(parent_visits, child_visits, win_rate, variance, c, prior=0.25):\n"
            "    # Penalize high-variance trap branches while keeping UCB exploration\n"
            "    explore = c * sqrt(log(max(2, parent_visits)) / max(1, child_visits))\n"
            "    risk_penalty = 0.45 * variance\n"
            "    return win_rate - risk_penalty + explore\n"
        ),
    },
    {
        "id": "empirical_bernstein",
        "name": "Empirical-Bernstein Bound",
        "description": "Adapts exploration width directly to observed Welford variance + 1/N concentration.",
        "code": (
            "def selection_score(parent_visits, child_visits, win_rate, variance, c, prior=0.25):\n"
            "    ln_n = log(max(2, parent_visits))\n"
            "    n = max(1, child_visits)\n"
            "    eb_bonus = sqrt(2.0 * max(0.005, variance) * ln_n / n) + (3.0 * ln_n / n)\n"
            "    return win_rate + 0.55 * c * eb_bonus\n"
        ),
    },
    {
        "id": "alphazero_puct_variance",
        "name": "Variance-Boosted AlphaZero PUCT",
        "description": "Combines prior-weighted PUCT exploration with epistemic uncertainty boost.",
        "code": (
            "def selection_score(parent_visits, child_visits, win_rate, variance, c, prior=0.25):\n"
            "    u_puct = c * prior * sqrt(max(1, parent_visits)) / (1.0 + child_visits)\n"
            "    uncertainty_boost = 0.25 * sqrt(max(0.0, variance) / max(1, child_visits))\n"
            "    return win_rate + u_puct + uncertainty_boost\n"
        ),
    },
    {
        "id": "ucb1_classic",
        "name": "Classic Kocsis-Szepesvari UCB1",
        "description": "Canonical UCB1 upper confidence bound without variance adjustment.",
        "code": (
            "def selection_score(parent_visits, child_visits, win_rate, variance, c, prior=0.25):\n"
            "    return win_rate + c * sqrt(log(max(2, parent_visits)) / max(1, child_visits))\n"
        ),
    },
]


def _safe_pow(base: float, exp: float) -> float:
    b = float(base)
    e = float(exp)
    if abs(e) > 16.0 or abs(b) > 1e6:
        raise ValueError("Exponent or base exceeds sandbox numeric bounds.")
    return math.pow(b, e)


_ALLOWED_NAMES = {
    "sqrt": math.sqrt,
    "log": math.log,
    "log10": math.log10,
    "log2": math.log2,
    "exp": lambda x: math.exp(max(-40.0, min(40.0, float(x)))),
    "sin": math.sin,
    "cos": math.cos,
    "tanh": math.tanh,
    "atan": math.atan,
    "pow": _safe_pow,
    "abs": abs,
    "min": min,
    "max": max,
    "round": round,
    "float": float,
    "int": int,
    "pi": math.pi,
    "e": math.e,
}

_FORBIDDEN_AST_NODES = (
    ast.Import,
    ast.ImportFrom,
    ast.ClassDef,
    ast.AsyncFunctionDef,
    ast.With,
    ast.AsyncWith,
    ast.Try,
    ast.Raise,
    ast.Global,
    ast.Nonlocal,
    ast.Delete,
    ast.Lambda,
    ast.While,
    ast.For,
    ast.AsyncFor,
    ast.Yield,
    ast.YieldFrom,
    ast.Await,
    ast.List,
    ast.Dict,
    ast.Set,
    ast.Tuple,
    ast.ListComp,
    ast.SetComp,
    ast.DictComp,
    ast.GeneratorExp,
    ast.Subscript,
    ast.JoinedStr,
)

_FORBIDDEN_OPERATORS = (
    ast.Pow,     # Prevent giant integer `9 ** 9 ** 9` CPU/memory bombs; use bounded `pow(a, b)`
    ast.LShift,  # Prevent `1 << 100000000` memory bombs
    ast.RShift,
    ast.MatMult,
)


class CustomPolicyError(ValueError):
    """Raised when custom Python MCTS selection policy code fails validation."""


def _ast_depth(node: ast.AST, depth: int = 0) -> int:
    children = list(ast.iter_child_nodes(node))
    if not children:
        return depth
    return max(_ast_depth(ch, depth + 1) for ch in children)


def compile_custom_selection_policy(code: str) -> SelectionFn:
    """Validate and compile a user-defined `selection_score` Python function safely."""
    if not code or not code.strip():
        raise CustomPolicyError("Custom policy code cannot be empty.")
    if len(code) > MAX_POLICY_CHARS:
        raise CustomPolicyError(f"Custom policy code exceeds maximum length ({MAX_POLICY_CHARS} chars).")

    try:
        tree = ast.parse(code, filename="<custom_policy>", mode="exec")
    except SyntaxError as exc:
        raise CustomPolicyError(f"Syntax error on line {exc.lineno}: {exc.msg}") from exc

    all_nodes = list(ast.walk(tree))
    if len(all_nodes) > MAX_AST_NODES:
        raise CustomPolicyError(f"Policy expression is too complex (>{MAX_AST_NODES} AST nodes).")
    if _ast_depth(tree) > MAX_AST_DEPTH:
        raise CustomPolicyError("Policy expression nesting is too deep.")

    if any(not isinstance(stmt, ast.FunctionDef) for stmt in tree.body):
        raise CustomPolicyError("Top-level statements outside `def selection_score(...)` are not permitted.")

    fn_defs = [node for node in tree.body if isinstance(node, ast.FunctionDef)]
    if len(fn_defs) != 1 or fn_defs[0].name != "selection_score":
        raise CustomPolicyError(
            "Define exactly one function named `selection_score(parent_visits, child_visits, win_rate, variance, c, prior=0.25)`."
        )
    if fn_defs[0].decorator_list:
        raise CustomPolicyError("Function decorators are not permitted in the policy sandbox.")

    for node in all_nodes:
        if isinstance(node, _FORBIDDEN_AST_NODES):
            raise CustomPolicyError(f"Unsupported Python construct in policy sandbox: {type(node).__name__}.")
        if isinstance(node, ast.BinOp) and isinstance(node.op, _FORBIDDEN_OPERATORS):
            if isinstance(node.op, ast.Pow):
                raise CustomPolicyError("Use bounded `pow(base, exp)` instead of `**` operator.")
            raise CustomPolicyError(f"Operator {type(node.op).__name__} is disabled in policy sandbox.")
        if isinstance(node, ast.AugAssign) and isinstance(node.op, _FORBIDDEN_OPERATORS):
            raise CustomPolicyError(f"Operator {type(node.op).__name__} is disabled in policy sandbox.")
        if isinstance(node, ast.Attribute):
            raise CustomPolicyError("Attribute access is disabled in policy expressions; use provided math functions.")
        if isinstance(node, ast.Name) and node.id.startswith("__"):
            raise CustomPolicyError("Dunder identifiers are not permitted.")
        if isinstance(node, ast.Constant) and not isinstance(node.value, (int, float, bool, type(None))):
            # Allow docstring as first statement if Expr(Constant(str))
            is_docstring = (
                isinstance(fn_defs[0].body[0], ast.Expr)
                and fn_defs[0].body[0].value is node
                and isinstance(node.value, str)
                and len(node.value) <= 300
            )
            if not is_docstring:
                raise CustomPolicyError("Only numeric constants are permitted inside `selection_score`.")

    safe_globals = {"__builtins__": {}, **_ALLOWED_NAMES}
    namespace: Dict[str, object] = {}
    exec(compile(tree, "<custom_policy>", "exec"), safe_globals, namespace)
    fn = namespace.get("selection_score")
    if not callable(fn):
        raise CustomPolicyError("`selection_score` is not callable.")

    # Smoke test with sample MCTS inputs
    try:
        sample = float(fn(100, 10, 0.55, 0.08, 1.414, 0.25))
    except TypeError:
        raw_fn = fn

        def wrapped(p_v: int, c_v: int, wr: float, var: float, c_val: float, prior: float = 0.25) -> float:
            return float(raw_fn(p_v, c_v, wr, var, c_val))

        try:
            sample = wrapped(100, 10, 0.55, 0.08, 1.414, 0.25)
        except Exception as exc:
            raise CustomPolicyError(f"Runtime error testing `selection_score`: {exc}") from exc
        fn = wrapped
    except Exception as exc:
        raise CustomPolicyError(f"Runtime error testing `selection_score`: {exc}") from exc

    if math.isnan(sample):
        raise CustomPolicyError("`selection_score` returned NaN on test inputs.")

    def safe_selection(p_v: int, c_v: int, wr: float, var: float, c_val: float, prior: float = 0.25) -> float:
        try:
            val = float(fn(p_v, c_v, wr, var, c_val, prior))
        except Exception:
            return -1e9
        if math.isnan(val):
            return -1e9
        return max(-1e9, min(1e9, val))

    return safe_selection
