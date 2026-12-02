from collections import deque
from datetime import datetime, timezone
from typing import Any
import json
import os
import re
import time

STARTED_AT = datetime.now(timezone.utc).isoformat()
STARTED_PERF = time.perf_counter()

AGENT_DEFINITIONS = [
    {"key": "incident", "name": "Incident Agent", "role": "Context & ticket triage", "implementation": "agents/incident_agent.py"},
    {"key": "code", "name": "Code Agent", "role": "Repository inspection", "implementation": "agents/code_agent.py"},
    {"key": "log", "name": "Log Agent", "role": "Runtime evidence", "implementation": "agents/log_agent.py"},
    {"key": "root", "name": "Root Cause Agent", "role": "Failure diagnosis", "implementation": "agents/root_cause_agent.py"},
    {"key": "fix", "name": "Fix Agent", "role": "Minimal patch generation", "implementation": "agents/fix_agent.py"},
    {"key": "validation", "name": "Validation Agent", "role": "Build & verification", "implementation": "agents/validation_agent.py"},
]

_state = {
    d["key"]: {
        "active": False,
        "total_runs": 0,
        "last_started_at": None,
        "last_finished_at": None,
        "last_duration_ms": None,
        "last_status": "IDLE",
        "last_input": None,
        "last_output": None,
        "last_model_requests": 0,
        "last_tool_requests": 0,
        "last_operations": 0,
        "last_iterations": 0,
        "last_error": None,
        "execution_scope": "individual",
        "current_incident_id": None,
    }
    for d in AGENT_DEFINITIONS
}

_history: dict[str, deque] = {d["key"]: deque(maxlen=30) for d in AGENT_DEFINITIONS}
_active_incidents: dict[int, dict[str, Any]] = {}
_live_steps: dict[int, list[dict[str, Any]]] = {}
_STATE_FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".runtime_state.json")


def _load_persisted_runtime():
    if not os.path.isfile(_STATE_FILE):
        return
    try:
        with open(_STATE_FILE, "r", encoding="utf-8") as f:
            payload = json.load(f)
        saved_state = payload.get("state") or {}
        saved_history = payload.get("history") or {}
        for key, item in saved_state.items():
            if key in _state and isinstance(item, dict):
                _state[key].update(item)
                _state[key]["active"] = False
                _state[key]["current_incident_id"] = None
        for key, runs in saved_history.items():
            if key in _history and isinstance(runs, list):
                _history[key] = deque(runs[:30], maxlen=30)
    except Exception:
        pass


def _save_persisted_runtime():
    try:
        payload = {
            "state": _state,
            "history": {k: list(v) for k, v in _history.items()},
        }
        raw = _scrub_secrets(json.dumps(payload, default=str))
        with open(_STATE_FILE, "w", encoding="utf-8") as f:
            f.write(raw)
    except Exception:
        pass


_load_persisted_runtime()


def clear_steps(incident_id: int | None):
    if incident_id is None:
        return
    _live_steps[int(incident_id)] = []


def _scrub_secrets(value: str | None) -> str | None:
    if not value:
        return value
    cleaned = str(value)
    cleaned = re.sub(r"(?i)(bearer\s+)[A-Za-z0-9._\-]+", r"\1[REDACTED]", cleaned)
    cleaned = re.sub(r"(?i)(api[_-]?key|token|password|secret)\s*[:=]\s*[^\s,;\"'}]+", r"\1=[REDACTED]", cleaned)
    cleaned = re.sub(r"AIza[0-9A-Za-z\-_]{20,}", "[REDACTED_KEY]", cleaned)
    cleaned = re.sub(r"gh[pousr]_[A-Za-z0-9]{10,}", "[REDACTED_TOKEN]", cleaned)
    cleaned = re.sub(r"npg_[A-Za-z0-9]{10,}", "[REDACTED_CREDENTIAL]", cleaned)
    return cleaned


