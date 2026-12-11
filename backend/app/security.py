"""Abuse protection, per-IP sliding-window rate limiting, concurrency guards, and security headers."""

from __future__ import annotations

import threading
import time
from collections import OrderedDict, deque
from contextlib import contextmanager
from typing import Deque, Dict, Generator, Tuple

from fastapi import HTTPException, Request, Response
from starlette.middleware.base import BaseHTTPMiddleware

# Hard system resource limits for unauthenticated public deployment
MAX_REQUEST_BODY_BYTES = 24 * 1024        # 24 KB max incoming HTTP payload
MAX_PUBLIC_ROLLOUTS = 1500                # Max total rollouts per run
MAX_PUBLIC_STEP = 100                     # Max rollouts per manual step
MAX_TREE_NODES = 2000                     # Max expanded MCTS nodes per tree
MAX_SIMULATION_WALL_SEC = 4.5             # Hard CPU wall-clock cutoff per simulation request
MAX_SAVED_RUNS_RING_BUFFER = 40           # Max rows retained in SQLite ring buffer
MAX_WS_MESSAGE_BYTES = 12 * 1024          # 12 KB max WebSocket frame

# Per-IP rate & concurrency limits
MAX_TRACKED_IPS = 4096
SIMULATE_LIMIT_PER_MIN = 25
MUTATION_LIMIT_PER_MIN = 30
GENERAL_API_LIMIT_PER_MIN = 120
MAX_CONCURRENT_PER_IP = 2
MAX_CONCURRENT_GLOBAL = 16


def extract_client_ip(headers: Dict[str, str], fallback_host: str = "unknown") -> str:
    real_ip = headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip()[:64]
    forwarded = headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return (fallback_host or "unknown")[:64]


class ResourceProtector:
    """Thread-safe bounded per-IP sliding-window rate limiter and concurrency guard."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._buckets: "OrderedDict[Tuple[str, str], Deque[float]]" = OrderedDict()
        self._ip_active: Dict[str, int] = {}
        self._global_active = 0

    def check_rate(self, ip: str, bucket: str, limit: int, window_sec: float = 60.0) -> Tuple[bool, int]:
        """Return (allowed, retry_after_seconds)."""
        now = time.monotonic()
        cutoff = now - window_sec
        key = (ip, bucket)

        with self._lock:
            q = self._buckets.get(key)
            if q is None:
                if len(self._buckets) >= MAX_TRACKED_IPS:
                    self._buckets.popitem(last=False)
                q = deque()
                self._buckets[key] = q
            else:
                self._buckets.move_to_end(key)

            while q and q[0] < cutoff:
                q.popleft()

            if len(q) >= limit:
                retry_after = max(1, int(window_sec - (now - q[0])) + 1)
                return (False, retry_after)

            q.append(now)
            return (True, 0)

    def acquire_slot(self, ip: str) -> bool:
        with self._lock:
            ip_curr = self._ip_active.get(ip, 0)
            if ip_curr >= MAX_CONCURRENT_PER_IP or self._global_active >= MAX_CONCURRENT_GLOBAL:
                return False
            self._ip_active[ip] = ip_curr + 1
            self._global_active += 1
            return True

    def release_slot(self, ip: str) -> None:
        with self._lock:
            curr = self._ip_active.get(ip, 0)
            if curr <= 1:
                self._ip_active.pop(ip, None)
            else:
                self._ip_active[ip] = curr - 1
            self._global_active = max(0, self._global_active - 1)

    @contextmanager
    def simulation_guard(self, ip: str) -> Generator[None, None, None]:
        if not self.acquire_slot(ip):
            raise HTTPException(
                status_code=429,
                detail="Too many concurrent simulations from your network. Please wait a moment.",
                headers={"Retry-After": "3"},
            )
        try:
            yield
        finally:
            self.release_slot(ip)


protector = ResourceProtector()


class SecurityAndRateLimitMiddleware(BaseHTTPMiddleware):
    """Enforces body size caps, per-IP rate limits, and defensive HTTP headers."""

    async def dispatch(self, request: Request, call_next) -> Response:
        path = request.url.path

        # 1. Enforce strict body size limit before reading payload
        content_length = request.headers.get("content-length")
        if content_length:
            try:
                if int(content_length) > MAX_REQUEST_BODY_BYTES:
                    return Response(
                        content='{"detail":"Request payload too large (max 24 KB)."}',
                        status_code=413,
                        media_type="application/json",
                    )
            except ValueError:
                return Response(status_code=400)

        if request.method in ("POST", "PUT", "PATCH"):
            body = await request.body()
            if len(body) > MAX_REQUEST_BODY_BYTES:
                return Response(
                    content='{"detail":"Request payload too large (max 24 KB)."}',
                    status_code=413,
                    media_type="application/json",
                )

        # 2. Enforce per-IP sliding-window rate limits on API endpoints
        if path.startswith("/api/") and path != "/api/health":
            headers_lower = {k.lower(): v for k, v in request.headers.items()}
            client_host = request.client.host if request.client else "unknown"
            ip = extract_client_ip(headers_lower, client_host)

            if path.startswith("/api/simulate"):
                allowed, retry = protector.check_rate(ip, "sim", SIMULATE_LIMIT_PER_MIN, 60.0)
            elif request.method in ("POST", "DELETE", "PUT"):
                allowed, retry = protector.check_rate(ip, "mut", MUTATION_LIMIT_PER_MIN, 60.0)
            else:
                allowed, retry = protector.check_rate(ip, "api", GENERAL_API_LIMIT_PER_MIN, 60.0)

            if not allowed:
                return Response(
                    content=f'{{"detail":"Rate limit exceeded. Retry in {retry}s."}}',
                    status_code=429,
                    media_type="application/json",
                    headers={"Retry-After": str(retry)},
                )

        response = await call_next(request)

        # 3. Defensive security headers
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["X-Frame-Options"] = "DENY"
        response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        response.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
        return response
