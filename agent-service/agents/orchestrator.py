from agents.investigator_agent import InvestigatorAgent
from agents.fix_agent import FixAgent
from agents.test_generation_agent import TestGenerationAgent
from agents.validation_agent import ValidationAgent
import time
from datetime import datetime, timezone

from approval_service import ApprovalService
from patch_service import PatchService
from project_service import ProjectService
from runtime_registry import start_agent, finish_agent, mark_incident_active, clear_steps, add_step, get_steps


class AgentOrchestrator:

    def __init__(self):

        self.investigator_agent = (
            InvestigatorAgent()
        )

        self.fix_agent = (
            FixAgent()
        )

        self.test_generation_agent = (
            TestGenerationAgent()
        )

        self.validation_agent = (
            ValidationAgent()
        )

        self.approval_service = (
            ApprovalService()
        )

        self.patch_service = (
            PatchService()
        )

        self.project_service = (
            ProjectService()
        )

    async def investigate(
        self,
        incident,
        review_feedback=None,
    ):

        # ==================================================
        # 0. RESOLVE PROJECT
        # ==================================================

        inc_id = incident.get("id") or incident.get("incident_id")
        incident["id"] = inc_id
        clear_steps(inc_id)
        add_step(
            inc_id,
            "context",
            f"Loaded incident #{inc_id}: {incident.get('title', '')[:60]}",
            detail="Resolving target project repository...",
            status="running",
        )

        project_id = incident.get(
            "project_id"
        )

        if not project_id:

            raise RuntimeError(
                "Incident does not contain project_id."
            )

        project = (
            self.project_service.get_project(
                project_id
            )
        )

        if not project:

            raise RuntimeError(
                f"Project {project_id} could not be found."
            )

        repository_path = (
            project.get(
                "repository_path"
            )
        )

        if not repository_path:

            raise RuntimeError(
                "Project does not contain repository_path."
            )

        print()
        print("========================================")
        print("CODEGUARD PROJECT")
        print(
            "PROJECT ID:",
            project.get("id")
        )
        print(
            "PROJECT NAME:",
            project.get("name")
        )
        print(
            "REPOSITORY:",
            repository_path
        )
        print(
            "TECHNOLOGY:",
            project.get("technology")
        )
        print("========================================")

        incident["project"] = project

        incident["repository_path"] = (
            repository_path
        )

        # ==================================================
        # 1. AI INVESTIGATION
        # ==================================================

        print()
        print("========================================")
        print("CODEGUARD: STARTING AI INVESTIGATION")
        print("========================================")

        investigation_started_at = datetime.now(timezone.utc).isoformat()
        investigation_started_perf = time.perf_counter()
        shared_input = {
            "incident_id": incident.get("id"),
            "title": incident.get("title"),
            "description": incident.get("description"),
            "repository_path": repository_path,
            "review_feedback": review_feedback,
        }
        for runtime_key in ("incident", "code", "log", "root"):
            start_agent(
                runtime_key,
                incident.get("id"),
                investigation_started_at,
                input_data=shared_input,
                execution_scope="shared_investigation",
            )
        mark_incident_active(incident.get("id"), "investigation")
        add_step(
            inc_id,
            "context",
            f"Connected codebase for '{project.get('name')}'",
            detail=f"Target workspace: {repository_path}",
            status="done",
        )

        # Always initialize the result before entering the async agent call.
        # The investigator can legitimately fail (Gemini quota, iteration limit,
        # transient provider failure, malformed output, etc.). The runtime/telemetry
        # cleanup must never reference an undefined local variable.
        investigation_result = None
        investigation_error = None

        try:
            investigation_result = await (
                self.investigator_agent.investigate(
                    incident,
                    repository_path,
                    review_feedback=review_feedback,
                )
            )
        except Exception as exc:
            investigation_error = str(exc)
            investigation_result = {
                "status": "INVESTIGATION_FAILED",
                "summary": "AI investigation failed before a verified result was returned.",
                "error": investigation_error,
                "affected_files": [],
                "evidence": [],
                "confidence": 0,
            }
            print()
            print("========================================")
            print("CODEGUARD: AI INVESTIGATION ERROR")
            print(investigation_error)
            print("========================================")
        finally:
            investigation_duration = round((time.perf_counter() - investigation_started_perf) * 1000)
            investigation_finished_at = datetime.now(timezone.utc).isoformat()
            status_for_runtime = "FAILED" if investigation_error else "COMPLETED"
            shared_model_requests = int((investigation_result or {}).get("agent_runtime", {}).get("model_requests", 0) or 0)
            shared_tool_requests = int((investigation_result or {}).get("agent_runtime", {}).get("tool_requests", 0) or 0)
            shared_iterations = int((investigation_result or {}).get("agent_runtime", {}).get("iterations", 0) or 0)

            role_outputs = {
                "incident": {
                    "status": (investigation_result or {}).get("status"),
                    "incident_id": incident.get("id"),
                    "repository_path": repository_path,
                    "error": investigation_error,
                },
                "code": {
                    "affected_files": (investigation_result or {}).get("affected_files", []),
                    "evidence_count": len((investigation_result or {}).get("evidence", []) or []),
                    "read_file_requests": (investigation_result or {}).get("agent_runtime", {}).get("read_file_requests", 0),
                },
                "log": {
                    "analysis": (investigation_result or {}).get("log_analysis") or {},
                    "evidence_count": len((investigation_result or {}).get("evidence", []) or []),
                },
                "root": {
                    "root_cause": (investigation_result or {}).get("root_cause"),
                    "confidence": (investigation_result or {}).get("confidence"),
                    "alternatives_ruled_out": (investigation_result or {}).get("alternatives_ruled_out", []),
                },
            }

            for runtime_key in ("incident", "code", "log", "root"):
                finish_agent(
                    runtime_key,
                    status_for_runtime,
                    investigation_started_at,
                    investigation_duration,
                    incident.get("id"),
                    output_data=role_outputs[runtime_key],
                    model_requests=shared_model_requests,
                    tool_requests=shared_tool_requests,
                    iterations=shared_iterations,
                )
        investigation_result.setdefault("agent_runtime", {})
        investigation_result["agent_runtime"].update({
            "started_at": investigation_started_at,
            "finished_at": investigation_finished_at,
            "duration_ms": investigation_duration,
            "execution_scope": "shared_investigation",
            "error": investigation_error,
        })
        investigation_result["agent_runtime"]["agents"] = [
            {
                "key": key,
                "name": {
                    "incident": "Incident Agent",
                    "code": "Code Agent",
                    "log": "Log Agent",
                    "root": "Root Cause Agent",
                }[key],
                "role": {
                    "incident": "Context & ticket triage",
                    "code": "Repository inspection",
                    "log": "Runtime evidence",
                    "root": "Failure diagnosis",
                }[key],
                "implementation": f"agents/{key if key != 'root' else 'root_cause'}_agent.py",
                "status": status_for_runtime,
                "started_at": investigation_started_at,
                "finished_at": investigation_finished_at,
                "duration_ms": investigation_duration,
                "execution_scope": "shared_investigation",
                "shared_model_requests": shared_model_requests,
                "shared_tool_requests": shared_tool_requests,
                "iterations": shared_iterations,
                "input": shared_input,
                "output": role_outputs[key],
            }
            for key in ("incident", "code", "log", "root")
        ]

        print()
        print("========================================")
        print("AI INVESTIGATION COMPLETED")
        print("STATUS:")
        print(
            investigation_result.get(
                "status"
            )
        )

        print("SUMMARY:")
        print(
            investigation_result.get(
                "summary"
            )
        )

        print("ROOT CAUSE:")
        print(
            investigation_result.get(
                "root_cause"
            )
        )

        print("CONFIDENCE:")
        print(
            investigation_result.get(
                "confidence"
            )
        )

        print("AFFECTED FILES:")
        print(
            investigation_result.get(
                "affected_files"
            )
        )

        print("EVIDENCE:")
        print(
            investigation_result.get(
                "evidence"
            )
        )

        print("PROPOSED PATCH:")
        print(
            investigation_result.get(
                "proposed_patch"
            )
        )

        print("========================================")

        # ==================================================
        # 2. ALREADY RESOLVED
        # ==================================================

        if (
            investigation_result.get(
                "status"
            )
            ==
            "ALREADY_RESOLVED"
        ):

            print()
            print("========================================")
            print("CODEGUARD: ISSUE ALREADY RESOLVED")
            print("NO PATCH REQUIRED")
            print("========================================")

            fix_result = {

                "status":
                    "NO_FIX_REQUIRED",

                "files_to_modify":
                    [],

                "patch":
                    None,

                "reason":
                    (
                        "The reported issue is already "
                        "fixed in the current repository."
                    ),

                "approval_required":
                    False
            }

            approval_result = {

                "approved":
                    False,

                "required":
                    False,

                "reason":
                    (
                        "No human approval is required "
                        "because no source-code modification "
                        "is needed."
                    )
            }

            validation_result = {

                "status":
                    "NOT_REQUIRED",

                "tests_run":
                    0,

                "tests_passed":
                    0,

                "tests_failed":
                    0
            }

            return {

                "project":
                    project,

                "investigation":
                    investigation_result,

                "fix":
                    fix_result,

                "approval":
                    approval_result,

                "validation":
                    validation_result
            }

        # ==================================================
        # 3. INVESTIGATION FAILED
        # ==================================================

        if (
            investigation_result.get(
                "status"
            )
            !=
            "INVESTIGATION_COMPLETED"
        ):

            print()
            print("========================================")
            print("CODEGUARD: INVESTIGATION FAILED")
            print("========================================")

            fix_result = {

                "status":
                    "PATCH_NOT_GENERATED",

                "files_to_modify":
                    [],

                "patch":
                    None,

                "reason":
                    (
                        investigation_result.get(
                            "summary"
                        )
                        or
                        "AI investigation failed."
                    ),

                "approval_required":
                    True
            }

            approval_result = {

                "approved":
                    False,

                "required":
                    False,

                "reason":
                    (
                        "Approval is unavailable because "
                        "a verified investigation was not completed."
                    )
            }

            validation_result = {

                "status":
                    "NOT_REQUIRED",

                "tests_run":
                    0,

                "tests_passed":
                    0,

                "tests_failed":
                    0
            }

            return {

                "project":
                    project,

                "investigation":
                    investigation_result,

                "fix":
                    fix_result,

                "approval":
                    approval_result,

                "validation":
                    validation_result
            }

        # ==================================================
        # 4. GENERATE / VERIFY FIX
        # ==================================================

        print()
        print("========================================")
        print("CODEGUARD: VALIDATING AI PATCH")
        print("========================================")

        fix_started_at = datetime.now(timezone.utc).isoformat()
        fix_started_perf = time.perf_counter()
        fix_input = {
            "root_cause": investigation_result.get("root_cause"),
            "recommended_fix": investigation_result.get("recommended_fix"),
            "evidence_files": investigation_result.get("affected_files", []),
        }
        start_agent(
            "fix",
            incident.get("id"),
            fix_started_at,
            input_data=fix_input,
            execution_scope="individual",
        )
        add_step(
            inc_id,
            "fix",
            "Writing minimal source code patch",
            detail=f"Applying targeted fix to {', '.join(investigation_result.get('affected_files') or ['target file'])}",
            file=(investigation_result.get("affected_files") or [None])[0],
            status="running",
        )
        fix_result = self.fix_agent.generate_fix(
            investigation_result,
            repository_path=repository_path,
        )
        fix_duration = round((time.perf_counter() - fix_started_perf) * 1000)
        fix_finished_at = datetime.now(timezone.utc).isoformat()
        fix_output = {
            "status": fix_result.get("status"),
            "file": (fix_result.get("patch") or {}).get("file"),
            "reason": fix_result.get("reason"),
        }
        finish_agent(
            "fix",
            fix_result.get("status", "UNKNOWN"),
            fix_started_at,
            fix_duration,
            incident.get("id"),
            output_data=fix_output,
            operations=1,
            iterations=1,
        )
        fix_result["agent_runtime"] = {
            "agent": "Fix Agent",
            "status": fix_result.get("status", "UNKNOWN"),
            "started_at": fix_started_at,
            "finished_at": fix_finished_at,
            "duration_ms": fix_duration,
            "model_requests": 0,
            "tool_requests": 0,
            "operations": 1,
            "iterations": 1,
            "execution_scope": "individual",
            "input": fix_input,
            "output": fix_output,
        }

        print()
        print("========================================")
        print("FIX GENERATION COMPLETED")
        print("STATUS:")
        print(
            fix_result.get(
                "status"
            )
        )

        print("PATCH:")
        print(
            fix_result.get(
                "patch"
            )
        )

        print("REASON:")
        print(
            fix_result.get(
                "reason"
            )
        )

        print("========================================")

        # ==================================================
        # 4.5. GENERATE REGRESSION TEST
        # ==================================================
        # Every source fix must carry a regression test in the same review
        # package. The test generator inspects the real project and creates
        # a CREATE/REPLACE test patch without modifying the repository.
        if fix_result.get("status") == "PATCH_GENERATED":
            test_started_at = datetime.now(timezone.utc).isoformat()
            test_started_perf = time.perf_counter()
            test_input = {
                "root_cause": investigation_result.get("root_cause"),
                "symptom_explanation": investigation_result.get("symptom_explanation"),
                "source_files": fix_result.get("files_to_modify", []),
                "source_patches": fix_result.get("patches") or [fix_result.get("patch")],
            }
            start_agent(
                "test_generation",
                incident.get("id"),
                test_started_at,
                input_data=test_input,
                execution_scope="individual",
            )
            add_step(
                inc_id,
                "test",
                "Generating automated regression test",
                detail="Creating unit/regression test to verify the proposed patch",
                status="running",
            )

            test_result = self.test_generation_agent.generate(
                investigation_result,
                fix_result.get("patches") or [fix_result.get("patch")],
                repository_path,
            )

            test_duration = round((time.perf_counter() - test_started_perf) * 1000)
            test_finished_at = datetime.now(timezone.utc).isoformat()
            test_output = {
                "status": test_result.get("status"),
                "framework": test_result.get("framework"),
                "test_name": test_result.get("test_name"),
                "file": (test_result.get("patch") or {}).get("file"),
                "reason": test_result.get("reason"),
            }
            finish_agent(
                "test_generation",
                test_result.get("status", "UNKNOWN"),
                test_started_at,
                test_duration,
                incident.get("id"),
                output_data=test_output,
                operations=1,
                iterations=1,
            )

            fix_result["test_generation"] = test_result
            fix_result["test_generation_runtime"] = {
                "agent": "Regression Test Generation Agent",
                "status": test_result.get("status", "UNKNOWN"),
                "started_at": test_started_at,
                "finished_at": test_finished_at,
                "duration_ms": test_duration,
                "model_requests": 1,
                "tool_requests": 0,
                "operations": 1,
                "iterations": 1,
                "execution_scope": "individual",
                "input": test_input,
                "output": test_output,
            }

            if test_result.get("status") == "TEST_PATCH_GENERATED":
                test_patch = test_result.get("patch")
                fix_result["patches"] = (fix_result.get("patches") or [fix_result.get("patch")]) + [test_patch]
                fix_result["regression_test"] = test_patch
                fix_result["files_to_modify"] = [
                    patch.get("file")
                    for patch in fix_result.get("patches", [])
                    if isinstance(patch, dict) and patch.get("file")
                ]
                fix_result["reason"] = (
                    f"{fix_result.get('reason') or 'Evidence-backed source fix.'} "
                    "A regression test was generated and included in the same review package."
                )
                add_step(
                    inc_id,
                    "test",
                    f"Regression test generated: {(test_patch or {}).get('file', '')}",
                    detail=test_result.get("reason") or "Test bundled with source fix for validation",
                    file=(test_patch or {}).get("file"),
                    status="done",
                )
            else:
                # Keep the verified source patch approvable even when no test framework exists
                if not fix_result.get("patches") and fix_result.get("patch"):
                    fix_result["patches"] = [fix_result["patch"]]
                fix_result["approval_required"] = True
                fix_result["regression_test_warning"] = test_result.get("reason") or "No existing test suite detected for automatic test generation."
                fix_result["reason"] = (
                    f"{fix_result.get('reason') or 'Evidence-backed source fix.'} "
                    "(Source fix ready for human review; automated regression test skipped.)"
                )
                add_step(
                    inc_id,
                    "test",
                    "Regression test skipped — source fix ready",
                    detail=fix_result["regression_test_warning"],
                    status="done",
                )

        # ==================================================
        # 5. PATCH NOT SAFE
        # ==================================================

        if (
            fix_result.get(
                "status"
            )
            !=
            "PATCH_GENERATED"
        ):

            print()
            print("========================================")
            print("CODEGUARD: PATCH NOT GENERATED")
            print("HUMAN APPROVAL NOT AVAILABLE")
            print("========================================")

            approval_result = {

                "approved":
                    False,

                "required":
                    False,

                "reason":
                    (
                        "The proposed AI patch failed "
                        "CodeGuard's safety validation."
                    )
            }

            validation_result = {

                "status":
                    "VALIDATION_PENDING_APPROVAL",

                "tests_run":
                    0,

                "tests_passed":
                    0,

                "tests_failed":
                    0
            }

            return {

                "project":
                    project,

                "investigation":
                    investigation_result,

                "fix":
                    fix_result,

                "approval":
                    approval_result,

                "validation":
                    validation_result
            }

        # ==================================================
        # 6. HUMAN APPROVAL REQUIRED
        # ==================================================

        print()
        print("========================================")
        print("CODEGUARD: HUMAN APPROVAL REQUIRED")
        print("========================================")

        approval_result = {

            "approved":
                False,

            "required":
                True,

            "reason":
                (
                    "Developer approval is required "
                    "before modifying source code."
                )
        }

        # ==================================================
        # 7. VALIDATION PENDING APPROVAL
        # ==================================================

        validation_result = {

            "status":
                "VALIDATION_PENDING_APPROVAL",

            "tests_run":
                0,

            "tests_passed":
                0,

            "tests_failed":
                0
        }

        # ==================================================
        # 8. RETURN COMPLETE DEVELOPER REVIEW PACKAGE
        # ==================================================

        add_step(
            inc_id,
            "complete",
            "Patch & test ready — awaiting human approval",
            detail="Review the diff below and click Approve & Apply Patch to run tests and commit.",
            status="done",
        )
        investigation_result["workflow_steps"] = get_steps(inc_id)

        return {

            "project":
                project,

            "investigation":
                investigation_result,

            "fix":
                fix_result,

            "approval":
                approval_result,

            "validation":
                validation_result
        }