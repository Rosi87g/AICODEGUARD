import asyncio
import os
import re
import threading
import time
from typing import Dict, List, Optional, Tuple

from dotenv import load_dotenv
from google import genai

load_dotenv()

DEFAULT_GEMINI_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-2.5-flash-lite",
    "gemini-2.5-flash",
    "gemini-2.5-pro",
    "gemini-2.0-flash",
]


def _parse_list(raw: str) -> List[str]:
    if not raw:
        return []
    parts = re.split(r"[,;\r\n]+", raw)
    return [p.strip() for p in parts if p and p.strip()]


def load_gemini_api_keys() -> List[str]:
    """Load one or more Gemini API keys from environment variables.

    Supported formats in .env:
      - GEMINI_API_KEYS=key1,key2,key3
      - GEMINI_API_KEY=key1   (or comma-separated)
      - GEMINI_API_KEY_1=key1, GEMINI_API_KEY_2=key2, ...
    """
    candidates: List[str] = []
    candidates.extend(_parse_list(os.getenv("GEMINI_API_KEYS", "")))
    candidates.extend(_parse_list(os.getenv("GEMINI_API_KEY", "")))

    numbered = []
    for env_name, env_val in os.environ.items():
        m = re.match(r"^GEMINI_API_KEY_(\d+)$", env_name.strip(), re.IGNORECASE)
        if m and env_val and env_val.strip():
            numbered.append((int(m.group(1)), env_val.strip()))
    numbered.sort(key=lambda item: item[0])
    for _, val in numbered:
        candidates.extend(_parse_list(val))

    seen = set()
    unique: List[str] = []
    for key in candidates:
        if key not in seen:
            seen.add(key)
            unique.append(key)
    return unique


def load_gemini_models(primary_model: Optional[str] = None) -> List[str]:
    """Load ordered Gemini model fallback chain.

    Starts with primary_model / GEMINI_MODEL / GEMINI_MODELS, then falls back
    through working Gemini models from fast low-token-latency to latest capable models.
    """
    candidates: List[str] = []
    if primary_model and primary_model.strip():
        candidates.append(primary_model.strip())
    env_primary = os.getenv("GEMINI_MODEL", "").strip()
    if env_primary:
        candidates.append(env_primary)
    candidates.extend(_parse_list(os.getenv("GEMINI_MODELS", "")))
    candidates.extend(DEFAULT_GEMINI_MODELS)

    seen = set()
    unique: List[str] = []
    for model in candidates:
        if model not in seen:
            seen.add(model)
            unique.append(model)
    return unique


