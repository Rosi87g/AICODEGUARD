# pyrefly: ignore[missing-import]
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
import time
from datetime import datetime, timezone
import json
import os
from urllib.request import Request as UrlRequest, urlopen
from urllib.error import HTTPError, URLError

# pyrefly: ignore[missing-import]
from pydantic import BaseModel

from patch_service import PatchService
from git_service import GitService, GitIntegrationError
from agents.orchestrator import AgentOrchestrator
from runtime_registry import snapshot, start_agent, finish_agent, get_steps, _active_incidents


app = FastAPI(
    title="AI CodeGuard Agent Service",
    description="Agentic software debugging engine",
    version="0.1.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://localhost:5174",
        "http://localhost:5175",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class IncidentRequest(BaseModel):

    incident_id: int
    project_id: int
    title: str
    description: str
    review_feedback: str | None = None


# Create the agent orchestrator once
orchestrator = AgentOrchestrator()

patch_service = PatchService()
git_service = GitService()

pending_approvals = {}

CODEGUARD_API_BASE_URL = os.getenv(
    "CODEGUARD_API_BASE_URL",
    "http://localhost:8081"
).rstrip("/")


def _http_get_json(url):
    """
    Read JSON from the Java CodeGuard API.

    This is used only to recover persisted incident/project data after
    the agent service has been restarted and its in-memory approval cache
    has been cleared.
    """
    try:
        request = UrlRequest(
            url,
            headers={"Accept": "application/json"},
            method="GET",
        )

        with urlopen(request, timeout=10) as response:
            body = response.read().decode("utf-8", errors="replace")

        return json.loads(body)

    except HTTPError as e:
        print(
            f"CODEGUARD API GET FAILED: {url} "
            f"HTTP {e.code}"
        )
    except URLError as e:
        print(
            f"CODEGUARD API GET FAILED: {url} "
            f"URL ERROR {e.reason}"
        )
    except Exception as e:
        print(
            f"CODEGUARD API GET FAILED: {url} "
            f"ERROR {repr(e)}"
        )

    return None


def _get_project_path(project_id):
    """
    Recover the registered repository path from the Java project service.
    """
    if not project_id:
        return None

    project = _http_get_json(
        f"{CODEGUARD_API_BASE_URL}/api/projects/{project_id}"
    )

    if not isinstance(project, dict):
        return None

    return (
        project.get("repositoryPath")
        or project.get("repository_path")
        or project.get("path")
    )


def _get_project_info(project_id):
    if not project_id:
        return None
    return _http_get_json(f"{CODEGUARD_API_BASE_URL}/api/projects/{project_id}")


def _get_incident_project_id(incident_id):
    """
    Recover the project ID from the persisted incident record.

    The execution endpoint currently stores investigation/approval data,
    but it does not include projectId at the top level. The incident record
    is the authoritative fallback for restart recovery.
    """
    if not incident_id:
        return None

    incident = _http_get_json(
        f"{CODEGUARD_API_BASE_URL}/api/incidents/{incident_id}"
    )

    if not isinstance(incident, dict):
        return None

    return (
        incident.get("projectId")
        or incident.get("project_id")
        or (
            incident.get("project") or {}
        ).get("id")
    )


def _normalize_investigation(raw_investigation):
    """
    The Java execution endpoint may return investigation data either as
    an object or as a JSON string. Normalize both forms to a dictionary.
    """
    if isinstance(raw_investigation, dict):
        return raw_investigation

    if isinstance(raw_investigation, str):
        try:
            parsed = json.loads(raw_investigation)

            if isinstance(parsed, dict):
                return parsed

        except Exception as e:
            print(
                "COULD NOT PARSE PERSISTED INVESTIGATION JSON:",
                repr(e)
            )

    return None


def _recover_pending_approval(incident_id):
    """
    Recover an already-generated patch from the persisted Java incident
    execution data.

    This is intentionally NOT a new investigation. It only reconstructs
    the in-memory approval object that was lost when the agent service
    restarted.
    """
    print()
    print("========================================")
    print("RECOVERING PERSISTED PATCH APPROVAL")
    print("INCIDENT:", incident_id)
    print("========================================")

    execution = _http_get_json(
        f"{CODEGUARD_API_BASE_URL}/api/incidents/{incident_id}/execution"
    )

    if not isinstance(execution, dict):
        print("NO PERSISTED EXECUTION DATA FOUND")
        return None

    raw_investigation = (
        execution.get("investigation")
        or execution.get("investigationData")
        or execution.get("investigation_data")
    )

    investigation = _normalize_investigation(
        raw_investigation
    )

    if not investigation:
        print("NO PERSISTED INVESTIGATION DATA FOUND")
        return None

    fix_result = investigation.get("fix")

    if not isinstance(fix_result, dict):
        print("PERSISTED INVESTIGATION HAS NO FIX")
        return None

    patches = fix_result.get("patches")
    if not isinstance(patches, list) or not patches:
        patch = fix_result.get("patch")
        patches = [patch] if isinstance(patch, dict) else []

    if not patches:
        print("PERSISTED FIX HAS NO PATCH DATA:", fix_result.get("status"))
        return None

    patch = patches[0]

    project_id = (
        execution.get("projectId")
        or execution.get("project_id")
        or investigation.get("projectId")
        or investigation.get("project_id")
    )

    # The persisted execution payload does not necessarily contain the
    # project ID. Recover it from the incident record before giving up.
    if not project_id:
        project_id = _get_incident_project_id(incident_id)

    project_path = (
        execution.get("repositoryPath")
        or execution.get("repository_path")
        or investigation.get("repositoryPath")
        or investigation.get("repository_path")
    )

    if not project_path and project_id:
        project_path = _get_project_path(project_id)

    if not project_path:
        print("COULD NOT RECOVER PROJECT PATH")
        return None

    recovered = {
        "investigation": investigation,
        "project_id": project_id,
        "project_path": project_path,
    }

    pending_approvals[incident_id] = recovered

    print("PERSISTED PATCH RECOVERED")
    print("INCIDENT:", incident_id)
    print("PROJECT ID:", project_id)
    print("PROJECT PATH:", project_path)
    print("PATCHES:", patches)
    print("========================================")

    recovered["patches"] = patches
    return recovered


@app.get("/api/agents/runtime")
def agent_runtime():
    return snapshot()


@app.get("/api/agents/live/{incident_id}")
def agent_live_steps(incident_id: int):
    return {
        "incident_id": incident_id,
        "active": incident_id in _active_incidents,
        "stage": (_active_incidents.get(incident_id) or {}).get("agent"),
        "steps": get_steps(incident_id),
    }

@app.get("/health")
def health():

    return {
        "status": "UP",
        "service": "codeguard-agent-service"
    }


@app.post("/api/agents/investigate")
async def investigate(request: Request):

    print()
    print("========================================")
    print("AGENT SERVICE RECEIVED REQUEST")
    print("METHOD:", request.method)
    print("HEADERS:")

    for key, value in request.headers.items():
        print(f"  {key}: {value}")

    raw_body = await request.body()

    print("RAW BODY BYTES:", len(raw_body))
    print("RAW BODY:", raw_body)
    print("========================================")

    if not raw_body:

        return {
            "error": "EMPTY_REQUEST_BODY",
            "message": "FastAPI received an empty body"
        }

    try:

        request_data = IncidentRequest.model_validate_json(
            raw_body
        )

    except Exception as e:

        print("JSON/PYDANTIC ERROR:", repr(e))

        return {
            "error": "INVALID_REQUEST_BODY",
            "message": str(e),
            "raw_body": raw_body.decode(
                "utf-8",
                errors="replace"
            )
        }

    print("PARSED INCIDENT:", request_data)

    incident = request_data.model_dump()

    print()
    print("========================================")
    print("STARTING CODEGUARD AGENT PIPELINE")
    print("INCIDENT:", incident)
    print("PROJECT ID:", request_data.project_id)
    print("========================================")

    # Run the complete agent pipeline
    investigation_result = await orchestrator.investigate(
        incident,
        review_feedback=request_data.review_feedback,
    )

    print()
    print("========================================")
    print("CODEGUARD INVESTIGATION COMPLETED")
    print("========================================")

    # Get the actual investigation status
    investigation_status = (
        investigation_result
        .get("investigation", {})
        .get(
            "status",
            "INVESTIGATION_COMPLETED"
        )
    )

    # Only create a pending approval when
    # an actual patch was generated.
    if (
        investigation_result
        .get("fix", {})
        .get("status")
        == "PATCH_GENERATED"
    ):

        project_path = incident.get(
            "repository_path"
        )

        if not project_path:
            project_path = _get_project_path(
                request_data.project_id
            )

        pending_approvals[
            request_data.incident_id
        ] = {
            "investigation": investigation_result,
            "project_id": request_data.project_id,
            "project_path": project_path
        }

        print()
        print("========================================")
        print("PATCH PENDING HUMAN APPROVAL")
        print("INCIDENT:", request_data.incident_id)
        print("========================================")

    else:

        print()
        print("========================================")
        print("NO PATCH REQUIRING APPROVAL")
        print("STATUS:", investigation_status)
        print("========================================")

    return {
        "incident_id": request_data.incident_id,
        "project_id": request_data.project_id,
        "status": investigation_status,
        "investigation": investigation_result
    }


@app.post("/api/agents/setup/{incident_id}")
async def setup_environment(incident_id: int):

    # Recover the persisted investigation so environment setup uses the
    # same registered repository that was investigated and patched.
    pending = pending_approvals.get(incident_id)

    if not pending:
        pending = _recover_pending_approval(incident_id)

    if not pending:
        return {
            "status": "ENVIRONMENT_SETUP_FAILED",
            "message": f"No persisted patch found for incident {incident_id}"
        }

    project_path = pending.get("project_path")

    if not project_path:
        return {
            "status": "ENVIRONMENT_SETUP_FAILED",
            "message": "Project path is missing."
        }

    # Resolve the actual application directory from the persisted patch.
    # A registered repository can be a monorepo, so the package.json may
    # live below the repository root (for Book Review it is /frontend).
    investigation = pending.get("investigation") or {}
    fix_result = investigation.get("fix") or {}
    patch = fix_result.get("patch") or {}
    patched_file = patch.get("file")

    validation_project = orchestrator.validation_agent._find_project(
        project_path,
        patched_file
    ) if patched_file else project_path

    if not validation_project:
        return {
            "status": "UNSUPPORTED_PROJECT",
            "message": "No supported project configuration found for the approved patch.",
            "repository_path": project_path,
            "patched_file": patched_file,
        }

    print()
    print("========================================")
    print("CODEGUARD ENVIRONMENT SETUP APPROVED")
    print("INCIDENT:", incident_id)
    print("PROJECT:", project_path)
    print("========================================")

    started_at = datetime.now(timezone.utc).isoformat()
    started_perf = time.perf_counter()

    result = orchestrator.validation_agent.install_dependencies(
        project_path,
        patched_file=patched_file
    )

    finished_at = datetime.now(timezone.utc).isoformat()
    duration_ms = round((time.perf_counter() - started_perf) * 1000)

    # Do not store the result object itself inside agent_runtime.output.
    # That creates a circular reference and FastAPI's JSON encoder will
    # recurse forever when serializing the response.
    result_output = dict(result)

    result["agent_runtime"] = {
        "agent": "Validation Agent",
        "status": result.get("status", "UNKNOWN"),
        "started_at": started_at,
        "finished_at": finished_at,
        "duration_ms": duration_ms,
        "model_requests": 0,
        "tool_requests": 0,
        "operations": 1,
        "iterations": 1,
        "execution_scope": "individual",
        "input": {
            "incident_id": incident_id,
            "project_path": validation_project,
            "repository_path": project_path,
            "patched_file": patched_file,
            "approval": "human",
        },
        "output": result_output,
    }

    print("ENVIRONMENT SETUP STATUS:", result.get("status"))
    print("========================================")

    return {
        "incident_id": incident_id,
        "project_id": pending.get("project_id"),
        **result,
    }


@app.post("/api/agents/approve/{incident_id}")
async def approve_patch(incident_id: int):

    pending = pending_approvals.get(
        incident_id
    )

    # The approval cache is intentionally in memory for the active
    # execution, but it must not be the only source of truth.
    #
    # If the agent service was restarted after a patch was generated,
    # recover the already-persisted investigation/patch instead of
    # forcing the user to run the whole AI investigation again.
    if not pending:
        pending = _recover_pending_approval(
            incident_id
        )

    if not pending:

        return {
            "status": "APPROVAL_FAILED",
            "message": (
                f"No persisted patch found "
                f"for incident {incident_id}"
            )
        }

    investigation = pending.get(
        "investigation"
    )

    project_path = pending.get(
        "project_path"
    )

    if not investigation:

        return {
            "status": "APPROVAL_FAILED",
            "message": "Investigation data is missing."
        }

    if not project_path:

        return {
            "status": "APPROVAL_FAILED",
            "message": "Project path is missing."
        }

    fix_result = investigation.get(
        "fix"
    )

    if not fix_result:

        return {
            "status": "APPROVAL_FAILED",
            "message": "No fix is available for approval."
        }

    patches = fix_result.get("patches")
    if not isinstance(patches, list) or not patches:
        patch = fix_result.get("patch")
        patches = [patch] if isinstance(patch, dict) else []

    if not patches:
        return {
            "status": "APPROVAL_FAILED",
            "message": "No patch bundle is available for approval."
        }

    patch = patches[0]

    print()
    print("========================================")
    print("HUMAN APPROVAL RECEIVED")
    print("INCIDENT:", incident_id)
    print("PROJECT:", project_path)
    print("PATCH FILES:", [item.get("file") for item in patches])
    print("========================================")

    approval_started_at = datetime.now(timezone.utc).isoformat()
    approval_started_perf = time.perf_counter()

    # ==============================================================
    # GIT-FIRST APPROVAL
    # ============================================================== 
    # Never mutate the registered repository working tree. Create an
    # isolated worktree from the base branch, apply the complete patch
    # bundle there, validate there, then commit/push/open the PR.
    project_config = _get_project_info(pending.get("project_id")) or {}

    try:
        branch_context = git_service.prepare_branch(
            project_path,
            incident_id,
            pending.get("investigation", {}).get("summary")
            or "AI generated fix",
            project_config=project_config,
        )
    except GitIntegrationError as exc:
        return {
            "status": "GIT_INTEGRATION_FAILED",
            "retryable": True,
            "message": str(exc),
            "patch": {
                "status": "PATCH_NOT_APPLIED",
                "files": [item.get("file") for item in patches if isinstance(item, dict)],
            },
            "validation": {"status": "NOT_RUN"},
        }

    worktree_path = branch_context["worktree_path"]
    linked_node_modules = None
    patch_result = None
    validation_result = None
    pr_result = None
    final_status = "VALIDATION_FAILED"

    try:
        src_node_modules = os.path.join(project_path, "node_modules")
        dst_node_modules = os.path.join(worktree_path, "node_modules")
        if os.path.isdir(src_node_modules) and not os.path.exists(dst_node_modules):
            try:
                if os.name == "nt":
                    import subprocess as _sp
                    res_link = _sp.run(
                        ["cmd", "/c", "mklink", "/J", dst_node_modules, src_node_modules],
                        capture_output=True,
                        text=True,
                        timeout=15,
                    )
                    if res_link.returncode == 0 and os.path.exists(dst_node_modules):
                        linked_node_modules = dst_node_modules
                else:
                    os.symlink(src_node_modules, dst_node_modules, target_is_directory=True)
                    linked_node_modules = dst_node_modules
            except Exception as link_exc:
                print("NODE_MODULES LINK WARNING:", link_exc)

        patch_result = patch_service.apply_patches(
            patches,
            worktree_path,
        )

        if patch_result.get("status") != "PATCH_APPLIED":
            detail_msg = (
                (patch_result.get("failed_patch") or {}).get("message")
                or patch_result.get("message")
                or "The approved patch could not be applied to the isolated Git worktree."
            )
            patch_result["message"] = detail_msg
            return {
                "status": "PATCH_APPLICATION_FAILED",
                "retryable": True,
                "message": detail_msg,
                "patch": patch_result,
                "git": branch_context,
            }

        patch_applied_at = datetime.now(timezone.utc).isoformat()
        patch_apply_duration = round(
            (time.perf_counter() - approval_started_perf) * 1000
        )

        # ----------------------------------------------------------
        # VALIDATE THE ISOLATED BRANCH WORKTREE
        # ----------------------------------------------------------
        validation_started_at = datetime.now(timezone.utc).isoformat()
        validation_started_perf = time.perf_counter()
        applied_files = patch_result.get("files") or [
            item.get("file")
            for item in patch_result.get("results", [])
            if item.get("file")
        ]
        validation_primary_file = next(
            (
                item.get("file")
                for item in patches
                if item.get("operation", "REPLACE") == "REPLACE"
            ),
            applied_files[0] if applied_files else None,
        )
        validation_patch_result = {
            "status": patch_result.get("status"),
            "file": validation_primary_file,
            "files": applied_files,
            "generated_test_file": next(
                (
                    item.get("file")
                    for item in patches
                    if "/test/" in str(item.get("file", "")).replace("\\", "/").lower()
                    or "/tests/" in str(item.get("file", "")).replace("\\", "/").lower()
                    or ".test." in str(item.get("file", "")).lower()
                    or ".spec." in str(item.get("file", "")).lower()
                ),
                None,
            ),
        }
        validation_input = {
            "project_path": worktree_path,
            "registered_repository_path": project_path,
            "branch": branch_context.get("branch"),
            "patched_file": validation_primary_file,
            "patched_files": applied_files,
            "generated_test_file": validation_patch_result.get("generated_test_file"),
            "patch_status": patch_result.get("status"),
        }
        start_agent(
            "validation",
            incident_id,
            validation_started_at,
            input_data=validation_input,
            execution_scope="individual",
        )
        validation_result = orchestrator.validation_agent.validate(
            validation_patch_result,
            worktree_path,
        )

        validation_duration = round(
            (time.perf_counter() - validation_started_perf) * 1000
        )
        validation_finished_at = datetime.now(timezone.utc).isoformat()
        validation_operations = len(
            validation_result.get("validation_results", []) or []
        )
        if validation_operations == 0 and validation_result.get("validation_type"):
            validation_operations = 1

        finish_agent(
            "validation",
            validation_result.get("status", "UNKNOWN"),
            validation_started_at,
            validation_duration,
            incident_id,
            output_data={
                "status": validation_result.get("status"),
                "validation_type": validation_result.get("validation_type"),
                "tests_run": validation_result.get("tests_run", 0),
                "tests_passed": validation_result.get("tests_passed", 0),
                "tests_failed": validation_result.get("tests_failed", 0),
                "exit_code": validation_result.get("exit_code"),
                "command": validation_result.get("command"),
                "branch": branch_context.get("branch"),
            },
            operations=validation_operations,
        )
        validation_result["agent_runtime"] = {
            "agent": "Validation Agent",
            "status": validation_result.get("status", "UNKNOWN"),
            "started_at": validation_started_at,
            "finished_at": validation_finished_at,
            "duration_ms": validation_duration,
            "model_requests": 0,
            "tool_requests": 0,
            "operations": validation_operations,
            "iterations": validation_operations,
            "execution_scope": "individual",
            "input": validation_input,
            "output": {
                "status": validation_result.get("status"),
                "validation_type": validation_result.get("validation_type"),
                "tests_run": validation_result.get("tests_run", 0),
                "tests_passed": validation_result.get("tests_passed", 0),
                "tests_failed": validation_result.get("tests_failed", 0),
                "exit_code": validation_result.get("exit_code"),
                "command": validation_result.get("command"),
            },
        }

        if validation_result.get("status") != "VALIDATION_PASSED":
            final_status = "VALIDATION_FAILED"
        else:
            # ------------------------------------------------------
            # COMMIT + PUSH + OPEN PR ONLY AFTER VALIDATION PASSES
            # ------------------------------------------------------
            pr_result = git_service.commit_and_open_pr(
                project_path,
                branch_context,
                patches,
                incident_id,
                pending.get("investigation", {}).get("summary")
                or "AI generated fix",
                pending.get("investigation", {}).get("root_cause")
                or "Evidence-backed CodeGuard fix.",
                validation_result,
            )
            final_status = pr_result.get("status") or ("PR_CREATED" if pr_result.get("pr") else "BRANCH_PUSHED")

        approval_finished_at = datetime.now(timezone.utc).isoformat()
        approval_runtime = {
            "agent": "Human Approval / Git Branch + PR",
            "status": patch_result.get("status", "UNKNOWN"),
            "started_at": approval_started_at,
            "finished_at": approval_finished_at,
            "duration_ms": round(
                (time.perf_counter() - approval_started_perf) * 1000
            ),
            "model_requests": 0,
            "tool_requests": 0,
            "operations": 3,
            "iterations": 3,
            "execution_scope": "individual",
            "input": {
                "incident_id": incident_id,
                "repository_path": project_path,
                "patch_files": [item.get("file") for item in patches],
                "branch": branch_context.get("branch"),
                "base_branch": branch_context.get("base_branch"),
            },
            "output": {
                "patch_status": patch_result.get("status"),
                "validation_status": validation_result.get("status"),
                "git_status": final_status,
                "pull_request": pr_result,
            },
        }

        patch_result["file"] = patch_result.get("file") or (
            patch_result.get("files") or [None]
        )[0]
        patch_result["patches"] = patches
        patch_result["git"] = {
            "provider": branch_context.get("provider"),
            "branch": branch_context.get("branch"),
            "base_branch": branch_context.get("base_branch"),
            "commit": (pr_result or {}).get("commit"),
            "pull_request": (pr_result or {}).get("pr"),
        }

        return {
            "incident_id": incident_id,
            "project_id": pending.get("project_id"),
            "status": final_status,
            "patch": patch_result,
            "patches": patches,
            "validation": validation_result,
            "git": {
                "provider": branch_context.get("provider"),
                "branch": branch_context.get("branch"),
                "base_branch": branch_context.get("base_branch"),
                "commit": (pr_result or {}).get("commit"),
                "pull_request": (pr_result or {}).get("pr"),
            },
            "agent_runtime": {
                "approval": approval_runtime,
                "validation": validation_result.get("agent_runtime"),
            },
        }

    except GitIntegrationError as exc:
        return {
            "status": "GIT_INTEGRATION_FAILED",
            "retryable": True,
            "message": str(exc),
            "patch": patch_result or {"status": "PATCH_NOT_APPLIED"},
            "validation": validation_result or {"status": "NOT_RUN"},
            "git": branch_context,
        }
    except Exception as exc:
        import traceback
        traceback.print_exc()
        return {
            "status": "PATCH_APPLICATION_FAILED",
            "retryable": True,
            "message": f"{type(exc).__name__}: {exc}",
            "patch": patch_result or {"status": "PATCH_FAILED", "message": f"{type(exc).__name__}: {exc}"},
            "validation": validation_result or {"status": "NOT_RUN"},
            "git": branch_context,
        }
    finally:
        if linked_node_modules and os.path.exists(linked_node_modules):
            try:
                if os.path.islink(linked_node_modules) or os.name == "nt":
                    os.rmdir(linked_node_modules)
            except Exception:
                pass
        # The main repository remains untouched. Remove the isolated worktree
        # after success/failure unless explicitly configured to retain it.
        keep = (
            self_keep := git_service.keep_failed_worktree
        ) and final_status not in {"PR_CREATED", "BRANCH_PUSHED", "INCIDENT_RESOLVED"}
        git_service.cleanup(project_path, branch_context, keep=keep)
        pending_approvals.pop(incident_id, None)

    return {
        "incident_id": incident_id,
        "project_id": pending.get(
            "project_id"
        ),
        "status": final_status,
        "patch": patch_result,
        "patches": patches,
        "validation": validation_result
    ,
        "agent_runtime": {
            "approval": approval_runtime,
            "validation": validation_result.get("agent_runtime"),
        }
    }