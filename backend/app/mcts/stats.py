"""Online Welford variance tracking and confidence/uncertainty bound estimators for MCTS."""

from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Dict, Tuple

Z_95 = 1.959963984540054


def _clamp01(value: float) -> float:
    return max(0.0, min(1.0, value))


def _betacf(a: float, b: float, x: float) -> float:
    """Lentz's continued fraction for regularized incomplete beta I_x(a, b)."""
    max_iter = 120
    eps = 3.0e-10
    fpmin = 1.0e-30

    qab = a + b
    qap = a + 1.0
    qam = a - 1.0
    c = 1.0
    d = 1.0 - qab * x / qap
    if abs(d) < fpmin:
        d = fpmin
    d = 1.0 / d
    h = d

    for m in range(1, max_iter + 1):
        m2 = 2 * m
        aa = m * (b - m) * x / ((qam + m2) * (a + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        h *= d * c

        aa = -(a + m) * (qab + m) * x / ((a + m2) * (qap + m2))
        d = 1.0 + aa * d
        if abs(d) < fpmin:
            d = fpmin
        c = 1.0 + aa / c
        if abs(c) < fpmin:
            c = fpmin
        d = 1.0 / d
        delta = d * c
        h *= delta
        if abs(delta - 1.0) < eps:
            break
    return h


def regularized_incomplete_beta(a: float, b: float, x: float) -> float:
    """Exact regularized incomplete beta function I_x(a, b) in pure Python."""
    if x <= 0.0:
        return 0.0
    if x >= 1.0:
        return 1.0
    ln_beta = math.lgamma(a) + math.lgamma(b) - math.lgamma(a + b)
    front = math.exp(a * math.log(x) + b * math.log(1.0 - x) - ln_beta)
    if x < (a + 1.0) / (a + b + 2.0):
        return front * _betacf(a, b, x) / a
    return 1.0 - front * _betacf(b, a, 1.0 - x) / b


def beta_quantile(alpha: float, beta: float, q: float) -> float:
    """Compute exact quantile of Beta(alpha, beta) via fast bisection."""
    if q <= 0.0:
        return 0.0
    if q >= 1.0:
        return 1.0
    lo, hi = 0.0, 1.0
    for _ in range(32):
        mid = 0.5 * (lo + hi)
        if regularized_incomplete_beta(alpha, beta, mid) < q:
            lo = mid
        else:
            hi = mid
    return 0.5 * (lo + hi)


def wilson_interval(mean: float, n: int, z: float = Z_95) -> Tuple[float, float]:
    """95% Wilson score confidence interval for bounded win-rate p in [0, 1]."""
    if n <= 0:
        return (0.0, 1.0)
    p = _clamp01(mean)
    z2 = z * z
    denom = 1.0 + z2 / n
    center = (p + z2 / (2.0 * n)) / denom
    half = (z / denom) * math.sqrt((p * (1.0 - p) / n) + (z2 / (4.0 * n * n)))
    return (_clamp01(center - half), _clamp01(center + half))


def hoeffding_interval(mean: float, n: int, parent_n: int, c: float = 1.41421356) -> Tuple[float, float]:
    """Hoeffding / UCB concentration interval clipped to [0, 1]."""
    if n <= 0:
        return (0.0, 1.0)
    log_term = math.log(max(2, parent_n))
    # Classical 95% Hoeffding half-width sqrt(ln(2/0.05) / (2n)) scaled gently with c/sqrt(2)
    scale = max(0.35, c / math.sqrt(2.0))
    radius = scale * math.sqrt(max(log_term, 3.688879) / (2.0 * n))
    return (_clamp01(mean - radius), _clamp01(mean + radius))


def beta_credible_interval(
    sum_rewards: float, n: int, alpha0: float = 1.0, beta0: float = 1.0
) -> Tuple[float, float, float]:
    """Return (lower_95, upper_95, posterior_variance) under Beta(alpha0 + W, beta0 + L)."""
    wins = max(0.0, min(float(n), sum_rewards))
    losses = max(0.0, float(n) - wins)
    alpha = alpha0 + wins
    beta = beta0 + losses
    total = alpha + beta
    post_var = (alpha * beta) / (total * total * (total + 1.0))
    if n == 0:
        return (0.025, 0.975, post_var)
    low = beta_quantile(alpha, beta, 0.025)
    high = beta_quantile(alpha, beta, 0.975)
    return (_clamp01(low), _clamp01(high), post_var)


def empirical_se_interval(mean: float, sample_variance: float, n: int, z: float = Z_95) -> Tuple[float, float]:
    """Normal-approximation confidence interval from online Welford sample variance."""
    if n <= 1:
        return wilson_interval(mean, n, z)
    se = math.sqrt(max(1e-9, sample_variance) / n)
    return (_clamp01(mean - z * se), _clamp01(mean + z * se))


def ucb1_bonus(n: int, parent_n: int, c: float = 1.41421356) -> float:
    if n <= 0:
        return float("inf")
    return c * math.sqrt(math.log(max(1, parent_n)) / n)


def ucb_tuned_bonus(variance: float, n: int, parent_n: int, c: float = 1.0) -> float:
    """Audibert, Munos & Szepesvari (2009) variance-aware UCB-Tuned exploration bonus."""
    if n <= 0:
        return float("inf")
    log_p = math.log(max(2, parent_n))
    v_bound = min(0.25, max(0.0, variance) + math.sqrt(2.0 * log_p / n))
    return c * math.sqrt((log_p / n) * max(1e-6, v_bound))


@dataclass
class WelfordAccumulator:
    """Exact single-pass online estimator for visit count, win-rate mean, and variance."""

    count: int = 0
    mean: float = 0.0
    m2: float = 0.0
    sum_value: float = 0.0
    min_value: float = 1.0
    max_value: float = 0.0

    def update(self, x: float) -> None:
        val = _clamp01(float(x))
        self.count += 1
        self.sum_value += val
        if self.count == 1:
            self.min_value = val
            self.max_value = val
        else:
            if val < self.min_value:
                self.min_value = val
            if val > self.max_value:
                self.max_value = val
        delta = val - self.mean
        self.mean += delta / self.count
        delta2 = val - self.mean
        self.m2 += delta * delta2

    @property
    def population_variance(self) -> float:
        if self.count <= 1:
            return 0.0
        return max(0.0, self.m2 / self.count)

    @property
    def sample_variance(self) -> float:
        if self.count <= 1:
            return 0.0
        return max(0.0, self.m2 / (self.count - 1))

    @property
    def std_error(self) -> float:
        if self.count <= 1:
            # Conservative Bernoulli SE upper bound 0.5 / sqrt(max(1, n))
            return 0.5 / math.sqrt(max(1, self.count))
        return math.sqrt(self.sample_variance / self.count)

    def all_bounds(self, parent_visits: int, c: float = 1.41421356) -> Dict[str, Dict[str, float]]:
        w_lo, w_hi = wilson_interval(self.mean, self.count)
        h_lo, h_hi = hoeffding_interval(self.mean, self.count, parent_visits, c)
        b_lo, b_hi, b_var = beta_credible_interval(self.sum_value, self.count)
        e_lo, e_hi = empirical_se_interval(self.mean, self.sample_variance, self.count)
        return {
            "wilson": {"lower": round(w_lo, 4), "upper": round(w_hi, 4), "width": round(w_hi - w_lo, 4)},
            "hoeffding": {"lower": round(h_lo, 4), "upper": round(h_hi, 4), "width": round(h_hi - h_lo, 4)},
            "beta": {
                "lower": round(b_lo, 4),
                "upper": round(b_hi, 4),
                "width": round(b_hi - b_lo, 4),
                "posteriorVariance": round(b_var, 5),
            },
            "empirical": {"lower": round(e_lo, 4), "upper": round(e_hi, 4), "width": round(e_hi - e_lo, 4)},
        }