class GeminiClientPool:
    """Thread-safe pool of Gemini API keys + model fallback chain."""

    def __init__(
        self,
        keys: Optional[List[str]] = None,
        models: Optional[List[str]] = None,
    ):
        self._lock = threading.Lock()
        self._keys = keys if keys is not None else load_gemini_api_keys()
        if not self._keys:
            raise RuntimeError(
                "No Gemini API key configured. Set GEMINI_API_KEY or GEMINI_API_KEYS in .env."
            )
        self._models = models if models is not None else load_gemini_models()
        self._clients = [genai.Client(api_key=k) for k in self._keys]
        self._disabled_keys = [False for _ in self._keys]
        self._disabled_models: set[str] = set()
        # Cooldown per (key_idx, model_name) because Gemini quotas are per key+model
        self._pair_cooldown: Dict[Tuple[int, str], float] = {}
        self._active_key_idx = 0
        self._active_model_idx = 0
        self.last_used_model: str = self._models[0]

    @property
    def key_count(self) -> int:
        return len(self._keys)

    @property
    def model_list(self) -> List[str]:
        return list(self._models)

    def _mask(self, idx: int) -> str:
        key = self._keys[idx]
        suffix = key[-4:] if len(key) >= 4 else "****"
        return f"Key #{idx + 1} (...{suffix})"

    def _ensure_models(self, requested_model: Optional[str]) -> List[str]:
        if requested_model and requested_model.strip() and requested_model.strip() not in self._models:
            with self._lock:
                if requested_model.strip() not in self._models:
                    self._models.insert(0, requested_model.strip())
        return [m for m in self._models if m not in self._disabled_models]

    def _pick_pair(self, requested_model: Optional[str] = None) -> tuple[int, str, genai.Client, float]:
        """Pick an available (key_idx, model, client, wait_seconds).

        Strategy:
          1. Try all active keys on the current/primary model first (preserves consistent
             behavior & lowest token latency).
          2. If all keys are cooling down on the current model, rotate to the next
             working model across all active keys.
          3. If every (key, model) pair is cooling down, return the pair with the
             shortest remaining cooldown.
        """
        with self._lock:
            now = time.monotonic()
            active_models = [m for m in self._models if m not in self._disabled_models]
            if not active_models:
                raise RuntimeError("No usable Gemini models remain available.")

            total_keys = len(self._clients)
            total_models = len(active_models)

            # Rotate models starting from current active model index
            for m_off in range(total_models):
                m_idx = (self._active_model_idx + m_off) % total_models
                model_name = active_models[m_idx]
                for k_off in range(total_keys):
                    k_idx = (self._active_key_idx + k_off) % total_keys
                    if self._disabled_keys[k_idx]:
                        continue
                    until = self._pair_cooldown.get((k_idx, model_name), 0.0)
                    if until <= now:
                        self._active_key_idx = k_idx
                        self._active_model_idx = m_idx
                        return k_idx, model_name, self._clients[k_idx], 0.0

            # All valid (key, model) pairs are currently in cooldown; find earliest wakeup
            candidates = []
            for m_idx, model_name in enumerate(active_models):
                for k_idx in range(total_keys):
                    if self._disabled_keys[k_idx]:
                        continue
                    wait = max(0.0, self._pair_cooldown.get((k_idx, model_name), 0.0) - now)
                    candidates.append((wait, m_idx, k_idx, model_name))

            if not candidates:
                raise RuntimeError("All configured Gemini API keys are invalid or disabled.")

            wait_sec, best_m_idx, best_k_idx, best_model = min(candidates, key=lambda x: x[0])
            self._active_key_idx = best_k_idx
            self._active_model_idx = best_m_idx
            return best_k_idx, best_model, self._clients[best_k_idx], wait_sec

    def _mark_pair_rate_limited(self, k_idx: int, model_name: str, message: str) -> None:
        lowered = (message or "").lower()
        retry_match = re.search(r'''retryDelay["']?\s*[:=]\s*["']?(\d+)s''', message or "", re.IGNORECASE)
        if "perday" in lowered or "requestsperday" in lowered or "limit: 0" in lowered:
            cooldown = 3600.0
        elif retry_match:
            cooldown = float(max(5, int(retry_match.group(1))))
        else:
            cooldown = 60.0

        with self._lock:
            now = time.monotonic()
            self._pair_cooldown[(k_idx, model_name)] = now + cooldown
            print(
                f"Gemini {self._mask(k_idx)} on model '{model_name}' hit limit "
                f"({int(cooldown)}s cooldown); rotating key/model..."
            )

    def _mark_key_invalid(self, k_idx: int) -> None:
        with self._lock:
            self._disabled_keys[k_idx] = True
            print(f"Gemini {self._mask(k_idx)} disabled due to invalid/unauthorized key error.")

    def _mark_model_unavailable(self, model_name: str) -> None:
        with self._lock:
            self._disabled_models.add(model_name)
            print(f"Gemini model '{model_name}' unavailable/unsupported; switching to next model.")

    @staticmethod
    def _is_quota_error(message: str) -> bool:
        lowered = (message or "").lower()
        return (
            "429" in lowered
            or "resource_exhausted" in lowered
            or "quota" in lowered
            or "rate limit" in lowered
        )

    @staticmethod
    def _is_auth_error(message: str) -> bool:
        lowered = (message or "").lower()
        return (
            "api_key_invalid" in lowered
            or "api key not valid" in lowered
            or "permission_denied" in lowered
            or "403" in lowered
        )

    @staticmethod
    def _is_model_error(message: str) -> bool:
        lowered = (message or "").lower()
        return (
            "404" in lowered
            or "not_found" in lowered
            or "is not found" in lowered
            or "not supported for generatecontent" in lowered
        )

    @staticmethod
    def _is_transient_error(message: str) -> bool:
        lowered = (message or "").lower()
        return "503" in lowered or "unavailable" in lowered or "high demand" in lowered

    async def generate_content_async(self, *, model: str, contents, config):
        self._ensure_models(model)
        max_attempts = max(8, len(self._keys) * len(self._models) * 2)
        last_exc: Optional[Exception] = None

        for attempt in range(max_attempts):
            k_idx, active_model, client, wait_sec = self._pick_pair(model)
            if wait_sec > 0:
                sleep_for = min(wait_sec, 30.0)
                print(
                    f"All Gemini key/model pairs cooling down; waiting {sleep_for:.1f}s "
                    f"(next: {self._mask(k_idx)} / {active_model})..."
                )
                await asyncio.sleep(sleep_for)

            try:
                res = await client.aio.models.generate_content(
                    model=active_model,
                    contents=contents,
                    config=config,
                )
                self.last_used_model = active_model
                return res
            except Exception as exc:
                last_exc = exc
                message = str(exc)

                if self._is_auth_error(message):
                    self._mark_key_invalid(k_idx)
                    continue

                if self._is_model_error(message):
                    self._mark_model_unavailable(active_model)
                    continue

                if self._is_quota_error(message):
                    self._mark_pair_rate_limited(k_idx, active_model, message)
                    if attempt < max_attempts - 1:
                        continue
                    raise RuntimeError(
                        "All Gemini API keys and fallback models exceeded their quota/rate limits. "
                        + message
                    ) from exc

                if self._is_transient_error(message) and attempt < max_attempts - 1:
                    wait = min(16, 2 ** min(attempt, 4))
                    print(f"Gemini unavailable on {self._mask(k_idx)}/{active_model}; retrying in {wait}s")
                    await asyncio.sleep(wait)
                    continue

                raise RuntimeError("Gemini request failed: " + message) from exc

        raise RuntimeError(
            "Gemini quota/rate limit remained exhausted across all configured keys and models. "
            + str(last_exc or "")
        )

    def generate_content_sync(self, *, model: str, contents, config):
        self._ensure_models(model)
        max_attempts = max(8, len(self._keys) * len(self._models) * 2)
        last_exc: Optional[Exception] = None

        for attempt in range(max_attempts):
            k_idx, active_model, client, wait_sec = self._pick_pair(model)
            if wait_sec > 0:
                sleep_for = min(wait_sec, 30.0)
                print(
                    f"All Gemini key/model pairs cooling down; waiting {sleep_for:.1f}s "
                    f"(next: {self._mask(k_idx)} / {active_model})..."
                )
                time.sleep(sleep_for)

            try:
                res = client.models.generate_content(
                    model=active_model,
                    contents=contents,
                    config=config,
                )
                self.last_used_model = active_model
                return res
            except Exception as exc:
                last_exc = exc
                message = str(exc)

                if self._is_auth_error(message):
                    self._mark_key_invalid(k_idx)
                    continue

                if self._is_model_error(message):
                    self._mark_model_unavailable(active_model)
                    continue

                if self._is_quota_error(message):
                    self._mark_pair_rate_limited(k_idx, active_model, message)
                    if attempt < max_attempts - 1:
                        continue
                    raise RuntimeError(
                        "All Gemini API keys and fallback models exceeded their quota/rate limits. "
                        + message
                    ) from exc

                if self._is_transient_error(message) and attempt < max_attempts - 1:
                    wait = min(16, 2 ** min(attempt, 4))
                    print(f"Gemini unavailable on {self._mask(k_idx)}/{active_model}; retrying in {wait}s")
                    time.sleep(wait)
                    continue

                raise RuntimeError("Gemini request failed: " + message) from exc

        raise RuntimeError(
            "Gemini quota/rate limit remained exhausted across all configured keys and models. "
            + str(last_exc or "")
        )


_POOL_LOCK = threading.Lock()
_SHARED_POOL: Optional[GeminiClientPool] = None


def get_gemini_pool() -> GeminiClientPool:
    global _SHARED_POOL
    with _POOL_LOCK:
        if _SHARED_POOL is None:
            _SHARED_POOL = GeminiClientPool()
        return _SHARED_POOL
