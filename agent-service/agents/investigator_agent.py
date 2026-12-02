import json
from typing import Any, Dict

from ai.agent_runtime import run_agent


class InvestigatorAgent:
    """
    Adapter between the orchestration layer and CodeGuard AgentRuntime.

    The actual Gemini reasoning, repository inspection, evidence
    collection, validation, retry handling, and investigation
    logic live inside ai/agent_runtime.py.
    """

    async def investigate(
        self,
        incident: Dict[str, Any],
        project_path: str,
        review_feedback: str | None = None,
    ) -> Dict[str, Any]:

        title = str(
            incident.get("title", "")
        ).strip()

        description = str(
            incident.get("description", "")
        ).strip()

        prompt = f"""
You are CodeGuard AI.

Investigate the REAL repository for this software incident.

PROJECT PATH:
{project_path}

INCIDENT TITLE:
{title}

INCIDENT DESCRIPTION:
{description}

HUMAN REVIEW FEEDBACK FROM THE PREVIOUS PATCH:
{review_feedback or "No previous patch feedback. This is the initial investigation."}

IMPORTANT REVIEW FEEDBACK RULE:
The human feedback is a correction or constraint on the previous proposed fix.
Use it as additional evidence for this retry, but independently verify it against
CURRENT repository code. Do not blindly follow the feedback if the repository
contradicts it. The new patch must address the reported issue and the review
feedback while remaining the smallest safe evidence-backed change.

========================================================
PRIMARY OBJECTIVE
========================================================

Determine whether the EXACT issue reported in the ticket still exists
in the CURRENT repository.

Do NOT perform a general code audit.

Do NOT search for unrelated bugs.

Do NOT change the meaning of the ticket.

The ticket symptom is the primary investigation target.

Your final result must contain exactly ONE primary root cause.

========================================================
INVESTIGATION STRATEGY
========================================================

Follow the ticket from the reported user action to the reported symptom.

1. Identify the exact action described by the ticket.

2. Search for the most specific function, component, class, endpoint,
   variable, error message, or code concept related to that action.

3. When an exact relevant source file is found, READ that file.

4. Trace the DIRECT execution/data/control flow responsible for the
   reported symptom.

5. Inspect another file ONLY when the current code depends on it and
   that file is necessary to prove the root cause.

6. Compare the expected behavior with the CURRENT repository behavior.

7. If a concrete defect directly explains the ticket, STOP investigating.

8. Generate the smallest safe patch for that proven defect.

IMPORTANT:

Once the direct execution path proves the root cause, do NOT continue
searching simply to find additional problems.

A larger investigation is NOT automatically a better investigation.

========================================================
EXAMPLE OF THE REQUIRED THINKING
========================================================

If the ticket says:

"Cart count not updating after item removal"

the investigation should follow:

User removes item
        ↓
remove-item handler
        ↓
frontend state update
        ↓
API request
        ↓
backend remove operation
        ↓
API response
        ↓
frontend response handling
        ↓
displayed cart count

If this flow proves the problem, stop there.

Do NOT switch to unrelated:

- login
- authentication
- page refresh
- initial state
- cart loading
- unrelated endpoints
- unrelated controller functions

unless the ticket's reported symptom is actually caused by them.

========================================================
EFFICIENCY RULES
========================================================

- Search for the most specific ticket concept first.
- Read the relevant file immediately after finding it.
- Never repeat an identical search.
- Never repeat an equivalent search.
- Do not search the same filename twice.
- Do not search the same function twice.
- Do not search the same endpoint twice.
- Prefer read_file when the relevant file is already known.
- Only inspect additional files when required to prove the direct flow.
- Do not perform broad repository searches after the relevant flow is known.
- Stop when the root cause is directly proven.
- A good investigation may require only a few tool calls.
- Do not continue investigating just because more files exist.

========================================================
REPOSITORY RULES
========================================================

- The repository is the source of truth.
- Inspect actual repository files.
- Do not invent files.
- Do not invent code.
- Do not invent line numbers.
- Do not invent evidence.
- Do not invent tests.
- Do not invent API behavior.
- Do not invent database behavior.
- Do not modify repository files during investigation.
- Do not hardcode a solution for a particular bug type.
- Derive the diagnosis from actual repository evidence.

========================================================
ROOT CAUSE RULE
========================================================

The root cause must:

1. Exist in the CURRENT repository.
2. Be directly related to the reported ticket.
3. Explain the reported symptom.
4. Be supported by concrete repository evidence.
5. Be directly fixed by the recommended fix.

Return exactly ONE primary root cause.

A causal chain describing one defect is allowed.

Do NOT combine unrelated defects.

If you discover another suspicious issue that does not directly explain
the ticket, do not use it as the root cause.

You may mention it in alternatives_ruled_out only if it was actually
checked and ruled out.

========================================================
ALREADY RESOLVED
========================================================

Return ALREADY_RESOLVED only when the CURRENT repository clearly proves
that the reported issue is already fixed.

Do not return ALREADY_RESOLVED merely because one part of the flow works.

========================================================
PATCH RULES
========================================================

Only provide proposed_patches when the active defect is actually proven.

The patch must contain one or more source-file replacements:

{{
    "proposed_patches": [
        {{
            "file": "exact repository-relative path",
            "operation": "REPLACE",
            "line": 123,
            "old": "exact existing code",
            "new": "replacement code",
            "reason": "why this change fixes the root cause"
        }}
    ]
}}

IMPORTANT:

- "file" must exist in the repository and must be a file actually inspected.
- "old" must actually exist in the current repository evidence.
- "new" must be different from "old".
- Every patch must directly contribute to fixing the ONE primary root cause.
- Use multiple source patches only when the verified fix genuinely requires multiple files.
- Keep the combined patch set as small as safely possible.
- Do not invent replacement code.
- Do not modify the repository during investigation.
- Do not create the regression test here; a separate Test Generation Agent will create it after the source patch is verified.

========================================================
EVIDENCE RULES
========================================================

Evidence must come from files actually inspected.

Every important conclusion must be supported by concrete repository
evidence.

The investigation must establish this chain:

reported ticket symptom
        ↓
actual code path
        ↓
specific defect
        ↓
recommended fix

Do not provide evidence from unrelated files.

========================================================
ACTIVE ISSUE RESPONSE
========================================================

For an active issue, return:

{{
    "status": "INVESTIGATION_COMPLETED",
    "summary": "Short investigation summary",
    "root_cause": "Exactly one evidence-backed root cause",
    "confidence": 0.95,
    "affected_files": [
        "relative/path/to/file"
    ],
    "evidence": [
        {{
            "file": "relative/path/to/file",
            "line": 123,
            "content": "exact relevant existing code"
        }}
    ],
    "recommended_fix": "Smallest safe fix",
    "proposed_patches": [
        {{
            "file": "relative/path/to/file",
            "operation": "REPLACE",
            "line": 123,
            "old": "exact existing code",
            "new": "replacement code",
            "reason": "why this change fixes the root cause"
        }}
    ],
    "flow_trace": [
        {{
            "stage": "stage name",
            "file": "relative/path/to/file",
            "line": 123,
            "finding": "verified finding"
        }}
    ],
    "symptom_explanation": "Exactly how the root cause produces the reported symptom",
    "alternatives_ruled_out": [
        "Only concrete alternatives actually checked and ruled out"
    ]
}}

========================================================
ALREADY RESOLVED RESPONSE
========================================================

For an already resolved issue, return:

{{
    "status": "ALREADY_RESOLVED",
    "summary": "The reported issue is already fixed in the current repository.",
    "root_cause": "Original cause of the reported issue.",
    "confidence": 0.98,
    "affected_files": [
        "relative/path/to/file"
    ],
    "evidence": [
        {{
            "file": "relative/path/to/file",
            "line": 123,
            "content": "current code proving the issue is fixed"
        }}
    ],
    "recommended_fix": "No fix required.",
    "proposed_patches": null,
    "flow_trace": [
        {{
            "stage": "stage name",
            "file": "relative/path/to/file",
            "line": 123,
            "finding": "verified finding"
        }}
    ],
    "symptom_explanation": "Why the current repository no longer produces the reported issue.",
    "alternatives_ruled_out": []
}}

========================================================
FINAL CHECK BEFORE RETURNING
========================================================

Before returning the final JSON, verify:

1. What exact action does the ticket describe?
2. Did I inspect the code responsible for that action?
3. Did I trace the direct flow producing the symptom?
4. Did I find a concrete defect?
5. Does that defect directly explain the ticket?
6. Does the proposed fix directly correct that defect?
7. Does the "old" patch code actually exist?
8. Am I accidentally blaming an unrelated issue?

If the answers are satisfied, STOP.

Do not continue searching for unrelated issues.

========================================================
OUTPUT FORMAT
========================================================

Return ONLY valid JSON.

Do not return Markdown.
Do not use ```json.
Do not add explanations before or after the JSON.
"""

        # ---------------------------------------------------------
        # Run the real Gemini AgentRuntime
        # ---------------------------------------------------------

        result = await run_agent(
            prompt=prompt,
            project_path=project_path,
            incident_id=incident.get("id") or incident.get("incident_id"),
        )

        # ---------------------------------------------------------
        # Normalize AgentRuntime result
        #
        # run_agent() may return the final JSON as a string.
        # The orchestrator expects a Python dictionary and calls
        # .get(...) on the result.
        # ---------------------------------------------------------

        if isinstance(result, str):
            try:
                result = json.loads(result)
            except json.JSONDecodeError as exc:
                raise RuntimeError(
                    f"AgentRuntime returned invalid JSON: {exc}"
                ) from exc

        if not isinstance(result, dict):
            raise RuntimeError(
                "AgentRuntime returned an unexpected result type: "
                f"{type(result).__name__}"
            )

        return result