def add_step(
    incident_id: int | None,
    step_type: str,
    title: str,
    detail: str | None = None,
    file: str | None = None,
    status: str = "done",
) -> str | None:
    if incident_id is None:
        return None
    inc_id = int(incident_id)
    steps = _live_steps.setdefault(inc_id, [])
    # Mark any prior running step as done when moving forward
    for step in steps:
        if step.get("status") == "running":
            step["status"] = "done"

    step_id = f"step-{inc_id}-{len(steps) + 1}"
    steps.append({
        "id": step_id,
        "step_type": step_type,
        "title": _scrub_secrets(title),
        "detail": _scrub_secrets(detail),
        "file": file,
        "status": status,
        "timestamp": datetime.now(timezone.utc).isoformat(),
    })
    return step_id


def get_steps(incident_id: int | None) -> list[dict[str, Any]]:
    if incident_id is None:
        return []
    return list(_live_steps.get(int(incident_id), []))


def service_runtime() -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    return {
        "service": "codeguard-agent-service",
        "status": "UP",
        "online": True,
        "started_at": STARTED_AT,
        "checked_at": now.isoformat(),
        "uptime_ms": round((time.perf_counter() - STARTED_PERF) * 1000),
    }


def start_agent(
    key: str,
    incident_id: int | None = None,
    started_at: str | None = None,
    input_data: Any = None,
    execution_scope: str = "individual",
):
    if key not in _state:
        return

    s = _state[key]
    s["active"] = True
    s["total_runs"] += 1
    s["last_started_at"] = started_at or datetime.now(timezone.utc).isoformat()
    s["last_finished_at"] = None
    s["last_duration_ms"] = None
    s["last_status"] = "RUNNING"
    s["last_input"] = input_data
    s["last_output"] = None
    s["last_model_requests"] = 0
    s["last_tool_requests"] = 0
    s["last_operations"] = 0
    s["last_iterations"] = 0
    s["last_error"] = None
    s["execution_scope"] = execution_scope
    s["current_incident_id"] = incident_id

    if incident_id is not None:
        _active_incidents[incident_id] = {
            "agent": key,
            "started_at": s["last_started_at"],
        }


def finish_agent(
    key: str,
    status: str,
    started_at: str,
    duration_ms: int,
    incident_id: int | None = None,
    output_data: Any = None,
    model_requests: int = 0,
    tool_requests: int = 0,
    operations: int = 0,
    iterations: int = 0,
    error: str | None = None,
):
    if key not in _state:
        return

    s = _state[key]
    finished_at = datetime.now(timezone.utc).isoformat()
    s["active"] = False
    s["last_finished_at"] = finished_at
    s["last_duration_ms"] = duration_ms
    s["last_status"] = status
    s["last_output"] = output_data
    s["last_model_requests"] = model_requests
    s["last_tool_requests"] = tool_requests
    s["last_operations"] = operations
    s["last_iterations"] = iterations
    s["last_error"] = error

    run = {
        "run_id": f"{key}-{s['total_runs']}",
        "agent": key,
        "started_at": started_at,
        "finished_at": finished_at,
        "duration_ms": duration_ms,
        "status": status,
        "incident_id": incident_id,
        "execution_scope": s["execution_scope"],
        "input": s["last_input"],
        "output": output_data,
        "model_requests": model_requests,
        "tool_requests": tool_requests,
        "operations": operations,
        "iterations": iterations,
        "error": error,
    }
    _history[key].appendleft(run)

    if incident_id is not None:
        _active_incidents.pop(incident_id, None)

    _save_persisted_runtime()


def mark_incident_active(incident_id: int, stage: str):
    _active_incidents[incident_id] = {
        "agent": stage,
        "started_at": datetime.now(timezone.utc).isoformat(),
    }


def snapshot() -> dict[str, Any]:
    agents = []
    for definition in AGENT_DEFINITIONS:
        s = _state[definition["key"]]
        agents.append({
            **definition,
            **s,
            "online": True,
            "last_run": _history[definition["key"]][0] if _history[definition["key"]] else None,
            "recent_runs": list(_history[definition["key"]])[:10],
        })

    return {
        **service_runtime(),
        "agents": agents,
        "active_incidents": _active_incidents,
        "live_steps": _live_steps,
    }
